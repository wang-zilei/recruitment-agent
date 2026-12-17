/** Identify Feishu ATSX application forms and capture field metadata without exporting values. */
import type { FieldSnapshot } from '@recruitment/contracts'
import type { ScanRoot } from '../../dom'
import {
  captureFormilyFeishuPage,
  detectFormilyFeishuPage,
  resolveFormilyFeishuAddButton,
  resolveFormilyFeishuField,
} from './formilyCapture'

export type FeishuDomVariant = 'atsx-legacy' | 'atsx-formily'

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
  variant?: FeishuDomVariant
  dataField?: string
  multiple?: boolean
  expandable?: boolean
  semanticRole?: FieldSnapshot['semanticRole']
}

export type FeishuSectionCapture = {
  sectionKey: FeishuSectionKey
  label: string
  recordCount: number
  addButtonId: string | null
}

export type FeishuPageCapture = {
  platform: 'feishu'
  variant?: FeishuDomVariant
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
  variant?: FeishuDomVariant
}

type ScannedSection = {
  key: FeishuSectionKey
  label: string
  section: HTMLElement
  records: HTMLElement[]
  addButton: HTMLElement | null
}

const titleToKey = new Map<string, FeishuSectionKey>(
  Object.entries(FEISHU_SECTION_LABELS).map(([key, label]) => [label, key as FeishuSectionKey]),
)
const repeatableKeys = new Set<FeishuSectionKey>(['education', 'work', 'internships', 'projects', 'portfolio', 'awards', 'entrepreneurship', 'languages'])
const sensitivePattern = /姓名|手机|电话|邮箱|国籍|地区|证件|出生|性别|地址|微信|民族|籍贯|所在地|待遇|婚|emergency|email|phone|name|national/i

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

function formRoot(root: ScanRoot): HTMLFormElement | null {
  if (isElement(root) && root.matches('form.atsx-form')) return root as HTMLFormElement
  return root.querySelector<HTMLFormElement>('form.atsx-form')
}

/** Feishu embeds the tenant-owned form schema; read only the attachment group's required bit. */
function attachmentRequiredFromWebsiteInfo(document: Document): boolean | undefined {
  try {
    const encoded = document.getElementById('js-websiteInfo')?.textContent
    if (!encoded) return undefined
    const info = JSON.parse(encoded) as {
      website_info?: { resume_form_schema?: { object_list?: Array<{ attributes?: { field_type?: { name?: string }; required?: boolean } }> } }
    }
    const group = info.website_info?.resume_form_schema?.object_list?.find(item => item?.attributes?.field_type?.name === 'attachment_resume_list')
    return typeof group?.attributes?.required === 'boolean' ? group.attributes.required : undefined
  } catch {
    return undefined
  }
}

/** Feishu recognition requires the ATSX form, Feishu career shell and section/field structure together. */
export function detectFeishuPage(root: ScanRoot): boolean {
  if (detectFormilyFeishuPage(root)) return true
  const form = formRoot(root)
  if (!form) return false
  const document = form.ownerDocument
  const shell = document.body.classList.contains('saas-career') || document.querySelector('.resumeEditForm-wrapper') !== null
  const sections = form.querySelectorAll('.createFormSection-container').length
  const fields = form.querySelectorAll('.atsx-form-item').length
  return shell && sections > 0 && fields > 0 && !!form.querySelector('.resumeEditForm-basicInfoSection,.resumeEditForm-education,.atsx-form-item')
}

function sectionKey(section: HTMLElement, title: string, index: number): FeishuSectionKey {
  const classes = section.className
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

function fieldLabel(item: HTMLElement): string {
  const primary = item.querySelector<HTMLElement>(':scope > .atsx-form-item-label .customResumeForm-fieldName')
  if (primary) return clean(primary.textContent)
  const label = item.querySelector<HTMLElement>(':scope > .atsx-form-item-label label,:scope > .atsx-form-item-label')
  return clean(label?.textContent) || '未命名字段'
}

function radioOptions(item: HTMLElement): string[] {
  return Array.from(item.querySelectorAll<HTMLElement>('.atsx-radio-wrapper > span:last-child'))
    .map(option => clean(option.getAttribute('label') || option.getAttribute('title') || option.textContent))
    .filter(Boolean)
}

function primarySelect(item: HTMLElement): HTMLElement | null {
  return item.querySelector<HTMLElement>('.atsx-select')
}

function primaryInput(item: HTMLElement): HTMLInputElement | HTMLTextAreaElement | null {
  return item.querySelector<HTMLInputElement | HTMLTextAreaElement>(
    'input.atsx-input:not([type="radio"]):not([type="checkbox"]):not([type="file"]),textarea.atsx-input',
  )
}

/** Classify only structures proven on the live Feishu application page. */
export function classifyFeishuControl(item: HTMLElement, label = fieldLabel(item)): FeishuControlType {
  if (item.querySelector('input[type="file"]')) return 'file'
  if (item.querySelector('.atsx-date-picker-period-month')) return 'month_range'
  const datePicker = item.querySelector<HTMLElement>('.atsx-date-picker')
  if (datePicker) {
    const placeholder = datePicker.querySelector<HTMLInputElement>('input')?.getAttribute('placeholder') || ''
    if (/^Y{4}$/i.test(placeholder)) return 'year'
    return /DD|日/i.test(placeholder) ? 'date' : 'month'
  }
  if (item.querySelector('.atsx-radio-group')) return 'radio'
  if (item.querySelector('.atsx-checkbox-wrapper')) return 'checkbox'
  const select = primarySelect(item)
  if (select) return select.matches('.atsx-select-combobox') || /学校|院校/.test(label) ? 'autocomplete' : 'select'
  if (item.querySelector('textarea.atsx-input')) return 'textarea'
  if (primaryInput(item)) return 'text'
  if (item.querySelector('.atsx-form-item-children')) return 'readonly'
  return 'unsupported'
}

function fieldPlaceholder(item: HTMLElement): string {
  const control = item.querySelector<HTMLInputElement | HTMLTextAreaElement>('input,textarea')
  return clean(control?.getAttribute('placeholder'))
}

function addButtonFor(section: HTMLElement, records: HTMLElement[]): HTMLElement | null {
  const candidate = records.length
    ? records.at(-1)?.querySelector<HTMLElement>('.formOperate-addBtn')
    : section.querySelector<HTMLElement>('.createFormSection-addBtn')
  if (!candidate || !isVisible(candidate) || !/^添加$/.test(clean(candidate.textContent))) return null
  return candidate
}

function scanSections(root: ScanRoot): ScannedSection[] {
  const form = formRoot(root)
  if (!form) return []
  const output: ScannedSection[] = []
  const containers = Array.from(form.querySelectorAll<HTMLElement>(':scope > .createFormSection-container'))
  for (const [index, container] of containers.entries()) {
    const section = container.firstElementChild as HTMLElement | null
    if (!section) continue
    const title = clean(section.querySelector('.createFormSection-title .createFormSection-text')?.textContent)
    if (!title) continue
    const key = sectionKey(section, title, index)
    const records = repeatableKeys.has(key)
      ? Array.from(section.querySelectorAll<HTMLElement>('.createFormSection-formList > .resumeEditForm-item')).filter(isVisible)
      : [section]
    output.push({ key, label: title, section, records, addButton: repeatableKeys.has(key) ? addButtonFor(section, records) : null })
  }
  return output
}

function fieldKey(section: FeishuSectionKey, recordIndex: number, occurrence: number, label: string): string {
  return `feishu:${section}:${recordIndex}:${occurrence}:${label}`
}

function collectFields(section: ScannedSection): FeishuFieldCapture[] {
  const fields: FeishuFieldCapture[] = []
  for (const [recordIndex, record] of section.records.entries()) {
    const occurrences = new Map<string, number>()
    for (const item of Array.from(record.querySelectorAll<HTMLElement>('.atsx-form-item'))) {
      if (!isVisible(item)) continue
      const label = fieldLabel(item)
      const occurrence = occurrences.get(label) || 0
      occurrences.set(label, occurrence + 1)
      const controlType = classifyFeishuControl(item, label)
      const mainControl = item.querySelector<HTMLElement>('input,textarea,[role="combobox"]')
      fields.push({
        fieldKey: fieldKey(section.key, recordIndex, occurrence, label),
        sectionKey: section.key,
        sectionLabel: section.label,
        recordIndex,
        label,
        occurrence,
        controlType,
        required: !!item.querySelector(':scope > .atsx-form-item-label .atsx-form-item-required'),
        placeholder: fieldPlaceholder(item),
        options: controlType === 'radio' ? radioOptions(item) : controlType === 'checkbox' ? ['true', 'false'] : [],
        sensitive: sensitivePattern.test(label),
        dataCy: item.getAttribute('data-cy') || mainControl?.getAttribute('data-cy') || '',
        variant: 'atsx-legacy',
      })
    }
  }
  if (section.key === 'work') {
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
        variant: 'atsx-legacy',
      })
    }
  }
  if (section.key === 'resume_upload' && fields.length === 0) {
    const uploadHost = section.section.querySelector<HTMLElement>('.uploadResume,.uploadPlaceholder,[class*="uploadResume"]')
    if (uploadHost && isVisible(uploadHost)) {
      const label = section.label || '附件简历'
      const hint = clean(section.section.textContent)
      const fileInput = section.section.querySelector<HTMLElement>('input[type="file"]')
      const schemaRequired = attachmentRequiredFromWebsiteInfo(section.section.ownerDocument)
      fields.push({
        fieldKey: fieldKey(section.key, 0, 0, label),
        sectionKey: section.key,
        sectionLabel: section.label,
        recordIndex: 0,
        label,
        occurrence: 0,
        controlType: 'file',
        required: schemaRequired ?? (/必填|required/i.test(hint) || !!section.section.querySelector('.atsx-form-item-required')),
        placeholder: '',
        options: [],
        sensitive: false,
        dataCy: fileInput?.getAttribute('data-cy') || 'resume_attachment',
      })
    }
  }
  return fields
}

/** Capture only structural metadata; live values are read during execution/readback. */
export function captureFeishuPage(root: ScanRoot): FeishuPageCapture {
  if (detectFormilyFeishuPage(root)) return captureFormilyFeishuPage(root)
  const sections: FeishuSectionCapture[] = []
  const fields: FeishuFieldCapture[] = []
  for (const section of scanSections(root)) {
    sections.push({
      sectionKey: section.key,
      label: section.label,
      recordCount: repeatableKeys.has(section.key) ? section.records.length : 1,
      addButtonId: section.addButton ? `feishu:${section.key}:add` : null,
    })
    const sectionFields = collectFields(section)
    if (repeatableKeys.has(section.key) && section.records.length === 0 && sectionFields.length === 0) continue
    fields.push(...sectionFields)
  }
  return { platform: 'feishu', variant: 'atsx-legacy', sectionCount: sections.length, fieldCount: fields.length, sections, fields }
}

function itemForField(record: HTMLElement, field: FeishuFieldCapture): HTMLElement | null {
  return Array.from(record.querySelectorAll<HTMLElement>('.atsx-form-item'))
    .filter(item => fieldLabel(item) === field.label)[field.occurrence] || null
}

/** Resolve a fresh DOM binding after React/Alibaba-style ATSX rerenders. */
export function resolveFeishuField(root: ScanRoot, locator: FeishuFieldLocator): FeishuFieldBinding | null {
  if (detectFormilyFeishuPage(root)) return resolveFormilyFeishuField(root, locator)
  const section = scanSections(root).find(item => item.key === locator.sectionKey)
  if (!section) return null
  const field = collectFields(section).find(item => item.fieldKey === locator.fieldKey)
  if (!field) return null
  if (field.sectionKey === 'resume_upload') {
    const upload = section.section.querySelector<HTMLElement>('input[type="file"]')
      || section.section.querySelector<HTMLElement>('.uploadResume,.uploadPlaceholder,[class*="uploadResume"]')
    return upload ? { field, item: section.section, element: upload } : null
  }
  if (field.label === '没有工作经历') {
    const checkbox = section.section.querySelector<HTMLElement>('.noExperience-container input[type="checkbox"]')
    return checkbox ? { field, item: checkbox.closest<HTMLElement>('.noExperience-container') || checkbox, element: checkbox, variant: 'atsx-legacy' } : null
  }
  const record = section.records[locator.recordIndex]
  if (!record) return null
  const item = itemForField(record, field)
  if (!item) return null
  const element = (
    item.querySelector<HTMLElement>('.atsx-date-picker-period-month') ||
    item.querySelector<HTMLElement>('.atsx-radio-group') ||
    item.querySelector<HTMLElement>('.atsx-select') ||
    item.querySelector<HTMLElement>('input,textarea') ||
    item.querySelector<HTMLElement>('.atsx-form-item-children')
  )
  return element ? { field, item, element, variant: 'atsx-legacy' } : null
}

/** Resolve the add control by section; empty sections use the section button, populated sections use the last row. */
export function resolveFeishuAddButton(root: ScanRoot, sectionKeyValue: FeishuSectionKey): HTMLElement | null {
  if (detectFormilyFeishuPage(root)) return resolveFormilyFeishuAddButton(root, sectionKeyValue)
  return scanSections(root).find(section => section.key === sectionKeyValue)?.addButton || null
}
