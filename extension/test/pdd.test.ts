/** 验证拼多多简历页 antd v4 + rocket 混合表单的识别、采集、映射、保存门禁与记录保护。 */
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { build } from 'esbuild'
import { chromium } from 'playwright'
import { fieldSnapshotSchema, pageSnapshotSchema, profileSchema, type FieldResult, type FieldSnapshot, type FillAction, type PageSnapshot, type Profile } from '@recruitment/contracts'
import { fullCoverageProfile } from '../../tests/support/fullProfile'
import { retiredCompanyRoute } from '../src/form-router'
import { reconcileFinalFieldResult } from '../src/runtime'
import { pddSiteAdapter } from '../src/sites/pdd'

const url = 'https://careers.pddglobalhr.com/campus/personal-center/resume-detail'

test('拼多多只保留简历维护页，岗位投递页显式停止且不进入通用兜底', () => {
  assert.equal(retiredCompanyRoute('https://careers.pddglobalhr.com/campus/resume-apply'), 'site_pdd_apply')
  assert.equal(retiredCompanyRoute('https://careers.pddglobalhr.com/campus/resume-apply/'), 'site_pdd_apply')
  assert.equal(retiredCompanyRoute(url), undefined)
  // 页面状态不能靠每次 capture 后的 dispose 清理；保存资格用草稿标记跨 runtime 续接。
  assert.equal(pddSiteAdapter.dispose, undefined)
})

test('记录保存后旧字段按展示态保留，不被最终回读改判失败', () => {
  const result: FieldResult = { actionId: 'set:school', fieldId: 'pdd:education:0:school', status: 'filled', verified: true, reason: 'verified' }
  const action: FillAction = {
    actionId: 'set:school', fieldId: 'pdd:education:0:school', type: 'set_text', value: 'TEST_SCHOOL',
    source: { type: 'profile', path: 'education[].school' }, confidence: 1, recordIndex: 0,
  }
  const savedField: FieldSnapshot = fieldSnapshotSchema.parse({
    fieldId: 'pdd:education:0:school', sectionId: 'education', recordIndex: 0, label: '学校名称', controlType: 'readonly',
    placeholder: '', name: 'school', ariaLabel: '', currentValue: '', occupied: true, options: [], editable: false, framePath: [], sensitive: false,
  })
  assert.deepEqual(reconcileFinalFieldResult({ result, action, currentField: savedField, canVerify: true, verify: () => false }), result)
  assert.equal(reconcileFinalFieldResult({ result, action, currentField: { ...savedField, occupied: false, editable: true }, canVerify: true, verify: () => false }).status, 'failed')
  const addResult: FieldResult = { actionId: 'add', fieldId: 'pdd:add:education', status: 'filled', verified: true, reason: 'verified' }
  const addAction: FillAction = { ...action, actionId: 'add', fieldId: 'pdd:add:education', type: 'add_record', value: '' }
  assert.deepEqual(reconcileFinalFieldResult({ result: addResult, action: addAction, canVerify: true, verify: () => false }), addResult)
})

function profile(): Profile {
  return profileSchema.parse({
    basic: {
      fullName: 'TEST_NAME', gender: '女', phone: '13800000000', email: 'test@example.invalid', idType: '居民身份证',
      idNumber: 'TEST_ID_NUMBER', birthDate: '1999-01-01', ethnicity: '回', wechat: 'TEST_WECHAT',
      nativePlace: { province: '', city: '', district: '' },
      currentLocation: { province: '上海市', city: '上海市', district: '浦东新区' },
    },
    education: [{
      id: 'EDU_1', school: 'FIXTURE_SCHOOL', college: 'FIXTURE_COLLEGE', major: 'FIXTURE_MAJOR', level: '本科',
      studyMode: '全日制统招', classRanking: '前30%', start: '2020-09-01', end: '2024-06-30',
      schoolLocation: { province: '北京市', city: '北京市', district: '' }, isHighestDegree: '是',
    }],
    work: [], internships: [], projects: [], campusActivities: [], papers: [], patents: [], certificates: [],
    languages: [{ id: 'LANG_1', name: '英语', proficiency: '工作水平', listeningSpeaking: '', readingWriting: '', certificate: '专四优秀', certificateDate: '', score: '' }],
    portfolio: [], awards: [], selfEvaluation: 'TEST_SELF_EVALUATION',
  })
}

async function fixtureBundle() {
  return build({
    entryPoints: [new URL('../src/sites/pdd/index.ts', import.meta.url).pathname],
    bundle: true, write: false, format: 'iife', globalName: 'pddFixture', platform: 'browser',
  })
}

async function runFixture(query = '') {
  const html = await readFile(new URL('../../fixtures/pdd/application.html', import.meta.url), 'utf8')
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

test('拼多多只识别简历详情路由，并采集区块、结构入口与记录组', async () => {
  const { browser, target } = await runFixture()
  try {
    await target.evaluate(facts => { (window as unknown as { __PROFILE__: unknown }).__PROFILE__ = facts }, profile())
    const output = await target.evaluate(() => {
      const site = (window as unknown as { pddFixture: { pddSiteAdapter: typeof pddSiteAdapter } }).pddFixture.pddSiteAdapter
      const snapshot = site.capture(document)
      const plan = site.plan(snapshot, (window as unknown as { __PROFILE__: Profile }).__PROFILE__)
      return {
        detected: site.detect(document),
        sections: snapshot.sections.map(section => section.sectionId),
        groups: snapshot.repeatableGroups.map(group => `${group.sectionId}:${group.recordCount}:${group.addButtonId || 'none'}`),
        valuesLeaked: snapshot.fields.some(field => !!field.currentValue),
        addFields: snapshot.fields.filter(field => field.semanticRole === 'add_record').map(field => field.sectionId),
        saveFields: snapshot.fields.filter(field => field.semanticRole === 'save_record').length,
        actionFields: plan.actions.map(action => `${action.type}:${action.fieldId}`),
        manualFields: plan.manualFields,
      }
    })
    assert.equal(output.detected, true)
    assert.deepEqual(output.sections, ['basic', 'certificate', 'education', 'language', 'selfAssessment', 'account', 'resume', 'workFile'])
    assert.ok(output.groups.includes('education:0:pdd:add:education'))
    assert.ok(output.groups.includes('language:0:pdd:add:language'))
    // 附件必填与无来源的区块不暴露增栏入口。
    assert.ok(output.groups.includes('certificate:0:none'))
    assert.equal(output.valuesLeaked, false)
    assert.deepEqual(output.addFields.sort(), ['basic', 'education', 'language', 'selfAssessment'])
    // 展示态不暴露保存入口；语言门控只允许依据确认记录选“是”。
    assert.equal(output.saveFields, 0)
    assert.deepEqual(output.actionFields.sort(), ['add_record:pdd:add:basic', 'add_record:pdd:add:education', 'add_record:pdd:add:language', 'add_record:pdd:add:selfAssessment', 'choose_radio:pdd:language:0:hasOtherLanguage'])
    assert.ok(output.manualFields.some(field => field.fieldId === 'pdd:resume:0:resumeFile' && field.reason === 'file_metadata_local_only'))
    assert.ok(output.manualFields.some(field => field.fieldId === 'pdd:workFile:0:workFile' && field.reason === 'file_metadata_local_only'))
  } finally {
    await browser.close()
  }
})

test('拼多多基本信息编辑态映射必填字段并规划区块保存', async () => {
  const { browser, target } = await runFixture('?state=basic-edit')
  try {
    await target.evaluate(facts => { (window as unknown as { __PROFILE__: unknown }).__PROFILE__ = facts }, profile())
    const output = await target.evaluate(() => {
      const site = (window as unknown as { pddFixture: { pddSiteAdapter: typeof pddSiteAdapter } }).pddFixture.pddSiteAdapter
      const snapshot = site.capture(document)
      const plan = site.plan(snapshot, (window as unknown as { __PROFILE__: Profile }).__PROFILE__)
      return {
        fieldIds: snapshot.fields.map(field => field.fieldId),
        actionFields: plan.actions.map(action => `${action.type}:${action.fieldId}`),
        manualFields: plan.manualFields,
      }
    })
    assert.ok(output.fieldIds.includes('pdd:basic:0:graduateSchool'))
    assert.ok(output.actionFields.includes('set_text:pdd:basic:0:name'))
    assert.ok(output.actionFields.includes('choose_radio:pdd:basic:0:gender'))
    assert.ok(output.actionFields.includes('select_option:pdd:basic:0:nation'))
    assert.ok(output.actionFields.includes('set_date:pdd:basic:0:birth'))
    assert.ok(output.actionFields.includes('select_option:pdd:basic:0:cardType'))
    assert.ok(output.actionFields.includes('select_option:pdd:basic:0:currentAddress'))
    assert.ok(output.actionFields.includes('save_record:pdd:basic:0:save'))
    // 手机号在页面上禁用，奖学金类型没有 Web 来源。
    assert.ok(output.manualFields.some(field => field.fieldId === 'pdd:basic:0:phone' && field.reason === 'not_editable'))
    assert.ok(output.manualFields.some(field => field.fieldId === 'pdd:basic:0:scholarshipType' && field.reason === 'no_profile_source'))
    // 展示态区块不再重复暴露编辑入口。
    assert.equal(output.actionFields.includes('add_record:pdd:add:basic'), false)
  } finally {
    await browser.close()
  }
})

test('拼多多教育记录存在无来源必填时不保存且不再新增', async () => {
  const { browser, target } = await runFixture('?state=edu-edit&expand=1')
  try {
    await target.evaluate(facts => { (window as unknown as { __PROFILE__: unknown }).__PROFILE__ = facts }, profile())
    const output = await target.evaluate(() => {
      const site = (window as unknown as { pddFixture: { pddSiteAdapter: typeof pddSiteAdapter } }).pddFixture.pddSiteAdapter
      const snapshot = site.capture(document)
      const plan = site.plan(snapshot, (window as unknown as { __PROFILE__: Profile }).__PROFILE__)
      return {
        actionFields: plan.actions.map(action => `${action.type}:${action.fieldId}`),
        manualFields: plan.manualFields,
        recordTasks: plan.recordTasks,
      }
    })
    assert.ok(output.actionFields.includes('set_date:pdd:education:0:startDate'))
    assert.ok(output.actionFields.includes('select_option:pdd:education:0:school'))
    assert.ok(output.actionFields.includes('select_option:pdd:education:0:degreeType'))
    // 简历模型已有 laboratory 字段；测试简历没填时按缺事实处理，不再是「无来源」
    assert.ok(output.manualFields.some(field => field.fieldId === 'pdd:education:0:laboratory' && field.reason === 'missing_confirmed_fact'))
    // 是否保研是必填且 Web 无来源，记录必须停在编辑态交给用户补填。
    assert.ok(output.manualFields.some(field => field.fieldId === 'pdd:education:0:hasPostgraduateRecommendation' && field.reason === 'missing_confirmed_fact'))
    assert.equal(output.actionFields.includes('save_record:pdd:education:0:save'), false)
    assert.equal(output.actionFields.includes('add_record:pdd:add:education'), false)
    assert.ok((output.recordTasks || []).some(task => task.canonicalGroup === 'education' && task.targetCount === 1))
  } finally {
    await browser.close()
  }
})

test('拼多多学校字典无结果时使用页面添加学校全称并回读', async () => {
  const { browser, target } = await runFixture('?state=edu-edit')
  try {
    await target.evaluate(facts => {
      const value = structuredClone(facts) as Profile
      value.education[0].school = 'FIXTURE_CUSTOM_SCHOOL'
      ;(window as unknown as { __PROFILE__: unknown }).__PROFILE__ = value
    }, profile())
    const output = await target.evaluate(async () => {
      const site = (window as unknown as { pddFixture: { pddSiteAdapter: typeof pddSiteAdapter } }).pddFixture.pddSiteAdapter
      const facts = (window as unknown as { __PROFILE__: Profile }).__PROFILE__
      const action = site.plan(site.capture(document), facts).actions.find(item => item.fieldId === 'pdd:education:0:school')
      if (!action) return { reason: 'action_missing', status: 'missing', verified: false }
      const result = await site.execute(document, action, new AbortController().signal)
      return { reason: result.reason, status: result.status, verified: site.verify(document, action) }
    })
    assert.deepEqual(output, { reason: 'verified', status: 'filled', verified: true })
  } finally {
    await browser.close()
  }
})

test('拼多多教育条件必填项从 Web 确认资料取值', async () => {
  const { browser, target } = await runFixture('?state=edu-edit&expand=1')
  try {
    await target.evaluate(facts => { (window as unknown as { __PROFILE__: unknown }).__PROFILE__ = facts }, fullCoverageProfile())
    const output = await target.evaluate(() => {
      const site = (window as unknown as { pddFixture: { pddSiteAdapter: typeof pddSiteAdapter } }).pddFixture.pddSiteAdapter
      const facts = (window as unknown as { __PROFILE__: Profile }).__PROFILE__
      return site.plan(site.capture(document), facts).actions.map(action => `${action.type}:${action.fieldId}:${String(action.value)}`)
    })
    assert.ok(output.includes('select_option:pdd:education:0:hasPostgraduateRecommendation:否'))
    assert.ok(output.includes('select_option:pdd:education:0:hasPreAssociateDegree:否'))
    assert.ok(output.includes('select_option:pdd:education:0:hasDeparture:是'))
    assert.ok(output.includes('select_option:pdd:education:0:hasOffline:是'))
    assert.ok(output.includes('select_option:pdd:education:0:offlineDuration:1-6个月'))
  } finally {
    await browser.close()
  }
})

test('拼多多适配器草稿跨 runtime 保留保存资格', async () => {
  const { browser, target } = await runFixture('?state=edu-edit&expand=1')
  try {
    await target.evaluate(() => localStorage.setItem('pdd:adapter-draft:education:0', '1'))
    await target.evaluate(facts => { (window as unknown as { __PROFILE__: unknown }).__PROFILE__ = facts }, fullCoverageProfile())
    const output = await target.evaluate(() => {
      const site = (window as unknown as { pddFixture: { pddSiteAdapter: typeof pddSiteAdapter } }).pddFixture.pddSiteAdapter
      const facts = (window as unknown as { __PROFILE__: Profile }).__PROFILE__
      const snapshot = site.capture(document)
      const plan = site.plan(snapshot, facts)
      return {
        marker: snapshot.fields.find(field => field.fieldId === 'pdd:education:0:save')?.evidence?.controlSignals.includes('pdd:adapter_draft'),
        save: plan.actions.some(action => action.type === 'save_record' && action.fieldId === 'pdd:education:0:save'),
      }
    })
    assert.deepEqual(output, { marker: true, save: true })
  } finally {
    await browser.close()
  }
})

test('拼多多连续成绩排名向覆盖档位保守归并', async () => {
  const { browser, target } = await runFixture('?state=edu-edit')
  try {
    await target.evaluate(facts => {
      const value = structuredClone(facts) as Profile
      value.education[0].classRanking = ''
      value.education[0].majorRanking = ''
      value.education[0].ranking = '前15%'
      ;(window as unknown as { __PROFILE__: unknown }).__PROFILE__ = value
    }, profile())
    const output = await target.evaluate(async () => {
      const site = (window as unknown as { pddFixture: { pddSiteAdapter: typeof pddSiteAdapter } }).pddFixture.pddSiteAdapter
      const facts = (window as unknown as { __PROFILE__: Profile }).__PROFILE__
      const action = site.plan(site.capture(document), facts).actions.find(item => item.fieldId === 'pdd:education:0:rank')!
      const outcome = await site.execute(document, action, new AbortController().signal)
      return { value: action.value, mappingTier: action.mappingTier, outcome }
    })
    assert.equal(output.value, 'top30%')
    assert.equal(output.mappingTier, 'normalized')
    assert.equal(output.outcome.status, 'filled')
    assert.equal(output.outcome.mappingTier, 'normalized')
  } finally {
    await browser.close()
  }
})

test('拼多多多条奖励和论文按行写入且超长不静默截断', async () => {
  const { browser, target } = await runFixture('?state=basic-edit')
  try {
    const facts = profile()
    facts.awards = [
      { id: 'A1', type: '奖学金', name: '一等奖', level: '校级', date: '', description: '' },
      { id: 'A2', type: '奖学金', name: '二等奖', level: '国家级', date: '', description: '' },
    ]
    facts.papers = [
      { id: 'P1', title: '论文一', venue: '会议A', authorOrder: '', publishedAt: '', submissionChannel: '', influenceFactor: '', isCoreJournal: '', details: '' },
      { id: 'P2', title: '论文二', venue: '期刊B', authorOrder: '', publishedAt: '', submissionChannel: '', influenceFactor: '', isCoreJournal: '', details: '' },
    ]
    const output = await target.evaluate(async profileValue => {
      const site = (window as unknown as { pddFixture: { pddSiteAdapter: typeof pddSiteAdapter } }).pddFixture.pddSiteAdapter
      const snapshot = site.capture(document)
      const plan = site.plan(snapshot, profileValue)
      const awards = plan.actions.find(action => action.fieldId === 'pdd:basic:0:awards')!
      const papers = plan.actions.find(action => action.fieldId === 'pdd:basic:0:theoryPublish')!
      const longValue = structuredClone(profileValue)
      longValue.awards[0].name = '超长奖项'.repeat(200)
      const longPlan = site.plan(snapshot, longValue)
      const outcome = await site.execute(document, awards, new AbortController().signal)
      return {
        awardsValue: awards.value,
        papersValue: papers.value,
        domValue: document.querySelector<HTMLTextAreaElement>('#awards')?.value || '',
        outcome,
        longAction: longPlan.actions.some(action => action.fieldId === 'pdd:basic:0:awards'),
        longManual: longPlan.manualFields.find(item => item.fieldId === 'pdd:basic:0:awards')?.reason,
      }
    }, facts)
    assert.equal(output.awardsValue, '一等奖 校级\n二等奖 国家级')
    assert.equal(output.papersValue, '论文一 会议A\n论文二 期刊B')
    assert.equal(output.domValue, output.awardsValue)
    assert.deepEqual(output.outcome, { status: 'filled', verified: true, reason: 'verified' })
    assert.equal(output.longAction, false)
    assert.equal(output.longManual, 'value_too_long')
  } finally {
    await browser.close()
  }
})

test('拼多多按序覆盖已有教育，不重复写、不保存旧卡、不碰多余卡，失败恢复原值', async () => {
  const { browser, target } = await runFixture('?state=edu-edit')
  try {
    const output = await target.evaluate(async facts => {
      const site = (window as unknown as { pddFixture: { pddSiteAdapter: typeof pddSiteAdapter } }).pddFixture.pddSiteAdapter
      const form = document.querySelector('#education form')!
      const first = form.firstElementChild!
      first.after(first.cloneNode(true), first.cloneNode(true))
      facts.education.push({ ...facts.education[0], id: 'SECOND', major: 'SECOND_MAJOR' })
      let saves = 0, changes = 0
      form.addEventListener('click', event => { if ((event.target as HTMLElement).textContent === '保存') saves++ })
      const majors = Array.from(form.children, row => row.querySelector<HTMLInputElement>('input[id$="_speciality"]')!)
      majors.forEach(input => { input.value = 'OLD'; input.oninput = () => { changes++ } })
      const college = first.querySelector<HTMLInputElement>('input[id$="_college"]')!
      college.value = 'OLD_COLLEGE'
      const lab = first.querySelector<HTMLInputElement>('input[id$="_laboratory"]')!
      lab.value = 'NO_SOURCE'
      localStorage.setItem('pdd:adapter-draft:education:2', '1')
      const actions = () => site.plan(site.capture(document), facts).actions.filter(item => item.fieldId.startsWith('pdd:education:'))
      const initial = actions()
      const signal = new AbortController().signal
      const results = []
      for (const action of initial.filter(item => item.fieldId.endsWith(':speciality'))) results.push((await site.execute(document, action, signal)).verified)
      await site.execute(document, actions().find(item => item.fieldId.endsWith(':speciality'))!, signal)
      college.addEventListener('input', () => { college.value = '' }, { once: true })
      const failed = await site.execute(document, initial.find(item => item.fieldId.endsWith(':college'))!, signal)
      return { results, majors: majors.map(input => input.value), changes, saves, lab: lab.value, restored: college.value, reason: failed.reason,
        unsafe: [...initial, ...actions()].some(item => item.type === 'save_record' || item.recordIndex === 2 || item.fieldId.endsWith(':laboratory')) }
    }, profile())
    assert.deepEqual(output, { results: [true, true], majors: ['FIXTURE_MAJOR', 'SECOND_MAJOR', 'OLD'], changes: 2, saves: 0, lab: 'NO_SOURCE', restored: 'OLD_COLLEGE', reason: 'readback_mismatch', unsafe: false })
  } finally { await browser.close() }
})

test('拼多多已保存记录展示态只读且仍可新增下一条', async () => {
  const { browser, target } = await runFixture('?state=edu-saved')
  try {
    await target.evaluate(facts => { (window as unknown as { __PROFILE__: unknown }).__PROFILE__ = facts }, profile())
    const output = await target.evaluate(() => {
      const site = (window as unknown as { pddFixture: { pddSiteAdapter: typeof pddSiteAdapter } }).pddFixture.pddSiteAdapter
      const snapshot = site.capture(document)
      const plan = site.plan(snapshot, (window as unknown as { __PROFILE__: Profile }).__PROFILE__)
      return {
        recordFields: snapshot.fields.filter(field => field.sectionId === 'education' && !field.semanticRole).map(field => `${field.controlType}:${field.editable}`),
        actionFields: plan.actions.map(action => `${action.type}:${action.fieldId}`),
        manualFields: plan.manualFields,
      }
    })
    assert.ok(output.recordFields.length >= 8)
    assert.ok(output.recordFields.every(entry => entry === 'readonly:false'))
    assert.ok(output.manualFields.filter(field => field.fieldId.includes('pdd:education:')).every(field => field.reason === 'not_editable'))
    // 记录已保存且目标数已满足，教育区块不再产生任何动作。
    assert.equal(output.actionFields.some(entry => entry.includes('pdd:education')), false)
    assert.equal(output.actionFields.some(entry => entry.includes('add_record:pdd:add:education')), false)
  } finally {
    await browser.close()
  }
})

test('拼多多语言记录缺少笔译口译留学事实时不保存', async () => {
  const { browser, target } = await runFixture('?state=lang-edit')
  try {
    await target.evaluate(facts => { (window as unknown as { __PROFILE__: unknown }).__PROFILE__ = facts }, profile())
    const output = await target.evaluate(() => {
      const site = (window as unknown as { pddFixture: { pddSiteAdapter: typeof pddSiteAdapter } }).pddFixture.pddSiteAdapter
      const snapshot = site.capture(document)
      const plan = site.plan(snapshot, (window as unknown as { __PROFILE__: Profile }).__PROFILE__)
      return { actionFields: plan.actions.map(action => `${action.type}:${action.fieldId}`), manualFields: plan.manualFields }
    })
    assert.ok(output.actionFields.includes('select_option:pdd:language:0:type'))
    assert.ok(output.actionFields.includes('select_option:pdd:language:0:selfAssessmentLevel'))
    assert.ok(output.actionFields.includes('select_option:pdd:language:0:relatedCertificates'))
    assert.ok(output.manualFields.some(field => field.fieldId === 'pdd:language:0:translationExperience' && field.reason === 'missing_confirmed_fact'))
    assert.equal(output.actionFields.includes('save_record:pdd:language:0:save'), false)
  } finally {
    await browser.close()
  }
})

test('拼多多语言门控未设置时先选择是，再重新规划记录', async () => {
  const { browser, target } = await runFixture()
  try {
    await target.evaluate(facts => {
      (window as unknown as { __PROFILE__: unknown }).__PROFILE__ = facts
      document.querySelectorAll<HTMLInputElement>('#language input[value="true"]').forEach(input => { input.checked = false })
      document.querySelector('#language .rocket-radio-wrapper-checked')?.classList.remove('rocket-radio-wrapper-checked')
      document.querySelector('#language .rocket-radio-checked')?.classList.remove('rocket-radio-checked')
    }, profile())
    const output = await target.evaluate(() => {
      const site = (window as unknown as { pddFixture: { pddSiteAdapter: typeof pddSiteAdapter } }).pddFixture.pddSiteAdapter
      const snapshot = site.capture(document)
      const plan = site.plan(snapshot, (window as unknown as { __PROFILE__: Profile }).__PROFILE__)
      return { actionFields: plan.actions.map(action => `${action.type}:${action.fieldId}`), gate: snapshot.fields.find(field => field.semanticRole === 'record_gate') }
    })
    assert.equal(output.gate?.fieldId, 'pdd:language:0:hasOtherLanguage')
    assert.ok(output.actionFields.includes('choose_radio:pdd:language:0:hasOtherLanguage'))
  } finally {
    await browser.close()
  }
})

test('拼多多语言笔译、口译和留学经验从 Web 确认资料取值', async () => {
  const { browser, target } = await runFixture('?state=lang-edit')
  try {
    await target.evaluate(facts => { (window as unknown as { __PROFILE__: unknown }).__PROFILE__ = facts }, fullCoverageProfile())
    const output = await target.evaluate(() => {
      const site = (window as unknown as { pddFixture: { pddSiteAdapter: typeof pddSiteAdapter } }).pddFixture.pddSiteAdapter
      const facts = (window as unknown as { __PROFILE__: Profile }).__PROFILE__
      return site.plan(site.capture(document), facts).actions.map(action => `${action.type}:${action.fieldId}:${String(action.value)}`)
    })
    assert.ok(output.includes('select_option:pdd:language:0:selfAssessmentLevel:工作水平'))
    assert.ok(output.includes('select_option:pdd:language:0:translationExperience:1-3年该语言相关的笔译经验'))
    assert.ok(output.includes('select_option:pdd:language:0:interpretationExperience:1年以下该语言相关的口译经验'))
    assert.ok(output.includes('select_option:pdd:language:0:studyOverseaLivingExperience:无该语言相关国家或地区的留学/生活经历'))
  } finally {
    await browser.close()
  }
})

test('拼多多自我评价编辑态规划文本写入与区块保存', async () => {
  const { browser, target } = await runFixture('?state=self-edit')
  try {
    await target.evaluate(facts => { (window as unknown as { __PROFILE__: unknown }).__PROFILE__ = facts }, profile())
    const output = await target.evaluate(() => {
      const site = (window as unknown as { pddFixture: { pddSiteAdapter: typeof pddSiteAdapter } }).pddFixture.pddSiteAdapter
      const snapshot = site.capture(document)
      const plan = site.plan(snapshot, (window as unknown as { __PROFILE__: Profile }).__PROFILE__)
      return { actionFields: plan.actions.map(action => `${action.type}:${action.fieldId}`), manualFields: plan.manualFields }
    })
    assert.ok(output.actionFields.includes('set_text:pdd:selfAssessment:0:selfAssessment'))
    assert.ok(output.actionFields.includes('save_record:pdd:selfAssessment:0:save'))
    assert.ok(output.manualFields.every(field => ['file_metadata_local_only', 'existing_value_preserved'].includes(field.reason)))
  } finally {
    await browser.close()
  }
})

test('拼多多教育记录按填写、保存、新增下一条顺序推进', async () => {
  const { browser, target } = await runFixture()
  try {
    await target.evaluate(facts => {
      const value = structuredClone(facts) as Profile
      value.education = [
        { ...value.education[0], id: 'EDU_1', school: 'FIXTURE_SCHOOL', level: '博士', studyMode: '统招全日制', isHighestDegree: '是' },
        { ...value.education[0], id: 'EDU_2', school: '北京大学', level: '博士', studyMode: '统招全日制', isHighestDegree: '否' },
      ]
      ;(window as unknown as { __PROFILE__: unknown }).__PROFILE__ = value
    }, profile())
    const output = await target.evaluate(async () => {
      const site = (window as unknown as { pddFixture: { pddSiteAdapter: typeof pddSiteAdapter } }).pddFixture.pddSiteAdapter
      const facts = (window as unknown as { __PROFILE__: Profile }).__PROFILE__
      const attempted = new Set<string>()
      const sequence: string[] = []
      const outcomes: string[] = []
      for (let guard = 0; guard < 120; guard++) {
        const plan = site.plan(site.capture(document), facts)
        const action = plan.actions.find(item => !attempted.has(item.actionId)
          && (item.fieldId === 'pdd:add:education' || item.fieldId.startsWith('pdd:education:')))
        if (!action) break
        attempted.add(action.actionId)
        sequence.push(`${action.type}:${action.fieldId}`)
        const result = await site.execute(document, action, new AbortController().signal)
        outcomes.push(`${result.status}/${result.reason}`)
      }
      return { sequence, outcomes }
    })
    const firstSave = output.sequence.findIndex(item => item === 'save_record:pdd:education:0:save')
    const addIndices = output.sequence.flatMap((item, index) => item === 'add_record:pdd:add:education' ? [index] : [])
    assert.ok(firstSave >= 0)
    assert.equal(addIndices.length, 2)
    assert.ok(addIndices[1] > firstSave)
    assert.equal(output.sequence.filter(item => item.startsWith('save_record:')).length, 2)
    assert.ok(output.outcomes.every(item => item === 'filled/verified'))
  } finally {
    await browser.close()
  }
})

test('拼多多记录必填全部可解时才规划保存', () => {
  const facts = profile()
  const field = (key: string, required: boolean, editable = true, occupied = false): FieldSnapshot => fieldSnapshotSchema.parse({
    fieldId: `pdd:education:0:${key}`, sectionId: 'education', recordIndex: 0, label: key, controlType: 'text',
    placeholder: '', name: key, ariaLabel: '', required, currentValue: '', occupied, options: [], editable, framePath: [], sensitive: false,
    evidence: { labelSource: 'adapter', labelCandidates: [{ source: 'adapter', text: key }], controlSignals: [], confidence: 1 },
  })
  const snapshot: PageSnapshot = pageSnapshotSchema.parse({
    snapshotVersion: 1, capturedAt: '2026-12-09',
    page: { platform: 'pdd', url, hostname: 'careers.pddglobalhr.com', title: '拼多多集团-PDD校园招聘官网' },
    sections: [{ sectionId: 'education', label: '教育经历', canonicalGroup: 'education' }],
    fields: [
      field('startDate', true), field('endDate', true), field('school', true), field('education', true),
      field('speciality', true), field('rank', true), field('college', true), field('laboratory', false),
      field('degreeType', true), field('hasPostgraduateRecommendation', false),
      fieldSnapshotSchema.parse({ fieldId: 'pdd:education:0:save', sectionId: 'education', recordIndex: 0, label: '保存', controlType: 'text', placeholder: '', name: 'save', ariaLabel: '', required: false, currentValue: '', occupied: false, options: [], editable: true, framePath: [], sensitive: false, semanticRole: 'save_record' }),
    ],
    repeatableGroups: [{ groupId: 'pdd:education', sectionId: 'education', label: '教育经历', canonicalGroup: 'education', recordCount: 1, addButtonId: null }],
  })
  const plan = pddSiteAdapter.plan(snapshot, facts)
  assert.ok(plan.actions.some(action => action.type === 'save_record' && action.fieldId === 'pdd:education:0:save'))
  // 是否保研一旦变成必填，记录立刻不再保存。
  const blocked = pageSnapshotSchema.parse({ ...snapshot, fields: snapshot.fields.map(item => item.fieldId === 'pdd:education:0:hasPostgraduateRecommendation' ? field('hasPostgraduateRecommendation', true) : item) })
  const blockedPlan = pddSiteAdapter.plan(blocked, facts)
  assert.equal(blockedPlan.actions.some(action => action.type === 'save_record'), false)
  assert.ok(blockedPlan.manualFields.some(item => item.fieldId === 'pdd:education:0:hasPostgraduateRecommendation' && item.reason === 'missing_confirmed_fact'))
})

test('拼多多 Fixture 完成基本信息写入、逐控件回读与区块保存', async () => {
  const { browser, target } = await runFixture()
  try {
    await target.evaluate(facts => { (window as unknown as { __PROFILE__: unknown }).__PROFILE__ = facts }, profile())
    const output = await target.evaluate(async () => {
      const site = (window as unknown as { pddFixture: { pddSiteAdapter: typeof pddSiteAdapter } }).pddFixture.pddSiteAdapter
      const facts = (window as unknown as { __PROFILE__: Profile }).__PROFILE__
      const signal = new AbortController().signal
      const results: Record<string, string> = {}
      // 与运行时一致：每次写入后重新采集并重新规划，条件字段出现后保存动作会自动消失。
      const attempted = new Set<string>()
      for (let guard = 0; guard < 60; guard++) {
        const plan = site.plan(site.capture(document), facts)
        const action = plan.actions.find(item => !attempted.has(item.actionId) && (item.fieldId === 'pdd:add:basic' || item.fieldId.includes(':basic:')))
        if (!action) break
        attempted.add(action.actionId)
        const outcome = await site.execute(document, action, signal)
        results[`${action.type}:${action.fieldId}`] = `${outcome.status}/${outcome.reason}`
      }
      // 保存后区块回到展示态，回读必须走 displaycontent，而不是编辑态控件。
      const display = new Map(Array.from(document.querySelectorAll('#basic .ant-row.ant-form-item[displaycontent]')).map(row => [row.querySelector('.ant-form-item-label')?.textContent?.trim() || '', row.getAttribute('displaycontent') || '']))
      return {
        results,
        readback: {
          name: display.get('姓名'), gender: display.get('性别'), nation: display.get('民族'), birth: display.get('出生年月'),
          cardType: display.get('证件类型'), cardNo: display.get('证件号码'), graduateSchool: display.get('毕业学校'),
          graduateCollege: display.get('毕业学院'), speciality: display.get('毕业学校专业'), educationBackground: display.get('最高学历'),
          email: display.get('邮箱'), webChat: display.get('微信号'), currentAddress: display.get('现家庭住址'),
        },
        editing: !!document.querySelector('#basic [class*="index_save"]'),
      }
    })
    assert.equal(output.results['add_record:pdd:add:basic'], 'filled/verified')
    for (const [action, result] of Object.entries(output.results)) {
      assert.equal(result, 'filled/verified', `${action} -> ${result}`)
    }
    assert.deepEqual(output.readback, {
      name: 'TEST_NAME', cardNo: 'TEST_ID_NUMBER', graduateCollege: 'FIXTURE_COLLEGE', speciality: 'FIXTURE_MAJOR',
      email: 'test@example.invalid', webChat: 'TEST_WECHAT', gender: '女', nation: '回族', cardType: '身份证',
      educationBackground: '本科', birth: '1999-01', graduateSchool: 'FIXTURE_SCHOOL', currentAddress: '上海市/浦东新区',
    })
    // 保存成功后区块回到展示态，保存入口消失。
    assert.equal(output.editing, false)
  } finally {
    await browser.close()
  }
})

test('拼多多 Fixture 完成教育记录写入、保存与展示态回读', async () => {
  const { browser, target } = await runFixture()
  try {
    const facts = profile()
    await target.evaluate(value => { (window as unknown as { __PROFILE__: unknown }).__PROFILE__ = value }, {
      ...facts,
      education: [{ ...facts.education[0], level: '大专', isHighestDegree: '是' }],
    })
    const output = await target.evaluate(async () => {
      const site = (window as unknown as { pddFixture: { pddSiteAdapter: typeof pddSiteAdapter } }).pddFixture.pddSiteAdapter
      const profileFacts = (window as unknown as { __PROFILE__: Profile }).__PROFILE__
      const signal = new AbortController().signal
      const results: Record<string, string> = {}
      const attempted = new Set<string>()
      for (let guard = 0; guard < 60; guard++) {
        const plan = site.plan(site.capture(document), profileFacts)
        const action = plan.actions.find(item => !attempted.has(item.actionId) && (item.fieldId === 'pdd:add:education' || item.fieldId.startsWith('pdd:education:')))
        if (!action) break
        attempted.add(action.actionId)
        const outcome = await site.execute(document, action, signal)
        results[`${action.type}:${action.fieldId}`] = `${outcome.status}/${outcome.reason}`
      }
      const record = document.querySelector('#education form.ant-form > div')
      return {
        results,
        saved: !!record?.querySelector('[class*="wrapper-education-experience_editBtn"]'),
        guid: record?.querySelector('span[id$="_guid"]')?.getAttribute('value') || '',
        displayValues: Array.from(record?.querySelectorAll('.ant-row.ant-form-item[displaycontent]') || []).map(row => `${row.getAttribute('displaycontent')}`),
      }
    })
    assert.equal(output.results['add_record:pdd:add:education'], 'filled/verified')
    for (const [action, result] of Object.entries(output.results)) {
      assert.equal(result, 'filled/verified', `${action} -> ${result}`)
    }
    assert.equal(output.saved, true)
    assert.ok(output.guid.startsWith('FIXTURE_GUID'))
    assert.ok(output.displayValues.includes('2020-09'))
    assert.ok(output.displayValues.includes('2024-06'))
    assert.ok(output.displayValues.includes('FIXTURE_SCHOOL'))
    assert.ok(output.displayValues.includes('大专'))
    assert.ok(output.displayValues.includes('top30%'))
    assert.ok(output.displayValues.includes('统招全日制'))
  } finally {
    await browser.close()
  }
})
