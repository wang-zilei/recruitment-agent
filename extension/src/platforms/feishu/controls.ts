/** Execute Feishu ATSX controls and require a fresh DOM readback after every mutation. */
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

async function clickElement(element: HTMLElement): Promise<void> {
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
  let hit = view.document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2)
  if (hit && hit !== target && !target.contains(hit) && !hit.contains(target)) {
    throw new Error(`control_obstructed:${hit.tagName.toLowerCase()}`)
  }
  target.focus({ preventScroll: true })
  const init = { bubbles: true, cancelable: true, composed: true, button: 0, pointerId: 1, pointerType: 'mouse' }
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
  if (selected) return clean(selected.textContent)
  if (root.classList.contains('atsx-select-combobox')) {
    if (root.classList.contains('atsx-select-open')) return ''
    const input = root.querySelector<HTMLInputElement>('input.atsx-select-search__field')
    return clean(input?.value)
  }
  const rendered = root.querySelector<HTMLElement>('[data-cy="contentRender"]')
  return clean(rendered?.textContent)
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

function exactOption(popup: HTMLElement, value: string): HTMLElement | undefined {
  const matches = optionElements(popup).filter(option => normalize(option.textContent || '') === normalize(value))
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
  if (blocked || message.startsWith('control_obstructed')) return { status: 'blocked', reason: message, verified: false }
  return { status: 'failed', reason: message, verified: false }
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
    const verified = input.isConnected && input.value === value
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
  try {
    if (before && normalize(before) === normalize(value)) return { status: 'filled', reason: 'select_already_matched', verified: true }
    const search = root.querySelector<HTMLInputElement>('input.atsx-select-search__field')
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
    if (binding.field.controlType !== 'autocomplete' && search && visible(search)) {
      setNativeValue(search, '')
      for (let index = 1; index <= value.length; index++) {
        setNativeValue(search, value.slice(0, index))
        await sleep(search, 35)
      }
      popup ||= await waitFor(() => selectPopup(binding), trigger, 4000)
    }
    if (!popup) throw new Error('popup_unavailable')
    let option = exactOption(popup, value)
    if (!option) option = await waitFor(() => exactOption(popup!, value), popup, 4000)
    if (!option) throw new Error('option_not_found')
    await clickElement(option)
    if (!await closeSelectPopup(binding, popup)) throw new Error('popup_not_closed')
    const verified = normalize(selectDisplay(binding)) === normalize(value)
    return verified
      ? { status: 'filled', reason: 'select_readback_matched', verified: true }
      : { status: 'failed', reason: 'select_readback_mismatch', verified: false }
  } catch (error) {
    if (popup && visible(popup)) await closeSelectPopup(binding, popup).catch(() => false)
    return resultFromError(error, !!popup && visible(popup))
  }
}

export async function chooseFeishuRadio(binding: FeishuFieldBinding, value: string): Promise<FeishuActionResult> {
  const group = binding.item.querySelector<HTMLElement>('.atsx-radio-group')
  if (!group) return { status: 'failed', reason: 'radio_group_not_found', verified: false }
  const choices = Array.from(group.querySelectorAll<HTMLElement>('.atsx-radio-wrapper'))
    .filter(choice => clean(choice.querySelector(':scope > span:last-child')?.textContent) === clean(value))
  if (choices.length !== 1) return { status: 'failed', reason: 'option_not_found', verified: false }
  try {
    await clickElement(choices[0])
    const verified = await waitFor(
      () => clean(group.querySelector('.atsx-radio-wrapper-checked > span:last-child')?.textContent) === clean(value),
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

function periodRoot(binding: FeishuFieldBinding): HTMLElement {
  return binding.element.matches('.atsx-date-picker-period-month')
    ? binding.element
    : binding.element.querySelector<HTMLElement>('.atsx-date-picker-period-month') || binding.element
}

function periodDataCy(root: HTMLElement): string {
  return root.getAttribute('data-cy') || ''
}

function periodPanel(root: HTMLElement, direction: 'Begin' | 'End'): HTMLElement | undefined {
  const dataCy = periodDataCy(root)
  return Array.from(root.ownerDocument.querySelectorAll<HTMLElement>(`[data-cy="${attrValue(dataCy)}${direction}Dropdown"]`))
    .find(visible)
}

function periodTrigger(root: HTMLElement, direction: 'Begin' | 'End'): HTMLElement | null {
  const dataCy = periodDataCy(root)
  return root.querySelector<HTMLElement>(`[data-cy="${attrValue(dataCy)}${direction}"]`)
}

async function choosePeriodItem(panel: HTMLElement, value: string): Promise<void> {
  const option = await waitFor(
    () => Array.from(panel.querySelectorAll<HTMLElement>('.atsx-date-picker-period-month-panel-list-item'))
      .find(item => item.getAttribute('data-cy') === value && visible(item)),
    panel,
    1600,
  )
  if (!option) throw new Error(value === '-' ? 'until_now_not_found' : `period_option_not_found:${value}`)
  await clickElement(option)
}

async function chooseMonth(root: HTMLElement, direction: 'Begin' | 'End', value: string): Promise<void> {
  const parts = periodParts(value)
  if (!parts) throw new Error('invalid_month_value')
  const trigger = periodTrigger(root, direction)
  if (!trigger) throw new Error(`period_${direction.toLowerCase()}_not_found`)
  let panel = await waitFor(() => periodPanel(root, direction), root, 2200)
  if (!panel) {
    await clickElement(trigger)
    panel = await waitFor(() => periodPanel(root, direction), root, 2200)
  }
  if (!panel) throw new Error(`period_${direction.toLowerCase()}_popup_unavailable`)
  await choosePeriodItem(panel, parts[0])
  panel = await waitFor(() => periodPanel(root, direction), root, 1600)
  if (!panel) throw new Error(`period_${direction.toLowerCase()}_month_panel_unavailable`)
  await choosePeriodItem(panel, parts[1])
}

async function chooseUntilNow(root: HTMLElement): Promise<void> {
  let panel = await waitFor(() => periodPanel(root, 'End'), root, 2200)
  if (!panel) {
    const trigger = periodTrigger(root, 'End')
    if (!trigger) throw new Error('period_end_not_found')
    await clickElement(trigger)
    panel = await waitFor(() => periodPanel(root, 'End'), root, 2200)
  }
  if (!panel) throw new Error('period_end_popup_unavailable')
  await choosePeriodItem(panel, '-')
}

function periodVisible(root: HTMLElement): HTMLElement[] {
  return Array.from(root.ownerDocument.querySelectorAll<HTMLElement>('.atsx-date-picker-dropdown')).filter(visible)
}

async function closePeriodLayers(root: HTMLElement): Promise<boolean> {
  if (!periodVisible(root).length) return true
  const view = viewOf(root)
  const target = view.document.activeElement instanceof HTMLElement ? view.document.activeElement : root
  target.dispatchEvent(new view.KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, composed: true }))
  dispatchOutsidePointer(root)
  return !!await waitFor(() => periodVisible(root).length === 0, root, 1200)
}

function readPeriod(root: HTMLElement): string {
  const dataCy = periodDataCy(root)
  const value = (selector: string) => clean(root.querySelector(selector)?.textContent)
  const startYear = value(`[data-cy="${attrValue(dataCy)}Begin"] [data-cy="year"]`)
  const startMonth = value(`[data-cy="${attrValue(dataCy)}Begin"] [data-cy="month"]`)
  const endYear = value(`[data-cy="${attrValue(dataCy)}End"] [data-cy="year"]`)
  const endMonth = value(`[data-cy="${attrValue(dataCy)}End"] [data-cy="month"]`)
  const ongoing = value(`[data-cy="${attrValue(dataCy)}End"] .atsx-date-picker-period-month-label-toToday`)
  const start = periodParts(`${startYear}-${startMonth}`) ? `${startYear}-${startMonth}` : ''
  const end = ongoing || (periodParts(`${endYear}-${endMonth}`) ? `${endYear}-${endMonth}` : '')
  return [start, end].filter(Boolean).join(' / ')
}

function parsePeriod(value: string): [string, string] | null {
  const parts = value.split(/\s*\/\s*/)
  return parts.length === 2 && periodParts(parts[0]) && (periodParts(parts[1]) || /^至今$/.test(parts[1]))
    ? [parts[0], parts[1]]
    : null
}

async function clearPeriod(root: HTMLElement): Promise<boolean> {
  const clear = root.querySelector<HTMLElement>('[data-cy="clear"].atsx-date-picker-icon-clear')
  if (!clear) return false
  await clickElement(clear)
  return !!await waitFor(() => !readPeriod(root), root, 1000)
}

/** Period controls open a two-list year/month panel; selecting the start month advances to the end panel. */
export async function setFeishuMonthRange(binding: FeishuFieldBinding, value: string | string[]): Promise<FeishuActionResult> {
  const parts = Array.isArray(value) ? value : value.split(/\s*\/\s*/)
  if (parts.length !== 2 || !periodParts(parts[0]) || (!periodParts(parts[1]) && !/^至今$/.test(parts[1]))) {
    return { status: 'failed', reason: 'invalid_date_range', verified: false }
  }
  const root = periodRoot(binding)
  const before = readPeriod(root)
  try {
    await positionForPopover(root)
    await chooseMonth(root, 'Begin', parts[0])
    if (/^至今$/.test(parts[1])) await chooseUntilNow(root)
    else await chooseMonth(root, 'End', parts[1])
    if (!await closePeriodLayers(root)) throw new Error('popup_not_closed')
    const verified = normalize(readPeriod(root)) === normalize(parts.join(' / '))
    if (!verified) throw new Error('date_range_readback_mismatch')
    return { status: 'filled', reason: 'date_range_readback_matched', verified: true }
  } catch (error) {
    const closed = await closePeriodLayers(root).catch(() => false)
    const previous = parsePeriod(before)
    try {
      if (previous) {
        await chooseMonth(root, 'Begin', previous[0])
        if (/^至今$/.test(previous[1])) await chooseUntilNow(root)
        else await chooseMonth(root, 'End', previous[1])
      } else {
        await clearPeriod(root)
      }
    } catch {
      // The blocked/failed result still exposes that rollback was not confirmed.
    }
    return resultFromError(error, !closed || !previous && !!readPeriod(root))
  }
}

export function readFeishuField(binding: FeishuFieldBinding): string {
  const { field, item, element } = binding
  if (field.controlType === 'text' || field.controlType === 'textarea' || field.controlType === 'month' || field.controlType === 'date') {
    const input = item.querySelector<HTMLInputElement | HTMLTextAreaElement>('input.atsx-input,textarea.atsx-input')
    return clean(input?.value)
  }
  if (field.controlType === 'select' || field.controlType === 'autocomplete') return selectDisplay(binding)
  if (field.controlType === 'month_range') return readPeriod(periodRoot(binding))
  if (field.controlType === 'radio') {
    return clean(element.querySelector('.atsx-radio-wrapper-checked > span:last-child')?.textContent)
  }
  if (field.controlType === 'checkbox') {
    const input = element instanceof HTMLInputElement ? element : element.querySelector<HTMLInputElement>('input[type="checkbox"]')
    return input?.checked ? 'true' : 'false'
  }
  if (field.controlType === 'file') {
    const input = element instanceof HTMLInputElement ? element : element.querySelector<HTMLInputElement>('input[type="file"]')
    return String(input?.files?.length || 0)
  }
  return ''
}

export function feishuValueMatches(binding: FeishuFieldBinding, value: FieldValue): boolean {
  const actual = readFeishuField(binding)
  if (Array.isArray(value)) return normalize(actual) === normalize(value.join(' / '))
  if (typeof value === 'boolean') return actual === String(value)
  if (binding.field.controlType === 'text' || binding.field.controlType === 'textarea' || binding.field.controlType === 'month' || binding.field.controlType === 'date') return actual === value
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
