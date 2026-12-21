/** Execute Feishu UD Formily controls and verify fresh DOM readback after every mutation. */
import type { FillAction } from '@recruitment/contracts'
import { matchRankingBucket, normalizeOptionText, sameConfirmedLines, sameRankingBucket } from '@recruitment/profile'
import type { FeishuFieldBinding, FeishuSectionKey } from './capture'
import {
  countFormilyRecords,
  findFormilyModule,
  resolveFormilyFeishuAddButton,
  resolveFormilyFeishuField,
} from './formilyCapture'
import { feishuOptionCandidates, isFeishuCityField, normalizeFeishuCityName, sameFeishuOptionDisplay } from './options'

type FieldValue = string | string[] | boolean
type FormilyActionResult = {
  status: 'filled' | 'failed' | 'blocked'
  reason: string
  verified: boolean
  mappingTier?: FillAction['mappingTier']
}

function clean(value: string | null | undefined): string {
  return String(value ?? '').replace(/\s+/g, ' ').trim()
}

function normalize(value: string): string {
  return normalizeOptionText(clean(value))
}

function viewOf(element: Element): Window & typeof globalThis {
  const view = element.ownerDocument.defaultView
  if (!view) throw new Error('window_unavailable')
  return view
}

function sleep(element: Element, milliseconds: number): Promise<void> {
  return new Promise(resolve => viewOf(element).setTimeout(resolve, milliseconds))
}

async function waitFor<T>(read: () => T | undefined | false | null, element: Element, timeout = 1800): Promise<T | undefined> {
  const started = Date.now()
  while (Date.now() - started < timeout) {
    const result = read()
    if (result !== undefined && result !== false && result !== null) return result
    await sleep(element, 40)
  }
  return undefined
}

function visible(element: Element | null | undefined): boolean {
  if (!element || !element.isConnected) return false
  const view = viewOf(element)
  for (let node: Element | null = element; node; node = node.parentElement) {
    const style = view.getComputedStyle(node)
    if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') return false
  }
  const rect = element.getBoundingClientRect()
  return rect.width > 0 && rect.height > 0
}

function assertEditable(element: HTMLElement): void {
  if (element.hasAttribute('disabled') || element.hasAttribute('readonly') || element.getAttribute('aria-disabled') === 'true') throw new Error('control_not_editable')
}

function popupSurface(element: Element | null): Element | null {
  return element?.closest('.throne-biz-date-range-picker-panel,.ud__picker-dropdown,.ud__select__dropdown,.atsx-select-dropdown,.ud__dropdown') || null
}

function sharesPopupSurface(target: Element, hit: Element): boolean {
  const surface = popupSurface(target)
  return !!surface && surface === popupSurface(hit)
}

function popupAnimating(element: Element): boolean {
  const portals = [popupSurface(element), element.closest('.ud__dropdown,.ud__picker-dropdown,.ud__select__dropdown,.atsx-select-dropdown')]
    .filter((item, index, all): item is Element => !!item && all.indexOf(item) === index)
  for (const portal of portals) {
    const className = typeof portal.className === 'string' ? portal.className : ''
    if (/(?:^|\s)ud-[a-z-]+-(?:appear|enter)(?:-|\s|$)|(?:^|\s)(?:ant|atsx)-[a-z-]+-(?:appear|enter)(?:-|\s|$)/.test(className)) return true
    const animation = viewOf(portal).getComputedStyle(portal).animationName
    if (animation && animation !== 'none') return true
  }
  return false
}

function pointInRect(rect: DOMRect, ratio: number): { x: number; y: number } {
  return {
    x: rect.left + Math.max(1, Math.min(rect.width - 1, rect.width * ratio)),
    y: rect.top + rect.height / 2,
  }
}

async function clickElement(element: HTMLElement, context = 'control'): Promise<void> {
  if (!visible(element)) throw new Error(`control_not_visible:${context}`)
  const view = viewOf(element)
  const insidePopup = !!popupSurface(element)
  const scroller = (() => {
    for (let node = element.parentElement; node && node !== view.document.body; node = node.parentElement) {
      const style = view.getComputedStyle(node)
      if (/(auto|scroll)/.test(style.overflowY) && node.scrollHeight > node.clientHeight) return node
    }
    return null
  })()
  if (scroller && !insidePopup) {
    const rect = element.getBoundingClientRect()
    const container = scroller.getBoundingClientRect()
    if (rect.top < container.top || rect.bottom > container.bottom) {
      scroller.scrollTop += rect.top - container.top - Math.max(0, (scroller.clientHeight - rect.height) / 2)
      await sleep(element, 50)
    }
  }
  let rect = element.getBoundingClientRect()
  if (!insidePopup && (rect.left < 0 || rect.top < 0 || rect.right > view.innerWidth || rect.bottom > view.innerHeight)) {
    element.scrollIntoView?.({ block: 'center', inline: 'nearest' })
    await sleep(element, 50)
    rect = element.getBoundingClientRect()
  }
  if (insidePopup && (rect.top < 0 || rect.bottom > view.innerHeight || rect.left < 0 || rect.right > view.innerWidth)) {
    throw new Error(`popup_out_of_viewport:${context}`)
  }
  const sample = () => {
    for (const ratio of [0.5, 0.25, 0.75]) {
      const point = pointInRect(element.getBoundingClientRect(), ratio)
      const hit = view.document.elementFromPoint(point.x, point.y)
      if (!hit || hit === element || element.contains(hit) || hit.contains(element) || sharesPopupSurface(element, hit)) return { hit, point }
    }
    const point = pointInRect(element.getBoundingClientRect(), 0.5)
    return { hit: view.document.elementFromPoint(point.x, point.y), point }
  }
  const ready = insidePopup
    ? await waitFor(() => {
      if (popupAnimating(element)) return null
      const candidate = sample()
      const obstructed = candidate.hit && candidate.hit !== element && !element.contains(candidate.hit) && !candidate.hit.contains(element) && !sharesPopupSurface(element, candidate.hit)
      return obstructed ? null : candidate
    }, element, 1400)
    : undefined
  let { hit, point } = ready || sample()
  const isObstructed = (candidate: Element | null): candidate is Element => !!candidate
    && candidate !== element
    && !element.contains(candidate)
    && !candidate.contains(element)
    && !sharesPopupSurface(element, candidate)
  if (!insidePopup && isObstructed(hit)) {
    // UD portals can arrive before pointer-events settle; wait briefly before failing the field.
    const settleDeadline = Date.now() + 650
    while (Date.now() < settleDeadline) {
      await sleep(element, 45)
      const settled = sample()
      hit = settled.hit
      point = settled.point
      if (!isObstructed(hit)) break
    }
  }
  if (isObstructed(hit)) {
    if (!insidePopup) {
      element.scrollIntoView?.({ block: 'center', inline: 'nearest' })
      await sleep(element, 80)
    }
    const retried = sample()
    hit = retried.hit
    point = retried.point
  }
  if (isObstructed(hit)) {
    const tag = typeof hit.tagName === 'string' ? hit.tagName.toLowerCase() : 'unknown'
    throw new Error(`control_obstructed:${tag}:${context}`)
  }
  element.focus({ preventScroll: true })
  const init = { bubbles: true, cancelable: true, composed: true, button: 0, pointerId: 1, pointerType: 'mouse', clientX: point.x, clientY: point.y }
  element.dispatchEvent(view.PointerEvent ? new view.PointerEvent('pointerdown', init) : new view.MouseEvent('mousedown', init))
  element.dispatchEvent(new view.MouseEvent('mousedown', init))
  element.dispatchEvent(view.PointerEvent ? new view.PointerEvent('pointerup', init) : new view.MouseEvent('mouseup', init))
  element.dispatchEvent(new view.MouseEvent('mouseup', init))
  element.click()
}

function nearestPageScroller(element: HTMLElement): HTMLElement | null {
  const view = viewOf(element)
  for (let node = element.parentElement; node && node !== view.document.body; node = node.parentElement) {
    const style = view.getComputedStyle(node)
    if (/(auto|scroll)/.test(style.overflowY) && node.scrollHeight > node.clientHeight && node.clientHeight > 240) return node
  }
  return null
}

/** Put the anchor near the top of its real page scroller so dropdowns never open under fixed footers. */
async function positionForPopover(element: HTMLElement): Promise<void> {
  const scroller = nearestPageScroller(element)
  if (scroller) {
    const rect = element.getBoundingClientRect()
    const container = scroller.getBoundingClientRect()
    const targetY = Math.min(180, container.height * 0.25)
    const delta = rect.top - container.top - targetY
    if (Math.abs(delta) > 24) {
      scroller.scrollTop += delta
      await sleep(element, 100)
    }
    return
  }
  const view = viewOf(element)
  const rect = element.getBoundingClientRect()
  const targetY = Math.min(180, view.innerHeight * 0.25)
  if (Math.abs(rect.top - targetY) > 24) {
    view.scrollBy(0, rect.top - targetY)
    await sleep(element, 100)
  }
}

function forceClick(element: HTMLElement): void {
  const view = viewOf(element)
  const rect = element.getBoundingClientRect()
  const init = { bubbles: true, cancelable: true, composed: true, button: 0, clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2 }
  element.dispatchEvent(view.PointerEvent ? new view.PointerEvent('pointerdown', init) : new view.MouseEvent('mousedown', init))
  element.dispatchEvent(new view.MouseEvent('mousedown', init))
  element.dispatchEvent(view.PointerEvent ? new view.PointerEvent('pointerup', init) : new view.MouseEvent('mouseup', init))
  element.dispatchEvent(new view.MouseEvent('mouseup', init))
  element.click()
}

function setNativeValue(element: HTMLInputElement | HTMLTextAreaElement, value: string): void {
  const view = viewOf(element)
  const prototype = element.tagName === 'TEXTAREA' ? view.HTMLTextAreaElement.prototype : view.HTMLInputElement.prototype
  const setter = Object.getOwnPropertyDescriptor(prototype, 'value')?.set
  if (!setter) throw new Error('native_setter_unavailable')
  element.focus()
  setter.call(element, value)
  element.dispatchEvent(new (view.InputEvent || view.Event)('input', { bubbles: true, composed: true }))
  element.dispatchEvent(new view.Event('change', { bubbles: true, composed: true }))
}

function dispatchOutsidePointer(anchor: Element): void {
  const view = viewOf(anchor)
  const body = view.document.body
  const init = { bubbles: true, cancelable: true, composed: true, clientX: 8, clientY: 120 }
  body.dispatchEvent(view.PointerEvent ? new view.PointerEvent('pointerdown', init) : new view.MouseEvent('mousedown', init))
  body.dispatchEvent(new view.MouseEvent('mousedown', init))
  body.dispatchEvent(view.PointerEvent ? new view.PointerEvent('pointerup', init) : new view.MouseEvent('mouseup', init))
  body.dispatchEvent(new view.MouseEvent('mouseup', init))
  body.dispatchEvent(new view.MouseEvent('click', init))
}

function blurActive(anchor: Element): void {
  const active = viewOf(anchor).document.activeElement
  if (active instanceof HTMLElement) active.blur()
}

async function closePopup(anchor: Element, popup: HTMLElement | null | undefined): Promise<boolean> {
  if (!popup || !popup.isConnected || !visible(popup)) return true
  const view = viewOf(anchor)
  blurActive(anchor)
  const keyInit = { key: 'Escape', code: 'Escape', bubbles: true, composed: true }
  ;(view.document.activeElement || anchor).dispatchEvent(new view.KeyboardEvent('keydown', keyInit))
  view.document.dispatchEvent(new view.KeyboardEvent('keydown', keyInit))
  await sleep(anchor, 100)
  if (popup.isConnected && visible(popup)) {
    dispatchOutsidePointer(anchor)
  }
  return !!await waitFor(() => !popup.isConnected || !visible(popup), popup, 900)
}

function visiblePopups(selector: string, anchor: Element): HTMLElement[] {
  return Array.from(viewOf(anchor).document.querySelectorAll<HTMLElement>(selector)).filter(visible)
}

function actionFailure(error: unknown, blocked = false): FormilyActionResult {
  const message = error instanceof Error ? error.message : String(error)
  return { status: blocked ? 'blocked' : 'failed', reason: message, verified: false }
}

function selectRoot(binding: FeishuFieldBinding): HTMLElement | null {
  return binding.item.querySelector<HTMLElement>('.ud__select')
}

function selectDisplay(binding: FeishuFieldBinding): string {
  const root = selectRoot(binding)
  if (!root) return ''
  const tags = Array.from(root.querySelectorAll<HTMLElement>('.ud__select__selector__tag .ud__tag__content'))
    .map(node => clean(node.textContent)).filter(Boolean)
  if (tags.length) return tags.join('、')
  return clean(root.querySelector('.ud__select__selector__selectItem')?.textContent)
}

function selectTrigger(binding: FeishuFieldBinding): HTMLElement | null {
  const root = selectRoot(binding)
  if (!root) return null
  return root.querySelector<HTMLElement>('.ud__select__selector__content') || root.querySelector<HTMLElement>('.ud__select__selector__search') || root.querySelector<HTMLElement>('.ud__select__selector') || root
}

function udOptionLabels(popup: HTMLElement): string[] {
  return Array.from(popup.querySelectorAll<HTMLElement>('.ud__select__list__item')).filter(visible).map(option => clean(option.textContent))
}

function udOption(popup: HTMLElement, label: string): HTMLElement | undefined {
  const matches = Array.from(popup.querySelectorAll<HTMLElement>('.ud__select__list__item')).filter(visible)
    .filter(option => normalize(clean(option.textContent)) === normalize(label))
  return matches.length === 1 ? matches[0] : undefined
}

function schoolInput(binding: FeishuFieldBinding): HTMLInputElement | null {
  return binding.item.querySelector<HTMLInputElement>('.ud__select input.ud__native-input:not([readonly]),input.ud__native-input')
}

function pickerInput(binding: FeishuFieldBinding): HTMLInputElement | null {
  return binding.item.querySelector<HTMLInputElement>('input.ud__picker-input')
}

function rangeInputs(binding: FeishuFieldBinding): HTMLInputElement[] {
  return Array.from(binding.item.querySelectorAll<HTMLInputElement>('.throne-biz-date-range-picker-input input')).slice(0, 2)
}

function rangeStateValue(inputs: HTMLInputElement[]): string {
  const values = inputs.map(input => clean(input.value))
  if (!values.some(Boolean)) return ''
  return [values[0], values[1]].filter(Boolean).join(' / ')
}

function fieldRadioLabel(wrapper: Element): string {
  return clean(wrapper.querySelector('.ud__radio__label-content')?.textContent || wrapper.textContent)
}

/** Read current Formily display without exporting real values to logs or snapshots. */
export function readFormilyField(binding: FeishuFieldBinding): string {
  const { field, item } = binding
  if (field.controlType === 'month_range') return rangeStateValue(rangeInputs(binding))
  if (field.controlType === 'year' || field.controlType === 'month' || field.controlType === 'date') return clean(pickerInput(binding)?.value)
  if (field.controlType === 'select') {
    const atsx = Array.from(item.querySelectorAll<HTMLElement>('.atsx-select-selection__choice__content,.atsx-select-selection-selected-value'))
      .map(node => clean(node.textContent)).filter(Boolean).join('、')
    if (atsx) return atsx
    return selectDisplay(binding)
  }
  if (field.controlType === 'autocomplete') return clean(schoolInput(binding)?.value)
  if (field.controlType === 'radio') return clean(item.querySelector('.ud__radio__wrapper--checked .ud__radio__label-content')?.textContent)
  if (field.controlType === 'checkbox') {
    const input = item.querySelector<HTMLInputElement>('input[type="checkbox"]')
    return input?.checked ? 'true' : 'false'
  }
  if (field.controlType === 'textarea') return item.querySelector<HTMLTextAreaElement>('textarea')?.value || ''
  if (field.controlType === 'text') return clean(item.querySelector<HTMLInputElement>('input.ud__native-input:not(.ud__picker-input)')?.value)
  if (field.controlType === 'file') return String(item.querySelector<HTMLInputElement>('input[type="file"]')?.files?.length || 0)
  if (field.controlType === 'readonly') return clean(item.querySelector('.ud-formily-item-control-content-component')?.textContent)
  return ''
}

export function formilyValueMatches(binding: FeishuFieldBinding, value: FieldValue): boolean {
  const actual = readFormilyField(binding)
  if (Array.isArray(value)) return normalize(actual) === normalize(value.join(' / '))
  if (typeof value === 'boolean') return actual === String(value)
  if (binding.field.controlType === 'textarea') return sameConfirmedLines(actual, value)
  if (binding.field.controlType === 'select' || binding.field.controlType === 'radio') {
    if (binding.field.multiple) {
      const city = isFeishuCityField(binding.field)
      const project = (part: string) => normalize(city ? normalizeFeishuCityName(clean(part)) : clean(part))
      const wanted = value.split(/\s*[、,，/;；\n]\s*/).map(project).filter(Boolean)
      const selected = actual.split('、').map(project).filter(Boolean)
      return wanted.length === selected.length && wanted.every(part => selected.some(item => normalize(item) === normalize(part) || sameRankingBucket(part, item)))
    }
    return sameFeishuOptionDisplay(binding.field, value, actual, sameRankingBucket) || normalize(actual) === normalize(value)
  }
  return clean(actual) === clean(value)
}

function formilyInput(binding: FeishuFieldBinding): HTMLInputElement | HTMLTextAreaElement | null {
  return binding.item.querySelector<HTMLInputElement | HTMLTextAreaElement>('textarea, input.ud__native-input:not([readonly]):not([type="search"]):not([type="file"]):not([type="radio"]):not([type="checkbox"])')
}

async function expandSelfEvaluation(binding: FeishuFieldBinding): Promise<HTMLElement | null> {
  const document = binding.item.ownerDocument
  const module = findFormilyModule(document, binding.field.sectionKey)
  if (!module) return null
  const existing = module.querySelector<HTMLElement>('textarea')
  if (existing) return existing
  const add = resolveFormilyFeishuAddButton(document, binding.field.sectionKey)
  if (!add) return null
  await clickElement(add, 'self_evaluation_add')
  return await waitFor(() => module.querySelector<HTMLElement>('textarea'), module, 1800) || null
}

/** Native setter + input/change, then fresh readback; textarea keeps confirmed line breaks. */
export async function fillFormilyText(binding: FeishuFieldBinding, value: string): Promise<FormilyActionResult> {
  let active = binding
  if (binding.field.expandable && !binding.item.querySelector('textarea')) {
    try {
      const textarea = await expandSelfEvaluation(binding)
      if (!textarea) return { status: 'failed', reason: 'self_evaluation_add_failed', verified: false }
      const fresh = resolveFormilyFeishuField(textarea.ownerDocument, {
        fieldKey: binding.field.fieldKey, sectionKey: binding.field.sectionKey, recordIndex: 0, label: binding.field.label, occurrence: 0,
      })
      if (fresh) active = fresh
    } catch (error) {
      return actionFailure(error)
    }
  }
  const input = formilyInput(active)
  if (!input) return { status: 'failed', reason: 'text_control_not_found', verified: false }
  const before = input.value
  try {
    assertEditable(input)
    setNativeValue(input, value)
    input.blur()
    await sleep(input, 180)
    const verified = input.isConnected && (active.field.controlType === 'textarea' ? sameConfirmedLines(input.value, value) : input.value === value)
    if (!verified) setNativeValue(input, before)
    return verified
      ? { status: 'filled', reason: 'value_readback_matched', verified: true }
      : { status: 'failed', reason: 'value_readback_mismatch', verified: false }
  } catch (error) {
    try { setNativeValue(input, before) } catch { /* Preserve the original action error. */ }
    return actionFailure(error)
  }
}

function exactSchoolOption(popup: HTMLElement, value: string): HTMLElement | undefined {
  return udOption(popup, value)
}

/** School fields are remote-suggestion inputs: click a unique exact option, else require stable free text. */
export async function chooseFormilyAutocomplete(binding: FeishuFieldBinding, value: string): Promise<FormilyActionResult> {
  const input = schoolInput(binding)
  if (!input) return { status: 'failed', reason: 'autocomplete_control_not_found', verified: false }
  const before = input.value
  try {
    assertEditable(input)
    if (normalize(before) === normalize(value)) return { status: 'filled', reason: 'select_already_matched', verified: true }
    await positionForPopover(input)
    await clickElement(input, 'school_input')
    setNativeValue(input, '')
    setNativeValue(input, value)
    let popup = await waitFor(() => visiblePopups('.ud__select__dropdown', input).at(-1), input, 2400)
    let option = popup ? await waitFor(() => exactSchoolOption(popup!, value), input, 1200) : undefined
    if (!option) {
      popup = visiblePopups('.ud__select__dropdown', input).at(-1)
      if (popup) {
        const closed = await closePopup(input, popup)
        if (!closed) return { status: 'blocked', reason: 'popup_not_closed', verified: false }
      } else {
        dispatchOutsidePointer(input)
        await sleep(input, 140)
      }
      input.blur()
      await sleep(input, 140)
      const first = clean(input.value)
      await sleep(input, 100)
      const second = clean(input.value)
      if (input.isConnected && first === clean(value) && second === clean(value)) {
        return { status: 'filled', reason: 'autocomplete_readback_matched', verified: true, mappingTier: 'exact' }
      }
      setNativeValue(input, before)
      return { status: 'failed', reason: 'autocomplete_readback_mismatch', verified: false }
    }
    await clickElement(option, 'school_option')
    if (popup && !await closePopup(input, popup)) return { status: 'blocked', reason: 'popup_not_closed', verified: false }
    await sleep(input, 140)
    const actual = clean(input.value)
    if (normalize(actual) !== normalize(value)) {
      setNativeValue(input, before)
      return { status: 'failed', reason: 'autocomplete_readback_mismatch', verified: false }
    }
    return { status: 'filled', reason: 'select_readback_matched', verified: true, mappingTier: normalize(actual) === normalize(value) ? 'exact' : 'normalized' }
  } catch (error) {
    const popup = visiblePopups('.ud__select__dropdown', input).at(-1)
    const closed = await closePopup(input, popup).catch(() => false)
    try { if (input.value !== before) setNativeValue(input, before) } catch { /* Preserve the original error. */ }
    return actionFailure(error, !closed)
  }
}

function clearUdSelect(binding: FeishuFieldBinding): boolean {
  const root = selectRoot(binding)
  const clear = root?.querySelector<HTMLElement>('.ud__select__selector__clear')
  if (!clear) return false
  forceClick(clear)
  return !selectDisplay(binding)
}

function treeSelectTokens(value: string): string[] {
  return [...new Set(value.split(/\s*[、,，/;；\n]\s*/).map(part => normalizeFeishuCityName(clean(part))).filter(Boolean))]
}

function formilyTreePopup(root: HTMLElement): HTMLElement | undefined {
  return visiblePopups('.ud__select__dropdown', root)
    .find(popup => !!popup.querySelector('.ud__treeSelect__overlay,.ud__tree__overlay,.ud__tree__node'))
}

function formilyTreeDepth(node: HTMLElement): number {
  return Array.from(node.children).filter(child => child.classList.contains('ud__tree__node__indent')).length
}

function formilyTreeNodeLabel(node: HTMLElement): string {
  return clean(node.querySelector('.ud__tree__node__label')?.textContent)
}

function formilyTreeTarget(popup: HTMLElement, token: string): HTMLElement | undefined {
  const expected = normalize(normalizeFeishuCityName(token))
  const matches = Array.from(popup.querySelectorAll<HTMLElement>('.ud__tree__node'))
    .filter(visible)
    .filter(node => normalize(normalizeFeishuCityName(formilyTreeNodeLabel(node))) === expected)
  if (!matches.length) return undefined
  const maxDepth = Math.max(...matches.map(formilyTreeDepth))
  const deepest = matches.filter(node => formilyTreeDepth(node) === maxDepth)
  return deepest.length === 1 ? deepest[0] : undefined
}

function formilyTreeSearchInput(binding: FeishuFieldBinding): HTMLInputElement | null {
  return binding.item.querySelector<HTMLInputElement>('.ud__select__selector__search__input,input[role="combobox"]')
}

function formilyTreeSelection(binding: FeishuFieldBinding): string[] {
  return Array.from(binding.item.querySelectorAll<HTMLElement>('.ud__select__selector__tag .ud__tag__content'))
    .map(node => clean(node.textContent)).filter(Boolean)
}

async function searchFormilyTreeOption(binding: FeishuFieldBinding, popup: HTMLElement, token: string): Promise<HTMLElement | undefined> {
  const input = formilyTreeSearchInput(binding)
  if (!input) throw new Error('tree_search_not_found')
  setNativeValue(input, '')
  await sleep(input, 30)
  setNativeValue(input, token)
  return await waitFor(() => formilyTreeTarget(popup, token), binding.item, 1800)
}

/** Select a city from a UD Formily tree by exact path label; multi selects require every confirmed city. */
async function chooseFormilyTreeSelect(binding: FeishuFieldBinding, value: string, root: HTMLElement, popup: HTMLElement, restoring = false): Promise<FormilyActionResult> {
  const tokens = treeSelectTokens(value)
  const original = selectDisplay(binding)
  if (!tokens.length) return { status: 'failed', reason: 'missing_confirmed_fact', verified: false }
  if (!binding.field.multiple && tokens.length !== 1) return { status: 'failed', reason: 'invalid_single_tree_value', verified: false }
  let changed = false
  let activePopup = popup
  try {
    if (binding.field.multiple && original) {
      // 先确认每个新城市都能找到，不能因候选缺失而丢掉原有选择。
      for (const token of tokens) {
        if (!await searchFormilyTreeOption(binding, activePopup, token)) throw new Error(`option_not_found:${token}`)
      }
      if (!clearUdSelect(binding)) throw new Error('existing_value_clear_failed')
      changed = true
    }
    for (const token of tokens) {
      if (!visible(activePopup)) {
        const trigger = selectTrigger(binding)
        if (!trigger) throw new Error('select_control_not_found')
        await clickElement(trigger, 'tree_trigger')
        activePopup = await waitFor(() => formilyTreePopup(root), root, 1400) || activePopup
      }
      if (!visible(activePopup)) throw new Error('popup_unavailable')
      const node = await searchFormilyTreeOption(binding, activePopup, token)
      if (!node) throw new Error(`option_not_found:${token}`)
      if (binding.field.multiple) {
        const checkbox = node.querySelector<HTMLInputElement>('input[type="checkbox"]')
        if (!checkbox) throw new Error('tree_checkbox_not_found')
        checkbox.click()
        changed = true
        const confirmed = await waitFor(() => formilyTreeSelection(binding)
          .some(label => normalize(normalizeFeishuCityName(label)) === normalize(token)), root, 1200)
        if (!confirmed) throw new Error('tree_option_not_confirmed')
      } else {
        const label = node.querySelector<HTMLElement>('.ud__tree__node__label') || node
        await clickElement(label, 'tree_option')
        changed = true
        const matched = await waitFor(() => {
          const actual = selectDisplay(binding)
          return actual && (sameFeishuOptionDisplay(binding.field, token, actual, sameRankingBucket) || normalize(actual) === normalize(token)) ? actual : undefined
        }, root, 1200)
        if (!matched) throw new Error('tree_readback_mismatch')
      }
    }
    if (binding.field.multiple) {
      const selected = formilyTreeSelection(binding)
      const complete = selected.length === tokens.length
        && tokens.every(token => selected.some(label => normalize(normalizeFeishuCityName(label)) === normalize(token)))
      if (!complete) throw new Error('tree_readback_mismatch')
    }
    if (!await closePopup(root, activePopup)) throw new Error('popup_not_closed')
    const labels = binding.field.multiple ? formilyTreeSelection(binding) : [selectDisplay(binding)].filter(Boolean)
    const raw = value.split(/\s*[、,，/;；\n]\s*/).map(clean).filter(Boolean)
    const exact = raw.length === labels.length && raw.every(part => labels.some(label => normalize(part) === normalize(label)))
    return { status: 'filled', reason: binding.field.multiple ? 'tree_multiselect_readback_matched' : 'tree_select_readback_matched', verified: true, mappingTier: exact ? 'exact' : 'normalized' }
  } catch (error) {
    const closed = await closePopup(root, activePopup).catch(() => false)
    let restored = selectDisplay(binding) === original
    if (closed && changed && !restored && !restoring) {
      if (!original) restored = clearUdSelect(binding)
      else {
        try {
          const trigger = selectTrigger(binding)
          if (trigger) await clickElement(trigger, 'tree_trigger')
          const layer = await waitFor(() => formilyTreePopup(root), root, 1400)
          if (layer) restored = (await chooseFormilyTreeSelect(binding, original, root, layer, true)).verified && formilyValueMatches(binding, original)
        } catch { restored = false }
      }
    }
    return actionFailure(error, !closed || !restored)
  }
}

/** Strict UD Select: choose a unique exact option (or conservative ranking bucket), never the hovered item. */
export async function chooseFormilySelect(binding: FeishuFieldBinding, value: string): Promise<FormilyActionResult> {
  const root = selectRoot(binding)
  const trigger = selectTrigger(binding)
  if (!root || !trigger) return { status: 'failed', reason: 'select_control_not_found', verified: false }
  const before = selectDisplay(binding)
  let popup: HTMLElement | undefined
  try {
    if (before && (sameFeishuOptionDisplay(binding.field, value, before, sameRankingBucket) || normalize(before) === normalize(value))) {
      return { status: 'filled', reason: 'select_already_matched', verified: true }
    }
    await positionForPopover(root)
    await clickElement(trigger, 'select_trigger')
    popup = await waitFor(() => visiblePopups('.ud__select__dropdown', root).at(-1), root, 1400)
    if (!popup) throw new Error('popup_unavailable')
    if (popup.querySelector('.ud__treeSelect__overlay,.ud__tree__overlay,.ud__tree__node')) {
      return await chooseFormilyTreeSelect(binding, value, root, popup)
    }
    if (binding.field.multiple) {
      const closed = await closePopup(root, popup)
      return { status: 'failed', reason: closed ? 'multiselect_manual' : 'multiselect_manual:popup_not_closed', verified: false }
    }
    const resolveOption = (): { option: HTMLElement; mappingTier: FillAction['mappingTier'] } | undefined => {
      if (!popup) return undefined
      const exact = udOption(popup, value)
      if (exact) return { option: exact, mappingTier: normalize(clean(exact.textContent)) === normalize(value) ? 'exact' : 'normalized' }
      for (const candidate of feishuOptionCandidates(binding.field, value)) {
        const matched = udOption(popup, candidate)
        if (matched) return { option: matched, mappingTier: normalize(clean(matched.textContent)) === normalize(value) ? 'exact' : 'normalized' }
      }
      const bucket = matchRankingBucket(value, udOptionLabels(popup))
      if (bucket) {
        const matches = Array.from(popup.querySelectorAll<HTMLElement>('.ud__select__list__item')).filter(visible)
          .filter(item => normalize(clean(item.textContent)) === normalize(bucket.value))
        if (matches.length === 1) return { option: matches[0], mappingTier: bucket.tier }
      }
      return undefined
    }
    const resolved = resolveOption()
    if (!resolved) {
      const closed = await closePopup(root, popup)
      return actionFailure(new Error('option_not_found'), !closed)
    }
    const { option, mappingTier } = resolved
    const expectedLabel = clean(option.textContent)
    await clickElement(option, 'select_option')
    if (!await closePopup(root, popup)) throw new Error('popup_not_closed')
    const matched = await waitFor(() => {
      const actual = selectDisplay(binding)
      return actual && (sameFeishuOptionDisplay(binding.field, value, actual, sameRankingBucket) || normalize(actual) === normalize(expectedLabel)) ? actual : undefined
    }, root, 1200)
    if (!matched) {
      const restored = before ? false : clearUdSelect(binding)
      return actionFailure(new Error('select_readback_mismatch'), !restored)
    }
    return { status: 'filled', reason: 'select_readback_matched', verified: true, mappingTier }
  } catch (error) {
    const closed = await closePopup(root, popup).catch(() => false)
    const restored = before
      ? sameFeishuOptionDisplay(binding.field, before, selectDisplay(binding), sameRankingBucket) || normalize(selectDisplay(binding)) === normalize(before)
      : clearUdSelect(binding)
    return actionFailure(error, !closed || !restored)
  }
}

/** UD Radio group selected state is exposed through the checked wrapper, not input.value. */
export async function chooseFormilyRadio(binding: FeishuFieldBinding, value: string): Promise<FormilyActionResult> {
  const group = binding.item.querySelector<HTMLElement>('.ud__radio-group')
  if (!group) return { status: 'failed', reason: 'radio_group_not_found', verified: false }
  const choices = Array.from(group.querySelectorAll<HTMLElement>('.ud__radio__wrapper')).filter(wrapper => fieldRadioLabel(wrapper) === clean(value))
  if (choices.length !== 1) return { status: 'failed', reason: 'option_not_found', verified: false }
  try {
    await clickElement(choices[0], 'radio_option')
    const verified = await waitFor(() => {
      const checked = group.querySelector<HTMLElement>('.ud__radio__wrapper--checked')
      return !!checked && fieldRadioLabel(checked) === clean(value)
    }, group, 1200)
    return verified
      ? { status: 'filled', reason: 'radio_readback_matched', verified: true }
      : { status: 'failed', reason: 'radio_readback_mismatch', verified: false }
  } catch (error) {
    return actionFailure(error)
  }
}

export async function chooseFormilyCheckbox(binding: FeishuFieldBinding, value: FieldValue): Promise<FormilyActionResult> {
  const input = binding.item.querySelector<HTMLInputElement>('input[type="checkbox"]')
  if (!input) return { status: 'failed', reason: 'checkbox_not_found', verified: false }
  const expected = value === true || value === 'true'
  try {
    if (input.checked === expected) return { status: 'filled', reason: 'checkbox_already_matched', verified: true }
    const wrapper = input.closest<HTMLElement>('label') || binding.item
    if (visible(wrapper)) await clickElement(wrapper, 'checkbox')
    else input.click()
    if (input.checked !== expected) input.click()
    const verified = await waitFor(() => input.checked === expected, input, 1000)
    return verified
      ? { status: 'filled', reason: 'checkbox_readback_matched', verified: true }
      : { status: 'failed', reason: 'checkbox_readback_mismatch', verified: false }
  } catch (error) {
    return actionFailure(error)
  }
}

function panelVisible(anchor: Element): HTMLElement | undefined {
  return visiblePopups('.throne-biz-date-range-picker-panel', anchor).at(-1)
}

function panelCells(panel: HTMLElement): HTMLElement[] {
  const interactive = Array.from(panel.querySelectorAll<HTMLElement>('.ud__picker__cell-interactive-area')).filter(visible)
  if (interactive.length) return interactive
  return Array.from(panel.querySelectorAll<HTMLElement>('.ud__picker-year-panel-cell,.ud__picker-month-panel-cell,.ud__picker__cell')).filter(visible)
}

function panelYearRange(panel: HTMLElement): { min: number; max: number } | undefined {
  const years = panelCells(panel).map(cell => Number(clean(cell.textContent))).filter(value => Number.isInteger(value) && value >= 1900 && value <= 2200)
  if (!years.length) return undefined
  return { min: Math.min(...years), max: Math.max(...years) }
}

async function openRangePanel(input: HTMLInputElement): Promise<HTMLElement> {
  const existing = panelVisible(input)
  if (existing) { await closePopup(input, existing); await sleep(input, 80) }
  await positionForPopover(input)
  await clickElement(input, 'date_range_input')
  const panel = await waitFor(() => panelVisible(input), input, 1800)
  if (!panel) throw new Error('date_panel_unavailable')
  return panel
}

async function chooseMonthInPanel(input: HTMLInputElement, year: string, month: string): Promise<void> {
  const targetYear = Number(year)
  if (!Number.isInteger(targetYear) || targetYear < 1900 || targetYear > 2100) throw new Error(`period_option_not_found:${year}`)
  let panel = panelVisible(input)
  if (!panel) panel = await openRangePanel(input)
  const headerButton = panel.querySelector<HTMLElement>('.ud__picker-panel-header-btn')
  if (!headerButton) throw new Error('date_panel_header_unavailable')
  const currentCells = panelCells(panel)
  if (!currentCells.some(cell => clean(cell.textContent).endsWith('年') || /^\d{4}$/.test(clean(cell.textContent)))) await clickElement(headerButton, 'date_year_toggle')
  for (let attempt = 0; attempt < 16; attempt++) {
    panel = panelVisible(input) || panel
    const range = panelYearRange(panel)
    if (!range) throw new Error('date_year_panel_unavailable')
    if (targetYear >= range.min && targetYear <= range.max) {
      const yearOption = panelCells(panel).filter(cell => clean(cell.textContent) === year)
      if (yearOption.length !== 1) throw new Error(`period_option_not_found:${year}`)
      await clickElement(yearOption[0], 'date_year_option')
      const monthPanel = await waitFor(() => panelVisible(input), input, 1200)
      if (!monthPanel) throw new Error('date_month_panel_unavailable')
      const monthOption = panelCells(monthPanel).filter(cell => normalize(clean(cell.textContent)) === normalize(`${month}月`) || clean(cell.textContent) === month)
      if (monthOption.length !== 1) throw new Error(`period_option_not_found:${year}-${month}`)
      await clickElement(monthOption[0], 'date_month_option')
      await waitFor(() => clean(input.value) === `${year}-${month}`, input, 1400)
      if (clean(input.value) !== `${year}-${month}`) throw new Error('date_range_readback_mismatch')
      if (!await closePopup(input, panelVisible(input))) throw new Error('popup_not_closed')
      return
    }
    const navigations = Array.from(panel.querySelectorAll<HTMLElement>('.ud__picker-panel-header-icon')).filter(button => visible(button) && !button.classList.contains('ud__picker-panel-header-collapse'))
    const direction = targetYear < range.min ? 0 : navigations.length - 1
    const navigation = navigations[direction]
    if (!navigation) throw new Error(`period_option_not_found:${year}`)
    const beforeText = clean(panel.textContent)
    await clickElement(navigation, 'date_year_navigation')
    await waitFor(() => {
      const next = panelVisible(input) || panel!
      return clean(next.textContent) !== beforeText && !!panelYearRange(next)
    }, input, 1200)
  }
  throw new Error(`period_option_not_found:${year}`)
}

async function chooseUntilNow(input: HTMLInputElement): Promise<void> {
  let panel = panelVisible(input) || await openRangePanel(input)
  let until = Array.from(panel.querySelectorAll<HTMLElement>('.throne-biz-date-range-picker-cell')).filter(visible).find(cell => clean(cell.textContent) === '至今')
  if (!until) until = await waitFor(() => {
    const current = panelVisible(input) || panel
    return Array.from(current.querySelectorAll<HTMLElement>('.throne-biz-date-range-picker-cell')).filter(visible).find(cell => clean(cell.textContent) === '至今')
  }, input, 1200)
  if (!until) throw new Error('until_now_not_found')
  await clickElement(until, 'until_now')
  await waitFor(() => clean(input.value) === '至今', input, 1400)
  if (clean(input.value) !== '至今') throw new Error('date_range_readback_mismatch')
  if (!await closePopup(input, panelVisible(input))) throw new Error('popup_not_closed')
}

async function clearDateInput(input: HTMLInputElement): Promise<boolean> {
  const wrapper = input.closest<HTMLElement>('.throne-biz-date-range-picker-input')
  const clear = wrapper?.querySelector<HTMLElement>('.ud__input__clear-icon')
  if (!clear) return false
  if (clean(input.value)) forceClick(clear)
  await sleep(input, 80)
  if (clean(input.value)) return false
  const panel = panelVisible(input)
  if (panel && !await closePopup(input, panel)) return false
  return clean(input.value) === '' && !panelVisible(input)
}

/** UD date-range picker uses month mode, decade navigation and an end-only 至今 footer. */
export async function setFormilyMonthRange(binding: FeishuFieldBinding, value: string | string[]): Promise<FormilyActionResult> {
  const inputs = rangeInputs(binding)
  if (inputs.length < 2) return { status: 'failed', reason: 'date_range_control_not_found', verified: false }
  const parts = Array.isArray(value) ? value : value.split(/\s*\/\s*/)
  if (parts.length !== 2 || parts.some(part => !part)) return { status: 'failed', reason: 'invalid_date_range', verified: false }
  const [start, end] = parts
  if (!/^\d{4}-\d{2}$/.test(start) || (!/^\d{4}-\d{2}$/.test(end) && end !== '至今')) return { status: 'failed', reason: 'invalid_date_range', verified: false }
  if (end !== '至今' && start > end) return { status: 'failed', reason: 'invalid_date_range_order', verified: false }
  const before = inputs.map(input => clean(input.value))
  if (normalize(before.join(' / ')) === normalize([start, end].join(' / '))) return { status: 'filled', reason: 'date_range_already_matched', verified: true }
  try {
    await chooseMonthInPanel(inputs[0], start.slice(0, 4), start.slice(5, 7))
    if (end === '至今') await chooseUntilNow(inputs[1])
    else await chooseMonthInPanel(inputs[1], end.slice(0, 4), end.slice(5, 7))
    await sleep(inputs[0], 120)
    if (!inputs.every((input, index) => clean(input.value) === parts[index])) throw new Error('date_range_readback_mismatch')
    if (panelVisible(inputs[0])) throw new Error('popup_not_closed')
    return { status: 'filled', reason: 'date_range_readback_matched', verified: true }
  } catch (error) {
    const panel = panelVisible(inputs[0])
    const closed = await closePopup(inputs[0], panel).catch(() => false)
    let restored = false
    try {
      if (before[0]) await chooseMonthInPanel(inputs[0], before[0].slice(0, 4), before[0].slice(5, 7))
      else if (!await clearDateInput(inputs[0])) throw new Error('start_restore_failed')
      if (before[1] === '至今') await chooseUntilNow(inputs[1])
      else if (before[1]) await chooseMonthInPanel(inputs[1], before[1].slice(0, 4), before[1].slice(5, 7))
      else if (!await clearDateInput(inputs[1])) throw new Error('end_restore_failed')
      restored = inputs.every((input, index) => clean(input.value) === before[index]) && !panelVisible(inputs[0])
    } catch { restored = false }
    if (!restored) return { status: 'blocked', reason: `${error instanceof Error ? error.message : String(error)}:rollback_unverified`, verified: false }
    return actionFailure(error, !closed)
  }
}

/** Year picker opens a decade grid and writes YYYY to its input. */
export async function fillFormilyYear(binding: FeishuFieldBinding, value: string): Promise<FormilyActionResult> {
  const year = value.match(/^(\d{4})/)?.[1]
  const input = pickerInput(binding)
  if (!year) return { status: 'failed', reason: 'invalid_year_value', verified: false }
  if (!input) return { status: 'failed', reason: 'year_input_not_found', verified: false }
  const before = clean(input.value)
  try {
    assertEditable(input)
    if (before === year) return { status: 'filled', reason: 'year_already_matched', verified: true }
    await positionForPopover(input)
    await clickElement(input, 'year_picker_input')
    let popup = await waitFor(() => visiblePopups('.ud__picker-dropdown', input).at(-1), input, 1600)
    if (!popup) throw new Error('year_popup_unavailable')
    const target = Number(year)
    for (let attempt = 0; attempt < 16; attempt++) {
      popup = visiblePopups('.ud__picker-dropdown', input).at(-1) || popup
      const range = panelYearRange(popup)
      if (!range) throw new Error('year_options_unavailable')
      if (target >= range.min && target <= range.max) {
        const matches = panelCells(popup).filter(cell => clean(cell.textContent) === year)
        if (matches.length !== 1) throw new Error(`year_not_found:${year}`)
        await clickElement(matches[0], 'year_option')
        await waitFor(() => clean(input.value) === year, input, 1200)
        if (clean(input.value) !== year) throw new Error('year_readback_mismatch')
        if (!await closePopup(input, visiblePopups('.ud__picker-dropdown', input).at(-1))) throw new Error('popup_not_closed')
        return { status: 'filled', reason: 'year_readback_matched', verified: true }
      }
      const buttons = Array.from(popup.querySelectorAll<HTMLElement>('.ud__picker-panel-header-icon')).filter(visible)
      const navigation = target < range.min ? buttons[0] : buttons[1] || buttons.at(-1)
      if (!navigation) throw new Error(`year_not_found:${year}`)
      const beforeText = clean(popup.textContent)
      await clickElement(navigation, 'year_navigation')
      await waitFor(() => {
        const next = visiblePopups('.ud__picker-dropdown', input).at(-1)
        return !!next && clean(next.textContent) !== beforeText && !!panelYearRange(next)
      }, input, 1200)
    }
    throw new Error(`year_not_found:${year}`)
  } catch (error) {
    const popup = visiblePopups('.ud__picker-dropdown', input).at(-1)
    const closed = await closePopup(input, popup).catch(() => false)
    let restored = false
    try {
      if (before) {
        setNativeValue(input, before)
        restored = clean(input.value) === before
      } else {
        const clear = binding.item.querySelector<HTMLElement>('.ud__picker-inputWrapper-clear')
        if (clear) forceClick(clear)
        restored = clean(input.value) === ''
      }
    } catch { restored = false }
    if (!restored) return { status: 'blocked', reason: `${error instanceof Error ? error.message : String(error)}:rollback_unverified`, verified: false }
    return actionFailure(error, !closed)
  }
}

/** Add one UD Formily record; the first work record is revealed by clearing its no-experience gate. */
export async function addFormilyRecord(root: Document | HTMLElement, sectionKeyValue: FeishuSectionKey, beforeCount: number): Promise<FormilyActionResult> {
  const module = findFormilyModule(root, sectionKeyValue)
  if (!module) return { status: 'failed', reason: 'section_not_found', verified: false }
  const target = resolveFormilyFeishuAddButton(root, sectionKeyValue)
  if (!target) return { status: 'failed', reason: 'add_button_not_found', verified: false }
  try {
    const gate = sectionKeyValue === 'work' ? target.matches('label,.applyFormModuleWrapper-no-experience') ? target : null : null
    if (gate) {
      const checkbox = gate.querySelector<HTMLInputElement>('input[type="checkbox"]')
      if (!checkbox || !checkbox.checked) return { status: 'failed', reason: 'work_gate_not_checked', verified: false }
      await clickElement(gate, 'work_no_experience_gate')
      if (checkbox.checked) checkbox.click()
      const opened = await waitFor(() => countFormilyRecords(root, sectionKeyValue) === beforeCount + 1, gate, 2200)
      if (!opened || checkbox.checked) return { status: 'failed', reason: 'record_count_unchanged', verified: false }
      return { status: 'filled', reason: 'record_count_increased', verified: true }
    }
    await clickElement(target, 'add_record')
    const increased = await waitFor(() => countFormilyRecords(root, sectionKeyValue) === beforeCount + 1, target, 2600)
    return increased
      ? { status: 'filled', reason: 'record_count_increased', verified: true }
      : { status: 'failed', reason: 'record_count_unchanged', verified: false }
  } catch (error) {
    return actionFailure(error)
  }
}

/** Feishu UD Formily action dispatcher; every mutation returns fresh readback evidence. */
export async function fillFormilyField(binding: FeishuFieldBinding, value: FieldValue): Promise<FormilyActionResult> {
  if (Array.isArray(value)) return setFormilyMonthRange(binding, value)
  if (typeof value === 'boolean') return chooseFormilyCheckbox(binding, value)
  switch (binding.field.controlType) {
    case 'text':
    case 'textarea':
    case 'month':
    case 'date':
      return fillFormilyText(binding, value)
    case 'year':
      return fillFormilyYear(binding, value)
    case 'autocomplete':
      return chooseFormilyAutocomplete(binding, value)
    case 'select':
      return chooseFormilySelect(binding, value)
    case 'month_range':
      return setFormilyMonthRange(binding, value)
    case 'radio':
      return chooseFormilyRadio(binding, value)
    case 'checkbox':
      return chooseFormilyCheckbox(binding, value)
    case 'file':
      return { status: 'failed', reason: 'file_upload_not_supported', verified: false }
    default:
      return { status: 'failed', reason: 'unsupported_control', verified: false }
  }
}
