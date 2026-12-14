/** Convert Feishu ATSX capture metadata into the shared PageSnapshot contract. */
import type { FieldSnapshot, PageSnapshot, RepeatableKey } from '@recruitment/contracts'
import type { ScanRoot } from '../../dom'
import { safePageUrl } from '../../safety'
import { captureFeishuPage, type FeishuControlType, type FeishuSectionKey } from './capture'

export const feishuRepeatableGroups: Partial<Record<FeishuSectionKey, RepeatableKey>> = {
  education: 'education',
  work: 'work',
  internships: 'internships',
  projects: 'projects',
  portfolio: 'portfolio',
  awards: 'awards',
  languages: 'languages',
}

export function feishuSectionId(sectionKey: FeishuSectionKey): string {
  return `feishu:${sectionKey}`
}

function contractType(type: FeishuControlType): FieldSnapshot['controlType'] {
  switch (type) {
    case 'month_range':
      return 'date_range'
    case 'year':
      return 'month'
    case 'autocomplete':
      return 'search_select'
    case 'file':
      return 'file'
    case 'readonly':
      return 'readonly'
    case 'unsupported':
      return 'readonly'
    default:
      return type
  }
}

/** Snapshot values remain empty; only labels, structure and safe control metadata leave the page. */
export function feishuPageSnapshot(root: ScanRoot): PageSnapshot {
  const capture = captureFeishuPage(root)
  const document = root.nodeType === 9 ? root as Document : (root as HTMLElement).ownerDocument
  const sections = new Map<string, PageSnapshot['sections'][number]>()
  const repeatableGroups: PageSnapshot['repeatableGroups'] = []
  const fields: FieldSnapshot[] = []

  for (const section of capture.sections) {
    const repeatable = feishuRepeatableGroups[section.sectionKey]
    const sectionId = feishuSectionId(section.sectionKey)
    const sectionFields = capture.fields.filter(field => field.sectionKey === section.sectionKey)
    sections.set(sectionId, {
      sectionId,
      label: section.label,
      canonicalGroup: repeatable || (section.sectionKey === 'basic' || section.sectionKey === 'self_evaluation' ? 'basic' : null),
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
          detailFieldIds: sectionFields.filter(field => field.recordIndex === recordIndex).map(field => field.fieldKey),
        })),
      })
    }
    for (const field of sectionFields) {
      const type = contractType(field.controlType)
      fields.push({
        fieldId: field.fieldKey,
        sectionId,
        recordIndex: field.recordIndex,
        label: field.label,
        controlType: type,
        placeholder: field.placeholder,
        name: field.dataCy,
        ariaLabel: '',
        required: field.required,
        currentValue: '', occupied: false,
        options: field.options.map((label, index) => ({ id: `${field.fieldKey}_o${index}`, label, value: label })),
        editable: !['file', 'readonly'].includes(type),
        framePath: [],
        sensitive: field.sensitive,
        adapterId: 'feishu',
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
      platform: 'feishu',
    },
    sections: [...sections.values()].slice(0, 100),
    fields: fields.slice(0, 1000),
    repeatableGroups: repeatableGroups.slice(0, 100),
    iframes: [],
  }
}
