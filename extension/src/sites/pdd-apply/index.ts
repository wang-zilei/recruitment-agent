/** 拼多多投递流程页：分步渲染，只填当前步骤；不点保存、不点简历投递、不上传、不删除。 */
import type { FieldSnapshot, FillAction, FillPlan, PageSnapshot, Profile } from '@recruitment/contracts'
import { nativeWrite, visible, type ScanRoot } from '../../dom'
import { chooseAntSelect, chooseCascader, chooseMonth, chooseRadio, chooseRocketSelect, clean, closePopups, controlDisabled, controlOf, controlTypeOf, currentValue, documentOf, evidence, pause, rocketSelectValues, rowElements, rowLabel, rowRequired, same, scopeOf, until } from '../pdd/shared'
import { mappedValue, rowsFor, sectionItems, type ItemSpec, type MappingSection } from '../pdd/profile-mapping'
import type { SiteAdapter } from '../site-adapter'

const parser = 'pdd-apply-v1'
const occupied = 'pdd-apply:existing_value'
const occupiedRecord = 'pdd-apply:existing_record'
const addPrefix = 'pdd-apply:add'
/** 适配器新增或开始写入的记录保持可写，否则写完第一个字段后整条记录会被误判为用户数据。 */
const writableRecordsByRoot = new WeakMap<ScanRoot, Set<string>>()

type SectionSpec = MappingSection & {
  title: string
  entryLabel: string
  /** 附件必填或无来源的区块不新增记录。 */
  expandable?: boolean
  items: ItemSpec[]
}
type Unit = { field: FieldSnapshot; section: SectionSpec; spec: ItemSpec; row: HTMLElement; element: HTMLElement; recordIndex: number; recordOccupied: boolean }

const sections: Record<string, SectionSpec> = {
  basic: { key: 'basic', title: '基本信息', mode: 'single', entryLabel: '编辑', items: sectionItems.basic },
  certificate: { key: 'certificate', title: '个人证书', mode: 'records', canonicalGroup: 'certificates', entryLabel: '添加证书', expandable: false, items: sectionItems.certificate },
  education: { key: 'education', title: '教育经历', mode: 'records', canonicalGroup: 'education', entryLabel: '添加教育经历', expandable: true, items: sectionItems.education },
  language: { key: 'language', title: '语言能力', mode: 'records', canonicalGroup: 'languages', entryLabel: '添加语言能力', expandable: true, items: sectionItems.language },
  selfAssessment: { key: 'selfAssessment', title: '自我评价', mode: 'single', entryLabel: '添加自我评价', items: sectionItems.selfAssessment },
  account: { key: 'account', title: '社交账号', mode: 'records', entryLabel: '添加社交账号', expandable: false, items: sectionItems.account },
}

/** 步骤条文案到区块的映射；简历与作品上传只有上传控件，不进入填写范围。 */
const stepTitles: Record<string, string> = { 基本信息: 'basic', 个人证书: 'certificate', 教育经历: 'education', 语言能力: 'language', 自我评价: 'selfAssessment', 社交账号: 'account' }

function isApplyUrl(url: string): boolean {
  try {
    const parsed = new URL(url)
    return parsed.hostname === 'careers.pddglobalhr.com' && /^\/campus\/resume-apply\/?$/.test(parsed.pathname)
  } catch { return false }
}

/** 当前步骤 = 唯一被渲染的区块；active 样式是累积的，不能用来判断当前步骤。 */
function writableRecords(root: ScanRoot): Set<string> {
  const existing = writableRecordsByRoot.get(root)
  if (existing) return existing
  const created = new Set<string>()
  writableRecordsByRoot.set(root, created)
  return created
}

function currentBlock(root: ScanRoot): { section?: SectionSpec; container?: HTMLElement; title: string } {
  const scope = scopeOf(root)
  const basic = scope.querySelector<HTMLElement>('[class*="wrapper-base-info"]')
  if (basic && visible(basic)) return { section: sections.basic, container: basic, title: '基本信息' }
  const records = scope.querySelector<HTMLElement>('[class*="wrapper-education-experience"]')
  if (records && visible(records)) {
    const title = clean(records.querySelector('[class*="divider-title_title"]')?.textContent)
    return { section: sections[stepTitles[title] || ''], container: records, title }
  }
  return { title: '' }
}

function listOf(container: HTMLElement): HTMLElement {
  return container.querySelector<HTMLElement>('[class*="wrapper-education-experience_list"]') || container
}

/** 记录挂在 list 内的 form 里；隐藏的自我评价表单仍带标题，记录识别必须同时要求可见。 */
function recordNodes(container: HTMLElement): HTMLElement[] {
  const list = listOf(container)
  const scope = list.querySelector('form') || list
  return Array.from(scope.children).filter((child): child is HTMLElement => child instanceof HTMLElement && visible(child) && !!child.querySelector('[class*="wrapper-education-experience_title"]'))
}

function recordEditing(record: HTMLElement): boolean {
  return !!Array.from(record.querySelectorAll<HTMLElement>('[class*="wrapper-education-experience_saveBtn"]')).find(visible)
}

function blockEditing(container: HTMLElement): boolean {
  return !!Array.from(container.querySelectorAll<HTMLElement>('[class*="index_save"], [class*="wrapper-education-experience_saveBtn"]')).find(visible)
}

function entryControl(container: HTMLElement, section: SectionSpec): HTMLElement | undefined {
  const button = Array.from(container.querySelectorAll<HTMLElement>('button')).find(node => visible(node) && clean(node.textContent).includes(section.entryLabel))
  if (button) return button
  return Array.from(container.querySelectorAll<HTMLElement>('span, div'))
    .filter(node => visible(node) && clean(node.textContent) === section.entryLabel)
    .sort((left, right) => left.querySelectorAll('*').length - right.querySelectorAll('*').length)[0]
}

function fieldFor(scope: HTMLElement, spec: ItemSpec): { row: HTMLElement; element: HTMLElement } | undefined {
  for (const row of rowElements(scope)) {
    if (!same(rowLabel(row), spec.label)) continue
    const element = controlOf(row, spec.kind)
    if (element) return { row, element }
  }
  return undefined
}

/** 投递专属字段：职位信息、渠道与内推码在所有步骤都渲染，Web 简历没有对应事实。 */
function applyOnlyFields(root: ScanRoot): FieldSnapshot[] {
  const scope = scopeOf(root)
  const fields: FieldSnapshot[] = []
  const position = scope.querySelector<HTMLElement>('[class*="wrapper-position-info"]')
  if (position && visible(position)) {
    for (const [index, row] of rowElements(position).entries()) {
      const label = rowLabel(row)
      if (!label) continue
      fields.push({
        fieldId: `pdd-apply:position:${index}`, sectionId: 'position', recordIndex: 0, label, controlType: 'select',
        placeholder: '', name: `position${index}`, ariaLabel: '', required: rowRequired(row), currentValue: '', occupied: false,
        options: [], editable: false, framePath: [], sensitive: false, evidence: evidence(label, ['pdd-apply:no_profile_source']),
      })
    }
  }
  for (const [key, selector, label] of [['source', '[class*="index_source"]', '获取招聘信息渠道'], ['code', '[class*="index_code"]', '内推码']] as const) {
    const node = scope.querySelector<HTMLElement>(selector)
    if (!node || !visible(node)) continue
    fields.push({
      fieldId: `pdd-apply:${key}`, sectionId: key, recordIndex: 0, label, controlType: key === 'source' ? 'select' : 'text',
      placeholder: '', name: key, ariaLabel: '', required: false, currentValue: '', occupied: false,
      options: [], editable: false, framePath: [], sensitive: false, evidence: evidence(label, ['pdd-apply:no_profile_source']),
    })
  }
  return fields
}

function scan(root: ScanRoot): { units: Unit[]; fields: FieldSnapshot[]; groups: PageSnapshot['repeatableGroups']; sections: PageSnapshot['sections']; step: string } {
  const units: Unit[] = []
  const fields: FieldSnapshot[] = [...applyOnlyFields(root)]
  const groups: PageSnapshot['repeatableGroups'] = []
  const outputSections: PageSnapshot['sections'] = [{ sectionId: 'position', label: '职位信息', canonicalGroup: null }]
  const block = currentBlock(root)
  const { section, container } = block
  if (!section || !container) return { units, fields, groups, sections: outputSections, step: block.title }
  outputSections.push({ sectionId: section.key, label: section.title, canonicalGroup: section.canonicalGroup || null })
  const records = section.mode === 'records' ? recordNodes(container) : [container]
  const editing = section.mode === 'records' ? records.some(recordEditing) : blockEditing(container)
  if (section.canonicalGroup) {
    const entry = section.expandable === true ? entryControl(container, section) : undefined
    groups.push({ groupId: `pdd-apply:${section.key}`, sectionId: section.key, label: section.title, canonicalGroup: section.canonicalGroup, recordCount: records.length, addButtonId: entry ? `${addPrefix}:${section.key}` : null })
  }
  for (const [recordIndex, record] of records.entries()) {
    const scope = section.mode === 'records' ? record : container
    const recordIsEditing = section.mode === 'records' ? recordEditing(record) : editing
    if (section.mode === 'records' && !recordIsEditing) {
      // 展示态记录整条保护：只登记字段，不允许写入。
      for (const row of rowElements(scope)) {
        const spec = section.items.find(item => same(rowLabel(row), item.label))
        if (!spec) continue
        fields.push({
          fieldId: `pdd-apply:${section.key}:${recordIndex}:${spec.key}`, sectionId: section.key, recordIndex, label: spec.label,
          controlType: 'readonly', placeholder: '', name: spec.key, ariaLabel: '', required: rowRequired(row), currentValue: '',
          occupied: true, options: [], editable: false, framePath: [], sensitive: !!spec.sensitive, evidence: evidence(spec.label, [occupiedRecord]),
        })
      }
      continue
    }
    if (section.mode === 'single' && !recordIsEditing) continue
    const candidates = section.items.flatMap(spec => {
      const found = fieldFor(scope, spec)
      return found ? [{ spec, row: found.row, element: found.element }] : []
    })
    const anyOccupied = candidates.some(candidate => !!currentValue(candidate.element, candidate.spec.kind))
    const recordKey = `${section.key}:${recordIndex}`
    const writable = writableRecords(root)
    if (section.mode === 'records' && recordIsEditing && !anyOccupied) writable.add(recordKey)
    const recordOccupied = section.mode === 'records' && !writable.has(recordKey) && anyOccupied
    for (const candidate of candidates) {
      const { spec, row, element } = candidate
      const value = currentValue(element, spec.kind)
      const isDefault = !!spec.createDefault && same(value, spec.createDefault) && section.mode === 'single'
      const occupiedField = !!value && !isDefault
      const field: FieldSnapshot = {
        fieldId: `pdd-apply:${section.key}:${recordIndex}:${spec.key}`, sectionId: section.key, recordIndex, label: spec.label,
        controlType: controlTypeOf(spec.kind), placeholder: element.getAttribute('placeholder') || '', name: spec.key,
        ariaLabel: element.getAttribute('aria-label') || '', required: rowRequired(row), currentValue: '', occupied: occupiedField,
        options: [], editable: spec.kind !== 'file' && !controlDisabled(element), framePath: [], sensitive: !!spec.sensitive,
        evidence: evidence(spec.label, [occupiedRecord, occupied].filter((_, index) => index === 0 ? recordOccupied : occupiedField)),
      }
      units.push({ field, section, spec, row, element, recordIndex, recordOccupied })
      fields.push(field)
    }
  }
  const entry = entryControl(container, section)
  if (entry && (section.mode === 'records' ? section.expandable === true && !editing : !editing)) {
    const label = clean(entry.textContent) || section.entryLabel
    fields.push({
      fieldId: `${addPrefix}:${section.key}`, sectionId: section.key, recordIndex: records.length, label,
      controlType: 'text', placeholder: '', name: section.canonicalGroup || section.key, ariaLabel: '', required: false, currentValue: '', occupied: false,
      options: [], editable: true, framePath: [], sensitive: false, semanticRole: 'add_record', evidence: evidence(label, ['pdd-apply:add_record']),
    })
  }
  return { units, fields, groups, sections: outputSections, step: block.title }
}

function capture(root: ScanRoot): PageSnapshot {
  const result = scan(root)
  const document = documentOf(root)
  return {
    snapshotVersion: 1, capturedAt: new Date().toISOString(),
    page: { platform: 'pdd', url: document.URL, hostname: new URL(document.URL).hostname, title: document.title },
    sections: result.sections, fields: result.fields, repeatableGroups: result.groups, iframes: [],
  }
}

function push(actions: FillAction[], field: FieldSnapshot, type: FillAction['type'], value: string | string[], source: FillAction['source'], expected?: string) {
  actions.push({
    actionId: `${type}:${field.fieldId}`, fieldId: field.fieldId, type, value, source, confidence: 1,
    recordIndex: field.recordIndex, ...(expected ? { expected: { text: expected } } : {}),
  })
}

function plan(snapshot: PageSnapshot, profile: Profile): FillPlan {
  const actions: FillAction[] = []
  const manualFields: FillPlan['manualFields'] = []
  const manual = (field: FieldSnapshot, reason: string) => manualFields.push({ fieldId: field.fieldId, reason })
  for (const field of snapshot.fields) {
    if (field.semanticRole) continue
    if (field.sectionId === 'position' || field.sectionId === 'source' || field.sectionId === 'code') { manual(field, 'no_profile_source'); continue }
    const section = sections[field.sectionId]
    if (!section) { manual(field, 'unsupported_control'); continue }
    const spec = section.items.find(item => item.key === field.fieldId.split(':').at(-1))
    if (!spec) { manual(field, 'unsupported_control'); continue }
    if (field.evidence?.controlSignals.includes(occupiedRecord)) { manual(field, 'existing_record_preserved'); continue }
    if (!field.editable) { manual(field, spec.manualReason || 'unsafe_or_unavailable_control'); continue }
    if (field.occupied) { manual(field, 'existing_value_preserved'); continue }
    if (spec.manualReason) { manual(field, spec.manualReason); continue }
    const mapped = mappedValue(profile, section, spec, field.recordIndex)
    if (!mapped) { manual(field, 'missing_confirmed_fact'); continue }
    if (mapped.reason) { manual(field, mapped.reason); continue }
    const text = Array.isArray(mapped.value) ? mapped.value[0] : mapped.value
    if (spec.kind === 'text' || spec.kind === 'textarea') {
      if (spec.maxLength && text.length > spec.maxLength) { manual(field, 'value_too_long'); continue }
      if (spec.kind !== 'textarea' && /[\r\n]/.test(text)) { manual(field, 'unsupported_control'); continue }
      push(actions, field, 'set_text', mapped.value, mapped.source, text)
    } else if (spec.kind === 'month') push(actions, field, 'set_date', mapped.value, mapped.source, text)
    else if (spec.kind === 'radio') push(actions, field, 'choose_radio', mapped.value, mapped.source, text)
    else if (spec.kind === 'cascader') push(actions, field, 'select_option', mapped.value, mapped.source, Array.isArray(mapped.value) ? mapped.value.join('/') : text)
    else push(actions, field, 'select_option', mapped.value, mapped.source, text)
  }
  for (const field of snapshot.fields) {
    if (field.semanticRole !== 'add_record') continue
    const section = sections[field.sectionId]
    if (!section) continue
    if (section.mode === 'records') {
      const group = snapshot.repeatableGroups.find(item => item.addButtonId === field.fieldId)
      if (!group) continue
      const wanted = section.expandable === true ? Math.min(rowsFor(profile, section).length, 10) : 0
      if (wanted <= group.recordCount) continue
    }
    actions.push({
      actionId: `add:${field.fieldId}`, fieldId: field.fieldId, type: 'add_record', value: '',
      source: { type: 'rule' }, confidence: 1, recordIndex: field.recordIndex, groupId: `pdd-apply:${section.key}`, waitFor: 'record_count',
    })
  }
  // 分步页面永不生成保存动作：保存由用户点击，插件只负责把当前步骤填到可保存。
  return { status: 'values_ready', modelMode: 'rules', actions, manualFields }
}

function resolved(root: ScanRoot, fieldId: string): Unit | undefined {
  return scan(root).units.find(unit => unit.field.fieldId === fieldId)
}

async function addRecord(root: ScanRoot, action: FillAction, signal: AbortSignal) {
  const section = sections[action.fieldId.startsWith(`${addPrefix}:`) ? action.fieldId.slice(addPrefix.length + 1) : '']
  const block = currentBlock(root)
  const container = block.container
  if (!section || !container || block.section?.key !== section.key) return { status: 'failed' as const, verified: false, reason: 'pdd_apply_add_precondition_failed' }
  const button = entryControl(container, section)
  if (!button) return { status: 'failed' as const, verified: false, reason: 'record_add_unavailable' }
  const before = section.mode === 'records' ? recordNodes(container).length : 0
  const hadEditing = section.mode === 'records' ? recordNodes(container).some(recordEditing) : blockEditing(container)
  const view = ownerWindowOf(button)
  for (const type of ['mousedown', 'mouseup', 'click']) button.dispatchEvent(new view.MouseEvent(type, { bubbles: true, cancelable: true, view, button: 0 }))
  // 点击后页面会重渲染，必须重新解析当前区块，不能持有旧容器。
  const changed = await until(button, () => {
    const now = currentBlock(root)
    if (!now.container || now.section?.key !== section.key) return false
    if (section.mode === 'records') return recordNodes(now.container).length > before
    return !hadEditing && blockEditing(now.container)
  }, 3000, signal)
  if (!changed) return { status: 'failed' as const, verified: false, reason: 'record_not_added' }
  if (section.mode === 'records') writableRecords(root).add(`${section.key}:${before}`)
  await pause(button, 200, signal)
  return { status: 'filled' as const, verified: true, reason: 'verified' }
}

function ownerWindowOf(node: Node): Window & typeof globalThis {
  const document = node.nodeType === 9 ? node as Document : node.ownerDocument!
  return document.defaultView as Window & typeof globalThis
}

async function execute(root: ScanRoot, action: FillAction, signal: AbortSignal) {
  if (signal.aborted) return { status: 'failed' as const, verified: false, reason: 'operation_cancelled' }
  if (action.type === 'add_record') return addRecord(root, action, signal)
  if (action.type === 'save_record') return { status: 'failed' as const, verified: false, reason: 'save_not_allowed_on_apply_flow' }
  const unit = resolved(root, action.fieldId)
  if (!unit || !unit.field.editable) return { status: 'failed' as const, verified: false, reason: 'unsafe_or_unavailable_control' }
  if (unit.recordOccupied) return { status: 'failed' as const, verified: false, reason: 'existing_record_preserved' }
  const existing = currentValue(unit.element, unit.spec.kind)
  const isPageDefault = !!unit.spec.createDefault && same(existing, unit.spec.createDefault) && unit.section.mode === 'single'
  if (existing && !isPageDefault) return { status: 'failed' as const, verified: false, reason: 'existing_value_preserved' }
  const values = Array.isArray(action.value) ? action.value.map(String) : [String(action.value)]
  const fresh = () => resolved(root, action.fieldId)
  const readValue = () => { const now = fresh(); return now ? currentValue(now.element, now.spec.kind) : '' }
  const readValues = () => { const now = fresh(); return now ? rocketSelectValues(now.element) : [] }
  const document = documentOf(unit.element)
  try {
    closePopups(document)
    await pause(unit.element, 60, signal)
    if (action.type === 'set_text' && (unit.spec.kind === 'text' || unit.spec.kind === 'textarea')) {
      const element = unit.element as HTMLInputElement | HTMLTextAreaElement
      if (element.maxLength > 0 && values[0].length > element.maxLength) throw new Error('value_too_long')
      nativeWrite(element, values[0])
    } else if (action.type === 'select_option' && unit.spec.kind === 'ant_select') await chooseAntSelect(unit.element, values[0], signal, readValue)
    else if (action.type === 'select_option' && (unit.spec.kind === 'rocket_select' || unit.spec.kind === 'rocket_multi')) await chooseRocketSelect(unit.element, values, signal, readValues)
    else if (action.type === 'select_option' && unit.spec.kind === 'cascader') await chooseCascader(unit.element, values, signal, readValue)
    else if (action.type === 'set_date' && unit.spec.kind === 'month') await chooseMonth(unit.element, values[0], signal, readValue)
    else if (action.type === 'choose_radio' && unit.spec.kind === 'radio') await chooseRadio(unit.element, values[0], signal, readValue)
    else throw new Error('unsupported_action')
    await pause(unit.element, 160, signal)
    // 页面校验错误也算失败：写入值被页面拒绝时不能算成功。
    if (unit.row.querySelector('.ant-form-explain, .ant-form-item-has-error, .rocket-form-field-item-error')) {
      closePopups(document)
      return { status: 'failed' as const, verified: false, reason: 'page_validation_error' }
    }
    if (verify(root, action)) return { status: 'filled' as const, verified: true, reason: 'verified' }
    closePopups(document)
    return { status: 'failed' as const, verified: false, reason: 'readback_mismatch' }
  } catch (error) {
    closePopups(document)
    return { status: 'failed' as const, verified: false, reason: error instanceof Error ? error.message : 'write_failed' }
  }
}

function verify(root: ScanRoot, action: FillAction): boolean {
  if (action.type === 'add_record') {
    const section = sections[action.fieldId.startsWith(`${addPrefix}:`) ? action.fieldId.slice(addPrefix.length + 1) : '']
    const block = currentBlock(root)
    if (!section || !block.container || block.section?.key !== section.key) return false
    if (section.mode === 'records') return recordNodes(block.container).length >= (action.recordIndex || 0) + 1
    return blockEditing(block.container)
  }
  const unit = resolved(root, action.fieldId)
  if (!unit) return false
  const values = Array.isArray(action.value) ? action.value.map(String) : [String(action.value)]
  if (unit.spec.kind === 'rocket_multi') {
    const current = rocketSelectValues(unit.element)
    return values.every(value => current.some(item => same(item, value)))
  }
  if (unit.spec.kind === 'cascader') return same(currentValue(unit.element, 'cascader'), values.join('/'))
  return same(currentValue(unit.element, unit.spec.kind), values[0])
}

/** 分步页面：返回当前可填状态标识，变化时由运行时继续填写下一步。 */
function stepKey(root: ScanRoot): string | null {
  const block = currentBlock(root)
  if (!block.section || !block.container) return null
  const records = block.section.mode === 'records' ? recordNodes(block.container) : []
  const editingIndex = records.findIndex(recordEditing)
  const editing = block.section.mode === 'records' ? editingIndex : (blockEditing(block.container) ? 0 : -1)
  return `${block.section.key}|${records.length}|${editing}`
}

/** 拼多多投递流程页专用适配器；URL 或结构不匹配时不降级到通用层。 */
export const pddApplySiteAdapter: SiteAdapter = {
  platform: 'pdd',
  parser,
  refreshAfterWrite: true,
  stepKey,
  detect: root => {
    const document = documentOf(root)
    if (!isApplyUrl(document.URL)) return false
    const scope = scopeOf(root)
    if (!scope.querySelector('[class*="index_steps"]')) return false
    return !!scope.querySelector('[class*="wrapper-base-info"], [class*="wrapper-education-experience"]')
  },
  capture,
  plan,
  execute,
  verify,
  dispose: root => { writableRecordsByRoot.delete(root) },
}
