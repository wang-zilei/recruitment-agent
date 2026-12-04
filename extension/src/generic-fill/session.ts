/** Drives preview, the guarded native write pass and final readback on the current page. */
import type { ClientPlan, FieldResult, FillAction, PageSnapshot, Profile } from '@recruitment/contracts'
import { ownerWindow } from '../dom'
import { actionAllowed } from '../safety'
import { GenericCapture, genericStructure, type GenericBinding } from './capture'
import { buildGenericPlan } from './plan'

export type GenericPreviewRow = Pick<FieldResult, 'fieldId' | 'label' | 'reason'> & { status: 'ready' | 'manual' }

function sameAction(expected: FillAction, actual: FillAction | undefined) {
  return actual && expected.type === actual.type && expected.value === actual.value && expected.source.path === actual.source.path
}

function verifyOption(binding: GenericBinding, value: string) {
  if (binding.element.tagName !== 'SELECT') return true
  const options = Array.from((binding.element as HTMLSelectElement).options).filter(option => option.value === value)
  return options.length === 1 && !options[0].matches(':disabled,[hidden],[aria-hidden="true"]') && !options[0].closest('optgroup[disabled],optgroup[hidden]')
}

function pause(form: HTMLFormElement, signal?: AbortSignal) {
  if (signal?.aborted) return Promise.resolve()
  const view = ownerWindow(form)
  return new Promise<void>(resolve => {
    const done = () => { view.clearTimeout(timer); signal?.removeEventListener('abort', done); resolve() }
    const timer = view.setTimeout(done, 120)
    signal?.addEventListener('abort', done, { once: true })
  })
}

function bindingSignature(binding: GenericBinding, value: string) {
  return JSON.stringify([binding.evidence.section, binding.evidence.labels, binding.field.controlType,
    binding.field.name, binding.element.getAttribute('type'),
    binding.field.options.filter(option => option.value === value).map(option => option.label)])
}

function writeNative(element: GenericBinding['element'], value: string, stillOwned: () => boolean) {
  const view = ownerWindow(element)
  const prototype = element.tagName === 'SELECT' ? view.HTMLSelectElement.prototype : element.tagName === 'TEXTAREA' ? view.HTMLTextAreaElement.prototype : view.HTMLInputElement.prototype
  const setter = Object.getOwnPropertyDescriptor(prototype, 'value')?.set
  if (!setter) throw new Error('native_setter_unavailable')
  setter.call(element, value)
  element.dispatchEvent(new view.Event('input', { bubbles: true, composed: true }))
  if (stillOwned()) element.dispatchEvent(new view.Event('change', { bubbles: true, composed: true }))
}

/** Runs one user-approved plan; never retargets an action to a replacement node. */
export class GenericFillSession {
  private readonly capture: GenericCapture
  private readonly profile: Profile
  private readonly initialUrl: string
  private actions: FillAction[] = []
  private snapshot?: PageSnapshot
  private signatures = new Map<string, string>()
  private rows: GenericPreviewRow[] = []
  private readonly touched = new WeakSet<EventTarget>()
  private state: 'idle' | 'previewed' | 'running' | 'closed' = 'idle'
  private readonly trackInput = (event: Event) => { if (event.isTrusted && event.target) this.touched.add(event.target) }

  constructor(readonly form: HTMLFormElement, confirmedProfile: Profile) {
    this.capture = new GenericCapture(form)
    this.profile = structuredClone(confirmedProfile)
    this.initialUrl = form.ownerDocument.URL
  }

  private validScope() { return this.form.isConnected && this.form.ownerDocument.URL === this.initialUrl }

  /** Returns labels and reasons only; preparing a plan does not mutate the form. */
  preview(): GenericPreviewRow[] {
    if (this.state !== 'idle' || !this.validScope()) return []
    const scan = this.capture.scan()
    this.snapshot = scan.snapshot
    const { plan } = buildGenericPlan(scan.snapshot, scan.evidence, this.profile)
    this.actions = scan.truncated ? [] : plan.actions
    for (const action of this.actions) {
      const binding = scan.bindings.get(action.fieldId)
      if (binding && typeof action.value === 'string') this.signatures.set(action.fieldId, bindingSignature(binding, action.value))
    }
    const ready = new Set(this.actions.map(action => action.fieldId))
    const reasons = new Map(plan.manualFields.map(field => [field.fieldId, field.reason]))
    this.rows = scan.snapshot.fields.map(field => ({
      fieldId: field.fieldId, label: field.label || '未识别字段', status: ready.has(field.fieldId) ? 'ready' : 'manual',
      reason: scan.truncated ? 'scan_limit' : reasons.get(field.fieldId),
    }))
    this.form.addEventListener('input', this.trackInput, true)
    this.form.addEventListener('change', this.trackInput, true)
    this.state = 'previewed'
    return structuredClone(this.rows)
  }

  /** Exposes only structure and action identities for the existing task ledger. */
  registration(): { snapshot: PageSnapshot; actions: ClientPlan['actions']; manualFieldIds: string[] } | undefined {
    if (this.state !== 'previewed' || !this.snapshot) return
    return {
      snapshot: genericStructure(this.snapshot),
      actions: this.actions.map(({ actionId, fieldId, type }) => ({ actionId, fieldId, type })),
      manualFieldIds: this.rows.filter(row => row.status === 'manual').map(row => row.fieldId),
    }
  }

  /** Drops an unused preview, including its write authorization and input listeners. */
  dispose() {
    if (this.state === 'running') return
    this.close()
  }

  private close() {
    this.state = 'closed'
    this.snapshot = undefined
    this.actions = []
    this.signatures.clear()
    this.rows = []
    this.form.removeEventListener('input', this.trackInput, true)
    this.form.removeEventListener('change', this.trackInput, true)
  }

  /** Executes the preview exactly once and renders later drift as a failure, not success. */
  async execute(signal?: AbortSignal, canWrite = () => true): Promise<FieldResult[]> {
    if (this.state !== 'previewed') return []
    this.state = 'running'
    const results: FieldResult[] = []
    const verified = new Map<string, { element: GenericBinding['element']; value: string }>()
    let blockedReason: string | undefined
    let scopeLost = false
    const routeStillOwnsForm = () => {
      scopeLost ||= !this.validScope() || !canWrite()
      return !scopeLost
    }
    try {
      for (const action of this.actions) {
        const row = this.rows.find(item => item.fieldId === action.fieldId)
        const result = (status: FieldResult['status'], reason: string, passed = false) => {
          results.push({ actionId: action.actionId, fieldId: action.fieldId, label: row?.label, status, reason, verified: passed })
        }
        if (signal?.aborted || blockedReason || !routeStillOwnsForm()) {
          result('skipped', signal?.aborted ? 'operation_cancelled' : blockedReason || 'scope_changed'); continue
        }
        const scan = this.capture.scan()
        const binding = scan.bindings.get(action.fieldId)
        if (!binding || scan.truncated) {
          blockedReason = 'generic_binding_changed'
          result('failed', blockedReason)
          continue
        }
        if (this.touched.has(binding.element) || binding.evidence.hasValue) { result('manual', 'existing_value_preserved'); continue }
        const { plan } = buildGenericPlan(scan.snapshot, scan.evidence, this.profile)
        const fresh = plan.actions.find(candidate => candidate.fieldId === action.fieldId)
        const { element } = binding
        const value = action.value
        const signature = this.signatures.get(action.fieldId)
        if (typeof value !== 'string' || !sameAction(action, fresh) || !actionAllowed(action, binding.field) || !verifyOption(binding, value) || signature !== bindingSignature(binding, value)) {
          blockedReason = 'generic_plan_changed'
          result('failed', blockedReason)
          continue
        }
        const before = element.value
        const liveBinding = () => this.validScope() && !this.touched.has(element) ? this.capture.scan().bindings.get(action.fieldId) : undefined
        const stillOwned = () => {
          const live = liveBinding()
          return live?.element === element && actionAllowed(action, live.field) && signature === bindingSignature(live, value)
        }
        try {
          writeNative(element, value, () => !signal?.aborted && stillOwned() && routeStillOwnsForm())
          await pause(this.form, signal)
          const latest = this.validScope() ? this.capture.scan().bindings.get(action.fieldId) : undefined
          if (!signal?.aborted && latest?.element === element && actionAllowed(action, latest.field) && !this.touched.has(element) && element.value === value && element.validity.valid && verifyOption(latest, value) && signature === bindingSignature(latest, value) && routeStillOwnsForm()) {
            verified.set(action.fieldId, { element, value })
            result('filled', 'verified', true)
            continue
          }
        } catch { /* Recover only the original node, if it still belongs to this run. */ }
        if (this.touched.has(element)) { result('manual', 'existing_value_preserved'); continue }
        let restored = false
        try {
          if (!scopeLost && stillOwned() && element.value !== before) {
            writeNative(element, before, stillOwned)
            await pause(this.form, signal)
          }
          restored = stillOwned() && element.value === before
        } catch { /* Fail closed when the original value can no longer be verified. */ }
        if (!restored) blockedReason = 'generic_rollback_unverified'
        result('failed', `${signal?.aborted ? 'operation_cancelled' : 'readback_mismatch'}:${restored ? 'restored' : 'rollback_unverified'}`)
      }
      const final = this.validScope() ? this.capture.scan() : undefined
      const actionByField = new Map(this.actions.map(action => [action.fieldId, action]))
      const completed = new Map(results.map(result => [result.fieldId, result]))
      return this.rows.map(row => {
        const item = completed.get(row.fieldId)
        if (!item) return { actionId: `manual:${row.fieldId}`, fieldId: row.fieldId, label: row.label, status: 'manual', reason: row.reason, verified: false }
        const expected = verified.get(row.fieldId)
        const current = final?.bindings.get(row.fieldId)
        const action = actionByField.get(row.fieldId)
        if (expected && (!current || !action || current.element !== expected.element || this.touched.has(current.element) || !actionAllowed(action, current.field) || current.element.value !== expected.value || !current.element.validity.valid || !verifyOption(current, expected.value) || this.signatures.get(row.fieldId) !== bindingSignature(current, expected.value))) {
          return { ...item, status: 'failed', reason: 'readback_changed_after_write', verified: false }
        }
        return item
      })
    } finally { this.close() }
  }
}
