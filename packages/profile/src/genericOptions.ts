/** 通用页与本地插件共享的值域规则。只检索当前资料路径，不接受页面脚本或外部答案。 */
import type { FieldSnapshot, PageOption } from '@recruitment/contracts'
import { isPlaceholderOption, matchRankingBucket, normalizeOptionText as clean } from './optionMatch'

// 从已验证的学历、学习形式、证件和语言控件中提取可跨站使用的等价关系。
const levels = [['本科', '大学本科', '本科生', '学士本科', 'Bachelor'], ['硕士', '硕士研究生', '研究生硕士', 'Master'], ['博士', '博士研究生', 'PhD', 'Doctor'], ['大专', '专科', '大学专科']]
const degrees = [['学士', '学士学位', "Bachelor's degree"], ['硕士', '硕士学位', "Master's degree"], ['博士', '博士学位', 'Doctorate']]
const aliases: Record<string, string[][]> = {
  'basic.gender': [['男', '男性', 'male'], ['女', '女性', 'female']],
  'basic.idType': [['身份证', '居民身份证', '中国居民身份证', '中华人民共和国居民身份证']],
  'basic.politicalStatus': [['中共党员', '中国共产党党员'], ['中共预备党员', '中国共产党预备党员'], ['共青团员', '中国共产主义青年团团员']],
  'basic.nationality': [['中国', '中华人民共和国', 'China', '中国大陆', '中国内地']],
  'education[].level': levels, 'derived.highestLevel': levels,
  'education[].academicDegree': degrees, 'derived.highestDegree': degrees,
  'education[].studyMode': [['全日制统招', '全日制统分统招', '统招全日制'], ['全日制非统招', '非统招全日制'], ['全日制', 'full-time', 'full time'], ['非全日制', 'part-time', 'part time']],
  'languages[].proficiency': [['母语', '母语者']],
}
const yesNo = [['是', '有', '具备', 'yes', 'true'], ['否', '无', '没有', '不具备', 'no', 'false']]
const dictionaryPaths = new Set(['education[].school', 'education[].major', 'derived.highestSchool', 'derived.highestMajor'])
const rankingPaths = new Set(['education[].ranking', 'education[].majorRanking', 'education[].classRanking'])

/** 学历类型在不同站点分别指学历层次或学习形式。只按选项文案消歧，不使用内部代码推断。 */
export function educationKind(options: readonly PageOption[]) {
  const names = options.filter(option => !isPlaceholderOption(option)).map(option => clean(option.label))
  const level = names.some(name => levels.some(group => group.some(item => clean(item) === name)) || /^(?:高中|中专|研究生)$/.test(name))
  const mode = names.some(name => /全日制|统招|自考|成人教育|函授|脱产|full-?time|part-?time/.test(name))
  if (level && mode) return 'ambiguous'
  return level ? 'education[].level' : mode ? 'education[].studyMode' : undefined
}

/** 单选弹层在点击后才有值域，允许用本条已确认的学历层次作为另一种解释。 */
export function pendingEducationKind(field: Pick<FieldSnapshot, 'controlType' | 'label'> & Partial<Pick<FieldSnapshot, 'options'>>) {
  return ['search_select', 'popup'].includes(field.controlType) && !field.options?.length && field.label.replace(/[\s*：:]/g, '') === '学历类型'
}

/** 学历、排名、字典及身份类选项必须有确定证据，不能由模型把相近值补成事实。 */
export function strictGenericChoice(path = ''): boolean {
  return dictionaryPaths.has(path) || rankingPaths.has(path) || Object.hasOwn(aliases, path) ||
    /^(?:basic\.(?:currentLocation|nativePlace)|education\[\]\.schoolLocation)(?:\.(?:province|city|district))?$/.test(path) ||
    ['education[].gpa', 'basic.ethnicity', 'basic.idNumber', 'basic.phone', 'basic.email'].includes(path)
}

/** 根据字段问题投影已确认值，不把“全日制”推断为“统招”。 */
export function genericChoiceValue(field: Pick<FieldSnapshot, 'label' | 'controlType'>, path: string | null | undefined, value: string): string {
  if (path !== 'education[].studyMode') return value
  const question = clean(field.label).replace(/[?？:]/g, '')
  if (/^是否(?:为)?统招$/.test(question)) {
    if (/^(?:全日制统招|全日制统分统招|统招(?:非)?全日制|统招)$/.test(clean(value))) return '是'
    if (/^(?:全日制非统招|非统招全日制|非统招)$/.test(clean(value))) return '否'
    return ''
  }
  if (!/^(?:是否(?:为)?全日制|全日制)$/.test(question)) return value
  if (/^(?:全日制(?:统招|非统招|统分统招)?|(?:非)?统招全日制|full-?time)$/.test(clean(value))) return '是'
  if (/^(?:非全日制|统招非全日制|part-?time)$/.test(clean(value))) return '否'
  return ''
}

type Choice = { option?: PageOption; strategy: 'exact' | 'alias' | 'ranking_bucket' | 'education_level' | 'fallback_other' | 'ambiguous' | 'unmatched' }
export type GenericOptionStrategy = Choice['strategy']
export type GenericChoiceTier = 'exact' | 'normalized' | 'fallback_other'

/** 将通用选项命中策略映射为可审计的映射层级；模糊命中仍由服务端单独处理。 */
export function genericChoiceTier(strategy: GenericOptionStrategy): GenericChoiceTier | undefined {
  if (strategy === 'exact') return 'exact'
  if (strategy === 'fallback_other') return 'fallback_other'
  if (strategy === 'alias' || strategy === 'ranking_bucket' || strategy === 'education_level') return 'normalized'
  return undefined
}

/** 同一套规则用于服务端静态选项、离线执行和异步弹层。重名或未知的子类不猜测。 */
export function genericOption(options: readonly PageOption[], value: string, path = '', level = ''): Choice {
  const target = clean(value)
  const usable = options.filter(option => !isPlaceholderOption(option))
  const unique = (hits: PageOption[], strategy: Choice['strategy']): Choice =>
    hits.length === 1 ? { option: hits[0], strategy } : { strategy: hits.length ? 'ambiguous' : 'unmatched' }
  if (!target) return { strategy: 'unmatched' }
  const matches = (option: PageOption, key: string) => clean(option.label) === key || clean(option.value) === key
  const exact = usable.filter(option => matches(option, target))
  if (exact.length) return unique(exact, 'exact')
  if (/^\d{4}$/.test(target) && /\.(?:start|end|birthDate|highestGraduation|date|issuedAt|validUntil|publishedAt|registrationDate)$/.test(path)) {
    return unique(usable.filter(option => clean(option.label) === target + '年'), 'alias')
  }
  if (path === 'education[].studyLength' && /^\d+(?:\.\d+)?年?$/.test(target)) {
    return unique(usable.filter(option => clean(option.label).replace(/年$/, '') === target.replace(/年$/, '')), 'alias')
  }
  if (['basic.currentLocation.city', 'basic.nativePlace.city', 'education[].schoolLocation.city'].includes(path)) {
    return unique(usable.filter(option => clean(option.label).replace(/市$/, '') === target.replace(/市$/, '')), 'alias')
  }
  if (['basic.currentLocation.province', 'basic.nativePlace.province', 'education[].schoolLocation.province'].includes(path)) {
    const base = (name: string) => name.replace(/(?:省|市|壮族自治区|维吾尔自治区|回族自治区|特别行政区|自治区)$/, '')
    return unique(usable.filter(option => base(clean(option.label)) === target || clean(option.label) === base(target)), 'alias')
  }
  if (rankingPaths.has(path)) {
    const bucket = matchRankingBucket(value, usable.map(option => option.label))
    if (bucket) return unique(usable.filter(option => option.label === bucket.value), bucket.tier === 'fallback_other' ? 'fallback_other' : 'ranking_bucket')
  }
  if (dictionaryPaths.has(path)) {
    // 仅接受完整的学历后缀，不把分校、校区、专业方向或任意括号说明当作同义词。
    const sameLevel = levels.find(group => group.some(item => clean(item) === clean(level))) || []
    return unique(usable.filter(option => sameLevel.some(item => clean(option.label) === `${target}(${clean(item)})`)), 'education_level')
  }
  const groups = Object.hasOwn(aliases, path) ? aliases[path] : []
  const alternatives = [...groups, ...yesNo].find(group => group.some(item => clean(item) === target))?.map(clean) || []
  if (path === 'basic.ethnicity' && /^[\u4e00-\u9fff]{1,8}$/.test(target)) alternatives.push(target.endsWith('族') ? target.slice(0, -1) : target + '族')
  // 目标明确包含统招性质时，可以回答粒度更粗的全日制/非全日制题。
  if (path === 'education[].studyMode' && /^(全日制(非)?统招|(非)?统招全日制)$/.test(target) &&
    !usable.some(option => alternatives.some(key => matches(option, key)))) alternatives.push('全日制')
  if (path === 'education[].studyMode' && !usable.some(option => alternatives.some(key => matches(option, key)))) {
    if (/^(全日制统招|统招全日制|全日制统分统招)$/.test(target)) alternatives.push('统招')
    if (/^(全日制非统招|非统招全日制)$/.test(target)) alternatives.push('非统招')
  }
  return unique(usable.filter(option => alternatives.some(key => matches(option, key))), 'alias')
}
