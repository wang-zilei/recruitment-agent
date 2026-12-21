/** Unit coverage for Dayee Hotjob recognition, mappings, capture boundaries and date precision. */
import test from 'node:test'
import assert from 'node:assert/strict'
import type { ScanRoot } from '../src/dom'
import type { PageSnapshot } from '@recruitment/contracts'
import { fieldSnapshotSchema } from '@recruitment/contracts'
import { normalizeFieldLabel, resolveFormMapping } from '@recruitment/profile'
import {
  classifyDayeeControl,
  dayeeValueMatches,
  detectDayeePage,
  resolveDayeeSelectTrigger,
  type DayeeFieldBinding,
} from '../src/platforms/dayee'
import { closeDatePopup } from '../src/platforms/dayee/controls'
import { planDayee } from '../src/platforms/dayee/planner'
import { testProfile } from '../../tests/support/profile'

function fakeRoot(resource: boolean, shell: boolean, sections: number, fields: number): ScanRoot {
  const document = {
    querySelector: (selector: string) => {
      if (resource && selector.includes('resumeOperation')) return {}
      if (shell && selector === '.resume-operation-wrap,.resume-content-wrap') return {}
      return null
    },
  }
  return {
    matches: (selector: string) => selector === 'form.ant-form',
    ownerDocument: document,
    querySelectorAll: (selector: string) => Array.from({
      length: selector === ':scope > .form-cell .tit-wrap .tit' ? sections : selector === '.ant-form-item .ant-form-item-control-wrapper' ? fields : 0,
    }, () => ({})),
  } as unknown as ScanRoot
}

function fakeItem(signals: Record<string, boolean>, placeholder = ''): HTMLElement {
  const input = {
    getAttribute: (name: string) => name === 'placeholder' ? placeholder : null,
  }
  const select = {
    querySelector: () => null,
  }
  return {
    querySelector: (selector: string) => {
      if (selector === 'input[type="file"],.ant-upload') return signals.file ? {} : null
      if (selector === '.ant-radio-group') return signals.radio ? {} : null
      if (selector === '.ant-calendar-picker') return signals.date ? {} : null
      if (selector === '.ant-select') return signals.select ? select : null
      if (selector === 'textarea.ant-input') return signals.textarea ? {} : null
      if (selector.includes('input.ant-input')) return signals.input ? input : null
      return null
    },
  } as unknown as HTMLElement
}

test('Dayee detection requires the Hotjob resource, application shell and Ant Design fields together', () => {
  assert.equal(detectDayeePage(fakeRoot(true, true, 13, 61)), true)
  assert.equal(detectDayeePage(fakeRoot(false, true, 13, 61)), false)
  assert.equal(detectDayeePage(fakeRoot(true, false, 13, 61)), false)
  assert.equal(detectDayeePage(fakeRoot(true, true, 0, 0)), false)
})

test('Dayee control classification follows the observed Ant Design structures', () => {
  assert.equal(classifyDayeeControl(fakeItem({ select: true }), '毕业学校'), 'autocomplete')
  assert.equal(classifyDayeeControl(fakeItem({ select: true }), '学历'), 'select')
  assert.equal(classifyDayeeControl(fakeItem({ input: true }, '请选择专业'), '专业'), 'dictionary')
  assert.equal(classifyDayeeControl(fakeItem({ input: true }, '请填写姓名'), '姓名'), 'text')
  assert.equal(classifyDayeeControl(fakeItem({ textarea: true }), '工作描述'), 'textarea')
  assert.equal(classifyDayeeControl(fakeItem({ radio: true }), '性别'), 'radio')
  assert.equal(classifyDayeeControl(fakeItem({ date: true }), '出生日期'), 'date')
  assert.equal(classifyDayeeControl(fakeItem({ file: true }), '照片'), 'file')
  assert.equal(classifyDayeeControl(fakeItem({}), '未知控件'), 'unsupported')
})

test('Dayee select trigger falls back to the selection wrapper for a TreeSelect without combobox role', () => {
  const role = { kind: 'role' }
  const selection = { kind: 'selection' }
  const root = (withRole: boolean) => ({
    matches: (selector: string) => selector === '.ant-select',
    querySelector: (selector: string) => {
      if (selector === '[role="combobox"]') return withRole ? role : null
      if (selector === '.ant-select-selection') return selection
      return null
    },
  }) as unknown as HTMLElement
  assert.equal(resolveDayeeSelectTrigger(root(true)), role as unknown as HTMLElement)
  assert.equal(resolveDayeeSelectTrigger(root(false)), selection as unknown as HTMLElement)
})

test('Dayee field mappings use tenant-specific labels without widening other groups', () => {
  const page = { url: 'https://wecruit.hotjob.cn/tenant/pb/resumeOperation.html', hostname: 'wecruit.hotjob.cn', title: '简历操作', platform: 'dayee' as const }
  const field = { ariaLabel: '', name: '', controlType: 'text' as const }
  assert.equal(resolveFormMapping(page, { ...field, label: '微信ID' }, 'basic').path, 'basic.wechat')
  assert.equal(resolveFormMapping(page, { ...field, label: '电话' }, 'basic').path, 'basic.phone')
  assert.equal(resolveFormMapping(page, { ...field, label: '学历类型' }, 'education').path, 'education[].studyMode')
  assert.equal(resolveFormMapping(page, { ...field, label: '企业名称' }, 'internships').path, 'internships[].organization')
  assert.equal(resolveFormMapping(page, { ...field, label: '工作描述' }, 'work').path, 'work[].description')
  assert.equal(resolveFormMapping(page, { ...field, label: '项目职务' }, 'projects').path, 'projects[].role')
  assert.equal(resolveFormMapping(page, { ...field, label: '个人工作' }, 'projects').path, 'projects[].responsibilities')
  assert.equal(resolveFormMapping(page, { ...field, label: '论文名称' }, 'papers').path, 'papers[].title')
  assert.equal(resolveFormMapping(page, { ...field, label: 'GPA/CGPA' }, 'education').path, 'education[].gpa')
  assert.equal(resolveFormMapping(page, { ...field, label: '领域方向' }, 'education').path, 'education[].researchDirection')
  assert.equal(resolveFormMapping(page, { ...field, label: '奖励级别' }, 'awards').path, 'awards[].level')
  assert.equal(resolveFormMapping(page, { ...field, label: '企业名称' }, 'work').path, 'work[].organization')
})

test('Dayee label normalization removes the trailing ASCII period from required labels', () => {
  assert.equal(normalizeFieldLabel('籍贯.*'), '籍贯')
  assert.equal(normalizeFieldLabel('学历*'), '学历')
})

test('Dayee planner never invents a day or an ongoing-date representation', () => {
  const groupId = 'dayee:internships'
  const start = fieldSnapshotSchema.parse({
    fieldId: 'internship-start',
    sectionId: groupId,
    recordIndex: 0,
    label: '开始时间',
    controlType: 'date',
    adapterId: 'ant',
  })
  const end = fieldSnapshotSchema.parse({
    fieldId: 'internship-end',
    sectionId: groupId,
    recordIndex: 0,
    label: '结束时间',
    controlType: 'date',
    adapterId: 'ant',
  })
  const snapshot: PageSnapshot = {
    snapshotVersion: 1,
    capturedAt: new Date(0).toISOString(),
    page: { url: 'https://wecruit.hotjob.cn/tenant/pb/resumeOperation.html', title: '简历操作', hostname: 'wecruit.hotjob.cn', platform: 'dayee' },
    sections: [{ sectionId: groupId, label: '实习经历', canonicalGroup: 'internships' }],
    fields: [start, end],
    repeatableGroups: [{
      groupId,
      sectionId: groupId,
      label: '实习经历',
      canonicalGroup: 'internships',
      recordCount: 1,
      addButtonId: `${groupId}:add`,
      records: [{ recordIndex: 0, gateFieldId: null, gateState: 'unset', detailFieldIds: [start.fieldId, end.fieldId] }],
    }],
    iframes: [],
  }
  const profile = testProfile()
  const monthPlan = planDayee(snapshot, profile)
  assert.equal(monthPlan.actions.some(action => [start.fieldId, end.fieldId].includes(action.fieldId)), false)
  assert.equal(monthPlan.manualFields.find(item => item.fieldId === start.fieldId)?.reason, 'date_precision_insufficient')
  assert.equal(monthPlan.manualFields.find(item => item.fieldId === end.fieldId)?.reason, 'date_precision_insufficient')

  profile.internships[0].start = '2025-03-01'
  profile.internships[0].end = ''
  const ongoingPlan = planDayee(snapshot, profile)
  assert.equal(ongoingPlan.actions.find(action => action.fieldId === start.fieldId)?.type, 'set_date')
  assert.equal(ongoingPlan.manualFields.find(item => item.fieldId === end.fieldId)?.reason, 'ongoing_not_supported')
})

test('Dayee graduation year is reduced from the confirmed month without inventing a date', () => {
  const field = fieldSnapshotSchema.parse({
    fieldId: 'graduation-year',
    sectionId: 'dayee:application',
    recordIndex: 0,
    label: '毕业年份',
    controlType: 'search_select',
  })
  const snapshot: PageSnapshot = {
    snapshotVersion: 1,
    capturedAt: new Date(0).toISOString(),
    page: { url: 'https://wecruit.hotjob.cn/tenant/pb/resumeOperation.html', title: '简历操作', hostname: 'wecruit.hotjob.cn', platform: 'dayee' },
    sections: [{ sectionId: 'dayee:application', label: '应聘信息', canonicalGroup: 'basic' }],
    fields: [field],
    repeatableGroups: [],
    iframes: [],
  }
  const profile = testProfile()
  profile.education = [{ ...profile.education[0], end: '2026-06' }]
  const plan = planDayee(snapshot, profile)
  assert.equal(plan.actions.find(action => action.fieldId === field.fieldId)?.value, '2026')
})

test('Dayee native place uses the city-level value expected by the Hotjob tree select', () => {
  const field = fieldSnapshotSchema.parse({
    fieldId: 'native-place',
    sectionId: 'dayee:basic',
    recordIndex: 0,
    label: '籍贯',
    controlType: 'select',
    adapterId: 'ant',
  })
  const snapshot: PageSnapshot = {
    snapshotVersion: 1,
    capturedAt: new Date(0).toISOString(),
    page: { url: 'https://wecruit.hotjob.cn/tenant/pb/resumeOperation.html', title: '简历操作', hostname: 'wecruit.hotjob.cn', platform: 'dayee' },
    sections: [{ sectionId: 'dayee:basic', label: '个人基本信息', canonicalGroup: 'basic' }],
    fields: [field],
    repeatableGroups: [],
    iframes: [],
  }
  const profile = testProfile()
  profile.basic.nativePlace = { province: '河南省', city: '驻马店市', district: '上蔡县' }
  const plan = planDayee(snapshot, profile)
  assert.equal(plan.actions.find(action => action.fieldId === field.fieldId)?.value, '驻马店市')
})

test('Dayee overwrites an existing degree but leaves extra records and readonly fields untouched', () => {
  const field = fieldSnapshotSchema.parse({
    fieldId: 'education-level',
    occupied: true,
    sectionId: 'dayee:education',
    recordIndex: 0,
    label: '学历',
    controlType: 'select',
    adapterId: 'ant',
  })
  const snapshot: PageSnapshot = {
    snapshotVersion: 1,
    capturedAt: new Date(0).toISOString(),
    page: { url: 'https://wecruit.hotjob.cn/tenant/pb/resumeOperation.html', title: '简历操作', hostname: 'wecruit.hotjob.cn', platform: 'dayee' },
    sections: [{ sectionId: 'dayee:education', label: '教育经历', canonicalGroup: 'education' }],
    fields: [field],
    repeatableGroups: [],
    iframes: [],
  }
  const profile = testProfile()
  profile.education[0].level = '硕士'
  snapshot.fields.push({ ...field, fieldId: 'readonly', editable: false }, { ...field, fieldId: 'extra', recordIndex: profile.education.length })
  const plan = planDayee(snapshot, profile)
  assert.deepEqual(plan.actions.map(item => item.fieldId), ['education-level'])
  const action = plan.actions.find(item => item.fieldId === field.fieldId)
  assert.equal(action?.value, '硕士研究生')
  assert.equal(action?.mappingTier, 'normalized')
})

test('Dayee maps award levels to the two Hotjob options without inventing a level', () => {
  const field = fieldSnapshotSchema.parse({
    fieldId: 'award-level',
    sectionId: 'dayee:awards',
    recordIndex: 0,
    label: '奖励级别',
    controlType: 'select',
    adapterId: 'ant',
  })
  const snapshot: PageSnapshot = {
    snapshotVersion: 1,
    capturedAt: new Date(0).toISOString(),
    page: { url: 'https://wecruit.hotjob.cn/tenant/pb/resumeOperation.html', title: '简历操作', hostname: 'wecruit.hotjob.cn', platform: 'dayee' },
    sections: [{ sectionId: 'dayee:awards', label: '奖励荣誉', canonicalGroup: 'awards' }],
    fields: [field],
    repeatableGroups: [],
    iframes: [],
  }
  const profile = testProfile()
  for (const [level, expected] of [['校级', '其他'], ['国家级', '国家级及以上'], ['国际级', '国家级及以上'], ['国家级以下', '其他']] as const) {
    profile.awards[0].level = level
    const action = planDayee(snapshot, profile).actions.find(item => item.fieldId === field.fieldId)
    assert.equal(action?.value, expected)
    assert.equal(action?.mappingTier, expected === '其他' ? 'fallback_other' : 'normalized')
  }
})

test('Dayee maps 学历类型 to the page study-mode buckets', () => {
  const field = fieldSnapshotSchema.parse({
    fieldId: 'education-study-mode',
    sectionId: 'dayee:education',
    recordIndex: 0,
    label: '学历类型',
    controlType: 'select',
    adapterId: 'ant',
  })
  const snapshot: PageSnapshot = {
    snapshotVersion: 1,
    capturedAt: new Date(0).toISOString(),
    page: { url: 'https://wecruit.hotjob.cn/tenant/pb/resumeOperation.html', title: '简历操作', hostname: 'wecruit.hotjob.cn', platform: 'dayee' },
    sections: [{ sectionId: 'dayee:education', label: '教育经历', canonicalGroup: 'education' }],
    fields: [field],
    repeatableGroups: [],
    iframes: [],
  }
  const profile = testProfile()
  for (const [studyMode, expected] of [
    ['全日制', '全日制统招'],
    ['全日制（统招）', '全日制统招'],
    ['非全日制', undefined],
    ['全日制（非统招）', undefined],
    ['自考', '自考'],
    ['成人高等教育', '成教'],
    ['海外留学生', undefined],
  ] as const) {
    profile.education[0].studyMode = studyMode
    const plan = planDayee(snapshot, profile)
    const action = plan.actions.find(item => item.fieldId === field.fieldId)
    assert.equal(action?.value, expected)
    if (expected === '成教') assert.equal(action?.mappingTier, 'normalized')
    if (expected === undefined) assert.ok(plan.manualFields.some(item => item.fieldId === field.fieldId && item.reason === 'page_option_not_found'))
  }
})

test('Dayee select readback compares display text, not transient search input text', () => {
  const binding: DayeeFieldBinding = {
    field: {
      fieldKey: 'dayee:basic:0:0:国籍',
      sectionKey: 'basic',
      sectionLabel: '个人基本信息',
      recordIndex: 0,
      label: '国籍',
      occurrence: 0,
      controlType: 'select',
      required: true,
      placeholder: '请选择国籍',
      options: [],
      sensitive: true,
      elementId: '',
    },
    item: {} as HTMLElement,
    element: {
      querySelector: (selector: string) => selector === '.ant-select-selection-selected-value' ? { textContent: '中国' } : null,
    } as unknown as HTMLElement,
  }
  assert.equal(dayeeValueMatches(binding, '中国'), true)
  assert.equal(dayeeValueMatches(binding, '美国'), false)
})

test('Dayee date popup fallback waits for asynchronous close after outside click', async t => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'] })
  t.after(() => t.mock.timers.reset())
  let connected = true
  let shown = true
  class FakeEvent {
    constructor(readonly type: string, readonly init: Record<string, unknown> = {}) {}
  }
  class FakeKeyboardEvent extends FakeEvent {
    readonly key: string
    readonly code: string
    constructor(type: string, init: Record<string, unknown>) {
      super(type, init)
      this.key = String(init.key || '')
      this.code = String(init.code || '')
    }
  }
  class FakeMouseEvent extends FakeEvent {}
  const view = {
    innerWidth: 1280,
    innerHeight: 720,
    getComputedStyle: () => ({ display: 'block', visibility: 'visible', opacity: '1' }),
    setTimeout: (callback: () => void, delay: number) => setTimeout(callback, delay),
    KeyboardEvent: FakeKeyboardEvent,
    MouseEvent: FakeMouseEvent,
    Event: FakeEvent,
    document: { body: { dispatchEvent: () => {} } },
  }
  const document = { defaultView: view }
  const body = {
    dispatchEvent: (event: FakeEvent) => {
      if (event.type === 'mousedown') {
        view.setTimeout(() => { connected = false; shown = false }, 50)
      }
      return true
    },
  }
  view.document.body = body as unknown as typeof view.document.body
  const container = {
    ownerDocument: document,
    parentElement: null,
    isConnected: true,
    getBoundingClientRect: () => ({ top: 100, left: 100, right: 380, bottom: 300, width: 280, height: 200 }),
  } as unknown as HTMLElement
  Object.defineProperty(container, 'isConnected', { get: () => connected })
  Object.defineProperty(container, 'getBoundingClientRect', {
    value: () => shown ? { top: 100, left: 100, right: 380, bottom: 300, width: 280, height: 200 } : { top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0 },
  })
  const trigger = {
    ownerDocument: document,
    parentElement: null,
    isConnected: true,
    dispatchEvent: () => true,
  } as unknown as HTMLElement
  const closing = closeDatePopup(container, trigger)
  for (let index = 0; index < 40; index++) {
    t.mock.timers.tick(50)
    await Promise.resolve()
  }
  assert.equal(await closing, true)
})
