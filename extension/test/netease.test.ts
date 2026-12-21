/** 验证网易互娱 Ant Design 3 表单的采集、映射、增栏、控件写入和逐字段回读。 */
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { build } from 'esbuild'
import { chromium } from 'playwright'
import { experienceSchema, fieldSnapshotSchema, pageSnapshotSchema, profileSchema, type Profile } from '@recruitment/contracts'
import { neteaseSiteAdapter } from '../src/sites/netease'

const url = 'https://campus.game.163.com/app/sendFlow/1'

function profile(): Profile {
  return profileSchema.parse({
    basic: {
      fullName: 'TEST_NAME', gender: '男', phone: '13800000000', email: 'test@example.invalid', idType: '居民身份证',
      idNumber: 'TEST_ID_NUMBER', birthDate: '1990-01-01', nationality: '中国', wechat: 'TEST_WECHAT',
      nativePlace: { province: '河南省', city: '驻马店市', district: '' },
      currentLocation: { province: '', city: '', district: '' },
    },
    education: [
      {
        id: 'EDU_1', school: '测试大学', college: '测试学院', major: '测试专业', level: '本科',
        studyMode: '全日制统招', classRanking: '前10%', tutorName: '测试导师', laboratory: '测试实验室', labLevel: '',
        start: '2014-09-01', end: '2018-06-30',
        schoolLocation: { province: '北京市', city: '北京市', district: '' },
      },
      {
        id: 'EDU_2', school: '测试大学', college: '测试研究院', major: '测试专业二', level: '硕士',
        studyMode: '全日制统招', classRanking: '前15%', tutorName: '测试导师二', laboratory: '测试实验室二', labLevel: '',
        start: '2018-09-01', end: '2021-06-30',
        schoolLocation: { province: '北京市', city: '北京市', district: '' },
        isHighestDegree: '是',
      },
    ],
    work: [], internships: [], projects: [], campusActivities: [], papers: [], patents: [], certificates: [], languages: [], portfolio: [], awards: [],
  })
}

async function fixtureBundle() {
  return build({
    entryPoints: [new URL('../src/sites/netease/index.ts', import.meta.url).pathname],
    bundle: true, write: false, format: 'iife', globalName: 'neteaseFixture', platform: 'browser',
  })
}

async function runFixture() {
  const html = await readFile(new URL('../../fixtures/netease/application.html', import.meta.url), 'utf8')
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

test('网易只识别完善简历路由，并采集 Ant 3 控件与结构入口', async () => {
  const { browser, target } = await runFixture()
  try {
    await target.evaluate(facts => { (window as unknown as { __PROFILE__: unknown }).__PROFILE__ = facts }, profile())
    const output = await target.evaluate(() => {
      const site = (window as unknown as { neteaseFixture: { neteaseSiteAdapter: typeof neteaseSiteAdapter } }).neteaseFixture.neteaseSiteAdapter
      const snapshot = site.capture(document)
      const plan = site.plan(snapshot, (window as unknown as { __PROFILE__: Profile }).__PROFILE__)
      return {
        detected: site.detect(document), fieldCount: snapshot.fields.length, groups: snapshot.repeatableGroups.map(group => group.sectionId),
        valuesLeaked: snapshot.fields.some(field => !!field.currentValue),
        hasEducationAdd: snapshot.fields.some(field => field.semanticRole === 'add_record' && field.sectionId === 'education'),
        actionFields: plan.actions.map(action => action.fieldId),
        manualFields: plan.manualFields,
      }
    })
    assert.equal(output.detected, true)
    assert.ok(output.fieldCount > 15)
    assert.ok(output.groups.includes('education'))
    assert.ok(output.groups.includes('portfolio'))
    assert.equal(output.valuesLeaked, false)
    assert.equal(output.hasEducationAdd, true)
    assert.ok(output.actionFields.includes('netease:basic:0:name'))
    assert.ok(output.actionFields.includes('netease:education:0:school') === false, '新增前不得规划未存在的教育字段')
    assert.ok(output.manualFields.some(field => field.fieldId === 'netease:basic:0:idCard'))
    assert.ok(output.manualFields.some(field => field.fieldId === 'netease:basic:0:mobile'))
    assert.ok(output.manualFields.some(field => field.fieldId === 'netease:basic:0:email'))
  } finally {
    await browser.close()
  }
})

test('网易 Fixture 完成新增教育记录并回读文本、下拉、日期、月范围和级联', async () => {
  const { browser, target } = await runFixture()
  try {
    await target.evaluate(facts => { (window as unknown as { __PROFILE__: unknown }).__PROFILE__ = facts }, profile())
    const output = await target.evaluate(async () => {
      const site = (window as unknown as { neteaseFixture: { neteaseSiteAdapter: typeof neteaseSiteAdapter } }).neteaseFixture.neteaseSiteAdapter
      const facts = (window as unknown as { __PROFILE__: Profile }).__PROFILE__
      const signal = new AbortController().signal
      const firstResults: Record<string, string> = {}
      const educationResults: Record<string, string> = {}
      const mappingTiers: Record<string, string | undefined> = {}
      const attempted = new Set<string>()
      let plan = site.plan(site.capture(document), facts)
      // 与运行时一致：每个已验证写入后重新采集和规划，避免测试掩盖重采后的记录保护问题。
      for (let guard = 0; guard < 200; guard += 1) {
        const action = plan.actions.find(item => !attempted.has(item.actionId))
        if (!action) break
        attempted.add(action.actionId)
        const outcome = await site.execute(document, action, signal)
        const results = action.fieldId.startsWith('netease:education:') ? educationResults : firstResults
        results[`${action.type}:${action.fieldId}`] = `${outcome.status}/${outcome.reason}`
        if (action.fieldId === 'netease:education:0:classRank') mappingTiers.rank0 = outcome.mappingTier
        if (action.fieldId === 'netease:education:1:classRank') mappingTiers.rank1 = outcome.mappingTier
        if (outcome.status === 'filled' && outcome.verified) plan = site.plan(site.capture(document), facts)
      }
      const selected = (selector: string) => document.querySelector<HTMLElement>(selector)?.getAttribute('title') || document.querySelector<HTMLElement>(selector)?.textContent?.trim() || ''
      const value = (selector: string) => document.querySelector<HTMLInputElement>(selector)?.value || ''
      const education = document.querySelector('#resume_education_form .u-wraps')
      const educationRecords = [...document.querySelectorAll('#resume_education_form .u-wraps')]
      const rankOf = (record: Element | undefined) => {
        const item = record ? [...record.querySelectorAll<HTMLElement>('.ant-form-item')].find(node => node.querySelector('.ant-form-item-label')?.textContent?.trim() === '班级排名') : undefined
        const chosen = item?.querySelector<HTMLElement>('.ant-select-selection-selected-value')
        return chosen?.getAttribute('title') || chosen?.textContent?.trim() || ''
      }
      return {
        firstResults, educationResults, mappingTiers, educationCount: educationRecords.length, ranks: educationRecords.map(rankOf),
        name: value('#name'), nationality: selected('#nationality .ant-select-selection-selected-value'),
        gender: document.querySelector('.ant-radio-wrapper-checked')?.textContent?.trim() || '', wechat: value('#wechat'),
        birthDate: value('#birthDate input'), graduateDate: value('#graduateDate input'),
        schoolCity: document.querySelector('#schoolCityCode .ant-cascader-picker-label')?.textContent?.trim() || '',
        hometown: document.querySelector('#hometownCode .ant-cascader-picker-label')?.textContent?.trim() || document.querySelector('#hometownCityCode .ant-cascader-picker-label')?.textContent?.trim() || '',
        educationStart: education?.querySelector<HTMLInputElement>('[id^="resume_education_form_time["] .ant-calendar-picker-input')?.value || '',
        educationEnd: education?.querySelector<HTMLInputElement>('.hitherto-input input')?.value || '',
        school: education?.querySelector<HTMLInputElement>('[id^="resume_education_form_schoolId["]')?.closest('.ant-select')?.querySelector<HTMLElement>('.ant-select-selection-selected-value')?.getAttribute('title') || '',
        college: education?.querySelector<HTMLInputElement>('[id^="resume_education_form_academyName["]')?.value || '',
        major: education?.querySelector<HTMLInputElement>('[id^="resume_education_form_majorName["]')?.value || '',
        laboratory: education?.querySelector<HTMLInputElement>('[id^="resume_education_form_labName["]')?.value || '',
        tutor: education?.querySelector<HTMLInputElement>('[id^="resume_education_form_mentorName["]')?.value || '',
        fullTime: !!education?.querySelector<HTMLInputElement>('.ant-checkbox-input')?.checked,
      }
    })
    for (const [key, outcome] of Object.entries(output.firstResults)) assert.equal(outcome, 'filled/verified', key)
    for (const [key, outcome] of Object.entries(output.educationResults)) assert.equal(outcome, 'filled/verified', key)
    assert.equal(output.name, 'TEST_NAME')
    assert.equal(output.nationality, '中国')
    assert.equal(output.gender, '男')
    assert.equal(output.wechat, 'TEST_WECHAT')
    assert.equal(output.birthDate, '1990-01-01')
    assert.equal(output.graduateDate, '2021-06-30')
    assert.equal(output.schoolCity, '中国 / 北京市 / 北京市')
    assert.equal(output.hometown, '中国 / 河南省 / 驻马店市')
    assert.equal(output.educationStart, '2014-09')
    assert.equal(output.educationEnd, '2018-06')
    assert.equal(output.educationCount, 2)
    assert.deepEqual(output.ranks, ['前10%', '前20%'])
    assert.equal(output.mappingTiers.rank0, 'exact')
    assert.equal(output.mappingTiers.rank1, 'normalized')
    assert.equal(output.school, '测试大学')
    assert.equal(output.college, '测试学院')
    assert.equal(output.major, '测试专业')
    assert.equal(output.laboratory, '测试实验室')
    assert.equal(output.tutor, '测试导师')
    assert.equal(output.fullTime, true)
  } finally {
    await browser.close()
  }
})

test('网易覆盖失败恢复旧值，重采后不写只读字段', async () => {
  const { browser, target } = await runFixture()
  try {
    const result = await target.evaluate(async facts => {
      const site = (window as unknown as { neteaseFixture: { neteaseSiteAdapter: typeof neteaseSiteAdapter } }).neteaseFixture.neteaseSiteAdapter
      const input = document.querySelector<HTMLInputElement>('#wechat')!
      input.value = 'OLD_VALUE'
      const signal = new AbortController().signal
      const action = site.plan(site.capture(document), facts).actions.find(item => item.fieldId === 'netease:basic:0:wechat')!
      input.addEventListener('input', () => { input.value = '' }, { once: true })
      const failed = await site.execute(document, action, signal)
      const restored = input.value
      input.readOnly = true
      const readonly = await site.execute(document, action, signal)
      const planned = site.plan(site.capture(document), facts).actions.some(item => item.fieldId === action.fieldId)
      input.readOnly = false
      const success = await site.execute(document, action, signal)
      return [failed.reason, restored, readonly.status, planned, success.verified, input.value]
    }, profile())
    assert.deepEqual(result, ['readback_mismatch', 'OLD_VALUE', 'failed', false, true, 'TEST_WECHAT'])
  } finally { await browser.close() }
})

test('网易覆盖已有教育记录，不改游戏经历，未知竞赛仍用其他', () => {
  const facts = profile()
  facts.awards = [{ id: 'AWARD_1', type: '竞赛奖项', name: '某未知算法挑战赛', level: 'top10', date: '2023-08-20', description: '决赛二等奖' }]
  const field = (sectionId: string, recordIndex: number, key: string, label: string, controlType: 'text' | 'select', signals: string[] = []) => fieldSnapshotSchema.parse({
    fieldId: `netease:${sectionId}:${recordIndex}:${key}`, sectionId, recordIndex, label, controlType,
    evidence: { labelSource: 'adapter', labelCandidates: [{ source: 'adapter', text: label }], controlSignals: signals, confidence: 1 },
  })
  const snapshot = pageSnapshotSchema.parse({
    snapshotVersion: 1, capturedAt: '2026-12-08', page: { platform: 'netease', url, hostname: 'campus.game.163.com', title: '网易互娱校招官网' },
    sections: [], repeatableGroups: [], fields: [
      field('education', 0, 'major', '专业', 'text', ['netease:existing_record']),
      field('game', 0, 'gameName', '游戏名称', 'text'),
      field('contest', 0, 'contest', '大赛名称', 'select'),
    ],
  })
  const plan = neteaseSiteAdapter.plan(snapshot, facts)
  assert.equal(plan.actions.find(item => item.fieldId === 'netease:education:0:major')?.value, facts.education[0].major)
  assert.ok(plan.manualFields.some(item => item.fieldId === 'netease:game:0:gameName' && item.reason === 'no_profile_source'))
  const contest = plan.actions.find(action => action.fieldId === 'netease:contest:0:contest')
  assert.deepEqual(contest?.value, ['其他', '某未知算法挑战赛：决赛二等奖'])
})

test('网易教育经历没有至今入口时保持人工，不点击不存在的结束选项', () => {
  const facts = profile()
  facts.education[0].end = '至今'
  const snapshot = pageSnapshotSchema.parse({
    snapshotVersion: 1, capturedAt: '2026-12-15', page: { platform: 'netease', url, hostname: 'campus.game.163.com', title: '网易互娱校招官网' },
    sections: [], repeatableGroups: [], fields: [
      fieldSnapshotSchema.parse({
        fieldId: 'netease:education:0:time', sectionId: 'education', recordIndex: 0, label: '时间', controlType: 'date_range',
        evidence: { labelSource: 'adapter', labelCandidates: [{ source: 'adapter', text: '时间' }], controlSignals: [], confidence: 1 },
      }),
    ],
  })
  const plan = neteaseSiteAdapter.plan(snapshot, facts)
  assert.deepEqual(plan.actions, [])
  assert.deepEqual(plan.manualFields, [{ fieldId: 'netease:education:0:time', reason: 'ongoing_not_supported' }])
})

test('网易公司行业无法归入固定分类时选择页面其他', () => {
  const facts = profile()
  facts.work = [experienceSchema.parse({ id: 'WORK_1', organization: 'TEST_COMPANY', industry: '企业服务', role: 'TEST_ROLE', start: '2024-01-01', end: '2024-06-30' })]
  const snapshot = pageSnapshotSchema.parse({
    snapshotVersion: 1, capturedAt: '2026-12-15', page: { platform: 'netease', url, hostname: 'campus.game.163.com', title: '网易互娱校招官网' },
    sections: [], repeatableGroups: [], fields: [
      fieldSnapshotSchema.parse({
        fieldId: 'netease:work:0:companyType', sectionId: 'work', recordIndex: 0, label: '公司类型', controlType: 'select',
        evidence: { labelSource: 'adapter', labelCandidates: [{ source: 'adapter', text: '公司类型' }], controlSignals: [], confidence: 1 },
      }),
    ],
  })
  const plan = neteaseSiteAdapter.plan(snapshot, facts)
  assert.equal(plan.actions.find(action => action.fieldId === 'netease:work:0:companyType')?.value, '其他')
})
