/** 文件作用：服务端模块，负责请求校验、任务编排和受限业务结果。 */
import { applicationAnswerRequired, categoricalOptionReason, fieldCatalog, derivedFields, groupLabels, formatValue, genericChoiceTier, genericChoiceValue, genericOption, isOptionMatch, matchOption, pendingEducationKind, resolveFormMapping, resolveProfileFact, planRecordStructure, projectCalendarDate, strictGenericChoice, yearOnlyField } from '@recruitment/profile'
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
    if (snapshot.page.platform === 'generic' && field.evidence?.controlSignals.includes('record_owner_ambiguous')) { manual('record_owner_ambiguous'); continue }
    if (prohibited(field) || !field.editable) { manual('user_only_control'); continue }
    if (field.occupied && !options.overwriteExisting) { manual('existing_value_preserved'); continue }
    const path = mapping.canonicalPath
    if (snapshot.page.platform === 'generic' && mapping.mappingTier === 'model' && path) {
      const reason = modelMappingIssue(snapshot, field, path, mapping.confidence)
      if (reason) { manual(reason); continue }
    }

    if (path?.startsWith('portfolio[].file')) { manual('file_metadata_local_only'); continue }
    const kindPicker = snapshot.page.platform === 'generic' && path === 'education[].studyMode' && pendingEducationKind(field)
    const resolved = path ? resolveProfileFact(profile, path, mapping.recordIndex) ??
      (kindPicker ? resolveProfileFact(profile, 'education[].level', mapping.recordIndex) : undefined) : undefined
    const raw = resolved?.value
    const source = resolved?.source || { type: 'profile' as const, ...(path ? { path } : {}) }
    if (raw === undefined || raw === null || formatValue(raw) === '' || (typeof raw === 'number' && raw === 0)) { manual(path ? 'missing_confirmed_fact' : applicationAnswerRequired(field) ? 'user_application_answer_required' : 'unknown_field'); continue }
    let value: string | string[] = typeof raw === 'object' ? regions.includes(path ?? '') ? Object.values(raw).filter(Boolean) as string[] : '' : String(raw)
    let type: FillAction['type'] = 'set_text'
    const generic = snapshot.page.platform === 'generic'
    if (generic && typeof value === 'string' && value) {
      value = genericChoiceValue(field, path, value)
      if (!value) { manual('study_mode_ambiguous'); continue }
    }
    const educationLevel = path && (kindPicker || /^education\[\]\.(school|major)$/.test(path)) ? formatValue(fact(profile, 'education[].level', mapping.recordIndex)) : ''
    let choiceEvidence: Pick<FillAction, 'mappingTier' | 'matchScore' | 'matchMargin' | 'runnerUpLabel'> | undefined
    const yearOnly = generic && yearOnlyField(field, path)
    if (yearOnly) {
      const year = projectCalendarDate(String(raw), 'year')
      if (!year) { manual('invalid_year_value'); continue }
      value = year
    }
    if (field.controlType === 'date' || field.controlType === 'month') {
      const date = projectCalendarDate(String(raw), yearOnly ? 'year' : field.controlType)
      if (!date) { manual('date_precision_or_format'); continue }
      value = date; type = 'set_date'
    } else if (field.controlType === 'date_range' && path?.endsWith('.start')) {
      const end = fact(profile, path.replace(/\.start$/, '.end'), mapping.recordIndex)
      const signals = field.evidence?.controlSignals || []
      if (generic && signals.includes('range_precision_conflict')) { manual('date_precision_or_format'); continue }
      const precision = !generic || signals.includes('range_month') ? 'month' : signals.includes('range_year') ? 'year' : signals.includes('range_date') ? 'date' : undefined
      const project = (part: string) => precision ? projectCalendarDate(part, precision) : part.trim()
      const from = project(String(raw)), to = project(String(end ?? ''))
      const ongoing = /^至今$|^present$/i.test(String(end ?? '').trim())
      if (!from || (!to && !ongoing) || (generic && precision && ongoing)) { manual('date_range_incomplete'); continue }
      value = [from, ongoing ? '至今' : to!]; type = 'set_date_range'
      source.inputPaths = [path, path.replace(/\.start$/, '.end')]
    } else if (['cascade', 'popup'].includes(field.controlType) || (field.controlType === 'search_select' && !field.options.length)) {
      type = 'open_popup'
    } else if (['select', 'search_select', 'radio', 'checkbox'].includes(field.controlType)) {
      const categoryReason = categoricalOptionReason(path, raw, field.options)
      if (categoryReason) { manual(categoryReason); continue }
      const requested = field.controlType === 'checkbox' ? Array.isArray(value) ? value : value.split(/\s*[/、]\s*/) : [Array.isArray(value) ? value.join(' / ') : value]
      // 所有 ATS 共用精确、别名、排名档位和受限模糊规则；页面专属语义仍由专用适配器先行映射。
      const choices = requested.map(part => genericOption(field.options, part, path || '', educationLevel))
      if (choices.some(choice => choice.strategy === 'ambiguous')) { manual('ambiguous_option'); continue }
      const selected = choices.map(choice => choice.option)
      const tiers: Array<FillAction['mappingTier'] | undefined> = choices.map(choice => genericChoiceTier(choice.strategy))
      if (!yearOnly && !strictGenericChoice(path || '')) {
        for (const [index, part] of requested.entries()) {
          if (selected[index]) continue
          const fallback = matchOption(part, field.options)
          if (isOptionMatch(fallback)) {
            selected[index] = fallback.option
            tiers[index] = fallback.tier
            if (requested.length === 1) choiceEvidence = { mappingTier: fallback.tier, matchScore: fallback.score, matchMargin: fallback.margin, ...(fallback.runnerUpLabel ? { runnerUpLabel: fallback.runnerUpLabel } : {}) }
            continue
          }
          const synonym = chooseOption(field.options, part)
          if (synonym) {
            selected[index] = synonym
            tiers[index] = 'normalized'
          }
        }
      }
      if (!requested.length || selected.some(option => !option)) { manual('option_not_found'); continue }
      if (!choiceEvidence) {
        choiceEvidence = tiers.every(tier => tier === 'exact')
          ? { mappingTier: 'exact', matchScore: 1, matchMargin: 1 }
          : tiers.every(tier => tier === 'fallback_other') ? { mappingTier: 'fallback_other' } : { mappingTier: 'normalized' }
      }
      value = field.controlType === 'checkbox' ? selected.map(option => option!.value || option!.label) : selected[0]!.value || selected[0]!.label
      type = field.controlType === 'radio' ? 'choose_radio' : field.controlType === 'checkbox' ? 'choose_checkbox' : 'select_option'
    } else if (Array.isArray(value)) value = value.join(' / ')
    const fromModel = generic && mapping.mappingTier === 'model'
    actions.push({ actionId: `field:${field.fieldId}`, fieldId: field.fieldId, type, value, source, confidence: fromModel ? mapping.confidence : 0.98,
      ...(fromModel ? { mappingTier: 'model' as const } : choiceEvidence), recordIndex: mapping.recordIndex,
      ...(educationLevel ? { selectionContext: { educationLevel } } : {}), expected: { text: Array.isArray(value) ? value.join(' / ') : value } })
  }
  return { status: 'values_ready', actions, manualFields, modelMode: mode, recordTasks: structure.recordTasks }
}


/** Keep warnings in PageModel for diagnosis. The generic write plan checks them separately. */
export function safeMapping(snapshot: PageSnapshot, field: FieldSnapshot, path: string): { allowed: boolean; warnings: string[] } {
  if (!allowedPath(path) || prohibited(field) || !field.editable || field.semanticRole === 'record_gate' || path.startsWith('portfolio[].file')) return { allowed: false, warnings: [] }
  if (snapshot.page.platform === 'generic' && normalize(field.label) === '学历类型') {
    const resolved = resolveFormMapping(snapshot.page, field, canonicalGroup(snapshot, field))
    if (resolved.path !== path) return { allowed: false, warnings: [] }
  }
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

function modelMappingIssue(snapshot: PageSnapshot, field: FieldSnapshot, path: string, confidence: number) {
  const verdict = safeMapping(snapshot, field, path)
  if (!verdict.allowed || verdict.warnings.length || field.sensitive) return 'mapping_conflict'
  if (confidence < 0.8) return 'low_confidence'
}

/** 只复用同次填写中可验证的字段路径。新卡片必须按自己的 recordIndex 重新读取简历。 */
export function reuseGenericMappings(snapshot: PageSnapshot, rules: PageModel, previous?: PageSnapshot, model?: PageModel): number {
  if (!previous || !model || previous.page.platform !== 'generic' || snapshot.page.platform !== 'generic' ||
    snapshot.page.url !== previous.page.url || snapshot.page.title !== previous.page.title) return 0
  const keyOf = (page: PageSnapshot, field: FieldSnapshot) => {
    const section = page.sections.find(item => item.sectionId === field.sectionId)
    const group = page.repeatableGroups.find(item => item.sectionId === field.sectionId)
    const name = group ? field.name.replace(/\[\d+\]/g, '[]') : field.name
    return JSON.stringify([field.framePath, field.sectionId, section?.canonicalGroup, section?.label, group?.groupId,
      group?.canonicalGroup, field.label, field.ariaLabel, field.placeholder, name, field.controlType, field.adapterId, field.semanticRole,
      field.evidence?.controlSignals, field.options.map(option => option.label)])
  }
  const previousMap = new Map(model.fields.map(mapping => [mapping.fieldId, mapping]))
  const templates = new Map<string, FieldSnapshot[]>()
  for (const field of previous.fields) {
    const key = keyOf(previous, field)
    if (!templates.has(key)) templates.set(key, [])
    templates.get(key)!.push(field)
  }
  const currentMap = new Map(snapshot.fields.map(field => [field.fieldId, field]))
  const counts = new Map<string, number>()
  for (const field of snapshot.fields) {
    const key = `${field.recordIndex}:${keyOf(snapshot, field)}`
    counts.set(key, (counts.get(key) || 0) + 1)
  }
  let reused = 0
  for (const next of rules.fields) {
    if (next.canonicalPath) continue
    const field = currentMap.get(next.fieldId)
    if (!field?.label || !field.editable || field.semanticRole) continue
    const key = keyOf(snapshot, field)
    const sources = templates.get(key)
    if (!sources || counts.get(`${field.recordIndex}:${key}`) !== 1) continue
    const same = sources.find(old => old.fieldId === next.fieldId && old.recordIndex === next.recordIndex && old.name === field.name)
    if (!same) {
      const group = previous.repeatableGroups.find(item => item.sectionId === field.sectionId)
      if (!group || next.recordIndex < group.recordCount || new Set(sources.map(old => old.recordIndex)).size !== sources.length) continue
    }
    const source = previousMap.get((same || sources[0]).fieldId)
    const path = source?.canonicalPath
    if (!path || source.mappingTier !== 'model' || modelMappingIssue(snapshot, field, path, source.confidence)) continue
    if (!same && sources.some(old => {
      const mapping = previousMap.get(old.fieldId)
      return mapping?.canonicalPath !== path || mapping.mappingTier !== 'model' || modelMappingIssue(previous, old, path, mapping.confidence)
    })) continue
    next.canonicalPath = path
    next.confidence = source.confidence
    next.mappingTier = 'model'
    next.reason = same ? 'session_field_mapping' : 'session_record_mapping'
    next.mappingEvidence = ['constrained_model_alias', next.reason]
    reused++
  }
  return reused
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
    neighborLabels: snapshot.fields.filter(item => item.sectionId === field.sectionId && item.recordIndex === field.recordIndex && item.fieldId !== field.fieldId && item.editable && !prohibited(item)).slice(0, 20).map(item => item.label).filter(Boolean),
    labelSource: field.evidence?.labelSource,
    controlSignals: field.evidence?.controlSignals,
    required: field.required,
    recordIndex: field.recordIndex,
    controlType: field.controlType,
    options: field.options,
  }))
}

export const catalogMetadata = [...fieldCatalog.filter(field => !field.legacy && !field.path.startsWith('portfolio[].file')), ...derivedFields].map(({ path, label }) => ({ path, label, group: path.startsWith('derived.') ? '基本信息' : groupLabels[path.split(/[.[]/)[0] as keyof typeof groupLabels] }))
