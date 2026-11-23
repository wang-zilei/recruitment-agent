/** 文件作用：浏览器插件模块，负责招聘页面识别、结构采集、本地填写和学习队列。 */
import type { FillAction, FillPlan, FieldResult, PageOption, Profile } from '@recruitment/contracts'
import { PageCapture, readBinding, type FieldBinding } from './capture'
import { nativeWrite, ownerWindow, visible } from './dom'
import { actionAllowed, dangerousButton, forbiddenControl, safeAddButton, safeField } from './safety'
import { dictionaryCandidate, optionSelector, popupSelector, ownedPopup } from './popups'
import { selectShellSelector } from './platforms'

export type PopupDecision = (fieldId: string, value: string | string[], options: PageOption[]) => Promise<{ optionId: string | null; path?: string[] }>
const normalized = (value: string) => value.trim().toLowerCase().replace(/[\s/／]/g, '')
const joined = (value: string | string[]) => Array.isArray(value) ? value.join(' / ') : value
const equivalents = [['男', '男性', 'male'], ['女', '女性', 'female'], ['本科', 'bachelor'], ['学士', "bachelor's degree"], ['硕士', 'master'], ['博士', 'phd'], ['是', 'yes', 'true'], ['否', 'no', 'false']]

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


export class FormExecutor {
  constructor(readonly capture: PageCapture, readonly popupDecision?: PopupDecision) {}


  async ensureRecords(profile: Profile, signal?: AbortSignal): Promise<FieldResult[]> {
    const results: FieldResult[] = []
    if (signal?.aborted) return results
    let snapshot = this.capture.capture()
    for (const initial of snapshot.repeatableGroups) {
      if (signal?.aborted) break
      const target = profile[initial.canonicalGroup].length
      let current = initial.recordCount
      for (let attempt = 0; current < target && attempt < 30; attempt++) {
        if (signal?.aborted) return results
        const group = this.capture.groups.get(initial.groupId)
        const button = group?.button
        if (!group || !button || !visible(button) || !safeAddButton(button, group.key)) {
          results.push({ actionId: `repeat_${initial.groupId}_${current}`, fieldId: initial.addButtonId || initial.groupId, status: 'manual', verified: false, label: initial.label, reason: 'record_add_unavailable' }); break
        }
        let after: number | undefined
        try {
          checkCancelled(signal)
          button.click()
          checkCancelled(signal)
          after = await waitFor(button.ownerDocument!, () => {
            snapshot = this.capture.capture()
            const count = snapshot.repeatableGroups.find(item => item.groupId === initial.groupId)?.recordCount || 0
            return count > current ? count : false
          }, 1500, signal)
          checkCancelled(signal)
        } catch (error) {
          if (!signal?.aborted) throw error

          results.push({ actionId: `repeat_${initial.groupId}_${current}`, fieldId: initial.addButtonId || initial.groupId, status: 'failed', verified: false, label: initial.label, reason: 'operation_cancelled:rollback_unverified' })
          return results
        }
        results.push({ actionId: `repeat_${initial.groupId}_${current}`, fieldId: initial.addButtonId!, status: after ? 'filled' : 'failed', verified: !!after, label: initial.label, reason: after ? 'record_count_increased' : 'record_count_unchanged' })
        if (!after) break
        current = after
      }
    }
    return results
  }


  async execute(plan: FillPlan, progress?: (result: FieldResult, index: number) => void, signal?: AbortSignal): Promise<FieldResult[]> {
    const results: FieldResult[] = []
    for (const [index, action] of plan.actions.entries()) {
      if (signal?.aborted) break
      const result = await this.executeAction(action, signal)
      results.push(result)
      progress?.(result, index + 1)
    }
    return results
  }


  async executeAction(action: FillAction, signal?: AbortSignal): Promise<FieldResult> {
    const result = (status: FieldResult['status'], reason: string, verified = false): FieldResult => ({ actionId: action.actionId, fieldId: action.fieldId, status, reason, verified, label: this.capture.fields.get(action.fieldId)?.field.label || '重复记录' })
    if (signal?.aborted) return result('skipped', 'operation_cancelled')
    if (action.type === 'add_record') return result('skipped', 'repeat_preparation_only')
    let binding = this.capture.resolve(action.fieldId)
    if (!binding) return result('failed', 'binding_not_found')
    if (!actionAllowed(action, binding.field) || forbiddenControl(binding.element, binding.field.label) || binding.members.some(member => forbiddenControl(member, binding!.field.label)) || !visible(binding.element)) return result('manual', 'unsafe_or_unavailable_control')
    if (binding.element.hasAttribute('disabled') || binding.element.hasAttribute('readonly') || binding.element.getAttribute('aria-disabled') === 'true') return result('manual', 'not_editable')
    if (action.type === 'read_field') return result('skipped', 'read_only_action', true)
    const before = readBinding(binding)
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
        if (!['INPUT', 'TEXTAREA'].includes(binding.element.tagName) || Array.isArray(action.value)) throw new Error('unsupported_text_control')
        write(binding.element, '')
        binding = this.capture.resolve(action.fieldId)!
        if (!binding || !safeField(binding.field)) throw new Error('binding_changed')
        write(binding.element, action.value)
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
        if (parts.length !== 2 || binding.members.length !== 2 || binding.members.some(member => member.tagName !== 'INPUT' || forbiddenControl(member))) throw new Error('date_range_incomplete')
        for (let index = 0; index < 2; index++) {
          write(binding.members[index], '')
          binding = this.capture.resolve(action.fieldId)!
          if (!binding) throw new Error('binding_changed')
          write(binding.members[index], parts[index])
        }
      } else if (['select_option', 'open_popup', 'select_popup_option'].includes(action.type)) {
        checkCancelled(signal)
        changed = true
        if (binding.field.adapterId === 'dayee-dictionary') await this.selectDictionary(binding, action.value, action.selectionContext?.educationLevel, signal)
        else await this.selectCustom(binding, action.value, signal)
        checkCancelled(signal)
      } else throw new Error('unsupported_action')
      const verified = await waitFor(this.capture.root, () => {
        const current = this.capture.resolve(action.fieldId)
        return current && normalized(readBinding(current)) === normalized(expected) ? true : false
      }, 650, signal)
      checkCancelled(signal)
      if (!verified) throw new Error('readback_mismatch')
      if (binding.element.matches(selectShellSelector)) {
        await pause(this.capture.root, 180, signal)
        const settled = this.capture.resolve(action.fieldId)
        if (!settled || normalized(readBinding(settled)) !== normalized(expected)) throw new Error('readback_mismatch')
      }
      return result('filled', 'verified', true)
    } catch (error) {
      if (signal?.aborted && !changed) return result('skipped', 'operation_cancelled')
      let restored = false
      try {
        binding = this.capture.resolve(action.fieldId)
        if (binding && safeField(binding.field) && !forbiddenControl(binding.element, binding.field.label)) {
          if (binding.field.adapterId === 'dayee-dictionary') {
            if (!signal?.aborted && before && readBinding(binding) !== before) await this.selectDictionary(binding, before, action.selectionContext?.educationLevel, signal)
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
          restored = normalized(readBinding(this.capture.resolve(action.fieldId) || binding)) === normalized(before)
        }
      } catch { restored = false }
      const reason = signal?.aborted ? 'operation_cancelled' : error instanceof Error && ['readback_mismatch', 'option_not_found', 'unsafe_option', 'popup_unavailable', 'date_range_incomplete', 'binding_changed', 'popup_option_not_found'].includes(error.message) ? error.message : 'write_failed'
      return result('failed', `${reason}:${restored ? 'restored' : 'rollback_unverified'}`)
    }
  }


  /** Dayee dictionary controls require a candidate plus an explicit modal confirmation. */
  private async selectDictionary(binding: FieldBinding, value: string | string[], level = '', signal?: AbortSignal): Promise<void> {
    if (Array.isArray(value) || !value) throw new Error('option_not_found')
    const document = binding.element.ownerDocument
    const old = new Set(Array.from(document.querySelectorAll(popupSelector)).filter(visible))
    checkCancelled(signal)
    binding.element.click()
    const modal = await waitFor(document, () => ownedPopup(binding.element, old) || false, 6000, signal)
    if (!modal?.matches('.ant-modal-wrap.school-wrap')) throw new Error('popup_unavailable')
    try {
      const search = modal.querySelector<HTMLInputElement>('.search-bar input')
      if (!search || forbiddenControl(search) || search.readOnly || search.disabled) throw new Error('popup_unavailable')
      checkCancelled(signal)
      nativeWrite(search, value)
      checkCancelled(signal)
      const option = await waitFor(document, () => {
        const options = Array.from(modal.querySelectorAll<HTMLElement>('.school-item,.subject-item')).filter(visible).map(element => ({ element, label: element.textContent?.trim() || '' }))
        return dictionaryCandidate(options, value, level) || false
      }, 6000, signal)
      if (!option || dangerousButton.test(option.label)) throw new Error('option_not_found')
      checkCancelled(signal)
      option.element.click()
      const confirms = Array.from(modal.querySelectorAll<HTMLButtonElement>('button[type="button"]')).filter(button => visible(button) && !button.disabled && button.textContent?.trim() === '选择')
      if (confirms.length !== 1) throw new Error('popup_unavailable')
      checkCancelled(signal)
      confirms[0].click()
      if (!await waitFor(document, () => !visible(modal) || false, 1500, signal)) throw new Error('readback_mismatch')
    } finally {
      if (visible(modal)) modal.dispatchEvent(new (ownerWindow(document).KeyboardEvent)('keydown', { key: 'Escape', bubbles: true }))
    }
  }

  private async selectCustom(binding: FieldBinding, value: string | string[], signal?: AbortSignal): Promise<void> {
    checkCancelled(signal)
    const element = binding.element
    if (dangerousButton.test(binding.field.label) || forbiddenControl(element, binding.field.label)) throw new Error('unsafe_option')
    const document = element.ownerDocument
    const tree = element.getRootNode() as Document | ShadowRoot
    const beforeDialogs = new Set(Array.from(tree.querySelectorAll('dialog[open],[role="dialog"]')).filter(visible))
    const beforePopups = new Set(Array.from(tree.querySelectorAll(popupSelector)).filter(visible))
    const parts = Array.isArray(value) ? value : binding.field.controlType === 'cascade' ? value.split(/\s*[/／]\s*/) : [value]
    let popup: Element | undefined
    let popupAfterTyping: Element | undefined
    try {
      if (element.tagName === 'INPUT') {
        checkCancelled(signal)
        nativeWrite(element as HTMLInputElement, '')
        checkCancelled(signal)
        binding = this.capture.resolve(binding.field.fieldId) || binding
        checkCancelled(signal)
        nativeWrite(binding.element as HTMLInputElement, parts[0])
        checkCancelled(signal)
      } else if (binding.element.matches('[class*="sd-Dropdown-container"]')) {
        const search = binding.element.querySelector<HTMLInputElement>('input:not([readonly]):not([disabled]):not([type="file"]):not([type="password"])')
        const rowClass = binding.element.closest<HTMLElement>('[class*="apply-field-"]')?.className || ''
        const searchable = !/(?:Select-|select_info|bool_info)/.test(rowClass)
        if (search && searchable) {
          nativeWrite(search, parts[0])
          checkCancelled(signal)
          popupAfterTyping = await waitFor(document, () => ownedPopup(binding.element, beforePopups) || false, 500, signal)
          checkCancelled(signal)
        }
      }
      checkCancelled(signal)
      if (!popupAfterTyping) {
        const trigger = binding.element.matches('[class*="sd-Dropdown-container"]')
          ? binding.element.querySelector<HTMLElement>('[class*="sd-Select-container-"], input') || binding.element
          : binding.element
        trigger.click()
        checkCancelled(signal)
      }
      if (binding.element.matches(selectShellSelector)) {
        popup = popupAfterTyping || await waitFor(document, () => ownedPopup(binding.element, beforePopups) || false, 1800, signal)
        if (!popup) throw new Error('popup_unavailable')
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
      const visitedLists = new Set<Element>()
      for (const part of parts) {
        checkCancelled(signal)
        const choices = await waitFor(document, () => {
          const all = this.capture.popupOptions(binding, popup).filter(option => {
            const node = binding.options.get(option.id)
            return node && !visitedLists.has(node.closest('[role="listbox"]') || node.parentElement!)
          })
          return all.length ? all : false
        }, 1000, signal)
        checkCancelled(signal)
        if (!choices) throw new Error('popup_option_not_found')
        let choice = localOption(choices, part)
        if (!choice && this.popupDecision) {
          try {
            const decision = await this.popupDecision(binding.field.fieldId, value, choices)
            checkCancelled(signal)
            choice = choices.find(option => option.id === decision.optionId)
          } catch { /* The exact local match remains the offline fallback. */ }
        }
        checkCancelled(signal)
        if (!choice) throw new Error('option_not_found')
        const option = binding.options.get(choice.id)
        if (!option || !option.isConnected || !visible(option) || (option.getAttribute('role') !== 'option' && !option.matches(optionSelector)) || option.getAttribute('type') === 'submit' || option.tagName === 'BUTTON' && (option as HTMLButtonElement).type === 'submit' || dangerousButton.test(choice.label)) throw new Error('unsafe_option')
        visitedLists.add(option.closest('[role="listbox"]') || option.parentElement!)
        checkCancelled(signal)
        option.click()
        checkCancelled(signal)
        await pause(element, 60, signal)
        checkCancelled(signal)
      }
    } finally {

      popup ||= Array.from(tree.querySelectorAll('dialog[open],[role="dialog"]')).find(item => visible(item) && !beforeDialogs.has(item))
      if (popup?.tagName === 'DIALOG' && popup.hasAttribute('open')) (popup as HTMLDialogElement).close()
      else if (popup && visible(popup)) popup.dispatchEvent(new (ownerWindow(element).KeyboardEvent)('keydown', { key: 'Escape', bubbles: true }))
    }
  }
}
