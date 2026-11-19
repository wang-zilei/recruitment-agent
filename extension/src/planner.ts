/** 文件作用：浏览器插件模块，负责招聘页面识别、结构采集、本地填写和学习队列。 */
import type { FillPlan, PageModel, PageSnapshot, Profile, FieldSnapshot } from '@recruitment/contracts'
import { fieldCatalog, formatValue, getProfileValue } from '@recruitment/profile'
import { safeField } from './safety'

const normalize = (value: string) => value.toLowerCase().replace(/[\s*：:_-]/g, '')


export function matchPath(field: FieldSnapshot, group: string | null): string | null {
  if (/可接受|期望|意向|希望|愿意|desired|preferred|willing/i.test(field.label)) return null
  const label = normalize(field.label)
  const name = normalize(field.name)
  const scored = fieldCatalog.filter(item => {
    if (item.path.startsWith('portfolio[].file')) return false
    const owner = item.path.split(/[.[]/)[0]
    return group ? owner === group || item.path === 'selfEvaluation' : !item.path.includes('[]')
  }).map(item => {
    const labels = [item.label, ...item.aliases].map(normalize)
    const leaf = normalize(item.path.split('.').at(-1) || '')
    const score = labels.includes(label) ? 100 : labels.some(alias => alias.length >= 3 && label.includes(alias)) ? 60 : (name === leaf && !!group) ? 50 : 0
    return { path: item.path, score }
  }).filter(item => item.score > 0).sort((a, b) => b.score - a.score)
  if (!scored.length || (scored[1] && scored[0].score === scored[1].score)) return null
  return scored[0].path
}


export function analyzeOffline(snapshot: PageSnapshot): PageModel {
  return { status: 'page_analyzed', pageType: 'application_form', sections: snapshot.sections, repeatableGroups: snapshot.repeatableGroups, needsPopupDecision: snapshot.fields.some(field => ['popup', 'cascade'].includes(field.controlType)), fields: snapshot.fields.map(field => ({ fieldId: field.fieldId, canonicalPath: safeField(field) ? matchPath(field, snapshot.sections.find(section => section.sectionId === field.sectionId)?.canonicalGroup || null) : null, recordIndex: field.recordIndex, confidence: 1, controlType: field.controlType, required: field.required, optionSource: field.options.length ? 'page' : 'none' })) }
}


export function planOffline(snapshot: PageSnapshot, profile: Profile, position = ''): FillPlan {
  const model = analyzeOffline(snapshot)
  const actions: FillPlan['actions'] = []
  const manualFields: FillPlan['manualFields'] = []
  for (const field of snapshot.fields) {
    const mapped = model.fields.find(item => item.fieldId === field.fieldId)
    const path = mapped?.canonicalPath
    if (!safeField(field)) { manualFields.push({ fieldId: field.fieldId, reason: 'user_only_control' }); continue }
    const job = /^(意向岗位|应聘岗位|申请职位|desired\s*position)$/i.test(field.label)
    let raw = path ? getProfileValue(profile, path, field.recordIndex) : job ? position : undefined
    if (field.controlType === 'date_range') {
      const group = snapshot.sections.find(section => section.sectionId === field.sectionId)?.canonicalGroup
      if (group && ['education', 'work', 'internships', 'projects'].includes(group)) raw = [getProfileValue(profile, `${group}[].start`, field.recordIndex), getProfileValue(profile, `${group}[].end`, field.recordIndex)].map(formatValue)
    }
    const value = Array.isArray(raw) ? raw.map(formatValue) : formatValue(raw)
    if (!value || (Array.isArray(value) && value.some(item => !item))) { manualFields.push({ fieldId: field.fieldId, reason: path ? 'missing_confirmed_fact' : 'unknown_field' }); continue }
    const type = field.controlType === 'radio' ? 'choose_radio' : field.controlType === 'checkbox' ? 'choose_checkbox' : field.controlType === 'date' || field.controlType === 'month' ? 'set_date' : field.controlType === 'date_range' ? 'set_date_range' : ['select', 'search_select', 'cascade', 'popup'].includes(field.controlType) ? 'select_option' : 'set_text'
    actions.push({ actionId: `offline_${field.fieldId}`, fieldId: field.fieldId, type, value, source: { type: 'profile', ...(path ? { path } : {}) }, confidence: 1, recordIndex: field.recordIndex })
  }
  return { status: 'values_ready', actions, manualFields, modelMode: 'rules' }
}
