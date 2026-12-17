/** 文件作用：识别北森 Phoenix 申请表，并采集区块、记录、字段和控件类型。 */
import { visible, type ScanRoot } from '../../dom'

export const BEISEN_SECTION_LABELS = {
  resume_upload: '上传简历',
  delivery: '投递意向',
  basic: '个人信息',
  intent: '求职意向',
  education: '教育经历',
  internships: '实习经历',
  projects: '项目经历',
  awards: '获奖情况',
  certificates: '证书',
  additional: '附加信息',
  questions: '附加问题',
  resume_attachment: '简历附件',
  attachments: '附件',
} as const

export type BeisenSectionKey = keyof typeof BEISEN_SECTION_LABELS
export type BeisenControlType =
  | 'text'
  | 'textarea'
  | 'radio'
  | 'select'
  | 'multi_select'
  | 'dictionary'
  | 'area'
  | 'autocomplete'
  | 'day'
  | 'month'
  | 'file'
  | 'checkbox'
  | 'unsupported'

export type BeisenFieldCapture = {
  fieldKey: string
  sectionKey: BeisenSectionKey
  sectionLabel: string
  recordIndex: number
  label: string
  occurrence: number
  controlType: BeisenControlType
  required: boolean
  placeholder: string
  options: string[]
  sensitive: boolean
  semantic?: 'until_now'
}

export type BeisenSectionCapture = {
  sectionKey: BeisenSectionKey
  label: string
  recordCount: number
  addButtonId: string | null
  addButtonText: string | null
}

export type BeisenPageCapture = {
  platform: 'beisen'
  sectionCount: number
  fieldCount: number
  sections: BeisenSectionCapture[]
  fields: BeisenFieldCapture[]
}

export type BeisenFieldLocator = {
  fieldKey: string
  sectionKey: BeisenSectionKey
  recordIndex: number
  label: string
  occurrence: number
}

export type BeisenFieldBinding = {
  field: BeisenFieldCapture
  item: HTMLElement
  element: HTMLElement
  endInput?: HTMLInputElement
  startInput?: HTMLInputElement
}

type ScannedSection = {
  key: BeisenSectionKey
  label: string
  heading: HTMLElement
  container: HTMLElement
  records: HTMLElement[]
}

const labelToSection = new Map<string, BeisenSectionKey>(
  Object.entries(BEISEN_SECTION_LABELS).map(([key, label]) => [label, key as BeisenSectionKey]),
)

const dayLabels = new Set(['出生日期', '毕业时间', '预计报到时间', '获奖时间'])
const areaLabels = new Set(['家庭常驻地址', '籍贯'])
const sensitivePattern = /姓名|性别|出生|邮箱|手机|证件|地址|民族|籍贯|电话|身份证/

function clean(value: string | null | undefined): string {
  return String(value ?? '').replace(/\s+/g, ' ').trim()
}

function directText(element: Element): string {
  return clean(
    Array.from(element.childNodes)
      .filter(node => node.nodeType === 3)
      .map(node => node.textContent)
      .join(' '),
  )
}

function isElement(value: ScanRoot | Element): value is HTMLElement {
  return typeof (value as HTMLElement).matches === 'function'
}

/** Unit tests use minimal element doubles without layout; real pages must pass visibility filtering. */
function accessible(element: HTMLElement): boolean {
  return typeof element.getBoundingClientRect !== 'function' || visible(element)
}

/** 北森识别必须同时具备 Phoenix 表单根、字段标签和标准表单结构。 */
export function detectBeisenPage(root: ScanRoot): boolean {
  const formRoot = (isElement(root) && root.matches('.form-root'))
    ? root
    : root.querySelector<HTMLElement>('.form-root')
  if (!formRoot) return false
  const labels = root.querySelectorAll('.form-item--phoenix .form-item__text').length
  const controls = root.querySelectorAll('.phoenix-select,.phoenix-input,.phoenix-textarea,.phoenix-radio-group').length
  const standardForms = root.querySelectorAll('.ux-standard-form > .form').length
  return labels > 0 && controls > 0 && standardForms > 0
}

export function sectionKeyForLabel(label: string): BeisenSectionKey | null {
  return labelToSection.get(clean(label)) || null
}

function scanSections(root: ScanRoot): ScannedSection[] {
  const candidates = new Set<HTMLElement>()
  if (isElement(root) && root.matches('.form-root')) {
    if (root.matches('div') && directText(root) && labelToSection.has(directText(root))) candidates.add(root)
  }
  for (const element of root.querySelectorAll<HTMLElement>('.form-root, .form-root div')) {
    if (element.closest('[class*="STAnchor"]')) continue
    const key = labelToSection.get(directText(element))
    if (!key || element.children.length > 0) continue
    if (!element.parentElement) continue
    candidates.add(element)
  }

  const output: ScannedSection[] = []
  for (const heading of candidates) {
    const label = directText(heading)
    const key = labelToSection.get(label)
    const container = heading.parentElement as HTMLElement | null
    if (!key || !container) continue
    if (output.some(section => section.heading === heading)) continue
    const directForms = Array.from(container.querySelectorAll<HTMLElement>('.ux-standard-form > .form'))
    const fallback = Array.from(container.querySelectorAll<HTMLElement>('.form'))
    if (!accessible(container)) continue
    const records = (directForms.length ? directForms : fallback)
      .filter(form => accessible(form) && !!form.querySelector('.form-item,.ux-standard-form'))
    output.push({ key, label, heading, container, records })
  }
  return output
}

function fieldLabel(item: HTMLElement): string {
  const text = clean(item.querySelector('.form-item__text')?.textContent)
  if (text) return text
  const control = item.querySelector<HTMLInputElement | HTMLTextAreaElement>('input,textarea')
  return clean(control?.getAttribute('placeholder')) || clean(control?.getAttribute('name')) || '未命名字段'
}

function fieldPlaceholder(item: HTMLElement): string {
  const control = item.querySelector<HTMLInputElement | HTMLTextAreaElement>('input,textarea')
  return clean(control?.getAttribute('placeholder')) || clean(item.querySelector('.phoenix-select__placeHolder')?.textContent)
}

/** 日期组件复用 phoenix-select 外壳，日历图标是当前版本的稳定结构信号。 */
export function isBeisenDateShell(item: HTMLElement): boolean {
  return !!item.querySelector('use[href*="date_time_picker"], path[id*="date_time_picker"], [id*="date_time_picker"]')
}

type RuntimeFiber = {
  memoizedProps?: Record<string, unknown>
  pendingProps?: Record<string, unknown>
  return?: RuntimeFiber
}

/** 读取已渲染日期控件的运行时配置；拿不到时再由标签兜底，避免同一日期壳靠公司或租户特判。 */
function runtimeDatePrecision(item: HTMLElement): 'day' | 'month' | undefined {
  const shell = item.querySelector<HTMLElement>('.phoenix-select')
  if (!shell) return undefined
  const record = shell as unknown as Record<string, unknown>
  const key = Object.getOwnPropertyNames(record)
    .find(name => name.startsWith('__reactInternalInstance$') || name.startsWith('__reactFiber$'))
  if (!key) return undefined
  let fiber = record[key] as RuntimeFiber | undefined
  for (let depth = 0; fiber && depth < 30; depth++, fiber = fiber.return) {
    const props = fiber.memoizedProps || fiber.pendingProps
    if (!props) continue
    const type = typeof props.dateTimeType === 'string' ? props.dateTimeType.toLowerCase() : ''
    const format = typeof props.data_format === 'string' ? props.data_format.toLowerCase() : ''
    if (type === 'date' || type === 'datetime' || format.includes('dd')) return 'day'
    if (type === 'month' || type === 'years' || type === 'year' || /y{4}\/m{2}$/.test(format)) return 'month'
  }
  return undefined
}

/** 根据已确认的真实 DOM 结构分类控件，不依赖 styled-components 哈希类名。 */
export function classifyBeisenField(item: HTMLElement, label = fieldLabel(item)): BeisenControlType {
  if (item.querySelector('input[type="file"]') || item.querySelector('.file-uploader__wrapper')) return 'file'
  if (item.querySelector('.phoenix-radio-group')) return 'radio'
  if (item.querySelector('.phoenix-auto-complete-container')) return 'autocomplete'
  if (item.querySelector('.phoenix-textarea')) return 'textarea'
  const select = item.querySelector<HTMLElement>('.phoenix-select')
  if (select) {
    if (areaLabels.has(label)) return 'area'
    if (label === '民族') return 'dictionary'
    if (select.matches('.phoenix-select--multi') || select.classList.contains('phoenix-select--multi')) return 'multi_select'
    if (isBeisenDateShell(item)) return runtimeDatePrecision(item) || (dayLabels.has(label) ? 'day' : 'month')
    return 'select'
  }
  if (item.querySelector('.phoenix-input')) return 'text'
  return 'unsupported'
}

function radioOptions(item: HTMLElement): string[] {
  return Array.from(item.querySelectorAll<HTMLElement>('.phoenix-radio__radio-text'))
    .map(element => clean(element.getAttribute?.('label') || element.getAttribute?.('title') || element.textContent))
    .filter(Boolean)
}

function addButtonFor(container: HTMLElement): HTMLElement | null {
  const button = container.querySelector<HTMLElement>('[id$="_addButton"]')
  if (!button || !/^添加/.test(clean(button.textContent))) return null
  return button
}

/** Resolve a repeat-section add button by platform section and captured ID. */
export function resolveBeisenAddButton(
  root: ScanRoot,
  sectionKey: BeisenSectionKey,
  addButtonId: string,
): HTMLElement | null {
  const section = scanSections(root).find(item => item.key === sectionKey)
  const button = section ? addButtonFor(section.container) : null
  return button?.id === addButtonId ? button : null
}

function fieldKey(section: BeisenSectionKey, recordIndex: number, occurrence: number, label: string): string {
  return `beisen:${section}:${recordIndex}:${occurrence}:${label}`
}

function untilNowCheckbox(form: HTMLElement): HTMLElement | null {
  return Array.from(form.querySelectorAll<HTMLElement>('.phoenix-checkbox'))
    .find(element => clean(element.textContent) === '至今') || null
}

function fieldItemByLabel(form: HTMLElement, label: string): HTMLElement | null {
  return Array.from(form.querySelectorAll<HTMLElement>('.form-item'))
    .find(item => fieldLabel(item) === label) || null
}

function collectRecordFields(
  form: HTMLElement,
  sectionKey: BeisenSectionKey,
  sectionLabel: string,
  recordIndex: number,
): BeisenFieldCapture[] {
  const fields: BeisenFieldCapture[] = []
  const occurrences = new Map<string, number>()
  for (const item of Array.from(form.querySelectorAll<HTMLElement>('.form-item'))) {
    if (!accessible(item)) continue
    const label = fieldLabel(item)
    const occurrence = occurrences.get(label) || 0
    occurrences.set(label, occurrence + 1)
    const controlType = classifyBeisenField(item, label)
    fields.push({
      fieldKey: fieldKey(sectionKey, recordIndex, occurrence, label),
      sectionKey,
      sectionLabel,
      recordIndex,
      label,
      occurrence,
      controlType,
      required: !!item.querySelector('.form-item__required'),
      placeholder: fieldPlaceholder(item),
      options: controlType === 'radio' ? radioOptions(item) : [],
      sensitive: sensitivePattern.test(label),
    })
  }

  const until = untilNowCheckbox(form)
  if (until) {
    const label = '至今'
    const occurrence = occurrences.get(label) || 0
    fields.push({
      fieldKey: fieldKey(sectionKey, recordIndex, occurrence, label),
      sectionKey,
      sectionLabel,
      recordIndex,
      label,
      occurrence,
      controlType: 'checkbox',
      required: false,
      placeholder: '',
      options: ['false', 'true'],
      sensitive: false,
      semantic: 'until_now',
    })
  }
  return fields
}

/** 采集只返回结构化元数据；字段当前值由执行器在回读阶段读取。 */
export function captureBeisenPage(root: ScanRoot): BeisenPageCapture {
  const sections: BeisenSectionCapture[] = []
  const fields: BeisenFieldCapture[] = []
  for (const section of scanSections(root)) {
    const button = addButtonFor(section.container)
    sections.push({
      sectionKey: section.key,
      label: section.label,
      recordCount: section.records.length,
      addButtonId: button?.id || null,
      addButtonText: button ? clean(button.textContent) : null,
    })
    for (const [recordIndex, form] of section.records.entries()) {
      fields.push(...collectRecordFields(form, section.key, section.label, recordIndex))
    }
  }
  return {
    platform: 'beisen',
    sectionCount: sections.length,
    fieldCount: fields.length,
    sections,
    fields,
  }
}

/** 执行器用稳定定位信息重新定位字段，避免把 DOM 节点写进 PageSnapshot。 */
export function resolveBeisenField(root: ScanRoot, locator: BeisenFieldLocator): BeisenFieldBinding | null {
  const section = scanSections(root).find(item => item.key === locator.sectionKey)
  const form = section?.records[locator.recordIndex]
  if (!section || !form) return null
  const field = collectRecordFields(form, section.key, section.label, locator.recordIndex)
    .find(item => item.fieldKey === locator.fieldKey)
  if (!field) return null

  if (field.semantic === 'until_now') {
    const checkbox = untilNowCheckbox(form)
    if (!checkbox) return null
    const startInput = fieldItemByLabel(form, '开始时间')?.querySelector<HTMLInputElement>('input.phoenix-select__input') || undefined
    const endInput = fieldItemByLabel(form, '结束时间')?.querySelector<HTMLInputElement>('input.phoenix-select__input') || undefined
    return { field, item: checkbox, element: checkbox, startInput, endInput }
  }

  const item = Array.from(form.querySelectorAll<HTMLElement>('.form-item'))
    .filter(candidate => fieldLabel(candidate) === locator.label)[locator.occurrence]
  if (!item) return null
  const element = (
    item.querySelector<HTMLElement>('.phoenix-radio-group') ||
    item.querySelector<HTMLElement>('.phoenix-select') ||
    item.querySelector<HTMLElement>('input,textarea') ||
    item.querySelector<HTMLElement>('.file-uploader__wrapper')
  )
  if (!element) return null
  return { field, item, element }
}

/** 展示文本会重复嵌套，先合并连续重复片段再用于回读比较。 */
export function collapseRepeatedText(value: string): string {
  const text = clean(value)
  if (!text) return ''
  for (let size = 1; size <= Math.floor(text.length / 2); size++) {
    if (text.length % size !== 0) continue
    const unit = text.slice(0, size)
    if (unit.repeat(text.length / size) === text) return unit
  }
  return text
}

function selectDisplay(element: HTMLElement): string {
  const tags = Array.from(element.querySelectorAll<HTMLElement>('.phoenix-select__tag'))
    .map(tag => clean(tag.getAttribute?.('label') || tag.getAttribute?.('title') || tag.textContent))
    .filter(Boolean)
  if (tags.length) return tags.join(' / ')
  const content = element.querySelector<HTMLElement>('.phoenix-select__content')
  return collapseRepeatedText(content?.getAttribute?.('label') || content?.getAttribute?.('title') || content?.textContent || '')
}

/** 仅在执行和回读阶段读取字段值；分析快照不得导出这些值。 */
export function readBeisenField(binding: BeisenFieldBinding): string {
  const { field, element } = binding
  if (field.semantic === 'until_now') {
    return binding.endInput?.disabled ? 'true' : 'false'
  }
  if (field.controlType === 'text' || field.controlType === 'textarea' || field.controlType === 'autocomplete') {
    return (element as HTMLInputElement | HTMLTextAreaElement).value
  }
  if (field.controlType === 'radio') {
    return clean(element.querySelector('.phoenix-radio--checked .phoenix-radio__radio-text')?.textContent)
  }
  if (field.controlType === 'multi_select' || field.controlType === 'select' || field.controlType === 'dictionary' || field.controlType === 'area' || field.controlType === 'day' || field.controlType === 'month') {
    return selectDisplay(element)
  }
  if (field.controlType === 'file') {
    const input = element.matches('input[type="file"]') ? element as HTMLInputElement : element.querySelector<HTMLInputElement>('input[type="file"]')
    return String(input?.files?.length || 0)
  }
  return ''
}
