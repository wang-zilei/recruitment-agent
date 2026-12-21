/** Preserve Dayee date precision rules on top of the shared offline planner. */
import type { FillPlan, PageSnapshot, Profile } from '@recruitment/contracts'
import { formatValue, resolveProfileFact } from '@recruitment/profile'
import { planOffline } from '../../planner'

const experienceGroups = new Set(['education', 'work', 'internships', 'projects'])
const dayeeEducationLevels: Record<string, string> = {
  硕士: '硕士研究生',
  博士: '博士研究生',
}

/** Hotjob only offers "国家级及以上" and "其他"; map the confirmed level without inventing one. */
function dayeeAwardLevel(value: string): string {
  const text = value.replace(/\s+/g, '')
  if (/以下|非国家级/.test(text)) return '其他'
  return /国家|国际|全球|世界/.test(text) ? '国家级及以上' : '其他'
}

/** Hotjob's 学历类型 is the Web 学习形式; map to its four page buckets conservatively. */
function dayeeStudyMode(value: string): string | undefined {
  const text = value.replace(/\s+/g, '')
  if (/^其他$/.test(text)) return '其他'
  if (/^自考$/.test(text)) return '自考'
  if (/^(?:成教|成人教育|成人高等教育|成人)$/.test(text)) return '成教'
  if (/非全日制|非统招|海外/.test(text)) return undefined
  if (/^(?:全日制(?:[（(]统招[）)])?|统招|全日制统招|全日制统分统招|统招全日制)$/.test(text)) return '全日制统招'
  return undefined
}

function markManual(plan: FillPlan, fieldId: string, reason: string): FillPlan {
  return {
    ...plan,
    actions: plan.actions.filter(action => action.fieldId !== fieldId),
    manualFields: [
      ...plan.manualFields.filter(field => field.fieldId !== fieldId),
      { fieldId, reason },
    ],
  }
}

/**
 * Hotjob uses a full-day DatePicker, while confirmed experience dates currently
 * carry year-month precision. Do not invent a day when only YYYY-MM is known.
 */
export function planDayee(snapshot: PageSnapshot, profile: Profile): FillPlan {
  // 用户确认后，按资料序号改写可编辑字段；不扩展保存、文件或只读能力。
  let plan = planOffline(snapshot, profile)
  plan = {
    ...plan,
    actions: plan.actions.map(action => {
      const field = snapshot.fields.find(item => item.fieldId === action.fieldId)
      if (field?.label === '籍贯' && action.source.path === 'basic.nativePlace') {
        const city = resolveProfileFact(profile, 'basic.nativePlace.city', field.recordIndex)?.value
        if (city) return { ...action, value: formatValue(city) }
      }
      if (field?.label === '学历' && action.source.path === 'education[].level' && typeof action.value === 'string') {
        const mapped = dayeeEducationLevels[action.value] || action.value
        return mapped === action.value ? action : { ...action, value: mapped, mappingTier: 'normalized' }
      }
      if (field?.label === '奖励级别' && action.source.path === 'awards[].level' && typeof action.value === 'string') {
        const mapped = dayeeAwardLevel(action.value)
        if (mapped === action.value) return action
        return { ...action, value: mapped, mappingTier: mapped === '其他' ? 'fallback_other' : 'normalized' }
      }
      if (field?.label === '学历类型' && action.source.path === 'education[].studyMode' && typeof action.value === 'string') {
        const mapped = dayeeStudyMode(action.value)
        return mapped && mapped !== action.value ? { ...action, value: mapped, mappingTier: 'normalized' } : action
      }
      if (field?.label !== '毕业年份' || typeof action.value !== 'string') return action
      const year = action.value.match(/^(\d{4})(?:-\d{2}(?:-\d{2})?)?$/)?.[1]
      return year ? { ...action, value: year } : action
    }),
  }
  for (const field of snapshot.fields) {
    if (field.label !== '籍贯') continue
    const action = plan.actions.find(item => item.fieldId === field.fieldId)
    if (!action || action.source.path !== 'basic.nativePlace') continue
    if (!resolveProfileFact(profile, 'basic.nativePlace.city', field.recordIndex)?.value) {
      plan = markManual(plan, field.fieldId, 'missing_confirmed_fact')
    }
  }
  for (const field of snapshot.fields) {
    if (field.label !== '学历类型') continue
    const action = plan.actions.find(item => item.fieldId === field.fieldId)
    if (!action || action.source.path !== 'education[].studyMode' || typeof action.value !== 'string') continue
    if (!dayeeStudyMode(action.value)) plan = markManual(plan, field.fieldId, 'page_option_not_found')
  }
  for (const field of snapshot.fields) {
    if (field.controlType !== 'date') continue
    const section = snapshot.sections.find(item => item.sectionId === field.sectionId)
    const group = section?.canonicalGroup as keyof Pick<Profile, 'education' | 'work' | 'internships' | 'projects'> | null
    if (!group || !experienceGroups.has(group)) continue
    const key = /^结束时间/.test(field.label) ? 'end' : /^开始时间/.test(field.label) ? 'start' : null
    if (!key) continue
    const raw = formatValue(resolveProfileFact(profile, `${group}[].${key}`, field.recordIndex)?.value)
    if (key === 'end' && !raw) {
      plan = markManual(plan, field.fieldId, 'ongoing_not_supported')
      continue
    }
    if (raw && !/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
      plan = markManual(plan, field.fieldId, 'date_precision_insufficient')
    }
  }
  return plan
}
