/** 文件作用：执行北森 Phoenix 控件动作，并在每一步后做字段级回读。 */
import type { FillAction } from '@recruitment/contracts'
import { matchRankingBucket, normalizeOptionText, sameConfirmedLines, sameRankingBucket } from '@recruitment/profile'
import {
  collapseRepeatedText,
  captureBeisenPage,
  readBeisenField,
  resolveBeisenAddButton,
  type BeisenFieldBinding,
  type BeisenSectionKey,
} from './capture'

export type BeisenActionResult = {
  status: 'filled' | 'failed' | 'blocked'
  reason: string
  verified: boolean
  mappingTier?: FillAction['mappingTier']
}

type FieldValue = string | string[] | boolean
const optionEquivalents = [
  ['男', '男性', 'male'],
  ['女', '女性', 'female'],
  ['本科', '大学本科', '学士', '学士学位', 'bachelor'],
  ['硕士', '硕士研究生', '硕士学位', 'master'],
  ['博士', '博士研究生', '博士学位', 'phd'],
  ['大专', '专科', '大学专科', 'junior college'],
  ['高中', '普通高中'],
  ['全日制', '普通全日制', '全国普通高等院校全日制'],
  ['非全日制', '全国普通高等院校非全日制'],
  ['校级', '院校级', '学校级'],
  ['国家级', '国家', '全国'],
  ['省级', '省区级', '省部级'],
  ['市级', '县市级'],
]

function clean(value: string | null | undefined): string {
  return String(value ?? '').replace(/\s+/g, ' ').trim()
}

function normalize(value: string): string {
  return clean(value).replace(/\s*\/\s*/g, '/')
}

function equivalentValue(actual: string, expected: string): boolean {
  const left = normalize(actual)
  const right = normalize(expected)
  if (left === right) return true
  const group = optionEquivalents.find(values => values.map(normalize).includes(right))
  return !!group && group.map(normalize).includes(left)
}

function viewOf(element: Element): Window & typeof globalThis {
  const view = element.ownerDocument?.defaultView
  if (!view) throw new Error('window_unavailable')
  return view
}

function sleep(element: Element, milliseconds: number): Promise<void> {
  const view = viewOf(element)
  return new Promise(resolve => view.setTimeout(resolve, milliseconds))
}

async function waitFor<T>(read: () => T | undefined | false, element: Element, timeout = 1600): Promise<T | undefined> {
  const started = Date.now()
  while (Date.now() - started < timeout) {
    const result = read()
    if (result !== undefined && result !== false) return result
    await sleep(element, 40)
  }
  return undefined
}

function visible(element: Element): boolean {
  const rect = element.getBoundingClientRect()
  if (rect.width <= 0 || rect.height <= 0) return false
  const view = viewOf(element)
  for (let node: Element | null = element; node; node = node.parentElement) {
    const style = view.getComputedStyle(node)
    if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') return false
  }
  return true
}

function visibleLayers(trigger: Element): HTMLElement[] {
  return Array.from(trigger.ownerDocument.querySelectorAll<HTMLElement>('.common-unmodeled-layer__layerContent'))
    .filter(visible)
}

function layerNear(trigger: Element): HTMLElement | undefined {
  const layers = visibleLayers(trigger)
  if (!layers.length) return undefined
  const triggerRect = trigger.getBoundingClientRect()
  return layers
    .map(layer => {
      const rect = layer.getBoundingClientRect()
      const vertical = Math.min(Math.abs(rect.top - triggerRect.bottom), Math.abs(rect.bottom - triggerRect.top))
      const horizontal = Math.max(0, Math.max(rect.left - triggerRect.right, triggerRect.left - rect.right))
      return { layer, distance: vertical + horizontal }
    })
    .sort((left, right) => left.distance - right.distance)[0]?.layer
}

function layerContaining(trigger: Element, selector: string): HTMLElement | undefined {
  return visibleLayers(trigger).filter(layer => !!layer.querySelector(selector)).at(-1)
}

function assertEditable(element: HTMLElement): void {
  if (element.hasAttribute('disabled') || element.hasAttribute('readonly') || element.getAttribute('aria-disabled') === 'true') {
    throw new Error('control_not_editable')
  }
}

/** Phoenix 的点击处理器通常挂在按钮内容层；对外层包装 click() 不会向下派发。 */
function actionableTarget(element: Element): Element {
  if (element.matches('.phoenix-button,.phoenix-button__wraper,.phoenix-selectList__footerButton')) {
    return element.querySelector('.phoenix-button__content') || element
  }
  if (element.matches('.phoenix-calendar-month-panel-year-select,.phoenix-calendar-year-select,.phoenix-calendar-month-select,.phoenix-calendar-year-panel-decade-select')) {
    return element.querySelector<HTMLElement>('[class*="select-content"]') || element
  }
  return element
}

async function clickElement(element: Element): Promise<void> {
  const target = actionableTarget(element)
  const view = viewOf(target)
  let rect = target.getBoundingClientRect()
  const inView = rect.width > 0 && rect.height > 0
    && rect.left >= 0 && rect.top >= 0
    && rect.right <= view.innerWidth && rect.bottom <= view.innerHeight
  if (!inView) {
    target.scrollIntoView?.({ block: 'center', inline: 'nearest' })
    await sleep(target, 30)
    rect = target.getBoundingClientRect()
  }
  if (rect.width <= 0 || rect.height <= 0) throw new Error('control_offscreen')
  let hit = view.document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2)
  if (hit && hit !== target && !target.contains(hit) && !hit.contains(target) && !target.closest('.common-unmodeled-layer__layerContent')) {
    // 底部固定操作栏会遮住仍在视口内的字段；移到中部后重新做遮挡检查。
    target.scrollIntoView?.({ block: 'center', inline: 'nearest' })
    await sleep(target, 60)
    rect = target.getBoundingClientRect()
    hit = view.document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2)
  }
  if (hit && hit !== target && !target.contains(hit) && !hit.contains(target)) {
    throw new Error(`control_obstructed:${hit.tagName.toLowerCase()}`)
  }
  if (typeof (target as HTMLElement).click === 'function') {
    (target as HTMLElement).click()
  } else {
    target.dispatchEvent(new view.MouseEvent('click', { bubbles: true, cancelable: true, view }))
  }
}

async function openLayer(trigger: HTMLElement, selector?: string): Promise<HTMLElement> {
  assertEditable(trigger)
  await clickElement(trigger)
  const opened = await waitFor(() => layerNear(trigger), trigger, 2500)
  if (!opened) throw new Error('popup_not_opened')
  if (!selector) return opened
  const matched = await waitFor(
    () => visibleLayers(trigger).filter(layer => !!layer.querySelector(selector)).at(-1),
    trigger,
    1200,
  )
  if (!matched) {
    await discardActiveLayers(trigger)
    throw new Error('popup_type_mismatch')
  }
  return matched
}

async function waitLayerClosed(layer: HTMLElement, trigger: HTMLElement): Promise<void> {
  let closed = await waitFor(() => !visible(layer) || !layer.isConnected, trigger, 1200)
  if (!closed) {
    // 日/月选择器可能已提交但监听的 click 不收起弹层；在 body 派发完整指针序列更接近真实外部点击。
    dispatchOutsidePointer(layer)
    closed = await waitFor(() => !visible(layer) || !layer.isConnected, trigger, 1200)
  }
  if (!closed) throw new Error('popup_residual')
}

function dispatchOutsidePointer(layer: HTMLElement): void {
  const view = viewOf(layer)
  const init = { bubbles: true, cancelable: true, composed: true, clientX: 8, clientY: 120 }
  const body = view.document.body
  const pointer = view.PointerEvent ? new view.PointerEvent('pointerdown', init) : new view.MouseEvent('mousedown', init)
  body.dispatchEvent(pointer)
  body.dispatchEvent(new view.MouseEvent('mousedown', init))
  body.dispatchEvent(new view.MouseEvent('mouseup', init))
  body.dispatchEvent(new view.MouseEvent('click', init))
}

async function discardLayer(layer: HTMLElement | undefined, trigger: HTMLElement): Promise<void> {
  if (!layer || !visible(layer)) return
  dispatchOutsidePointer(layer)
  await waitFor(() => !visible(layer) || !layer.isConnected, trigger, 900)
}

async function discardActiveLayers(trigger: HTMLElement): Promise<void> {
  for (const layer of visibleLayers(trigger)) await discardLayer(layer, trigger)
}

async function cleanupLayer(trigger: HTMLElement | undefined, layer: HTMLElement | undefined): Promise<HTMLElement | undefined> {
  if (!trigger) return layer && visible(layer) ? layer : undefined
  await discardLayer(layer, trigger)
  await discardActiveLayers(trigger)
  return visibleLayers(trigger)[0]
}

async function positionTrigger(trigger: HTMLElement, targetY: number): Promise<void> {
  const view = viewOf(trigger)
  const rect = trigger.getBoundingClientRect()
  const maxScroll = Math.max(0, view.document.documentElement.scrollHeight - view.innerHeight)
  const top = Math.max(0, Math.min(maxScroll, view.scrollY + rect.top - targetY))
  if (Math.abs(top - view.scrollY) > 30) {
    view.scrollTo(0, top)
    await sleep(trigger, 60)
  }
}

function textOf(element: Element): string {
  return clean(element.getAttribute?.('label') || element.getAttribute?.('title') || element.getAttribute?.('aria-label') || element.textContent || '')
}

function exactIn(root: Element, selector: string, text: string): HTMLElement | undefined {
  return Array.from(root.querySelectorAll<HTMLElement>(selector))
    .find(element => textOf(element) === text)
}

function setNativeValue(element: HTMLInputElement | HTMLTextAreaElement, value: string): void {
  const view = viewOf(element)
  const prototype = element.tagName === 'TEXTAREA'
    ? view.HTMLTextAreaElement.prototype
    : view.HTMLInputElement.prototype
  const setter = Object.getOwnPropertyDescriptor(prototype, 'value')?.set
  if (!setter) throw new Error('native_setter_unavailable')
  element.focus()
  setter.call(element, value)
  const InputEventCtor = view.InputEvent || view.Event
  element.dispatchEvent(new InputEventCtor('input', { bubbles: true, composed: true }))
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

function readSelectedDisplay(binding: BeisenFieldBinding): string {
  return normalize(readBeisenField(binding))
}

function sameValue(binding: BeisenFieldBinding, expected: string): boolean {
  const actual = readSelectedDisplay(binding)
  return equivalentValue(actual, expected) || sameRankingBucket(expected, actual)
}

function arraysEqual(actual: string[], expected: string[]): boolean {
  return actual.length === expected.length && expected.every(item => actual.includes(clean(item)))
}

function equivalentOption(root: Element, selector: string, value: string): HTMLElement | undefined {
  const exact = exactIn(root, selector, clean(value))
  if (exact) return exact
  const matches = Array.from(root.querySelectorAll<HTMLElement>(selector))
    .filter(element => equivalentValue(textOf(element), value))
  return matches.length === 1 ? matches[0] : undefined
}

function actionError(error: unknown): Error {
  return error instanceof Error ? error : new Error(String(error))
}

/** Classifies a field error without turning a local obstruction into a whole-page block. */
export function beisenActionResultFromError(error: unknown, layer?: HTMLElement): BeisenActionResult {
  const failure = actionError(error)
  if (layer && visible(layer)) {
    return { status: 'blocked', reason: `popup_residual:${failure.message}`, verified: false }
  }
  return { status: 'failed', reason: failure.message, verified: false }
}

/** 文本控件使用原生 setter + input/change，避免只改 DOM 值而不更新 Phoenix 模型。 */
export async function fillBeisenText(binding: BeisenFieldBinding, value: string): Promise<BeisenActionResult> {
  try {
    const input = binding.item.querySelector<HTMLInputElement | HTMLTextAreaElement>('input.phoenix-input__input,textarea.phoenix-textarea__realTextarea')
    if (!input) throw new Error('text_control_not_found')
    assertEditable(input)
    setNativeValue(input, value)
    input.blur()
    // Phoenix may commit its model on blur; do not treat the immediate input.value as final.
    await sleep(input, 120)
    const verified = input.isConnected && (binding.field.controlType === 'textarea' ? sameConfirmedLines(input.value, value) : input.value === value)
    return verified
      ? { status: 'filled', reason: 'value_readback_matched', verified: true }
      : { status: 'failed', reason: 'value_readback_mismatch', verified: false }
  } catch (error) {
    return beisenActionResultFromError(error)
  }
}

/** 单选组的选中态只体现在 phoenix-radio--checked，不依赖隐藏 input。 */
export async function chooseBeisenRadio(binding: BeisenFieldBinding, value: string): Promise<BeisenActionResult> {
  try {
    const group = binding.item.querySelector<HTMLElement>('.phoenix-radio-group')
    if (!group) throw new Error('radio_group_not_found')
    const choice = Array.from(group.querySelectorAll<HTMLElement>('.phoenix-radio-group__radioItem'))
      .find(element => textOf(element) === clean(value))
    const target = choice?.querySelector<HTMLElement>('.phoenix-radio')
    if (!target) throw new Error('option_not_found')
    await clickElement(target)
    const verified = await waitFor(
      () => clean(group.querySelector('.phoenix-radio--checked .phoenix-radio__radio-text')?.textContent) === clean(value),
      group,
      1200,
    )
    return verified
      ? { status: 'filled', reason: 'radio_readback_matched', verified: true }
      : { status: 'failed', reason: 'radio_readback_mismatch', verified: false }
  } catch (error) {
    return beisenActionResultFromError(error)
  }
}

/** 普通或可搜索下拉：真实选项在 portal 内的 phoenix-selectList。 */
export async function chooseBeisenSelect(binding: BeisenFieldBinding, value: string): Promise<BeisenActionResult> {
  let layer: HTMLElement | undefined
  let trigger: HTMLElement | undefined
  try {
    trigger = binding.item.querySelector<HTMLElement>('input.phoenix-select__input') || binding.element
    layer = await openLayer(trigger, '.phoenix-selectList')
    const search = layer.querySelector<HTMLInputElement>('.phoenix-selectList__searchWrapper input')
    if (search) {
      setNativeValue(search, value)
      await sleep(layer, 160)
    }
    const listOptions = () => Array.from(layer!.querySelectorAll<HTMLElement>('.phoenix-selectList__listItem')).filter(visible)
    let option = await waitFor(
      () => equivalentOption(layer!, '.phoenix-selectList__listItem', clean(value)),
      layer,
      1800,
    )
    let mappingTier: FillAction['mappingTier'] | undefined
    if (!option && search) {
      setNativeValue(search, '')
      await sleep(layer, 140)
    }
    if (!option) {
      const bucket = matchRankingBucket(value, listOptions().map(textOf))
      if (bucket) {
        const matches = listOptions().filter(element => normalizeOptionText(textOf(element)) === normalizeOptionText(bucket.value))
        if (matches.length === 1) {
          option = matches[0]
          mappingTier = bucket.tier
        }
      }
    }
    if (!option) throw new Error('option_not_found')
    mappingTier ??= normalizeOptionText(textOf(option)) === normalizeOptionText(value) ? 'exact' : 'normalized'
    await clickElement(option)
    await waitLayerClosed(layer, trigger)
    return sameValue(binding, value)
      ? { status: 'filled', reason: 'select_readback_matched', verified: true, mappingTier }
      : { status: 'failed', reason: 'select_readback_mismatch', verified: false }
  } catch (error) {
    const residual = await cleanupLayer(trigger, layer)
    return beisenActionResultFromError(error, residual)
  }
}

/** 多选下拉先点击每行复选框，再点击 footer 确定，最后按标签回读。 */
export async function chooseBeisenMultiSelect(binding: BeisenFieldBinding, values: string[]): Promise<BeisenActionResult> {
  let layer: HTMLElement | undefined
  let trigger: HTMLElement | undefined
  try {
    if (!values.length) throw new Error('multi_select_empty_value')
    trigger = binding.item.querySelector<HTMLElement>('input.phoenix-select__input') || binding.element
    layer = await openLayer(trigger, '.phoenix-selectList')
    for (const value of values) {
      const row = await waitFor(
        () => exactIn(layer!, '.phoenix-selectList__listItem', clean(value)),
        layer,
        1200,
      )
      if (!row) throw new Error(`option_not_found:${value}`)
      const checkbox = row.querySelector<HTMLInputElement>('.phoenix-checkbox__realInput,input[type="checkbox"]')
      if (!checkbox) throw new Error('checkbox_not_found')
      if (!checkbox.checked) await clickElement(checkbox)
      const checked = await waitFor(() => checkbox.checked, checkbox, 800)
      if (!checked) throw new Error(`option_not_checked:${value}`)
    }
    const confirm = layer.querySelector<HTMLElement>('.phoenix-selectList__footerButton')
    if (!confirm) throw new Error('multi_confirm_not_found')
    await clickElement(confirm)
    await waitLayerClosed(layer, trigger)
    const actual = readSelectedDisplay(binding).split('/').map(item => item.trim()).filter(Boolean)
    const expected = values.map(clean)
    const verified = actual.length === expected.length && expected.every(item => actual.includes(item))
    return verified
      ? { status: 'filled', reason: 'multi_select_readback_matched', verified: true }
      : { status: 'failed', reason: 'multi_select_readback_mismatch', verified: false }
  } catch (error) {
    const residual = await cleanupLayer(trigger, layer)
    return beisenActionResultFromError(error, residual)
  }
}

/** 民族使用 constant-main-selector，真实点击节点是左侧单选 SVG。 */
export async function chooseBeisenDictionary(binding: BeisenFieldBinding, value: string): Promise<BeisenActionResult> {
  let layer: HTMLElement | undefined
  let trigger: HTMLElement | undefined
  try {
    trigger = binding.item.querySelector<HTMLElement>('input.phoenix-select__input') || binding.element
    layer = await openLayer(trigger, '.constant-main-selector-container')
    const search = layer.querySelector<HTMLInputElement>('.constant-main-selector-container .content-search input')
    const findRow = () => layer!.querySelectorAll<HTMLElement>('.list-item-container')
    let row = value ? Array.from(findRow()).find(element => textOf(element) === clean(value)) : undefined
    if (value && !row && search) {
      setNativeValue(search, value)
      await sleep(layer, 160)
      row = Array.from(findRow()).find(element => textOf(element) === clean(value))
    }
    if (value) {
      const icon = row?.querySelector<SVGElement>('svg')
      if (!icon) throw new Error('option_not_found')
      await clickElement(icon)
    } else {
      const clear = layer.querySelector<HTMLElement>('.clear-select-data')
      if (!clear) throw new Error('dictionary_clear_not_found')
      await clickElement(clear)
    }
    const confirm = layer.querySelector<HTMLElement>('.selector-footer-button .phoenix-button__wraper--primary')
    if (!confirm) throw new Error('dictionary_confirm_not_found')
    await clickElement(confirm)
    await waitLayerClosed(layer, trigger)
    return sameValue(binding, value)
      ? { status: 'filled', reason: 'dictionary_readback_matched', verified: true }
      : { status: 'failed', reason: 'dictionary_readback_mismatch', verified: false }
  } catch (error) {
    const residual = await cleanupLayer(trigger, layer)
    return beisenActionResultFromError(error, residual)
  }
}

function areaSegments(value: string): string[] {
  return clean(value).split(/\s*(?:\/|>|、|,|，)\s*/).map(clean).filter(Boolean)
}

function areaValueMatches(actual: string, expected: string): boolean {
  const actualText = normalize(actual)
  if (!actualText) return false
  if (normalize(expected) === actualText) return true
  return areaSegments(expected).map(normalize).includes(actualText)
}

function areaRow(layer: HTMLElement, target: string): HTMLElement | undefined {
  const wanted = normalize(target)
  return Array.from(layer.querySelectorAll<HTMLElement>('.area-item-container')).find(row => {
    const label = normalize(clean(row.querySelector('.area-text-label')?.textContent || row.textContent))
    return label === wanted && visible(row)
  })
}

function hasAreaChildren(row: HTMLElement): boolean {
  return Array.from(row.querySelectorAll<HTMLElement>('[class*="area-icon-right"]')).some(visible)
}

/** 地区选择按当前 DOM 能力逐级下钻；无子级时停在已确认的最深一级，不按租户硬编码层级。 */
export async function chooseBeisenArea(binding: BeisenFieldBinding, value: string): Promise<BeisenActionResult> {
  let layer: HTMLElement | undefined
  let trigger: HTMLElement | undefined
  try {
    trigger = binding.item.querySelector<HTMLElement>('input.phoenix-select__input') || binding.element
    await positionTrigger(trigger, Math.min(600, viewOf(trigger).innerHeight - 180))
    layer = await openLayer(trigger, '.area-selector-container')
    const segments = areaSegments(value)
    if (!segments.length) {
      const clear = layer.querySelector<HTMLElement>('.clear-select-data')
      if (!clear) throw new Error('area_clear_not_found')
      await clickElement(clear)
    } else {
      let selected = false
      for (const [index, target] of segments.entries()) {
        const row = await waitFor(() => areaRow(layer!, target), layer, 1300)
        if (!row) throw new Error('option_not_found')
        if (index < segments.length - 1 && hasAreaChildren(row)) {
          const label = row.querySelector<HTMLElement>('.area-text-label') || row
          await clickElement(label)
          await sleep(layer, 180)
          continue
        }
        const icon = row.querySelector<SVGElement>('.icon-container svg') || row.querySelector<SVGElement>('svg')
        if (!icon) throw new Error('option_not_found')
        await clickElement(icon)
        selected = true
        break
      }
      if (!selected) throw new Error('option_not_found')
    }
    const confirm = layer.querySelector<HTMLElement>('.area-footer-button .phoenix-button__wraper--primary')
    if (!confirm) throw new Error('area_confirm_not_found')
    await clickElement(confirm)
    await waitLayerClosed(layer, trigger)
    const verified = segments.length ? areaValueMatches(readBeisenField(binding), value) : !clean(readBeisenField(binding))
    return verified
      ? { status: 'filled', reason: 'area_readback_matched', verified: true }
      : { status: 'failed', reason: 'area_readback_mismatch', verified: false }
  } catch (error) {
    const residual = await cleanupLayer(trigger, layer)
    return beisenActionResultFromError(error, residual)
  }
}

async function ensureYearVisible(layer: HTMLElement, year: string): Promise<HTMLElement> {
  const wanted = Number(year)
  if (!Number.isInteger(wanted)) throw new Error('invalid_year')
  for (let attempt = 0; attempt < 20; attempt++) {
    const cell = Array.from(layer.querySelectorAll<HTMLElement>('.phoenix-calendar-year-panel-year'))
      .find(element => textOf(element) === String(wanted)
        && !element.closest('.phoenix-calendar-year-panel-cell')?.classList.contains('phoenix-calendar-year-panel-last-decade-cell')
        && !element.closest('.phoenix-calendar-year-panel-cell')?.classList.contains('phoenix-calendar-year-panel-next-decade-cell'))
    if (cell) return cell
    const decadeText = clean(layer.querySelector('.phoenix-calendar-year-panel-decade-select')?.textContent)
    const currentStart = Number(decadeText.match(/^(\d{4})/)?.[1])
    const targetStart = Math.floor(wanted / 10) * 10
    if (!Number.isFinite(currentStart)) throw new Error('year_panel_unavailable')
    const direction = targetStart < currentStart
      ? '.phoenix-calendar-year-panel-prev-decade-btn'
      : '.phoenix-calendar-year-panel-next-decade-btn'
    const button = layer.querySelector<HTMLElement>(direction)
    if (!button) throw new Error('year_navigation_unavailable')
    await clickElement(button)
    await sleep(layer, 120)
  }
  throw new Error('year_not_found')
}

/** 日期执行器先打开控件再按真实日历面板分流，避免把日选择器误当日月控件并遗留弹层。 */
export async function setBeisenDate(
  binding: BeisenFieldBinding,
  value: string,
  expected?: 'day' | 'month',
): Promise<BeisenActionResult> {
  let layer: HTMLElement | undefined
  let trigger: HTMLElement | undefined
  try {
    const triggerElement = binding.item.querySelector<HTMLElement>('input.phoenix-select__input') || binding.element
    trigger = triggerElement
    layer = await openLayer(triggerElement, '.phoenix-calendar')
    const actual = layer.querySelector('.phoenix-calendar-month-calendar')
      ? 'month'
      : layer.querySelector('.phoenix-calendar-date-panel, .phoenix-calendar-input')
        ? 'day'
        : undefined
    if (!actual) throw new Error('date_panel_unknown')
    if (expected && expected !== actual) throw new Error(`date_type_mismatch:${expected}_to_${actual}`)
    if (actual === 'day') {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error('invalid_day_value')
      const input = await waitFor(() => {
        const candidate = layer!.querySelector<HTMLInputElement>('.phoenix-calendar-input')
        return candidate && candidate.getBoundingClientRect().height > 0 ? candidate : undefined
      }, layer, 1200)
      if (!input) throw new Error('day_input_not_found')
      setNativeValue(input, value)
      pressEnter(input)
      await waitLayerClosed(layer, trigger)
      return sameValue(binding, value)
        ? { status: 'filled', reason: 'day_readback_matched', verified: true }
        : { status: 'failed', reason: 'day_readback_mismatch', verified: false }
    }
    const match = value.match(/^(\d{4})-(\d{2})(?:-\d{2})?$/)
    if (!match) throw new Error('invalid_month_value')
    const year = match[1]
    const month = String(Number(match[2]))
    const yearSelect = await waitFor(() => {
      const candidate = layer!.querySelector<HTMLElement>('.phoenix-calendar-month-panel-year-select')
      return candidate && candidate.getBoundingClientRect().height > 0 ? candidate : undefined
    }, layer, 1200)
    if (!yearSelect) throw new Error('month_year_select_not_found')
    await clickElement(yearSelect)
    const yearPanel = await waitFor(() => {
      return layerContaining(triggerElement, '.phoenix-calendar-year-panel')
    }, layer, 1500)
    if (!yearPanel) throw new Error('year_panel_not_opened')
    const yearCell = await ensureYearVisible(yearPanel, year)
    await clickElement(yearCell)
    const monthPanel = await waitFor(() => {
      return layerContaining(triggerElement, '.phoenix-calendar-month-panel')
    }, yearPanel, 1500)
    if (!monthPanel) throw new Error('month_panel_not_opened')
    const monthCell = await waitFor(() => {
      const candidate = exactIn(monthPanel, '.phoenix-calendar-month-panel-month', `${month}月`)
      return candidate && candidate.getBoundingClientRect().height > 0 ? candidate : undefined
    }, monthPanel, 1200)
    if (!monthCell) throw new Error('month_not_found')
    await clickElement(monthCell)
    await waitLayerClosed(layer, trigger)
    return sameValue(binding, `${year}-${match[2]}`)
      ? { status: 'filled', reason: 'month_readback_matched', verified: true }
      : { status: 'failed', reason: 'month_readback_mismatch', verified: false }
  } catch (error) {
    const residual = await cleanupLayer(trigger, layer)
    return beisenActionResultFromError(error, residual)
  }
}

/** 保留既有单日入口，委托给按真实面板分流的执行器。 */
export async function setBeisenDay(binding: BeisenFieldBinding, value: string): Promise<BeisenActionResult> {
  return setBeisenDate(binding, value, 'day')
}

/** 保留既有一月入口，委托给按真实面板分流的执行器。 */
export async function setBeisenMonth(binding: BeisenFieldBinding, value: string): Promise<BeisenActionResult> {
  return setBeisenDate(binding, value, 'month')
}

/** 学校名称使用远端学校字典；逐字符触发输入，再只接受完整同名候选项。 */
export async function chooseBeisenAutocomplete(binding: BeisenFieldBinding, value: string): Promise<BeisenActionResult> {
  let layer: HTMLElement | undefined
  let trigger: HTMLElement | undefined
  try {
    const input = binding.item.querySelector<HTMLInputElement>('input.phoenix-input__input')
    if (!input) throw new Error('autocomplete_input_not_found')
    trigger = input
    if (value.length < 2) throw new Error('autocomplete_query_too_short')
    const original = input.value
    setNativeValue(input, '')
    for (let index = 1; index <= value.length; index++) {
      setNativeValue(input, value.slice(0, index))
      await sleep(input, 35)
    }
    layer = await waitFor(() => layerContaining(input, '.phoenix-selectList'), input, 3500)
    const option = layer ? await waitFor(
      () => exactIn(layer!, '.phoenix-selectList__listItem', value),
      layer,
      1500,
    ) : undefined
    if (option) {
      await clickElement(option)
      await waitLayerClosed(layer!, input)
      const verified = await waitFor(() => input.value === value, input, 800)
      return verified
        ? { status: 'filled', reason: 'autocomplete_readback_matched', verified: true, mappingTier: 'exact' }
        : { status: 'failed', reason: 'autocomplete_readback_mismatch', verified: false }
    }
    if (input.disabled || input.readOnly) throw new Error(layer ? 'option_not_found' : 'suggestions_unavailable')
    // 候选未命中时尝试写入确认值；只有页面在失焦、关闭弹层后仍连续保留原值才算可自定义。
    setNativeValue(input, value)
    await sleep(input, 160)
    input.blur()
    await discardLayer(layer, input)
    if (layer && visible(layer) && layer.isConnected) throw new Error('popup_not_closed')
    await sleep(input, 140)
    const first = input.isConnected ? input.value.trim() : ''
    await sleep(input, 100)
    const second = input.isConnected ? input.value.trim() : ''
    if (first && first === value.trim() && second === value.trim()) {
      return { status: 'filled', reason: 'autocomplete_readback_matched', verified: true }
    }
    try { if (input.isConnected) setNativeValue(input, original) } catch { /* best-effort restore */ }
    await discardLayer(layer, input)
    throw new Error(layer ? 'option_not_found' : 'suggestions_unavailable')
  } catch (error) {
    const residual = await cleanupLayer(trigger, layer)
    if (residual) return { status: 'blocked', reason: 'popup_not_closed', verified: false }
    return beisenActionResultFromError(error)
  }
}

/** “至今”没有原生 checked 状态，唯一可靠回读是结束时间输入被禁用。 */
export async function setBeisenUntilNow(binding: BeisenFieldBinding, checked: boolean): Promise<BeisenActionResult> {
  try {
    if (!binding.endInput) throw new Error('until_now_end_input_not_found')
    if (binding.endInput.disabled === checked) {
      return { status: 'filled', reason: 'until_now_already_matched', verified: true }
    }
    await clickElement(binding.element)
    const verified = await waitFor(() => binding.endInput!.disabled === checked, binding.element, 1200)
    return verified
      ? { status: 'filled', reason: 'until_now_readback_matched', verified: true }
      : { status: 'failed', reason: 'until_now_readback_mismatch', verified: false }
  } catch (error) {
    return beisenActionResultFromError(error)
  }
}

/** Verify the value against a fresh binding after page updates and record additions. */
export function beisenValueMatches(binding: BeisenFieldBinding, value: FieldValue): boolean {
  if (binding.field.semantic === 'until_now') {
    return readBeisenField(binding) === (value === true || value === 'true' ? 'true' : 'false')
  }
  if (Array.isArray(value)) {
    if (binding.field.controlType !== 'multi_select') return false
    const actual = readSelectedDisplay(binding).split('/').map(item => item.trim()).filter(Boolean)
    return arraysEqual(actual, value)
  }
  if (typeof value === 'boolean') return false
  if (binding.field.controlType === 'area') return areaValueMatches(readBeisenField(binding), String(value))
  if (['text', 'textarea', 'autocomplete'].includes(binding.field.controlType)) {
    const actual = readBeisenField(binding)
    if (binding.field.controlType === 'textarea') return sameConfirmedLines(actual, String(value))
    return actual === value || (binding.field.controlType === 'autocomplete' && sameRankingBucket(String(value), actual))
  }
  return sameValue(binding, value)
}

/** Click one captured add button and require the section record count to grow by exactly one. */
export async function addBeisenRecord(
  root: Document | HTMLElement,
  sectionKey: BeisenSectionKey,
  addButtonId: string,
  beforeCount: number,
): Promise<BeisenActionResult> {
  try {
    const button = resolveBeisenAddButton(root, sectionKey, addButtonId)
    if (!button) throw new Error('add_button_not_found')
    if (!visible(button)) throw new Error('control_not_visible')
    await clickElement(button)
    const verified = await waitFor(() => {
      const section = captureBeisenPage(root).sections.find(item => item.sectionKey === sectionKey)
      return section?.recordCount === beforeCount + 1
    }, button, 2500)
    return verified
      ? { status: 'filled', reason: 'record_count_increased', verified: true }
      : { status: 'failed', reason: 'record_count_unchanged', verified: false }
  } catch (error) {
    return beisenActionResultFromError(error)
  }
}

/** 统一分派入口；不支持的文件、未知控件保持失败并交人工处理。 */
export async function fillBeisenField(binding: BeisenFieldBinding, value: FieldValue): Promise<BeisenActionResult> {
  if (binding.field.semantic === 'until_now') {
    return setBeisenUntilNow(binding, value === true || value === 'true')
  }
  if (Array.isArray(value)) {
    return binding.field.controlType === 'multi_select'
      ? chooseBeisenMultiSelect(binding, value)
      : { status: 'failed', reason: 'array_value_not_supported', verified: false }
  }
  if (typeof value === 'boolean') return { status: 'failed', reason: 'boolean_value_not_supported', verified: false }
  switch (binding.field.controlType) {
    case 'text':
    case 'textarea':
      return fillBeisenText(binding, value)
    case 'radio':
      return chooseBeisenRadio(binding, value)
    case 'select':
      return chooseBeisenSelect(binding, value)
    case 'dictionary':
      return chooseBeisenDictionary(binding, value)
    case 'area':
      return chooseBeisenArea(binding, value)
    case 'autocomplete':
      return chooseBeisenAutocomplete(binding, value)
    case 'day':
    case 'month':
      return setBeisenDate(binding, value)
    case 'multi_select':
      return chooseBeisenMultiSelect(binding, [value])
    case 'file':
      return { status: 'failed', reason: 'file_upload_not_supported', verified: false }
    case 'checkbox':
      return { status: 'failed', reason: 'checkbox_semantic_required', verified: false }
    default:
      return { status: 'failed', reason: 'unsupported_control', verified: false }
  }
}

export function readBeisenDisplay(binding: BeisenFieldBinding): string {
  return collapseRepeatedText(readBeisenField(binding))
}
