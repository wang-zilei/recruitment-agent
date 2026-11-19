/** 文件作用：网页端模块，负责资料工作台、任务记录、候选审核和插件连接。 */
import { emptyProfile, emptyRecord, matchProfileField } from '@recruitment/profile'
import { profileSchema, type Profile, type RepeatableKey } from '@recruitment/contracts'

const MAX_BYTES = 5 * 1024 * 1024
const MAX_TEXT = 120000


export async function extractResumeText(file: File): Promise<string> {
  if (file.size > MAX_BYTES) throw new Error('文件超过 5 MB，请压缩或导出为较小的 PDF、DOCX、TXT。')
  const extension = file.name.toLowerCase().split('.').at(-1)
  let text = ''
  if (extension === 'txt') text = await file.text()
  else if (extension === 'docx') {
    const mammoth = await import('mammoth')
    const result = await mammoth.convertToHtml({ arrayBuffer: await file.arrayBuffer() })
    const document = new DOMParser().parseFromString(result.value, 'text/html')
    text = [...document.body.querySelectorAll('h1,h2,h3,h4,h5,h6,p,li,tr')].map(node => node.tagName === 'TR'
      ? [...node.children].map(cell => cell.textContent?.replace(/\s+/g, ' ').trim() || '').filter(Boolean).join(' | ')
      : node.textContent?.replace(/\s+/g, ' ').trim() || '').filter(Boolean).join('\n')
  } else if (extension === 'pdf') {
    const pdfjs = await import('pdfjs-dist')
    pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString()

    const options = { data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false, enableXfa: false }
    const task = pdfjs.getDocument(options)
    try {
      const pdf = await task.promise
      if (pdf.numPages > 60) throw new Error('PDF 超过 60 页，请仅保留简历正文。')
      const pages: string[] = []
      for (let i = 1; i <= pdf.numPages; i++) {
        const page = await pdf.getPage(i)
        const content = await page.getTextContent()
        const rows = new Map<number, { x: number; text: string }[]>()
        for (const item of content.items) {
          if (!('str' in item)) continue
          const y = Math.round(item.transform[5])
          const row = rows.get(y) || []
          row.push({ x: item.transform[4], text: item.str }); rows.set(y, row)
        }
        pages.push([...rows].sort(([a], [b]) => b - a).map(([, row]) => row.sort((a, b) => a.x - b.x).map(item => item.text).join(' ')).join('\n'))
        page.cleanup()
        if (pages.join('\n').length > MAX_TEXT) throw new Error('文件文本过长，请仅保留简历正文。')
      }
      text = pages.join('\n')
    } finally { await task.destroy() }
  } else throw new Error('仅支持 PDF、DOCX、TXT，不支持旧版 DOC 文件。')
  if (!text.trim()) throw new Error('没有提取到文本。扫描版 PDF 请先自行 OCR，或直接粘贴简历文本。')
  if (text.length > MAX_TEXT) throw new Error('文件文本超过 12 万字，请仅保留简历正文。')
  return text.replace(/\r/g, '').replace(/\u0000/g, '')
}

const headings: Record<string, RepeatableKey | 'selfEvaluation'> = {
  教育经历: 'education', 教育背景: 'education', 工作经历: 'work', 工作经验: 'work', 实习经历: 'internships',
  项目经历: 'projects', 项目经验: 'projects', 论文: 'papers', '论文/期刊': 'papers', 论文发表: 'papers',
  语言能力: 'languages', 语言: 'languages', 作品集: 'portfolio', 荣誉奖励: 'awards', 荣誉奖项: 'awards', 自我评价: 'selfEvaluation', 个人介绍: 'selfEvaluation',
}
const labels: Record<string, string> = {
  学校: 'school', 毕业院校: 'school', 学院: 'college', 学历: 'level', 学位: 'academicDegree', 专业: 'major', 专业类别: 'majorCategory',
  导师: 'tutorName', 导师姓名: 'tutorName', 学习形式: 'studyMode', 培养方式: 'studyMode', 是否最高学历: 'isHighestDegree', 绩点: 'gpa', GPA: 'gpa', 排名: 'ranking', 班级排名: 'classRanking', 专业排名: 'majorRanking', 学制: 'studyLength', 学校类别: 'schoolType', 专业课程: 'courses', 研究方向: 'researchDirection',
  公司: 'organization', 公司名称: 'organization', 实习公司: 'organization', 职位: 'role', 实习职位: 'role', 项目角色: 'role', 项目名称: 'name', 项目描述: 'description', 工作内容: 'description', 实习内容: 'description',
  论文标题: 'title', 论文名称: 'title', 作者排序: 'authorOrder', 发表刊物: 'venue', 论文详情: 'details', 发表时间: 'publishedAt',
  语言: 'name', 语种: 'name', 熟练程度: 'proficiency', 语言水平: 'proficiency', 语言证书: 'certificate', 语言成绩: 'score',
  作品名称: 'name', 作品链接: 'url', 文件名称: 'fileName', 文件类型: 'fileType', 文件大小: 'fileSize',
  奖项名称: 'name', 获奖日期: 'date', 获奖时间: 'date', 奖项级别: 'level', 开始时间: 'start', 入学时间: 'start', 结束时间: 'end', 毕业时间: 'end',
}

const provinces = ['北京市', '天津市', '河北省', '山西省', '内蒙古自治区', '辽宁省', '吉林省', '黑龙江省', '上海市', '江苏省', '浙江省', '安徽省', '福建省', '江西省', '山东省', '河南省', '湖北省', '湖南省', '广东省', '广西壮族自治区', '海南省', '重庆市', '四川省', '贵州省', '云南省', '西藏自治区', '陕西省', '甘肃省', '青海省', '宁夏回族自治区', '新疆维吾尔自治区', '香港特别行政区', '澳门特别行政区', '台湾省']

function normalizePhone(value: string): string {
  const digits = value.replace(/\D/g, '')
  return digits.length === 13 && digits.startsWith('86') ? digits.slice(2) : digits
}

function pickOption(text: string, options: string[]): string { return options.find(option => text.includes(option)) || '' }

function parseBirthDate(text: string): string {
  const value = text.match(/(?:出生日期|出生年月|生日)[:：]?\s*((?:19|20)\d{2}[.\/@年-](?:0?[1-9]|1[0-2])(?:[.\/@月-](?:0?[1-9]|[12]\d|3[01]))?)/)?.[1]
  return value ? normalizeDate(value) : ''
}

function parseRegion(raw: string): { province: string; city: string; district: string } {
  const value = { province: '', city: '', district: '' }
  const parts = raw.split(/\s*[/／>,，,、]\s*/).map(item => item.trim()).filter(Boolean)
  const province = provinces.find(item => parts[0] === item || parts[0] === item.replace(/省$|市$|自治区$|特别行政区$/, '') || raw.includes(item))
  if (!province) return value
  value.province = province
  const remainder = parts.length > 1 ? parts.slice(1) : raw.replace(parts[0] || province, '').split(/\s+/).filter(Boolean)
  value.city = remainder[0] || (/[市区县]$/.test(province) && province.endsWith('市') ? province : '')
  value.district = remainder[1] || ''
  return value
}

function setBasicPath(profile: Profile, path: string, raw: string): void {
  const parts = path.replace(/^basic\./, '').split('.')
  const key = parts[0] as keyof Profile['basic']
  if (key === 'nativePlace' || key === 'currentLocation') {
    const region = parts.length > 1 ? { ...profile.basic[key], [parts[1]]: raw } : parseRegion(raw)
    profile.basic[key] = region
    return
  }
  if (key === 'phone') profile.basic.phone = normalizePhone(raw)
  else if (key === 'birthDate') profile.basic.birthDate = normalizeDate(raw)
  else if (key in profile.basic) (profile.basic as unknown as Record<string, unknown>)[key] = raw
}


export function normalizeDate(value: string): string {
  if (/^(至今|现在|present)$/i.test(value.trim())) return '至今'
  const match = value.trim().match(/^((?:19|20)\d{2})(?:[年./-](\d{1,2}))?(?:[月./-](\d{1,2}))?[日月]?$/)
  if (!match) return value.trim()
  const [, year, month, day] = match
  if (month && (+month < 1 || +month > 12)) return value.trim()
  if (day && (+day < 1 || +day > new Date(+year, +month, 0).getDate())) return value.trim()
  return [year, month?.padStart(2, '0'), day?.padStart(2, '0')].filter(Boolean).join('-')
}

function period(line: string): { start: string; end: string } | null {
  const date = '(?:19|20)\\d{2}(?:[年./-]\\d{1,2})?(?:月)?'
  const match = line.match(new RegExp(`(${date})\\s*(?:~|至|到|—|–|\\s-\\s)\\s*(${date}|至今|现在|present)`, 'i'))
  return match ? { start: normalizeDate(match[1]), end: normalizeDate(match[2]) } : null
}


export function parseResumeText(text: string): Profile {
  if (text.length > MAX_TEXT) throw new Error('文本超过 12 万字，请减少内容。')
  const profile = emptyProfile()
  const lines = text.replace(/\r/g, '').replace(/\u00a0/g, ' ').split('\n').map(line => line.trim()).filter(Boolean)
  const joined = lines.join('\n')
  const basicLabels: Record<string, string> = { 姓名: 'basic.fullName', 性别: 'basic.gender', 手机: 'basic.phone', 手机号: 'basic.phone', 电话: 'basic.phone', 邮箱: 'basic.email', 身份证号: 'basic.idNumber', 证件号码: 'basic.idNumber', 出生日期: 'basic.birthDate', 出生年月: 'basic.birthDate', 生日: 'basic.birthDate', 民族: 'basic.ethnicity', 政治面貌: 'basic.politicalStatus', 意向岗位: 'basic.targetPosition', 应聘岗位: 'basic.targetPosition', 证件类型: 'basic.idType', 国籍: 'basic.nationality', 籍贯: 'basic.nativePlace', 祖籍: 'basic.nativePlace', 现居地: 'basic.currentLocation', 现居住地: 'basic.currentLocation', 现居城市: 'basic.currentLocation.city', 现居住详细地址: 'basic.currentAddress', 紧急联系人: 'basic.emergencyContact', 紧急联系人电话: 'basic.emergencyPhone', 紧急联系人关系: 'basic.emergencyRelationship' }
  for (const line of lines) {
    const pairs = line.split(/[|｜;；]/).map(part => part.match(/^([^:：]{1,12})[:：]\s*(.*)$/))
    for (const pair of pairs) {
      if (!pair) continue
      const canonical = matchProfileField({ label: pair[1].trim(), name: '', ariaLabel: '', controlType: 'text' }, 'basic')
      const key = canonical?.startsWith('basic.') ? canonical : basicLabels[pair[1].trim()]
      if (key) setBasicPath(profile, key, pair[2].trim().slice(0, 12000))
    }
  }
  profile.basic.email ||= joined.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i)?.[0] || ''
  profile.basic.phone ||= normalizePhone(joined.match(/(?:\+86[- ]?)?1[3-9]\d{9}\b/)?.[0] || '')
  profile.basic.idNumber ||= joined.match(/\b[1-9]\d{5}(?:19|20)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])\d{3}[\dXx]\b/)?.[0] || ''
  profile.basic.gender ||= pickOption(joined, ['男', '女'])
  profile.basic.ethnicity ||= joined.match(/[\u4e00-\u9fff]{1,4}族/)?.[0] || ''
  profile.basic.politicalStatus ||= pickOption(joined, ['中共党员', '中共预备党员', '共青团员', '民主党派', '群众'])
  profile.basic.birthDate ||= parseBirthDate(joined)
  if (!profile.basic.fullName) profile.basic.fullName = lines.join('\n').match(/(?:姓名|名字)[:：]?\s*([\u4e00-\u9fff]{2,4})/)?.[1] || ''
  if (!profile.basic.nativePlace.province && !profile.basic.nativePlace.city && !profile.basic.nativePlace.district) profile.basic.nativePlace = parseRegion(joined.match(/(?:籍贯|祖籍)[:：]?\s*([^\n|｜]+)/)?.[1] || '')
  if (!profile.basic.currentLocation.province && !profile.basic.currentLocation.city && !profile.basic.currentLocation.district) profile.basic.currentLocation = parseRegion(joined.match(/(?:现居地|现居住地|目前所在地|居住地)[:：]?\s*([^\n|｜]+)/)?.[1] || '')

  if (!profile.basic.fullName && /^[\u4e00-\u9fff]{2,4}$/.test(lines[0] || '') && !/简历|经历|求职/.test(lines[0])) profile.basic.fullName = lines[0]
  let section: RepeatableKey | 'selfEvaluation' | null = null
  let current: Record<string, unknown> | null = null
  const add = (group: RepeatableKey) => {
    if (profile[group].length >= 30) throw new Error(`${group} 超过 30 条，请减少记录。`)
    const record = emptyRecord(group)
    ;(profile[group] as typeof record[]).push(record)
    current = record as unknown as Record<string, unknown>
  }
  for (const line of lines) {
    const heading = line.replace(/\s/g, '').replace(/[:：]$/, '')
    if (headings[heading]) { section = headings[heading]; current = null; continue }
    if (!section) continue
    if (section === 'selfEvaluation') { profile.selfEvaluation += `${profile.selfEvaluation ? '\n' : ''}${line}`; continue }
    if (/^(?:[-*•]\s*)?第?\d+[.、条]/.test(line) || /^[-—]{3,}$/.test(line)) { current = null; continue }
    const dates = period(line)
    const pair = line.match(/^([^:：]{1,12})[:：]\s*(.*)$/)
    const canonical = pair ? matchProfileField({ label: pair[1].trim(), name: '', ariaLabel: '', controlType: 'text' }, section) : null
    const fieldKey = canonical?.startsWith(`${section}[].`) ? canonical.slice(`${section}[].`.length) : pair ? labels[pair[1].trim()] : undefined
    const key = fieldKey?.split('.')[0]
    const primary = { education: 'school', work: 'organization', internships: 'organization', projects: 'name', papers: 'title', languages: 'name', portfolio: 'name', awards: 'name' }[section]
    const existing = current as Record<string, unknown> | null
    if (!existing || (key === primary && existing[primary]) || (dates && existing.start)) add(section)
    const record = current as unknown as Record<string, unknown>
    if (pair && key && key in record) {
      if (fieldKey?.includes('.') && record[key] && typeof record[key] === 'object') (record[key] as Record<string, unknown>)[fieldKey.split('.')[1]] = pair[2].slice(0, 12000)
      else if (key === 'schoolLocation') {
        const region = pair[2].split(/\s*[/／]\s*/)
        if (region.length >= 2 && region.length <= 3) record[key] = { province: region[0], city: region[1], district: region[2] || '' }
      } else record[key] = key === 'fileSize' ? Math.max(0, Number(pair[2]) || 0) : /^(start|end|date|publishedAt)$/.test(key) ? normalizeDate(pair[2]) : pair[2].slice(0, 12000)
      continue
    }
    if (dates) { if ('start' in record) Object.assign(record, dates) }
    if (section === 'education') {
      record.school ||= line.match(/[\u4e00-\u9fffA-Za-z()（）]{2,35}(?:大学|学院|学校)/)?.[0] || ''
      record.level ||= line.match(/博士|硕士|本科|专科/)?.[0] || ''
      record.major ||= line.match(/专业[:：]\s*([^\s|｜]+)/)?.[1] || ''
    } else if (section === 'languages') {
      record.name ||= line.match(/英语|日语|韩语|法语|德语|西班牙语|俄语|中文/)?.[0] || ''
      record.certificate ||= line.match(/CET-?[46]|IELTS|TOEFL|TEM-?[48]|JLPT\s*N[1-5]/i)?.[0] || ''
      record.score ||= line.match(/(?:CET-?[46]|IELTS|TOEFL)\s*[:：]?\s*(\d+(?:\.\d+)?)/i)?.[1] || ''
      record.proficiency ||= line.match(/(?:熟练程度|语言水平)[:：]\s*(精通|熟练|良好|一般|母语)/)?.[1] || ''
    } else if (section === 'portfolio') {
      record.url ||= line.match(/https?:\/\/[^\s|｜]+/)?.[0] || ''
      record.name ||= line.replace(/https?:\/\/\S+/g, '').trim()
    } else {
      const parts = line.split(/\s+[|｜]\s+|[|｜]/).map(part => part.trim()).filter(Boolean)
      if (!record[primary]) {
        record[primary] = parts.find(part => !period(part)) || ''
        if ((section === 'work' || section === 'internships' || section === 'projects') && parts.length > 1) record.role = parts.find((part, index) => index > 0 && !period(part)) || ''
      } else if ('description' in record || 'details' in record) {
        const descriptionKey = 'description' in record ? 'description' : 'details'
        record[descriptionKey] = `${record[descriptionKey] ? `${record[descriptionKey]}\n` : ''}${line}`.slice(0, 12000)
      }
    }
  }
  profile.selfEvaluation = profile.selfEvaluation.slice(0, 12000)
  return profileSchema.parse(profile)
}
