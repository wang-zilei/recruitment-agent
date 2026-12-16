/** 文件作用：浏览器插件模块，负责招聘页面识别、结构采集、本地填写和回读。 */
import type { FillAction, FillPlan, FieldResult, PageOption } from '@recruitment/contracts'
import { sameConfirmedLines } from '@recruitment/profile'
import { PageCapture, genericCaptureAdapter, readBinding, type FieldBinding } from './capture'
import { controlDisabled, innerTextInput, nativeWrite, ownerWindow, visible } from './dom'
import { actionAllowed, dangerousButton, forbiddenControl, safeAddButton, safeField } from './safety'
import { optionSelector, popupSelector, ownedPopup, popupOpen } from './popups'

export type PopupDecision = (fieldId: string, value: string | string[], options: PageOption[]) => Promise<{ optionId: string | null; path?: string[] }>
type CandidateMatcher = (options: PageOption[], value: string) => PageOption | undefined
const normalized = (value: string) => value.trim().toLowerCase().replace(/[\s/／]/g, '')
const joined = (value: string | string[]) => Array.isArray(value) ? value.join(' / ') : value
const equivalents = [['男', '男性', 'male'], ['女', '女性', 'female'], ['本科', '大学本科', 'bachelor'], ['学士', '学士学位', "bachelor's degree"], ['硕士', '硕士研究生', '硕士学位', 'master'], ['博士', '博士研究生', '博士学位', 'phd'], ['身份证', '居民身份证'], ['是', '有', '具备', 'yes', 'true'], ['否', '无', '没有', '不具备', 'no', 'false'], ['全日制统招', '全日制统分统招']]

function writableSearchInput(element: HTMLElement): HTMLInputElement | undefined {
  const candidates = element.tagName === 'INPUT' ? [element as HTMLInputElement] : Array.from(element.querySelectorAll<HTMLInputElement>('input'))
  return candidates.find(input => !input.disabled && !input.readOnly && !['file', 'password', 'hidden', 'radio', 'checkbox'].includes(input.type))
}


export type ControlAdapter = {
  optionClickTarget(option: HTMLElement): HTMLElement
  addButtonContentTarget?(button: HTMLElement): HTMLElement | undefined
  isSugarDropdown?(element: HTMLElement): boolean
  isSearchable?(binding: FieldBinding): boolean
  dateMemberOwner?(element: HTMLElement): HTMLElement
  clickTrigger?(binding: FieldBinding): HTMLElement
  closeTrigger?(binding: FieldBinding): HTMLElement | null
  popupSelector: string
  optionSelector: string
}

export const genericControlAdapter: ControlAdapter = {
  optionClickTarget: option => option,
  popupSelector,
  optionSelector,
}

function checkCancelled(signal?: AbortSignal) {
  if (signal?.aborted) throw new Error('operation_cancelled')
}


function pause(node: Node, milliseconds: number, signal?: AbortSignal): Promise<void> {
  checkCancelled(signal)
  const view = ownerWindow(node)
  return new Promise((resolve, reject) => {
    const cleanup = () => { view.clearTimeout(timer); signal?.removeEventListener('abort', abort) }
    const abort = () => { cleanup(); reject(new Error('operation_cancelled')) }
    const timer = view.setTimeout(() => { cleanup(); resolve() }, milliseconds)
    signal?.addEventListener('abort', abort, { once: true })
    if (signal?.aborted) abort()
  })
}

async function waitFor<T>(node: Node, read: () => T | undefined | false, timeout: number, signal?: AbortSignal): Promise<T | undefined> {
  const start = Date.now()
  do {
    checkCancelled(signal)
    const result = read()
    checkCancelled(signal)
    if (result !== false && result !== undefined) return result
    await pause(node, 40, signal)
    checkCancelled(signal)
  } while (Date.now() - start < timeout)
  return undefined
}


export function localOption(options: PageOption[], value: string): PageOption | undefined {
  const aliases = equivalents.find(group => group.map(normalized).includes(normalized(value))) || [value]
  const found = options.filter(option => aliases.some(alias => normalized(option.label) === normalized(alias) || normalized(option.value) === normalized(alias) || option.id === value))
  return found.length === 1 ? found[0] : undefined
}

function regionName(value: string): string {
  return normalized(value).replace(/(特别行政区|壮族自治区|回族自治区|维吾尔自治区|自治区|省|市|地区|盟|县|区)$/, '')
}


/** Region menus commonly omit the final administrative suffix from each option. */
export function regionOption(options: PageOption[], value: string): PageOption | undefined {
  const exact = localOption(options, value)
  if (exact) return exact
  const wanted = regionName(value)
  if (!wanted) return undefined
  const matches = options.filter(option => regionName(option.label) === wanted || regionName(option.value) === wanted)
  const uniqueLabels = new Set(matches.map(option => normalized(option.label)))
  const uniqueValues = new Set(matches.map(option => normalized(option.value)))
  return matches.length && uniqueLabels.size === 1 && uniqueValues.size === 1 ? matches[0] : undefined
}


function dateOption(options: PageOption[], value: string): PageOption | undefined {
  const clean = (input: string) => input.trim().toLowerCase().replace(/年|月|日/g, '').replace(/^0+(?=\d)/, '')
  const wanted = clean(value)
  const found = options.filter(option => clean(option.label) === wanted || clean(option.value) === wanted || option.id === value)
  return found.length === 1 ? found[0] : undefined
}


function monthParts(value: string): [string, string] {
  const match = value.match(/^(\d{4})[-/.年](\d{1,2})(?:月|[-/.](\d{1,2})日?)?$/)
  if (!match || Number(match[2]) < 1 || Number(match[2]) > 12) throw new Error('date_range_incomplete')
  return [match[1], match[2]]
}


/** Element UI filterable cascaders keep their search input inside the shell. */
function cascaderSearchInput(element: HTMLElement): HTMLInputElement | null {
  return element.querySelector<HTMLInputElement>('input.el-cascader__search-input:not([disabled])')
}


/** A cascader dropdown is preferred over any other open layer near the trigger. */
function isCascaderPopup(node: Element): boolean {
  return node.matches('.el-cascader__dropdown,.ant-cascader-dropdown') || !!node.querySelector('.el-cascader-node,.el-cascader__suggestion-item,.ant-cascader-menu-item')
}


/** Actions that click page elements and must not run while a popup still covers the page. */
const clickActions = new Set<FillAction['type']>(['select_option', 'open_popup', 'select_popup_option', 'choose_radio', 'choose_checkbox', 'add_record', 'save_record'])


/** Suggestion labels carry the whole path, so a duplicated leaf must be resolved by its ancestors. */
function pathSegments(label: string): string[] {
  return label.split(/\s*[/／]\s*/).map(part => part.trim()).filter(Boolean)
}


export function cascaderSuggestion(options: PageOption[], parts: string[]): PageOption | undefined {
  const wanted = parts.map(normalized)
  const leaf = wanted[wanted.length - 1]
  if (!leaf) return undefined
  const byLeaf = options.filter(option => {
    const segments = pathSegments(option.label)
    return segments.length > 0 && normalized(segments[segments.length - 1]) === leaf
  })
  const byPath = byLeaf.filter(option => {
    const segments = pathSegments(option.label).map(normalized)
    const offset = segments.length - wanted.length
    return offset >= 0 && wanted.every((part, index) => segments[offset + index] === part)
  })
  return byPath.length === 1 ? byPath[0] : undefined
}


export class FormExecutor {
  blocked = false
  // 本轮内存里保留校验逻辑，结果和日志中不传输填写值。
  private readonly checks = new Map<string, (binding: FieldBinding) => boolean>()

  /** 使用最近一次重采集的节点，只读复核，绝不重写用户或页面改动。 */
  recheck(result: FieldResult): FieldResult {
    const check = this.checks.get(result.actionId)
    if (!check || result.status !== 'filled') return result
    const current = this.capture.fields.get(result.fieldId)
    if (current && check(current)) return result
    return { ...result, status: 'failed', verified: false, reason: 'readback_changed_after_write' }
  }
  /** 弹层收不起来时不再整轮停止：只拦截需要点击的动作，纯写入动作继续。 */
  residualPopup = false
  constructor(readonly capture: PageCapture, readonly popupDecision?: PopupDecision, readonly adapter: ControlAdapter = genericControlAdapter) {}


  /** 关闭页面上任何残留弹层，返回是否全部收起。 */
  private async healResidualPopups(signal?: AbortSignal): Promise<boolean> {
    const tree = this.capture.root.nodeType === 9 ? this.capture.root as Document : this.capture.root as HTMLElement
    const open = Array.from(tree.querySelectorAll(this.adapter.popupSelector)).filter(popupOpen)
    if (!open.length) { this.residualPopup = false; return true }
    const view = ownerWindow(open[0])
    const document = open[0].ownerDocument
    for (const popup of open) {
      popup.dispatchEvent(new view.KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, composed: true }))
      document.dispatchEvent(new view.KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, composed: true }))
    }
    if (document.activeElement instanceof view.HTMLElement) document.activeElement.blur()
    const outside = document.body
    if (outside) {
      outside.dispatchEvent(new view.PointerEvent('pointerdown', { bubbles: true, pointerId: 1, pointerType: 'mouse', button: 0, composed: true }))
      outside.dispatchEvent(new view.MouseEvent('mousedown', { bubbles: true, button: 0, composed: true }))
      outside.dispatchEvent(new view.MouseEvent('mouseup', { bubbles: true, button: 0, composed: true }))
      outside.dispatchEvent(new view.MouseEvent('click', { bubbles: true, button: 0, composed: true }))
    }
    const closed = await waitFor(document, () => !Array.from(tree.querySelectorAll(this.adapter.popupSelector)).some(popupOpen) || false, 800, signal)
    this.residualPopup = !closed
    return !!closed
  }


  private async waitForRecordDetails(groupId: string, recordIndex: number, signal?: AbortSignal): Promise<boolean> {
    let ready = false
    try {
      ready = !!await waitFor(this.capture.root, () => {
        const snapshot = this.capture.capture()
        return snapshot.fields.some(field => field.sectionId === groupId && field.recordIndex === recordIndex && !field.semanticRole) || false
      }, 2500, signal)
    } catch {
      if (!signal?.aborted) throw new Error('gate_details_unavailable')
    }
    return ready
  }


  async execute(plan: FillPlan, progress?: (result: FieldResult, index: number) => void, signal?: AbortSignal): Promise<FieldResult[]> {
    const results: FieldResult[] = []
    for (const [index, action] of plan.actions.entries()) {
      if (signal?.aborted) break
      const result = await this.executeAction(action, signal)
      results.push(result)
      progress?.(result, index + 1)
      if (this.blocked) break
    }
    return results
  }


  async executeAction(action: FillAction, signal?: AbortSignal, completedRecords: ReadonlySet<string> = new Set()): Promise<FieldResult> {
    const result = (status: FieldResult['status'], reason: string, verified = false): FieldResult => ({ actionId: action.actionId, fieldId: action.fieldId, status, reason, verified, label: this.capture.fields.get(action.fieldId)?.field.label || '重复记录' })
    if (signal?.aborted) return result('skipped', 'operation_cancelled')
    if (this.blocked) return result('skipped', 'page_popup_blocked')
    if (this.residualPopup) {
      const healed = await this.healResidualPopups(signal)
      if (!healed && clickActions.has(action.type)) return result('skipped', 'residual_popup')
    }
    if (action.type === 'add_record') {
      if (action.waitFor !== 'record_count' || action.recordIndex === undefined || !action.groupId) return result('manual', 'record_plan_required')
      if (action.afterRecordIndex !== -1 && !completedRecords.has(`${action.groupId}:${action.afterRecordIndex}`)) return result('manual', 'record_readback_required')
      // Field updates can replace Moka block nodes. Resolve the add button from a fresh capture.
      this.capture.capture()
      const group = this.capture.groups.get(action.groupId)
      if (!group?.button || !safeAddButton(group.button, group.key) || !visible(group.button) || action.fieldId !== `${group.groupId}_add` || group.records.length !== action.recordIndex) return result('manual', 'record_add_unavailable')
      if (this.capture.adapter.platform === 'generic' && group.records.some(record =>
        Array.from(record.querySelectorAll<HTMLElement>('button,[role="button"],input[type="submit"],input[type="button"]'))
          .some(button => visible(button) && /保存|确定|\bsave\b|\bconfirm\b/i.test([button.textContent, button.getAttribute('aria-label'), button.getAttribute('value')].join(' ')))
      )) return result('manual', 'record_save_required')
      try {
        checkCancelled(signal)
        group.button.focus()
        group.button.click()
        const readCount = () => this.capture.capture().repeatableGroups.find(item => item.groupId === action.groupId)?.recordCount === action.recordIndex! + 1 || false
        let count = await waitFor(this.capture.root, readCount, 600, signal)
        if (!count) {
          const current = this.capture.groups.get(action.groupId)
          const content = current?.button ? this.adapter.addButtonContentTarget?.(current.button) : undefined
          if (content && content !== current?.button && visible(content)) {
            checkCancelled(signal)
            content.click()
          }
          count = await waitFor(this.capture.root, readCount, 2200, signal)
        }
        return result(count ? 'filled' : 'failed', count ? 'record_count_increased' : 'record_count_unchanged', !!count)
      } catch (error) {
        if (signal?.aborted) return result('failed', 'operation_cancelled:rollback_unverified')
        throw error
      }
    }
    let binding = this.capture.resolve(action.fieldId)
    if (!binding) return result('failed', 'binding_not_found')
    if (!actionAllowed(action, binding.field) || forbiddenControl(binding.element, binding.field.label) || binding.members.some(member => forbiddenControl(member, binding!.field.label)) || !visible(binding.element)) return result('manual', 'unsafe_or_unavailable_control')
    if (controlDisabled(binding.element) || binding.element.hasAttribute('readonly')) return result('manual', 'not_editable')
    if (action.type === 'read_field') return result('skipped', 'read_only_action', true)
    const before = readBinding(binding)
    let selectedLabels: string[] = []
    const searchBefore = binding.element.matches(binding.selectShellSelector || genericCaptureAdapter.selectShellSelector) ? binding.element.querySelector<HTMLInputElement>('input:not([readonly]):not([type="password"]):not([type="file"])') : null
    const queryBefore = searchBefore?.value
    let expected = joined(action.value)
    const membersBefore = binding.members.map(member => ({ value: ['INPUT', 'SELECT', 'TEXTAREA'].includes(member.tagName) ? (member as HTMLInputElement).value : '', checked: member.getAttribute('type') === 'checkbox' || member.getAttribute('type') === 'radio' ? (member as HTMLInputElement).checked : member.getAttribute('aria-checked') === 'true' }))
    let changed = false
    const write = (element: HTMLElement, value: string | boolean, checked = false) => {
      checkCancelled(signal)
      changed = true
      nativeWrite(element as HTMLInputElement, value, checked)
      checkCancelled(signal)
    }
    const click = (element: HTMLElement) => { checkCancelled(signal); changed = true; element.click(); checkCancelled(signal) }
    try {
      checkCancelled(signal)
      if (action.type === 'set_text' || action.type === 'set_date') {
        if (binding.dateGroup && typeof action.value === 'string') {
          const parts = action.value.split('-')
          if (parts.length !== binding.members.length) throw new Error('date_range_incomplete')
          changed = true
          for (const [index, part] of parts.entries()) await this.selectCustom(this.memberBinding(binding, binding.members[index]), part, signal, dateOption)
        } else {
          const target = innerTextInput(binding.element)
          if (!target || Array.isArray(action.value)) throw new Error('unsupported_text_control')
          write(target, '')
          binding = this.capture.resolve(action.fieldId)!
          const next = binding && innerTextInput(binding.element)
          if (!binding || !next || !safeField(binding.field)) throw new Error('binding_changed')
          write(next, action.value)
        }
      } else if (action.type === 'select_option' && binding.field.controlType === 'select') {
        const option = localOption(binding.field.options, joined(action.value))
        if (!option || !(binding.options.get(option.id) as HTMLOptionElement | undefined) || (binding.options.get(option.id) as HTMLOptionElement).disabled) throw new Error('option_not_found')
        write(binding.element, '')
        binding = this.capture.resolve(action.fieldId)!
        if (!binding) throw new Error('binding_changed')
        write(binding.element, option.value)
        expected = option.value
      } else if (action.type === 'choose_radio' || action.type === 'choose_checkbox') {
        const wanted = Array.isArray(action.value) ? action.value : [action.value]
        const selected = wanted.map(value => localOption(binding!.field.options, value))
        if (selected.some(option => !option)) throw new Error('option_not_found')
        expected = selected.map(option => option!.value || option!.label).join(' / ')
        if (binding.field.controlType === 'checkbox' && binding.members.length === 1) {
          if (selected.length !== 1 || !['true', 'false'].includes(selected[0]!.value)) throw new Error('option_not_found')
          const checked = selected[0]!.value === 'true'
          const member = binding.members[0]
          if (member.tagName === 'INPUT') write(member, checked, true)
          else if ((member.getAttribute('aria-checked') === 'true') !== checked) click(member)
        } else {
          const ids = new Set(selected.map(option => option!.id))
          for (const [id, member] of binding.options) {
            checkCancelled(signal)
            if (forbiddenControl(member, binding.field.label) || !visible(member)) throw new Error('unsafe_option')
            const shouldCheck = ids.has(id)
            if (member.tagName === 'INPUT') {
              write(member, false, true)
              if (shouldCheck) click(member)
            } else if ((member.getAttribute('aria-checked') === 'true') !== shouldCheck) click(member)
          }
        }
      } else if (action.type === 'set_date_range') {
        const parts = Array.isArray(action.value) ? action.value : action.value.split(/\s*\/\s*|\s+至\s+/)
        if (parts.length !== 2) throw new Error('date_range_incomplete')
        changed = true
        await this.writeDateRange(binding, parts[0], parts[1], signal)
      } else if (['select_option', 'open_popup', 'select_popup_option'].includes(action.type)) {
        checkCancelled(signal)
        changed = true
        selectedLabels = await this.selectCustom(binding, action.value, signal)
        if (selectedLabels.length === 1) expected = selectedLabels[0]
        checkCancelled(signal)
      } else throw new Error('unsupported_action')
      const matchesReadback = (current: FieldBinding, raw: string) => {
        if (this.capture.adapter.platform === 'generic' && (
          current.element.matches('[aria-invalid="true"]') || current.members.some(member => member.matches('[aria-invalid="true"]')) ||
          current.element.querySelector('input[aria-invalid="true"],textarea[aria-invalid="true"]') ||
          current.members.some(member => member.matches('input:invalid,textarea:invalid,select:invalid'))
        )) return false
        if (selectedLabels.length > 1) return selectedLabels.every(label => normalized(raw).includes(normalized(label)))
        if (current.field.controlType === 'textarea' && typeof action.value === 'string') return sameConfirmedLines(raw, action.value)
        return normalized(raw) === normalized(expected)
      }
      const verified = await waitFor(this.capture.root, () => {
        const current = this.capture.resolve(action.fieldId)
        if (!current) return false
        return matchesReadback(current, readBinding(current))
      }, 650, signal)
      checkCancelled(signal)
      if (!verified) throw new Error('readback_mismatch')
      if (binding.element.matches(binding.selectShellSelector || genericCaptureAdapter.selectShellSelector)) {
        await pause(this.capture.root, 180, signal)
        const settled = this.capture.resolve(action.fieldId)
        const stable = !!settled && matchesReadback(settled, readBinding(settled))
        if (!stable) throw new Error('readback_mismatch')
      }
      if (action.purpose === 'record_gate' && action.waitFor === 'record_details' && action.groupId && !await this.waitForRecordDetails(action.groupId, action.recordIndex || 0, signal)) throw new Error('gate_details_unavailable')
      if (this.capture.adapter.platform === 'generic' && !action.purpose) {
        this.checks.set(action.actionId, current => matchesReadback(current, readBinding(current)))
      }
      return result('filled', 'verified', true)
    } catch (error) {
      if (signal?.aborted && !changed) return result('skipped', 'operation_cancelled')
      let restored = false
      try {
        binding = this.capture.resolve(action.fieldId)
        if (binding && safeField(binding.field) && !forbiddenControl(binding.element, binding.field.label)) {
          if (binding.dateGroup && binding.field.controlType !== 'date_range') {
            const parts = before.split('-')
            if (!signal?.aborted && parts.length === binding.members.length && parts.every(Boolean)) for (const [index, value] of parts.entries()) await this.selectCustom(this.memberBinding(binding, binding.members[index]), value, signal, dateOption)
          } else if (binding.field.controlType === 'date_range' && !binding.members.every(member => ['INPUT', 'SELECT', 'TEXTAREA'].includes(member.tagName))) {
            const parts = before.split(/\s*\/\s*/)
            if (!signal?.aborted && parts.length === 2) await this.writeDateRange(binding, parts[0], parts[1], signal)
          } else if (['INPUT', 'TEXTAREA', 'SELECT'].includes(binding.element.tagName) && !['radio', 'checkbox'].includes(binding.field.controlType)) {
            if ((binding.element as HTMLInputElement).value !== before) nativeWrite(binding.element as HTMLInputElement, before)
          }
          else if (['radio', 'checkbox', 'date_range'].includes(binding.field.controlType)) binding.members.forEach((member, index) => {
            if (member.tagName === 'INPUT' && membersBefore[index]) {
              const checked = binding!.field.controlType !== 'date_range'
              const original = checked ? membersBefore[index].checked : membersBefore[index].value
              if ((checked ? (member as HTMLInputElement).checked : (member as HTMLInputElement).value) !== original) nativeWrite(member as HTMLInputElement, original, checked)
            }
            else if (membersBefore[index] && (member.getAttribute('aria-checked') === 'true') !== membersBefore[index].checked) member.click()
          })
          else if (!signal?.aborted && before && !/^(请选择|please select)/i.test(before)) await this.selectCustom(binding, before, signal)
          if (queryBefore !== undefined && searchBefore?.isConnected && searchBefore.value !== queryBefore) nativeWrite(searchBefore, queryBefore)
          if (!signal?.aborted && binding.element.matches(binding.selectShellSelector || genericCaptureAdapter.selectShellSelector)) {
            const currentPopup = ownedPopup(binding.element, new Set(), this.adapter.popupSelector)
            if (currentPopup && popupOpen(currentPopup)) {
              try { await this.closeMenu(binding, currentPopup, signal) } catch { this.residualPopup = true }
            }
          }
          restored = normalized(readBinding(this.capture.resolve(action.fieldId) || binding)) === normalized(before)
        }
      } catch { restored = false }
      const reason = signal?.aborted ? 'operation_cancelled' : error instanceof Error && ['readback_mismatch', 'option_not_found', 'ambiguous_option', 'option_not_committed', 'unsafe_option', 'popup_unavailable', 'popup_not_closed', 'date_range_incomplete', 'binding_changed', 'popup_option_not_found', 'gate_details_unavailable'].includes(error.message) ? error.message : 'write_failed'
      if (reason === 'popup_not_closed') this.residualPopup = true
      return result('failed', `${reason}:${restored ? 'restored' : 'rollback_unverified'}`)
    }
  }


  private async writeDateRange(binding: FieldBinding, start: string, end: string, signal?: AbortSignal): Promise<void> {
    checkCancelled(signal)
    const native = binding.members.length === 2 && binding.members.every(member => member.tagName === 'INPUT' && !forbiddenControl(member))
    if (native) {
      for (const [index, value] of [start, end].entries()) {
        checkCancelled(signal)
        const current = this.capture.resolve(binding.field.fieldId)
        if (!current) throw new Error('binding_changed')
        nativeWrite(current.members[index] as HTMLInputElement, '')
        checkCancelled(signal)
        nativeWrite(current.members[index] as HTMLInputElement, value)
        checkCancelled(signal)
      }
      return
    }
    if (binding.members.length === 2) {
      const writable = binding.members.map(member => innerTextInput(member))
      if (writable.every(Boolean)) {
        for (const [index, value] of [start, end].entries()) {
          checkCancelled(signal)
          const current = this.capture.resolve(binding.field.fieldId)
          const input = current && innerTextInput(current.members[index])
          if (!input) throw new Error('binding_changed')
          nativeWrite(input, '')
          checkCancelled(signal)
          nativeWrite(input, value)
          checkCancelled(signal)
        }
        return
      }
      for (const [index, value] of [start, end].entries()) await this.selectCustom(this.memberBinding(binding, binding.members[index]), value, signal, dateOption)
      return
    }
    if (binding.members.length < 4) throw new Error('date_range_incomplete')
    const [startYear, startMonth] = monthParts(start)
    await this.selectCustom(this.memberBinding(binding, binding.members[0]), startYear, signal, dateOption)
    await this.selectCustom(this.memberBinding(binding, binding.members[1]), startMonth, signal, dateOption)
    const current = this.capture.resolve(binding.field.fieldId) || binding
    const ongoing = /^至今$|^present$/i.test(end)
    if (current.ongoing) {
      if (current.ongoing.checked !== ongoing) {
        checkCancelled(signal)
        current.ongoing.click()
        checkCancelled(signal)
      }
      if (ongoing) return
    } else if (ongoing) {
      await this.selectCustom(this.memberBinding(binding, binding.members[2]), end, signal, dateOption)
      return
    }
    const [endYear, endMonth] = monthParts(end)
    await this.selectCustom(this.memberBinding(binding, binding.members[2]), endYear, signal, dateOption)
    await this.selectCustom(this.memberBinding(binding, binding.members[3]), endMonth, signal, dateOption)
  }


  private memberBinding(binding: FieldBinding, element: HTMLElement): FieldBinding {
    const owner = this.adapter.dateMemberOwner?.(element) || element
    return { ...binding, element: owner, members: [element], options: new Map(), field: { ...binding.field, controlType: 'search_select' } }
  }


  /** Filterable cascaders resolve a multi-level path with one search instead of walking columns. */
  private async selectCascaderSuggestion(binding: FieldBinding, search: HTMLInputElement, parts: string[], beforePopups: Set<Element>, signal?: AbortSignal): Promise<string> {
    const element = binding.element
    const document = element.ownerDocument
    const tree = element.getRootNode() as Document | ShadowRoot
    const resolvePopup = () => {
      const fresh = ownedPopup(element, beforePopups, this.adapter.popupSelector)
      if (fresh && isCascaderPopup(fresh)) return fresh
      const rect = element.getBoundingClientRect()
      const open = Array.from(tree.querySelectorAll(this.adapter.popupSelector)).filter(popupOpen).filter(node => {
        const box = node.getBoundingClientRect()
        return box.width > 0 && rect.width > 0 && box.right > rect.left - 8 && box.left < rect.right + 8 && Math.min(Math.abs(box.top - rect.bottom), Math.abs(box.bottom - rect.top)) <= 48
      })
      const cascader = open.filter(isCascaderPopup)
      if (cascader.length === 1) return cascader[0]
      if (fresh) return fresh
      return open.length === 1 ? open[0] : undefined
    }
    if (!resolvePopup()) {
      checkCancelled(signal)
      const trigger = this.adapter.clickTrigger?.(binding) || element
      trigger.click()
      checkCancelled(signal)
    }
    nativeWrite(search, '', false, false)
    checkCancelled(signal)
    nativeWrite(search, parts[parts.length - 1], false, false)
    checkCancelled(signal)
    const popup = await waitFor(document, () => resolvePopup() || false, 1800, signal)
    if (!popup) throw new Error('popup_unavailable')
    const choices = await waitFor(document, () => {
      const all = this.capture.popupOptions(binding, popup).filter(option => {
        const node = binding.options.get(option.id)
        return !!node && node.isConnected && visible(node) && node.matches('.el-cascader__suggestion-item,[role="option"]')
      })
      return all.length ? all : false
    }, 1500, signal)
    if (!choices) throw new Error('popup_option_not_found')
    const choice = cascaderSuggestion(choices, parts)
    if (!choice) throw new Error('option_not_found')
    if (this.capture.adapter.platform === 'generic') {
      this.clickOption(binding, choice, signal)
      return choice.label
    }
    const option = binding.options.get(choice.id)
    if (!option || !option.isConnected || !visible(option) || (option.getAttribute('role') !== 'option' && !option.matches(this.adapter.optionSelector))) throw new Error('unsafe_option')
    checkCancelled(signal)
    option.click()
    checkCancelled(signal)
    return choice.label
  }


  private clickOption(binding: FieldBinding, choice: PageOption, signal?: AbortSignal) {
    const option = binding.options.get(choice.id)
    if (!option || !option.isConnected || !visible(option) || (option.getAttribute('role') !== 'option' && !option.matches(this.adapter.optionSelector)) ||
      option.getAttribute('type') === 'submit' || option.tagName === 'BUTTON' && (option as HTMLButtonElement).type === 'submit' ||
      dangerousButton.test(choice.label)) throw new Error('unsafe_option')
    checkCancelled(signal)
    const target = this.adapter.optionClickTarget(option)
    if (target !== option) target.click()
    else {
      const view = ownerWindow(option)
      if (typeof view.PointerEvent === 'function') option.dispatchEvent(new view.PointerEvent('pointerdown', { bubbles: true, pointerId: 1, pointerType: 'mouse', button: 0, composed: true }))
      if (typeof view.MouseEvent === 'function') {
        option.dispatchEvent(new view.MouseEvent('mousedown', { bubbles: true, button: 0, composed: true }))
        option.dispatchEvent(new view.MouseEvent('mouseup', { bubbles: true, button: 0, composed: true }))
      }
      checkCancelled(signal)
      if (this.capture.adapter.platform !== 'generic' || option.isConnected && visible(option)) option.click()
    }
    checkCancelled(signal)
  }

  /** 远程下拉先尝试现有候选，未命中再输入并等待当前字段自己的菜单更新。 */
  private async searchOption(binding: FieldBinding, input: HTMLInputElement, target: string, before: Set<Element>, signal?: AbortSignal): Promise<string> {
    const { element } = binding
    const original = input.value
    const allowCustom = /选择或输入|允许自定义|可自定义|select or (?:type|enter)/i.test(input.placeholder)
    const menu = () => {
      // 声明了归属时，不能把更早出现、位置更近的其他字段菜单当成本字段的。
      const ids = input.getAttribute('aria-controls') || input.getAttribute('aria-owns') || element.getAttribute('aria-controls')
      if (!ids) return ownedPopup(element, before, this.adapter.popupSelector)
      const root = element.getRootNode() as Document | ShadowRoot
      const open = ids.trim().split(/\s+/).map(id => root.getElementById(id)).filter((node): node is HTMLElement => !!node && popupOpen(node))
      return open.length === 1 ? open[0] : undefined
    }
    let ambiguous = false
    const observe = () => {
      if (!input.isConnected || !element.isConnected) throw new Error('binding_changed')
      const popup = menu()
      if (!popup || popup.matches('[aria-busy="true"]')) return false
      const options = this.capture.popupOptions(binding, popup)
      const matches = options.filter(option => localOption([option], target))
      ambiguous = matches.length > 1
      return matches.length === 1 ? { popup, choice: matches[0] } : false
    }
    if (!visible(input) || forbiddenControl(input, binding.field.label) || !target.trim()) throw new Error('unsafe_option')
    element.click()
    checkCancelled(signal)
    let match = await waitFor(element, observe, 160, signal)
    if (!match && !ambiguous) {
      nativeWrite(input, target, false, false)
      match = await waitFor(element, observe, 1600, signal)
    }
    if (match) {
      this.clickOption(binding, match.choice, signal)
      // 查询词本身会等于目标值。只有候选点击导致菜单自然收起后才可回读。
      if (!await waitFor(element, () => !popupOpen(match.popup) && !menu(), 650, signal)) throw new Error('option_not_committed')
      input.blur()
      return match.choice.label
    }
    if (ambiguous || !allowCustom) throw new Error(ambiguous ? 'ambiguous_option' : 'option_not_found')
    input.blur()
    const popup = menu()
    if (popup) await this.closeMenu(binding, popup, signal)
    for (const delay of [180, 100]) {
      await pause(element, delay, signal)
      const current = this.capture.resolve(binding.field.fieldId)
      if (!current || readBinding(current).trim() !== target.trim()) {
        if (input.isConnected && input.value === target) nativeWrite(input, original)
        throw new Error('option_not_found')
      }
    }
    return target
  }

  private async selectCustom(binding: FieldBinding, value: string | string[], signal?: AbortSignal, candidate: CandidateMatcher = localOption): Promise<string[]> {
    checkCancelled(signal)
    const element = binding.element
    if (dangerousButton.test(binding.field.label) || forbiddenControl(element, binding.field.label)) throw new Error('unsafe_option')
    const document = element.ownerDocument
    const tree = element.getRootNode() as Document | ShadowRoot
    // 上一个字段残留的弹层会被几何兜底误认成本字段弹层，先收掉再记录基线。
    await this.healResidualPopups(signal)
    checkCancelled(signal)
    const beforeDialogs = new Set(Array.from(tree.querySelectorAll('dialog[open],[role="dialog"]')).filter(visible))
    const beforePopups = new Set(Array.from(tree.querySelectorAll(this.adapter.popupSelector)).filter(popupOpen))
    const parts = Array.isArray(value) ? value : binding.field.controlType === 'cascade' ? value.split(/\s*[/／]\s*/) : [value]
    let popup: Element | undefined
    let popupAfterTyping: Element | undefined
    const selectedLabels: string[] = []
    let customWrite: { input: HTMLInputElement; original: string; value: string } | undefined
    const verifyCustomValue = async (written: { input: HTMLInputElement; original: string; value: string }) => {
      await pause(element, 180, signal)
      const first = this.capture.resolve(binding.field.fieldId) || binding
      const firstValue = readBinding(first).trim()
      await pause(element, 100, signal)
      const second = this.capture.resolve(binding.field.fieldId) || binding
      const secondValue = readBinding(second).trim()
      if (!firstValue || !secondValue || firstValue !== written.value.trim() || secondValue !== written.value.trim()) {
        try {
          if (written.input.isConnected && !written.input.disabled && !written.input.readOnly) nativeWrite(written.input, written.original, false, false)
        } catch { /* best-effort restore */ }
        throw new Error('option_not_found')
      }
      selectedLabels.push(firstValue)
    }
    try {
      const search = cascaderSearchInput(element)
      const searchParts = search ? (Array.isArray(value) ? value : String(value).split(/\s*[/／]\s*/)).map(part => part.trim()).filter(Boolean) : []
      if (search && searchParts.length) {
        selectedLabels.push(await this.selectCascaderSuggestion(binding, search, searchParts, beforePopups, signal))
        return selectedLabels
      }
      if (this.capture.adapter.platform === 'generic' && binding.field.controlType === 'search_select' && parts.length === 1) {
        const input = writableSearchInput(element)
        if (input) return [await this.searchOption(binding, input, parts[0], beforePopups, signal)]
      }
      if (element.tagName === 'INPUT') {
        checkCancelled(signal)
        nativeWrite(element as HTMLInputElement, '')
        checkCancelled(signal)
        binding = this.capture.resolve(binding.field.fieldId) || binding
        checkCancelled(signal)
        nativeWrite(binding.element as HTMLInputElement, parts[0])
        checkCancelled(signal)
      } else if (this.adapter.isSugarDropdown?.(binding.element)) {
        const search = binding.element.querySelector<HTMLInputElement>('input:not([readonly]):not([disabled]):not([type="file"]):not([type="password"])')
        const searchable = this.adapter.isSearchable?.(binding) ?? true
        if (search && searchable) {
          const trigger = this.adapter.clickTrigger?.(binding) || binding.element
          trigger.click()
          checkCancelled(signal)
          nativeWrite(search, parts[0])
          checkCancelled(signal)
          popupAfterTyping = await waitFor(document, () => ownedPopup(binding.element, beforePopups, this.adapter.popupSelector) || false, 1200, signal)
          checkCancelled(signal)
        }
      }
      checkCancelled(signal)
      if (!popupAfterTyping) {
        const trigger = this.adapter.clickTrigger?.(binding) || binding.element
        trigger.click()
        checkCancelled(signal)
      }
      if (binding.element.matches(binding.selectShellSelector || genericCaptureAdapter.selectShellSelector)) {
        popup = popupAfterTyping || await waitFor(document, () => ownedPopup(binding.element, beforePopups, this.adapter.popupSelector) || false, 1800, signal)
        if (!popup) {
          const input = binding.field.controlType === 'search_select' && parts.length === 1 ? writableSearchInput(element) : undefined
          if (input) {
            customWrite = { input, original: input.value, value: parts[0] }
            nativeWrite(input, parts[0], false, true)
            await verifyCustomValue(customWrite)
            return selectedLabels
          }
          throw new Error('popup_unavailable')
        }
      }
      const dialog = await waitFor(document, () => {
        if (popup) return popup
        if (binding.field.controlType === 'search_select') return true
        const controlled = binding.element.getAttribute('aria-controls')?.split(/\s+/).map(id => tree.getElementById(id)).find(item => item?.matches('dialog,[role="dialog"]') && visible(item))
        popup = controlled || Array.from(tree.querySelectorAll('dialog[open],[role="dialog"]')).find(item => visible(item) && !beforeDialogs.has(item))
        return popup || false
      }, 1000, signal)
      checkCancelled(signal)
      if (!dialog) throw new Error('popup_unavailable')
      const matcher = binding.field.controlType === 'cascade' ? regionOption : candidate
      for (const part of parts) {
        checkCancelled(signal)
        const choices = await waitFor(document, () => {
          const all = this.capture.popupOptions(binding, popup).filter(option => {
            const node = binding.options.get(option.id)
            return node?.isConnected && visible(node)
          })
          return all.length ? all : false
        }, 1000, signal)
        checkCancelled(signal)
        let choice = choices?.length ? matcher(choices, part) : undefined
        if (!choice && choices && this.capture.adapter.platform === 'generic' && choices.filter(option => localOption([option], part)).length > 1) {
          throw new Error('ambiguous_option')
        }
        if (!choice && choices?.length && this.popupDecision) {
          try {
            const decision = await this.popupDecision(binding.field.fieldId, value, choices)
            checkCancelled(signal)
            choice = choices.find(option => option.id === decision.optionId)
          } catch { /* The exact local match remains the offline fallback. */ }
        }
        checkCancelled(signal)
        if (!choice && binding.field.controlType === 'search_select' && parts.length === 1) {
          const input = writableSearchInput(element)
          if (input) {
            customWrite = { input, original: input.value, value: part }
            nativeWrite(input, part, false, true)
            await pause(element, 220, signal)
            break
          }
        }
        if (!choice) throw new Error(choices?.length ? 'option_not_found' : 'popup_option_not_found')
        this.clickOption(binding, choice, signal)
        selectedLabels.push(choice.label)
        checkCancelled(signal)
        await pause(element, 60, signal)
        checkCancelled(signal)
      }
      const confirm = popup ? Array.from(popup.querySelectorAll<HTMLButtonElement>('button')).find(button => visible(button) && !button.disabled && button.textContent?.trim() === '确认') : undefined
      if (confirm && (this.capture.adapter.platform !== 'generic' || confirm.type === 'button')) {
        checkCancelled(signal)
        confirm.click()
        checkCancelled(signal)
        if (!await waitFor(element, () => !popupOpen(popup!) || false, 1200, signal)) throw new Error('popup_not_closed')
      } else if (popup) await this.closeMenu(binding, popup, signal)
      if (customWrite) await verifyCustomValue(customWrite)
    } finally {
      popup ||= Array.from(tree.querySelectorAll('dialog[open],[role="dialog"]')).find(item => visible(item) && !beforeDialogs.has(item))
      if (popup?.tagName === 'DIALOG' && popup.hasAttribute('open')) (popup as HTMLDialogElement).close()
      else if (!signal?.aborted) {
        popup ||= ownedPopup(binding.element, beforePopups, this.adapter.popupSelector)
        if (popup && popupOpen(popup)) {
          try { await this.closeMenu(binding, popup, signal) }
          catch (error) { this.residualPopup = true; throw error }
        }
        if (Array.from(tree.querySelectorAll(this.adapter.popupSelector)).some(layer => !beforePopups.has(layer) && popupOpen(layer))) {
          this.residualPopup = true
          throw new Error('popup_not_closed')
        }
      } else if (popup && visible(popup)) popup.dispatchEvent(new (ownerWindow(element).KeyboardEvent)('keydown', { key: 'Escape', bubbles: true }))
    }
    return selectedLabels
  }

  private async closeMenu(binding: FieldBinding, popup: Element, signal?: AbortSignal): Promise<void> {
    if (await waitFor(binding.element, () => !popupOpen(popup) || false, 350, signal)) return
    const view = ownerWindow(binding.element)
    const document = binding.element.ownerDocument
    const trigger = this.adapter.closeTrigger?.(binding) || binding.element
    trigger?.click()
    if (await waitFor(binding.element, () => !popupOpen(popup) || false, 500, signal)) return
    for (const target of [binding.element.querySelector('input'), binding.element, document]) {
      target?.dispatchEvent(new view.KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, composed: true }))
    }
    binding.element.querySelector<HTMLInputElement>('input')?.blur()
    // A neutral outside pointer event closes Sugar Design without clicking an application command.
    const outside = document.body
    if (outside && !popup.contains(outside)) {
      outside.dispatchEvent(new view.PointerEvent('pointerdown', { bubbles: true, pointerId: 1, pointerType: 'mouse', button: 0, composed: true }))
      outside.dispatchEvent(new view.MouseEvent('mousedown', { bubbles: true, button: 0, composed: true }))
      outside.dispatchEvent(new view.MouseEvent('mouseup', { bubbles: true, button: 0, composed: true }))
      outside.dispatchEvent(new view.MouseEvent('click', { bubbles: true, button: 0, composed: true }))
    }
    if (!await waitFor(binding.element, () => !popupOpen(popup) || false, 700, signal)) throw new Error('popup_not_closed')
  }
}
