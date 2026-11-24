/** 文件作用：验证北森 Phoenix 适配器的识别、控件分类、回读和采集边界。 */
import test from 'node:test'
import assert from 'node:assert/strict'
import type { ScanRoot } from '../src/dom'
import {
  captureBeisenPage,
  classifyBeisenField,
  collapseRepeatedText,
  detectBeisenPage,
  isBeisenDateShell,
  readBeisenField,
  sectionKeyForLabel,
  type BeisenFieldBinding,
  type BeisenFieldCapture,
} from '../src/platforms/beisen'
import { planBeisen } from '../src/platforms/beisen/planner'
import { fieldSnapshotSchema, type PageSnapshot } from '@recruitment/contracts'
import { testProfile } from '../../tests/support/profile'

function fakeRoot(signals: Record<string, number>, formRoot = false): ScanRoot {
  return {
    matches: (selector: string) => formRoot && selector === '.form-root',
    querySelector: (selector: string) => selector === '.form-root' && formRoot ? {} : null,
    querySelectorAll: (selector: string) => Array.from({ length: signals[selector] || 0 }, () => ({})),
  } as unknown as ScanRoot
}

function fakeItem(options: {
  file?: boolean
  radio?: boolean
  autocomplete?: boolean
  textarea?: boolean
  select?: boolean
  multi?: boolean
  date?: boolean
  input?: boolean
}): HTMLElement {
  const select = options.select ? {
    matches: (selector: string) => options.multi === true && selector === '.phoenix-select--multi',
    classList: { contains: (className: string) => options.multi === true && className === 'phoenix-select--multi' },
  } : null
  return {
    querySelector: (selector: string) => {
      if (selector === 'input[type="file"]') return options.file ? {} : null
      if (selector === '.file-uploader__wrapper') return null
      if (selector === '.phoenix-radio-group') return options.radio ? {} : null
      if (selector === '.phoenix-auto-complete-container') return options.autocomplete ? {} : null
      if (selector === '.phoenix-textarea') return options.textarea ? {} : null
      if (selector === '.phoenix-select') return select
      if (selector === 'use[href*="date_time_picker"], path[id*="date_time_picker"], [id*="date_time_picker"]') return options.date ? {} : null
      if (selector === '.phoenix-input') return options.input ? {} : null
      return null
    },
    querySelectorAll: () => [],
  } as unknown as HTMLElement
}

function field(overrides: Partial<BeisenFieldCapture> = {}): BeisenFieldCapture {
  return {
    fieldKey: 'beisen:basic:0:0:姓名',
    sectionKey: 'basic',
    sectionLabel: '个人信息',
    recordIndex: 0,
    label: '姓名',
    occurrence: 0,
    controlType: 'text',
    required: true,
    placeholder: '请输入',
    options: [],
    sensitive: true,
    ...overrides,
  }
}

test('Beisen detection requires form root, labels, controls and standard forms together', () => {
  assert.equal(detectBeisenPage(fakeRoot({
    '.form-item--phoenix .form-item__text': 49,
    '.phoenix-select,.phoenix-input,.phoenix-textarea,.phoenix-radio-group': 22,
    '.ux-standard-form > .form': 11,
  }, true)), true)
  assert.equal(detectBeisenPage(fakeRoot({
    '.form-item--phoenix .form-item__text': 1,
  }, false)), false)
})

test('Beisen control types follow the observed Phoenix structures', () => {
  assert.equal(classifyBeisenField(fakeItem({ select: true }), '意向工作地点'), 'select')
  assert.equal(classifyBeisenField(fakeItem({ select: true, multi: true }), '意向工作城市'), 'multi_select')
  assert.equal(classifyBeisenField(fakeItem({ select: true, date: true }), '出生日期'), 'day')
  assert.equal(classifyBeisenField(fakeItem({ select: true, date: true }), '开始时间'), 'month')
  assert.equal(classifyBeisenField(fakeItem({ select: true }), '家庭常驻地址'), 'area')
  assert.equal(classifyBeisenField(fakeItem({ select: true }), '民族'), 'dictionary')
  assert.equal(classifyBeisenField(fakeItem({ input: true }), '姓名'), 'text')
  assert.equal(classifyBeisenField(fakeItem({ textarea: true }), '实习内容'), 'textarea')
  assert.equal(classifyBeisenField(fakeItem({ radio: true }), '性别'), 'radio')
  assert.equal(classifyBeisenField(fakeItem({ autocomplete: true }), '学校名称'), 'autocomplete')
  assert.equal(classifyBeisenField(fakeItem({ file: true }), '简历附件'), 'file')
  assert.equal(classifyBeisenField(fakeItem({}), '未知控件'), 'unsupported')
})

test('Beisen date shell uses the calendar icon instead of a select arrow', () => {
  assert.equal(isBeisenDateShell(fakeItem({ select: true, date: true })), true)
  assert.equal(isBeisenDateShell(fakeItem({ select: true })), false)
})

test('Beisen section and display text helpers remain stable', () => {
  assert.equal(sectionKeyForLabel('个人信息'), 'basic')
  assert.equal(sectionKeyForLabel('实习经历'), 'internships')
  assert.equal(sectionKeyForLabel('不存在的区块'), null)
  assert.equal(collapseRepeatedText('北京市北京市北京市'), '北京市')
  assert.equal(collapseRepeatedText('硕士研究生'), '硕士研究生')
})

test('Beisen readback supports text, radio, multi and until-now semantics', () => {
  const text: BeisenFieldBinding = {
    field: field(),
    item: {} as HTMLElement,
    element: { value: '合成姓名' } as HTMLInputElement,
  }
  assert.equal(readBeisenField(text), '合成姓名')

  const radio: BeisenFieldBinding = {
    field: field({ label: '性别', controlType: 'radio' }),
    item: {} as HTMLElement,
    element: {
      querySelector: (selector: string) => selector === '.phoenix-radio--checked .phoenix-radio__radio-text'
        ? { textContent: '保密' }
        : null,
    } as unknown as HTMLElement,
  }
  assert.equal(readBeisenField(radio), '保密')

  const multi: BeisenFieldBinding = {
    field: field({ label: '意向工作城市', controlType: 'multi_select' }),
    item: {} as HTMLElement,
    element: {
      querySelector: () => null,
      querySelectorAll: () => [{ textContent: '深圳' }, { textContent: '长沙' }],
    } as unknown as HTMLElement,
  }
  assert.equal(readBeisenField(multi), '深圳 / 长沙')

  const untilNow: BeisenFieldBinding = {
    field: field({ label: '至今', controlType: 'checkbox', semantic: 'until_now' }),
    item: {} as HTMLElement,
    element: {} as HTMLElement,
    endInput: { disabled: true } as HTMLInputElement,
  }
  assert.equal(readBeisenField(untilNow), 'true')
})

test('Beisen capture counts sections, records, fields and add buttons without exporting values', () => {
  const label = {
    textContent: '姓名',
    childNodes: [],
  }
  const input = {
    getAttribute: (name: string) => name === 'placeholder' ? '请输入' : null,
  }
  const item = {
    querySelector: (selector: string) => {
      if (selector === '.form-item__text') return label
      if (selector === '.form-item__required') return {}
      if (selector === 'input,textarea') return input
      if (selector === '.phoenix-input') return input
      if (selector === '.phoenix-select') return null
      return null
    },
    querySelectorAll: () => [],
  }
  const form = {
    querySelector: (selector: string) => selector === '.form-item,.ux-standard-form' ? item : null,
    querySelectorAll: (selector: string) => selector === '.form-item' ? [item] : [],
  }
  const addButton = { textContent: '添加教育经历', id: 'fixture_addButton' }
  const container = {
    querySelector: (selector: string) => selector === '[id$="_addButton"]' ? addButton : null,
    querySelectorAll: (selector: string) => selector === '.ux-standard-form > .form' ? [form] : selector === '.form' ? [form] : [],
  }
  const heading = {
    children: [],
    childNodes: [{ nodeType: 3, textContent: '个人信息' }],
    parentElement: container,
    closest: () => null,
  }
  const root = {
    querySelector: () => null,
    querySelectorAll: (selector: string) => selector === '.form-root, .form-root div' ? [heading] : [],
  } as unknown as ScanRoot
  const capture = captureBeisenPage(root)
  assert.equal(capture.sectionCount, 1)
  assert.equal(capture.fieldCount, 1)
  assert.equal(capture.sections[0].label, '个人信息')
  assert.equal(capture.sections[0].recordCount, 1)
  assert.equal(capture.sections[0].addButtonText, '添加教育经历')
  assert.equal(capture.fields[0].label, '姓名')
  assert.equal(capture.fields[0].controlType, 'text')
  assert.equal(capture.fields[0].sensitive, true)
  assert.equal('value' in capture.fields[0], false)
})

test('Beisen planner turns empty end dates into until-now and keeps add_record out of this slice', () => {
  const groupId = 'beisen:internships'
  const field = (overrides: Record<string, unknown>) => fieldSnapshotSchema.parse({
    fieldId: 'field',
    sectionId: groupId,
    recordIndex: 0,
    label: '开始时间',
    controlType: 'month',
    ...overrides,
  })
  const snapshot: PageSnapshot = {
    snapshotVersion: 1,
    capturedAt: new Date(0).toISOString(),
    page: { url: 'https://example.invalid/form', title: '申请', hostname: 'example.invalid', platform: 'beisen' },
    sections: [{ sectionId: groupId, label: '实习经历', canonicalGroup: 'internships' }],
    fields: [
      field({ fieldId: 'start', label: '开始时间' }),
      field({ fieldId: 'end', label: '结束时间' }),
      field({ fieldId: 'until', label: '至今', controlType: 'checkbox', options: [{ id: 'true', label: '是', value: 'true' }, { id: 'false', label: '否', value: 'false' }] }),
    ],
    repeatableGroups: [{
      groupId,
      sectionId: groupId,
      label: '实习经历',
      canonicalGroup: 'internships',
      recordCount: 1,
      addButtonId: `${groupId}:add`,
      records: [{ recordIndex: 0, gateFieldId: null, gateState: 'unset', detailFieldIds: ['start', 'end', 'until'] }],
    }],
    iframes: [],
  }
  const profile = testProfile()
  profile.internships[0].end = ''
  profile.internships.push({ ...profile.internships[0], id: 'test-intern-2' })
  const plan = planBeisen(snapshot, profile)
  assert.equal(plan.actions.some(action => action.type === 'add_record'), false)
  assert.equal(plan.actions.find(action => action.fieldId === 'until')?.value, 'true')
  assert.equal(plan.manualFields.some(item => item.fieldId === 'until'), false)
  profile.internships[0].end = '2024-06'
  assert.equal(planBeisen(snapshot, profile).actions.find(action => action.fieldId === 'until')?.value, 'false')
})
