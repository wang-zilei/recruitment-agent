/** Captures one form without opening controls or exporting their existing values. */
import type { FieldSnapshot, PageSnapshot, RepeatableKey } from '@recruitment/contracts'
import { groupLabels, normalizeFieldLabel, resolveRequiredness } from '@recruitment/profile'
import { labelEvidenceOf, labelText, visible } from '../dom'
import { forbiddenControl, safePageUrl } from '../safety'
import type { GenericEvidence } from './plan'

type NativeControl = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
export type GenericBinding = { element: NativeControl; record: HTMLElement; field: FieldSnapshot; evidence: GenericEvidence; choices: ReadonlyMap<string, HTMLInputElement> }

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

/** Reuses the shared label chain, letting a real row/ARIA label dominate instructional placeholders. */
function labelEvidence(element: HTMLElement) {
  const evidence = labelEvidenceOf(element)
  const choice = element.matches('input[type="radio"],input[type="checkbox"],[role="radio"],[role="checkbox"]')
  const priority = choice
    ? ['explicit', 'aria_labelledby', 'aria_label', 'row_label', 'native_label', 'placeholder']
    : ['explicit', 'aria_labelledby', 'aria_label', 'native_label', 'row_label', 'placeholder']
  const ordered = [...evidence.candidates].sort((left, right) => priority.indexOf(left.source) - priority.indexOf(right.source))
  const strong = ordered.filter(candidate => candidate.source !== 'name' && candidate.source !== 'placeholder')
  // A radio/checkbox's native label is its option, while the row label names the fact group.
  const labels = (choice && strong.some(candidate => candidate.source === 'row_label')
    ? strong.filter(candidate => candidate.source !== 'native_label')
    : strong.length ? strong : ordered.filter(candidate => candidate.source !== 'name')).map(candidate => candidate.text)
  const reference = element.getAttribute('aria-labelledby')?.trim().split(/\s+/).map(id => element.ownerDocument.getElementById(id))
  if (reference?.length && reference.every((node): node is HTMLElement => node !== null)) labels.push(reference.map(labelText).join(' '))
  return [...new Set(labels.map(label => label.trim().slice(0, 300)).filter(Boolean))]
}

/** Names one radio/checkbox option without reusing the field row label as every option's text. */
function choiceOptionLabel(element: HTMLElement): string {
  const evidence = labelEvidenceOf(element)
  return evidence.candidates.find(candidate => candidate.source === 'native_label')?.text
    || evidence.candidates.find(candidate => candidate.source === 'aria_label')?.text
    || element.textContent?.trim().slice(0, 300)
    || labelEvidence(element)[0]
    || ''
}

/** Locates the region whose prompt and container may carry required markers for this control. */
function requirednessRegion(element: HTMLElement) {
  const row = element.closest('fieldset,[role="group"],[role="radiogroup"],.form-item,.form-group,.field,[data-field]') as HTMLElement | null
  const prompt = row?.querySelector(':scope > legend,:scope > label,label,.label,[class*="label" i],[class*="title" i]') as HTMLElement | null
  return { owner: element.parentElement, container: row, prompt }
}

const experienceHeadings: Record<'education' | 'work' | 'internships' | 'projects' | 'campusActivities', string[]> = {
  education: ['教育经历', '教育背景', '教育情况', 'education', 'education history'],
  work: ['工作经历', '工作经验', '任职经历', 'work experience', 'employment history'],
  internships: ['实习经历', '实习经验', 'internships', 'internship experience'],
  projects: ['项目经历', '项目经验', 'projects', 'project experience'],
  campusActivities: ['校内活动', '校园经历', '校园活动', 'campus activities'],
}
const headingGroups = new Map(Object.entries(experienceHeadings).flatMap(([group, labels]) =>
  labels.map(label => [normalizeFieldLabel(label), group as RepeatableKey] as const)))
const formTitles = new Set(['招聘申请', '应聘申请', '申请表', '简历', '个人简历', 'resume', 'job application'].map(normalizeFieldLabel))
const sectionSelector = 'form,fieldset,section,[role="group"],[role="region"],[data-section]'
const headingSelector = ':scope > legend,:scope > h1,:scope > h2,:scope > h3,:scope > h4,:scope > [role="heading"]'

/** Uses an owned section heading or accessible region name, never a field row or CSS class name. */
function sectionOf(element: HTMLElement, form: HTMLFormElement): { section: string; group?: RepeatableKey; record: HTMLElement } {
  let record: HTMLElement | undefined
  let unknown = false
  for (let node = element.parentElement; node; node = node.parentElement) {
    // This walk may see a heading outside the form, but must stop at a shared page container.
    if (node !== form && !form.contains(node) && (node === form.ownerDocument.body || node.querySelectorAll('form').length !== 1)) break
    if (node !== form && !node.matches(sectionSelector)) continue
    const headings = Array.from(node.querySelectorAll(headingSelector), labelText)
    const labels = [...new Set([...headings, node.getAttribute('aria-label') || '',
      ...(node.getAttribute('aria-labelledby')?.trim().split(/\s+/).map(id => node.ownerDocument.getElementById(id)?.textContent || '') || []),
    ].map(normalizeFieldLabel).filter(label => label && !(node === form && formTitles.has(label))))]
    if (labels.length > 0 && labels.every(label => basicSections.has(label))) return { section: unknown ? 'unresolved' : 'basic', record: form }
    const group = headingGroups.get(labels[0])
    if (group && labels.every(label => headingGroups.get(label) === group)) return { section: group, group, record: record || node }
    if (labels.length && !(node !== form && node.matches('fieldset,[data-record]') && labels.every(label => /^(?:(?:记录|经历|record)\d+|\d+)$/.test(label)))) unknown = true
    if (!record && node !== form && node.matches('fieldset,[data-record]')) record = node
    // An unknown named section cannot borrow the name of a distant outer section.
    if (unknown) break
  }
  return { section: unknown ? 'unresolved' : 'basic', record: form }
}

/** Maintains per-session node identities; an identical replacement requires a fresh preview. */
export class GenericCapture {
  private readonly ids = new WeakMap<HTMLElement, string>()
  private next = 0

  constructor(readonly forms: readonly HTMLFormElement[]) {}

  /** Scans every form in the selected logical surface without clicking controls or opening popups. */
  scan() {
    const { forms } = this
    const fields: FieldSnapshot[] = []
    const bindings = new Map<string, GenericBinding>()
    const evidence = new Map<string, GenericEvidence>()
    const records = new Map<RepeatableKey, Map<HTMLElement, string[]>>()
    const elements = forms.flatMap(form => form.isConnected ? Array.from(form.querySelectorAll<HTMLElement>(selector)) : [])
    const seenChoiceGroups = new Map<HTMLElement, Set<string>>()
    let truncated = false
    for (const element of elements) {
      const form = element.closest('form') as HTMLFormElement | null
      if (!form || !forms.includes(form) || element.closest(inactive) || !element.getClientRects().length || !visible(element)) continue
      if (element.parentElement?.closest('[role="combobox"],[role="radiogroup"],[contenteditable]:not([contenteditable="false"])')) continue
      const tag = element.tagName
      const native = ['INPUT', 'TEXTAREA', 'SELECT'].includes(tag) ? element as NativeControl : null
      if (native && native.form !== form) continue
      const type = native && tag === 'INPUT' ? (native as HTMLInputElement).type : ''
      if (['hidden', 'button', 'submit', 'reset', 'image'].includes(type)) continue
      if (fields.length === 200) { truncated = true; break }
      const labels = labelEvidence(element)
      const label = labels[0] ?? ''
      const placeholder = (element.getAttribute('placeholder') ?? '').slice(0, 300)
      const ariaLabel = (element.getAttribute('aria-label') ?? '').slice(0, 300)
      const explicitAutocomplete = element.getAttribute('autocomplete') ?? ''
      const locked = element.matches(':disabled,[readonly]') || !!element.closest('[aria-disabled="true"],[aria-readonly="true"]')
      const unsafe = forbiddenControl(element, labels.join(' ')) || /\b(?:username|current-password|new-password|one-time-code|cc-[\w-]+)\b/i.test(explicitAutocomplete)
      const isMultiple = tag === 'SELECT' && (native as HTMLSelectElement).multiple
      // Many component-library pickers are plain text inputs. Their wording is the only generic signal before a popup opens.
      const popupHint = element.matches('[role="combobox"],[aria-haspopup],[list]') || (tag === 'INPUT' && type === 'text' && /请选择|选择日期|选择时间|select|choose/i.test(`${placeholder} ${ariaLabel}`))
      const controlType = !native || isMultiple || popupHint ? 'popup'
        : tag === 'SELECT' ? 'select' : tag === 'TEXTAREA' ? 'textarea' : inputTypes.get(type) ?? 'readonly'
      const choiceName = (controlType === 'radio' || controlType === 'checkbox') ? element.getAttribute('name') : null
      if (choiceName) {
        const group = (element.closest('fieldset,[role="radiogroup"],[role="group"]') as HTMLElement | null) || form
        const names = seenChoiceGroups.get(group) || new Set<string>()
        if (names.has(choiceName)) continue
        names.add(choiceName)
        seenChoiceGroups.set(group, names)
      }
      let fieldId = this.ids.get(element)
      if (!fieldId) { fieldId = `generic_${++this.next}`; this.ids.set(element, fieldId) }
      const context = sectionOf(element, form)
      let recordIndex = 0
      if (context.group) {
        const groupRecords = records.get(context.group) ?? new Map<HTMLElement, string[]>()
        records.set(context.group, groupRecords)
        if (!groupRecords.has(context.record)) groupRecords.set(context.record, [])
        recordIndex = [...groupRecords.keys()].indexOf(context.record)
        groupRecords.get(context.record)!.push(fieldId)
      }
      const requiredness = resolveRequiredness(element, requirednessRegion(element))
      const field: FieldSnapshot = {
        fieldId, sectionId: context.section, recordIndex, label, controlType, placeholder,
        ariaLabel, name: (element.getAttribute('name') ?? '').slice(0, 300),
        required: requiredness.required,
        currentValue: '', options: [], editable: !locked && !unsafe, framePath: [], sensitive: false,
      }
      let selectedChoice = false
      const choices = new Map<string, HTMLInputElement>()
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
        const peers = Array.from(form.elements).filter((member): member is HTMLInputElement =>
          member.tagName === 'INPUT' && (member as HTMLInputElement).type === controlType && (name ? member.getAttribute('name') === name : member === element))
        const members = peers.filter(member => scope.contains(member) && !member.closest(inactive) && visible(member)
          && !member.matches(':disabled') && !member.closest('[aria-disabled="true"]') && !forbiddenControl(member, choiceOptionLabel(member)))
        // Radio exclusivity is form-wide. A hidden, external or differently scoped peer makes the group unsafe.
        if (peers.length !== members.length || unsafe) field.editable = false
        else selectedChoice = members.some(member => member.checked)
        for (const [index, member] of members.entries()) {
          const optionLabel = choiceOptionLabel(member).slice(0, 300)
          if (!optionLabel) continue
          const id = `${fieldId}_${index}`
          choices.set(id, member)
          field.options.push({ id, label: optionLabel, value: (member.getAttribute('value') || optionLabel).slice(0, 300) })
        }
      }
      // Never read protected input values. For ordinary controls retain only occupancy metadata.
      const hasValue = !!(native && !unsafe && (type === 'radio' || type === 'checkbox' ? selectedChoice : native.value !== ''))
      const occupancyUnknown = !native || unsafe || controlType === 'popup' || ((type === 'radio' || type === 'checkbox') && !field.editable)
      const meta = { labels, section: context.section, group: context.group, hasValue, occupancyUnknown }
      fields.push(field)
      evidence.set(fieldId, meta)
      if (native) bindings.set(fieldId, { element: native, record: context.record, field, evidence: meta, choices })
    }
    const document = forms[0]?.ownerDocument || this.forms[0].ownerDocument
    const url = safePageUrl(document.URL)
    const sections = [
      { sectionId: 'basic', label: '基本信息', canonicalGroup: 'basic' },
      ...[...records.keys()].map(group => ({ sectionId: group, label: groupLabels[group], canonicalGroup: group })),
      { sectionId: 'unresolved', label: '未确认区块', canonicalGroup: null },
    ]
    const repeatable = [...records].map(([group, groupRecords]) => ({
      groupId: `generic:${group}`, sectionId: group, label: groupLabels[group], canonicalGroup: group,
      recordCount: groupRecords.size, addButtonId: null,
      records: [...groupRecords.values()].slice(0, 30).map((detailFieldIds, recordIndex) => ({ recordIndex, gateFieldId: null, gateState: 'unset' as const, detailFieldIds })),
    }))
    const snapshot: PageSnapshot = {
      snapshotVersion: 1, capturedAt: new Date().toISOString(),
      page: { url, title: document.title.slice(0, 300), hostname: document.location?.hostname ?? '', platform: 'generic' },
      sections, fields, repeatableGroups: repeatable, iframes: [],
    }
    return { snapshot, bindings, evidence, truncated }
  }
}
