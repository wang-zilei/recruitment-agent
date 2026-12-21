/** 验证蚂蚁集团校招投递页的意向门控、Ant Design 4 采集、映射、写入与逐字段回读。 */
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { build } from 'esbuild'
import { chromium } from 'playwright'
import { calculateFieldCoverage, profileSchema, type FieldResult, type PageSnapshot, type Profile } from '@recruitment/contracts'
import { antgroupSiteAdapter } from '../src/sites/antgroup'

const target = 'https://talent.antgroup.com/campus-apply?cartIds=26121639139745&batchId=26070900089909'

function profile(overrides: { targetLocations?: string } = {}): Profile {
  return profileSchema.parse({
    basic: {
      fullName: 'TEST_NAME', gender: '女', phone: '13800000000', email: 'test@example.invalid', idNumber: '', birthDate: '', maritalStatus: '', height: '', weight: '', healthStatus: '',
      nativePlace: { province: '河南省', city: '驻马店市', district: '' }, currentLocation: { province: '上海市', city: '上海市', district: '' }, ethnicity: '', politicalStatus: '',
      targetPosition: 'TEST_POSITION', targetLocations: overrides.targetLocations ?? '上海、杭州、北京', currentAddress: '', idType: '居民身份证', nationality: '中国', wechat: '', skills: 'Python、SQL、Figma', hobbies: '', emergencyContact: '', emergencyPhone: '', emergencyRelationship: '',
    },
    education: [
      { id: 'EDU_1', school: '南京大学', college: '计算机科学与技术系', major: '计算机科学与技术', level: '本科', studyMode: '全日制统招', classRanking: '前10%', majorRanking: '前20%', tutorName: 'TEST_TUTOR', laboratory: 'TEST_LAB', researchDirection: 'TEST_RESEARCH', start: '2015-09-01', end: '2019-06-30', schoolLocation: { province: '江苏省', city: '南京市', district: '' }, gpa: '3.82/4.0' },
      { id: 'EDU_2', school: '复旦大学', college: '计算机科学技术学院', major: '计算机应用技术', level: '硕士', start: '2019-09-01', end: '2022-06-30', schoolLocation: { province: '上海市', city: '上海市', district: '' }, gpa: '3.76/4.0', majorRanking: '前15%' },
      { id: 'EDU_3', school: '上海交通大学', college: '人工智能学院', major: '人工智能', level: '博士', start: '2022-09-01', end: '2025-06-30', schoolLocation: { province: '上海市', city: '上海市', district: '' }, gpa: '3.88/4.0', majorRanking: '前10%' },
    ],
    work: [], internships: [
      { id: 'INT_1', organization: 'TEST_INTERN_1', role: 'TEST_ROLE_1', description: 'TEST_DESCRIPTION_1', start: '2017-07-01', end: '2017-09-30' },
      { id: 'INT_2', organization: 'TEST_INTERN_2', role: 'TEST_ROLE_2', description: 'TEST_DESCRIPTION_2', start: '2021-03-01', end: '至今' },
    ],
    projects: [
      { id: 'PROJ_1', name: 'TEST_PROJECT_1', role: 'TEST_ROLE_1', description: 'TEST_PROJECT_DESCRIPTION_1', url: 'https://example.invalid/project-1', start: '2020-03-01', end: '2020-08-31' },
      { id: 'PROJ_2', name: 'TEST_PROJECT_2', role: 'TEST_ROLE_2', description: 'TEST_PROJECT_DESCRIPTION_2', url: '', start: '2023-01-01', end: '2023-05-31' },
    ],
    campusActivities: [], papers: [
      { id: 'PAPER_1', title: 'TEST_PAPER_1', venue: 'Proceedings of CCF-A Conference 2023', publishedAt: '2023-11-15', details: 'TEST_PAPER_DESCRIPTION_1', submissionChannel: 'CCF-A' },
      { id: 'PAPER_2', title: 'TEST_PAPER_2', venue: 'Journal', submissionChannel: '投稿中', publishedAt: '', details: 'TEST_PAPER_DESCRIPTION_2' },
    ],
    patents: [], certificates: [], languages: [
      { id: 'LANG_1', name: '英语', proficiency: '熟练' },
      { id: 'LANG_2', name: '日语', proficiency: '良好' },
      { id: 'LANG_3', name: '法语', proficiency: '一般' },
    ], portfolio: [
      { id: 'PORT_1', name: 'TEST_PORTFOLIO_1', url: 'https://github.com/test/portfolio' },
      { id: 'PORT_2', name: 'TEST_PORTFOLIO_2', url: 'https://example.invalid/portfolio', fileType: 'application/pdf', fileSize: 1024 },
    ], awards: [
      { id: 'AWARD_1', type: '奖学金', name: '研究生国家奖学金', level: '国家级', date: '2021-10-15', description: 'TEST_AWARD_1' },
      { id: 'AWARD_2', type: '荣誉称号', name: '上海市优秀毕业生', level: '省级', date: '2022-06-20', description: 'TEST_AWARD_2' },
      { id: 'AWARD_3', type: '竞赛奖项', name: '全国大学生产品创新大赛一等奖', level: '省级', date: '2024-11-15', description: 'TEST_AWARD_3' },
    ], selfEvaluation: 'TEST_SELF_EVALUATION', confirmedAbsences: [],
  })
}

async function fixtureBundle() {
  return build({ entryPoints: [new URL('../src/sites/antgroup/index.ts', import.meta.url).pathname], bundle: true, write: false, format: 'iife', globalName: 'antgroupFixture', platform: 'browser' })
}

async function runFixture(query: string) {
  const html = await readFile(new URL('../../fixtures/antgroup/application.html', import.meta.url), 'utf8')
  const bundle = await fixtureBundle()
  const browser = await chromium.launch()
  const page = await browser.newPage({ serviceWorkers: 'block' })
  const url = `${target}${query ? `&${query}` : ''}`
  await page.route('**/*', route => route.request().isNavigationRequest()
    ? route.fulfill({ contentType: 'text/html; charset=utf-8', body: html })
    : route.abort())
  await page.goto(url)
  await page.addScriptTag({ content: `${bundle.outputFiles[0].text}\nglobalThis.__name = fn => fn;` })
  return { browser, page, url }
}

const evaluateSite = (page: import('playwright').Page, fn: string, arg?: unknown) => page.evaluate(
  ({ source, value }) => {
    const site = (window as unknown as { antgroupFixture: { antgroupSiteAdapter: typeof antgroupSiteAdapter } }).antgroupFixture.antgroupSiteAdapter
    return (new Function('site', 'value', `return (${source})(site, value)`))(site, value)
  },
  { source: fn, value: arg },
)

async function runPlan(page: import('playwright').Page, facts: Profile) {
  return page.evaluate(async profile => {
    const win = window as unknown as { antgroupFixture: { antgroupSiteAdapter: typeof antgroupSiteAdapter }; __antgroupFixture: { clicks: Record<string, number> } }
    const site = win.antgroupFixture.antgroupSiteAdapter
    const signal = new AbortController().signal
    const results: Array<{ actionId: string; fieldId: string; status: string; verified: boolean; reason: string; mappingTier?: string }> = []
    const manual: Record<string, string> = {}
    const attempted = new Set<string>()
    let snapshot = site.capture(document)
    let plan = site.plan(snapshot, profile)
    for (const item of plan.manualFields) manual[item.fieldId] = item.reason
    let queue = plan.actions.slice()
    for (let index = 0; index < queue.length; index++) {
      const action = queue[index]
      if (attempted.has(action.actionId)) continue
      attempted.add(action.actionId)
      const outcome = await site.execute(document, action, signal)
      const verified = outcome.status === 'filled' && outcome.verified && site.verify(document, action)
      results.push({ actionId: action.actionId, fieldId: action.fieldId, status: verified ? 'filled' : outcome.status, verified, reason: verified ? 'verified' : outcome.reason, mappingTier: outcome.mappingTier })
      if (verified) {
        snapshot = site.capture(document)
        const next = site.plan(snapshot, profile)
        for (const item of next.manualFields) manual[item.fieldId] = item.reason
        queue = next.actions.filter(item => !attempted.has(item.actionId))
        index = -1
      }
    }
    const finalSnapshot = site.capture(document)
    const finalPlan = site.plan(finalSnapshot, profile)
    return { results, manual, clicks: win.__antgroupFixture.clicks, finalSnapshot, finalPlan }
  }, facts)
}

test('蚂蚁空简历编辑态：识别门控外的全部区块、字段与增栏入口', async () => {
  const { browser, page } = await runFixture('')
  try {
    const output = await page.evaluate(facts => {
      const site = (window as unknown as { antgroupFixture: { antgroupSiteAdapter: typeof antgroupSiteAdapter } }).antgroupFixture.antgroupSiteAdapter
      const snapshot = site.capture(document)
      const plan = site.plan(snapshot, facts)
      return {
        detected: site.detect(document),
        sections: snapshot.sections.map(section => section.sectionId),
        groups: snapshot.repeatableGroups.map(group => `${group.sectionId}:${group.recordCount}:${!!group.addButtonId}`),
        fieldCount: snapshot.fields.length,
        fields: snapshot.fields.map(field => field.fieldId),
        manual: plan.manualFields,
        actions: plan.actions.map(action => `${action.type}:${action.fieldId}`),
        addActions: plan.actions.filter(action => action.type === 'add_record').map(action => action.groupId),
        forbiddenActions: plan.actions.filter(action => action.type === 'save_record').length,
      }
    }, profile())
    assert.equal(output.detected, true)
    for (const section of ['personal', 'education', 'language', 'internship', 'project', 'reward', 'paper', 'attachment', 'homepage', 'other', 'clause']) assert.ok(output.sections.includes(section), section)
    assert.ok(output.groups.includes('education:1:true'))
    assert.ok(output.groups.includes('language:0:true'))
    assert.ok(output.groups.includes('internship:0:true'))
    assert.ok(output.groups.includes('project:0:true'))
    assert.ok(output.groups.includes('paper:0:true'))
    assert.ok(output.groups.includes('homepage:0:true'))
    assert.ok(output.fieldCount > 30)
    assert.ok(output.actions.includes('set_text:antgroup:personal:0:name'))
    assert.ok(output.actions.includes('select_option:antgroup:education:0:school'))
    assert.ok(output.actions.includes('set_date_range:antgroup:education:0:time'))
    assert.ok(output.actions.includes('select_option:antgroup:personal:0:schoolCity'))
    assert.equal(output.forbiddenActions, 0)
    assert.ok(output.manual.some(item => item.fieldId === 'antgroup:personal:0:familyCity' && item.reason === 'ambiguous_profile_mapping'))
    assert.ok(output.manual.some(item => item.fieldId === 'antgroup:other:0:informationSource' && item.reason === 'no_profile_source'))
    assert.ok(output.manual.some(item => item.fieldId === 'antgroup:education:0:isRecommended' && item.reason === 'missing_confirmed_fact'))
    assert.ok(output.manual.some(item => item.fieldId === 'antgroup:clause:0:consent' && item.reason === 'user_consent_required'))
    assert.ok(output.addActions.includes('antgroup:education'))
    assert.ok(output.addActions.includes('antgroup:language'))
    assert.ok(output.addActions.includes('antgroup:paper'))
  } finally { await browser.close() }
})

test('蚂蚁 Fixture 全链路：意向门控、Ant Select、月份面板、学校/地区搜索、增栏与回读', async () => {
  const { browser, page } = await runFixture('step=intent')
  try {
    const output = await page.evaluate(async facts => {
      const win = window as unknown as { antgroupFixture: { antgroupSiteAdapter: typeof antgroupSiteAdapter }; __antgroupFixture: { clicks: Record<string, number>; values: Record<string, unknown> } }
      const site = win.antgroupFixture.antgroupSiteAdapter
      const signal = new AbortController().signal
      const before = site.capture(document)
      const initialPlan = site.plan(before, facts)
      const gate = initialPlan.actions.find(action => action.fieldId === 'antgroup:gate:intention')
      const gateOutcome = gate ? await site.execute(document, gate, signal) : undefined
      const afterGate = site.capture(document)
      const plan = site.plan(afterGate, facts)
      const results: Array<{ actionId: string; fieldId: string; status: string; reason: string; mappingTier?: 'exact' | 'normalized' | 'fuzzy' | 'model' | 'fallback_other' }> = []
      const attempted = new Set<string>()
      let snapshot = afterGate
      let current = plan
      let queue = current.actions.slice()
      for (let index = 0; index < queue.length; index++) {
        const action = queue[index]
        if (attempted.has(action.actionId)) continue
        attempted.add(action.actionId)
        const outcome = await site.execute(document, action, signal)
        const verified = outcome.status === 'filled' && outcome.verified && site.verify(document, action)
        results.push({ actionId: action.actionId, fieldId: action.fieldId, status: verified ? 'filled' : outcome.status, reason: verified ? 'verified' : outcome.reason, ...(outcome.mappingTier ? { mappingTier: outcome.mappingTier } : {}) })
        if (verified) {
          snapshot = site.capture(document)
          current = site.plan(snapshot, facts)
          queue = current.actions.filter(item => !attempted.has(item.actionId))
          index = -1
        }
      }
      const val = (model: string) => win.__antgroupFixture.values[model]
      const selected = (model: string) => [...document.querySelectorAll(`.ant-select[data-model="${model}"] .ant-select-selection-item`)].map(node => node.getAttribute('title') || node.textContent)
      const selectionText = (model: string) => selected(model)[0] || ''
      return {
        detectedIntent: site.detect(document), initialGate: gate?.fieldId, gateOutcome, afterGateHasResume: !!document.querySelector('#resumeWrapper'),
        results, filled: results.filter(item => item.status === 'filled').length, failed: results.filter(item => item.status !== 'filled').map(item => `${item.actionId}:${item.reason}`),
        clicks: win.__antgroupFixture.clicks,
        values: {
          name: val('personal.name'), nationality: selectionText('personal.nationality'), mobile: val('personal.mobile'), email: val('personal.email'), schoolCity: selectionText('personal.schoolCity'),
          eduCount: document.querySelectorAll('#schoolEducation .formDynamicItem___fixture').length,
          degree: selectionText('education.0.topDegree'), start: val('education.0.start'), end: val('education.0.end'), school: val('education.0.school'), academy: val('education.0.academy'), major: val('education.0.major'), ranking: selectionText('education.0.professionalRanking'), gpa: val('education.0.gpaScore'), gpaTotal: val('education.0.gpaTotalScore'), scholarship: selectionText('education.0.hasNationalScholarship'),
          edu2Ranking: selectionText('education.1.professionalRanking'),
          langCount: document.querySelectorAll('#schoolEducation .languagesItem___fixture').length,
          lang1: selectionText('language.0.language'), rank1: selectionText('language.0.languageRank'), lang2: selectionText('language.1.language'), rank2: selectionText('language.1.languageRank'),
          intCount: document.querySelectorAll('#schoolPractice .formDynamicItem___fixture').length, int2End: val('internship.1.end'), int2Placeholder: document.querySelector('[data-model="internship.1.end"]')?.getAttribute('placeholder'),
          projectCount: document.querySelectorAll('#schoolProject .formDynamicItem___fixture').length, project1: val('project.0.name'), projectLink: val('project.0.projectURL'),
          paperCount: document.querySelectorAll('#schoolPaper .formDynamicItem___fixture').length, paper1Levels: selected('paper.0.paperLevels'), paper1Status: selectionText('paper.0.status'), paper2Status: selectionText('paper.1.status'),
          competition: val('reward.competitionsExp'), reward: val('reward.reward'), levels: selected('reward.competitionLevelCodes'),
          homepageCount: document.querySelectorAll('#schoolOther .homepageItem___fixture').length, homepage1: selectionText('homepage.0.platformName'), homepage2: selectionText('homepage.1.platformName'),
          devLanguages: selected('other.proficientDevelopmentLanguages'),
        },
        finalManual: current.manualFields,
      }
    }, profile())
    assert.equal(output.detectedIntent, true)
    assert.equal(output.initialGate, 'antgroup:gate:intention')
    assert.equal(output.gateOutcome?.verified, true)
    assert.equal(output.afterGateHasResume, true)
    assert.deepEqual(output.failed, [])
    assert.equal(output.clicks.save, 0)
    assert.equal(output.clicks.submit, 0)
    assert.equal(output.clicks.upload, 0)
    assert.equal(output.clicks.consent, 0)
    assert.equal(output.clicks.delete, 0)
    assert.equal(output.clicks.confirmIntention, 1)
    assert.equal(output.values.name, 'TEST_NAME')
    assert.equal(output.values.nationality, '中国')
    assert.equal(output.values.mobile, '13800000000')
    assert.equal(output.values.email, 'test@example.invalid')
    assert.equal(output.values.schoolCity, '中国-上海-上海')
    assert.equal(output.values.eduCount, 3)
    assert.equal(output.values.degree, '本科')
    assert.equal(output.values.start, '2015-09')
    assert.equal(output.values.end, '2019-06')
    assert.equal(output.values.school, '南京大学')
    assert.equal(output.values.academy, '计算机科学与技术系')
    assert.equal(output.values.major, '计算机科学与技术')
    assert.equal(output.values.ranking, '前20%')
    assert.equal(output.values.gpa, '3.82')
    assert.equal(output.values.gpaTotal, '4')
    assert.equal(output.values.scholarship, '是')
    assert.equal(output.values.edu2Ranking, '前20%')
    assert.equal(output.results.find(item => item.fieldId === 'antgroup:education:1:professionalRanking')?.mappingTier, 'normalized')
    assert.equal(output.values.langCount, 2)
    assert.equal(output.values.lang1, '英语')
    assert.equal(output.values.rank1, '商务会话')
    assert.equal(output.values.lang2, '法语')
    assert.equal(output.values.rank2, '入门')
    assert.equal(output.values.intCount, 2)
    assert.equal(output.values.int2End, '')
    assert.equal(output.values.int2Placeholder, '至今')
    assert.equal(output.values.projectCount, 2)
    assert.equal(output.values.project1, 'TEST_PROJECT_1')
    assert.equal(output.values.projectLink, 'https://example.invalid/project-1')
    assert.equal(output.values.paperCount, 2)
    assert.deepEqual(output.values.paper1Levels, ['CCF-A'])
    assert.equal(output.values.paper1Status, '已发布')
    assert.equal(output.values.paper2Status, '投稿中')
    assert.equal(output.values.homepageCount, 2)
    assert.equal(output.values.homepage1, 'GitHub')
    assert.equal(output.values.homepage2, '个人网站')
    assert.deepEqual(output.values.devLanguages, ['Python'])
    assert.ok(String(output.values.competition).includes('全国大学生产品创新大赛一等奖'))
    assert.ok(String(output.values.reward).includes('研究生国家奖学金'))
    assert.ok(output.values.levels.includes('省市级'))
  } finally { await browser.close() }
})

test('蚂蚁意向门控只使用已确认的工作城市，保留已有勾选且无匹配时不继续', async () => {
  const noMatch = await runFixture('step=intent')
  try {
    const output = await noMatch.page.evaluate(async facts => {
      const win = window as unknown as { antgroupFixture: { antgroupSiteAdapter: typeof antgroupSiteAdapter }; __antgroupFixture: { clicks: Record<string, number> } }
      const site = win.antgroupFixture.antgroupSiteAdapter
      const plan = site.plan(site.capture(document), facts)
      const action = plan.actions.find(item => item.fieldId === 'antgroup:gate:intention')
      const outcome = action ? await site.execute(document, action, new AbortController().signal) : undefined
      return { action: action?.value, outcome, confirmClicks: win.__antgroupFixture.clicks.confirmIntention, resume: !!document.querySelector('#resumeWrapper') }
    }, profile({ targetLocations: '广州' }))
    assert.deepEqual(output.action, ['广州'])
    assert.equal(output.outcome?.reason, 'no_target_city_match')
    assert.equal(output.confirmClicks, 0)
    assert.equal(output.resume, false)
  } finally { await noMatch.browser.close() }

  const empty = await runFixture('step=intent')
  try {
    const output = await empty.page.evaluate(facts => {
      const site = (window as unknown as { antgroupFixture: { antgroupSiteAdapter: typeof antgroupSiteAdapter } }).antgroupFixture.antgroupSiteAdapter
      const plan = site.plan(site.capture(document), facts)
      return { actions: plan.actions, manual: plan.manualFields }
    }, profile({ targetLocations: '' }))
    assert.equal(output.actions.some(action => action.fieldId === 'antgroup:gate:intention'), false)
    assert.ok(output.manual.some(item => item.fieldId === 'antgroup:gate:intention' && item.reason === 'target_city_required'))
  } finally { await empty.browser.close() }

  const checked = await runFixture('step=intent&checked=1')
  try {
    const output = await checked.page.evaluate(async facts => {
      const win = window as unknown as { antgroupFixture: { antgroupSiteAdapter: typeof antgroupSiteAdapter }; __antgroupFixture: { clicks: Record<string, number> } }
      const site = win.antgroupFixture.antgroupSiteAdapter
      const plan = site.plan(site.capture(document), facts)
      const action = plan.actions.find(item => item.fieldId === 'antgroup:gate:intention')!
      const outcome = await site.execute(document, action, new AbortController().signal)
      return { outcome, confirmClicks: win.__antgroupFixture.clicks.confirmIntention, resume: !!document.querySelector('#resumeWrapper') }
    }, profile({ targetLocations: '广州' }))
    assert.equal(output.outcome.verified, true)
    assert.equal(output.confirmClicks, 1)
    assert.equal(output.resume, true)
  } finally { await checked.browser.close() }
})

test('蚂蚁已保存预览态：进入编辑后覆盖旧值、按序改写两条教育并允许增栏，不保存', async () => {
  const { browser, page } = await runFixture('mode=preview')
  try {
    const output = await page.evaluate(async facts => {
      const win = window as unknown as { antgroupFixture: { antgroupSiteAdapter: typeof antgroupSiteAdapter }; __antgroupFixture: { clicks: Record<string, number> } }
      const site = win.antgroupFixture.antgroupSiteAdapter
      const preview = site.capture(document)
      const previewPlan = site.plan(preview, facts)
      const gate = previewPlan.actions.find(action => action.fieldId === 'antgroup:gate:resumeEdit')
      const gateOutcome = gate ? await site.execute(document, gate, new AbortController().signal) : undefined
      const edit = site.capture(document)
      facts.basic.fullName = 'TEST_NEW'
      const editPlan = site.plan(edit, facts)
      const outcomes = []
      for (const id of ['personal:0:name', 'education:0:academy', 'education:1:academy', 'education:0:time', 'add:education']) {
        const action = editPlan.actions.find(item => item.fieldId === `antgroup:${id}`)!
        const result = await site.execute(document, action, new AbortController().signal)
        outcomes.push([action.value, result.verified && site.verify(document, action)])
      }
      return {
        outcomes,
        moreAdds: site.plan(site.capture(document), facts).actions.some(item => item.fieldId === 'antgroup:add:education'),
        previewFields: preview.fields.map(field => field.fieldId),
        previewPlanActions: previewPlan.actions.map(action => action.fieldId),
        gateOutcome,
        editMode: !!document.querySelector('#schoolPersonalInfo .ant-form-item') && site.verify(document, gate!),
        editorName: (document.querySelector('[data-model="personal.name"]') as HTMLInputElement)?.value,
        educationFields: edit.fields.filter(field => field.sectionId === 'education').length,
        editActions: editPlan.actions.map(action => action.fieldId),
        existingManual: editPlan.manualFields.filter(item => item.reason === 'existing_record_preserved').map(item => item.fieldId),
        clicks: win.__antgroupFixture.clicks,
      }
    }, profile())
    assert.deepEqual(output.previewFields, ['antgroup:gate:resumeEdit'])
    assert.deepEqual(output.previewPlanActions, ['antgroup:gate:resumeEdit'])
    assert.equal(output.gateOutcome?.verified, true)
    assert.equal(output.editMode, true)
    assert.equal(output.editorName, 'TEST_NEW')
    assert.ok(output.educationFields >= 26)
    assert.deepEqual(output.outcomes, [['TEST_NEW', true], ...profile().education.slice(0, 2).map(item => [item.college, true]), [['2015-09', '2019-06'], true], ['', true]])
    assert.equal(output.moreAdds, false)
    assert.deepEqual(output.existingManual, [])
    assert.equal(output.clicks.save, 0)
    assert.equal(output.clicks.submit, 0)
  } finally { await browser.close() }
})

test('蚂蚁单字段失败不扩散，且不点击保存、投递、上传、条款或删除', async () => {
  const schoolFail = await runFixture('noschool=1')
  try {
    const output = await schoolFail.page.evaluate(async facts => {
      const win = window as unknown as { antgroupFixture: { antgroupSiteAdapter: typeof antgroupSiteAdapter }; __antgroupFixture: { clicks: Record<string, number> } }
      const site = win.antgroupFixture.antgroupSiteAdapter
      const plan = site.plan(site.capture(document), facts)
      const signal = new AbortController().signal
      const school = plan.actions.find(action => action.fieldId === 'antgroup:education:0:school')!
      const academy = plan.actions.find(action => action.fieldId === 'antgroup:education:0:academy')!
      const schoolOutcome = await site.execute(document, school, signal)
      const academyOutcome = await site.execute(document, academy, signal)
      return { schoolOutcome, academyOutcome, academyVerified: site.verify(document, academy), clicks: win.__antgroupFixture.clicks }
    }, profile())
    assert.equal(output.schoolOutcome.reason, 'page_option_not_found')
    assert.equal(output.academyOutcome.verified, true)
    assert.equal(output.academyVerified, true)
    assert.equal(output.clicks.save, 0)
    assert.equal(output.clicks.submit, 0)
    assert.equal(output.clicks.upload, 0)
    assert.equal(output.clicks.consent, 0)
    assert.equal(output.clicks.delete, 0)
  } finally { await schoolFail.browser.close() }

  const addFail = await runFixture('addnoop=1')
  try {
    const output = await addFail.page.evaluate(async facts => {
      const site = (window as unknown as { antgroupFixture: { antgroupSiteAdapter: typeof antgroupSiteAdapter } }).antgroupFixture.antgroupSiteAdapter
      const plan = site.plan(site.capture(document), facts)
      const add = plan.actions.find(action => action.type === 'add_record')!
      return site.execute(document, add, new AbortController().signal)
    }, profile())
    assert.equal(output.status, 'failed')
    assert.equal(output.reason, 'record_add_unavailable')
  } finally { await addFail.browser.close() }

  const dateFail = await runFixture('nodate=1')
  try {
    const output = await dateFail.page.evaluate(async facts => {
      const site = (window as unknown as { antgroupFixture: { antgroupSiteAdapter: typeof antgroupSiteAdapter } }).antgroupFixture.antgroupSiteAdapter
      const plan = site.plan(site.capture(document), facts)
      const signal = new AbortController().signal
      const time = plan.actions.find(action => action.fieldId === 'antgroup:education:0:time')!
      const name = plan.actions.find(action => action.fieldId === 'antgroup:personal:0:name')!
      return { time: await site.execute(document, time, signal), name: await site.execute(document, name, signal) }
    }, profile())
    assert.equal(output.time.reason, 'popup_not_opened')
    assert.equal(output.name.verified, true)
  } finally { await dateFail.browser.close() }
})

test('蚂蚁 Fixture 校验失败 DOM 与无来源字段保持人工', async () => {
  const { browser, page } = await runFixture('')
  try {
    const output = await page.evaluate(facts => {
      const site = (window as unknown as { antgroupFixture: { antgroupSiteAdapter: typeof antgroupSiteAdapter } }).antgroupFixture.antgroupSiteAdapter
      const input = document.querySelector<HTMLInputElement>('[data-model="personal.name"]')!
      input.focus()
      input.blur()
      const error = document.querySelector('.ant-form-item-explain-error')?.textContent || ''
      const itemClass = input.closest('.ant-form-item')?.className || ''
      const plan = site.plan(site.capture(document), facts)
      return { error, itemClass, manual: plan.manualFields }
    }, profile())
    assert.equal(output.error, '不能为空')
    assert.match(output.itemClass, /ant-form-item-has-error/)
    assert.ok(output.manual.some(item => item.fieldId === 'antgroup:personal:0:familyCity' && item.reason === 'ambiguous_profile_mapping'))
    assert.ok(output.manual.some(item => item.fieldId === 'antgroup:other:0:informationSource' && item.reason === 'no_profile_source'))
    assert.ok(output.manual.some(item => item.fieldId === 'antgroup:other:0:otherInformation' && item.reason === 'no_profile_source'))
    assert.ok(output.manual.some(item => item.fieldId === 'antgroup:clause:0:consent' && item.reason === 'user_consent_required'))
  } finally { await browser.close() }
})

test('蚂蚁分步与增栏后同步任务快照，逐字段结果能被服务端核对', async () => {
  const html = await readFile(new URL('../../fixtures/antgroup/application.html', import.meta.url), 'utf8')
  const runtimeBundle = await build({
    entryPoints: [new URL('../src/runtime.ts', import.meta.url).pathname],
    bundle: true, write: false, format: 'iife', globalName: 'runtimeFixture', platform: 'browser',
  })
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage({ serviceWorkers: 'block' })
    await page.route('**/*', route => route.request().isNavigationRequest()
      ? route.fulfill({ contentType: 'text/html; charset=utf-8', body: html })
      : route.abort())
    page.on('dialog', dialog => void dialog.accept())
    await page.goto(`${target}&step=intent`)
    await page.addScriptTag({ content: `${runtimeBundle.outputFiles[0].text}\nglobalThis.__name = fn => fn;` })
    const output = await page.evaluate(async facts => {
      const { RecruitmentRuntime } = (window as unknown as { runtimeFixture: { RecruitmentRuntime: typeof import('../src/runtime').RecruitmentRuntime } }).runtimeFixture
      const resume = { id: 'resume-1', name: 'Synthetic', revision: 1, updatedAt: new Date().toISOString(), profile: facts }
      let serverSnapshot: PageSnapshot | null = null
      let serverActions: Array<{ actionId: string; fieldId: string; type: string }> = []
      let serverManual: string[] = []
      let serverStatus = 'created'
      const calls: string[] = []
      const allowed: Record<string, string[]> = {
        created: ['page_analyzed'], page_analyzed: ['page_analyzed', 'values_ready'],
        values_ready: ['page_analyzed', 'values_ready', 'client_filling'], client_filling: ['page_analyzed', 'closed'], closed: [],
      }
      const transition = (to: string) => {
        if (!allowed[serverStatus]?.includes(to)) throw new Error(`invalid_session_state:${serverStatus}->${to}`)
        serverStatus = to
      }
      const transport = {
        loadWorkspace: async () => ({ resumes: [resume], activeResumeId: resume.id, installId: 'install-1', connected: true, offline: false }),
        selectResume: async () => {},
        createSession: async () => { serverStatus = 'created'; calls.push('create'); return 'session-1' },
        analyze: async (_id: string, snapshot: PageSnapshot) => {
          if (serverSnapshot && snapshot.page.url !== serverSnapshot.page.url) throw new Error('page_scope_mismatch')
          transition('page_analyzed')
          serverSnapshot = snapshot
          calls.push(`analyze:${snapshot.fields.length}`)
          return { status: 'page_analyzed' }
        },
        plan: async () => { throw new Error('unexpected_server_plan') },
        clientPlan: async (_id: string, plan: { actions: Array<{ actionId: string; fieldId: string; type: string }>; manualFieldIds: string[] }) => {
          if (!serverSnapshot) throw new Error('analysis_required')
          const fieldIds = new Set(serverSnapshot.fields.map(field => field.fieldId))
          const addIds = new Set(serverSnapshot.repeatableGroups.map(group => group.addButtonId).filter(Boolean))
          for (const action of plan.actions) if (!fieldIds.has(action.fieldId) && !(action.type === 'add_record' && addIds.has(action.fieldId))) throw new Error(`invalid_plan_field:${action.fieldId}`)
          for (const fieldId of plan.manualFieldIds) if (!fieldIds.has(fieldId)) throw new Error(`invalid_manual_field:${fieldId}`)
          transition('values_ready')
          const ledger = new Map(serverActions.map(action => [action.actionId, action]))
          for (const action of plan.actions) ledger.set(action.actionId, action)
          serverActions = [...ledger.values()]
          serverManual = [...new Set([...serverManual, ...plan.manualFieldIds])]
          calls.push(`clientPlan:${plan.actions.length}/${plan.manualFieldIds.length}`)
        },
        event: async (_id: string, input: { event: string; results?: FieldResult[]; summary?: { filled: number; failed: number; manual: number; skipped: number } }) => {
          if (input.event === 'started') { transition('client_filling'); calls.push('started'); return }
          if (input.event === 'closed') { transition('closed'); return }
          if (input.event !== 'filled') return
          const results = input.results || []
          for (const result of results) {
            const binding = serverActions.some(action => action.actionId === result.actionId && action.fieldId === result.fieldId)
            const manual = result.status === 'manual' && serverManual.includes(result.fieldId)
            if (!binding && !manual) throw new Error(`unknown_result_action:${result.fieldId}`)
            if (result.status === 'filled' && !result.verified) throw new Error('unverified_filled_result')
          }
          const summary = { filled: 0, failed: 0, manual: 0, skipped: 0 }
          for (const result of results) summary[result.status]++
          if (input.summary && (input.summary.filled !== summary.filled || input.summary.failed !== summary.failed || input.summary.skipped !== summary.skipped || input.summary.manual < summary.manual)) throw new Error('summary_mismatch')
          const byField = new Map<string, FieldResult[]>()
          for (const result of results) byField.set(result.fieldId, [...(byField.get(result.fieldId) || []), result])
          for (const duplicates of byField.values()) if (duplicates.length > 1 && !duplicates.every(result => serverActions.some(action => action.actionId === result.actionId && action.fieldId === result.fieldId && action.type === 'add_record'))) throw new Error('duplicate_field_result')
          transition('closed')
          calls.push(`filled:${results.length}`)
        },
        popup: async () => ({ optionId: null }),
        saveLog: async () => {},
      }
      const runtime = new RecruitmentRuntime(document, transport as never)
      const state = await runtime.startFill()
      return { status: state.status, reason: state.reason, summary: state.summary, coverage: state.coverage, results: state.results, serverSnapshot: serverSnapshot as PageSnapshot | null, serverActions: serverActions.length, serverManual: serverManual.length, calls }
    }, profile())
    assert.equal(output.status, 'closed')
    assert.equal(output.reason, undefined)
    assert.equal(output.summary.failed, 0, JSON.stringify(output.results.filter(result => result.status === 'failed')))
    assert.ok(output.summary.filled > 30)
    assert.ok(output.calls.some(call => call.startsWith('filled:')), '结束时必须提交 filled 结果')
    // 分步门控与增栏会改变字段集合：需要同步到最新快照，但不能每个字段写入都重登记。
    assert.ok(output.calls.filter(call => call.startsWith('analyze:')).length >= 3)
    assert.ok(output.calls.filter(call => call.startsWith('analyze:')).length < 25, JSON.stringify(output.calls))
    assert.ok(output.serverSnapshot)
    assert.deepEqual(output.coverage, calculateFieldCoverage(output.serverSnapshot!.fields, output.results))
  } finally {
    await browser.close()
  }
})

test('蚂蚁空简历的瞬态预览会自动进入编辑态，不把编辑门控误判为不可用', async () => {
  const fast = await runFixture('step=intent&transient=120')
  try {
    const output = await fast.page.evaluate(async facts => {
      const site = (window as unknown as { antgroupFixture: { antgroupSiteAdapter: typeof antgroupSiteAdapter } }).antgroupFixture.antgroupSiteAdapter
      const signal = new AbortController().signal
      const first = site.plan(site.capture(document), facts)
      const gate = first.actions.find(action => action.fieldId === 'antgroup:gate:intention')!
      const outcome = await site.execute(document, gate, signal)
      const settled = site.capture(document)
      return { outcome, editMode: site.verify(document, gate) && settled.fields.some(field => field.fieldId === 'antgroup:personal:0:name'), resumeEditGate: settled.fields.some(field => field.fieldId === 'antgroup:gate:resumeEdit') }
    }, profile())
    assert.equal(output.outcome.verified, true)
    assert.equal(output.editMode, true)
    assert.equal(output.resumeEditGate, false)
  } finally { await fast.browser.close() }

  const slow = await runFixture('step=intent&transient=1200')
  try {
    const output = await slow.page.evaluate(async facts => {
      const win = window as unknown as { antgroupFixture: { antgroupSiteAdapter: typeof antgroupSiteAdapter }; __antgroupFixture: { clicks: Record<string, number> } }
      const site = win.antgroupFixture.antgroupSiteAdapter
      const signal = new AbortController().signal
      const first = site.plan(site.capture(document), facts)
      const gate = first.actions.find(action => action.fieldId === 'antgroup:gate:intention')!
      const gateOutcome = await site.execute(document, gate, signal)
      const preview = site.capture(document)
      const editGate = site.plan(preview, facts).actions.find(action => action.fieldId === 'antgroup:gate:resumeEdit')
      await new Promise(resolve => setTimeout(resolve, 800))
      const editOutcome = editGate ? await site.execute(document, editGate, signal) : undefined
      const after = site.capture(document)
      return { gateOutcome, previewGate: editGate?.fieldId, editOutcome, editFields: after.fields.some(field => field.fieldId === 'antgroup:personal:0:name'), editClicks: win.__antgroupFixture.clicks.editResume }
    }, profile())
    assert.equal(output.gateOutcome.verified, true)
    assert.equal(output.previewGate, 'antgroup:gate:resumeEdit')
    assert.equal(output.editOutcome?.verified, true)
    assert.equal(output.editFields, true)
    assert.equal(output.editClicks, 0)
  } finally { await slow.browser.close() }
})
