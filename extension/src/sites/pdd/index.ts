/** 拼多多校园招聘简历页：antd v4 + rocket 混合控件按记录采集与保存；不执行上传、门控切换、删除与任何提交。 */
import type { FieldSnapshot, FillAction, FillPlan, PageSnapshot, Profile, RepeatableKey } from '@recruitment/contracts'
import { normalizeOptionText, sameConfirmedLines, sameRankingBucket } from '@recruitment/profile'
import { nativeWrite, ownerWindow, visible, type ScanRoot } from '../../dom'
import { safeField } from '../../safety'
import { antSelectValue, chooseAntSelect, chooseCascader, chooseMonth, chooseRadio, chooseRocketSelect, clean, closePopups, controlDisabled, controlOf, controlTypeOf, currentValue, documentOf, evidence, pause, pointer, rocketSelectValues, rowElements, rowLabel, rowRequired, same, scopeOf, until } from './shared'
import { basicFact, highestEducation, joinedList, mapAlias, mappedValue, rowsFor, sectionItems, type ItemSpec, type MappingSection, type RowEntry, type Transform } from './profile-mapping'
import type { SiteAdapter } from '../site-adapter'

const parser = 'pdd-rocket-v1'
const occupied = 'pdd:existing_value'
const occupiedRecord = 'pdd:existing_record'
const addPrefix = 'pdd:add'
/** 记录节点会重绘；只在同一区块续接从空表单开始、经回读确认的写入。 */
const verifiedDrafts = new WeakMap<HTMLElement, Map<number, Map<string, FillAction>>>()
const draftStoragePrefix = 'pdd:adapter-draft'

/** antd 月面板用中文月份名，真实页面没有「9月」这种写法。 */

type SectionSpec = MappingSection & {
  title: string
  rootSelector: string
  /** 结构入口按钮文案：新增记录或进入编辑态。 */
  entryLabel?: string
  /** 是否允许适配器新增记录；上传必填或无来源的区块不新增。 */
  expandable?: boolean
  /** 记录级保存按钮归属：section 表示区块级，record 表示每条记录各自保存。 */
  saveScope: 'section' | 'record'
  /** 条件记录门控；位于记录列表外，必须先写门控再重新采集记录。 */
  gate?: ItemSpec
  /** 仅文件上传的区块：只登记人工字段，不进入编辑、增栏或保存。 */
  captureOnly?: boolean
  items: ItemSpec[]
}
type Unit = {
  field: FieldSnapshot
  section: SectionSpec
  spec: ItemSpec
  row: HTMLElement
  element: HTMLElement
  recordIndex: number
  recordOccupied: boolean
}


const sections: SectionSpec[] = [
  { key: 'basic', title: '基本信息', rootSelector: '#basic', mode: 'single', entryLabel: '编辑', saveScope: 'section', items: sectionItems.basic },
  { key: 'certificate', title: '个人证书', rootSelector: '#certificate', mode: 'records', canonicalGroup: 'certificates', entryLabel: '添加证书', expandable: false, saveScope: 'record', items: sectionItems.certificate },
  { key: 'education', title: '教育经历', rootSelector: '#education', mode: 'records', canonicalGroup: 'education', entryLabel: '添加教育经历', expandable: true, saveScope: 'record', items: sectionItems.education },
  { key: 'language', title: '语言能力', rootSelector: '#language', mode: 'records', canonicalGroup: 'languages', entryLabel: '添加语言能力', expandable: true, saveScope: 'record', gate: sectionItems.languageGate[0], items: sectionItems.language },
  { key: 'selfAssessment', title: '自我评价', rootSelector: '#selfAssessment', mode: 'single', entryLabel: '添加自我评价', saveScope: 'section', items: sectionItems.selfAssessment },
  { key: 'account', title: '社交账号', rootSelector: '#account', mode: 'records', entryLabel: '添加社交账号', expandable: false, saveScope: 'record', items: sectionItems.account },
  { key: 'resume', title: '简历上传', rootSelector: '#resume', mode: 'single', saveScope: 'section', captureOnly: true, items: sectionItems.resume },
  { key: 'workFile', title: '作品上传', rootSelector: '#workFile', mode: 'single', saveScope: 'section', captureOnly: true, items: sectionItems.workFile },
]

const sectionByKey = new Map(sections.map(section => [section.key, section]))

/** 附件必填或无来源的区块永不增栏，避免产生无法保存的半成品记录。 */
function targetCount(profile: Profile, section: SectionSpec): number {
  if (!section.canonicalGroup || section.expandable !== true) return 0
  return Math.min(rowsFor(profile, section).length, 10)
}

function isResumeUrl(url: string): boolean {
  try {
    const parsed = new URL(url)
    return parsed.hostname === 'careers.pddglobalhr.com' && /^\/campus\/personal-center\/resume-detail\/?$/.test(parsed.pathname)
  } catch { return false }
}


function draftKey(section: SectionSpec, recordIndex: number): string {
  return `${draftStoragePrefix}:${section.key}:${recordIndex}`
}

/** 适配器创建的未保存记录跨 runtime 仍可继续保存；只存布尔标记，不存页面值。 */
function hasDraftMarker(root: ScanRoot, section: SectionSpec, recordIndex: number): boolean {
  try { return ownerWindow(root).localStorage.getItem(draftKey(section, recordIndex)) === '1' } catch { return false }
}

function markDraft(root: ScanRoot, section: SectionSpec, recordIndex: number) {
  try { ownerWindow(root).localStorage.setItem(draftKey(section, recordIndex), '1') } catch { /* state remains in memory */ }
}

function clearDraft(root: ScanRoot, section: SectionSpec, recordIndex: number) {
  try { ownerWindow(root).localStorage.removeItem(draftKey(section, recordIndex)) } catch { /* no-op */ }
}

function sectionRoot(root: ScanRoot, section: SectionSpec): HTMLElement | undefined {
  return scopeOf(root).querySelector<HTMLElement>(section.rootSelector) || undefined
}

function listOf(container: HTMLElement): HTMLElement {
  return container.querySelector<HTMLElement>('[class*="wrapper-education-experience_list"]') || container
}

/** 记录挂在 list 内的 form 里；六个区块共用同一套 CSS 模块类名前缀，只能靠「含标题的可见直接子节点」识别。 */
function recordNodes(root: ScanRoot, section: SectionSpec): HTMLElement[] {
  const container = sectionRoot(root, section)
  if (!container) return []
  const list = listOf(container)
  const scope = list.querySelector('form') || list
  return Array.from(scope.children).filter((child): child is HTMLElement => {
    if (!(child instanceof HTMLElement) || !visible(child)) return false
    return !!child.querySelector('[class*="wrapper-education-experience_title"]')
  })
}

function recordEditing(record: HTMLElement): boolean {
  return !!record.querySelector('[class*="wrapper-education-experience_saveBtn"]')
}






/** rocket 选项把标签放在 label 属性里，文本还拼了说明文案，匹配必须优先用属性。 */






/** 结构入口按钮：单记录区块是「编辑/添加」，记录区块是「添加X」。 */
function entryControl(root: ScanRoot, section: SectionSpec): HTMLElement | undefined {
  const container = sectionRoot(root, section)
  if (!container || !section.entryLabel) return undefined
  const wanted = section.entryLabel
  const button = Array.from(container.querySelectorAll<HTMLElement>('button')).find(node => visible(node) && clean(node.textContent).includes(wanted))
  if (button) return button
  // 文案相同的包裹层和叶子节点并存时，取后代最少的那个，避免点在外层容器上。
  return Array.from(container.querySelectorAll<HTMLElement>('span, div'))
    .filter(node => visible(node) && clean(node.textContent) === wanted)
    .sort((left, right) => left.querySelectorAll('*').length - right.querySelectorAll('*').length)[0]
}

function saveControl(scope: HTMLElement, section: SectionSpec): HTMLElement | undefined {
  if (section.saveScope === 'section') {
    return Array.from(scope.querySelectorAll<HTMLElement>('[class*="index_save"], span, button'))
      .find(node => visible(node) && clean(node.textContent) === '保存' && !node.querySelector('span,button')) || undefined
  }
  return Array.from(scope.querySelectorAll<HTMLElement>('[class*="wrapper-education-experience_saveBtn"] span'))
    .find(node => visible(node) && clean(node.textContent) === '保存') || undefined
}

function fieldFor(scope: HTMLElement, spec: ItemSpec): { row: HTMLElement; element: HTMLElement } | undefined {
  if (spec.selector) {
    const element = scope.querySelector<HTMLElement>(spec.selector)
    if (element && visible(element)) return { row: element.closest<HTMLElement>('.ant-row.ant-form-item') || element, element }
  }
  for (const row of rowElements(scope)) {
    if (!same(rowLabel(row), spec.label)) continue
    const element = controlOf(row, spec.kind)
    if (element) return { row, element }
  }
  return undefined
}

function scan(root: ScanRoot): { units: Unit[]; fields: FieldSnapshot[]; groups: PageSnapshot['repeatableGroups']; sections: PageSnapshot['sections'] } {
  const units: Unit[] = []
  const fields: FieldSnapshot[] = []
  const groups: PageSnapshot['repeatableGroups'] = []
  const outputSections: PageSnapshot['sections'] = []
  for (const section of sections) {
    const container = sectionRoot(root, section)
    if (!container || !visible(container)) continue
    outputSections.push({ sectionId: section.key, label: section.title, canonicalGroup: section.canonicalGroup || null })
    if (section.captureOnly) {
      for (const spec of section.items) {
        fields.push({
          fieldId: `pdd:${section.key}:0:${spec.key}`, sectionId: section.key, recordIndex: 0, label: spec.label,
          controlType: 'file', placeholder: '', name: spec.key, ariaLabel: '', required: false, currentValue: '',
          occupied: false, options: [], editable: false, framePath: [], sensitive: false, evidence: evidence(spec.label, ['pdd:file_manual']),
        })
      }
      continue
    }
    const records = section.mode === 'records' ? recordNodes(root, section) : [container]
    if (section.gate) {
      const found = fieldFor(container, section.gate)
      if (found) {
        const value = currentValue(found.element, section.gate.kind)
        const field: FieldSnapshot = {
          fieldId: `pdd:${section.key}:0:${section.gate.key}`, sectionId: section.key, recordIndex: 0, label: section.gate.label,
          controlType: controlTypeOf(section.gate.kind), placeholder: '', name: section.gate.key, ariaLabel: '',
          required: false, currentValue: '', occupied: !!value, options: [], editable: !controlDisabled(found.element),
          framePath: [], sensitive: false, semanticRole: 'record_gate', evidence: evidence(section.gate.label, ['pdd:record_gate']),
        }
        units.push({ field, section, spec: section.gate, row: found.row, element: found.element, recordIndex: 0, recordOccupied: false })
        fields.push(field)
      }
    }
    if (section.canonicalGroup) {
      const entry = section.expandable === true ? entryControl(root, section) : undefined
      groups.push({ groupId: `pdd:${section.key}`, sectionId: section.key, label: section.title, canonicalGroup: section.canonicalGroup, recordCount: records.length, addButtonId: entry ? `${addPrefix}:${section.key}` : null })
    }
    for (const [recordIndex, record] of records.entries()) {
      const scope = section.mode === 'records' ? record : container
      const editing = section.mode === 'records' ? recordEditing(record) : !!saveControl(container, section)
      const writes = verifiedDrafts.get(container)?.get(recordIndex)
      if (!editing) verifiedDrafts.get(container)?.delete(recordIndex)
      const adapterDraft = !!writes || (section.mode === 'records' && hasDraftMarker(root, section, recordIndex))
      // 单记录区块未进入编辑态时只暴露结构入口，避免把展示态文本误报成人工字段。
      if (section.mode === 'single' && !editing) continue
      if (section.mode === 'records' && !editing) {
        // 展示态记录整条保护：只登记字段，不允许写入。
        for (const row of rowElements(scope)) {
          const spec = section.items.find(item => same(rowLabel(row), item.label))
          if (!spec) continue
          fields.push({
            fieldId: `pdd:${section.key}:${recordIndex}:${spec.key}`, sectionId: section.key, recordIndex, label: spec.label,
            controlType: 'readonly', placeholder: '', name: spec.key, ariaLabel: '', required: rowRequired(row), currentValue: '',
            occupied: true, options: [], editable: false, framePath: [], sensitive: !!spec.sensitive, evidence: evidence(spec.label, [occupiedRecord]),
          })
        }
        continue
      }
      const candidates = section.items.flatMap(spec => {
        const found = fieldFor(scope, spec)
        return found ? [{ spec, row: found.row, element: found.element }] : []
      })
      const isDefaultValue = (spec: ItemSpec, value: string) => !!spec.createDefault && same(value, spec.createDefault)
      const anyOccupied = candidates.some(candidate => {
        const value = currentValue(candidate.element, candidate.spec.kind)
        return !!value && !isDefaultValue(candidate.spec, value) && !writes?.has(`pdd:${section.key}:${recordIndex}:${candidate.spec.key}`)
          && !(section.mode === 'single' && controlDisabled(candidate.element))
      })
      // 旧值只限制保存，不限制按序号覆盖。绑定的只读手机不算旧草稿。
      const recordOccupied = anyOccupied
      for (const candidate of candidates) {
        const { spec, row, element } = candidate
        const value = currentValue(element, spec.kind)
        // 页面预置默认值不算占用：单记录区块的表单默认值，以及适配器自己新增记录里的预置语种。
        const occupiedField = !!value && !isDefaultValue(spec, value)
        const signals = [occupiedRecord, occupied].filter((_, index) => index === 0 ? recordOccupied : occupiedField)
        const field: FieldSnapshot = {
          fieldId: `pdd:${section.key}:${recordIndex}:${spec.key}`, sectionId: section.key, recordIndex, label: spec.label,
          controlType: controlTypeOf(spec.kind), placeholder: element.getAttribute('placeholder') || '', name: spec.key,
          ariaLabel: element.getAttribute('aria-label') || '', required: rowRequired(row), currentValue: '', occupied: occupiedField,
          options: [], editable: editing && spec.kind !== 'file' && !controlDisabled(element) && !(['text', 'textarea'].includes(spec.kind) && element.hasAttribute('readonly')), framePath: [],
          sensitive: !!spec.sensitive, evidence: evidence(spec.label, signals),
        }
        units.push({ field, section, spec, row, element, recordIndex, recordOccupied })
        fields.push(field)
      }
      const save = editing ? saveControl(scope, section) : undefined
      if (save) {
        fields.push({
          fieldId: `pdd:${section.key}:${recordIndex}:save`, sectionId: section.key, recordIndex, label: '保存',
          controlType: 'text', placeholder: '', name: 'save', ariaLabel: '', required: false, currentValue: '', occupied: false,
          options: [], editable: true, framePath: [], sensitive: false, semanticRole: 'save_record',
          evidence: evidence('保存', ['pdd:save_record', ...(recordOccupied ? [occupiedRecord] : []), ...(adapterDraft ? ['pdd:adapter_draft'] : [])]),
        })
      }
    }
    const entry = entryControl(root, section)
    const entryAvailable = entry && (section.mode === 'records' ? section.expandable === true : true)
    if (entry && entryAvailable) {
      const label = clean(entry.textContent) || section.entryLabel || '添加记录'
      fields.push({
        fieldId: `${addPrefix}:${section.key}`, sectionId: section.key, recordIndex: records.length, label,
        controlType: 'text', placeholder: '', name: section.canonicalGroup || section.key, ariaLabel: '', required: false, currentValue: '', occupied: false,
        options: [], editable: true, framePath: [], sensitive: false, semanticRole: 'add_record', evidence: evidence(label, ['pdd:add_record']),
      })
    }
  }
  return { units, fields, groups, sections: outputSections }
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

function push(actions: FillAction[], field: FieldSnapshot, type: FillAction['type'], value: string | string[], source: FillAction['source'], expected?: string, mappingTier?: FillAction['mappingTier']) {
  actions.push({
    actionId: `${type}:${field.fieldId}`, fieldId: field.fieldId, type, value, source, confidence: 1,
    recordIndex: field.recordIndex, ...(expected ? { expected: { text: expected } } : {}), ...(mappingTier ? { mappingTier } : {}),
  })
}

function plan(snapshot: PageSnapshot, profile: Profile): FillPlan {
  const actions: FillAction[] = []
  const manualFields: FillPlan['manualFields'] = []
  const manual = (field: FieldSnapshot, reason: string) => manualFields.push({ fieldId: field.fieldId, reason })
  const plannedScopes = new Set<string>()
  const blockedScopes = new Set<string>()
  for (const field of snapshot.fields) {
    if (field.semanticRole !== 'record_gate') continue
    const section = sectionByKey.get(field.sectionId)
    if (!section?.gate) continue
    if (!safeField(field)) { manual(field, 'unsafe_or_unavailable_control'); continue }
    if (section.key !== 'language' || profile.languages.length === 0) { manual(field, 'missing_confirmed_fact'); continue }
    actions.push({
      actionId: `gate:${field.fieldId}`, fieldId: field.fieldId, type: 'choose_radio', value: '是',
      source: { type: 'derived', path: 'derived.hasLanguage', inputPaths: ['languages[]'] }, confidence: 1,
      recordIndex: 0, purpose: 'record_gate', waitFor: 'record_details',
    })
  }
  for (const field of snapshot.fields) {
    if (field.semanticRole) continue
    const section = sectionByKey.get(field.sectionId)
    if (!section) { manual(field, 'unsupported_control'); continue }
    const spec = section.items.find(item => item.key === field.fieldId.split(':').at(-1))
    if (!spec) { manual(field, 'unsupported_control'); continue }
    const scopeKey = `${field.sectionId}:${field.recordIndex}`
    if (field.controlType === 'readonly') { manual(field, 'not_editable'); continue }
    if (field.evidence?.controlSignals.includes(occupiedRecord)) blockedScopes.add(scopeKey)
    // 页面禁用且已有值的必填字段（例如已绑定手机号）已经满足要求，不阻断保存。
    if (!safeField(field)) { manual(field, spec.manualReason || 'unsafe_or_unavailable_control'); if (field.required && !field.occupied) blockedScopes.add(scopeKey); continue }
    if (spec.manualReason) { manual(field, spec.manualReason); if (field.required) blockedScopes.add(scopeKey); continue }
    const mapped = mappedValue(profile, section, spec, field.recordIndex)
    if (!mapped) { manual(field, 'missing_confirmed_fact'); if (field.required) blockedScopes.add(scopeKey); continue }
    if (mapped.reason) { manual(field, mapped.reason); if (field.required) blockedScopes.add(scopeKey); continue }
    const text = Array.isArray(mapped.value) ? mapped.value[0] : mapped.value
    if (spec.kind === 'text' || spec.kind === 'textarea') {
      if (spec.maxLength && text.length > spec.maxLength) { manual(field, 'value_too_long'); if (field.required) blockedScopes.add(scopeKey); continue }
      if (spec.kind !== 'textarea' && /[\r\n]/.test(text)) { manual(field, 'unsupported_control'); if (field.required) blockedScopes.add(scopeKey); continue }
      push(actions, field, 'set_text', mapped.value, mapped.source, text, mapped.mappingTier)
    } else if (spec.kind === 'month') push(actions, field, 'set_date', mapped.value, mapped.source, text, mapped.mappingTier)
    else if (spec.kind === 'radio') push(actions, field, 'choose_radio', mapped.value, mapped.source, text, mapped.mappingTier)
    else if (spec.kind === 'cascader') push(actions, field, 'select_option', mapped.value, mapped.source, Array.isArray(mapped.value) ? mapped.value.join('/') : text, mapped.mappingTier)
    else push(actions, field, 'select_option', mapped.value, mapped.source, text, mapped.mappingTier)
    plannedScopes.add(scopeKey)
  }
  for (const field of snapshot.fields) {
    if (field.semanticRole !== 'save_record') continue
    const scopeKey = `${field.sectionId}:${field.recordIndex}`
    const section = sectionByKey.get(field.sectionId)
    if (!field.editable || !section || !plannedScopes.has(scopeKey) || blockedScopes.has(scopeKey)) continue
    if (section.mode === 'records' && field.recordIndex >= targetCount(profile, section)) continue
    if (field.evidence?.controlSignals.includes(occupiedRecord)) continue
    if (!field.evidence?.controlSignals.includes('pdd:adapter_draft') && snapshot.fields.some(item => item.sectionId === field.sectionId && item.recordIndex === field.recordIndex && !item.semanticRole && item.editable && item.occupied)) continue
    actions.push({
      actionId: `save:${field.fieldId}`, fieldId: field.fieldId, type: 'save_record', value: '',
      source: { type: 'rule' }, confidence: 1, recordIndex: field.recordIndex, groupId: `pdd:${field.sectionId}`,
    })
  }
  for (const field of snapshot.fields) {
    if (field.semanticRole !== 'add_record') continue
    const section = sectionByKey.get(field.sectionId)
    if (!section) continue
    if (section.mode === 'records') {
      const group = snapshot.repeatableGroups.find(item => item.addButtonId === field.fieldId)
      if (!group) continue
      const wanted = targetCount(profile, section)
      if (wanted <= group.recordCount) continue
      // 页面在有编辑态记录时拒绝新增，因此必须先保存完当前记录。
      const editing = snapshot.fields.some(item => item.sectionId === section.key && item.semanticRole === 'save_record')
      if (editing) continue
      actions.push({
        actionId: `add:${group.groupId}:${group.recordCount}`, fieldId: field.fieldId, type: 'add_record', value: '',
        source: { type: 'rule' }, confidence: 1, groupId: group.groupId, recordIndex: group.recordCount, waitFor: 'record_count',
      })
    } else {
      const hasSave = snapshot.fields.some(item => item.sectionId === section.key && item.semanticRole === 'save_record')
      if (hasSave) continue
      actions.push({
        actionId: `add:pdd:${section.key}`, fieldId: field.fieldId, type: 'add_record', value: '',
        source: { type: 'rule' }, confidence: 1, recordIndex: 0, waitFor: 'record_count',
      })
    }
  }
  const recordTasks = snapshot.repeatableGroups.map(group => {
    const section = sectionByKey.get(group.sectionId)!
    return { groupId: group.groupId, canonicalGroup: group.canonicalGroup, targetCount: targetCount(profile, section) }
  })
  return { status: 'values_ready', modelMode: 'rules', actions, manualFields, recordTasks }
}

function resolved(root: ScanRoot, fieldId: string): Unit | undefined {
  return scan(root).units.find(unit => unit.field.fieldId === fieldId)
}


type Live = () => Unit | undefined


/** rocket-select 的搜索输入在点开后才可写；学校必须点选候选，自由输入不会落值。 */


/** 年面板一次只显示一个年代，必须按年代箭头逐步逼近目标年份。 */



/** 保存前必须确认本记录必填已解且没有错误态，避免点一次注定失败的保存。 */
function scopeReadyForSave(scope: HTMLElement): boolean {
  for (const row of rowElements(scope)) {
    if (row.querySelector('.ant-form-explain, .ant-form-item-has-error, .rocket-form-field-item-error')) return false
    if (!rowRequired(row)) continue
    // 页面自己禁用且已有值的必填行（例如已绑定手机号）不由适配器负责。
    if (row.querySelector('input[disabled], textarea[disabled], .ant-select-disabled, .rocket-select-disabled')) continue
    const spec = sections.flatMap(section => section.items).find(item => same(rowLabel(row), item.label))
    const element = spec ? controlOf(row, spec.kind) : undefined
    if (!element || !currentValue(element, spec!.kind)) return false
  }
  return true
}

async function addRecord(root: ScanRoot, action: FillAction, signal: AbortSignal) {
  const section = sectionByKey.get(action.fieldId.startsWith(`${addPrefix}:`) ? action.fieldId.slice(addPrefix.length + 1) : '')
  if (!section) return { status: 'failed' as const, verified: false, reason: 'pdd_add_precondition_failed' }
  const container = sectionRoot(root, section)
  const button = container ? entryControl(root, section) : undefined
  if (!container || !button) return { status: 'failed' as const, verified: false, reason: 'record_add_unavailable' }
  const before = section.mode === 'records' ? recordNodes(root, section).length : 0
  const hadSave = !!saveControl(section.mode === 'records' ? container : container, section)
  pointer(button)
  const changed = await until(button, () => {
    if (section.mode === 'records') return recordNodes(root, section).length > before
    return !hadSave && !!saveControl(container, section)
  }, 3000, signal)
  if (!changed) return { status: 'failed' as const, verified: false, reason: 'record_not_added' }
  if (section.mode === 'records') {
    verifiedDrafts.get(container)?.delete(before)
    markDraft(root, section, before)
  }
  await pause(button, 200, signal)
  return { status: 'filled' as const, verified: true, reason: 'verified' }
}

async function saveRecord(root: ScanRoot, action: FillAction, signal: AbortSignal) {
  const [sectionKey, recordIndexText] = action.fieldId.split(':').slice(1, 3)
  const section = sectionByKey.get(sectionKey)
  const recordIndex = Number(recordIndexText)
  const container = section ? sectionRoot(root, section) : undefined
  if (!section || !container) return { status: 'failed' as const, verified: false, reason: 'record_save_unavailable' }
  const scope = section.mode === 'records' ? recordNodes(root, section)[recordIndex] : container
  if (!scope) return { status: 'failed' as const, verified: false, reason: 'record_save_unavailable' }
  const writes = verifiedDrafts.get(container)?.get(recordIndex)
  const save = scan(root).fields.find(field => field.fieldId === action.fieldId && field.semanticRole === 'save_record')
  if (!save || save.evidence?.controlSignals.includes(occupiedRecord) || action.recordIndex !== recordIndex || !writes?.size
    || !scopeReadyForSave(scope) || Array.from(writes.values()).some(write => !verify(root, write))) {
    return { status: 'failed' as const, verified: false, reason: 'record_required_fields_unresolved' }
  }
  const button = saveControl(scope, section)
  if (!button) return { status: 'failed' as const, verified: false, reason: 'record_save_unavailable' }
  pointer(button)
  const saved = await until(button, () => {
    if (section.mode === 'records') {
      const current = recordNodes(root, section)[recordIndex]
      return !!current && !recordEditing(current)
    }
    return !saveControl(container, section)
  }, 4500, signal)
  if (!saved) return { status: 'failed' as const, verified: false, reason: 'record_not_saved' }
  verifiedDrafts.get(container)?.delete(recordIndex)
  clearDraft(root, section, recordIndex)
  await pause(button, 280, signal)
  return { status: 'filled' as const, verified: true, reason: 'verified' }
}

async function execute(root: ScanRoot, action: FillAction, signal: AbortSignal) {
  if (signal.aborted) return { status: 'failed' as const, verified: false, reason: 'operation_cancelled' }
  if (action.type === 'add_record') return addRecord(root, action, signal)
  if (action.type === 'save_record') return saveRecord(root, action, signal)
  const unit = resolved(root, action.fieldId)
  if (!unit || !safeField(unit.field) || unit.spec.manualReason) return { status: 'failed' as const, verified: false, reason: 'unsafe_or_unavailable_control' }
  if (!['profile', 'derived'].includes(action.source.type) || !action.source.path || !String(action.value).trim()) return { status: 'failed' as const, verified: false, reason: 'missing_confirmed_fact' }
  const success = { status: 'filled' as const, verified: true, reason: 'verified', ...(action.mappingTier && action.mappingTier !== 'exact' ? { mappingTier: action.mappingTier } : {}) }
  if (verify(root, action)) return success
  const original = currentValue(unit.element, unit.spec.kind)
  const container = sectionRoot(root, unit.section)!
  const values = Array.isArray(action.value) ? action.value.map(String) : [String(action.value)]
  const fresh: Live = () => resolved(root, action.fieldId)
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
    else if (action.type === 'select_option' && unit.spec.kind === 'rocket_select') await chooseRocketSelect(unit.element, values, signal, readValues)
    else if (action.type === 'select_option' && unit.spec.kind === 'rocket_multi') {
      // 先确认目标全部选中，再移除多余的选项标签，不清空控件或删除记录。
      const missing = values.filter(value => !readValues().some(item => same(item, value)))
      if (missing.length) await chooseRocketSelect(unit.element, missing, signal, readValues)
      for (const extra of readValues().filter(item => !values.some(value => same(item, value)))) {
        if (!values.every(value => readValues().some(item => same(item, value)))) throw new Error('readback_mismatch')
        const shell = fresh()?.element
        if (!shell || !fresh()?.field.editable) throw new Error('unsafe_or_unavailable_control')
        const index = rocketSelectValues(shell).findIndex(item => same(item, extra))
        const remove = shell.querySelectorAll('.rocket-select-selection-item')[index]?.querySelector<HTMLElement>('.rocket-select-selection-item-remove')
        if (!remove || !visible(remove)) throw new Error('unsupported_control')
        pointer(remove)
        if (!await until(shell, () => !readValues().some(item => same(item, extra)), 1000, signal)) throw new Error('readback_mismatch')
      }
    }
    else if (action.type === 'select_option' && unit.spec.kind === 'cascader') await chooseCascader(unit.element, values, signal, readValue)
    else if (action.type === 'set_date' && unit.spec.kind === 'month') await chooseMonth(unit.element, values[0], signal, readValue)
    else if (action.type === 'choose_radio' && unit.spec.kind === 'radio') await chooseRadio(unit.element, values[0], signal, readValue)
    else throw new Error('unsupported_action')
    await pause(unit.element, 160, signal)
    if (!verify(root, action)) throw new Error('readback_mismatch')
    if (!unit.recordOccupied && !unit.field.semanticRole) {
      const drafts = verifiedDrafts.get(container) || new Map<number, Map<string, FillAction>>()
      const writes = drafts.get(unit.recordIndex) || new Map<string, FillAction>()
      writes.set(action.fieldId, action)
      drafts.set(unit.recordIndex, writes)
      verifiedDrafts.set(container, drafts)
    }
    return success
  } catch (error) {
    closePopups(document)
    verifiedDrafts.get(container)?.delete(unit.recordIndex)
    if (action.type === 'set_text' && readValue() !== original) {
      const live = fresh()
      if (live?.field.editable) nativeWrite(live.element as HTMLInputElement | HTMLTextAreaElement, original)
      if (readValue() !== original) return { status: 'blocked' as const, verified: false, reason: 'rollback_unverified' }
    }
    return { status: 'failed' as const, verified: false, reason: error instanceof Error ? error.message : 'write_failed' }
  }
}

function verify(root: ScanRoot, action: FillAction): boolean {
  if (action.type === 'add_record') {
    const section = sectionByKey.get(action.fieldId.startsWith(`${addPrefix}:`) ? action.fieldId.slice(addPrefix.length + 1) : '')
    if (!section) return false
    if (section.mode === 'records') return recordNodes(root, section).length >= (action.recordIndex || 0) + 1
    const container = sectionRoot(root, section)
    return !!container && !!saveControl(container, section)
  }
  if (action.type === 'save_record') {
    const [sectionKey, recordIndexText] = action.fieldId.split(':').slice(1, 3)
    const section = sectionByKey.get(sectionKey)
    const container = section ? sectionRoot(root, section) : undefined
    if (!section || !container) return false
    if (section.mode === 'records') {
      const record = recordNodes(root, section)[Number(recordIndexText)]
      return !!record && !recordEditing(record)
    }
    return !saveControl(container, section)
  }
  const unit = resolved(root, action.fieldId)
  if (!unit) return false
  const values = Array.isArray(action.value) ? action.value.map(String) : [String(action.value)]
  if (unit.spec.kind === 'rocket_multi') {
    const current = rocketSelectValues(unit.element)
    return current.length === values.length && values.every(value => current.some(item => same(item, value)))
  }
  // 级联回读的是「省/市」全路径，不能只比第一段。
  if (unit.spec.kind === 'cascader') return same(currentValue(unit.element, 'cascader'), values.join('/'))
  if (unit.spec.kind === 'textarea') return sameConfirmedLines(currentValue(unit.element, 'textarea'), values[0])
  if (unit.spec.kind === 'text') return currentValue(unit.element, 'text') === values[0]
  if (unit.spec.kind === 'ant_select' || unit.spec.kind === 'rocket_select') {
    return sameRankingBucket(values[0], currentValue(unit.element, unit.spec.kind)) || same(currentValue(unit.element, unit.spec.kind), values[0])
  }
  return same(currentValue(unit.element, unit.spec.kind), values[0])
}

/** 拼多多校园招聘简历专用适配器；URL 或结构不匹配时不降级到通用层。 */
export const pddSiteAdapter: SiteAdapter = {
  platform: 'pdd',
  parser,
  refreshAfterWrite: true,
  detect: root => {
    const document = documentOf(root)
    if (!isResumeUrl(document.URL)) return false
    const scope = scopeOf(root)
    if (!scope.querySelector('#basic') || !scope.querySelector('#education')) return false
    if (!scope.querySelector('[class*="divider-title_title"]')) return false
    return !!scope.querySelector('[class*="index_edit"], [class*="addBtn"]')
  },
  capture,
  plan,
  execute,
  verify,
}
