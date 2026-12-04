/** Builds a conservative FillPlan for one explicitly scoped, native application form. */
import { fillPlanSchema, pageModelSchema, type FieldSnapshot, type FillAction, type PageSnapshot, type Profile } from '@recruitment/contracts'
import { applicationAnswerRequired, fieldCatalog, normalizeFieldLabel, resolveProfileFact } from '@recruitment/profile'
import { safeField } from '../safety'

export type GenericEvidence = { labels: readonly string[]; section: 'basic' | 'unresolved'; hasValue: boolean }

const catalog = fieldCatalog.filter(item => !item.legacy && (item.path.startsWith('basic.') || item.path === 'selfEvaluation'))
const fieldActions = { text: 'set_text', textarea: 'set_text', date: 'set_date', month: 'set_date', select: 'select_option' } as const
const incompatibleText = /(?:密码|验证码|口令|一次性|搜索|登录|帐号|账号|password|passcode|otp|search|authenticat|credit.card)/i

function candidates(label: string): string[] {
  const normalized = normalizeFieldLabel(label)
  if (!normalized) return []
  return catalog.filter(item => [item.label, ...item.aliases].some(alias => normalizeFieldLabel(alias) === normalized)).map(item => item.path)
}

/** Identifies one canonical fact from strong, mutually consistent label evidence. */
export function genericFieldMapping(field: FieldSnapshot, evidence: GenericEvidence | undefined) {
  const result = (path: string | null, reason: string) => ({ field, path, reason })
  if (!safeField(field) || incompatibleText.test(`${field.label} ${field.name} ${field.placeholder} ${evidence?.labels.join(' ')}`)) return result(null, 'user_only_control')
  if (applicationAnswerRequired(field) || /薪资|薪酬|工作授权|签证|salary|compensation|work.authorization|visa/i.test(`${field.label} ${field.name} ${evidence?.labels.join(' ')}`)) return result(null, 'user_application_answer_required')
  if (!Object.hasOwn(fieldActions, field.controlType)) return result(null, 'unsupported_control')
  if (evidence?.section !== 'basic') return result(null, 'section_unresolved')
  const labels = [...new Set(evidence.labels.map(normalizeFieldLabel).filter(Boolean))]
  if (!labels.length) return result(null, 'no_strong_label')
  const paths = labels.map(candidates)
  if (paths.flat().length === 0) return result(null, 'unknown_field')
  if (paths.some(found => found.length !== 1 || found[0] !== paths[0][0])) return result(null, 'label_conflict')
  return result(paths[0][0], 'global_exact')
}

function nativeDate(value: string, type: 'date' | 'month'): string | undefined {
  const parts = /^(\d{4})-(\d{2})(?:-(\d{2}))?$/.exec(value)
  if (!parts || Number(parts[1]) < 1000 || Number(parts[2]) < 1 || Number(parts[2]) > 12) return
  if (parts[3] && (+parts[3] < 1 || +parts[3] > new Date(Date.UTC(+parts[1], +parts[2], 0)).getUTCDate())) return
  return type === 'month' ? `${parts[1]}-${parts[2]}` : parts[3] ? value : undefined
}

/** Resolves exact labels and unique choices; no profile value is inferred from the page. */
export function buildGenericPlan(snapshot: PageSnapshot, evidence: ReadonlyMap<string, GenericEvidence>, profile: Profile) {
  const mapped = snapshot.fields.map(field => genericFieldMapping(field, evidence.get(field.fieldId)))
  const pathCounts = new Map<string, number>()
  for (const { path } of mapped) if (path) pathCounts.set(path, (pathCounts.get(path) ?? 0) + 1)
  const model = pageModelSchema.parse({
    status: 'page_analyzed', pageType: 'application_form', sections: snapshot.sections, repeatableGroups: [],
    fields: mapped.map(({ field, path, reason }) => {
      const unique = path !== null && pathCounts.get(path) === 1
      return {
        fieldId: field.fieldId, canonicalPath: unique ? path : null, recordIndex: 0,
        confidence: unique ? 1 : 0, controlType: field.controlType, required: field.required,
        optionSource: field.options.length ? 'page' : 'none', reason: path && !unique ? 'duplicate_mapping' : reason,
        mappingTier: unique ? 'global_exact' : 'manual', mappingEvidence: unique ? ['strong_label_exact'] : [],
      }
    }),
  })
  const actions: FillAction[] = []
  const manualFields: { fieldId: string; reason: string }[] = []
  for (const [index, { field }] of mapped.entries()) {
    const entry = model.fields[index]
    const manual = (reason: string) => { manualFields.push({ fieldId: field.fieldId, reason }) }
    if (!entry.canonicalPath) { manual(entry.reason ?? 'unknown_field'); continue }
    if (evidence.get(field.fieldId)?.hasValue) { manual('existing_value_preserved'); continue }
    const fact = resolveProfileFact(profile, entry.canonicalPath)
    if (!fact || typeof fact.value !== 'string' || !fact.value.trim()) { manual('missing_confirmed_fact'); continue }
    let value = fact.value
    if (field.controlType === 'select') {
      const target = value.trim().normalize('NFC')
      const options = field.options.filter(option => option.label.trim().normalize('NFC') === target)
      if (options.length !== 1 || !options[0].value || field.options.filter(option => option.value === options[0].value).length !== 1) {
        manual(options.length ? 'ambiguous_option' : 'option_not_found'); continue
      }
      value = options[0].value
    } else if (field.controlType === 'date' || field.controlType === 'month') {
      if (catalog.find(item => item.path === entry.canonicalPath)?.kind !== 'date') { manual('control_type_mismatch'); continue }
      const date = nativeDate(value, field.controlType)
      if (!date) { manual('date_precision_or_format'); continue }
      value = date
    }
    const type = fieldActions[field.controlType as keyof typeof fieldActions]
    actions.push({ actionId: `generic:${field.fieldId}`, fieldId: field.fieldId, type, value, expected: { text: value }, source: fact.source, confidence: 1 })
  }
  return { model, plan: fillPlanSchema.parse({ status: 'values_ready', actions, manualFields, modelMode: 'rules' }) }
}
