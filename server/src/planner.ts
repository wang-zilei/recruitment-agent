/** 文件作用：服务端模块，负责请求校验、任务编排和受限业务结果。 */
import { applicationAnswerRequired, categoricalOptionReason, fieldCatalog, derivedFields, groupLabels, formatValue, isOptionMatch, matchOption, resolveFormMapping, resolveProfileFact, planRecordStructure, projectCalendarDate } from '@recruitment/profile'
import { pageModelSchema, repeatableKeys, type FillAction, type FillPlan, type FieldSnapshot, type PageModel, type PageOption, type PageSnapshot, type Profile, type RepeatableKey } from '@recruitment/contracts'
import { allowedPath, prohibited } from './security.js'

const regions = ['basic.currentLocation', 'basic.nativePlace', 'education[].schoolLocation']
const groupAliases: Record<string, string[]> = {
  basic: ['基本信息', '个人信息', 'basic', 'personal'], education: ['教育经历', '教育背景', 'education'],
  work: ['工作经历', '工作经验', 'work', 'employment'], internships: ['实习经历', 'internships', 'internship'],
  projects: ['项目经历', '项目经验', 'projects', 'project'], campusActivities: ['校内活动', '校园活动', '社团', 'campus activities', 'student activities'],
  papers: ['论文', '期刊', 'papers', 'publication'],
  patents: ['专利', '发明成果', '软件著作权', '知识产权', 'patents', 'patent'],
  certificates: ['证书', '资格证书', '职业资格', '执业资格', 'certificates', 'certificate'],
  languages: ['语言能力', '语言', 'languages', 'language'], portfolio: ['作品集', 'portfolio'], awards: ['荣誉奖励', '奖励', '竞赛', '奖学金', '荣誉称号', 'awards', 'honors'],
}


export function normalize(text: string): string { return text.toLowerCase().replace(/[\s*：:（）()_\-/]/g, '') }


export function canonicalGroup(snapshot: PageSnapshot, field: FieldSnapshot): string | undefined {
  const repeat = snapshot.repeatableGroups.find(group => group.sectionId === field.sectionId)
  if (repeat) return repeat.canonicalGroup
  const section = snapshot.sections.find(item => item.sectionId === field.sectionId)
  if (section?.canonicalGroup && Object.hasOwn(groupAliases, section.canonicalGroup)) return section.canonicalGroup
  if (Object.hasOwn(groupAliases, field.sectionId)) return field.sectionId
  return Object.entries(groupAliases).find(([, aliases]) => aliases.some(alias => normalize(alias) === normalize(section?.label ?? '')))?.[0]
}


export function matchField(snapshot: PageSnapshot, field: FieldSnapshot): string | null {
  if (prohibited(field) || !field.editable || field.semanticRole === 'record_gate') return null
  const group = canonicalGroup(snapshot, field)
  const matched = resolveFormMapping(snapshot.page, field, group).path
  if (matched) return matched
  return null
}


export function analyze(snapshot: PageSnapshot): PageModel {
  return pageModelSchema.parse({
    status: 'page_analyzed', pageType: 'application_form', sections: snapshot.sections, repeatableGroups: snapshot.repeatableGroups,
    needsPopupDecision: snapshot.fields.some(field => !prohibited(field) && ['popup', 'cascade'].includes(field.controlType)),
    fields: snapshot.fields.map(field => {
      const resolved = prohibited(field) || !field.editable || field.semanticRole === 'record_gate' ? { path: null, reason: 'manual_field' } : resolveFormMapping(snapshot.page, field, canonicalGroup(snapshot, field))
      const path = resolved.path
      return { fieldId: field.fieldId, canonicalPath: path, recordIndex: field.recordIndex, confidence: path ? (resolved.tier === 'fuzzy' ? resolved.score ?? 0.9 : 0.98) : 0, controlType: field.controlType, required: field.required, optionSource: field.options.length ? 'page' : 'none', reason: path ? resolved.reason : 'manual_field', ...(path && resolved.tier ? { mappingTier: resolved.tier, mappingEvidence: [resolved.reason] } : {}), ...(path && resolved.tier === 'fuzzy' ? { matchScore: resolved.score, matchMargin: resolved.margin, ...(resolved.runnerUpLabel ? { runnerUpLabel: resolved.runnerUpLabel } : {}) } : {}) }
    }),
  })
}


export function fact(profile: Profile, path: string, recordIndex: number): unknown {
  return resolveProfileFact(profile, path, recordIndex)?.value
}


export function projectFacts(profile: Profile, model: PageModel): Array<{ path: string; recordIndex: number; value: unknown }> {
  const seen = new Set<string>()
  return model.fields.flatMap(field => {
    if (!field.canonicalPath || !allowedPath(field.canonicalPath)) return []
    const id = `${field.canonicalPath}:${field.recordIndex}`
    if (seen.has(id)) return []
    seen.add(id)
    const value = fact(profile, field.canonicalPath, field.recordIndex)
    return value === undefined || formatValue(value) === '' ? [] : [{ path: field.canonicalPath, recordIndex: field.recordIndex, value }]
  })
}


export function positionField(field: FieldSnapshot): boolean {
  return /^(意向岗位|意向职位|申请岗位|申请职位|应聘岗位|应聘职位|desiredposition|targetposition)$/.test(normalize(field.label))
}

const synonyms: string[][] = [
  ['男', '男性', 'male'], ['女', '女性', 'female'], ['本科', 'bachelor'], ['学士', "bachelor's degree"],
  ['硕士', '研究生硕士', 'master', "master's degree"], ['博士', 'doctor', 'phd'], ['是', 'yes', 'true'], ['否', 'no', 'false'],
  ['全日制', 'fulltime'], ['非全日制', 'parttime'],
  ['全日制统招', '全日制统分统招'],
]
function equivalents(value: string): string[] {
  const normal = normalize(value)
  const set = synonyms.find(group => group.some(item => normalize(item) === normal))
  return set ? set.map(normalize) : [normal]
}


export function chooseOption(options: PageOption[], value: string | string[]): PageOption | undefined {
  const parts = Array.isArray(value) ? value : [value]
  const joined = normalize(parts.join(''))
  const exact = options.filter(option => equivalents(parts.at(-1) ?? '').some(item => item === normalize(option.label) || item === normalize(option.value)) ||
    (option.path?.length && normalize(option.path.join('')) === joined))
  if (exact.length === 1) return exact[0]
  if (parts.length > 1) {
    for (const part of parts) {
      const candidates = options.filter(option => normalize(option.label) === normalize(part) || normalize(option.value) === normalize(part))
      if (candidates.length === 1) return candidates[0]
    }
  }
  const match = matchOption(parts.at(-1) || '', options)
  return isOptionMatch(match) ? match.option : undefined
}

export function plan(snapshot: PageSnapshot, model: PageModel, profile: Profile, _position: string, mode: FillPlan['modelMode'] = 'mock', options: { overwriteExisting?: boolean } = {}): FillPlan {
  const structure = planRecordStructure(snapshot, profile)
  const actions: FillAction[] = [...structure.actions]
  const manualFields: FillPlan['manualFields'] = [...structure.manualFields]
  for (const mapping of model.fields) {
    const field = snapshot.fields.find(item => item.fieldId === mapping.fieldId)
    if (!field) continue
    if (field.semanticRole === 'record_gate') continue
    const manual = (reason: string) => { manualFields.push({ fieldId: field.fieldId, reason }) }
    if (prohibited(field) || !field.editable) { manual('user_only_control'); continue }
    if (field.occupied && !options.overwriteExisting) { manual('existing_value_preserved'); continue }
    const path = mapping.canonicalPath

    if (path?.startsWith('portfolio[].file')) { manual('file_metadata_local_only'); continue }
    const resolved = path ? resolveProfileFact(profile, path, mapping.recordIndex) : undefined
    const raw = resolved?.value
    const source = resolved?.source || { type: 'profile' as const, ...(path ? { path } : {}) }
    if (raw === undefined || raw === null || formatValue(raw) === '' || (typeof raw === 'number' && raw === 0)) { manual(path ? 'missing_confirmed_fact' : applicationAnswerRequired(field) ? 'user_application_answer_required' : 'unknown_field'); continue }
    let value: string | string[] = typeof raw === 'object' ? regions.includes(path ?? '') ? Object.values(raw).filter(Boolean) as string[] : '' : String(raw)
    let type: FillAction['type'] = 'set_text'
    if (field.controlType === 'date' || field.controlType === 'month') {
      const date = projectCalendarDate(String(raw), field.controlType)
      if (!date) { manual('date_precision_or_format'); continue }
      value = date; type = 'set_date'
    } else if (field.controlType === 'date_range' && path?.endsWith('.start')) {
      const end = fact(profile, path.replace(/\.start$/, '.end'), mapping.recordIndex)
      const from = projectCalendarDate(String(raw), 'month'), to = projectCalendarDate(String(end ?? ''), 'month')
      const ongoing = /^至今$|^present$/i.test(String(end ?? '').trim())
      if (!from || (!to && !ongoing)) { manual('date_range_incomplete'); continue }
      value = [from, ongoing ? '至今' : to!]; type = 'set_date_range'
      source.inputPaths = [path, path.replace(/\.start$/, '.end')]
    } else if (['cascade', 'popup'].includes(field.controlType) || (field.controlType === 'search_select' && !field.options.length)) {
      type = 'open_popup'
    } else if (['select', 'search_select', 'radio', 'checkbox'].includes(field.controlType)) {
      const categoryReason = categoricalOptionReason(path, raw, field.options)
      if (categoryReason) { manual(categoryReason); continue }
      const requested = field.controlType === 'checkbox' ? Array.isArray(value) ? value : value.split(/\s*[/、]\s*/) : [Array.isArray(value) ? value.join(' / ') : value]
      const selected = requested.map(part => chooseOption(field.options, part))
      if (!requested.length || selected.some(option => !option)) { manual('option_not_found'); continue }
      value = field.controlType === 'checkbox' ? selected.map(option => option!.value || option!.label) : selected[0]!.value || selected[0]!.label
      type = field.controlType === 'radio' ? 'choose_radio' : field.controlType === 'checkbox' ? 'choose_checkbox' : 'select_option'
    } else if (Array.isArray(value)) value = value.join(' / ')
    const educationLevel = path && /^education\[\]\.(school|major)$/.test(path) ? formatValue(fact(profile, 'education[].level', mapping.recordIndex)) : ''
    const match = ['select', 'search_select', 'radio', 'checkbox'].includes(field.controlType) ? matchOption(Array.isArray(value) ? value[0] : String(value), field.options) : null
    actions.push({ actionId: `field:${field.fieldId}`, fieldId: field.fieldId, type, value, source, confidence: 0.98, ...(match && isOptionMatch(match) ? { mappingTier: match.tier, matchScore: match.score, matchMargin: match.margin, ...(match.runnerUpLabel ? { runnerUpLabel: match.runnerUpLabel } : {}) } : {}), recordIndex: mapping.recordIndex, ...(educationLevel ? { selectionContext: { educationLevel } } : {}), expected: { text: Array.isArray(value) ? value.join(' / ') : value } })
  }
  return { status: 'values_ready', actions, manualFields, modelMode: mode, recordTasks: structure.recordTasks }
}


/** Model mappings are no longer filtered by label or sensitivity; only structural limits stay. */
export function safeMapping(snapshot: PageSnapshot, field: FieldSnapshot, path: string): { allowed: boolean; warnings: string[] } {
  if (!allowedPath(path) || prohibited(field) || !field.editable || field.semanticRole === 'record_gate' || path.startsWith('portfolio[].file')) return { allowed: false, warnings: [] }
  const warnings: string[] = []
  if (/可接受|期望|意向|希望|愿意|desired|preferred|willing/i.test(field.label)) warnings.push('intent_label')
  if (positionField(field) || /工作授权|签证|薪资|期望薪|身份证|证件|work.?authorization|visa|salary|national.?id/i.test(`${field.label} ${field.name}`)) warnings.push('sensitive_label')
  const group = canonicalGroup(snapshot, field)
  const owner = path.split(/[.[]/)[0]
  if (group && owner !== group && !path.startsWith('derived.') && path !== 'selfEvaluation') warnings.push('cross_group')
  if (fieldCatalog.find(item => item.path === path)?.sensitive) warnings.push('sensitive_path')
  const known = owner === 'basic' || path === 'selfEvaluation' || repeatableKeys.includes(owner as RepeatableKey)
  return { allowed: known, warnings }
}


export function modelFields(snapshot: PageSnapshot, ids: Set<string>) {
  const sections = new Map(snapshot.sections.map(section => [section.sectionId, section.label]))
  return snapshot.fields.filter(field => ids.has(field.fieldId) && !prohibited(field) && field.editable).map(field => ({
    fieldId: field.fieldId,
    label: field.label,
    placeholder: field.placeholder,
    ariaLabel: field.ariaLabel,
    name: field.name,
    section: canonicalGroup(snapshot, field),
    sectionLabel: sections.get(field.sectionId),
    neighborLabels: snapshot.fields.filter(item => item.sectionId === field.sectionId && item.recordIndex === field.recordIndex && item.fieldId !== field.fieldId && item.editable).slice(0, 20).map(item => item.label).filter(Boolean),
    recordIndex: field.recordIndex,
    controlType: field.controlType,
    options: field.options,
  }))
}

export const catalogMetadata = [...fieldCatalog.filter(field => !field.legacy && !field.path.startsWith('portfolio[].file')), ...derivedFields].map(({ path, label }) => ({ path, label, group: path.startsWith('derived.') ? '基本信息' : groupLabels[path.split(/[.[]/)[0] as keyof typeof groupLabels] }))
