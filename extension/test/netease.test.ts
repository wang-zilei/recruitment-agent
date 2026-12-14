/** 验证网易互娱 Ant Design 3 表单的采集、映射、增栏、控件写入和逐字段回读。 */
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { build } from 'esbuild'
import { chromium } from 'playwright'
import { fieldSnapshotSchema, pageSnapshotSchema, profileSchema, type Profile } from '@recruitment/contracts'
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
    education: [{
      id: 'EDU_1', school: '测试大学 ｜ Test University', college: '测试学院', major: '测试专业', level: '本科',
      studyMode: '全日制统招', classRanking: '前10%', tutorName: '测试导师', start: '2020-09-01', end: '2024-06-30',
      schoolLocation: { province: '北京市', city: '北京市', district: '' },
      isHighestDegree: '是',
    }],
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
      const first = site.capture(document)
      const firstPlan = site.plan(first, facts)
      const firstResults: Record<string, string> = {}
      for (const action of firstPlan.actions) {
        const outcome = await site.execute(document, action, signal)
        firstResults[`${action.type}:${action.fieldId}`] = `${outcome.status}/${outcome.reason}`
      }
      const second = site.capture(document)
      const secondPlan = site.plan(second, facts)
      const educationResults: Record<string, string> = {}
      for (const action of secondPlan.actions.filter(action => action.fieldId.startsWith('netease:education:'))) {
        const outcome = await site.execute(document, action, signal)
        educationResults[`${action.type}:${action.fieldId}`] = `${outcome.status}/${outcome.reason}`
      }
      const selected = (selector: string) => document.querySelector<HTMLElement>(selector)?.getAttribute('title') || document.querySelector<HTMLElement>(selector)?.textContent?.trim() || ''
      const value = (selector: string) => document.querySelector<HTMLInputElement>(selector)?.value || ''
      const education = document.querySelector('#resume_education_form .u-wraps')
      return {
        firstResults, educationResults,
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
    assert.equal(output.graduateDate, '2024-06-30')
    assert.equal(output.schoolCity, '中国 / 北京市 / 北京市')
    assert.equal(output.hometown, '中国 / 河南省 / 驻马店市')
    assert.equal(output.educationStart, '2020-09')
    assert.equal(output.educationEnd, '2024-06')
    assert.equal(output.school, '测试大学 ｜ Test University')
    assert.equal(output.college, '测试学院')
    assert.equal(output.major, '测试专业')
    assert.equal(output.tutor, '测试导师')
    assert.equal(output.fullTime, true)
  } finally {
    await browser.close()
  }
})

test('网易计划对已有记录、游戏经历和未知竞赛保持明确的人工边界', () => {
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
  assert.ok(plan.manualFields.some(item => item.fieldId === 'netease:education:0:major' && item.reason === 'existing_record_preserved'))
  assert.ok(plan.manualFields.some(item => item.fieldId === 'netease:game:0:gameName' && item.reason === 'no_profile_source'))
  const contest = plan.actions.find(action => action.fieldId === 'netease:contest:0:contest')
  assert.deepEqual(contest?.value, ['其他', '某未知算法挑战赛：决赛二等奖'])
})
