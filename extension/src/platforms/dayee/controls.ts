/** Design-stage Dayee Ant Design control actions with explicit DOM readback. */
import type { FillAction } from '@recruitment/contracts'
import { matchRankingBucket, normalizeOptionText, sameConfirmedLines, sameRankingBucket } from '@recruitment/profile'
import { dictionaryCandidate } from '../../popups'
import type { ScanRoot } from '../../dom'
import {
  readDayeeField,
  resolveDayeeAddButton,
  type DayeeFieldBinding,
  type DayeeSectionKey,
} from './capture'

export type DayeeActionResult = {
  status: 'filled' | 'failed' | 'blocked'
  reason: string
  verified: boolean
  mappingTier?: FillAction['mappingTier']
}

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

async function waitFor<T>(read: () => T | undefined | false, element: Element, timeout = 1800): Promise<T | undefined> {
  const started = Date.now()
  while (Date.now() - started < timeout) {
    const result = read()
    if (result !== undefined && result !== false) return result
    await sleep(element, 40)
  }
  return undefined
}

function assertEditable(element: Element): void {
  if (element.hasAttribute('disabled') || element.getAttribute('aria-disabled') === 'true') {
    throw new Error('control_not_editable')
  }
}

async function clickElement(element: HTMLElement): Promise<void> {
  if (!visible(element)) throw new Error('control_not_visible')
  const view = viewOf(element)
  element.scrollIntoView?.({ block: 'center', inline: 'nearest' })
  await sleep(element, 30)
  const rect = element.getBoundingClientRect()
  const hit = view.document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2)
  if (hit && hit !== element && !element.contains(hit) && !hit.contains(element)) {
    throw new Error(`control_obstructed:${hit.tagName.toLowerCase()}`)
  }
  element.focus({ preventScroll: true })
  const init = { bubbles: true, cancelable: true, composed: true, button: 0, pointerId: 1, pointerType: 'mouse' }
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

function pressEnter(element: Element): void {
  const view = viewOf(element)
  for (const type of ['keydown', 'keypress', 'keyup']) {
    element.dispatchEvent(new view.KeyboardEvent(type, {
      key: 'Enter',
      code: 'Enter',
      bubbles: true,
      cancelable: true,
    }))
  }
}

function selectDisplay(binding: DayeeFieldBinding): string {
  const selected = binding.element.querySelector<HTMLElement>('.ant-select-selection-selected-value')
  return clean(selected?.getAttribute('label') || selected?.getAttribute('title') || selected?.textContent)
}

function selectPopup(binding: DayeeFieldBinding): HTMLElement | undefined {
  const trigger = resolveDayeeSelectTrigger(binding.element) || binding.element
  const triggerRect = trigger.getBoundingClientRect()
  return Array.from(trigger.ownerDocument.querySelectorAll<HTMLElement>('.ant-select-dropdown'))
    .filter(visible)
    .filter(element => !element.closest('#jobwizard-copilot-extension,#jobfill-ark-ui,#jw-selection-toolbar-host'))
    .sort((left, right) => {
      const leftRect = left.getBoundingClientRect()
      const rightRect = right.getBoundingClientRect()
      return Math.abs(leftRect.top - triggerRect.bottom) - Math.abs(rightRect.top - triggerRect.bottom)
    })[0]
}

/** Ant Design TreeSelect may omit the combobox role when search is disabled. */
export function resolveDayeeSelectTrigger(root: HTMLElement): HTMLElement | undefined {
  return root.querySelector<HTMLElement>('[role="combobox"]')
    || root.querySelector<HTMLElement>('.ant-select-selection')
    || (root.matches('.ant-select') ? root : undefined)
}

function optionElements(popup: HTMLElement): HTMLElement[] {
  return Array.from(popup.querySelectorAll<HTMLElement>('li[role="option"],.ant-select-dropdown-menu-item')).filter(visible)
}

function treeOption(popup: HTMLElement, value: string): HTMLElement | undefined {
  const expected = normalize(value)
  const matches = Array.from(popup.querySelectorAll<HTMLElement>('.ant-select-tree-node-content-wrapper'))
    .filter(visible)
    .filter(node => normalize(node.getAttribute('label') || node.getAttribute('title') || node.textContent || '') === expected)
  return matches.length === 1 ? matches[0] : undefined
}

function dayeeOptionCandidates(label: string, value: string): string[] {
  const candidates = [value]
  if (label === '学位') candidates.push(value.replace(/学位$/, ''))
  if (label === '学历') candidates.push(value.replace(/研究生$/, ''))
  return [...new Set(candidates.filter(Boolean))]
}

function exactOption(popup: HTMLElement, value: string, allowSchoolWrapper = false): HTMLElement | undefined {
  const expected = normalize(value)
  const matches = optionElements(popup).filter(option => {
    const text = normalize(option.getAttribute('label') || option.getAttribute('title') || option.getAttribute('aria-label') || option.textContent || '')
    if (text === expected) return true
    return allowSchoolWrapper && (
      text === normalize(`使用“${value}”作为我的学校`)
      || text === normalize(`使用"${value}"作为我的学校`)
    )
  })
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

async function closePopup(popup: HTMLElement, trigger: HTMLElement): Promise<boolean> {
  if (await waitFor(() => !visible(popup), trigger, 700)) return true
  const active = trigger.ownerDocument.activeElement
  if (typeof HTMLElement !== 'undefined' && active instanceof HTMLElement) active.blur()
  trigger.dispatchEvent(new (viewOf(trigger).KeyboardEvent)('keydown', { key: 'Escape', code: 'Escape', bubbles: true }))
  dispatchOutsidePointer(trigger)
  return !!await waitFor(() => !visible(popup), trigger, 900)
}

function datePopupClosed(element: Element): boolean {
  if (!element.isConnected || !visible(element)) return true
  const rect = element.getBoundingClientRect()
  const view = viewOf(element)
  return rect.bottom <= 0 || rect.right <= 0 || rect.top >= view.innerHeight || rect.left >= view.innerWidth
}

/** Wait through the date popup's asynchronous close, including the outside-click fallback. */
export async function closeDatePopup(container: HTMLElement, trigger: HTMLElement): Promise<boolean> {
  if (await waitFor(() => datePopupClosed(container), trigger, 1400)) return true
  dispatchOutsidePointer(container)
  if (await waitFor(() => datePopupClosed(container), trigger, 900)) return true
  trigger.dispatchEvent(new (viewOf(trigger).KeyboardEvent)('keydown', { key: 'Escape', code: 'Escape', bubbles: true }))
  dispatchOutsidePointer(trigger)
  return !!await waitFor(() => datePopupClosed(container), trigger, 900)
}

function resultFromError(error: unknown, blocked = false): DayeeActionResult {
  const message = error instanceof Error ? error.message : String(error)
  // 弹层和回滚仍无法确认才升级为页面阻断；单纯外部遮挡且弹层已收起只记当前字段失败。
  if (blocked) return { status: 'blocked', reason: message, verified: false }
  return { status: 'failed', reason: message, verified: false }
}

/** Text and textarea values commit through the native Ant Design input path. */
export async function fillDayeeText(binding: DayeeFieldBinding, value: string): Promise<DayeeActionResult> {
  const input = binding.item.querySelector<HTMLInputElement | HTMLTextAreaElement>('input.ant-input,textarea.ant-input')
  if (!input) return { status: 'failed', reason: 'text_control_not_found', verified: false }
  const before = input.value
  if (input.readOnly || input.disabled) return resultFromError('control_not_editable')
  let edited = false
  const protect = (event: Event) => { if (event.isTrusted) edited = true }
  input.addEventListener('input', protect)
  try {
    assertEditable(input)
    setNativeValue(input, value)
    input.blur()
    await sleep(input, 150)
    const verified = input.isConnected && (binding.field.controlType === 'textarea' ? sameConfirmedLines(input.value, value) : input.value === value)
    if (!verified || edited) throw new Error('value_readback_mismatch')
    return { status: 'filled', reason: 'value_readback_matched', verified: true }
  } catch (error) {
    if (edited) return resultFromError('trusted_user_edit_before_write')
    if (input.isConnected && !input.readOnly && !input.disabled && input.value !== before) {
      try { setNativeValue(input, before); input.blur() } catch { return resultFromError('rollback_unverified') }
    }
    return resultFromError(error)
  } finally {
    input.removeEventListener('input', protect)
  }
}

/** Select only an exact visible option; active/hover state is never treated as selected. */
export async function chooseDayeeSelect(binding: DayeeFieldBinding, value: string): Promise<DayeeActionResult> {
  const root = binding.element.matches('.ant-select') ? binding.element : binding.element.closest<HTMLElement>('.ant-select')
  const trigger = root ? resolveDayeeSelectTrigger(root) : undefined
  if (!root || !trigger) return { status: 'failed', reason: 'select_control_not_found', verified: false }
  const before = selectDisplay(binding)
  let popup: HTMLElement | undefined
  const search = root.querySelector<HTMLInputElement>('input.ant-select-search__field')
  const originalSearch = search?.value || ''
  let edited = false
  const protect = (event: Event) => { if (event.isTrusted) edited = true }
  search?.addEventListener('input', protect)
  const query = async (input: HTMLInputElement) => {
    if (input.disabled || input.readOnly) throw new Error('control_not_editable')
    for (let index = 1; index <= value.length; index++) {
      if (edited) throw new Error('trusted_user_edit_before_write')
      setNativeValue(input, value.slice(0, index))
      await sleep(input, 35)
    }
  }
  try {
    if (before && normalize(before) === normalize(value)) {
      return { status: 'filled', reason: 'select_already_matched', verified: true }
    }
    await clickElement(trigger)
    popup = await waitFor(() => selectPopup(binding), trigger, 800)
    if (!popup && trigger.getAttribute('aria-expanded') !== 'true') {
      const arrow = root.querySelector<HTMLElement>('.ant-select-arrow')
      if (arrow) await clickElement(arrow).catch(() => {})
      popup = await waitFor(() => selectPopup(binding), trigger, 1200)
    }
    if (binding.field.controlType === 'autocomplete') {
      if (!search) throw new Error('autocomplete_input_not_found')
      await query(search)
      popup = await waitFor(() => selectPopup(binding), trigger, 5000)
    }
    if (!popup && trigger.getAttribute('aria-expanded') === 'true') {
      popup = await waitFor(() => selectPopup(binding), trigger, 1200)
    }
    if (edited) throw new Error('trusted_user_edit_before_write')
    if (!popup) {
      if (binding.field.controlType === 'autocomplete' && search && !search.disabled && !search.readOnly) {
        setNativeValue(search, value)
        await sleep(search, 160)
        search.blur()
        dispatchOutsidePointer(root)
        await sleep(root, 140)
        const first = selectDisplay(binding)
        await sleep(root, 100)
        const second = selectDisplay(binding)
        if (first && first === value.trim() && second === value.trim()) {
          return { status: 'filled', reason: 'select_readback_matched', verified: true }
        }
      }
      throw new Error('popup_not_opened')
    }
    if (popup.matches('.ant-select-tree-dropdown') || popup.querySelector('.ant-select-tree')) {
      if (search && !search.readOnly) {
        await query(search)
        popup = await waitFor(() => selectPopup(binding), trigger, 5000) || popup
      }
      let node = await waitFor(() => treeOption(popup!, value), popup, 1800)
      if (!node) {
        const switchers = Array.from(popup.querySelectorAll<HTMLElement>('.ant-select-tree-switcher'))
          .filter(switcher => visible(switcher) && !switcher.classList.contains('ant-select-tree-switcher-open'))
        for (const switcher of switchers.slice(0, 40)) {
          await clickElement(switcher)
          await sleep(switcher, 30)
        }
        node = await waitFor(() => treeOption(popup!, value), popup, 1800)
      }
      if (!node) {
        const bucket = matchRankingBucket(value, Array.from(popup.querySelectorAll<HTMLElement>('.ant-select-tree-node-content-wrapper')).filter(visible)
          .map(item => clean(item.getAttribute('label') || item.getAttribute('title') || item.textContent)))
        if (bucket) {
          const matches = Array.from(popup.querySelectorAll<HTMLElement>('.ant-select-tree-node-content-wrapper')).filter(visible)
            .filter(item => normalizeOptionText(item.getAttribute('label') || item.getAttribute('title') || item.textContent || '') === normalizeOptionText(bucket.value))
          if (matches.length === 1) node = matches[0]
        }
      }
      if (!node) throw new Error('option_not_found')
      if (edited) throw new Error('trusted_user_edit_before_write')
      await clickElement(node)
      if (!await closePopup(popup, trigger)) throw new Error('popup_not_closed')
      const mappingTier = normalizeOptionText(selectDisplay(binding)) === normalizeOptionText(value) ? 'exact' : 'normalized'
      const verified = normalize(selectDisplay(binding)) === normalize(value)
      return verified
        ? { status: 'filled', reason: 'select_readback_matched', verified: true, mappingTier }
        : { status: 'failed', reason: 'select_readback_mismatch', verified: false }
    }
    let option = await waitFor(
      () => dayeeOptionCandidates(binding.field.label, value)
        .map(candidate => exactOption(popup!, candidate, binding.field.controlType === 'autocomplete'))
        .find(Boolean),
      popup,
      3000,
    )
    let mappingTier: FillAction['mappingTier'] | undefined
    if (!option) {
      const bucket = matchRankingBucket(value, optionElements(popup).map(item => clean(item.getAttribute('label') || item.getAttribute('title') || item.getAttribute('aria-label') || item.textContent)))
      if (bucket) {
        const matches = optionElements(popup).filter(item => normalizeOptionText(item.getAttribute('label') || item.getAttribute('title') || item.getAttribute('aria-label') || item.textContent || '') === normalizeOptionText(bucket.value))
        if (matches.length === 1) { option = matches[0]; mappingTier = bucket.tier }
      }
    }
    if (edited) throw new Error('trusted_user_edit_before_write')
    if (!option && binding.field.controlType === 'autocomplete' && search && !search.disabled && !search.readOnly) {
      setNativeValue(search, value)
      await sleep(search, 160)
      search.blur()
      if (!await closePopup(popup, trigger)) throw new Error('popup_not_closed')
      await sleep(root, 140)
      const first = selectDisplay(binding)
      await sleep(root, 100)
      const second = selectDisplay(binding)
      if (first && first === value.trim() && second === value.trim()) {
        return { status: 'filled', reason: 'select_readback_matched', verified: true }
      }
    }
    if (!option) throw new Error('option_not_found')
    mappingTier ??= normalizeOptionText(clean(option.getAttribute('label') || option.getAttribute('title') || option.getAttribute('aria-label') || option.textContent)) === normalizeOptionText(value) ? 'exact' : 'normalized'
    await clickElement(option)
    if (!await closePopup(popup, trigger)) throw new Error('popup_not_closed')
    const verified = normalize(selectDisplay(binding)) === normalize(value)
    return verified
      ? { status: 'filled', reason: 'select_readback_matched', verified: true, mappingTier }
      : { status: 'failed', reason: 'select_readback_mismatch', verified: false }
  } catch (error) {
    if (popup && visible(popup)) await closePopup(popup, trigger).catch(() => false)
    if (!edited && search?.isConnected && !search.disabled && !search.readOnly) {
      const prior = binding.field.controlType === 'autocomplete' && before && !selectDisplay(binding) ? before : originalSearch
      if (search.value !== prior) {
        try { setNativeValue(search, prior); search.blur() } catch { return resultFromError('rollback_unverified', !!popup && visible(popup)) }
      }
    }
    return resultFromError(error, !!popup && visible(popup))
  } finally {
    search?.removeEventListener('input', protect)
  }
}

export async function chooseDayeeRadio(binding: DayeeFieldBinding, value: string): Promise<DayeeActionResult> {
  const group = binding.item.querySelector<HTMLElement>('.ant-radio-group')
  if (!group) return { status: 'failed', reason: 'radio_group_not_found', verified: false }
  const radioLabel = (node: HTMLElement) => {
    const label = node.querySelector<HTMLElement>('.ant-radio + span, :scope > span:last-child') || node
    return clean(node.getAttribute('label') || node.getAttribute('title') || label.getAttribute('label') || label.getAttribute('title') || label.textContent)
  }
  const choices = Array.from(group.querySelectorAll<HTMLElement>('.ant-radio-wrapper'))
    .filter(choice => radioLabel(choice) === clean(value))
  if (choices.length !== 1) return { status: 'failed', reason: 'option_not_found', verified: false }
  try {
    await clickElement(choices[0])
    const verified = await waitFor(
      () => { const checked = group.querySelector<HTMLElement>('.ant-radio-wrapper-checked'); return !!checked && radioLabel(checked) === clean(value) },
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

/** The live Hotjob calendar accepts a full YYYY-MM-DD value in its editable input. */
export async function setDayeeDate(binding: DayeeFieldBinding, value: string): Promise<DayeeActionResult> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return { status: 'failed', reason: 'invalid_day_value', verified: false }
  }
  const trigger = binding.item.querySelector<HTMLElement>('input.ant-calendar-picker-input')
  if (!trigger) return { status: 'failed', reason: 'date_trigger_not_found', verified: false }
  let container: HTMLElement | undefined
  try {
    await clickElement(trigger)
    container = await waitFor(() => Array.from(trigger.ownerDocument.querySelectorAll<HTMLElement>('.ant-calendar-picker-container,.ant-calendar'))
      .filter(visible)
      .at(-1), trigger, 1600)
    if (!container) throw new Error('date_popup_not_opened')
    const input = container.matches('.ant-calendar') ? container.querySelector<HTMLInputElement>('.ant-calendar-input') : container.querySelector<HTMLInputElement>('.ant-calendar-input')
    if (!input) throw new Error('date_input_not_found')
    setNativeValue(input, value)
    pressEnter(input)
    const closed = await closeDatePopup(container, trigger)
    if (!closed) return { status: 'blocked', reason: 'date_popup_not_closed', verified: false }
    const verified = readDayeeField(binding) === value
    return verified
      ? { status: 'filled', reason: 'date_readback_matched', verified: true }
      : { status: 'failed', reason: 'date_readback_mismatch', verified: false }
  } catch (error) {
    if (container && !datePopupClosed(container)) await closeDatePopup(container, trigger)
    return resultFromError(error, !!container && !datePopupClosed(container))
  }
}

/** Major dictionary uses a Dayee modal, an exact subject candidate and explicit confirmation. */
export async function chooseDayeeDictionary(binding: DayeeFieldBinding, value: string, educationLevel = ''): Promise<DayeeActionResult> {
  const trigger = binding.item.querySelector<HTMLInputElement>('input.ant-input')
  if (!trigger) return { status: 'failed', reason: 'dictionary_trigger_not_found', verified: false }
  let modal: HTMLElement | undefined
  try {
    await clickElement(trigger)
    modal = await waitFor(() => Array.from(trigger.ownerDocument.querySelectorAll<HTMLElement>('.ant-modal-wrap.school-wrap'))
      .filter(visible)
      .at(-1), trigger, 3000)
    if (!modal) throw new Error('dictionary_popup_not_opened')
    const search = modal.querySelector<HTMLInputElement>('.search-bar input')
    if (!search) throw new Error('dictionary_search_not_found')
    setNativeValue(search, value)
    const option = await waitFor(() => {
      const options = Array.from(modal!.querySelectorAll<HTMLElement>('.subject-item,.school-item'))
        .filter(visible)
        .map(element => ({ element, label: clean(element.textContent) }))
      return dictionaryCandidate(options, value, educationLevel) || false
    }, modal, 5000)
    if (!option) throw new Error('option_not_found')
    await clickElement(option.element)
    const confirm = Array.from(modal.querySelectorAll<HTMLButtonElement>('button[type="button"]'))
      .find(button => visible(button) && !button.disabled && clean(button.textContent) === '选择')
    if (!confirm) throw new Error('dictionary_confirm_not_found')
    await clickElement(confirm)
    const closed = await waitFor(() => !visible(modal!), trigger, 1400)
    if (!closed) throw new Error('dictionary_popup_not_closed')
    return readDayeeField({ ...binding, element: trigger }) === value
      ? { status: 'filled', reason: 'dictionary_readback_matched', verified: true }
      : { status: 'failed', reason: 'dictionary_readback_mismatch', verified: false }
  } catch (error) {
    const cancel = modal ? Array.from(modal.querySelectorAll<HTMLButtonElement>('button'))
      .find(button => clean(button.textContent) === '取消') : undefined
    if (cancel && visible(modal!)) cancel.click()
    return resultFromError(error, !!modal && visible(modal))
  }
}

/** Add one record and require the record count to increase by exactly one. */
export async function addDayeeRecord(root: ScanRoot, sectionKey: DayeeSectionKey): Promise<DayeeActionResult> {
  const button = resolveDayeeAddButton(root, sectionKey)
  if (!button) return { status: 'failed', reason: 'add_button_not_found', verified: false }
  const section = button.closest<HTMLElement>('.form-cell')
  const right = section?.querySelector<HTMLElement>(':scope > .form-cell-right')
  const before = right ? right.querySelectorAll(':scope > .form-cell-inner').length : 0
  try {
    await clickElement(button)
    const verified = await waitFor(() => {
      const current = right?.querySelectorAll(':scope > .form-cell-inner').length || 0
      return current === before + 1 ? true : false
    }, button, 1800)
    return verified
      ? { status: 'filled', reason: 'record_count_increased', verified: true }
      : { status: 'failed', reason: 'record_count_unchanged', verified: false }
  } catch (error) {
    return resultFromError(error)
  }
}

export async function fillDayeeField(binding: DayeeFieldBinding, value: string, educationLevel = ''): Promise<DayeeActionResult> {
  if (!value.trim()) return resultFromError('missing_confirmed_fact')
  switch (binding.field.controlType) {
    case 'text':
    case 'textarea':
      return fillDayeeText(binding, value)
    case 'select':
    case 'autocomplete':
      return chooseDayeeSelect(binding, value)
    case 'dictionary':
      return chooseDayeeDictionary(binding, value, educationLevel)
    case 'radio':
      return chooseDayeeRadio(binding, value)
    case 'date':
      return setDayeeDate(binding, value)
    case 'file':
      return { status: 'failed', reason: 'file_control_not_supported', verified: false }
    default:
      return { status: 'failed', reason: 'unsupported_control', verified: false }
  }
}

export function dayeeValueMatches(binding: DayeeFieldBinding, value: string): boolean {
  if (binding.field.controlType === 'textarea') return sameConfirmedLines(readDayeeField(binding), value)
  if (binding.field.controlType === 'text' || binding.field.controlType === 'dictionary') {
    return readDayeeField(binding) === value
  }
  if (binding.field.controlType === 'select' || binding.field.controlType === 'autocomplete') return sameRankingBucket(value, readDayeeField(binding))
  return normalize(readDayeeField(binding)) === normalize(value)
}
