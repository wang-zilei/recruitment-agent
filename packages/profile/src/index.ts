/** 文件作用：标准资料模型，定义字段目录、重复记录和本地资料读取方法。 */
import { profileSchema, type FillAction, type FieldSnapshot, type PageOption, type PageSnapshot, type Profile, type RepeatableKey } from '@recruitment/contracts'
export { planRecordStructure } from './recordPlan'
import { educationKind, pendingEducationKind } from './genericOptions'
export { educationKind, pendingEducationKind, genericChoiceValue, genericChoiceTier, genericOption, isDropdownOptionControl, resolveGenericChoice, strictGenericChoice, summarizeChoiceEvidence } from './genericOptions'
export type { GenericChoiceTier, GenericOptionContext, GenericOptionStrategy, OptionControlType, ResolvedChoiceEvidence, ResolvedGenericChoice } from './genericOptions'
export { absenceLabels, hasPotentialRecords, presenceFieldKeys, profileRowsForGroup, recordGateKey, resolvePresenceFact } from './presence'
export { CONFIDENCE_THRESHOLD, MIN_FUZZY_TARGET_LENGTH, RUNNER_UP_MARGIN, isOptionMatch, isOpaqueTarget, isPlaceholderOption, matchOption, matchRankingBucket, normalizeOptionText, sameRankingBucket, scoreOptionText } from './optionMatch'
export type { OptionMatch, OptionMatchFailure, RankingBucketMatch } from './optionMatch'
export { joinConfirmedLines, sameConfirmedLines } from './recordText'
export { resolveRequiredness } from './requiredness'
export type { Requiredness, RequirednessEvidence } from './requiredness'
export type { Profile, Resume, RepeatableKey } from '@recruitment/contracts'
import { presenceFieldKeys, resolvePresenceFact } from './presence'
import { scoreOptionText } from './optionMatch'

export { parseCalendarDate, projectCalendarDate, yearOnlyField } from './calendarDate'

export function emptyProfile(): Profile {
  return profileSchema.parse({ basic: { nativePlace: {}, currentLocation: {} }, education: [], work: [], internships: [], projects: [], campusActivities: [], papers: [], patents: [], certificates: [], languages: [], portfolio: [], awards: [], confirmedAbsences: [] })
}
/** 把旧的「成果」内容并入描述：单描述框页面不再拼接标签，也不丢失已确认内容。 */
export function mergeAchievementsIntoDescription(profile: Profile): Profile {
  for (const group of ['work', 'internships', 'projects', 'campusActivities'] as const) {
    for (const record of profile[group] as Array<{ description?: string; achievements?: string }>) {
      const extra = (record.achievements || '').trim()
      if (!extra) continue
      const base = (record.description || '').trim()
      if (!base.includes(extra)) record.description = base ? `${base}\n${extra}` : extra
      record.achievements = ''
    }
  }
  return profile
}
export const groupLabels: Record<RepeatableKey | 'basic' | 'selfEvaluation', string> = {
  basic: '基本信息', education: '教育经历', work: '工作经历', internships: '实习经历', projects: '项目经历', campusActivities: '校内活动',
  papers: '论文 / 期刊', patents: '专利 / 发明成果', certificates: '证书', languages: '语言能力',
  portfolio: '作品集', awards: '荣誉奖励', selfEvaluation: '自我评价',
}
export type CatalogField = { path: string; label: string; aliases: string[]; sensitive?: boolean; legacy?: boolean; kind?: 'text' | 'date' | 'textarea' | 'url' | 'number'; options?: string[] }
export const fieldCatalog: CatalogField[] = [
  { path: 'basic.fullName', label: '姓名', aliases: ['姓名', '真实姓名', '中文姓名', 'full name', 'fullname'] },
  { path: 'basic.phone', label: '手机号', aliases: ['手机', '手机号', '手机号码', '移动电话', '联系电话', 'phone', 'mobile'], sensitive: true },
  { path: 'basic.email', label: '邮箱', aliases: ['邮箱', '电子邮箱', 'email', 'email address'], sensitive: true },
  { path: 'basic.gender', label: '性别', aliases: ['性别', 'gender'], options: ['男', '女', '其他', '不愿透露'], sensitive: true },
  { path: 'basic.idNumber', label: '身份证号', aliases: ['身份证号', '证件号码', 'national id'], sensitive: true },
  { path: 'basic.birthDate', label: '出生日期', aliases: ['出生日期', '出生日期（年龄）', '生日', 'date of birth', 'birthday'], sensitive: true, kind: 'date' },
  { path: 'basic.maritalStatus', label: '婚姻状况', aliases: ['婚姻状况', '婚姻状态', '婚否', 'marital status', 'marriage status'], sensitive: true },
  { path: 'basic.height', label: '身高（cm）', aliases: ['身高', '身高（cm）', '身高(cm)', 'height'], sensitive: true },
  { path: 'basic.weight', label: '体重（kg）', aliases: ['体重', '体重（kg）', '体重(kg)', 'weight'], sensitive: true },
  { path: 'basic.healthStatus', label: '健康状况', aliases: ['健康状况', '健康状态', 'health status'], sensitive: true },
  { path: 'basic.currentLocation', label: '现居地', aliases: ['现居地', '现居住地', '居住地', 'current location'] },
  { path: 'basic.nativePlace', label: '籍贯', aliases: ['籍贯', '祖籍', 'native place'], sensitive: true },
  { path: 'basic.ethnicity', label: '民族', aliases: ['民族', 'ethnicity'], sensitive: true },
  { path: 'basic.politicalStatus', label: '政治面貌', aliases: ['政治面貌', 'political status'], sensitive: true },
  // Selected field names/aliases adapted from OpenJobAutofill (MIT); see THIRD_PARTY_NOTICES.md.
  { path: 'basic.targetPosition', label: '意向岗位', aliases: ['意向岗位', '目标岗位', '应聘岗位', '应聘职位', '申请职位', '申请岗位', 'desired position', 'target position'] },
  { path: 'basic.targetLocations', label: '意向地点', aliases: ['意向地点', '意向城市', '目标城市', '期望工作地点', '期望城市', '工作地点', 'target location', 'target city'] },
  { path: 'basic.currentAddress', label: '现居住详细地址', aliases: ['现居住详细地址', '现居详细地址', '家庭住址'], sensitive: true },
  { path: 'basic.idType', label: '证件类型', aliases: ['证件类型', '证件类别', '证件号码类型', '身份证件类型'], sensitive: true },
  { path: 'basic.nationality', label: '国籍', aliases: ['国籍', '国籍/地区', '国家或地区', '国籍（国家或地区）'], sensitive: true },
  { path: 'basic.wechat', label: '微信号', aliases: ['微信号', '微信', 'wechat'], sensitive: true },
  { path: 'basic.skills', label: '其他技能', aliases: ['其他技能', '其它技能', '技能', 'skills'], kind: 'textarea' },
  { path: 'basic.hobbies', label: '个人爱好', aliases: ['个人爱好', '兴趣爱好', '爱好', '特长爱好', 'hobbies'], kind: 'textarea' },
  { path: 'basic.emergencyContact', label: '紧急联系人', aliases: ['紧急联系人', '紧急联系人姓名'], sensitive: true },
  { path: 'basic.emergencyPhone', label: '紧急联系人电话', aliases: ['紧急联系人电话', '紧急人联系电话', '紧急联系电话', '紧急联系人手机号'], sensitive: true },
  { path: 'basic.emergencyRelationship', label: '与紧急联系人关系', aliases: ['与紧急联系人关系', '紧急联系人关系'], sensitive: true },
  ...[
    ['education', 'school', '学校', '学校名称|毕业学校|毕业院校|就读院校|university|school'], ['education', 'college', '学院', '学院（院系）|院系|所在院系|college'], ['education', 'level', '学历', '学历层次|学历水平|education level'], ['education', 'academicDegree', '学位', '所获学位|学位类型|academic degree|degree'], ['education', 'major', '专业', '所学专业|专业名称|major'], ['education', 'schoolLocation', '学校所在地', '院校所在地|校区所在地址'], ['education', 'majorCategory', '专业类别', '学科类别'], ['education', 'tutorName', '导师姓名', '导师'], ['education', 'labLevel', '实验室等级', '实验室级别|实验室层级'], ['education', 'laboratory', '实验室名称', '所在实验室|实验室'], ['education', 'studyMode', '学习形式', '学习方式|培养方式|受教育类型|是否全日制'], ['education', 'isHighestDegree', '是否最高学历', '是否为最高学历|最高学历标记'], ['education', 'gpa', '绩点', 'GPA|学习成绩（绩点）|学习成绩'],
    ['education', 'classRanking', '班级排名', '班级成绩排名'], ['education', 'majorRanking', '专业排名', '专业成绩排名|成绩排名'], ['education', 'studyLength', '学制', '学习年限|标准学制'], ['education', 'schoolType', '学校类别', '院校类别|学校类型'], ['education', 'courses', '专业课程', '主修课程'], ['education', 'researchDirection', '研究方向', '研究领域'], ['education', 'postgraduateRecommendation', '是否保研', '保研|推免'], ['education', 'priorAssociateDegree', '是否专转本/专升本/自考本科/持有前置专科学历', '专转本|专升本|前置专科学历'], ['education', 'overseasDeparture', '留学期间是否有出境记录', '出境记录'], ['education', 'offlineStudy', '留学期间是否参加线下授课', '线下授课'], ['education', 'offlineStudyDuration', '线下授课累计时长', '累计线下授课时长'],
    ['work', 'organization', '公司名称', '工作单位|任职公司|公司/单位名称|company|employer'], ['work', 'role', '职位', '职位名称|职务|岗位|岗位（职务）名称|job title'], ['work', 'description', '工作内容', '工作职责|职责描述|职位职责|工作描述'],
    ['internships', 'organization', '实习公司', '实习单位|公司名称|公司/单位名称'], ['internships', 'role', '实习职位', '职位名称|职务|实习岗位|职位|岗位（职务）名称'], ['internships', 'description', '实习内容', '工作职责|职责描述|实习职责|工作描述'],
    ['projects', 'name', '项目名称', 'project name'], ['projects', 'role', '项目角色', '承担角色|职务'], ['projects', 'description', '项目描述', '项目内容'],
    ['campusActivities', 'name', '活动名称', '校内活动名称|活动项目'], ['campusActivities', 'organization', '组织 / 社团', '组织名称|社团名称|主办方'], ['campusActivities', 'role', '担任角色', '活动角色|职务'], ['campusActivities', 'description', '活动描述', '活动内容'],
    ['papers', 'title', '论文标题', '论文名称|文章标题'], ['papers', 'authorOrder', '作者排序', '作者顺序'], ['papers', 'venue', '发表刊物', '期刊|会议'], ['papers', 'submissionChannel', '投递渠道', '发表渠道|投稿渠道|投稿方向'], ['papers', 'influenceFactor', '影响因子', 'IF|影响因子（IF）|impact factor'], ['papers', 'isCoreJournal', '是否核心期刊', '核心期刊|期刊级别'], ['papers', 'details', '论文详情', '论文摘要'],
    ['patents', 'type', '成果类型', '专利类型|知识产权类型'], ['patents', 'name', '成果名称', '专利名称|软著名称|软件著作权名称'], ['patents', 'registrationNumber', '登记号', '专利申请号|专利授权号|授权号|软著登记号'], ['patents', 'inventorOrder', '发明人排名', '发明人排序|作者排序'], ['patents', 'summary', '核心简介', '成果简介|专利摘要|软著简介'],
    ['certificates', 'type', '证书类型', '资格类型'], ['certificates', 'name', '证书名称', '资格名称|认证名称'], ['certificates', 'number', '证书编号', '证书号码|证件编号'], ['certificates', 'issuer', '发证机构', '颁发机构|认证机构'], ['certificates', 'description', '证书说明', '证书描述|补充说明'],
    ['languages', 'name', '语言', '语种'], ['languages', 'proficiency', '综合熟练程度', '语言水平|语言能力|语言等级'], ['languages', 'listeningSpeaking', '听说能力', '听力口语'], ['languages', 'readingWriting', '读写能力', '阅读写作'], ['languages', 'certificate', '语言证书', '考试名称|英语等级'], ['languages', 'score', '语言成绩', '考试成绩|英语分数|成绩'], ['languages', 'translationExperience', '笔译经验', ''], ['languages', 'interpretationExperience', '口译经验', ''], ['languages', 'overseasExperience', '留学/生活经验', '海外生活经历|留学经历'],
    ['portfolio', 'name', '作品名称', '作品集名称'], ['portfolio', 'url', '作品链接', '作品集链接|portfolio url'], ['portfolio', 'fileName', '文件名称', '本地文件名称'], ['portfolio', 'fileType', '文件类型', '本地文件类型'], ['portfolio', 'fileSize', '文件大小', '本地文件大小'],
    ['awards', 'type', '奖项类型', '奖励类型|荣誉类型'], ['awards', 'name', '奖项名称', '奖励名称|竞赛名称|荣誉名称'], ['awards', 'level', '奖项级别', '奖励级别|竞赛级别|荣誉级别'], ['awards', 'description', '获奖情况', '奖项说明|奖励说明|荣誉说明'],
    ...['work', 'internships'].flatMap(group => [
      [group, 'department', '部门', '所在部门'], [group, 'industry', '行业', '所属行业'], [group, 'location', '工作地点', '地点|实习地点'],
    ]),
    ['projects', 'responsibilities', '本人职责', '项目职责|项目中职责|项目中的职责'], ['projects', 'url', '项目链接', '项目地址'],
  ].map(([group, key, label, aliases]) => ({ path: `${group}[].${key}`, label, aliases: [label, ...aliases.split('|')], kind: ['description', 'summary', 'details', 'responsibilities', 'achievements', 'courses'].includes(key) ? 'textarea' as const : key === 'url' ? 'url' as const : key === 'fileSize' ? 'number' as const : 'text' as const })),
  ...['education', 'work', 'internships', 'projects', 'campusActivities'].flatMap(group => [
    { path: `${group}[].start`, label: group === 'education' ? '入学时间' : '开始时间', aliases: ['开始时间', '起始日期', 'start date', ...(group === 'education' ? ['入学时间'] : [])], kind: 'date' as const },
    { path: `${group}[].end`, label: group === 'education' ? '毕业时间' : '结束时间', aliases: ['结束时间', '截止日期', 'end date', ...(group === 'education' ? ['毕业时间'] : [])], kind: 'date' as const },
  ]),
  { path: 'papers[].publishedAt', label: '发表时间', aliases: ['发表日期', '发表时间'], kind: 'date' },
  { path: 'patents[].registrationDate', label: '登记日期', aliases: ['登记时间', '授权日期'], kind: 'date' },
  { path: 'certificates[].issuedAt', label: '获得日期', aliases: ['获得时间', '颁发日期'], kind: 'date' },
  { path: 'certificates[].validUntil', label: '有效期至', aliases: ['截止日期', '有效期限'], kind: 'date' },
  { path: 'languages[].certificateDate', label: '证书获得时间', aliases: ['英语证书获得时间', '证书获得时间', '证书时间', '获得时间'], kind: 'date' },
  { path: 'awards[].date', label: '获奖日期', aliases: ['获奖时间', '获得时间'], kind: 'date' },
  { path: 'selfEvaluation', label: '自我评价', aliases: ['自我评价', '个人介绍', '自我介绍', '个人优势', 'self introduction'], kind: 'textarea' },
  { path: 'education[].degree', label: '原学历/学位（待核对）', aliases: [], legacy: true },
  { path: 'education[].ranking', label: '原排名（待核对）', aliases: [], legacy: true },
]


export function emptyRecord(group: RepeatableKey): Profile[RepeatableKey][number] {
  const record: Record<string, unknown> = { id: crypto.randomUUID() }
  for (const field of fieldCatalog.filter(item => item.path.startsWith(`${group}[].`))) record[field.path.split('.').at(-1)!] = field.kind === 'number' ? 0 : ''
  if (group === 'education') record.schoolLocation = { province: '', city: '', district: '' }
  return record as Profile[RepeatableKey][number]
}


export function getProfileValue(profile: Profile, path: string, recordIndex = 0): unknown {
  const match = path.match(/^([a-zA-Z]+)\[\]\.(\w+)$/)
  if (match) return (profile[match[1] as RepeatableKey]?.[recordIndex] as unknown as Record<string, unknown> | undefined)?.[match[2]]
  if (path === 'selfEvaluation') return profile.selfEvaluation
  if (path.startsWith('basic.')) return profile.basic[path.slice(6) as keyof Profile['basic']]
  return undefined
}


export function clipboardEntries(profile: Profile, includeSensitive = false) {
  return fieldCatalog.filter(field => !field.legacy && (includeSensitive || !field.sensitive)).flatMap(field => {
    const group = field.path.match(/^(\w+)\[\]/)?.[1] as RepeatableKey | undefined
    const count = group ? profile[group].length : 1
    return Array.from({ length: count }, (_, index) => {
      const raw = getProfileValue(profile, field.path, index)
      const value = formatValue(raw)
      return { path: field.path, recordIndex: index, label: `${group ? `${groupLabels[group]} ${index + 1} / ` : ''}${field.label}`, value, sensitive: !!field.sensitive }
    }).filter(item => item.value)
  })
}


export function formatValue(value: unknown): string {
  if (value && typeof value === 'object' && 'province' in value) return Object.values(value).filter(Boolean).join(' / ')
  return value == null ? '' : String(value)
}

/** Reject profile values that cannot select one page-specific categorical option without a new fact. */
export function categoricalOptionReason(path: string | null | undefined, value: unknown, options: PageOption[]): string | undefined {
  const raw = formatValue(value).trim()
  const labels = options.map(option => normalizeFieldLabel(option.label))
  if (path === 'education[].studyMode' && raw === '全日制' && !labels.includes(normalizeFieldLabel('全日制')) && labels.filter(label => label.includes('全日制')).length > 1) return 'study_mode_ambiguous'
  if (path === 'education[].gpa' && /^\d+(?:\.\d+)?$/.test(raw) && options.some(option => /^GPA\s*\d+%/i.test(option.label))) return 'gpa_category_required'
  return undefined
}

/** Application-specific questions are not resume facts and must be answered for each submission. */
export function applicationAnswerRequired(field: Pick<FieldSnapshot, 'label' | 'name'>): boolean {
  return /推荐码|获取招聘信息渠道|是否内推|岗位调剂|工作地点调剂|面试地点|意向工作地点|亲友受雇|在职员工|背景调查|recommend|referr|relocat|interview location/i.test(`${field.label} ${field.name}`)
}

export const FIELD_CATALOG_VERSION = '2026-12-16.1'
export type FormMappingRule = { id: string; revision: number; platform?: 'beisen' | 'feishu' | 'moka' | 'dayee'; hostname?: string; pathname?: string; group: string; label: string; path: string; allowCrossGroup?: boolean }
export const platformFieldMappings: FormMappingRule[] = [
  { id: 'moka-basic-health', revision: 1, platform: 'moka', group: 'basic', label: '健康状况', path: 'basic.healthStatus' },
  { id: 'moka-education-study-mode', revision: 1, platform: 'moka', group: 'education', label: '受教育类型', path: 'education[].studyMode' },
  { id: 'moka-education-level', revision: 1, platform: 'moka', group: 'education', label: '学历', path: 'education[].level' },
  { id: 'moka-education-major', revision: 1, platform: 'moka', group: 'education', label: '专业名称', path: 'education[].major' },
  { id: 'moka-education-gpa', revision: 1, platform: 'moka', group: 'education', label: 'GPA', path: 'education[].gpa' },
  { id: 'moka-paper-core', revision: 1, platform: 'moka', group: 'papers', label: '是否在核心期刊有论文发表', path: 'derived.hasCoreJournalPaper' },
  { id: 'moka-language-proficiency', revision: 2, platform: 'moka', group: 'basic', label: '语言能力', path: 'derived.englishProficiency', allowCrossGroup: true },
  { id: 'moka-language-listening', revision: 2, platform: 'moka', group: 'basic', label: '听说能力', path: 'derived.englishListeningSpeaking', allowCrossGroup: true },
  { id: 'moka-language-reading', revision: 2, platform: 'moka', group: 'basic', label: '读写能力', path: 'derived.englishReadingWriting', allowCrossGroup: true },
  { id: 'moka-language-certificate', revision: 2, platform: 'moka', group: 'basic', label: '英语等级', path: 'derived.englishCertificate', allowCrossGroup: true },
  { id: 'moka-language-score', revision: 2, platform: 'moka', group: 'basic', label: '英语分数', path: 'derived.englishScore', allowCrossGroup: true },
  { id: 'moka-language-date', revision: 2, platform: 'moka', group: 'basic', label: '英语证书获得时间', path: 'derived.englishCertificateDate', allowCrossGroup: true },
  { id: 'feishu-basic-nationality', revision: 1, platform: 'feishu', group: 'basic', label: '国籍（地区）', path: 'basic.nationality' },
  { id: 'feishu-work-description', revision: 1, platform: 'feishu', group: 'work', label: '描述', path: 'work[].description' },
  { id: 'feishu-internship-description', revision: 1, platform: 'feishu', group: 'internships', label: '描述', path: 'internships[].description' },
  { id: 'feishu-project-description', revision: 1, platform: 'feishu', group: 'projects', label: '描述', path: 'projects[].description' },
  { id: 'feishu-portfolio-link', revision: 1, platform: 'feishu', group: 'portfolio', label: '作品链接', path: 'portfolio[].url' },
  { id: 'feishu-award-title', revision: 1, platform: 'feishu', group: 'awards', label: '获奖名称', path: 'awards[].name' },
  { id: 'feishu-language-proficiency', revision: 1, platform: 'feishu', group: 'languages', label: '精通程度', path: 'languages[].proficiency' },
  { id: 'beisen-education-study-mode', revision: 1, platform: 'beisen', group: 'education', label: '学历性质', path: 'education[].studyMode' },
  { id: 'moka-education-school', revision: 1, platform: 'moka', group: 'education', label: '院校', path: 'education[].school' },
  { id: 'beisen-basic-current-location', revision: 2, platform: 'beisen', group: 'basic', label: '家庭常驻地址', path: 'basic.currentLocation' },
  { id: 'beisen-basic-skills', revision: 2, platform: 'beisen', group: 'basic', label: '特长', path: 'basic.skills' },
  { id: 'beisen-education-college-name', revision: 2, platform: 'beisen', group: 'education', label: '学院名称', path: 'education[].college' },
  { id: 'beisen-education-gpa', revision: 2, platform: 'beisen', group: 'education', label: '成绩(GPA)', path: 'education[].gpa' },
  { id: 'beisen-internship-organization', revision: 2, platform: 'beisen', group: 'internships', label: '单位名称', path: 'internships[].organization' },
  { id: 'beisen-award-name', revision: 2, platform: 'beisen', group: 'awards', label: '获奖项', path: 'awards[].name' },
  { id: 'beisen-award-level', revision: 2, platform: 'beisen', group: 'awards', label: '获奖级别', path: 'awards[].level' },
  { id: 'beisen-certificate-name', revision: 3, platform: 'beisen', group: 'certificates', label: '证书名称', path: 'certificates[].name' },
  { id: 'dayee-basic-wechat', revision: 1, platform: 'dayee', group: 'basic', label: '微信ID', path: 'basic.wechat' },
  { id: 'dayee-basic-phone', revision: 1, platform: 'dayee', group: 'basic', label: '电话', path: 'basic.phone' },
  { id: 'dayee-education-study-mode', revision: 1, platform: 'dayee', group: 'education', label: '学历类型', path: 'education[].studyMode' },
  { id: 'dayee-education-highest-degree', revision: 1, platform: 'dayee', group: 'education', label: '是否最高学历', path: 'education[].isHighestDegree' },
  { id: 'dayee-education-major-category', revision: 1, platform: 'dayee', group: 'education', label: '一级学科', path: 'education[].majorCategory' },
  { id: 'dayee-education-gpa', revision: 1, platform: 'dayee', group: 'education', label: 'GPA/CGPA', path: 'education[].gpa' },
  { id: 'dayee-education-research-direction', revision: 1, platform: 'dayee', group: 'education', label: '领域方向', path: 'education[].researchDirection' },
  { id: 'dayee-work-organization', revision: 1, platform: 'dayee', group: 'work', label: '企业名称', path: 'work[].organization' },
  { id: 'dayee-work-description', revision: 1, platform: 'dayee', group: 'work', label: '工作描述', path: 'work[].description' },
  { id: 'dayee-internship-organization', revision: 1, platform: 'dayee', group: 'internships', label: '企业名称', path: 'internships[].organization' },
  { id: 'dayee-internship-description', revision: 1, platform: 'dayee', group: 'internships', label: '工作描述', path: 'internships[].description' },
  { id: 'dayee-project-role', revision: 1, platform: 'dayee', group: 'projects', label: '项目职务', path: 'projects[].role' },
  { id: 'dayee-project-responsibilities', revision: 1, platform: 'dayee', group: 'projects', label: '个人工作', path: 'projects[].responsibilities' },
  { id: 'dayee-paper-title', revision: 1, platform: 'dayee', group: 'papers', label: '论文名称', path: 'papers[].title' },
  { id: 'dayee-paper-details', revision: 1, platform: 'dayee', group: 'papers', label: '论文补充说明', path: 'papers[].details' },
  { id: 'dayee-language-score', revision: 1, platform: 'dayee', group: 'languages', label: '等级考试得分', path: 'languages[].score' },
  { id: 'dayee-language-certificate', revision: 1, platform: 'dayee', group: 'languages', label: '语言等级', path: 'languages[].certificate' },
  { id: 'dayee-award-name', revision: 1, platform: 'dayee', group: 'awards', label: '奖励名称', path: 'awards[].name' },
  { id: 'dayee-award-level', revision: 1, platform: 'dayee', group: 'awards', label: '奖励级别', path: 'awards[].level' },
]

/** Trusted rules are code-managed, route-scoped and cannot supply values or executable selectors. */
// 只提取复核过的跨站同义标签。新增平台规则、跨组派生值和租户例外不会自动进入通用层。
const reusableMappings = new Set([
  'moka-education-school', 'beisen-education-study-mode', 'beisen-education-college-name', 'beisen-education-gpa',
  'dayee-education-major-category', 'dayee-education-gpa', 'dayee-education-research-direction',
  'dayee-work-organization', 'dayee-internship-organization', 'beisen-internship-organization',
  'dayee-project-role', 'dayee-paper-details', 'dayee-language-score', 'feishu-language-proficiency',
  'feishu-award-title', 'beisen-award-name', 'beisen-award-level', 'dayee-award-name', 'dayee-award-level',
  'dayee-basic-wechat', 'feishu-basic-nationality',
])

/** 优先采用站点规则和标准目录，其次按分组检索可复用的精确标签，最后才允许模糊匹配。 */
export function resolveFormMapping(page: PageSnapshot['page'], field: Pick<FieldSnapshot, 'label' | 'ariaLabel' | 'name' | 'controlType'> & Partial<Pick<FieldSnapshot, 'options'>>, group?: string | null, rules: FormMappingRule[] = platformFieldMappings): { path: string | null; reason: string; tier?: 'tenant_exact' | 'platform_exact' | 'global_exact' | 'fuzzy'; score?: number; margin?: number; runnerUpLabel?: string | null } {
  let pathname = ''
  try { pathname = new URL(page.url).pathname } catch { return { path: null, reason: 'invalid_page' } }
  const matches = rules.filter(rule => {
    const sameGroup = rule.group === group && rule.path.split(/[.[]/)[0] === group
    const scopedPath = sameGroup || rule.allowCrossGroup || rule.path.startsWith('derived.')
    return scopedPath && isProfilePath(rule.path) && (!rule.platform || rule.platform === page.platform) && (!rule.hostname || rule.hostname === page.hostname) && (!rule.pathname || rule.pathname === pathname) && normalizeFieldLabel(rule.label) === normalizeFieldLabel(field.label)
  })
  const tenant = matches.filter(rule => !!rule.hostname)
  const applicable = tenant.length ? tenant : matches
  if (applicable.length) {
    const paths = [...new Set(applicable.map(rule => rule.path))]
    return { path: paths.length === 1 ? paths[0] : null, reason: paths.length === 1 ? `mapping:${applicable.map(rule => `${rule.id}@${rule.revision}`).join(',')}` : 'mapping_conflict', ...(paths.length === 1 ? { tier: tenant.length ? 'tenant_exact' as const : 'platform_exact' as const } : {}) }
  }
  const matched = matchProfileFieldDetailed(field, group)
  if (page.platform === 'generic' && !applicationAnswerRequired(field)) {
    const name = normalizeFieldLabel(field.label)
    const shared = (path: string, rule: string) => ({ path, reason: `shared:${rule}@1`, tier: 'global_exact' as const, score: 1, margin: 1 })
    if (group === 'education' && name === '学历类型') {
      const kind = educationKind(field.options || [])
      if (kind === 'ambiguous') return { path: null, reason: 'mapping_conflict' }
      if (kind) return shared(kind, 'education-kind-options')
      if (pendingEducationKind(field)) return shared('education[].studyMode', 'education-kind-popup')
      return { path: null, reason: 'education_kind_unknown' }
    }
    if (group === 'education' && /^(?:入学年(?:份|度)?|入学年月|enrollmentyear)$/.test(name)) return shared('education[].start', 'enrollment-year')
    if (group === 'education' && /^(?:毕业年(?:份|度)?|毕业年月|graduationyear)$/.test(name)) return shared('education[].end', 'graduation-year')
    if (group && /^(?:education|work|internships|projects|campusActivities)$/.test(group) && /^(?:开始|结束)年(?:份|度)?$/.test(name)) {
      return shared(`${group}[].${name.startsWith('开始') ? 'start' : 'end'}`, 'record-year')
    }
    if (group === 'awards' && /^获奖年(?:份|度)?$/.test(name)) return shared('awards[].date', 'award-year')
    if (group === 'certificates' && /^(?:取得|颁发|获证)年(?:份|度)?$/.test(name)) return shared('certificates[].issuedAt', 'certificate-year')
    if (!group || group === 'basic') {
      if (/^(?:出生年(?:份|度)?|birthyear)$/.test(name)) return shared('basic.birthDate', 'birth-year')
      if (/^(?:毕业年|毕业年度|graduationyear)$/.test(name)) return shared('derived.highestGraduation', 'graduation-year')
      if (/^(?:现居地址|现居住地址|当前居住地址|现居地区|目前所在地|现所在地|当前所在地|居住地区)$/.test(name) &&
        ['cascade', 'search_select', 'popup'].includes(field.controlType)) return shared('basic.currentLocation', 'residence-picker')
    }
    if (group === 'education' && /^(?:学校地址|院校地址|学校所在地区|校区所在地|校区地址)$/.test(name) &&
      ['cascade', 'search_select', 'popup'].includes(field.controlType)) return shared('education[].schoolLocation', 'school-region-picker')
  }
  if (page.platform === 'generic' && matched?.tier !== 'exact' && !applicationAnswerRequired(field)) {
    const owner = group || 'basic'
    const reuse = rules.filter(rule => reusableMappings.has(rule.id) && !rule.hostname && !rule.pathname && !rule.allowCrossGroup &&
      rule.group === owner && rule.path.split(/[.[]/)[0] === owner && isProfilePath(rule.path) &&
      normalizeFieldLabel(rule.label) === normalizeFieldLabel(field.label))
    // 阿里、蚂蚁的学校全称与网易的单项全日制勾选，均依赖当前教育记录。
    if (owner === 'education' && normalizeFieldLabel(field.label) === '学校全称') {
      return { path: 'education[].school', reason: 'shared:school-full-name@1', tier: 'global_exact', score: 1, margin: 1 }
    }
    if (owner === 'education' && field.controlType === 'checkbox' && normalizeFieldLabel(field.label) === '全日制') {
      return { path: 'education[].studyMode', reason: 'shared:full-time-checkbox@1', tier: 'global_exact', score: 1, margin: 1 }
    }
    if (owner === 'education' && /^是否(?:为)?统招[?？]?$/.test(normalizeFieldLabel(field.label))) {
      return { path: 'education[].studyMode', reason: 'shared:recruitment-mode@1', tier: 'global_exact', score: 1, margin: 1 }
    }
    if (owner === 'education' && normalizeFieldLabel(field.label) === '标准学制') {
      return { path: 'education[].studyLength', reason: 'shared:study-length@1', tier: 'global_exact', score: 1, margin: 1 }
    }
    if (owner === 'basic' && (/^(?:当前居住城市|当前所在城市|目前居住城市)$/.test(normalizeFieldLabel(field.label)) ||
        (normalizeFieldLabel(field.label) === '现居地点' && normalizeFieldLabel(field.name) === 'currentcity' && ['search_select', 'select', 'text'].includes(field.controlType)))) {
      return { path: 'basic.currentLocation.city', reason: 'shared:current-city@1', tier: 'global_exact', score: 1, margin: 1 }
    }
    if (reuse.length) {
      if (new Set(reuse.map(rule => rule.path)).size !== 1) return { path: null, reason: 'mapping_conflict' }
      return { path: reuse[0].path, reason: `shared:${reuse[0].id}@${reuse[0].revision}`, tier: 'global_exact', score: 1, margin: 1 }
    }
  }
  return matched
    ? { path: matched.path, reason: matched.tier === 'fuzzy' ? 'catalog_fuzzy' : 'catalog_match', tier: matched.tier === 'fuzzy' ? 'fuzzy' : 'global_exact', score: matched.score, margin: matched.margin, runnerUpLabel: matched.runnerUpLabel }
    : { path: null, reason: 'catalog_match' }
}
export const derivedFields = [
  { path: 'derived.hasEducation', label: '是否有教育经历', aliases: ['是否有教育经历', '是否具备教育经历'] },
  { path: 'derived.hasWorkExperience', label: '是否有工作经历', aliases: ['是否有工作经历', '是否有工作经验'] },
  { path: 'derived.hasInternshipExperience', label: '是否有实习经历', aliases: ['是否有实习经历', '是否有相关实习经历', '是否具备实习经历'] },
  { path: 'derived.hasProjectExperience', label: '是否有项目经历', aliases: ['是否有项目经历', '是否有项目经验', '是否具备项目经历'] },
  { path: 'derived.hasCampusActivity', label: '是否有校内活动相关经验', aliases: ['是否有校内活动相关经验', '是否有校内活动经历', '是否有校园活动经历'] },
  { path: 'derived.hasPaper', label: '是否有论文发表', aliases: ['是否有论文发表', '是否有论文', '是否有期刊论文'] },
  { path: 'derived.hasCoreJournalPaper', label: '是否在核心期刊有论文发表', aliases: ['是否在核心期刊有论文发表', '是否有核心期刊论文'] },
  { path: 'derived.hasPatent', label: '是否有个人专利/发明', aliases: ['是否有个人专利/发明', '是否有个人专利', '是否有发明专利'] },
  { path: 'derived.hasCertificate', label: '是否有证书', aliases: ['是否有证书', '是否有资格证书', '是否有职业资格'] },
  { path: 'derived.hasLanguage', label: '是否有语言能力', aliases: ['是否有语言能力', '是否有外语能力'] },
  { path: 'derived.hasPortfolio', label: '是否有作品集', aliases: ['是否有作品集', '是否有作品'] },
  { path: 'derived.hasAward', label: '是否有荣誉奖励', aliases: ['是否有荣誉奖励', '是否有获奖经历', '是否有奖项'] },
  { path: 'derived.hasProvincialCompetition', label: '是否参加省级以上竞赛', aliases: ['是否参加省级以上竞赛', '是否有省级以上竞赛', '是否有竞赛经历'] },
  { path: 'derived.englishProficiency', label: '英语综合能力', aliases: [] },
  { path: 'derived.englishListeningSpeaking', label: '英语听说能力', aliases: [] },
  { path: 'derived.englishReadingWriting', label: '英语读写能力', aliases: [] },
  { path: 'derived.englishCertificate', label: '英语证书', aliases: [] },
  { path: 'derived.englishScore', label: '英语成绩', aliases: [] },
  { path: 'derived.englishCertificateDate', label: '英语证书获得时间', aliases: [] },
  { path: 'derived.phoneCountryCode', label: '手机区号', aliases: ['手机区号', '电话区号', '国家区号', '国际区号'] },
  { path: 'derived.highestSchool', label: '最高学历毕业院校', aliases: ['最高学历毕业院校', '最高学历院校', '最高学历学校'] },
  { path: 'derived.highestLevel', label: '最高学历', aliases: ['最高学历', '最高学历水平'] },
  { path: 'derived.highestDegree', label: '最高学位', aliases: ['最高学位'] },
  { path: 'derived.highestMajor', label: '最高学历专业', aliases: ['最高学历专业'] },
  { path: 'derived.highestGraduation', label: '最高学历毕业时间', aliases: ['最高学历毕业时间', '最高学历毕业日期', '毕业时间', '毕业时间（月）', '毕业年月', '毕业年份'] },
  { path: 'derived.bachelorSchool', label: '本科毕业院校', aliases: ['本科毕业院校', '本科院校', '本科学校'] },
  { path: 'derived.bachelorMajor', label: '本科专业', aliases: ['本科专业', '本科所学专业'] },
  { path: 'derived.hasScholarship', label: '是否有获得校级以上奖学金', aliases: ['是否有获得校级以上奖学金', '是否获得校级以上奖学金', '奖学金'] },
] as const

/** Normalize label decoration, never remove words that distinguish business facts. */
export function normalizeFieldLabel(value: string): string {
  return value.toLowerCase().replace(/[\s*：:（）()_\-/.]/g, '').replace(/(?:必填|选填)$/, '')
}

/** Exact aliases are many-to-one; equal-scoring canonical paths remain unresolved. */
export function matchProfileFieldExact(field: Pick<FieldSnapshot, 'label' | 'ariaLabel' | 'name' | 'controlType'>, group?: string | null): string | null {
  const labels = [field.label, field.ariaLabel].map(normalizeFieldLabel).filter(Boolean)
  const component = labels[0]?.match(/^(现居|现居住|居住|籍贯|祖籍|学校|院校|current|native)(?:所在)?(省份|城市|区县|province|city|district)$/)
  if (component) {
    const school = /学校|院校/.test(component[1])
    const base = school ? group === 'education' ? 'education[].schoolLocation' : null : (!group || group === 'basic') ? /籍贯|祖籍|native/.test(component[1]) ? 'basic.nativePlace' : 'basic.currentLocation' : null
    if (base) return `${base}.${/省份|province/.test(component[2]) ? 'province' : /城市|city/.test(component[2]) ? 'city' : 'district'}`
  }
  const catalog = fieldCatalog.filter(item => !item.legacy && !item.path.startsWith('portfolio[].file'))
  const candidates = catalog.filter(item => {
    const owner = item.path.split(/[.[]/)[0]
    return group ? owner === group || item.path === 'selfEvaluation' : !item.path.includes('[]')
  })
  const derived = derivedFields.filter(item => !group || group === 'basic' || group === 'awards' || presenceFieldKeys.includes(item.path))
  const exact = [...candidates, ...derived].filter(item => [item.label, ...item.aliases].some(alias => labels.includes(normalizeFieldLabel(alias))))
  const paths = [...new Set(exact.map(item => item.path))]
  if (paths.length) return paths.length === 1 ? paths[0] : null
  if (group && field.controlType === 'date_range' && ['education', 'work', 'internships', 'projects', 'campusActivities'].includes(group) && /^(?:在校时间|就读时间|工作时间|实习时间|项目时间|活动时间|起止时间|起止年月|时间范围|dateperiod|daterange)$/.test(labels[0] || '')) return `${group}[].start`
  const named = candidates.filter(item => {
    const leaf = item.path.split('.').at(-1)!
    return group && [leaf, group + leaf].map(normalizeFieldLabel).includes(normalizeFieldLabel(field.name))
  })
  // An explicit but unknown label must not be overridden by a generic name attribute.
  return !labels.length && named.length === 1 ? named[0].path : null
}

/** Path-only view of the guarded matcher used by detection and offline planning. */
export function matchProfileField(field: Pick<FieldSnapshot, 'label' | 'ariaLabel' | 'name' | 'controlType'>, group?: string | null): string | null {
  return matchProfileFieldDetailed(field, group)?.path ?? null
}

export type LabelMatch = { path: string; tier: 'exact' | 'fuzzy'; score: number; margin: number; runnerUpLabel: string | null }
/** A label winner must clear this score, otherwise the field stays manual. */
export const FUZZY_LABEL_THRESHOLD = 0.9
/** A winner closer than this to the runner-up is treated as ambiguous. */
export const FUZZY_LABEL_MARGIN = 0.1
/** Short labels such as "成绩" drift across fields, so they never enter fuzzy scoring. */
const MIN_FUZZY_LABEL_LENGTH = 4

/**
 * Resolves a page label to one catalog path: exact aliases first, then a guarded
 * fuzzy pass that only accepts a unique, high-scoring winner.
 */
export function matchProfileFieldDetailed(field: Pick<FieldSnapshot, 'label' | 'ariaLabel' | 'name' | 'controlType'>, group?: string | null): LabelMatch | null {
  const exact = matchProfileFieldExact(field, group)
  if (exact) return { path: exact, tier: 'exact', score: 1, margin: 1, runnerUpLabel: null }
  const target = field.label?.trim() || ''
  if (!target || normalizeFieldLabel(target).length < MIN_FUZZY_LABEL_LENGTH) return null
  const catalog = fieldCatalog.filter(item => !item.legacy && !item.path.startsWith('portfolio[].file'))
  const candidates = catalog.filter(item => {
    const owner = item.path.split(/[.[]/)[0]
    return group ? owner === group || item.path === 'selfEvaluation' : !item.path.includes('[]')
  })
  const derived = derivedFields.filter(item => !group || group === 'basic' || presenceFieldKeys.includes(item.path))
  const best = new Map<string, { score: number; label: string }>()
  for (const item of [...candidates, ...derived]) {
    for (const alias of [item.label, ...item.aliases]) {
      if (!alias) continue
      const score = scoreOptionText(target, alias)
      const current = best.get(item.path)
      if (score > 0 && (!current || score > current.score)) best.set(item.path, { score, label: alias })
    }
  }
  const ranked = [...best.entries()].map(([path, value]) => ({ path, ...value })).sort((left, right) => right.score - left.score || left.path.localeCompare(right.path))
  if (!ranked.length) return null
  const [winner, runnerUp] = ranked
  if (winner.score < FUZZY_LABEL_THRESHOLD) return null
  const margin = runnerUp ? winner.score - runnerUp.score : winner.score
  if (runnerUp && margin < FUZZY_LABEL_MARGIN) return null
  return { path: winner.path, tier: 'fuzzy', score: winner.score, margin, runnerUpLabel: runnerUp?.label ?? null }
}

/** Only known catalog paths, including their declared region components, can supply facts. */
export function isProfilePath(path: string): boolean {
  const base = path.replace(/\.(province|city|district)$/, '')
  return derivedFields.some(item => item.path === path) || fieldCatalog.some(item => !item.legacy && (item.path === path || item.path === base && ['basic.nativePlace', 'basic.currentLocation', 'education[].schoolLocation'].includes(base)))
}

export type ResolvedFact = { value: unknown; source: FillAction['source'] }

/** Derive a dialing code only from an explicit international prefix or a standard mainland mobile number. */
function phoneCountryCode(phone: string): string | undefined {
  const raw = phone.trim()
  const separated = raw.match(/^(?:\+|00)(\d{1,3})(?=[\s()-])/)
  if (separated) return `+${separated[1]}`
  const normalized = raw.replace(/[\s()-]/g, '')
  const known = normalized.match(/^(?:\+|00)(86|852|853|886)/)
  if (known) return `+${known[1]}`
  if (/^1[3-9]\d{9}$/.test(normalized)) return '+86'
  return undefined
}

/** Retain old ambiguous fields, but reuse them only when their value identifies the meaning. */
function educationValue(row: Profile['education'][number], key: string): unknown {
  const value = (row as unknown as Record<string, unknown>)[key]
  if (value) return value
  if (key === 'level' && /^(本科|大专|专科|高中|中专|初中|博士研究生|硕士研究生)$/.test(row.degree)) return row.degree
  if (key === 'academicDegree' && /^(?:(?:学士|硕士|博士)学位|学士)$/.test(row.degree)) return row.degree
  return value
}

/** Derivations use record evidence and reject conflicting or unrankable education rows. */
export function resolveProfileFact(profile: Profile, path: string, recordIndex = 0): ResolvedFact | undefined {
  if (!isProfilePath(path)) return undefined
  let value: unknown
  let records: string[] = []
  if (path.startsWith('derived.')) {
    const presence = resolvePresenceFact(profile, path)
    if (presenceFieldKeys.includes(path)) return presence
    if (path === 'derived.phoneCountryCode') {
      const code = phoneCountryCode(profile.basic.phone)
      if (!code) return undefined
      return { value: code, source: { type: 'derived', path, inputPaths: ['basic.phone'] } }
    }
    const englishField = {
      'derived.englishProficiency': 'proficiency',
      'derived.englishListeningSpeaking': 'listeningSpeaking',
      'derived.englishReadingWriting': 'readingWriting',
      'derived.englishCertificate': 'certificate',
      'derived.englishScore': 'score',
      'derived.englishCertificateDate': 'certificateDate',
    }[path] as keyof Profile['languages'][number] | undefined
    if (englishField) {
      const rows = profile.languages.filter(row => /英语|english/i.test(row.name))
      if (rows.length !== 1) return undefined
      const value = rows[0][englishField]
      if (!value) return undefined
      return { value, source: { type: 'derived', path, inputPaths: [`languages[].${englishField}`], recordIds: [rows[0].id] } }
    }
    const bachelor = path.startsWith('derived.bachelor')
    const ranks = [/^小学$/, /^初中$/, /^(高中|中专)$/, /^(大专|专科)$/, /^本科$/, /^硕士(?:研究生)?$/, /^博士(?:研究生)?$/]
    const ranked = profile.education.map(row => ({ row, level: String(educationValue(row, 'level') || ''), rank: ranks.findIndex(rule => rule.test(String(educationValue(row, 'level') || ''))) }))
    const marked = ranked.filter(item => /^(是|true|1|yes)$/i.test(item.row.isHighestDegree))
    if (!bachelor && marked.length > 1) return undefined
    if (!bachelor && marked.length === 1 && ranked.some(item => item.rank > marked[0].rank)) return undefined
    const candidates = bachelor ? ranked.filter(item => item.level === '本科') : marked.length ? marked : ranked.filter(item => item.rank >= 0)
    if (!candidates.length || (!bachelor && !marked.length && ranked.some(item => item.rank < 0))) return undefined
    const max = Math.max(...candidates.map(item => item.rank))
    const best = candidates.filter(item => bachelor || item.rank === max)
    if (best.length !== 1) return undefined
    const row = best[0].row
    const key = path.endsWith('School') ? 'school' : path.endsWith('Major') ? 'major' : path.endsWith('Level') ? 'level' : path.endsWith('Degree') ? 'academicDegree' : 'end'
    value = educationValue(row, key)
    if (!formatValue(value)) return undefined
    const legacy = ranked.some(item => !item.row.level && item.level) || !row.academicDegree && key === 'academicDegree'
    return { value, source: { type: 'derived', path, inputPaths: [...new Set([`education[].${key}`, 'education[].level', 'education[].isHighestDegree', ...(legacy ? ['education[].degree'] : [])])], recordIds: [row.id] } }
  }
  const component = path.match(/\.(province|city|district)$/)?.[1]
  const basePath = component ? path.replace(/\.(province|city|district)$/, '') : path
  const match = basePath.match(/^(\w+)\[\]\.(\w+)$/)
  let legacyInput: string | undefined
  if (match) {
    const row = profile[match[1] as RepeatableKey]?.[recordIndex]
    if (!row) return undefined
    records = [row.id]
    value = match[1] === 'education' ? educationValue(row as Profile['education'][number], match[2]) : getProfileValue(profile, basePath, recordIndex)
    if (match[1] === 'education' && !(row as unknown as Record<string, unknown>)[match[2]] && value) legacyInput = 'education[].degree'
  } else value = getProfileValue(profile, basePath, recordIndex)
  if (component) value = value && typeof value === 'object' ? (value as Record<string, unknown>)[component] : undefined
  if (value === undefined || value === null || !formatValue(value)) return undefined
  return { value, source: { type: legacyInput ? 'derived' : 'profile', path, ...(legacyInput ? { inputPaths: [legacyInput] } : {}), ...(records.length ? { recordIds: records } : {}) } }
}
