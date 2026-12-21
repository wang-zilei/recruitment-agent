/** 验证美团校招简历的 MTD 控件采集、映射、增栏和逐字段回读。 */
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { build } from 'esbuild'
import { chromium } from 'playwright'
import { profileSchema, type FillAction, type PageSnapshot, type Profile } from '@recruitment/contracts'
import { meituanSiteAdapter } from '../src/sites/meituan'
import { companySiteAdapters } from '../src/sites'

const url = 'https://zhaopin.meituan.com/web/personal-center/resume-detail?type=campus&mode=edit'

function testProfile(): Profile {
  return profileSchema.parse({
    basic: {
      fullName: 'TEST_NAME', gender: '男', phone: '13800000000', email: 'test@example.invalid', idType: '居民身份证',
      idNumber: 'TEST_ID_NUMBER', currentLocation: { province: '北京市', city: '北京市', district: '' },
      nativePlace: { province: '', city: '', district: '' },
    },
    education: [{
      id: 'EDU_1', school: '测试大学', college: '测试学院', major: '测试专业', level: '本科', studyMode: '全日制统招',
      classRanking: '前20%', tutorName: '测试导师', labLevel: '国家级', laboratory: '测试实验室', researchDirection: '测试方向', start: '2020-09-01', end: '2024-06-30',
      schoolLocation: { province: '', city: '', district: '' },
    }],
    internships: [{
      id: 'INT_1', organization: '测试公司A', department: '测试部门A', role: '测试实习生', description: '测试实习内容', start: '2023-01-01', end: '2023-06-30',
    }],
    work: [{
      id: 'WORK_1', organization: '测试公司B', department: '测试部门B', role: '测试工程师', description: '测试工作内容', start: '2024-07-01', end: '至今',
    }],
    projects: [{
      id: 'PROJECT_1', name: '测试项目', role: '项目负责人', description: '项目描述', responsibilities: '项目职责', start: '2022-01-01', end: '2022-12-31', url: 'https://example.invalid/project',
    }],
    campusActivities: [{
      id: 'CAMPUS_1', name: '测试校园经历', role: '负责人', description: '校园经历描述', start: '2021-01-01', end: '2021-12-31',
    }],
    awards: [
      { id: 'HONOR_1', type: '荣誉称号', name: '测试荣誉', description: '测试荣誉描述' },
      { id: 'COMP_1', type: '竞赛奖项', name: 'ACM Final 金牌', level: '国家级' },
    ],
    certificates: [{ id: 'CERT_1', name: '测试证书' }],
    papers: [{ id: 'PAPER_1', title: '测试论文', venue: 'TEST_VENUE', authorOrder: '第一作者' }],
    languages: [{ id: 'LANG_1', name: '英语', proficiency: '熟练', certificate: '大学英语六级', score: '500' }],
    portfolio: [],
  })
}

async function fixtureBundle() {
  return build({
    entryPoints: [new URL('../src/sites/meituan/index.ts', import.meta.url).pathname],
    bundle: true, write: false, format: 'iife', globalName: 'meituanFixture', platform: 'browser',
  })
}

async function backgroundBundle() {
  return build({
    entryPoints: [new URL('../src/background.ts', import.meta.url).pathname],
    bundle: true, write: false, format: 'iife', globalName: 'meituanBackground', platform: 'browser',
  })
}

async function runFixture() {
  const html = await readFile(new URL('../../fixtures/meituan/application.html', import.meta.url), 'utf8')
  const bundle = await fixtureBundle()
  const browser = await chromium.launch()
  const target = await browser.newPage({ serviceWorkers: 'block' })
  await target.route('**/*', route => route.request().isNavigationRequest()
    ? route.fulfill({ contentType: 'text/html; charset=utf-8', body: html })
    : route.abort())
  await target.goto(url)
  await target.addScriptTag({ content: `${bundle.outputFiles[0].text}\nglobalThis.__name = fn => fn;` })
  return { browser, target }
}

test('美团只识别校招编辑态，并能采集 MTD 模块和控件', async () => {
  const { browser, target } = await runFixture()
  try {
    const output = await target.evaluate(() => {
      const site = (window as unknown as { meituanFixture: { meituanSiteAdapter: typeof meituanSiteAdapter } }).meituanFixture.meituanSiteAdapter
      const fixture = document.documentElement.cloneNode(true) as HTMLElement
      const editUrl = location.href
      history.replaceState({}, '', editUrl.replace('mode=edit', 'mode=view'))
      const viewDetected = site.detect(document)
      history.replaceState({}, '', editUrl.replace('type=campus', 'type=social'))
      const socialDetected = site.detect(document)
      history.replaceState({}, '', 'https://zhaopin.meituan.com/web/delivery-confirm?jobUnionId=TEST')
      const deliveryDetected = site.detect(document)
      history.replaceState({}, '', editUrl)
      return {
        detected: site.detect(document),
        viewDetected,
        socialDetected,
        deliveryDetected,
        platforms: (site.capture(document).sections || []).map(section => section.sectionId),
        fieldCount: site.capture(document).fields.length,
        hasSaveButton: !!fixture.querySelector('.save_btn'),
      }
    })
    assert.equal(output.detected, true)
    assert.equal(output.viewDetected, false)
    assert.equal(output.socialDetected, false)
    assert.equal(output.deliveryDetected, true)
    assert.ok(output.platforms.includes('basic'))
    assert.ok(output.platforms.includes('education'))
    assert.ok(output.fieldCount > 10)
    assert.equal(output.hasSaveButton, true)
  } finally {
    await browser.close()
  }
})

test('美团投递页注册为独立站点路由，不再进入通用层', () => {
  const routes = companySiteAdapters.filter(entry => entry.adapter === meituanSiteAdapter).map(entry => entry.url)
  assert.ok(routes.includes('https://zhaopin.meituan.com/web/personal-center/resume-detail'))
  assert.ok(routes.includes('https://zhaopin.meituan.com/web/delivery-confirm'))
})

test('美团 MTD Fixture 完成增栏、写入、联动展开和逐字段回读，且不点保存', async () => {
  const { browser, target } = await runFixture()
  try {
    const output = await target.evaluate(async profile => {
      const site = (window as unknown as { meituanFixture: { meituanSiteAdapter: typeof meituanSiteAdapter } }).meituanFixture.meituanSiteAdapter
      const controller = new AbortController()
      const attempted = new Set<string>()
      const outcomes: Array<{ fieldId: string; type: string; status: string; verified: boolean; reason?: string; mappingTier?: string; matchScore?: number; matchMargin?: number }> = []
      let snapshot: PageSnapshot = site.capture(document)
      let plan = site.plan(snapshot, profile as unknown as Profile)
      let queue: FillAction[] = plan.actions.slice()
      for (let index = 0; index < queue.length; index++) {
        const action = queue[index]
        if (attempted.has(action.actionId)) continue
        attempted.add(action.actionId)
        const result = await site.execute(document, action, controller.signal)
        outcomes.push({ fieldId: action.fieldId, type: action.type, ...result })
        if (result.status !== 'filled') throw new Error(`${action.fieldId}: ${result.reason}`)
        if (!site.verify(document, action)) throw new Error(`verify ${action.fieldId}`)
        if (result.verified && (action.type === 'add_record' || site.refreshAfterWrite)) {
          snapshot = site.capture(document)
          plan = site.plan(snapshot, profile as unknown as Profile)
          queue = plan.actions.filter(item => !attempted.has(item.actionId))
          index = -1
        }
      }
      const modules = (selector: string) => document.querySelectorAll(`${selector} > .model_list`).length
      return {
        sections: site.capture(document).sections.map(section => section.sectionId),
        outcomes,
        manual: site.plan(site.capture(document), profile as unknown as Profile).manualFields.map(item => item.reason),
        counts: {
          education: modules('.edu_experience_edit'),
          language: modules('.language_standard_edit'),
          work: modules('.work_experience_edit'),
          projects: modules('.project_experience_edit'),
          campus: modules('.campus_experience_edit'),
          honor: modules('.honor_edit'),
          certificate: modules('.certificate_edit'),
          paper: modules('.paper_edit'),
          competition: modules('.competition_edit'),
        },
        fixture: (window as unknown as { __fixture: { addClicks: number; saveClicks: number } }).__fixture,
      }
    }, testProfile())
    assert.ok(output.sections.includes('education'))
    assert.equal(output.counts.education, 1)
    assert.equal(output.counts.language, 1)
    assert.equal(output.counts.work, 2)
    assert.equal(output.counts.projects, 1)
    assert.equal(output.counts.campus, 1)
    assert.equal(output.counts.honor, 1)
    assert.equal(output.counts.certificate, 1)
    assert.equal(output.counts.paper, 1)
    assert.equal(output.counts.competition, 1)
    assert.ok(output.outcomes.some(item => item.type === 'add_record'))
    assert.ok(output.outcomes.some(item => item.type === 'set_date'))
    assert.ok(output.outcomes.some(item => item.type === 'select_option'))
    assert.ok(output.outcomes.filter(item => item.status === 'filled').length > 30)
    for (const suffix of ['education:0:collegeName', 'education:0:mentor', 'education:0:labLevelName', 'education:0:laboratory', 'education:0:scoreRankingName', 'language:0:examinationName', 'work:0:position', 'work:1:position']) {
      assert.equal(output.outcomes.find(item => item.fieldId.endsWith(suffix))?.status, 'filled', suffix)
    }
    assert.equal(output.outcomes.find(item => item.fieldId.endsWith('language:0:examinationName'))?.mappingTier, 'normalized')
    assert.equal(output.fixture.saveClicks, 0)
    assert.ok(output.manual.includes('missing_confirmed_fact'))
  } finally {
    await browser.close()
  }
})

test('美团实验室等级为无时不填写实验室名称', async () => {
  const { browser, target } = await runFixture()
  try {
    const output = await target.evaluate(profile => {
      const site = (window as unknown as { meituanFixture: { meituanSiteAdapter: typeof meituanSiteAdapter } }).meituanFixture.meituanSiteAdapter
      document.querySelector<HTMLElement>('.edu_experience_edit .list_add')!.click()
      profile.education[0].labLevel = '无'
      const plan = site.plan(site.capture(document), profile as unknown as Profile)
      return {
        level: plan.actions.find(action => action.fieldId.endsWith('education:0:labLevelName'))?.value,
        laboratoryAction: plan.actions.some(action => action.fieldId.endsWith('education:0:laboratory')),
        laboratoryManual: plan.manualFields.find(item => item.fieldId.endsWith('education:0:laboratory'))?.reason,
      }
    }, testProfile())
    assert.equal(output.level, '无')
    assert.equal(output.laboratoryAction, false)
    assert.equal(output.laboratoryManual, 'not_applicable')
  } finally {
    await browser.close()
  }
})

test('美团成绩排名按页面档位向上归并，不猜测原始百分比', async () => {
  const { browser, target } = await runFixture()
  try {
    const output = await target.evaluate(async profile => {
      const site = (window as unknown as { meituanFixture: { meituanSiteAdapter: typeof meituanSiteAdapter } }).meituanFixture.meituanSiteAdapter
      document.querySelector<HTMLElement>('.edu_experience_edit .list_add')!.click()
      profile.education[0].classRanking = '前15%'
      const plan = site.plan(site.capture(document), profile as unknown as Profile)
      const action = plan.actions.find(action => action.fieldId.endsWith('education:0:scoreRankingName'))!
      const outcome = await site.execute(document, action, new AbortController().signal)
      return { action, outcome }
    }, testProfile())
    assert.equal(output.action.value, '前20%')
    assert.equal(output.action.mappingTier, 'normalized')
    assert.equal(output.outcome.status, 'filled')
    assert.equal(output.outcome.mappingTier, 'normalized')
  } finally {
    await browser.close()
  }
})

test('美团覆盖姓名与同序教育记录，重采不重复写、不保存', async () => {
  const { browser, target } = await runFixture()
  try {
    const output = await target.evaluate(async profile => {
      const site = (window as unknown as { meituanFixture: { meituanSiteAdapter: typeof meituanSiteAdapter } }).meituanFixture.meituanSiteAdapter
      const name = document.querySelector<HTMLInputElement>('.base_info_edit input[placeholder="请输入你的真实姓名"]')!
      document.querySelector<HTMLElement>('.edu_experience_edit .list_add')!.click()
      const mentor = document.querySelector<HTMLInputElement>('.edu_experience_edit > .model_list input[placeholder="如无导师可填写无"]')!
      name.value = 'OLD_NAME'
      mentor.value = 'OLD_MENTOR'
      let writes = 0
      name.addEventListener('input', () => writes++)
      const snapshot = site.capture(document)
      const plan = site.plan(snapshot, profile as unknown as Profile)
      const signal = new AbortController().signal
      for (const id of ['basic:0:name', 'education:0:mentor', 'basic:0:name']) {
        const action = site.plan(site.capture(document), profile).actions.find(item => item.fieldId === `meituan:${id}`)!
        await site.execute(document, action, signal)
      }
      return {
        name: name.value, mentor: mentor.value, writes,
        hasSaveRecord: plan.actions.some(item => item.type === 'save_record'),
        actions: plan.actions.length,
      }
    }, testProfile())
    assert.equal(output.name, 'TEST_NAME')
    assert.equal(output.mentor, testProfile().education[0].tutorName)
    assert.equal(output.writes, 1)
    assert.equal(output.hasSaveRecord, false)
  } finally {
    await browser.close()
  }
})

test('美团本轮手填优先，下一轮允许覆盖', async () => {
  const { browser, target } = await runFixture()
  try {
    const action = await target.evaluate(profile => {
      const site = (window as unknown as { meituanFixture: { meituanSiteAdapter: typeof meituanSiteAdapter } }).meituanFixture.meituanSiteAdapter
      const run = (window as any).editRun = new AbortController()
      return site.plan(site.capture(document, run.signal), profile).actions.find(a => a.fieldId === 'meituan:basic:0:name')!
    }, testProfile())
    await target.locator('.base_info_edit input[placeholder="请输入你的真实姓名"]').fill('HAND_TYPED')
    const result = await target.evaluate(async action => {
      const site = (window as unknown as { meituanFixture: { meituanSiteAdapter: typeof meituanSiteAdapter } }).meituanFixture.meituanSiteAdapter
      const name = document.querySelector<HTMLInputElement>('.base_info_edit input[placeholder="请输入你的真实姓名"]')!
      const run = (window as any).editRun as AbortController
      site.capture(document, run.signal)
      const first = await site.execute(document, action, run.signal)
      run.abort()
      const kept = name.value
      site.capture(document)
      const next = await site.execute(document, action, new AbortController().signal)
      return { reason: first.reason, kept, verified: next.verified, value: name.value }
    }, action)
    assert.deepEqual(result, { reason: 'trusted_user_edit_before_write', kept: 'HAND_TYPED', verified: true, value: 'TEST_NAME' })
  } finally { await browser.close() }
})

test('美团隔离世界通过后台 MAIN world 执行 React 下拉处理器', async () => {
  const html = await readFile(new URL('../../fixtures/meituan/application.html', import.meta.url), 'utf8')
  const [siteBundle, workerBundle] = await Promise.all([fixtureBundle(), backgroundBundle()])
  const browser = await chromium.launch()
  try {
    const target = await browser.newPage({ serviceWorkers: 'block' })
    await target.route('**/*', route => route.request().isNavigationRequest()
      ? route.fulfill({ contentType: 'text/html; charset=utf-8', body: html })
      : route.abort())
    await target.goto(url)
    await target.addScriptTag({ content: `${siteBundle.outputFiles[0].text}\nglobalThis.__name = fn => fn;` })
    await target.addScriptTag({ content: `${workerBundle.outputFiles[0].text}\nglobalThis.__name = fn => fn;` })
    const output = await target.evaluate(async () => {
      const site = (window as unknown as { meituanFixture: { meituanSiteAdapter: typeof meituanSiteAdapter } }).meituanFixture.meituanSiteAdapter
      const worker = (window as unknown as { meituanBackground: { meituanPageAction: (payload: unknown) => Promise<{ handled: boolean }> } }).meituanBackground
      const add = document.querySelector<HTMLElement>('.edu_experience_edit .list_add')!
      add.click()
      const record = Array.from(document.querySelectorAll<HTMLElement>('.edu_experience_edit > .model_list')).at(-1)!
      const select = record.querySelector<HTMLElement>('.mtd-select')!
      Object.assign(select, {
        __reactInternalInstance$test: {
          memoizedProps: {
            onFetchData: async (filter: string) => [{ id: 'SCHOOL_1', name: filter }],
            onChange: (option: { name: string }) => {
              const label = select.querySelector<HTMLElement>('.mtd-select-filter-label')!
              label.textContent = option.name
              label.title = option.name
              label.classList.remove('mtd-select-filter-hint')
            },
          },
          return: null,
        },
      })
      ;(globalThis as unknown as { chrome: unknown }).chrome = {
        runtime: {
          id: 'test',
          sendMessage: async (message: { payload: unknown }) => ({ ok: true, data: await worker.meituanPageAction(message.payload) }),
        },
      }
      const snapshot = site.capture(document)
      const field = snapshot.fields.filter(item => item.sectionId === 'education' && item.name === 'school').at(-1)!
      const outcome = await site.execute(document, {
        actionId: 'bridge', fieldId: field.fieldId, type: 'select_option', value: '北京大学', source: { type: 'rule' }, confidence: 1, recordIndex: field.recordIndex,
      }, new AbortController().signal)
      return { outcome, selected: select.querySelector<HTMLElement>('.mtd-select-filter-label')?.getAttribute('title') }
    })
    assert.equal(output.outcome.status, 'filled')
    assert.equal(output.outcome.mappingTier, 'exact')
    assert.equal(output.selected, '北京大学')
  } finally {
    await browser.close()
  }
})

test('美团学院允许唯一候选的受控模糊匹配并记录映射证据', async () => {
  const html = await readFile(new URL('../../fixtures/meituan/application.html', import.meta.url), 'utf8')
  const [siteBundle, workerBundle] = await Promise.all([fixtureBundle(), backgroundBundle()])
  const browser = await chromium.launch()
  try {
    const target = await browser.newPage({ serviceWorkers: 'block' })
    await target.route('**/*', route => route.request().isNavigationRequest()
      ? route.fulfill({ contentType: 'text/html; charset=utf-8', body: html })
      : route.abort())
    await target.goto(url)
    await target.addScriptTag({ content: `${siteBundle.outputFiles[0].text}\nglobalThis.__name = fn => fn;` })
    await target.addScriptTag({ content: `${workerBundle.outputFiles[0].text}\nglobalThis.__name = fn => fn;` })
    const output = await target.evaluate(async () => {
      const site = (window as unknown as { meituanFixture: { meituanSiteAdapter: typeof meituanSiteAdapter } }).meituanFixture.meituanSiteAdapter
      const worker = (window as unknown as { meituanBackground: { meituanPageAction: (payload: unknown) => Promise<unknown> } }).meituanBackground
      document.querySelector<HTMLElement>('.edu_experience_edit .list_add')!.click()
      const record = Array.from(document.querySelectorAll<HTMLElement>('.edu_experience_edit > .model_list')).at(-1)!
      const item = Array.from(record.querySelectorAll<HTMLElement>('.mtd-form-item')).find(node => node.querySelector('.label')?.textContent?.includes('学院名称'))!
      const select = item.querySelector<HTMLElement>('.mtd-select')!
      select.classList.remove('mtd-select-disabled')
      Object.assign(select, {
        __reactInternalInstance$test: {
          memoizedProps: {
            onFetchData: async () => [{ id: 'COLLEGE_1', name: '计算机科学与技术学院' }, { id: 'COLLEGE_2', name: '软件学院' }],
            onChange: (option: { name: string }) => {
              const label = select.querySelector<HTMLElement>('.mtd-select-filter-label')!
              label.textContent = option.name
              label.title = option.name
              label.classList.remove('mtd-select-filter-hint')
            },
          },
          return: null,
        },
      })
      ;(globalThis as unknown as { chrome: unknown }).chrome = {
        runtime: {
          id: 'test',
          sendMessage: async (message: { payload: unknown }) => ({ ok: true, data: await worker.meituanPageAction(message.payload) }),
        },
      }
      const field = site.capture(document).fields.find(item => item.sectionId === 'education' && item.name === 'collegeName' && item.recordIndex === 0)!
      const outcome = await site.execute(document, {
        actionId: 'college-fuzzy', fieldId: field.fieldId, type: 'select_option', value: '计算机科学与技术系', source: { type: 'profile', path: 'education[].college' }, confidence: 1, recordIndex: 0,
      }, new AbortController().signal)
      return { outcome, selected: select.querySelector<HTMLElement>('.mtd-select-filter-label')?.getAttribute('title') }
    })
    assert.equal(output.outcome.status, 'filled')
    assert.equal(output.outcome.mappingTier, 'fuzzy')
    assert.ok((output.outcome.matchScore || 0) >= 0.8)
    assert.equal(output.selected, '计算机科学与技术学院')
  } finally {
    await browser.close()
  }
})

test('美团发表渠道无匹配时改选页面「其他」并记录 fallback_other', async () => {
  const { browser, target } = await runFixture()
  try {
    const output = await target.evaluate(async profile => {
      const site = (window as unknown as { meituanFixture: { meituanSiteAdapter: typeof meituanSiteAdapter } }).meituanFixture.meituanSiteAdapter
      document.querySelector<HTMLElement>('.paper_edit .list_add')!.click()
      profile.papers[0].venue = 'NOT_ON_PAGE_VENUE'
      profile.papers[0].submissionChannel = ''
      const plan = site.plan(site.capture(document), profile as unknown as Profile)
      const action = plan.actions.find(item => item.fieldId.endsWith('paper:0:thesisLevelName'))
      const outcome = action ? await site.execute(document, action, new AbortController().signal) : null
      const record = Array.from(document.querySelectorAll<HTMLElement>('.paper_edit > .model_list')).at(-1)!
      const item = Array.from(record.querySelectorAll<HTMLElement>('.mtd-form-item')).find(node => node.querySelector('.label')?.textContent?.includes('发表渠道'))!
      return {
        planned: !!action,
        outcome,
        selected: item.querySelector<HTMLElement>('.mtd-select-filter-label')?.getAttribute('title'),
        verified: action ? site.verify(document, action) : false,
      }
    }, testProfile())
    assert.equal(output.planned, true)
    assert.equal(output.outcome?.status, 'filled')
    assert.equal(output.outcome?.mappingTier, 'fallback_other')
    assert.equal(output.selected, '其他')
    assert.equal(output.verified, true)
  } finally {
    await browser.close()
  }
})

test('美团影响因子按页面格式写入，非法值保持人工', async () => {
  const { browser, target } = await runFixture()
  try {
    const output = await target.evaluate(async profile => {
      const site = (window as unknown as { meituanFixture: { meituanSiteAdapter: typeof meituanSiteAdapter } }).meituanFixture.meituanSiteAdapter
      document.querySelector<HTMLElement>('.paper_edit .list_add')!.click()
      profile.papers[0].influenceFactor = '三点五'
      const invalid = site.plan(site.capture(document), profile as unknown as Profile).manualFields.find(item => item.fieldId.endsWith('paper:0:influenceFactor'))?.reason
      profile.papers[0].influenceFactor = '3.512'
      const plan = site.plan(site.capture(document), profile as unknown as Profile)
      const action = plan.actions.find(item => item.fieldId.endsWith('paper:0:influenceFactor'))
      const outcome = action ? await site.execute(document, action, new AbortController().signal) : null
      const record = Array.from(document.querySelectorAll<HTMLElement>('.paper_edit > .model_list')).at(-1)!
      return { invalid, planned: !!action, outcome, value: record.querySelector<HTMLInputElement>('input[placeholder="请输入影响因子"]')?.value }
    }, testProfile())
    assert.equal(output.invalid, 'page_format_invalid')
    assert.equal(output.planned, true)
    assert.equal(output.outcome?.status, 'filled')
    assert.equal(output.value, '3.512')
  } finally {
    await browser.close()
  }
})

test('美团发表渠道优先使用投递渠道字段', async () => {
  const { browser, target } = await runFixture()
  try {
    const output = await target.evaluate(profile => {
      const site = (window as unknown as { meituanFixture: { meituanSiteAdapter: typeof meituanSiteAdapter } }).meituanFixture.meituanSiteAdapter
      document.querySelector<HTMLElement>('.paper_edit .list_add')!.click()
      profile.papers[0].venue = 'TEST_VENUE'
      profile.papers[0].submissionChannel = 'OTHER_VENUE'
      const action = site.plan(site.capture(document), profile as unknown as Profile).actions.find(item => item.fieldId.endsWith('paper:0:thesisLevelName'))
      return { value: action?.value, path: action?.source.path }
    }, testProfile())
    assert.equal(output.value, 'OTHER_VENUE')
    assert.equal(output.path, 'papers[].submissionChannel')
  } finally {
    await browser.close()
  }
})

test('美团描述框只写简历描述，不再拼接标签或成果', async () => {
  const { browser, target } = await runFixture()
  try {
    const output = await target.evaluate(profile => {
      const site = (window as unknown as { meituanFixture: { meituanSiteAdapter: typeof meituanSiteAdapter } }).meituanFixture.meituanSiteAdapter
      for (const selector of ['.work_experience_edit', '.project_experience_edit', '.campus_experience_edit']) document.querySelector<HTMLElement>(`${selector} .list_add`)!.click()
      profile.work[0].achievements = 'TEST_WORK_ACHIEVEMENTS'
      profile.projects[0].achievements = 'TEST_PROJECT_ACHIEVEMENTS'
      profile.campusActivities[0].achievements = 'TEST_CAMPUS_ACHIEVEMENTS'
      const plan = site.plan(site.capture(document), profile as unknown as Profile)
      const value = (suffix: string) => plan.actions.find(item => item.fieldId.endsWith(suffix))?.value
      return {
        work: value('work:0:workDescription'),
        project: value('projects:0:projectDescription'),
        campus: value('campus:0:experienceDescription'),
      }
    }, testProfile())
    assert.equal(output.work, '测试工作内容')
    assert.equal(output.project, '项目描述')
    assert.equal(output.campus, '校园经历描述')
    for (const value of [output.work, output.project, output.campus]) {
      assert.ok(!/：/.test(String(value)), String(value))
      assert.ok(!/ACHIEVEMENTS/.test(String(value)), String(value))
    }
  } finally {
    await browser.close()
  }
})
