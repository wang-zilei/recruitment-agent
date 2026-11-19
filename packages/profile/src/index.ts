/** 文件作用：标准资料模型，定义字段目录、重复记录和本地资料读取方法。 */
import { profileSchema, type Profile, type RepeatableKey } from '@recruitment/contracts'
export type { Profile, Resume, RepeatableKey } from '@recruitment/contracts'


export function emptyProfile(): Profile {
  return profileSchema.parse({ basic: { nativePlace: {}, currentLocation: {} }, education: [], work: [], internships: [], projects: [], papers: [], languages: [], portfolio: [], awards: [] })
}
export const groupLabels: Record<RepeatableKey | 'basic' | 'selfEvaluation', string> = { basic: '基本信息', education: '教育经历', work: '工作经历', internships: '实习经历', projects: '项目经历', papers: '论文 / 期刊', languages: '语言能力', portfolio: '作品集', awards: '荣誉奖励', selfEvaluation: '自我评价' }
export type CatalogField = { path: string; label: string; aliases: string[]; sensitive?: boolean; kind?: 'text' | 'date' | 'month' | 'textarea' | 'url' | 'number'; options?: string[] }
export const fieldCatalog: CatalogField[] = [
  { path: 'basic.fullName', label: '姓名', aliases: ['姓名', '真实姓名', '中文姓名', 'full name', 'fullname'] },
  { path: 'basic.phone', label: '手机号', aliases: ['手机', '手机号', '手机号码', '联系电话', 'phone', 'mobile'], sensitive: true },
  { path: 'basic.email', label: '邮箱', aliases: ['邮箱', '电子邮箱', 'email', 'email address'], sensitive: true },
  { path: 'basic.gender', label: '性别', aliases: ['性别', 'gender'], options: ['男', '女', '其他', '不愿透露'], sensitive: true },
  { path: 'basic.idNumber', label: '身份证号', aliases: ['身份证号', '证件号码', 'national id'], sensitive: true },
  { path: 'basic.birthDate', label: '出生日期', aliases: ['出生日期', '生日', 'date of birth', 'birthday'], sensitive: true, kind: 'date' },
  { path: 'basic.currentLocation', label: '现居地', aliases: ['现居地', '现居城市', 'current location', 'current city'] },
  { path: 'basic.nativePlace', label: '籍贯', aliases: ['籍贯', '祖籍', 'native place'], sensitive: true },
  { path: 'basic.ethnicity', label: '民族', aliases: ['民族', 'ethnicity'], sensitive: true },
  { path: 'basic.politicalStatus', label: '政治面貌', aliases: ['政治面貌', 'political status'], sensitive: true },
  ...[
    ['education', 'school', '学校', '毕业院校|就读院校|university|school'], ['education', 'college', '学院', '院系|college'], ['education', 'degree', '学历', '学位|degree'], ['education', 'major', '专业', '所学专业|major'], ['education', 'schoolLocation', '学校所在地', '院校所在地'], ['education', 'majorCategory', '专业类别', '学科类别'], ['education', 'tutorName', '导师姓名', '导师'], ['education', 'studyMode', '学习形式', '学习方式'], ['education', 'isHighestDegree', '是否最高学历', '最高学历标记'], ['education', 'gpa', '绩点', 'GPA'], ['education', 'ranking', '排名', '专业排名'],
    ['work', 'organization', '公司名称', '工作单位|任职公司|company|employer'], ['work', 'role', '职位', '职务|岗位|job title'], ['work', 'description', '工作内容', '工作职责|职责描述'],
    ['internships', 'organization', '实习公司', '实习单位|公司名称'], ['internships', 'role', '实习职位', '实习岗位|职位'], ['internships', 'description', '实习内容', '实习职责'],
    ['projects', 'name', '项目名称', 'project name'], ['projects', 'role', '项目角色', '承担角色'], ['projects', 'description', '项目描述', '项目内容|项目职责'],
    ['papers', 'title', '论文标题', '论文名称|文章标题'], ['papers', 'authorOrder', '作者排序', '作者顺序'], ['papers', 'venue', '发表刊物', '期刊|会议'], ['papers', 'details', '论文详情', '论文摘要'],
    ['languages', 'name', '语言', '语种'], ['languages', 'proficiency', '熟练程度', '语言水平'], ['languages', 'certificate', '语言证书', '考试名称'], ['languages', 'score', '语言成绩', '考试成绩'],
    ['portfolio', 'name', '作品名称', '作品集名称'], ['portfolio', 'url', '作品链接', '作品集链接|portfolio url'], ['portfolio', 'fileName', '文件名称', '本地文件名称'], ['portfolio', 'fileType', '文件类型', '本地文件类型'], ['portfolio', 'fileSize', '文件大小', '本地文件大小'],
    ['awards', 'name', '奖项名称', '荣誉名称'], ['awards', 'level', '奖项级别', '荣誉级别'],
  ].map(([group, key, label, aliases]) => ({ path: `${group}[].${key}`, label, aliases: [label, ...aliases.split('|')], kind: key === 'description' || key === 'details' ? 'textarea' as const : key === 'url' ? 'url' as const : key === 'fileSize' ? 'number' as const : 'text' as const })),
  ...['education', 'work', 'internships', 'projects'].flatMap(group => [
    { path: `${group}[].start`, label: group === 'education' ? '入学时间' : '开始时间', aliases: ['开始时间', '起始日期', 'start date', ...(group === 'education' ? ['入学时间'] : [])], kind: 'month' as const },
    { path: `${group}[].end`, label: group === 'education' ? '毕业时间' : '结束时间', aliases: ['结束时间', '截止日期', 'end date', ...(group === 'education' ? ['毕业时间'] : [])], kind: 'month' as const },
  ]),
  { path: 'papers[].publishedAt', label: '发表时间', aliases: ['发表日期', '发表时间'], kind: 'month' },
  { path: 'awards[].date', label: '获奖日期', aliases: ['获奖时间', '获得时间'], kind: 'date' },
  { path: 'selfEvaluation', label: '自我评价', aliases: ['自我评价', '个人介绍', '自我介绍', '个人优势', 'self introduction'], kind: 'textarea' },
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
  return fieldCatalog.filter(field => includeSensitive || !field.sensitive).flatMap(field => {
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
