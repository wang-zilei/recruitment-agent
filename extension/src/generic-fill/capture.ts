/** Captures one form without opening controls or exporting their existing values. */
import type { FieldSnapshot, PageSnapshot } from '@recruitment/contracts'
import { normalizeFieldLabel, resolveRequiredness } from '@recruitment/profile'
import { labelEvidenceOf, labelText, visible } from '../dom'
import { forbiddenControl, safePageUrl } from '../safety'
import type { GenericEvidence } from './plan'

type NativeControl = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
export type GenericBinding = { element: NativeControl; field: FieldSnapshot; evidence: GenericEvidence }

/** Keep browser-only options and targeting metadata out of page reports and task registration. */
export function genericStructure(snapshot: PageSnapshot): PageSnapshot {
  return { ...snapshot, fields: snapshot.fields.map(field => ({ ...field, placeholder: '', name: '', ariaLabel: '', options: [] })) }
}

const selector = 'input,textarea,select,[role="combobox"],[role="radiogroup"],[role="radio"],[role="checkbox"],[contenteditable]:not([contenteditable="false"])'
const inputTypes = new Map<string, FieldSnapshot['controlType']>([
  ['text', 'text'], ['email', 'text'], ['tel', 'text'], ['url', 'text'],
  ['date', 'date'], ['month', 'month'], ['radio', 'radio'], ['checkbox', 'checkbox'], ['file', 'file'],
])
const basicSections = new Set(['个人信息', '基本信息', '个人基本信息', '联系信息', '联系方式', 'basic information', 'personal information', 'contact information'].map(normalizeFieldLabel))
const inactive = '[hidden],[inert],[aria-hidden="true"],[data-recruitment-ui]'

/** Reuses the shared label chain so the generic route sees row labels, placeholders and explicit field labels. */
function labelEvidence(element: HTMLElement) {
  const evidence = labelEvidenceOf(element)
  const labels = evidence.candidates.filter(candidate => candidate.source !== 'name').map(candidate => candidate.text)
  const reference = element.getAttribute('aria-labelledby')?.trim().split(/\s+/).map(id => element.ownerDocument.getElementById(id))
  if (reference?.length && reference.every((node): node is HTMLElement => node !== null)) labels.push(reference.map(labelText).join(' '))
  return [...new Set(labels.map(label => label.trim().slice(0, 300)).filter(Boolean))]
}

/** Locates the region whose prompt and container may carry required markers for this control. */
function requirednessRegion(element: HTMLElement) {
  const row = element.closest('fieldset,[role="group"],[role="radiogroup"],.form-item,.form-group,.field,[data-field]') as HTMLElement | null
  const prompt = row?.querySelector(':scope > legend,:scope > label,label,.label,[class*="label" i],[class*="title" i]') as HTMLElement | null
  return { owner: element.parentElement, container: row, prompt }
}

function sectionOf(element: HTMLElement, form: HTMLFormElement): GenericEvidence['section'] {
  for (let node = element.parentElement; node && node !== form; node = node.parentElement) {
    if (!node.matches('fieldset,section,[role="group"]')) continue
    const labels = labelEvidence(node)
    const headings = Array.from(node.querySelectorAll(':scope > legend,:scope > h2,:scope > h3,:scope > h4'), labelText)
    if ([...labels, ...headings].some(label => label && !basicSections.has(normalizeFieldLabel(label)))) return 'unresolved'
  }
  return 'basic'
}

/** Maintains per-session node identities; an identical replacement requires a fresh preview. */
export class GenericCapture {
  private readonly ids = new WeakMap<HTMLElement, string>()
  private next = 0

  constructor(readonly form: HTMLFormElement) {}

  /** Scans visible controls in the selected form, without clicking buttons or opening popups. */
  scan() {
    const { form } = this
    const fields: FieldSnapshot[] = []
    const bindings = new Map<string, GenericBinding>()
    const evidence = new Map<string, GenericEvidence>()
    const elements = form.isConnected ? Array.from(form.querySelectorAll<HTMLElement>(selector)) : []
    let truncated = false
    for (const element of elements) {
      if (element.closest('form') !== form || element.closest(inactive) || !element.getClientRects().length || !visible(element)) continue
      if (element.parentElement?.closest('[role="combobox"],[role="radiogroup"],[contenteditable]:not([contenteditable="false"])')) continue
      const tag = element.tagName
      const native = ['INPUT', 'TEXTAREA', 'SELECT'].includes(tag) ? element as NativeControl : null
      if (native && native.form !== form) continue
      const type = native && tag === 'INPUT' ? (native as HTMLInputElement).type : ''
      if (['hidden', 'button', 'submit', 'reset', 'image'].includes(type)) continue
      if (fields.length === 200) { truncated = true; break }
      const labels = labelEvidence(element)
      const label = labels[0] ?? ''
      const explicitAutocomplete = element.getAttribute('autocomplete') ?? ''
      const locked = element.matches(':disabled,[readonly]') || !!element.closest('[aria-disabled="true"],[aria-readonly="true"]')
      const unsafe = forbiddenControl(element, labels.join(' ')) || /\b(?:username|current-password|new-password|one-time-code|cc-[\w-]+)\b/i.test(explicitAutocomplete)
      const isMultiple = tag === 'SELECT' && (native as HTMLSelectElement).multiple
      const controlType = !native || isMultiple || element.matches('[role="combobox"],[aria-haspopup],[list]') ? 'popup'
        : tag === 'SELECT' ? 'select' : tag === 'TEXTAREA' ? 'textarea' : inputTypes.get(type) ?? 'readonly'
      let fieldId = this.ids.get(element)
      if (!fieldId) { fieldId = `generic_${++this.next}`; this.ids.set(element, fieldId) }
      const section = sectionOf(element, form)
      const requiredness = resolveRequiredness(element, requirednessRegion(element))
      const field: FieldSnapshot = {
        fieldId, sectionId: section, recordIndex: 0, label, controlType, placeholder: (element.getAttribute('placeholder') ?? '').slice(0, 300),
        ariaLabel: (element.getAttribute('aria-label') ?? '').slice(0, 300), name: (element.getAttribute('name') ?? '').slice(0, 300),
        required: requiredness.required,
        currentValue: '', options: [], editable: !locked && !unsafe, framePath: [], sensitive: false,
      }
      if (controlType === 'select') {
        const select = native as HTMLSelectElement
        if (select.options.length <= 500) field.options = Array.from(select.options).flatMap((option, index) => {
          if (option.matches(':disabled,[hidden],[aria-hidden="true"]') || option.closest('optgroup[disabled],optgroup[hidden]') || option.label.length > 300 || option.value.length > 300) return []
          return [{ id: `${fieldId}_${index}`, label: option.label, value: option.value }]
        })
        else field.editable = false
      } else if (controlType === 'radio' || controlType === 'checkbox') {
        // Grouped choices share one field; each visible member contributes exactly one option.
        const name = element.getAttribute('name')
        const scope = (element.closest('fieldset,[role="radiogroup"],[role="group"]') as HTMLElement | null) || form
        const members = Array.from(scope.querySelectorAll<HTMLElement>(controlType === 'radio' ? 'input[type="radio"],[role="radio"]' : 'input[type="checkbox"],[role="checkbox"]'))
          .filter(member => (name ? member.getAttribute('name') === name : member === element) && visible(member) && !member.matches(':disabled,[aria-disabled="true"]'))
        for (const [index, member] of (members.length ? members : [element]).entries()) {
          const optionLabel = (member === element ? label : labelEvidence(member)[0] ?? label).slice(0, 300)
          if (!optionLabel) continue
          field.options.push({ id: `${fieldId}_${index}`, label: optionLabel, value: (member.getAttribute('value') || optionLabel).slice(0, 300) })
        }
      }
      // Never read protected input values. For ordinary controls retain only occupancy metadata.
      const hasValue = !!(native && !unsafe && !locked && (type === 'radio' || type === 'checkbox' ? (native as HTMLInputElement).checked : native.value !== ''))
      const meta = { labels, section, hasValue }
      fields.push(field)
      evidence.set(fieldId, meta)
      if (native) bindings.set(fieldId, { element: native, field, evidence: meta })
    }
    const { ownerDocument: document } = form
    const url = safePageUrl(document.URL)
    const snapshot: PageSnapshot = {
      snapshotVersion: 1, capturedAt: new Date().toISOString(),
      page: { url, title: document.title.slice(0, 300), hostname: document.location?.hostname ?? '', platform: 'generic' },
      sections: [
        { sectionId: 'basic', label: '基本信息', canonicalGroup: 'basic' },
        { sectionId: 'unresolved', label: '未确认区块', canonicalGroup: null },
      ],
      fields, repeatableGroups: [], iframes: [],
    }
    return { snapshot, bindings, evidence, truncated }
  }
}
