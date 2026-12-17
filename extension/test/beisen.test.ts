/** 文件作用：验证北森 Phoenix 适配器的识别、控件分类、回读和采集边界。 */
import test from 'node:test'
import assert from 'node:assert/strict'
import type { ScanRoot } from '../src/dom'
import {
  beisenActionResultFromError,
  beisenValueMatches,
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
  reactDateType?: 'date' | 'years'
}): HTMLElement {
  const select = options.select ? {
    matches: (selector: string) => options.multi === true && selector === '.phoenix-select--multi',
    classList: { contains: (className: string) => options.multi === true && className === 'phoenix-select--multi' },
    ...(options.reactDateType ? {
      '__reactInternalInstance$fixture': {
        memoizedProps: {
          dateTimeType: options.reactDateType,
          data_format: options.reactDateType === 'date' ? 'yyyy/MM/dd' : 'yyyy/MM',
        },
        return: null,
      },
    } : {}),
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
  assert.equal(classifyBeisenField(fakeItem({ select: true, date: true }), '毕业时间'), 'day')
  assert.equal(classifyBeisenField(fakeItem({ select: true, date: true, reactDateType: 'date' }), '离校日期'), 'day')
  assert.equal(classifyBeisenField(fakeItem({ select: true, date: true, reactDateType: 'years' }), '毕业时间'), 'month')
  assert.equal(classifyBeisenField(fakeItem({ select: true }), '家庭常驻地址'), 'area')
  assert.equal(classifyBeisenField(fakeItem({ select: true }), '民族'), 'dictionary')
  assert.equal(classifyBeisenField(fakeItem({ input: true }), '姓名'), 'text')
  assert.equal(classifyBeisenField(fakeItem({ textarea: true }), '实习内容'), 'textarea')
  assert.equal(classifyBeisenField(fakeItem({ radio: true }), '性别'), 'radio')
  assert.equal(classifyBeisenField(fakeItem({ autocomplete: true }), '学校名称'), 'autocomplete')
  assert.equal(classifyBeisenField(fakeItem({ file: true }), '简历附件'), 'file')
  assert.equal(classifyBeisenField(fakeItem({}), '未知控件'), 'unsupported')
})

test('Beisen local obstruction fails one field instead of blocking the page', () => {
  assert.deepEqual(beisenActionResultFromError(new Error('control_obstructed:div')), { status: 'failed', reason: 'control_obstructed:div', verified: false })
  assert.deepEqual(beisenActionResultFromError(new Error('popup_not_opened')), { status: 'failed', reason: 'popup_not_opened', verified: false })
})

test('Beisen date shell uses the calendar icon instead of a select arrow', () => {
  assert.equal(isBeisenDateShell(fakeItem({ select: true, date: true })), true)
  assert.equal(isBeisenDateShell(fakeItem({ select: true })), false)
})

test('Beisen section and display text helpers remain stable', () => {
  assert.equal(sectionKeyForLabel('个人信息'), 'basic')
  assert.equal(sectionKeyForLabel('实习经历'), 'internships')
  assert.equal(sectionKeyForLabel('附加问题'), 'questions')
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
  assert.equal(capture.sections[0].addButtonId, 'fixture_addButton')
  assert.equal(capture.sections[0].addButtonText, '添加教育经历')
  assert.equal(capture.fields[0].label, '姓名')
  assert.equal(capture.fields[0].controlType, 'text')
  assert.equal(capture.fields[0].sensitive, true)
  assert.equal('value' in capture.fields[0], false)
})

test('Beisen planner turns empty end dates into until-now and plans record additions', () => {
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
  const addition = plan.actions.find(action => action.type === 'add_record')
  assert.equal(addition?.fieldId, `${groupId}:add`)
  assert.equal(addition?.recordIndex, 1)
  assert.equal(addition?.afterRecordIndex, 0)
  assert.equal(plan.actions.find(action => action.fieldId === 'until')?.value, 'true')
  assert.equal(plan.manualFields.some(item => item.fieldId === 'until'), false)
  profile.internships[0].end = '2024-06'
  assert.equal(planBeisen(snapshot, profile).actions.find(action => action.fieldId === 'until')?.value, 'false')
})

test('Beisen learning-mode aliases are unique and Other stays manual', () => {
  const binding = (display: string): BeisenFieldBinding => ({
    field: field({ label: '学习形式', controlType: 'select' }),
    item: {} as HTMLElement,
    element: {
      querySelector: (selector: string) => selector === '.phoenix-select__content' ? { textContent: display } : null,
      querySelectorAll: () => [],
    } as unknown as HTMLElement,
  })
  assert.equal(beisenValueMatches(binding('全国普通高等院校全日制'), '全日制'), true)
  assert.equal(beisenValueMatches(binding('全国普通高等院校非全日制'), '非全日制'), true)
  assert.equal(beisenValueMatches(binding('海外留学生'), '非全日制'), false)

  const sectionId = 'beisen:education'
  const snapshot: PageSnapshot = {
    snapshotVersion: 1,
    capturedAt: new Date(0).toISOString(),
    page: { url: 'https://example.invalid/form', title: '申请', hostname: 'example.invalid', platform: 'beisen' },
    sections: [{ sectionId, label: '教育经历', canonicalGroup: 'education' }],
    fields: [fieldSnapshotSchema.parse({
      fieldId: 'study-mode',
      sectionId,
      recordIndex: 0,
      label: '学习形式',
      controlType: 'select',
      editable: true,
    })],
    repeatableGroups: [],
    iframes: [],
  }
  const profile = testProfile()
  profile.education[0].studyMode = '其他'
  const manual = planBeisen(snapshot, profile)
  assert.equal(manual.actions.some(action => action.fieldId === 'study-mode'), false)
  assert.equal(manual.manualFields.find(item => item.fieldId === 'study-mode')?.reason, 'ambiguous_option_manual')
  profile.education[0].studyMode = '非全日制'
  const mapped = planBeisen(snapshot, profile)
  assert.equal(mapped.actions.find(action => action.fieldId === 'study-mode')?.value, '非全日制')
  assert.equal(mapped.manualFields.some(item => item.fieldId === 'study-mode'), false)
})

test('Beisen area readback accepts one selected node from the confirmed path', () => {
  const binding = (display: string): BeisenFieldBinding => ({
    field: field({ label: '籍贯', controlType: 'area' }),
    item: {} as HTMLElement,
    element: {
      querySelector: (selector: string) => selector === '.phoenix-select__content'
        ? { textContent: display, getAttribute: () => null }
        : null,
      querySelectorAll: () => [],
    } as unknown as HTMLElement,
  })
  assert.equal(beisenValueMatches(binding('鼓楼区'), '江苏省 / 南京市 / 鼓楼区'), true)
  assert.equal(beisenValueMatches(binding('江苏省'), '江苏省 / 南京市 / 鼓楼区'), true)
  assert.equal(beisenValueMatches(binding('西湖区'), '江苏省 / 南京市 / 鼓楼区'), false)
})

test('Beisen campus variant derives confirmed fields and keeps application answers manual', () => {
  const parse = (fieldId: string, label: string, controlType: 'text' | 'select' | 'radio' | 'textarea', sectionId = 'beisen:basic', extra: Record<string, unknown> = {}) =>
    fieldSnapshotSchema.parse({ fieldId, sectionId, recordIndex: 0, label, controlType, required: true, editable: true, ...extra })
  const question = '请仔细阅读岗位介绍，列出本人与岗位相关的课程、或实习实践经历、或科研经历等其中一项即可（字数不限）'
  const snapshot: PageSnapshot = {
    snapshotVersion: 1,
    capturedAt: new Date(0).toISOString(),
    page: { url: 'https://example.invalid/form', title: '申请', hostname: 'example.invalid', platform: 'beisen' },
    sections: [
      { sectionId: 'beisen:basic', label: '个人信息', canonicalGroup: 'basic' },
      { sectionId: 'beisen:questions', label: '附加问题', canonicalGroup: 'basic' },
    ],
    fields: [
      parse('study', '学习形式', 'select'),
      parse('language', '外语语种', 'text'),
      parse('language-level', '外语等级水平', 'text'),
      parse('english-score', '英语等级成绩', 'text'),
      parse('abroad', '海外留学经历', 'radio', 'beisen:basic', { options: [{ id: 'yes', label: '有', value: '有' }, { id: 'no', label: '无', value: '无' }] }),
      parse('address', '通讯地址', 'text'),
      parse('adjust', '是否接受调剂', 'radio', 'beisen:basic', { options: [{ id: 'yes', label: '是', value: '是' }, { id: 'no', label: '否', value: '否' }] }),
      parse('relocate', '是否接受海外调派', 'radio', 'beisen:basic', { options: [{ id: 'yes', label: '是', value: '是' }, { id: 'no', label: '否', value: '否' }] }),
      parse('fail', '是否挂科，并说明', 'text'),
      parse('hukou', '籍贯（户口所在地）', 'text', 'beisen:basic', { required: false }),
      parse('question', question, 'textarea', 'beisen:questions'),
    ],
    repeatableGroups: [],
    iframes: [],
  }
  const profile = testProfile()
  profile.education = [{ ...profile.education[0], id: 'edu-highest', level: '博士', isHighestDegree: '是', studyMode: '全日制统招' }]
  profile.languages = [
    { ...profile.languages[0], id: 'lang-en', name: '英语', certificate: 'CET-6', score: '586' },
    { ...profile.languages[0], id: 'lang-ja', name: '日语', certificate: 'JLPT N2', score: '148' },
    { ...profile.languages[0], id: 'lang-fr', name: '法语', certificate: 'DELF B1', score: '76' },
  ]
  const plan = planBeisen(snapshot, profile)
  const action = (fieldId: string) => plan.actions.find(item => item.fieldId === fieldId)
  const manual = (fieldId: string) => plan.manualFields.find(item => item.fieldId === fieldId)?.reason
  assert.equal(action('study')?.value, '全日制')
  assert.equal(action('study')?.source.path, 'education[].studyMode')
  assert.equal(action('language')?.value, '英语、日语、法语')
  assert.equal(action('language-level')?.value, 'CET-6、JLPT N2、DELF B1')
  assert.equal(action('english-score')?.value, '586')
  assert.equal(manual('abroad'), 'missing_confirmed_fact')
  assert.equal(manual('address'), 'missing_confirmed_fact')
  assert.equal(manual('adjust'), 'user_application_answer_required')
  assert.equal(manual('relocate'), 'user_application_answer_required')
  assert.equal(manual('fail'), 'missing_confirmed_fact')
  assert.equal(manual('hukou'), 'missing_confirmed_fact')
  assert.equal(manual('question'), 'user_application_answer_required')
  assert.equal(action('question'), undefined)
})
