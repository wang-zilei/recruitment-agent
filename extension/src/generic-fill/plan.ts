/** Builds conservative plans for native controls across basic and repeatable resume sections. */
import { fillPlanSchema, pageModelSchema, type FieldSnapshot, type FillAction, type PageSnapshot, type Profile, type RepeatableKey } from '@recruitment/contracts'
import { applicationAnswerRequired, categoricalOptionReason, fieldCatalog, isOptionMatch, matchOption, normalizeFieldLabel, projectCalendarDate, resolveProfileFact } from '@recruitment/profile'
import { safeField } from '../safety'

export type GenericEvidence = {
  labels: readonly string[]
  section: string
  group?: RepeatableKey
  hasValue: boolean
  occupancyUnknown?: boolean
}

const fieldActions = { text: 'set_text', textarea: 'set_text', date: 'set_date', month: 'set_date', select: 'select_option', radio: 'choose_radio', checkbox: 'choose_checkbox' } as const
const incompatibleText = /(?:密码|验证码|口令|一次性|搜索|登录|帐号|账号|password|passcode|otp|search|authenticat|credit.card)/i
const popupControls = new Set<FieldSnapshot['controlType']>(['popup', 'search_select', 'cascade'])
const catalog = fieldCatalog.filter(item => !item.legacy && !item.path.startsWith('portfolio[].file'))

function candidates(label: string, group?: RepeatableKey): string[] {
  const normalized = normalizeFieldLabel(label)
  if (!normalized) return []
  return catalog
    .filter(item => {
      const owner = item.path.split(/[.[]/)[0]
      return group ? owner === group : owner === 'basic' || item.path === 'selfEvaluation'
    })
    .filter(item => [item.label, ...item.aliases].some(alias => normalizeFieldLabel(alias) === normalized))
    .map(item => item.path)
}

/** Maps one field to one catalog path using the section's canonical group as a hard boundary. */
export function genericFieldMapping(field: FieldSnapshot, evidence: GenericEvidence | undefined) {
  const result = (path: string | null, reason: string) => ({ field, path, reason })
  const labels = [...new Set((evidence?.labels || [field.label]).map(normalizeFieldLabel).filter(Boolean))]
  if (incompatibleText.test(`${field.label} ${field.name} ${field.placeholder} ${evidence?.labels.join(' ') || ''}`)) return result(null, 'user_only_control')
  if (applicationAnswerRequired(field) || /薪资|薪酬|工作授权|签证|salary|compensation|work.authorization|visa/i.test(`${field.label} ${field.name} ${evidence?.labels.join(' ')}`)) return result(null, 'user_application_answer_required')
  if (popupControls.has(field.controlType)) return result(null, 'popup_control_requires_platform_route')
  if (!safeField(field)) return result(null, 'user_only_control')
  if (!Object.hasOwn(fieldActions, field.controlType)) return result(null, 'unsupported_control')
  if (!evidence || (evidence.section !== 'basic' && !evidence.group)) return result(null, 'section_unresolved')
  if (!labels.length) return result(null, 'no_strong_label')
  const paths = labels.map(label => candidates(label, evidence.group))
  if (paths.flat().length === 0) return result(null, 'unknown_field')
  if (paths.some(found => found.length !== 1 || found[0] !== paths[0][0])) return result(null, 'label_conflict')
  return result(paths[0][0], 'global_exact')
}

/** Builds one auditable plan while preserving record ownership and profile facts. */
export function buildGenericPlan(snapshot: PageSnapshot, evidence: ReadonlyMap<string, GenericEvidence>, profile: Profile, verifiedFields: ReadonlySet<string> = new Set()) {
  const mapped = snapshot.fields.map(field => genericFieldMapping(field, evidence.get(field.fieldId)))
  const pathCounts = new Map<string, number>()
  for (const { field, path } of mapped) if (path) {
    const key = `${path}:${field.recordIndex}`
    pathCounts.set(key, (pathCounts.get(key) ?? 0) + 1)
  }
  const matchDetails = new Map<string, { tier: 'exact' | 'normalized' | 'fuzzy'; score: number; margin: number; runnerUpLabel: string | null }>()
  const model = pageModelSchema.parse({
    status: 'page_analyzed', pageType: 'application_form', sections: snapshot.sections, repeatableGroups: snapshot.repeatableGroups,
    fields: mapped.map(({ field, path, reason }) => {
      const recordIndex = field.recordIndex
      const unique = path !== null && pathCounts.get(`${path}:${recordIndex}`) === 1
      return {
        fieldId: field.fieldId, canonicalPath: unique ? path : null, recordIndex,
        confidence: unique ? 1 : 0, controlType: field.controlType, required: field.required,
        optionSource: field.options.length ? 'page' : 'none', reason: path && !unique ? 'duplicate_mapping' : reason,
        mappingTier: unique ? 'global_exact' : 'manual', mappingEvidence: unique ? ['strong_label_exact'] : [],
      }
    }),
  })
  const actions: FillAction[] = []
  const manualFields: { fieldId: string; reason: string }[] = []
  const recordReasons = new Map<RepeatableKey, string>()
  for (const group of snapshot.repeatableGroups) {
    const { canonicalGroup, recordCount, records } = group
    const record = records?.[0]
    if (recordCount !== 1 || !record || profile[canonicalGroup].length > 1 || mapped.some(({ field, path }) =>
      field.sectionId === group.sectionId && path && pathCounts.get(`${path}:${field.recordIndex}`)! > 1)) {
      recordReasons.set(canonicalGroup, 'record_ownership_unresolved')
    } else if (record.detailFieldIds.some(id => evidence.get(id)?.hasValue && !verifiedFields.has(id))) {
      recordReasons.set(canonicalGroup, 'existing_record_preserved')
    } else if (record.detailFieldIds.some(id => evidence.get(id)?.occupancyUnknown)) {
      recordReasons.set(canonicalGroup, 'record_ownership_unresolved')
    }
  }
  for (const [index, { field }] of mapped.entries()) {
    const entry = model.fields[index]
    const manual = (reason: string) => { manualFields.push({ fieldId: field.fieldId, reason }) }
    if (!entry.canonicalPath) { manual(entry.reason ?? 'unknown_field'); continue }
    if (evidence.get(field.fieldId)?.hasValue) { manual('existing_value_preserved'); continue }
    const group = evidence.get(field.fieldId)?.group
    if (group) {
      const owner = snapshot.repeatableGroups.find(item => item.canonicalGroup === group && item.sectionId === field.sectionId)
      const reason = recordReasons.get(group)
      if (!owner?.records?.[0]?.detailFieldIds.includes(field.fieldId) || entry.recordIndex !== 0 || reason) {
        manual(reason || 'record_ownership_unresolved'); continue
      }
    }
    // A unique record resolves the source. The page order is display metadata only.
    const fact = resolveProfileFact(profile, entry.canonicalPath)
    if (!fact || typeof fact.value !== 'string' || !fact.value.trim()) { manual('missing_confirmed_fact'); continue }
    let value = fact.value
    const categoryReason = categoricalOptionReason(entry.canonicalPath, fact.value, field.options)
    if (categoryReason) { manual(categoryReason); continue }
    if (field.controlType === 'select' || field.controlType === 'radio' || field.controlType === 'checkbox') {
      if (!field.options.length) { manual('option_not_found'); continue }
      const matched = matchOption(value, field.options)
      if (!isOptionMatch(matched)) { manual(matched.reason); continue }
      matchDetails.set(field.fieldId, { tier: matched.tier, score: matched.score, margin: matched.margin, runnerUpLabel: matched.runnerUpLabel })
      value = field.controlType === 'select' ? matched.option.value : matched.option.label
    } else if (field.controlType === 'date' || field.controlType === 'month') {
      if (catalog.find(item => item.path === entry.canonicalPath)?.kind !== 'date') { manual('control_type_mismatch'); continue }
      const date = projectCalendarDate(value, field.controlType)
      if (!date) { manual('date_precision_or_format'); continue }
      value = date
    }
    const type = fieldActions[field.controlType as keyof typeof fieldActions]
    actions.push({ actionId: `generic:${field.fieldId}`, fieldId: field.fieldId, type, value, expected: { text: value }, source: fact.source, confidence: 1 })
  }
  for (const entry of model.fields) {
    const detail = matchDetails.get(entry.fieldId)
    if (!detail) continue
    entry.mappingTier = detail.tier === 'fuzzy' ? 'fuzzy' : 'global_exact'
    entry.matchScore = detail.score
    entry.matchMargin = detail.margin
    if (detail.runnerUpLabel) entry.runnerUpLabel = detail.runnerUpLabel
    if (detail.tier !== 'exact') entry.mappingEvidence = [...entry.mappingEvidence, `${detail.tier}_option_match`]
  }
  return { model, plan: fillPlanSchema.parse({ status: 'values_ready', actions, manualFields, modelMode: 'rules' }) }
}
