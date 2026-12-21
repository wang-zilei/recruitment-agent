/** Convert Dayee Hotjob capture metadata into the shared PageSnapshot contract. */
import type { FieldSnapshot, PageSnapshot, RepeatableKey } from '@recruitment/contracts'
import type { ScanRoot } from '../../dom'
import { safePageUrl } from '../../safety'
import { captureDayeePage, readDayeeField, resolveDayeeField, type DayeeControlType, type DayeeFieldBinding, type DayeeFieldCapture, type DayeeSectionKey } from './capture'

export const dayeeRepeatableGroups: Partial<Record<DayeeSectionKey, RepeatableKey>> = {
  education: 'education',
  internships: 'internships',
  projects: 'projects',
  research: 'papers',
  work: 'work',
  languages: 'languages',
  awards: 'awards',
}

const basicSections = new Set<DayeeSectionKey>(['application', 'basic', 'intent', 'family', 'skills'])

export function dayeeSectionId(sectionKey: DayeeSectionKey): string {
  return `dayee:${sectionKey}`
}

function contractType(type: DayeeControlType): FieldSnapshot['controlType'] {
  switch (type) {
    case 'autocomplete':
      return 'search_select'
    case 'dictionary':
      return 'popup'
    case 'unsupported':
      return 'readonly'
    default:
      return type
  }
}

function isEditable(binding: DayeeFieldBinding | null, field: DayeeFieldCapture): boolean {
  if (!binding || ['file', 'unsupported'].includes(field.controlType)) return false
  if (binding.element.getAttribute('aria-readonly') === 'true') return false
  if (field.controlType === 'autocomplete' && binding.element.querySelector<HTMLInputElement>('input.ant-select-search__field')?.readOnly) return false
  if (field.controlType === 'text' || field.controlType === 'textarea') {
    const input = binding.item.querySelector<HTMLInputElement | HTMLTextAreaElement>('input.ant-input,textarea.ant-input')
    if (input?.disabled || input?.readOnly) return false
  }
  const controls = [binding.element, ...Array.from(binding.element.querySelectorAll<HTMLElement>('input,textarea,select,button'))]
  return !controls.some(control => control.hasAttribute('disabled') || control.getAttribute('aria-disabled') === 'true' ||
    control.matches('.is-disabled,.ant-select-disabled,.ant-picker-disabled,.ant-calendar-picker-disabled'))
}

function occupied(binding: DayeeFieldBinding | null, field: DayeeFieldCapture): boolean {
  if (!binding) return false
  const value = readDayeeField(binding).trim()
  return field.controlType === 'file' ? value !== '' && value !== '0' : value !== ''
}

/** Snapshot values remain empty; only labels, structure and safe control metadata leave the page. */
export function dayeePageSnapshot(root: ScanRoot): PageSnapshot {
  const capture = captureDayeePage(root)
  const document = root.nodeType === 9 ? root as Document : (root as HTMLElement).ownerDocument
  const sections = new Map<string, PageSnapshot['sections'][number]>()
  const repeatableGroups: PageSnapshot['repeatableGroups'] = []
  const fields: FieldSnapshot[] = []

  for (const section of capture.sections) {
    const repeatable = dayeeRepeatableGroups[section.sectionKey]
    const sectionId = dayeeSectionId(section.sectionKey)
    const sectionFields = capture.fields.filter(field => field.sectionKey === section.sectionKey)
    sections.set(sectionId, {
      sectionId,
      label: section.label,
      canonicalGroup: repeatable || (basicSections.has(section.sectionKey) ? 'basic' : null),
    })
    if (repeatable) {
      repeatableGroups.push({
        groupId: sectionId,
        sectionId,
        label: section.label,
        canonicalGroup: repeatable,
        recordCount: section.recordCount,
        addButtonId: section.addButtonId,
        records: Array.from({ length: section.recordCount }, (_, recordIndex) => ({
          recordIndex,
          gateFieldId: null,
          gateState: 'unset',
          detailFieldIds: sectionFields
            .filter(field => field.recordIndex === recordIndex)
            .map(field => field.fieldKey),
        })),
      })
    }
    for (const field of sectionFields) {
      const binding = resolveDayeeField(root, {
        fieldKey: field.fieldKey,
        sectionKey: field.sectionKey,
        recordIndex: field.recordIndex,
        label: field.label,
        occurrence: field.occurrence,
      })
      const type = contractType(field.controlType)
      fields.push({
        fieldId: field.fieldKey,
        sectionId,
        recordIndex: field.recordIndex,
        label: field.label,
        controlType: type,
        placeholder: field.placeholder,
        name: field.elementId,
        ariaLabel: '',
        required: field.required,
        currentValue: '', occupied: occupied(binding, field),
        options: field.options.map((label, index) => ({ id: `${field.fieldKey}_o${index}`, label, value: label })),
        editable: type !== 'file' && type !== 'readonly' && isEditable(binding, field),
        framePath: [],
        sensitive: field.sensitive,
        adapterId: field.controlType === 'dictionary' ? 'dayee-dictionary' : 'ant',
      })
    }
  }

  return {
    snapshotVersion: 1,
    capturedAt: new Date().toISOString(),
    page: {
      url: safePageUrl(document.URL),
      title: document.title.slice(0, 300),
      hostname: document.defaultView?.location.hostname || '',
      platform: 'dayee',
    },
    sections: [...sections.values()].slice(0, 100),
    fields: fields.slice(0, 1000),
    repeatableGroups: repeatableGroups.slice(0, 100),
    iframes: [],
  }
}
