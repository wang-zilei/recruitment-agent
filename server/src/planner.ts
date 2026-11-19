/** 文件作用：服务端模块，负责请求校验、任务编排和受限业务结果。 */
import { randomUUID } from 'node:crypto'
import { fieldCatalog, getProfileValue, groupLabels, formatValue } from '@recruitment/profile'
import { repeatableKeys, type FillAction, type FillPlan, type FieldSnapshot, type MemoryCandidate, type PageModel, type PageOption, type PageSnapshot, type Profile, type RepeatableKey } from '@recruitment/contracts'
import { allowedPath, prohibited } from './security.js'

const regions = ['basic.currentLocation', 'basic.nativePlace', 'education[].schoolLocation']
const groupAliases: Record<string, string[]> = {
  basic: ['基本信息', '个人信息', 'basic', 'personal'], education: ['教育经历', '教育背景', 'education'],
  work: ['工作经历', '工作经验', 'work', 'employment'], internships: ['实习经历', 'internships', 'internship'],
  projects: ['项目经历', '项目经验', 'projects', 'project'], papers: ['论文', '期刊', 'papers', 'publication'],
  languages: ['语言能力', '语言', 'languages', 'language'], portfolio: ['作品集', 'portfolio'], awards: ['荣誉奖励', '奖励', 'awards', 'honors'],
}


export function normalize(text: string): string { return text.toLowerCase().replace(/[\s*：:（）()_\-/]/g, '') }


export function canonicalGroup(snapshot: PageSnapshot, field: FieldSnapshot): string | undefined {
  const repeat = snapshot.repeatableGroups.find(group => group.sectionId === field.sectionId)
  if (repeat) return repeat.canonicalGroup
  const section = snapshot.sections.find(item => item.sectionId === field.sectionId)
  if (section?.canonicalGroup && Object.hasOwn(groupAliases, section.canonicalGroup)) return section.canonicalGroup
  if (Object.hasOwn(groupAliases, field.sectionId)) return field.sectionId
  return Object.entries(groupAliases).find(([, aliases]) => aliases.some(alias => normalize(alias) === normalize(section?.label ?? '')))?.[0]
}


export function matchField(snapshot: PageSnapshot, field: FieldSnapshot): string | null {
  if (prohibited(field) || !field.editable) return null
  if (/可接受|期望|意向|希望|愿意|desired|preferred|willing/i.test(field.label)) return null
  const group = canonicalGroup(snapshot, field)
  const names = [field.label, field.ariaLabel, field.name].map(normalize).filter(Boolean)
  const scored = fieldCatalog.flatMap(catalog => {
    const owner = catalog.path.split(/[.[]/)[0]
    if (group && owner !== group && catalog.path !== 'selfEvaluation') return []
    let score = 0
    for (const alias of [...catalog.aliases, catalog.label]) {
      const needle = normalize(alias)
      if (names.includes(needle)) score = Math.max(score, 3)
      else if (needle.length >= 3 && names.slice(0, 2).some(name => name.includes(needle))) score = Math.max(score, 1)
    }
    const key = catalog.path.split('.').at(-1)!
    if (normalize(field.name) === normalize(key) || (group && normalize(field.name) === normalize(group + key))) score = Math.max(score, 2)

    if (field.controlType === 'date_range' && catalog.path.endsWith('.start') && /时间|日期|date|period/.test(field.label.toLowerCase())) score = Math.max(score, 2)
    return score ? [{ path: catalog.path, score }] : []
  }).sort((a, b) => b.score - a.score)
  if (scored.length && (scored.length === 1 || scored[0].score > scored[1].score)) return scored[0].path
  if (group) {
    const region = group === 'basic' ? (/籍贯|祖籍|native/i.test(field.label) ? 'basic.nativePlace' : 'basic.currentLocation') : group === 'education' ? 'education[].schoolLocation' : null
    const component = /省份|province/i.test(field.label) ? 'province' : /城市|city/i.test(field.label) ? 'city' : /区县|district/i.test(field.label) ? 'district' : null
    if (region && component) return `${region}.${component}`
  }
  return null
}


export function analyze(snapshot: PageSnapshot): PageModel {
  return {
    status: 'page_analyzed', pageType: 'application_form', sections: snapshot.sections, repeatableGroups: snapshot.repeatableGroups,
    needsPopupDecision: snapshot.fields.some(field => !prohibited(field) && ['popup', 'cascade'].includes(field.controlType)),
    fields: snapshot.fields.map(field => {
      const path = matchField(snapshot, field)
      return { fieldId: field.fieldId, canonicalPath: path, recordIndex: field.recordIndex, confidence: path ? 0.98 : 0, controlType: field.controlType, required: field.required, optionSource: field.options.length ? 'page' : 'none', reason: path ? 'catalog_match' : 'manual_field' }
    }),
  }
}


export function fact(profile: Profile, path: string, recordIndex: number): unknown {
  if (!allowedPath(path)) return undefined
  const component = path.match(/\.(province|city|district)$/)?.[1]
  if (component) {
    const region = getProfileValue(profile, path.replace(/\.(province|city|district)$/, ''), recordIndex)
    return region && typeof region === 'object' ? (region as Record<string, string>)[component] : undefined
  }
  return getProfileValue(profile, path, recordIndex)
}


export function projectFacts(profile: Profile, model: PageModel): Array<{ path: string; recordIndex: number; value: unknown }> {
  const seen = new Set<string>()
  return model.fields.flatMap(field => {
    if (!field.canonicalPath || !allowedPath(field.canonicalPath)) return []
    const id = `${field.canonicalPath}:${field.recordIndex}`
    if (seen.has(id)) return []
    seen.add(id)
    const value = fact(profile, field.canonicalPath, field.recordIndex)
    return value === undefined || formatValue(value) === '' ? [] : [{ path: field.canonicalPath, recordIndex: field.recordIndex, value }]
  })
}


export function positionField(field: FieldSnapshot): boolean {
  return /^(意向岗位|意向职位|申请岗位|申请职位|应聘岗位|应聘职位|desiredposition|targetposition)$/.test(normalize(field.label))
}

const synonyms: string[][] = [
  ['男', '男性', 'male'], ['女', '女性', 'female'], ['本科', '学士', 'bachelor', "bachelor's degree"],
  ['硕士', '研究生硕士', 'master', "master's degree"], ['博士', 'doctor', 'phd'], ['是', 'yes', 'true'], ['否', 'no', 'false'],
  ['全日制', 'fulltime'], ['非全日制', 'parttime'],
]
function equivalents(value: string): string[] {
  const normal = normalize(value)
  const set = synonyms.find(group => group.some(item => normalize(item) === normal))
  return set ? set.map(normalize) : [normal]
}


export function chooseOption(options: PageOption[], value: string | string[]): PageOption | undefined {
  const parts = Array.isArray(value) ? value : [value]
  const joined = normalize(parts.join(''))
  const exact = options.filter(option => equivalents(parts.at(-1) ?? '').some(item => item === normalize(option.label) || item === normalize(option.value)) ||
    (option.path?.length && normalize(option.path.join('')) === joined))
  if (exact.length === 1) return exact[0]
  if (parts.length > 1) {
    for (const part of parts) {
      const candidates = options.filter(option => normalize(option.label) === normalize(part) || normalize(option.value) === normalize(part))
      if (candidates.length === 1) return candidates[0]
    }
  }
  return undefined
}

function dateValue(raw: string, control: 'month' | 'date'): string | null {
  const match = raw.trim().match(/^(\d{4})[-/.年](\d{1,2})(?:[-/.月](\d{1,2})日?)?月?$/)
  if (!match) return null
  const year = Number(match[1]), month = Number(match[2]), day = Number(match[3])
  if (month < 1 || month > 12) return null
  const ym = `${match[1]}-${String(month).padStart(2, '0')}`
  if (control === 'month') return ym
  if (!day || day > new Date(Date.UTC(year, month, 0)).getUTCDate()) return null
  return `${ym}-${String(day).padStart(2, '0')}`
}


export function memoryValue(candidates: MemoryCandidate[], field: FieldSnapshot, hostname: string): string | undefined {
  return [...candidates].reverse().find(candidate => candidate.status === 'confirmed' && candidate.scope !== 'profile' && candidate.hostname === hostname && normalize(candidate.sourceLabel) === normalize(field.label))?.value
}


export function plan(snapshot: PageSnapshot, model: PageModel, profile: Profile, position: string, candidates: MemoryCandidate[], mode: FillPlan['modelMode'] = 'mock'): FillPlan {
  const actions: FillAction[] = []
  const manualFields: FillPlan['manualFields'] = []
  for (const group of model.repeatableGroups) {
    const missing = profile[group.canonicalGroup].length - group.recordCount
    if (missing > 0 && group.addButtonId) {
      for (let index = group.recordCount; index < profile[group.canonicalGroup].length; index++) actions.push({ actionId: randomUUID(), fieldId: group.addButtonId, type: 'add_record', value: '', source: { type: 'rule' }, confidence: 1, groupId: group.groupId, recordIndex: index })
    }
  }
  for (const mapping of model.fields) {
    const field = snapshot.fields.find(item => item.fieldId === mapping.fieldId)
    if (!field) continue
    const manual = (reason: string) => { manualFields.push({ fieldId: field.fieldId, reason }) }
    if (prohibited(field) || !field.editable) { manual('user_only_control'); continue }
    const path = mapping.canonicalPath

    if (path?.startsWith('portfolio[].file')) { manual('file_metadata_local_only'); continue }
    let raw = path ? fact(profile, path, mapping.recordIndex) : undefined
    let source: FillAction['source'] = path ? { type: 'profile', path } : { type: 'rule' }
    if (!path && positionField(field) && position) raw = position
    if (!path && !positionField(field)) {
      raw = memoryValue(candidates, field, snapshot.page.hostname)
      source = { type: 'memory' }
    }
    if (raw === undefined || raw === null || formatValue(raw) === '' || (typeof raw === 'number' && raw === 0)) { manual(path ? 'missing_confirmed_fact' : 'unknown_field'); continue }
    let value: string | string[] = typeof raw === 'object' ? regions.includes(path ?? '') ? Object.values(raw).filter(Boolean) as string[] : '' : String(raw)
    let type: FillAction['type'] = 'set_text'
    if (field.controlType === 'date' || field.controlType === 'month') {
      const date = dateValue(String(raw), field.controlType)
      if (!date) { manual('date_precision_or_format'); continue }
      value = date; type = 'set_date'
    } else if (field.controlType === 'date_range' && path?.endsWith('.start')) {
      const end = fact(profile, path.replace(/\.start$/, '.end'), mapping.recordIndex)
      const from = dateValue(String(raw), 'month'), to = dateValue(String(end ?? ''), 'month')
      if (!from || !to) { manual('date_range_incomplete'); continue }
      value = [from, to]; type = 'set_date_range'
    } else if (['cascade', 'popup'].includes(field.controlType) || (field.controlType === 'search_select' && !field.options.length)) {
      type = 'open_popup'
    } else if (['select', 'search_select', 'radio', 'checkbox'].includes(field.controlType)) {
      const requested = field.controlType === 'checkbox' ? Array.isArray(value) ? value : value.split(/\s*[/、]\s*/) : [Array.isArray(value) ? value.join(' / ') : value]
      const selected = requested.map(part => chooseOption(field.options, part))
      if (!requested.length || selected.some(option => !option)) { manual('option_not_found'); continue }
      value = field.controlType === 'checkbox' ? selected.map(option => option!.value || option!.label) : selected[0]!.value || selected[0]!.label
      type = field.controlType === 'radio' ? 'choose_radio' : field.controlType === 'checkbox' ? 'choose_checkbox' : 'select_option'
    } else if (Array.isArray(value)) value = value.join(' / ')
    actions.push({ actionId: randomUUID(), fieldId: field.fieldId, type, value, source, confidence: source.type === 'profile' || source.type === 'rule' ? 0.98 : 0.9, recordIndex: mapping.recordIndex, expected: { text: Array.isArray(value) ? value.join(' / ') : value } })
  }
  return { status: 'values_ready', actions, manualFields, modelMode: mode }
}


export function safeMapping(snapshot: PageSnapshot, field: FieldSnapshot, path: string): boolean {
  if (!allowedPath(path) || prohibited(field) || !field.editable || path.startsWith('portfolio[].file')) return false
  if (/可接受|期望|意向|希望|愿意|desired|preferred|willing/i.test(field.label)) return false
  if (positionField(field) || /工作授权|签证|薪资|期望薪|身份证|证件|work.?authorization|visa|salary|national.?id/i.test(`${field.label} ${field.name}`)) return false
  const group = canonicalGroup(snapshot, field)
  const owner = path.split(/[.[]/)[0]
  if (group && owner !== group && path !== 'selfEvaluation') return false

  if (fieldCatalog.find(item => item.path === path)?.sensitive) return false
  return owner === 'basic' || path === 'selfEvaluation' || repeatableKeys.includes(owner as RepeatableKey)
}


export function modelFields(snapshot: PageSnapshot, ids: Set<string>) {
  return snapshot.fields.filter(field => ids.has(field.fieldId) && !prohibited(field) && field.editable).map(field => ({ fieldId: field.fieldId, label: field.label, section: canonicalGroup(snapshot, field), recordIndex: field.recordIndex, controlType: field.controlType, options: field.options }))
}

export const catalogMetadata = fieldCatalog.filter(field => !field.sensitive && !field.path.startsWith('portfolio[].file')).map(({ path, label }) => ({ path, label, group: groupLabels[path.split(/[.[]/)[0] as keyof typeof groupLabels] }))
