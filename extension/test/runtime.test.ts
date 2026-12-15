/** 文件作用：浏览器插件测试，使用合成控件和模拟浏览器接口验证执行边界。 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { fieldSnapshotSchema, fillPlanSchema, type FieldSnapshot, type PageSnapshot } from '@recruitment/contracts'
import { testProfile } from '../../tests/support/profile'
import { actionAllowed, forbiddenControl, safeAddButton, scrubSnapshot } from '../src/safety.js'
import { excludedPage } from '../src/detector.js'
import { matchPath, planOffline } from '../src/planner.js'
import { localOption } from '../src/executor.js'
import { feishuRecordCanAdvance, pendingManualResults, recordTaskCanAdvance, siteFieldFailureContinues, summarize } from '../src/runtime.js'
import { isRecordGateLabel, isRecordContainer, compoundDateType, readBinding } from '../src/capture.js'
import { mokaCaptureAdapter, mokaDateGroupKind } from '../src/platforms/moka/index.js'

const field = (overrides: Partial<FieldSnapshot> = {}): FieldSnapshot => fieldSnapshotSchema.parse({ fieldId: 'f', label: '姓名', controlType: 'text', ...overrides })
const snapshot = (values: Record<string, string>): PageSnapshot => ({ snapshotVersion: 1, capturedAt: '2026-10-11T00:00:00.000Z', page: { url: 'http://127.0.0.1:5186/fixture', title: '招聘申请', hostname: '127.0.0.1' }, sections: [{ sectionId: 'basic', label: '基本信息', canonicalGroup: 'basic' }], fields: Object.entries(values).map(([fieldId, currentValue]) => field({ fieldId, currentValue })), repeatableGroups: [], iframes: [] })

test('safety allows business combobox but refuses ordinary buttons and dangerous labels', () => {
  const combo = documentLike('button', { role: 'combobox', 'aria-haspopup': 'dialog' })
  assert.equal(forbiddenControl(combo, '意向岗位'), false)
  assert.equal(forbiddenControl(combo, '提交申请'), true)
  assert.equal(forbiddenControl(documentLike('button'), '添加经历'), true)
  assert.equal(safeAddButton(documentLike('button', { 'data-add-record': 'education' }), 'education'), true)
  const implicit = documentLike('button', { role: 'combobox', 'aria-haspopup': 'dialog' })
  Object.assign(implicit, { type: 'submit' })
  assert.equal(forbiddenControl(implicit, '意向岗位'), true)
  assert.equal(safeAddButton(implicit, 'education'), false)
  assert.equal(forbiddenControl(documentLike('button', { type: 'button', role: 'radio' }), '女'), false)
  assert.equal(forbiddenControl(documentLike('button', { type: 'button', role: 'checkbox' }), '同意隐私条款'), true)
  assert.equal(forbiddenControl(documentLike('input', { type: 'text', autocomplete: 'new_password' }), '姓名'), false)
  assert.equal(forbiddenControl(documentLike('input', { type: 'password', autocomplete: 'current-password' }), '密码'), true)
})

test('replanned fields append manual results once and keep explicit reasons', () => {
  const page = snapshot({})
  page.fields = [
    field({ fieldId: 'new:manual', label: '曾经休学', controlType: 'radio' }),
    field({ fieldId: 'new:action', label: '专业', controlType: 'text' }),
    field({ fieldId: 'new:add', label: '添加经历', controlType: 'text', semanticRole: 'add_record' }),
  ]
  const plan = fillPlanSchema.parse({
    status: 'values_ready', modelMode: 'rules', manualFields: [{ fieldId: 'new:manual', reason: 'no_profile_source' }],
    actions: [{ actionId: 'set_text:new:action', fieldId: 'new:action', type: 'set_text', value: 'TEST', source: { type: 'profile' }, confidence: 1 }],
  })
  const first = pendingManualResults(page, plan, [])
  assert.deepEqual(first, [{ actionId: 'manual:new:manual', fieldId: 'new:manual', label: '曾经休学', status: 'manual', verified: false, reason: 'no_profile_source' }])
  assert.deepEqual(pendingManualResults(page, plan, first), [], '同一字段重采后不得重复进入结果')
})

test('offline path mapping is scoped to the declared section', () => {
  assert.equal(matchPath(field({ label: '公司名称', name: 'organization', sectionId: 'work' }), 'work'), 'work[].organization')
  assert.equal(matchPath(field({ label: '工作授权', name: 'workAuthorization', sectionId: 'basic' }), 'basic'), null)
})

test('offline publication planning preserves a confirmed day or projects only the target month', () => {
  const page = snapshot({})
  page.sections = [{ sectionId: 'papers', label: '论文', canonicalGroup: 'papers' }]
  page.fields = [field({ fieldId: 'day', sectionId: 'papers', label: '发表时间', controlType: 'date' }),
    field({ fieldId: 'month', sectionId: 'papers', label: '发表时间', controlType: 'month' })]
  const profile = testProfile()
  profile.papers[0].publishedAt = '2024-02-29'
  assert.deepEqual(planOffline(page, profile).actions.map(action => action.value), ['2024-02-29', '2024-02'])
  assert.equal(profile.papers[0].publishedAt, '2024-02-29')
  profile.papers[0].publishedAt = '2024-02'
  const result = planOffline(page, profile)
  assert.deepEqual(result.actions.map(action => action.value), ['2024-02'])
  assert.deepEqual(result.manualFields, [{ fieldId: 'day', reason: 'date_precision_or_format' }])
})

test('offline Sugar Design month range drops days before execution and readback', () => {
  const page = snapshot({})
  page.sections = [{ sectionId: 'education', label: '教育经历', canonicalGroup: 'education' }]
  page.fields = [field({ fieldId: 'period', sectionId: 'education', label: '就读时间', controlType: 'date_range', adapterId: 'sd-date' })]
  const profile = testProfile()
  Object.assign(profile.education[0], { start: '2019-09-25', end: '2023-06-20' })
  assert.deepEqual(planOffline(page, profile).actions.find(action => action.fieldId === 'period')?.value, ['2019-09', '2023-06'])
  assert.equal(profile.education[0].end, '2023-06-20')
})

test('BOSS routes are excluded before field inspection', () => {
  assert.equal(excludedPage('https://www.zhipin.com/web/geek/job/123'), true)
  assert.equal(excludedPage('https://www.zhipin.com/web/geek/chat'), true)
  assert.equal(excludedPage('https://example.test/apply'), false)
})

test('offline planner covers all repeat groups without leaking portfolio file metadata', () => {
  const groups = ['education', 'work', 'internships', 'projects', 'campusActivities', 'papers', 'patents', 'certificates', 'languages', 'portfolio', 'awards'] as const
  const labels = ['学校', '公司名称', '实习公司', '项目名称', '活动名称', '论文标题', '成果名称', '证书名称', '语言', '作品链接', '奖项名称']
  const data = snapshot({})
  data.sections = groups.map(group => ({ sectionId: group, label: group, canonicalGroup: group }))
  data.fields = groups.map((group, index) => field({ fieldId: group, sectionId: group, label: labels[index] }))
  data.fields.push(field({ fieldId: 'filename', sectionId: 'portfolio', label: '文件名称' }))
  const plan = planOffline(data, testProfile())
  assert.ok(fillPlanSchema.safeParse(plan).success)
  assert.equal(plan.actions.length, 11)
  assert.deepEqual(plan.manualFields.map(item => item.fieldId), ['filename'])
})

test('safe action rejects protected/type-confused controls without trusting plan source', () => {
  const action = { actionId: 'a', fieldId: 'f', type: 'set_text' as const, value: 'synthetic', source: { type: 'model' as const }, confidence: 1 }
  assert.equal(actionAllowed(action, field({ controlType: 'file', editable: true })), false)
  assert.equal(actionAllowed(action, field({ controlType: 'radio' })), false)
  assert.equal(actionAllowed(action, field()), true)
})

test('ambiguous options stay manual and summaries retain partial results', () => {
  const options = [{ id: 'one', label: '硕士', value: 'master' }, { id: 'two', label: '硕士', value: 'graduate' }]
  assert.equal(localOption(options, '硕士'), undefined)
  assert.equal(localOption([{ id: 'one', label: '河海大学成人教育学院', value: '' }], '河海大学'), undefined)
  assert.equal(localOption([{ id: 'id', label: '居民身份证', value: '居民身份证' }], '身份证')?.label, '居民身份证')
  assert.deepEqual(summarize([{ actionId: 'a', fieldId: 'f', status: 'filled', verified: true }, { actionId: 'b', fieldId: 'g', status: 'failed', verified: false }, { actionId: 'c', fieldId: 'h', status: 'manual', verified: false }]), { filled: 1, failed: 1, manual: 1, skipped: 0 })
})

test('a site field readback failure does not block later independent fields', () => {
  assert.equal(siteFieldFailureContinues(true, 'set_date'), true)
  assert.equal(siteFieldFailureContinues(true, 'set_text'), true)
  assert.equal(siteFieldFailureContinues(true, 'add_record'), false)
  assert.equal(siteFieldFailureContinues(false, 'set_date'), false)
})

test('a record advances on verified actions even when required manual fields remain', () => {
  const filled = { actionId: 'a', fieldId: 'f', status: 'filled' as const, verified: true }
  const manual = { actionId: 'b', fieldId: 'g', status: 'manual' as const, verified: false }
  assert.equal(recordTaskCanAdvance(2, [filled]), true)
  assert.equal(recordTaskCanAdvance(2, [filled, manual]), true)
  assert.equal(recordTaskCanAdvance(2, []), false)
  assert.equal(recordTaskCanAdvance(2, [{ ...filled, status: 'failed' }]), false)
  assert.equal(recordTaskCanAdvance(2, [{ ...filled, verified: false }]), false)
  assert.equal(recordTaskCanAdvance(0, [filled]), false)
})

test('Feishu advances repeated records after verified progress with an unresolved field', () => {
  const filled = { actionId: 'a', fieldId: 'f', status: 'filled' as const, verified: true }
  const failed = { actionId: 'b', fieldId: 'g', status: 'failed' as const, verified: false }
  assert.equal(feishuRecordCanAdvance(3, [filled, failed]), true)
  assert.equal(feishuRecordCanAdvance(3, [failed]), false)
  assert.equal(feishuRecordCanAdvance(0, [filled]), false)
})

test('record gates are recognized without treating ordinary experience headings as controls', () => {
  assert.equal(isRecordGateLabel('是否有相关实习经历'), true)
  assert.equal(isRecordGateLabel('是否具备项目经历'), true)
  assert.equal(isRecordGateLabel('实习经历'), false)
})

test('a blank conditional record is valid with only its record gate', () => {
  const gate = documentLike('input', { 'data-field-label': '是否有实习经历' })
  const blank = {
    matches: () => false,
    querySelector: () => null,
    querySelectorAll: (selector: string) => selector.includes('input') || selector.includes('sd-Dropdown') ? [gate] : [],
  } as unknown as HTMLElement
  assert.equal(isRecordContainer(blank), true)
})

test('a blank Moka conditional record resolves its gate through the Moka label adapter', () => {
  const title = { textContent: '是否有实习经历' }
  const row = { querySelector: (selector: string) => selector.includes('title-') ? title : null }
  const gate = {
    tagName: 'DIV',
    closest: (selector: string) => selector.includes('apply-field-') ? row : null,
    getAttribute: () => null,
    getRootNode: () => ({}),
    hasAttribute: () => false,
    labels: [],
    textContent: '',
    querySelector: () => null,
    querySelectorAll: () => [],
  }
  const input = { tagName: 'INPUT', getAttribute: () => null, hasAttribute: () => false }
  const record = {
    matches: () => false,
    querySelector: () => null,
    querySelectorAll: (selector: string) => {
      if (selector === 'input,select,textarea,[role="combobox"]') return [input]
      if (selector.includes('sd-Dropdown')) return [gate]
      return []
    },
  } as unknown as HTMLElement
  assert.equal(isRecordContainer(record, mokaCaptureAdapter), true)
})

test('one year-month selector is not confused with a date range', () => {
  assert.equal(compoundDateType('毕业时间（月）', 2), 'month')
  assert.equal(compoundDateType('英语证书获得时间', 2), 'month')
  assert.equal(compoundDateType('就读时间', 4), 'date_range')
  assert.equal(compoundDateType('出生日期', 3), 'date')
  assert.equal(compoundDateType('其他日期', 4), 'readonly')
})

test('Moka date groups include the checkbox-backed range variant', () => {
  assert.equal(mokaDateGroupKind('apply-field date_info'), 'date')
  assert.equal(mokaDateGroupKind('apply-field date_group_info'), 'date')
  assert.equal(mokaDateGroupKind('apply-field day_info'), 'date')
  assert.equal(mokaDateGroupKind('apply-field select_info'), null)
})

test('Moka ongoing checkbox is part of the date range readback', () => {
  const input = (value: string, type = 'text') => ({
    tagName: 'INPUT', value, checked: type === 'checkbox', id: '',
    getAttribute: (name: string) => name === 'type' ? type : null,
    hasAttribute: () => false,
    closest: () => null,
  }) as unknown as HTMLInputElement
  const members = ['2023', '07', '', ''].map(value => input(value))
  const field = fieldSnapshotSchema.parse({ fieldId: 'range', label: '起止时间', controlType: 'date_range', editable: true })
  assert.equal(readBinding({ field, element: members[0], members, ongoing: input('', 'checkbox'), options: new Map(), scope: documentLike('div') as unknown as HTMLElement }), '2023-07 / 至今')
})

test('analysis never exposes current field values', () => {
  const data = snapshot({})
  data.page.url += '?token=synthetic#credential'
  data.fields = ['file', 'captcha', 'consent', 'readonly'].map((controlType, index) => field({ fieldId: `p${index}`, label: controlType, controlType: controlType as FieldSnapshot['controlType'], currentValue: 'never_export', editable: true }))
  const clean = scrubSnapshot(data)
  assert.equal(clean.fields.every(item => item.currentValue === ''), true)
  assert.equal(clean.page.url, 'http://127.0.0.1:5186/fixture')
})

function documentLike(tag: string, attributes: Record<string, string> = {}) {
  const element = { tagName: tag.toUpperCase(), getAttribute: (name: string) => attributes[name] ?? null, hasAttribute: (name: string) => name in attributes, textContent: '', id: '', closest: () => null } as unknown as Element
  return element
}
