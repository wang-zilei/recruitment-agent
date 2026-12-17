/** Execute Feishu ATSX and UD Formily controls and require a fresh DOM readback after every mutation. */
import type { FillAction } from '@recruitment/contracts'
import { matchRankingBucket, normalizeOptionText, sameConfirmedLines, sameRankingBucket } from '@recruitment/profile'
import {
  captureFeishuPage,
  resolveFeishuAddButton,
  type FeishuFieldBinding,
  type FeishuSectionKey,
} from './capture'

export type FeishuActionResult = {
  status: 'filled' | 'failed' | 'blocked'
  reason: string
  verified: boolean
  mappingTier?: FillAction['mappingTier']
}

type FieldValue = string | string[] | boolean

function clean(value: string | null | undefined): string {
  return String(value ?? '').replace(/\s+/g, ' ').trim()
}

function normalize(value: string): string {
  return clean(value).toLowerCase().replace(/[\s/／]/g, '')
}

function viewOf(element: Element): Window & typeof globalThis {
  const view = element.ownerDocument.defaultView
  if (!view) throw new Error('window_unavailable')
  return view
}

function sleep(element: Element, milliseconds: number): Promise<void> {
  return new Promise(resolve => viewOf(element).setTimeout(resolve, milliseconds))
}

async function waitFor<T>(read: () => T | undefined | false, element: Element, timeout = 1800): Promise<T | undefined> {
  const started = Date.now()
  while (Date.now() - started < timeout) {
    const result = read()
    if (result !== undefined && result !== false) return result
    await sleep(element, 40)
  }
  return undefined
}

function visible(element: Element): boolean {
  if (!element.isConnected) return false
  const view = viewOf(element)
  for (let node: Element | null = element; node; node = node.parentElement) {
    const style = view.getComputedStyle(node)
    if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') return false
  }
  const rect = element.getBoundingClientRect()
  return rect.width > 0 && rect.height > 0
}

function assertEditable(element: HTMLElement): void {
  if (element.hasAttribute('disabled') || element.hasAttribute('readonly') || element.getAttribute('aria-disabled') === 'true') {
    throw new Error('control_not_editable')
  }
}

function clickableTarget(element: HTMLElement): HTMLElement {
  return element
}

function sharesDateSurface(target: Element, hit: Element): boolean {
  const selector = '.atsx-date-picker-period-month,.atsx-date-picker-period-month-panel,.atsx-date-picker,.atsx-date-picker-panel,.atsx-calendar-year-panel,.throne-biz-date-range-picker-panel,.ud__picker-date-panel,.ud__picker-panel,.ud__picker-dropdown,.ud__dropdown'
  const targetSurface = target.closest(selector)
  return !!targetSurface && targetSurface === hit.closest(selector)
}

function pointInRect(rect: DOMRect, ratio: number): { x: number; y: number } {
  return {
    x: rect.left + Math.max(1, Math.min(rect.width - 1, rect.width * ratio)),
    y: rect.top + rect.height / 2,
  }
}

async function clickElement(element: HTMLElement, context = 'control'): Promise<void> {
  const target = clickableTarget(element)
  if (!visible(target)) throw new Error('control_not_visible')
  const view = viewOf(target)
  const scroller = (() => {
    for (let node = target.parentElement; node && node !== view.document.body; node = node.parentElement) {
      const style = view.getComputedStyle(node)
      if (/(auto|scroll)/.test(style.overflowY) && node.scrollHeight > node.clientHeight) return node
    }
    return null
  })()
  if (scroller) {
    let targetRect = target.getBoundingClientRect()
    const scrollerRect = scroller.getBoundingClientRect()
    if (targetRect.top < scrollerRect.top || targetRect.bottom > scrollerRect.bottom) {
      scroller.scrollTop += targetRect.top - scrollerRect.top - Math.max(0, (scroller.clientHeight - targetRect.height) / 2)
      await sleep(target, 50)
    }
  }
  let rect = target.getBoundingClientRect()
  const inView = rect.left >= 0 && rect.top >= 0 && rect.right <= view.innerWidth && rect.bottom <= view.innerHeight
  if (!inView) {
    target.scrollIntoView?.({ block: 'center', inline: 'nearest' })
    await sleep(target, 50)
    rect = target.getBoundingClientRect()
  }
  const sample = () => {
    for (const ratio of [0.5, 0.25, 0.75]) {
      const point = pointInRect(target.getBoundingClientRect(), ratio)
      const hit = view.document.elementFromPoint(point.x, point.y)
      if (!hit || hit === target || target.contains(hit) || hit.contains(target) || sharesDateSurface(target, hit)) {
        return { hit, point }
      }
    }
    const point = pointInRect(target.getBoundingClientRect(), 0.5)
    return { hit: view.document.elementFromPoint(point.x, point.y), point }
  }
  const obstructed = (hit: Element | null): boolean => !!hit && hit !== target && !target.contains(hit) && !hit.contains(target) && !sharesDateSurface(target, hit)
  let { hit, point } = sample()
  // UD overlays animate into their portal layer; wait briefly for the real hit target before declaring obstruction.
  if (obstructed(hit)) {
    const settleDeadline = Date.now() + 650
    while (Date.now() < settleDeadline) {
      await sleep(target, 45)
      const settled = sample()
      hit = settled.hit
      point = settled.point
      if (!obstructed(hit)) break
    }
  }
  if (obstructed(hit)) {
    target.scrollIntoView?.({ block: 'center', inline: 'nearest' })
    await sleep(target, 80)
    const retried = sample()
    hit = retried.hit
    point = retried.point
  }
  if (obstructed(hit)) {
    throw new Error(`control_obstructed:${hit?.tagName.toLowerCase() || 'unknown'}:${context}`)
  }
  target.focus({ preventScroll: true })
  const init = { bubbles: true, cancelable: true, composed: true, button: 0, pointerId: 1, pointerType: 'mouse', clientX: point.x, clientY: point.y }
  target.dispatchEvent(view.PointerEvent ? new view.PointerEvent('pointerdown', init) : new view.MouseEvent('mousedown', init))
  target.dispatchEvent(new view.MouseEvent('mousedown', init))
  target.dispatchEvent(view.PointerEvent ? new view.PointerEvent('pointerup', init) : new view.MouseEvent('mouseup', init))
  target.dispatchEvent(new view.MouseEvent('mouseup', init))
  target.click()
}

/** Clear icons are revealed by CSS hover; the programmatic click still reaches the owning control handler. */
async function clickTransparentControl(element: HTMLElement, context = 'control'): Promise<void> {
  const target = clickableTarget(element)
  if (!target.isConnected || target.getBoundingClientRect().width <= 0 || target.getBoundingClientRect().height <= 0) throw new Error('control_not_visible')
  const view = viewOf(target)
  const init = { bubbles: true, cancelable: true, composed: true, button: 0, pointerId: 1, pointerType: 'mouse' }
  target.dispatchEvent(new view.MouseEvent('mouseover', init))
  target.dispatchEvent(new view.MouseEvent('mousedown', init))
  target.dispatchEvent(new view.MouseEvent('mouseup', init))
  target.click()
  if (!target.isConnected) return
  // Keep the context in the signature so callers can report the same stable failure reasons.
  void context
}

function nearestPageScroller(element: HTMLElement): HTMLElement | null {
  const view = viewOf(element)
  for (let node = element.parentElement; node && node !== view.document.body; node = node.parentElement) {
    const style = view.getComputedStyle(node)
    if (/(auto|scroll)/.test(style.overflowY) && node.scrollHeight > node.clientHeight && node.clientHeight > 240) return node
  }
  return null
}

async function positionForPopover(element: HTMLElement): Promise<void> {
  const scroller = nearestPageScroller(element)
  if (scroller) {
    const rect = element.getBoundingClientRect()
    const container = scroller.getBoundingClientRect()
    const targetY = Math.min(180, container.height * 0.25)
    scroller.scrollTop += rect.top - container.top - targetY
    await sleep(element, 60)
  } else {
    element.scrollIntoView?.({ block: 'center', inline: 'nearest' })
    await sleep(element, 40)
  }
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

function attrValue(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')
}

function isFormily(binding: FeishuFieldBinding): boolean {
  return binding.field.variant === 'formily'
}

function selectRoot(binding: FeishuFieldBinding): HTMLElement {
  if (binding.element.matches('.atsx-select,.ud__select')) return binding.element
  return binding.element.closest<HTMLElement>('.atsx-select,.ud__select') || binding.element
}

function selectTrigger(binding: FeishuFieldBinding): HTMLElement {
  const root = selectRoot(binding)
  if (root.matches('.ud__select')) {
    const schoolInput = root.querySelector<HTMLElement>('.ud__input input.ud__native-input')
    return schoolInput || root.querySelector<HTMLElement>('.ud__select__selector') || root
  }
  return root.querySelector<HTMLElement>('[role="combobox"]') || root
}

function selectDisplay(binding: FeishuFieldBinding): string {
  const root = selectRoot(binding)
  if (root.matches('.ud__select')) {
    const schoolInput = root.querySelector<HTMLInputElement>('.ud__input input.ud__native-input')
    if (schoolInput) return clean(schoolInput.value)
    return clean(root.querySelector<HTMLElement>('.ud__select__selector__selectItem')?.textContent)
  }
  const selected = root.querySelector<HTMLElement>('.atsx-select-selection-selected-value')
  if (selected) return clean(selected.getAttribute('label') || selected.getAttribute('title') || selected.textContent)
  if (root.classList.contains('atsx-select-combobox')) {
    if (root.classList.contains('atsx-select-open')) return ''
    const input = root.querySelector<HTMLInputElement>('input.atsx-select-search__field')
    return clean(input?.value)
  }
  const rendered = root.querySelector<HTMLElement>('[data-cy="contentRender"]')
  return clean(rendered?.getAttribute('label') || rendered?.getAttribute('title') || rendered?.textContent)
}

function selectPopup(binding: FeishuFieldBinding): HTMLElement | undefined {
  const trigger = selectTrigger(binding)
  const document = trigger.ownerDocument
  const controlledId = trigger.getAttribute('aria-controls')
  const controlled = controlledId ? document.getElementById(controlledId) : null
  const owned = controlled?.closest<HTMLElement>('.atsx-select-dropdown')
  if (owned && visible(owned)) return owned
  const roots = isFormily(binding) ? '.ud__select__dropdown' : '.atsx-select-dropdown'
  return Array.from(document.querySelectorAll<HTMLElement>(roots))
    .filter(visible)
    .sort((left, right) => {
      const triggerRect = trigger.getBoundingClientRect()
      const leftRect = left.getBoundingClientRect()
      const rightRect = right.getBoundingClientRect()
      return Math.abs(leftRect.top - triggerRect.bottom) - Math.abs(rightRect.top - triggerRect.bottom)
    })[0]
}

function optionElements(popup: HTMLElement): HTMLElement[] {
  return Array.from(popup.querySelectorAll<HTMLElement>('[role="option"],.atsx-select-dropdown-menu-item,.ud__select__list__item')).filter(visible)
}

function optionLabel(option: Element): string {
  return clean(option.getAttribute('label') || option.getAttribute('title') || option.getAttribute('aria-label') || option.textContent)
}

function radioLabel(choice: HTMLElement): string {
  const label = choice.querySelector<HTMLElement>(':scope > span:last-child,.ud__radio__label-content') || choice
  return clean(choice.getAttribute('label') || choice.getAttribute('title') || label.getAttribute('label') || label.getAttribute('title') || label.textContent)
}

function exactOption(popup: HTMLElement, value: string): HTMLElement | undefined {
  const matches = optionElements(popup).filter(option => normalize(optionLabel(option)) === normalize(value))
  return matches.length === 1 ? matches[0] : undefined
}

function dispatchOutsidePointer(element: Element): void {
  const view = viewOf(element)
  const body = view.document.body
  const init = { bubbles: true, cancelable: true, composed: true, clientX: 8, clientY: 120 }
  body.dispatchEvent(view.PointerEvent ? new view.PointerEvent('pointerdown', init) : new view.MouseEvent('mousedown', init))
  body.dispatchEvent(new view.MouseEvent('mousedown', init))
  body.dispatchEvent(new view.MouseEvent('mouseup', init))
  body.dispatchEvent(new view.MouseEvent('click', init))
}

async function closeSelectPopup(binding: FeishuFieldBinding, popup: HTMLElement): Promise<boolean> {
  const trigger = selectTrigger(binding)
  if (await waitFor(() => !visible(popup), trigger, 700)) return true
  trigger.dispatchEvent(new (viewOf(trigger).KeyboardEvent)('keydown', { key: 'Escape', code: 'Escape', bubbles: true, composed: true }))
  dispatchOutsidePointer(trigger)
  return !!await waitFor(() => !visible(popup), trigger, 900)
}

function resultFromError(error: unknown, blocked = false): FeishuActionResult {
  const message = error instanceof Error ? error.message : String(error)
  if (blocked) return { status: 'blocked', reason: message, verified: false }
  return { status: 'failed', reason: message, verified: false }
}

function textInputFor(binding: FeishuFieldBinding): HTMLInputElement | HTMLTextAreaElement | null {
  if (binding.field.controlType === 'textarea') {
    return binding.item.querySelector<HTMLTextAreaElement>('textarea.atsx-input,textarea.ud__textarea,textarea.ud-scrollbar,textarea')
  }
  if (isFormily(binding)) {
    return binding.item.querySelector<HTMLInputElement>('input.ud__native-input:not(.ud__select__selector__search__input):not(.ud__picker-input)')
  }
  return binding.item.querySelector<HTMLInputElement | HTMLTextAreaElement>('input.atsx-input,textarea.atsx-input')
}

function selectSearchInput(binding: FeishuFieldBinding, root: HTMLElement): HTMLInputElement | null {
  if (binding.field.controlType !== 'autocomplete') return null
  if (isFormily(binding)) return root.querySelector<HTMLInputElement>('.ud__input input.ud__native-input') || root.querySelector<HTMLInputElement>('.ud__select-combobox input')
  return root.querySelector<HTMLInputElement>('input.atsx-select-search__field')
}

function assertSelectEditable(root: HTMLElement, trigger: HTMLElement): void {
  if (root.classList.contains('ud__select--disabled') || root.querySelector('.ud__select__selector-disabled') || root.querySelector('input:disabled')) {
    throw new Error('control_not_editable')
  }
  assertEditable(trigger)
}

function selectScroller(popup: HTMLElement): HTMLElement | null {
  return popup.querySelector<HTMLElement>('.rc-virtual-list-holder')
}

async function exactOptionWithScroll(popup: HTMLElement, value: string): Promise<HTMLElement | undefined> {
  const found = exactOption(popup, value)
  if (found) return found
  const scroller = selectScroller(popup)
  if (!scroller) return undefined
  const original = scroller.scrollTop
  const max = Math.max(0, scroller.scrollHeight - scroller.clientHeight)
  const step = Math.max(80, Math.floor(scroller.clientHeight * 0.7))
  for (let top = 0; top <= max; top += step) {
    scroller.scrollTop = top
    scroller.dispatchEvent(new (viewOf(scroller).Event)('scroll', { bubbles: true }))
    await sleep(scroller, 70)
    const option = exactOption(popup, value)
    if (option) return option
  }
  scroller.scrollTop = original
  scroller.dispatchEvent(new (viewOf(scroller).Event)('scroll', { bubbles: true }))
  return undefined
}

/** Text inputs commit through the native value setter and input/change events. */
export async function fillFeishuText(binding: FeishuFieldBinding, value: string): Promise<FeishuActionResult> {
  const input = textInputFor(binding)
  if (!input) return { status: 'failed', reason: 'text_control_not_found', verified: false }
  const before = input.value
  try {
    assertEditable(input)
    setNativeValue(input, value)
    input.blur()
    await sleep(input, 180)
    const verified = input.isConnected && (binding.field.controlType === 'textarea' ? sameConfirmedLines(input.value, value) : input.value === value)
    if (!verified) setNativeValue(input, before)
    return verified
      ? { status: 'filled', reason: 'value_readback_matched', verified: true }
      : { status: 'failed', reason: 'value_readback_mismatch', verified: false }
  } catch (error) {
    try { setNativeValue(input, before) } catch { /* Preserve the original action error. */ }
    return resultFromError(error)
  }
}

/** Select exact text only; an active first candidate is never accepted as a selection. */
export async function chooseFeishuSelect(binding: FeishuFieldBinding, value: string): Promise<FeishuActionResult> {
  const root = selectRoot(binding)
  const trigger = selectTrigger(binding)
  const before = selectDisplay(binding)
  let popup: HTMLElement | undefined
  const search = selectSearchInput(binding, root)
  const originalSearch = search?.value || ''
  const restoreSearch = () => { if (search?.isConnected && !search.disabled && !search.readOnly) { try { setNativeValue(search, originalSearch) } catch { /* no-op */ } } }
  // 可自定义 AutoComplete 必须出现真实选中显示；仅有搜索词不能算成功。
  const commitCustom = async (): Promise<boolean> => {
    // UD Formily 的学校检索框把输入同步进表单状态，但只有点击真实候选才算选中。
    if (root.matches('.ud__select')) return false
    if (binding.field.controlType !== 'autocomplete' || !search || search.disabled || search.readOnly) return false
    setNativeValue(search, value)
    await sleep(search, 140)
    search.blur()
    if (popup && visible(popup)) {
      if (!await closeSelectPopup(binding, popup)) throw new Error('popup_not_closed')
    } else {
      dispatchOutsidePointer(root)
      await sleep(root, 120)
    }
    await sleep(root, 160)
    const first = selectDisplay(binding)
    await sleep(root, 100)
    const second = selectDisplay(binding)
    const committed = root.querySelector<HTMLElement>('.atsx-select-selection-selected-value')
    if (committed && normalize(first) === normalize(value) && normalize(second) === normalize(value)) return true
    restoreSearch()
    return false
  }
  try {
    if (before && normalize(before) === normalize(value)) return { status: 'filled', reason: 'select_already_matched', verified: true }
    if (binding.field.controlType === 'autocomplete' && search) {
      if (root.classList.contains('atsx-select-open') || selectPopup(binding)) {
        setNativeValue(search, '')
        await sleep(search, 80)
      }
      await positionForPopover(root)
      await clickElement(search)
      setNativeValue(search, '')
      for (let index = 1; index <= value.length; index++) {
        setNativeValue(search, value.slice(0, index))
        await sleep(search, 35)
      }
      popup = await waitFor(() => selectPopup(binding), trigger, 8000)
    } else {
      popup = await waitFor(() => selectPopup(binding), trigger, 500)
    }
    if (!popup) {
      if (root.classList.contains('atsx-select-open') || root.classList.contains('ud__select--focus')) {
        const active = trigger.ownerDocument.activeElement
        if (active instanceof HTMLElement && root.contains(active)) active.blur()
        dispatchOutsidePointer(root)
        await sleep(root, 120)
      }
      assertSelectEditable(root, trigger)
      await positionForPopover(root)
      await clickElement(trigger)
      popup = await waitFor(() => selectPopup(binding), trigger, 2800)
    }
    if (binding.field.controlType !== 'autocomplete' && search && visible(search)) {
      setNativeValue(search, '')
      for (let index = 1; index <= value.length; index++) {
        setNativeValue(search, value.slice(0, index))
        await sleep(search, 35)
      }
      popup ||= await waitFor(() => selectPopup(binding), trigger, 4000)
    }
    if (!popup) {
      if (await commitCustom()) return { status: 'filled', reason: 'select_readback_matched', verified: true }
      throw new Error('popup_unavailable')
    }
    let option = await exactOptionWithScroll(popup, value)
    if (!option) option = await waitFor(() => exactOption(popup!, value), popup, 1500)
    let mappingTier: FillAction['mappingTier'] | undefined
    if (!option) {
      const bucket = matchRankingBucket(value, optionElements(popup).map(optionLabel))
      if (bucket) {
        const matches = optionElements(popup).filter(item => normalizeOptionText(optionLabel(item)) === normalizeOptionText(bucket.value))
        if (matches.length === 1) { option = matches[0]; mappingTier = bucket.tier }
      }
    }
    if (option) {
      mappingTier ??= normalizeOptionText(optionLabel(option)) === normalizeOptionText(value) ? 'exact' : 'normalized'
      await clickElement(option)
      if (!await closeSelectPopup(binding, popup)) throw new Error('popup_not_closed')
      const verified = sameRankingBucket(value, selectDisplay(binding))
      return verified
        ? { status: 'filled', reason: 'select_readback_matched', verified: true, mappingTier }
        : { status: 'failed', reason: 'select_readback_mismatch', verified: false }
    }
    if (await commitCustom()) return { status: 'filled', reason: 'select_readback_matched', verified: true }
    throw new Error('option_not_found')
  } catch (error) {
    if (popup && visible(popup)) await closeSelectPopup(binding, popup).catch(() => false)
    restoreSearch()
    if (popup && visible(popup)) await closeSelectPopup(binding, popup).catch(() => false)
    return resultFromError(error, !!popup && visible(popup))
  }
}

export async function chooseFeishuRadio(binding: FeishuFieldBinding, value: string): Promise<FeishuActionResult> {
  const group = binding.item.querySelector<HTMLElement>('.atsx-radio-group,.ud__radio-group')
  if (!group) return { status: 'failed', reason: 'radio_group_not_found', verified: false }
  const choices = Array.from(group.querySelectorAll<HTMLElement>('.atsx-radio-wrapper,.ud__radio__wrapper'))
    .filter(choice => radioLabel(choice) === clean(value))
  if (choices.length !== 1) return { status: 'failed', reason: 'option_not_found', verified: false }
  try {
    await clickElement(choices[0])
    const verified = await waitFor(
      () => {
        const checked = group.querySelector<HTMLElement>('.atsx-radio-wrapper-checked,.ud__radio__wrapper--checked')
        return !!checked && radioLabel(checked) === clean(value)
      },
      group,
      1200,
    )
    return verified
      ? { status: 'filled', reason: 'radio_readback_matched', verified: true }
      : { status: 'failed', reason: 'radio_readback_mismatch', verified: false }
  } catch (error) {
    return resultFromError(error)
  }
}

export async function chooseFeishuCheckbox(binding: FeishuFieldBinding, value: FieldValue): Promise<FeishuActionResult> {
  const input = binding.element instanceof HTMLInputElement ? binding.element : binding.element.querySelector<HTMLInputElement>('input[type="checkbox"]')
  if (!input) return { status: 'failed', reason: 'checkbox_not_found', verified: false }
  const expected = value === true || value === 'true'
  try {
    assertEditable(input)
    if (input.checked !== expected) await clickElement(input)
    const verified = await waitFor(() => input.checked === expected, input, 1000)
    return verified
      ? { status: 'filled', reason: 'checkbox_readback_matched', verified: true }
      : { status: 'failed', reason: 'checkbox_readback_mismatch', verified: false }
  } catch (error) {
    return resultFromError(error)
  }
}

function periodParts(value: string): [string, string] | null {
  const match = value.match(/^(\d{4})-(\d{2})$/)
  return match ? [match[1], match[2]] : null
}

type PeriodDirection = 'Begin' | 'End'
type PeriodPart = 'year' | 'month'
type PeriodState = {
  start: string
  end: string
  ongoing: boolean
}

function periodRoot(binding: FeishuFieldBinding): HTMLElement {
  const bound = binding.element.matches('.atsx-date-picker-period-month')
    ? binding.element
    : binding.element.querySelector<HTMLElement>('.atsx-date-picker-period-month') || binding.element
  return periodRootFrom(bound)
}

function periodDataCy(root: HTMLElement): string {
  return root.getAttribute('data-cy') || ''
}

function periodPanelNode(root: HTMLElement, direction: PeriodDirection): HTMLElement | undefined {
  const dataCy = periodDataCy(root)
  return Array.from(root.ownerDocument.querySelectorAll<HTMLElement>(`[data-cy="${attrValue(dataCy)}${direction}Dropdown"]`))
    .find(item => item.isConnected)
}

function periodPanel(root: HTMLElement, direction: PeriodDirection): HTMLElement | undefined {
  const panel = periodPanelNode(root, direction)
  return panel && visible(panel) ? panel : undefined
}

function periodTrigger(root: HTMLElement, direction: PeriodDirection): HTMLElement | null {
  const dataCy = periodDataCy(root)
  return root.querySelector<HTMLElement>(`[data-cy="${attrValue(dataCy)}${direction}"]`)
}

function periodList(panel: HTMLElement, part: PeriodPart): HTMLElement | undefined {
  const lists = Array.from(panel.querySelectorAll<HTMLElement>(
    ':scope > .atsx-date-picker-period-month-panel-list',
  ))
  return part === 'year' ? lists[0] : lists.at(-1)
}

function periodOption(panel: HTMLElement, part: PeriodPart, value: string): HTMLElement | undefined {
  return periodList(panel, part)?.querySelector<HTMLElement>(`[data-cy="${attrValue(value)}"]`) || undefined
}

function periodOptionAvailable(root: HTMLElement, direction: PeriodDirection, value: string): boolean {
  const panel = periodPanelNode(root, direction)
  if (!panel) return true
  const part = /^\d{4}$|^-$/.test(value) ? 'year' : 'month'
  return !!periodOption(panel, part, value)
}

function periodListContains(list: HTMLElement, item: HTMLElement): boolean {
  const listRect = list.getBoundingClientRect()
  const itemRect = item.getBoundingClientRect()
  return itemRect.bottom > listRect.top && itemRect.top < listRect.bottom
}

async function revealPeriodOption(list: HTMLElement, option: HTMLElement): Promise<boolean> {
  for (let attempt = 0; attempt < 4; attempt++) {
    if (periodListContains(list, option)) return true
    const listRect = list.getBoundingClientRect()
    const optionRect = option.getBoundingClientRect()
    const centeredDelta = optionRect.top - listRect.top - Math.max(0, (listRect.height - optionRect.height) / 2)
    list.scrollTop = Math.max(0, list.scrollTop + centeredDelta)
    list.dispatchEvent(new (viewOf(list).Event)('scroll', { bubbles: true }))
    await sleep(list, 80)
  }
  return periodListContains(list, option)
}

async function choosePeriodItem(panel: HTMLElement, part: PeriodPart, value: string): Promise<void> {
  const option = await waitFor(
    () => periodOption(panel, part, value),
    panel,
    1800,
  )
  if (!option) throw new Error(value === '-' ? 'until_now_not_found' : `period_option_not_found:${value}`)
  const list = periodList(panel, part)
  if (!list || !await revealPeriodOption(list, option)) {
    throw new Error(`period_option_not_visible:${value}`)
  }
  await clickElement(option, `period_${part}`)
}

async function ensurePeriodPanel(root: HTMLElement, direction: PeriodDirection): Promise<HTMLElement> {
  let panel = await waitFor(() => periodPanel(root, direction), root, 180)
  if (panel) return panel
  const trigger = periodTrigger(root, direction)
  if (!trigger) throw new Error(`period_${direction.toLowerCase()}_not_found`)
  await positionForPopover(root)
  await clickElement(trigger, `period_${direction.toLowerCase()}_trigger`)
  panel = await waitFor(() => periodPanel(periodRootFrom(root), direction), root, 2400)
  if (!panel) throw new Error(`period_${direction.toLowerCase()}_popup_unavailable`)
  return panel
}

function periodRootFrom(root: HTMLElement): HTMLElement {
  const dataCy = periodDataCy(root)
  if (!dataCy) return root
  const item = root.isConnected ? root.closest<HTMLElement>('.atsx-form-item') : null
  return Array.from(root.ownerDocument.querySelectorAll<HTMLElement>(
    `.atsx-date-picker-period-month[data-cy="${attrValue(dataCy)}"]`,
  )).find(candidate => candidate.isConnected && (!item || candidate.closest('.atsx-form-item') === item)) || root
}

async function chooseMonth(root: HTMLElement, direction: PeriodDirection, value: string): Promise<void> {
  const parts = periodParts(value)
  if (!parts) throw new Error('invalid_month_value')
  let current = periodRootFrom(root)
  await choosePeriodItem(await ensurePeriodPanel(current, direction), 'year', parts[0])
  current = periodRootFrom(current)
  await choosePeriodItem(await ensurePeriodPanel(current, direction), 'month', parts[1])
}

async function chooseUntilNow(root: HTMLElement): Promise<void> {
  const current = periodRootFrom(root)
  await choosePeriodItem(await ensurePeriodPanel(current, 'End'), 'year', '-')
}

function periodVisible(root: HTMLElement): HTMLElement[] {
  const document = root.ownerDocument
  const legacy = Array.from(document.querySelectorAll<HTMLElement>('.atsx-date-picker-dropdown,.atsx-calendar-picker-container')).filter(visible)
  const udRange = Array.from(document.querySelectorAll<HTMLElement>('.ud__dropdown')).filter(dropdown =>
    visible(dropdown) && dropdown.querySelector('.throne-biz-date-range-picker-panel,.ud__picker-date-panel,.ud__picker-month-panel-cell,.ud__picker-year-panel-cell') !== null)
  const udPicker = Array.from(document.querySelectorAll<HTMLElement>('.ud__picker-dropdown')).filter(dropdown =>
    visible(dropdown) && dropdown.querySelector('.ud__picker-year-panel-cell,.ud__picker-month-panel-cell') !== null)
  return [...new Set([...legacy, ...udRange, ...udPicker])]
}

async function closePeriodLayers(root: HTMLElement): Promise<boolean> {
  if (!periodVisible(root).length) return true
  const view = viewOf(root)
  const target = view.document.activeElement instanceof HTMLElement ? view.document.activeElement : root
  target.dispatchEvent(new view.KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, composed: true }))
  dispatchOutsidePointer(root)
  return !!await waitFor(() => periodVisible(root).length === 0, root, 1200)
}

function readPeriodState(root: HTMLElement): PeriodState {
  const dataCy = periodDataCy(root)
  const value = (selector: string) => clean(root.querySelector(selector)?.textContent)
  const startYear = value(`[data-cy="${attrValue(dataCy)}Begin"] [data-cy="year"]`)
  const startMonth = value(`[data-cy="${attrValue(dataCy)}Begin"] [data-cy="month"]`)
  const endYear = value(`[data-cy="${attrValue(dataCy)}End"] [data-cy="year"]`)
  const endMonth = value(`[data-cy="${attrValue(dataCy)}End"] [data-cy="month"]`)
  const ongoing = value(`[data-cy="${attrValue(dataCy)}End"] .atsx-date-picker-period-month-label-toToday`)
  const start = periodParts(`${startYear}-${startMonth}`) ? `${startYear}-${startMonth}` : ''
  const end = ongoing ? '至今' : (periodParts(`${endYear}-${endMonth}`) ? `${endYear}-${endMonth}` : '')
  return { start, end, ongoing: !!ongoing }
}

function periodStateValue(state: PeriodState): string {
  const start = state.start
  const end = state.end
  return [start, end].filter(Boolean).join(' / ')
}

function readPeriod(root: HTMLElement): string {
  return periodStateValue(readPeriodState(root))
}

async function clearPeriodDirection(root: HTMLElement, direction: PeriodDirection): Promise<boolean> {
  const label = periodTrigger(root, direction)
  if (!label) return false
  const before = readPeriodState(root)
  if (direction === 'Begin' ? !before.start : !before.end) return true
  label.dispatchEvent(new (viewOf(label).MouseEvent)('mouseover', { bubbles: true, composed: true }))
  const clear = await waitFor(() => label.querySelector<HTMLElement>('[data-cy="clear"]'), label, 900)
  if (!clear) return false
  await clickElement(clear, `period_${direction.toLowerCase()}_clear`)
  return !!await waitFor(() => {
    const state = readPeriodState(periodRootFrom(root))
    return direction === 'Begin' ? !state.start : !state.end
  }, root, 1200)
}

async function clearPeriod(root: HTMLElement): Promise<boolean> {
  let current = periodRootFrom(root)
  const startCleared = await clearPeriodDirection(current, 'Begin')
  current = periodRootFrom(current)
  const endCleared = await clearPeriodDirection(current, 'End')
  return startCleared && endCleared && !readPeriod(periodRootFrom(current))
}

async function restorePeriod(root: HTMLElement, before: PeriodState): Promise<boolean> {
  if (!before.start && !before.end) return clearPeriod(root)
  let current = periodRootFrom(root)
  if (before.start) {
    await chooseMonth(current, 'Begin', before.start)
    current = periodRootFrom(current)
  }
  if (before.end === '至今') {
    await chooseUntilNow(current)
  } else if (before.end) {
    await chooseMonth(current, 'End', before.end)
  }
  await closePeriodLayers(periodRootFrom(current))
  return normalize(readPeriod(periodRootFrom(current))) === normalize(periodStateValue(before))
}

function isUdRangeBinding(binding: FeishuFieldBinding): boolean {
  return binding.item.querySelector('.throne-biz-date-range-picker-wrapper') !== null
}

function udRangeRoot(binding: FeishuFieldBinding): HTMLElement {
  return binding.item.querySelector<HTMLElement>('.throne-biz-date-range-picker-wrapper') || binding.element
}

function udRangeInputs(root: HTMLElement): HTMLInputElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>('.throne-biz-date-range-picker-input input.ud__native-input'))
    .filter((input): input is HTMLInputElement => input instanceof HTMLInputElement)
}

function readUdRangeState(root: HTMLElement): PeriodState {
  const inputs = udRangeInputs(root)
  const start = clean(inputs[0]?.value)
  const end = clean(inputs[1]?.value)
  return { start: periodParts(start) ? start : '', end: periodParts(end) ? end : '', ongoing: false }
}

function udRangeOverlay(root: HTMLElement): HTMLElement | undefined {
  return Array.from(root.ownerDocument.querySelectorAll<HTMLElement>('.ud__dropdown')).find(dropdown =>
    visible(dropdown) && dropdown.querySelector('.throne-biz-date-range-picker-panel,.ud__picker-date-panel') !== null)
}

function udRangeHeaderYear(overlay: HTMLElement): number | undefined {
  const text = clean(overlay.querySelector('.ud__picker-panel-header-btn')?.textContent)
  const match = text.match(/(\d{4})/)
  return match ? Number(match[1]) : undefined
}

function udRangeMonthCells(overlay: HTMLElement): HTMLElement[] {
  return Array.from(overlay.querySelectorAll<HTMLElement>('.ud__picker-month-panel-cell')).filter(visible)
}

function udRangeYearCells(overlay: HTMLElement): HTMLElement[] {
  return Array.from(overlay.querySelectorAll<HTMLElement>('.ud__picker-year-panel-cell')).filter(visible)
}

function udYearNavigation(panel: HTMLElement, direction: 'prev' | 'next'): HTMLElement | null {
  const icon = direction === 'prev' ? 'LeftBoldOutlined' : 'RightBoldOutlined'
  return Array.from(panel.querySelectorAll<HTMLElement>('button')).find(button => button.querySelector(`svg[data-icon="${icon}"]`) !== null) || null
}

async function openUdRangePanel(input: HTMLInputElement): Promise<HTMLElement> {
  const root = input.closest<HTMLElement>('.throne-biz-date-range-picker-wrapper') || input.closest<HTMLElement>('.atsx-form-item') || input
  await positionForPopover(root)
  await clickElement(input, 'ud_period_input')
  const panel = await waitFor(() => {
    const overlay = udRangeOverlay(root)
    return overlay && (udRangeMonthCells(overlay).length > 0 || udRangeYearCells(overlay).length > 0) ? overlay : undefined
  }, root, 2200)
  if (!panel) throw new Error('period_popup_unavailable')
  return panel
}

async function chooseUdRangeYearMonth(input: HTMLInputElement, value: string): Promise<void> {
  const parts = periodParts(value)
  if (!parts) throw new Error('invalid_month_value')
  const root = input.closest<HTMLElement>('.throne-biz-date-range-picker-wrapper') || input.closest<HTMLElement>('.atsx-form-item') || input
  let overlay = await openUdRangePanel(input)
  if (udRangeYearCells(overlay).length === 0) {
    const header = overlay.querySelector<HTMLElement>('.ud__picker-panel-header-btn')
    if (!header) throw new Error('period_year_trigger_not_found')
    await clickElement(header, 'ud_period_year_trigger')
    overlay = await waitFor(() => {
      const current = udRangeOverlay(root)
      return current && udRangeYearCells(current).length > 0 ? current : undefined
    }, root, 1800) || overlay
  }
  const targetYear = Number(parts[0])
  for (let attempt = 0; attempt < 12; attempt++) {
    const current = udRangeOverlay(root) || overlay
    const cells = udRangeYearCells(current)
    if (!cells.length) throw new Error('period_year_options_unavailable')
    const exact = cells.find(cell => clean(cell.textContent) === String(targetYear))
    if (exact) {
      await clickElement(exact, 'ud_period_year')
      const months = await waitFor(() => {
        const monthOverlay = udRangeOverlay(root)
        return monthOverlay && udRangeMonthCells(monthOverlay).length > 0 ? monthOverlay : undefined
      }, root, 1800)
      if (!months) throw new Error('period_month_panel_unavailable')
      overlay = months
      break
    }
    const years = cells.map(cell => Number(clean(cell.textContent))).filter(Number.isFinite)
    const direction = targetYear < Math.min(...years) ? 'prev' : 'next'
    const navigation = udYearNavigation(current, direction)
    if (!navigation) throw new Error(`period_year_option_not_found:${parts[0]}`)
    const before = years.join(',')
    await clickElement(navigation, `ud_period_year_${direction}`)
    await waitFor(() => udRangeYearCells(udRangeOverlay(root) || current).map(cell => clean(cell.textContent)).join(',') !== before, current, 900)
  }
  const current = udRangeOverlay(root) || overlay
  const month = Number(parts[1])
  const monthCell = udRangeMonthCells(current).find(cell => {
    const match = clean(cell.textContent).match(/^(\d{1,2})月$/)
    return !!match && Number(match[1]) === month
  })
  if (!monthCell) throw new Error(`period_month_option_not_found:${parts[1]}`)
  await clickElement(monthCell, 'ud_period_month')
  const written = await waitFor(() => input.value === value, input, 1400)
  if (!written) throw new Error('period_side_readback_mismatch')
  await waitFor(() => udRangeOverlay(root) === undefined, input, 1200)
}

async function clearUdRangeInput(root: HTMLElement, index: number): Promise<boolean> {
  const input = udRangeInputs(root)[index]
  if (!input) return false
  if (!input.value) return true
  const wrapper = input.closest<HTMLElement>('.ud__input') || input.parentElement
  if (!wrapper) return false
  wrapper.dispatchEvent(new (viewOf(wrapper).MouseEvent)('mouseover', { bubbles: true, composed: true }))
  const clear = wrapper.querySelector<HTMLElement>('.ud__input__clear-icon')
  if (!clear) return false
  if (visible(clear)) await clickElement(clear, 'ud_period_clear')
  else await clickTransparentControl(clear, 'ud_period_clear')
  if (await waitFor(() => input.value === '', input, 1200)) return true
  try { setNativeValue(input, '') } catch { /* The clear handler may own the controlled state. */ }
  return !!await waitFor(() => input.value === '', input, 600)
}

async function restoreUdRange(root: HTMLElement, before: PeriodState): Promise<boolean> {
  await closePeriodLayers(root)
  const current = readUdRangeState(root)
  if (current.start === before.start && current.end === before.end) return true
  if (current.start !== before.start) {
    if (!await clearUdRangeInput(root, 0)) return false
    if (before.start) await chooseUdRangeYearMonth(udRangeInputs(root)[0], before.start)
  }
  if (current.end !== before.end) {
    if (!await clearUdRangeInput(root, 1)) return false
    if (before.end) await chooseUdRangeYearMonth(udRangeInputs(root)[1], before.end)
  }
  await closePeriodLayers(root)
  const restored = readUdRangeState(root)
  return restored.start === before.start && restored.end === before.end
}

async function setFeishuUdMonthRange(binding: FeishuFieldBinding, parts: string[]): Promise<FeishuActionResult> {
  if (/^至今$/.test(parts[1])) return { status: 'failed', reason: 'ongoing_not_supported', verified: false }
  if (parts[0] > parts[1]) return { status: 'failed', reason: 'invalid_date_range_order', verified: false }
  const root = udRangeRoot(binding)
  const before = readUdRangeState(root)
  try {
    await chooseUdRangeYearMonth(udRangeInputs(root)[0], parts[0])
    if (readUdRangeState(root).start !== parts[0]) throw new Error('period_start_readback_mismatch')
    await chooseUdRangeYearMonth(udRangeInputs(root)[1], parts[1])
    if (!await closePeriodLayers(root)) throw new Error('popup_not_closed')
    const state = readUdRangeState(root)
    if (state.start !== parts[0] || state.end !== parts[1]) throw new Error('date_range_readback_mismatch')
    return { status: 'filled', reason: 'date_range_readback_matched', verified: true }
  } catch (error) {
    const closed = await closePeriodLayers(root).catch(() => false)
    const restored = await restoreUdRange(root, before).catch(() => false)
    const message = error instanceof Error ? error.message : String(error)
    if (!closed || !restored) return { status: 'blocked', reason: `${message}:rollback_unverified`, verified: false }
    return resultFromError(error)
  }
}

/** Period controls open a two-list year/month panel; selecting the start month advances to the end panel. */
export async function setFeishuMonthRange(binding: FeishuFieldBinding, value: string | string[]): Promise<FeishuActionResult> {
  const parts = Array.isArray(value) ? value : value.split(/\s*\/\s*/)
  if (parts.length !== 2 || !periodParts(parts[0]) || (!periodParts(parts[1]) && !/^至今$/.test(parts[1]))) {
    return { status: 'failed', reason: 'invalid_date_range', verified: false }
  }
  if (isUdRangeBinding(binding)) return setFeishuUdMonthRange(binding, parts)
  const root = periodRoot(binding)
  const before = readPeriodState(root)
  if (!periodOptionAvailable(root, 'Begin', parts[0].slice(0, 4))
    || !periodOptionAvailable(root, 'Begin', parts[0].slice(5, 7))
    || !periodOptionAvailable(root, 'End', /^至今$/.test(parts[1]) ? '-' : parts[1].slice(0, 4))
    || (!/^至今$/.test(parts[1]) && !periodOptionAvailable(root, 'End', parts[1].slice(5, 7)))) {
    return { status: 'failed', reason: 'period_option_unavailable', verified: false }
  }
  if (!/^至今$/.test(parts[1]) && parts[0] > parts[1]) {
    return { status: 'failed', reason: 'invalid_date_range_order', verified: false }
  }
  try {
    await positionForPopover(root)
    await chooseMonth(root, 'Begin', parts[0])
    if (readPeriodState(periodRootFrom(root)).start !== parts[0]) {
      throw new Error('period_start_readback_mismatch')
    }
    if (/^至今$/.test(parts[1])) await chooseUntilNow(root)
    else await chooseMonth(root, 'End', parts[1])
    if (!await closePeriodLayers(root)) throw new Error('popup_not_closed')
    const verified = normalize(readPeriod(periodRootFrom(root))) === normalize(parts.join(' / '))
    if (!verified) throw new Error('date_range_readback_mismatch')
    return { status: 'filled', reason: 'date_range_readback_matched', verified: true }
  } catch (error) {
    const current = periodRootFrom(root)
    const closed = await closePeriodLayers(current).catch(() => false)
    const restored = await restorePeriod(current, before).catch(() => false)
    const message = error instanceof Error ? error.message : String(error)
    if (!restored) return { status: 'blocked', reason: `${message}:rollback_unverified`, verified: false }
    return resultFromError(error, !closed)
  }
}

function yearRoot(binding: FeishuFieldBinding): HTMLElement {
  return binding.item.querySelector<HTMLElement>('.atsx-date-picker,.ud__picker') || binding.element
}

function yearInput(binding: FeishuFieldBinding): HTMLInputElement | null {
  return binding.item.querySelector<HTMLInputElement>('.atsx-date-picker input.atsx-input,input.atsx-input[placeholder="YYYY"],.ud__picker input.ud__picker-input,.ud__picker input.ud__native-input')
}

function yearPanel(binding: FeishuFieldBinding): HTMLElement | undefined {
  const input = yearInput(binding)
  if (isFormily(binding)) {
    const visibleDropdowns = Array.from(binding.item.ownerDocument.querySelectorAll<HTMLElement>('.ud__picker-dropdown'))
      .filter(root => root.isConnected && visible(root) && root.querySelector('.ud__picker-year-panel-cell') !== null)
    if (!visibleDropdowns.length) return undefined
    const anchor = input?.getBoundingClientRect()
    if (!anchor) return visibleDropdowns[0]
    return visibleDropdowns.sort((left, right) => {
      const leftRect = left.getBoundingClientRect()
      const rightRect = right.getBoundingClientRect()
      return Math.abs(leftRect.top - anchor.bottom) - Math.abs(rightRect.top - anchor.bottom)
    })[0]
  }
  const dataCy = input?.getAttribute('data-cy')
  const specific = dataCy
    ? binding.item.ownerDocument.querySelector<HTMLElement>(`[data-cy="${attrValue(dataCy)}Dropdown"]`)
    : null
  const roots = specific
    ? [specific]
    : Array.from(binding.item.ownerDocument.querySelectorAll<HTMLElement>('.atsx-date-picker-dropdown,.atsx-calendar-picker-container'))
  for (const root of roots) {
    if (!root.isConnected || !visible(root)) continue
    const panel = root.matches('.atsx-calendar-year-panel') ? root : root.querySelector<HTMLElement>('.atsx-calendar-year-panel')
    if (panel && visible(panel)) return panel
  }
  return undefined
}

function yearOptions(panel: HTMLElement): HTMLElement[] {
  return Array.from(panel.querySelectorAll<HTMLElement>('.atsx-calendar-year-panel-year,.ud__picker-year-panel-cell')).filter(visible)
}

function exactYearOption(panel: HTMLElement, year: string): HTMLElement | undefined {
  const matches = yearOptions(panel).filter(option => clean(option.textContent) === year)
  return matches.length === 1 ? matches[0] : undefined
}

async function openYearPanel(binding: FeishuFieldBinding): Promise<HTMLElement> {
  let panel = await waitFor(() => yearPanel(binding), binding.item, 180)
  if (panel) return panel
  const input = yearInput(binding)
  if (!input) throw new Error('year_input_not_found')
  await positionForPopover(yearRoot(binding))
  await clickElement(input, 'year_trigger')
  panel = await waitFor(() => yearPanel(binding), binding.item, 2200)
  if (!panel) throw new Error('year_popup_unavailable')
  return panel
}

async function chooseYear(binding: FeishuFieldBinding, year: string): Promise<void> {
  for (let attempt = 0; attempt < 20; attempt++) {
    const panel = await waitFor(() => yearPanel(binding), binding.item, 900)
    if (!panel) throw new Error('year_popup_unavailable')
    const option = exactYearOption(panel, year)
    if (option) {
      await clickElement(option, 'year_option')
      return
    }
    const years = yearOptions(panel).map(item => Number(clean(item.textContent))).filter(Number.isFinite)
    if (!years.length) throw new Error('year_options_unavailable')
    const target = Number(year)
    const direction = target < Math.min(...years) ? 'prev' : 'next'
    const navigation = isFormily(binding)
      ? udYearNavigation(panel, direction)
      : panel.querySelector<HTMLElement>(direction === 'prev' ? '.atsx-calendar-year-panel-prev-decade-btn' : '.atsx-calendar-year-panel-next-decade-btn')
    if (!navigation) throw new Error(`year_not_found:${year}`)
    const before = years.join(',')
    await clickElement(navigation, direction === 'prev' ? 'year_prev' : 'year_next')
    await waitFor(() => yearOptions(yearPanel(binding) || panel).map(item => clean(item.textContent)).join(',') !== before, panel, 1000)
  }
  throw new Error(`year_not_found:${year}`)
}

async function restoreYear(binding: FeishuFieldBinding, before: string): Promise<boolean> {
  const input = yearInput(binding)
  if (!input) return false
  if (input.value === before) return true
  if (/^\d{4}$/.test(before)) {
    await openYearPanel(binding)
    await chooseYear(binding, before)
  } else if (isFormily(binding)) {
    const clear = yearRoot(binding).querySelector<HTMLElement>('.ud__picker-inputWrapper-clear')
    if (!clear) return false
    if (visible(clear)) await clickElement(clear, 'year_clear')
    else await clickTransparentControl(clear, 'year_clear')
  } else {
    setNativeValue(input, '')
  }
  await closePeriodLayers(yearRoot(binding))
  return !!await waitFor(() => yearInput(binding)?.value === before, binding.item, 800)
}

/** Year pickers display one year from a confirmed date; the source date keeps its original precision. */
export async function fillFeishuYear(binding: FeishuFieldBinding, value: string): Promise<FeishuActionResult> {
  const year = value.match(/^(\d{4})/)?.[1]
  const input = yearInput(binding)
  if (!year || !/^\d{4}$/.test(year)) return { status: 'failed', reason: 'invalid_year_value', verified: false }
  if (!input) return { status: 'failed', reason: 'year_input_not_found', verified: false }
  if (input.disabled || input.readOnly || yearRoot(binding).classList.contains('atsx-date-picker-disabled') || yearRoot(binding).classList.contains('ud__picker--disabled') || yearRoot(binding).classList.contains('ud__picker-disabled')) {
    return { status: 'failed', reason: 'control_not_editable', verified: false }
  }
  const before = input.value
  if (before === year) {
    if (!await closePeriodLayers(yearRoot(binding))) return { status: 'blocked', reason: 'popup_not_closed', verified: false }
    return { status: 'filled', reason: 'year_already_matched', verified: true }
  }
  try {
    await openYearPanel(binding)
    await chooseYear(binding, year)
    const matched = await waitFor(() => yearInput(binding)?.value === year, binding.item, 1400)
    if (!matched) throw new Error('year_readback_mismatch')
    if (!await closePeriodLayers(yearRoot(binding))) throw new Error('popup_not_closed')
    return { status: 'filled', reason: 'year_readback_matched', verified: true }
  } catch (error) {
    const closed = await closePeriodLayers(yearRoot(binding)).catch(() => false)
    const restored = await restoreYear(binding, before).catch(() => false)
    const message = error instanceof Error ? error.message : String(error)
    if (!restored) return { status: 'blocked', reason: `${message}:rollback_unverified`, verified: false }
    return resultFromError(error, !closed)
  }
}

export function readFeishuField(binding: FeishuFieldBinding): string {
  const { field, item, element } = binding
  if (field.controlType === 'text' || field.controlType === 'textarea' || field.controlType === 'month' || field.controlType === 'year' || field.controlType === 'date') {
    const input = isFormily(binding) && (field.controlType === 'year' || field.controlType === 'month' || field.controlType === 'date')
      ? item.querySelector<HTMLInputElement>('.ud__picker input.ud__picker-input,.ud__picker input.ud__native-input')
      : textInputFor(binding)
    return field.controlType === 'textarea' ? (input?.value || '') : clean(input?.value)
  }
  if (field.controlType === 'select' || field.controlType === 'autocomplete') return selectDisplay(binding)
  if (field.controlType === 'month_range') {
    if (isUdRangeBinding(binding)) return periodStateValue(readUdRangeState(udRangeRoot(binding)))
    return readPeriod(periodRoot(binding))
  }
  if (field.controlType === 'radio') {
    const checked = element.querySelector<HTMLElement>('.atsx-radio-wrapper-checked,.ud__radio__wrapper--checked')
    return checked ? radioLabel(checked) : ''
  }
  if (field.controlType === 'checkbox') {
    const input = element instanceof HTMLInputElement ? element : element.querySelector<HTMLInputElement>('input[type="checkbox"]')
    return input?.checked ? 'true' : 'false'
  }
  if (field.controlType === 'file') {
    const input = element instanceof HTMLInputElement ? element : element.querySelector<HTMLInputElement>('input[type="file"]')
    return String(input?.files?.length || 0)
  }
  if (field.controlType === 'readonly') return clean(element.textContent || item.textContent)
  return ''
}

export function feishuValueMatches(binding: FeishuFieldBinding, value: FieldValue): boolean {
  const actual = readFeishuField(binding)
  if (Array.isArray(value)) return normalize(actual) === normalize(value.join(' / '))
  if (typeof value === 'boolean') return actual === String(value)
  if (binding.field.controlType === 'textarea') return sameConfirmedLines(actual, value)
  if (binding.field.controlType === 'text' || binding.field.controlType === 'month' || binding.field.controlType === 'year' || binding.field.controlType === 'date') return actual === value
  if (['select', 'autocomplete'].includes(binding.field.controlType)) return sameRankingBucket(value, actual)
  return normalize(actual) === normalize(value)
}

/** Add one record and require the section count to increase by exactly one. */
export async function addFeishuRecord(
  root: Document | HTMLElement,
  sectionKeyValue: FeishuSectionKey,
  beforeCount: number,
): Promise<FeishuActionResult> {
  const button = resolveFeishuAddButton(root, sectionKeyValue)
  if (!button) return { status: 'failed', reason: 'add_button_not_found', verified: false }
  try {
    await clickElement(button)
    const verified = await waitFor(
      () => captureFeishuPage(root).sections.find(section => section.sectionKey === sectionKeyValue)?.recordCount === beforeCount + 1,
      button,
      2800,
    )
    return verified
      ? { status: 'filled', reason: 'record_count_increased', verified: true }
      : { status: 'failed', reason: 'record_count_unchanged', verified: false }
  } catch (error) {
    return resultFromError(error)
  }
}

export async function fillFeishuField(binding: FeishuFieldBinding, value: FieldValue): Promise<FeishuActionResult> {
  if (Array.isArray(value)) return setFeishuMonthRange(binding, value)
  if (typeof value === 'boolean') return chooseFeishuCheckbox(binding, value)
  switch (binding.field.controlType) {
    case 'text':
    case 'textarea':
    case 'month':
    case 'date':
      return fillFeishuText(binding, value)
    case 'year':
      return fillFeishuYear(binding, value)
    case 'select':
    case 'autocomplete':
      return chooseFeishuSelect(binding, value)
    case 'month_range':
      return setFeishuMonthRange(binding, value)
    case 'radio':
      return chooseFeishuRadio(binding, value)
    case 'checkbox':
      return chooseFeishuCheckbox(binding, value)
    case 'file':
      return { status: 'failed', reason: 'file_upload_not_supported', verified: false }
    default:
      return { status: 'failed', reason: 'unsupported_control', verified: false }
  }
}

export function readFeishuDisplay(binding: FeishuFieldBinding): string {
  return readFeishuField(binding)
}
