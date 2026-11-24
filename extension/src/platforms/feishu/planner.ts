/** Add Feishu month-range and negative work-experience semantics to the shared rules plan. */
import type { FillPlan, PageSnapshot, Profile } from '@recruitment/contracts'
import { formatValue } from '@recruitment/profile'
import { planOffline } from '../../planner'

function removeField(plan: FillPlan, fieldId: string): FillPlan {
  return {
    ...plan,
    actions: plan.actions.filter(action => action.fieldId !== fieldId),
    manualFields: plan.manualFields.filter(field => field.fieldId !== fieldId),
  }
}

/** Month controls accept a confirmed full date and drop the day without inventing one. */
function monthValue(value: string): string | null {
  const match = value.match(/^(\d{4})-(0[1-9]|1[0-2])(?:-\d{2})?$/)
  return match ? `${match[1]}-${match[2]}` : null
}

function yearValue(value: unknown): string | null {
  const match = formatValue(value).match(/^(\d{4})(?:-|$)/)
  return match?.[1] || null
}

/** Feishu encodes an ongoing end date inside the month range control as "至今". */
export function planFeishu(snapshot: PageSnapshot, profile: Profile): FillPlan {
  let plan = planOffline(snapshot, profile)

  for (const field of snapshot.fields.filter(item => item.controlType === 'month' && /^Y{4}$/i.test(item.placeholder))) {
    const action = plan.actions.find(item => item.fieldId === field.fieldId)
    if (!action) continue
    const year = yearValue(Array.isArray(action.value) ? action.value[0] : action.value)
    if (!year) {
      plan = removeField(plan, field.fieldId)
      plan.manualFields.push({ fieldId: field.fieldId, reason: 'invalid_year_value' })
      continue
    }
    plan = {
      ...plan,
      actions: plan.actions.map(item => item.fieldId === field.fieldId ? { ...item, value: year } : item),
    }
  }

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
    const start = monthValue(formatValue(row.start))
    const rawEnd = monthValue(formatValue(row.end))
    const ongoing = !formatValue(row.end) || /^至今$|^present$/i.test(formatValue(row.end))
    if (!start || (!ongoing && !rawEnd) || (group === 'education' && ongoing)) {
      plan.manualFields.push({ fieldId: field.fieldId, reason: 'missing_confirmed_fact' })
      continue
    }
    if (!ongoing && start > rawEnd!) {
      plan.manualFields.push({ fieldId: field.fieldId, reason: 'invalid_date_range' })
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
