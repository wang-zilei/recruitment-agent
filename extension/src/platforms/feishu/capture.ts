/** Identify Feishu ATSX/UD Formily application forms and capture field metadata without exporting values. */
import type { ScanRoot } from '../../dom'

export const FEISHU_SECTION_LABELS = {
  application: '申请信息',
  resume_upload: '附件简历',
  basic: '基本信息',
  education: '教育经历',
  work: '工作经历',
  internships: '实习经历',
  projects: '项目经历',
  portfolio: '作品',
  awards: '获奖',
  entrepreneurship: '创业类经历',
  languages: '语言能力',
  self_evaluation: '自我评价',
  social: '社交账号',
} as const

export type FeishuSectionKey = keyof typeof FEISHU_SECTION_LABELS | `custom_${number}`
export type FeishuControlType =
  | 'text'
  | 'textarea'
  | 'select'
  | 'autocomplete'
  | 'month_range'
  | 'month'
  | 'year'
  | 'date'
  | 'radio'
  | 'checkbox'
  | 'file'
  | 'readonly'
  | 'unsupported'
export type FeishuDomVariant = 'atsx' | 'formily'

export type FeishuFieldCapture = {
  fieldKey: string
  sectionKey: FeishuSectionKey
  sectionLabel: string
  recordIndex: number
  label: string
  occurrence: number
  controlType: FeishuControlType
  required: boolean
  placeholder: string
  options: string[]
  sensitive: boolean
  dataCy: string
  variant: FeishuDomVariant
}

export type FeishuSectionCapture = {
  sectionKey: FeishuSectionKey
  label: string
  recordCount: number
  addButtonId: string | null
}

export type FeishuPageCapture = {
  platform: 'feishu'
  sectionCount: number
  fieldCount: number
  sections: FeishuSectionCapture[]
  fields: FeishuFieldCapture[]
}

export type FeishuFieldLocator = {
  fieldKey: string
  sectionKey: FeishuSectionKey
  recordIndex: number
  label: string
  occurrence: number
}

export type FeishuFieldBinding = {
  field: FeishuFieldCapture
  item: HTMLElement
  element: HTMLElement
}

type ScannedSection = {
  key: FeishuSectionKey
  label: string
  section: HTMLElement
  records: HTMLElement[]
  addButton: HTMLElement | null
  variant: FeishuDomVariant
}

const titleToKey = new Map<string, FeishuSectionKey>(
  Object.entries(FEISHU_SECTION_LABELS).map(([key, label]) => [label, key as FeishuSectionKey]),
)
const repeatableKeys = new Set<FeishuSectionKey>(['education', 'work', 'internships', 'projects', 'portfolio', 'awards', 'entrepreneurship', 'languages'])
const sensitivePattern = /姓名|手机|电话|邮箱|国籍|地区|证件|出生|性别|地址|微信|emergency|email|phone|name|national/i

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
  return true
}

function hasClass(element: Element, pattern: RegExp): boolean {
  return Array.from(element.classList || []).some(name => pattern.test(name))
}

function formRoot(root: ScanRoot): HTMLFormElement | null {
  if (isElement(root) && root.matches('form.atsx-form')) return root as HTMLFormElement
  return root.querySelector<HTMLFormElement>('form.atsx-form')
}

function isFormilyModule(element: Element): element is HTMLElement {
  return isElement(element)
    && hasClass(element, /^applyFormModuleWrapper(?:__[a-z0-9]+)?$/)
    && element.querySelector(':scope > .applyFormModuleWrapper-left') !== null
    && element.querySelector(':scope > .applyFormModuleWrapper-right') !== null
}

function formilyModules(root: ScanRoot): HTMLElement[] {
  const found: HTMLElement[] = []
  if (isElement(root) && isFormilyModule(root)) found.push(root)
  for (const node of Array.from(root.querySelectorAll<HTMLElement>('div[class*="applyFormModuleWrapper"]'))) {
    if (isFormilyModule(node)) found.push(node)
  }
  return [...new Set(found)]
}

/** Feishu recognition accepts both observed DOM variants; tenant identity is never inferred from host or path. */
export function detectFeishuPage(root: ScanRoot): boolean {
  const form = formRoot(root)
  const document = form?.ownerDocument || (root.nodeType === 9 ? root as Document : (root as HTMLElement).ownerDocument)
  if (!document) return false
  const shell = document.body?.classList?.contains('saas-career') || document.querySelector('.resumeEditForm-wrapper') !== null
  if (!shell) return false
  if (form) {
    const sections = form.querySelectorAll('.createFormSection-container').length
    const fields = form.querySelectorAll('.atsx-form-item').length
    if (sections > 0 && fields > 0 && form.querySelector('.resumeEditForm-basicInfoSection,.resumeEditForm-education,.atsx-form-item')) return true
  }
  const modules = formilyModules(root)
  // A shell render may contain only outer array wrappers; wait for at least one labelled leaf field.
  return modules.length > 0 && modules.some(module => module.querySelector('.ud-formily-item .ud-formily-item-label-content') !== null)
}

function sectionKey(section: HTMLElement, title: string, index: number, variant: FeishuDomVariant): FeishuSectionKey {
  const classes = String(section.className || '')
  if (variant === 'formily' && (title === '简历' || section.querySelector('.uploadResume') !== null)) return 'resume_upload'
  if (/resumeEditForm-basicInfoSection/.test(classes)) return 'basic'
  if (/resumeEditForm-education/.test(classes)) return 'education'
  if (/resumeEditForm-career/.test(classes)) return 'work'
  if (/resumeEditForm-internship/.test(classes)) return 'internships'
  if (/resumeEditForm-project/.test(classes)) return 'projects'
  if (/resumeEditForm-work(?:\s|$)/.test(classes)) return 'portfolio'
  if (/resumeEditForm-award/.test(classes)) return 'awards'
  if (/resumeEditForm-language/.test(classes)) return 'languages'
  if (/resumeEditForm-formSection-self_evaluation/.test(classes)) return 'self_evaluation'
  if (/resumeEditForm-sns/.test(classes)) return 'social'
  if (/uploadResume-section/.test(classes)) return 'resume_upload'
  if (/referralCode-section/.test(classes)) return 'application'
  return titleToKey.get(title) || `custom_${index}`
}

function atsxFieldLabel(item: HTMLElement): string {
  const primary = item.querySelector<HTMLElement>(':scope > .atsx-form-item-label .customResumeForm-fieldName')
  if (primary) return clean(primary.textContent)
  const label = item.querySelector<HTMLElement>(':scope > .atsx-form-item-label label,:scope > .atsx-form-item-label')
  return clean(label?.textContent) || '未命名字段'
}

function formilyLabelNode(item: HTMLElement): HTMLElement | null {
  return item.querySelector<HTMLElement>(':scope > .ud-formily-item-label .ud-formily-item-label-content label,:scope > .ud-formily-item-label .ud-formily-item-label-content')
}

function formilyFieldLabel(item: HTMLElement): string {
  const node = formilyLabelNode(item)
  if (!node) return ''
  const clone = node.cloneNode(true) as HTMLElement
  clone.querySelectorAll('.ud-formily-item-asterisk,[class*="tooltip"],[class*="desc"]').forEach(child => child.remove())
  return clean(clone.textContent).replace(/^[*＊]\s*/, '').replace(/[：:]\s*$/, '')
}

function fieldLabel(item: HTMLElement, variant: FeishuDomVariant): string {
  return variant === 'formily' ? formilyFieldLabel(item) || '未命名字段' : atsxFieldLabel(item)
}

function radioOptions(item: HTMLElement): string[] {
  const labels = Array.from(item.querySelectorAll<HTMLElement>(
    '.atsx-radio-wrapper > span:last-child,.ud__radio__wrapper .ud__radio__label-content',
  ))
  return labels
    .map(option => clean(option.getAttribute('label') || option.getAttribute('title') || option.textContent))
    .filter(Boolean)
}

function primaryAtsxSelect(item: HTMLElement): HTMLElement | null {
  return item.querySelector<HTMLElement>('.atsx-select')
}

function primaryAtsxInput(item: HTMLElement): HTMLInputElement | HTMLTextAreaElement | null {
  return item.querySelector<HTMLInputElement | HTMLTextAreaElement>(
    'input.atsx-input:not([type="radio"]):not([type="checkbox"]):not([type="file"]),textarea.atsx-input',
  )
}

function formilyPickerPlaceholder(item: HTMLElement): string {
  const picker = item.querySelector<HTMLElement>('.ud__picker')
  const input = picker?.querySelector<HTMLInputElement>('input') || item.querySelector<HTMLInputElement>('input.ud__picker-input')
  return clean(input?.getAttribute('placeholder'))
}

function firstMatch(item: HTMLElement, selectors: string[]): HTMLElement | null {
  for (const selector of selectors) {
    const node = item.querySelector<HTMLElement>(selector)
    if (node) return node
  }
  return null
}

/** Classify only structures proven on live Feishu pages (legacy ATSX and UD Formily). */
export function classifyFeishuControl(item: HTMLElement, label = ''): FeishuControlType {
  if (item.querySelector('input[type="file"]')) return 'file'
  if (firstMatch(item, ['.atsx-date-picker-period-month', '.throne-biz-date-range-picker-wrapper'])) return 'month_range'
  const atsxDatePicker = item.querySelector<HTMLElement>('.atsx-date-picker')
  if (atsxDatePicker) {
    const placeholder = atsxDatePicker.querySelector<HTMLInputElement>('input')?.getAttribute('placeholder') || ''
    if (/^Y{4}$/i.test(placeholder)) return 'year'
    return /DD|日/i.test(placeholder) ? 'date' : 'month'
  }
  if (item.querySelector('.ud__picker')) {
    const placeholder = formilyPickerPlaceholder(item)
    if (/^Y{4}$/i.test(placeholder)) return 'year'
    return /DD|日/i.test(placeholder) ? 'date' : 'month'
  }
  if (firstMatch(item, ['.atsx-radio-group', '.ud__radio-group'])) return 'radio'
  if (firstMatch(item, ['.atsx-checkbox-wrapper', '.ud__checkbox-wrapper', '.ud__checkbox'])) return 'checkbox'
  const atsxSelect = primaryAtsxSelect(item)
  if (atsxSelect) return atsxSelect.matches('.atsx-select-combobox') || /学校|院校/.test(label) ? 'autocomplete' : 'select'
  const formilySelect = item.querySelector<HTMLElement>('.ud__select')
  if (formilySelect) {
    const searchInput = formilySelect.querySelector<HTMLElement>('.ud__input input.ud__native-input,.ud__select-combobox input')
    return searchInput || /学校|院校/.test(label) ? 'autocomplete' : 'select'
  }
  if (firstMatch(item, ['textarea.atsx-input', 'textarea.ud__textarea', 'textarea.ud-scrollbar', 'textarea'])) return 'textarea'
  if (primaryAtsxInput(item)) return 'text'
  if (item.querySelector('.ud__input input.ud__native-input')) return 'text'
  if (firstMatch(item, ['.city-only-read__b989d9', '.wrapper__5ac24b'])) return 'readonly'
  if (firstMatch(item, ['.atsx-form-item-children', '.ud-formily-item-control-content-component'])) return 'readonly'
  return 'unsupported'
}

function fieldPlaceholder(item: HTMLElement): string {
  const control = item.querySelector<HTMLInputElement | HTMLTextAreaElement>('input,textarea')
  return clean(control?.getAttribute('placeholder'))
}

function atsxAddButtonFor(section: HTMLElement, records: HTMLElement[]): HTMLElement | null {
  const candidate = records.length
    ? records.at(-1)?.querySelector<HTMLElement>('.formOperate-addBtn')
    : section.querySelector<HTMLElement>('.createFormSection-addBtn')
  if (!candidate || !isVisible(candidate) || !/^添加$/.test(clean(candidate.textContent))) return null
  return candidate
}

function formilyAddButtonFor(right: HTMLElement | null): HTMLElement | null {
  if (!right) return null
  const candidates = Array.from(right.querySelectorAll<HTMLElement>('button,[role="button"]'))
    .filter(button => isVisible(button) && clean(button.textContent) === '添加')
  return candidates.at(-1) || null
}

function scanAtsxSections(root: ScanRoot): ScannedSection[] {
  const form = formRoot(root)
  if (!form) return []
  const output: ScannedSection[] = []
  const containers = Array.from(form.querySelectorAll<HTMLElement>(':scope > .createFormSection-container'))
  for (const [index, container] of containers.entries()) {
    const section = container.firstElementChild as HTMLElement | null
    if (!section) continue
    const title = clean(section.querySelector('.createFormSection-title .createFormSection-text')?.textContent)
    if (!title) continue
    const key = sectionKey(section, title, index, 'atsx')
    const records = repeatableKeys.has(key)
      ? Array.from(section.querySelectorAll<HTMLElement>('.createFormSection-formList > .resumeEditForm-item')).filter(isVisible)
      : [section]
    output.push({ key, label: title, section, records, addButton: repeatableKeys.has(key) ? atsxAddButtonFor(section, records) : null, variant: 'atsx' })
  }
  return output
}

function formilyCardElements(right: HTMLElement): HTMLElement[] {
  return Array.from(right.querySelectorAll<HTMLElement>('[class*="apply-form-array-card"]'))
    .filter(card => hasClass(card, /^apply-form-array-card__[a-z0-9]+$/) && isVisible(card))
}

function scanFormilySections(root: ScanRoot): ScannedSection[] {
  const output: ScannedSection[] = []
  for (const [index, section] of formilyModules(root).entries()) {
    const title = clean(section.querySelector(':scope > .applyFormModuleWrapper-left .applyFormModuleWrapper-title')?.textContent)
    if (!title) continue
    const key = sectionKey(section, title, index, 'formily')
    const right = section.querySelector<HTMLElement>(':scope > .applyFormModuleWrapper-right')
    if (!right) continue
    const records = repeatableKeys.has(key) ? formilyCardElements(right) : [right]
    output.push({ key, label: title, section, records, addButton: repeatableKeys.has(key) ? formilyAddButtonFor(right) : null, variant: 'formily' })
  }
  return output
}

function scanSections(root: ScanRoot): ScannedSection[] {
  const formily = scanFormilySections(root)
  return formily.length ? formily : scanAtsxSections(root)
}

function fieldKey(section: FeishuSectionKey, recordIndex: number, occurrence: number, label: string): string {
  return `feishu:${section}:${recordIndex}:${occurrence}:${label}`
}

function atsxFieldItems(record: HTMLElement): HTMLElement[] {
  return Array.from(record.querySelectorAll<HTMLElement>('.atsx-form-item')).filter(isVisible)
}

function formilyFieldItems(record: HTMLElement): HTMLElement[] {
  return Array.from(record.querySelectorAll<HTMLElement>('.ud-formily-item'))
    .filter(item => isVisible(item) && formilyFieldLabel(item) !== '')
}

function collectFields(section: ScannedSection): FeishuFieldCapture[] {
  const fields: FeishuFieldCapture[] = []
  for (const [recordIndex, record] of section.records.entries()) {
    const occurrences = new Map<string, number>()
    const items = section.variant === 'formily' ? formilyFieldItems(record) : atsxFieldItems(record)
    for (const item of items) {
      const label = fieldLabel(item, section.variant)
      if (section.variant === 'formily' && (!label || label === '未命名字段')) continue
      const occurrence = occurrences.get(label) || 0
      occurrences.set(label, occurrence + 1)
      const controlType = classifyFeishuControl(item, label)
      const mainControl = item.querySelector<HTMLElement>('input,textarea,[role="combobox"]')
      const dataCy = section.variant === 'formily'
        ? item.getAttribute('data-form-field-id') || item.getAttribute('data-form-field-name') || mainControl?.getAttribute('data-form-field-id') || mainControl?.getAttribute('data-cy') || ''
        : item.getAttribute('data-cy') || mainControl?.getAttribute('data-cy') || ''
      const required = section.variant === 'formily'
        ? item.querySelector(':scope > .ud-formily-item-label .ud-formily-item-asterisk') !== null
        : item.querySelector(':scope > .atsx-form-item-label .atsx-form-item-required') !== null
      fields.push({
        fieldKey: fieldKey(section.key, recordIndex, occurrence, label),
        sectionKey: section.key,
        sectionLabel: section.label,
        recordIndex,
        label,
        occurrence,
        controlType,
        required,
        placeholder: fieldPlaceholder(item),
        options: controlType === 'radio' ? radioOptions(item) : controlType === 'checkbox' ? ['true', 'false'] : [],
        sensitive: sensitivePattern.test(label),
        dataCy,
        variant: section.variant,
      })
    }
  }
  if (section.variant === 'atsx' && section.key === 'work') {
    const noExperience = section.section.querySelector<HTMLElement>('.noExperience-container input[type="checkbox"]')
    if (noExperience && isVisible(noExperience)) {
      const label = '没有工作经历'
      fields.push({
        fieldKey: fieldKey(section.key, 0, 0, label),
        sectionKey: section.key,
        sectionLabel: section.label,
        recordIndex: 0,
        label,
        occurrence: 0,
        controlType: 'checkbox',
        required: false,
        placeholder: '',
        options: ['true', 'false'],
        sensitive: false,
        dataCy: '',
        variant: 'atsx',
      })
    }
  }
  return fields
}

function resolveFormilyElement(item: HTMLElement, controlType: FeishuControlType): HTMLElement | null {
  if (controlType === 'month_range') return item.querySelector<HTMLElement>('.throne-biz-date-range-picker-wrapper') || item
  if (controlType === 'year' || controlType === 'month' || controlType === 'date') return item.querySelector<HTMLElement>('.ud__picker') || item
  if (controlType === 'select' || controlType === 'autocomplete') return item.querySelector<HTMLElement>('.ud__select') || item
  if (controlType === 'radio') return item.querySelector<HTMLElement>('.ud__radio-group') || item
  if (controlType === 'checkbox') return item.querySelector<HTMLElement>('input[type="checkbox"]') || item
  if (controlType === 'file') return item.querySelector<HTMLElement>('input[type="file"]') || item
  if (controlType === 'textarea') return item.querySelector<HTMLElement>('textarea') || item
  if (controlType === 'text') return item.querySelector<HTMLElement>('input.ud__native-input') || item
  return item.querySelector<HTMLElement>('.city-only-read__b989d9,.wrapper__5ac24b,.ud-formily-item-control-content-component') || item
}

/** Capture only structural metadata; live values are read during execution/readback. */
export function captureFeishuPage(root: ScanRoot): FeishuPageCapture {
  const sections: FeishuSectionCapture[] = []
  const fields: FeishuFieldCapture[] = []
  for (const section of scanSections(root)) {
    const sectionFields = collectFields(section)
    sections.push({
      sectionKey: section.key,
      label: section.label,
      recordCount: repeatableKeys.has(section.key) ? section.records.length : 1,
      addButtonId: section.addButton ? `feishu:${section.key}:add` : null,
    })
    if (repeatableKeys.has(section.key) && section.records.length === 0 && sectionFields.length === 0) continue
    fields.push(...sectionFields)
  }
  return { platform: 'feishu', sectionCount: sections.length, fieldCount: fields.length, sections, fields }
}

function atsxItemForField(record: HTMLElement, field: FeishuFieldCapture): HTMLElement | null {
  return atsxFieldItems(record).filter(item => atsxFieldLabel(item) === field.label)[field.occurrence] || null
}

function formilyItemForField(record: HTMLElement, field: FeishuFieldCapture): HTMLElement | null {
  return formilyFieldItems(record).filter(item => formilyFieldLabel(item) === field.label)[field.occurrence] || null
}

/** Resolve a fresh DOM binding after SPA rerenders, scoped by section and record index. */
export function resolveFeishuField(root: ScanRoot, locator: FeishuFieldLocator): FeishuFieldBinding | null {
  const section = scanSections(root).find(item => item.key === locator.sectionKey)
  if (!section) return null
  const field = collectFields(section).find(item => item.fieldKey === locator.fieldKey)
  if (!field) return null
  if (section.variant === 'atsx' && field.label === '没有工作经历') {
    const checkbox = section.section.querySelector<HTMLElement>('.noExperience-container input[type="checkbox"]')
    return checkbox ? { field, item: checkbox.closest<HTMLElement>('.noExperience-container') || checkbox, element: checkbox } : null
  }
  const record = section.records[locator.recordIndex]
  if (!record) return null
  if (section.variant === 'formily') {
    const item = formilyItemForField(record, field)
    if (!item) return null
    const element = resolveFormilyElement(item, field.controlType)
    return element ? { field, item, element } : null
  }
  const item = atsxItemForField(record, field)
  if (!item) return null
  const element = (
    item.querySelector<HTMLElement>('.atsx-date-picker-period-month') ||
    item.querySelector<HTMLElement>('.atsx-radio-group') ||
    item.querySelector<HTMLElement>('.atsx-select') ||
    item.querySelector<HTMLElement>('input,textarea') ||
    item.querySelector<HTMLElement>('.atsx-form-item-children')
  )
  return element ? { field, item, element } : null
}

/** Resolve the add control by section; empty sections use the standalone button, populated sections use the last card. */
export function resolveFeishuAddButton(root: ScanRoot, sectionKeyValue: FeishuSectionKey): HTMLElement | null {
  return scanSections(root).find(section => section.key === sectionKeyValue)?.addButton || null
}
