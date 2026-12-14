/** 文件作用：把北森采集结果转换为共享 PageSnapshot，供规则计划与诊断复用。 */
import type { FieldSnapshot, PageSnapshot, RepeatableKey } from '@recruitment/contracts'
import type { ScanRoot } from '../../dom'
import { captureBeisenPage, type BeisenControlType, type BeisenSectionKey } from './capture'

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
        currentValue: '', occupied: false,
        options,
        editable: field.controlType !== 'file',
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
