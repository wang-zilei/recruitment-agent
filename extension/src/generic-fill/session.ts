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
  const { element, field } = binding
  if (field.controlType !== 'radio' && field.controlType !== 'checkbox') return element.value
  const name = element.getAttribute('name')
  const scope = (element.closest('fieldset,[role="radiogroup"],[role="group"]') as HTMLElement | null) || element.ownerDocument
  const members = Array.from(scope.querySelectorAll<HTMLElement>(field.controlType === 'radio' ? 'input[type="radio"],[role="radio"]' : 'input[type="checkbox"],[role="checkbox"]'))
    .filter(member => (name ? member.getAttribute('name') === name : member === element))
  return members.filter(member => member.tagName === 'INPUT' ? (member as HTMLInputElement).checked : member.getAttribute('aria-checked') === 'true')
    .map(member => (member.getAttribute('value') || '').slice(0, 300) || (member as HTMLElement).textContent?.trim().slice(0, 300) || '')
    .filter(Boolean).join(' / ')
}

/** Reads back the value the session actually wrote, for both scalar and choice controls. */
function readValue(binding: GenericBinding): string {
  return binding.field.controlType === 'radio' || binding.field.controlType === 'checkbox' ? readChoice(binding) : binding.element.value
}

/** Checks a choice group still exposes exactly one selected member carrying the planned label. */
function choiceMatches(binding: GenericBinding, value: string): boolean {
  const selected = readChoice(binding)
  if (!selected) return false
  const wanted = binding.field.options.filter(option => option.label === value).map(option => option.value || option.label)
  return wanted.length === 1 && selected.split(' / ').length === 1 && (selected === wanted[0] || selected === value)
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
  return JSON.stringify([binding.evidence.section, binding.evidence.labels, binding.field.controlType,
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
function writeChoice(binding: GenericBinding, value: string, stillOwned: () => boolean) {
  const { element, field } = binding
  const name = element.getAttribute('name')
  const scope = (element.closest('fieldset,[role="radiogroup"],[role="group"]') as HTMLElement | null) || element.ownerDocument
  const view = ownerWindow(element)
  const members = Array.from(scope.querySelectorAll<HTMLElement>(field.controlType === 'radio' ? 'input[type="radio"],[role="radio"]' : 'input[type="checkbox"],[role="checkbox"]'))
    .filter(member => (name ? member.getAttribute('name') === name : member === element))
  const wanted = optionElement(binding, value)
  if (!wanted) throw new Error('option_not_found')
  for (const member of members) {
    if (!stillOwned()) throw new Error('scope_changed')
    const isTarget = (member.getAttribute('value') || member.textContent?.trim() || '') === wanted.value || member.textContent?.trim() === wanted.label
    if (member.tagName === 'INPUT') {
      const input = member as HTMLInputElement
      if (input.checked !== isTarget) {
        if (isTarget) input.click()
        else if (field.controlType === 'checkbox') { const setter = Object.getOwnPropertyDescriptor(view.HTMLInputElement.prototype, 'checked')?.set; if (!setter) throw new Error('native_setter_unavailable'); setter.call(input, false); input.dispatchEvent(new view.Event('change', { bubbles: true, composed: true })) }
      }
    } else if ((member.getAttribute('aria-checked') === 'true') !== isTarget) member.click()
  }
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
      if (binding && typeof action.value === 'string') this.signatures.set(action.fieldId, bindingSignature(binding, action.value))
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
    this.rows = []
    for (const form of this.forms) for (const type of GenericFillSession.takeoverEvents) form.removeEventListener(type, this.trackInput, true)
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
        const before = readValue(binding)
        const isChoice = binding.field.controlType === 'radio' || binding.field.controlType === 'checkbox'
        const liveBinding = () => this.validScope() && !this.touched.has(element) ? this.capture.scan().bindings.get(action.fieldId) : undefined
        const stillOwned = () => {
          const live = liveBinding()
          return live?.element === element && actionAllowed(action, live.field) && signature === bindingSignature(live, value)
        }
        /** A choice group verifies by its selected label; a scalar verifies by its exact value. */
        const matches = (candidate: GenericBinding) => isChoice ? choiceMatches(candidate, value) : candidate.element.value === value
        try {
          if (isChoice) writeChoice(binding, value, () => !signal?.aborted && stillOwned() && routeStillOwnsForm())
          else writeNative(element, value, () => !signal?.aborted && stillOwned() && routeStillOwnsForm())
          await pause(this.forms[0], signal)
          const latest = this.validScope() ? this.capture.scan().bindings.get(action.fieldId) : undefined
          if (!signal?.aborted && latest?.element === element && actionAllowed(action, latest.field) && !this.touched.has(element) && matches(latest) && element.validity.valid && verifyOption(latest, value) && signature === bindingSignature(latest, value) && routeStillOwnsForm()) {
            verified.set(action.fieldId, { element, value })
            result('filled', 'verified', true)
            continue
          }
        } catch { /* Recover only the original node, if it still belongs to this run. */ }
        if (this.touched.has(element)) { result('manual', 'existing_value_preserved'); continue }
        let restored = false
        try {
          if (!scopeLost && stillOwned() && readValue(binding) !== before) {
            if (isChoice) writeChoice(binding, before, stillOwned)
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
        if (expected && (!current || !action || current.element !== expected.element || this.touched.has(current.element) || !actionAllowed(action, current.field) || !stillMatches || !current.element.validity.valid || !verifyOption(current, expected.value) || this.signatures.get(row.fieldId) !== bindingSignature(current, expected.value))) {
          return { ...item, status: 'failed', reason: 'readback_changed_after_write', verified: false }
        }
        return item
      })
    } finally { this.close() }
  }
}
