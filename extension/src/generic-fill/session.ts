/** Drives preview, the guarded native write pass and final readback on the current page. */
import type { ClientPlan, FieldResult, FillAction, PageSnapshot, Profile } from '@recruitment/contracts'
import { isPlaceholderOption } from '@recruitment/profile'
import { ownerWindow } from '../dom'
import { actionAllowed } from '../safety'
import { GenericCapture, genericStructure, type GenericBinding } from './capture'
import { buildGenericPlan } from './plan'

export type GenericPreviewRow = Pick<FieldResult, 'fieldId' | 'label' | 'reason'> & { status: 'ready' | 'manual' }

function sameAction(expected: FillAction, actual: FillAction | undefined) {
  return actual && expected.type === actual.type && expected.value === actual.value && expected.source.path === actual.source.path
    && JSON.stringify(expected.source.recordIds) === JSON.stringify(actual.source.recordIds)
}

/** Resolves the option element a value targets, refusing placeholders and duplicate values. */
function optionElement(binding: GenericBinding, value: string) {
  const matches = binding.field.options.filter(option => (binding.field.controlType === 'select' ? option.value === value : option.label === value))
  if (matches.length !== 1 || isPlaceholderOption(matches[0])) return null
  return matches[0]
}

/** A native select must still expose exactly one enabled option for the planned value. */
function verifyOption(binding: GenericBinding, value: string) {
  if (binding.element.tagName === 'SELECT') {
    const options = Array.from((binding.element as HTMLSelectElement).options).filter(option => option.value === value)
    if (options.length !== 1) return false
    const [option] = options
    if (option.matches(':disabled,[hidden],[aria-hidden="true"]') || option.closest('optgroup[disabled],optgroup[hidden]')) return false
    // The first option with an empty value and placeholder wording is never a real answer.
    return !isPlaceholderOption({ id: '', label: option.label, value: option.value })
  }
  // Choice groups must still resolve the planned label to one non-placeholder member.
  if (binding.field.controlType === 'radio' || binding.field.controlType === 'checkbox') return optionElement(binding, value) !== null
  return true
}

/** Reads one choice group back as the label of its selected member. */
function readChoice(binding: GenericBinding): string {
  return [...binding.choices].filter(([, member]) => member.checked).map(([id]) => id).join(' / ')
}

/** Reads back the value the session actually wrote, for both scalar and choice controls. */
function readValue(binding: GenericBinding): string {
  return binding.field.controlType === 'radio' || binding.field.controlType === 'checkbox' ? readChoice(binding) : binding.element.value
}

/** Checks a choice group still exposes exactly one selected member carrying the planned label. */
function choiceMatches(binding: GenericBinding, value: string): boolean {
  const wanted = optionElement(binding, value)
  return !!wanted && readChoice(binding) === wanted.id
}

function pause(node: HTMLFormElement, signal?: AbortSignal) {
  if (signal?.aborted) return Promise.resolve()
  const view = ownerWindow(node)
  return new Promise<void>(resolve => {
    const done = () => { view.clearTimeout(timer); signal?.removeEventListener('abort', done); resolve() }
    const timer = view.setTimeout(done, 120)
    signal?.addEventListener('abort', done, { once: true })
  })
}

function bindingSignature(binding: GenericBinding, value: string) {
  return JSON.stringify([binding.evidence.section, binding.field.recordIndex, binding.evidence.labels, binding.field.controlType,
    binding.field.name, binding.element.getAttribute('type'),
    binding.field.options.filter(option => option.value === value || option.label === value).map(option => option.label)])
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

/** Selects one radio or checkbox member, preserving the other members of the group. */
function writeChoice(binding: GenericBinding, value: string, stillOwned: () => boolean, click: (member: HTMLInputElement) => void) {
  const wanted = optionElement(binding, value)
  const member = wanted && binding.choices.get(wanted.id)
  if (!member) throw new Error('option_not_found')
  if (!stillOwned() || readChoice(binding)) throw new Error('scope_changed')
  click(member)
}

function restoreEmptyChoice(binding: GenericBinding, value: string, stillOwned: () => boolean) {
  const wanted = optionElement(binding, value)
  const member = wanted && binding.choices.get(wanted.id)
  if (!member || readChoice(binding) !== wanted.id || !stillOwned()) throw new Error('scope_changed')
  const view = ownerWindow(member)
  const setter = Object.getOwnPropertyDescriptor(view.HTMLInputElement.prototype, 'checked')?.set
  if (!setter) throw new Error('native_setter_unavailable')
  setter.call(member, false)
  member.dispatchEvent(new view.Event('input', { bubbles: true, composed: true }))
  if (stillOwned()) member.dispatchEvent(new view.Event('change', { bubbles: true, composed: true }))
}

/** Runs one user-approved plan; never retargets an action to a replacement node. */
export class GenericFillSession {
  private readonly capture: GenericCapture
  private readonly profile: Profile
  private readonly initialUrl: string
  private actions: FillAction[] = []
  private snapshot?: PageSnapshot
  private signatures = new Map<string, string>()
  private records = new Map<string, HTMLElement>()
  private choices = new Map<string, GenericBinding['choices']>()
  private rows: GenericPreviewRow[] = []
  private readonly touched = new WeakSet<EventTarget>()
  private clickedChoice?: HTMLInputElement
  private state: 'idle' | 'previewed' | 'running' | 'closed' = 'idle'
  private readonly trackInput = (event: Event) => {
    // Chromium marks the input/change from HTMLElement.click() as trusted even for a scripted click.
    if (event.target === this.clickedChoice && (event.type === 'input' || event.type === 'change')) return
    if (event.isTrusted && event.target) this.touched.add(event.target)
  }

  private readonly clickChoice = (member: HTMLInputElement) => {
    this.clickedChoice = member
    try { member.click() } finally { this.clickedChoice = undefined }
  }
  /** Every gesture that means the user is operating this form, not just committed edits. */
  private static readonly takeoverEvents = ['pointerdown', 'keydown', 'input', 'change', 'paste', 'focusin'] as const

  constructor(readonly forms: readonly HTMLFormElement[], confirmedProfile: Profile) {
    this.capture = new GenericCapture(forms)
    this.profile = structuredClone(confirmedProfile)
    this.initialUrl = forms[0]?.ownerDocument.URL || ''
  }

  private validScope() { return this.forms.length > 0 && this.forms.every(form => form.isConnected && form.ownerDocument.URL === this.initialUrl) }

  /** Returns labels and reasons only; preparing a plan does not mutate the form. */
  preview(): GenericPreviewRow[] {
    if (this.state !== 'idle' || !this.validScope()) return []
    const scan = this.capture.scan()
    this.snapshot = scan.snapshot
    const { plan } = buildGenericPlan(scan.snapshot, scan.evidence, this.profile)
    this.actions = scan.truncated ? [] : plan.actions
    for (const action of this.actions) {
      const binding = scan.bindings.get(action.fieldId)
      if (binding && typeof action.value === 'string') {
        this.signatures.set(action.fieldId, bindingSignature(binding, action.value))
        this.records.set(action.fieldId, binding.record)
        this.choices.set(action.fieldId, binding.choices)
      }
    }
    const ready = new Set(this.actions.map(action => action.fieldId))
    const reasons = new Map(plan.manualFields.map(field => [field.fieldId, field.reason]))
    this.rows = scan.snapshot.fields.map(field => ({
      fieldId: field.fieldId, label: field.label || '未识别字段', status: ready.has(field.fieldId) ? 'ready' : 'manual',
      reason: scan.truncated ? 'scan_limit' : reasons.get(field.fieldId),
    }))
    for (const form of this.forms) for (const type of GenericFillSession.takeoverEvents) form.addEventListener(type, this.trackInput, true)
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
    this.records.clear()
    this.choices.clear()
    this.rows = []
    for (const form of this.forms) for (const type of GenericFillSession.takeoverEvents) form.removeEventListener(type, this.trackInput, true)
  }

  /** Executes the preview exactly once and renders later drift as a failure, not success. */
  async execute(signal?: AbortSignal, canWrite = () => true): Promise<FieldResult[]> {
    if (this.state !== 'previewed') return []
    this.state = 'running'
    const results: FieldResult[] = []
    const verified = new Map<string, { element: GenericBinding['element']; value: string }>()
    const matchesValue = (binding: GenericBinding, value: string) => binding.field.controlType === 'radio' || binding.field.controlType === 'checkbox'
      ? choiceMatches(binding, value) : binding.element.value === value
    const sameBinding = (id: string, binding: GenericBinding, value: string) => {
      const choices = this.choices.get(id)
      return this.records.get(id) === binding.record && this.signatures.get(id) === bindingSignature(binding, value)
        && choices?.size === binding.choices.size && [...binding.choices].every(([key, member]) => choices.get(key) === member)
    }
    const touched = (binding: GenericBinding) => this.touched.has(binding.element) || [...binding.choices.values()].some(member => this.touched.has(member))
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
        if (touched(binding) || binding.evidence.hasValue) { result('manual', 'existing_value_preserved'); continue }
        // Prior writes count as belonging to this run only while their identity and value still verify.
        const ownFields = new Set<string>()
        for (const [id, expected] of verified) {
          const current = scan.bindings.get(id)
          if (current?.element === expected.element && !touched(current) && sameBinding(id, current, expected.value) && matchesValue(current, expected.value)) ownFields.add(id)
        }
        for (const [id, candidate] of scan.bindings) {
          if (candidate.evidence.group && touched(candidate)) scan.evidence.set(id, { ...candidate.evidence, hasValue: true })
        }
        const { plan } = buildGenericPlan(scan.snapshot, scan.evidence, this.profile, ownFields)
        const fresh = plan.actions.find(candidate => candidate.fieldId === action.fieldId)
        const { element } = binding
        const value = action.value
        if (typeof value !== 'string' || !sameAction(action, fresh) || !actionAllowed(action, binding.field) || !verifyOption(binding, value) || !sameBinding(action.fieldId, binding, value)) {
          if (binding.evidence.group && !fresh && plan.manualFields.some(item => item.fieldId === action.fieldId && item.reason === 'existing_record_preserved')) {
            result('manual', 'existing_record_preserved'); continue
          }
          blockedReason = 'generic_plan_changed'
          result('failed', blockedReason)
          continue
        }
        const before = readValue(binding)
        const isChoice = binding.field.controlType === 'radio' || binding.field.controlType === 'checkbox'
        const liveBinding = () => this.validScope() && !touched(binding) ? this.capture.scan().bindings.get(action.fieldId) : undefined
        const stillOwned = () => {
          const live = liveBinding()
          return live?.element === element && actionAllowed(action, live.field) && sameBinding(action.fieldId, live, value)
        }
        /** A choice group verifies by its selected label; a scalar verifies by its exact value. */
        const matches = (candidate: GenericBinding) => isChoice ? choiceMatches(candidate, value) : candidate.element.value === value
        try {
          if (isChoice) writeChoice(binding, value, () => !signal?.aborted && stillOwned() && routeStillOwnsForm(), this.clickChoice)
          else writeNative(element, value, () => !signal?.aborted && stillOwned() && routeStillOwnsForm())
          await pause(this.forms[0], signal)
          const latest = this.validScope() ? this.capture.scan().bindings.get(action.fieldId) : undefined
          if (!signal?.aborted && latest?.element === element && actionAllowed(action, latest.field) && !touched(latest) && matches(latest) && element.validity.valid && verifyOption(latest, value) && sameBinding(action.fieldId, latest, value) && routeStillOwnsForm()) {
            verified.set(action.fieldId, { element, value })
            result('filled', 'verified', true)
            continue
          }
        } catch { /* Recover only the original node, if it still belongs to this run. */ }
        if (touched(binding)) { result('manual', 'existing_value_preserved'); continue }
        let restored = false
        try {
          if (!scopeLost && stillOwned() && readValue(binding) !== before) {
            if (isChoice) restoreEmptyChoice(binding, value, stillOwned)
            else writeNative(element, before, stillOwned)
            await pause(this.forms[0], signal)
          }
          restored = stillOwned() && readValue(binding) === before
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
        const isChoice = current?.field.controlType === 'radio' || current?.field.controlType === 'checkbox'
        const stillMatches = current && expected && (isChoice ? choiceMatches(current, expected.value) : current.element.value === expected.value)
        if (expected && (!current || !action || current.element !== expected.element || touched(current) || !actionAllowed(action, current.field) || !stillMatches || !current.element.validity.valid || !verifyOption(current, expected.value) || !sameBinding(row.fieldId, current, expected.value))) {
          return { ...item, status: 'failed', reason: 'readback_changed_after_write', verified: false }
        }
        return item
      })
    } finally { this.close() }
  }
}
