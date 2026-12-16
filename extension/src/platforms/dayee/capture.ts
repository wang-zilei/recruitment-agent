/** Capture Dayee Hotjob Ant Design application forms without exporting field values. */
import type { ScanRoot } from '../../dom'

export const DAYEE_SECTION_LABELS = {
  application: '应聘信息',
  basic: '个人基本信息',
  intent: '求职意向',
  education: '教育经历',
  internships: '实习经历',
  projects: '项目经验',
  research: '科研成果',
  work: '工作经历',
  languages: '外语水平',
  awards: '奖励荣誉',
  family: '家庭关系',
  skills: '其他技能',
  attachments: '附件',
} as const

export type DayeeSectionKey = keyof typeof DAYEE_SECTION_LABELS
export type DayeeControlType =
  | 'text'
  | 'textarea'
  | 'select'
  | 'autocomplete'
  | 'dictionary'
  | 'date'
  | 'radio'
  | 'file'
  | 'unsupported'

export type DayeeFieldCapture = {
  fieldKey: string
  sectionKey: DayeeSectionKey
  sectionLabel: string
  recordIndex: number
  label: string
  occurrence: number
  controlType: DayeeControlType
  required: boolean
  placeholder: string
  options: string[]
  sensitive: boolean
  elementId: string
}

export type DayeeSectionCapture = {
  sectionKey: DayeeSectionKey
  label: string
  recordCount: number
  addButtonId: string | null
  addButtonText: string | null
}

export type DayeePageCapture = {
  platform: 'dayee'
  sectionCount: number
  fieldCount: number
  sections: DayeeSectionCapture[]
  fields: DayeeFieldCapture[]
}

export type DayeeFieldLocator = {
  fieldKey: string
  sectionKey: DayeeSectionKey
  recordIndex: number
  label: string
  occurrence: number
}

export type DayeeFieldBinding = {
  field: DayeeFieldCapture
  item: HTMLElement
  element: HTMLElement
}

type ScannedSection = {
  key: DayeeSectionKey
  label: string
  section: HTMLElement
  records: HTMLElement[]
  addButton: HTMLElement | null
}

const titleToKey = new Map<string, DayeeSectionKey>(
  Object.entries(DAYEE_SECTION_LABELS).map(([key, label]) => [label, key as DayeeSectionKey]),
)
const repeatableKeys = new Set<DayeeSectionKey>([
  'education',
  'internships',
  'projects',
  'research',
  'work',
  'languages',
  'awards',
])
const sensitivePattern = /姓名|性别|出生|邮箱|手机|电话|微信|国籍|证件|地址|籍贯|民族|婚|身高|体重|家庭|亲属/i

function clean(value: string | null | undefined): string {
  return String(value ?? '').replace(/\s+/g, ' ').trim()
}

function isElement(value: ScanRoot | Element): value is HTMLElement {
  return typeof (value as HTMLElement).matches === 'function'
}

function isVisible(element: Element): boolean {
  if (!element.isConnected) return false
  const view = element.ownerDocument.defaultView
  if (!view) return false
  for (let node: Element | null = element; node; node = node.parentElement) {
    const style = view.getComputedStyle(node)
    if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') return false
  }
  const rect = element.getBoundingClientRect()
  return rect.width > 0 && rect.height > 0
}

function formRoot(root: ScanRoot): HTMLFormElement | null {
  if (isElement(root) && root.matches('form.ant-form')) return root as HTMLFormElement
  return root.querySelector<HTMLFormElement>('form.ant-form')
}

function sectionTitle(section: HTMLElement): string {
  return clean(section.querySelector(':scope > .tit-wrap .tit')?.textContent).replace(/必填$/, '')
}

function sectionKeyForLabel(label: string): DayeeSectionKey | null {
  return titleToKey.get(clean(label)) || null
}

function sectionRecords(section: HTMLElement): HTMLElement[] {
  const right = section.querySelector<HTMLElement>(':scope > .form-cell-right')
  if (!right) return []
  return Array.from(right.children)
    .filter((element): element is HTMLElement => element instanceof HTMLElement && element.classList.contains('form-cell-inner')
      && isVisible(element) && Array.from(element.querySelectorAll<HTMLElement>('.ant-form-item')).some(isVisible))
}

function addButtonFor(section: HTMLElement): HTMLElement | null {
  const button = section.querySelector<HTMLElement>(':scope > .form-cell-right > .add-more .add-more-btn')
  return button && isVisible(button) && /^添加新的/.test(clean(button.textContent)) ? button.parentElement : null
}

function fieldLabel(item: HTMLElement): string {
  const label = item.querySelector<HTMLElement>('.ant-form-item-label label,.ant-form-item-label')
  return clean(label?.textContent).replace(/[\s*?。.]+$/g, '')
}

function visibleInput(item: HTMLElement): HTMLInputElement | HTMLTextAreaElement | null {
  return Array.from(item.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input,textarea'))
    .find(isVisible) || null
}

function fieldPlaceholder(item: HTMLElement): string {
  const input = visibleInput(item)
  return clean(input?.getAttribute('placeholder'))
    || clean(item.querySelector('.ant-select-selection__placeholder')?.textContent)
}

/** Recognition requires the Dayee resource signal plus Hotjob's Ant Design form shell. */
export function detectDayeePage(root: ScanRoot): boolean {
  const form = formRoot(root)
  if (!form) return false
  const document = form.ownerDocument
  const resource = document.querySelector('script[src*="/pb/js/resumeOperation.js"],link[href*="resumeOperation.css"]')
  const shell = document.querySelector('.resume-operation-wrap,.resume-content-wrap')
  const sections = form.querySelectorAll(':scope > .form-cell .tit-wrap .tit').length
  const fields = form.querySelectorAll('.ant-form-item .ant-form-item-control-wrapper').length
  return !!resource && !!shell && sections > 0 && fields > 0
}

/** Classify only the controls confirmed on the live Hotjob form. */
export function classifyDayeeControl(item: HTMLElement, label = fieldLabel(item)): DayeeControlType {
  if (item.querySelector('input[type="file"],.ant-upload')) return 'file'
  if (item.querySelector('.ant-radio-group')) return 'radio'
  if (item.querySelector('.ant-calendar-picker')) return 'date'
  const select = item.querySelector<HTMLElement>('.ant-select')
  if (select) return /毕业学校|学校名称|毕业院校|就读院校/.test(label) ? 'autocomplete' : 'select'
  if (item.querySelector('textarea.ant-input')) return 'textarea'
  const input = item.querySelector<HTMLInputElement>('input.ant-input:not([type="radio"]):not([type="checkbox"]):not([type="file"])')
  if (input) {
    const placeholder = clean(input.getAttribute('placeholder'))
    if (/^(专业|专业名称)$/.test(label) && /^请选择/.test(placeholder)) return 'dictionary'
    return 'text'
  }
  return 'unsupported'
}

function radioOptions(item: HTMLElement): string[] {
  return Array.from(item.querySelectorAll<HTMLElement>('.ant-radio-wrapper'))
    .map(element => clean(element.querySelector<HTMLElement>('.ant-radio+span')?.getAttribute('title') || element.querySelector<HTMLElement>('.ant-radio+span')?.getAttribute('label') || element.textContent))
    .filter(Boolean)
}

function fieldKey(sectionKey: DayeeSectionKey, recordIndex: number, occurrence: number, label: string): string {
  return `dayee:${sectionKey}:${recordIndex}:${occurrence}:${label}`
}

function collectFields(section: ScannedSection): DayeeFieldCapture[] {
  const fields: DayeeFieldCapture[] = []
  for (const [recordIndex, record] of section.records.entries()) {
    const occurrences = new Map<string, number>()
    for (const item of Array.from(record.querySelectorAll<HTMLElement>('.ant-form-item'))) {
      if (!isVisible(item)) continue
      const label = fieldLabel(item)
      if (!label) continue
      const occurrence = occurrences.get(label) || 0
      occurrences.set(label, occurrence + 1)
      const controlType = classifyDayeeControl(item, label)
      fields.push({
        fieldKey: fieldKey(section.key, recordIndex, occurrence, label),
        sectionKey: section.key,
        sectionLabel: section.label,
        recordIndex,
        label,
        occurrence,
        controlType,
        required: !!item.querySelector('.ant-form-item-required'),
        placeholder: fieldPlaceholder(item),
        options: controlType === 'radio' ? radioOptions(item) : [],
        sensitive: sensitivePattern.test(label),
        elementId: item.parentElement?.id || '',
      })
    }
  }
  return fields
}

function scanSections(root: ScanRoot): ScannedSection[] {
  const form = formRoot(root)
  if (!form) return []
  const output: ScannedSection[] = []
  for (const section of Array.from(form.querySelectorAll<HTMLElement>(':scope > .form-cell'))) {
    if (!isVisible(section)) continue
    const label = sectionTitle(section)
    const key = sectionKeyForLabel(label)
    if (!key) continue
    const records = sectionRecords(section)
    const canAdd = repeatableKeys.has(key)
    output.push({ key, label, section, records, addButton: canAdd ? addButtonFor(section) : null })
  }
  return output
}

/** Capture structural metadata; live field values are never copied into the capture. */
export function captureDayeePage(root: ScanRoot): DayeePageCapture {
  const sections: DayeeSectionCapture[] = []
  const fields: DayeeFieldCapture[] = []
  for (const section of scanSections(root)) {
    sections.push({
      sectionKey: section.key,
      label: section.label,
      recordCount: section.records.length,
      addButtonId: section.addButton ? `dayee:${section.key}:add` : null,
      addButtonText: section.addButton ? clean(section.addButton.textContent) : null,
    })
    fields.push(...collectFields(section))
  }
  return { platform: 'dayee', sectionCount: sections.length, fieldCount: fields.length, sections, fields }
}

/** Resolve a fresh Ant Design row after React rerenders or a record is added. */
export function resolveDayeeField(root: ScanRoot, locator: DayeeFieldLocator): DayeeFieldBinding | null {
  const section = scanSections(root).find(item => item.key === locator.sectionKey)
  const record = section?.records[locator.recordIndex]
  if (!section || !record) return null
  const field = collectFields(section).find(item => item.fieldKey === locator.fieldKey)
  if (!field) return null
  const item = Array.from(record.querySelectorAll<HTMLElement>('.ant-form-item'))
    .filter(candidate => fieldLabel(candidate) === locator.label)[locator.occurrence]
  if (!item) return null
  const element = (
    item.querySelector<HTMLElement>('.ant-radio-group') ||
    item.querySelector<HTMLElement>('.ant-calendar-picker') ||
    item.querySelector<HTMLElement>('.ant-select') ||
    item.querySelector<HTMLElement>('textarea.ant-input') ||
    item.querySelector<HTMLElement>('input.ant-input:not([type="radio"]):not([type="checkbox"]):not([type="file"])') ||
    item.querySelector<HTMLElement>('.ant-upload') ||
    item.querySelector<HTMLElement>('input[type="file"]')
  )
  return element ? { field, item, element } : null
}

/** Resolve the add wrapper whose click handler owns the record expansion. */
export function resolveDayeeAddButton(root: ScanRoot, sectionKey: DayeeSectionKey): HTMLElement | null {
  const section = scanSections(root).find(item => item.key === sectionKey)
  return section?.addButton || null
}

function radioOptionText(node: HTMLElement): string {
  const label = node.querySelector<HTMLElement>('.ant-radio + span, :scope > span:last-child') || node
  return clean(node.getAttribute('label') || node.getAttribute('title') || label.getAttribute('label') || label.getAttribute('title') || label.textContent)
}

/** Read a field only after an action or during a dedicated readback pass. */
export function readDayeeField(binding: DayeeFieldBinding): string {
  const { field, element } = binding
  if (field.controlType === 'text' || field.controlType === 'textarea' || field.controlType === 'dictionary') {
    const control = element.matches('input,textarea')
      ? element as HTMLInputElement | HTMLTextAreaElement
      : element.querySelector<HTMLInputElement | HTMLTextAreaElement>('input,textarea')
    return control?.value || ''
  }
  if (field.controlType === 'select' || field.controlType === 'autocomplete') {
    const selected = element.querySelector<HTMLElement>('.ant-select-selection-selected-value')
    return clean(selected?.getAttribute?.('label') || selected?.getAttribute?.('title') || selected?.textContent)
  }
  if (field.controlType === 'date') {
    return clean(element.querySelector<HTMLInputElement>('input.ant-calendar-picker-input')?.value)
  }
  if (field.controlType === 'radio') {
    const checked = element.querySelector<HTMLElement>('.ant-radio-wrapper-checked')
    return checked ? radioOptionText(checked) : ''
  }
  if (field.controlType === 'file') {
    const input = element.matches('input[type="file"]')
      ? element as HTMLInputElement
      : element.querySelector<HTMLInputElement>('input[type="file"]')
    return String(input?.files?.length || 0)
  }
  return ''
}
