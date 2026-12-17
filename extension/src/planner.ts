/** 文件作用：浏览器插件模块，负责招聘页面识别、结构采集、本地填写和回读。 */
import type { FillAction, FillPlan, PageModel, PageSnapshot, Profile, FieldSnapshot } from '@recruitment/contracts'
import { pageModelSchema } from '@recruitment/contracts'
import { applicationAnswerRequired, categoricalOptionReason, formatValue, genericChoiceValue, matchProfileField, pendingEducationKind, projectCalendarDate, resolveFormMapping, resolveGenericChoice, resolveProfileFact, planRecordStructure, summarizeChoiceEvidence, yearOnlyField } from '@recruitment/profile'
import { safeField } from './safety'

export function matchPath(field: FieldSnapshot, group: string | null): string | null {
  return matchProfileField(field, group)
}


export function analyzeOffline(snapshot: PageSnapshot): PageModel {
  return pageModelSchema.parse({ status: 'page_analyzed', pageType: 'application_form', sections: snapshot.sections, repeatableGroups: snapshot.repeatableGroups, needsPopupDecision: snapshot.fields.some(field => ['popup', 'cascade'].includes(field.controlType)), fields: snapshot.fields.map(field => ({ fieldId: field.fieldId, canonicalPath: safeField(field) ? resolveFormMapping(snapshot.page, field, snapshot.sections.find(section => section.sectionId === field.sectionId)?.canonicalGroup || null).path : null, recordIndex: field.recordIndex, confidence: 1, controlType: field.controlType, required: field.required, optionSource: field.options.length ? 'page' : 'none' })) })
}


export function planOffline(snapshot: PageSnapshot, profile: Profile, _position = '', options: { overwriteExisting?: boolean } = {}): FillPlan {
  const model = analyzeOffline(snapshot)
  const structure = planRecordStructure(snapshot, profile)
  const actions: FillPlan['actions'] = [...structure.actions]
  const manualFields: FillPlan['manualFields'] = [...structure.manualFields]
  for (const field of snapshot.fields) {
    if (field.semanticRole === 'record_gate') continue
    const mapped = model.fields.find(item => item.fieldId === field.fieldId)
    const path = mapped?.canonicalPath
    if (field.evidence?.controlSignals.includes('record_owner_ambiguous')) { manualFields.push({ fieldId: field.fieldId, reason: 'record_owner_ambiguous' }); continue }
    if (field.occupied && !options.overwriteExisting) { manualFields.push({ fieldId: field.fieldId, reason: 'existing_value_preserved' }); continue }
    if (!safeField(field)) { manualFields.push({ fieldId: field.fieldId, reason: 'user_only_control' }); continue }
    const kindPicker = snapshot.page.platform === 'generic' && path === 'education[].studyMode' && pendingEducationKind(field)
    const fact = path ? resolveProfileFact(profile, path, field.recordIndex) ??
      (kindPicker ? resolveProfileFact(profile, 'education[].level', field.recordIndex) : undefined) : undefined
    let raw = fact?.value
    if (field.controlType === 'date_range') {
      const group = snapshot.sections.find(section => section.sectionId === field.sectionId)?.canonicalGroup
      if (path?.endsWith('.start') && group && ['education', 'work', 'internships', 'projects', 'campusActivities'].includes(group)) raw = [resolveProfileFact(profile, `${group}[].start`, field.recordIndex)?.value, resolveProfileFact(profile, `${group}[].end`, field.recordIndex)?.value].map(formatValue)
    }
    let value = Array.isArray(raw) ? raw.map(formatValue) : formatValue(raw)
    if (snapshot.page.platform === 'generic' && typeof value === 'string' && value) {
      value = genericChoiceValue(field, path, value)
      if (!value) { manualFields.push({ fieldId: field.fieldId, reason: 'study_mode_ambiguous' }); continue }
    }
    if (!value || (Array.isArray(value) && value.some(item => !item))) { manualFields.push({ fieldId: field.fieldId, reason: path ? 'missing_confirmed_fact' : applicationAnswerRequired(field) ? 'user_application_answer_required' : 'unknown_field' }); continue }
    const categoryReason = categoricalOptionReason(path, raw, field.options)
    if (categoryReason) { manualFields.push({ fieldId: field.fieldId, reason: categoryReason }); continue }
    if (snapshot.page.platform === 'generic' && yearOnlyField(field, path)) {
      const year = typeof value === 'string' ? projectCalendarDate(value, 'year') : null
      if (!year) { manualFields.push({ fieldId: field.fieldId, reason: 'invalid_year_value' }); continue }
      value = year
    } else if (field.controlType === 'date' || field.controlType === 'month') {
      const target = field.controlType === 'month' && field.adapterId === 'feishu' && /^Y{4}$/i.test(field.placeholder) ? 'year' : field.controlType
      const date = typeof value === 'string' ? projectCalendarDate(value, target) : null
      if (!date) { manualFields.push({ fieldId: field.fieldId, reason: target === 'year' ? 'invalid_year_value' : 'date_precision_or_format' }); continue }
      value = date
    } else if (field.controlType === 'date_range' && snapshot.page.platform === 'generic' && Array.isArray(value)) {
      const signals = field.evidence?.controlSignals || []
      if (signals.includes('range_precision_conflict')) { manualFields.push({ fieldId: field.fieldId, reason: 'date_precision_or_format' }); continue }
      const precision = signals.includes('range_year') ? 'year' : signals.includes('range_date') ? 'date' : signals.includes('range_month') ? 'month' : undefined
      const dates = value.map(part => precision ? projectCalendarDate(part, precision) : part)
      if (!dates[0] || !dates[1]) { manualFields.push({ fieldId: field.fieldId, reason: 'date_range_incomplete' }); continue }
      value = [dates[0], dates[1]]
    } else if (field.controlType === 'date_range' && field.adapterId === 'sd-date' && Array.isArray(value)) {
      // The observed Sugar Design range has four year/month members.
      const start = projectCalendarDate(value[0], 'month')
      const end = /^至今$|^present$/i.test(value[1]) ? '至今' : projectCalendarDate(value[1], 'month')
      if (!start || !end) { manualFields.push({ fieldId: field.fieldId, reason: 'date_range_incomplete' }); continue }
      value = [start, end]
    }
    const type = field.controlType === 'radio' ? 'choose_radio' : field.controlType === 'checkbox' ? 'choose_checkbox' : field.controlType === 'date' || field.controlType === 'month' ? 'set_date' : field.controlType === 'date_range' ? 'set_date_range' : ['select', 'search_select', 'cascade', 'popup'].includes(field.controlType) ? 'select_option' : 'set_text'
    if (fact && type === 'set_date_range' && path) fact.source.inputPaths = [path, path.replace(/\.start$/, '.end')]
    const educationLevel = path && (kindPicker || /^education\[\]\.(school|major)$/.test(path)) ? formatValue(resolveProfileFact(profile, 'education[].level', field.recordIndex)?.value) : ''
    let mappingEvidence: Pick<FillAction, 'mappingTier' | 'matchScore' | 'matchMargin' | 'runnerUpLabel'> | undefined
    if (field.options.length && ['select', 'search_select', 'radio', 'checkbox'].includes(field.controlType)) {
      const wanted = field.controlType === 'checkbox'
        ? (Array.isArray(value) ? value.map(String) : String(value).split(/\s*[/、]\s*/).filter(Boolean))
        : [Array.isArray(value) ? value.join(' / ') : String(value)]
      const choices = wanted.map(part => resolveGenericChoice(field.options, part, { path: path || '', level: educationLevel, controlType: field.controlType }))
      if (choices.some(choice => choice.reason === 'fallback_other_not_allowed')) { manualFields.push({ fieldId: field.fieldId, reason: 'option_not_found' }); continue }
      mappingEvidence = summarizeChoiceEvidence(choices)
    }
    actions.push({ actionId: `offline_${field.fieldId}`, fieldId: field.fieldId, type, value, source: fact?.source || { type: 'profile', path: path! }, confidence: 1, recordIndex: field.recordIndex, ...(mappingEvidence || {}), ...(educationLevel ? { selectionContext: { educationLevel } } : {}) })
  }
  return { status: 'values_ready', actions, manualFields, modelMode: 'rules', recordTasks: structure.recordTasks }
}
