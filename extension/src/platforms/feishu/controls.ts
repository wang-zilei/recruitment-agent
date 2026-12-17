/** Execute Feishu ATSX controls and require a fresh DOM readback after every mutation. */
import type { FillAction } from '@recruitment/contracts'
import { matchRankingBucket, normalizeOptionText, sameConfirmedLines, sameRankingBucket } from '@recruitment/profile'
import {
  captureFeishuPage,
  resolveFeishuAddButton,
  type FeishuFieldBinding,
  type FeishuSectionKey,
} from './capture'
import { detectFormilyFeishuPage } from './formilyCapture'
import { addFormilyRecord, fillFormilyField, formilyValueMatches, readFormilyField } from './formilyControls'
import { feishuOptionCandidates, isFeishuCityField, normalizeFeishuCityName, sameFeishuOptionDisplay } from './options'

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
  const selector = '.atsx-date-picker-period-month,.atsx-date-picker-period-month-panel,.atsx-date-picker,.atsx-date-picker-panel,.atsx-calendar-year-panel'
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
  let { hit, point } = sample()
  const obstructed = (candidate: Element | null): candidate is Element => !!candidate
    && candidate !== target
    && !target.contains(candidate)
    && !candidate.contains(target)
    && !sharesDateSurface(target, candidate)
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
    throw new Error(`control_obstructed:${hit.tagName.toLowerCase()}:${context}`)
  }
  target.focus({ preventScroll: true })
  const init = { bubbles: true, cancelable: true, composed: true, button: 0, pointerId: 1, pointerType: 'mouse', clientX: point.x, clientY: point.y }
  target.dispatchEvent(view.PointerEvent ? new view.PointerEvent('pointerdown', init) : new view.MouseEvent('mousedown', init))
  target.dispatchEvent(new view.MouseEvent('mousedown', init))
  target.dispatchEvent(view.PointerEvent ? new view.PointerEvent('pointerup', init) : new view.MouseEvent('mouseup', init))
  target.dispatchEvent(new view.MouseEvent('mouseup', init))
  target.click()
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

function selectRoot(binding: FeishuFieldBinding): HTMLElement {
  return binding.element.matches('.atsx-select') ? binding.element : binding.element.closest<HTMLElement>('.atsx-select') || binding.element
}

function selectTrigger(binding: FeishuFieldBinding): HTMLElement {
  const root = selectRoot(binding)
  return root.querySelector<HTMLElement>('[role="combobox"]') || root
}

function selectDisplay(binding: FeishuFieldBinding): string {
  const root = selectRoot(binding)
  const selected = root.querySelector<HTMLElement>('.atsx-select-selection-selected-value')
  if (selected) return clean(selected.getAttribute('label') || selected.getAttribute('title') || selected.textContent)
  if (root.classList.contains('atsx-select-combobox')) {
    if (root.classList.contains('atsx-select-open')) return ''
    const input = root.querySelector<HTMLInputElement>('input.atsx-select-search__field')
    return clean(input?.value)
  }
  const rendered = root.querySelector<HTMLElement>('[data-cy="contentRender"]')
  const renderedText = clean(rendered?.getAttribute('label') || rendered?.getAttribute('title') || rendered?.textContent)
  if (renderedText) return renderedText
  if (!root.classList.contains('atsx-select-open')) return clean(root.querySelector<HTMLInputElement>('input.atsx-select-search__field')?.value)
  return ''
}

function selectPopup(binding: FeishuFieldBinding): HTMLElement | undefined {
  const trigger = selectTrigger(binding)
  const document = trigger.ownerDocument
  const controlledId = trigger.getAttribute('aria-controls')
  const controlled = controlledId ? document.getElementById(controlledId) : null
  const owned = controlled?.closest<HTMLElement>('.atsx-select-dropdown')
  if (owned && visible(owned)) return owned
  return Array.from(document.querySelectorAll<HTMLElement>('.atsx-select-dropdown'))
    .filter(visible)
    .sort((left, right) => {
      const triggerRect = trigger.getBoundingClientRect()
      const leftRect = left.getBoundingClientRect()
      const rightRect = right.getBoundingClientRect()
      return Math.abs(leftRect.top - triggerRect.bottom) - Math.abs(rightRect.top - triggerRect.bottom)
    })[0]
}

function optionElements(popup: HTMLElement): HTMLElement[] {
  return Array.from(popup.querySelectorAll<HTMLElement>('[role="option"],.atsx-select-dropdown-menu-item')).filter(visible)
}

function optionLabel(option: Element): string {
  return clean(option.getAttribute('label') || option.getAttribute('title') || option.getAttribute('aria-label') || option.textContent)
}

function radioLabel(choice: HTMLElement): string {
  const label = choice.querySelector<HTMLElement>(':scope > span:last-child') || choice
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

type TreeChoice = { label: string; tier: NonNullable<FillAction['mappingTier']> }

/** Select the deepest matching non-leaf node from an ATSX searchable TreeSelect (for example current city). */
async function chooseFeishuTreeOption(binding: FeishuFieldBinding, popup: HTMLElement, value: string): Promise<TreeChoice> {
  const root = selectRoot(binding)
  const search = root.querySelector<HTMLInputElement>('input.atsx-select-search__field')
  const originalSearch = search?.value || ''
  const restoreSearch = () => {
    if (search?.isConnected && !search.disabled && !search.readOnly) {
      try { setNativeValue(search, originalSearch) } catch { /* Preserve the original action error. */ }
    }
  }
  const query = isFeishuCityField(binding.field) ? normalizeFeishuCityName(value) : value
  try {
    if (search) {
      await positionForPopover(root)
      await clickElement(search, 'tree_search')
      setNativeValue(search, '')
      for (let index = 1; index <= query.length; index++) {
        setNativeValue(search, query.slice(0, index))
        await sleep(search, 35)
      }
      popup = await waitFor(() => selectPopup(binding), selectTrigger(binding), 1200) || popup
      await waitFor(() => popup.querySelectorAll<HTMLElement>('li[role="treeitem"]').length > 0, popup, 5000)
      await sleep(popup, 120)
    }
    const nodeInfo = (node: HTMLElement) => {
      const titleSelector = ':scope > .atsx-tree-node-content-wrapper .atsx-tree-title, :scope > .atsx-tree-node-wrapper .atsx-tree-title'
      const titleElement = node.querySelector<HTMLElement>(titleSelector) || node.querySelector<HTMLElement>('.atsx-tree-title')
      const label = clean(titleElement?.textContent)
      const path: string[] = []
      let current: HTMLElement | null = node
      while (current && current !== popup) {
        const ownTitle = current.querySelector<HTMLElement>(titleSelector) || current.querySelector<HTMLElement>('.atsx-tree-title')
        const own = clean(ownTitle?.textContent)
        if (own) path.unshift(own)
        current = current.parentElement?.closest<HTMLElement>('li[role="treeitem"]') || null
      }
      const hasChildren = !!node.querySelector(':scope > .atsx-tree-child-tree, :scope > ul[role="group"]')
        || !!node.querySelector(':scope > .atsx-tree-switcher:not(.atsx-tree-switcher-noop)')
      return { node, titleElement, label, path, depth: Math.max(0, path.length - 1), hasChildren }
    }
    const matches = Array.from(popup.querySelectorAll<HTMLElement>('li[role="treeitem"]'))
      .filter(visible)
      .map(nodeInfo)
      .filter(item => !!item.label && (isFeishuCityField(binding.field)
        ? normalizeFeishuCityName(item.label) === normalizeFeishuCityName(value)
        : normalize(item.label) === normalize(value)))
    if (!matches.length) throw new Error('option_not_found')
    const branching = matches.filter(item => item.hasChildren)
    const pool = branching.length ? branching : matches
    pool.sort((left, right) => Number(right.hasChildren) - Number(left.hasChildren) || right.depth - left.depth)
    const choice = pool[0]
    await clickElement(choice.titleElement || choice.node, 'tree_option')
    const verified = await waitFor(
      () => sameFeishuOptionDisplay(binding.field, value, selectDisplay(binding), sameRankingBucket),
      root,
      1600,
    )
    if (!verified) throw new Error('select_readback_mismatch')
    if (popup.isConnected && visible(popup) && !await closeSelectPopup(binding, popup)) throw new Error('popup_not_closed')
    return { label: selectDisplay(binding), tier: normalize(selectDisplay(binding)) === normalize(value) ? 'exact' : 'normalized' }
  } finally {
    if (!selectDisplay(binding)) restoreSearch()
  }
}

/** ATSX text inputs commit through the native value setter and input/change events. */
export async function fillFeishuText(binding: FeishuFieldBinding, value: string): Promise<FeishuActionResult> {
  const input = binding.item.querySelector<HTMLInputElement | HTMLTextAreaElement>('input.atsx-input,textarea.atsx-input')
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
  let search = root.querySelector<HTMLInputElement>('input.atsx-select-search__field')
  const originalSearch = search?.value || ''
  const restoreSearch = () => { if (search?.isConnected && !search.disabled && !search.readOnly) { try { setNativeValue(search, originalSearch) } catch { /* no-op */ } } }
  // 可自定义 AutoComplete 必须出现真实选中显示；仅有搜索词不能算成功。
  const commitCustom = async (): Promise<boolean> => {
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
      if (root.classList.contains('atsx-select-open')) {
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
      if (root.classList.contains('atsx-select-open')) {
        const active = trigger.ownerDocument.activeElement
        if (active instanceof HTMLElement && root.contains(active)) active.blur()
        dispatchOutsidePointer(root)
        await sleep(root, 120)
      }
      assertEditable(trigger)
      await positionForPopover(root)
      await clickElement(trigger)
      popup = await waitFor(() => selectPopup(binding), trigger, 1200)
    }
    if (popup?.querySelector('.atsx-select-tree-wrapper,[role="tree"]')) {
      const choice = await chooseFeishuTreeOption(binding, popup, value)
      return { status: 'filled', reason: 'select_readback_matched', verified: true, mappingTier: choice.tier }
    }
    if (!popup) {
      if (await commitCustom()) return { status: 'filled', reason: 'select_readback_matched', verified: true }
      throw new Error('popup_unavailable')
    }
    const currentPopup = () => popup && popup.isConnected && visible(popup) ? popup : selectPopup(binding)
    const resolveOption = async (): Promise<{ option: HTMLElement; mappingTier?: FillAction['mappingTier'] } | undefined> => {
      const active = currentPopup()
      if (!active) return undefined
      let option = exactOption(active, value)
      if (!option) option = await waitFor(() => exactOption(active, value), active, binding.field.controlType === 'autocomplete' ? 2200 : 450)
      if (option) return { option, mappingTier: normalize(optionLabel(option)) === normalize(value) ? 'exact' : 'normalized' }
      const bucket = matchRankingBucket(value, optionElements(active).map(optionLabel))
      if (bucket) {
        const matches = optionElements(active).filter(item => normalizeOptionText(optionLabel(item)) === normalizeOptionText(bucket.value))
        if (matches.length === 1) return { option: matches[0], mappingTier: bucket.tier }
      }
      for (const candidate of feishuOptionCandidates(binding.field, value)) {
        const matches = optionElements(active).filter(item => normalize(optionLabel(item)) === normalize(candidate))
        if (matches.length === 1) {
          return { option: matches[0], mappingTier: normalize(optionLabel(matches[0])) === normalize(value) ? 'exact' : 'normalized' }
        }
      }
      return undefined
    }
    let resolved = await resolveOption()
    // Standard ATSX selects expose a visible search box; only use it after the displayed options miss.
    if (!resolved && binding.field.controlType !== 'autocomplete' && search && visible(search)) {
      for (const candidate of feishuOptionCandidates(binding.field, value)) {
        await positionForPopover(root)
        await clickElement(search, 'select_search').catch(() => {})
        setNativeValue(search, '')
        for (let index = 1; index <= candidate.length; index++) {
          setNativeValue(search, candidate.slice(0, index))
          await sleep(search, 35)
        }
        popup = await waitFor(() => selectPopup(binding), trigger, 2500) || popup
        resolved = await resolveOption()
        if (resolved) break
      }
    }
    if (resolved) {
      let mappingTier = resolved.mappingTier
      await clickElement(resolved.option)
      const remaining = selectPopup(binding)
      if (remaining && !await closeSelectPopup(binding, remaining)) throw new Error('popup_not_closed')
      const actual = selectDisplay(binding)
      const verified = sameFeishuOptionDisplay(binding.field, value, actual, sameRankingBucket)
      if (normalize(actual) === normalize(value)) mappingTier = 'exact'
      return verified
        ? { status: 'filled', reason: 'select_readback_matched', verified: true, mappingTier }
        : { status: 'failed', reason: 'select_readback_mismatch', verified: false }
    }
    restoreSearch()
    if (await commitCustom()) return { status: 'filled', reason: 'select_readback_matched', verified: true }
    throw new Error('option_not_found')
  } catch (error) {
    if (popup && visible(popup)) await closeSelectPopup(binding, popup).catch(() => false)
    restoreSearch()
    return resultFromError(error, !!popup && visible(popup))
  }
}

export async function chooseFeishuRadio(binding: FeishuFieldBinding, value: string): Promise<FeishuActionResult> {
  const group = binding.item.querySelector<HTMLElement>('.atsx-radio-group')
  if (!group) return { status: 'failed', reason: 'radio_group_not_found', verified: false }
  const choices = Array.from(group.querySelectorAll<HTMLElement>('.atsx-radio-wrapper'))
    .filter(choice => radioLabel(choice) === clean(value))
  if (choices.length !== 1) return { status: 'failed', reason: 'option_not_found', verified: false }
  try {
    await clickElement(choices[0])
    const verified = await waitFor(
      () => { const checked = group.querySelector<HTMLElement>('.atsx-radio-wrapper-checked'); return !!checked && radioLabel(checked) === clean(value) },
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
  return Array.from(root.ownerDocument.querySelectorAll<HTMLElement>('.atsx-date-picker-dropdown,.atsx-calendar-picker-container')).filter(visible)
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

/** Period controls open a two-list year/month panel; selecting the start month advances to the end panel. */
export async function setFeishuMonthRange(binding: FeishuFieldBinding, value: string | string[]): Promise<FeishuActionResult> {
  const parts = Array.isArray(value) ? value : value.split(/\s*\/\s*/)
  if (parts.length !== 2 || !periodParts(parts[0]) || (!periodParts(parts[1]) && !/^至今$/.test(parts[1]))) {
    return { status: 'failed', reason: 'invalid_date_range', verified: false }
  }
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
  return binding.item.querySelector<HTMLElement>('.atsx-date-picker') || binding.element
}

function yearInput(binding: FeishuFieldBinding): HTMLInputElement | null {
  return binding.item.querySelector<HTMLInputElement>('.atsx-date-picker input.atsx-input,input.atsx-input[placeholder="YYYY"]')
}

function yearPanel(binding: FeishuFieldBinding): HTMLElement | undefined {
  const input = yearInput(binding)
  const dataCy = input?.getAttribute('data-cy')
  const specific = dataCy
    ? binding.item.ownerDocument.querySelector<HTMLElement>(`[data-cy="${attrValue(dataCy)}Dropdown"]`)
    : null
  const roots = specific
    ? [specific]
    : Array.from(binding.item.ownerDocument.querySelectorAll<HTMLElement>('.atsx-date-picker-dropdown,.atsx-calendar-picker-container'))
  for (const root of roots) {
    if (!root.isConnected || !visible(root)) continue
    if (root.matches('.atsx-calendar-year-panel')) return root
    const legacy = root.querySelector<HTMLElement>('.atsx-calendar-year-panel')
    if (legacy && visible(legacy)) return legacy
    const datePanel = root.matches('.atsx-date-picker-panel') ? root : root.querySelector<HTMLElement>('.atsx-date-picker-panel')
    if (datePanel && visible(datePanel) && datePanel.querySelector('.atsx-date-picker-panel-body-year')) return datePanel
  }
  return undefined
}

function yearOptions(panel: HTMLElement): HTMLElement[] {
  const legacy = Array.from(panel.querySelectorAll<HTMLElement>('.atsx-calendar-year-panel-year')).filter(visible)
  if (legacy.length) return legacy
  return Array.from(panel.querySelectorAll<HTMLElement>('.atsx-date-picker-panel-body-year .atsx-date-picker-panel-body-cell-content')).filter(visible)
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
    const prev = target < Math.min(...years)
    const navigation = panel.querySelector<HTMLElement>(prev
      ? '.atsx-calendar-year-panel-prev-decade-btn,[data-cy="prev"].atsx-date-picker-panel-header-icon'
      : '.atsx-calendar-year-panel-next-decade-btn,[data-cy="next"].atsx-date-picker-panel-header-icon')
    if (!navigation) throw new Error(`year_not_found:${year}`)
    const before = years.join(',')
    await clickElement(navigation, prev ? 'year_prev' : 'year_next')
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
  } else {
    setNativeValue(input, '')
  }
  await closePeriodLayers(yearRoot(binding))
  return yearInput(binding)?.value === before
}

/** Year pickers display one year from a confirmed date; the source date keeps its original precision. */
export async function fillFeishuYear(binding: FeishuFieldBinding, value: string): Promise<FeishuActionResult> {
  const year = value.match(/^(\d{4})/)?.[1]
  const input = yearInput(binding)
  if (!year || !/^\d{4}$/.test(year)) return { status: 'failed', reason: 'invalid_year_value', verified: false }
  if (!input) return { status: 'failed', reason: 'year_input_not_found', verified: false }
  if (input.disabled || yearRoot(binding).classList.contains('atsx-date-picker-disabled')) {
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

function monthRoot(binding: FeishuFieldBinding): HTMLElement {
  return binding.item.querySelector<HTMLElement>('.atsx-date-picker') || binding.element
}

function monthInput(binding: FeishuFieldBinding): HTMLInputElement | null {
  return binding.item.querySelector<HTMLInputElement>('.atsx-date-picker input.atsx-input,input.atsx-input[placeholder="YYYY-MM"]')
}

function monthPanel(binding: FeishuFieldBinding): HTMLElement | undefined {
  const input = monthInput(binding)
  const dataCy = input?.getAttribute('data-cy')
  const specific = dataCy
    ? binding.item.ownerDocument.querySelector<HTMLElement>(`[data-cy="${attrValue(dataCy)}Dropdown"]`)
    : null
  const roots = specific
    ? [specific]
    : Array.from(binding.item.ownerDocument.querySelectorAll<HTMLElement>('.atsx-date-picker-dropdown,.atsx-calendar-picker-container'))
  for (const root of roots) {
    if (!root.isConnected || !visible(root)) continue
    const panel = root.matches('.atsx-date-picker-panel') ? root : root.querySelector<HTMLElement>('.atsx-date-picker-panel')
    if (panel && visible(panel) && panel.querySelector('.atsx-date-picker-panel-body-month')) return panel
  }
  return undefined
}

function monthHeaderYear(panel: HTMLElement): string {
  const text = clean(panel.querySelector<HTMLElement>('.atsx-date-picker-panel-header-title')?.textContent)
  return /^\d{4}$/.test(text) ? text : ''
}

function monthOption(panel: HTMLElement, month: string): HTMLElement | undefined {
  const wanted = String(Number(month))
  const matches = Array.from(panel.querySelectorAll<HTMLElement>('.atsx-date-picker-panel-body-month .atsx-date-picker-panel-body-cell-content'))
    .filter(visible)
    .filter(option => {
      const code = option.getAttribute('data-cy') || ''
      return code === wanted || code === month || clean(option.textContent).replace(/\s+/g, '') === `${wanted}月`
    })
  return matches.length === 1 ? matches[0] : undefined
}

async function openMonthPanel(binding: FeishuFieldBinding): Promise<HTMLElement> {
  let panel = await waitFor(() => monthPanel(binding), binding.item, 180)
  if (panel) return panel
  const input = monthInput(binding)
  if (!input) throw new Error('month_input_not_found')
  await positionForPopover(monthRoot(binding))
  await clickElement(input, 'month_trigger')
  panel = await waitFor(() => monthPanel(binding), binding.item, 2200)
  if (!panel) throw new Error('month_popup_unavailable')
  return panel
}

async function chooseMonthValue(binding: FeishuFieldBinding, value: string): Promise<void> {
  const match = value.match(/^(\d{4})-(\d{2})$/)
  if (!match || Number(match[2]) < 1 || Number(match[2]) > 12) throw new Error('invalid_month_value')
  const targetYear = match[1]
  const targetMonth = match[2]
  let panel = await openMonthPanel(binding)
  if (monthHeaderYear(panel) !== targetYear) {
    const title = panel.querySelector<HTMLElement>('.atsx-date-picker-panel-header-title')
    if (!title) throw new Error('month_header_not_found')
    await clickElement(title, 'month_year_toggle')
    const yearView = await waitFor(() => yearPanel(binding), binding.item, 1800)
    if (!yearView) throw new Error('year_popup_unavailable')
    await chooseYear(binding, targetYear)
    panel = await waitFor(() => monthPanel(binding), binding.item, 1800) || panel
  }
  const option = await waitFor(() => monthOption(panel, targetMonth), panel, 900)
  if (!option) throw new Error(`month_option_not_found:${targetMonth}`)
  await clickElement(option, 'month_option')
}

async function restoreMonth(binding: FeishuFieldBinding, before: string): Promise<boolean> {
  const input = monthInput(binding)
  if (!input) return false
  if (input.value === before) return true
  await closePeriodLayers(monthRoot(binding)).catch(() => false)
  if (/^\d{4}-\d{2}$/.test(before)) {
    await chooseMonthValue(binding, before)
  } else {
    setNativeValue(input, '')
  }
  await closePeriodLayers(monthRoot(binding)).catch(() => false)
  return monthInput(binding)?.value === before
}

/** Month precision pickers show a decade grid first and then a twelve-month grid for the chosen year. */
export async function fillFeishuMonth(binding: FeishuFieldBinding, value: string): Promise<FeishuActionResult> {
  const match = value.match(/^(\d{4})-(\d{2})$/)
  if (!match || Number(match[2]) < 1 || Number(match[2]) > 12) return { status: 'failed', reason: 'invalid_month_value', verified: false }
  const input = monthInput(binding)
  if (!input) return { status: 'failed', reason: 'month_input_not_found', verified: false }
  if (input.disabled || monthRoot(binding).classList.contains('atsx-date-picker-disabled')) {
    return { status: 'failed', reason: 'control_not_editable', verified: false }
  }
  const before = input.value
  if (before === value) {
    if (!await closePeriodLayers(monthRoot(binding))) return { status: 'blocked', reason: 'popup_not_closed', verified: false }
    return { status: 'filled', reason: 'month_already_matched', verified: true }
  }
  try {
    await chooseMonthValue(binding, value)
    const matched = await waitFor(() => monthInput(binding)?.value === value, binding.item, 1400)
    if (!matched) throw new Error('month_readback_mismatch')
    if (!await closePeriodLayers(monthRoot(binding))) throw new Error('popup_not_closed')
    return { status: 'filled', reason: 'month_readback_matched', verified: true }
  } catch (error) {
    const closed = await closePeriodLayers(monthRoot(binding)).catch(() => false)
    const restored = await restoreMonth(binding, before).catch(() => false)
    const message = error instanceof Error ? error.message : String(error)
    if (!restored) return { status: 'blocked', reason: `${message}:rollback_unverified`, verified: false }
    return resultFromError(error, !closed)
  }
}

export function readFeishuField(binding: FeishuFieldBinding): string {
  if (binding.variant === 'atsx-formily') return readFormilyField(binding)
  const { field, item, element } = binding
  if (field.controlType === 'text' || field.controlType === 'textarea' || field.controlType === 'month' || field.controlType === 'year' || field.controlType === 'date') {
    const input = item.querySelector<HTMLInputElement | HTMLTextAreaElement>('input.atsx-input,textarea.atsx-input')
    return field.controlType === 'textarea' ? (input?.value || '') : clean(input?.value)
  }
  if (field.controlType === 'select' || field.controlType === 'autocomplete') return selectDisplay(binding)
  if (field.controlType === 'month_range') return readPeriod(periodRoot(binding))
  if (field.controlType === 'radio') {
    const checked = element.querySelector<HTMLElement>('.atsx-radio-wrapper-checked')
    return checked ? radioLabel(checked) : ''
  }
  if (field.controlType === 'checkbox') {
    const input = element instanceof HTMLInputElement ? element : element.querySelector<HTMLInputElement>('input[type="checkbox"]')
    return input?.checked ? 'true' : 'false'
  }
  if (field.controlType === 'file') {
    const input = element instanceof HTMLInputElement ? element : element.querySelector<HTMLInputElement>('input[type="file"]')
    const uploaded = [element, item].some(host => clean(host.querySelector('.resumeUploaded-main,.resumeUploaded-content,[class*="uploaded"]')?.textContent))
    return String((input?.files?.length || 0) > 0 || uploaded ? 1 : 0)
  }
  if (field.controlType === 'readonly') return clean(item.querySelector('.atsx-form-item-children')?.textContent)
  return ''
}

export function feishuValueMatches(binding: FeishuFieldBinding, value: FieldValue): boolean {
  if (binding.variant === 'atsx-formily') return formilyValueMatches(binding, value)
  const actual = readFeishuField(binding)
  if (Array.isArray(value)) return normalize(actual) === normalize(value.join(' / '))
  if (typeof value === 'boolean') return actual === String(value)
  if (binding.field.controlType === 'textarea') return sameConfirmedLines(actual, value)
  if (binding.field.controlType === 'text' || binding.field.controlType === 'month' || binding.field.controlType === 'year' || binding.field.controlType === 'date') return actual === value
  if (['select', 'autocomplete'].includes(binding.field.controlType)) return sameFeishuOptionDisplay(binding.field, value, actual, sameRankingBucket)
  return normalize(actual) === normalize(value)
}

/** Add one record and require the section count to increase by exactly one. */
export async function addFeishuRecord(
  root: Document | HTMLElement,
  sectionKeyValue: FeishuSectionKey,
  beforeCount: number,
): Promise<FeishuActionResult> {
  if (detectFormilyFeishuPage(root)) return addFormilyRecord(root, sectionKeyValue, beforeCount)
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
  if (binding.variant === 'atsx-formily') return fillFormilyField(binding, value)
  if (Array.isArray(value)) return setFeishuMonthRange(binding, value)
  if (typeof value === 'boolean') return chooseFeishuCheckbox(binding, value)
  switch (binding.field.controlType) {
    case 'text':
    case 'textarea':
    case 'date':
      return fillFeishuText(binding, value)
    case 'month':
      return fillFeishuMonth(binding, value)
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
