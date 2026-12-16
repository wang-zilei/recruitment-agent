/** 字节校招简历：schema 驱动采集、UD 控件写入与增栏；整页保存由用户完成。 */
import type { FieldSnapshot, FillAction, FillPlan, PageSnapshot, RepeatableKey } from '@recruitment/contracts'
import { normalizeOptionText, resolveProfileFact, sameConfirmedLines, sameRankingBucket } from '@recruitment/profile'
import { ownerWindow, visible, type ScanRoot } from '../../dom'
import type { SiteAdapter } from '../site-adapter'

const url = 'https://jobs.bytedance.com/campus/resume/edit'
const platform = 'bytedance'
const formSelector = '.resumeEditForm-wrapper .ud-formily-layout > form'
const moduleSelector = ':scope > [class*="applyFormModuleWrapper__"]'
const cardSelector = '[class*="apply-form-array-card__"]'
const emptyAddSelector = '[class*="apply-form-array-card-add"]'
const operateSelector = '[class*="apply-form-array-card-operate"]'
const rowSelector = '.ud-formily-item[data-form-field-id]'
const fieldAttr = 'data-form-field-id'
const labelAttr = 'data-form-field-i18n-name'
const selectorSelector = '.ud__select__selector'
const searchInputSelector = '.ud__select__selector__search__input'
const selectedItemSelector = '.ud__select__selector__selectItem'
const notEmptySelector = '.ud__select__selector-not-empty'
const itemSelector = '[class*="ud__select__list__item"]'
const holderSelector = '.rc-virtual-list-holder'
const rangeWrapperSelector = '.throne-biz-date-range-picker-wrapper'
const rangeInputSelector = '.throne-biz-date-range-picker-input input'
const panelSelector = '.throne-biz-date-range-picker-panel'
const monthCellSelector = '.ud__picker-month-panel-cell'
const yearCellSelector = '[class*="year-panel-cell"]'
const rotateSelector = '.ud__picker-panel-header-collapse'
const navSelector = '.ud__picker-panel-header-icon'
const gateSelector = '.applyFormModuleWrapper-no-experience'
const inert = '[inert],[aria-disabled="true"],[aria-readonly="true"]'
const fieldLimit = 1000

type Section = { key: string; label: string; group: RepeatableKey | null; cards: boolean }
/** 页面模块与资料分组的对应关系；group 为空表示页面可增栏但没有共享资料分组。 */
const sections: Section[] = [
  { key: 'resume', label: '简历', group: null, cards: false },
  { key: 'basic', label: '基本信息', group: null, cards: false },
  { key: 'education', label: '教育经历', group: 'education', cards: true },
  { key: 'internships', label: '实习经历', group: 'internships', cards: true },
  { key: 'work', label: '工作经历', group: 'work', cards: true },
  { key: 'projects', label: '项目经历', group: 'projects', cards: true },
  { key: 'portfolio', label: '作品', group: 'portfolio', cards: true },
  { key: 'competition', label: '竞赛', group: 'awards', cards: true },
  { key: 'certificates', label: '证书', group: 'certificates', cards: true },
  { key: 'languages', label: '语言能力', group: 'languages', cards: true },
  { key: 'evaluation', label: '自我评价', group: null, cards: true },
  { key: 'social', label: '社交账号', group: null, cards: true },
]

type Writer = 'text' | 'textarea' | 'select' | 'search' | 'range' | 'number' | 'type'
type Spec = {
  writer: Writer
  path?: string
  endPath?: string
  fallbackPath?: string
  aliases?: Record<string, string>
  /** 页面选项与资料值无关时使用固定目标，例如社交平台固定为微信。 */
  fixed?: string
  /** 候选里没有精确值时退回的选项，原始值改写到同记录的描述字段。 */
  fallbackOption?: string
  source?: 'competition'
}
/** 页面字段到已确认简历路径的映射；未列出的字段一律不写。 */
const specs: Record<string, Spec> = {
  'basic:name': { writer: 'text', path: 'basic.fullName' },
  'basic:email': { writer: 'text', path: 'basic.email' },
  'basic:mobile': { writer: 'number', path: 'basic.phone' },
  'basic:identification': { writer: 'number', path: 'basic.idNumber' },
  'basic:identification:type': { writer: 'type', path: 'basic.idType', aliases: {
    居民身份证: '中国 - 居民身份证', 港澳居民来往内地通行证: '中国 - 港澳居民来往内地通行证', 台湾居民来往大陆通行证: '中国 - 台湾居民来往大陆通行证',
    港澳居民居住证: '中国 - 港澳居民居住证', 台湾居民居住证: '中国 - 台湾居民居住证', 护照: '护照', 其他: '其他' } },
  'education:start_end_time': { writer: 'range', path: 'education[].start', endPath: 'education[].end' },
  'education:education_type': { writer: 'select', path: 'education[].studyMode', aliases: { 全日制统招: '统招全日制', 海外留学生: '海外及港澳台', 其他: '其他' } },
  'education:school': { writer: 'search', path: 'education[].school' },
  'education:degree': { writer: 'select', path: 'education[].level', fallbackPath: 'education[].academicDegree', aliases: {
    博士: '博士', 博士研究生: '博士', 硕士: '硕士', 硕士研究生: '硕士', 本科: '本科', 大学本科: '本科', 学士: '本科', 大专: '大专', 专科: '大专',
    高中: '高中', 中专: '高中', 初中: '初中', 小学: '小学', MBA: 'MBA', 其他: '其他' } },
  'education:label:学院': { writer: 'text', path: 'education[].college' },
  'education:field_of_study': { writer: 'text', path: 'education[].major' },
  'education:label:领域方向': { writer: 'text', path: 'education[].researchDirection' },
  'education:label:导师': { writer: 'text', path: 'education[].tutorName' },
  'education:label:实验室': { writer: 'text', path: 'education[].laboratory' },
  'internships:company': { writer: 'text', path: 'internships[].organization' },
  'internships:title': { writer: 'text', path: 'internships[].role' },
  'internships:start_end_time': { writer: 'range', path: 'internships[].start', endPath: 'internships[].end' },
  'internships:desc': { writer: 'textarea', path: 'internships[].description' },
  'work:company': { writer: 'text', path: 'work[].organization' },
  'work:title': { writer: 'text', path: 'work[].role' },
  'work:start_end_time': { writer: 'range', path: 'work[].start', endPath: 'work[].end' },
  'work:desc': { writer: 'textarea', path: 'work[].description' },
  'projects:name': { writer: 'text', path: 'projects[].name' },
  'projects:role': { writer: 'text', path: 'projects[].role' },
  'projects:start_end_time': { writer: 'range', path: 'projects[].start', endPath: 'projects[].end' },
  'projects:link': { writer: 'text', path: 'projects[].url' },
  'projects:desc': { writer: 'textarea', path: 'projects[].description' },
  'portfolio:link': { writer: 'text', path: 'portfolio[].url' },
  'competition:name': { writer: 'search', source: 'competition', path: 'awards[].name', fallbackOption: '其他' },
  'competition:desc': { writer: 'textarea', source: 'competition', path: 'awards[].description' },
  'certificates:name': { writer: 'search', path: 'certificates[].name', fallbackOption: '其他' },
  'certificates:desc': { writer: 'textarea', path: 'certificates[].description' },
  'languages:language': { writer: 'select', path: 'languages[].name', aliases: { 中文: '普通话', 汉语: '普通话' } },
  'languages:proficiency': { writer: 'select', path: 'languages[].proficiency', aliases: {
    母语: '母语', 精通: '无障碍沟通', 无障碍沟通: '无障碍沟通', 熟练: '商务会话', 商务会话: '商务会话', 良好: '日常会话', 日常会话: '日常会话', 一般: '入门', 入门: '入门' } },
  'evaluation:self_evaluation': { writer: 'textarea', path: 'selfEvaluation' },
  'social:sns_type': { writer: 'select', path: 'basic.wechat', fixed: '微信' },
  'social:link': { writer: 'text', path: 'basic.wechat' },
}

type TextControl = HTMLInputElement | HTMLTextAreaElement
type Binding = {
  field: FieldSnapshot
  row: Element
  module: Element
  card?: Element
  spec?: Spec
  writer?: Writer
  node?: TextControl
  select?: Element
  selector?: Element
  searchInput?: HTMLInputElement
  rangeInputs?: HTMLInputElement[]
}
type Inventory = { sections: PageSnapshot['sections']; repeatableGroups: PageSnapshot['repeatableGroups']; bindings: Binding[] }

// 卡片节点没有业务 ID。用页面内令牌拒绝重排或替换后的旧动作，令牌不来自资料值。
const identities = new WeakMap<Element, number>()
let nextIdentity = 0
function identity(element: Element): number {
  const existing = identities.get(element)
  if (existing !== undefined) return existing
  identities.set(element, ++nextIdentity)
  return existing ?? nextIdentity
}

function moduleLabel(module: Element): string {
  return (module.querySelector(':scope > .applyFormModuleWrapper-left .applyFormModuleWrapper-title')?.textContent || '').trim()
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
  const basic = modules.filter(module => moduleLabel(module) === '基本信息' && module.querySelector(':scope > .applyFormModuleWrapper-right'))
  const education = modules.filter(module => moduleLabel(module) === '教育经历' && module.querySelector(':scope > .applyFormModuleWrapper-right'))
  return basic.length === 1 && education.length === 1 && !!basic[0].querySelector(`${rowSelector}[${fieldAttr}="name"]`) ? forms[0] : undefined
}

function renderLabel(row: Element): string {
  return (row.querySelector(':scope > .ud-formily-item-label .ud-formily-item-label-content')?.textContent || '').replace(/^\s*\*\s*|[\s*：:]+$/g, '').trim()
}

function specKeyFor(sectionKey: string, row: Element): string {
  // 标准字段用 data-form-field-id；自定义字段的 id 是 object id，需要回退到字段名或标签。
  const candidates = [row.getAttribute(fieldAttr) || '', row.getAttribute('data-form-field-name') || '', `label:${row.getAttribute(labelAttr) || ''}`]
  return candidates.map(candidate => `${sectionKey}:${candidate}`).find(candidate => specs[candidate]) || ''
}

/** 复合行（手机号、证件）拆成号码与类型两个控件，各自使用匹配的写入器。 */
function compoundParts(row: Element): { number?: HTMLInputElement; select?: Element; selector?: Element } {
  const select = row.querySelector('.ud__select') || undefined
  const inputs = [...row.querySelectorAll<HTMLInputElement>('input')].filter(node => node.type !== 'search' && node.type !== 'hidden')
  return { number: inputs[0], select, selector: select?.querySelector(selectorSelector) || undefined }
}

function classify(row: Element): { controlType: FieldSnapshot['controlType']; writer?: Writer; node?: TextControl; select?: Element; selector?: Element; searchInput?: HTMLInputElement; rangeInputs?: HTMLInputElement[] } {
  if (row.querySelector('input[type="file"]')) return { controlType: 'file' }
  const range = row.querySelector(rangeWrapperSelector)
  if (range) return { controlType: 'date_range', writer: 'range', rangeInputs: [...range.querySelectorAll<HTMLInputElement>(rangeInputSelector)] }
  if (row.querySelector('.ud__input-group')) {
    const parts = compoundParts(row)
    return { controlType: 'popup', writer: 'number', node: parts.number, select: parts.select, selector: parts.selector }
  }
  const select = row.querySelector('.ud__select')
  if (select) {
    const selector = select.querySelector(selectorSelector) || undefined
    const searchInput = select.querySelector<HTMLInputElement>(searchInputSelector) || undefined
    const freeInput = [...row.querySelectorAll<HTMLInputElement>('input')].find(node => node.type !== 'search' && node.type !== 'hidden')
    // 学校是「文本输入 + 候选下拉」；建议框是「搜索输入 + 候选下拉」，两者都要求命中候选。
    if (!searchInput && freeInput) return { controlType: 'search_select', writer: 'search', node: freeInput, select, selector }
    if (searchInput && !searchInput.readOnly) return { controlType: 'search_select', writer: 'search', node: freeInput, select, selector, searchInput }
    return { controlType: 'select', writer: 'select', select, selector, searchInput }
  }
  if (row.querySelector('input[type="checkbox"]')) return { controlType: 'checkbox' }
  if (row.querySelector('input[type="radio"]')) return { controlType: 'radio' }
  const textarea = row.querySelector('textarea')
  if (textarea) return { controlType: 'textarea', writer: 'textarea', node: textarea }
  const text = row.querySelector<HTMLInputElement>('input[type="text"],input:not([type])')
  if (text) return { controlType: 'text', writer: 'text', node: text }
  return { controlType: 'readonly' }
}

type Occupancy = { controlType: FieldSnapshot['controlType']; writer?: Writer; node?: TextControl; select?: Element; searchInput?: HTMLInputElement; rangeInputs?: HTMLInputElement[] }
function occupied(binding: Occupancy): boolean {
  if (binding.controlType === 'date_range') return !!binding.rangeInputs?.some(input => input.value !== '')
  if (binding.writer === 'select' || binding.writer === 'type') return !!binding.select && selectOccupied(binding.select)
  if (binding.writer === 'search') return (binding.searchInput?.value || binding.node?.value || '') !== ''
  return !!binding.node && binding.node.value !== ''
}

// 本轮已写入的节点不参与「卡片已有内容」判断，否则同一张卡的后续字段会被自己的写入挡住。
const writtenByRoot = new WeakMap<ScanRoot, WeakSet<Element>>()
function writtenSet(root: ScanRoot): WeakSet<Element> {
  const existing = writtenByRoot.get(root)
  if (existing) return existing
  const created = new WeakSet<Element>()
  writtenByRoot.set(root, created)
  return created
}

function selectOccupied(select: Element): boolean {
  const selector = select.querySelector(selectorSelector)
  if (!selector) return false
  return selector.classList.contains('ud__select__selector-not-empty') || !!selector.querySelector(notEmptySelector) || !!selector.querySelector(selectedItemSelector)
}

function cardHasContent(card: Element, written?: WeakSet<Element>): boolean {
  const selects = [...card.querySelectorAll('.ud__select')].filter(node => selectOccupied(node) && !written?.has(node.querySelector(selectorSelector) || node))
  if (selects.length) return true
  return [...card.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input:not([type="hidden"]):not([type="search"]):not([type="file"]),textarea')]
    .some(node => node instanceof HTMLInputElement && (node.type === 'checkbox' || node.type === 'radio') ? node.checked : node.value !== '' && !written?.has(node))
}

type SnapshotInput = { fieldId: string; sectionId: string; recordIndex: number; label: string; controlType: FieldSnapshot['controlType']; required: boolean; editable: boolean; name: string; occupied: boolean; sensitive: boolean; spec?: Spec }
function fieldSnapshot(binding: SnapshotInput): FieldSnapshot {
  return {
    fieldId: binding.fieldId, sectionId: binding.sectionId, recordIndex: binding.recordIndex, label: binding.label, controlType: binding.controlType,
    placeholder: '', name: binding.name, ariaLabel: '', required: binding.required, currentValue: '', occupied: binding.occupied,
    options: [], editable: binding.editable, framePath: [], sensitive: binding.sensitive,
    evidence: { labelSource: binding.spec ? 'adapter' : 'row_label', labelCandidates: [{ source: binding.spec ? 'adapter' : 'row_label', text: binding.label }], controlSignals: binding.occupied ? ['bytedance:existing_value'] : [], confidence: binding.spec ? 1 : 0.5 },
  }
}

function scan(form: Element, written?: WeakSet<Element>): Inventory {
  const result: Inventory = { sections: [], repeatableGroups: [], bindings: [] }
  const modules = [...form.querySelectorAll(moduleSelector)]
  for (const [moduleIndex, module] of modules.entries()) {
    if (!visible(module)) continue
    const label = moduleLabel(module)
    const section = sections.find(item => item.label === label)
    const sectionKey = section?.key || `manual-${moduleIndex}`
    const right = module.querySelector(':scope > .applyFormModuleWrapper-right')
    if (!right) continue
    const gate = right.querySelector<HTMLInputElement>(`${gateSelector} input[type="checkbox"]`)
    const cards = section?.cards ? [...right.querySelectorAll(cardSelector)].filter(visible) : []
    result.sections.push({ sectionId: sectionKey, label: section?.label || '未识别区块', canonicalGroup: section?.group ?? null })
    const populated = new Set(cards.filter(card => cardHasContent(card, written)))
    const rows = [...right.querySelectorAll(rowSelector)]
    for (const [rowIndex, row] of rows.entries()) {
      if (result.bindings.length >= fieldLimit || !visible(row)) continue
      const card = section?.cards ? row.closest(cardSelector) || undefined : undefined
      const recordIndex = card ? cards.indexOf(card) : 0
      if (card && recordIndex < 0) continue
      const id = row.getAttribute(fieldAttr) || ''
      const i18n = row.getAttribute(labelAttr) || ''
      const visibleLabel = i18n || renderLabel(row) || '未标注控件'
      const required = !!row.querySelector(':scope > .ud-formily-item-label .ud-formily-item-asterisk')
      const base = `bytedance:${sectionKey}:${recordIndex}:${identity(card || module)}`
      const parts = classify(row)
      const specKey = specKeyFor(sectionKey, row)
      const spec = specKey ? specs[specKey] : undefined
      const isCompound = parts.controlType === 'popup'
      const key = specKey || `${base}:manual-${rowIndex}`
      const occupiedCard = !!card && populated.has(card)
      if (isCompound) {
        const compound = compoundParts(row)
        // 号码字段始终登记；类型下拉只在资料能给出不同目标时才登记，避免制造人工噪音。
        const numberFieldId = `${base}:${id}:number`
        const numberOccupied = !!compound.number && compound.number.value !== ''
        result.bindings.push({ row, module, card, spec, writer: 'number', node: compound.number, select: compound.select, selector: compound.selector,
          field: fieldSnapshot({ fieldId: numberFieldId, sectionId: sectionKey, recordIndex, label: visibleLabel, controlType: 'text', required, editable: !!compound.number && !occupiedCard, name: specKey || '', occupied: numberOccupied || occupiedCard, sensitive: sectionKey === 'basic', spec }) })
        const typeSpecKey = `${specKey}:type`
        const typeSpec = specs[typeSpecKey]
        const currentType = (compound.selector?.querySelector(selectedItemSelector)?.textContent || '').trim()
        if (typeSpec && compound.selector) {
          result.bindings.push({ row, module, card, spec: typeSpec, writer: 'type', select: compound.select, selector: compound.selector,
            field: fieldSnapshot({ fieldId: `${base}:${id}:type`, sectionId: sectionKey, recordIndex, label: `${visibleLabel}类型`, controlType: 'select', required, editable: !occupiedCard, name: typeSpecKey, occupied: occupiedCard, sensitive: sectionKey === 'basic', spec: typeSpec }) })
        }
        continue
      }
      const binding: Binding = { row, module, card, spec, writer: parts.writer, node: parts.node, select: parts.select, selector: parts.selector, searchInput: parts.searchInput, rangeInputs: parts.rangeInputs,
        field: fieldSnapshot({ fieldId: `${base}:${key}`, sectionId: sectionKey, recordIndex, label: visibleLabel, controlType: parts.controlType, required,
          editable: !!parts.writer && !occupiedCard && !row.closest(inert), name: specKey, occupied: occupied(parts) || occupiedCard, sensitive: sectionKey === 'basic', spec }) }
      result.bindings.push(binding)
    }
    if (section?.cards) {
      const addButton = cards.length
        ? [...cards[cards.length - 1].querySelectorAll(`${operateSelector} button`)].find(button => !button.className.includes('delete'))
        : right.querySelector(emptyAddSelector)
      const addFieldId = `bytedance:${sectionKey}:add`
      // 门控已勾选时没有添加按钮：取消门控会自动生成首张空白卡，所以仍登记增栏字段。
      const gated = !!gate?.checked && !cards.length
      if ((addButton || gated) && result.bindings.length < fieldLimit) {
        result.bindings.push({ row: module, module, field: { fieldId: addFieldId, sectionId: sectionKey, recordIndex: cards.length, label: (addButton?.textContent || '').trim() || '添加',
          controlType: 'text', placeholder: '', name: sectionKey, ariaLabel: '', required: false, currentValue: '', occupied: false, options: [], editable: true, framePath: [], sensitive: false,
          semanticRole: 'add_record', evidence: { labelSource: 'adapter', labelCandidates: [{ source: 'adapter', text: '添加' }], controlSignals: [], confidence: 1 } } })
      }
      if (section.group) {
        result.repeatableGroups.push({ groupId: `bytedance:${sectionKey}`, sectionId: sectionKey, label: section.label, canonicalGroup: section.group, recordCount: cards.length, addButtonId: addButton || gated ? addFieldId : null,
          records: cards.map((_, index) => ({ recordIndex: index, gateFieldId: gate ? `bytedance:${sectionKey}:gate` : null, gateState: gate ? (gate.checked ? 'yes' : 'no') : 'unset',
            detailFieldIds: result.bindings.filter(binding => binding.card === cards[index] && !binding.field.semanticRole).map(binding => binding.field.fieldId) })) })
      }
      if (gate && visible(gate) && result.bindings.length < fieldLimit) {
        result.bindings.push({ row: module, module, field: { fieldId: `bytedance:${sectionKey}:gate`, sectionId: sectionKey, recordIndex: 0, label: (gate.closest(gateSelector)?.textContent || '').trim() || '没有经历',
          controlType: 'checkbox', placeholder: '', name: `${sectionKey}:gate`, ariaLabel: '', required: false, currentValue: '', occupied: gate.checked, options: [], editable: false, framePath: [], sensitive: false,
          semanticRole: 'record_gate', evidence: { labelSource: 'adapter', labelCandidates: [{ source: 'adapter', text: '没有经历' }], controlSignals: [], confidence: 1 } } })
      }
    }
  }
  return result
}

function capture(root: ScanRoot): PageSnapshot {
  const form = resumeForm(root)
  const inventory = form ? scan(form, writtenSet(root)) : { sections: [], repeatableGroups: [], bindings: [] }
  return { snapshotVersion: 1, capturedAt: new Date().toISOString(),
    page: { url: form ? url : 'about:blank', hostname: form ? 'jobs.bytedance.com' : '', title: form ? '字节跳动校园招聘' : '', platform },
    sections: inventory.sections, repeatableGroups: inventory.repeatableGroups, fields: inventory.bindings.map(binding => binding.field), iframes: [] }
}

function competitionAwards(profile: Parameters<SiteAdapter['plan']>[1]) {
  return profile.awards.filter(award => /竞赛/.test(award.type))
}

function desiredCounts(profile: Parameters<SiteAdapter['plan']>[1]): Record<string, number> {
  return {
    education: profile.education.length, work: profile.work.length, internships: profile.internships.length, projects: profile.projects.length,
    portfolio: profile.portfolio.length, competition: competitionAwards(profile).length, certificates: profile.certificates.length,
    languages: profile.languages.length, evaluation: profile.selfEvaluation.trim() ? 1 : 0, social: profile.basic.wechat.trim() ? 1 : 0,
  }
}

function factFor(profile: Parameters<SiteAdapter['plan']>[1], spec: Spec, recordIndex: number) {
  if (spec.source === 'competition') {
    const award = competitionAwards(profile)[recordIndex]
    const value = award ? (spec.path?.endsWith('name') ? award.name : award.description) : ''
    return value ? { value, source: { type: 'profile' as const, path: spec.path } } : undefined
  }
  const fact = spec.path ? resolveProfileFact(profile, spec.path, recordIndex) : undefined
  if (fact && typeof fact.value === 'string' && fact.value.trim()) return fact
  const fallback = spec.fallbackPath ? resolveProfileFact(profile, spec.fallbackPath, recordIndex) : undefined
  return fallback && typeof fallback.value === 'string' && fallback.value.trim() ? fallback : undefined
}

function monthValue(value: string): string | undefined {
  const match = /^(\d{4})[-/年.](\d{1,2})/.exec(value.trim())
  return match ? `${match[1]}-${match[2].padStart(2, '0')}` : undefined
}

function validText(value: string): boolean {
  return !!value.trim() && value.length <= 12000 && !/[\u0000\r]/.test(value)
}

function plan(snapshot: PageSnapshot, profile: Parameters<SiteAdapter['plan']>[1]): FillPlan {
  const actions: FillAction[] = []
  const manualFields: FillPlan['manualFields'] = []
  const wants = desiredCounts(profile)
  const manual = (fieldId: string, reason: string) => manualFields.push({ fieldId, reason })
  for (const field of snapshot.fields) {
    if (field.semanticRole) continue
    const spec = specs[field.name]
    if (!spec) { manual(field.fieldId, 'no_profile_source'); continue }
    if (field.controlType === 'file' || field.controlType === 'checkbox' || field.controlType === 'radio' || field.controlType === 'readonly') { manual(field.fieldId, 'user_only_control'); continue }
    if (!field.editable) { manual(field.fieldId, field.occupied ? 'existing_record_preserved' : 'unsupported_control'); continue }
    if (field.occupied) { manual(field.fieldId, 'existing_value_preserved'); continue }
    const fact = factFor(profile, spec, field.recordIndex)
    if (!fact || typeof fact.value !== 'string' || !validText(fact.value)) { manual(field.fieldId, 'missing_confirmed_fact'); continue }
    const raw = fact.value
    if (spec.writer === 'range') {
      const start = monthValue(raw)
      const end = spec.endPath ? resolveProfileFact(profile, spec.endPath, field.recordIndex) : undefined
      const endValue = typeof end?.value === 'string' ? monthValue(end.value) : undefined
      if (!start) { manual(field.fieldId, 'date_precision_insufficient'); continue }
      if (!endValue) { manual(field.fieldId, 'date_range_present_unsupported'); continue }
      actions.push({ actionId: `fill:${field.fieldId}`, fieldId: field.fieldId, type: 'set_date_range', value: [start, endValue], source: fact.source, confidence: 1, recordIndex: field.recordIndex })
      continue
    }
    if (spec.writer === 'select' || spec.writer === 'type') {
      const target = spec.fixed ?? spec.aliases?.[raw.trim()] ?? raw.trim()
      actions.push({ actionId: `fill:${field.fieldId}`, fieldId: field.fieldId, type: 'select_option', value: target, source: fact.source, confidence: 1, recordIndex: field.recordIndex })
      continue
    }
    if (spec.writer === 'search') {
      actions.push({ actionId: `fill:${field.fieldId}`, fieldId: field.fieldId, type: 'select_option', value: raw.trim(), source: fact.source, confidence: 1, recordIndex: field.recordIndex })
      continue
    }
    actions.push({ actionId: `fill:${field.fieldId}`, fieldId: field.fieldId, type: 'set_text', value: raw, source: fact.source, confidence: 1, recordIndex: field.recordIndex })
  }
  for (const field of snapshot.fields) {
    if (field.semanticRole !== 'add_record') continue
    const group = snapshot.repeatableGroups.find(item => item.sectionId === field.sectionId)
    if ((wants[field.sectionId] ?? 0) <= (group?.recordCount ?? 0)) continue
    actions.push({ actionId: `add:${field.sectionId}:${group?.recordCount ?? 0}`, fieldId: field.fieldId, type: 'add_record', value: '', source: { type: 'rule' }, confidence: 1,
      groupId: group?.groupId || `bytedance:${field.sectionId}`, recordIndex: group?.recordCount ?? 0, afterRecordIndex: -1 })
  }
  // 文本先于下拉与搜索：候选缺失时原始值要追加到描述，描述必须先写完。
  const order: Record<Writer, number> = { text: 0, textarea: 0, number: 0, type: 1, select: 1, search: 2, range: 3 }
  const fills = actions.filter(action => action.type !== 'add_record')
    .map((action, index) => ({ action, index, rank: order[specs[snapshot.fields.find(field => field.fieldId === action.fieldId)?.name || '']?.writer || 'text'] ?? 0 }))
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .map(item => item.action)
  const recordTasks = snapshot.repeatableGroups.map(group => ({ groupId: group.groupId, canonicalGroup: group.canonicalGroup, targetCount: wants[group.sectionId] ?? 0 }))
  return { status: 'values_ready', modelMode: 'rules', actions: [...fills, ...actions.filter(action => action.type === 'add_record')], manualFields, recordTasks }
}

function pause(node: Node, milliseconds: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) { reject(new Error('operation_cancelled')); return }
    const view = ownerWindow(node)
    const timer = view.setTimeout(resolve, milliseconds)
    const abort = () => { view.clearTimeout(timer); reject(new Error('operation_cancelled')) }
    signal.addEventListener('abort', abort, { once: true })
    view.setTimeout(() => signal.removeEventListener('abort', abort), milliseconds)
  })
}

async function until(node: Node, read: () => boolean, timeout: number, signal: AbortSignal): Promise<boolean> {
  const view = ownerWindow(node)
  const start = Date.now()
  while (!signal.aborted && Date.now() - start < timeout) {
    if (read()) return true
    await pause(node, 60, signal)
  }
  return false
}

function ownerDocument(node: Node): Document {
  return node.nodeType === 9 ? node as Document : node.ownerDocument!
}

function visibleItems(doc: Document): Element[] {
  return [...doc.querySelectorAll(itemSelector)].filter(node => visible(node) && !/content|check/.test(node.className))
}

function exactItem(doc: Document, target: string): Element | undefined {
  return visibleItems(doc).find(node => (node.getAttribute('label') || node.getAttribute('title') || node.getAttribute('aria-label') || node.textContent || '').trim() === target)
}

/** 下拉弹层只能通过再次点击触发器关闭；Escape 与点击标签都无效。 */
async function closePopup(binding: Binding, signal: AbortSignal): Promise<boolean> {
  const doc = ownerDocument(binding.row)
  if (!visibleItems(doc).length) return true
  ;(binding.selector as HTMLElement | undefined)?.click()
  return until(binding.row, () => visibleItems(doc).length === 0, 1500, signal)
}

function setNativeValue(node: TextControl, value: string): void {
  const view = ownerWindow(node)
  const prototype = node.tagName === 'TEXTAREA' ? view.HTMLTextAreaElement.prototype : view.HTMLInputElement.prototype
  const setter = Object.getOwnPropertyDescriptor(prototype, 'value')?.set
  if (!setter) throw new Error('native_setter_unavailable')
  setter.call(node, value)
  const InputEventCtor = (view as unknown as { InputEvent?: typeof InputEvent }).InputEvent
  node.dispatchEvent(InputEventCtor ? new InputEventCtor('input', { bubbles: true, composed: true, inputType: 'insertText', data: value }) : new (view.Event)('input', { bubbles: true, composed: true }))
}

const failed = (reason: string) => ({ status: 'failed' as const, verified: false, reason })
const filled = () => ({ status: 'filled' as const, verified: true, reason: 'verified' })

function bindingFor(root: ScanRoot, fieldId: string): Binding | undefined {
  const form = resumeForm(root)
  return form ? scan(form, writtenSet(root)).bindings.find(binding => binding.field.fieldId === fieldId) : undefined
}

async function writeSelect(binding: Binding, target: string, signal: AbortSignal): Promise<string | undefined> {
  const doc = ownerDocument(binding.row)
  if (!binding.selector) return 'unsafe_or_unavailable_control'
  ;(binding.selector as HTMLElement).click()
  if (!await until(binding.row, () => visibleItems(doc).length > 0, 2500, signal)) { await closePopup(binding, signal); return 'popup_not_opened' }
  try {
    const holder = [...doc.querySelectorAll(holderSelector)].find(node => visible(node))
    const max = holder ? holder.scrollHeight : 0
    for (let top = 0; top <= max + 120; top += 120) {
      if (holder) holder.scrollTop = top
      await pause(binding.row, 120, signal)
      const item = exactItem(doc, target)
      if (item) { (item as HTMLElement).click(); await pause(binding.row, 260, signal); return undefined }
      if (!holder) break
    }
    return 'page_option_not_found'
  } finally {
    if (!await closePopup(binding, signal)) throw new Error('popup_not_closed')
  }
}

async function writeSearch(binding: Binding, target: string, signal: AbortSignal): Promise<string | undefined> {
  const doc = ownerDocument(binding.row)
  const input = binding.searchInput || binding.node
  if (!input) return 'unsafe_or_unavailable_control'
  // 学校直接点击文本输入；建议框的输入被选择器覆盖，必须先点选择器。
  if (binding.searchInput) (binding.selector as HTMLElement | undefined)?.click(); else input.click()
  await pause(binding.row, 300, signal)
  input.focus()
  setNativeValue(input, '')
  await pause(binding.row, 200, signal)
  setNativeValue(input, target)
  await until(binding.row, () => visibleItems(doc).length > 0, 1500, signal)
  try {
    const exact = exactItem(doc, target)
    if (exact) { (exact as HTMLElement).click(); await pause(binding.row, 300, signal); return undefined }
    const fallback = binding.spec?.fallbackOption
    if (!fallback) return 'page_option_not_found'
    // 查询无匹配时候选会被过滤空：清空查询恢复完整候选，再选兜底项。
    setNativeValue(input, '')
    if (!await until(binding.row, () => visibleItems(doc).length > 0, 2500, signal)) return 'page_option_not_found'
    const item = exactItem(doc, fallback)
    if (!item) return 'page_option_not_found'
    ;(item as HTMLElement).click()
    await pause(binding.row, 300, signal)
    return 'fallback_option'
  } finally {
    if (!await closePopup(binding, signal)) throw new Error('popup_not_closed')
  }
}

/** 候选缺失时把原始值写进同记录的描述字段，避免具体信息丢失。 */
function writeFallbackDetail(binding: Binding, detail: string): void {
  const scope = binding.card || binding.module
  const row = scope.querySelector('.ud-formily-item[data-form-field-id="desc"]')
  const node = row?.querySelector<HTMLTextAreaElement>('textarea') || row?.querySelector<HTMLInputElement>('input:not([type="search"])')
  if (!node) return
  const current = node.value.trim()
  if (current.includes(detail)) return
  setNativeValue(node, current ? `${current}；${detail}` : detail)
  node.dispatchEvent(new (ownerWindow(node).Event)('change', { bubbles: true, composed: true }))
}

async function pickMonth(input: HTMLInputElement, value: string, signal: AbortSignal): Promise<string | undefined> {
  const doc = ownerDocument(input)
  const [year, month] = value.split('-')
  const panel = () => [...doc.querySelectorAll(panelSelector)].find(node => visible(node) && !node.className.includes('-leave') &&
    ownerWindow(node).getComputedStyle(node).pointerEvents !== 'none')
  input.click()
  if (!await until(input, () => !!panel(), 2500, signal)) return 'date_panel_missing'
  const months = () => [...(panel()?.querySelectorAll(monthCellSelector) || [])]
  const years = () => [...(panel()?.querySelectorAll(yearCellSelector) || [])]
  const panelYear = () => /(\d{4})年/.exec((panel()?.textContent || '').replace(/\s+/g, ''))?.[1] || ''
  if (months().length && panelYear() !== year) {
    ;(panel()?.querySelector(rotateSelector) as HTMLElement | null)?.click()
    if (!await until(input, () => years().length > 0, 1500, signal)) return 'year_panel_missing'
  }
  if (!months().length) {
    for (let step = 0; step < 12 && !years().some(cell => (cell.textContent || '').trim() === year); step++) {
      const numbers = years().map(cell => Number((cell.textContent || '').trim())).filter(number => !Number.isNaN(number))
      const buttons = [...(panel()?.querySelectorAll(navSelector) || [])].filter(node => !node.className.includes('collapse')) as HTMLElement[]
      if (!numbers.length || buttons.length < 2) return 'date_out_of_range'
      ;(Number(year) < Math.min(...numbers) ? buttons[0] : buttons[1]).click()
      await pause(input, 320, signal)
    }
    const yearCell = years().find(cell => (cell.textContent || '').trim() === year)
    if (!yearCell) return 'date_out_of_range'
    ;(yearCell as HTMLElement).click()
    if (!await until(input, () => months().length > 0, 1500, signal)) return 'date_panel_missing'
  }
  const monthCell = months().find(cell => (cell.textContent || '').trim() === `${month}月`)
  if (!monthCell) return 'date_out_of_range'
  ;(monthCell as HTMLElement).click()
  if (!await until(input, () => !panel(), 1200, signal)) return 'date_panel_missing'
  return undefined
}

async function execute(root: ScanRoot, action: FillAction, signal: AbortSignal) {
  if (signal.aborted) return failed('operation_cancelled')
  const form = resumeForm(root)
  if (!form) return failed('unsafe_or_unavailable_control')
  if (action.type === 'add_record') {
    const before = scan(form)
    const binding = before.bindings.find(item => item.field.fieldId === action.fieldId)
    const sectionKey = binding?.field.name || ''
    const module = before.bindings.find(item => item.field.sectionId === sectionKey)?.module
    if (!module) return failed('unsafe_or_unavailable_control')
    const right = module.querySelector(':scope > .applyFormModuleWrapper-right')
    const cards = right ? [...right.querySelectorAll(cardSelector)] : []
    const button = cards.length
      ? [...cards[cards.length - 1].querySelectorAll(`${operateSelector} button`)].find(node => !node.className.includes('delete'))
      : right?.querySelector(emptyAddSelector)
    if (!button) {
      // 「没有实习经历」已勾选时没有添加按钮：取消门控会自动生成首张空白卡。
      const gate = right?.querySelector<HTMLInputElement>(`${gateSelector} input[type="checkbox"]`)
      if (!gate?.checked) return failed('unsafe_or_unavailable_control')
      ;(gate.closest('label') as HTMLElement | null)?.click()
      const opened = await until(module, () => (right ? right.querySelectorAll(cardSelector).length : 0) > cards.length, 4000, signal)
      return opened ? filled() : failed('record_not_added')
    }
    ;(button as HTMLElement).click()
    const grown = await until(module, () => (right ? right.querySelectorAll(cardSelector).length : 0) > cards.length, 4000, signal)
    return grown ? filled() : failed('record_not_added')
  }
  const binding = bindingFor(root, action.fieldId)
  if (!binding?.spec || !binding.writer) return failed('unsafe_or_unavailable_control')
  if (binding.field.occupied) return failed('existing_value_preserved')
  const written = writtenSet(root)
  // 失败时把本轮触碰过的输入恢复原值，避免半成品把整张卡标记成「已有内容」。
  const touched: TextControl[] = binding.writer === 'range' ? [...(binding.rangeInputs || [])]
    : binding.writer === 'search' ? [binding.searchInput || binding.node!].filter(Boolean) : binding.node ? [binding.node] : []
  const previous = touched.map(node => node.value)
  const restore = () => touched.forEach((node, index) => {
    if (node.value === previous[index]) return
    setNativeValue(node, previous[index])
    node.dispatchEvent(new (ownerWindow(node).Event)('change', { bubbles: true, composed: true }))
  })
  const abort = (reason: string) => { restore(); return failed(reason) }
  try {
    if (binding.writer === 'range') {
      const values = Array.isArray(action.value) ? action.value.map(String) : String(action.value).split(/\s*\/\s*|\s+至\s+/)
      if (values.length !== 2 || !binding.rangeInputs || binding.rangeInputs.length < 2) return abort('date_range_incomplete')
      for (const [index, value] of values.entries()) {
        const reason = await pickMonth(binding.rangeInputs[index], value, signal)
        if (reason) return abort(reason)
      }
      binding.rangeInputs.forEach(node => written.add(node))
    } else if (binding.writer === 'select' || binding.writer === 'type') {
      const reason = await writeSelect(binding, String(action.value), signal)
      if (reason) return abort(reason)
      if (binding.selector) written.add(binding.selector)
    } else if (binding.writer === 'search') {
      const reason = await writeSearch(binding, String(action.value), signal)
      if (reason && reason !== 'fallback_option') return abort(reason)
      touched.forEach(node => written.add(node))
      if (binding.selector) written.add(binding.selector)
      if (reason === 'fallback_option') {
        writeFallbackDetail(binding, String(action.value))
        const detail = (binding.card || binding.module).querySelector('.ud-formily-item[data-form-field-id="desc"] textarea')
        if (detail) written.add(detail)
      }
    } else {
      if (!binding.node) return abort('unsafe_or_unavailable_control')
      setNativeValue(binding.node, String(action.value))
      binding.node.dispatchEvent(new (ownerWindow(binding.node).Event)('change', { bubbles: true, composed: true }))
      await pause(binding.node, 120, signal)
      written.add(binding.node)
    }
  } catch (error) {
    if (signal.aborted) return abort('operation_cancelled')
    return abort(error instanceof Error && error.message === 'popup_not_closed' ? 'popup_not_closed' : 'unsupported_control')
  }
  if (!verify(root, action)) return abort('readback_mismatch')
  return filled()
}

function readValue(binding: Binding): string {
  if (binding.writer === 'select' || binding.writer === 'type') {
    const selected = binding.selector?.querySelector<HTMLElement>(selectedItemSelector)
    return (selected?.getAttribute('label') || selected?.getAttribute('title') || selected?.textContent || '').trim()
  }
  if (binding.writer === 'range') return (binding.rangeInputs || []).map(input => input.value).join(' / ')
  return binding.searchInput?.value ?? binding.node?.value ?? ''
}

function verify(root: ScanRoot, action: FillAction): boolean {
  if (action.type === 'add_record') {
    const form = resumeForm(root)
    if (!form) return false
    // 增栏后有些模块不再提供添加按钮，所以按区块定位模块，而不是按增栏字段。
    const sectionKey = action.fieldId.split(':')[1] || ''
    const module = scan(form, writtenSet(root)).bindings.find(item => item.field.sectionId === sectionKey)?.module
    const right = module?.querySelector(':scope > .applyFormModuleWrapper-right')
    return !!right && right.querySelectorAll(cardSelector).length > (action.recordIndex ?? 0)
  }
  const binding = bindingFor(root, action.fieldId)
  if (!binding?.writer) return false
  const current = readValue(binding)
  if (binding.writer === 'range') {
    const values = Array.isArray(action.value) ? action.value.map(String) : String(action.value).split(/\s*\/\s*|\s+至\s+/)
    return values.length === 2 && current === `${values[0]} / ${values[1]}`
  }
  if (binding.writer === 'search' && binding.spec?.fallbackOption && current === binding.spec.fallbackOption) {
    const detail = (binding.card || binding.module).querySelector<HTMLTextAreaElement>('.ud-formily-item[data-form-field-id="desc"] textarea')
    return !!detail?.value.includes(String(action.value))
  }
  const expected = String(action.value)
  if (binding.writer === 'textarea') return sameConfirmedLines(current, expected) || current === expected || current.startsWith(`${expected}；`)
  if (binding.writer === 'select' || binding.writer === 'type') return normalizeOptionText(current) === normalizeOptionText(expected) || sameRankingBucket(expected, current)
  // 候选缺失时会把原始值追加到描述后面，回读允许这一种由本轮写入产生的后缀。
  return current === expected || current.startsWith(`${expected}；`)
}

/** 供公司站路由注册的字节校招适配器。 */
export const bytedanceSiteAdapter: SiteAdapter = {
  platform, parser: 'bytedance-formily-ud-v2', detect: root => !!resumeForm(root), capture, plan, execute, verify,
}
