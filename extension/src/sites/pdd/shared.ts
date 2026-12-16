/** 拼多多简历页与投递流程页共用的控件读写与写入器；两页组件相同，只是区块定位与保存语义不同。 */
import type { FieldSnapshot } from '@recruitment/contracts'
import { normalizeOptionText } from '@recruitment/profile'
import { ownerWindow, visible, type ScanRoot } from '../../dom'

/** antd 月面板用中文月份名，真实页面没有「9月」这种写法。 */
export const monthNames = ['一月', '二月', '三月', '四月', '五月', '六月', '七月', '八月', '九月', '十月', '十一月', '十二月']

export type ControlKind = 'text' | 'textarea' | 'ant_select' | 'rocket_select' | 'rocket_multi' | 'cascader' | 'month' | 'radio' | 'file'
export type ValueReader = () => string
export type ValuesReader = () => string[]

export function documentOf(root: ScanRoot): Document {
  return root.nodeType === 9 ? root as Document : root.ownerDocument!
}

export function scopeOf(root: ScanRoot): ParentNode {
  return root.nodeType === 9 ? (root as Document) : (root as HTMLElement | ShadowRoot)
}

export function clean(value: string | null | undefined): string {
  return (value || '').replace(/\s+/g, ' ').trim()
}

export function same(left: string, right: string): boolean {
  return normalizeOptionText(left) === normalizeOptionText(right)
}

export function evidence(label: string, signals: string[]) {
  return { labelSource: 'adapter' as const, labelCandidates: [{ source: 'adapter' as const, text: label }], controlSignals: signals, confidence: 1 }
}

/** 字段行：两页混用 antd 与 rocket 两套骨架。 */
export function rowElements(scope: HTMLElement): HTMLElement[] {
  return Array.from(scope.querySelectorAll<HTMLElement>('.ant-row.ant-form-item, .rocket-form-field-item')).filter(row => visible(row))
}

export function rowLabel(row: HTMLElement): string {
  const label = row.querySelector('.ant-form-item-label, .rocket-form-field-item-label')
  return clean(label?.textContent).replace(/[：:]\s*$/, '')
}

export function rowRequired(row: HTMLElement): boolean {
  return !!row.querySelector('.ant-form-item-required, .rocket-form-field-item-required')
}

export function controlOf(row: HTMLElement, kind: ControlKind): HTMLElement | undefined {
  if (kind === 'text' || kind === 'textarea') {
    // 手机号这类组合控件里还藏着下拉的搜索输入，必须跳过选择器外壳里的 input。
    const inputs = Array.from(row.querySelectorAll<HTMLElement>('input:not([type="hidden"]):not([type="file"]):not([type="radio"]), textarea'))
    return inputs.find(node => !node.closest('.rocket-select, .ant-select')) || inputs[0]
  }
  if (kind === 'radio') return row.querySelector<HTMLElement>('.ant-radio-group, .rocket-radio-group') || undefined
  if (kind === 'month') return row.querySelector<HTMLElement>('.ant-calendar-picker') || row.querySelector<HTMLElement>('input') || undefined
  if (kind === 'file') return row.querySelector<HTMLElement>('.ant-upload, .rocket-upload, input[type="file"]') || undefined
  return row.querySelector<HTMLElement>('.ant-select, .rocket-select, .ant-cascader') || undefined
}

function firstLineText(item: HTMLElement): string {
  const inner = item.querySelector('div > div') || item.firstElementChild
  return clean(inner?.textContent || item.textContent)
}

/** rocket 选项把标签放在 label 属性里，文本还拼了说明文案，匹配必须优先用属性。 */
export function optionLabel(option: HTMLElement): string {
  return clean(option.getAttribute('label') || option.getAttribute('title') || option.textContent)
}

export function antSelectValue(shell: HTMLElement): string {
  const node = shell.querySelector<HTMLElement>('.ant-select-selection-selected-value')
  return node ? clean(node.getAttribute('label') || node.getAttribute('title') || node.textContent) : ''
}

export function rocketSelectValues(shell: HTMLElement): string[] {
  return Array.from(shell.querySelectorAll<HTMLElement>('.rocket-select-selection-item'))
    .map(item => clean(item.getAttribute('label') || item.getAttribute('title') || firstLineText(item)))
    .filter(Boolean)
}

export function radioOptionLabel(wrapper: HTMLElement): string {
  const label = wrapper.querySelector<HTMLElement>(':scope > span:last-child') || wrapper
  return clean(wrapper.getAttribute('label') || wrapper.getAttribute('title') || label.getAttribute('label') || label.getAttribute('title') || label.textContent)
}

export function currentValue(element: HTMLElement, kind: ControlKind): string {
  if (kind === 'text' || kind === 'textarea') return (element as HTMLInputElement | HTMLTextAreaElement).value || ''
  if (kind === 'month') {
    const input = element.querySelector<HTMLInputElement>('input') || (element as HTMLInputElement)
    return input?.value || ''
  }
  if (kind === 'ant_select' || kind === 'cascader') return antSelectValue(element)
  if (kind === 'rocket_select' || kind === 'rocket_multi') return rocketSelectValues(element).join(' / ')
  if (kind === 'radio') {
    const checked = element.querySelector<HTMLElement>('.ant-radio-wrapper-checked, .rocket-radio-wrapper-checked')
    return checked ? radioOptionLabel(checked) : ''
  }
  return ''
}

export function controlTypeOf(kind: ControlKind): FieldSnapshot['controlType'] {
  switch (kind) {
    case 'text': return 'text'
    case 'textarea': return 'textarea'
    case 'ant_select': return 'select'
    case 'rocket_select': return 'search_select'
    case 'rocket_multi': return 'select'
    case 'cascader': return 'cascade'
    case 'month': return 'month'
    case 'radio': return 'radio'
    case 'file': return 'file'
  }
}

export function controlDisabled(element: HTMLElement): boolean {
  if (element.hasAttribute('disabled') || element.getAttribute('aria-disabled') === 'true') return true
  if (element.matches('.ant-select-disabled,.rocket-select-disabled,.ant-input-disabled')) return true
  const inputs = Array.from(element.querySelectorAll<HTMLInputElement>('input:not([type="hidden"]):not([type="file"]),textarea'))
  return inputs.length > 0 && inputs.every(input => input.disabled)
}

export function pointer(element: HTMLElement, init: MouseEventInit = {}) {
  const view = ownerWindow(element)
  for (const type of ['mousedown', 'mouseup', 'click']) element.dispatchEvent(new view.MouseEvent(type, { bubbles: true, cancelable: true, view, button: 0, ...init }))
}

export function closePopups(document: Document) {
  const view = ownerWindow(document.body)
  for (const type of ['mousedown', 'mouseup', 'click']) document.body.dispatchEvent(new view.MouseEvent(type, { bubbles: true, cancelable: true, view, button: 0 }))
  document.dispatchEvent(new view.KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }))
  const active = document.activeElement
  if (active instanceof HTMLElement) active.blur()
}

export async function pause(node: Node, milliseconds: number, signal: AbortSignal) {
  if (signal.aborted) throw new Error('operation_cancelled')
  await new Promise<void>((resolve, reject) => {
    const view = ownerWindow(node)
    const timer = view.setTimeout(() => { signal.removeEventListener('abort', abort); resolve() }, milliseconds)
    const abort = () => { view.clearTimeout(timer); reject(new Error('operation_cancelled')) }
    signal.addEventListener('abort', abort, { once: true })
  })
}

export async function until(node: Node, test: () => boolean, timeout: number, signal: AbortSignal): Promise<boolean> {
  const started = Date.now()
  while (Date.now() - started < timeout) {
    if (signal.aborted) throw new Error('operation_cancelled')
    if (test()) return true
    await pause(node, 60, signal)
  }
  return test()
}

export async function activate(element: HTMLElement, done: () => boolean, signal: AbortSignal) {
  element.click()
  if (await until(element, done, 500, signal)) return
  pointer(element)
  if (await until(element, done, 900, signal)) return
  throw new Error('option_not_applied')
}

function popupVisible(node: HTMLElement): boolean {
  return visible(node) && !node.className.includes('-leave') && ownerWindow(node).getComputedStyle(node).pointerEvents !== 'none'
}

function visiblePopups<T extends HTMLElement>(document: Document, selector: string): T[] {
  return Array.from(document.querySelectorAll<T>(selector)).filter(popupVisible)
}

/** 弹层挂在 body 下，选择离触发点最近的一个，避免命中残留面板。 */
function nearestPopup<T extends HTMLElement>(trigger: HTMLElement, selector: string): T | undefined {
  const document = documentOf(trigger)
  const rect = trigger.getBoundingClientRect()
  return visiblePopups<T>(document, selector)
    .sort((left, right) => Math.abs(left.getBoundingClientRect().top - rect.bottom) - Math.abs(right.getBoundingClientRect().top - rect.bottom))[0]
}

export async function chooseAntSelect(shell: HTMLElement, value: string, signal: AbortSignal, read: ValueReader) {
  const trigger = shell.querySelector<HTMLElement>('.ant-select-selection') || shell
  pointer(trigger)
  if (!await until(shell, () => !!nearestPopup(shell, '.ant-select-dropdown'), 1600, signal)) throw new Error('popup_not_opened')
  const popup = nearestPopup(shell, '.ant-select-dropdown')!
  const options = Array.from(popup.querySelectorAll<HTMLElement>('.ant-select-dropdown-menu-item')).filter(visible)
  const matches = options.filter(option => same(clean(option.getAttribute('label') || option.getAttribute('title') || option.textContent), value))
  if (!matches.length) { closePopups(documentOf(shell)); throw new Error('page_option_not_found') }
  if (matches.length > 1) { closePopups(documentOf(shell)); throw new Error('ambiguous_option') }
  await activate(matches[0], () => same(read(), value), signal)
  if (!await until(shell, () => !popupVisible(popup), 1200, signal)) { closePopups(documentOf(shell)); throw new Error('popup_not_closed') }
}

/** rocket-select 的搜索输入在点开后才可写；学校必须点选候选，自由输入不会落值。 */
export async function chooseRocketSelect(shell: HTMLElement, values: string[], signal: AbortSignal, read: ValuesReader) {
  const trigger = shell.querySelector<HTMLElement>('.rocket-select-selector') || shell
  pointer(trigger)
  const editable = await until(shell, () => {
    const node = shell.querySelector<HTMLInputElement>('.rocket-select-selection-search-input')
    return !!node && !node.readOnly && !node.disabled
  }, 900, signal)
  const searchInput = editable ? shell.querySelector<HTMLInputElement>('.rocket-select-selection-search-input') : undefined
  if (searchInput && values.length === 1) {
    const setter = Object.getOwnPropertyDescriptor(ownerWindow(searchInput).HTMLInputElement.prototype, 'value')?.set
    if (!setter) throw new Error('native_setter_unavailable')
    searchInput.focus()
    setter.call(searchInput, values[0])
    searchInput.dispatchEvent(new (ownerWindow(searchInput).Event)('input', { bubbles: true }))
    await pause(shell, 120, signal)
    await until(shell, () => !!nearestPopup(shell, '.rocket-select-dropdown')?.querySelector('.rocket-select-item-option'), 2500, signal)
  }
  let popup = nearestPopup(shell, '.rocket-select-dropdown')
  if (!popup) throw new Error('popup_not_opened')
  // 学校远程字典无结果时，页面允许在空态中新增学校全称；这是唯一允许的自由输入候选。
  const customSchoolTrigger = popup.querySelector<HTMLElement>('[class*="index_noSchool"] a')
  if (customSchoolTrigger && values.length === 1) {
    customSchoolTrigger.click()
    const entered = await until(shell, () => !!nearestPopup(shell, '.rocket-select-dropdown')?.querySelector('[class*="index_inputSchool"] input'), 1200, signal)
    if (!entered) throw new Error('popup_not_opened')
    popup = nearestPopup(shell, '.rocket-select-dropdown')!
    const input = popup.querySelector<HTMLInputElement>('[class*="index_inputSchool"] input')
    if (!input) throw new Error('popup_not_opened')
    const setter = Object.getOwnPropertyDescriptor(ownerWindow(input).HTMLInputElement.prototype, 'value')?.set
    if (!setter) throw new Error('native_setter_unavailable')
    input.focus()
    setter.call(input, values[0])
    input.dispatchEvent(new (ownerWindow(input).Event)('input', { bubbles: true }))
    const add = Array.from(popup.querySelectorAll<HTMLElement>('[class*="index_inputSchool"] a, [class*="index_inputSchool"] span, [class*="index_inputSchool"] button, [class*="index_inputSchool"] div'))
      .filter(node => visible(node) && clean(node.textContent) === '添加' && !node.querySelector('span,button'))
      .at(-1)
    if (!add) throw new Error('page_option_not_found')
    add.click()
    if (!await until(shell, () => read().some(item => same(item, values[0])), 2000, signal)) throw new Error('page_option_not_found')
    closePopups(documentOf(shell))
    if (!await until(shell, () => !popupVisible(popup!), 1000, signal)) throw new Error('popup_not_closed')
    return
  }
  for (const value of values) {
    const options = Array.from(popup.querySelectorAll<HTMLElement>('.rocket-select-item-option')).filter(visible)
    const matches = options.filter(option => same(optionLabel(option), value))
    if (!matches.length) { closePopups(documentOf(shell)); throw new Error('page_option_not_found') }
    if (matches.length > 1) { closePopups(documentOf(shell)); throw new Error('ambiguous_option') }
    const target = matches[0]
    target.scrollIntoView({ block: 'center' })
    // 多选逐个写入：每次只确认刚点击的这一项，全部写完由 verify 统一回读。
    await activate(target, () => read().some(item => same(item, value)), signal)
    await pause(shell, 120, signal)
  }
  closePopups(documentOf(shell))
  if (!await until(shell, () => !popupVisible(popup!), 1000, signal)) throw new Error('popup_not_closed')
}

export async function chooseCascader(shell: HTMLElement, path: string[], signal: AbortSignal, read: ValueReader) {
  const trigger = shell.querySelector<HTMLElement>('.ant-select-selection') || shell
  pointer(trigger)
  if (!await until(shell, () => !!nearestPopup(shell, '.ant-cascader-menus'), 1600, signal)) throw new Error('popup_not_opened')
  let menus: HTMLElement | undefined
  for (const segment of path) {
    menus = nearestPopup(shell, '.ant-cascader-menus')!
    const options = Array.from(menus.querySelectorAll<HTMLElement>('.ant-cascader-menu-item')).filter(visible)
    const matches = options.filter(option => same(clean(option.getAttribute('label') || option.getAttribute('title') || option.textContent), segment))
    if (!matches.length) { closePopups(documentOf(shell)); throw new Error('page_option_not_found') }
    const target = matches[matches.length - 1]
    target.scrollIntoView({ block: 'center' })
    pointer(target)
    await pause(shell, 180, signal)
  }
  await until(shell, () => same(read(), path.join('/')), 1500, signal)
  closePopups(documentOf(shell))
  if (!menus || !await until(shell, () => !popupVisible(menus!), 1000, signal)) throw new Error('popup_not_closed')
}

/** 年面板一次只显示一个年代，必须按年代箭头逐步逼近目标年份。 */
async function selectPanelYear(container: HTMLElement, year: string, signal: AbortSignal): Promise<boolean> {
  const cells = () => Array.from(container.querySelectorAll<HTMLElement>('.ant-calendar-year-panel-cell'))
  const titles = () => cells().map(cell => cell.getAttribute('title') || '')
  if (titles().includes(year)) return true
  for (let step = 0; step < 12; step++) {
    const numbers = titles().map(Number).filter(Number.isFinite)
    if (!numbers.length) return false
    const nav = container.querySelector<HTMLElement>(Number(year) < Math.min(...numbers) ? '.ant-calendar-year-panel-prev-decade-btn' : '.ant-calendar-year-panel-next-decade-btn')
    if (!nav) return false
    const before = titles().join(',')
    await activate(nav, () => titles().join(',') !== before, signal)
    if (titles().includes(year)) return true
  }
  return false
}

/** 页眉年份箭头逐年前进或后退，月份面板保持可见。 */
async function stepHeaderYear(container: HTMLElement, year: string, signal: AbortSignal): Promise<boolean> {
  const currentYear = () => Number((container.querySelector('.ant-calendar-year-select')?.textContent || '').replace(/[^0-9]/g, ''))
  if (!container.querySelector('.ant-calendar-prev-year-btn')) return false
  for (let step = 0; step < 80; step++) {
    const current = currentYear()
    if (!Number.isFinite(current) || current === 0) return false
    if (current === Number(year)) return true
    const nav = container.querySelector<HTMLElement>(current > Number(year) ? '.ant-calendar-prev-year-btn' : '.ant-calendar-next-year-btn')
    if (!nav) return false
    await activate(nav, () => currentYear() !== current, signal)
  }
  return currentYear() === Number(year)
}

export async function chooseMonth(shell: HTMLElement, value: string, signal: AbortSignal, read: ValueReader) {
  const [year, month] = value.split('-')
  const input = shell.querySelector<HTMLInputElement>('input') || (shell as HTMLInputElement)
  const view = ownerWindow(input)
  const rect = input.getBoundingClientRect()
  input.focus()
  for (const type of ['mousedown', 'mouseup', 'click']) input.dispatchEvent(new view.MouseEvent(type, { bubbles: true, cancelable: true, view, button: 0, clientX: rect.left + 8, clientY: rect.top + rect.height / 2 }))
  const opened = await until(shell, () => !!nearestPopup(shell, '.ant-calendar-picker-container'), 1500, signal)
  if (!opened) throw new Error('popup_not_opened')
  const container = nearestPopup(shell, '.ant-calendar-picker-container')!
  // 优先用页眉的年份箭头逐年逼近：真实页面在年份面板选完年后不会回到月份面板。
  if (!await stepHeaderYear(container, year, signal)) {
    const yearTrigger = container.querySelector<HTMLElement>('.ant-calendar-year-select')
    if (yearTrigger) {
      await activate(yearTrigger, () => !!container.querySelector('.ant-calendar-year-panel'), signal)
      if (!await selectPanelYear(container, year, signal)) { closePopups(documentOf(shell)); throw new Error('date_out_of_range') }
      const target = Array.from(container.querySelectorAll<HTMLElement>('.ant-calendar-year-panel-cell')).find(cell => cell.getAttribute('title') === year)
      if (target) await activate(target, () => !container.querySelector('.ant-calendar-year-panel'), signal)
    }
  }
  const monthCells = Array.from(container.querySelectorAll<HTMLElement>('.ant-calendar-month-panel-cell'))
  const monthCell = monthCells.find(cell => clean(cell.getAttribute('title')) === monthNames[Number(month) - 1])
  if (!monthCell) { closePopups(documentOf(shell)); throw new Error('page_option_not_found') }
  const monthTarget = monthCell.querySelector<HTMLElement>('.ant-calendar-month-panel-month') || monthCell
  await activate(monthTarget, () => same(read(), value), signal)
  if (!await until(shell, () => !popupVisible(container), 1200, signal)) { closePopups(documentOf(shell)); throw new Error('popup_not_closed') }
}

export async function chooseRadio(shell: HTMLElement, value: string, signal: AbortSignal, read: ValueReader) {
  const wrappers = Array.from(shell.querySelectorAll<HTMLElement>('.ant-radio-wrapper, .rocket-radio-wrapper')).filter(visible)
  const matches = wrappers.filter(wrapper => same(radioOptionLabel(wrapper), value))
  if (!matches.length) throw new Error('page_option_not_found')
  await activate(matches[0], () => same(read(), value), signal)
}
