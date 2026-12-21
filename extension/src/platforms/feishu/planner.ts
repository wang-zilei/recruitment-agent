/** Add Feishu-only field semantics and date rules to the shared rules plan. */
import type { FillAction, FillPlan, PageSnapshot, Profile } from '@recruitment/contracts'
import { formatValue, projectCalendarDate, resolveProfileFact } from '@recruitment/profile'
import { planOffline } from '../../planner'
import { safeField } from '../../safety'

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

const fixedApplicationLabels = new Set(['推荐方式', '意向城市', '期望工作地点', '意向工作地点'])
const applicationQuestionPattern = /招聘信息.*来源|校招志愿.*调配|全球范围.*工作派遣/

function compactLabel(label: string): string {
  return clean(label).replace(/[\s*：:（）()_\-/.]/g, '')
}

function isApplicationAnswer(label: string, name?: string): boolean {
  const compact = compactLabel(label)
  // 蔚来把候选人的 Web 意向地点放在基本信息里并使用 preferred_city_list 数据键；旧页面同名申请题仍保持人工。
  if (compact === '期望工作地点' && name === 'preferred_city_list') return false
  return fixedApplicationLabels.has(compact) || applicationQuestionPattern.test(compact)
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
    const compact = compactLabel(field.label)
    const section = snapshot.sections.find(item => item.sectionId === field.sectionId)
    const group = section?.canonicalGroup || ''
    // 投递意向、志愿调配和招聘来源是候选人在申请页确认的答案，不能从简历事实推导。
    if (isApplicationAnswer(field.label, field.name)) {
      next = replaceField(next, field.fieldId, undefined, field.occupied ? 'existing_value_preserved' : 'user_application_answer_required')
      continue
    }
    if (!safeField(field)) {
      if (field.controlType === 'readonly' && field.occupied) next = replaceField(next, field.fieldId, undefined, 'existing_value_preserved')
      continue
    }

    let action: FillAction | undefined
    let manualReason: string | undefined

    if (field.controlType === 'select' && (field.name === 'current_city' || /^(?:所在地点|现居地|当前城市|所在城市)$/.test(compact))) {
      const city = resolveProfileFact(profile, 'basic.currentLocation.city', field.recordIndex)
      const value = formatValue(city?.value).trim()
      if (city && value) {
        action = { actionId: `feishu_city:${field.fieldId}`, fieldId: field.fieldId, type: 'select_option', value, source: { type: 'profile', path: 'basic.currentLocation.city' }, confidence: 1, recordIndex: field.recordIndex }
      } else {
        manualReason = 'missing_confirmed_fact'
      }
    } else if (field.controlType === 'select' && (field.name === 'hometown_city' || /^家乡$/.test(compact))) {
      const city = resolveProfileFact(profile, 'basic.nativePlace.city', field.recordIndex)
      const value = formatValue(city?.value).trim()
      if (city && value) {
        action = { actionId: `feishu_hometown_city:${field.fieldId}`, fieldId: field.fieldId, type: 'select_option', value, source: { type: 'profile', path: 'basic.nativePlace.city' }, confidence: 1, recordIndex: field.recordIndex }
      } else {
        manualReason = 'missing_confirmed_fact'
      }
    } else if (field.controlType === 'select' && field.name === 'preferred_city_list') {
      const locations = resolveProfileFact(profile, 'basic.targetLocations', field.recordIndex)
      const value = formatValue(locations?.value).trim()
      if (locations && value) {
        action = { actionId: `feishu_preferred_cities:${field.fieldId}`, fieldId: field.fieldId, type: 'select_option', value, source: { type: 'profile', path: 'basic.targetLocations' }, confidence: 1, recordIndex: field.recordIndex }
      } else {
        manualReason = 'missing_confirmed_fact'
      }
    } else if (field.controlType === 'text' && /^籍贯(?:填写格式.*)?$/.test(compact)) {
      const value = provinceCityText(profile, 'basic.nativePlace')
      if (value) action = { actionId: `feishu_native_place:${field.fieldId}`, fieldId: field.fieldId, type: 'set_text', value, source: locationSource('basic.nativePlace'), confidence: 1, recordIndex: field.recordIndex }
      else manualReason = 'missing_confirmed_fact'
    } else if (field.controlType === 'text' && /^(?:目前所在地|现居住地|现居地)(?:填写格式.*)?$/.test(compact)) {
      const value = provinceCityText(profile, 'basic.currentLocation')
      if (value) action = { actionId: `feishu_current_location:${field.fieldId}`, fieldId: field.fieldId, type: 'set_text', value, source: locationSource('basic.currentLocation'), confidence: 1, recordIndex: field.recordIndex }
      else manualReason = 'missing_confirmed_fact'
    } else if (field.controlType === 'text' && /(?:要求待遇|期望薪资|期望薪酬|薪资要求|薪酬要求)/.test(compact)) {
      manualReason = 'user_application_answer_required'
    } else if (field.controlType === 'select' && group === 'education' && compact === '学历类型') {
      const fact = resolveProfileFact(profile, 'education[].studyMode', field.recordIndex)
      const normalized = normalizeFeishuStudyMode(formatValue(fact?.value))
      if (fact && normalized.value) {
        action = { actionId: `feishu_study_mode:${field.fieldId}`, fieldId: field.fieldId, type: 'select_option', value: normalized.value, source: fact.source, confidence: 1, recordIndex: field.recordIndex }
      } else {
        manualReason = normalized.reason || 'missing_confirmed_fact'
      }
    } else if (group === 'awards' && field.controlType === 'textarea' && /^(?:描述|获奖情况|奖项说明|奖励说明|荣誉说明)$/.test(compact)) {
      const row = profile.awards[field.recordIndex]
      const value = String(row?.description || '').trim()
      if (value) {
        action = { actionId: `feishu_award_description:${field.fieldId}`, fieldId: field.fieldId, type: 'set_text', value, source: { type: 'profile', path: 'awards[].description', ...(row?.id ? { recordIds: [row.id] } : {}) }, confidence: 1, recordIndex: field.recordIndex }
      } else {
        manualReason = 'missing_confirmed_fact'
      }
    } else if (group === 'portfolio' && field.controlType === 'textarea' && compact === '描述') {
      manualReason = 'missing_confirmed_fact'
    }

    if (action || manualReason) next = replaceField(next, field.fieldId, action, manualReason)
  }
  // 记录门控由 add_record 路径负责解锁，不作为普通字段写入或人工结果统计。
  for (const field of snapshot.fields.filter(item => item.semanticRole === 'record_gate')) next = removeField(next, field.fieldId)
  return next
}

/** Feishu encodes an ongoing end date inside the month range control as "至今". */
export function planFeishu(snapshot: PageSnapshot, profile: Profile): FillPlan {
  let plan = applyFeishuFieldOverrides(planOffline(snapshot, profile), snapshot, profile)

  for (const field of snapshot.fields.filter(item => item.controlType === 'date_range' && safeField(item))) {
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
