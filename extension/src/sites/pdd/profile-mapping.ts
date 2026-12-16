/** 拼多多两页共用的字段规格与资料映射；页面差异只在区块定位与保存语义。 */
import type { FillAction, Profile, RepeatableKey } from '@recruitment/contracts'
import { matchRankingBucket, projectCalendarDate, resolveProfileFact } from '@recruitment/profile'
import { clean, same, type ControlKind } from './shared'

export type { ControlKind }
export type Transform = 'gender' | 'ethnicity' | 'idType' | 'educationLevel' | 'scoreRank' | 'studyMode' | 'languageLevel' | 'address'
export type ItemSpec = {
  key: string
  /** 页面 label，去掉冒号后精确匹配。 */
  label: string
  /** 没有可见 label 时使用的稳定页面选择器。 */
  selector?: string
  kind: ControlKind
  path?: string
  field?: string
  transform?: Transform
  sensitive?: boolean
  maxLength?: number
  manualReason?: string
  /** 页面为新记录预置的默认值，不属于用户事实。 */
  createDefault?: string
}
/** 映射只需要区块的语义身份，定位与保存策略由各适配器自己决定。 */
export type MappingSection = { key: string; mode: 'single' | 'records'; canonicalGroup?: RepeatableKey }
export type RowEntry = { row: Record<string, unknown>; collection: string }

export const sectionItems: Record<string, ItemSpec[]> = {
  basic: [
      { key: 'name', label: '姓名', kind: 'text', path: 'basic.fullName', sensitive: true, maxLength: 200 },
      { key: 'gender', label: '性别', kind: 'radio', path: 'basic.gender', transform: 'gender', sensitive: true, createDefault: '男' },
      { key: 'nation', label: '民族', kind: 'ant_select', path: 'basic.ethnicity', transform: 'ethnicity', sensitive: true },
      { key: 'birth', label: '出生年月', kind: 'month', path: 'basic.birthDate', sensitive: true },
      { key: 'phone', label: '手机号码', kind: 'text', path: 'basic.phone', sensitive: true, manualReason: 'not_editable' },
      { key: 'cardType', label: '证件类型', kind: 'ant_select', path: 'basic.idType', transform: 'idType', sensitive: true },
      { key: 'cardNo', label: '证件号码', kind: 'text', path: 'basic.idNumber', sensitive: true, maxLength: 50 },
      { key: 'graduateSchool', label: '毕业学校', kind: 'rocket_select', path: 'derived.highestSchool', maxLength: 100 },
      { key: 'graduateCollege', label: '毕业学院', kind: 'text', path: 'derived.highestCollege', maxLength: 200 },
      { key: 'speciality', label: '毕业学校专业', kind: 'text', path: 'derived.highestMajor', maxLength: 100 },
      { key: 'educationBackground', label: '最高学历', kind: 'ant_select', path: 'derived.highestLevel', transform: 'educationLevel' },
      { key: 'scholarshipType', label: '奖学金类型', kind: 'ant_select', manualReason: 'no_profile_source' },
      { key: 'email', label: '邮箱', kind: 'text', path: 'basic.email', sensitive: true, maxLength: 50 },
      { key: 'webChat', label: '微信号', kind: 'text', path: 'basic.wechat', sensitive: true, maxLength: 30 },
      { key: 'currentAddress', label: '现家庭住址', kind: 'cascader', path: 'basic.currentLocation', transform: 'address', sensitive: true },
      { key: 'awards', label: '评奖评优/竞赛获奖', kind: 'textarea', field: '__awards', maxLength: 500 },
      { key: 'theoryPublish', label: '发表论文情况', kind: 'textarea', field: '__papers', maxLength: 500 },
  ],
  certificate: [
      { key: 'certificateName', label: '证书名称', kind: 'text', field: 'name', maxLength: 200 },
      { key: 'certificateFiles', label: '证书附件', kind: 'file', manualReason: 'file_metadata_local_only' },
  ],
  education: [
      { key: 'startDate', label: '开始年月', kind: 'month', field: 'start' },
      { key: 'endDate', label: '毕业年月', kind: 'month', field: 'end' },
      { key: 'school', label: '学校名称', kind: 'rocket_select', field: 'school' },
      { key: 'education', label: '学历', kind: 'ant_select', field: 'level', transform: 'educationLevel' },
      { key: 'speciality', label: '专业名称', kind: 'text', field: 'major', maxLength: 100 },
      { key: 'rank', label: '成绩排名', kind: 'ant_select', field: 'ranking', transform: 'scoreRank' },
      { key: 'college', label: '学院', kind: 'text', field: 'college', maxLength: 100 },
      { key: 'laboratory', label: '实验室', kind: 'text', field: 'laboratory', maxLength: 100 },
      { key: 'degreeType', label: '学历类型', kind: 'ant_select', field: 'studyMode', transform: 'studyMode' },
      { key: 'hasPostgraduateRecommendation', label: '是否保研', kind: 'ant_select', field: 'postgraduateRecommendation' },
      { key: 'hasPreAssociateDegree', label: '是否专转本/专升本/自考本科/持有前置专科学历', kind: 'ant_select', field: 'priorAssociateDegree' },
      { key: 'hasDeparture', label: '留学期间是否有出境记录', kind: 'ant_select', field: 'overseasDeparture' },
      { key: 'hasOffline', label: '留学期间是否参加线下授课', kind: 'ant_select', field: 'offlineStudy' },
      { key: 'offlineDuration', label: '线下授课累计时长', kind: 'ant_select', field: 'offlineStudyDuration' },
  ],
  language: [
      { key: 'type', label: '语种', kind: 'rocket_select', field: 'name', createDefault: '英语' },
      { key: 'selfAssessmentLevel', label: '等级自评', kind: 'rocket_select', field: 'proficiency', transform: 'languageLevel' },
      { key: 'relatedCertificates', label: '相关证书', kind: 'rocket_multi', field: 'certificate' },
      { key: 'translationExperience', label: '笔译经验', kind: 'rocket_select', field: 'translationExperience' },
      { key: 'interpretationExperience', label: '口译经验', kind: 'rocket_select', field: 'interpretationExperience' },
      { key: 'studyOverseaLivingExperience', label: '留学/生活经验', kind: 'rocket_select', field: 'overseasExperience' },
      { key: 'certificateFiles', label: '证书附件', kind: 'file', manualReason: 'file_metadata_local_only' },
  ],
  languageGate: [
      { key: 'hasOtherLanguage', label: '是否掌握母语以外的其他语言能力', kind: 'radio', path: 'derived.hasLanguage' },
  ],
  selfAssessment: [
      { key: 'selfAssessment', label: '自我评价', selector: '#selfAssessment', kind: 'textarea', path: 'selfEvaluation', maxLength: 10000 },
  ],
  account: [
      { key: 'platform', label: '社交平台', kind: 'text', manualReason: 'no_profile_source', maxLength: 100 },
      { key: 'account', label: '用户ID/URL', kind: 'text', manualReason: 'no_profile_source', maxLength: 500 },
  ],
  resume: [
      { key: 'resumeFile', label: '简历附件', kind: 'file', manualReason: 'file_metadata_local_only' },
  ],
  workFile: [
      { key: 'workFile', label: '作品集附件', kind: 'file', manualReason: 'file_metadata_local_only' },
  ],
}

const aliases: Record<string, Record<string, string>> = {
  gender: { 男: '男', 男性: '男', 女: '女', 女性: '女' },
  ethnicity: { 汉: '汉族', 汉族: '汉族', 回: '回族', 回族: '回族', 满: '满族', 满族: '满族', 壮: '壮族', 壮族: '壮族', 苗: '苗族', 苗族: '苗族', 彝: '彝族', 彝族: '彝族', 藏: '藏族', 藏族: '藏族', 蒙: '蒙古族', 蒙古: '蒙古族', 蒙古族: '蒙古族', 维: '维吾尔族', 维吾尔: '维吾尔族', 维吾尔族: '维吾尔族', 朝: '朝鲜族', 朝鲜: '朝鲜族', 朝鲜族: '朝鲜族', 侗: '侗族', 侗族: '侗族', 瑶: '瑶族', 瑶族: '瑶族', 白: '白族', 白族: '白族', 土家: '土家族', 土家族: '土家族', 哈尼: '哈尼族', 哈尼族: '哈尼族', 哈萨克: '哈萨克族', 哈萨克族: '哈萨克族', 傣: '傣族', 傣族: '傣族', 黎: '黎族', 黎族: '黎族', 傈僳: '傈僳族', 傈僳族: '傈僳族', 佤: '佤族', 佤族: '佤族', 畲: '畲族', 畲族: '畲族', 高山: '高山族', 高山族: '高山族', 拉祜: '拉祜族', 拉祜族: '拉祜族', 水: '水族', 水族: '水族', 东乡: '东乡族', 东乡族: '东乡族', 纳西: '纳西族', 纳西族: '纳西族', 景颇: '景颇族', 景颇族: '景颇族', 柯尔克孜: '柯尔克孜族', 柯尔克孜族: '柯尔克孜族', 土: '土族', 土族: '土族', 达斡尔: '达斡尔族', 达斡尔族: '达斡尔族', 仫佬: '仫佬族', 仫佬族: '仫佬族', 羌: '羌族', 羌族: '羌族', 布朗: '布朗族', 布朗族: '布朗族', 撒拉: '撒拉族', 撒拉族: '撒拉族', 毛南: '毛南族', 毛南族: '毛南族', 仡佬: '仡佬族', 仡佬族: '仡佬族', 锡伯: '锡伯族', 锡伯族: '锡伯族', 阿昌: '阿昌族', 阿昌族: '阿昌族', 普米: '普米族', 普米族: '普米族', 塔吉克: '塔吉克族', 塔吉克族: '塔吉克族', 怒: '怒族', 怒族: '怒族', 乌孜别克: '乌孜别克族', 乌孜别克族: '乌孜别克族', 俄罗斯: '俄罗斯族', 俄罗斯族: '俄罗斯族', 鄂温克: '鄂温克族', 鄂温克族: '鄂温克族', 德昂: '德昂族', 德昂族: '德昂族', 保安: '保安族', 保安族: '保安族', 裕固: '裕固族', 裕固族: '裕固族', 京: '京族', 京族: '京族', 塔塔尔: '塔塔尔族', 塔塔尔族: '塔塔尔族', 独龙: '独龙族', 独龙族: '独龙族', 鄂伦春: '鄂伦春族', 鄂伦春族: '鄂伦春族', 赫哲: '赫哲族', 赫哲族: '赫哲族', 门巴: '门巴族', 门巴族: '门巴族', 珞巴: '珞巴族', 珞巴族: '珞巴族', 基诺: '基诺族', 基诺族: '基诺族' },
  idType: { 居民身份证: '身份证', 中国居民身份证: '身份证', 身份证: '身份证', 护照: '护照', 港澳居民来往内地通行证: '港澳居民来往内地通行证', 台湾居民来往大陆通行证: '台湾居民来往大陆通行证', 永久居留证: '永久居留证', 香港身份证: '香港身份证', 澳门身份证: '澳门身份证', 其他: '其他', 其它: '其他' },
  educationLevel: { 博士: '博士', 博士研究生: '博士', 硕士: '硕士', 硕士研究生: '硕士', 研究生: '硕士', 本科: '本科', 大学本科: '本科', 学士: '本科', 大专: '大专', 专科: '大专', 中专: '中专', 高中: '高中', 初中: '初中', 小学: '小学' },
  scoreRank: { '前5%': 'top10%', '前10%': 'top10%', '前10': 'top10%', top10: 'top10%', '前20%': 'top30%', '前30%': 'top30%', '前30': 'top30%', top30: 'top30%', '前50%': 'top50%', '前50': 'top50%', top50: 'top50%', 其他: '其他', 其它: '其他' },
  studyMode: { 全日制统招: '统招全日制', 统招全日制: '统招全日制', 全日制: '统招全日制', 统招非全日制: '统招非全日制', 非全日制: '统招非全日制', 海外及港澳台: '海外及港澳台', 海外: '海外及港澳台', 港澳台: '海外及港澳台', 自考: '自考', 其他: '其他', 其它: '其他' },
  languageLevel: { 母语: '母语者', 母语者: '母语者', 完全专业水平: '完全专业水平', 专业工作水平: '专业工作水平', 工作水平: '工作水平', 熟练: '工作水平', 有限工作水平: '有限工作水平', 良好: '有限工作水平', 初级: '初级水平', 初级水平: '初级水平', 一般: '初级水平' },
}





export function rowsFor(profile: Profile, section: MappingSection): RowEntry[] {
  if (section.canonicalGroup === 'education') return profile.education.map(row => ({ row: row as unknown as Record<string, unknown>, collection: 'education' }))
  if (section.canonicalGroup === 'languages') return profile.languages.map(row => ({ row: row as unknown as Record<string, unknown>, collection: 'languages' }))
  if (section.canonicalGroup === 'certificates') return profile.certificates.map(row => ({ row: row as unknown as Record<string, unknown>, collection: 'certificates' }))
  return []
}

/** 复用共享的最高学历派生，避免在适配器里复制排序规则。 */
export function highestEducation(profile: Profile): Profile['education'][number] | undefined {
  const fact = resolveProfileFact(profile, 'derived.highestSchool')
  const id = fact?.source.recordIds?.[0]
  return id ? profile.education.find(row => row.id === id) : undefined
}

export function mapAlias(kind: string, value: string): string | undefined {
  if (!value) return undefined
  const table = aliases[kind]
  if (!table) return undefined
  return table[value] || table[value.replace(/\s+/g, '')] || (Object.values(table).find(target => same(target, value)) as string | undefined)
}

export function basicFact(profile: Profile, path: string): string {
  const fact = resolveProfileFact(profile, path)
  return fact ? clean(String(fact.value)) : ''
}

export function joinedList(rows: Array<Record<string, unknown>>, keys: string[], limit = 500): string {
  const parts = rows.map(row => keys.map(key => clean(String(row[key] || ''))).filter(Boolean).join(' ')).filter(Boolean)
  return parts.join('；').slice(0, limit)
}

export function mappedValue(profile: Profile, section: MappingSection, spec: ItemSpec, recordIndex: number): { value: string | string[]; source: FillAction['source']; reason?: string; mappingTier?: FillAction['mappingTier'] } | undefined {
  const row = section.mode === 'records' ? rowsFor(profile, section)[recordIndex]?.row : undefined
  const sourceOf = (path: string, inputPaths?: string[]): FillAction['source'] => ({ type: inputPaths ? 'derived' : 'profile', path, ...(inputPaths ? { inputPaths } : {}) })
  if (spec.field === '__awards') {
    const text = joinedList(profile.awards as unknown as Array<Record<string, unknown>>, ['name', 'level'])
    return text ? { value: text, source: { type: 'derived', path: 'awards[].name', inputPaths: ['awards[].name', 'awards[].level'] } } : { value: '', source: sourceOf('awards[].name'), reason: 'missing_confirmed_fact' }
  }
  if (spec.field === '__papers') {
    const text = joinedList(profile.papers as unknown as Array<Record<string, unknown>>, ['title', 'venue'])
    return text ? { value: text, source: { type: 'derived', path: 'papers[].title', inputPaths: ['papers[].title', 'papers[].venue'] } } : { value: '', source: sourceOf('papers[].title'), reason: 'missing_confirmed_fact' }
  }
  if (spec.path === 'derived.highestCollege') {
    const highest = highestEducation(profile)
    const value = clean(highest?.college || '')
    return value ? { value, source: { type: 'derived', path: 'derived.highestCollege', inputPaths: ['education[].college', 'education[].isHighestDegree'] } } : { value: '', source: sourceOf('derived.highestCollege', ['education[].college']), reason: 'missing_confirmed_fact' }
  }
  if (spec.transform === 'address') {
    // 页面级联只有「省 -> 市或区」两级：直辖市的城市等于省份时改用区县。
    const province = basicFact(profile, 'basic.currentLocation.province')
    const city = basicFact(profile, 'basic.currentLocation.city')
    const district = basicFact(profile, 'basic.currentLocation.district')
    const second = city && city !== province ? city : district
    const parts = [province, second].filter(Boolean)
    if (parts.length < 2) return { value: '', source: sourceOf('basic.currentLocation'), reason: 'missing_confirmed_fact' }
    return { value: parts, source: { type: 'derived', path: 'basic.currentLocation', inputPaths: ['basic.currentLocation.province', 'basic.currentLocation.city', 'basic.currentLocation.district'] } }
  }
  if (spec.path && section.mode === 'single') {
    const fact = resolveProfileFact(profile, spec.path)
    if (!fact) return { value: '', source: sourceOf(spec.path), reason: 'missing_confirmed_fact' }
    const text = clean(String(fact.value))
    if (spec.kind === 'month') {
      const month = projectCalendarDate(text, 'month')
      return month ? { value: month, source: fact.source } : { value: '', source: fact.source, reason: 'date_precision_insufficient' }
    }
    if (spec.transform) {
      const mapped = mapAlias(spec.transform, text)
      return mapped ? { value: mapped, source: fact.source } : { value: '', source: fact.source, reason: 'page_option_not_found' }
    }
    return text ? { value: text, source: fact.source } : { value: '', source: fact.source, reason: 'missing_confirmed_fact' }
  }
  if (!row) return undefined
  if (spec.kind === 'month') {
    const month = projectCalendarDate(clean(String(row[spec.field || 'start'] || '')), 'month')
    return month ? { value: month, source: sourceOf(`${section.canonicalGroup}[].${spec.field}`) } : { value: '', source: sourceOf(`${section.canonicalGroup}[].${spec.field}`), reason: 'date_precision_insufficient' }
  }
  if (spec.transform) {
    const raw = spec.field === 'ranking' ? clean(String(row.classRanking || row.majorRanking || row.ranking || '')) : clean(String(row[spec.field || ''] || ''))
    if (spec.transform === 'scoreRank') {
      const ranking = matchRankingBucket(raw, ['top10%', 'top30%', 'top50%', '其他'])
      if (ranking) return { value: ranking.value, source: sourceOf(`${section.canonicalGroup}[].${spec.field}`), mappingTier: ranking.tier }
    }
    const mapped = mapAlias(spec.transform, raw)
    return mapped ? { value: mapped, source: sourceOf(`${section.canonicalGroup}[].${spec.field}`) } : { value: '', source: sourceOf(`${section.canonicalGroup}[].${spec.field}`), reason: 'page_option_not_found' }
  }
  const value = spec.field ? clean(String(row[spec.field] || '')) : ''
  return value ? { value, source: sourceOf(`${section.canonicalGroup}[].${spec.field}`) } : { value: '', source: sourceOf(`${section.canonicalGroup}[].${spec.field || ''}`), reason: 'missing_confirmed_fact' }
}


