/** Execute Moka Sugar Design controls through the shared transaction executor. */
import { isDropdownOptionControl, resolveGenericChoice, strictGenericChoice } from '@recruitment/profile'
import type { FieldSnapshot, PageOption } from '@recruitment/contracts'
import type { ControlAdapter } from '../../executor'
import type { FieldBinding } from '../../capture'
import { ownerWindow, visible, waitFor } from '../../dom'
import { popupOpen } from '../../popups'
import { mokaCaptureAdapter } from './capture'

/** Sugar Design binds option clicks to the inner menu item, not its visible wrapper. */
export function optionClickTarget(option: HTMLElement): HTMLElement {
  if (!option.matches('[class*="sd-Select-common-item-"]')) return option
  return option.querySelector<HTMLElement>(':scope > [class*="sd-Menu-container-"]') || option
}

/** Sugar Design can keep the add handler on the button while the visible click target is its content. */
export function addButtonContentTarget(button: HTMLElement): HTMLElement | undefined {
  return button.querySelector<HTMLElement>('[class*="sd-Button-content"]') || undefined
}

function sugarTrigger(binding: FieldBinding): HTMLElement {
  return binding.element.querySelector<HTMLElement>('[class*="sd-Select-container-"], input') || binding.element
}

const mokaMonthPanelSelector = '[class*="sd-Dropdown-dropdown-"]'
const mokaMonthSelectorHeader = '[class*="sd-basic-selector-year-"]'
const mokaMonthCellSelector = '[class*="sd-basic-year-item-"]'
const chineseMonths = ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十', '十一', '十二']

function cleanText(value?: string | null): string {
  return (value || '').replace(/\s+/g, ' ').trim()
}

function checkCancelled(signal?: AbortSignal): void {
  if (signal?.aborted) throw new Error('operation_cancelled')
}

function clickNode(node: HTMLElement): void {
  node.scrollIntoView?.({ block: 'center' })
  const view = ownerWindow(node)
  node.dispatchEvent(new view.MouseEvent('mousedown', { bubbles: true, button: 0 }))
  node.dispatchEvent(new view.MouseEvent('mouseup', { bubbles: true, button: 0 }))
  node.click()
}

function mokaMonthPanel(binding: FieldBinding): HTMLElement | undefined {
  const root = binding.element.getRootNode() as Document | ShadowRoot
  const panels = Array.from(root.querySelectorAll<HTMLElement>(mokaMonthPanelSelector))
    .filter(panel => popupOpen(panel) && !!panel.querySelector(mokaMonthSelectorHeader))
  return panels.length === 1 ? panels[0] : undefined
}

function visibleCells(panel: HTMLElement): HTMLElement[] {
  return Array.from(panel.querySelectorAll<HTMLElement>(mokaMonthCellSelector)).filter(cell => visible(cell) && !cell.hasAttribute('hidden'))
}

function cellDisabled(cell: HTMLElement): boolean {
  return !!cell.closest('[class*="sd-basic-disabled-"]')
}

function yearValue(cell: HTMLElement): number | undefined {
  const value = Number(cleanText(cell.textContent))
  return Number.isInteger(value) && value >= 1000 && value <= 9999 ? value : undefined
}

function monthValue(cell: HTMLElement): number | undefined {
  const text = cleanText(cell.textContent)
  const digits = /(\d{1,2})/.exec(text)
  const value = digits ? Number(digits[1]) : chineseMonths.indexOf(text.replace(/月$/, '')) + 1
  return value >= 1 && value <= 12 ? value : undefined
}

function yearRange(panel: HTMLElement): { min: number; max: number } | undefined {
  const values = visibleCells(panel).filter(cell => !cellDisabled(cell)).map(yearValue).filter((value): value is number => value !== undefined)
  return values.length ? { min: Math.min(...values), max: Math.max(...values) } : undefined
}

/** Read the stable year-month prefix; Moka appends a live age such as "(36岁)" to the input value. */
export function mokaMonthReadback(raw: string): string {
  const value = raw.trim()
  const match = /^(\d{4})[-/.](\d{1,2})(?:月)?(?:\s*[（(][^）)]*[）)])?$/.exec(value)
  return match ? `${match[1]}-${match[2].padStart(2, '0')}` : value
}

/** Select a Moka Sugar MonthPicker month through its real panel, never by writing the readonly input. */
export async function writeMokaMonth(binding: FieldBinding, value: string, signal?: AbortSignal): Promise<void> {
  checkCancelled(signal)
  const match = /^(\d{4})-(\d{2})$/.exec(value)
  if (!match) throw new Error('date_precision_or_format')
  const targetYear = Number(match[1])
  const targetMonth = Number(match[2])
  if (targetMonth < 1 || targetMonth > 12) throw new Error('date_precision_or_format')

  let panel = mokaMonthPanel(binding)
  if (!panel) {
    const candidates = [binding.element.querySelector<HTMLElement>('input'), sugarTrigger(binding), binding.element]
      .filter((node, index, all): node is HTMLElement => !!node && all.indexOf(node) === index)
    for (const target of candidates) {
      checkCancelled(signal)
      clickNode(target)
      panel = await waitFor(binding.element, () => mokaMonthPanel(binding), 900)
      checkCancelled(signal)
      if (panel) break
    }
  }
  if (!panel) throw new Error('popup_unavailable')

  // 开关日历时 Sugar 只暴露同一套年/月格；先进入年份视图，再按 10 年翻页定位目标年份。
  const initialYears = visibleCells(panel).filter(cell => yearValue(cell) !== undefined)
  if (!initialYears.length) {
    const header = panel.querySelector<HTMLElement>(mokaMonthSelectorHeader)
    if (!header) throw new Error('unsupported_control')
    clickNode(header)
    panel = await waitFor(binding.element, () => {
      const current = mokaMonthPanel(binding)
      return current && visibleCells(current).some(cell => yearValue(cell) !== undefined) ? current : undefined
    }, 900)
    checkCancelled(signal)
    if (!panel) throw new Error('date_out_of_range')
  }

  let pickedYear = false
  for (let attempt = 0; attempt < 30; attempt++) {
    const current = mokaMonthPanel(binding)
    if (!current) throw new Error('popup_not_closed')
    const cells = visibleCells(current).filter(cell => yearValue(cell) !== undefined)
    const enabled = cells.filter(cell => !cellDisabled(cell))
    const target = enabled.find(cell => yearValue(cell) === targetYear)
    if (target) {
      clickNode(target)
      pickedYear = true
      break
    }
    const range = yearRange(current)
    if (!range) throw new Error('date_out_of_range')
    const direction = targetYear < range.min ? 'Left' : 'Right'
    const arrow = current.querySelector<HTMLElement>(`[class*="sd-Icon-icondouble${direction}-"]`)
    if (!arrow || /sd-basic-disabled-/.test(arrow.getAttribute('class') || '')) throw new Error('date_out_of_range')
    const before = `${range.min}:${range.max}`
    clickNode(arrow)
    const changed = await waitFor(binding.element, () => {
      const next = mokaMonthPanel(binding)
      const nextRange = next ? yearRange(next) : undefined
      return next && nextRange && `${nextRange.min}:${nextRange.max}` !== before ? next : undefined
    }, 700)
    checkCancelled(signal)
    if (!changed) throw new Error('date_out_of_range')
  }
  if (!pickedYear) throw new Error('date_out_of_range')

  panel = await waitFor(binding.element, () => {
    const current = mokaMonthPanel(binding)
    const cells = current ? visibleCells(current) : []
    return current && cells.length >= 12 && cells.every(cell => monthValue(cell) !== undefined) ? current : undefined
  }, 900)
  checkCancelled(signal)
  if (!panel) throw new Error('date_out_of_range')

  const months = visibleCells(panel).filter(cell => monthValue(cell) === targetMonth)
  if (months.length !== 1) throw new Error(months.length ? 'ambiguous_option' : 'date_out_of_range')
  if (cellDisabled(months[0])) throw new Error('date_out_of_range')
  clickNode(months[0])

  const closed = await waitFor(binding.element, () => !popupOpen(panel!) || false, 900)
  checkCancelled(signal)
  if (!closed) {
    const document = binding.element.ownerDocument
    const view = ownerWindow(binding.element)
    document.dispatchEvent(new view.KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }))
    if (!await waitFor(binding.element, () => !popupOpen(panel!) || false, 600)) throw new Error('popup_not_closed')
  }
}

function mokaLooseKey(value: string): string {
  return value.trim().toLowerCase().replace(/[\s\-_/／()（）·.]/g, '')
}

/** Match Moka Sugar choices with shared aliases first, then a punctuation-insensitive exact key. */
export function mokaOptionMatcher(options: PageOption[], value: string, field: Pick<FieldSnapshot, 'controlType'>, path?: string, level?: string): PageOption | undefined {
  if (!value.trim() || !options.length) return undefined
  const shared = resolveGenericChoice(options, value, { path: path || '', level, controlType: field.controlType, allowFuzzy: false })
  if (shared.option) return shared.option
  const wanted = mokaLooseKey(value)
  const matches = options.filter(option => mokaLooseKey(option.label) === wanted || mokaLooseKey(option.value) === wanted)
  if (matches.length === 1) return matches[0]
  if (isDropdownOptionControl(field.controlType) && !strictGenericChoice(path || '')) {
    const fallback = options.filter(option => /^(?:其他|其它|其他或无|other|other or none)$/i.test(option.label.trim()) || /^(?:other|other_or_none)$/i.test(option.value.trim()))
    if (fallback.length === 1) return fallback[0]
  }
  return undefined
}

function isMokaFallbackOther(label: string): boolean {
  return /^(?:其他|其它|其他或无|other|other or none)$/i.test(label.trim())
}

/** Month options are 1..12 in Moka while profile dates are zero-padded; type the matching month key. */
export function mokaSearchTarget(binding: FieldBinding, value: string): string {
  const input = binding.element.matches('input') ? binding.element as HTMLInputElement : binding.element.querySelector<HTMLInputElement>('input')
  const placeholder = input?.getAttribute('placeholder') || ''
  const row = binding.element.closest<HTMLElement>('[class*="apply-field-"]')
  const members = row ? Array.from(row.querySelectorAll<HTMLElement>('[class*="sd-Select-container"]')) : []
  const partIndex = binding.members[0] ? members.indexOf(binding.members[0]) : -1
  const indexedMonth = partIndex >= 0 && members.length >= 2 && partIndex % 2 === 1
  if ((/月|month/i.test(placeholder) || indexedMonth) && /^\d{1,2}$/.test(value)) {
    const month = Number(value)
    if (month >= 1 && month <= 12) return String(month)
  }
  return value
}

export const mokaControlAdapter: ControlAdapter = {
  optionClickTarget,
  addButtonContentTarget,
  isSugarDropdown: element => element.matches('[class*="sd-Dropdown-container"]'),
  // Sugar Design 的日期下拉是直接点选项，不是文本过滤；输入 06 会把 1–12 月全部过滤掉。
  isSearchable: binding => !/(?:Select-|select_info|bool_info|date_info|day_info|date_group_info)/.test(binding.element.closest<HTMLElement>('[class*="apply-field-"]')?.className || ''),
  normalizeSearchValue: mokaSearchTarget,
  optionMatcher: (options, value, field, path, level) => mokaOptionMatcher(options, value, field, path, level),
  isFallbackOther: isMokaFallbackOther,
  dateMemberOwner: element => element.closest<HTMLElement>('[class*="sd-Dropdown-container-"]') || element,
  clickTrigger: sugarTrigger,
  closeTrigger: binding => binding.element.matches('[class*="sd-Dropdown-container"]')
    ? binding.element.querySelector<HTMLElement>('[class*="sd-Select-container-"],label[class*="sd-Input-container-"]')
    : binding.element,
  writeDate: (binding, value, signal) => binding.field.controlType === 'month'
    ? writeMokaMonth(binding, value, signal)
    : Promise.reject(new Error('unsupported_control')),
  normalizeReadback: (binding, value) => binding.field.controlType === 'month' ? mokaMonthReadback(value) : value,
  popupSelector: mokaCaptureAdapter.popupSelector,
  optionSelector: mokaCaptureAdapter.optionSelector,
}
