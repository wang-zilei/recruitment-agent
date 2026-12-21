/** 验证百度简历页 brick + antd 混合表单的采集、映射、增栏、门控、控件写入和逐字段回读。 */
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { build } from 'esbuild'
import { chromium } from 'playwright'
import { fieldSnapshotSchema, pageSnapshotSchema, profileSchema, type Profile } from '@recruitment/contracts'
import { baiduSiteAdapter } from '../src/sites/baidu'

const url = 'https://talent.baidu.com/jobs/resume/create'

function profile(): Profile {
  return profileSchema.parse({
    basic: {
      fullName: 'TEST_NAME', gender: '男', phone: '13800000000', email: 'test@example.invalid', idType: '居民身份证',
      idNumber: 'TEST_ID_NUMBER', birthDate: '1999-01-01', nationality: '中国', wechat: 'TEST_WECHAT',
      targetLocations: '北京市', targetPosition: '产品经理',
      nativePlace: { province: '', city: '', district: '' }, currentLocation: { province: '', city: '', district: '' },
    },
    education: [
      { id: 'EDU_1', school: '北京邮电大学', college: 'TEST_COLLEGE', major: '计算机科学与技术', level: '本科', studyMode: '全日制统招', classRanking: '前10%', start: '2019-09-01', end: '2023-06-30', schoolLocation: { province: '北京市', city: '北京市', district: '' }, isHighestDegree: '' },
      { id: 'EDU_2', school: '北京大学', college: 'TEST_COLLEGE_2', major: '软件工程', level: '硕士研究生', studyMode: '全日制统招', classRanking: '前5%', start: '2023-09-01', end: '2026-06-30', schoolLocation: { province: '北京市', city: '北京市', district: '' }, isHighestDegree: '是' },
    ],
    work: [{ id: 'WORK_1', organization: 'TEST_ORG', department: 'TEST_DEPARTMENT', industry: '互联网', location: '北京市', role: 'TEST_ROLE', description: 'TEST_WORK_DESCRIPTION', start: '2021-07-01', end: '2023-08-31' }],
    internships: [{ id: 'INTERN_1', organization: 'TEST_INTERNSHIP_ORG', department: 'TEST_INTERNSHIP_DEPARTMENT', industry: '软件', location: '上海市', role: 'TEST_INTERNSHIP_ROLE', description: 'TEST_INTERNSHIP_DESCRIPTION', start: '2020-06-01', end: '2020-09-30' }],
    projects: [{ id: 'PROJECT_1', name: 'TEST_PROJECT', role: 'TEST_PROJECT_ROLE', description: 'TEST_PROJECT_DESCRIPTION', responsibilities: 'TEST_PROJECT_RESPONSIBILITIES', start: '2022-03-01', end: '2022-12-31', url: '' }],
    campusActivities: [], papers: [], patents: [], certificates: [], languages: [],
    portfolio: [{ id: 'PORTFOLIO_1', name: 'TEST_PORTFOLIO', url: 'https://example.invalid/portfolio', fileName: '', fileType: '', fileSize: 0 }],
    awards: [],
  })
}

function graduateProfile(): Profile {
  return profileSchema.parse({
    basic: {
      fullName: 'TEST_NAME', gender: '男', phone: '13800000000', email: 'test@example.invalid', idType: '居民身份证',
      idNumber: 'TEST_ID_NUMBER', birthDate: '1999-01-01', nationality: '中国', wechat: 'TEST_WECHAT',
      targetLocations: '北京市', targetPosition: '产品经理',
      nativePlace: { province: '', city: '', district: '' }, currentLocation: { province: '', city: '', district: '' },
    },
    education: [
      { id: 'EDU_1', school: '北京邮电大学', college: '', major: '计算机科学与技术', level: '本科', studyMode: '全日制统招', classRanking: '', majorRanking: '前10%', gpa: '4.8', isHighestDegree: '', start: '2019-09-01', end: '2023-06-30', schoolLocation: { province: '北京市', city: '北京市', district: '' } },
      { id: 'EDU_2', school: '北京大学', college: '', major: '软件工程', level: '硕士研究生', studyMode: '全日制统招', classRanking: '', majorRanking: '前5%', gpa: '3.8/4.0', isHighestDegree: '是', start: '2023-09-01', end: '2026-06-30', schoolLocation: { province: '北京市', city: '北京市', district: '' } },
    ],
    work: [{ id: 'WORK_1', organization: 'TEST_ORG', department: 'TEST_DEPARTMENT', industry: '互联网', location: '北京市', role: 'TEST_ROLE', description: 'TEST_WORK_DESCRIPTION', start: '2021-07-01', end: '2023-08-31' }],
    internships: [], projects: [], campusActivities: [], papers: [], patents: [], certificates: [], languages: [], portfolio: [],
    awards: [
      { id: 'AWARD_1', type: '', name: '国家励志奖学金', level: '', date: '', description: '' },
      { id: 'AWARD_2', type: '', name: '北师大研究生一等奖学金', level: '', date: '', description: '' },
      { id: 'AWARD_3', type: '', name: '河海大学优秀学生干部', level: '', date: '', description: '' },
      { id: 'AWARD_4', type: '', name: '某行业认证', level: '', date: '', description: '' },
    ],
  })
}

async function fixtureBundle() {
  return build({
    entryPoints: [new URL('../src/sites/baidu/index.ts', import.meta.url).pathname],
    bundle: true, write: false, format: 'iife', globalName: 'baiduFixture', platform: 'browser',
  })
}

async function runFixture(query = '') {
  const html = await readFile(new URL('../../fixtures/baidu/application.html', import.meta.url), 'utf8')
  const bundle = await fixtureBundle()
  const browser = await chromium.launch()
  const target = await browser.newPage({ serviceWorkers: 'block' })
  await target.route('**/*', route => route.request().isNavigationRequest()
    ? route.fulfill({ contentType: 'text/html; charset=utf-8', body: html })
    : route.abort())
  await target.goto(`${url}${query}`)
  await target.addScriptTag({ content: `${bundle.outputFiles[0].text}\nglobalThis.__name = fn => fn;` })
  return { browser, target }
}

test('百度只识别简历路由，并采集 brick/antd 控件、记录组与门控', async () => {
  const { browser, target } = await runFixture()
  try {
    await target.evaluate(facts => { (window as unknown as { __PROFILE__: unknown }).__PROFILE__ = facts }, profile())
    const output = await target.evaluate(() => {
      const site = (window as unknown as { baiduFixture: { baiduSiteAdapter: typeof baiduSiteAdapter } }).baiduFixture.baiduSiteAdapter
      const snapshot = site.capture(document)
      const plan = site.plan(snapshot, (window as unknown as { __PROFILE__: Profile }).__PROFILE__)
      return {
        detected: site.detect(document),
        fieldCount: snapshot.fields.length,
        groups: snapshot.repeatableGroups.map(group => `${group.sectionId}:${group.recordCount}:${group.addButtonId || 'none'}`),
        valuesLeaked: snapshot.fields.some(field => !!field.currentValue),
        hasEducationAdd: snapshot.fields.some(field => field.semanticRole === 'add_record' && field.sectionId === 'edu'),
        hasWorkGate: snapshot.fields.some(field => field.semanticRole === 'record_gate' && field.sectionId === 'work'),
        actionFields: plan.actions.map(action => `${action.type}:${action.fieldId}`),
        manualFields: plan.manualFields,
        recordTasks: plan.recordTasks,
      }
    })
    assert.equal(output.detected, true)
    assert.ok(output.fieldCount > 20)
    assert.ok(output.groups.some(group => group.startsWith('edu:1:')))
    assert.ok(output.groups.some(group => group.startsWith('work:1:')))
    assert.ok(output.groups.some(group => group.startsWith('project:1:')))
    assert.equal(output.valuesLeaked, false)
    assert.equal(output.hasEducationAdd, true)
    assert.equal(output.hasWorkGate, true)
    assert.ok(output.actionFields.includes('set_text:baidu:base:0:name'))
    assert.ok(output.actionFields.includes('set_text:baidu:base:0:mobile'))
    assert.ok(output.actionFields.includes('select_option:baidu:base:0:targetCity'))
    assert.ok(output.actionFields.includes('select_option:baidu:edu:0:school'))
    assert.ok(output.actionFields.includes('add_record:baidu:add:edu'))
    assert.ok(output.actionFields.includes('add_record:baidu:add:work'))
    assert.ok(output.manualFields.some(field => field.fieldId === 'baidu:base:0:photo' && field.reason === 'file_metadata_local_only'))
    assert.ok(output.manualFields.some(field => field.fieldId === 'baidu:base:0:interviewOnlineType' && field.reason === 'no_profile_source'))
    assert.ok(output.manualFields.some(field => field.fieldId === 'baidu:work:0:postPay' && field.reason === 'no_profile_source'))
    assert.ok((output.recordTasks || []).some(task => task.groupId === 'baidu:edu' && task.targetCount === 2))
  } finally {
    await browser.close()
  }
})

test('百度 Fixture 完成增栏、文本、单选、下拉、搜索下拉、自动完成与月区间写入并回读', async () => {
  const { browser, target } = await runFixture()
  try {
    await target.evaluate(facts => { (window as unknown as { __PROFILE__: unknown }).__PROFILE__ = facts }, profile())
    const output = await target.evaluate(async () => {
      const site = (window as unknown as { baiduFixture: { baiduSiteAdapter: typeof baiduSiteAdapter } }).baiduFixture.baiduSiteAdapter
      const facts = (window as unknown as { __PROFILE__: Profile }).__PROFILE__
      const signal = new AbortController().signal
      const results: Record<string, string> = {}
      const attempted = new Set<string>()
      for (let round = 0; round < 12; round++) {
        const snapshot = site.capture(document)
        const plan = site.plan(snapshot, facts)
        const pending = plan.actions.filter(action => !attempted.has(action.actionId))
        if (!pending.length) break
        for (const action of pending) {
          attempted.add(action.actionId)
          const outcome = await site.execute(document, action, signal)
          results[`${action.type}:${action.fieldId}`] = `${outcome.status}/${outcome.reason}`
        }
      }
      const value = (name: string) => document.querySelector<HTMLInputElement | HTMLTextAreaElement>(`[name="${name}"]`)?.value || ''
      const selected = (selector: string) => document.querySelector<HTMLElement>(selector)?.getAttribute('title') || ''
      const eduRecords = Array.from(document.querySelectorAll('#resume-edu-info > div')).filter(node => node.querySelector('.form-title__3jtv-'))
      const workRecords = Array.from(document.querySelectorAll('#resume-work-info > div')).filter(node => node.querySelector('.form-title__3jtv-'))
      const monthPair = (scope: Element) => Array.from(scope.querySelectorAll<HTMLInputElement>('.brick-date-picker input')).map(input => input.value)
      return {
        results,
        clicks: (window as unknown as { __baiduClicks: Record<string, number> }).__baiduClicks,
        name: value('name'), mobile: value('mobile'), email: value('email'),
        sex: selected('#resume-base-info .brick-radio-checked .brick-radio-label'),
        country: selected('#resume-base-info .brick-field:nth-child(3) .brick-select-selection-selected'),
        targetCity: selected('#resume-base-info .brick-field:nth-child(6) .brick-select-selection-selected'),
        targetPositionType: selected('#resume-base-info .brick-field:nth-child(7) .brick-select-selection-selected'),
        eduCount: eduRecords.length,
        edu0: {
          school: selected('#resume-edu-info .ant-select-selection-item'),
          months: monthPair(eduRecords[0]),
          academic: selected('#resume-edu-info .brick-select-selection-selected'),
          major: eduRecords[0].querySelector<HTMLInputElement>('.auto-complete__G0Iwi input')?.value || '',
        },
        edu1: {
          school: eduRecords[1]?.querySelector<HTMLElement>('.ant-select-selection-item')?.getAttribute('title') || '',
          months: eduRecords[1] ? monthPair(eduRecords[1]) : [],
        },
        workCount: workRecords.length,
        work0: { company: value('companyName0'), months: monthPair(workRecords[0]), industry: workRecords[0].querySelector<HTMLElement>('.brick-select-selection-selected')?.getAttribute('title') || '', desc: value('workDesc0') },
        work1: { company: value('companyName1'), months: workRecords[1] ? monthPair(workRecords[1]) : [] },
        project: { name: value('subjectName0'), role: value('position0'), desc: value('subjectDesc0'), duties: value('positionDesc0') },
        portfolio: { desc: value('portfolioDesc'), url: value('portfolioAddress') },
      }
    })
    for (const [key, outcome] of Object.entries(output.results)) assert.equal(outcome, 'filled/verified', key)
    assert.deepEqual(output.clicks, { save: 0, cancel: 0, consent: 0, upload: 0 })
    assert.equal(output.name, 'TEST_NAME')
    assert.equal(output.mobile, '13800000000')
    assert.equal(output.email, 'test@example.invalid')
    assert.equal(output.sex, '男')
    assert.equal(output.country, '中国')
    assert.equal(output.targetCity, '北京')
    assert.equal(output.targetPositionType, '产品')
    assert.equal(output.eduCount, 2)
    assert.equal(output.edu0.school, '北京邮电大学')
    assert.deepEqual(output.edu0.months, ['2019-09', '2023-06'])
    assert.equal(output.edu0.academic, '本科')
    assert.equal(output.edu0.major, '计算机科学与技术')
    assert.equal(output.edu1.school, '北京大学')
    assert.deepEqual(output.edu1.months, ['2023-09', '2026-06'])
    assert.equal(output.workCount, 2)
    assert.equal(output.work0.company, 'TEST_ORG')
    assert.deepEqual(output.work0.months, ['2021-07', '2023-08'])
    assert.equal(output.work0.industry, '互联网/电子商务')
    assert.equal(output.work0.desc, 'TEST_WORK_DESCRIPTION')
    assert.equal(output.work1.company, 'TEST_INTERNSHIP_ORG')
    assert.deepEqual(output.work1.months, ['2020-06', '2020-09'])
    assert.equal(output.project.name, 'TEST_PROJECT')
    assert.equal(output.project.role, 'TEST_PROJECT_ROLE')
    assert.equal(output.project.desc, 'TEST_PROJECT_DESCRIPTION')
    assert.equal(output.project.duties, 'TEST_PROJECT_RESPONSIBILITIES')
    assert.equal(output.portfolio.desc, 'TEST_PORTFOLIO')
    assert.equal(output.portfolio.url, 'https://example.invalid/portfolio')
  } finally {
    await browser.close()
  }
})

test('百度无工作经历时勾选门控并隐藏记录，且不点击任何禁止动作', async () => {
  const { browser, target } = await runFixture()
  try {
    const facts = profile()
    facts.work = []
    facts.internships = []
    await target.evaluate(value => { (window as unknown as { __PROFILE__: unknown }).__PROFILE__ = value }, facts)
    const output = await target.evaluate(async () => {
      const site = (window as unknown as { baiduFixture: { baiduSiteAdapter: typeof baiduSiteAdapter } }).baiduFixture.baiduSiteAdapter
      const profileValue = (window as unknown as { __PROFILE__: Profile }).__PROFILE__
      const signal = new AbortController().signal
      const snapshot = site.capture(document)
      const plan = site.plan(snapshot, profileValue)
      const gate = plan.actions.find(action => action.purpose === 'record_gate')
      const outcome = gate ? await site.execute(document, gate, signal) : null
      const after = site.capture(document)
      return {
        gateFieldId: gate?.fieldId,
        outcome: outcome ? `${outcome.status}/${outcome.reason}` : 'missing',
        verified: gate ? site.verify(document, gate) : false,
        workRecords: document.querySelectorAll('#resume-work-info .form-title__3jtv-').length,
        addButton: !!document.querySelector('#resume-work-info .add-one__afqKP'),
        workFields: after.fields.filter(field => field.sectionId === 'work' && !field.semanticRole).length,
        clicks: (window as unknown as { __baiduClicks: Record<string, number> }).__baiduClicks,
      }
    })
    assert.equal(output.gateFieldId, 'baidu:gate:work')
    assert.equal(output.outcome, 'filled/verified')
    assert.equal(output.verified, true)
    assert.equal(output.workRecords, 0)
    assert.equal(output.addButton, false)
    assert.equal(output.workFields, 0)
    assert.deepEqual(output.clicks, { save: 0, cancel: 0, consent: 0, upload: 0 })
  } finally {
    await browser.close()
  }
})

test('百度日期在键入无效时回退到月份面板并回读', async () => {
  const { browser, target } = await runFixture('?notypedate=1')
  try {
    await target.evaluate(facts => { (window as unknown as { __PROFILE__: unknown }).__PROFILE__ = facts }, profile())
    const output = await target.evaluate(async () => {
      const site = (window as unknown as { baiduFixture: { baiduSiteAdapter: typeof baiduSiteAdapter } }).baiduFixture.baiduSiteAdapter
      const facts = (window as unknown as { __PROFILE__: Profile }).__PROFILE__
      const signal = new AbortController().signal
      const snapshot = site.capture(document)
      const plan = site.plan(snapshot, facts)
      const action = plan.actions.find(item => item.fieldId === 'baidu:edu:0:edudate')!
      const outcome = await site.execute(document, action, signal)
      const inputs = Array.from(document.querySelectorAll<HTMLInputElement>('#resume-edu-info .brick-date-picker input'))
      return { outcome: `${outcome.status}/${outcome.reason}`, verified: site.verify(document, action), months: inputs.slice(0, 2).map(input => input.value), panels: document.querySelectorAll('.brick-date-picker-panel-wrapper').length }
    })
    assert.equal(output.outcome, 'filled/verified')
    assert.equal(output.verified, true)
    assert.deepEqual(output.months, ['2019-09', '2023-06'])
    assert.equal(output.panels, 0)
  } finally {
    await browser.close()
  }
})

test('百度连续成绩排名按页面实际候选保守归并并记录 mappingTier', async () => {
  const { browser, target } = await runFixture('?type=graduate')
  try {
    const output = await target.evaluate(async facts => {
      const site = (window as unknown as { baiduFixture: { baiduSiteAdapter: typeof baiduSiteAdapter } }).baiduFixture.baiduSiteAdapter
      facts.education[0].classRanking = '前15%'
      facts.education[0].majorRanking = ''
      const action = site.plan(site.capture(document), facts).actions.find(item => item.fieldId === 'baidu:edu:0:scoreRank')!
      const outcome = await site.execute(document, action, new AbortController().signal)
      return { value: action.value, outcome }
    }, profile())
    assert.equal(output.value, '前15%')
    assert.equal(output.outcome.status, 'filled')
    assert.equal(output.outcome.mappingTier, 'normalized')
    assert.equal(output.outcome.verifiedValue, '前20%')
  } finally {
    await browser.close()
  }
})

test('百度校招按候选归类获奖类型，名称缺失时落到该类型「其他」，GPA 写入且只在显式满分时推断分制', async () => {
  const { browser, target } = await runFixture('?type=graduate')
  try {
    await target.evaluate(facts => { (window as unknown as { __PROFILE__: unknown }).__PROFILE__ = facts }, graduateProfile())
    const output = await target.evaluate(async () => {
      const site = (window as unknown as { baiduFixture: { baiduSiteAdapter: typeof baiduSiteAdapter } }).baiduFixture.baiduSiteAdapter
      const facts = (window as unknown as { __PROFILE__: Profile }).__PROFILE__
      const signal = new AbortController().signal
      const results: Record<string, string> = {}
      const attempted = new Set<string>()
      // 与运行时一致：每次写入并回读通过后重新采集和规划。
      let queue = site.plan(site.capture(document), facts).actions.slice()
      for (let index = 0; index < queue.length; index++) {
        const action = queue[index]
        if (attempted.has(action.actionId)) continue
        attempted.add(action.actionId)
        const outcome = await site.execute(document, action, signal)
        results[`${action.type}:${action.fieldId}`] = `${outcome.status}/${outcome.reason}`
        if (outcome.status === 'filled' && outcome.verified) {
          queue = site.plan(site.capture(document), facts).actions.filter(item => !attempted.has(item.actionId))
          index = -1
        }
      }
      const awardRecords = Array.from(document.querySelectorAll('#resume-award-info > div')).filter(node => node.querySelector('.form-title__3jtv-'))
      const readAward = (record: Element) => ({
        type: record.querySelector('.brick-select-selection-selected')?.getAttribute('title') || '',
        name: record.querySelector('.brick-select-selection-selected:nth-of-type(1)')?.getAttribute('title') || '',
        nameText: record.querySelector<HTMLInputElement>('input:not([type="search"])')?.value || '',
        nameSelect: Array.from(record.querySelectorAll('.brick-select-selection-selected')).map(node => node.getAttribute('title') || ''),
      })
      const eduRecords = Array.from(document.querySelectorAll('#resume-edu-info > div')).filter(node => node.querySelector('.form-title__3jtv-'))
      const readEdu = (record: Element) => ({
        gpa: record.querySelector<HTMLInputElement>('[name^="gpa"]')?.value || '',
        selects: Array.from(record.querySelectorAll('.brick-select-selection-selected')).map(node => node.getAttribute('title') || ''),
      })
      return {
        results,
        awardCount: awardRecords.length,
        awards: awardRecords.map(readAward),
        edu: eduRecords.map(readEdu),
        graduateDate: document.querySelector<HTMLInputElement>('#resume-base-info .brick-date-picker input')?.value || '',
        academicGate: !!document.querySelector('#resume-academic-info .brick-checkbox-checked'),
        academicRecords: document.querySelectorAll('#resume-academic-info .form-title__3jtv-').length,
        clicks: (window as unknown as { __baiduClicks: Record<string, number> }).__baiduClicks,
      }
    })
    for (const [key, outcome] of Object.entries(output.results)) assert.equal(outcome, 'filled/verified', key)
    assert.equal(output.awardCount, 4)
    assert.equal(output.awards[0].nameSelect[0], '奖学金')
    assert.equal(output.awards[0].nameSelect[1], '国家励志奖学金')
    assert.equal(output.awards[1].nameSelect[0], '奖学金')
    assert.equal(output.awards[1].nameSelect[1], '其他')
    assert.equal(output.awards[2].nameSelect[0], '荣誉称号')
    assert.equal(output.awards[2].nameSelect[1], '其他')
    assert.equal(output.awards[3].nameSelect[0], '其他')
    assert.equal(output.awards[3].nameText, '某行业认证')
    assert.equal(output.edu[0].gpa, '4.8')
    assert.equal(output.edu[1].gpa, '3.8')
    assert.ok(output.edu[1].selects.includes('4分制'))
    assert.ok(!output.edu[0].selects.includes('4分制'))
    assert.equal(output.graduateDate, '2026-06')
    assert.equal(output.academicGate, true)
    assert.equal(output.academicRecords, 0)
    assert.deepEqual(output.clicks, { save: 0, cancel: 0, consent: 0, upload: 0 })
  } finally {
    await browser.close()
  }
})

test('百度对无候选、歧义候选、无法增栏和弹层打不开保持明确失败原因', async () => {
  const scenarios: Array<{ query: string; fieldId: string; type: 'select_option' | 'add_record'; value: string; expected: string }> = [
    { query: '', fieldId: 'baidu:edu:0:academic', type: 'select_option', value: '不存在的学历', expected: 'page_option_not_found' },
    { query: '?duplicate=edu.0.academic', fieldId: 'baidu:edu:0:academic', type: 'select_option', value: '本科', expected: 'ambiguous_option' },
    { query: '?noadd=edu', fieldId: 'baidu:add:edu', type: 'add_record', value: '', expected: 'record_add_unavailable' },
    { query: '?nopopup=brick', fieldId: 'baidu:edu:0:academic', type: 'select_option', value: '本科', expected: 'popup_not_opened' },
  ]
  for (const scenario of scenarios) {
    const { browser, target } = await runFixture(scenario.query)
    try {
      const outcome = await target.evaluate(async ({ fieldId, type, value }) => {
        const site = (window as unknown as { baiduFixture: { baiduSiteAdapter: typeof baiduSiteAdapter } }).baiduFixture.baiduSiteAdapter
        const signal = new AbortController().signal
        const result = await site.execute(document, { actionId: `probe:${fieldId}`, fieldId, type, value, source: { type: 'rule' }, confidence: 1 }, signal)
        return `${result.status}/${result.reason}`
      }, scenario)
      assert.equal(outcome, `failed/${scenario.expected}`, `${scenario.query}${scenario.fieldId}`)
    } finally {
      await browser.close()
    }
  }
})

test('百度重采后不重复写姓名，空简历不隐藏已有工作记录', async () => {
  const { browser, target } = await runFixture()
  try {
    const output = await target.evaluate(async facts => {
      const site = (window as unknown as { baiduFixture: { baiduSiteAdapter: typeof baiduSiteAdapter } }).baiduFixture.baiduSiteAdapter
      facts.work = []
      facts.internships = []
      const name = document.querySelector<HTMLInputElement>('[name="name"]')!
      const company = document.querySelector<HTMLInputElement>('[name="companyName0"]')!
      company.value = 'TEST_OLD_COMPANY'
      name.value = 'TEST_OLD_NAME'
      let writes = 0
      name.addEventListener('input', () => writes++)
      const signal = new AbortController().signal
      for (let i = 0; i < 2; i++) {
        const plan = site.plan(site.capture(document), facts)
        const action = plan.actions.find(item => item.fieldId === 'baidu:base:0:name')!
        await site.execute(document, action, signal)
      }
      return { writes, name: name.value, gate: site.plan(site.capture(document), facts).actions.some(item => item.fieldId === 'baidu:gate:work') }
    }, profile())
    assert.deepEqual(output, { writes: 1, name: 'TEST_NAME', gate: false })
  } finally { await browser.close() }
})

test('百度覆盖已有记录与姓名，保留上传和无来源字段', () => {
  const facts = profile()
  const field = (sectionId: string, recordIndex: number, key: string, label: string, controlType: 'text' | 'select' | 'file', signals: string[] = [], occupied = false) => fieldSnapshotSchema.parse({
    fieldId: `baidu:${sectionId}:${recordIndex}:${key}`, sectionId, recordIndex, label, controlType, occupied,
    evidence: { labelSource: 'adapter', labelCandidates: [{ source: 'adapter', text: label }], controlSignals: signals, confidence: 1 },
  })
  const snapshot = pageSnapshotSchema.parse({
    snapshotVersion: 1, capturedAt: '2026-12-09', page: { platform: 'baidu', url, hostname: 'talent.baidu.com', title: '百度校园招聘' },
    sections: [], repeatableGroups: [], fields: [
      field('edu', 0, 'major', '专业', 'text', ['baidu:existing_record']),
      field('base', 0, 'name', '姓名', 'text', [], true),
      field('base', 0, 'photo', '个人照片', 'file'),
      field('base', 0, 'interviewOnlineType', '可面试方式', 'select'),
      field('edu', 0, 'gpaType', 'GPA类型', 'select'),
    ],
  })
  const plan = baiduSiteAdapter.plan(snapshot, facts)
  assert.deepEqual(plan.actions.map(item => [item.fieldId, item.value]), [
    ['baidu:edu:0:major', facts.education[0].major], ['baidu:base:0:name', facts.basic.fullName],
  ])
  assert.ok(plan.manualFields.some(item => item.fieldId === 'baidu:base:0:photo' && item.reason === 'file_metadata_local_only'))
  assert.ok(plan.manualFields.some(item => item.fieldId === 'baidu:base:0:interviewOnlineType' && item.reason === 'no_profile_source'))
  assert.ok(plan.manualFields.some(item => item.fieldId === 'baidu:edu:0:gpaType' && item.reason === 'gpa_category_required'))
})
