/** 验证腾讯校招 Element UI 表单的路由、映射、控件写入、增栏和已有值覆盖边界。 */
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { build } from 'esbuild'
import { chromium } from 'playwright'
import { pageSnapshotSchema, type Profile } from '@recruitment/contracts'
import { emptyProfile, emptyRecord } from '@recruitment/profile'
import { pendingRecordSaveGroup } from '../src/runtime'
import { tencentSiteAdapter } from '../src/sites/tencent'

const url = 'https://join.qq.com/resumeedit.html'

function profile() {
  const result = emptyProfile()
  Object.assign(result.basic, {
    fullName: 'TEST_NAME', gender: '男', phone: '13800000000', email: 'test@example.invalid', idNumber: '110101199001011234',
    idType: '居民身份证', nationality: '中国', wechat: 'TEST_WECHAT', emergencyContact: 'TEST_CONTACT', emergencyPhone: '13900000000',
    currentLocation: { province: '北京市', city: '北京市', district: '' },
  })
  result.education = [{
    ...(emptyRecord('education') as Profile['education'][number]),
    id: 'TEST_EDU', school: 'TEST_SCHOOL', college: 'TEST_COLLEGE', schoolLocation: { province: '广东省', city: '广州市', district: '' },
    level: '本科', academicDegree: '学士学位', degree: '', major: 'TEST_MAJOR', majorCategory: '', tutorName: '', labLevel: '', laboratory: '', studyMode: '',
    isHighestDegree: '', gpa: '3.8', ranking: '', classRanking: '前 10%', majorRanking: '', studyLength: '', schoolType: '', courses: '',
    researchDirection: 'TEST_DIRECTION', start: '2016-09-01', end: '2020-06-30',
  }]
  result.education.push({
    ...result.education[0], id: 'TEST_EDU_2', school: 'TEST_SCHOOL_2', college: 'TEST_COLLEGE_2', level: '硕士研究生',
    tutorName: 'TEST_TUTOR', researchDirection: 'TEST_DIRECTION_2', start: '2020-09-01', end: '2023-06-30',
  })
  result.internships = [{
    id: 'TEST_INTERN', organization: 'TEST_COMPANY', department: '', industry: '', location: '', role: 'TEST_ROLE',
    description: 'TEST_DESCRIPTION', achievements: '', start: '2023-07-01', end: '至今',
  }, {
    id: 'TEST_INTERN_2', organization: 'TEST_COMPANY_2', department: '', industry: '', location: '', role: 'TEST_ROLE_2',
    description: 'TEST_DESCRIPTION_2', achievements: '', start: '2024-07-01', end: '2025-06-30',
  }]
  result.awards = [{
    id: 'TEST_AWARD', type: '竞赛获奖', name: '蓝桥杯大赛', level: '', description: 'TEST_AWARD_REMARK', date: '2024-05-01',
  }]
  result.portfolio = [{ id: 'TEST_PORTFOLIO', name: 'TEST_PORTFOLIO_NAME', url: 'https://example.invalid/portfolio', fileName: '', fileType: '', fileSize: 0 }]
  result.languages = [{ ...(emptyRecord('languages') as Profile['languages'][number]), id: 'TEST_LANG', name: '英语', proficiency: '', listeningSpeaking: '', readingWriting: '', certificate: 'CET-6', certificateDate: '', score: '600' }]
  result.selfEvaluation = 'TEST_SELF_EVALUATION'
  return result
}

function snapshotWith(fields: unknown[], groups: unknown[] = []) {
  return pageSnapshotSchema.parse({
    snapshotVersion: 1, capturedAt: '2026-12-08', page: { platform: 'tencent', url, hostname: 'join.qq.com', title: '' },
    sections: [{ sectionId: 'basic', label: '基础信息', canonicalGroup: null }],
    repeatableGroups: groups, fields,
  })
}

test('腾讯只认精确简历路由和提交栏结构', () => {
  for (const candidate of ['https://example.invalid/resumeedit.html', 'https://join.qq.com/index.html']) {
    const document = { nodeType: 9, URL: candidate, querySelector: () => null, querySelectorAll: () => [] } as unknown as Document
    assert.equal(tencentSiteAdapter.detect(document), false)
  }
  const missingSubmit = {
    nodeType: 9, URL: url,
    querySelector: (selector: string) => selector === '#page-resume-sections2' ? { querySelector: () => ({ textContent: '基础信息' }) } : null,
    querySelectorAll: () => [],
  } as unknown as Document
  assert.equal(tencentSiteAdapter.detect(missingSubmit), false)
})

test('腾讯把 Web 词表收敛到页面学历、证件类型、排名和获奖类型', () => {
  const facts = profile()
  facts.basic.idType = '中国居民身份证'
  facts.education[0].level = '硕士'
  const snapshot = snapshotWith([
    { fieldId: 'tencent:basic:0:idType', sectionId: 'basic', name: 'idType', label: '个人证件', controlType: 'select', options: [{ id: 'a', label: '中国-居民身份证', value: '中国-居民身份证' }] },
    { fieldId: 'tencent:education:0:level', sectionId: 'education', recordIndex: 0, name: 'level', label: '学历', controlType: 'select', options: [{ id: 'b', label: '硕士研究生', value: '硕士研究生' }] },
    { fieldId: 'tencent:education:0:ranking', sectionId: 'education', recordIndex: 0, name: 'ranking', label: '成绩排名', controlType: 'select', options: [{ id: 'c', label: '前10%', value: '前10%' }] },
    { fieldId: 'tencent:award:0:prizeType', sectionId: 'award', recordIndex: 0, name: 'prizeType', label: '获奖类型', controlType: 'select', options: [{ id: 'd', label: '竞赛获奖', value: '竞赛获奖' }] },
  ], [{ groupId: 'tencent:education', sectionId: 'education', label: '教育经历', canonicalGroup: 'education', recordCount: 1, addButtonId: 'tencent:add:education' }])
  const plan = tencentSiteAdapter.plan(snapshot, facts)
  assert.deepEqual(plan.actions.map(action => [action.fieldId, action.value]), [
    ['tencent:basic:0:idType', '中国-居民身份证'],
    ['tencent:education:0:level', '硕士研究生'],
    ['tencent:education:0:ranking', '前10%'],
    ['tencent:award:0:prizeType', '竞赛获奖'],
  ])
})

test('腾讯覆盖已有姓名，锁定控件、无来源和精度不足保持人工', () => {
  const snapshot = snapshotWith([
    { fieldId: 'tencent:basic:0:name', sectionId: 'basic', name: 'name', label: '姓名', controlType: 'text', occupied: true, evidence: { labelSource: 'adapter', controlSignals: ['tencent:existing_value'], confidence: 1 } },
    { fieldId: 'tencent:basic:0:idNumber', sectionId: 'basic', name: 'idNumber', label: '个人证件', controlType: 'text', editable: false },
    { fieldId: 'tencent:basic:0:qq', sectionId: 'basic', name: 'qq', label: 'QQ号', controlType: 'text' },
    { fieldId: 'tencent:basic:0:phone', sectionId: 'basic', name: 'phone', label: '手机号码', controlType: 'text' },
    { fieldId: 'tencent:education:0:startDate', sectionId: 'education', recordIndex: 0, name: 'startDate', label: '开始时间', controlType: 'date' },
  ])
  const facts = profile()
  facts.education[0].start = '2016-09'
  const plan = tencentSiteAdapter.plan(snapshot, facts)
  assert.deepEqual(plan.actions.map(a => [a.fieldId, a.value]), [['tencent:basic:0:name', 'TEST_NAME']])
  assert.deepEqual(plan.manualFields.map(field => [field.fieldId, field.reason]), [
    ['tencent:basic:0:idNumber', 'not_editable'],
    ['tencent:basic:0:qq', 'no_profile_source'],
    ['tencent:basic:0:phone', 'phone_verification_required'],
    ['tencent:education:0:startDate', 'date_precision_insufficient'],
  ])
})

test('腾讯把「绩点/满绩」拆成页面两个数值字段，并按页面精度降精度', () => {
  const facts = profile()
  facts.education[0].gpa = '3.8/4.0'
  const snapshot = snapshotWith([
    { fieldId: 'tencent:education:0:gpa', sectionId: 'education', recordIndex: 0, name: 'gpa', label: 'GPA-GPA', controlType: 'text' },
    { fieldId: 'tencent:education:0:gpaBase', sectionId: 'education', recordIndex: 0, name: 'gpaBase', label: 'GPA-BASE', controlType: 'text' },
  ], [{ groupId: 'tencent:education', sectionId: 'education', label: '教育经历', canonicalGroup: 'education', recordCount: 1, addButtonId: 'tencent:add:education' }])
  const plan = tencentSiteAdapter.plan(snapshot, facts)
  assert.deepEqual(plan.actions.map(action => [action.fieldId, action.value]), [
    ['tencent:education:0:gpa', '3.8'],
    ['tencent:education:0:gpaBase', '4'],
  ])
  const noisy = profile()
  noisy.education[0].gpa = '3.6999999999999997/4.0'
  assert.deepEqual(tencentSiteAdapter.plan(snapshot, noisy).actions.map(action => action.value), ['3.7', '4'])
})

test('腾讯对无法解析成页面数值的绩点保持人工，不写入被页面改写的值', () => {
  const facts = profile()
  facts.education[0].gpa = '优秀'
  const snapshot = snapshotWith([
    { fieldId: 'tencent:education:0:gpa', sectionId: 'education', recordIndex: 0, name: 'gpa', label: 'GPA-GPA', controlType: 'text' },
    { fieldId: 'tencent:education:0:gpaBase', sectionId: 'education', recordIndex: 0, name: 'gpaBase', label: 'GPA-BASE', controlType: 'text' },
  ])
  const plan = tencentSiteAdapter.plan(snapshot, facts)
  assert.equal(plan.actions.length, 0)
  assert.deepEqual(plan.manualFields.map(field => [field.fieldId, field.reason]), [
    ['tencent:education:0:gpa', 'gpa_value_not_page_safe'],
    ['tencent:education:0:gpaBase', 'no_profile_source'],
  ])
})

test('腾讯级联最后一级按「城市｜区县」顺序给候选', () => {
  const facts = profile()
  facts.basic.currentLocation = { province: '上海市', city: '上海市', district: '浦东新区' }
  const snapshot = snapshotWith([
    { fieldId: 'tencent:basic:0:currentLocation', sectionId: 'basic', name: 'currentLocation', label: '当前所处地', controlType: 'cascade', options: [{ id: 'a', label: '中国大陆', value: '中国大陆' }] },
  ])
  const plan = tencentSiteAdapter.plan(snapshot, facts)
  assert.deepEqual(plan.actions[0]?.value, ['中国大陆', '上海市', '上海市|浦东新区'])
})

test('腾讯对竞赛获奖名称要求页面候选，缺失时整条不写', () => {
  const facts = profile()
  const snapshot = snapshotWith([
    { fieldId: 'tencent:award:0:prizeName', sectionId: 'award', recordIndex: 0, name: 'prizeName', label: '奖项名称', controlType: 'select', options: [{ id: 'a', label: '挑战杯中国大学生创业计划竞赛', value: '1' }] },
  ])
  const plan = tencentSiteAdapter.plan(snapshot, facts)
  assert.equal(plan.actions.length, 0)
  assert.equal(plan.manualFields[0]?.reason, 'award_name_option_missing')
})

test('腾讯覆盖已有基本信息，不操作手机验证', () => {
  const snapshot = snapshotWith([
    { fieldId: 'tencent:basic:0:name', sectionId: 'basic', name: 'name', label: '姓名', controlType: 'text', occupied: true, evidence: { labelSource: 'adapter', controlSignals: ['tencent:existing_value'], confidence: 1 } },
    { fieldId: 'tencent:basic:0:nationality', sectionId: 'basic', name: 'nationality', label: '国家/地区', controlType: 'select', options: [{ id: 'a', label: '中国', value: '中国' }] },
    { fieldId: 'tencent:basic:0:currentLocation', sectionId: 'basic', name: 'currentLocation', label: '当前所处地', controlType: 'cascade', options: [{ id: 'b', label: '中国大陆', value: '中国大陆' }] },
    { fieldId: 'tencent:basic:0:phone', sectionId: 'basic', name: 'phone', label: '手机号码', controlType: 'text' },
  ])
  const plan = tencentSiteAdapter.plan(snapshot, profile())
  assert.deepEqual(plan.actions.map(action => [action.fieldId, action.value]), [
    ['tencent:basic:0:name', 'TEST_NAME'],
    ['tencent:basic:0:nationality', '中国'],
    ['tencent:basic:0:currentLocation', ['中国大陆', '北京市', '北京市']],
  ])
  assert.deepEqual(plan.manualFields.map(field => [field.fieldId, field.reason]), [
    ['tencent:basic:0:phone', 'phone_verification_required'],
  ])
})

test('腾讯下拉匹配不到且页面有「其他」时落到其他，身份与学历类字段不兜底', () => {
  const facts = profile()
  facts.awards[0].type = '荣誉称号'
  facts.education[0].classRanking = '前30%'
  facts.basic.idType = '军官证'
  const snapshot = snapshotWith([
    { fieldId: 'tencent:award:0:prizeType', sectionId: 'award', recordIndex: 0, name: 'prizeType', label: '获奖类型', controlType: 'select', options: [{ id: 'a', label: '奖学金', value: '1' }, { id: 'b', label: '竞赛获奖', value: '2' }, { id: 'c', label: '其他', value: '3' }] },
    { fieldId: 'tencent:education:0:ranking', sectionId: 'education', recordIndex: 0, name: 'ranking', label: '成绩排名', controlType: 'select', options: [{ id: 'd', label: '前5%', value: '1' }, { id: 'e', label: '其他', value: '4' }] },
    { fieldId: 'tencent:basic:0:idType', sectionId: 'basic', name: 'idType', label: '个人证件', controlType: 'select', options: [{ id: 'f', label: '中国-居民身份证', value: '1' }, { id: 'g', label: '其他', value: '3' }] },
  ])
  const plan = tencentSiteAdapter.plan(snapshot, facts)
  assert.deepEqual(plan.actions.map(action => [action.fieldId, action.value]), [
    ['tencent:award:0:prizeType', '其他'],
    ['tencent:education:0:ranking', '其他'],
  ])
  assert.deepEqual(plan.manualFields.map(field => [field.fieldId, field.reason]), [['tencent:basic:0:idType', 'page_option_not_found']])
})

test('腾讯连续排名按实际候选保守归并并保留 normalized 映射层级', () => {
  const facts = profile()
  facts.education[0].classRanking = '前15%'
  const rankingField = (options: string[]) => ({
    fieldId: 'tencent:education:0:ranking', sectionId: 'education', recordIndex: 0, name: 'ranking', label: '成绩排名', controlType: 'select',
    options: options.map((label, index) => ({ id: String(index), label, value: label })),
  })
  const plan = tencentSiteAdapter.plan(snapshotWith([rankingField(['前5%', '前10%', '前20%', '其他'])]), facts)
  const action = plan.actions.find(item => item.fieldId === 'tencent:education:0:ranking')
  assert.equal(action?.value, '前20%')
  assert.equal(action?.mappingTier, 'normalized')

  const noCover = tencentSiteAdapter.plan(snapshotWith([rankingField(['前5%', '前10%'])]), facts)
  assert.equal(noCover.actions.some(item => item.fieldId === 'tencent:education:0:ranking'), false)
  assert.ok(noCover.manualFields.some(item => item.fieldId === 'tencent:education:0:ranking' && item.reason === 'page_option_not_found'))
})

test('腾讯已有记录按确认奖项改写；无来源不选其他，不推断至今，不改多余记录', () => {
  const facts = profile()
  facts.awards[0].type = '奖学金'
  facts.internships[0].end = ''
  const snapshot = snapshotWith([
    { fieldId: 'tencent:award:0:prizeType', sectionId: 'award', recordIndex: 0, name: 'prizeType', label: '获奖类型', controlType: 'select', options: [{ id: 'a', label: '奖学金', value: '1' }, { id: 'c', label: '其他', value: '3' }], evidence: { labelSource: 'adapter', controlSignals: ['tencent:existing_record'], confidence: 1 } },
    { fieldId: 'tencent:award:0:prizeName', sectionId: 'award', recordIndex: 0, name: 'prizeName', label: '奖项名称', controlType: 'text', occupied: true, evidence: { labelSource: 'adapter', controlSignals: ['tencent:existing_record', 'tencent:existing_value'], confidence: 1 } },
    { fieldId: 'tencent:award:1:prizeName', sectionId: 'award', recordIndex: 1, name: 'prizeName', label: '奖项名称', controlType: 'text', occupied: true },
    { fieldId: 'tencent:internship:0:ongoing', sectionId: 'internship', name: 'ongoing', label: '至今', controlType: 'checkbox' },
  ])
  const plan = tencentSiteAdapter.plan(snapshot, facts)
  assert.deepEqual(plan.actions.map(action => [action.fieldId, action.value]), [['tencent:award:0:prizeType', '奖学金'], ['tencent:award:0:prizeName', '蓝桥杯大赛']])
  assert.deepEqual(plan.manualFields.map(field => field.reason), ['no_profile_record', 'missing_confirmed_fact'])
  facts.awards[0].type = ''
  assert.ok(!tencentSiteAdapter.plan(snapshot, facts).actions.some(a => a.fieldId.endsWith(':prizeType')))
})

test('腾讯多记录只发增栏，不要求记录级保存', () => {
  const facts = profile()
  facts.education.push({ ...facts.education[0], id: 'TEST_EDU_2', school: 'TEST_SCHOOL_2' })
  const snapshot = snapshotWith([
    { fieldId: 'tencent:add:education', sectionId: 'education', recordIndex: 1, name: 'education', label: '添加学历', controlType: 'text', semanticRole: 'add_record' },
  ], [{ groupId: 'tencent:education', sectionId: 'education', label: '教育经历', canonicalGroup: 'education', recordCount: 1, addButtonId: 'tencent:add:education' }])
  const plan = tencentSiteAdapter.plan(snapshot, facts)
  assert.deepEqual(plan.actions.map(action => [action.type, action.recordIndex]), [['add_record', 1]])
  assert.equal(pendingRecordSaveGroup(snapshot, plan), undefined)
})

test('腾讯脱敏 Element UI：写入基础信息、教育、实习、获奖、作品并新增记录', {
  skip: existsSync(chromium.executablePath()) ? false : '需要本机 Playwright Chromium 执行 DOM 回归',
}, async () => {
  const html = await readFile(new URL('../../fixtures/tencent/application.html', import.meta.url), 'utf8')
  const bundle = await build({
    entryPoints: [new URL('../src/sites/tencent/index.ts', import.meta.url).pathname],
    bundle: true, write: false, format: 'iife', globalName: 'tencentFixture', platform: 'browser',
  })
  const browser = await chromium.launch()
  try {
    const target = await browser.newPage({ serviceWorkers: 'block' })
    await target.route('**/*', route => route.request().isNavigationRequest()
      ? route.fulfill({ contentType: 'text/html; charset=utf-8', body: html })
      : route.abort())
    await target.goto(url)
    await target.addScriptTag({ content: `${bundle.outputFiles[0].text}\nglobalThis.__name = fn => fn;` })
    const output = await target.evaluate(async facts => {
      const adapter = (window as unknown as { tencentFixture: { tencentSiteAdapter: typeof tencentSiteAdapter } }).tencentFixture.tencentSiteAdapter
      const signal = new AbortController().signal
      const detected = adapter.detect(document)
      document.querySelector<HTMLInputElement>('#page-resume-sections2 .person-name input.el-input__inner')!.value = 'OLD_NAME'
      const school = document.querySelector<HTMLInputElement>('#page-resume-sections4 .send_content > .experience_box .select input.inp')!
      school.value = 'OLD_SCHOOL'
      let writes = 0
      school.addEventListener('input', () => writes++)
      const results: { id: string; status: string; reason?: string }[] = []
      const attempted = new Set<string>()
      let snapshot = adapter.capture(document)
      let plan = adapter.plan(snapshot, facts)
      let queue = plan.actions.slice()
      for (let index = 0; index < queue.length; index++) {
        const action = queue[index]
        if (attempted.has(action.actionId)) continue
        attempted.add(action.actionId)
        const outcome = await adapter.execute(document, action, signal)
        const verified = outcome.status === 'filled' && outcome.verified && adapter.verify(document, action)
        results.push({ id: action.actionId, status: outcome.status, reason: outcome.reason })
        if (verified && action.type === 'add_record') {
          snapshot = adapter.capture(document)
          plan = adapter.plan(snapshot, facts)
          queue = plan.actions.filter(item => !attempted.has(item.actionId))
          index = -1
        }
        if (outcome.status === 'blocked') break
      }
      const sameSchool = plan.actions.find(a => a.fieldId === 'tencent:education:0:school')!
      await adapter.execute(document, sameSchool, signal)
      const read = (selector: string) => {
        const node = document.querySelector(selector) as HTMLInputElement | null
        return node ? node.value : ''
      }
      return {
        detected,
        writes,
        results,
        manual: plan.manualFields.map(field => field.reason),
        values: {
          name: read('#page-resume-sections2 .person-name input.el-input__inner'),
          nationality: read('#page-resume-sections2 .nationality .el-select input.el-input__inner'),
          idNumber: read('#page-resume-sections2 .identity .el-input input.el-input__inner'),
          location: read('#page-resume-sections2 .currentLocation .el-cascader input.el-input__inner'),
          school: read('#page-resume-sections4 .send_content > .experience_box:nth-of-type(1) .select input.inp'),
          tutor: read('#page-resume-sections4 .send_content > .experience_box:nth-of-type(2) .education_more input.el-input__inner'),
          eduStart: read('#page-resume-sections4 .el-date-editor:nth-of-type(1) input.el-input__inner'),
          awardName: read('#page-resume-sections8 .prize-name input.el-input__inner'),
          awardTime: read('#page-resume-sections8 .el-date-editor input.el-input__inner'),
          supplement: read('#page-resume-sections13 textarea.el-textarea__inner'),
        },
        educationRecords: document.querySelectorAll('#page-resume-sections4 .send_content > .experience_box').length,
        internshipRecords: document.querySelectorAll('#page-resume-sections5 .experience_box > .info_list').length,
        portfolioRecords: document.querySelectorAll('#page-resume-sections11 .box-continer').length,
        sofar: !!document.querySelector('#page-resume-sections5 .sofar_check.is-checked'),
        submitted: (window as unknown as { __tencentFixture: { submitted: () => boolean } }).__tencentFixture.submitted(),
      }
    }, profile())
    assert.equal(output.detected, true)
    assert.deepEqual(output.results.filter(result => result.status !== 'filled'), [])
    assert.equal(output.values.name, 'TEST_NAME')
    assert.equal(output.values.nationality, '中国')
    assert.equal(output.values.idNumber, '110101199001011234')
    assert.equal(output.values.location, '中国大陆 / 北京市 / 北京市')
    assert.equal(output.values.school, 'TEST_SCHOOL')
    assert.equal(output.writes, 1)
    assert.equal(output.values.tutor, 'TEST_TUTOR')
    assert.equal(output.values.eduStart, '2016-09-01')
    assert.equal(output.values.awardName, '蓝桥杯大赛')
    assert.equal(output.values.awardTime, '2024')
    assert.equal(output.values.supplement, 'TEST_SELF_EVALUATION')
    assert.equal(output.educationRecords, 2)
    assert.equal(output.internshipRecords, 2)
    assert.equal(output.portfolioRecords, 1)
    assert.equal(output.sofar, true)
    assert.equal(output.submitted, false)
  } finally {
    await browser.close()
  }
})
