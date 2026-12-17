/** Execute Moka Sugar Design controls through the shared transaction executor. */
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

export const mokaControlAdapter: ControlAdapter = {
  optionClickTarget,
  addButtonContentTarget,
  isSugarDropdown: element => element.matches('[class*="sd-Dropdown-container"]'),
  // Sugar Design 的日期下拉是直接点选项，不是文本过滤；输入 06 会把 1–12 月全部过滤掉。
  isSearchable: binding => !/(?:Select-|select_info|bool_info|date_info|day_info|date_group_info)/.test(binding.element.closest<HTMLElement>('[class*="apply-field-"]')?.className || ''),
  dateMemberOwner: element => element.closest<HTMLElement>('[class*="sd-Dropdown-container-"]') || element,
  clickTrigger: sugarTrigger,
  closeTrigger: binding => binding.element.matches('[class*="sd-Dropdown-container"]')
    ? binding.element.querySelector<HTMLElement>('[class*="sd-Select-container-"],label[class*="sd-Input-container-"]')
    : binding.element,
  popupSelector: mokaCaptureAdapter.popupSelector,
  optionSelector: mokaCaptureAdapter.optionSelector,
}
