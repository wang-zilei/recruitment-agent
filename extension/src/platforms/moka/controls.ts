/** Execute Moka Sugar Design controls through the shared transaction executor. */
import { isDropdownOptionControl, resolveGenericChoice, strictGenericChoice } from '@recruitment/profile'
import type { FieldSnapshot, PageOption } from '@recruitment/contracts'
import type { ControlAdapter } from '../../executor'
import type { FieldBinding } from '../../capture'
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
  popupSelector: mokaCaptureAdapter.popupSelector,
  optionSelector: mokaCaptureAdapter.optionSelector,
}
