/** Add Feishu month-range and negative work-experience semantics to the shared rules plan. */
import type { FillPlan, PageSnapshot, Profile } from '@recruitment/contracts'
import { formatValue, projectCalendarDate } from '@recruitment/profile'
import { planOffline } from '../../planner'

function removeField(plan: FillPlan, fieldId: string): FillPlan {
  return {
    ...plan,
    actions: plan.actions.filter(action => action.fieldId !== fieldId),
    manualFields: plan.manualFields.filter(field => field.fieldId !== fieldId),
  }
}

const applicationAnswerLabels = new Set(['推荐方式', '意向城市', '期望工作地点', '意向工作地点'])

function normalizedLabel(label: string): string {
  return label.replace(/[\s*：:]/g, '')
}

/** Map only labels whose meaning is fixed by the Feishu section and confirmed profile schema. */
function mappingSnapshot(snapshot: PageSnapshot): PageSnapshot {
  return {
    ...snapshot,
    fields: snapshot.fields.map(field => {
      const section = snapshot.sections.find(item => item.sectionId === field.sectionId)
      if (section?.canonicalGroup === 'awards' && /^描述$/.test(field.label.trim())) return { ...field, label: '获奖情况' }
      return field
    }),
  }
}

/** Feishu encodes an ongoing end date inside the month range control as "至今". */
export function planFeishu(snapshot: PageSnapshot, profile: Profile): FillPlan {
  let plan = planOffline(mappingSnapshot(snapshot), profile)

  // 飞书的投递意向字段不是可自动推导的个人事实；已有选择保留，空白留给候选人在申请页确认。
  for (const field of snapshot.fields.filter(item => applicationAnswerLabels.has(normalizedLabel(item.label)))) {
    plan = removeField(plan, field.fieldId)
    plan.manualFields.push({ fieldId: field.fieldId, reason: field.occupied ? 'existing_value_preserved' : 'user_application_answer_required' })
  }
  // 记录门控由 add_record 路径负责解锁，不作为普通字段写入或人工结果统计。
  for (const field of snapshot.fields.filter(item => item.semanticRole === 'record_gate')) plan = removeField(plan, field.fieldId)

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
