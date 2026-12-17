/** Add Feishu field semantics and month-range rules to the shared rules plan. */
import type { FillAction, FillPlan, PageSnapshot, Profile } from '@recruitment/contracts'
import { formatValue, projectCalendarDate, resolveProfileFact } from '@recruitment/profile'
import { planOffline } from '../../planner'

function removeField(plan: FillPlan, fieldId: string): FillPlan {
  return {
    ...plan,
    actions: plan.actions.filter(action => action.fieldId !== fieldId),
    manualFields: plan.manualFields.filter(field => field.fieldId !== fieldId),
  }
}

function replaceField(plan: FillPlan, fieldId: string, action?: FillAction, manualReason?: string): FillPlan {
  const next = removeField(plan, fieldId)
  return {
    ...next,
    actions: action ? [...next.actions, action] : next.actions,
    manualFields: manualReason ? [...next.manualFields, { fieldId, reason: manualReason }] : next.manualFields,
  }
}

function provinceCityText(profile: Profile, basePath: 'basic.nativePlace' | 'basic.currentLocation'): string {
  const province = formatValue(resolveProfileFact(profile, `${basePath}.province`)?.value).trim()
  const city = formatValue(resolveProfileFact(profile, `${basePath}.city`)?.value).trim()
  if (!province || !city) return ''
  return province === city ? province : `${province}${city}`
}

function locationSource(basePath: 'basic.nativePlace' | 'basic.currentLocation') {
  return { type: 'derived' as const, path: basePath, inputPaths: [`${basePath}.province`, `${basePath}.city`] }
}

/** Apply Feishu-only label and DOM capability variants without adding company or hostname branches. */
function applyFeishuFieldOverrides(plan: FillPlan, snapshot: PageSnapshot, profile: Profile): FillPlan {
  let next = plan
  for (const field of snapshot.fields) {
    const compact = field.label.replace(/[\s*：:（）()_\-/.]/g, '')
    const section = snapshot.sections.find(item => item.sectionId === field.sectionId)
    const group = section?.canonicalGroup || ''
    let action: FillAction | undefined
    let manualReason: string | undefined

    if (field.controlType === 'select' && (field.name === 'current_city' || /^(?:所在地点|现居地|当前城市|所在城市)$/.test(compact))) {
      const city = resolveProfileFact(profile, 'basic.currentLocation.city', field.recordIndex)
      const value = formatValue(city?.value).trim()
      if (city && value) {
        action = {
          actionId: `feishu_city:${field.fieldId}`,
          fieldId: field.fieldId,
          type: 'select_option',
          value,
          source: { type: 'profile', path: 'basic.currentLocation.city' },
          confidence: 1,
          recordIndex: field.recordIndex,
        }
      } else {
        manualReason = 'missing_confirmed_fact'
      }
    } else if (field.controlType === 'text' && /^籍贯(?:填写格式.*)?$/.test(compact)) {
      const value = provinceCityText(profile, 'basic.nativePlace')
      if (value) {
        action = { actionId: `feishu_native_place:${field.fieldId}`, fieldId: field.fieldId, type: 'set_text', value, source: locationSource('basic.nativePlace'), confidence: 1, recordIndex: field.recordIndex }
      } else {
        manualReason = 'missing_confirmed_fact'
      }
    } else if (field.controlType === 'text' && /^(?:目前所在地|现居住地|现居地)(?:填写格式.*)?$/.test(compact)) {
      const value = provinceCityText(profile, 'basic.currentLocation')
      if (value) {
        action = { actionId: `feishu_current_location:${field.fieldId}`, fieldId: field.fieldId, type: 'set_text', value, source: locationSource('basic.currentLocation'), confidence: 1, recordIndex: field.recordIndex }
      } else {
        manualReason = 'missing_confirmed_fact'
      }
    } else if (field.controlType === 'text' && /(?:要求待遇|期望薪资|期望薪酬|薪资要求|薪酬要求)/.test(compact)) {
      manualReason = 'user_application_answer_required'
    } else if (group === 'awards' && field.controlType === 'textarea' && /^(?:描述|获奖情况|奖项说明|奖励说明|荣誉说明)$/.test(compact)) {
      const row = profile.awards[field.recordIndex]
      const value = String(row?.description || '').trim()
      if (value) {
        action = {
          actionId: `feishu_award_description:${field.fieldId}`,
          fieldId: field.fieldId,
          type: 'set_text',
          value,
          source: { type: 'profile', path: 'awards[].description', ...(row?.id ? { recordIds: [row.id] } : {}) },
          confidence: 1,
          recordIndex: field.recordIndex,
        }
      } else {
        manualReason = 'missing_confirmed_fact'
      }
    } else if (group === 'portfolio' && field.controlType === 'textarea' && compact === '描述') {
      manualReason = 'missing_confirmed_fact'
    }

    if (action || manualReason) next = replaceField(next, field.fieldId, action, manualReason)
  }
  return next
}

/** Feishu encodes an ongoing end date inside the month range control as "至今". */
export function planFeishu(snapshot: PageSnapshot, profile: Profile): FillPlan {
  let plan = planOffline(snapshot, profile)
  plan = applyFeishuFieldOverrides(plan, snapshot, profile)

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
