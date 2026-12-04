/** Exercises the isolated plan and execution guards with synthetic fields and DOM. */
import assert from 'node:assert/strict'
import test from 'node:test'
import { fieldSnapshotSchema, pageSnapshotSchema, type FieldSnapshot } from '@recruitment/contracts'
import { emptyProfile } from '@recruitment/profile'
import { buildGenericPlan, type GenericEvidence } from '../src/generic-fill/plan'
import { GenericFillSession } from '../src/generic-fill/session'

function profile() {
  const data = emptyProfile()
  Object.assign(data.basic, { fullName: '示例用户', email: 'applicant@example.invalid', gender: '女', birthDate: '2001-04' })
  return data
}

function plan(fields: FieldSnapshot[], overrides: Record<string, Partial<GenericEvidence>> = {}) {
  const snapshot = pageSnapshotSchema.parse({ snapshotVersion: 1, capturedAt: '2026-12-04',
    page: { url: 'https://example.invalid/form', title: 'Application', hostname: 'example.invalid', platform: 'generic' },
    fields, sections: [{ sectionId: 'basic', label: '基本信息', canonicalGroup: 'basic' }], repeatableGroups: [],
  })
  const evidence = new Map(fields.map(field => [field.fieldId, { labels: [field.label], section: 'basic' as const, hasValue: false, ...overrides[field.fieldId] }]))
  return buildGenericPlan(snapshot, evidence, profile())
}

function field(fieldId: string, label: string, controlType: FieldSnapshot['controlType'] = 'text', options: FieldSnapshot['options'] = []) {
  return fieldSnapshotSchema.parse({ fieldId, label, controlType, options })
}

test('generic lab plans only exact and unique matches with enough confirmed data', () => {
  const { model, plan: result } = plan([
    field('name', '姓名'), field('email', '邮箱'), field('phone', '手机号'), field('nameSuffix', '推荐人姓名'),
    field('salary', '期望薪资'), field('date', '出生日期', 'date'), field('attachment', '附件', 'file'),
  ], { email: { hasValue: true } })
  assert.deepEqual(result.actions.map(action => [action.fieldId, action.source.path]), [['name', 'basic.fullName']])
  assert.deepEqual(model.fields.map(item => item.fieldId), ['name', 'email', 'phone', 'nameSuffix', 'salary', 'date', 'attachment'])
  assert.deepEqual(result.manualFields.map(({ reason }) => reason), ['existing_value_preserved', 'missing_confirmed_fact', 'unknown_field', 'user_application_answer_required', 'date_precision_or_format', 'user_only_control'])
})

test('generic lab rejects weak, contradictory, duplicated, and out-of-scope labels', () => {
  const { plan: result } = plan([
    field('a', '姓名'), field('b', '真实姓名'), field('c', '邮箱'), field('d', '性别'), field('e', '出生日期'),
  ], { c: { labels: ['邮箱', '手机号'] }, d: { labels: [] }, e: { section: 'unresolved' } })
  assert.deepEqual(result.actions, [])
  assert.deepEqual(result.manualFields.map(({ reason }) => reason), ['duplicate_mapping', 'duplicate_mapping', 'label_conflict', 'no_strong_label', 'section_unresolved'])
})

test('generic lab selects only one exact option and never guesses a date', () => {
  const option = (id: string, label: string, value: string) => ({ id, label, value })
  const { plan: result } = plan([field('gender', '性别', 'select', [option('a', '女', 'f'), option('b', '女', 'female')]), field('month', '出生日期', 'month')])
  assert.equal(result.manualFields[0].reason, 'ambiguous_option')
  assert.deepEqual(result.actions.map(({ type, value }) => [type, value]), [['set_date', '2001-04']])
  const unique = plan([field('gender', '性别', 'select', [option('a', '请选择', ''), option('b', '女', 'f')])])
  assert.equal(unique.plan.actions[0].value, 'f')
})

function syntheticForm() {
  const events: string[] = []
  const listeners = new Map<string, EventListener>()
  const doc = {
    URL: 'https://example.invalid/form', title: 'Application', location: { hostname: 'example.invalid' },
    defaultView: { getComputedStyle: () => ({ display: 'block', visibility: 'visible' }), Event, setTimeout: (resolve: () => void) => queueMicrotask(resolve) },
  }
  const controls: Input[] = []
  const form = {
    ownerDocument: doc, isConnected: true, parentElement: null, closest: () => null, querySelectorAll: () => controls,
    addEventListener: (type: string, callback: EventListener) => listeners.set(type, callback),
    removeEventListener: (type: string) => listeners.delete(type),
  }
  class Input {
    readonly tagName = 'INPUT'
    readonly type = 'text'
    readonly id = ''
    readonly form = form
    readonly parentElement = form
    readonly ownerDocument = doc
    readonly validity = { valid: true }
    private data = ''
    isConnected = true
    afterEvent: (type: string, field: Input) => void = () => {}
    constructor(readonly name: string, readonly label: string) {}
    get value() { return this.data }
    set value(value: string) { this.data = value }
    getAttribute(name: string) { return ({ name: this.name, 'aria-label': this.label })[name] ?? null }
    hasAttribute(name: string) { return this.getAttribute(name) !== null }
    getClientRects() { return [{}] }
    matches() { return false }
    closest(selector: string) { return selector === 'form' ? form : null }
    dispatchEvent(event: Event) { events.push(`${this.name}:${event.type}`); this.afterEvent(event.type, this); return true }
  }
  Object.assign(doc.defaultView, { HTMLInputElement: Input })
  const name = new Input('name', '姓名')
  const email = new Input('email', '邮箱')
  controls.push(name, email)
  return { session: new GenericFillSession(form as unknown as HTMLFormElement, profile()), name, email, events, listeners, doc, controls, Input }
}

test('generic lab preview is read-only; confirmed actions run once and are read back', async () => {
  const { session, name, email, events, listeners } = syntheticForm()
  assert.deepEqual(await session.execute(), [])
  assert.deepEqual(session.preview().map(row => row.status), ['ready', 'ready'])
  assert.deepEqual([name.value, email.value, ...events], ['', ''])
  const result = await session.execute()
  assert.deepEqual(result.map(row => [row.status, row.verified]), [['filled', true], ['filled', true]])
  assert.deepEqual([name.value, email.value], ['示例用户', 'applicant@example.invalid'])
  assert.deepEqual(events, ['name:input', 'name:change', 'email:input', 'email:change'])
  assert.deepEqual(await session.execute(), [])
  assert.equal(listeners.size, 0)
})

test('generic lab preserves a field the user edits then clears after preview', async () => {
  const { session, name, events, listeners } = syntheticForm()
  session.preview()
  listeners.get('input')!({ isTrusted: true, target: name } as unknown as Event)
  assert.equal((await session.execute())[0].reason, 'existing_value_preserved')
  assert.equal(name.value, '')
  assert.ok(events.every(event => event.startsWith('email:')))
})

test('generic lab does not retarget an approved action to a replacement node', async () => {
  const { session, name, controls, Input, events } = syntheticForm()
  session.preview()
  name.isConnected = false
  const replacement = new Input(name.name, name.label)
  controls[0] = replacement
  assert.equal((await session.execute())[0].reason, 'binding_changed')
  assert.equal(replacement.value, '')
  assert.ok(events.every(event => event.startsWith('email:')))
})

test('generic lab discards the approved plan when the URL changes', async () => {
  const { session, doc, events } = syntheticForm()
  session.preview()
  doc.URL += '?step=2'
  assert.deepEqual((await session.execute()).map(row => row.reason), ['scope_changed', 'scope_changed'])
  assert.deepEqual(events, [])
})

test('generic lab continues to later fields only after a failed write is restored', async () => {
  const { session, name, email } = syntheticForm()
  name.afterEvent = (type, element) => { if (type === 'change' && element.value) element.value = 'unexpected' }
  session.preview()
  const result = await session.execute()
  assert.deepEqual(result.map(row => row.reason), ['readback_mismatch:restored', 'verified'])
  assert.equal(name.value, '')
  assert.equal(email.value, 'applicant@example.invalid')
})

test('generic lab stops after an unverified rollback and does not target a detached field', async () => {
  const { session, name, email, controls, events } = syntheticForm()
  name.afterEvent = () => { name.isConnected = false; controls.shift() }
  session.preview()
  const result = await session.execute()
  assert.deepEqual(result.map(row => row.reason), ['readback_mismatch:rollback_unverified', 'rollback_unverified'])
  assert.equal(email.value, '')
  assert.deepEqual(events, ['name:input'])
})

test('generic lab final readback rejects values changed by a later field', async () => {
  const { session, name, email } = syntheticForm()
  email.afterEvent = () => { name.value = '' }
  session.preview()
  const result = await session.execute()
  assert.deepEqual(result.map(row => [row.reason, row.verified]), [['readback_changed_after_write', false], ['verified', true]])
})
