/** 验证携程校招简历页的采集、映射、增栏、Ant Design 4 控件写入、回读与失败隔离。 */
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { build } from 'esbuild'
import { chromium } from 'playwright'
import { awardSchema, educationSchema, experienceSchema, languageSchema, paperSchema, projectSchema, type Profile } from '@recruitment/contracts'
import { emptyProfile } from '@recruitment/profile'
import { ctripSiteAdapter } from '../src/sites/ctrip'

const baseUrl = 'https://job.ctrip.com/#/campus/personal-homepage/editCV?tabindex=2'
const skip = existsSync(chromium.executablePath()) ? false : '需要本机 Playwright Chromium 执行 DOM 回归'

type FixtureResult = {
  ok: boolean
  actions: Array<{ type: string; fieldId: string; status: string; reason: string; verified: boolean; mappingTier?: string }>
  manual: Array<{ fieldId: string; reason: string }>
  state: Record<string, unknown>
  clicks: Record<string, number>
  portals: number
  failed?: { status: string; reason: string; verified: boolean }
}

function blankFacts(): Profile {
  const facts = emptyProfile()
  Object.assign(facts.basic, {
    fullName: 'TEST_NAME',
    idType: '居民身份证',
    idNumber: 'TEST_ID_NUMBER',
    phone: '+86 13800000000',
    email: 'test@example.invalid',
  })
  facts.education = [
    educationSchema.parse({
      id: 'EDU_1', school: '北京大学', college: 'TEST_COLLEGE_1', level: '本科', major: 'TEST_MAJOR_1',
      gpa: '3.8', classRanking: '前10%', laboratory: 'TEST_LAB_1', researchDirection: 'TEST_FIELD_1', tutorName: 'TEST_TUTOR_1',
      start: '2019-09-01', end: '2023-06-30', schoolLocation: { province: '', city: '', district: '' },
    }),
    educationSchema.parse({
      id: 'EDU_2', school: '复旦大学', college: 'TEST_COLLEGE_2', level: '硕士研究生', major: 'TEST_MAJOR_2',
      gpa: '3.6', classRanking: '前15%', start: '2023-09-01', end: '2026-06-30', schoolLocation: { province: '', city: '', district: '' },
    }),
  ]
  facts.internships = [experienceSchema.parse({
    id: 'INT_1', organization: 'TEST_COMPANY', role: 'TEST_ROLE', description: 'TEST_DUTY', start: '2022-07-01', end: '2022-09-30',
  })]
  facts.projects = [
    projectSchema.parse({ id: 'PROJECT_1', name: 'TEST_PROJECT_1', role: 'TEST_PROJECT_ROLE_1', responsibilities: '1. TEST_RESP_1\n2. TEST_RESP_2', description: 'TEST_DESC_1', start: '2022-03-01', end: '2022-08-31' }),
    projectSchema.parse({ id: 'PROJECT_2', name: 'TEST_PROJECT_2', role: 'TEST_PROJECT_ROLE_2', responsibilities: 'TEST_RESP_3\nTEST_RESP_4', description: 'TEST_DESC_2', start: '2023-03-01', end: '2023-08-31' }),
  ]
  facts.papers = [
    paperSchema.parse({ id: 'PAPER_1', title: 'TEST_PAPER_1', submissionChannel: 'CVPR', authorOrder: '第一作者', influenceFactor: '3.2' }),
    paperSchema.parse({ id: 'PAPER_2', title: 'TEST_PAPER_2', submissionChannel: 'EI', authorOrder: '通讯作者', influenceFactor: '1.1' }),
  ]
  facts.languages = [
    languageSchema.parse({ id: 'LANG_1', name: '英语', proficiency: '熟练', certificate: 'CET-6', score: '580' }),
    languageSchema.parse({ id: 'LANG_2', name: '日语', proficiency: '良好', certificate: 'JLPT N2' }),
  ]
  facts.awards = [awardSchema.parse({ id: 'AWARD_1', date: '2024-11-15', name: 'TEST_AWARD_NAME' })]
  facts.selfEvaluation = 'TEST_SELF_EVALUATION'
  return facts
}

async function withFixture(mode: 'blank' | 'existing', run: (page: import('playwright').Page) => Promise<void>) {
  const html = await readFile(new URL('../../fixtures/ctrip/application.html', import.meta.url), 'utf8')
  const script = await readFile(new URL('../../fixtures/ctrip/ctrip-fixture.js', import.meta.url), 'utf8')
  const bundle = await build({
    entryPoints: [new URL('../src/sites/ctrip/index.ts', import.meta.url).pathname],
    bundle: true, write: false, format: 'iife', globalName: 'ctripFixture', platform: 'browser',
  })
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage({ serviceWorkers: 'block' })
    await page.route('**/*', route => {
      const url = route.request().url()
      if (url.endsWith('ctrip-fixture.js')) return route.fulfill({ contentType: 'text/javascript; charset=utf-8', body: script })
      if (route.request().isNavigationRequest()) return route.fulfill({ contentType: 'text/html; charset=utf-8', body: html })
      return route.abort()
    })
    await page.goto(`${baseUrl}&mode=${mode}`)
    await page.addScriptTag({ content: bundle.outputFiles[0].text })
    await run(page)
  } finally {
    await browser.close()
  }
}

async function runAll(page: import('playwright').Page, facts: Profile): Promise<FixtureResult> {
  return page.evaluate(async factsValue => {
    const site = (window as unknown as { ctripFixture: { ctripSiteAdapter: typeof ctripSiteAdapter } }).ctripFixture.ctripSiteAdapter
    const fixture = (window as unknown as { __ctripFixture: { state: Record<string, unknown> } }).__ctripFixture
    const clicks = (window as unknown as { __ctripClicks: Record<string, number> }).__ctripClicks
    const signal = new AbortController().signal
    const actions: FixtureResult['actions'] = []
    let manual: FixtureResult['manual'] = []
    for (let turn = 0; turn < 300; turn++) {
      const snapshot = site.capture(document)
      const plan = site.plan(snapshot, factsValue)
      manual = plan.manualFields
      if (!plan.actions.length) return { ok: true, actions, manual, state: fixture.state, clicks, portals: document.querySelectorAll('.ant-select-dropdown,.ant-picker-dropdown').length }
      const action = plan.actions[0]
      const outcome = await site.execute(document, action, signal)
      actions.push({ type: action.type, fieldId: action.fieldId, status: outcome.status, reason: outcome.reason, verified: outcome.verified, mappingTier: outcome.mappingTier })
      if (!(outcome.status === 'filled' && outcome.verified)) {
        return { ok: false, actions, manual, state: fixture.state, clicks, portals: document.querySelectorAll('.ant-select-dropdown,.ant-picker-dropdown').length, failed: outcome }
      }
    }
    return { ok: false, actions, manual, state: fixture.state, clicks, portals: document.querySelectorAll('.ant-select-dropdown,.ant-picker-dropdown').length, failed: { status: 'failed', reason: 'loop_limit', verified: false } }
  }, facts) as Promise<FixtureResult>
}

test('携程已有值与已有记录保护，且按目标数只增不删', { skip }, async () => {
  await withFixture('existing', async page => {
    const facts = emptyProfile()
    facts.basic.fullName = 'TEST_NEW_NAME'
    const output = await page.evaluate(({ factsValue }) => {
      const site = (window as unknown as { ctripFixture: { ctripSiteAdapter: typeof ctripSiteAdapter } }).ctripFixture.ctripSiteAdapter
      const snapshot = site.capture(document)
      const plan = site.plan(snapshot, factsValue)
      return {
        detected: site.detect(document),
        groups: snapshot.repeatableGroups.map(group => ({ id: group.groupId, count: group.recordCount, add: !!group.addButtonId })),
        actionIds: plan.actions.map(action => `${action.type}:${action.fieldId}`),
        manual: plan.manualFields.map(item => `${item.fieldId}=${item.reason}`),
      }
    }, { factsValue: facts })
    assert.equal(output.detected, true)
    assert.deepEqual(output.groups.map(group => `${group.id}:${group.count}`), [
      'ctrip:education:1', 'ctrip:internships:1', 'ctrip:projects:1', 'ctrip:papers:1', 'ctrip:languages:1', 'ctrip:awards:2',
    ])
    assert.equal(output.actionIds.length, 0, '已有内容与空目标数不得产生覆盖或删除动作')
    assert.ok(output.manual.includes('ctrip:basic:0:name=existing_value_preserved'))
    assert.ok(output.manual.includes('ctrip:basic:0:mobile=existing_value_preserved'))
    assert.ok(output.manual.includes('ctrip:basic:0:email=existing_value_preserved'))
    assert.ok(output.manual.includes('ctrip:education:0:schoolName=existing_record_preserved'))
    assert.ok(output.manual.includes('ctrip:portfolio:0:file=file_metadata_local_only'))
  })
})

test('携程空白页按记录增栏并完成字段写入、联动和逐字段回读', { skip }, async () => {
  await withFixture('blank', async page => {
    const output = await runAll(page, blankFacts())
    assert.equal(output.ok, true, output.failed ? `${output.failed.reason} @ ${output.actions.at(-1)?.fieldId}` : undefined)
    assert.ok(output.actions.length > 50)
    assert.ok(output.actions.filter(item => item.type === 'add_record').length >= 9)
    assert.equal(output.clicks.save, 0)
    assert.equal(output.clicks.cancel, 0)
    assert.equal(output.clicks.delete, 0)
    assert.equal(output.clicks.upload, 0)
    assert.equal(output.portals, 0)

    const state = output.state as {
      basic: Record<string, string>
      education: Array<Record<string, string>>
      internships: Array<Record<string, string>>
      projects: Array<Record<string, string>>
      papers: Array<Record<string, string>>
      english: Record<string, string>
      languages: Array<Record<string, string>>
      awards: Array<Record<string, string>>
      self: Record<string, string>
    }
    assert.equal(state.basic.name, 'TEST_NAME')
    assert.equal(state.basic.idType, '身份证')
    assert.equal(state.basic.idNumber, 'TEST_ID_NUMBER')
    assert.equal(state.basic.mobile, '13800000000', '已确认手机号只写输入框，不点击保存或短信验证')
    assert.equal(state.basic.email, 'test@example.invalid', '已确认邮箱只写输入框，不点击保存或短信验证')
    assert.equal(state.education.length, 2)
    assert.equal(state.education[0].schoolName, '北京大学')
    assert.equal(state.education[0].highestDegree, '本科')
    assert.equal(state.education[0].gradeRank, '前10%')
    assert.deepEqual([state.education[0].startDate, state.education[0].endDate], ['2019-09-01', '2023-06-30'])
    assert.equal(state.education[1].highestDegree, '硕士', '硕士研究生应映射为页面硕士')
    assert.equal(state.education[1].gradeRank, '前20%', '前15%按页面档位保守归并到覆盖它的前20%')
    assert.equal(output.actions.find(item => item.fieldId === 'ctrip:education:1:gradeRank')?.mappingTier, 'normalized')
    assert.equal(state.internships.length, 1)
    assert.equal(state.internships[0].companyName, 'TEST_COMPANY')
    assert.equal(state.internships[0].jobDuties, 'TEST_DUTY')
    assert.equal(state.projects.length, 2)
    assert.equal(state.projects[0].duty, 'TEST_PROJECT_ROLE_1', '携程项目职责写项目角色，不写多行本人职责')
    assert.equal(state.projects[1].duty, 'TEST_PROJECT_ROLE_2')
    assert.equal(state.projects[1].projectDescription, 'TEST_DESC_2')
    assert.equal(state.papers.length, 2)
    assert.equal(state.papers[0].publicationChannel, '其他', 'CVPR 不在页面渠道中，回退其他')
    assert.equal(state.papers[0].authorOrder, '一作')
    assert.equal(state.papers[1].publicationChannel, 'EI')
    assert.equal(state.papers[1].authorOrder, '', '通讯作者无页面选项，保持人工')
    assert.equal(state.papers[0].paperLink, '', 'Web 无论文链接字段，不补造')
    assert.equal(state.english.languageType, '大学英语六级（CET-6）')
    assert.equal(state.english.languageLevel, '500~649', '580 分只在唯一区间内时降精度映射')
    assert.deepEqual(state.languages.map(item => [item.languageType, item.languageLevel]), [['英语', '进阶'], ['日语', '进阶']])
    assert.equal(state.awards.length, 1)
    assert.equal(state.awards[0].awardName, 'TEST_AWARD_NAME')
    assert.equal(state.self.evaluation, 'TEST_SELF_EVALUATION')

    const manual = new Map(output.manual.map(item => [item.fieldId, item.reason]))
    assert.equal(manual.get('ctrip:basic:0:mobile'), 'existing_value_preserved')
    assert.equal(manual.get('ctrip:basic:0:email'), 'existing_value_preserved')
    assert.equal(manual.get('ctrip:projects:0:duty'), 'existing_value_preserved')
    assert.equal(manual.get('ctrip:projects:1:duty'), 'existing_value_preserved')
    assert.ok(output.actions.some(item => item.fieldId === 'ctrip:projects:0:duty' && item.status === 'filled' && item.verified))
    assert.equal(manual.get('ctrip:papers:1:authorOrder'), 'page_option_not_found')
    assert.equal(manual.get('ctrip:portfolio:0:file'), 'file_metadata_local_only')
    assert.ok(output.actions.some(item => item.fieldId === 'ctrip:english:0:languageType' && item.status === 'filled' && item.verified))
    assert.ok(output.actions.some(item => item.fieldId === 'ctrip:english:0:languageLevel' && item.status === 'filled' && item.verified))
    assert.ok(output.actions.some(item => item.fieldId === 'ctrip:education:0:startDate' && item.status === 'filled' && item.verified))
  })
})

test('携程项目职责按项目角色写入，保留已有记录且不回退职责文本', { skip }, async () => {
  await withFixture('existing', async page => {
    const facts = emptyProfile()
    facts.projects = [
      projectSchema.parse({ id: 'PROJECT_EXISTING_TARGET', name: 'TEST_IGNORED', role: 'TEST_ROLE_OVERWRITE', responsibilities: 'TEST_RESP_OVERWRITE', start: '2021-03-01', end: '2021-08-31' }),
      projectSchema.parse({ id: 'PROJECT_ROLE', name: 'TEST_PROJECT_2', role: 'TEST_ROLE_MULTI', responsibilities: '1. TEST_RESP_A\n2. TEST_RESP_B', start: '2022-03-01', end: '2022-08-31' }),
      projectSchema.parse({ id: 'PROJECT_RESP_ONLY', name: 'TEST_PROJECT_3', responsibilities: '1. TEST_RESP_C\n2. TEST_RESP_D', start: '2023-03-01', end: '2023-08-31' }),
    ]
    const output = await page.evaluate(async factsValue => {
      const site = (window as unknown as { ctripFixture: { ctripSiteAdapter: typeof ctripSiteAdapter } }).ctripFixture.ctripSiteAdapter
      const fixture = (window as unknown as { __ctripFixture: { state: { projects: Array<{ duty: string }> } } }).__ctripFixture
      const clicks = (window as unknown as { __ctripClicks: Record<string, number> }).__ctripClicks
      const signal = new AbortController().signal
      for (let attempt = 0; attempt < 4; attempt++) {
        const plan = site.plan(site.capture(document), factsValue)
        const add = plan.actions.find(action => action.type === 'add_record' && action.fieldId === 'ctrip:add:projects')
        if (!add) break
        await site.execute(document, add, signal)
      }
      let plan = site.plan(site.capture(document), factsValue)
      const duty = plan.actions.find(action => action.fieldId === 'ctrip:projects:1:duty')!
      const outcome = await site.execute(document, duty, signal)
      plan = site.plan(site.capture(document), factsValue)
      return {
        outcome: `${outcome.status}/${outcome.reason}`,
        duties: fixture.state.projects.map(project => project.duty),
        manual: plan.manualFields.map(item => `${item.fieldId}=${item.reason}`),
        clicks,
      }
    }, facts)
    assert.equal(output.outcome, 'filled/verified')
    assert.deepEqual(output.duties, ['TEST_DUTY', 'TEST_ROLE_MULTI', ''])
    assert.ok(output.manual.includes('ctrip:projects:0:duty=existing_record_preserved'))
    assert.ok(output.manual.includes('ctrip:projects:2:duty=missing_confirmed_fact'))
    assert.equal(output.manual.some(item => item.endsWith('=unsupported_control')), false)
    assert.deepEqual(output.clicks, { save: 0, cancel: 0, delete: 0, upload: 0, consent: 0, sms: 0 })
  })
})

test('携程跨年代日期选年后继续选择月份并回读', { skip }, async () => {
  await withFixture('blank', async page => {
    const facts = emptyProfile()
    facts.projects = [projectSchema.parse({ id: 'PROJECT_OLD', name: 'TEST_PROJECT_OLD', role: 'TEST_ROLE', start: '2012-12-31', end: '2000-02-29' })]
    const output = await page.evaluate(async factsValue => {
      const site = (window as unknown as { ctripFixture: { ctripSiteAdapter: typeof ctripSiteAdapter } }).ctripFixture.ctripSiteAdapter
      const fixture = (window as unknown as { __ctripFixture: { state: { projects: Array<{ startDate: string; endDate: string }> } } }).__ctripFixture
      const clicks = (window as unknown as { __ctripClicks: Record<string, number> }).__ctripClicks
      const signal = new AbortController().signal
      let plan = site.plan(site.capture(document), factsValue)
      await site.execute(document, plan.actions.find(action => action.fieldId === 'ctrip:add:projects')!, signal)
      const outcomes: string[] = []
      for (const fieldId of ['ctrip:projects:0:startDate', 'ctrip:projects:0:endDate']) {
        plan = site.plan(site.capture(document), factsValue)
        const outcome = await site.execute(document, plan.actions.find(action => action.fieldId === fieldId)!, signal)
        outcomes.push(`${fieldId}=${outcome.status}/${outcome.reason}`)
      }
      return {
        outcomes,
        dates: fixture.state.projects.map(project => [project.startDate, project.endDate]),
        portals: document.querySelectorAll('.ant-select-dropdown,.ant-picker-dropdown').length,
        clicks,
      }
    }, facts)
    assert.deepEqual(output.outcomes, [
      'ctrip:projects:0:startDate=filled/verified',
      'ctrip:projects:0:endDate=filled/verified',
    ])
    assert.deepEqual(output.dates, [['2012-12-31', '2000-02-29']])
    assert.equal(output.portals, 0)
    assert.deepEqual(output.clicks, { save: 0, cancel: 0, delete: 0, upload: 0, consent: 0, sms: 0 })
  })
})

test('携程学校无匹配时使用自有添加学校面板并回读', { skip }, async () => {
  await withFixture('blank', async page => {
    const facts = emptyProfile()
    facts.education = [educationSchema.parse({
      id: 'EDU_CUSTOM', school: 'TEST_CUSTOM_UNIVERSITY', college: 'TEST_COLLEGE', level: '本科', major: 'TEST_MAJOR',
      gpa: '3.8', classRanking: '前10%', start: '2019-01-01', end: '2023-06-30', schoolLocation: { province: '', city: '', district: '' },
    })]
    const output = await page.evaluate(async factsValue => {
      const site = (window as unknown as { ctripFixture: { ctripSiteAdapter: typeof ctripSiteAdapter } }).ctripFixture.ctripSiteAdapter
      const fixture = (window as unknown as { __ctripFixture: { state: { education: Array<{ schoolName: string }> } } }).__ctripFixture
      const clicks = (window as unknown as { __ctripClicks: Record<string, number> }).__ctripClicks
      const signal = new AbortController().signal
      let snapshot = site.capture(document)
      let plan = site.plan(snapshot, factsValue)
      const add = plan.actions.find(action => action.fieldId === 'ctrip:add:education')!
      const addOutcome = await site.execute(document, add, signal)
      snapshot = site.capture(document)
      plan = site.plan(snapshot, factsValue)
      const school = plan.actions.find(action => action.fieldId === 'ctrip:education:0:schoolName')!
      const schoolOutcome = await site.execute(document, school, signal)
      return {
        add: `${addOutcome.status}/${addOutcome.reason}`,
        school: `${schoolOutcome.status}/${schoolOutcome.reason}`,
        verified: site.verify(document, school),
        schoolName: fixture.state.education[0].schoolName,
        portals: document.querySelectorAll('.ant-select-dropdown,.ant-picker-dropdown').length,
        clicks,
      }
    }, facts)
    assert.equal(output.add, 'filled/verified')
    assert.equal(output.school, 'filled/verified')
    assert.equal(output.verified, true)
    assert.equal(output.schoolName, 'TEST_CUSTOM_UNIVERSITY')
    assert.equal(output.portals, 0)
    assert.deepEqual(output.clicks, { save: 0, cancel: 0, delete: 0, upload: 0, consent: 0, sms: 0 })
  })
})

test('携程英语无成绩考试类型隐藏成绩字段且不生成动作', { skip }, async () => {
  await withFixture('blank', async page => {
    const facts = emptyProfile()
    facts.languages = [languageSchema.parse({ id: 'LANG_NO_EXAM', name: '英语', proficiency: '熟练', certificate: '无英语考试成绩' })]
    const output = await page.evaluate(async factsValue => {
      const site = (window as unknown as { ctripFixture: { ctripSiteAdapter: typeof ctripSiteAdapter } }).ctripFixture.ctripSiteAdapter
      const signal = new AbortController().signal
      let snapshot = site.capture(document)
      let plan = site.plan(snapshot, factsValue)
      const type = plan.actions.find(action => action.fieldId === 'ctrip:english:0:languageType')!
      const outcome = await site.execute(document, type, signal)
      snapshot = site.capture(document)
      plan = site.plan(snapshot, factsValue)
      return {
        outcome: `${outcome.status}/${outcome.reason}`,
        fieldIds: snapshot.fields.map(field => field.fieldId),
        actionIds: plan.actions.map(action => action.fieldId),
        manual: plan.manualFields.filter(item => item.fieldId.startsWith('ctrip:english:')).map(item => `${item.fieldId}=${item.reason}`),
        selected: document.querySelector('#basicInfo_englishAbility_languageType')?.closest('.ant-select')?.querySelector('.ant-select-selection-item')?.textContent || '',
      }
    }, facts)
    assert.equal(output.outcome, 'filled/verified')
    assert.ok(!output.fieldIds.includes('ctrip:english:0:languageLevel'))
    assert.ok(!output.actionIds.includes('ctrip:english:0:languageLevel'))
    assert.equal(output.selected, '无英语考试成绩')
    assert.equal(output.manual.some(item => item.endsWith('=page_option_not_found')), false)
  })
})

test('携程单字段写入失败不阻断其他分组，校验失败不触发保存', { skip }, async () => {
  await withFixture('blank', async page => {
    const facts = emptyProfile()
    facts.education = [educationSchema.parse({
      id: 'EDU_FAIL', school: '北京大学', college: 'TEST_COLLEGE_LONG', level: '本科', major: 'TEST_MAJOR',
      gpa: '3.8', classRanking: '前10%', start: '2019-09-01', end: '2023-06-30', schoolLocation: { province: '', city: '', district: '' },
    })]
    facts.projects = [projectSchema.parse({ id: 'PROJECT_OK', name: 'TEST_PROJECT_OK', responsibilities: 'TEST_RESP', start: '2022-03-01', end: '2022-08-31' })]
    const output = await page.evaluate(async factsValue => {
      const site = (window as unknown as { ctripFixture: { ctripSiteAdapter: typeof ctripSiteAdapter } }).ctripFixture.ctripSiteAdapter
      const fixture = (window as unknown as { __ctripFixture: { state: { projects: Array<{ projectName: string }> } } }).__ctripFixture
      const clicks = (window as unknown as { __ctripClicks: Record<string, number> }).__ctripClicks
      const signal = new AbortController().signal
      for (const group of ['education', 'projects']) {
        let snapshot = site.capture(document)
        let plan = site.plan(snapshot, factsValue)
        const add = plan.actions.find(action => action.fieldId === `ctrip:add:${group}`)!
        await site.execute(document, add, signal)
      }
      let snapshot = site.capture(document)
      let plan = site.plan(snapshot, factsValue)
      const college = plan.actions.find(action => action.fieldId === 'ctrip:education:0:collegeName')!
      const collegeInput = document.querySelector<HTMLInputElement>('#basicInfo_recruitEducationList_0_collegeName')!
      collegeInput.setAttribute('maxlength', '2')
      const failed = await site.execute(document, college, signal)
      const project = plan.actions.find(action => action.fieldId === 'ctrip:projects:0:projectName')!
      const succeeded = await site.execute(document, project, signal)
      collegeInput.value = ''
      collegeInput.dispatchEvent(new Event('input', { bubbles: true }))
      collegeInput.dispatchEvent(new Event('blur', { bubbles: true }))
      const errorItems = document.querySelectorAll('.ant-form-item-has-error').length
      return {
        failed: `${failed.status}/${failed.reason}`,
        succeeded: `${succeeded.status}/${succeeded.reason}`,
        collegeValue: collegeInput.value,
        projectName: fixture.state.projects[0].projectName,
        errorItems,
        explainCount: document.querySelectorAll('.ant-form-item-explain-error').length,
        clicks,
      }
    }, facts)
    assert.equal(output.failed, 'failed/value_too_long')
    assert.equal(output.succeeded, 'filled/verified')
    assert.equal(output.collegeValue, '')
    assert.equal(output.projectName, 'TEST_PROJECT_OK')
    assert.ok(output.errorItems > 0)
    assert.ok(output.explainCount > 0)
    assert.deepEqual(output.clicks, { save: 0, cancel: 0, delete: 0, upload: 0, consent: 0, sms: 0 })
  })
})
