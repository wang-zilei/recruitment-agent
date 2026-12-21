/** Feishu ATSX and UD Formily recognition, planning and DOM regression coverage. */
import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { build } from 'esbuild'
import { chromium } from 'playwright'
import type { ScanRoot } from '../src/dom'
import type { PageSnapshot } from '@recruitment/contracts'
import { fieldSnapshotSchema } from '@recruitment/contracts'
import { resolveFormMapping, sameRankingBucket } from '@recruitment/profile'
import { classifyFeishuControl, classifyFormilyFeishuControl, detectFeishuPage, feishuOptionCandidates, isFeishuCityField, normalizeFeishuCityName, sameFeishuOptionDisplay } from '../src/platforms/feishu'
import { normalizeFeishuStudyMode, planFeishu } from '../src/platforms/feishu/planner'
import { testProfile } from '../../tests/support/profile'

function fakeRoot(): ScanRoot {
  const document = {
    body: { classList: { contains: (name: string) => name === 'saas-career' } },
    querySelector: (selector: string) => selector === '.resumeEditForm-wrapper' ? {} : null,
  }
  return {
    matches: (selector: string) => selector === 'form.atsx-form',
    ownerDocument: document,
    querySelector: (selector: string) => selector.includes('resumeEditForm-basicInfoSection') ? {} : null,
    querySelectorAll: (selector: string) => selector === '.createFormSection-container'
      ? [{}, {}]
      : selector === '.atsx-form-item'
        ? [{}, {}, {}]
        : [],
  } as unknown as ScanRoot
}

function fakeItem(signals: Record<string, boolean>): HTMLElement {
  return {
    querySelector: (selector: string) => {
      if (selector === 'input[type="file"]') return signals.file ? {} : null
      if (selector === '.atsx-date-picker-period-month') return signals.period ? {} : null
      if (selector === '.atsx-date-picker') return signals.date ? { querySelector: () => ({ getAttribute: () => 'YYYY' }) } : null
      if (selector === '.atsx-radio-group') return signals.radio ? {} : null
      if (selector === '.atsx-checkbox-wrapper') return signals.checkbox ? {} : null
      if (selector === '.atsx-select') {
        return signals.select ? {
          matches: (candidate: string) => signals.autocomplete === true && candidate === '.atsx-select-combobox',
        } : null
      }
      if (selector === 'textarea.atsx-input') return signals.textarea ? {} : null
      if (selector === 'input.atsx-input:not([type="radio"]):not([type="checkbox"]):not([type="file"]),textarea.atsx-input') return signals.text ? {} : null
      if (selector === '.atsx-form-item-children') return signals.readonly ? {} : null
      return null
    },
    querySelectorAll: () => [],
  } as unknown as HTMLElement
}

function fakeUdRoot(withFields = true): ScanRoot {
  const module = {
    matches: () => false,
    classList: ['applyFormModuleWrapper__fixture'],
    querySelector: (selector: string) => {
      if (selector === ':scope > .applyFormModuleWrapper-left' || selector === ':scope > .applyFormModuleWrapper-right') return {}
      if (selector === '.ud-formily-item') return withFields ? {} : null
      if (selector === '.ud-formily-item .ud-formily-item-label-content') return withFields ? {} : null
      return null
    },
  }
  const document = {
    body: { classList: { contains: (name: string) => name === 'saas-career' } },
    querySelector: (selector: string) => selector === '.resumeEditForm-wrapper' ? {} : null,
  }
  return {
    matches: () => false,
    ownerDocument: document,
    querySelector: () => null,
    querySelectorAll: (selector: string) => selector === 'div[class*="applyFormModuleWrapper"]' ? [module] : [],
  } as unknown as ScanRoot
}

function fakeUdItem(signals: Record<string, boolean>, placeholder = ''): HTMLElement {
  const schoolInput = signals.schoolSelect ? {
    querySelector: () => null,
  } : null
  return {
    querySelector: (selector: string) => {
      if (selector === 'input[type="file"]') return signals.file ? {} : null
      if (selector === '.throne-biz-date-range-picker-wrapper') return signals.range ? {} : null
      if (selector === '.ud__picker') {
        return signals.picker ? {
          querySelector: (child: string) => child === 'input' ? { getAttribute: (name: string) => name === 'placeholder' ? placeholder : null } : null,
        } : null
      }
      if (selector === '.ud__radio-group') return signals.radio ? {} : null
      if (selector === '.ud__checkbox-wrapper' || selector === '.ud__checkbox') return signals.checkbox ? {} : null
      if (selector === '.ud__select') {
        if (!signals.select && !signals.schoolSelect) return null
        return {
          matches: () => false,
          querySelector: (child: string) => child === '.ud__input input.ud__native-input' ? schoolInput : null,
        }
      }
      if (selector === 'textarea.ud__textarea') return signals.textarea ? {} : null
      if (selector === '.ud__input input.ud__native-input') return signals.text ? {} : null
      if (selector === '.city-only-read__b989d9') return signals.city ? {} : null
      return null
    },
    querySelectorAll: () => [],
  } as unknown as HTMLElement
}

test('Feishu detection requires ATSX form, career shell and field structure together', () => {
  assert.equal(detectFeishuPage(fakeRoot()), true)
  assert.equal(detectFeishuPage({ querySelector: () => null } as unknown as ScanRoot), false)
})

test('Feishu detection also recognizes the UD Formily ATSX variant without host or path checks', () => {
  assert.equal(detectFeishuPage(fakeUdRoot(true)), true)
  assert.equal(detectFeishuPage(fakeUdRoot(false)), false)
})

test('Feishu control classification follows observed ATSX structures', () => {
  assert.equal(classifyFeishuControl(fakeItem({ period: true }), '起止时间'), 'month_range')
  assert.equal(classifyFeishuControl(fakeItem({ date: true }), '获奖时间'), 'year')
  assert.equal(classifyFeishuControl(fakeItem({ select: true, autocomplete: true }), '学校名称'), 'autocomplete')
  assert.equal(classifyFeishuControl(fakeItem({ select: true }), '学历'), 'select')
  assert.equal(classifyFeishuControl(fakeItem({ textarea: true }), '描述'), 'textarea')
  assert.equal(classifyFeishuControl(fakeItem({ text: true }), '姓名'), 'text')
  assert.equal(classifyFeishuControl(fakeItem({ radio: true }), '推荐方式'), 'radio')
  assert.equal(classifyFeishuControl(fakeItem({ checkbox: true }), '没有工作经历'), 'checkbox')
  assert.equal(classifyFeishuControl(fakeItem({ file: true }), '附件简历'), 'file')
  assert.equal(classifyFeishuControl(fakeItem({ readonly: true }), '意向城市'), 'readonly')
  const monthPicker = {
    querySelector: (selector: string) => selector === '.atsx-date-picker'
      ? { querySelector: () => ({ getAttribute: () => 'YYYY-MM' }) }
      : null,
    querySelectorAll: () => [],
  } as unknown as HTMLElement
  assert.equal(classifyFeishuControl(monthPicker, '出生日期'), 'month')
})

test('Feishu control classification follows observed UD Formily structures', () => {
  assert.equal(classifyFormilyFeishuControl(fakeUdItem({ range: true }), '起止时间'), 'month_range')
  assert.equal(classifyFormilyFeishuControl(fakeUdItem({ picker: true }, 'YYYY'), '获奖时间'), 'year')
  assert.equal(classifyFormilyFeishuControl(fakeUdItem({ schoolSelect: true }), '学校名称'), 'autocomplete')
  assert.equal(classifyFormilyFeishuControl(fakeUdItem({ select: true }), '性别'), 'select')
  assert.equal(classifyFormilyFeishuControl(fakeUdItem({ textarea: true }), '描述'), 'textarea')
  assert.equal(classifyFormilyFeishuControl(fakeUdItem({ text: true }), '姓名'), 'text')
  assert.equal(classifyFormilyFeishuControl(fakeUdItem({ radio: true }), '推荐方式'), 'radio')
  assert.equal(classifyFormilyFeishuControl(fakeUdItem({ checkbox: true }), '没有工作经历'), 'checkbox')
  assert.equal(classifyFormilyFeishuControl(fakeUdItem({ file: true }), '简历附件'), 'file')
  assert.equal(classifyFormilyFeishuControl(fakeUdItem({ city: true }), '意向城市'), 'readonly')
})

test('Feishu platform mappings cover descriptive labels without guessing options', () => {
  const page = { url: 'https://tenant.jobs.feishu.cn/campus/resume/1/apply', hostname: 'tenant.jobs.feishu.cn', title: '申请', platform: 'feishu' as const }
  const field = { label: '作品链接', ariaLabel: '', name: 'works[0].link', controlType: 'text' as const }
  assert.equal(resolveFormMapping(page, field, 'portfolio').path, 'portfolio[].url')
  assert.equal(resolveFormMapping(page, { ...field, label: '获奖名称' }, 'awards').path, 'awards[].name')
  assert.equal(resolveFormMapping(page, { ...field, label: '精通程度' }, 'languages').path, 'languages[].proficiency')
  assert.equal(resolveFormMapping(page, { ...field, label: '国籍（地区）' }, 'basic').path, 'basic.nationality')
  assert.equal(resolveFormMapping(page, { ...field, label: '描述' }, 'work').path, 'work[].description')
})

test('Feishu planner encodes ongoing work as 至今 and never invents an education end date', () => {
  const groupId = 'feishu:projects'
  const period = fieldSnapshotSchema.parse({
    fieldId: 'project-period',
    sectionId: groupId,
    recordIndex: 0,
    label: '起止时间',
    controlType: 'date_range',
    adapterId: 'feishu',
  })
  const snapshot: PageSnapshot = {
    snapshotVersion: 1,
    capturedAt: new Date(0).toISOString(),
    page: { url: 'https://tenant.jobs.feishu.cn/apply', title: '申请', hostname: 'tenant.jobs.feishu.cn', platform: 'feishu' },
    sections: [{ sectionId: groupId, label: '项目经历', canonicalGroup: 'projects' }],
    fields: [period],
    repeatableGroups: [{
      groupId,
      sectionId: groupId,
      label: '项目经历',
      canonicalGroup: 'projects',
      recordCount: 1,
      addButtonId: `${groupId}:add`,
      records: [{ recordIndex: 0, gateFieldId: null, gateState: 'unset', detailFieldIds: [period.fieldId] }],
    }],
    iframes: [],
  }
  const profile = testProfile()
  profile.projects[0].end = ''
  const ongoing = planFeishu(snapshot, profile)
  assert.deepEqual(ongoing.actions.find(action => action.fieldId === 'project-period')?.value, ['2025-03', '至今'])

  profile.projects[0].start = '2025-03-01'
  profile.projects[0].end = '2025-09-30'
  const fullDate = planFeishu(snapshot, profile)
  assert.deepEqual(fullDate.actions.find(action => action.fieldId === 'project-period')?.value, ['2025-03', '2025-09'])

  const educationId = 'feishu:education'
  const educationPeriod = fieldSnapshotSchema.parse({
    fieldId: 'education-period',
    sectionId: educationId,
    recordIndex: 0,
    label: '起止时间',
    controlType: 'date_range',
    adapterId: 'feishu',
  })
  profile.education[0].end = ''
  const educationSnapshot: PageSnapshot = {
    ...snapshot,
    sections: [{ sectionId: educationId, label: '教育经历', canonicalGroup: 'education' }],
    fields: [educationPeriod],
    repeatableGroups: [],
  }
  const education = planFeishu(educationSnapshot, profile)
  assert.equal(education.actions.some(action => action.fieldId === 'education-period'), false)
  assert.equal(education.manualFields.find(field => field.fieldId === 'education-period')?.reason, 'missing_confirmed_fact')

  profile.projects[0].start = '2025-09'
  profile.projects[0].end = '2025-06'
  const reversed = planFeishu(snapshot, profile)
  assert.equal(reversed.actions.some(action => action.fieldId === 'project-period'), false)
  assert.equal(reversed.manualFields.find(field => field.fieldId === 'project-period')?.reason, 'invalid_date_range')
})

test('Feishu planner reduces a confirmed award date to the year-only control', () => {
  const awardField = fieldSnapshotSchema.parse({
    fieldId: 'award-date',
    sectionId: 'feishu:awards',
    recordIndex: 0,
    label: '获奖时间',
    controlType: 'month',
    placeholder: 'YYYY',
    adapterId: 'feishu',
  })
  const snapshot: PageSnapshot = {
    snapshotVersion: 1,
    capturedAt: new Date(0).toISOString(),
    page: { url: 'https://tenant.jobs.feishu.cn/apply', title: '申请', hostname: 'tenant.jobs.feishu.cn', platform: 'feishu' },
    sections: [{ sectionId: 'feishu:awards', label: '获奖', canonicalGroup: 'awards' }],
    fields: [awardField],
    repeatableGroups: [],
    iframes: [],
  }
  const profile = testProfile()
  profile.awards[0].date = '2024-10-31'
  const plan = planFeishu(snapshot, profile)
  assert.equal(plan.actions.find(action => action.fieldId === 'award-date')?.value, '2024')
})

test('Feishu planner maps observed label hints, city tree and section-specific descriptions', () => {
  const fields = [
    fieldSnapshotSchema.parse({ fieldId: 'city', sectionId: 'feishu:basic', recordIndex: 0, label: '所在地点', name: 'current_city', controlType: 'select', required: true, adapterId: 'feishu' }),
    fieldSnapshotSchema.parse({ fieldId: 'native', sectionId: 'feishu:basic', recordIndex: 0, label: '籍贯（填写格式：xx省xx市）', controlType: 'text', required: true, adapterId: 'feishu' }),
    fieldSnapshotSchema.parse({ fieldId: 'current', sectionId: 'feishu:basic', recordIndex: 0, label: '目前所在地（填写格式：XX省XX市）', controlType: 'text', required: true, adapterId: 'feishu' }),
    fieldSnapshotSchema.parse({ fieldId: 'salary', sectionId: 'feishu:basic', recordIndex: 0, label: '要求待遇（年）', controlType: 'text', required: true, adapterId: 'feishu' }),
    fieldSnapshotSchema.parse({ fieldId: 'award-desc', sectionId: 'feishu:awards', recordIndex: 0, label: '描述', controlType: 'textarea', adapterId: 'feishu' }),
    fieldSnapshotSchema.parse({ fieldId: 'portfolio-desc', sectionId: 'feishu:portfolio', recordIndex: 0, label: '描述', controlType: 'textarea', adapterId: 'feishu' }),
  ]
  const snapshot: PageSnapshot = {
    snapshotVersion: 1,
    capturedAt: new Date(0).toISOString(),
    page: { url: 'https://tenant.jobs.feishu.cn/apply', title: '申请', hostname: 'tenant.jobs.feishu.cn', platform: 'feishu' },
    sections: [
      { sectionId: 'feishu:basic', label: '基本信息', canonicalGroup: 'basic' },
      { sectionId: 'feishu:awards', label: '获奖', canonicalGroup: 'awards' },
      { sectionId: 'feishu:portfolio', label: '作品', canonicalGroup: 'portfolio' },
    ],
    fields,
    repeatableGroups: [],
    iframes: [],
  }
  const profile = testProfile()
  profile.basic.nativePlace = { province: '江苏省', city: '南京市', district: '鼓楼区' }
  profile.awards[0].description = 'TEST_AWARD_DESCRIPTION'
  const plan = planFeishu(snapshot, profile)
  assert.equal(plan.actions.find(action => action.fieldId === 'city')?.value, '上海市')
  assert.equal(plan.actions.find(action => action.fieldId === 'city')?.source.path, 'basic.currentLocation.city')
  assert.equal(plan.actions.find(action => action.fieldId === 'native')?.value, '江苏省南京市')
  assert.equal(plan.actions.find(action => action.fieldId === 'current')?.value, '上海市')
  assert.equal(plan.actions.some(action => action.fieldId === 'salary'), false)
  assert.equal(plan.manualFields.find(field => field.fieldId === 'salary')?.reason, 'user_application_answer_required')
  assert.equal(plan.actions.find(action => action.fieldId === 'award-desc')?.value, 'TEST_AWARD_DESCRIPTION')
  assert.equal(plan.actions.some(action => action.fieldId === 'portfolio-desc'), false)
  assert.equal(plan.manualFields.find(field => field.fieldId === 'portfolio-desc')?.reason, 'missing_confirmed_fact')

  const withoutNativePlace = testProfile()
  const missing = planFeishu(snapshot, withoutNativePlace)
  assert.equal(missing.manualFields.find(field => field.fieldId === 'native')?.reason, 'missing_confirmed_fact')
})

test('Feishu select aliases and city normalization stay constrained to proven page semantics', () => {
  const proficiency = { sectionKey: 'languages' as const, label: '精通程度', controlType: 'select' as const, dataCy: 'language[0].proficiency' }
  assert.deepEqual(feishuOptionCandidates(proficiency, '熟练'), ['熟练', '商务会话'])
  assert.deepEqual(feishuOptionCandidates(proficiency, '精通'), ['精通', '无障碍沟通'])
  assert.deepEqual(feishuOptionCandidates(proficiency, '良好'), ['良好', '日常会话'])
  assert.deepEqual(feishuOptionCandidates(proficiency, '一般'), ['一般', '入门'])
  assert.equal(sameFeishuOptionDisplay(proficiency, '熟练', '商务会话', sameRankingBucket), true)

  const city = { sectionKey: 'basic' as const, label: '所在地点', controlType: 'select' as const, dataCy: 'current_city' }
  assert.deepEqual(feishuOptionCandidates(city, '上海市'), ['上海市', '上海'])
  assert.equal(normalizeFeishuCityName('上海市'), '上海')
  assert.equal(normalizeFeishuCityName('南京市'), '南京')
  assert.equal(sameFeishuOptionDisplay(city, '上海市', '上海', sameRankingBucket), true)
})

test('Feishu UD planner maps hometown and preferred city fields through confirmed Web values', () => {
  const basicId = 'feishu:basic'
  const applicationId = 'feishu:application'
  const basicField = (fieldId: string, label: string, name: string) => fieldSnapshotSchema.parse({
    fieldId, sectionId: basicId, recordIndex: 0, label, name, controlType: 'select', required: true, adapterId: 'feishu',
    evidence: { labelSource: 'adapter', controlSignals: ['feishu_ud_formily'], confidence: 1 },
  })
  const snapshot: PageSnapshot = {
    snapshotVersion: 1,
    capturedAt: new Date(0).toISOString(),
    page: { url: 'https://nio.jobs.feishu.cn/campus/resume/1/apply', title: '申请', hostname: 'nio.jobs.feishu.cn', platform: 'feishu' },
    sections: [
      { sectionId: basicId, label: '基本信息', canonicalGroup: 'basic' },
      { sectionId: applicationId, label: '申请信息', canonicalGroup: null },
    ],
    fields: [
      basicField('current-city', '所在地点', 'current_city'),
      basicField('hometown-city', '家乡', 'hometown_city'),
      basicField('preferred-cities', '期望工作地点', 'preferred_city_list'),
      fieldSnapshotSchema.parse({ fieldId: 'legacy-preferred', sectionId: applicationId, recordIndex: 0, label: '期望工作地点', name: 'application_preferred_city_list', controlType: 'select', adapterId: 'feishu' }),
    ],
    repeatableGroups: [],
    iframes: [],
  }
  const profile = testProfile()
  profile.basic.nativePlace = { province: '江苏省', city: '南京市', district: '鼓楼区' }
  profile.basic.targetLocations = '上海、杭州、北京'
  const plan = planFeishu(snapshot, profile)
  assert.equal(plan.actions.find(action => action.fieldId === 'current-city')?.value, '上海市')
  assert.equal(plan.actions.find(action => action.fieldId === 'hometown-city')?.value, '南京市')
  assert.equal(plan.actions.find(action => action.fieldId === 'hometown-city')?.source.path, 'basic.nativePlace.city')
  assert.equal(plan.actions.find(action => action.fieldId === 'preferred-cities')?.value, '上海、杭州、北京')
  assert.equal(plan.actions.find(action => action.fieldId === 'preferred-cities')?.source.path, 'basic.targetLocations')
  assert.equal(plan.manualFields.find(field => field.fieldId === 'legacy-preferred')?.reason, 'user_application_answer_required')

  const hometown = { sectionKey: 'basic' as const, label: '家乡', controlType: 'select' as const, dataCy: 'hometown_city' }
  const preferred = { sectionKey: 'basic' as const, label: '期望工作地点', controlType: 'select' as const, dataCy: 'preferred_city_list' }
  assert.equal(isFeishuCityField(hometown), true)
  assert.equal(isFeishuCityField(preferred), true)
})

test('Feishu UD planner maps study mode and award description without widening shared mappings', () => {
  assert.deepEqual(normalizeFeishuStudyMode('全日制统招'), { value: '统招全日制' })
  assert.deepEqual(normalizeFeishuStudyMode('非全日制统招'), { value: '统招非全日制' })
  assert.deepEqual(normalizeFeishuStudyMode('全日制'), { reason: 'study_mode_ambiguous' })

  const educationId = 'feishu:education'
  const awardsId = 'feishu:awards'
  const studyMode = fieldSnapshotSchema.parse({
    fieldId: 'study-mode',
    sectionId: educationId,
    recordIndex: 0,
    label: '学历类型',
    controlType: 'select',
    required: true,
    adapterId: 'feishu',
    evidence: { labelSource: 'adapter', controlSignals: ['feishu_ud_formily'], confidence: 1 },
  })
  const awardDescription = fieldSnapshotSchema.parse({
    fieldId: 'award-description',
    sectionId: awardsId,
    recordIndex: 0,
    label: '描述',
    controlType: 'textarea',
    adapterId: 'feishu',
    evidence: { labelSource: 'adapter', controlSignals: ['feishu_ud_formily'], confidence: 1 },
  })
  const applicationSource = fieldSnapshotSchema.parse({
    fieldId: 'recruit-source',
    sectionId: 'feishu:basic',
    recordIndex: 0,
    label: '招聘信息来源（请选择你首次获知安克创新校招信息的平台）',
    controlType: 'select',
    required: true,
    adapterId: 'feishu',
    evidence: { labelSource: 'adapter', controlSignals: ['feishu_ud_formily'], confidence: 1 },
  })
  const snapshot: PageSnapshot = {
    snapshotVersion: 1,
    capturedAt: new Date(0).toISOString(),
    page: { url: 'https://tenant.jobs.feishu.cn/campushirecn/resume/1/apply', title: '申请', hostname: 'tenant.jobs.feishu.cn', platform: 'feishu' },
    sections: [
      { sectionId: 'feishu:basic', label: '基本信息', canonicalGroup: 'basic' },
      { sectionId: educationId, label: '教育经历', canonicalGroup: 'education' },
      { sectionId: awardsId, label: '获奖', canonicalGroup: 'awards' },
    ],
    fields: [applicationSource, studyMode, awardDescription],
    repeatableGroups: [],
    iframes: [],
  }
  const profile = testProfile()
  profile.education[0].studyMode = '全日制统招'
  profile.awards[0].description = 'TEST_AWARD_DESCRIPTION'
  const plan = planFeishu(snapshot, profile)
  assert.equal(plan.actions.find(action => action.fieldId === 'study-mode')?.value, '统招全日制')
  assert.equal(plan.actions.find(action => action.fieldId === 'award-description')?.value, 'TEST_AWARD_DESCRIPTION')
  assert.equal(plan.manualFields.find(field => field.fieldId === 'recruit-source')?.reason, 'user_application_answer_required')

  profile.education[0].studyMode = '全日制'
  const ambiguous = planFeishu(snapshot, profile)
  assert.equal(ambiguous.actions.some(action => action.fieldId === 'study-mode'), false)
  assert.equal(ambiguous.manualFields.find(field => field.fieldId === 'study-mode')?.reason, 'study_mode_ambiguous')
})

type UdFixtureBundles = { adapter: string; runtime: string }
let udFixtureBundles: Promise<UdFixtureBundles> | undefined
const skipBrowser = existsSync(chromium.executablePath()) ? false : '需要本机 Playwright Chromium 执行 DOM 回归'

function loadUdFixtureBundles(): Promise<UdFixtureBundles> {
  udFixtureBundles ||= Promise.all([
    build({
      entryPoints: [new URL('../src/platforms/feishu/index.ts', import.meta.url).pathname],
      bundle: true, write: false, format: 'iife', globalName: 'feishuAdapter', platform: 'browser',
    }),
    build({
      entryPoints: [new URL('../src/runtime.ts', import.meta.url).pathname],
      bundle: true, write: false, format: 'iife', globalName: 'feishuRuntimeBundle', platform: 'browser',
    }),
  ]).then(([adapter, runtime]) => ({ adapter: adapter.outputFiles[0].text, runtime: runtime.outputFiles[0].text }))
  return udFixtureBundles
}

async function withUdFixture<T>(run: (page: import('playwright').Page, bundles: UdFixtureBundles) => Promise<T>, query = ''): Promise<T> {
  const [html, script, bundles] = await Promise.all([
    readFile(new URL('../../fixtures/feishu/application-ud-formily.html', import.meta.url), 'utf8'),
    readFile(new URL('../../fixtures/feishu/ud-formily-fixture.js', import.meta.url), 'utf8'),
    loadUdFixtureBundles(),
  ])
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
    page.on('dialog', dialog => { void dialog.accept().catch(() => {}) })
    await page.route('**/*', route => {
      const url = route.request().url()
      if (route.request().isNavigationRequest()) return route.fulfill({ contentType: 'text/html; charset=utf-8', body: html })
      if (url.endsWith('ud-formily-fixture.js')) return route.fulfill({ contentType: 'text/javascript; charset=utf-8', body: script })
      return route.abort()
    })
    await page.goto(`https://anker-in.jobs.feishu.cn/campushirecn/resume/7592457961592097075/apply${query}`)
    await page.waitForFunction(() => (window as unknown as { FeishuUdFixtureReady?: boolean }).FeishuUdFixtureReady === true, undefined, { timeout: 5000 })
    await page.addScriptTag({ content: 'globalThis.__name = fn => fn;' })
    await page.addScriptTag({ content: bundles.adapter })
    await page.addScriptTag({ content: bundles.runtime })
    return await run(page, bundles)
  } finally {
    await browser.close()
  }
}

async function withAtsxFixture<T>(run: (page: import('playwright').Page, bundles: UdFixtureBundles) => Promise<T>): Promise<T> {
  const [html, bundles] = await Promise.all([
    readFile(new URL('../../fixtures/feishu/application.html', import.meta.url), 'utf8'),
    loadUdFixtureBundles(),
  ])
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
    page.on('dialog', dialog => { void dialog.accept().catch(() => {}) })
    await page.route('**/*', route => route.request().isNavigationRequest()
      ? route.fulfill({ contentType: 'text/html; charset=utf-8', body: html })
      : route.abort())
    await page.goto('https://arashivision.jobs.feishu.cn/campus/resume/1/apply')
    await page.waitForFunction(() => (window as unknown as { FeishuFixtureReady?: boolean }).FeishuFixtureReady === true, undefined, { timeout: 5000 })
    await page.addScriptTag({ content: 'globalThis.__name = fn => fn;' })
    await page.addScriptTag({ content: bundles.adapter })
    await page.addScriptTag({ content: bundles.runtime })
    return await run(page, bundles)
  } finally {
    await browser.close()
  }
}

async function withLocationTreeFixture<T>(run: (page: import('playwright').Page, bundles: UdFixtureBundles) => Promise<T>): Promise<T> {
  const [html, script, bundles] = await Promise.all([
    readFile(new URL('../../fixtures/feishu/location-tree.html', import.meta.url), 'utf8'),
    readFile(new URL('../../fixtures/feishu/location-tree-fixture.js', import.meta.url), 'utf8'),
    loadUdFixtureBundles(),
  ])
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
    await page.route('**/*', route => {
      const url = route.request().url()
      if (route.request().isNavigationRequest()) return route.fulfill({ contentType: 'text/html; charset=utf-8', body: html })
      if (url.endsWith('location-tree-fixture.js')) return route.fulfill({ contentType: 'text/javascript; charset=utf-8', body: script })
      return route.abort()
    })
    await page.goto('https://nio.jobs.feishu.cn/campus/resume/7719459801482774822/apply')
    await page.waitForFunction(() => (window as unknown as { FeishuLocationFixtureReady?: boolean }).FeishuLocationFixtureReady === true, undefined, { timeout: 5000 })
    await page.addScriptTag({ content: 'globalThis.__name = fn => fn;' })
    await page.addScriptTag({ content: bundles.adapter })
    await page.addScriptTag({ content: bundles.runtime })
    return await run(page, bundles)
  } finally {
    await browser.close()
  }
}

test('Feishu UD Formily fixture fills all mapped fields, adds records and reads back without forbidden actions', { skip: skipBrowser }, async () => {
  const backup = JSON.parse(await readFile(new URL('../../fixtures/full-profile.acceptance.backup.json', import.meta.url), 'utf8'))
  const profile = backup.resumes[0].profile as Record<string, any>
  const output = await withUdFixture(async page => page.evaluate(async profileValue => {
    const win = window as unknown as Record<string, any>
    const adapter = win.feishuAdapter
    const { RecruitmentRuntime } = win.feishuRuntimeBundle
    const clean = (value: unknown) => String(value ?? '').replace(/\s+/g, ' ').trim()
    const initialCapture = adapter.captureFeishuPage(document)
    const initialSnapshot = adapter.feishuPageSnapshot(document)
    const initialPlan = adapter.planFeishu(initialSnapshot, profileValue)
    const runtime = new RecruitmentRuntime(document.body, {
      loadWorkspace: async () => ({ resumes: [{ id: 'test', name: 'TEST_RESUME', profile: profileValue, revision: 1, updatedAt: '' }], activeResumeId: 'test', installId: 'test', connected: false, offline: true }),
      selectResume: async () => {},
      saveLog: async () => {},
    })
    await runtime.init()
    const state = await runtime.startFill()
    const final = runtime.capture()
    await runtime.destroy()
    const fieldOf = (scope: ParentNode, id: string) => scope.querySelector(`#formily-item-${id}`)
    const inputValue = (scope: ParentNode, id: string, raw = false) => {
      const element = fieldOf(scope, id)?.querySelector<HTMLInputElement | HTMLTextAreaElement>('input.ud__native-input,input.ud__picker-input,textarea')
      return raw ? String(element?.value ?? '') : clean(element?.value)
    }
    const selectValue = (scope: ParentNode, id: string) => clean(fieldOf(scope, id)?.querySelector('.ud__select__selector__selectItem')?.textContent)
    const rangeValue = (scope: ParentNode, id: string) => [...(fieldOf(scope, id)?.querySelectorAll<HTMLInputElement>('input.ud__native-input') || [])].map(input => input.value)
    const cards = (key: string) => [...document.querySelectorAll(`[data-array-list="${key}"] .apply-form-array-card__1d6856`)]
    return {
      detected: adapter.detectFeishuPage(document),
      captureSections: initialCapture.sections,
      captureFields: initialCapture.fields.map((field: any) => ({ label: field.label, controlType: field.controlType, required: field.required, dataCy: field.dataCy, variant: field.variant, options: field.options })),
      initialPlanManual: initialPlan.manualFields,
      initialGroups: initialSnapshot.repeatableGroups.map((group: any) => ({ group: group.canonicalGroup, count: group.recordCount })),
      status: state.status,
      detectionReason: state.detection.reason,
      summary: state.summary,
      results: state.results.map((result: any) => ({ fieldId: result.fieldId, label: result.label, status: result.status, reason: result.reason, verified: result.verified, mappingTier: result.mappingTier })),
      finalGroups: final.repeatableGroups.map((group: any) => ({ group: group.canonicalGroup, count: group.recordCount })),
      audit: win.FeishuUdFixtureAudit,
      popupCount: [...document.querySelectorAll('.ud__select__dropdown,.ud__dropdown,.ud__picker-dropdown')].filter(node => node.getBoundingClientRect().width > 0).length,
      dom: {
        preset: {
          recommendation: clean(document.querySelector('#formily-item-code_type .ud__radio__wrapper--checked .ud__radio__label-content')?.textContent),
          city: clean(document.querySelector('#formily-item-application_preferred_city_list .city-only-read__b989d9')?.textContent),
          mobile: clean(document.querySelector('#formily-item-mobile .wrapper__5ac24b')?.textContent),
        },
        name: inputValue(document, 'name'),
        email: inputValue(document, 'email'),
        gender: selectValue(document, 'gender'),
        education: cards('education').map(card => ({
          school: inputValue(card, 'school'), degree: selectValue(card, 'degree'), major: inputValue(card, 'field_of_study'),
          range: rangeValue(card, 'start_end_time'), educationType: selectValue(card, 'education_type'), ranking: selectValue(card, 'academic_ranking'),
        })),
        internships: cards('internships').map(card => ({
          company: inputValue(card, 'company'), title: inputValue(card, 'title'), range: rangeValue(card, 'start_end_time'), description: inputValue(card, 'desc', true),
        })),
        projects: cards('projects').map(card => ({
          name: inputValue(card, 'name'), role: inputValue(card, 'role'), range: rangeValue(card, 'start_end_time'), link: inputValue(card, 'link'), description: inputValue(card, 'desc', true),
        })),
        awards: cards('awards').map(card => ({
          name: inputValue(card, 'name'), year: inputValue(card, 'date'), description: inputValue(card, 'desc', true),
        })),
        portfolio: cards('portfolio').map(card => ({ link: inputValue(card, 'link') })),
      },
    }
  }, profile))

  assert.equal(output.detected, true)
  assert.equal(output.captureSections.length, 9)
  assert.equal(output.captureFields.length, 16)
  const byLabel = (label: string) => output.captureFields.find((field: any) => field.label === label)
  assert.equal(byLabel('起止时间')?.controlType, 'month_range')
  assert.equal(byLabel('获奖时间'), undefined)
  assert.equal(byLabel('学校名称')?.controlType, 'autocomplete')
  assert.equal(byLabel('手机号码')?.controlType, 'readonly')
  assert.equal(byLabel('简历附件')?.controlType, 'file')
  assert.equal(byLabel('推荐方式')?.controlType, 'radio')
  assert.deepEqual(output.initialGroups, [
    { group: 'education', count: 1 }, { group: 'internships', count: 0 }, { group: 'projects', count: 0 },
    { group: 'awards', count: 0 }, { group: 'portfolio', count: 0 },
  ])
  assert.equal(output.initialPlanManual.find((field: any) => output.results.some((result: any) => result.fieldId === field.fieldId)) !== undefined, true)
  assert.equal(output.status, 'closed')
  assert.equal(output.detectionReason, 'platform_feishu')
  assert.deepEqual(output.summary, { filled: 74, failed: 0, manual: 16, skipped: 0 })
  assert.deepEqual(output.results.filter((result: any) => result.status === 'failed'), [])
  assert.deepEqual(output.results.filter((result: any) => result.status === 'filled' && !result.verified), [])
  assert.deepEqual(output.finalGroups, [
    { group: 'education', count: 3 }, { group: 'internships', count: 3 }, { group: 'projects', count: 3 },
    { group: 'awards', count: 3 }, { group: 'portfolio', count: 3 },
  ])
  assert.equal(output.audit.addClicks, 14)
  assert.equal(output.audit.deleteClicks, 0)
  assert.equal(output.audit.uploads, 0)
  assert.equal(output.audit.saves, 0)
  assert.equal(output.audit.submits, 0)
  assert.equal(output.audit.terms, 0)
  assert.equal(output.popupCount, 0)

  const rankingResults = output.results.filter((result: any) => result.label === '成绩排名')
  assert.equal(rankingResults.every((result: any) => result.status === 'filled' && result.verified), true)
  assert.equal(rankingResults[0].mappingTier, 'normalized')
  const educationTypeResults = output.results.filter((result: any) => result.label === '学历类型')
  assert.equal(educationTypeResults.every((result: any) => result.status === 'filled' && result.verified), true)
  const manual = (label: string, reason: string) => output.results.some((result: any) => result.label === label && result.status === 'manual' && result.reason === reason)
  assert.equal(manual('简历附件', 'user_only_control'), true)
  assert.equal(manual('推荐方式', 'existing_value_preserved'), true)
  assert.equal(manual('意向城市', 'existing_value_preserved'), true)
  assert.equal(manual('手机号码', 'existing_value_preserved'), true)
  assert.equal(manual('招聘信息来源（请选择你首次获知安克创新校招信息的平台）', 'user_application_answer_required'), true)

  assert.equal(output.dom.preset.recommendation, '无')
  assert.equal(output.dom.preset.city, '深圳')
  assert.equal(output.dom.preset.mobile, 'TEST_MOBILE')
  assert.equal(output.dom.name, profile.basic.fullName)
  assert.equal(output.dom.email, profile.basic.email)
  assert.equal(output.dom.gender, profile.basic.gender)
  assert.equal(output.dom.education.length, 3)
  for (const [index, education] of profile.education.entries()) {
    assert.equal(output.dom.education[index].school, education.school)
    assert.equal(output.dom.education[index].degree, education.level)
    assert.equal(output.dom.education[index].major, education.major)
    assert.deepEqual(output.dom.education[index].range, [education.start.slice(0, 7), education.end.slice(0, 7)])
    assert.equal(output.dom.education[index].educationType, education.studyMode === '全日制统招' ? '统招全日制' : education.studyMode)
  }
  assert.equal(output.dom.education[0].ranking, '前 20%')
  assert.equal(output.dom.education[1].ranking, '前 20%')
  assert.equal(output.dom.education[2].ranking, '前 10%')
  for (const [index, internship] of profile.internships.entries()) {
    assert.equal(output.dom.internships[index].company, internship.organization)
    assert.equal(output.dom.internships[index].title, internship.role)
    assert.deepEqual(output.dom.internships[index].range, [internship.start.slice(0, 7), internship.end.slice(0, 7)])
    assert.equal(output.dom.internships[index].description, internship.description)
  }
  for (const [index, project] of profile.projects.entries()) {
    assert.equal(output.dom.projects[index].name, project.name)
    assert.equal(output.dom.projects[index].role, project.role)
    assert.deepEqual(output.dom.projects[index].range, [project.start.slice(0, 7), project.end.slice(0, 7)])
    assert.equal(output.dom.projects[index].link, project.url)
    assert.equal(output.dom.projects[index].description, project.description)
  }
  for (const [index, award] of profile.awards.entries()) {
    assert.equal(output.dom.awards[index].name, award.name)
    assert.equal(output.dom.awards[index].year, award.date.slice(0, 4))
    assert.equal(output.dom.awards[index].description, award.description)
  }
  for (const [index, portfolio] of profile.portfolio.entries()) {
    assert.equal(output.dom.portfolio[index].link, portfolio.url)
  }
})

test('Feishu UD Formily overwrites prefilled text and selection and fills independent records', { skip: skipBrowser }, async () => {
  const backup = JSON.parse(await readFile(new URL('../../fixtures/full-profile.acceptance.backup.json', import.meta.url), 'utf8'))
  const profile = backup.resumes[0].profile as Record<string, any>
  const output = await withUdFixture(async page => {
    await page.evaluate(() => {
      const name = document.querySelector<HTMLInputElement>('#formily-item-name input')!
      name.value = 'EXISTING_NAME'
      const field = document.querySelector<HTMLElement>('#formily-item-gender')!
      const selector = field.querySelector<HTMLElement>('.ud__select__selector')!
      selector.querySelector('.ud__select__selector__placeholder')?.remove()
      const item = document.createElement('div')
      item.className = 'ud__select__selector__selectItem ud__textOverflow'
      item.textContent = '男'
      selector.querySelector('.ud__select__selector__content')!.prepend(item)
      selector.classList.add('ud__select__selector-not-empty')
    })
    return page.evaluate(async profileValue => {
      const win = window as unknown as Record<string, any>
      const { RecruitmentRuntime } = win.feishuRuntimeBundle
      const runtime = new RecruitmentRuntime(document.body, {
        loadWorkspace: async () => ({ resumes: [{ id: 'test', name: 'TEST_RESUME', profile: profileValue, revision: 1, updatedAt: '' }], activeResumeId: 'test', installId: 'test', connected: false, offline: true }),
        selectResume: async () => {}, saveLog: async () => {},
      })
      await runtime.init()
      const state = await runtime.startFill()
      await runtime.destroy()
      return {
        status: state.status,
        summary: state.summary,
        nameResult: state.results.find((result: any) => result.label === '姓名'),
        genderResult: state.results.find((result: any) => result.label === '性别'),
        schoolResults: state.results.filter((result: any) => result.label === '学校名称'),
        name: document.querySelector<HTMLInputElement>('#formily-item-name input')?.value,
        gender: document.querySelector('#formily-item-gender .ud__select__selector__selectItem')?.textContent?.trim(),
        failed: state.results.filter((result: any) => result.status === 'failed').map((result: any) => ({ label: result.label, reason: result.reason })),
      }
    }, profile)
  })
  assert.equal(output.status, 'closed')
  assert.equal(output.nameResult.status, 'filled')
  assert.equal(output.nameResult.verified, true)
  assert.equal(output.genderResult.status, 'filled')
  assert.equal(output.genderResult.verified, true)
  assert.equal(output.name, profile.basic.fullName)
  assert.equal(output.gender, profile.basic.gender)
  assert.equal(output.schoolResults.length, 3)
  assert.equal(output.schoolResults.every((result: any) => result.status === 'filled' && result.verified), true)
  assert.deepEqual(output.failed, [])
})

test('Feishu UD Formily fixture reproduces validation error DOM for read-only audit', { skip: skipBrowser }, async () => {
  const output = await withUdFixture(async page => {
    const email = page.locator('#formily-item-email input')
    await email.fill('invalid-email')
    await email.blur()
    await page.waitForTimeout(100)
    await page.locator('#formily-item-name input').focus()
    await page.locator('#formily-item-name input').blur()
    const range = page.locator('#formily-item-start_end_time input.ud__native-input').first()
    await range.fill('2019-09')
    await range.blur()
    await page.waitForTimeout(100)
    return page.evaluate(() => {
      const inspect = (id: string) => {
        const item = document.querySelector(`#formily-item-${id}`)!
        return {
          hasErrorClass: item.classList.contains('ud-formily-item-error'),
          messages: [...item.querySelectorAll('.ud-formily-item-error-help')].map(node => node.textContent?.trim()),
          controls: [...item.querySelectorAll('[class*="error"]')].map(node => node.className),
        }
      }
      return { email: inspect('email'), name: inspect('name'), range: inspect('start_end_time'), audit: (window as unknown as Record<string, any>).FeishuUdFixtureAudit }
    })
  })
  assert.equal(output.email.hasErrorClass, true)
  assert.deepEqual(output.email.messages, ['请输入正确的邮箱'])
  assert.ok(output.email.controls.some((name: string) => name.includes('ud__input--error')))
  assert.equal(output.name.hasErrorClass, true)
  assert.deepEqual(output.name.messages, ['姓名为必填'])
  assert.equal(output.range.hasErrorClass, true)
  assert.deepEqual(output.range.messages, ['请填写完整时间'])
  assert.ok(output.range.controls.some((name: string) => name.includes('throne-biz-date-range-picker-error')))
  assert.equal(output.audit.uploads + output.audit.saves + output.audit.submits + output.audit.terms, 0)
})

test('Feishu UD detection waits for labelled leaf fields instead of accepting an outer shell', { skip: skipBrowser }, async () => {
  const output = await withUdFixture(async page => page.evaluate(() => {
    const adapter = (window as unknown as Record<string, any>).feishuAdapter
    const before = adapter.detectFeishuPage(document)
    document.querySelectorAll('.ud-formily-item-label-content').forEach(node => node.remove())
    return { before, after: adapter.detectFeishuPage(document) }
  }))
  assert.equal(output.before, true)
  assert.equal(output.after, false)
})

test('Feishu UD captures leaf modules under a nested form layout wrapper', { skip: skipBrowser }, async () => {
  const output = await withUdFixture(async page => page.evaluate(() => {
    const adapter = (window as unknown as Record<string, any>).feishuAdapter
    const app = document.querySelector('#feishu-ud-app') as HTMLElement
    const form = document.createElement('form')
    const layout = document.createElement('div')
    layout.className = 'ud-formily-layout'
    const inner = document.createElement('div')
    layout.appendChild(inner)
    form.appendChild(layout)
    for (const child of [...app.children]) inner.appendChild(child)
    app.appendChild(form)
    const capture = adapter.captureFeishuPage(document)
    return {
      detected: adapter.detectFeishuPage(document),
      sections: capture.sections.map((section: any) => section.sectionKey),
      fieldCount: capture.fieldCount,
    }
  }))
  assert.equal(output.detected, true)
  assert.equal(output.sections.length, 9)
  assert.equal(output.fieldCount, 16)
  assert.equal(output.sections[0], 'application')
})

test('Feishu UD controls wait for animated portals before hit-testing', { skip: skipBrowser }, async () => {
  const output = await withUdFixture(async page => page.evaluate(async () => {
    const adapter = (window as unknown as Record<string, any>).feishuAdapter
    const rangeBinding = adapter.resolveFeishuField(document.body, {
      fieldKey: 'feishu:education:0:0:起止时间', sectionKey: 'education', recordIndex: 0, label: '起止时间', occurrence: 0,
    })
    const rangeOutcome = rangeBinding ? await adapter.fillFeishuField(rangeBinding, ['2019-09', '2023-06']) : null
    const addOutcome = await adapter.addFeishuRecord(document.body, 'awards', 0)
    const yearBinding = adapter.resolveFeishuField(document.body, {
      fieldKey: 'feishu:awards:0:0:获奖时间', sectionKey: 'awards', recordIndex: 0, label: '获奖时间', occurrence: 0,
    })
    const yearOutcome = yearBinding ? await adapter.fillFeishuField(yearBinding, '2021') : null
    return { rangeOutcome, addOutcome, yearOutcome }
  }), '?portalDelay=350')
  assert.equal(output.rangeOutcome?.status, 'filled')
  assert.equal(output.rangeOutcome?.verified, true)
  assert.equal(output.addOutcome.status, 'filled')
  assert.equal(output.yearOutcome?.status, 'filled')
  assert.equal(output.yearOutcome?.verified, true)
})

test('Feishu legacy ATSX fixture stays compatible after adding the UD Formily variant', { skip: skipBrowser }, async () => {
  const profile = testProfile()
  profile.basic.nationality = '中国'
  profile.projects[0].end = ''
  profile.awards[0].date = '2025-06-15'
  const output = await withAtsxFixture(async page => page.evaluate(async profileValue => {
    const win = window as unknown as Record<string, any>
    const { RecruitmentRuntime } = win.feishuRuntimeBundle
    const runtime = new RecruitmentRuntime(document.querySelector('form.atsx-form'), {
      loadWorkspace: async () => ({ resumes: [{ id: 'test', name: 'TEST_RESUME', profile: profileValue, revision: 1, updatedAt: '' }], activeResumeId: 'test', installId: 'test', connected: false, offline: true }),
      selectResume: async () => {}, saveLog: async () => {},
    })
    await runtime.init()
    const state = await runtime.startFill()
    const final = runtime.capture()
    await runtime.destroy()
    return {
      status: state.status,
      summary: state.summary,
      failed: state.results.filter((result: any) => result.status === 'failed').map((result: any) => ({ label: result.label, reason: result.reason })),
      additions: state.results.filter((result: any) => result.reason === 'record_count_increased').length,
      groups: final.repeatableGroups.map((group: any) => ({ key: group.canonicalGroup, count: group.recordCount })),
      untilNow: document.querySelector('.resumeEditForm-project .atsx-date-picker-period-month-label-toToday')?.textContent?.trim(),
      audit: win.FeishuFixtureAudit,
      popups: [...document.querySelectorAll('.atsx-select-dropdown,.atsx-date-picker-dropdown,.ud__select__dropdown,.ud__dropdown,.ud__picker-dropdown')].filter(node => node.getBoundingClientRect().width > 0).length,
    }
  }, profile))
  assert.equal(output.status, 'closed')
  assert.equal(output.summary.failed, 0)
  assert.deepEqual(output.failed, [])
  assert.equal(output.additions, 7)
  assert.deepEqual(output.groups, [
    { key: 'education', count: 2 }, { key: 'work', count: 1 }, { key: 'internships', count: 1 },
    { key: 'projects', count: 1 }, { key: 'portfolio', count: 1 }, { key: 'awards', count: 1 }, { key: 'languages', count: 1 },
  ])
  assert.equal(output.untilNow, '至今')
  assert.equal(output.popups, 0)
  assert.equal(output.audit.uploads + output.audit.saves + output.audit.submits, 0)
})

test('Feishu UD location tree fills Web current location, hometown and preferred cities', { skip: skipBrowser }, async () => {
  const profile = testProfile()
  profile.basic.nativePlace = { province: '江苏省', city: '南京市', district: '鼓楼区' }
  profile.basic.targetLocations = '上海、杭州、北京'
  const output = await withLocationTreeFixture(async page => page.evaluate(async profileValue => {
    const win = window as unknown as Record<string, any>
    const adapter = win.feishuAdapter
    const { RecruitmentRuntime } = win.feishuRuntimeBundle
    const capture = adapter.captureFeishuPage(document)
    const runtime = new RecruitmentRuntime(document.body, {
      loadWorkspace: async () => ({ resumes: [{ id: 'test', name: 'TEST_RESUME', profile: profileValue, revision: 1, updatedAt: '' }], activeResumeId: 'test', installId: 'test', connected: false, offline: true }),
      selectResume: async () => {}, saveLog: async () => {},
    })
    await runtime.init()
    const state = await runtime.startFill()
    await runtime.destroy()
    const text = (selector: string) => (document.querySelector(selector)?.textContent || '').replace(/\s+/g, ' ').trim()
    return {
      fields: capture.fields.map((field: any) => ({ label: field.label, controlType: field.controlType, dataCy: field.dataCy, multiple: field.multiple === true })),
      status: state.status,
      summary: state.summary,
      results: state.results.map((result: any) => ({ fieldId: result.fieldId, label: result.label, status: result.status, reason: result.reason, verified: result.verified, mappingTier: result.mappingTier })),
      currentCity: text('#formily-item-current_city .ud__select__selector__selectItem'),
      hometown: text('#formily-item-hometown_city .ud__select__selector__selectItem'),
      preferred: [...document.querySelectorAll('#formily-item-preferred_city_list .ud__tag__content')].map(node => (node.textContent || '').trim()).sort(),
      popupCount: [...document.querySelectorAll('.ud__select__dropdown')].filter(node => node.getBoundingClientRect().width > 0).length,
      audit: win.FeishuLocationFixtureAudit,
    }
  }, profile))
  assert.deepEqual(output.fields, [
    { label: '所在地点', controlType: 'select', dataCy: 'current_city', multiple: false },
    { label: '家乡', controlType: 'select', dataCy: 'hometown_city', multiple: false },
    { label: '期望工作地点', controlType: 'select', dataCy: 'preferred_city_list', multiple: true },
  ])
  assert.equal(output.status, 'closed')
  assert.equal(output.summary.filled, 3)
  assert.equal(output.summary.failed, 0)
  assert.equal(output.summary.manual, 0)
  assert.deepEqual(output.results.map((result: any) => [result.fieldId, result.status, result.reason, result.verified, result.mappingTier]), [
    ['feishu:basic:0:0:所在地点', 'filled', 'tree_select_readback_matched', true, 'normalized'],
    ['feishu:basic:0:0:家乡', 'filled', 'tree_select_readback_matched', true, 'normalized'],
    ['feishu:basic:0:0:期望工作地点', 'filled', 'tree_multiselect_readback_matched', true, 'exact'],
  ])
  assert.equal(output.currentCity, '上海')
  assert.equal(output.hometown, '南京')
  assert.deepEqual(output.preferred, ['北京', '上海', '杭州'].sort())
  assert.equal(output.popupCount, 0)
  assert.equal(output.audit.fileUploads + output.audit.saveClicks + output.audit.submitClicks + output.audit.consentToggles, 0)
})

test('飞书多选地区：覆盖前确认候选，缺项不丢原来的选择', { skip: skipBrowser }, async () => {
  const profile = testProfile()
  const output = await withLocationTreeFixture(async page => page.evaluate(async profileValue => {
    const { RecruitmentRuntime } = (window as any).feishuRuntimeBundle
    const runtime = new RecruitmentRuntime(document.body, {
      loadWorkspace: async () => ({ resumes: [{ id: 'test', name: 'TEST_RESUME', profile: profileValue, revision: 1, updatedAt: '' }], activeResumeId: 'test', installId: 'test', connected: false, offline: true }),
      selectResume: async () => {}, saveLog: async () => {},
    })
    await runtime.init()
    const runs = []
    for (const cities of ['北京', '上海、杭州', '南京、不存在市']) {
      profileValue.basic.targetLocations = cities
      const state = await runtime.startFill()
      const result = state.results.find((item: any) => item.label === '期望工作地点')
      runs.push([result.status, result.verified, [...document.querySelectorAll('#formily-item-preferred_city_list .ud__tag__content')].map(tag => tag.textContent).sort()])
    }
    await runtime.destroy()
    return runs
  }, profile))
  assert.deepEqual(output, [['filled', true, ['北京']], ['filled', true, ['上海', '杭州']], ['failed', false, ['上海', '杭州']]])
})

test('Feishu UD location tree rolls back partial preferred cities when one confirmed city is unavailable', { skip: skipBrowser }, async () => {
  const profile = testProfile()
  profile.basic.targetLocations = '上海、不存在市'
  const output = await withLocationTreeFixture(async page => page.evaluate(async profileValue => {
    const win = window as unknown as Record<string, any>
    const { RecruitmentRuntime } = win.feishuRuntimeBundle
    const runtime = new RecruitmentRuntime(document.body, {
      loadWorkspace: async () => ({ resumes: [{ id: 'test', name: 'TEST_RESUME', profile: profileValue, revision: 1, updatedAt: '' }], activeResumeId: 'test', installId: 'test', connected: false, offline: true }),
      selectResume: async () => {}, saveLog: async () => {},
    })
    await runtime.init()
    const state = await runtime.startFill()
    await runtime.destroy()
    return {
      status: state.status,
      result: state.results.find((item: any) => item.label === '期望工作地点'),
      tags: [...document.querySelectorAll('#formily-item-preferred_city_list .ud__tag__content')].map(node => (node.textContent || '').trim()),
      popupCount: [...document.querySelectorAll('.ud__select__dropdown')].filter(node => node.getBoundingClientRect().width > 0).length,
    }
  }, profile))
  assert.equal(output.status, 'closed')
  assert.equal(output.result.status, 'failed')
  assert.match(output.result.reason, /^option_not_found:/)
  assert.deepEqual(output.tags, [])
  assert.equal(output.popupCount, 0)
})
