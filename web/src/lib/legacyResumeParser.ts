/**
 * 文件作用：迁移自旧“简历小填填”的本地简历结构化规则。
 * 输入输出：接收已提取的简历文本，输出待确认 Profile；不读取文件、不访问网络。
 * 副作用：无。
 */
import { profileSchema, type CampusActivity, type Certificate, type Education, type Experience, type Paper, type Patent, type Profile, type Project, type RegionValue } from '@recruitment/contracts'
import { emptyProfile, emptyRecord, matchProfileField } from '@recruitment/profile'
import { formatDutyText } from './formatDutyText'
import { divisionTree, provinces } from './regions'

type SectionKey = 'education' | 'work' | 'intern' | 'project' | 'campus' | 'paper' | 'patent' | 'certificate' | 'award' | 'language' | 'portfolio' | 'self' | 'other'
type LabeledRecord = Record<string, unknown>

const DATE_TOKEN = '(?:19|20)\\d{2}(?:[年./-](?:1[0-2]|0?[1-9]))?(?:[月./-](?:3[01]|[12]\\d|0?[1-9]))?日?'
const YEAR_MONTH_VALUE = /(?:19|20)\d{2}[年./-](?:1[0-2]|0?[1-9])/
const DATE_RANGE = new RegExp(`(${DATE_TOKEN})\\s*(?:~|至|到|—|–|－|-)\\s*(${DATE_TOKEN}|至今|现在|present)`, 'i')
const YEAR = /(?:19|20)\d{2}/
const ROLE_WORD = '副主席|副会长|副部长|副队长|秘书长|实习生|工程师|设计师|分析师|研究员|架构师|开发者|产品经理|项目经理|负责人|经理|顾问|运营|主管|总监|专员|助理|主席|会长|部长|队长|组长|干事|班长|PM|BD|HR'
const ROLE_SUFFIX = new RegExp(`(?:${ROLE_WORD})$`, 'i')
const ROLE_CORE = new RegExp(`(?:首席|资深|高级|初级|助理)?(?:产品|项目|用户|运营|数据|市场|品牌|内容|增长|战略|商务|渠道|人力|人事|HR|BD|法务|财务|风控|咨询|投资|研发|软件|前端|后端|算法|测试|运维|设计|视觉|交互|媒介|公关|行政|销售|客户|供应链|分析|研究|开发|架构|技术|工程)?(?:经理|主管|总监|专员|助理|顾问|分析师|研究员|工程师|设计师|架构师|开发者|负责人|PM|BD|HR)|${ROLE_WORD}`, 'i')
const HEADER_ROLE = new RegExp(`((?:AI\\s*)?(?:[\\u4e00-\\u9fa5A-Za-z]{2,12})?(?:${ROLE_WORD}))$`, 'i')
const ROLE_PREFIXES = ['首席', '资深', '高级', '初级', '助理', '产品', '项目', '用户', '运营', '数据', '市场', '品牌', '内容', '增长', '战略', '商务', '渠道', '人力', '人事', 'hr', 'bd', '法务', '财务', '风控', '咨询', '投资', '研发', '软件', '前端', '后端', '算法', '测试', '运维', '设计', '视觉', '交互', '媒介', '公关', '行政', '销售', '客户', '供应链', '分析', '研究', '开发', '架构', '技术', '工程']
const ORGANIZATION_SUFFIX = /(?:股份有限公司|有限责任公司|有限公司|集团公司|集团|银行|研究院|事务所|工作室|中心|公司)/
const DEPARTMENT_MARKERS = /(?:部|中心|组|处|院|所|室|公司|集团|银行|有限|股份)/
const DUTY_PREFIX = /梳理|针对|熟悉|搭建|设计|负责|实现|优化|调研|承接|参与|主导|协助|完成|推动|支持|分析|撰写|协同|沟通|推进|合作|管理|维护|制定|落地/
const EDUCATION_HIGHLIGHT = /(?:奖学金|优秀学生|优秀干部|三好学生|标兵|英语(?:四|六)级|CET-?[46]|剑桥商务英语|IELTS|TOEFL)/i
const SCHOOL_TYPE_MARKER = /(?:^|[\s（(])(985|211|双一流|一流大学|一流学科)(?=$|[\s）)、/,，])/i
const AWARD_HIGHLIGHT = /(?:奖学金|优秀学生|优秀干部|三好学生|标兵|先进个人|竞赛|比赛|大赛|挑战杯|数学建模|ACM|一等奖|二等奖|三等奖)/

const newEducation = () => emptyRecord('education') as Education
const newExperience = () => emptyRecord('work') as Experience
const newProject = () => emptyRecord('projects') as Project
const newCampusActivity = () => emptyRecord('campusActivities') as CampusActivity
const newPaper = () => emptyRecord('papers') as Paper
const newPatent = () => emptyRecord('patents') as Patent
const newCertificate = () => emptyRecord('certificates') as Certificate
const newLanguage = () => emptyRecord('languages') as Profile['languages'][number]
const newAward = () => emptyRecord('awards') as Profile['awards'][number]
const newPortfolio = () => emptyRecord('portfolio') as Profile['portfolio'][number]


/** Normalize a labelled date while preserving the precision supplied by the resume. */
export function normalizeDate(value: string): string {
  if (/^(至今|现在|present)$/i.test(value.trim())) return '至今'
  const match = value.trim().match(/^((?:19|20)\d{2})(?:[年./-](\d{1,2}))?(?:[月./-](\d{1,2}))?[日月]?$/)
  if (!match) return value.trim()
  const [, year, month, day] = match
  if (month && (+month < 1 || +month > 12)) return value.trim()
  if (day && !month) return value.trim()
  if (day && (+day < 1 || +day > new Date(+year, +month, 0).getDate())) return value.trim()
  return [year, month?.padStart(2, '0'), day?.padStart(2, '0')].filter(Boolean).join('-')
}


export function parseResumeText(text: string): Profile {
  const profile = emptyProfile()
  const normalized = text.replace(/\r/g, '').replace(/\u00a0/g, ' ')
  const lines = normalized.split('\n').map(line => line.trim()).filter(Boolean)
  const joined = lines.join('\n')

  profile.basic.email = matchOne(joined, /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i) ?? ''
  profile.basic.phone = normalizePhone(matchOne(joined, /(?:\+?86[-\s]?)?1[3-9]\d{9}/) ?? '')
  profile.basic.idNumber = matchOne(joined, /\b[1-9]\d{5}(?:19|20)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])\d{3}[\dXx]\b/) ?? ''
  profile.basic.gender = pickOption(joined, ['男', '女'])
  profile.basic.ethnicity = matchOne(joined, /[\u4e00-\u9fff]{1,4}族/) ?? ''
  profile.basic.politicalStatus = pickOption(joined, ['中共党员', '中共预备党员', '共青团员', '民主党派', '群众'])
  profile.basic.birthDate = parseBirthDate(joined)
  profile.basic.fullName = parseName(lines, profile.basic.email)
  profile.basic.nativePlace = parseRegion(joined, /籍贯|祖籍/)
  profile.basic.currentLocation = parseRegion(joined, /现居地|现居住地|目前所在地|居住地/)

  for (const line of lines) {
    for (const part of line.split(/[|｜;；]/)) {
      const pair = part.match(/^([^:：]{1,20})[:：]\s*(.*)$/)
      if (!pair) continue
      const path = matchProfileField({ label: pair[1].trim(), name: '', ariaLabel: '', controlType: 'text' }, 'basic') ?? BASIC_LABELS[pair[1].trim()]
      if (path) setBasicPath(profile, path, pair[2].trim().slice(0, 12000))
    }
  }

  const sections = splitSections(lines)
  profile.education = parseEducation(sections.education)
  const experiences = parseExperiences(sections.work, sections.intern)
  profile.work = experiences.work
  profile.internships = experiences.internships
  profile.projects = parseProjects(sections.project)
  profile.campusActivities = parseCampusActivities(sections.campus)
  profile.papers = parsePapers(sections.paper)
  profile.patents = parsePatents(sections.patent)
  profile.certificates = parseCertificates(sections.certificate)
  profile.awards = mergeAwards(parseAwards(sections.award), parseInlineAwards(lines.filter(line => !sections.award.includes(line))))
  profile.languages = parseLanguages(sections.language, joined)
  profile.portfolio = parsePortfolio(sections.portfolio)
  profile.selfEvaluation = formatDutyText(sections.self.join('\n'))

  return profileSchema.parse(profile)
}

const BASIC_LABELS: Record<string, string> = {
  姓名: 'basic.fullName', 名字: 'basic.fullName', 性别: 'basic.gender', 手机: 'basic.phone', 手机号: 'basic.phone', 联系电话: 'basic.phone',
  邮箱: 'basic.email', 电子邮箱: 'basic.email', 身份证号: 'basic.idNumber', 证件号码: 'basic.idNumber', 证件类型: 'basic.idType',
  出生日期: 'basic.birthDate', 出生年月: 'basic.birthDate', 生日: 'basic.birthDate', 民族: 'basic.ethnicity', 政治面貌: 'basic.politicalStatus',
  籍贯: 'basic.nativePlace', 祖籍: 'basic.nativePlace', 现居地: 'basic.currentLocation', 现居住地: 'basic.currentLocation',
  现居城市: 'basic.currentLocation.city', 现居省份: 'basic.currentLocation.province', 现居区县: 'basic.currentLocation.district',
  国籍: 'basic.nationality', 意向岗位: 'basic.targetPosition', 目标岗位: 'basic.targetPosition', 应聘岗位: 'basic.targetPosition',
  现居住详细地址: 'basic.currentAddress', 紧急联系人: 'basic.emergencyContact', 紧急联系人电话: 'basic.emergencyPhone', 紧急联系人关系: 'basic.emergencyRelationship',
}

function setBasicPath(profile: Profile, path: string, raw: string): void {
  const parts = path.replace(/^basic\./, '').split('.')
  const key = parts[0] as keyof Profile['basic']
  if (key === 'nativePlace' || key === 'currentLocation') {
    profile.basic[key] = parts[1] ? { ...profile.basic[key], [parts[1]]: raw } : parseRegion(raw)
    return
  }
  if (key === 'phone') profile.basic.phone = normalizePhone(raw)
  else if (key === 'birthDate') profile.basic.birthDate = normalizeDate(raw)
  else if (key === 'height') profile.basic.height = normalizeMeasurement(raw, 'cm|厘米')
  else if (key === 'weight') profile.basic.weight = normalizeMeasurement(raw, 'kg|公斤|千克')
  else if (key in profile.basic) (profile.basic as unknown as Record<string, unknown>)[key] = raw
}

function matchOne(text: string, pattern: RegExp): string | undefined {
  return text.match(pattern)?.[0]
}

function normalizePhone(value: string): string {
  const digits = value.replace(/\D/g, '')
  return digits.length === 13 && digits.startsWith('86') ? digits.slice(2) : digits
}

function normalizeMeasurement(value: string, units: string): string {
  const match = value.trim().match(new RegExp(`^(\\d+(?:\\.\\d+)?)\\s*(?:${units})?$`, 'i'))
  return match?.[1] ?? value.trim()
}

function pickOption(text: string, options: string[]): string {
  return options.find(option => text.includes(option)) ?? ''
}

function parseBirthDate(text: string): string {
  const value = text.match(/(?:出生日期|出生年月|生日)[:：]?\s*((?:19|20)\d{2}[./年-](?:1[0-2]|0?[1-9])(?:[./月-](?:3[01]|[12]\d|0?[1-9]))?日?)/)?.[1]
  return value ? normalizeDate(value) : ''
}

function pickRanking(text: string): string {
  return pickOption(text, ['前1%', '前3%', '前5%', '前10%', '前15%', '前20%', '前30%', '前50%', '其他'])
}

function parseName(lines: string[], email: string): string {
  const labeled = lines.join('\n').match(/(?:姓名|名字)[:：]?\s*([\u4e00-\u9fa5]{2,4})/)
  if (labeled) return labeled[1]
  const first = lines.find(line => /^[\u4e00-\u9fa5]{2,4}$/.test(line)
    && !/简历|个人|求职|大学|学院|学校|公司|集团|银行|研究院|事务所/.test(line)
    && !classifyHeading(line))
  if (first) return first
  const local = email.split('@')[0]
  return local && /[\u4e00-\u9fa5]/.test(local) ? local : ''
}

function parseRegion(text: string, label?: RegExp): RegionValue {
  const labeled = label ? text.match(new RegExp(`(?:${label.source})[:：]?\\s*([^\\n|｜]{2,60})`))?.[1] ?? '' : ''
  const raw = label ? labeled : text
  const value = { province: '', city: '', district: '' }
  if (!raw) return value
  const province = provinces.find(item => raw.includes(item) || raw.includes(item.replace(/省|市|自治区|特别行政区/g, '')))
  if (!province) return value
  value.province = province
  const cities = Object.keys(divisionTree[province] ?? {})
  const city = cities.find(item => raw.includes(item.replace(/市$/g, '')) || raw.includes(item))
  if (city) value.city = city
  if (!value.city && province.endsWith('市')) value.city = province
  const districts = divisionTree[province]?.[city || cities[0]] ?? []
  const district = districts.find(item => raw.includes(item))
  if (district) {
    value.district = district
    if (!value.city) value.city = cities[0] ?? ''
  }
  return value
}

function splitSections(lines: string[]): Record<SectionKey, string[]> {
  const buckets: Record<SectionKey, string[]> = { education: [], work: [], intern: [], project: [], campus: [], paper: [], patent: [], certificate: [], award: [], language: [], portfolio: [], self: [], other: [] }
  let current: SectionKey = 'other'
  for (const line of lines) {
    const heading = classifyHeading(line)
    if (heading) {
      current = heading
      continue
    }
    buckets[current].push(line)
  }
  return buckets
}

function classifyHeading(line: string): SectionKey | null {
  const compact = line.replace(/\s+/g, '').replace(/[：:]$/, '')
  if (/[：:]/.test(compact)) return null
  if (compact.length >= 18) return null
  if (/教育经历|教育背景|教育$/.test(compact) && compact.length < 12) return 'education'
  if (/实习经历|实习背景/.test(compact) && compact.length < 12) return 'intern'
  if (/工作经历|工作经验|职业经历/.test(compact) && compact.length < 12) return 'work'
  if (/校园经历|校园实践|校内活动|社团经历/.test(compact) && compact.length < 12) return 'campus'
  if (/项目经历|项目经验|项目$/.test(compact) && compact.length < 12) return 'project'
  if (/论文|期刊|发表/.test(compact) && compact.length < 12) return 'paper'
  if (/专利|发明成果|软件著作权|软著|知识产权/.test(compact) && compact.length < 14) return 'patent'
  if (/证书|资格认证|职业资格|执业资格|技能认证|认证证书/.test(compact) && compact.length < 14) return 'certificate'
  if (/荣誉|奖项|奖励|竞赛|比赛|大赛|获奖/.test(compact) && compact.length < 14) return 'award'
  if (/作品集|作品/.test(compact) && compact.length < 12) return 'portfolio'
  if (/语言能力|语言$|英语/.test(compact) && compact.length < 10) return 'language'
  if (/自我评价|个人评价|自我介绍|个人简介|个人优势|个人总结|核心优势/.test(compact) && compact.length < 12) return 'self'
  return null
}

function parseEducation(lines: string[]): Education[] {
  return chunkRecords(
    lines,
    [/(?:^|[:：])(?:学校名称|学校|毕业院校|就读院校|院校)(?:[:：]|$)|(?:大学|学校)$/],
    [/(?:本科|硕士|博士|专科|大专|高中|中专)/, YEAR],
  ).map(chunk => {
    const facts = chunk.filter(line => !isEducationHighlightLine(line))
    const text = facts.join(' ')
    const content = stripPeriod(text)
    const fields = labeledFields(chunk, 'education')
    const item = newEducation()
    item.school = textOf(fields.school) || matchOne(content, /[\u4e00-\u9fa5A-Za-z0-9（）()]{2,40}?(?:大学|学院|学校)/) || ''
    item.college = textOf(fields.college) || parseCollege(content, item.school) || ''
    item.majorCategory = textOf(fields.majorCategory)
    item.tutorName = textOf(fields.tutorName)
    item.level = textOf(fields.level) || pickOption(content, ['博士', '硕士', '本科', '专科', '大专', '高中', '中专'])
    item.academicDegree = textOf(fields.academicDegree) || parseAcademicDegree(content)
    item.major = textOf(fields.major) || parseUnlabelledMajor(content, item.school, item.college, item.level, item.academicDegree)
    const period = parsePeriod(text)
    item.start = period.start
    item.end = period.end
    item.gpa = textOf(fields.gpa) || content.match(/(?:GPA|绩点|成绩)[:：]?\s*([0-9.]+(?:\s*\/\s*[0-9.]+)?)/i)?.[1] || ''
    item.classRanking = textOf(fields.classRanking) || (content.includes('班级排名') ? pickRanking(content) : '')
    item.majorRanking = textOf(fields.majorRanking) || (content.includes('专业排名') ? pickRanking(content) : '')
    item.isHighestDegree = textOf(fields.isHighestDegree)
    item.studyMode = textOf(fields.studyMode) || pickOption(text, ['全日制', '非全日制'])
    item.studyLength = textOf(fields.studyLength)
    item.schoolType = textOf(fields.schoolType) || parseSchoolType(content)
    item.courses = textOf(fields.courses)
    item.researchDirection = textOf(fields.researchDirection)
    item.schoolLocation = regionValue(fields.schoolLocation)
    return item
  }).filter(item => item.school || item.major)
}

function parseExperiences(workLines: string[], internLines: string[]): { work: Experience[]; internships: Experience[] } {
  const internFromWork = internLines.length ? internLines : workLines.filter(line => /实习/.test(line))
  const workOnly = internLines.length ? workLines : workLines.filter(line => !/实习/.test(line))
  const workHeaders = [/(?:公司名称|公司|工作单位|任职公司|雇主)[:：]|(?:有限公司|集团|银行|研究院|事务所|工作室|中心)$/]
  const internHeaders = [/(?:实习公司|公司名称|实习单位)[:：]|(?:有限公司|集团|银行|研究院|事务所|工作室|中心)$/]
  const workFields = [ROLE_SUFFIX, YEAR]
  return {
    work: chunkRecords(workOnly, workHeaders, workFields).map(chunk => toExperience(chunk, 'work')).filter(item => item.organization || item.role),
    internships: chunkRecords(internFromWork, internHeaders, workFields).map(chunk => toExperience(chunk, 'internships')).filter(item => item.organization || item.role),
  }
}

function toExperience(chunk: string[], group: 'work' | 'internships'): Experience {
  const fields = labeledFields(chunk, group)
  const header = chunk[0] ?? ''
  const parsed = parseExperienceHeader(header)
  const allText = chunk.join(' ')
  const period = parsePeriod(allText)
  const item = newExperience()
  const inferred = !parsed.organization && !parsed.role
    ? {
        ...parsed,
        organization: chunk.find(line => !parsePeriod(line).start && !isDutyLike(line) && !findRole(line)) || '',
        role: findRole(allText),
      }
    : parsed
  item.organization = textOf(fields.organization) || inferred.organization
  item.role = textOf(fields.role) || inferred.role || findRole(allText)
  item.start = period.start || parsed.start
  item.end = period.end || parsed.end
  item.department = textOf(fields.department) || parsed.department
  item.industry = textOf(fields.industry)
  item.location = textOf(fields.location)
  if (group === 'work') item.achievements = textOf(fields.achievements)
  const dateIndex = chunk.findIndex(line => !!parsePeriod(line).start)
  item.description = formatDutyText(descriptionLines(chunk.slice(dateIndex >= 0 ? dateIndex + 1 : 1), group).join('\n'))
  return item
}

function descriptionLines(lines: string[], group: string): string[] {
  return lines.flatMap(line => {
    const pair = line.match(/^([^:：]{1,20})[:：]\s*(.*)$/)
    if (!pair) return [line]
    const label = pair[1].trim()
    if (group === 'internships' && /^(?:工作成果|实习成果|主要业绩)$/.test(label)) return []
    const path = matchProfileField({ label, name: '', ariaLabel: '', controlType: 'text' }, group)
    if (!path?.startsWith(`${group}[].`)) return [line]
    const tail = path.slice(`${group}[].`.length)
    return tail === 'description' || tail === 'responsibilities' || tail === 'achievements' ? [pair[2]] : [line]
  })
}

function parseExperienceHeader(header: string): { organization: string; department: string; role: string; start: string; end: string } {
  const period = parsePeriod(header)
  const withoutDate = stripPeriod(header)
  const parts = withoutDate.split(/\s*[|｜]\s*/).filter(Boolean)
  let organization = parts[0]?.match(new RegExp(`^[\\s|｜]*([\\u4e00-\\u9fa5A-Za-z0-9（）()·、]{2,80}?${ORGANIZATION_SUFFIX.source})`))?.[1] || ''
  let remainder = organization ? withoutDate.slice(withoutDate.indexOf(organization) + organization.length) : withoutDate
  let role = organization
    ? findRole(remainder)
    : withoutDate.match(HEADER_ROLE)?.[1]?.trim() || findRole(withoutDate)
  let department = ''
  if (organization && role) {
    department = removeFirst(remainder, role)
  } else if (organization) {
    const segments = remainder.split(/\s*[|｜]\s*/).map(part => part.trim()).filter(Boolean)
    department = segments.length > 1 ? segments[0] : ''
  } else if (role) {
    // The old plugin treated everything before the anchored role as the company
    // name, including companies without a legal suffix.
    const roleIndex = withoutDate.lastIndexOf(role)
    organization = withoutDate.slice(0, roleIndex).replace(/[\s|｜,，、-]+$/g, '').trim()
  } else if (parts.length > 1) {
    organization = parts[0]
    role = parts.find(part => ROLE_SUFFIX.test(part.trim())) || role
  }
  organization = organization.replace(/[-—|/]+$/g, '').trim()
  department = department.replace(/[-—|/]+$/g, '').trim()
  return { organization: isDutyLike(organization) ? '' : organization, department, role, start: period.start, end: period.end }
}

function stripPeriod(text: string): string {
  return text.replace(DATE_RANGE, ' ').replace(/\s+/g, ' ').trim()
}

function removeFirst(text: string, value: string): string {
  const index = text.indexOf(value)
  return index < 0 ? text.trim() : (text.slice(0, index) + text.slice(index + value.length)).trim()
}

function parseCollege(text: string, school: string): string {
  if (!school) return matchOne(text, /[\u4e00-\u9fa5]{2,16}学院/) || ''
  const index = text.indexOf(school)
  if (index < 0) return ''
  const remainder = text.slice(index + school.length).replace(/^[\s|｜,，、-]+/, '')
  const match = remainder.match(/^[\u4e00-\u9fa5A-Za-z0-9（）()]{2,16}?(?:学院|研究院|系)/)
  return match?.[0]?.trim() || ''
}

function findRole(value: string): string {
  const suffixes = [...value.matchAll(new RegExp(ROLE_CORE.source, 'gi'))]
  let best: { role: string; score: number; length: number } | undefined
  for (const suffix of suffixes) {
    const end = (suffix.index ?? 0) + suffix[0].length
    for (let length = 0; length <= Math.min(12, suffix.index ?? 0); length++) {
      if (length < suffix[0].length) continue
      const role = value.slice(end - length, end).trim()
      if (!role || !ROLE_SUFFIX.test(role)) continue
      const prefix = role.slice(0, role.length - suffix[0].length).toLowerCase()
      if (/\s/.test(prefix)) continue
      if (DEPARTMENT_MARKERS.test(prefix)) continue
      if (prefix.length === 1) continue
      const score = ROLE_PREFIXES.some(item => prefix === item) ? 3
        : ROLE_PREFIXES.some(item => prefix.endsWith(item)) ? 3
        : prefix.length >= 2 ? 2
        : 1
      const candidate = { role, score, length: role.length }
      if (!best || candidate.score > best.score || candidate.score === best.score && candidate.length > best.length) best = candidate
    }
  }
  return best?.role ?? ''
}

function isDutyLike(value: string): boolean {
  return !value || DUTY_PREFIX.test(value)
}

function parseProjects(lines: string[]): Project[] {
  return chunkRecords(lines, [/(?:项目名称|项目)[:：]|(?:项目|平台|系统|产品)$/], [YEAR]).map(chunk => {
    const dateIndex = chunk.findIndex(line => !!parsePeriod(line).start)
    const titleLines = chunk.slice(0, dateIndex >= 0 ? dateIndex + 1 : 1)
    const text = chunk.join(' ')
    const titleText = titleLines.join(' ')
    const content = stripPeriod(titleText)
    const fields = labeledFields(chunk, 'projects')
    const item = newProject()
    item.role = textOf(fields.role) || content.match(/(?:角色|职责)[:：]?\s*([^\s]{2,16})/)?.[1] || findRole(content)
    const header = chunk[0]?.replace(DATE_RANGE, '').replace(/^[•·\-\d.、]+\s*/, '').replace(/\s+/g, ' ').trim() || ''
    item.name = textOf(fields.name) || (item.role ? header.replace(item.role, '').trim() : header)
    const period = parsePeriod(text)
    item.start = period.start
    item.end = period.end
    item.responsibilities = textOf(fields.responsibilities)
    item.achievements = textOf(fields.achievements)
    item.url = textOf(fields.url) || text.match(/https?:\/\/[^\s|｜]+/)?.[0] || ''
    item.description = formatDutyText(descriptionLines(chunk.slice(dateIndex >= 0 ? dateIndex + 1 : 1), 'campusActivities').join('\n'))
    return item
  }).filter(item => item.name)
}

function parseCampusActivities(lines: string[]): CampusActivity[] {
  return chunkRecords(lines, [/(?:活动名称|校内活动|校园经历|学生会|社团|协会|俱乐部)[:：]?/], [YEAR]).map(chunk => {
    const dateIndex = chunk.findIndex(line => !!parsePeriod(line).start)
    const text = chunk.join(' ')
    const titleLines = chunk.slice(0, dateIndex >= 0 ? dateIndex + 1 : 1)
    const title = titleLines.join(' ').replace(DATE_RANGE, '').replace(/^[•·\-\d.、]+\s*/, '').trim()
    const fields = labeledFields(chunk, 'campusActivities')
    const item = newCampusActivity()
    item.role = textOf(fields.role) || findRole(title)
    item.organization = textOf(fields.organization) || (item.role ? title.replace(item.role, '').trim() : title)
    item.name = textOf(fields.name) || item.organization
    const period = parsePeriod(text)
    item.start = period.start
    item.end = period.end
    item.description = formatDutyText(descriptionLines(chunk.slice(dateIndex >= 0 ? dateIndex + 1 : 1), 'projects').join('\n'))
    item.achievements = textOf(fields.achievements)
    return item
  }).filter(item => item.name)
}

function parsePapers(lines: string[]): Paper[] {
  return chunkRecords(lines, [/(?:论文标题|论文名称|文章标题|论文)[:：]/], [YEAR]).map(chunk => {
    const text = chunk.join(' ')
    const fields = labeledFields(chunk, 'papers')
    const item = newPaper()
    item.title = textOf(fields.title) || chunk[0] || ''
    item.details = textOf(fields.details) || chunk.slice(1).join('\n')
    item.authorOrder = textOf(fields.authorOrder) || pickOption(text, ['第一作者', '共同第一作者', '通讯作者', '第二作者'])
    item.venue = textOf(fields.venue)
    item.publishedAt = normalizeDate(textOf(fields.publishedAt) || parsePeriod(text).start)
    return item
  }).filter(item => item.title)
}

function parsePatents(lines: string[]): Patent[] {
  return chunkRecords(
    lines,
    [/(?:成果名称|专利名称|软著名称|软件著作权名称)[:：]/],
    [YEAR],
    YEAR_MONTH_VALUE,
  ).map(chunk => {
    const text = chunk.join(' ')
    const fields = labeledFields(chunk, 'patents')
    const item = newPatent()
    item.type = textOf(fields.type) || inferPatentType(text)
    item.name = textOf(fields.name) || stripPatentMetadata(chunk[0] || '')
    item.registrationNumber = textOf(fields.registrationNumber) || text.match(/(?:CN\s*[\dA-Z.]+|(?:软著登字第)?\d{6,}(?:\.\d+)?号?)/i)?.[0] || ''
    item.registrationDate = textOf(fields.registrationDate) || parseSingleDate(text)
    item.inventorOrder = textOf(fields.inventorOrder) || pickOption(text, ['第一发明人', '共同第一发明人', '第二发明人', '第三发明人', '第四发明人', '第五发明人'])
    item.summary = textOf(fields.summary)
    return item
  }).filter(item => item.name)
}

function inferPatentType(text: string): string {
  if (/软件著作权|软著/.test(text)) return '软件著作权（软著）'
  if (/外观设计/.test(text)) return '外观设计专利'
  if (/实用新型/.test(text)) return '实用新型专利'
  if (/发明专利/.test(text)) return '发明专利'
  return ''
}

function stripPatentMetadata(text: string): string {
  return text
    .replace(DATE_RANGE, ' ')
    .replace(/(?:19|20)\d{2}[年./-]\d{1,2}(?:[月./-]\d{1,2})?日?/g, ' ')
    .replace(/(?:发明专利|实用新型专利|外观设计专利|软件著作权（软著）|软件著作权|软著)/g, ' ')
    .replace(/(?:CN\s*[\dA-Z.]+|(?:软著登字第)?\d{6,}(?:\.\d+)?号?)/gi, ' ')
    .replace(/^[：:|\s\-—]+|[：:|\s\-—]+$/g, '')
    .trim()
}

function parseSingleDate(text: string): string {
  const value = text.match(/(?:19|20)\d{2}[年./-]\d{1,2}(?:[月./-]\d{1,2})?日?/)?.[0]
  return value ? normalizeDate(value) : ''
}

function parseCertificates(lines: string[]): Profile['certificates'] {
  return chunkRecords(
    lines,
    [/(?:证书名称|资格名称|认证名称)[:：]/],
    [YEAR],
    YEAR_MONTH_VALUE,
  ).map(chunk => {
    const text = chunk.join(' ')
    const fields = labeledFields(chunk, 'certificates')
    const item = newCertificate()
    item.type = textOf(fields.type)
    item.name = textOf(fields.name) || stripCertificateMetadata(chunk[0] || '')
    item.number = textOf(fields.number)
    item.issuer = textOf(fields.issuer)
    item.issuedAt = textOf(fields.issuedAt) || parseSingleDate(text)
    item.validUntil = textOf(fields.validUntil)
    item.description = textOf(fields.description)
    return item
  }).filter(item => item.name)
}

function stripCertificateMetadata(text: string): string {
  return text
    .replace(DATE_RANGE, ' ')
    .replace(/(?:19|20)\d{2}[年./-]\d{1,2}(?:[月./-]\d{1,2})?日?/g, ' ')
    .replace(/^[：:|\s\-—]+|[：:|\s\-—]+$/g, '')
    .trim()
}

function parseAwards(lines: string[]): Profile['awards'] {
  return chunkRecords(lines, [/(?:奖项名称|奖励名称|竞赛名称|奖学金名称|荣誉称号名称|荣誉名称)[:：]/], [YEAR]).map(chunk => {
    const text = chunk.join(' ')
    const fields = labeledFields(chunk, 'awards')
    const item = newAward()
    item.name = textOf(fields.name) || chunk[0] || ''
    item.type = textOf(fields.type) || inferAwardType(`${item.name} ${text}`)
    item.date = textOf(fields.date) || parseAwardDate(text)
    item.level = textOf(fields.level) || pickOption(text, ['国家级', '省级', '市级', '校级', '其他'])
    item.description = textOf(fields.description)
    return item
  }).filter(item => item.name)
}

function inferAwardType(text: string): string {
  if (/奖学金/.test(text)) return '奖学金'
  if (/竞赛|比赛|大赛|挑战杯|数学建模|ACM|一等奖|二等奖|三等奖/.test(text)) return '竞赛奖项'
  if (/优秀|标兵|先进|三好学生|优秀干部|荣誉称号/.test(text)) return '荣誉称号'
  if (/科研/.test(text)) return '科研奖励'
  if (/社会实践|志愿服务/.test(text)) return '社会实践奖励'
  return ''
}

function parseAwardDate(text: string): string {
  const value = text.match(/(?:获得时间|获奖时间|获奖日期|日期)[:：]?\s*((?:19|20)\d{2}[./-](?:1[0-2]|0?[1-9])(?:[./-](?:3[01]|[12]\d|0?[1-9]))?)/)?.[1]
  return value ? normalizeDate(value) : ''
}

function parseInlineAwards(lines: string[]): Profile['awards'] {
  const items: Profile['awards'] = []
  for (const line of lines) {
    for (const fragment of line.split(/[、,，;；]/)) {
      const name = fragment.trim().replace(/^[•·*\-]+\s*/, '')
      if (!name || !AWARD_HIGHLIGHT.test(name)) continue
      const item = newAward()
      item.name = name
      item.type = inferAwardType(name)
      item.date = parseAwardDate(name)
      item.level = pickOption(name, ['国家级', '省级', '市级', '校级', '其他'])
      items.push(item)
    }
  }
  return items
}

function mergeAwards(...groups: Profile['awards'][]): Profile['awards'] {
  const seen = new Set<string>()
  return groups.flat().filter(item => {
    const key = `${item.name}\n${item.date}\n${item.level}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

function parseLanguages(section: string[], joined: string): Profile['languages'] {
  const source = (section.length ? section : joined.split('\n')).flatMap(line => line.split(/[、,，;；]/))
  const items: Profile['languages'] = []
  for (const line of source) {
    const fields = labeledFields([line], 'languages')
    const name = textOf(fields.name) || pickOption(line, ['英语', '日语', '韩语', '法语', '德语', '西班牙语', '俄语', '中文'])
    const chineseCertificate = line.match(/英语(?:四级|六级|专业四级|专业八级)/)?.[0] || ''
    const normalizedChineseCertificate = ({
      英语四级: 'CET-4',
      英语六级: 'CET-6',
      英语专业四级: 'TEM-4',
      英语专业八级: 'TEM-8',
    } as Record<string, string>)[chineseCertificate] || ''
    const businessEnglish = line.match(/剑桥商务英语(?:初级|中级|高级)?/)?.[0] || ''
    const certificate = textOf(fields.certificate)
      || pickOption(line, ['CET-6', 'CET-4', 'TEM-8', 'TEM-4', 'IELTS', 'TOEFL', 'JLPT N1', 'JLPT N2'])
      || normalizedChineseCertificate
      || businessEnglish
    if (!name && !certificate) continue
    const item = newLanguage()
    item.name = name || (/CET|IELTS|TOEFL|TEM|剑桥商务英语/.test(certificate) ? '英语' : '')
    item.proficiency = textOf(fields.proficiency) || pickOption(line, ['母语', '精通', '熟练', '良好', '一般'])
    item.certificate = certificate
    item.score = textOf(fields.score) || line.match(/(?:CET-?[46]|英语[四六]级|IELTS|TOEFL|TEM-?[48]|JLPT\s*N[1-5])[:：]?\s*([0-9.]+)/i)?.[1] || ''
    items.push(item)
  }
  return items
}

function parsePortfolio(lines: string[]): Profile['portfolio'] {
  return chunkRecords(lines, [/(?:作品名称|作品集名称)[:：]/], [YEAR]).map(chunk => {
    const text = chunk.join(' ')
    const fields = labeledFields(chunk, 'portfolio')
    const item = newPortfolio()
    item.name = textOf(fields.name) || text.replace(/https?:\/\/\S+/g, '').trim()
    item.url = textOf(fields.url) || text.match(/https?:\/\/[^\s|｜]+/)?.[0] || ''
    item.fileName = textOf(fields.fileName)
    item.fileType = textOf(fields.fileType)
    item.fileSize = Number(textOf(fields.fileSize)) || 0
    return item
  }).filter(item => item.name || item.url)
}

function labeledFields(lines: string[], group: string): LabeledRecord {
  const fields: LabeledRecord = {}
  for (const line of lines) {
    for (const part of line.split(/[|｜;；]/)) {
      const pair = part.match(/^([^:：]{1,20})[:：]\s*(.*)$/)
      if (!pair) continue
      const path = matchProfileField({ label: pair[1].trim(), name: '', ariaLabel: '', controlType: 'text' }, group)
      if (!path?.startsWith(`${group}[].`)) continue
      const tail = path.slice(`${group}[].`.length)
      if (tail === 'schoolLocation') fields[tail] = parseRegion(pair[2])
      else if (tail.startsWith('schoolLocation.')) {
        const location = regionValue(fields.schoolLocation)
        ;(location as unknown as Record<string, string>)[tail.split('.')[1]] = pair[2].trim()
        fields.schoolLocation = location
      }
      else fields[tail] = pair[2].trim().slice(0, 12000)
    }
  }
  return fields
}

function textOf(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

function regionValue(value: unknown): RegionValue {
  return value && typeof value === 'object' ? { ...(value as RegionValue) } : { province: '', city: '', district: '' }
}

function isEducationHighlightLine(line: string): boolean {
  return !YEAR.test(line) && EDUCATION_HIGHLIGHT.test(line)
}

function parseSchoolType(text: string): string {
  return text.match(SCHOOL_TYPE_MARKER)?.[1] || ''
}

function parseAcademicDegree(text: string): string {
  return pickOption(text, ['学士学位', '硕士学位', '博士学位', '无学位']) || ({
    博士: '博士学位',
    硕士: '硕士学位',
    本科: '学士学位',
  } as Record<string, string>)[pickOption(text, ['博士', '硕士', '本科'])] || ''
}

function parseUnlabelledMajor(text: string, school: string, college: string, level: string, degree: string): string {
  let value = text
  value = value.replace(/[（(]\s*(?:985|211|双一流|一流大学|一流学科)(?:\s*[/、,，]\s*(?:985|211|双一流|一流大学|一流学科))*\s*[）)]/gi, ' ')
  value = value.replace(/(?:^|[\s|｜])(?:985|211|双一流|一流大学|一流学科)(?=$|[\s|｜])/gi, ' ')
  for (const known of [school, college, degree, level]) {
    if (!known) continue
    const index = value.indexOf(known)
    if (index >= 0) value = value.slice(0, index) + ' ' + value.slice(index + known.length)
  }
  value = value.replace(/[\s|｜,，、:：-]+/g, ' ').trim()
  return /^(?:全日制|非全日制|统招|在读|毕业|学位|学历)$/.test(value)
    || /(?:大学|学院|学校)$/.test(value)
    ? ''
    : value
}

function parsePeriod(text: string): { start: string; end: string } {
  const match = text.match(DATE_RANGE)
  if (!match) return { start: '', end: '' }
  return { start: normalizeDate(match[1]), end: normalizeDate(match[2]) }
}

/** Date changes define the old record boundary; repeated labelled headers keep undated imports usable. */
function chunkRecords(lines: string[], headerPatterns: RegExp[], fieldPatterns: RegExp[] = headerPatterns, datePattern: RegExp = YEAR): string[][] {
  const chunks: string[][] = []
  let current: string[] = []
  for (const [index, line] of lines.entries()) {
    if (!line.trim()) continue
    const currentText = current.join('\n')
    const currentHasDate = datePattern.test(currentText)
    const lineHasDate = datePattern.test(line)
    const currentHasHeader = current.some(item => headerPatterns.some(pattern => pattern.test(item.replace(/\s+/g, ''))))
    const lineHasHeader = headerPatterns.some(pattern => pattern.test(line.replace(/\s+/g, '')))
    const repeatedHeader = currentHasHeader && lineHasHeader && isRecordTitleLike(line)
    const next = lines[index + 1]?.replace(/\s+/g, '') || ''
    const nextStartsField = !!next && fieldPatterns.some(pattern => pattern.test(next))
    const startsHeaderBeforeField = currentHasDate && !lineHasDate && !lineHasHeader && nextStartsField && isRecordTitleLike(line)
    if (current.length && ((lineHasDate && currentHasDate) || repeatedHeader || startsHeaderBeforeField)) {
      chunks.push(current)
      current = [line]
    } else current.push(line)
  }
  if (current.length) chunks.push(current)
  return chunks
}

function isRecordTitleLike(line: string): boolean {
  const trimmed = line.trim()
  return trimmed.length <= 48
    && !isDutyLike(trimmed)
    && !/^[•·*\-]|。|；|;/.test(trimmed)
}
