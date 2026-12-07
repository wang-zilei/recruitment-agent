/** Exercises the isolated plan and execution guards with synthetic fields and DOM. */
import assert from 'node:assert/strict'
import test from 'node:test'
import { fieldSnapshotSchema, pageSnapshotSchema, type FieldSnapshot } from '@recruitment/contracts'
import { emptyProfile } from '@recruitment/profile'
import { buildGenericPlan, type GenericEvidence } from '../src/generic-fill/plan'
import { GenericFillSession } from '../src/generic-fill/session'
import { routeForm, routeUrl, routeUrlWithQuery } from '../src/form-router'
import { RecruitmentRuntime } from '../src/runtime'
import type { RuntimeTransport } from '../src/client'
import type { SiteAdapter } from '../src/sites/site-adapter'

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
    nodeType: 9, URL: 'https://example.invalid/form', title: '招聘申请', location: new URL('https://example.invalid/form'),
    querySelector: (_selector: string) => null as unknown,
    querySelectorAll: (selector: string) => selector === 'form' ? [form] : [],
    defaultView: { getComputedStyle: () => ({ display: 'block', visibility: 'visible' }), Event, setTimeout: (resolve: () => void) => queueMicrotask(resolve), clearTimeout: () => {}, confirm: () => true, location: new URL('https://example.invalid/form') },
  }
  const controls: Input[] = []
  const form = {
    ownerDocument: doc, isConnected: true, parentElement: null, closest: () => null, querySelectorAll: (selector: string) => selector.startsWith(':scope') ? [] : controls,
    querySelector: (_selector: string) => null as unknown, getAttribute: () => null,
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
  return { session: new GenericFillSession([form as unknown as HTMLFormElement], profile()), name, email, events, listeners, doc, controls, Input, root: doc as unknown as Document, form }
}

function sectionedSyntheticForm(differentWrapper = false) {
  let forms: any[] = []
  const doc = {
    nodeType: 9, URL: 'https://example.invalid/resume', title: '招聘申请', location: new URL('https://example.invalid/resume'),
    querySelector: () => null as unknown, querySelectorAll: (selector: string) => selector === 'form' ? forms : [],
    defaultView: { getComputedStyle: () => ({ display: 'block', visibility: 'visible' }), Event, setTimeout: (resolve: () => void) => queueMicrotask(resolve), clearTimeout: () => {}, confirm: () => true, location: new URL('https://example.invalid/resume') },
  }
  const root: any = {
    tagName: 'DIV', classList: ['cv-wrapper'], parentElement: null, ownerDocument: doc, contains: (node: unknown) => forms.includes(node as never),
    matches: () => false, closest: () => null, querySelectorAll: () => forms,
  }
  const makeForm = (className: string): { form: any; controls: any[] } => {
    const controls: any[] = []
    const form = {
      tagName: 'FORM', classList: className.split(' '), ownerDocument: doc, isConnected: true, parentElement: null as typeof root | null,
      querySelectorAll: (selector: string) => selector.startsWith(':scope') ? [] : controls, querySelector: (selector: string) => selector === 'input,textarea,select,[role="combobox"]' ? controls[0] : null as unknown, getAttribute: () => null,
      closest: () => null, contains: (node: unknown) => node === form,
      addEventListener: () => {}, removeEventListener: () => {},
    }
    const wrapper = { tagName: 'DIV', classList: ['form-wrapper'], parentElement: root, ownerDocument: doc, contains: (node: unknown) => node === form, matches: () => false, closest: () => null, querySelectorAll: () => [form] }
    form.parentElement = wrapper
    return { form, controls }
  }
  const makeInput = (form: any, name: string, label: string): any => ({
    tagName: 'INPUT', type: 'text', id: '', form, parentElement: form, ownerDocument: doc, validity: { valid: true },
    value: '', isConnected: true, getAttribute: (key: string) => key === 'name' ? name : key === 'aria-label' ? label : null,
    hasAttribute: () => false, getClientRects: () => [{}], matches: () => false, closest: (selector: string) => selector === 'form' ? form : null,
    dispatchEvent: () => true,
  })
  const first = makeForm('el-form resume')
  const second = makeForm(differentWrapper ? 'el-form another' : 'el-form resume')
  first.controls.push(makeInput(first.form, 'name', '姓名'))
  second.controls.push(makeInput(second.form, 'email', '邮箱'))
  second.controls.push(makeInput(second.form, 'phone', '手机号'))
  forms = [first.form, second.form]
  return doc as unknown as Document
}

function transport() {
  const calls: [string, unknown][] = []
  const api: RuntimeTransport = {
    loadWorkspace: async () => ({ resumes: [{ id: 'chosen', name: 'Confirmed', revision: 3, updatedAt: '', profile: profile() }], activeResumeId: 'chosen', installId: 'test', connected: true, offline: false }),
    selectResume: async () => {},
    createSession: async input => { calls.push(['create', input]); return 'session' },
    analyze: async (_id, snapshot) => { calls.push(['capture', snapshot]); return plan([]).model },
    plan: async () => { throw new Error('local route must not ask for server answers') },
    clientPlan: async (_id, input) => { calls.push(['plan', input]) },
    event: async (_id, input) => { calls.push([input.event, input]) },
    popup: async () => { throw new Error('native route must not open a popup') },
    saveLog: async log => { calls.push(['log', log]) },
  }
  return { api, calls }
}

const fakeSite = (detect = () => true): SiteAdapter => ({
  platform: 'alibaba', parser: 'synthetic-site', detect,
  capture: () => { throw new Error('synthetic capture failure') },
  plan: () => { throw new Error('not called') }, execute: async () => { throw new Error('not called') }, verify: () => false,
})

test('matched company route stops after an adapter write failure', async () => {
  const { root, doc, controls, Input } = syntheticForm()
  controls.push(new Input('gender', '性别'))
  const calls: string[] = []
  const adapter: SiteAdapter = {
    platform: 'alibaba', parser: 'synthetic-site', detect: () => true,
    capture: () => pageSnapshotSchema.parse({ snapshotVersion: 1, capturedAt: '2026-12-04', page: { url: doc.URL, hostname: 'example.invalid', title: '招聘申请', platform: 'alibaba' }, sections: [{ sectionId: 'basic', label: '基本信息', canonicalGroup: 'basic' }], repeatableGroups: [], fields: [fieldSnapshotSchema.parse({ fieldId: 'name', label: '姓名', controlType: 'text', sectionId: 'basic' }), fieldSnapshotSchema.parse({ fieldId: 'email', label: '邮箱', controlType: 'text', sectionId: 'basic' })], iframes: [] }),
    plan: (_snapshot, profile) => ({ status: 'values_ready', modelMode: 'rules', actions: ['name', 'email'].map((fieldId, index) => ({ actionId: `a${index}`, fieldId, type: 'set_text' as const, value: index ? profile.basic.email : profile.basic.fullName, source: { type: 'profile' as const, path: index ? 'basic.email' : 'basic.fullName' }, confidence: 1 })), manualFields: [] }),
    execute: async (_root, action) => { calls.push(action.fieldId); return { status: 'failed', verified: false, reason: 'readback_mismatch' } },
    verify: () => false,
  }
  const { api } = transport()
  const result = await new RecruitmentRuntime(root, api, [{ url: doc.URL, adapter }]).startFill()
  assert.equal(result.reason, 'site_write_failed')
  assert.deepEqual(calls, ['name'])
})

test('routing checks ATS before owned company URLs and enables generic only on a qualified miss', () => {
  const { root, doc, controls, Input, form } = syntheticForm()
  controls.push(new Input('gender', '性别'))
  assert.equal(routeForm(root).kind, 'generic')
  let probes = 0
  const sites = [{ url: doc.URL, adapter: fakeSite(() => { probes++; return true }) }]
  assert.equal(routeForm(root, sites).kind, 'site')
  assert.equal(routeForm(root, [{ url: doc.URL, adapter: fakeSite(() => false) }]).detection.reason, 'site_structure_unavailable')
  assert.equal(routeForm(root, [...sites, ...sites]).detection.reason, 'site_route_ambiguous')
  doc.querySelector = selector => ['[data-nav-id^="block-"]', '[class*="apply-fields-"]', '[class*="ctrl-"]', '[class*="sd-Dropdown-"]'].includes(selector) ? form : null
  assert.equal(routeForm(root, sites).kind, 'ats')
  assert.equal(probes, 1)
})

test('an owned company route never falls back to generic when its structure is missing', () => {
  const { root, doc } = syntheticForm()
  const owned = [{ url: doc.URL, adapter: fakeSite(() => false) }]
  const route = routeForm(root, owned)
  assert.equal(route.kind, 'none')
  assert.equal(route.detection.reason, 'site_structure_unavailable')
  // The detail names the company so a real page failure is distinguishable from a URL miss.
  assert.equal(route.detection.detail, 'site_alibaba')
})

test('generic routing requires three independent resume facts', () => {
  const { root, doc, controls, Input } = syntheticForm()
  controls.length = 0
  controls.push(new Input('name', '姓名'), new Input('email', '邮箱'), new Input('phone', '手机号'))
  assert.equal(routeForm(root).kind, 'generic')
  controls.length = 0
  controls.push(new Input('keyword', '关键词'), new Input('page', '页码'))
  const route = routeForm(root)
  assert.equal(route.kind, 'none')
  assert.equal(route.detection.detail, 'insufficient_unique_resume_facts')
  assert.equal(doc.title, '招聘申请')
})

test('company URL matching keys on origin and path so tracking parameters cannot hide an owned form', () => {
  // Site adapters judge structure on origin+path, so routing must not be stricter than they are.
  assert.equal(routeUrl('https://example.test/apply/?batch=1#top'), 'https://example.test/apply')
  assert.equal(routeUrl('https://example.test/apply?batch=2'), 'https://example.test/apply')
  assert.notEqual(routeUrl('https://example.test/apply'), routeUrl('https://example.test/apply/step2'))
  assert.equal(routeUrlWithQuery('https://example.test/apply/?batch=1#top'), 'https://example.test/apply?batch=1')
  assert.notEqual(routeUrlWithQuery('https://example.test/apply?batch=1'), routeUrlWithQuery('https://example.test/apply?batch=2'))
})

test('JD resume routing uses only the migrated JD adapter and never falls through to generic', () => {
  const { root, doc } = syntheticForm()
  doc.URL = 'https://campus.jd.com/#/resume?type=present'
  doc.location = new URL(doc.URL)
  Object.assign(doc.defaultView, {
    JdPocAdapter: {
      isResumePage: () => true,
      pageState: () => ({ fillable: true, resumePage: true }),
      fill: async () => ({ ok: true, report: [] }),
    },
  })
  const route = routeForm(root)
  assert.equal(route.kind, 'legacy')
  assert.equal(route.detection.reason, 'site_jd')
  delete (doc.defaultView as { JdPocAdapter?: unknown }).JdPocAdapter
  assert.equal(routeForm(root).detection.reason, 'site_structure_unavailable')
})

test('JD resume runtime reports migrated adapter field results', async () => {
  const { root, doc } = syntheticForm()
  doc.URL = 'https://campus.jd.com/#/resume?type=present'
  doc.location = new URL(doc.URL)
  doc.defaultView.location = new URL(doc.URL)
  let fills = 0
  Object.assign(doc.defaultView, {
    JdPocAdapter: {
      isResumePage: () => true,
      pageState: () => ({ fillable: true, resumePage: true }),
      fill: async () => {
        fills++
        return {
          ok: false,
          report: [
            { field: 'basic.fullName', status: 'filled' },
            { field: 'basic.email', status: 'failed', reason: 'readback_mismatch' },
            { field: 'basic.phone', status: 'needs_review', reason: 'manual_review' },
          ],
        }
      },
    },
  })
  const { api } = transport()
  const result = await new RecruitmentRuntime(root, api).startFill()
  assert.equal(fills, 1)
  assert.equal(result.detection.reason, 'site_jd')
  assert.deepEqual(result.summary, { filled: 1, failed: 1, manual: 1, skipped: 0 })
  assert.equal(result.status, 'closed')
})

test('JD resume requires confirmation before the migrated adapter can write', async () => {
  const { root, doc } = syntheticForm()
  doc.URL = 'https://campus.jd.com/#/resume?type=present'
  doc.location = new URL(doc.URL)
  doc.defaultView.location = new URL(doc.URL)
  doc.defaultView.confirm = () => false
  let fills = 0
  Object.assign(doc.defaultView, {
    JdPocAdapter: {
      isResumePage: () => true,
      pageState: () => ({ fillable: true, resumePage: true }),
      fill: async () => {
        fills++
        return { ok: true, report: [] }
      },
    },
  })
  const result = await new RecruitmentRuntime(root, transport().api).startFill()
  assert.equal(fills, 0)
  assert.equal(result.status, 'blocked')
  assert.equal(result.reason, 'jd_fill_not_confirmed')
})

test('JD runtime surfaces a date rollback block without reporting verified success', async () => {
  const { root, doc } = syntheticForm()
  doc.URL = 'https://campus.jd.com/#/resume?type=present'
  doc.location = new URL(doc.URL)
  doc.defaultView.location = doc.location
  Object.assign(doc.defaultView, {
    JdPocAdapter: {
      isResumePage: () => true,
      pageState: () => ({ fillable: true, resumePage: true }),
      fill: async () => ({ report: [{ field: 'projects.period', status: 'blocked', reason: 'jd_date_rollback_unverified' }] }),
    },
  })
  const result = await new RecruitmentRuntime(root, transport().api).startFill()
  assert.equal(result.status, 'blocked')
  assert.equal(result.reason, 'jd_date_rollback_unverified')
  assert.deepEqual(result.summary, { filled: 0, failed: 1, manual: 0, skipped: 0 })
  assert.equal(result.results[0].verified, false)
})

test('routing leaves ambiguous forms and login forms unchanged', () => {
  const { root, form } = syntheticForm()
  form.querySelector = () => ({ type: 'password' })
  assert.equal(routeForm(root).detection.reason, 'generic_login_form')
  const second = { ...form }
  const doc = Object.assign(root, { querySelectorAll: (selector: string) => selector === 'form' ? [form, second] : [] })
  assert.equal(routeForm(doc).detection.reason, 'generic_form_ambiguous')
})

test('generic routing groups repeated section forms into one resume surface', () => {
  const doc = sectionedSyntheticForm()
  const route = routeForm(doc)
  assert.equal(route.kind, 'generic')
  assert.equal(route.kind === 'generic' ? route.forms.length : 0, 2)
  assert.equal(route.detection.recognized, 3)
})

test('generic routing keeps unlike forms ambiguous instead of merging the page', () => {
  assert.equal(routeForm(sectionedSyntheticForm(true)).detection.reason, 'generic_form_ambiguous')
})

test('existing runtime executes the generic route using confirmed data and registers no answer values', async () => {
  const { root, name, email, controls, Input, listeners } = syntheticForm()
  controls.push(new Input('gender', '性别'))
  email.value = 'kept@example.invalid'
  const { api, calls } = transport()
  const runtime = new RecruitmentRuntime(root, api)
  assert.equal(runtime.capture().page.platform, 'generic')
  await runtime.refresh()
  const inspection = runtime.inspect()
  assert.equal(inspection.detection.eligible, true)
  assert.equal(inspection.fields.length, 3)
  assert.equal(inspection.autoFillable, 2)
  assert.equal(inspection.manualFields, 1)
  assert.equal(inspection.fields.find(field => field.fieldId === 'generic_2')?.reason, 'existing_value_preserved')
  const result = await runtime.startFill()
  assert.equal(result.status, 'closed')
  assert.equal(result.detection.reason, 'generic_fallback')
  assert.deepEqual(result.summary, { filled: 2, manual: 1, failed: 0, skipped: 0 })
  assert.equal(result.results.find(field => field.label === '邮箱')?.reason, 'existing_value_preserved')
  assert.equal(name.value, '示例用户')
  assert.equal(email.value, 'kept@example.invalid')
  assert.deepEqual(calls.map(([event]) => event), ['create', 'capture', 'plan', 'started', 'filled', 'log'])
  assert.doesNotMatch(JSON.stringify(calls), /示例用户|kept@example\.invalid/)
  assert.equal(listeners.size, 0)
})

test('cancelling generic confirmation and failing a matched site never writes or falls through', async () => {
  const { root, doc, controls, Input, events } = syntheticForm()
  controls.push(new Input('gender', '性别'))
  doc.defaultView.confirm = () => false
  const { api, calls } = transport()
  assert.equal((await new RecruitmentRuntime(root, api).startFill()).reason, 'generic_not_confirmed')
  const result = await new RecruitmentRuntime(root, api, [{ url: doc.URL, adapter: fakeSite() }]).startFill()
  assert.equal(result.detection.reason, 'site_alibaba')
  assert.equal(result.reason, 'local_fill_failed')
  assert.deepEqual(events, [])
  assert.ok(calls.every(([event]) => event === 'log'))
})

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
  const result = await session.execute()
  assert.deepEqual(result.map(row => row.reason), ['generic_binding_changed', 'generic_binding_changed'])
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

test('generic lab stops after a binding drift instead of writing later fields', async () => {
  const { session, name, email, controls, Input } = syntheticForm()
  session.preview()
  name.isConnected = false
  controls[0] = new Input(name.name, name.label)
  const result = await session.execute()
  assert.deepEqual(result.map(row => row.reason), ['generic_binding_changed', 'generic_binding_changed'])
  assert.equal(email.value, '')
})

test('generic lab stops after an unverified rollback and does not target a detached field', async () => {
  const { session, name, email, controls, events } = syntheticForm()
  name.afterEvent = () => { name.isConnected = false; controls.shift() }
  session.preview()
  const result = await session.execute()
  assert.deepEqual(result.map(row => row.reason), ['readback_mismatch:rollback_unverified', 'generic_rollback_unverified'])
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
