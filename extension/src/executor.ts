/** 文件作用：浏览器插件模块，负责招聘页面识别、结构采集、本地填写和回读。 */
import type { FieldSnapshot, FillAction, FillPlan, FieldResult, PageOption } from '@recruitment/contracts'
import { educationKind, isDropdownOptionControl, matchRankingBucket, normalizeOptionText, pendingEducationKind, resolveGenericChoice, sameConfirmedLines, strictGenericChoice, summarizeChoiceEvidence, yearOnlyField, type OptionControlType, type ResolvedChoiceEvidence, type ResolvedGenericChoice } from '@recruitment/profile'
import { pickerConfirmation, pickerLayer, readonlyPicker } from './genericInteraction'
import { genericAddButton } from './genericSections'
import { addressChoice, regionSegments, sameRegion } from './genericAddress'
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

function allowsCustomInput(input?: HTMLInputElement): boolean {
  return !!input && /选择或输入|允许自定义|可自定义|select or (?:type|enter)/i.test(input.placeholder)
}


export type ControlAdapter = {
  optionClickTarget(option: HTMLElement): HTMLElement
  addButtonContentTarget?(button: HTMLElement): HTMLElement | undefined
  isSugarDropdown?(element: HTMLElement): boolean
  isSearchable?(binding: FieldBinding): boolean
  normalizeSearchValue?(binding: FieldBinding, value: string): string
  optionMatcher?(options: PageOption[], value: string, field: FieldSnapshot, path?: string, level?: string): PageOption | undefined
  isFallbackOther?(label: string): boolean
  dateMemberOwner?(element: HTMLElement): HTMLElement
  clickTrigger?(binding: FieldBinding): HTMLElement
  closeTrigger?(binding: FieldBinding): HTMLElement | null
  writeDate?(binding: FieldBinding, value: string, signal?: AbortSignal): Promise<void>
  normalizeReadback?(binding: FieldBinding, value: string): string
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


export function localOption(options: PageOption[], value: string, controlType?: OptionControlType): PageOption | undefined {
  const aliases = equivalents.find(group => group.map(normalized).includes(normalized(value))) || [value]
  const found = options.filter(option => aliases.some(alias => normalized(option.label) === normalized(alias) || normalized(option.value) === normalized(alias) || option.id === value))
  if (found.length === 1) return found[0]
  if (found.length > 1) return undefined
  // Moka 等共享执行器路径在运行期才看到页面候选，连续排名在这里按真实档位保守归并。
  const bucket = matchRankingBucket(value, options.map(option => option.label))
  if (!bucket) return undefined
  if (bucket.tier === 'fallback_other' && !isDropdownOptionControl(controlType)) return undefined
  const ranked = options.filter(option => normalizeOptionText(option.label) === normalizeOptionText(bucket.value))
  return ranked.length === 1 ? ranked[0] : undefined
}

function regionName(value: string): string {
  return normalized(value).replace(/(特别行政区|壮族自治区|回族自治区|维吾尔自治区|自治区|省|市|地区|盟|县|区)$/, '')
}

function regionSource(action?: FillAction) {
  return /^(?:basic\.(?:currentLocation|nativePlace)|education\[\]\.schoolLocation)$/.test(action?.source.path || '')
}

/** 只认已提交的选择标记，不把搜索词当成选中结果；重跑时不重复打开、确认弹层。 */
function confirmedPickerMatches(binding: FieldBinding, action: FillAction): boolean {
  const { element } = binding
  const invalid = '[aria-expanded="true"],[aria-invalid="true"],:invalid'
  if (!['search_select', 'cascade', 'popup'].includes(binding.field.controlType) || element.matches(invalid) || element.querySelector(invalid)) return false
  const marker = element.matches('[data-selected-label]') ? element : element.querySelector(genericCaptureAdapter.selectedValueSelector)
  const label = (marker?.getAttribute('data-selected-label') || marker?.getAttribute('title') || marker?.textContent || '').trim()
  if (!label || readBinding(binding) !== label) return false
  if (regionSource(action)) return sameRegion(label, Array.isArray(action.value) ? action.value : regionSegments(action.value))
  return typeof action.value === 'string' && label === action.value.trim()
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

function monthNumber(text: string): number {
  const digits = /(\d{1,2})/.exec(text)
  if (digits) return Number(digits[1])
  return ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十', '十一', '十二'].indexOf(text.replace(/月$/, '')) + 1
}


/** Element UI 单选在主输入框过滤，只有多选和部分封装另设检索框。 */
function cascaderSearchInput(element: HTMLElement, generic: boolean): HTMLInputElement | null {
  const dedicated = element.querySelector<HTMLInputElement>('input.el-cascader__search-input:not([disabled]):not([readonly])')
  if (dedicated || !generic || !element.matches('.el-cascader')) return dedicated
  return element.querySelector<HTMLInputElement>('input.el-input__inner:not([readonly]):not([disabled]):not([aria-readonly="true"])')
}


/** A cascader dropdown is preferred over any other open layer near the trigger. */
function isCascaderPopup(node: Element): boolean {
  return node.matches('.el-cascader__dropdown,.ant-cascader-dropdown') || !!node.querySelector('.el-cascader-node,.el-cascader__suggestion-item,.ant-cascader-menu-item')
}


/** Actions that click page elements and must not run while a popup still covers the page. */
const clickActions = new Set<FillAction['type']>(['select_option', 'open_popup', 'select_popup_option', 'choose_radio', 'choose_checkbox', 'add_record', 'save_record'])


function pathSegments(label: string): string[] {
  return label.split(/\s*[/／>＞]\s*/).map(part => part.trim()).filter(Boolean)
}

/** 仅选择与已知祖先相符的唯一末级项，学校名称和专业名称不作地名归一化。 */
export function cascaderSuggestion(options: PageOption[], parts: string[], address = false): PageOption | undefined {
  if (address) {
    const candidates = options.filter(option => sameRegion(option.label, parts))
    return candidates.length === 1 ? candidates[0] : undefined
  }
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
  private readonly traces = new Map<string, { steps: string[]; count?: number; started: number; elapsed?: number }>()
  private readonly customSearchActions = new Set<string>()

  /** 仅保留动作名、耗时和候选数量，不记录查询词、选项文字或简历值。 */
  traceFor(actionId: string) {
    const trace = this.traces.get(actionId)
    return trace && { optionCount: trace.count, steps: [...trace.steps.slice(0, 16), `elapsed_ms=${trace.elapsed ?? 0}`] }
  }

  private step(action: FillAction | undefined, name: string, count?: number) {
    const trace = action && this.traces.get(action.actionId)
    if (!trace) return
    if (count !== undefined) trace.count = count
    if (name && trace.steps.at(-1) !== name && trace.steps.length < 16) trace.steps.push(name)
  }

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

  /** 平台可对显示值与标准值的差异做只读归一，不能改写页面真实值。 */
  private readValue(binding: FieldBinding): string {
    const raw = readBinding(binding)
    return this.adapter.normalizeReadback?.(binding, raw) ?? raw
  }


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
    const generic = this.capture.adapter.platform === 'generic'
    if (generic) this.traces.set(action.actionId, { steps: [], started: Date.now() })
    let mappingEvidence: Pick<FieldResult, 'mappingTier' | 'matchScore' | 'matchMargin' | 'runnerUpLabel'> | undefined =
      action.mappingTier ? {
        mappingTier: action.mappingTier,
        ...(action.matchScore !== undefined ? { matchScore: action.matchScore } : {}),
        ...(action.matchMargin !== undefined ? { matchMargin: action.matchMargin } : {}),
        ...(action.runnerUpLabel ? { runnerUpLabel: action.runnerUpLabel } : {}),
      } : undefined
    const recordEvidence = (evidence: FillAction['mappingTier'] | ResolvedChoiceEvidence | ResolvedGenericChoice | undefined) => {
      if (mappingEvidence || !evidence) return
      if (typeof evidence === 'string') { mappingEvidence = { mappingTier: evidence }; return }
      if ('option' in evidence && !evidence.option) return
      if (!evidence.mappingTier) return
      mappingEvidence = {
        mappingTier: evidence.mappingTier,
        ...(evidence.matchScore !== undefined ? { matchScore: evidence.matchScore } : {}),
        ...(evidence.matchMargin !== undefined ? { matchMargin: evidence.matchMargin } : {}),
        ...(evidence.runnerUpLabel ? { runnerUpLabel: evidence.runnerUpLabel } : {}),
      }
    }
    const result = (status: FieldResult['status'], reason: string, verified = false): FieldResult => {
      const trace = this.traces.get(action.actionId)
      if (trace) trace.elapsed = Date.now() - trace.started
      return { actionId: action.actionId, fieldId: action.fieldId, status, reason, verified, label: this.capture.fields.get(action.fieldId)?.field.label || '重复记录', ...(mappingEvidence || {}) }
    }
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
      if (!group?.button || !(generic ? genericAddButton : safeAddButton)(group.button, group.key) || !visible(group.button) || action.fieldId !== `${group.groupId}_add` || group.records.length !== action.recordIndex) return result('manual', 'record_add_unavailable')
      if (this.capture.adapter.platform === 'generic' && group.records.some(record =>
        Array.from(record.querySelectorAll<HTMLElement>('button,[role="button"],input[type="submit"],input[type="button"]'))
          .some(button => visible(button) && /保存|确定|\bsave\b|\bconfirm\b/i.test([button.textContent, button.getAttribute('aria-label'), button.getAttribute('value')].join(' ')))
      )) return result('manual', 'record_save_required')
      try {
        checkCancelled(signal)
        if (generic && Array.from((group.button.getRootNode() as Document | ShadowRoot).querySelectorAll('dialog[open],[role="dialog"]')).some(visible)) return result('manual', 'record_save_required')
        if (generic) this.capture.observeNewRecord(group)
        group.button.focus()
        group.button.click()
        this.step(action, 'add_clicked')
        const readCount = () => {
          const fresh = this.capture.capture().repeatableGroups.find(item => item.groupId === action.groupId)
          if (fresh?.recordCount !== action.recordIndex! + 1) return false
          if (!generic || !fresh.records) return true
          const record = fresh.records[action.recordIndex!]
          return !!record && (!!record.gateFieldId || record.detailFieldIds.some(id => this.capture.fields.get(id)?.field.editable))
        }
        let count = await waitFor(this.capture.root, readCount, 600, signal)
        if (!count) {
          const current = this.capture.groups.get(action.groupId)
          const content = current?.button ? this.adapter.addButtonContentTarget?.(current.button) : undefined
          if (content && content !== current?.button && visible(content)) {
            checkCancelled(signal)
            content.click()
          }
          count = await waitFor(this.capture.root, readCount, generic ? 3500 : 2200, signal)
        }
        this.step(action, count ? 'editor_detected' : 'editor_timeout')
        return result(count ? 'filled' : 'failed', count ? 'record_count_increased' : 'record_count_unchanged', !!count)
      } catch (error) {
        if (signal?.aborted) return result('failed', 'operation_cancelled:rollback_unverified')
        throw error
      } finally {
        if (generic) this.capture.observeNewRecord()
      }
    }
    let binding = this.capture.resolve(action.fieldId)
    if (!binding) return result('failed', 'binding_not_found')
    const fieldControlType = binding.field.controlType
    if (generic && this.capture.activeEditor && !this.capture.activeEditor.element.contains(binding.element)) return result('manual', 'record_save_required')
    if (!actionAllowed(action, binding.field) || forbiddenControl(binding.element, binding.field.label) || binding.members.some(member => forbiddenControl(member, binding!.field.label)) || !visible(binding.element)) return result('manual', 'unsafe_or_unavailable_control')
    if (controlDisabled(binding.element) || binding.element.hasAttribute('readonly') && !(generic && readonlyPicker(binding.element) && ['search_select', 'popup', 'cascade'].includes(binding.field.controlType))) return result('manual', 'not_editable')
    if (action.type === 'read_field') return result('skipped', 'read_only_action', true)
    if (generic && !action.purpose && confirmedPickerMatches(binding, action)) {
      this.checks.set(action.actionId, current => confirmedPickerMatches(current, action))
      this.step(action, 'selection_already_matched')
      return result('filled', 'verified', true)
    }
    const before = this.readValue(binding)
    let selectedLabels: string[] = []
    const searchBefore = binding.element.matches(binding.selectShellSelector || genericCaptureAdapter.selectShellSelector) ? binding.element.querySelector<HTMLInputElement>('input:not([readonly]):not([type="password"]):not([type="file"])') : null
    const queryBefore = searchBefore?.value
    let expected = joined(action.value)
    const selectStatic = (options: PageOption[], value: string): { option?: PageOption; selection?: ResolvedGenericChoice } => {
      if (!generic) return { option: localOption(options, value, fieldControlType) }
      const selection = resolveGenericChoice(options, value, { path: action.source.path, level: action.selectionContext?.educationLevel, controlType: fieldControlType })
      this.step(action, selection.strategy, options.length)
      if (selection.strategy === 'ambiguous') throw new Error('ambiguous_option')
      return { option: selection.option, selection }
    }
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
      if (generic && !action.purpose && before && before === expected &&
        (action.type === 'set_text' || action.type === 'set_date' || action.type === 'set_date_range')) {
        // 仍走下方的有效性检查和最终回读，不因已有值非空就算成功。
        this.step(action, 'value_already_matched')
      } else if (action.type === 'set_text' || action.type === 'set_date') {
        if (binding.dateGroup && typeof action.value === 'string') {
          const parts = action.value.split('-')
          if (parts.length !== binding.members.length) throw new Error('date_range_incomplete')
          changed = true
          for (const [index, part] of parts.entries()) await this.selectCustom(this.memberBinding(binding, binding.members[index]), part, signal, dateOption)
        } else {
          const target = innerTextInput(binding.element)
          if (!target && this.adapter.writeDate && typeof action.value === 'string' && ['date', 'month'].includes(binding.field.controlType)) {
            changed = true
            await this.adapter.writeDate(binding, action.value, signal)
          } else if (!target && generic && typeof action.value === 'string' && ['date', 'month'].includes(binding.field.controlType) &&
            binding.element.matches(binding.selectShellSelector || genericCaptureAdapter.selectShellSelector)) {
            await this.pickGenericDate(binding, action.value, signal)
          } else {
            if (!target || Array.isArray(action.value)) throw new Error('unsupported_text_control')
            if (action.type === 'set_date') write(target, action.value)
            else {
              write(target, '')
              binding = this.capture.resolve(action.fieldId)!
              const next = binding && innerTextInput(binding.element)
              if (!binding || !next || !safeField(binding.field)) throw new Error('binding_changed')
              write(next, action.value)
            }
          }
        }
      } else if (action.type === 'select_option' && binding.field.controlType === 'select') {
        const selected = selectStatic(binding.field.options, joined(action.value))
        const option = selected.option
        recordEvidence(selected.selection)
        if (!option || !(binding.options.get(option.id) as HTMLOptionElement | undefined) || (binding.options.get(option.id) as HTMLOptionElement).disabled) throw new Error('option_not_found')
        if (before !== option.value) write(binding.element, option.value)
        expected = option.value
      } else if (action.type === 'choose_radio' || action.type === 'choose_checkbox') {
        const wanted = Array.isArray(action.value) ? action.value : [action.value]
        const selections = wanted.map(value => selectStatic(binding!.field.options, value))
        const selected = selections.map(item => item.option)
        if (selected.some(option => !option)) throw new Error('option_not_found')
        recordEvidence(summarizeChoiceEvidence(selections.map(item => item.selection).filter((item): item is ResolvedGenericChoice => !!item)))
        expected = selected.map(option => option!.value || option!.label).join(' / ')
        if (action.type === 'choose_radio') {
          selectedLabels = selected.map(option => option!.label)
          // 原生单选回读的是 value，可能和选项展示名不同。
          if (!mappingEvidence && selectedLabels.length) {
            const exact = normalizeOptionText(joined(action.value)) === normalizeOptionText(selectedLabels.join(' / '))
            const bucket = !exact && selectedLabels.length === 1 && isDropdownOptionControl(binding.field.controlType) ? matchRankingBucket(joined(action.value), selectedLabels) : undefined
            recordEvidence(exact ? 'exact' : bucket?.tier === 'fallback_other' ? 'fallback_other' : 'normalized')
          }
        }
        if (binding.field.controlType === 'checkbox' && binding.members.length === 1) {
          if (selected.length !== 1 || !['true', 'false'].includes(selected[0]!.value)) throw new Error('option_not_found')
          const checked = selected[0]!.value === 'true'
          const member = binding.members[0]
          if (member.tagName === 'INPUT') {
            if ((member as HTMLInputElement).checked !== checked) write(member, checked, true)
          }
          else if ((member.getAttribute('aria-checked') === 'true') !== checked) click(member)
        } else {
          const ids = new Set(selected.map(option => option!.id))
          for (const [id, member] of binding.options) {
            checkCancelled(signal)
            if (forbiddenControl(member, binding.field.label) || !visible(member)) throw new Error('unsafe_option')
            const shouldCheck = ids.has(id)
            const checked = member.tagName === 'INPUT' ? (member as HTMLInputElement).checked : member.getAttribute('aria-checked') === 'true'
            // 单选只点击目标，由浏览器或组件替换旧项；多选只更改差异项。
            if (checked !== shouldCheck && (shouldCheck || action.type === 'choose_checkbox')) click(member)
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
        const optionMatcher = this.adapter.optionMatcher
          ? (options: PageOption[], value: string) => this.adapter.optionMatcher!(options, value, binding!.field, action.source.path, action.selectionContext?.educationLevel)
          : localOption
        selectedLabels = await this.selectCustom(binding, action.value, signal, optionMatcher, action)
        if (selectedLabels.length === 1) expected = selectedLabels[0]
        if (!mappingEvidence && selectedLabels.length) {
          if (generic) {
            const selectedOptions = selectedLabels.map(label => ({ id: label, label, value: label }))
            recordEvidence(resolveGenericChoice(selectedOptions, joined(action.value), { path: action.source.path, level: action.selectionContext?.educationLevel, controlType: binding.field.controlType }))
          }
        }
        if (!mappingEvidence && selectedLabels.length) {
          const exact = normalizeOptionText(joined(action.value)) === normalizeOptionText(selectedLabels.join(' / '))
          const bucket = !exact && selectedLabels.length === 1 && isDropdownOptionControl(binding.field.controlType) ? matchRankingBucket(joined(action.value), selectedLabels) : undefined
          const fallbackOther = !exact && selectedLabels.length === 1 && isDropdownOptionControl(binding.field.controlType) && !!this.adapter.isFallbackOther?.(selectedLabels[0])
          recordEvidence(exact ? 'exact' : bucket?.tier === 'fallback_other' || fallbackOther ? 'fallback_other' : 'normalized')
        }
        checkCancelled(signal)
      } else throw new Error('unsupported_action')
      const matchesReadback = (current: FieldBinding, raw: string) => {
        // 带独立选中标记的控件不能用搜索词回读成功。显式支持自定义的输入除外。
        if (generic && selectedLabels.length) {
          const trigger = current.element
          if (trigger.matches('[aria-expanded="true"]') || trigger.querySelector('input[aria-expanded="true"]')) return false
          const marker = trigger.matches('[data-selected-label]') ? trigger : trigger.querySelector('[data-selected-label]')
          const selected = (marker?.getAttribute('data-selected-label') || marker?.getAttribute('label') || marker?.getAttribute('title') || marker?.textContent || '').trim()
          if (marker && (!selected || /^(请选择|please select)/i.test(selected)) && !this.customSearchActions.has(action.actionId) && !allowsCustomInput(writableSearchInput(trigger))) return false
        }
        if (this.capture.adapter.platform === 'generic' && (
          current.element.matches('[aria-invalid="true"]') || current.members.some(member => member.matches('[aria-invalid="true"]')) ||
          current.element.querySelector('input[aria-invalid="true"],textarea[aria-invalid="true"]') ||
          current.members.some(member => member.matches('input:invalid,textarea:invalid,select:invalid'))
        )) return false
        if (generic && selectedLabels.length && regionSource(action)) {
          const path = Array.isArray(action.value) ? action.value : regionSegments(action.value)
          return sameRegion(raw, path) || (selectedLabels.length > 1 && sameRegion(raw, selectedLabels))
        }
        if (generic && selectedLabels.length > 1 && current.element.matches('.el-cascader')) {
          return normalized(raw) === normalized(selectedLabels.join(' / '))
        }
        if (selectedLabels.length > 1) return selectedLabels.every(label => normalized(raw).includes(normalized(label)))
        if (current.field.controlType === 'textarea' && typeof action.value === 'string') return sameConfirmedLines(raw, action.value)
        return normalized(raw) === normalized(expected)
      }
      const verified = await waitFor(this.capture.root, () => {
        const current = this.capture.resolve(action.fieldId)
        if (!current) return false
        return matchesReadback(current, this.readValue(current))
      }, generic ? 1600 : 650, signal)
      checkCancelled(signal)
      if (!verified) throw new Error('readback_mismatch')
      if (binding.element.matches(binding.selectShellSelector || genericCaptureAdapter.selectShellSelector) || generic && selectedLabels.length) {
        await pause(this.capture.root, generic ? 280 : 180, signal)
        const settled = this.capture.resolve(action.fieldId)
        const stable = !!settled && matchesReadback(settled, this.readValue(settled))
        if (!stable) throw new Error('readback_mismatch')
        this.step(action, 'stable_readback')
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
            if (!binding.element.hasAttribute('readonly') && (binding.element as HTMLInputElement).value !== before) nativeWrite(binding.element as HTMLInputElement, before)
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
          restored = normalized(this.readValue(this.capture.resolve(action.fieldId) || binding)) === normalized(before)
        }
      } catch { restored = false }
      const reason = signal?.aborted ? 'operation_cancelled' : error instanceof Error && ['readback_mismatch', 'option_not_found', 'ambiguous_option', 'option_not_committed', 'confirm_disabled', 'confirm_unsafe', 'confirm_ambiguous', 'unsafe_option', 'popup_unavailable', 'popup_not_closed', 'date_out_of_range', 'date_precision_or_format', 'date_range_incomplete', 'unsupported_control', 'binding_changed', 'popup_option_not_found', 'gate_details_unavailable'].includes(error.message) ? error.message : 'write_failed'
      if (reason === 'popup_not_closed') this.residualPopup = true
      return result('failed', `${reason}:${restored ? 'restored' : 'rollback_unverified'}`)
    }
  }


  /** 通用只读日期外壳只走真实面板；支持 Ant Design 3/4 与 Element UI 的常见日期/月面板。 */
  private async pickGenericDate(binding: FieldBinding, value: string, signal?: AbortSignal): Promise<void> {
    const element = binding.element
    const view = ownerWindow(element)
    const tree = element.getRootNode() as Document | ShadowRoot
    const clean = (input: string | null | undefined) => (input || '').trim().toLowerCase().replace(/年|月|日/g, '').replace(/\s+/g, '').replace(/^0+(?=\d)/, '')
    const parts = /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$/.exec(value)
    if (!parts) throw new Error('date_precision_or_format')
    const [, year, month, day] = parts
    const fieldId = binding.field.fieldId
    const interactive = (node: Element) => popupOpen(node) && !(node as HTMLElement).className?.includes('-leave') && view.getComputedStyle(node).pointerEvents !== 'none'
    await this.healResidualPopups(signal)
    const before = new Set(Array.from(tree.querySelectorAll(this.adapter.popupSelector)).filter(popupOpen))
    const menu = () => {
      const owned = ownedPopup(element, before, this.adapter.popupSelector)
      if (owned && interactive(owned)) return owned
      const fresh = Array.from(tree.querySelectorAll<HTMLElement>(this.adapter.popupSelector)).filter(node => !before.has(node) && interactive(node))
      const outer = fresh.filter(node => !fresh.some(other => other !== node && other.contains(node)))
      return outer.length === 1 ? outer[0] : undefined
    }
    const click = (node: HTMLElement) => {
      checkCancelled(signal)
      node.scrollIntoView?.({ block: 'center' })
      node.dispatchEvent(new view.MouseEvent('mousedown', { bubbles: true, button: 0 }))
      node.dispatchEvent(new view.MouseEvent('mouseup', { bubbles: true, button: 0 }))
      node.click()
    }
    const input = element.matches('input') ? element as HTMLInputElement : element.querySelector<HTMLInputElement>('input')
    const open = async (): Promise<HTMLElement> => {
      if (menu()) return menu()!
      for (const target of [input, element].filter((node): node is HTMLElement => !!node)) {
        checkCancelled(signal)
        target.focus?.()
        target.click()
        const found = await waitFor(element, () => menu() || false, 800, signal)
        if (found) return found
      }
      throw new Error('popup_unavailable')
    }
    const popup = await open()
    const elPanel = () => popup.matches('.el-picker-panel') ? popup : popup.querySelector<HTMLElement>('.el-picker-panel') || popup
    if (popup.matches('.ant-picker-dropdown') || popup.querySelector('.ant-picker-panel,.ant-picker-dropdown,.ant-calendar')) {
      const ant = popup.matches('.ant-picker-dropdown') ? popup : popup.querySelector<HTMLElement>('.ant-picker-dropdown') || popup
      const cells = (selector: string) => Array.from(ant.querySelectorAll<HTMLElement>(selector)).filter(node => visible(node) && !node.matches('.ant-picker-cell-disabled,.ant-calendar-disabled-cell') && node.className.indexOf('-leave') < 0)
      if (!ant.querySelector('.ant-picker-year-panel,.ant-calendar-year-panel')) {
        const button = ant.querySelector<HTMLElement>('.ant-picker-year-btn,.ant-calendar-year-select')
        if (button) {
          click(button)
          await waitFor(element, () => !!ant.querySelector('.ant-picker-year-panel,.ant-calendar-year-panel'), 900, signal)
        }
      }
      if (ant.querySelector('.ant-picker-year-panel,.ant-calendar-year-panel')) {
        let picked = false
        for (let attempt = 0; attempt < 16 && !picked; attempt++) {
          checkCancelled(signal)
          const yearCells = cells('.ant-picker-year-panel .ant-picker-cell-in-view,.ant-calendar-year-panel-cell')
          const numbers = yearCells.map(cell => Number(clean(cell.getAttribute('title') || cell.textContent))).filter(Number.isFinite)
          if (!numbers.length) throw new Error('date_out_of_range')
          if (numbers.includes(Number(year))) {
            const target = yearCells.find(cell => Number(clean(cell.getAttribute('title') || cell.textContent)) === Number(year))
            if (!target) throw new Error('date_out_of_range')
            click(target)
            picked = true
            await waitFor(element, () => !ant.querySelector('.ant-picker-year-panel,.ant-calendar-year-panel'), 900, signal)
            break
          }
          const back = Number(year) < Math.min(...numbers)
          const nav = ant.querySelector<HTMLElement>(back ? '.ant-picker-header-super-prev-btn,.ant-calendar-year-panel-prev-decade-btn' : '.ant-picker-header-super-next-btn,.ant-calendar-year-panel-next-decade-btn')
          if (!nav || controlDisabled(nav)) throw new Error('date_out_of_range')
          click(nav)
          await pause(element, 80, signal)
        }
        if (!picked) throw new Error('date_out_of_range')
      }
      const antMonthPanel = () => ant.querySelector('.ant-picker-month-panel,.ant-calendar-month-panel')
      if (month) {
        if (day && !antMonthPanel()) {
          const monthButton = ant.querySelector<HTMLElement>('.ant-picker-month-btn,.ant-calendar-month-select')
          if (monthButton && monthNumber(clean(monthButton.textContent)) !== Number(month)) {
            click(monthButton)
            await waitFor(element, () => !!antMonthPanel(), 900, signal)
          }
        }
        if (antMonthPanel()) {
          const target = cells('.ant-picker-month-panel .ant-picker-cell-in-view,.ant-calendar-month-panel-cell').find(cell => {
            const title = clean(cell.getAttribute('title') || '')
            return title === `${year}-${month}` || monthNumber(clean(title || cell.textContent)) === Number(month)
          })
          if (!target) throw new Error('date_out_of_range')
          click(target)
          if (day) await waitFor(element, () => !!ant.querySelector('.ant-picker-date-panel,.ant-calendar-date'), 900, signal)
        }
      }
      if (day) {
        const target = cells('.ant-picker-date-panel .ant-picker-cell-in-view,.ant-calendar-date').find(cell => {
          const title = clean(cell.getAttribute('title') || '')
          if (title === `${year}-${month}-${day}`) return true
          if (title.includes('-')) return false
          return clean(cell.textContent) === String(Number(day)) && !cell.closest('.ant-calendar-last-month-cell,.ant-calendar-next-month-btn-next-month-cell,.ant-calendar-next-month-btn-prev-month-cell')
        })
        if (!target) throw new Error('date_out_of_range')
        click(target)
      }
    } else if (elPanel().classList.contains('el-picker-panel') || elPanel().querySelector('.el-year-table,.el-month-table,.el-date-table')) {
      const el = elPanel()
      const yearLabel = el.querySelector<HTMLElement>('.el-date-picker__header-label')
      if (!el.querySelector('.el-year-table') && yearLabel) {
        click(yearLabel)
        await waitFor(element, () => !!el.querySelector('.el-year-table'), 900, signal)
      }
      if (el.querySelector('.el-year-table')) {
        let picked = false
        for (let attempt = 0; attempt < 16 && !picked; attempt++) {
          const yearCells = Array.from(el.querySelectorAll<HTMLElement>('.el-year-table td.available')).filter(node => visible(node) && !node.classList.contains('disabled'))
          const numbers = yearCells.map(cell => Number(clean(cell.textContent))).filter(Number.isFinite)
          if (!numbers.length) throw new Error('date_out_of_range')
          if (numbers.includes(Number(year))) {
            const target = yearCells.find(cell => Number(clean(cell.textContent)) === Number(year))
            if (!target) throw new Error('date_out_of_range')
            click(target.querySelector<HTMLElement>('a') || target)
            picked = true
            await waitFor(element, () => !el.querySelector('.el-year-table'), 900, signal)
            break
          }
          const range = clean(el.querySelector('.el-date-picker__header-label')?.textContent).match(/(\d{4})\D+(\d{4})/)
          const back = !range || Number(year) < Number(range[1])
          const nav = el.querySelector<HTMLElement>(back ? '.el-date-picker__prev-btn' : '.el-date-picker__next-btn')
          if (!nav) throw new Error('date_out_of_range')
          click(nav)
          await pause(element, 100, signal)
        }
        if (!picked) throw new Error('date_out_of_range')
      }
      if (month) {
        const monthCells = () => Array.from(el.querySelectorAll<HTMLElement>('.el-month-table td')).filter(node => visible(node) && !node.classList.contains('disabled'))
        await waitFor(element, () => !!monthCells().length, 900, signal)
        const target = monthCells().find(cell => monthNumber(clean(cell.textContent)) === Number(month) || monthNumber(clean(cell.getAttribute('title') || '')) === Number(month))
        if (!target) throw new Error('date_out_of_range')
        click(target.querySelector<HTMLElement>('a') || target)
        if (day) await waitFor(element, () => Array.from(el.querySelectorAll<HTMLElement>('.el-date-table td.available')).some(node => visible(node)), 900, signal)
      }
      if (day) {
        const target = Array.from(el.querySelectorAll<HTMLElement>('.el-date-table td.available'))
          .filter(node => visible(node) && !node.classList.contains('prev-month') && !node.classList.contains('next-month'))
          .find(cell => clean(cell.textContent) === String(Number(day)))
        if (!target) throw new Error('date_out_of_range')
        click(target.querySelector<HTMLElement>('span') || target)
      }
    } else throw new Error('unsupported_control')
    const current = menu()
    if (current) {
      const confirm = pickerConfirmation(current)
      if (confirm && typeof confirm !== 'string') click(confirm)
      if (!await waitFor(element, () => !menu() || false, 900, signal)) {
        element.ownerDocument.dispatchEvent(new view.KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }))
        if (!await waitFor(element, () => !menu() || false, 600, signal)) throw new Error('popup_not_closed')
      }
    }
    if (!await waitFor(element, () => {
      const resolved = this.capture.resolve(fieldId)
      return !!resolved && normalized(readBinding(resolved)) === normalized(value)
    }, 1200, signal)) throw new Error('readback_mismatch')
  }


  private async writeDateRange(binding: FieldBinding, start: string, end: string, signal?: AbortSignal): Promise<void> {
    checkCancelled(signal)
    const ongoing = /^至今$|^present$/i.test(end)
    // 取消“至今”时，结束年月可能刚被重新挂载。不能向折叠态的占位节点写值。
    if (binding.ongoing?.checked && !ongoing) {
      monthParts(end)
      if (controlDisabled(binding.ongoing)) throw new Error('unsupported_control')
      binding.ongoing.click()
      const expanded = await waitFor(this.capture.root, () => {
        this.capture.capture()
        const fresh = this.capture.fields.get(binding.field.fieldId)
        return fresh?.ongoing && !fresh.ongoing.checked && fresh.members.length === 4 ? fresh : false
      }, 1200, signal)
      if (!expanded) throw new Error('date_range_incomplete')
      binding = expanded
    }
    const native = binding.members.length === 2 && binding.members.every(member => member.tagName === 'INPUT'
      && !member.hasAttribute('readonly') && !member.hasAttribute('disabled') && !forbiddenControl(member))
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
  private async selectCascaderSuggestion(binding: FieldBinding, search: HTMLInputElement, parts: string[], beforePopups: Set<Element>, signal?: AbortSignal, action?: FillAction): Promise<string> {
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
      const generic = this.capture.adapter.platform === 'generic'
      const expanded = element.matches('[aria-expanded="true"]') || !!element.querySelector('[aria-expanded="true"]')
      const cascader = open.filter(node => isCascaderPopup(node) && (!generic || !beforePopups.has(node) || expanded))
      if (cascader.length === 1) return cascader[0]
      // 邻近的普通下拉即使是唯一可见菜单，也不能替代本次应打开的级联弹层。
      if (generic) return undefined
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
    const generic = this.capture.adapter.platform === 'generic'
    const address = generic && (binding.field.controlType === 'cascade' || /\.(?:location|schoolLocation|nativePlace|currentLocation)$/.test(action?.source.path || ''))
    let previous = ''
    let since = 0
    const choices = await waitFor(document, () => {
      const all = this.capture.popupOptions(binding, popup).filter(option => {
        const node = binding.options.get(option.id)
        return !!node && node.isConnected && visible(node) && node.matches('.el-cascader__suggestion-item,[role="option"]')
      })
      if (generic) {
        this.step(action, 'cascade_search', all.length)
        const current = JSON.stringify(all.map(option => [option.label, option.value]))
        if (previous !== current) { previous = current; since = Date.now() }
        if (popup.matches('[aria-busy="true"]') || Date.now() - since < 160 || !cascaderSuggestion(all, parts, address)) return false
      }
      return all.length ? all : false
    }, generic ? 3200 : 1500, signal)
    if (!choices && generic && previous && previous !== '[]') throw new Error('option_not_found')
    if (!choices) throw new Error('popup_option_not_found')
    const choice = cascaderSuggestion(choices, parts, address)
    if (!choice) throw new Error('option_not_found')
    if (this.capture.adapter.platform === 'generic') {
      await this.commitChoice(binding, popup, beforePopups, choice, action, signal)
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
    const yearCell = binding.field.evidence?.controlSignals.includes('calendar_year') && option?.matches('.el-year-table td.available:not(.disabled) a.cell:not([href])')
    if (!option || !option.isConnected || !visible(option) || (!yearCell && option.getAttribute('role') !== 'option' && !option.matches(this.adapter.optionSelector)) ||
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

  /** 先锁定候选所属的弹层，再点击。只允许单次确认，不能把 Escape 或外部点击当作提交。 */
  private async commitChoice(binding: FieldBinding, popup: Element, before: Set<Element>, choice: PageOption, action?: FillAction, signal?: AbortSignal) {
    const layer = pickerLayer(popup, binding.element, before, this.adapter.popupSelector)
    if (layer.contains(binding.element) || !popup.contains(binding.options.get(choice.id)!)) throw new Error('unsafe_option')
    const canConfirm = layer.matches(this.adapter.popupSelector) && !before.has(layer)
    this.clickOption(binding, choice, signal)
    this.step(action, 'option_clicked')
    let clicked = false
    let disabled = false
    let closedAt = 0
    const committed = await waitFor(binding.element, () => {
      if (!popupOpen(layer) && !popupOpen(popup)) {
        closedAt ||= Date.now()
        return Date.now() - closedAt >= 100
      }
      closedAt = 0
      if (clicked || !popupOpen(layer) || layer.matches('[aria-busy="true"]')) return false
      const confirm = pickerConfirmation(layer)
      if (confirm === 'ambiguous' || confirm === 'unsafe') {
        this.step(action, `confirm_${confirm}`)
        throw new Error(`confirm_${confirm}`)
      }
      if (confirm === 'disabled') {
        disabled = true
        this.step(action, 'waiting_for_confirm')
      } else if (confirm) {
        if (!canConfirm) throw new Error('confirm_unsafe')
        if (!binding.element.isConnected || !layer.contains(confirm)) throw new Error('binding_changed')
        checkCancelled(signal)
        clicked = true
        this.step(action, 'confirm_clicked')
        confirm.click()
      }
      return false
    }, 2400, signal)
    if (!committed) {
      this.step(action, 'commit_timeout')
      throw new Error(clicked ? 'option_not_committed' : disabled ? 'confirm_disabled' : 'popup_not_closed')
    }
    this.step(action, clicked ? 'confirmed_closed' : 'auto_closed')
  }

  /** 可搜索和只读下拉共享候选稳定性判断。明确的 ARIA 归属永远优先于位置。 */
  private async searchOption(binding: FieldBinding, input: HTMLInputElement | undefined, target: string, before: Set<Element>, signal?: AbortSignal, action?: FillAction): Promise<string> {
    const { element } = binding
    const originalValue = input?.value || ''
    const menu = () => {
      const ids = input?.getAttribute('aria-controls') || input?.getAttribute('aria-owns') || element.getAttribute('aria-controls') || element.getAttribute('aria-owns')
      if (!ids) {
        const owned = ownedPopup(element, before, this.adapter.popupSelector)
        if (owned || element.getAttribute('aria-haspopup') !== 'dialog') return owned
        const root = element.getRootNode() as Document | ShadowRoot
        const dialogs = Array.from(root.querySelectorAll('dialog[open],[role="dialog"]')).filter(node => !before.has(node) && popupOpen(node) && node.querySelector(`${this.adapter.optionSelector},[role="searchbox"],input[type="search"]`))
        return dialogs.length === 1 ? dialogs[0] : undefined
      }
      const root = element.getRootNode() as Document | ShadowRoot
      const open = ids.trim().split(/\s+/).map(id => root.getElementById(id)).filter((node): node is HTMLElement => !!node && popupOpen(node))
      return open.length === 1 ? open[0] : undefined
    }
    let signature = ''
    let stableSince = 0
    let lastMenu: Element | undefined
    let lastOptionCount = 0
    let ambiguous = false
    const year = yearOnlyField(binding.field, action?.source.path)
    const byKind = pendingEducationKind(binding.field) && /^education\[\]\.(level|studyMode)$/.test(action?.source.path || '')
    const observe = () => {
      if (input && !input.isConnected || !element.isConnected) throw new Error('binding_changed')
      const popup = menu()
      if (!popup || popup.closest('[aria-busy="true"]') || popup.querySelector('[aria-busy="true"]')) {
        stableSince = 0
        return false
      }
      const options = this.capture.popupOptions(binding, popup)
      lastOptionCount = options.length
      this.step(action, 'options_observed', options.length)
      const next = JSON.stringify(options.map(option => [option.label, option.value]))
      if (next !== signature || lastMenu !== popup || !stableSince) {
        stableSince = Date.now()
        signature = next
        lastMenu = popup
      }
      let path = action?.source.path
      let wanted = target
      if (byKind && action) {
        const kind = educationKind(options)
        ambiguous = kind === 'ambiguous'
        if (!kind || kind === 'ambiguous') return false
        if (kind === 'education[].level') wanted = action.selectionContext?.educationLevel || (path === kind ? target : '')
        else if (kind !== path) return false
        path = kind
      }
      const match = resolveGenericChoice(options, wanted, { path: path || '', level: action?.selectionContext?.educationLevel, controlType: binding.field.controlType })
      ambiguous = match.strategy === 'ambiguous'
      if (!match.option || Date.now() - stableSince < 160) return false
      if (byKind && path) this.step(action, path === 'education[].level' ? 'education_level_options' : 'study_mode_options')
      this.step(action, match.strategy)
      return { popup, choice: match.option }
    }
    if (input && (!visible(input) || forbiddenControl(input, binding.field.label)) || !target.trim()) throw new Error('unsafe_option')
    if (!menu()) {
      if (year && element.matches('.el-date-editor,.ant-picker')) element.querySelector<HTMLInputElement>('input')?.focus()
      if (!menu()) element.click()
    }
    this.step(action, 'open_picker')
    checkCancelled(signal)
    let match = await waitFor(element, observe, 400, signal)
    if (!match && year && lastMenu && !before.has(lastMenu) && /^\d{4}$/.test(target)) {
      // 年面板每次只显示一组年份，只点当前面板已知的翻页箭头并验证年代确实发生变化。
      const panel = lastMenu
      const years = () => Array.from(panel.querySelectorAll('.el-year-table td.available a.cell,.ant-picker-year-panel .ant-picker-cell-in-view'))
        .filter(visible).map(cell => cell.textContent?.trim() || '').filter(text => /^\d{4}年?$/.test(text)).map(text => parseInt(text, 10))
      for (let turn = 0; turn < 12 && panel === menu(); turn++) {
        const shown = years()
        if (!shown.length || shown.includes(+target)) break
        const back = +target < Math.min(...shown)
        const arrows = Array.from(panel.querySelectorAll<HTMLElement>(back ?
          '.el-date-picker__prev-btn.el-icon-d-arrow-left,.ant-picker-header-super-prev-btn' :
          '.el-date-picker__next-btn.el-icon-d-arrow-right,.ant-picker-header-super-next-btn')).filter(visible)
        const arrow = arrows[0]
        if (arrows.length !== 1 || controlDisabled(arrow) || arrow.matches('[form],[formaction],[type="submit"],a,[type="reset"]') ||
          arrow.closest('form') && arrow.matches('button:not([type="button"])') || dangerousButton.test(arrow.textContent || '')) break
        checkCancelled(signal)
        arrow.click()
        this.step(action, back ? 'previous_decade' : 'next_decade')
        if (!await waitFor(element, () => {
          const next = years()
          return panel === menu() && next.length === shown.length && (back ? next[0] < shown[0] : next[0] > shown[0])
        }, 800, signal)) throw new Error('option_not_found')
      }
      match = await waitFor(element, observe, 500, signal)
    }
    // 学校和专业选择器有时把检索框放在新开的弹层，而触发器本身是只读输入框。
    let search = input
    if (!match && !input && lastMenu && !before.has(lastMenu) && lastMenu.matches(this.adapter.popupSelector)) {
      const searches = Array.from(lastMenu.querySelectorAll<HTMLInputElement>('input[type="search"],input[role="searchbox"]'))
        .filter(node => visible(node) && !node.readOnly && !controlDisabled(node) && !forbiddenControl(node) && !node.value)
      if (searches.length === 1 && !lastMenu.querySelector('form,textarea,select,input[type="password"],input[type="file"]')) search = searches[0]
    }
    if (!match && search && !ambiguous && !(year && lastMenu?.querySelector('.el-year-table,.ant-picker-year-panel')) && !(byKind && lastMenu)) {
      this.step(action, search === input ? 'search' : 'search_in_popup')
      stableSince = 0
      nativeWrite(search, target, false, false)
      match = await waitFor(element, observe, 3200, signal)
    } else if (!match && (!input || byKind || year)) {
      match = await waitFor(element, observe, 2600, signal)
    }
    // 保留已接入的受限候选 ID 决策。请求期间若选项重排，旧 ID 必须作废。
    if (!match && !year && !search && !ambiguous && this.popupDecision && lastMenu && lastMenu === menu() && !binding.field.sensitive &&
        !strictGenericChoice(action?.source.path) && stableSince && Date.now() - stableSince >= 160) {
      const options = this.capture.popupOptions(binding, lastMenu)
      if (options.length && new Set(options.map(item => normalized(item.label))).size === options.length) {
        this.step(action, 'candidate_decision')
        const decision = await this.popupDecision(binding.field.fieldId, target, options).catch(() => null)
        checkCancelled(signal)
        const current = menu()
        if (!current || current !== lastMenu || !element.isConnected || current.closest('[aria-busy="true"]')) throw new Error('binding_changed')
        const refreshed = this.capture.popupOptions(binding, current)
        if (JSON.stringify(options) !== JSON.stringify(refreshed)) throw new Error('binding_changed')
        const choice = refreshed.find(item => item.id === decision?.optionId)
        if (choice) match = { popup: current, choice }
      }
    }
    if (match) {
      await this.commitChoice(binding, match.popup, before, match.choice, action, signal)
      if (menu()) throw new Error('option_not_committed')
      input?.blur()
      return match.choice.label
    }
    if (ambiguous || byKind || year) throw new Error(ambiguous ? 'ambiguous_option' : lastMenu ? 'option_not_found' : 'popup_unavailable')
    const canCustom = allowsCustomInput(input) || (!!lastMenu && lastOptionCount === 0)
    if (canCustom && input && input.isConnected && !input.disabled && !input.readOnly && !forbiddenControl(input, binding.field.label)) {
      const actionId = action?.actionId || `custom:${binding.field.fieldId}`
      this.step(action, 'explicit_custom_input')
      nativeWrite(input, target, false, true)
      await pause(element, 180, signal)
      const open = menu()
      if (open && popupOpen(open)) {
        try { await this.closeMenu(binding, open, signal) }
        catch {
          this.residualPopup = true
          try { nativeWrite(input, originalValue, false, true) } catch { /* best-effort restore */ }
          throw new Error('popup_not_closed')
        }
      }
      await pause(element, 120, signal)
      const first = this.capture.resolve(binding.field.fieldId) || binding
      const firstValue = readBinding(first).trim()
      const firstMarker = first.element.matches(first.selectShellSelector || genericCaptureAdapter.selectShellSelector)
        ? first.element.querySelector<HTMLElement>(first.selectedValueSelector || genericCaptureAdapter.selectedValueSelector)
        : null
      const markerUnfilled = !!firstMarker && !firstMarker.matches('input,textarea,select') &&
        !(firstMarker.getAttribute('data-selected-label') || firstMarker.getAttribute('label') || firstMarker.getAttribute('title') || firstMarker.textContent || '').trim()
      await pause(element, 100, signal)
      const second = this.capture.resolve(binding.field.fieldId) || binding
      const secondValue = readBinding(second).trim()
      if (firstValue && secondValue && firstValue === target.trim() && secondValue === target.trim() && !markerUnfilled) {
        this.customSearchActions.add(actionId)
        return target
      }
      try { if (input.isConnected && !input.disabled && !input.readOnly) nativeWrite(input, originalValue, false, true) } catch { /* best-effort restore */ }
      throw new Error(lastMenu ? 'option_not_found' : 'popup_unavailable')
    }
    throw new Error(ambiguous ? 'ambiguous_option' : lastMenu ? 'option_not_found' : 'popup_unavailable')
  }

  /** 同时支持多列级联、原地替换列表、带全路径的检索列表。每一级等到新列表稳定后才点击。 */
  private async selectRegion(binding: FieldBinding, parts: string[], before: Set<Element>, signal?: AbortSignal, action?: FillAction) {
    const { element } = binding
    const input = writableSearchInput(element)
    const tree = element.getRootNode() as Document | ShadowRoot
    const menu = () => {
      const id = element.getAttribute('aria-controls') || input?.getAttribute('aria-controls')
      if (id) {
        const declared = tree.getElementById(id)
        if (!declared || !popupOpen(declared)) return undefined
        const outer = declared.closest('.ant-cascader-dropdown,.ant-select-dropdown,.el-cascader__dropdown')
        return outer && popupOpen(outer) ? outer : declared
      }
      return ownedPopup(element, before, this.adapter.popupSelector)
    }
    if (!menu()) element.click()
    this.step(action, 'open_region')
    const selected: string[] = []
    let previous: Element | undefined
    let previousSignature = ''
    for (let index = 0; index < parts.length; index++) {
      let stableSince = 0
      let last: Element | undefined
      let signature = ''
      let duplicate = false
      let searched = false
      const started = Date.now()
      const pick = await waitFor(element, () => {
        if (!element.isConnected) throw new Error('binding_changed')
        const popup = menu()
        if (!popup || popup.contains(element) || popup.closest('[aria-busy="true"]') || popup.querySelector('[aria-busy="true"]')) {
          stableSince = 0
          return false
        }
        const columns = Array.from(popup.querySelectorAll('.el-cascader-menu,.ant-cascader-menu,[role="listbox"]'))
          .filter(column => visible(column) && !column.parentElement?.closest('.el-cascader-menu,.ant-cascader-menu'))
        const column = columns.length > 1 ? columns[index] : columns[0] || popup
        if (!column) return false
        const options = this.capture.popupOptions(binding, column)
        const next = JSON.stringify(options.map(option => [option.label, option.value]))
        if (previous === column && previousSignature === next) return false
        if (column !== last || next !== signature || !stableSince) {
          last = column
          signature = next
          stableSince = Date.now()
          this.step(action, `region_column_${index + 1}`, options.length)
        }
        const result = addressChoice(options, parts, index)
        duplicate = result.ambiguous
        if (!result.choice && !duplicate && !searched && index === 0 && Date.now() - started >= 500 &&
          input && input.isConnected && visible(input) && !forbiddenControl(input) && !columns.length && !isCascaderPopup(popup)) {
          checkCancelled(signal)
          searched = true
          this.step(action, 'region_search')
          nativeWrite(input, parts[parts.length - 1], false, false)
          stableSince = 0
        }
        if (!result.choice || Date.now() - stableSince < 160) return false
        return { popup, column, choice: result.choice, end: result.end }
      }, 3200, signal)
      if (!pick) throw new Error(duplicate ? 'ambiguous_option' : last ? 'option_not_found' : 'popup_unavailable')
      previous = pick.column
      previousSignature = signature
      selected.push(pick.choice.label)
      if (pick.end === parts.length - 1) {
        await this.commitChoice(binding, pick.popup, before, pick.choice, action, signal)
        if (menu()) throw new Error('option_not_committed')
        return selected
      }
      this.clickOption(binding, pick.choice, signal)
    }
    throw new Error('option_not_found')
  }

  private async selectCustom(binding: FieldBinding, value: string | string[], signal?: AbortSignal, candidate: CandidateMatcher = localOption, action?: FillAction): Promise<string[]> {
    checkCancelled(signal)
    const element = binding.element
    if (dangerousButton.test(binding.field.label) || forbiddenControl(element, binding.field.label)) throw new Error('unsafe_option')
    const document = element.ownerDocument
    const tree = element.getRootNode() as Document | ShadowRoot
    // 上一个字段残留的弹层会被几何兜底误认成本字段弹层，先收掉再记录基线。
    const generic = this.capture.adapter.platform === 'generic'
    if (!generic || this.residualPopup) await this.healResidualPopups(signal)
    checkCancelled(signal)
    const beforeDialogs = new Set(Array.from(tree.querySelectorAll('dialog[open],[role="dialog"]')).filter(visible))
    const beforePopups = new Set(Array.from(tree.querySelectorAll(this.adapter.popupSelector)).filter(popupOpen))
    const address = generic && regionSource(action)
    const parts = Array.isArray(value) ? value : address ? regionSegments(value) : binding.field.controlType === 'cascade' ? value.split(/\s*[/／]\s*/) : [value]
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
      const search = cascaderSearchInput(element, generic)
      const searchParts = search ? (Array.isArray(value) ? value : pathSegments(String(value))).map(part => part.trim()).filter(Boolean) : []
      if (search && searchParts.length) {
        selectedLabels.push(await this.selectCascaderSuggestion(binding, search, searchParts, beforePopups, signal, action))
        return selectedLabels
      }
      if (address && parts.length) return await this.selectRegion(binding, parts, beforePopups, signal, action)
      if (generic && ['search_select', 'popup'].includes(binding.field.controlType) && parts.length === 1 && candidate === localOption &&
        (element.matches(binding.selectShellSelector || genericCaptureAdapter.selectShellSelector) || element.tagName === 'INPUT')) {
        const input = writableSearchInput(element)
        return [await this.searchOption(binding, input, parts[0], beforePopups, signal, action)]
      }
      if (element.tagName === 'INPUT' && !generic) {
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
          nativeWrite(search, this.adapter.normalizeSearchValue?.(binding, parts[0]) ?? parts[0])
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
          const input = !generic && binding.field.controlType === 'search_select' && parts.length === 1 ? writableSearchInput(element) : undefined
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
      if (generic && popup && element.matches('.el-cascader') && isCascaderPopup(popup)) {
        // 普通级联保留已走过的列。只看下一列，避免“北京市 / 北京市”重复点第一列。
        for (const [index, part] of parts.entries()) {
          let duplicate = false
          const pick = await waitFor(document, () => {
            if (!popupOpen(popup!) || popup!.matches('[aria-busy="true"]')) return false
            const columns = Array.from(popup!.querySelectorAll('.el-cascader-menu')).filter(visible)
            const column = columns[index]
            if (!column || columns.length !== index + 1) return false
            const options = this.capture.popupOptions(binding, column)
            this.step(action, `cascade_column_${index + 1}`, options.length)
            const exact = options.filter(option => localOption([option], part))
            const matches = exact.length ? exact : options.filter(option => {
              if (index === 1 && option.label === '市辖区' && /^(?:北京|上海|天津|重庆)市?$/.test(parts[0])) return regionName(part) === regionName(parts[0])
              return option.label.replace(/[省市]$/, '') === part.replace(/[省市]$/, '')
            })
            duplicate = matches.length > 1
            return matches.length === 1 ? matches[0] : false
          }, 2000, signal)
          if (!pick) throw new Error(duplicate ? 'ambiguous_option' : 'option_not_found')
          if (index + 1 === parts.length) await this.commitChoice(binding, popup, beforePopups, pick, action, signal)
          else this.clickOption(binding, pick, signal)
          selectedLabels.push(pick.label)
        }
        return selectedLabels
      }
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
        let choice = choices?.length ? (candidate === localOption ? localOption(choices, part, binding.field.controlType) : matcher(choices, part)) : undefined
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
        if (!generic && !choice && binding.field.controlType === 'search_select' && parts.length === 1) {
          const input = writableSearchInput(element)
          if (input) {
            customWrite = { input, original: input.value, value: part }
            nativeWrite(input, part, false, true)
            await pause(element, 220, signal)
            break
          }
        }
        if (!choice) throw new Error(choices?.length ? 'option_not_found' : 'popup_option_not_found')
        if (generic && popup && selectedLabels.length === parts.length - 1) {
          this.step(action, 'last_choice', choices?.length)
          await this.commitChoice(binding, popup, beforePopups, choice, action, signal)
        } else this.clickOption(binding, choice, signal)
        selectedLabels.push(choice.label)
        checkCancelled(signal)
        await pause(element, generic ? 180 : 60, signal)
        checkCancelled(signal)
      }
      const confirm = !generic && popup ? Array.from(popup.querySelectorAll<HTMLButtonElement>('button')).find(button => visible(button) && !button.disabled && button.textContent?.trim() === '确认') : undefined
      if (confirm) {
        checkCancelled(signal)
        confirm.click()
        checkCancelled(signal)
        if (!await waitFor(element, () => !popupOpen(popup!) || false, 1200, signal)) throw new Error('popup_not_closed')
      } else if (popup) await this.closeMenu(binding, popup, signal)
      if (customWrite) await verifyCustomValue(customWrite)
    } finally {
      if (!generic) popup ||= Array.from(tree.querySelectorAll('dialog[open],[role="dialog"]')).find(item => visible(item) && !beforeDialogs.has(item))
      if (!generic && popup?.tagName === 'DIALOG' && popup.hasAttribute('open')) (popup as HTMLDialogElement).close()
      else if (!signal?.aborted) {
        popup ||= ownedPopup(binding.element, beforePopups, this.adapter.popupSelector)
        if (popup && popupOpen(popup) && (!generic || !beforePopups.has(popup))) {
          try { await this.closeMenu(binding, popup, signal) }
          catch (error) { this.residualPopup = true; if (!generic) throw error }
        }
        if (Array.from(tree.querySelectorAll(this.adapter.popupSelector)).some(layer => !beforePopups.has(layer) && popupOpen(layer))) {
          this.residualPopup = true
          if (!generic) throw new Error('popup_not_closed')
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
