/** 验证小红书校招投递页的路由、真实 DOM 采集、字段映射、增栏、控键写入和逐字段回读。 */
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { build } from 'esbuild'
import { chromium } from 'playwright'
import { profileSchema, type Profile } from '@recruitment/contracts'
import { xiaohongshuSiteAdapter } from '../src/sites/xiaohongshu'

const url = 'https://job.xiaohongshu.com/campus/position/22065/apply'

function profile(): Profile {
  return profileSchema.parse({
    basic: {
      fullName: 'TEST_NAME', gender: '男', phone: '13800000000', email: 'test@example.invalid', idType: '居民身份证',
      idNumber: '110101199805120009', birthDate: '1998-05-12', targetLocations: '上海市、杭州市', nationality: '中国', wechat: 'TEST_WECHAT',
      nativePlace: { province: '', city: '', district: '' }, currentLocation: { province: '', city: '', district: '' },
    },
    education: [
      {
        id: 'EDU_1', school: '测试大学', college: '测试学院', major: '测试专业', level: '本科', classRanking: '前10%',
        tutorName: '测试导师', laboratory: '测试实验室', researchDirection: '测试方向', start: '2016-09-01', end: '2020-06-30',
        schoolLocation: { province: '上海市', city: '上海市', district: '' }, isHighestDegree: '是',
      },
      {
        id: 'EDU_2', school: '测试研究生院', college: '测试研究院', major: '测试专业二', level: '硕士研究生', classRanking: '前15%',
        start: '2020-09-01', end: '2023-06-30', schoolLocation: { province: '北京市', city: '北京市', district: '' },
      },
    ],
    work: [{ id: 'WORK_1', organization: 'TEST_ORG', department: 'TEST_DEPARTMENT', role: 'TEST_ROLE', description: 'TEST_WORK_DESCRIPTION', start: '2021-07-01', end: '2023-08-31' }],
    internships: [{ id: 'INTERN_1', organization: 'TEST_INTERN_ORG', department: 'TEST_INTERN_DEPARTMENT', role: 'TEST_INTERN_ROLE', description: 'TEST_INTERN_DESCRIPTION', start: '2020-07-01', end: '2020-09-30' }],
    projects: [{ id: 'PROJECT_1', name: 'TEST_PROJECT', url: 'https://github.com/example/project' }],
    campusActivities: [], papers: [], patents: [], certificates: [], languages: [],
    portfolio: [
      { id: 'PORTFOLIO_1', name: 'GitHub', url: 'https://github.com/example/one', fileName: '', fileType: '', fileSize: 0 },
      { id: 'PORTFOLIO_2', name: '个人作品集', url: 'https://example.invalid/portfolio', fileName: '', fileType: '', fileSize: 0 },
      { id: 'PORTFOLIO_3', name: 'https://github.com/example/two', url: '', fileName: '', fileType: '', fileSize: 0 },
      { id: 'PORTFOLIO_4', name: 'GitHub', url: 'https://github.com/example/three', fileName: '', fileType: '', fileSize: 0 },
      { id: 'PORTFOLIO_5', name: '普通作品', url: 'https://example.invalid/github.com/fake', fileName: '', fileType: '', fileSize: 0 },
    ],
    awards: [
      { id: 'AWARD_1', type: '竞赛', name: 'ACM国际大学生程序设计竞赛（ICPC）', level: '金牌', date: '2022-10-15', description: 'TEST_AWARD_DESCRIPTION' },
      { id: 'AWARD_2', type: '奖学金', name: '国家奖学金', level: '', date: '', description: '' },
    ],
  })
}

async function fixtureBundle() {
  return build({
    entryPoints: [new URL('../src/sites/xiaohongshu/index.ts', import.meta.url).pathname],
    bundle: true, write: false, format: 'iife', globalName: 'xiaohongshuFixture', platform: 'browser',
  })
}

async function runFixture(query = '') {
  const html = await readFile(new URL('../../fixtures/xiaohongshu/application.html', import.meta.url), 'utf8')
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

test('小红书只识别目标校招投递页，并只读采集真实分区、记录与人工边界', async () => {
  const { browser, target } = await runFixture()
  try {
    const output = await target.evaluate(facts => {
      const site = (window as unknown as { xiaohongshuFixture: { xiaohongshuSiteAdapter: typeof xiaohongshuSiteAdapter } }).xiaohongshuFixture.xiaohongshuSiteAdapter
      const snapshot = site.capture(document)
      const plan = site.plan(snapshot, facts)
      const wrongPathBefore = site.detect(document)
      history.replaceState(null, '', '/login')
      const wrongPath = site.detect(document)
      return {
        detected: wrongPathBefore,
        wrongPath,
        sections: snapshot.sections.map(section => section.sectionId),
        groups: snapshot.repeatableGroups.map(group => ({ section: group.sectionId, count: group.recordCount, add: group.addButtonId })),
        fieldCount: snapshot.fields.length,
        currentValuesEmpty: snapshot.fields.every(field => field.currentValue === ''),
        certificateTypeOptions: snapshot.fields.find(field => field.fieldId.endsWith(':certificateType'))?.options.map(option => option.label),
        awardOptions: snapshot.fields.find(field => field.fieldId === 'xiaohongshu:awards:0:name')?.options.length,
        mobile: snapshot.fields.find(field => field.fieldId === 'xiaohongshu:basic:0:mobile'),
        actionFields: plan.actions.map(action => action.fieldId),
        manual: plan.manualFields,
        addButtons: snapshot.fields.filter(field => field.semanticRole === 'add_record').map(field => field.label),
        loginDetected: (() => { document.querySelector('form.ant-form')?.remove(); return site.detect(document) })(),
      }
    }, profile())
    assert.equal(output.detected, true)
    assert.equal(output.wrongPath, false)
    assert.equal(output.loginDetected, false)
    assert.deepEqual(output.sections, ['resume', 'application', 'referral', 'basic', 'education', 'work', 'awards', 'attachments', 'adjustment'])
    assert.equal(output.groups.find(group => group.section === 'education')?.count, 1)
    assert.equal(output.groups.find(group => group.section === 'work')?.count, 0)
    assert.equal(output.groups.find(group => group.section === 'awards')?.count, 1)
    assert.equal(output.groups.find(group => group.section === 'work')?.add, 'xiaohongshu:add:work')
    assert.equal(output.currentValuesEmpty, true)
    assert.equal(output.certificateTypeOptions?.length, 3)
    assert.equal(output.awardOptions, 23)
    assert.equal(output.mobile?.editable, false)
    assert.equal(output.mobile?.occupied, true)
    assert.ok(output.actionFields.includes('xiaohongshu:application:0:workplaceIntentionList'))
    assert.ok(output.actionFields.includes('xiaohongshu:basic:0:certificateType'))
    assert.ok(!output.actionFields.includes('xiaohongshu:basic:0:mobile'))
    assert.ok(!output.actionFields.includes('xiaohongshu:adjustment:0:allowAdjustment'))
    assert.ok(output.manual.some(item => item.fieldId === 'xiaohongshu:basic:0:mobile' && item.reason === 'not_editable'))
    assert.ok(output.manual.some(item => item.fieldId === 'xiaohongshu:adjustment:0:allowAdjustment' && item.reason === 'user_application_answer_required'))
    assert.ok(output.manual.some(item => item.fieldId === 'xiaohongshu:attachments:0:attachmentUrl' && item.reason === 'file_metadata_local_only'))
    assert.ok(output.manual.some(item => item.fieldId === 'xiaohongshu:referral:0:referralCode' && item.reason === 'no_profile_source'))
    assert.deepEqual(output.addButtons, ['添加教育经历', '添加实习经历', '添加竞赛/奖项'])
  } finally {
    await browser.close()
  }
})

test('小红书 Fixture 完成基础信息、教育/工作/奖项增栏、动态名次和逐字段回读', async () => {
  const { browser, target } = await runFixture()
  try {
    const output = await target.evaluate(async facts => {
      const site = (window as unknown as { xiaohongshuFixture: { xiaohongshuSiteAdapter: typeof xiaohongshuSiteAdapter } }).xiaohongshuFixture.xiaohongshuSiteAdapter
      const signal = new AbortController().signal
      let snapshot = site.capture(document)
      let plan = site.plan(snapshot, facts)
      const attempted = new Set<string>()
      const log: Array<{ fieldId: string; type: string; status: string; reason: string; verified: boolean; mappingTier?: string }> = []
      for (let step = 0; step < 100; step += 1) {
        const action = plan.actions.find(item => !attempted.has(item.actionId))
        if (!action) break
        attempted.add(action.actionId)
        const outcome = await site.execute(document, action, signal)
        log.push({ fieldId: action.fieldId, type: action.type, status: outcome.status, reason: outcome.reason, verified: outcome.verified, mappingTier: outcome.mappingTier })
        if (outcome.status === 'filled' && outcome.verified && action.type === 'add_record') {
          snapshot = site.capture(document)
          plan = site.plan(snapshot, facts)
        }
      }
      const value = (selector: string) => (document.querySelector<HTMLInputElement | HTMLTextAreaElement>(selector)?.value || '')
      const values = (selector: string) => [...document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(selector)].map(node => node.value)
      const selected = (selector: string) => [...document.querySelectorAll(selector)].map(node => node.textContent?.trim() || '')
      return {
        log,
        counts: {
          education: document.querySelectorAll('[data-record^="education-"]').length,
          work: document.querySelectorAll('[data-record^="work-"]').length,
          awards: document.querySelectorAll('[data-record^="awards-"]').length,
        },
        values: {
          name: value('#form_item_name'), certificateNo: value('#form_item_certificateNo_input'), birthday: value('#form_item_birthday'),
          gender: selected('[data-select-id="form_item_gender"] .ant-select-selection-item'),
          cities: selected('[data-select-id="form_item_intentionVoList_0_workplaces"] .ant-select-selection-item'),
          eduStart: value('[data-record="education-0"] input[placeholder="入学时间"]'),
          eduEnd: value('[data-record="education-0"] input[placeholder="毕业时间"]'),
          eduDegree: selected('[data-select-id="form_item_resumeVo_resumeEducationInfo_0_degree"] .ant-select-selection-item'),
          scoreRank0: selected('[data-select-id="form_item_resumeVo_resumeEducationInfo_0_scoreRank"] .ant-select-selection-item'),
          scoreRank1: selected('[data-select-id="form_item_resumeVo_resumeEducationInfo_1_scoreRank"] .ant-select-selection-item'),
          school: value('#form_item_resumeVo_resumeEducationInfo_0_schoolName'),
          school1: value('#form_item_resumeVo_resumeEducationInfo_1_schoolName'),
          work0Company: value('[data-record="work-0"] input[id$="companyName"]'),
          work0Nature: selected('[data-record="work-0"] .ant-select-selection-item'),
          work1Company: value('[data-record="work-1"] input[id$="companyName"]'),
          work1Nature: selected('[data-record="work-1"] .ant-select-selection-item'),
          awards0Name: values('[data-record="awards-0"] input[type="search"]')[0] || '',
          awards0Rank: values('[data-record="awards-0"] input[type="search"]')[1] || '',
          awards1Name: values('[data-record="awards-1"] input[type="search"]')[0] || '',
          workLink: value('#form_item_workLink'),
        },
        rankTier1: log.find(item => item.fieldId === 'xiaohongshu:education:1:scoreRank')?.mappingTier,
        popups: document.querySelectorAll('.ant-select-dropdown,.ant-picker-dropdown').length,
        clicks: (window as unknown as { __xiaohongshuClicks: Record<string, number> }).__xiaohongshuClicks,
      }
    }, profile())
    assert.equal(output.log.filter(item => item.status !== 'filled' || !item.verified).length, 0, JSON.stringify(output.log.filter(item => item.status !== 'filled')))
    assert.equal(output.log.filter(item => item.type === 'add_record').length, 4)
    assert.deepEqual(output.counts, { education: 2, work: 2, awards: 2 })
    assert.equal(output.values.name, 'TEST_NAME')
    assert.equal(output.values.certificateNo, '110101199805120009')
    assert.equal(output.values.birthday, '1998-05')
    assert.deepEqual(output.values.gender, ['男'])
    assert.deepEqual(output.values.cities, ['上海市'])
    assert.equal(output.values.eduStart, '2016-09')
    assert.equal(output.values.eduEnd, '2020-06')
    assert.deepEqual(output.values.eduDegree, ['本科'])
    assert.deepEqual(output.values.scoreRank0, ['TOP10%'])
    assert.deepEqual(output.values.scoreRank1, ['TOP20%'])
    assert.equal(output.rankTier1, 'normalized')
    assert.equal(output.values.school, '测试大学')
    assert.equal(output.values.school1, '测试研究生院')
    assert.equal(output.values.work0Company, 'TEST_ORG')
    assert.deepEqual(output.values.work0Nature, ['全职'])
    assert.equal(output.values.work1Company, 'TEST_INTERN_ORG')
    assert.deepEqual(output.values.work1Nature, ['实习'])
    assert.equal(output.values.awards0Name, 'ACM国际大学生程序设计竞赛（ICPC）')
    assert.equal(output.values.awards0Rank, '金牌')
    assert.equal(output.values.awards1Name, '国家奖学金')
    assert.equal(output.values.workLink, 'https://github.com/example/one\nhttps://example.invalid/portfolio\nhttps://github.com/example/two\nhttps://github.com/example/three\nhttps://example.invalid/github.com/fake\nhttps://github.com/example/project')
    assert.equal(output.popups, 0)
    assert.deepEqual(output.clicks, { submit: 0, save: 0, upload: 0, delete: 0, consent: 0, cancel: 0, add: 4 })
  } finally {
    await browser.close()
  }
})

test('小红书 AutoComplete 无候选时先写后回读，强制候选的控件清空后转人工', async () => {
  const facts = profile()
  facts.awards = [{ id: 'AWARD_CUSTOM', type: '竞赛', name: '测试专项奖学金', level: '测试特别名次', date: '', description: '' }]
  {
    const { browser, target } = await runFixture()
    try {
      const output = await target.evaluate(async facts => {
        const site = (window as unknown as { xiaohongshuFixture: { xiaohongshuSiteAdapter: typeof xiaohongshuSiteAdapter } }).xiaohongshuFixture.xiaohongshuSiteAdapter
        const signal = new AbortController().signal
        const plan = site.plan(site.capture(document), facts)
        const name = plan.actions.find(action => action.fieldId === 'xiaohongshu:awards:0:name')
        const rank = plan.actions.find(action => action.fieldId === 'xiaohongshu:awards:0:rank')
        const nameOutcome = name ? await site.execute(document, name, signal) : null
        const rankOutcome = rank ? await site.execute(document, rank, signal) : null
        return {
          nameManual: plan.manualFields.find(item => item.fieldId === 'xiaohongshu:awards:0:name')?.reason,
          rankManual: plan.manualFields.find(item => item.fieldId === 'xiaohongshu:awards:0:rank')?.reason,
          nameValue: name?.value,
          rankValue: rank?.value,
          nameOutcome: nameOutcome ? `${nameOutcome.status}/${nameOutcome.reason}` : 'missing',
          rankOutcome: rankOutcome ? `${rankOutcome.status}/${rankOutcome.reason}` : 'missing',
          inputs: [...document.querySelectorAll<HTMLInputElement>('[data-record="awards-0"] input[type="search"]')].map(input => input.value),
          popups: document.querySelectorAll('.ant-select-dropdown,.ant-picker-dropdown').length,
        }
      }, facts)
      assert.equal(output.nameManual, undefined)
      assert.equal(output.rankManual, undefined)
      assert.equal(output.nameValue, '测试专项奖学金')
      assert.equal(output.rankValue, '测试特别名次')
      assert.equal(output.nameOutcome, 'filled/verified')
      assert.equal(output.rankOutcome, 'filled/verified')
      assert.deepEqual(output.inputs, ['测试专项奖学金', '测试特别名次'])
      assert.equal(output.popups, 0)
    } finally {
      await browser.close()
    }
  }
  for (const [strictKey, expectedName, expectedRank, expectedInputs] of [
    ['awardName', 'failed/page_option_not_found', 'not_run', ['', '']],
    ['awardRank', 'filled/verified', 'failed/page_option_not_found', ['测试专项奖学金', '']],
  ] as const) {
    const { browser, target } = await runFixture(`?strictAward=${strictKey}`)
    try {
      const output = await target.evaluate(async facts => {
        const site = (window as unknown as { xiaohongshuFixture: { xiaohongshuSiteAdapter: typeof xiaohongshuSiteAdapter } }).xiaohongshuFixture.xiaohongshuSiteAdapter
        const signal = new AbortController().signal
        const plan = site.plan(site.capture(document), facts)
        const name = plan.actions.find(action => action.fieldId === 'xiaohongshu:awards:0:name')
        const rank = plan.actions.find(action => action.fieldId === 'xiaohongshu:awards:0:rank')
        const nameOutcome = name ? await site.execute(document, name, signal) : null
        const rankOutcome = nameOutcome?.status === 'filled' && rank ? await site.execute(document, rank, signal) : null
        return {
          nameOutcome: nameOutcome ? `${nameOutcome.status}/${nameOutcome.reason}` : 'missing',
          rankOutcome: rankOutcome ? `${rankOutcome.status}/${rankOutcome.reason}` : 'not_run',
          inputs: [...document.querySelectorAll<HTMLInputElement>('[data-record="awards-0"] input[type="search"]')].map(input => input.value),
        }
      }, facts)
      assert.equal(output.nameOutcome, expectedName)
      assert.equal(output.rankOutcome, expectedRank)
      assert.deepEqual(output.inputs, expectedInputs)
    } finally {
      await browser.close()
    }
  }
})

test('小红书单文本框把换行折叠成空格时回读失败，不把多条链接误记成功', async () => {
  const { browser, target } = await runFixture('?collapseWorkLink=1')
  try {
    const output = await target.evaluate(async facts => {
      const site = (window as unknown as { xiaohongshuFixture: { xiaohongshuSiteAdapter: typeof xiaohongshuSiteAdapter } }).xiaohongshuFixture.xiaohongshuSiteAdapter
      const signal = new AbortController().signal
      document.querySelector<HTMLTextAreaElement>('#form_item_workLink')!.value = 'https://example.invalid/old'
      const plan = site.plan(site.capture(document), facts)
      const workLink = plan.actions.find(action => action.fieldId === 'xiaohongshu:attachments:0:workLink')
      const outcome = workLink ? await site.execute(document, workLink, signal) : null
      return {
        value: workLink?.value,
        outcome: outcome ? `${outcome.status}/${outcome.reason}` : 'missing',
        restored: (document.querySelector<HTMLTextAreaElement>('#form_item_workLink')?.value || ''),
      }
    }, profile())
    assert.equal(output.value, 'https://github.com/example/one\nhttps://example.invalid/portfolio\nhttps://github.com/example/two\nhttps://github.com/example/three\nhttps://example.invalid/github.com/fake\nhttps://github.com/example/project')
    assert.equal(output.outcome, 'failed/readback_mismatch')
    assert.equal(output.restored, 'https://example.invalid/old')
  } finally {
    await browser.close()
  }
})

test('小红书单文本框合并单个字段和全简历中的多条 GitHub 链接并去重', async () => {
  const facts = profile()
  facts.portfolio = [
    { id: 'PORTFOLIO_A', name: 'GitHub 作品', url: 'https://github.com/example/one，https://github.com/example/two, https://github.com/example/three', fileName: '', fileType: '', fileSize: 0 },
    { id: 'PORTFOLIO_B', name: 'github.com/example/four', url: '', fileName: '', fileType: '', fileSize: 0 },
    { id: 'PORTFOLIO_X', name: '普通作品', url: '', fileName: '', fileType: '', fileSize: 0 },
  ]
  facts.projects = [{ id: 'PROJECT_A', name: 'TEST_PROJECT', description: '仓库：https://github.com/example/five；重复 https://github.com/example/one', url: '', start: '', end: '', role: '', responsibilities: '', achievements: '' }]
  facts.work = [{ ...facts.work[0], id: 'WORK_GH', description: '资料 https://github.com/example/six' }]
  facts.selfEvaluation = '主页 github.com/example/seven；假链接 https://example.invalid/github.com/fake'
  const expected = 'https://github.com/example/one\nhttps://github.com/example/two\nhttps://github.com/example/three\ngithub.com/example/four\nhttps://github.com/example/five\nhttps://github.com/example/six\ngithub.com/example/seven'
  const { browser, target } = await runFixture()
  try {
    const output = await target.evaluate(async facts => {
      const site = (window as unknown as { xiaohongshuFixture: { xiaohongshuSiteAdapter: typeof xiaohongshuSiteAdapter } }).xiaohongshuFixture.xiaohongshuSiteAdapter
      const signal = new AbortController().signal
      const plan = site.plan(site.capture(document), facts)
      const workLink = plan.actions.find(action => action.fieldId === 'xiaohongshu:attachments:0:workLink')
      const outcome = workLink ? await site.execute(document, workLink, signal) : null
      return {
        actionValue: workLink?.value,
        outcome: outcome ? `${outcome.status}/${outcome.reason}` : 'missing',
        textarea: document.querySelector<HTMLTextAreaElement>('#form_item_workLink')?.value || '',
      }
    }, facts)
    assert.equal(output.actionValue, expected)
    assert.equal(output.outcome, 'filled/verified')
    assert.equal(output.textarea, expected)
  } finally {
    await browser.close()
  }
})

test('小红书单文本框合并全部作品和项目链接，不按域名过滤明确链接字段', async () => {
  const facts = profile()
  facts.portfolio = [0, 1, 2].map(index => ({ id: `PORTFOLIO_${index}`, name: `TEST_WORK_${index}`, url: `https://example.invalid/owner/repo-${index}`, fileName: '', fileType: '', fileSize: 0 }))
  facts.projects = [0, 1, 2].map(index => ({ id: `PROJECT_${index}`, name: `TEST_PROJECT_${index}`, url: `https://example.invalid/owner/project-${index}`, start: '', end: '', role: '', description: '', responsibilities: '', achievements: '' }))
  facts.selfEvaluation = '资料 https://github.com/example/extra'
  const expected = [
    'https://example.invalid/owner/repo-0',
    'https://example.invalid/owner/repo-1',
    'https://example.invalid/owner/repo-2',
    'https://example.invalid/owner/project-0',
    'https://example.invalid/owner/project-1',
    'https://example.invalid/owner/project-2',
    'https://github.com/example/extra',
  ].join('\n')
  const { browser, target } = await runFixture()
  try {
    const output = await target.evaluate(async facts => {
      const site = (window as unknown as { xiaohongshuFixture: { xiaohongshuSiteAdapter: typeof xiaohongshuSiteAdapter } }).xiaohongshuFixture.xiaohongshuSiteAdapter
      const signal = new AbortController().signal
      const plan = site.plan(site.capture(document), facts)
      const workLink = plan.actions.find(action => action.fieldId === 'xiaohongshu:attachments:0:workLink')
      const outcome = workLink ? await site.execute(document, workLink, signal) : null
      return {
        actionValue: workLink?.value,
        outcome: outcome ? `${outcome.status}/${outcome.reason}` : 'missing',
        textarea: document.querySelector<HTMLTextAreaElement>('#form_item_workLink')?.value || '',
      }
    }, facts)
    assert.equal(output.actionValue, expected)
    assert.equal(output.outcome, 'filled/verified')
    assert.equal(output.textarea, expected)
  } finally {
    await browser.close()
  }
})

test('小红书支持至今，并拒绝反向/同月教育和纯候选控件的未知名次', async () => {
  const facts = profile()
  facts.work = [{ ...facts.work[0], id: 'WORK_ONGOING', start: '2021-07-01', end: '至今' }]
  facts.internships = []
  facts.awards = [{ ...facts.awards[0], level: '不存在的名次' }]
  facts.education[0].start = '2020-09-01'
  facts.education[0].end = '2020-09-30'
  const { browser, target } = await runFixture('?strictAward=awardRank')
  try {
    const output = await target.evaluate(async facts => {
      const site = (window as unknown as { xiaohongshuFixture: { xiaohongshuSiteAdapter: typeof xiaohongshuSiteAdapter } }).xiaohongshuFixture.xiaohongshuSiteAdapter
      const signal = new AbortController().signal
      const initial = site.capture(document)
      const initialPlan = site.plan(initial, facts)
      const educationRange = initialPlan.manualFields.find(item => item.fieldId === 'xiaohongshu:education:0:startDate')
      const awardName = initialPlan.actions.find(action => action.fieldId === 'xiaohongshu:awards:0:name')
      const awardRank = initialPlan.actions.find(action => action.fieldId === 'xiaohongshu:awards:0:rank')
      const nameOutcome = awardName ? await site.execute(document, awardName, signal) : null
      const rankOutcome = awardRank ? await site.execute(document, awardRank, signal) : null
      const add = initialPlan.actions.find(action => action.fieldId === 'xiaohongshu:add:work')
      const addOutcome = add ? await site.execute(document, add, signal) : null
      const refreshed = site.capture(document)
      const workRange = site.plan(refreshed, facts).actions.find(action => action.fieldId === 'xiaohongshu:work:0:startDate')
      const rangeOutcome = workRange ? await site.execute(document, workRange, signal) : null
      return {
        educationRange: educationRange?.reason,
        awardName: nameOutcome ? `${nameOutcome.status}/${nameOutcome.reason}` : 'missing',
        awardRank: rankOutcome ? `${rankOutcome.status}/${rankOutcome.reason}` : 'missing',
        addStatus: addOutcome?.status,
        workValues: workRange?.value,
        workOutcome: rangeOutcome?.status,
        workReason: rangeOutcome?.reason,
        checkbox: !!document.querySelector<HTMLInputElement>('[data-record="work-0"] input[type="checkbox"]')?.checked,
        endDisabled: !!document.querySelector<HTMLInputElement>('[data-record="work-0"] input[placeholder="结束时间"]')?.disabled,
      }
    }, facts)
    assert.equal(output.educationRange, 'invalid_date_range')
    assert.equal(output.awardName, 'filled/verified')
    assert.equal(output.awardRank, 'failed/page_option_not_found')
    assert.equal(output.addStatus, 'filled')
    assert.deepEqual(output.workValues, ['2021-07', '至今'])
    assert.equal(output.workOutcome, 'filled')
    assert.equal(output.workReason, 'verified')
    assert.equal(output.checkbox, true)
    assert.equal(output.endDisabled, true)
  } finally {
    await browser.close()
  }
})

test('小红书同序覆盖已有学校，重采不重写，保留歧义、弹层和增栏边界', async () => {
  {
    const { browser, target } = await runFixture('?existing=education')
    try {
      const output = await target.evaluate(async facts => {
        const site = (window as unknown as { xiaohongshuFixture: { xiaohongshuSiteAdapter: typeof xiaohongshuSiteAdapter } }).xiaohongshuFixture.xiaohongshuSiteAdapter
        const snapshot = site.capture(document)
        const plan = site.plan(snapshot, facts)
        const school = document.querySelector<HTMLInputElement>('#form_item_resumeVo_resumeEducationInfo_0_schoolName')!
        let writes = 0
        school.addEventListener('input', () => writes++)
        const signal = new AbortController().signal
        const id = 'xiaohongshu:education:0:schoolName'
        const city = plan.actions.find(a => a.fieldId === 'xiaohongshu:application:0:workplaceIntentionList')!
        await site.execute(document, { ...city, value: ['北京市'] }, signal)
        const cities = await site.execute(document, city, signal)
        const first = await site.execute(document, plan.actions.find(a => a.fieldId === id)!, signal)
        const second = await site.execute(document, site.plan(site.capture(document), facts).actions.find(a => a.fieldId === id)!, signal)
        return {
          existingField: snapshot.fields.find(field => field.fieldId === 'xiaohongshu:education:0:schoolName')?.evidence?.controlSignals,
          writes, verified: first.verified && second.verified && cities.verified, value: school.value,
        }
      }, profile())
      assert.ok(output.existingField?.includes('xiaohongshu:existing_record'))
      assert.equal(output.verified, true)
      assert.equal(output.writes, 1)
      assert.equal(output.value, '测试大学')
    } finally { await browser.close() }
  }
  {
    const { browser, target } = await runFixture('?duplicate=degree&nopopup=gender')
    try {
      const output = await target.evaluate(async facts => {
        const site = (window as unknown as { xiaohongshuFixture: { xiaohongshuSiteAdapter: typeof xiaohongshuSiteAdapter } }).xiaohongshuFixture.xiaohongshuSiteAdapter
        const plan = site.plan(site.capture(document), facts)
        const signal = new AbortController().signal
        const degree = plan.actions.find(action => action.fieldId === 'xiaohongshu:education:0:degree')
        const gender = plan.actions.find(action => action.fieldId === 'xiaohongshu:basic:0:gender')
        const degreeOutcome = degree ? await site.execute(document, degree, signal) : null
        return {
          degree: degreeOutcome ? `${degreeOutcome.status}/${degreeOutcome.reason}` : 'missing',
          gender: gender ? await site.execute(document, gender, signal) : null,
        }
      }, profile())
      assert.equal(output.degree, 'failed/ambiguous_option')
      assert.equal(output.gender?.status, 'failed')
      assert.equal(output.gender?.reason, 'popup_not_opened')
    } finally { await browser.close() }
  }
  {
    const { browser, target } = await runFixture('?noadd=work')
    try {
      const outcome = await target.evaluate(async () => {
        const site = (window as unknown as { xiaohongshuFixture: { xiaohongshuSiteAdapter: typeof xiaohongshuSiteAdapter } }).xiaohongshuFixture.xiaohongshuSiteAdapter
        const result = await site.execute(document, { actionId: 'probe:add', fieldId: 'xiaohongshu:add:work', type: 'add_record', value: '', source: { type: 'rule' }, confidence: 1 }, new AbortController().signal)
        return `${result.status}/${result.reason}`
      })
      assert.equal(outcome, 'failed/record_add_unavailable')
    } finally { await browser.close() }
  }
})
