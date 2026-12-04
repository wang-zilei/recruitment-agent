/** 文件作用：浏览器插件测试，使用合成控件和模拟浏览器接口验证执行边界。 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { fieldSnapshotSchema, fillPlanSchema, pageModelSchema, type ClientPlan, type FillAction, type FillPlan, type PageModel, type PageOption, type PageSnapshot, type Resume } from '@recruitment/contracts'
import { testProfile } from '../../tests/support/profile'
import { PageCapture, type FieldBinding } from '../src/capture.js'
import { VERSION, type ClientEvent, type RuntimeLog, type RuntimeTransport, type SessionInput, type WorkspaceCache } from '../src/client.js'
import { controlSelector } from '../src/dom.js'
import { FormExecutor } from '../src/executor.js'
import { addButtonContentTarget, mokaCaptureAdapter, mokaControlAdapter } from '../src/platforms/moka/index.js'
import { planOffline } from '../src/planner.js'
import { RecruitmentRuntime } from '../src/runtime.js'

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (error: Error) => void
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no })
  return { promise, resolve, reject }
}

class FakeElement {
  readonly nodeType = 1
  readonly isConnected = true
  readonly parentElement = null
  readonly id = ''
  readonly labels: Element[] = []
  textContent = ''
  clicks = 0
  onClick = () => {}
  onEvent = (_type: string) => {}
  constructor(readonly ownerDocument: Document, readonly tagName = 'INPUT', readonly attributes: Record<string, string> = {}) {}
  getAttribute(name: string) { return this.attributes[name] ?? null }
  hasAttribute(name: string) { return name in this.attributes }
  closest(_selector: string): Element | null { return null }
  matches(selector: string) { return selector === 'input' && this.tagName === 'INPUT' }
  querySelectorAll(): Element[] { return [] }
  querySelector(): Element | null { return null }
  getRootNode() { return this.ownerDocument }
  focus() {}
  blur() {}
  click() { this.clicks++; this.onClick() }
  dispatchEvent(event: Event) { this.onEvent(event.type); return true }
}
class FakeInput extends FakeElement {
  readonly writes: string[] = []
  checked = false
  private current = 'prefilled'
  get value() { return this.current }
  set value(value: string) { this.current = value; this.writes.push(value) }
  click() { this.checked = !this.checked; super.click() }
}


function dom(ats = false) {
  const timers = new Map<number, ReturnType<typeof setTimeout>>()
  const intervals = new Map<number, ReturnType<typeof setInterval>>()
  const listeners = new Map<string, Set<EventListener>>()
  let sequence = 0
  const inputs: FakeInput[] = []
  const location = new URL('https://fixture.test/career/application')
  const document = {
    nodeType: 9, URL: location.href, title: 'Career application', defaultView: undefined as unknown as Window,
    querySelectorAll: (selector: string) => selector === '*' || selector === controlSelector || (ats && selector === mokaCaptureAdapter.controlSelector) ? inputs : [],
    querySelector: (selector: string) => ats && ['[data-nav-id^="block-"]', '[class*="apply-fields-"]', '[class*="ctrl-"]', '[class*="sd-Dropdown-"]'].includes(selector) ? inputs[0] : null,
    getElementById: () => null,
  } as unknown as Document
  const view = {
    location, HTMLInputElement: FakeInput, HTMLTextAreaElement: FakeInput, HTMLSelectElement: FakeInput, Event,
    getComputedStyle: () => ({ display: 'block', visibility: 'visible' }),
    setTimeout: (callback: () => void, delay: number) => {
      const id = ++sequence
      timers.set(id, setTimeout(() => { timers.delete(id); callback() }, delay))
      return id
    },
    clearTimeout: (id: number) => { clearTimeout(timers.get(id)); timers.delete(id) },
    setInterval: (callback: () => void, delay: number) => { const id = ++sequence; intervals.set(id, setInterval(callback, delay)); return id },
    clearInterval: (id: number) => { clearInterval(intervals.get(id)); intervals.delete(id) },
    addEventListener: (name: string, listener: EventListener) => { if (!listeners.has(name)) listeners.set(name, new Set()); listeners.get(name)!.add(listener) },
    removeEventListener: (name: string, listener: EventListener) => { listeners.get(name)?.delete(listener) },
  } as unknown as Window
  Object.defineProperty(document, 'defaultView', { value: view })
  for (const label of ['full name', 'phone', 'email']) inputs.push(new FakeInput(document, 'INPUT', { 'data-field-label': label, name: label }))
  const clean = () => {
    assert.equal(timers.size, 0, 'no execution wait may survive cancellation')
    assert.equal(intervals.size, 0, 'no detection interval may survive destroy')
    assert.equal([...listeners.values()].reduce((sum, set) => sum + set.size, 0), 0, 'no application lifecycle listeners may survive destroy')
  }
  return { document, inputs, timers, intervals, listeners, clean }
}

function action(fieldId: string, type: FillAction['type'] = 'set_text', value: string | string[] = 'confirmed'): FillAction {
  return { actionId: `action:${fieldId}`, fieldId, type, value, source: { type: 'rule' }, confidence: 1 }
}
function plan(actions: FillAction[]): FillPlan { return fillPlanSchema.parse({ status: 'values_ready', actions, manualFields: [], modelMode: 'rules' }) }
function fieldCapture(document: Document, element: FakeElement, controlType: FieldBinding['field']['controlType'] = 'text') {
  const capture = new PageCapture(document)
  const field = fieldSnapshotSchema.parse({ fieldId: 'first', label: 'full name', controlType })
  const binding: FieldBinding = { field, element: element as unknown as HTMLElement, members: [element as unknown as HTMLElement], options: new Map(), scope: document }
  capture.fields.set(field.fieldId, binding)
  capture.resolve = id => capture.fields.get(id)
  return { capture, binding }
}


class TransportStub implements RuntimeTransport {
  readonly calls: string[] = []
  readonly events: ClientEvent[] = []
  readonly logs: RuntimeLog[] = []
  readonly inputs: SessionInput[] = []
  readonly clientPlans: ClientPlan[] = []
  snapshot?: PageSnapshot
  workspace: WorkspaceCache = { resumes: [resume('old', 'Old Name')], activeResumeId: 'old', installId: 'test-install', connected: false, offline: true }
  load = async () => structuredClone(this.workspace)
  create = async () => 'test-session'
  onAnalyze = async () => {}
  onPlan = async () => {}
  onEvent = async (_event: ClientEvent) => {}
  async loadWorkspace() { this.calls.push('workspace'); return this.load() }
  async selectResume(id: string) { this.calls.push('select'); this.workspace.activeResumeId = id }
  async createSession(input: SessionInput) { this.calls.push('create'); this.inputs.push(input); return this.create() }
  async analyze(_sessionId: string, snapshot: PageSnapshot): Promise<PageModel> { this.calls.push('analyze'); this.snapshot = snapshot; await this.onAnalyze(); return pageModelSchema.parse({ status: 'page_analyzed', pageType: 'application_form', fields: [], sections: [], repeatableGroups: [] }) }
  async plan(): Promise<FillPlan> { this.calls.push('plan'); await this.onPlan(); return planOffline(this.snapshot!, this.workspace.resumes.find(item => item.id === this.workspace.activeResumeId)!.profile) }
  async clientPlan(_sessionId: string, input: ClientPlan) { this.calls.push('client-plan'); this.clientPlans.push(input) }
  async event(_sessionId: string, input: ClientEvent) { this.calls.push(input.event); this.events.push(input); await this.onEvent(input) }
  async popup(_sessionId: string, _fieldId: string, _value: string | string[], _options: PageOption[]) { return { optionId: null } }
  async saveLog(log: RuntimeLog) { this.logs.push(log) }
}
function resume(id: string, fullName: string, revision = 1): Resume {
  const profile = testProfile()
  profile.basic.fullName = fullName
  return { id, name: id, profile, revision, updatedAt: '2026-10-11T00:00:00.000Z' }
}

test('planned add cancellation during count wait stops all further adds and clears its timer', async () => {
  const fixture = dom()
  const capture = new PageCapture(fixture.document)
  const education = new FakeElement(fixture.document, 'BUTTON', { type: 'button', 'data-add-record': 'education' })
  const work = new FakeElement(fixture.document, 'BUTTON', { type: 'button', 'data-add-record': 'work' })
  capture.groups.set('education', { groupId: 'education', key: 'education', element: education as unknown as HTMLElement, records: [], button: education as unknown as HTMLElement })
  capture.groups.set('work', { groupId: 'work', key: 'work', element: work as unknown as HTMLElement, records: [], button: work as unknown as HTMLElement })
  capture.capture = () => ({ repeatableGroups: ['education', 'work'].map(key => ({ groupId: key, canonicalGroup: key, recordCount: 0, label: key, addButtonId: key })) } as PageSnapshot)
  const abort = new AbortController()
  const executing = new FormExecutor(capture).execute(plan(['education', 'work'].map(groupId => ({ ...action(`${groupId}_add`, 'add_record'), groupId, recordIndex: 0, afterRecordIndex: -1, waitFor: 'record_count' as const }))), undefined, abort.signal)
  assert.equal(education.clicks, 1)
  assert.equal(fixture.timers.size, 1)
  abort.abort()
  const results = await executing
  assert.equal(education.clicks, 1)
  assert.equal(work.clicks, 0)
  assert.equal(results.length, 1)
  assert.match(results[0].reason!, /operation_cancelled/)
  fixture.clean()
})

test('planned add checks cancellation after a successful count wait before the next add', async () => {
  const fixture = dom()
  const capture = new PageCapture(fixture.document)
  const button = new FakeElement(fixture.document, 'BUTTON', { type: 'button', 'data-add-record': 'education' })
  let count = 0
  button.onClick = () => { count++ }
  capture.groups.set('education', { groupId: 'education', key: 'education', element: button as unknown as HTMLElement, records: [], button: button as unknown as HTMLElement })
  capture.capture = () => ({ repeatableGroups: [{ groupId: 'education', canonicalGroup: 'education', recordCount: count, label: 'education', addButtonId: 'add' }] } as PageSnapshot)
  const profile = testProfile()
  profile.education.push({ ...profile.education[0] })
  const abort = new AbortController()
  const executing = new FormExecutor(capture).execute(plan([0, 1].map(index => ({ ...action('education_add', 'add_record'), actionId: `add:${index}`, groupId: 'education', recordIndex: index, afterRecordIndex: index - 1, waitFor: 'record_count' as const }))), undefined, abort.signal)
  abort.abort()
  await executing
  assert.equal(button.clicks, 1)
  fixture.clean()
})

test('planned add refreshes a stale group button before clicking', async () => {
  const fixture = dom()
  const capture = new PageCapture(fixture.document)
  const oldButton = new FakeElement(fixture.document, 'BUTTON', { type: 'button' })
  oldButton.textContent = '添加'
  const currentButton = new FakeElement(fixture.document, 'BUTTON', { type: 'button' })
  currentButton.textContent = '添加'
  let count = 1
  currentButton.onClick = () => { count++ }
  capture.groups.set('education', { groupId: 'education', key: 'education', element: currentButton as unknown as HTMLElement, records: [] as HTMLElement[], button: oldButton as unknown as HTMLElement })
  capture.capture = () => {
    capture.groups.set('education', { groupId: 'education', key: 'education', element: currentButton as unknown as HTMLElement, records: [new FakeElement(fixture.document) as unknown as HTMLElement], button: currentButton as unknown as HTMLElement })
    return { repeatableGroups: [{ groupId: 'education', canonicalGroup: 'education', recordCount: count, label: 'education', addButtonId: 'education_add' }] } as PageSnapshot
  }
  const results = await new FormExecutor(capture).executeAction(
    { ...action('education_add', 'add_record'), groupId: 'education', recordIndex: 1, afterRecordIndex: 0, waitFor: 'record_count' },
    undefined,
    new Set(['education:0']),
  )
  assert.equal(results.status, 'filled')
  assert.equal(oldButton.clicks, 0)
  assert.equal(currentButton.clicks, 1)
  fixture.clean()
})

test('Sugar Design add fallback targets the inner visible content', () => {
  const fixture = dom()
  const button = new FakeElement(fixture.document, 'BUTTON', { type: 'button' })
  const content = new FakeElement(fixture.document, 'SPAN')
  Object.defineProperty(button, 'querySelector', { value: (selector: string) => selector.includes('sd-Button-content') ? content : null })
  assert.equal(addButtonContentTarget(button as unknown as HTMLElement), content as unknown as HTMLElement)
  fixture.clean()
})

test('Sugar date parts execute from their owning dropdown instead of the inner label', () => {
  const owner = { className: 'sd-Dropdown-container-test' } as unknown as HTMLElement
  const label = {
    closest: (selector: string) => selector.includes('sd-Dropdown-container') ? owner : null,
  } as unknown as HTMLElement
  assert.equal(mokaControlAdapter.dateMemberOwner?.(label), owner)
})

test('execute cancellation after the first clear rolls back that field without writing the next', async () => {
  const fixture = dom()
  const capture = new PageCapture(fixture.document)
  const snapshot = capture.capture()
  const abort = new AbortController()
  fixture.inputs[0].onEvent = type => { if (type === 'input') abort.abort() }
  const results = await new FormExecutor(capture).execute(plan(snapshot.fields.map(field => action(field.fieldId))), undefined, abort.signal)
  assert.equal(results.length, 1)
  assert.equal(results[0].verified, false)
  assert.equal(results[0].reason, 'operation_cancelled:restored')
  assert.deepEqual(fixture.inputs[0].writes, ['', 'prefilled'])
  assert.equal(fixture.inputs.slice(1).every(input => input.writes.length === 0), true)
  fixture.clean()
})

test('execute cancellation during readback releases its wait and never advances the plan', async () => {
  const fixture = dom()
  const capture = new PageCapture(fixture.document)
  const snapshot = capture.capture()
  fixture.inputs[0].onEvent = type => { if (type === 'input' && fixture.inputs[0].value === 'confirmed') fixture.inputs[0].value = 'website_rejected' }
  const abort = new AbortController()
  const executing = new FormExecutor(capture).execute(plan(snapshot.fields.map(field => action(field.fieldId))), undefined, abort.signal)
  assert.equal(fixture.timers.size, 1)
  abort.abort()
  const results = await executing
  assert.equal(results.length, 1)
  assert.equal(results[0].reason, 'operation_cancelled:restored')
  assert.equal(fixture.inputs[0].value, 'prefilled')
  assert.equal(fixture.inputs.slice(1).every(input => input.writes.length === 0), true)
  fixture.clean()
})

test('execute rechecks cancellation after verification and before the following field', async () => {
  const fixture = dom()
  const capture = new PageCapture(fixture.document)
  const snapshot = capture.capture()
  const abort = new AbortController()
  const executing = new FormExecutor(capture).execute(plan(snapshot.fields.map(field => action(field.fieldId))), undefined, abort.signal)
  abort.abort()
  const results = await executing
  assert.equal(results[0].reason, 'operation_cancelled:restored')
  assert.equal(fixture.inputs.slice(1).every(input => input.writes.length === 0), true)
  fixture.clean()
})

test('cancelled date range restores only the changed member without starting its second write', async () => {
  const fixture = dom()
  const range = new FakeElement(fixture.document, 'DIV')
  const { capture, binding } = fieldCapture(fixture.document, range, 'date_range')
  binding.members = fixture.inputs.slice(0, 2) as unknown as HTMLElement[]
  const abort = new AbortController()
  fixture.inputs[0].onEvent = type => { if (type === 'input') abort.abort() }
  const results = await new FormExecutor(capture).execute(plan([action('first', 'set_date_range', ['2020-01', '2024-01']), action('next')]), undefined, abort.signal)
  assert.equal(results[0].reason, 'operation_cancelled:restored')
  assert.deepEqual(fixture.inputs[0].writes, ['', 'prefilled'])
  assert.equal(fixture.inputs[1].writes.length, 0)
  assert.equal(results.length, 1)
  fixture.clean()
})

test('checkbox-backed date range clicks the ongoing control and skips the end dropdowns', async () => {
  const fixture = dom()
  const range = new FakeElement(fixture.document, 'DIV')
  const { capture, binding } = fieldCapture(fixture.document, range, 'date_range')
  binding.members = Array.from({ length: 4 }, () => new FakeInput(fixture.document) as unknown as HTMLElement)
  const ongoing = new FakeInput(fixture.document, 'INPUT', { type: 'checkbox' })
  binding.ongoing = ongoing as unknown as HTMLInputElement
  capture.resolve = () => binding
  const selected: string[] = []
  const executor = new FormExecutor(capture) as unknown as {
    selectCustom: (_binding: FieldBinding, value: string | string[]) => Promise<string[]>
    writeDateRange: (binding: FieldBinding, start: string, end: string) => Promise<void>
  }
  executor.selectCustom = async (_binding, value) => { selected.push(Array.isArray(value) ? value.join('/') : value); return [] }
  await executor.writeDateRange(binding, '2023-07', '至今')
  assert.deepEqual(selected, ['2023', '07'])
  assert.equal(ongoing.checked, true)
  fixture.clean()
})

test('cancellation during popup settling releases its timer and skips all later cascade clicks', async () => {
  const fixture = dom()
  const combo = new FakeElement(fixture.document, 'BUTTON', { type: 'button', role: 'combobox' })
  const { capture, binding } = fieldCapture(fixture.document, combo, 'search_select')
  const option = new FakeElement(fixture.document, 'DIV', { role: 'option' })
  const clicked = deferred<void>()
  option.onClick = () => clicked.resolve()
  capture.popupOptions = () => { binding.options.set('option', option as unknown as HTMLElement); return [{ id: 'option', label: 'Observed', value: 'observed' }] }
  const abort = new AbortController()
  const executing = new FormExecutor(capture).execute(plan([action('first', 'select_option', ['Observed', 'Next']), action('next')]), undefined, abort.signal)
  await clicked.promise
  assert.equal(fixture.timers.size, 1)
  abort.abort()
  const results = await executing
  assert.equal(option.clicks, 1)
  assert.equal(combo.clicks, 1, 'rollback must not reopen a popup after cancellation')
  assert.equal(results.length, 1)
  assert.match(results[0].reason!, /operation_cancelled/)
  fixture.clean()
})

test('popup decisions returning after cancellation cannot click an option or the next field', async () => {
  const fixture = dom()
  const combo = new FakeElement(fixture.document, 'BUTTON', { type: 'button', role: 'combobox' })
  const { capture, binding } = fieldCapture(fixture.document, combo, 'search_select')
  const option = new FakeElement(fixture.document, 'DIV', { role: 'option' })
  capture.popupOptions = () => { binding.options.set('option', option as unknown as HTMLElement); return [{ id: 'option', label: 'Observed', value: 'observed' }] }
  const decision = deferred<{ optionId: string }>()
  const entered = deferred<void>()
  const abort = new AbortController()
  const executing = new FormExecutor(capture, async () => { entered.resolve(); return decision.promise }).execute(plan([action('first', 'select_option', 'Uncertain'), action('next')]), undefined, abort.signal)
  await entered.promise
  abort.abort()
  decision.resolve({ optionId: 'option' })
  const results = await executing
  assert.equal(option.clicks, 0)
  assert.equal(results.length, 1)
  assert.match(results[0].reason!, /operation_cancelled/)
  fixture.clean()
})

test('runtime destroy cancels executor writes, never starts another write, and is idempotent', async () => {
  const fixture = dom(true)
  const transport = new TransportStub()
  const runtime = new RecruitmentRuntime(fixture.document, transport)
  await runtime.init()
  let destroy: Promise<void> | undefined
  fixture.inputs[0].onEvent = type => { if (type === 'input') destroy ||= runtime.destroy() }
  const filling = runtime.startFill()
  await filling
  assert.ok(destroy)
  assert.equal(runtime.destroy(), destroy)
  await destroy
  assert.equal(runtime.getState().status, 'closed')
  assert.ok(runtime.getState().progress.completed < runtime.getState().progress.total)
  assert.equal(runtime.getState().summary.filled, 0)
  assert.equal(fixture.inputs.slice(1).every(input => input.writes.length === 0), true)
  await runtime.init()
  await runtime.startFill()
  fixture.clean()
})

test('runtime destroy during refresh prevents session creation and all writes', async () => {
  const fixture = dom()
  const transport = new TransportStub()
  const runtime = new RecruitmentRuntime(fixture.document, transport)
  await runtime.init()
  const load = deferred<WorkspaceCache>()
  transport.load = () => load.promise
  const filling = runtime.startFill()
  await runtime.destroy()
  load.resolve({ ...transport.workspace, connected: true })
  await filling
  assert.equal(transport.inputs.length, 0)
  assert.equal(fixture.inputs.every(input => input.writes.length === 0), true)
  assert.equal(runtime.getState().status, 'closed')
  fixture.clean()
})

test('runtime explicitly closes a server session that arrives after destroy', async () => {
  const fixture = dom(true)
  const transport = new TransportStub()
  transport.workspace.connected = true
  const create = deferred<string>()
  const entered = deferred<void>()
  transport.create = () => { entered.resolve(); return create.promise }
  const runtime = new RecruitmentRuntime(fixture.document, transport)
  await runtime.init()
  const filling = runtime.startFill()
  await entered.promise
  await runtime.destroy()
  create.resolve('late-session')
  await filling
  assert.deepEqual(transport.events.map(event => event.event), ['closed'])
  assert.equal(transport.calls.includes('analyze'), false)
  assert.equal(fixture.inputs.every(input => input.writes.length === 0), true)
  fixture.clean()
})

for (const phase of ['analyze', 'plan', 'started'] as const) {
  test(`runtime destroy during ${phase} stops the session without any writes or result sync`, async () => {
    const fixture = dom(true)
    const transport = new TransportStub()
    transport.workspace.connected = true
    const pending = deferred<void>()
    const entered = deferred<void>()
    const wait = () => { entered.resolve(); return pending.promise }
    if (phase === 'analyze') transport.onAnalyze = wait
    else if (phase === 'plan') transport.onPlan = wait
    else transport.onEvent = event => event.event === 'started' ? wait() : Promise.resolve()
    const runtime = new RecruitmentRuntime(fixture.document, transport)
    await runtime.init()
    const filling = runtime.startFill()
    await entered.promise
    await runtime.destroy()
    fixture.clean()
    pending.resolve()
    await filling
    assert.equal(transport.events.filter(event => event.event === 'closed').length, 1)
    assert.equal(transport.events.some(event => event.event === 'filled'), false)
    if (phase === 'analyze') assert.equal(transport.calls.includes('plan'), false)
    assert.equal(fixture.inputs.every(input => input.writes.length === 0), true)
    assert.equal(runtime.getState().status, 'closed')
    fixture.clean()
  })
}

test('runtime analyzes before record preparation and cancellation stops before a second add', async () => {
  const fixture = dom(true)
  const transport = new TransportStub()
  transport.workspace.connected = true
  const runtime = new RecruitmentRuntime(fixture.document, transport)
  await runtime.init()
  const capture = runtime.captureEngine
  const originalCapture = capture.capture.bind(capture)
  const added = deferred<void>()
  const button = new FakeElement(fixture.document, 'BUTTON', { type: 'button', 'data-add-record': 'education' })
  button.onClick = () => added.resolve()
  capture.capture = () => {
    const snapshot = originalCapture()
    snapshot.fields = []
    snapshot.repeatableGroups = [{ groupId: 'education', sectionId: 'education', canonicalGroup: 'education', recordCount: 0, label: 'education', addButtonId: 'education_add' }]
    capture.groups.set('education', { groupId: 'education', key: 'education', element: button as unknown as HTMLElement, records: [], button: button as unknown as HTMLElement })
    return snapshot
  }
  const filling = runtime.startFill()
  await added.promise
  assert.equal(fixture.timers.size, 1)
  await runtime.destroy()
  await filling
  assert.equal(button.clicks, 1)
  assert.equal(transport.inputs.length, 1)
  assert.deepEqual(transport.calls.filter(call => ['analyze', 'plan', 'started'].includes(call)), ['analyze', 'plan', 'started'])
  assert.equal(runtime.getState().results.length, 1)
  assert.match(runtime.getState().results[0].reason!, /operation_cancelled/)
  assert.equal(fixture.inputs.every(input => input.writes.length === 0), true)
  fixture.clean()
})

test('runtime destroy during field readback preserves partial progress and never sends filled', async () => {
  const fixture = dom(true)
  const transport = new TransportStub()
  transport.workspace.connected = true
  const waiting = deferred<void>()
  fixture.inputs[0].onEvent = type => {
    if (type === 'input' && fixture.inputs[0].value === 'Old Name') { fixture.inputs[0].value = 'website_rejected'; waiting.resolve() }
  }
  const runtime = new RecruitmentRuntime(fixture.document, transport)
  await runtime.init()
  const filling = runtime.startFill()
  await waiting.promise
  await runtime.destroy()
  await filling
  assert.equal(fixture.inputs[0].value, 'prefilled')
  assert.equal(fixture.inputs.slice(1).every(input => input.writes.length === 0), true)
  assert.deepEqual(transport.events.map(event => event.event), ['started', 'closed'])
  const state = runtime.getState()
  assert.equal(state.status, 'closed')
  assert.equal(state.progress.completed, 1)
  assert.equal(state.progress.total, 3)
  assert.equal(state.summary.filled, 0)
  assert.equal(state.results[0].reason, 'operation_cancelled:restored')
  fixture.clean()
})

test('runtime close during filled acknowledgement does not alter the closed result', async () => {
  const fixture = dom(true)
  const transport = new TransportStub()
  transport.workspace.connected = true
  const acknowledgement = deferred<void>()
  const entered = deferred<void>()
  transport.onEvent = event => { if (event.event === 'filled') { entered.resolve(); return acknowledgement.promise }; return Promise.resolve() }
  const runtime = new RecruitmentRuntime(fixture.document, transport)
  await runtime.init()
  const filling = runtime.startFill()
  await entered.promise
  await runtime.destroy()
  acknowledgement.resolve()
  await filling
  assert.deepEqual(transport.events.map(event => event.event), ['started', 'filled', 'closed'])
  assert.equal(runtime.getState().status, 'closed')
  fixture.clean()
})

test('startFill refreshes the formal active resume and revision before selecting confirmed values', async () => {
  const fixture = dom(true)
  const transport = new TransportStub()
  const runtime = new RecruitmentRuntime(fixture.document, transport)
  await runtime.init()
  transport.workspace = { ...transport.workspace, resumes: [resume('fresh', 'Fresh Name', 2)], activeResumeId: 'fresh' }
  const state = await runtime.startFill()
  assert.equal(state.activeResumeId, 'fresh')
  assert.equal(state.resumes[0].revision, 2)
  assert.equal(fixture.inputs[0].value, 'Fresh Name')
  assert.equal(transport.calls.filter(call => call === 'workspace').length, 2)
  assert.equal(state.status, 'closed')
  await runtime.destroy()
  fixture.clean()
})

test('startFill preserves an explicit floating selection but fills the fresh revision of that ID', async () => {
  const fixture = dom(true)
  const transport = new TransportStub()
  const runtime = new RecruitmentRuntime(fixture.document, transport)
  await runtime.init()
  await runtime.configure({ resumeId: 'old' })
  transport.workspace = { ...transport.workspace, resumes: [resume('old', 'Updated Local Choice', 2), resume('server-active', 'Other Name')], activeResumeId: 'server-active' }
  const state = await runtime.startFill()
  assert.equal(state.activeResumeId, 'old')
  assert.equal(state.resumes.find(item => item.id === 'old')?.revision, 2)
  assert.equal(fixture.inputs[0].value, 'Updated Local Choice')
  await runtime.destroy()
  fixture.clean()
})

test('startFill drops a removed explicit choice and uses the refreshed formal active ID', async () => {
  const fixture = dom(true)
  const transport = new TransportStub()
  const runtime = new RecruitmentRuntime(fixture.document, transport)
  await runtime.init()
  await runtime.configure({ resumeId: 'old' })
  transport.workspace = { ...transport.workspace, resumes: [resume('server-active', 'Formal Choice')], activeResumeId: 'server-active' }
  const state = await runtime.startFill()
  assert.equal(state.activeResumeId, 'server-active')
  assert.equal(fixture.inputs[0].value, 'Formal Choice')
  await runtime.destroy()
  fixture.clean()
})

test('Dayee session tracking registers metadata and starts without writable plan values', async () => {
  const fixture = dom()
  const transport = new TransportStub()
  transport.workspace = { ...transport.workspace, connected: true, offline: false }
  const runtime = new RecruitmentRuntime(fixture.document, transport)
  await runtime.init()
  const snapshot = new PageCapture(fixture.document).capture()
  const localPlan = plan([action(snapshot.fields[0].fieldId, 'set_text', 'Private answer')])
  const tracker = runtime as unknown as { syncDayeeSession(snapshot: PageSnapshot, plan: FillPlan): Promise<boolean> }
  assert.equal(await tracker.syncDayeeSession(snapshot, localPlan), true)
  assert.equal(runtime.getState().sessionId, 'test-session')
  assert.deepEqual(transport.calls, ['workspace', 'create', 'analyze', 'client-plan', 'started'])
  assert.equal(transport.inputs[0].extensionVersion, VERSION)
  assert.equal(transport.clientPlans[0].runtimeVersion, VERSION)
  assert.equal(transport.clientPlans[0].platform, 'dayee')
  assert.equal(transport.clientPlans[0].parser, 'dayee-antd-v1')
  assert.equal(JSON.stringify(transport.clientPlans[0]).includes('Private answer'), false)
  await runtime.destroy()
  fixture.clean()
})

test('refresh failure keeps confirmed values usable offline', async () => {
  const fixture = dom(true)
  const transport = new TransportStub()
  const runtime = new RecruitmentRuntime(fixture.document, transport)
  await runtime.init()
  transport.load = async () => { throw new Error('offline') }
  const state = await runtime.startFill()
  assert.equal(state.status, 'closed')
  assert.equal(state.connected, false)
  assert.equal(state.offline, true)
  assert.equal(fixture.inputs[0].value, 'Old Name')
  await runtime.destroy()
  const log = transport.logs.at(-1)
  assert.equal(log?.extensionVersion, VERSION)
  assert.equal(log?.runtimeVersion, VERSION)
  assert.equal(log?.platform, 'moka')
  assert.equal(log?.parser, 'moka-sugar-v1')
  fixture.clean()
})

test('a legacy global cannot bypass the shared planner on a page with insufficient field evidence', async () => {
  const fixture = dom()
  fixture.inputs.splice(1)
  const transport = new TransportStub()
  let legacyWrites = 0
  Object.assign(fixture.document.defaultView!, { JobfillFormEngine: { detect: () => ({ fillable: true }), fill: async () => { legacyWrites++; return { ok: true } } } })
  const runtime = new RecruitmentRuntime(fixture.document, transport)
  await runtime.init()
  const state = await runtime.startFill()
  assert.equal(state.eligible, false)
  assert.equal(legacyWrites, 0)
  assert.equal(transport.inputs.length, 0)
  assert.equal(fixture.inputs[0].writes.length, 0)
  await runtime.destroy()
  fixture.clean()
})
