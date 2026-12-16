/** Popup ownership and conservative candidate disambiguation, independent of resume values. */
import { visible } from './dom'

export const popupSelector = '[role="listbox"],[role="dialog"],dialog[open],.common-unmodeled-layer,.phoenix-selectList,.ant-select-dropdown,.ant-cascader-dropdown,.ant-picker-dropdown,.el-select-dropdown,.el-cascader__dropdown,.el-picker-panel,.next-overlay-wrapper,.ivu-select-dropdown,.layui-layer,.mat-select-panel,.p-dropdown-panel,.nz-select-dropdown,.v-menu,.ant-modal-wrap.school-wrap'
export const optionSelector = '[role="option"],.phoenix-selectList__listItem,.list-item-container,.area-item-name,.ant-select-item-option,.ant-cascader-menu-item,.ant-picker-cell,.el-select-dropdown__item,.el-cascader-node,.el-cascader__suggestion-item,.el-date-table td,.next-menu-item,.ivu-select-item,.layui-layer li,.mat-option,.p-dropdown-item,.nz-option-item,.v-list-item,.school-item,.subject-item'

/** Mounted menus can be closed by CSS without leaving the DOM. */
export function popupOpen(element: Element): boolean {
  if (!visible(element)) return false
  const view = element.ownerDocument.defaultView!
  for (let node: Element | null = element; node; node = node.parentElement) {
    const style = view.getComputedStyle(node)
    if (style.opacity === '0') return false
  }
  return typeof element.getBoundingClientRect !== 'function' || element.getBoundingClientRect().width > 0 && element.getBoundingClientRect().height > 0
}

/** Explicit ownership wins; otherwise only a unique new layer close to its trigger is trusted. */
export function ownedPopup(trigger: HTMLElement, previous: Set<Element>, selector = popupSelector): HTMLElement | undefined {
  const root = trigger.getRootNode() as Document | ShadowRoot
  const declared = trigger.getAttribute('aria-controls')?.split(/\s+/).map(id => root.getElementById?.(id)).filter((node): node is HTMLElement => !!node && popupOpen(node)) || []
  if (declared.length === 1) return declared[0]
  const ncId = trigger.getAttribute('data-nc-id') || trigger.closest('[data-nc-id]')?.getAttribute('data-nc-id')
  const fresh = Array.from(root.querySelectorAll<HTMLElement>(selector)).filter(node => !previous.has(node) && popupOpen(node))
  if (ncId) {
    const matches = fresh.filter(node => node.getAttribute('data-nc-input-id') === ncId)
    if (matches.length === 1) return matches[0]
  }
  const outer = fresh.filter(node => !fresh.some(parent => parent !== node && parent.contains(node)))
  const contained = outer.filter(node => trigger.contains(node))
  if (contained.length === 1) return contained[0]
  const rect = trigger.getBoundingClientRect()
  const near = outer.filter(node => {
    const box = node.getBoundingClientRect()
    return box.width > 0 && rect.width > 0 && box.right > rect.left - 8 && box.left < rect.right + 8 && Math.min(Math.abs(box.top - rect.bottom), Math.abs(box.bottom - rect.top)) <= 48
  })
  if (near.length === 1) return near[0]
  // A single new school dictionary modal is an explicit workflow, not a generic dialog guess.
  const dictionary = outer.filter(node => node.matches('.ant-modal-wrap.school-wrap'))
  return dictionary.length === 1 ? dictionary[0] : undefined
}

/** A school/major suffix may carry education level; never silently pick the first candidate. */
export function dictionaryCandidate<T extends { label: string }>(options: T[], target: string, level = ''): T | undefined {
  const clean = (value: string) => value.toLowerCase().replace(/[\s（）]/g, char => char === '（' ? '(' : char === '）' ? ')' : '')
  const wanted = clean(target)
  if (!wanted) return undefined
  const exact = options.filter(option => clean(option.label) === wanted)
  if (exact.length) return exact.length === 1 ? exact[0] : undefined
  const candidates = options.filter(option => clean(option.label).startsWith(`${wanted}(`))
  const bucket = (value: string) => /博士|硕士|研究生/.test(value) ? 'graduate' : /本科|学士/.test(value) ? 'bachelor' : /专科|大专/.test(value) ? 'junior' : ''
  const hint = bucket(level)
  const suffix = (option: T) => clean(option.label).slice(wanted.length)
  const same = candidates.filter(option => hint && bucket(suffix(option)) === hint)
  if (same.length) return same.length === 1 ? same[0] : undefined
  const neutral = candidates.filter(option => !bucket(suffix(option)))
  return neutral.length === 1 ? neutral[0] : undefined
}
