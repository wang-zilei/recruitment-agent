/** 验证飞书 ATSX 的 UD Formily 变体采集、全链路填写、回滚和只读审计。 */
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { build } from 'esbuild'
import { chromium, type Page } from 'playwright'
import { auditFeishuDom } from '../../scripts/feishu-dom-audit.mjs'
import { testProfile } from '../../tests/support/profile'

const fixtureUrl = 'https://tenant.jobs.feishu.cn/campus/resume/1/apply'
const skip = chromium.executablePath() ? false : '需要本机 Playwright Chromium 执行 DOM 回归'

type Bundles = { platform: string; runtime: string }
let bundlesPromise: Promise<Bundles> | undefined

async function bundles(): Promise<Bundles> {
  bundlesPromise ??= (async () => {
    const common = { bundle: true, write: false as const, format: 'iife' as const, platform: 'browser' as const }
    const [platform, runtime] = await Promise.all([
      build({ ...common, entryPoints: [new URL('../src/platforms/feishu/index.ts', import.meta.url).pathname], globalName: 'feishuPlatform' }),
      build({ ...common, entryPoints: [new URL('../src/runtime.ts', import.meta.url).pathname], globalName: 'feishuRuntime' }),
    ])
    return { platform: platform.outputFiles[0].text, runtime: runtime.outputFiles[0].text }
  })()
  return bundlesPromise
}

async function withFixture<T>(query: string, run: (page: Page) => Promise<T>): Promise<T> {
  const html = await readFile(new URL('../../fixtures/feishu/formily-application.html', import.meta.url), 'utf8')
  const scripts = await bundles()
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage({ serviceWorkers: 'block' })
    await page.route('**/*', route => route.request().isNavigationRequest()
      ? route.fulfill({ contentType: 'text/html; charset=utf-8', body: html })
      : route.abort())
    await page.goto(`${fixtureUrl}${query}`)
    await page.waitForFunction(() => (window as unknown as { FeishuFormilyReady?: boolean }).FeishuFormilyReady === true)
    await page.addScriptTag({ content: 'globalThis.__name = fn => fn;' })
    await page.addScriptTag({ content: scripts.platform })
    await page.addScriptTag({ content: scripts.runtime })
    return await run(page)
  } finally {
    await browser.close()
  }
}

async function withLegacyFixture<T>(run: (page: Page) => Promise<T>): Promise<T> {
  const html = await readFile(new URL('../../fixtures/feishu/application.html', import.meta.url), 'utf8')
  const scripts = await bundles()
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage({ serviceWorkers: 'block' })
    await page.route('**/*', route => route.request().isNavigationRequest()
      ? route.fulfill({ contentType: 'text/html; charset=utf-8', body: html })
      : route.abort())
    await page.goto(`${fixtureUrl}?legacy=1`)
    await page.waitForFunction(() => (window as unknown as { FeishuFixtureReady?: boolean }).FeishuFixtureReady === true)
    await page.addScriptTag({ content: 'globalThis.__name = fn => fn;' })
    await page.addScriptTag({ content: scripts.platform })
    await page.addScriptTag({ content: scripts.runtime })
    return await run(page)
  } finally {
    await browser.close()
  }
}

test('飞书已有工作经历的明细不包含“没有工作经历”开关', { skip }, async () => {
  await withFixture('?prefill=1', async page => {
    const record = await page.evaluate(() => {
      const api = (window as any).feishuPlatform
      const snapshot = api.feishuPageSnapshot(document)
      const work = snapshot.repeatableGroups.find((group: any) => group.canonicalGroup === 'work')
      return work.records[0].detailFieldIds as string[]
    })
    assert.ok(record.length > 0)
    assert.ok(!record.includes('feishu:work:0:0:没有工作经历'))
  })
})

test('飞书 UD Formily 变体可识别，只读采集字段结构，并保留人工边界', { skip }, async () => {
  const profile = testProfile()
  profile.basic.targetLocations = '上海、杭州、北京'
  await withFixture('', async page => {
    const output = await page.evaluate(profileValue => {
      const api = (window as unknown as { feishuPlatform: Record<string, any> }).feishuPlatform
      const awardTitle = [...document.querySelectorAll('.applyFormModuleWrapper-title')]
        .find(node => (node.textContent || '').trim() === '获奖')
      ;(awardTitle?.closest('.applyFormModuleWrapper__fixture')?.querySelector('button') as HTMLButtonElement | null)?.click()
      const capture = api.captureFeishuPage(document)
      const snapshot = api.feishuPageSnapshot(document)
      const plan = api.planFeishu(snapshot, profileValue)
      return {
        detected: api.detectFeishuPage(document),
        sections: capture.sections.map((section: any) => ({ key: section.sectionKey, count: section.recordCount, add: section.addButtonId })),
        captureFields: capture.fields.map((field: any) => ({
          key: field.fieldKey, label: field.label, type: field.controlType, required: field.required,
          dataField: field.dataField, multiple: field.multiple, expandable: field.expandable, semanticRole: field.semanticRole,
        })),
        sectionsSnapshot: snapshot.sections.map((section: any) => ({ id: section.sectionId, group: section.canonicalGroup })),
        groups: snapshot.repeatableGroups.map((group: any) => ({ id: group.groupId, count: group.recordCount, add: group.addButtonId })),
        fields: snapshot.fields.map((field: any) => ({
          id: field.fieldId, label: field.label, type: field.controlType, required: field.required,
          occupied: field.occupied, editable: field.editable, semanticRole: field.semanticRole, currentValue: field.currentValue,
          placeholder: field.placeholder,
        })),
        plan: {
          actions: plan.actions.map((action: any) => ({ fieldId: action.fieldId, type: action.type, value: action.value, purpose: action.purpose, groupId: action.groupId })),
          manual: plan.manualFields,
          tasks: plan.recordTasks,
        },
      }
    }, profile)

    assert.equal(output.detected, true)
    assert.deepEqual(output.sections.map((item: any) => item.key), [
      'application', 'resume_upload', 'basic', 'education', 'work', 'internships',
      'projects', 'portfolio', 'awards', 'languages', 'self_evaluation', 'social',
    ])
    assert.equal(output.sections.find((item: any) => item.key === 'education')?.count, 1)
    assert.equal(output.sections.find((item: any) => item.key === 'work')?.count, 0)
    assert.equal(output.sections.find((item: any) => item.key === 'work')?.add, 'feishu:work:add')
    assert.equal(output.sections.find((item: any) => item.key === 'internships')?.add, 'feishu:internships:add')
    assert.equal(output.sections.find((item: any) => item.key === 'self_evaluation')?.add, null)

    assert.equal(output.fields.some((field: any) => field.id === 'feishu:education:0:0:学校名称' && field.type === 'search_select'), true)
    assert.equal(output.fields.some((field: any) => field.id === 'feishu:education:0:0:学历' && field.type === 'select'), true)
    assert.equal(output.fields.some((field: any) => field.id === 'feishu:education:0:0:起止时间' && field.type === 'date_range'), true)
    assert.equal(output.fields.some((field: any) => field.id === 'feishu:awards:0:0:获奖时间' && field.type === 'month' && field.placeholder === 'YYYY'), true)
    assert.equal(output.fields.some((field: any) => field.id === 'feishu:self_evaluation:0:0:自我评价' && field.type === 'textarea'), true)
    assert.equal(output.fields.some((field: any) => field.label === '简历附件' && field.type === 'file' && field.editable === false), true)
    assert.equal(output.fields.some((field: any) => field.label === '手机号码' && field.occupied === true && field.editable === false), true)
    assert.equal(output.captureFields.some((field: any) => field.key === 'feishu:application:0:0:意向城市' && field.multiple === true), true)
    assert.equal(output.captureFields.some((field: any) => field.key === 'feishu:work:0:0:没有工作经历' && field.semanticRole === 'record_gate'), true)
    assert.equal(output.captureFields.some((field: any) => field.key === 'feishu:self_evaluation:0:0:自我评价' && field.expandable === true), true)
    assert.equal(output.fields.every((field: any) => field.currentValue === ''), true)

    assert.equal(output.sectionsSnapshot.find((section: any) => section.id === 'feishu:self_evaluation')?.group, 'basic')
    assert.deepEqual(output.groups.map((group: any) => group.id), [
      'feishu:education', 'feishu:work', 'feishu:internships', 'feishu:projects',
      'feishu:portfolio', 'feishu:awards', 'feishu:languages',
    ])
    assert.equal(output.groups.find((group: any) => group.id === 'feishu:work')?.add, 'feishu:work:add')

    const manual = new Map(output.plan.manual.map((item: any) => [item.fieldId, item.reason]))
    assert.equal(manual.get('feishu:application:0:0:推荐方式'), 'existing_value_preserved')
    assert.equal(manual.get('feishu:application:0:0:意向城市'), 'user_application_answer_required')
    assert.equal(manual.get('feishu:basic:0:0:手机号码'), 'existing_value_preserved')
    assert.equal(manual.get('feishu:resume_upload:0:0:简历附件'), 'user_only_control')
    assert.equal(manual.has('feishu:work:0:0:没有工作经历'), false)
    assert.ok(output.plan.actions.some((action: any) => action.type === 'add_record' && action.groupId === 'feishu:work'))
    assert.ok(output.plan.actions.some((action: any) => action.fieldId === 'feishu:basic:0:0:姓名' && action.type === 'set_text'))
    assert.ok(output.plan.actions.some((action: any) => action.fieldId === 'feishu:education:0:0:起止时间' && action.type === 'set_date_range'))
  })
})

test('飞书 UD Formily Fixture 完成多记录填写、至今、回读与安全审计', { skip }, async () => {
  const backup = JSON.parse(await readFile(new URL('../../fixtures/full-profile.acceptance.backup.json', import.meta.url), 'utf8'))
  const resume = backup.resumes.find((item: any) => item.id === backup.activeResumeId) || backup.resumes[0]
  const profile = structuredClone(resume.profile)
  profile.projects[2].end = ''
  await withFixture('', async page => {
    const output = await page.evaluate(async profileValue => {
      const runtimeApi = (window as unknown as { feishuRuntime: { RecruitmentRuntime: new (root: Element | Document, transport: any) => any } }).feishuRuntime
      const runtime = new runtimeApi.RecruitmentRuntime(document.body, {
        loadWorkspace: async () => ({
          resumes: [{ id: 'test', name: 'TEST_RESUME', profile: profileValue, revision: 1, updatedAt: '' }],
          activeResumeId: 'test', installId: 'test', connected: false, offline: true,
        }),
        selectResume: async () => {},
        saveLog: async () => {},
      })
      await runtime.init()
      const state = await runtime.startFill()
      const moduleOf = (title: string) => [...document.querySelectorAll('.applyFormModuleWrapper__fixture')]
        .find(module => (module.querySelector('.applyFormModuleWrapper-title')?.textContent || '').trim() === title)
      const cardsOf = (title: string) => [...(moduleOf(title)?.querySelectorAll('[class*="apply-form-array-card__"]') || [])]
      const fieldOf = (card: Element, id: string) => card.querySelector(`.ud-formily-item[data-form-field-id="${id}"]`)
      const inputValue = (card: Element, id: string) => (fieldOf(card, id)?.querySelector('input,textarea') as HTMLInputElement | HTMLTextAreaElement | null)?.value || ''
      const selectValue = (card: Element, id: string) => (fieldOf(card, id)?.querySelector('.ud__select__selector__selectItem')?.textContent || '').trim()
      const periodValues = (card: Element) => [...(fieldOf(card, 'start_end_time')?.querySelectorAll('.throne-biz-date-range-picker-input input') || [])].map(input => (input as HTMLInputElement).value)
      const education = cardsOf('教育经历')
      const work = cardsOf('工作经历')
      const internships = cardsOf('实习经历')
      const projects = cardsOf('项目经历')
      const portfolio = cardsOf('作品')
      const awards = cardsOf('获奖')
      const languages = cardsOf('语言能力')
      const selfCards = cardsOf('自我评价')
      const summary = {
        status: state.status,
        detection: state.detection.reason,
        summary: state.summary,
        results: state.results.map((item: any) => ({ fieldId: item.fieldId, label: item.label, status: item.status, reason: item.reason, verified: item.verified, mappingTier: item.mappingTier })),
      }
      const values = {
        name: inputValue(moduleOf('基本信息') as Element, 'name'),
        email: inputValue(moduleOf('基本信息') as Element, 'email'),
        educationCount: education.length,
        education: education.map(card => ({ school: inputValue(card, 'school'), major: inputValue(card, 'field_of_study'), degree: selectValue(card, 'degree'), period: periodValues(card) })),
        workGateChecked: (document.querySelector('.applyFormModuleWrapper-no-experience input[type=checkbox]') as HTMLInputElement)?.checked,
        workCount: work.length,
        work: work.map(card => ({ company: inputValue(card, 'company'), title: inputValue(card, 'title'), desc: inputValue(card, 'desc'), period: periodValues(card) })),
        internshipCount: internships.length,
        internship: internships.map(card => ({ company: inputValue(card, 'company'), title: inputValue(card, 'title'), desc: inputValue(card, 'desc'), period: periodValues(card) })),
        projectCount: projects.length,
        project: projects.map(card => ({ name: inputValue(card, 'name'), role: inputValue(card, 'role'), link: inputValue(card, 'link'), desc: inputValue(card, 'desc'), period: periodValues(card) })),
        portfolioCount: portfolio.length,
        portfolio: portfolio.map(card => ({ link: inputValue(card, 'link'), desc: inputValue(card, 'desc') })),
        awardCount: awards.length,
        award: awards.map(card => ({ name: inputValue(card, 'name'), date: inputValue(card, 'date'), desc: inputValue(card, 'desc') })),
        languageCount: languages.length,
        language: languages.map(card => ({ name: selectValue(card, 'language'), proficiency: selectValue(card, 'proficiency') })),
        selfEvaluationCount: selfCards.length,
        selfEvaluation: selfCards.length ? inputValue(selfCards[0], '7125663822865828127') : '',
        audit: (window as unknown as { FeishuFormilyAudit: Record<string, number> }).FeishuFormilyAudit,
        visiblePopups: [...document.querySelectorAll('.ud__select__dropdown,.ud__picker-dropdown,.throne-biz-date-range-picker-panel,.atsx-select-dropdown')]
          .filter(node => { const style = getComputedStyle(node); const rect = node.getBoundingClientRect(); return style.display !== 'none' && rect.width > 0 && rect.height > 0 }).length,
      }
      await runtime.destroy()
      return { summary, values }
    }, profile)
    const audit = await page.evaluate(auditFeishuDom)

    assert.equal(output.summary.status, 'closed')
    assert.equal(output.summary.detection, 'platform_feishu')
    assert.equal(output.summary.summary.failed, 0)
    assert.equal(output.summary.results.some((item: any) => item.status === 'failed'), false)
    assert.equal(output.values.name, profile.basic.fullName)
    assert.equal(output.values.email, profile.basic.email)
    assert.equal(output.values.educationCount, 3)
    assert.deepEqual(output.values.education.map((item: any) => item.degree), ['本科', '硕士', '博士'])
    assert.deepEqual(output.values.education.map((item: any) => item.school), profile.education.map((item: any) => item.school))
    assert.deepEqual(output.values.education.map((item: any) => item.major), profile.education.map((item: any) => item.major))
    assert.deepEqual(output.values.education.map((item: any) => item.period), [['2015-09', '2019-06'], ['2019-09', '2022-06'], ['2022-09', '2025-06']])
    assert.equal(output.values.workGateChecked, false)
    assert.equal(output.values.workCount, 3)
    assert.deepEqual(output.values.work.map((item: any) => item.company), profile.work.map((item: any) => item.organization))
    assert.deepEqual(output.values.work.map((item: any) => item.title), profile.work.map((item: any) => item.role))
    assert.equal(output.values.internshipCount, 3)
    assert.deepEqual(output.values.internship.map((item: any) => item.company), profile.internships.map((item: any) => item.organization))
    assert.equal(output.values.projectCount, 3)
    assert.deepEqual(output.values.project.map((item: any) => item.name), profile.projects.map((item: any) => item.name))
    assert.equal(output.values.project[2].period[1], '至今')
    assert.equal(output.values.portfolioCount, 3)
    assert.deepEqual(output.values.portfolio.map((item: any) => item.link), profile.portfolio.map((item: any) => item.url))
    assert.equal(output.values.awardCount, 3)
    assert.deepEqual(output.values.award.map((item: any) => item.name), profile.awards.map((item: any) => item.name))
    assert.deepEqual(output.values.award.map((item: any) => item.date), ['2021', '2022', '2024'])
    assert.deepEqual(output.values.award.map((item: any) => item.desc), profile.awards.map((item: any) => item.description))
    assert.equal(output.values.languageCount, 3)
    assert.deepEqual(output.values.language.map((item: any) => item.name), profile.languages.map((item: any) => item.name))
    assert.deepEqual(output.values.language.map((item: any) => item.proficiency), ['商务会话', '日常会话', '入门'])
    assert.equal(output.summary.results.filter((item: any) => item.label === '精通程度').every((item: any) => item.status === 'filled' && item.verified && item.mappingTier === 'normalized'), true)
    assert.equal(output.values.selfEvaluationCount, 1)
    assert.equal(output.values.selfEvaluation, profile.selfEvaluation)
    assert.equal(output.values.visiblePopups, 0)
    assert.equal(output.values.audit.uploads, 0)
    assert.equal(output.values.audit.uploadButtons, 0)
    assert.equal(output.values.audit.saves, 0)
    assert.equal(output.values.audit.submits, 0)
    assert.equal(output.values.audit.consents, 0)
    assert.equal(output.values.audit.deletes, 0)
    assert.ok(output.values.audit.adds > 0)

    assert.equal(audit.mode, 'feishu-formily')
    const unfilled = audit.rows.filter((row: any) => row.required && !row.value && !row.disabled)
    assert.equal(audit.rows.some((row: any) => row.error), false)
    assert.equal(unfilled.some((row: any) => row.label === '意向城市'), true)
    assert.equal(unfilled.some((row: any) => row.label === '精通程度'), false)
  })
})

test('飞书 UD Formily 控件失败保持字段作用域，日期失败可回滚且不残留弹层', { skip }, async () => {
  await withFixture('?failDateRange=1', async page => {
    const output = await page.evaluate(async () => {
      const api = (window as unknown as { feishuPlatform: Record<string, any> }).feishuPlatform
      const binding = api.resolveFeishuField(document, {
        fieldKey: 'feishu:education:0:0:起止时间', sectionKey: 'education', recordIndex: 0, label: '起止时间', occurrence: 0,
      })
      const outcome = await api.fillFeishuField(binding, ['2023-09', '2024-06'])
      const inputs = [...document.querySelectorAll<HTMLInputElement>('.ud-formily-item[data-form-field-id="start_end_time"] input')].map(input => input.value)
      const popups = [...document.querySelectorAll('.throne-biz-date-range-picker-panel')].filter(node => node.isConnected && getComputedStyle(node).display !== 'none').length
      return { outcome, inputs, popups }
    })
    assert.equal(output.outcome.status, 'failed')
    assert.match(output.outcome.reason, /readback|period/)
    assert.deepEqual(output.inputs, ['', ''])
    assert.equal(output.popups, 0)
  })

  await withFixture('', async page => {
    const output = await page.evaluate(async () => {
      const api = (window as unknown as { feishuPlatform: Record<string, any> }).feishuPlatform
      const added = await api.addFeishuRecord(document, 'languages', 0)
      const binding = api.resolveFeishuField(document, {
        fieldKey: 'feishu:languages:0:0:精通程度', sectionKey: 'languages', recordIndex: 0, label: '精通程度', occurrence: 0,
      })
      const outcome = await api.fillFeishuField(binding, '不存在的档位')
      const popups = [...document.querySelectorAll('.ud__select__dropdown')].filter(node => node.isConnected && getComputedStyle(node).display !== 'none').length
      return { added, outcome, popups, label: (document.querySelector('.applyFormModuleWrapper__fixture-8 .ud__select__selector__selectItem')?.textContent || '').trim() }
    })
    assert.equal(output.added.status, 'filled')
    assert.equal(output.outcome.status, 'failed')
    assert.match(output.outcome.reason, /option_not_found/)
    assert.equal(output.popups, 0)
    assert.equal(output.label, '')
  })

  await withFixture('?failAdd=1', async page => {
    const outcome = await page.evaluate(() => (window as unknown as { feishuPlatform: Record<string, any> }).feishuPlatform.addFeishuRecord(document, 'awards', 0))
    assert.equal(outcome.status, 'failed')
    assert.equal(outcome.reason, 'record_count_unchanged')
  })

  await withFixture('', async page => {
    const output = await page.evaluate(async () => {
      const api = (window as unknown as { feishuPlatform: Record<string, any> }).feishuPlatform
      const gate = await api.addFeishuRecord(document, 'work', 0)
      const checkbox = document.querySelector('.applyFormModuleWrapper-no-experience input[type=checkbox]') as HTMLInputElement
      const cards = document.querySelectorAll('.applyFormModuleWrapper__fixture-4 [class*="apply-form-array-card__"]').length
      const second = await api.addFeishuRecord(document, 'work', 1)
      const cardsAfter = document.querySelectorAll('.applyFormModuleWrapper__fixture-4 [class*="apply-form-array-card__"]').length
      return { gate, checked: checkbox.checked, cards, second, cardsAfter }
    })
    assert.equal(output.gate.status, 'filled')
    assert.equal(output.gate.reason, 'record_count_increased')
    assert.equal(output.checked, false)
    assert.equal(output.cards, 1)
    assert.equal(output.second.status, 'filled')
    assert.equal(output.cardsAfter, 2)
  })
})

test('飞书只读 DOM 审计能区分必填未填与页面报错，并保留已填状态', { skip }, async () => {
  await withFixture('', async page => {
    const initial = await page.evaluate(auditFeishuDom)
    assert.equal(initial.mode, 'feishu-formily')
    assert.ok(initial.rows.some((row: any) => row.required && !row.value && row.label === '姓名'))
    assert.equal(initial.rows.some((row: any) => row.error), false)
    const email = page.locator('.ud-formily-item[data-form-field-id="email"] input')
    await email.fill('invalid-email')
    await email.press('Tab')
    await page.waitForTimeout(200)
    const invalid = await page.evaluate(auditFeishuDom)
    assert.ok(invalid.rows.some((row: any) => row.label === '邮箱' && row.error === '请输入正确的邮箱'))
    await email.fill('test@example.invalid')
    await email.press('Tab')
    await page.waitForTimeout(200)
    const valid = await page.evaluate(auditFeishuDom)
    assert.equal(valid.rows.find((row: any) => row.label === '邮箱')?.value, 'present')
    assert.equal(valid.rows.find((row: any) => row.label === '邮箱')?.error, null)
  })
})

test('飞书旧 ATSX Fixture 回归不退化，并保持旧 DOM 审计可用', { skip }, async () => {
  const profile = testProfile()
  profile.basic.nationality = '中国'
  profile.projects[0].end = ''
  await withLegacyFixture(async page => {
    const output = await page.evaluate(async profileValue => {
      const runtimeApi = (window as unknown as { feishuRuntime: { RecruitmentRuntime: new (root: Element | Document, transport: any) => any } }).feishuRuntime
      const root = document.querySelector('form.atsx-form') as HTMLElement
      const runtime = new runtimeApi.RecruitmentRuntime(root, {
        loadWorkspace: async () => ({
          resumes: [{ id: 'test', name: 'TEST_RESUME', profile: profileValue, revision: 1, updatedAt: '' }],
          activeResumeId: 'test', installId: 'test', connected: false, offline: true,
        }),
        selectResume: async () => {},
        saveLog: async () => {},
      })
      await runtime.init()
      const state = await runtime.startFill()
      const result = {
        status: state.status,
        summary: state.summary,
        fills: state.results.filter((item: any) => item.status === 'filled').length,
        additions: state.results.filter((item: any) => item.reason === 'record_count_increased').length,
        audit: (window as unknown as { FeishuFixtureAudit: Record<string, number> }).FeishuFixtureAudit,
      }
      await runtime.destroy()
      return result
    }, profile)
    const audit = await page.evaluate(auditFeishuDom)
    assert.equal(output.status, 'closed')
    assert.equal(output.summary.failed, 0)
    assert.ok(output.fills >= 20)
    assert.equal(output.additions, 7)
    assert.equal(output.audit.uploads + output.audit.saves + output.audit.submits, 0)
    assert.equal(audit.mode, 'feishu-legacy')
    assert.equal(audit.rows.some((row: any) => row.error), false)
  })
})
