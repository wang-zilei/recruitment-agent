/** 文件作用：浏览器插件模块，负责招聘页面识别、结构采集、本地填写和回读。 */
import { repeatableKeys, type FieldSnapshot, type PageSnapshot, type PageOption, type RepeatableKey, type FieldResult } from '@recruitment/contracts'
import { groupLabels, isPlaceholderOption } from '@recruitment/profile'
import { contexts, controlDisabled, controlSelector, labelEvidenceOf, labelOf, labelText, ownerWindow, visible, type ScanRoot } from './dom'
import { forbiddenControl, safeAddButton, safeField, safePageUrl } from './safety'
import { calendarPrecision, readonlyPicker } from './genericInteraction'
import { addButtons, genericSections, hasSavedEntries, newRecordDialog, sectionKey } from './genericSections'
import { regionComponent } from './genericAddress'

export type CaptureAdapter = {
  platform: PageSnapshot['page']['platform']
  controlSelector: string
  sectionSelector: string
  recordSelector: string
  headingSelector: string
  selectShellSelector: string
  optionSelector: string
  popupSelector: string
  selectedValueSelector: string
  skipControl?(element: HTMLElement): boolean
  dateGroupOwner?(element: HTMLElement): HTMLElement | null
  dateGroupContainer?(element: HTMLElement): HTMLElement
  groupKey?(element: Element): RepeatableKey | null
  dateGroup?(element: HTMLElement): { members: HTMLElement[]; ongoing?: HTMLInputElement; fullDate?: boolean } | null
  controlType?(element: HTMLElement, label: string): FieldSnapshot['controlType'] | null
  label?(element: HTMLElement, label: string): string
  labelAlias?(element: HTMLElement, label: string): string | undefined
  required?(element: HTMLElement, label: string): boolean
  adapterId?(element: HTMLElement, type: FieldSnapshot['controlType'], label: string): FieldSnapshot['adapterId']
  dictionary?(element: HTMLElement, label: string, type: FieldSnapshot['controlType']): boolean
}

export const genericCaptureAdapter: CaptureAdapter = {
  platform: 'generic',
  controlSelector,
  sectionSelector: '[data-repeat-group],section,fieldset,[role="group"],.experience-section,.form-section,.resume-section,.form-block,.resume-module',
  recordSelector: '.record,.experience-item,.record-item,.model_list,fieldset,.record-card,.experience-card,tr',
  headingSelector: ':scope > legend,:scope > h2,:scope > h3,:scope > header,:scope > .section-title,:scope > [class*="title"]',
  selectShellSelector: '[role="combobox"],[aria-haspopup="dialog"],.ant-select,.ant-cascader,.ant-picker,.el-select,.el-cascader,.el-date-editor,.next-select,.ivu-select,.layui-select,.mat-select,.p-dropdown,.nz-select,.v-select',
  optionSelector: '[role="option"],.ant-select-item-option,.ant-cascader-menu-item,.ant-picker-cell,.el-select-dropdown__item,.el-cascader-node,.el-cascader__suggestion-item,.el-date-table td,.next-menu-item,.ivu-select-item,.layui-layer li,.mat-option,.p-dropdown-item,.nz-option-item,.v-list-item',
  popupSelector: '[role="listbox"],[role="dialog"],dialog[open],.ant-select-dropdown,.ant-cascader-dropdown,.ant-picker-dropdown,.el-select-dropdown,.el-cascader__dropdown,.el-picker-panel,.next-overlay-wrapper,.ivu-select-dropdown,.layui-layer,.mat-select-panel,.p-dropdown-panel,.nz-select-dropdown,.v-menu',
  selectedValueSelector: '.ant-select-selection-item,.ant-cascader-picker-label,.ant-picker-input input,.el-select__selected-item,.el-select__tags,.el-cascader__label,.el-range-input,.next-select-values,.ivu-select-selected-value,.mat-mdc-select-value-text,.p-dropdown-label,.nz-select-selection-item,.v-select__selection,[data-selected-label]',
  dateGroup: genericDateGroup,
  dateGroupContainer: element => element.closest<HTMLElement>(dateRangeRowSelector) || element,
  label(element, fallback) {
    if (!element.matches?.('input[type="radio"],input[type="checkbox"],[role="radio"],[role="checkbox"]')) return fallback
    const row = element.closest('.form-item,.form-group,.ant-form-item,.el-form-item,.mtd-form-item,[data-field],.field,[role="group"],[role="radiogroup"]')
    const prompt = row?.querySelector('label:not(:has(input)),.label,.ant-form-item-label,.el-form-item__label,.form-item__text,[class*="label" i],[class*="title" i]')
    const text = prompt ? labelText(prompt) : ''
    return text || fallback
  },
}

export type FieldBinding = { field: FieldSnapshot; element: HTMLElement; members: HTMLElement[]; ongoing?: HTMLInputElement; options: Map<string, HTMLElement>; scope: ScanRoot; selectShellSelector?: string; selectedValueSelector?: string; dateGroup?: boolean; dictionary?: boolean }
export type GroupBinding = { groupId: string; key: RepeatableKey; element: HTMLElement; records: HTMLElement[]; button: HTMLElement | null }
const aliases: Record<RepeatableKey, RegExp> = {
  education: /教育|学历|education/i, work: /工作|任职|employment|work\s*experience/i, internships: /实习|internship/i,
  projects: /项目|project/i, campusActivities: /校内活动|校园活动|社团|campus\s*activit|student\s*activit/i,
  papers: /论文|期刊|paper|publication/i,
  patents: /专利|发明|软著|软件著作权|知识产权|patent|invention|copyright/i,
  certificates: /证书|资格认证|职业资格|执业资格|certificate|credential|license/i,
  languages: /语言|英语等级|英语分数|language/i, portfolio: /作品|portfolio/i,
  awards: /荣誉|奖励|奖项|竞赛|比赛|奖学金|荣誉称号|award|honor/i,
}
const recordGatePattern = /(?:是否|有无)(?:具备|具有|有|存在|拥有|参加过)?(?:相关)?(?:教育|工作|实习|项目)?(?:经历|经验)/i


function stableId(prefix: string, signature: string): string {
  let hash = 2166136261
  for (let i = 0; i < signature.length; i++) hash = Math.imul(hash ^ signature.charCodeAt(i), 16777619)
  return `${prefix}_${(hash >>> 0).toString(36)}`
}


/** A record gate controls whether a repeatable group's detail fields should render. */
export function isRecordGateLabel(label: string): boolean {
  return recordGatePattern.test(label.replace(/[\s*：:]/g, ''))
}


export function canonicalGroup(element: Element, adapter: CaptureAdapter = genericCaptureAdapter): RepeatableKey | null {
  const adapted = adapter.groupKey?.(element)
  if (adapted) return adapted
  const key = element.getAttribute('data-repeat-group') || element.getAttribute('data-section')
  if (repeatableKeys.includes(key as RepeatableKey)) return key as RepeatableKey
  const heading = element.getAttribute('aria-label') || element.querySelector(adapter.headingSelector)?.textContent || ''
  if (adapter.platform === 'generic' && sectionKey(heading)) return sectionKey(heading)!

  return (['internships', ...repeatableKeys.filter(key => key !== 'internships')] as RepeatableKey[]).find(key => aliases[key].test(heading)) || null
}


function recordContainers(element: HTMLElement, adapter: CaptureAdapter): HTMLElement[] {
  const explicit = Array.from(element.querySelectorAll<HTMLElement>('[data-record-index]')).filter(record => !record.parentElement?.closest('[data-record-index]') && record.closest('[data-repeat-group]') === element)
  const candidates = Array.from(element.querySelectorAll<HTMLElement>(adapter.recordSelector)).filter(record => isRecordContainer(record, adapter))
  const merged = [...new Set([...explicit, ...candidates])]
  if (merged.length) return merged
  const repeated = repeatedRecordContainers(element, adapter)
  if (repeated.length) return repeated
  return element.querySelector(adapter.controlSelector) ? [element] : []
}

/** 先找明确的记录边界，再按同一层兄弟卡片共同的字段识别。隐藏模板和控件内部输入框不计数。 */
function genericRecords(section: HTMLElement, adapter: CaptureAdapter, buttons: HTMLElement[] = []): HTMLElement[] {
  const controls = Array.from(section.querySelectorAll<HTMLElement>(adapter.controlSelector)).filter(control =>
    !buttons.includes(control) && !control.matches('[type="hidden"],[type="submit"],[type="button"]:not([role="combobox"]):not([aria-haspopup="dialog"])') && !control.closest('[role="dialog"],dialog') &&
    !control.parentElement?.closest(adapter.selectShellSelector) && visible(control))
  const outer = (selector: string) => Array.from(section.querySelectorAll<HTMLElement>(selector)).filter(node =>
    visible(node) && !node.parentElement?.closest(selector) && controls.some(control => node.contains(control)))
  const indexed = outer('[data-record-index]')
  if (indexed.length) return indexed
  const cards = outer('.record,.experience-item,.record-item,.model_list,.record-card,.experience-card')
  if (cards.length) return cards
  if (!controls.length) return []
  const labels = new Map(controls.map(control => [control, labelOf(control).replace(/\[\d+\]/g, '[]')]))
  // 只聚合控件的祖先，避免在大表单内对每个节点重复扫描整棵子树。
  const members = new Map<HTMLElement, Set<string>>()
  for (const [control, label] of labels) {
    if (!label) continue
    for (let node = control.parentElement; node && node !== section; node = node.parentElement) {
      if (!members.has(node)) members.set(node, new Set())
      members.get(node)!.add(label)
    }
  }
  const siblings = new Map<HTMLElement, HTMLElement[]>()
  for (const [node, names] of members) {
    if (names.size < 2 || !node.parentElement || node.matches('.date-range,.inline,[role="radiogroup"]')) continue
    const parent = node.parentElement
    if (!siblings.has(parent)) siblings.set(parent, [])
    siblings.get(parent)!.push(node)
  }
  for (const [parent, items] of siblings) {
    if (items.length < 2 || (parent !== section && !controls.every(control => parent.contains(control)))) continue
    const common = [...members.get(items[0])!].filter(name => items.every(item => members.get(item)!.has(name)))
    if (common.length >= 2) return items
  }
  return [section]
}


/** 平台无关的记录识别：同一父节点下结构相同、且都承载多个控件的重复兄弟节点。 */
function repeatedRecordContainers(section: HTMLElement, adapter: CaptureAdapter): HTMLElement[] {
  let best: HTMLElement[] = []
  for (const parent of [section, ...Array.from(section.children) as HTMLElement[]]) {
    const groups = new Map<string, HTMLElement[]>()
    for (const child of Array.from(parent.children) as HTMLElement[]) {
      if (child.closest('[data-recruitment-ui]') || !isRecordContainer(child, adapter)) continue
      const controls = child.querySelectorAll(adapter.controlSelector).length
      if (!child.querySelector('form') && controls < 3) continue
      const signature = `${child.tagName}.${child.className}`
      groups.set(signature, [...(groups.get(signature) || []), child])
    }
    for (const items of groups.values()) if (items.length >= 2 && items.length > best.length) best = items
  }
  return best
}

/** A blank Moka conditional record is valid with only its record-gate control. */
export function isRecordContainer(record: HTMLElement, adapter: CaptureAdapter = genericCaptureAdapter): boolean {
  if (record.matches('.date-range,.inline') || record.querySelector('.record,.record-item,.experience-item,.model_list')) return false
  const controls = record.querySelectorAll<HTMLElement>('input,select,textarea,[role="combobox"]')
  if (controls.length >= 2) return true
  return Array.from(record.querySelectorAll<HTMLElement>(adapter.controlSelector)).some(element => {
    const label = adapter.label?.(element, labelOf(element)) ?? labelOf(element)
    return isRecordGateLabel(label)
  })
}


/** Date semantics require both the component count and a range label. */
export function compoundDateType(label: string, count: number, fullDate = false): FieldSnapshot['controlType'] {
  if (count === 2 && fullDate) return 'date_range'
  if (count === 4 && /在校|就读|起止|范围|工作时间|实习时间|项目时间/.test(label)) return 'date_range'
  if (count === 2) return 'month'
  if (count === 3) return 'date'
  return 'readonly'
}


/** Two single-date editors inside one labelled row are a full-date range, not a month pair. */
const dateRangeRowSelector = '.el-form-item,.ant-form-item,.form-item,.form-group,.field,[data-field]'
const dateRangeLabelPattern = /起止|时间范围|在校|就读|工作时间|实习时间|项目时间|活动时间|期间|date\s*range|period/i
const singleDateSelector = '.el-date-editor,.ant-picker'
const rangeDateSelector = '.el-date-editor--daterange,.ant-picker-range'


function genericDateGroup(element: HTMLElement): { members: HTMLElement[]; ongoing?: HTMLInputElement; fullDate?: boolean } | null {
  if (!element.matches(singleDateSelector) || element.matches(rangeDateSelector)) return null
  const row = element.closest<HTMLElement>(dateRangeRowSelector)
  if (!row) return null
  const label = (row.querySelector('.el-form-item__label,.ant-form-item-label,label,.label,.field-label')?.textContent || '').trim()
  if (!dateRangeLabelPattern.test(label)) return null
  const members = Array.from(row.querySelectorAll<HTMLElement>(singleDateSelector)).filter(member => !member.matches(rangeDateSelector))
  if (members.length !== 2) return null
  const ongoing = Array.from(row.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')).find(box => /至今|现在|present|ongoing|current/i.test(`${box.closest('label')?.textContent || ''} ${box.getAttribute('aria-label') || ''}`))
  return { members, ...(ongoing ? { ongoing } : {}), fullDate: true }
}


function controlType(element: Element, label: string, adapter: CaptureAdapter = genericCaptureAdapter): FieldSnapshot['controlType'] {
  const type = element.getAttribute('type')?.toLowerCase() || ''
  if (type === 'file') return 'file'
  if (/captcha|验证码|短信码|校验码|验证代码/i.test(`${label} ${element.getAttribute('name')}`)) return 'captcha'
  if (/consent|terms|同意|条款|隐私协议/i.test(`${label} ${element.getAttribute('name')}`)) return 'consent'
  const picker = adapter.platform === 'generic' && readonlyPicker(element)
  if (forbiddenControl(element, label) || (element.hasAttribute('readonly') && !picker) || controlDisabled(element)) return 'readonly'
  if (element.matches('[data-date-range],.ant-picker-range,.el-date-editor--daterange')) return 'date_range'
  if (adapter.platform === 'generic') {
    const precision = calendarPrecision(element, label)
    if (precision === 'year' && element.matches(singleDateSelector)) return 'search_select'
    if (precision === 'month' && element.matches(singleDateSelector)) return 'month'
    if (precision && element.matches('input:not([readonly]):not([aria-controls]):not([aria-haspopup]):not([role])') &&
      ['', 'text', 'number', 'date', 'month'].includes(type)) return precision === 'date' ? 'date' : 'month'
  }
  if (element.matches(singleDateSelector)) return 'date'
  if (element.matches(adapter.selectShellSelector) || picker || (adapter.platform === 'generic' && element.matches('input[aria-haspopup="listbox"],input[aria-autocomplete="list"][aria-controls]'))) {
    if (Array.from(element.querySelectorAll('input,textarea')).some(input => ['password', 'file'].includes(input.getAttribute('type') || ''))) return 'readonly'
    return /地区|籍贯|所在地|居地|region|location/i.test(label) ? 'cascade' : 'search_select'
  }
  if (element.getAttribute('role') === 'combobox' || element.getAttribute('aria-haspopup') === 'dialog') {
    if (Array.from(element.querySelectorAll('input,textarea,select')).some(input => forbiddenControl(input, label))) return 'readonly'
    if (element.hasAttribute('data-cascade') || /地区|籍贯|所在地|居地|region|location/i.test(label)) return 'cascade'
    return element.getAttribute('aria-haspopup') === 'dialog' ? 'popup' : 'search_select'
  }
  if (element.tagName === 'SELECT') return 'select'
  if (element.tagName === 'TEXTAREA') return 'textarea'
  // 独立的可编辑日期框可能只有“请选择日期”提示，并没有任何候选弹层。
  if (adapter.platform === 'generic' && element.tagName === 'INPUT' && (!type || type === 'text') &&
    !element.matches('[aria-controls],[aria-haspopup],[aria-autocomplete],[list]') &&
    /日期|生日|\bdate\b/i.test(label) && /选择日期|choose date|select date/i.test(element.getAttribute('placeholder') || '')) return 'date'
  if (element.tagName === 'INPUT' && (!type || ['text', 'search'].includes(type))
    && /请选择|选择日期|选择时间|select|choose/i.test(`${label} ${element.getAttribute('placeholder') || ''} ${element.getAttribute('aria-label') || ''}`)) return 'popup'
  if (type === 'radio' || element.getAttribute('role') === 'radiogroup' || element.getAttribute('role') === 'radio') return 'radio'
  if (type === 'checkbox' || element.getAttribute('role') === 'checkbox') return 'checkbox'
  if (type === 'date' || type === 'month') return type
  return 'text'
}


function controlText(element: HTMLElement, selectShellSelector = genericCaptureAdapter.selectShellSelector, selectedValueSelector = genericCaptureAdapter.selectedValueSelector): string {
  if (element.tagName === 'INPUT' || element.tagName === 'TEXTAREA' || element.tagName === 'SELECT') return (element as HTMLInputElement).value.trim()
  if (element.matches(selectShellSelector)) {
    const selected = element.querySelector(selectedValueSelector)
    const readonly = element.querySelector<HTMLInputElement>('input[readonly]')
    const nested = element.querySelector<HTMLInputElement>('input:not([type="file"]):not([type="password"])')
    const selectedText = selected?.getAttribute('data-selected-label') || selected?.getAttribute('label') || selected?.getAttribute('title') || selected?.textContent?.trim() || ''
    if (selectShellSelector === genericCaptureAdapter.selectShellSelector) {
      const label = element.getAttribute('data-selected-label') || element.getAttribute('aria-valuetext') || selectedText
      if (/^(?:请选择.*|please select.*|select|choose)$/i.test(label.trim())) return (readonly?.value || nested?.value || '').trim()
      if (label) return label.trim()
      if (element.matches('button[role="combobox"],[role="combobox"]:not(:has(input))')) {
        const text = Array.from(element.childNodes).filter(node => node.nodeType === 3).map(node => node.textContent).join('').trim()
        if (text && !/^(?:请选择.*|please select.*|select|choose)$/i.test(text)) return text
      }
      return (selectedText || element.getAttribute('aria-valuetext') || element.getAttribute('data-value') || readonly?.value || nested?.value || '').trim()
    }
    // 非通用壳（如 Moka）的搜索输入只是查询词，不能把它当成已选值。
    return (selectedText || element.getAttribute('aria-valuetext') || element.getAttribute('data-value') || readonly?.value || '').trim()
  }
  return (element.getAttribute('data-value') || element.getAttribute('aria-valuetext') || element.textContent || '').trim()
}


function dateRangeText(members: HTMLElement[], selectShellSelector = genericCaptureAdapter.selectShellSelector, selectedValueSelector = genericCaptureAdapter.selectedValueSelector): string {
  const values = members.map(member => controlText(member, selectShellSelector, selectedValueSelector))
  if (values.length < 4) return values.join(' / ')
  const joinMonth = (year: string, month: string) => {
    const normalizedYear = year.replace(/年$/, '').trim()
    const normalizedMonth = month.replace(/月$/, '').trim()
    if (/^至今$|^present$/i.test(normalizedYear)) return normalizedYear
    if (!normalizedMonth) return normalizedYear
    if (/^\d{4}[-/.]\d{1,2}$/.test(normalizedYear)) return normalizedYear
    const monthNumber = Number(normalizedMonth)
    return normalizedYear && Number.isFinite(monthNumber) ? `${normalizedYear}-${String(monthNumber).padStart(2, '0')}` : [normalizedYear, normalizedMonth].filter(Boolean).join('-')
  }
  return `${joinMonth(values[0], values[1])} / ${joinMonth(values[2], values[3])}`
}

/** Records occupancy as a boolean so existing page values are never exported. */
function controlOccupied(type: FieldSnapshot['controlType'], element: HTMLElement, members: HTMLElement[], adapter: CaptureAdapter = genericCaptureAdapter): boolean {
  if (type === 'radio' || type === 'checkbox' || type === 'consent') return members.some(member => member.tagName === 'INPUT' ? (member as HTMLInputElement).checked : member.getAttribute('aria-checked') === 'true')
  if (type === 'select') {
    const select = element as HTMLSelectElement
    const option = select.selectedIndex >= 0 ? select.options[select.selectedIndex] : undefined
    return !!option && !isPlaceholderOption({ id: '', label: option.label, value: option.value })
  }
  if (type === 'date_range') return members.some(member => controlText(member, adapter.selectShellSelector, adapter.selectedValueSelector).trim() !== '')
  return controlText(element, adapter.selectShellSelector, adapter.selectedValueSelector).trim() !== ''
}


export function readBinding(binding: FieldBinding): string {
  if (!safeField(binding.field) || forbiddenControl(binding.element, binding.field.label) || binding.members.some(member => forbiddenControl(member, binding.field.label))) return ''
  const { element, members, field } = binding
  if (field.controlType === 'date_range') {
    const value = dateRangeText(members, binding.selectShellSelector || genericCaptureAdapter.selectShellSelector, binding.selectedValueSelector || genericCaptureAdapter.selectedValueSelector)
    return (binding.ongoing?.checked ? `${value.split(' / ')[0]} / 至今` : value).slice(0, 12000)
  }
  if (binding.dateGroup) return members.map(member => controlText(member, binding.selectShellSelector || genericCaptureAdapter.selectShellSelector, binding.selectedValueSelector || genericCaptureAdapter.selectedValueSelector)).map(value => value.replace(/[年月日]$/, '').trim()).map((value, index) => index && value ? value.padStart(2, '0') : value).join('-')
  if (element.matches(binding.selectShellSelector || genericCaptureAdapter.selectShellSelector)) return controlText(element, binding.selectShellSelector || genericCaptureAdapter.selectShellSelector, binding.selectedValueSelector || genericCaptureAdapter.selectedValueSelector).slice(0, 12000)
  if (field.controlType === 'checkbox' && members.length === 1) return String(element.tagName === 'INPUT' ? (element as HTMLInputElement).checked : element.getAttribute('aria-checked') === 'true')
  if (field.controlType === 'radio' || field.controlType === 'checkbox') return members.filter(member => member.tagName === 'INPUT' ? (member as HTMLInputElement).checked : member.getAttribute('aria-checked') === 'true').map(member => member.getAttribute('value') || labelOf(member)).join(' / ')
  if (element.tagName === 'INPUT' || element.tagName === 'TEXTAREA' || element.tagName === 'SELECT') return (element as HTMLInputElement).value.slice(0, 12000)
  return controlText(element).slice(0, 12000)
}


export class PageCapture {
  fields = new Map<string, FieldBinding>()
  groups = new Map<string, GroupBinding>()
  gates = new Map<string, FieldBinding[]>()
  private snapshot?: PageSnapshot
  private recentAdd?: { group: GroupBinding; controls: string | null; tree: Document | ShadowRoot }
  private editor?: { groupId: string; element: HTMLElement }
  private openedSection = new Map<HTMLElement, RepeatableKey>()
  constructor(readonly root: ScanRoot, readonly adapter: CaptureAdapter = genericCaptureAdapter) {}

  /** 仅在执行器点击已验证的新增按钮后、等待记录期间允许关联新弹窗。 */
  observeNewRecord(group?: GroupBinding) {
    if (group) this.openedSection.set(group.element, group.key)
    this.recentAdd = group && group.button ? { group, controls: group.button.getAttribute('aria-controls'), tree: group.button.getRootNode() as Document | ShadowRoot } : undefined
  }

  get activeEditor() {
    return this.editor && visible(this.editor.element) ? this.editor : undefined
  }

  /** 计划生成到实际执行之间，用户或联动逻辑可能已经填入了值。 */
  occupiedNow(fieldId: string): boolean {
    const binding = this.resolve(fieldId)
    return !!binding && controlOccupied(binding.field.controlType, binding.element, binding.members, this.adapter)
  }


  capture(): PageSnapshot {
    this.fields.clear()
    this.groups.clear()
    this.gates.clear()
    const walked = contexts(this.root)
    const adapter = this.adapter
    const platform = adapter.platform
    const fields: FieldSnapshot[] = []
    const sections = new Map<string, PageSnapshot['sections'][number]>()
    const repeatableGroups: PageSnapshot['repeatableGroups'] = []
    const groupByElement = new Map<Element, GroupBinding>()
    const occurrences = new Map<string, number>()
    walked.contexts.forEach(({ root, framePath }, contextIndex) => {
      const discovered = platform === 'generic' ? genericSections(root, adapter.sectionSelector, node => canonicalGroup(node, adapter)) : null
      const structureNodes = new Set<HTMLElement>()
      const pending = this.recentAdd
      if (discovered && pending && root.contains(pending.group.element)) {
        const dialog = newRecordDialog(pending.tree, pending.group.key, pending.controls)
        if (dialog) this.editor = { groupId: pending.group.groupId, element: dialog }
      }
      const editor = this.activeEditor
      if (discovered) for (const [node, key] of this.openedSection) {
        if (root.contains(node) && visible(node) && !discovered.has(node)) discovered.set(node, key)
      }
      const candidates = discovered ? [...discovered.keys()].sort((a, b) => a.compareDocumentPosition(b) & 4 ? -1 : 1) : root.querySelectorAll<HTMLElement>(adapter.sectionSelector)
      for (const element of candidates) {
        if (element.closest('[data-recruitment-ui]') || element.matches('.date-range,.inline,[role="radiogroup"]') || element.parentElement?.closest('[data-repeat-group]') || Array.from(groupByElement.keys()).some(group => group.contains(element))) continue
        const key = discovered?.get(element) || canonicalGroup(element, adapter)
        if (!key || platform === 'generic' && !visible(element)) continue
        const groupId = stableId('g', `${framePath.join('.')}/${contextIndex}/${key}/${repeatableGroups.filter(group => group.canonicalGroup === key).length}`)
        const buttons = platform === 'generic' ? addButtons(element, key) :
          Array.from(element.querySelectorAll<HTMLElement>('button,[role="button"]')).filter(button => safeAddButton(button, key))
        const records = platform === 'generic' ? genericRecords(element, adapter, buttons) : recordContainers(element, adapter)
        if (platform === 'generic') buttons.forEach(button => structureNodes.add(button))
        if (editor?.groupId === groupId) records.push(editor.element)
        const button = platform === 'generic' && (editor || buttons.length !== 1 || !records.length && hasSavedEntries(element)) ? null : buttons[0] || null
        const group = { groupId, key, element, records, button }
        this.groups.set(groupId, group)
        groupByElement.set(element, group)
        if (editor?.groupId === groupId) groupByElement.set(editor.element, group)
        sections.set(groupId, { sectionId: groupId, label: groupLabels[key], canonicalGroup: key })
        repeatableGroups.push({ groupId, sectionId: groupId, label: groupLabels[key], canonicalGroup: key, recordCount: records.length, addButtonId: button ? `${groupId}_add` : null })
      }
      const processed = new Set<Element>()
      const controls = Array.from(root.querySelectorAll<HTMLElement>(adapter.controlSelector))
      if (editor && groupByElement.has(editor.element) && !root.contains(editor.element) && editor.element.ownerDocument === root.ownerDocument)
        controls.push(...editor.element.querySelectorAll<HTMLElement>(adapter.controlSelector))
      for (const element of controls) {
        if (processed.has(element) || structureNodes.has(element) || !visible(element) || element.getAttribute('type') === 'hidden') continue
        const dialog = element.closest('[role="dialog"],dialog')
        if (dialog && (dialog !== editor?.element || !groupByElement.has(dialog))) continue
        if (platform === 'generic' && element.matches('input[type="button"],input[type="submit"],input[type="reset"]')) continue
        if (adapter.skipControl?.(element)) continue
        if (element.closest('[role="combobox"]') !== element && element.closest('[role="combobox"]')) continue
        const shell = element.closest(adapter.selectShellSelector)
        if (shell && shell !== element) continue
        if (platform === 'generic' && element.parentElement?.closest(adapter.selectShellSelector)) continue
        if (element.matches('input') && element.closest('[data-date-range],.ant-picker-range,.el-date-editor--daterange')) continue
        const groupElement = platform === 'generic' ? element : element.closest(adapter.sectionSelector)
        let group: GroupBinding | undefined
        for (let ancestor: Element | null = groupElement; ancestor; ancestor = ancestor.parentElement) { group = groupByElement.get(ancestor); if (group) break }
        const ownerIndex = group ? group.records.findIndex(record => record === element || record.contains(element)) : 0
        const recordIndex = Math.max(0, ownerIndex)
        const basic = element.closest('[data-section],section')
        const sectionId = group?.groupId || `${framePath.join('.') || 'top'}_${contextIndex}_${basic?.getAttribute('data-section') || 'basic'}`
        if (!sections.has(sectionId)) sections.set(sectionId, { sectionId, label: basic?.getAttribute('aria-label') || '基本信息', canonicalGroup: 'basic' })
        const evidence = labelEvidenceOf(element)
        let label = adapter.label?.(element, evidence.label) ?? evidence.label
        if (platform === 'generic') label = regionComponent(element, label, evidence.candidates.map(candidate => candidate.text)) || label
        const dateGroup = adapter.dateGroup?.(element) || null
        const rangeMembers = dateGroup?.members || null
        let type = rangeMembers ? compoundDateType(label, rangeMembers.length, dateGroup?.fullDate) : adapter.controlType?.(element, label) || controlType(element, label, adapter)
        const dictionary = adapter.dictionary?.(element, label, type) || false
        if (dictionary) type = 'popup'
        let members: HTMLElement[] = rangeMembers || [element]
        if (type === 'radio' || type === 'checkbox') {
          const name = element.getAttribute('name')
          const scope = group?.records[recordIndex] || element.closest('fieldset,[role="radiogroup"]') || root
          members = Array.from(scope.querySelectorAll<HTMLElement>(type === 'radio' ? 'input[type="radio"],[role="radio"]' : 'input[type="checkbox"],[role="checkbox"]')).filter(item => name ? item.getAttribute('name') === name : item === element || ('getAttribute' in scope && scope.getAttribute('role') === 'radiogroup'))
          if (!members.length) members = [element]
          members.forEach(item => processed.add(item))
          label = element.closest('fieldset')?.querySelector(':scope > legend')?.textContent?.trim() || element.closest('[role="radiogroup"]')?.getAttribute('aria-label') || label
        } else if (type === 'date_range' && !rangeMembers) members = Array.from(element.querySelectorAll<HTMLElement>('input')).slice(0, 2)
        if (rangeMembers) rangeMembers.forEach(member => {
          processed.add(member)
          const owner = adapter.dateGroupOwner?.(member)
          if (owner) processed.add(owner)
        })
        if (dateGroup?.ongoing) processed.add(dateGroup.ongoing)
        const signature = `${framePath.join('.')}/${contextIndex}/${sectionId}/${recordIndex}/${label}/${element.getAttribute('name') || ''}/${type}`
        const occurrence = occurrences.get(signature) || 0
        occurrences.set(signature, occurrence + 1)
        const fieldId = stableId('f', `${signature}/${occurrence}`)
        const nativeRequired = element.hasAttribute('required') || element.getAttribute('aria-required') === 'true' || members.some(member => member.hasAttribute('required') || member.getAttribute('aria-required') === 'true')
        const required = adapter.required?.(element, label) || nativeRequired
        const ariaLabel = element.getAttribute('aria-label') || adapter.labelAlias?.(element, label) || ''
        const field: FieldSnapshot = { fieldId, sectionId, recordIndex, label, controlType: type, placeholder: element.getAttribute('placeholder') || '', name: element.getAttribute('name') || '', ariaLabel, required, currentValue: '', occupied: controlOccupied(type, element, members, adapter), options: [], editable: !['file', 'captcha', 'consent', 'readonly'].includes(type), framePath, sensitive: /电话|手机|邮箱|身份证|性别|出生|phone|email|gender|birth|national.?id/i.test(label) }
        if (dictionary) field.adapterId = adapter.adapterId?.(element, type, label)
        if (platform === 'generic') {
          const unowned = ownerIndex < 0 && !isRecordGateLabel(label)
          const controlSignals = unowned ? ['record_owner_ambiguous'] : []
          if (type !== 'date_range' && calendarPrecision(element, label) === 'year') controlSignals.push('calendar_year')
          if (type === 'date_range' && members.length === 2) {
            const precision = members.map(member => calendarPrecision(member))
            if (precision[0] && precision[0] === precision[1]) controlSignals.push(`range_${precision[0]}`)
            else if (precision.includes('year')) controlSignals.push('range_precision_conflict')
          }
          field.evidence = { labelSource: label === evidence.label ? evidence.source : 'adapter', labelCandidates: evidence.candidates, controlSignals, confidence: 0 }
          if (unowned) field.editable = false
        }
        if (rangeMembers) field.adapterId = adapter.adapterId?.(element, type, label)
        const binding: FieldBinding = { field, element: rangeMembers ? adapter.dateGroupContainer?.(element) || element : element, members, ...(dateGroup?.ongoing ? { ongoing: dateGroup.ongoing } : {}), options: new Map(), scope: root, selectShellSelector: adapter.selectShellSelector, selectedValueSelector: adapter.selectedValueSelector, ...(rangeMembers ? { dateGroup: true } : {}), ...(dictionary ? { dictionary: true } : {}) }
        if (group && isRecordGateLabel(label)) {
          field.semanticRole = 'record_gate'
          const gates = this.gates.get(group.groupId) || []
          gates.push(binding)
          gates.sort((left, right) => left.field.recordIndex - right.field.recordIndex)
          this.gates.set(group.groupId, gates)
          processed.add(element)
        }
        if (type === 'select') Array.from((element as HTMLSelectElement).options).slice(0, 500).forEach((option, index) => {
          const id = `${fieldId}_o${index}`
          binding.options.set(id, option)
          field.options.push({ id, label: (option.label || '').slice(0, 300), value: option.value.slice(0, 300) })
        })
        if (type === 'checkbox' && members.length === 1) {
          for (const checked of [true, false]) {
            const id = `${fieldId}_${checked}`
            binding.options.set(id, members[0])
            field.options.push({ id, label: checked ? '是' : '否', value: String(checked) })
          }
        } else if (type === 'radio' || type === 'checkbox') members.forEach((member, index) => {
          const id = `${fieldId}_o${index}`
          binding.options.set(id, member)
          field.options.push({ id, label: labelOf(member), value: member.getAttribute('value') || labelOf(member) })
        })
        this.fields.set(fieldId, binding)
        fields.push(field)
        if (fields.length >= 1000) break
      }
    })
    for (const group of repeatableGroups) {
      if (platform === 'generic') {
        const details = fields.filter(field => field.sectionId === group.sectionId && !field.semanticRole)
        // 同一条记录下出现重复字段时，不能把两张无法分界的卡片都写成第 1 段。
        const seen = new Map<string, FieldSnapshot>()
        for (const field of details) {
          if (!field.label || !field.editable) continue
          const key = JSON.stringify([field.recordIndex, field.label, field.controlType])
          const previous = seen.get(key)
          if (previous) for (const duplicate of [previous, field]) {
            duplicate.editable = false
            duplicate.evidence!.controlSignals = ['record_owner_ambiguous']
          }
          seen.set(key, field)
        }
        if (details.some(field => field.evidence?.controlSignals.includes('record_owner_ambiguous'))) group.addButtonId = null
      }
      group.records = Array.from({ length: Math.min(group.recordCount, 30) }, (_, recordIndex) => {
        const gate = (this.gates.get(group.groupId) || []).find(binding => binding.field.recordIndex === recordIndex)
        const checked = platform === 'generic' && gate?.field.controlType === 'radio' ? gate.members.find(member =>
          member.tagName === 'INPUT' ? (member as HTMLInputElement).checked : member.getAttribute('aria-checked') === 'true') : undefined
        const selected = platform === 'generic' && gate?.element.tagName === 'SELECT' ? (gate.element as HTMLSelectElement).selectedOptions[0]?.label : checked ? labelOf(checked) : ''
        const text = gate ? (selected || readBinding(gate)).trim().toLowerCase() : ''
        const gateState = ['是', '有', '具备', 'yes', 'true'].includes(text) ? 'yes' as const : ['否', '无', '没有', '不具备', 'no', 'false'].includes(text) ? 'no' as const : 'unset' as const
        return { recordIndex, gateFieldId: gate?.field.fieldId || null, gateState, detailFieldIds: fields.filter(field => field.sectionId === group.sectionId && field.recordIndex === recordIndex && !field.semanticRole).map(field => field.fieldId) }
      })
    }
    const document = this.root.nodeType === 9 ? this.root as Document : this.root.ownerDocument!
    this.snapshot = { snapshotVersion: 1, capturedAt: new Date().toISOString(), page: { url: safePageUrl(document.URL), title: document.title.slice(0, 300), hostname: ownerWindow(document).location.hostname, platform }, fields, sections: [...sections.values()].slice(0, 100), repeatableGroups: repeatableGroups.slice(0, 100), iframes: walked.iframes }
    return this.snapshot
  }


  resolve(fieldId: string): FieldBinding | undefined {
    const binding = this.fields.get(fieldId)
    if (binding?.element.isConnected && (!binding.ongoing || binding.ongoing.isConnected) && binding.members.every(member => member.isConnected) && (binding.dateGroup || controlType(binding.element, binding.field.label, this.adapter) === binding.field.controlType || binding.dictionary && controlType(binding.element, binding.field.label, this.adapter) === 'text')) return binding
    this.capture()
    return this.fields.get(fieldId)
  }


  popupOptions(binding: FieldBinding, dialog?: Element): PageOption[] {
    const { element, scope } = binding
    const tree = element.getRootNode() as Document | ShadowRoot
    const controls = element.getAttribute('aria-controls')?.split(/\s+/).map(id => tree.getElementById?.(id)).filter(Boolean) as Element[] | undefined
    const near = element.closest('.field,.form-item,.form-group,.ant-form-item,.el-form-item,.mtd-form-item') || element.parentElement
    const roots = dialog ? [dialog] : controls?.length ? controls : near ? Array.from(near.querySelectorAll('[role="listbox"]')) : []
    const options: PageOption[] = []
    binding.options.clear()
    for (const root of roots) {
      const year = this.adapter.platform === 'generic' && binding.field.evidence?.controlSignals.includes('calendar_year')
      const selector = year ? this.adapter.optionSelector + ',.el-year-table td.available:not(.disabled) a.cell' : this.adapter.optionSelector
      const candidates = Array.from(root.querySelectorAll<HTMLElement>(selector))
      const nodes = candidates.filter(option => !candidates.some(parent => parent !== option && parent.contains(option)))
      for (const option of nodes) {
        if (!visible(option) || option.getAttribute('aria-disabled') === 'true' || option.hasAttribute('disabled') ||
          this.adapter.platform === 'generic' && option.matches('.is-disabled,.ant-select-item-option-disabled,.ant-cascader-menu-item-disabled,.ant-picker-cell-disabled')) continue
        if (year && option.matches('.ant-picker-cell') && !option.matches('.ant-picker-year-panel .ant-picker-cell-in-view')) continue
        const id = `${binding.field.fieldId}_p${options.length}`
        const label = (option.getAttribute('label') || option.getAttribute('title') || option.getAttribute('aria-label') || option.textContent || '').trim().slice(0, 300)
        binding.options.set(id, option)
        options.push({ id, label, value: (option.getAttribute('data-value') || option.getAttribute('value') || label).slice(0, 300) })
        if (options.length >= 500) break
      }
    }
    void scope
    return options
  }


  readback(results: FieldResult[]): FieldResult[] {
    return results.map(result => ({ ...result, label: this.resolve(result.fieldId)?.field.label || result.label }))
  }
}
