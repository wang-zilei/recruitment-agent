/** Add Feishu-only field semantics to the shared rules plan without widening shared mappings. */
import type { FillPlan, PageSnapshot, Profile } from '@recruitment/contracts'
import { formatValue, projectCalendarDate, resolveProfileFact } from '@recruitment/profile'
import { planOffline } from '../../planner'

function removeField(plan: FillPlan, fieldId: string): FillPlan {
  return {
    ...plan,
    actions: plan.actions.filter(action => action.fieldId !== fieldId),
    manualFields: plan.manualFields.filter(field => field.fieldId !== fieldId),
  }
}

function clean(value: string): string {
  return value.replace(/\s+/g, ' ').trim()
}

const KNOWN_STUDY_MODES = new Set(['海外及港澳台', '统招全日制', '统招非全日制', '自考', '其他'])
const STUDY_MODE_ALIASES: Record<string, string> = {
  全日制统招: '统招全日制',
  非全日制统招: '统招非全日制',
  港澳台及海外: '海外及港澳台',
}

/** Normalizes only unambiguous Feishu study-mode synonyms; mixed values stay manual. */
export function normalizeFeishuStudyMode(raw: string): { value?: string; reason?: string } {
  const value = clean(raw)
  if (!value) return { reason: 'missing_confirmed_fact' }
  if (STUDY_MODE_ALIASES[value]) return { value: STUDY_MODE_ALIASES[value] }
  if (KNOWN_STUDY_MODES.has(value)) return { value }
  if (value === '全日制' || value === '非全日制') return { reason: 'study_mode_ambiguous' }
  return { reason: 'option_not_found' }
}

function isFormilyField(field: PageSnapshot['fields'][number]): boolean {
  return field.evidence?.controlSignals.includes('feishu_ud_formily') === true
}

/** Tenant schema exposes Feishu-specific labels whose profile paths are kept inside this platform adapter. */
function applyFeishuOverrides(plan: FillPlan, snapshot: PageSnapshot, profile: Profile): FillPlan {
  let next = plan
  for (const field of snapshot.fields) {
    const section = snapshot.sections.find(item => item.sectionId === field.sectionId)
    const label = clean(field.label)
    if (section?.canonicalGroup === 'education' && label === '学历类型' && field.editable && !field.occupied) {
      const fact = resolveProfileFact(profile, 'education[].studyMode', field.recordIndex)
      const normalized = normalizeFeishuStudyMode(formatValue(fact?.value))
      next = removeField(next, field.fieldId)
      if (fact && normalized.value) {
        next.actions.push({
          actionId: `feishu_study_mode:${field.fieldId}`,
          fieldId: field.fieldId,
          type: 'select_option',
          value: normalized.value,
          source: fact.source,
          confidence: 1,
          recordIndex: field.recordIndex,
        })
      } else {
        next.manualFields.push({ fieldId: field.fieldId, reason: normalized.reason || 'missing_confirmed_fact' })
      }
      continue
    }
    if (section?.canonicalGroup === 'awards' && label === '描述' && field.editable && !field.occupied) {
      const fact = resolveProfileFact(profile, 'awards[].description', field.recordIndex)
      const value = formatValue(fact?.value)
      if (!value) continue
      next = removeField(next, field.fieldId)
      next.actions.push({
        actionId: `feishu_award_description:${field.fieldId}`,
        fieldId: field.fieldId,
        type: 'set_text',
        value,
        source: fact!.source,
        confidence: 1,
        recordIndex: field.recordIndex,
      })
    }
  }
  const applicationAnswer = /招聘信息.*来源|校招志愿.*调配|全球范围.*工作派遣/
  const rewritable = new Set(['unknown_field', 'user_application_answer_required', 'missing_confirmed_fact', 'no_catalog_match'])
  for (const manual of next.manualFields) {
    const field = snapshot.fields.find(item => item.fieldId === manual.fieldId)
    if (field && applicationAnswer.test(field.label) && rewritable.has(manual.reason)) manual.reason = 'user_application_answer_required'
  }
  return next
}

/** Feishu encodes an ongoing end date inside the month range control as "至今". */
export function planFeishu(snapshot: PageSnapshot, profile: Profile): FillPlan {
  let plan = applyFeishuOverrides(planOffline(snapshot, profile), snapshot, profile)

  for (const field of snapshot.fields.filter(item => item.controlType === 'date_range')) {
    const section = snapshot.sections.find(item => item.sectionId === field.sectionId)
    const group = section?.canonicalGroup as keyof Pick<Profile, 'education' | 'work' | 'internships' | 'projects'> | null
    if (!group || !['education', 'work', 'internships', 'projects'].includes(group)) continue
    const records = profile[group] as unknown as Array<Record<string, unknown>>
    const row = records[field.recordIndex]
    plan = removeField(plan, field.fieldId)
    if (!row) {
      plan.manualFields.push({ fieldId: field.fieldId, reason: 'extra_records_manual' })
      continue
    }
    const start = projectCalendarDate(formatValue(row.start), 'month')
    const rawEnd = projectCalendarDate(formatValue(row.end), 'month')
    const ongoing = !formatValue(row.end) || /^至今$|^present$/i.test(formatValue(row.end))
    if (!start || (!ongoing && !rawEnd) || (group === 'education' && ongoing)) {
      plan.manualFields.push({ fieldId: field.fieldId, reason: 'missing_confirmed_fact' })
      continue
    }
    if (!ongoing && start > rawEnd!) {
      plan.manualFields.push({ fieldId: field.fieldId, reason: 'invalid_date_range' })
      continue
    }
    if (ongoing && isFormilyField(field)) {
      plan.manualFields.push({ fieldId: field.fieldId, reason: 'ongoing_not_supported' })
      continue
    }
    const end = ongoing ? '至今' : rawEnd!
    plan.actions.push({
      actionId: `feishu_period:${field.fieldId}`,
      fieldId: field.fieldId,
      type: 'set_date_range',
      value: [start, end],
      source: {
        type: ongoing ? 'derived' : 'profile',
        path: `${group}[].start`,
        inputPaths: [`${group}[].start`, `${group}[].end`],
        recordIds: [String(row.id || '')].filter(Boolean),
      },
      confidence: 1,
      recordIndex: field.recordIndex,
    })
  }

  return plan
}
