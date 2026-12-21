/** Convert Feishu ATSX capture metadata into the shared PageSnapshot contract. */
import type { FieldSnapshot, PageSnapshot, RepeatableKey } from '@recruitment/contracts'
import type { ScanRoot } from '../../dom'
import { safePageUrl } from '../../safety'
import { captureFeishuPage, resolveFeishuField, type FeishuControlType, type FeishuFieldBinding, type FeishuFieldCapture, type FeishuSectionKey } from './capture'
import { isFormilyFeishuFieldEditable } from './formilyCapture'
import { readFeishuField } from './controls'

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

function isEditable(binding: FeishuFieldBinding | null, field: FeishuFieldCapture): boolean {
  if (!binding || ['file', 'readonly', 'unsupported'].includes(field.controlType)) return false
  if (binding.variant === 'atsx-formily') return isFormilyFeishuFieldEditable(binding, field)
  if (field.controlType === 'text' || field.controlType === 'textarea') {
    const input = binding.item.querySelector<HTMLInputElement | HTMLTextAreaElement>('input.atsx-input,textarea.atsx-input,input.ud__native-input:not([role="combobox"]),textarea')
    if (input?.disabled || input?.readOnly) return false
  }
  const controls = [binding.element, ...Array.from(binding.element.querySelectorAll<HTMLElement>('input,textarea,select,button'))]
  return !controls.some(control => control.hasAttribute('disabled') || control.getAttribute('aria-disabled') === 'true' ||
    control.matches('.is-disabled,.atsx-select-disabled,.atsx-date-picker-disabled,.atsx-radio-disabled,.atsx-checkbox-disabled,.ud__select--disabled,.ud__select-disabled,.ud__input--disabled,.ud__picker--disabled,.ud__picker-disabled,.ud__radio--disabled,.ud__checkbox--disabled'))
}

function occupied(binding: FeishuFieldBinding | null, field: FeishuFieldCapture): boolean {
  if (!binding) return false
  const value = readFeishuField(binding).trim()
  if (field.controlType === 'file') return value !== '' && value !== '0'
  if (field.controlType === 'checkbox') return value === 'true'
  return value !== ''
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
          // “没有工作经历”由平台增栏流程处理，不能作为记录明细提交给服务端。
          detailFieldIds: sectionFields.filter(field => field.recordIndex === recordIndex && !field.semanticRole).map(field => field.fieldKey),
        })),
      })
    }
    for (const field of sectionFields) {
      const binding = resolveFeishuField(root, {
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
        name: field.dataCy,
        ariaLabel: '',
        required: field.required,
        currentValue: '', occupied: occupied(binding, field),
        options: field.options.map((label, index) => ({ id: `${field.fieldKey}_o${index}`, label, value: label })),
        editable: type !== 'file' && type !== 'readonly' && isEditable(binding, field),
        semanticRole: field.semanticRole,
        framePath: [],
        sensitive: field.sensitive,
        adapterId: 'feishu',
        evidence: {
          labelSource: 'adapter',
          labelCandidates: [],
          controlSignals: [field.variant === 'atsx-formily' ? 'feishu_ud_formily' : 'feishu_atsx'],
          confidence: 1,
        },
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
