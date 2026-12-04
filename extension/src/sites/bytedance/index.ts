/** 字节校招简历：按 Formily 模块和数组卡采集，只填写白名单原生文本。 */
import type { FieldSnapshot, FillAction, FillPlan, PageSnapshot, RepeatableKey } from '@recruitment/contracts'
import { resolveProfileFact } from '@recruitment/profile'
import { ownerWindow, visible, type ScanRoot } from '../../dom'
import { forbiddenControl } from '../../safety'
import type { SiteAdapter } from '../site-adapter'

const url = 'https://jobs.bytedance.com/campus/resume/edit'
const platform = 'bytedance'
const formSelector = '.resumeEditForm-wrapper .ud-formily-layout > form'
const moduleSelector = ':scope > [class*="applyFormModuleWrapper__"]'
const cardSelector = '[class*="apply-form-array-card__"]'
const rowSelector = '.ud-formily-item[data-form-field-id]'
const fieldAttr = 'data-form-field-id'
const labelAttr = 'data-form-field-i18n-name'
const occupied = 'bytedance:existing_value'
const occupiedCard = 'bytedance:existing_record'
const safeBinding = 'bytedance:exact_native_binding'
const inert = '[inert],[aria-disabled="true"],[aria-readonly="true"]'
const compound = '.ud__select,.ud__input-group,.throne-biz-date-range-picker-wrapper,[role],[aria-haspopup],[aria-expanded]'

type Section = { key: string; label: string; group: RepeatableKey | 'basic' | 'selfEvaluation' | null; cards?: true }
const sections: Section[] = [
  { key: 'resume', label: '简历', group: null }, { key: 'basic', label: '基本信息', group: 'basic' },
  { key: 'education', label: '教育经历', group: 'education', cards: true }, { key: 'internships', label: '实习经历', group: 'internships', cards: true },
  { key: 'work', label: '工作经历', group: 'work', cards: true }, { key: 'projects', label: '项目经历', group: 'projects', cards: true },
  { key: 'portfolio', label: '作品', group: 'portfolio', cards: true }, { key: 'competition', label: '竞赛', group: null, cards: true },
  { key: 'certificates', label: '证书', group: 'certificates', cards: true }, { key: 'languages', label: '语言能力', group: 'languages', cards: true },
  { key: 'evaluation', label: '自我评价', group: 'selfEvaluation', cards: true }, { key: 'social', label: '社交账号', group: null },
]

type Item = { key: string; id: string | RegExp; label: string; type: FieldSnapshot['controlType']; path?: string }
const customId = /^\d{19}$/
const items: Record<string, Item[]> = {
  resume: [{ key: 'attachment_resume', id: 'attachment_resume', label: '简历附件', type: 'file' }],
  basic: [
    { key: 'name', id: 'name', label: '姓名', type: 'text', path: 'basic.fullName' },
    { key: 'mobile', id: 'mobile', label: '手机号码', type: 'popup' },
    { key: 'email', id: 'email', label: '邮箱', type: 'text', path: 'basic.email' },
    { key: 'identification', id: 'identification', label: '个人证件', type: 'popup' },
    { key: 'preferred_city_list', id: 'preferred_city_list', label: '期望工作地点', type: 'search_select' },
  ],
  education: [
    { key: 'start_end_time', id: 'start_end_time', label: '起止时间', type: 'date_range' },
    { key: 'education_type', id: 'education_type', label: '学历类型', type: 'select' },
    { key: 'school', id: 'school', label: '学校名称', type: 'search_select' },
    { key: 'degree', id: 'degree', label: '学历', type: 'select' },
    { key: 'college', id: customId, label: '学院', type: 'text', path: 'education[].college' },
    { key: 'field_of_study', id: 'field_of_study', label: '专业', type: 'text', path: 'education[].major' },
    { key: 'lab', id: customId, label: '实验室', type: 'text' },
    { key: 'domain', id: customId, label: '领域方向', type: 'text' },
    { key: 'tutor', id: customId, label: '导师', type: 'text', path: 'education[].tutorName' },
  ],
  internships: [
    { key: 'company', id: 'company', label: '公司名称', type: 'text', path: 'internships[].organization' },
    { key: 'title', id: 'title', label: '职位名称', type: 'text', path: 'internships[].role' },
    { key: 'start_end_time', id: 'start_end_time', label: '起止时间', type: 'date_range' },
    { key: 'desc', id: 'desc', label: '描述', type: 'textarea', path: 'internships[].description' },
  ],
  projects: [
    { key: 'name', id: 'name', label: '项目名称', type: 'text', path: 'projects[].name' },
    { key: 'role', id: 'role', label: '项目角色', type: 'text', path: 'projects[].role' },
    { key: 'start_end_time', id: 'start_end_time', label: '起止时间', type: 'date_range' },
    { key: 'link', id: 'link', label: '项目链接', type: 'text', path: 'projects[].url' },
    { key: 'desc', id: 'desc', label: '描述', type: 'textarea', path: 'projects[].description' },
  ],
  competition: [{ key: 'name', id: 'name', label: '竞赛名称', type: 'search_select' }, { key: 'desc', id: 'desc', label: '描述', type: 'textarea' }],
  languages: [{ key: 'language', id: 'language', label: '语言', type: 'select' }, { key: 'proficiency', id: 'proficiency', label: '精通程度', type: 'select' }],
  evaluation: [{ key: 'evaluation', id: customId, label: '自我评价', type: 'textarea', path: 'selfEvaluation' }],
}

type TextControl = HTMLInputElement | HTMLTextAreaElement
type Binding = { field: FieldSnapshot; node?: TextControl; path?: string; card?: Element; row?: Element }
type Inventory = { sections: PageSnapshot['sections']; repeatableGroups: PageSnapshot['repeatableGroups']; bindings: Binding[] }

// 卡片节点没有业务 ID。用页面内令牌拒绝重排或替换后的旧动作，令牌不来自资料值。
const identities = new WeakMap<Element, number>()
const written = new WeakMap<Element, string>()
const trustedEdits = new WeakMap<Element, Set<string>>()
const trackedForms = new WeakSet<Element>()
let nextIdentity = 0
function identity(element: Element): number {
  const existing = identities.get(element)
  if (existing !== undefined) return existing
  identities.set(element, ++nextIdentity)
  return nextIdentity
}

function moduleLabel(module: Element): string | undefined {
  return module.querySelector(':scope > .applyFormModuleWrapper-left > .applyFormModuleWrapper-title')?.textContent?.trim()
}

function resumeForm(root: ScanRoot): Element | undefined {
  const doc = root.nodeType === 9 ? root as Document : root.ownerDocument
  if (!doc?.URL || !doc.defaultView || doc.defaultView !== doc.defaultView.top) return
  const location = new URL(doc.URL)
  if (`${location.origin}${location.pathname}` !== url) return
  const forms = [...root.querySelectorAll(formSelector)]
  if (root.nodeType === 1 && (root as HTMLElement).matches(formSelector)) forms.push(root as HTMLElement)
  if (forms.length !== 1 || !visible(forms[0]) || forms[0].closest(inert)) return
  const modules = [...forms[0].querySelectorAll(moduleSelector)]
  return ['基本信息', '教育经历'].every(label => modules.filter(module => moduleLabel(module) === label
    && module.querySelector(':scope > .applyFormModuleWrapper-right')).length === 1)
    && modules.some(module => moduleLabel(module) === '基本信息' && module.querySelector(`${rowSelector}[data-form-field-id="name"]`)) ? forms[0] : undefined
}

function renderLabel(row: Element): string {
  const label = row.querySelector(':scope > .ud-formily-item-label .ud-formily-item-label-content')
  return (label?.textContent || '').replace(/^\s*\*\s*|[\s*：:]+$/g, '').trim()
}

function classify(row: Element, item: Item | undefined): FieldSnapshot['controlType'] {
  if (row.querySelector('input[type="file"]')) return 'file'
  if (row.querySelector('.throne-biz-date-range-picker-wrapper')) return 'date_range'
  if (row.querySelector('.ud__input-group')) return 'popup'
  if (row.querySelector('.ud__select,[role="combobox"],select')) return item?.type === 'search_select' ? 'search_select' : 'select'
  if (row.querySelector('input[type="checkbox"]')) return 'checkbox'
  if (row.querySelector('input[type="radio"]')) return 'radio'
  if (row.querySelector('textarea')) return 'textarea'
  if (row.querySelector('input[type="text"],input:not([type])')) return 'text'
  return 'readonly'
}

function textNode(row: Element, item: Item, id: string): TextControl | undefined {
  const nodes = [...row.querySelectorAll<TextControl>('input:not([type="hidden"]),textarea,select,[contenteditable],[role="combobox"]')]
  if (nodes.length !== 1 || row.closest(inert)) return
  const [node] = nodes
  if (node.closest(rowSelector) !== row || row.contains(node.closest(compound)) || node.closest(inert) || !visible(node)
    || !node.getClientRects().length || node.matches(':disabled,[readonly]') || forbiddenControl(node, item.label)) return
  if (node.getAttribute(fieldAttr) !== id || node.getAttribute(labelAttr) !== item.label) return
  if (item.type === 'text' && node.matches('.ud-formily-item-control-content-component > .ud__input input.ud__native-input')
    && (node as HTMLInputElement).type === 'text') return node
  if (item.type === 'textarea' && node.matches('.ud-formily-item-control-content-component > .ud__textarea textarea')) return node
}

function cardHasContent(card: Element, ignoreOurWrites = false): boolean {
  return !!card.querySelector('.ud__select__selector-not-empty')
    || [...card.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>('input:not([type="hidden"]),textarea,select')]
      .some(node => node.matches('input[type="checkbox"],input[type="radio"]') ? (node as HTMLInputElement).checked
        : node.value !== '' && (!ignoreOurWrites || written.get(node) !== node.value))
}

function scan(form: Element): Inventory {
  const result: Inventory = { sections: [], repeatableGroups: [], bindings: [] }
  const modules = [...form.querySelectorAll(moduleSelector)]
  for (const [moduleIndex, module] of modules.entries()) {
    if (!visible(module)) continue
    const label = moduleLabel(module)
    const section = sections.find(section => section.label === label)
    const sectionId = section && modules.filter(candidate => moduleLabel(candidate) === label).length === 1 ? section.key : `manual-${moduleIndex}`
    const right = module.querySelector(':scope > .applyFormModuleWrapper-right')
    if (!right) continue
    const gate = sectionId === 'internships' ? right.querySelector<HTMLInputElement>('.applyFormModuleWrapper-no-experience input[type="checkbox"]') : null
    const cards = [...right.querySelectorAll(cardSelector)]
    const group = sectionId === section?.key && section.cards && section.group !== 'selfEvaluation' ? section.group : null
    result.sections.push({ sectionId, label: section?.label || '未识别区块', canonicalGroup: sectionId === section?.key ? section.group : null })
    if (group && group !== 'basic') result.repeatableGroups.push({ groupId: `bytedance:${sectionId}`, sectionId, label: section!.label,
      canonicalGroup: group, recordCount: cards.length, addButtonId: null })
    const populated = new Set(cards.filter(card => cardHasContent(card)))
    const claimed = new Map<string, Binding>()
    const ambiguous = new Set<string>()
    const rows = [...right.querySelectorAll(rowSelector)]
    for (const [rowIndex, row] of rows.entries()) {
      if (result.bindings.length >= 1000 || !visible(row)) continue
      const id = row.getAttribute(fieldAttr) || ''
      const rawLabel = row.getAttribute(labelAttr)
      const card = row.closest(cardSelector)
      const recordIndex = card === null ? 0 : cards.indexOf(card)
      if (recordIndex < 0) continue
      const item = items[sectionId]?.find(item => item.label === rawLabel && item.label === renderLabel(row)
        && (typeof item.id === 'string' ? item.id === id : item.id.test(id)))
      const type = classify(row, item)
      const idPrefix = `bytedance:${sectionId}:${recordIndex}:${identity(card || module)}`
      const key = item ? `${idPrefix}:${item.key}` : ''
      const node = !gate?.checked && item?.path && item.type === type && !!card === !!section?.cards
        && (!card || (sectionId === 'evaluation' ? cards.length === 1 : !!group)) ? textNode(row, item, id) : undefined
      const signals = [node ? safeBinding : '', node?.value ? occupied : '', card && group && populated.has(card) ? occupiedCard : ''].filter(Boolean)
      const visibleLabel = item?.label || '未识别字段'
      const binding: Binding = { node, path: node ? item?.path : undefined, card: card && group ? card : undefined, row, field: {
        fieldId: key || `${idPrefix}:manual-${rowIndex}`, sectionId, recordIndex, label: visibleLabel, controlType: type,
        placeholder: '', name: item?.key || '', ariaLabel: '', currentValue: '', options: [], framePath: [],
        required: !!row.querySelector(':scope > .ud-formily-item-label .ud-formily-item-asterisk') || !!node?.required,
        editable: !!node, sensitive: sectionId === 'basic' || sectionId === 'resume',
        evidence: { labelSource: item ? 'adapter' : 'none', labelCandidates: item ? [{ source: 'adapter', text: visibleLabel }] : [], controlSignals: signals, confidence: item ? 1 : 0 },
      } }
      const previous = claimed.get(key)
      if (previous || ambiguous.has(key)) {
        if (previous && !ambiguous.has(key)) {
          previous.field.fieldId += ':ambiguous'
          previous.field.editable = false
          previous.node = undefined
          previous.path = undefined
          ambiguous.add(key)
        }
        binding.field.fieldId = `${idPrefix}:manual-${rowIndex}`
        binding.field.editable = false
        binding.node = undefined
        binding.path = undefined
      } else if (key) claimed.set(key, binding)
      result.bindings.push(binding)
    }
    if (gate && visible(gate) && result.bindings.length < 1000 && gate.closest('.applyFormModuleWrapper-no-experience')
      ?.querySelector('.ud__checkbox__label-content')?.textContent?.trim() === '没有实习经历') {
      result.bindings.push({ field: { fieldId: `bytedance:${sectionId}:gate`, sectionId, recordIndex: 0, label: '没有实习经历',
        controlType: 'checkbox', placeholder: '', name: '', ariaLabel: '', currentValue: '', options: [], framePath: [], required: false, editable: false, sensitive: false } })
    }
  }
  return result
}

function trackTrustedEdits(form: Element) {
  if (trackedForms.has(form)) return
  trackedForms.add(form)
  trustedEdits.set(form, new Set())
  const onEdit = (event: Event) => {
    if (!event.isTrusted || !(event.target instanceof Node)) return
    const target = event.target as Node
    const binding = scan(form).bindings.find(binding => binding.field.fieldId && binding.row?.contains(target))
    if (binding) trustedEdits.get(form)!.add(binding.field.fieldId)
  }
  form.addEventListener('input', onEdit, true)
  form.addEventListener('change', onEdit, true)
}

function capture(root: ScanRoot): PageSnapshot {
  const form = resumeForm(root)
  const inventory = form ? scan(form) : { sections: [], repeatableGroups: [], bindings: [] }
  if (form) trackTrustedEdits(form)
  for (const { node } of inventory.bindings) if (node) written.delete(node)
  return { snapshotVersion: 1, capturedAt: new Date().toISOString(), page: { url: form ? url : 'about:blank',
    hostname: form ? 'jobs.bytedance.com' : '', title: form ? '字节跳动校园招聘' : '', platform },
  sections: inventory.sections, repeatableGroups: inventory.repeatableGroups, fields: inventory.bindings.map(binding => binding.field), iframes: [] }
}

function validText(value: string, item: Item): boolean {
  if (!value.trim() || value.length > 12000 || /[\u0000\r]/.test(value) || (item.type === 'text' && value.includes('\n'))) return false
  if (item.key !== 'link') return true
  try { return ['https:', 'http:'].includes(new URL(value).protocol) } catch { return false }
}

function plan(snapshot: PageSnapshot, profile: Parameters<SiteAdapter['plan']>[1]): FillPlan {
  const actions: FillAction[] = []
  const manualFields: FillPlan['manualFields'] = []
  for (const field of snapshot.fields) {
    const item = items[field.sectionId]?.find(item => item.key === field.name && item.label === field.label)
    const signals = field.evidence?.controlSignals || []
    const manual = (reason: string) => manualFields.push({ fieldId: field.fieldId, reason })
    if (['file', 'captcha', 'consent', 'checkbox'].includes(field.controlType)) { manual('user_only_control'); continue }
    if (snapshot.page.url !== url || snapshot.page.platform !== platform || !item?.path || item.type !== field.controlType
      || !field.editable || !signals.includes(safeBinding)) { manual('unsupported_control'); continue }
    if (field.currentValue !== '' || signals.includes(occupied)) { manual('existing_value_preserved'); continue }
    if (signals.includes(occupiedCard)) { manual('existing_record_preserved'); continue }
    const fact = resolveProfileFact(profile, item.path, field.recordIndex)
    if (typeof fact?.value !== 'string' || !fact.value.trim() || fact.source.type !== 'profile') { manual('missing_confirmed_fact'); continue }
    if (!validText(fact.value, item)) { manual('unsupported_control'); continue }
    actions.push({ actionId: `fill:${field.fieldId}`, fieldId: field.fieldId, type: 'set_text', value: fact.value,
      source: fact.source, confidence: 1, recordIndex: field.recordIndex })
  }
  return { status: 'values_ready', actions, manualFields, modelMode: 'rules' }
}

function target(root: ScanRoot, action: FillAction): (Binding & { node: TextControl }) | undefined {
  if (action.type !== 'set_text' || action.source.type !== 'profile' || typeof action.value !== 'string') return
  const form = resumeForm(root)
  if (!form) return
  const binding = scan(form).bindings.find(binding => binding.field.fieldId === action.fieldId)
  if (!binding?.node || !binding.path || action.source.path !== binding.path || action.recordIndex !== binding.field.recordIndex) return
  const item = items[binding.field.sectionId]?.find(item => item.key === binding.field.name)
  return item && validText(action.value, item) ? { ...binding, node: binding.node } : undefined
}

function verify(root: ScanRoot, action: FillAction): boolean {
  const node = target(root, action)?.node
  return !!node && node.validity.valid && node.value === action.value
}

/** 在表单根上监听可信 input/change，覆盖 textarea 与控件替换后的新节点。 */
function trustedEditGuard(form: Element, action: FillAction) {
  let edited = trustedEdits.get(form)?.has(action.fieldId) || false
  const onEdit = (event: Event) => {
    if (!event.isTrusted || !(event.target instanceof Element)) return
    const current = scan(form).bindings.find(binding => binding.field.fieldId === action.fieldId && binding.row?.contains(event.target as Node))
    if (current) edited = true
  }
  form.addEventListener('input', onEdit, true)
  form.addEventListener('change', onEdit, true)
  return { get edited() { return edited }, dispose() {
    form.removeEventListener('input', onEdit, true)
    form.removeEventListener('change', onEdit, true)
  } }
}

function write(node: TextControl, value: string) {
  const win = ownerWindow(node)
  const proto = node.tagName === 'TEXTAREA' ? win.HTMLTextAreaElement.prototype : win.HTMLInputElement.prototype
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set
  if (!setter) throw new Error('native_setter_unavailable')
  setter.call(node, value)
  node.dispatchEvent(new win.Event('input', { bubbles: true, composed: true }))
  if (node.isConnected && node.value === value) node.dispatchEvent(new win.Event('change', { bubbles: true, composed: true }))
}

const failed = (reason: string) => ({ status: 'failed' as const, verified: false, reason })

async function execute(root: ScanRoot, action: FillAction, signal: AbortSignal) {
  if (signal.aborted) return failed('operation_cancelled')
  const form = resumeForm(root)
  if (!form) return failed('unsafe_or_unavailable_control')
  trackTrustedEdits(form)
  const guard = trustedEditGuard(form, action)
  try {
    const binding = target(root, action)
    if (!binding) return failed('unsafe_or_unavailable_control')
    const { node, card } = binding
    if (guard.edited) return failed('trusted_user_edit_before_write')
    if (node.value !== '') return failed('existing_value_preserved')
    if (card && cardHasContent(card, true)) return failed('existing_record_preserved')
    const value = action.value as string
    if (node.maxLength >= 0 && value.length > node.maxLength) return failed('unsupported_control')
    const settle = () => new Promise<void>(resolve => ownerWindow(node).setTimeout(resolve, 100))
    try {
      write(node, value)
      await settle()
      const current = target(root, action)?.node
      // 用户在重绘期间输入了同值，也不能把它当作本次自动写入的回读证据。
      if (guard.edited) return { status: 'blocked' as const, verified: false, reason: 'trusted_user_edit_after_write' }
      if (!signal.aborted && current?.value === value && current.validity.valid) {
        written.set(current, value)
        return { status: 'filled' as const, verified: true, reason: 'verified' }
      }
    } catch { /* 仅在仍持有本次写入时回退。 */ }
    const reason = signal.aborted ? 'operation_cancelled' : 'readback_mismatch'
    const current = target(root, action)?.node
    if (guard.edited) return { status: 'blocked' as const, verified: false, reason: 'trusted_user_edit_after_write' }
    if (current?.value === '') return failed(`${reason}:restored`)
    if (current === node && current.value === value) {
      try {
        write(node, '')
        await settle()
        if (guard.edited) return { status: 'blocked' as const, verified: false, reason: 'trusted_user_edit_after_write' }
        if (target(root, action)?.node.value === '') return failed(`${reason}:restored`)
      } catch { /* 无法确认恢复时阻断后续写入。 */ }
    }
    return { status: 'blocked' as const, verified: false, reason: `${reason}:rollback_unverified` }
  } finally {
    guard.dispose()
  }
}

/** 供公司站路由注册的字节校招适配器。 */
export const bytedanceSiteAdapter: SiteAdapter = {
  platform, parser: 'bytedance-formily-ud-v1', detect: root => !!resumeForm(root), capture, plan, execute, verify,
}
