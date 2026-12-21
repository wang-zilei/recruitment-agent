/** 文件作用：把北森采集结果转换为共享 PageSnapshot，供规则计划与诊断复用。 */
import type { FieldSnapshot, PageSnapshot, RepeatableKey } from '@recruitment/contracts'
import type { ScanRoot } from '../../dom'
import { captureBeisenPage, readBeisenField, resolveBeisenField, type BeisenControlType, type BeisenFieldBinding, type BeisenFieldCapture, type BeisenSectionKey } from './capture'

export const beisenRepeatableGroups: Partial<Record<BeisenSectionKey, RepeatableKey>> = {
  education: 'education',
  internships: 'internships',
  projects: 'projects',
  awards: 'awards',
  certificates: 'certificates',
}

export function beisenSectionId(sectionKey: BeisenSectionKey): string {
  return `beisen:${sectionKey}`
}

function contractType(type: BeisenControlType): FieldSnapshot['controlType'] {
  switch (type) {
    case 'dictionary':
    case 'autocomplete':
      return 'search_select'
    case 'area':
      return 'cascade'
    case 'day':
      return 'date'
    case 'month':
      return 'month'
    case 'multi_select':
      return 'select'
    case 'unsupported':
      return 'readonly'
    default:
      return type
  }
}

function isEditable(binding: BeisenFieldBinding | null, field: BeisenFieldCapture): boolean {
  if (!binding || field.controlType === 'file' || field.controlType === 'unsupported') return false
  if (binding.element.getAttribute('aria-readonly') === 'true') return false
  if (['text', 'textarea', 'autocomplete'].includes(field.controlType)) {
    const input = binding.element.matches('input,textarea') ? binding.element : binding.element.querySelector('input,textarea')
    if (input?.hasAttribute('readonly')) return false
  }
  const controls = [binding.element, ...Array.from(binding.element.querySelectorAll<HTMLElement>('input,textarea,select,button'))]
  return !controls.some(control => control.hasAttribute('disabled') || control.getAttribute('aria-disabled') === 'true' || control.matches('.is-disabled,.phoenix-select--disabled,.phoenix-input--disabled'))
}

function occupied(binding: BeisenFieldBinding | null, field: BeisenFieldCapture): boolean {
  if (!binding) return false
  const value = readBeisenField(binding).trim()
  return field.semantic === 'until_now' ? value === 'true' : field.controlType === 'file' ? !!value && value !== '0' : !!value
}

/** 只输出结构元数据；当前页面值不会进入 PageSnapshot。 */
export function beisenPageSnapshot(root: ScanRoot): PageSnapshot {
  const capture = captureBeisenPage(root)
  const document = root.nodeType === 9 ? root as Document : (root as HTMLElement).ownerDocument
  const sectionRows = new Map<string, PageSnapshot['sections'][number]>()
  const repeatableGroups: PageSnapshot['repeatableGroups'] = []
  const fields: FieldSnapshot[] = []

  for (const section of capture.sections) {
    const repeatable = beisenRepeatableGroups[section.sectionKey]
    const sectionId = beisenSectionId(section.sectionKey)
    const sectionFields = capture.fields.filter(field => field.sectionKey === section.sectionKey)
    const detailFieldIds = (recordIndex: number) => sectionFields
      .filter(field => field.recordIndex === recordIndex)
      .map(field => field.fieldKey)
    sectionRows.set(sectionId, {
      sectionId,
      label: section.label,
      canonicalGroup: repeatable || 'basic',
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
          detailFieldIds: detailFieldIds(recordIndex),
        })),
      })
    }
    for (const field of sectionFields) {
      const binding = resolveBeisenField(root, {
        fieldKey: field.fieldKey,
        sectionKey: field.sectionKey,
        recordIndex: field.recordIndex,
        label: field.label,
        occurrence: field.occurrence,
      })
      const options = field.controlType === 'radio'
        ? field.options.map((label, index) => ({ id: `${field.fieldKey}_o${index}`, label, value: label }))
        : field.semantic === 'until_now'
          ? [{ id: `${field.fieldKey}_true`, label: '是', value: 'true' }, { id: `${field.fieldKey}_false`, label: '否', value: 'false' }]
          : []
      fields.push({
        fieldId: field.fieldKey,
        sectionId,
        recordIndex: field.recordIndex,
        label: field.label,
        controlType: field.controlType === 'checkbox' && field.semantic !== 'until_now' ? 'checkbox' : contractType(field.controlType),
        placeholder: field.placeholder,
        name: '',
        ariaLabel: '',
        required: field.required,
        currentValue: '', occupied: occupied(binding, field),
        options,
        editable: isEditable(binding, field),
        framePath: [],
        sensitive: field.sensitive,
        adapterId: 'phoenix',
      })
    }
  }

  return {
    snapshotVersion: 1,
    capturedAt: new Date().toISOString(),
    page: {
      url: `${document.defaultView?.location.origin || ''}${document.defaultView?.location.pathname || ''}`,
      title: document.title.slice(0, 300),
      hostname: document.defaultView?.location.hostname || '',
      platform: 'beisen',
    },
    sections: [...sectionRows.values()].slice(0, 100),
    fields: fields.slice(0, 1000),
    repeatableGroups: repeatableGroups.slice(0, 100),
    iframes: [],
  }
}
