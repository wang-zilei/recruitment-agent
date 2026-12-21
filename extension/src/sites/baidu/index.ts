/** 百度招聘简历页：brick + antd 混合控件按记录采集，写入后逐字段回读；不执行保存、取消、条款勾选与任何上传。 */
import type { FieldSnapshot, FillAction, FillPlan, PageSnapshot, Profile, RepeatableKey } from '@recruitment/contracts'
import { matchRankingBucket, normalizeOptionText, projectCalendarDate, resolveProfileFact, sameConfirmedLines, sameRankingBucket } from '@recruitment/profile'
import { nativeWrite, ownerWindow, visible, type ScanRoot } from '../../dom'
import type { SiteAdapter } from '../site-adapter'

const parser = 'baidu-brick-v1'
const occupied = 'baidu:existing_value'
const occupiedRecord = 'baidu:existing_record'
const addPrefix = 'baidu:add'
const gatePrefix = 'baidu:gate'

type ControlKind = 'text' | 'textarea' | 'brick_select' | 'ant_select' | 'autocomplete' | 'radio' | 'checkbox' | 'month_range' | 'month' | 'date' | 'award_name' | 'file' | 'derived' | 'consent'
type Transform = 'gender' | 'nationality' | 'academic' | 'scoreRank' | 'idType' | 'targetCity' | 'targetPositionType' | 'industry' | 'workAddr' | 'phone' | 'awardType' | 'graduateDate' | 'gpa' | 'gpaType'
type ItemSpec = {
  key: string
  label: string
  kind: ControlKind
  /** 控件 name 属性（记录字段会自动追加记录序号）。 */
  name?: string
  path?: string
  field?: string
  transform?: Transform
  sensitive?: boolean
  maxLength?: number
  manualReason?: string
}
type SectionSpec = {
  key: string
  title: string
  rootSelector: string
  mode: 'single' | 'records'
  canonicalGroup?: RepeatableKey
  addLabel?: string
  gateLabel?: string
  items: ItemSpec[]
}
type Unit = {
  field: FieldSnapshot
  section: SectionSpec
  spec: ItemSpec
  item: HTMLElement
  element: HTMLElement
  recordIndex: number
}
type RowEntry = { row: Record<string, unknown>; collection: string }

const sections: SectionSpec[] = [
  {
    key: 'base', title: '基础信息', rootSelector: '#resume-base-info', mode: 'single', items: [
      { key: 'name', label: '姓名', kind: 'text', name: 'name', path: 'basic.fullName', sensitive: true, maxLength: 100 },
      { key: 'sex', label: '性别', kind: 'radio', path: 'basic.gender', transform: 'gender', sensitive: true },
      { key: 'country', label: '国籍/地区', kind: 'brick_select', path: 'basic.nationality', transform: 'nationality', sensitive: true },
      { key: 'mobile', label: '移动电话', kind: 'text', name: 'mobile', path: 'basic.phone', transform: 'phone', sensitive: true, maxLength: 100 },
      { key: 'email', label: '电子邮箱', kind: 'text', name: 'email', path: 'basic.email', sensitive: true, maxLength: 100 },
      { key: 'targetCity', label: '目标工作城市', kind: 'brick_select', path: 'basic.targetLocations', transform: 'targetCity' },
      { key: 'targetPositionType', label: '目标职位类别', kind: 'brick_select', path: 'basic.targetPosition', transform: 'targetPositionType' },
      { key: 'interviewOnlineType', label: '可面试方式', kind: 'brick_select', manualReason: 'no_profile_source' },
      { key: 'graduateDate', label: '预计毕业时间', kind: 'month', path: 'derived.highestGraduation', transform: 'graduateDate' },
      { key: 'photo', label: '个人照片', kind: 'file', manualReason: 'file_metadata_local_only' },
    ],
  },
  {
    key: 'apply', title: '应聘信息', rootSelector: '#resume-apply-info', mode: 'single', items: [
      { key: 'cardType', label: '证件号码', kind: 'brick_select', path: 'basic.idType', transform: 'idType', sensitive: true },
      { key: 'cardNum', label: '证件号码', kind: 'text', name: 'cardNum', path: 'basic.idNumber', sensitive: true, maxLength: 100 },
      { key: 'studentSource', label: '招聘信息来源', kind: 'brick_select', manualReason: 'no_profile_source' },
      { key: 'interviewOfflineAddr', label: '可线下面试城市', kind: 'brick_select', manualReason: 'no_profile_source' },
      { key: 'acceptAdjustFlag', label: '是否接受调剂', kind: 'brick_select', manualReason: 'no_profile_source' },
      { key: 'canJoinDate', label: '可以实习入职时间', kind: 'date', manualReason: 'no_profile_source' },
      { key: 'internshipTime', label: '可以实习的时长', kind: 'brick_select', manualReason: 'no_profile_source' },
    ],
  },
  {
    key: 'edu', title: '教育经历', rootSelector: '#resume-edu-info', mode: 'records', canonicalGroup: 'education', addLabel: '添加教育经历', items: [
      { key: 'school', label: '学校', kind: 'ant_select', name: 'school', field: 'school' },
      { key: 'edudate', label: '起止时间', kind: 'month_range', field: 'start' },
      { key: 'academic', label: '学历', kind: 'brick_select', field: 'level', transform: 'academic' },
      { key: 'major', label: '专业', kind: 'autocomplete', field: 'major', maxLength: 100 },
      { key: 'gpaType', label: 'GPA类型', kind: 'brick_select', field: 'gpa', transform: 'gpaType' },
      { key: 'gpa', label: 'GPA成绩', kind: 'text', name: 'gpa', field: 'gpa', transform: 'gpa' },
      { key: 'scoreRank', label: '成绩排名', kind: 'brick_select', field: 'classRanking', transform: 'scoreRank' },
    ],
  },
  {
    key: 'academic', title: '学术成果', rootSelector: '#resume-academic-info', mode: 'records', canonicalGroup: 'papers', addLabel: '添加学术成果', gateLabel: '无学术成果', items: [
      { key: 'journalName', label: '会议/期刊名称', kind: 'autocomplete', field: 'venue', maxLength: 500 },
      { key: 'journalLevel', label: '会议/期刊档位', kind: 'derived', manualReason: 'derived_field' },
      { key: 'articleTitle', label: '论文名称', kind: 'text', name: 'articleTitle', field: 'title', maxLength: 500 },
      { key: 'authorOrder', label: '作者排序', kind: 'brick_select', field: 'authorOrder' },
      { key: 'articleUrl', label: '论文链接', kind: 'text', name: 'articleUrl', maxLength: 100 },
      { key: 'articleUpload', label: '上传论文', kind: 'file', manualReason: 'file_metadata_local_only' },
    ],
  },
  {
    key: 'work', title: '工作经历', rootSelector: '#resume-work-info', mode: 'records', canonicalGroup: 'work', addLabel: '添加工作经历', gateLabel: '无工作经历', items: [
      { key: 'companyName', label: '企业名称', kind: 'text', name: 'companyName', field: 'organization', maxLength: 100 },
      { key: 'industryType', label: '行业类别', kind: 'brick_select', field: 'industry', transform: 'industry' },
      { key: 'workdate', label: '起止时间', kind: 'month_range', field: 'start' },
      { key: 'department', label: '所在部门', kind: 'text', name: 'department', field: 'department', maxLength: 100 },
      { key: 'positionName', label: '职位名称', kind: 'text', name: 'positionName', field: 'role', maxLength: 100 },
      { key: 'postPay', label: '职位年薪', kind: 'brick_select', manualReason: 'no_profile_source' },
      { key: 'workIn', label: '工作地点', kind: 'brick_select', field: 'location', transform: 'workAddr' },
      { key: 'workDesc', label: '工作描述', kind: 'textarea', name: 'workDesc', field: 'description', maxLength: 2000 },
    ],
  },
  {
    key: 'project', title: '项目经验', rootSelector: '#resume-project-info', mode: 'records', canonicalGroup: 'projects', addLabel: '添加项目经验', items: [
      { key: 'subjectName', label: '项目名称', kind: 'text', name: 'subjectName', field: 'name', maxLength: 100 },
      { key: 'position', label: '项目职务', kind: 'text', name: 'position', field: 'role', maxLength: 100 },
      { key: 'subjectDate', label: '起止时间', kind: 'month_range', field: 'start' },
      { key: 'subjectDesc', label: '项目描述', kind: 'textarea', name: 'subjectDesc', field: 'description', maxLength: 2000 },
      { key: 'positionDesc', label: '项目职责', kind: 'textarea', name: 'positionDesc', field: 'responsibilities', maxLength: 2000 },
    ],
  },
  {
    key: 'award', title: '获奖信息', rootSelector: '#resume-award-info', mode: 'records', canonicalGroup: 'awards', addLabel: '添加获奖信息', gateLabel: '无获奖信息', items: [
      { key: 'awardType', label: '获奖类型', kind: 'brick_select', field: 'type', transform: 'awardType' },
      { key: 'awardName', label: '奖项名称', kind: 'award_name', field: 'name' },
      { key: 'awardInfo', label: '奖项说明', kind: 'text', name: 'awardInfo', field: 'description', maxLength: 100 },
    ],
  },
  {
    key: 'portfolio', title: '作品集', rootSelector: '#resume-portfolio-info', mode: 'single', items: [
      { key: 'portfolioDesc', label: '作品描述', kind: 'text', name: 'portfolioDesc', field: 'name', maxLength: 100 },
      { key: 'portfolioAddress', label: '作品链接', kind: 'text', name: 'portfolioAddress', field: 'url', maxLength: 500 },
      { key: 'portfolioUpload', label: '作品集附件', kind: 'file', manualReason: 'file_metadata_local_only' },
    ],
  },
]

const sectionByKey = new Map(sections.map(section => [section.key, section]))

/** 创建页挂载时写入的默认值；它们不是用户数据，允许按已确认简历覆盖。 */
const createDefaults: Record<string, string> = { sex: '男', country: '中国', cardType: '身份证' }

const aliases: Record<string, Record<string, string>> = {
  gender: { 男: '男', 男性: '男', 女: '女', 女性: '女', 保密: '保密', 其他: '保密', 不愿透露: '保密' },
  nationality: { 中国: '中国', 中国大陆: '中国', 中华人民共和国: '中国', 中国内地: '中国', 中国香港: '中国香港', 中国澳门: '中国澳门', 中国台湾: '中国台湾' },
  academic: {
    博士: '博士研究生', 博士研究生: '博士研究生', 硕士: '硕士研究生', 硕士研究生: '硕士研究生', 研究生: '硕士研究生', MBA: 'MBA',
    本科: '本科', 大学本科: '本科', 学士: '本科', 大专: '大专', 专科: '大专', 中专: '中技（中专/技校/职高）', 技校: '中技（中专/技校/职高）', 职高: '中技（中专/技校/职高）',
    高中: '高中', 初中: '初中', 小学: '小学',
  },
  scoreRank: { 前5: '前5%', '前5%': '前5%', 前10: '前10%', '前10%': '前10%', 前20: '前20%', '前20%': '前20%', 其他: '其他' },
  idType: { 居民身份证: '身份证', 中国居民身份证: '身份证', 身份证: '身份证', 护照: '护照', 港澳居民来往内地通行证: '港澳居民来往内地通行证', 台湾居民来往大陆通行证: '台湾居民来往大陆通行证', 军人证: '军人证', 其它: '其它', 其他: '其它' },
  targetPositionType: { 产品: '产品', 产品经理: '产品', 技术: '技术', 研发: '技术', 算法: '技术', 后端: '技术', 前端: '技术', 测试: '技术', 政企: '政企', 销售: '销售', 商务: '销售', 综合: '综合' },
  industry: {
    互联网: '互联网/电子商务', 电子商务: '互联网/电子商务', 软件: '计算机软件', 计算机软件: '计算机软件', 硬件: '计算机硬件及网络设备',
    通信: '通信/电信/网络设备', 电信: '通信/电信/网络设备', 电子: '电子/微电子', 半导体: '电子/微电子', 游戏: '网络游戏', 网络游戏: '网络游戏',
    金融: '基金/证券/期货/投资', 证券: '基金/证券/期货/投资', 基金: '基金/证券/期货/投资', 银行: '银行', 保险: '保险',
    教育: '教育/培训/科研/院校', 培训: '教育/培训/科研/院校', 科研: '学术/科研', 咨询: '专业服务（法律/咨询/财会/翻译/中介等）', 法律: '法律',
    制造: '机械制造/机电/重工', 机械: '机械制造/机电/重工', 汽车: '汽车/摩托车（制造/维护/配件/销售/服务）', 医药: '制药/生物工程', 医疗: '医疗/护理/卫生',
    广告: '广告', 媒体: '文字媒体/出版', 物流: '物流/运输', 零售: '批发/零售', 贸易: '贸易/进出口', 能源: '新能源', 电力: '电力/水利',
    建筑: '建筑业/建材/工程', 房地产: '房地产开发', 政府: '政府/公共事业', 其他: '其他',
  },
}

/** 目标工作城市只有 7 个候选，去掉行政区后缀后必须精确命中。 */
const targetCities = ['北京', '上海', '深圳', '广州', '成都', '阳泉', '大连']

/** 工作地点是省级字典，取自 lookup/wk/list?lookupKey=workAddr。 */
const workAddresses = ['北京市', '天津市', '河北省', '山西省', '内蒙古', '辽宁省', '吉林省', '黑龙江省', '上海市', '江苏省', '浙江省', '安徽省', '福建省', '江西省', '山东省', '河南省', '湖北省', '湖南省', '广东省', '广西', '海南省', '重庆市', '四川省', '贵州省', '云南省', '西藏', '陕西省', '甘肃省', '青海省', '宁夏', '新疆', '台湾省', '香港', '澳门', '其他', '海外']

/** 获奖名称候选取自 lookup/wk/list?lookupKey=awardNameMapping 的 childList。 */
const awardChildren: Record<string, string[]> = {
  奖学金: ['国家奖学金', '国家励志奖学金', '校级一等奖学金', '其他'],
  竞赛获奖: ['“互联网+”大学生创新创业大赛', '“挑战杯”全国大学生课外学术科技作品竞赛', '“挑战杯”中国大学生创业计划大赛', '全国大学生数学建模竞赛', '美国大学生数学建模竞赛', '国际大学生程序设计竞赛（ICPC）', '中国大学生程序设计竞赛（CCPC）', '全国大学生机器人大赛-RoboTac', '全国大学生机器人大赛-RoboCon', '全国大学生机器人大赛-RoboMaster', '机器人世界杯（RoboCup）', '全国大学生信息安全竞赛', 'Kaggle', 'KDD cup', '全国大学生电子设计竞赛', '蓝桥杯全国软件和信息技术专业人才大赛', '大学生计算机系统与程序设计竞赛（CCSP）', 'Code Forces', 'TopCoder', 'Code Jam', 'Hacker Cup', '其他'],
  荣誉称号: ['省级优秀毕业生', '市级优秀毕业生', '其他'],
  其他: [],
}

const clean = (value: unknown) => String(value ?? '').replace(/\s+/g, ' ').trim()
const same = (left: unknown, right: unknown) => normalizeOptionText(clean(left)) === normalizeOptionText(clean(right))
const documentOf = (root: ScanRoot): Document => root.nodeType === 9 ? root as Document : root.ownerDocument!
const scopeOf = (root: ScanRoot): Document | HTMLElement => root.nodeType === 9 ? root as Document : root as HTMLElement

function isBaiduResumeUrl(value: string): boolean {
  try {
    const url = new URL(value)
    return url.hostname === 'talent.baidu.com' && /^\/jobs\/resume\/(create|edit)\/?$/.test(url.pathname)
  } catch { return false }
}

function isCreatePage(document: Document): boolean {
  try { return /\/create\/?$/.test(new URL(document.URL).pathname) } catch { return false }
}

function sectionRoot(root: ScanRoot, section: SectionSpec): HTMLElement | undefined {
  return scopeOf(root).querySelector<HTMLElement>(section.rootSelector) || undefined
}

/** 记录容器是 section 的直接子节点，且必须带记录标题。 */
function recordNodes(root: ScanRoot, section: SectionSpec): HTMLElement[] {
  const container = sectionRoot(root, section)
  if (!container) return []
  if (section.mode === 'single') return [container]
  return Array.from(container.children).filter((child): child is HTMLElement => child instanceof HTMLElement && !!child.querySelector('.form-title__3jtv-') && visible(child))
}

function fieldNodes(record: HTMLElement): HTMLElement[] {
  return Array.from(record.querySelectorAll<HTMLElement>('.brick-field')).filter(visible)
}

/** 标签必须跳过必填标记与提示节点，否则「电子邮箱」会带上建议文案。 */
function fieldLabel(field: HTMLElement): string {
  const label = field.querySelector('.brick-field-label')
  if (!label) return ''
  for (const child of Array.from(label.children)) {
    if (!(child instanceof HTMLElement)) continue
    if (child.classList.contains('brick-field-label-required-mark')) continue
    if (/tip|hint/i.test(child.className)) continue
    const text = clean(child.textContent)
    if (text) return text
  }
  return clean(label.textContent)
}

function fieldFor(record: HTMLElement, spec: ItemSpec, recordIndex: number): HTMLElement | undefined {
  const fields = fieldNodes(record)
  if (spec.name) {
    const named = fields.find(field => !!field.querySelector(`[name="${spec.name}${recordIndex}"],[name="${spec.name}"]`))
    if (named) return named
  }
  if (spec.kind === 'file') {
    const file = record.querySelector('input[type="file"]')
    const owner = file?.closest<HTMLElement>('.brick-field')
    if (owner) return owner
  }
  return fields.find(field => same(fieldLabel(field), spec.label))
}

function controlFor(field: HTMLElement, spec: ItemSpec): HTMLElement | undefined {
  if (spec.name && (spec.kind === 'text' || spec.kind === 'textarea')) {
    const named = field.querySelector<HTMLElement>(`[name="${spec.name}"]`)
    if (named) return named
  }
  switch (spec.kind) {
    case 'text': return field.querySelector<HTMLElement>('input:not([type="file"]):not([type="checkbox"]):not([type="radio"]):not([type="search"])') || undefined
    case 'textarea': return field.querySelector<HTMLElement>('textarea') || undefined
    case 'brick_select': return field.querySelector<HTMLElement>('.brick-select') || undefined
    case 'ant_select': return field.querySelector<HTMLElement>('.ant-select:not(.ant-select-auto-complete)') || undefined
    case 'autocomplete': return field.querySelector<HTMLElement>('.ant-select-auto-complete') || field.querySelector<HTMLElement>('.auto-complete__G0Iwi .ant-select') || undefined
    case 'radio': return field.querySelector<HTMLElement>('.brick-radio-group') || undefined
    case 'checkbox': return field.querySelector<HTMLElement>('label.brick-checkbox') || undefined
    case 'month_range': return field.querySelector<HTMLElement>('.range-picker__Kn7FU') || undefined
    case 'month':
    case 'date': return field.querySelector<HTMLElement>('.brick-date-picker') || undefined
    case 'award_name': return field.querySelector<HTMLElement>('.brick-select') || field.querySelector<HTMLElement>('input:not([type="search"])') || undefined
    case 'file': return field.querySelector<HTMLElement>('input[type="file"]') || undefined
    case 'derived': return field.querySelector<HTMLElement>('.journalLevel__JLkmP') || field
    case 'consent': return field.querySelector<HTMLElement>('label.brick-checkbox') || undefined
  }
}

function awardNameIsSelect(element: HTMLElement): boolean {
  return !!element.querySelector('.brick-select') || element.classList.contains('brick-select')
}

function selectedText(element: HTMLElement): string {
  const selected = element.querySelector<HTMLElement>('.brick-select-selection-selected, .ant-select-selection-item')
  return clean(selected?.getAttribute('label') || selected?.getAttribute('title') || selected?.textContent)
}

function monthInputs(element: HTMLElement): HTMLInputElement[] {
  return Array.from(element.querySelectorAll<HTMLInputElement>('.brick-date-picker input'))
}

function currentValue(element: HTMLElement, spec: ItemSpec): string {
  switch (spec.kind) {
    case 'text': return clean((element as HTMLInputElement).value)
    case 'textarea': return clean((element as HTMLTextAreaElement).value)
    case 'brick_select':
    case 'ant_select': return selectedText(element)
    case 'autocomplete': return clean(element.querySelector<HTMLInputElement>('input')?.value)
    case 'award_name': return awardNameIsSelect(element) ? selectedText(element) : clean((element as HTMLInputElement).value)
    case 'radio': {
      const checked = element.querySelector<HTMLElement>('label.brick-radio-checked .brick-radio-label')
      return clean(checked?.getAttribute('label') || checked?.getAttribute('title') || checked?.textContent)
    }
    case 'checkbox':
    case 'consent': return element.querySelector<HTMLInputElement>('input[type="checkbox"]')?.checked ? 'true' : 'false'
    case 'month_range': {
      const inputs = monthInputs(element)
      const start = clean(inputs[0]?.value)
      const end = clean(inputs[1]?.value)
      return start || end ? `${start}~${end}` : ''
    }
    case 'month':
    case 'date': return clean((element as HTMLInputElement).value || element.querySelector<HTMLInputElement>('input')?.value)
    case 'derived': return clean(element.textContent)
    case 'file': return (element as HTMLInputElement).files?.length ? 'file' : ''
  }
}

function controlDisabled(element: HTMLElement, spec?: ItemSpec): boolean {
  if (element.hasAttribute('disabled') || element.ariaDisabled === 'true' || /disabled/.test(String(element.className))) return true
  if (spec && ['text', 'textarea', 'autocomplete', 'award_name'].includes(spec.kind) && !(spec.kind === 'award_name' && awardNameIsSelect(element))) {
    const input = element.querySelector<HTMLInputElement>('input') || element as HTMLInputElement
    if (input.readOnly || input.ariaReadOnly === 'true') return true
  }
  const inputs = Array.from(element.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input,textarea,select'))
  return inputs.length > 0 && inputs.every(input => input.disabled)
}

function evidence(label: string, signals: string[]): NonNullable<FieldSnapshot['evidence']> {
  return { labelSource: 'adapter', labelCandidates: [{ source: 'adapter', text: label }], controlSignals: signals.slice(0, 16), confidence: 1 }
}

function controlTypeOf(spec: ItemSpec, element: HTMLElement): FieldSnapshot['controlType'] {
  switch (spec.kind) {
    case 'text': return 'text'
    case 'textarea': return 'textarea'
    case 'brick_select': return 'select'
    case 'ant_select': return 'search_select'
    case 'autocomplete': return 'text'
    case 'award_name': return awardNameIsSelect(element) ? 'select' : 'text'
    case 'radio': return 'radio'
    case 'checkbox': return 'checkbox'
    case 'month_range': return 'date_range'
    case 'month': return 'month'
    case 'date': return 'date'
    case 'file': return 'file'
    case 'derived': return 'readonly'
    case 'consent': return 'consent'
  }
}

function addControl(root: ScanRoot, section: SectionSpec): HTMLElement | undefined {
  const container = sectionRoot(root, section)
  if (!container) return undefined
  const text = section.addLabel || '添加'
  return Array.from(container.querySelectorAll<HTMLElement>('.add-one__afqKP')).find(node => visible(node) && clean(node.textContent).includes(text))
}

function gateControl(root: ScanRoot, section: SectionSpec): HTMLElement | undefined {
  const container = sectionRoot(root, section)
  if (!container || !section.gateLabel) return undefined
  return Array.from(container.querySelectorAll<HTMLElement>('label.brick-checkbox')).find(node => visible(node) && same(node.querySelector('.brick-checkbox-label')?.getAttribute('title') || node.textContent, section.gateLabel!))
}

/** 占用仅用于采集与记录门控，不作为覆盖限制。 */
function occupiedValue(spec: ItemSpec, value: string, create: boolean): boolean {
  if (!value) return false
  if ((spec.kind === 'checkbox' || spec.kind === 'consent') && value === 'false') return false
  if (!create) return true
  const fallback = createDefaults[spec.key]
  return !(fallback && same(value, fallback))
}

function scan(root: ScanRoot): { units: Unit[]; fields: FieldSnapshot[]; groups: PageSnapshot['repeatableGroups']; sections: PageSnapshot['sections'] } {
  const units: Unit[] = []
  const fields: FieldSnapshot[] = []
  const groups: PageSnapshot['repeatableGroups'] = []
  const outputSections: PageSnapshot['sections'] = []
  const document = documentOf(root)
  const create = isCreatePage(document)
  for (const section of sections) {
    const container = sectionRoot(root, section)
    if (!container || !visible(container)) continue
    outputSections.push({ sectionId: section.key, label: section.title, canonicalGroup: section.canonicalGroup || null })
    const gate = gateControl(root, section)
    if (gate) {
      const label = section.gateLabel!
      const checked = !!gate.querySelector<HTMLInputElement>('input[type="checkbox"]')?.checked
      const field: FieldSnapshot = {
        fieldId: `${gatePrefix}:${section.key}`, sectionId: section.key, recordIndex: 0, label, controlType: 'checkbox',
        placeholder: '', name: label, ariaLabel: '', required: false, currentValue: '', occupied: checked, options: [], editable: !controlDisabled(gate),
        framePath: [], sensitive: false, semanticRole: 'record_gate', evidence: evidence(label, ['baidu:record_gate']),
      }
      units.push({ field, section, spec: { key: 'gate', label, kind: 'checkbox' }, item: gate, element: gate, recordIndex: 0 })
      fields.push(field)
    }
    const records = recordNodes(root, section)
    if (section.canonicalGroup) {
      const add = addControl(root, section)
      groups.push({ groupId: `baidu:${section.key}`, sectionId: section.key, label: section.title, canonicalGroup: section.canonicalGroup, recordCount: records.length, addButtonId: add ? `${addPrefix}:${section.key}` : null })
    }
    for (const [recordIndex, record] of records.entries()) {
      const candidates = section.items.flatMap(spec => {
        const field = fieldFor(record, spec, recordIndex)
        const element = field ? controlFor(field, spec) : undefined
        return field && element ? [{ spec, element, item: field }] : []
      })
      const anyOccupied = section.mode !== 'single' && candidates.some(candidate => occupiedValue(candidate.spec, currentValue(candidate.element, candidate.spec), create))
      for (const candidate of candidates) {
        const { spec, element, item } = candidate
        const value = currentValue(element, spec)
        const occupiedField = occupiedValue(spec, value, create)
        const signals = [occupiedRecord, occupied].filter((_, index) => index === 0 ? anyOccupied : occupiedField)
        const field: FieldSnapshot = {
          fieldId: `baidu:${section.key}:${recordIndex}:${spec.key}`, sectionId: section.key, recordIndex, label: spec.label,
          controlType: controlTypeOf(spec, element), placeholder: element.getAttribute('placeholder') || '', name: spec.name || spec.key,
          ariaLabel: element.getAttribute('aria-label') || '', required: !!item.querySelector('.brick-field-label-required-mark'),
          currentValue: '', occupied: occupiedField, options: [], editable: !['file', 'derived', 'consent'].includes(spec.kind) && !controlDisabled(element, spec),
          framePath: [], sensitive: !!spec.sensitive, evidence: evidence(spec.label, signals),
        }
        units.push({ field, section, spec, item, element, recordIndex })
        fields.push(field)
      }
    }
    if (section.canonicalGroup) {
      const add = addControl(root, section)
      if (add) {
        const label = clean(add.textContent) || section.addLabel || '添加记录'
        fields.push({
          fieldId: `${addPrefix}:${section.key}`, sectionId: section.key, recordIndex: records.length, label,
          name: section.canonicalGroup, controlType: 'text', placeholder: '', ariaLabel: '', required: false, currentValue: '', occupied: false,
          options: [], editable: true, framePath: [], sensitive: false, semanticRole: 'add_record', evidence: evidence(label, ['baidu:add_record']),
        })
      }
    }
  }
  return { units, fields, groups, sections: outputSections }
}

function capture(root: ScanRoot): PageSnapshot {
  const result = scan(root)
  const document = documentOf(root)
  return {
    snapshotVersion: 1, capturedAt: new Date().toISOString(),
    page: { platform: 'baidu', url: document.URL, hostname: new URL(document.URL).hostname, title: document.title },
    sections: result.sections, fields: result.fields, repeatableGroups: result.groups, iframes: [],
  }
}

function combinedWork(profile: Profile): RowEntry[] {
  return [
    ...profile.work.map(row => ({ row: row as unknown as Record<string, unknown>, collection: 'work' })),
    ...profile.internships.map(row => ({ row: row as unknown as Record<string, unknown>, collection: 'internships' })),
  ].sort((left, right) => clean(right.row.start).localeCompare(clean(left.row.start)))
}

function rowsFor(profile: Profile, section: SectionSpec): RowEntry[] {
  if (section.key === 'edu') return profile.education.map(row => ({ row: row as unknown as Record<string, unknown>, collection: 'education' }))
  if (section.key === 'work') return combinedWork(profile)
  if (section.key === 'project') return profile.projects.map(row => ({ row: row as unknown as Record<string, unknown>, collection: 'projects' }))
  if (section.key === 'award') return profile.awards.map(row => ({ row: row as unknown as Record<string, unknown>, collection: 'awards' }))
  if (section.key === 'portfolio') return profile.portfolio.map(row => ({ row: row as unknown as Record<string, unknown>, collection: 'portfolio' }))
  return []
}

/** 学术成果必须上传论文，自动化禁止上传，因此永不增栏。 */
function targetCount(profile: Profile, section: SectionSpec): number {
  if (section.key === 'academic') return 0
  if (!section.canonicalGroup) return 0
  return Math.min(rowsFor(profile, section).length, 5)
}

function mapAlias(kind: string, value: string): string | undefined {
  if (!value) return undefined
  const table = aliases[kind]
  if (!table) return undefined
  return table[value] || table[value.replace(/\s+/g, '')] || (Object.values(table).find(target => same(target, value)) as string | undefined)
}

function basicFact(profile: Profile, path: string): string {
  const fact = resolveProfileFact(profile, path)
  return fact ? clean(fact.value) : ''
}

function targetCity(value: string): string | undefined {
  if (!value) return undefined
  const first = clean(value).split(/[、,，/|\s]/).filter(Boolean)[0] || ''
  const stripped = first.replace(/(?:市|省|自治区|特别行政区)$/, '')
  return targetCities.find(city => same(city, first) || same(city, stripped))
}

function workAddress(value: unknown): string | undefined {
  if (typeof value === 'string') {
    const text = clean(value)
    if (!text) return undefined
    const parts = [text, text.replace(/(?:省|市|自治区|特别行政区)$/, ''), text.split(/[、,，/\s]/)[0] || ''].filter(Boolean)
    for (const candidate of parts) {
      const hit = workAddresses.find(item => same(item, candidate))
      if (hit) return hit
    }
    return /海外|国外|境外/.test(text) ? '海外' : undefined
  }
  const region = value as { province?: string; city?: string; district?: string } | undefined
  const province = clean(region?.province)
  const city = clean(region?.city)
  const candidates = [province, city, province.replace(/(?:省|市|自治区|特别行政区)$/, ''), city.replace(/(?:市|省)$/, '')].filter(Boolean)
  for (const candidate of candidates) {
    const hit = workAddresses.find(item => same(item, candidate))
    if (hit) return hit
  }
  if (/海外|国外|境外/.test(`${province}${city}`)) return '海外'
  return undefined
}

function awardType(value: string): string {
  if (/奖学金|scholarship/i.test(value)) return '奖学金'
  if (/竞赛|比赛|大赛|挑战杯|建模|程序设计|contest|competition|challenge|cup/i.test(value)) return '竞赛获奖'
  if (/荣誉|称号|优秀|先进|模范|标兵|三好/.test(value)) return '荣誉称号'
  return '其他'
}

/**
 * 获奖类型与名称一起解析：名称命中某个类型的候选时以该类型为准；
 * 否则保留关键词分类并把名称落到该类型下的「其他」；只有无法归类时才用顶层「其他」保留原始名称。
 */
function resolveAward(row: Record<string, unknown>): { type: string; name: string } | undefined {
  const name = clean(row.name)
  if (!name) return undefined
  const classified = awardType(`${clean(row.type)} ${name}`)
  if ((awardChildren[classified] || []).some(child => same(child, name))) return { type: classified, name }
  const owner = Object.keys(awardChildren).find(type => type !== '其他' && (awardChildren[type] || []).some(child => same(child, name)))
  if (owner) return { type: owner, name }
  if (classified !== '其他') return { type: classified, name: '其他' }
  return { type: '其他', name }
}

/** 绩点可能是「4.8」或「3.8/4.0」；只有显式写出满分时才推断分制，不按数值猜。 */
function gpaParts(raw: unknown): { value?: string; scale?: string } {
  const text = clean(raw)
  if (!text) return {}
  const pair = /^(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)$/.exec(text)
  if (pair) {
    const base = Number(pair[2])
    return { value: pair[1], scale: base === 4 ? '4分制' : base === 5 ? '5分制' : '其他' }
  }
  const single = /^(\d+(?:\.\d+)?)$/.exec(text)
  return single ? { value: single[1] } : {}
}

function mappedValue(profile: Profile, section: SectionSpec, spec: ItemSpec, recordIndex: number): { value: string | string[]; source: FillAction['source']; reason?: string } | undefined {
  const rows = rowsFor(profile, section)
  const row = section.mode === 'records' ? rows[recordIndex]?.row : rows[0]?.row
  const source: FillAction['source'] = spec.path
    ? { type: 'profile', path: spec.path, ...(section.mode === 'records' && row?.id ? { recordIds: [String(row.id)] } : {}) }
    : { type: 'profile', path: `${section.canonicalGroup || 'basic'}[].${spec.field || spec.key}`, ...(row?.id ? { recordIds: [String(row.id)] } : {}) }

  if (spec.path) {
    const fact = basicFact(profile, spec.path)
    if (!fact) return undefined
    if (spec.transform === 'gender') { const value = mapAlias('gender', fact); return value ? { value, source } : undefined }
    if (spec.transform === 'nationality') { const value = mapAlias('nationality', fact); return value ? { value, source } : undefined }
    if (spec.transform === 'idType') { const value = mapAlias('idType', fact); return value ? { value, source } : undefined }
    if (spec.transform === 'phone') {
      const digits = fact.replace(/^\+?86[\s-]*/, '').replace(/^0086[\s-]*/, '').replace(/[\s()-]/g, '')
      return /^1[3-9]\d{9}$/.test(digits) ? { value: digits, source } : { value: '', source, reason: 'unsupported_control' }
    }
    if (spec.transform === 'targetCity') { const value = targetCity(fact); return value ? { value, source } : { value: '', source, reason: 'page_option_not_found' } }
    if (spec.transform === 'targetPositionType') { const value = mapAlias('targetPositionType', fact); return value ? { value, source } : { value: '', source, reason: 'no_profile_source' } }
    if (spec.transform === 'graduateDate') {
      const month = projectCalendarDate(fact, 'month')
      return month ? { value: month, source: { type: 'derived', path: spec.path, inputPaths: ['education[].end'] } } : { value: '', source, reason: 'date_precision_insufficient' }
    }
    return { value: fact, source }
  }

  if (!row) return undefined
  if (spec.kind === 'month_range') {
    const start = projectCalendarDate(clean(row.start), 'month')
    const end = projectCalendarDate(clean(row.end), 'month')
    if (!start || !end) return { value: [], source, reason: 'date_range_incomplete' }
    if (start >= end) return { value: [], source, reason: 'invalid_date_range' }
    return { value: [start, end], source }
  }
  if (spec.transform === 'academic') {
    const value = mapAlias('academic', clean(row.level) || clean(row.degree))
    return value ? { value, source } : { value: '', source, reason: 'page_option_not_found' }
  }
  if (spec.transform === 'scoreRank') {
    const raw = clean(row.classRanking) || clean(row.majorRanking) || clean(row.ranking)
    return raw ? { value: raw, source } : undefined
  }
  if (spec.transform === 'industry') {
    const value = mapAlias('industry', clean(row.industry))
    return value ? { value, source } : { value: '', source, reason: 'page_option_not_found' }
  }
  if (spec.transform === 'workAddr') {
    const value = workAddress(row.location)
    return value ? { value, source } : { value: '', source, reason: 'missing_confirmed_fact' }
  }
  if (spec.transform === 'awardType') {
    const award = resolveAward(row)
    return award ? { value: award.type, source } : undefined
  }
  if (spec.key === 'awardName') {
    const award = resolveAward(row)
    return award ? { value: award.name, source } : undefined
  }
  if (spec.transform === 'gpa') {
    const parts = gpaParts(row.gpa)
    return parts.value ? { value: parts.value, source } : { value: '', source, reason: 'gpa_value_not_page_safe' }
  }
  if (spec.transform === 'gpaType') {
    const parts = gpaParts(row.gpa)
    return parts.scale ? { value: parts.scale, source } : { value: '', source, reason: 'gpa_category_required' }
  }
  const value = spec.field ? clean(row[spec.field]) : ''
  return value ? { value, source } : undefined
}

function push(actions: FillAction[], field: FieldSnapshot, type: FillAction['type'], value: string | string[], source: FillAction['source'], expected?: string) {
  actions.push({
    actionId: `${type}:${field.fieldId}`, fieldId: field.fieldId, type, value, source, confidence: 1,
    recordIndex: field.recordIndex, ...(expected ? { expected: { text: expected } } : {}),
  })
}

/** “无经历”会隐藏整组，不能用空简历覆盖已有记录。 */
function hasRecordContent(fields: FieldSnapshot[], sectionId: string): boolean {
  return fields.some(field => field.sectionId === sectionId && !field.semanticRole && field.occupied)
}

function plan(snapshot: PageSnapshot, profile: Profile): FillPlan {
  const actions: FillAction[] = []
  const manualFields: FillPlan['manualFields'] = []
  const manual = (field: FieldSnapshot, reason: string) => manualFields.push({ fieldId: field.fieldId, reason })
  for (const field of snapshot.fields) {
    if (field.semanticRole === 'add_record') continue
    const section = sectionByKey.get(field.sectionId)
    if (!section) { manual(field, 'unsupported_control'); continue }
    if (field.semanticRole === 'record_gate') {
      const wanted = section.key === 'academic' ? !profile.papers.length : !rowsFor(profile, section).length
      if (!wanted || field.occupied || !field.editable || hasRecordContent(snapshot.fields, section.key)) continue
      actions.push({ actionId: `choose_checkbox:${field.fieldId}`, fieldId: field.fieldId, type: 'choose_checkbox', value: 'true', source: { type: 'rule' }, confidence: 1, recordIndex: 0, purpose: 'record_gate', groupId: `baidu:${section.key}` })
      continue
    }
    const spec = section.items.find(item => item.key === field.fieldId.split(':').at(-1))
    if (!spec) { manual(field, 'unsupported_control'); continue }
    if (!field.editable) { manual(field, spec.manualReason || 'unsafe_or_unavailable_control'); continue }
    if (spec.manualReason) { manual(field, spec.manualReason); continue }
    const mapped = mappedValue(profile, section, spec, field.recordIndex)
    if (!mapped) { manual(field, 'missing_confirmed_fact'); continue }
    if (mapped.reason) { manual(field, mapped.reason); continue }
    const text = Array.isArray(mapped.value) ? mapped.value[0] : mapped.value
    if (spec.kind === 'text' || spec.kind === 'textarea' || spec.kind === 'autocomplete') {
      if (spec.maxLength && text.length > spec.maxLength) { manual(field, 'value_too_long'); continue }
      if (spec.kind !== 'textarea' && /[\r\n]/.test(text)) { manual(field, 'unsupported_control'); continue }
      push(actions, field, 'set_text', mapped.value, mapped.source, text)
    } else if (spec.kind === 'month_range') push(actions, field, 'set_date_range', mapped.value, mapped.source)
    else if (spec.kind === 'month' || spec.kind === 'date') push(actions, field, 'set_date', mapped.value, mapped.source, text)
    else if (spec.kind === 'radio') push(actions, field, 'choose_radio', mapped.value, mapped.source, text)
    else if (spec.kind === 'checkbox') push(actions, field, 'choose_checkbox', mapped.value, mapped.source, text)
    else if (spec.kind === 'brick_select' || spec.kind === 'ant_select') push(actions, field, 'select_option', mapped.value, mapped.source, text)
    else if (spec.kind === 'award_name') {
      if (field.controlType === 'select') push(actions, field, 'select_option', mapped.value, mapped.source, text)
      else push(actions, field, 'set_text', mapped.value, mapped.source, text)
    } else manual(field, 'unsupported_control')
  }
  for (const field of snapshot.fields) {
    if (field.semanticRole !== 'add_record') continue
    const section = sectionByKey.get(field.sectionId)
    const group = snapshot.repeatableGroups.find(item => item.addButtonId === field.fieldId)
    if (!section || !group) continue
    const wanted = targetCount(profile, section)
    if (wanted <= group.recordCount) continue
    actions.push({ actionId: `add:${group.groupId}:${group.recordCount}`, fieldId: field.fieldId, type: 'add_record', value: '', source: { type: 'rule' }, confidence: 1, groupId: group.groupId, recordIndex: group.recordCount, waitFor: 'record_count' })
  }
  const recordTasks = snapshot.repeatableGroups.map(group => {
    const section = sectionByKey.get(group.sectionId)!
    return { groupId: group.groupId, canonicalGroup: group.canonicalGroup, targetCount: targetCount(profile, section) }
  })
  return { status: 'values_ready', modelMode: 'rules', actions, manualFields, recordTasks }
}

function resolved(root: ScanRoot, fieldId: string): Unit | undefined {
  return scan(root).units.find(unit => unit.field.fieldId === fieldId)
}

function pointer(element: HTMLElement, init: MouseEventInit = {}) {
  const view = ownerWindow(element)
  for (const type of ['mousedown', 'mouseup', 'click']) element.dispatchEvent(new view.MouseEvent(type, { bubbles: true, cancelable: true, view, button: 0, ...init }))
}

function closePopups(document: Document) {
  const view = ownerWindow(document.body)
  for (const type of ['mousedown', 'mouseup', 'click']) document.body.dispatchEvent(new view.MouseEvent(type, { bubbles: true, cancelable: true, view, button: 0 }))
  document.dispatchEvent(new view.KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }))
  const active = document.activeElement
  if (active instanceof HTMLElement) active.blur()
}

async function pause(node: Node, milliseconds: number, signal: AbortSignal) {
  if (signal.aborted) throw new Error('operation_cancelled')
  await new Promise<void>((resolve, reject) => {
    const view = ownerWindow(node)
    const timer = view.setTimeout(() => { signal.removeEventListener('abort', abort); resolve() }, milliseconds)
    const abort = () => { view.clearTimeout(timer); reject(new Error('operation_cancelled')) }
    signal.addEventListener('abort', abort, { once: true })
  })
}

async function until(node: Node, test: () => boolean, timeout: number, signal: AbortSignal): Promise<boolean> {
  const started = Date.now()
  while (Date.now() - started < timeout) {
    if (signal.aborted) throw new Error('operation_cancelled')
    if (test()) return true
    await pause(node, 60, signal)
  }
  return test()
}

/** 弹层是 body 下的 portal，选择离触发点最近的一个。 */
function nearestPopup(trigger: HTMLElement, selector: string): HTMLElement | undefined {
  const document = documentOf(trigger)
  const rect = trigger.getBoundingClientRect()
  return Array.from(document.querySelectorAll<HTMLElement>(selector))
    .filter(node => visible(node) && !node.className.includes('-leave') && ownerWindow(node).getComputedStyle(node).pointerEvents !== 'none')
    .sort((left, right) => Math.abs(left.getBoundingClientRect().top - rect.bottom) - Math.abs(right.getBoundingClientRect().top - rect.bottom))[0]
}

/** 选项点击先试原生 click，再退回完整指针序列；两种方式在不同控件上各自有效。 */
async function activate(element: HTMLElement, done: () => boolean, signal: AbortSignal) {
  element.click()
  if (await until(element, done, 500, signal)) return
  pointer(element)
  if (await until(element, done, 900, signal)) return
  throw new Error('option_not_applied')
}

function brickOptionText(option: HTMLElement): string {
  const content = option.querySelector<HTMLElement>('.brick-menu-item-content')
  return clean(content?.getAttribute('label') || content?.getAttribute('title') || option.getAttribute('label') || option.getAttribute('title') || content?.textContent || option.textContent)
}

/** 写入后页面会重渲染，所有回读都必须重新解析控件，不能持有旧节点。 */
type Live = () => Unit | undefined

async function chooseBrickSelect(unit: Unit, value: string, signal: AbortSignal, fresh: Live): Promise<{ label: string; mappingTier: FillAction['mappingTier'] }> {
  const select = unit.element
  const trigger = select.querySelector<HTMLElement>('.brick-select-selection') || select
  pointer(trigger)
  if (!await until(select, () => !!nearestPopup(trigger, '.brick-select-options-popper'), 1600, signal)) throw new Error('popup_not_opened')
  const popup = nearestPopup(trigger, '.brick-select-options-popper')!
  const options = Array.from(popup.querySelectorAll<HTMLElement>('li.brick-menu-item')).filter(visible)
  let matches = options.filter(option => same(brickOptionText(option), value))
  let mappingTier: FillAction['mappingTier'] | undefined
  if (matches.length !== 1) {
    const bucket = matchRankingBucket(value, options.map(brickOptionText))
    if (bucket) {
      matches = options.filter(option => normalizeOptionText(brickOptionText(option)) === normalizeOptionText(bucket.value))
      if (matches.length === 1) mappingTier = bucket.tier
    }
  }
  if (matches.length > 1) throw new Error('ambiguous_option')
  if (!matches.length) throw new Error('page_option_not_found')
  const label = brickOptionText(matches[0])
  mappingTier ??= normalizeOptionText(label) === normalizeOptionText(value) ? 'exact' : 'normalized'
  matches[0].scrollIntoView({ block: 'nearest' })
  await activate(matches[0], () => { const now = fresh(); return !!now && (same(selectedText(now.element), label) || sameRankingBucket(value, selectedText(now.element))) }, signal)
  if (!await until(select, () => !nearestPopup(trigger, '.brick-select-options-popper'), 1000, signal)) { closePopups(document); throw new Error('popup_not_closed') }
  return { label, mappingTier }
}

async function chooseAntSelect(unit: Unit, value: string, signal: AbortSignal, fresh: Live): Promise<{ label: string; mappingTier: FillAction['mappingTier'] }> {
  const select = unit.element
  const trigger = select.querySelector<HTMLElement>('.ant-select-selector') || select
  pointer(trigger)
  if (!await until(select, () => !!nearestPopup(trigger, '.ant-select-dropdown:not(.ant-select-dropdown-hidden)'), 1600, signal)) throw new Error('popup_not_opened')
  const search = select.querySelector<HTMLInputElement>('input.ant-select-selection-search-input')
  if (search && !search.disabled && !search.readOnly) {
    nativeWrite(search, value, false, false)
    await pause(select, 320, signal)
  }
  let matches: HTMLElement[] = []
  await until(select, () => {
    const dropdown = nearestPopup(trigger, '.ant-select-dropdown:not(.ant-select-dropdown-hidden)')
    matches = dropdown ? Array.from(dropdown.querySelectorAll<HTMLElement>('.ant-select-item-option')).filter(visible)
      .filter(option => same(option.getAttribute('label') || option.getAttribute('title') || option.textContent, value)) : []
    return matches.length > 0
  }, 1800, signal)
  let mappingTier: FillAction['mappingTier'] | undefined
  if (matches.length > 1) throw new Error('ambiguous_option')
  if (!matches.length) {
    if (search && !search.readOnly && !search.disabled) {
      nativeWrite(search, '', false, false)
      await pause(select, 220, signal)
    }
    const dropdown = nearestPopup(trigger, '.ant-select-dropdown:not(.ant-select-dropdown-hidden)')
    const options = dropdown ? Array.from(dropdown.querySelectorAll<HTMLElement>('.ant-select-item-option')).filter(visible) : []
    const labelOf = (option: HTMLElement) => clean(option.getAttribute('label') || option.getAttribute('title') || option.textContent)
    const exact = options.filter(option => normalizeOptionText(labelOf(option)) === normalizeOptionText(value))
    if (exact.length > 1) throw new Error('ambiguous_option')
    if (exact.length === 1) matches = exact
    else {
      const bucket = matchRankingBucket(value, options.map(labelOf))
      if (bucket) {
        matches = options.filter(option => normalizeOptionText(labelOf(option)) === normalizeOptionText(bucket.value))
        if (matches.length === 1) mappingTier = bucket.tier
      }
    }
  }
  if (matches.length > 1) throw new Error('ambiguous_option')
  if (!matches.length) throw new Error('page_option_not_found')
  const label = clean(matches[0].getAttribute('label') || matches[0].getAttribute('title') || matches[0].textContent)
  mappingTier ??= normalizeOptionText(label) === normalizeOptionText(value) ? 'exact' : 'normalized'
  matches[0].scrollIntoView({ block: 'nearest' })
  await activate(matches[0], () => { const now = fresh(); return !!now && (same(selectedText(now.element), label) || sameRankingBucket(value, selectedText(now.element))) }, signal)
  if (!await until(select, () => !nearestPopup(trigger, '.ant-select-dropdown:not(.ant-select-dropdown-hidden)'), 1000, signal)) { closePopups(document); throw new Error('popup_not_closed') }
  return { label, mappingTier }
}

async function chooseRadio(unit: Unit, value: string, signal: AbortSignal, fresh: Live) {
  const choices = Array.from(unit.element.querySelectorAll<HTMLElement>('label.brick-radio')).filter(node => {
    const label = node.querySelector('.brick-radio-label')
    return same(label?.getAttribute('label') || label?.getAttribute('title') || node.textContent, value)
  })
  if (choices.length !== 1) throw new Error(choices.length ? 'ambiguous_option' : 'page_option_not_found')
  const wrap = choices[0].querySelector<HTMLElement>('.brick-radio-wrap') || choices[0]
  await activate(wrap, () => { const now = fresh(); return !!now && same(currentValue(now.element, now.spec), value) }, signal)
}

async function chooseCheckbox(unit: Unit, value: string, signal: AbortSignal, fresh: Live) {
  const input = unit.element.querySelector<HTMLInputElement>('input[type="checkbox"]')
  if (!input) throw new Error('unsupported_action')
  const wanted = /^(true|是|checked)$/i.test(value)
  if (input.checked === wanted) return
  const wrap = unit.element.querySelector<HTMLElement>('.brick-checkbox-wrap') || unit.element
  await activate(wrap, () => { const now = fresh(); return !!now && !!now.element.querySelector<HTMLInputElement>('input[type="checkbox"]')?.checked === wanted }, signal)
}

/** 面板是 body 下的 portal，必须取离触发输入框最近的一个，避免命中残留面板。 */
function pickerPanel(input: HTMLElement): HTMLElement | undefined {
  const document = documentOf(input)
  const rect = input.getBoundingClientRect()
  return Array.from(document.querySelectorAll<HTMLElement>('.brick-date-picker-panel-wrapper'))
    .filter(node => visible(node) && !node.className.includes('-leave') &&
      ownerWindow(node).getComputedStyle(node).pointerEvents !== 'none')
    .sort((left, right) => Math.abs(left.getBoundingClientRect().top - rect.bottom) - Math.abs(right.getBoundingClientRect().top - rect.bottom))[0]
}

/** 日期面板只在 mousedown/带坐标的指针序列或日历图标上打开，单纯 click 无效。 */
async function openPicker(input: HTMLElement, signal: AbortSignal): Promise<HTMLElement> {
  const view = ownerWindow(input)
  const rect = input.getBoundingClientRect()
  const init: MouseEventInit = { clientX: rect.left + Math.min(8, rect.width / 2), clientY: rect.top + rect.height / 2, detail: 1 }
  closePopups(documentOf(input))
  await until(input, () => !pickerPanel(input), 600, signal)
  input.focus()
  for (const type of ['mousedown', 'mouseup', 'click']) input.dispatchEvent(new view.MouseEvent(type, { bubbles: true, cancelable: true, view, button: 0, ...init }))
  if (await until(input, () => !!pickerPanel(input), 700, signal)) return pickerPanel(input)!
  const icon = input.closest('.brick-input')?.querySelector<HTMLElement>('.brick-calender-icon')
  if (icon) {
    pointer(icon, init)
    if (await until(input, () => !!pickerPanel(input), 900, signal)) return pickerPanel(input)!
  }
  throw new Error('popup_not_opened')
}

/** 年份侧栏在不同构建下可能是绝对年份或相对偏移，优先按文案命中，其次用年份箭头逐步逼近。 */
async function selectPanelYear(input: HTMLElement, year: string, signal: AbortSignal) {
  const document = documentOf(input)
  const titleYear = () => clean(pickerPanel(input)?.querySelector('.brick-date-picker-title')?.textContent).replace(/年$/, '')
  if (titleYear() === year) return
  const aside = Array.from(document.querySelectorAll<HTMLElement>('.brick-aside-item')).find(node => same(node.textContent, year) || node.getAttribute('data-key') === year)
  if (aside) {
    await activate(aside, () => titleYear() === year, signal)
    return
  }
  for (let step = 0; step < 40; step++) {
    const current = Number(titleYear())
    if (!Number.isFinite(current)) break
    if (current === Number(year)) return
    const nav = pickerPanel(input)?.querySelector<HTMLElement>(current > Number(year) ? '.brick-nav-back' : '.brick-nav-forward')
    if (!nav) break
    const before = titleYear()
    await activate(nav, () => titleYear() !== before, signal)
  }
  closePopups(document)
  throw new Error('date_out_of_range')
}

async function chooseMonth(input: HTMLElement, value: string, signal: AbortSignal, read: () => string) {
  const [year, month] = value.split('-')
  const document = documentOf(input)
  // 首选直接键入：真实页面在合成事件下打开的面板会把年份侧栏渲染成相对偏移，无法选年。
  if (await typeDate(input, value, signal, read)) return
  const opened = await openPicker(input, signal)
  if (opened.getAttribute('data-content-type') === 'date') { closePopups(document); throw new Error('unsupported_control') }
  await selectPanelYear(input, year, signal)
  await until(input, () => !!pickerPanel(input)?.querySelector('.item-cell'), 800, signal)
  const panel = pickerPanel(input)
  const cell = panel ? Array.from(panel.querySelectorAll<HTMLElement>('.item-cell')).find(node => clean(node.textContent) === `${Number(month)}月`) : undefined
  const target = cell?.querySelector<HTMLElement>('.brick-content-item')
  if (!target) { closePopups(document); throw new Error('page_option_not_found') }
  await activate(target, () => read() === value, signal)
  if (!await until(input, () => !pickerPanel(input), 1200, signal)) throw new Error('popup_not_closed')
}

function pressEnter(element: HTMLElement) {
  const view = ownerWindow(element)
  for (const type of ['keydown', 'keypress', 'keyup']) {
    const event = new view.KeyboardEvent(type, { key: 'Enter', code: 'Enter', bubbles: true, cancelable: true })
    Object.defineProperty(event, 'which', { value: 13 })
    Object.defineProperty(event, 'keyCode', { value: 13 })
    element.dispatchEvent(event)
  }
}

/** 日期输入框支持直接键入，写入后以重解析的回读为准。 */
async function typeDate(input: HTMLElement, value: string, signal: AbortSignal, read: () => string): Promise<boolean> {
  if (input.matches('input[readonly],input:disabled,textarea[readonly],textarea:disabled')) return false
  const view = ownerWindow(input)
  const setter = Object.getOwnPropertyDescriptor(view.HTMLInputElement.prototype, 'value')?.set
  if (!setter) return false
  input.focus()
  setter.call(input, value)
  input.dispatchEvent(new view.Event('input', { bubbles: true, composed: true }))
  input.dispatchEvent(new view.Event('change', { bubbles: true, composed: true }))
  pressEnter(input)
  const applied = await until(input, () => read() === value, 900, signal)
  if (applied) closePopups(documentOf(input))
  return applied
}

async function chooseMonthRange(unit: Unit, values: string[], signal: AbortSignal, fresh: Live) {
  for (const [index, value] of [values[0], values[1] || values[0]].entries()) {
    const current = index === 0 ? unit : fresh()
    const inputs = current ? monthInputs(current.element) : []
    if (inputs.length < 2) throw new Error('unsupported_control')
    await chooseMonth(inputs[index], value, signal, () => {
      const now = fresh()
      return now ? clean(monthInputs(now.element)[index]?.value) : ''
    })
  }
}

async function addRecord(root: ScanRoot, action: FillAction, signal: AbortSignal) {
  const key = action.fieldId.startsWith(`${addPrefix}:`) ? action.fieldId.slice(addPrefix.length + 1) : ''
  const section = sectionByKey.get(key)
  if (!section) throw new Error('unsupported_action')
  const before = recordNodes(root, section).length
  if (action.recordIndex !== undefined && before !== action.recordIndex) throw new Error('record_count_changed')
  const button = addControl(root, section)
  if (!button) throw new Error('record_add_unavailable')
  button.scrollIntoView({ block: 'center' })
  await activate(button, () => recordNodes(root, section).length > before, signal)
}

async function execute(root: ScanRoot, action: FillAction, signal: AbortSignal): Promise<{ status: 'filled' | 'failed' | 'blocked'; verified: boolean; reason: string }> {
  if (signal.aborted) return { status: 'failed', verified: false, reason: 'operation_cancelled' }
  if (action.type === 'add_record') {
    try {
      await addRecord(root, action, signal)
      return { status: 'filled', verified: true, reason: 'verified' }
    } catch (error) {
      closePopups(documentOf(root))
      return { status: 'failed', verified: false, reason: error instanceof Error ? error.message : 'record_count_unchanged' }
    }
  }
  const unit = resolved(root, action.fieldId)
  if (!unit) return { status: 'failed', verified: false, reason: 'binding_not_found' }
  if (!unit.field.editable || unit.spec.manualReason || (unit.field.semanticRole === 'record_gate' && hasRecordContent(scan(root).fields, unit.section.key))) {
    return { status: 'failed', verified: false, reason: 'unsafe_or_unavailable_control' }
  }
  const document = documentOf(unit.element)
  // 用户已确认简历后，已有可编辑值也属于本轮目标；同值直接回读，避免重采集时重复写入。
  const values = Array.isArray(action.value) ? action.value.map(String) : [String(action.value)]
  if (!values[0]?.trim()) return { status: 'failed', verified: false, reason: 'missing_confirmed_fact' }
  if (verify(root, action) && (unit.spec.transform !== 'scoreRank' || same(currentValue(unit.element, unit.spec), values[0]))) return { status: 'filled', verified: true, reason: 'verified' }
  const fresh: Live = () => resolved(root, action.fieldId)
  const textInput = (current?: Unit) => current?.spec.kind === 'autocomplete' ? current.element.querySelector<HTMLInputElement>('input') : current?.element as HTMLInputElement | HTMLTextAreaElement | undefined
  const original = action.type === 'set_text' ? textInput(unit)?.value : undefined
  let verifiedValue: FillAction['value'] | undefined
  let mappingTier: FillAction['mappingTier'] | undefined
  try {
    closePopups(document)
    await pause(unit.element, 60, signal)
    if (action.type === 'set_text' && (unit.spec.kind === 'text' || unit.spec.kind === 'textarea')) {
      const element = unit.element as HTMLInputElement | HTMLTextAreaElement
      if (element.maxLength > 0 && values[0].length > element.maxLength) throw new Error('value_too_long')
      nativeWrite(element, values[0])
    } else if (action.type === 'set_text' && unit.spec.kind === 'autocomplete') {
      const input = unit.element.querySelector<HTMLInputElement>('input') || unit.element as HTMLInputElement
      nativeWrite(input, values[0])
      closePopups(document)
      await pause(input, 160, signal)
      const readFresh = () => {
        const now = fresh()
        const node = now ? (now.element.querySelector<HTMLInputElement>('input') || now.element as HTMLInputElement) : input
        return node?.value || ''
      }
      const first = readFresh().trim()
      await pause(input, 120, signal)
      const second = readFresh().trim()
      if (!first || first !== values[0].trim() || second !== values[0].trim()) {
        closePopups(document)
        throw new Error('page_option_not_found')
      }
    } else if (action.type === 'set_text' && unit.spec.kind === 'award_name') {
      const input = unit.element.querySelector<HTMLInputElement>('input:not([type="search"])') || unit.element as HTMLInputElement
      nativeWrite(input, values[0])
    } else if (action.type === 'select_option' && unit.spec.kind === 'brick_select') {
      const chosen = await chooseBrickSelect(unit, values[0], signal, fresh)
      verifiedValue = chosen.label
      mappingTier = chosen.mappingTier
    } else if (action.type === 'select_option' && unit.spec.kind === 'ant_select') {
      const chosen = await chooseAntSelect(unit, values[0], signal, fresh)
      verifiedValue = chosen.label
      mappingTier = chosen.mappingTier
    } else if (action.type === 'select_option' && unit.spec.kind === 'award_name') {
      const chosen = await chooseBrickSelect(unit, values[0], signal, fresh)
      verifiedValue = chosen.label
      mappingTier = chosen.mappingTier
    }
    else if (action.type === 'choose_radio') await chooseRadio(unit, values[0], signal, fresh)
    else if (action.type === 'choose_checkbox') await chooseCheckbox(unit, values[0], signal, fresh)
    else if (action.type === 'set_date' && (unit.spec.kind === 'month' || unit.spec.kind === 'date')) {
      const input = unit.element.querySelector<HTMLInputElement>('input') || unit.element as HTMLInputElement
      await chooseMonth(input, values[0], signal, () => { const now = fresh(); return now ? currentValue(now.element, now.spec) : '' })
    } else if (action.type === 'set_date_range' && unit.spec.kind === 'month_range') await chooseMonthRange(unit, values, signal, fresh)
    else throw new Error('unsupported_action')
    await pause(unit.element, 160, signal)
    if (verify(root, verifiedValue !== undefined ? { ...action, value: verifiedValue } : action)) {
      const changedValue = verifiedValue !== undefined && String(verifiedValue) !== String(action.value)
      return { status: 'filled', verified: true, reason: 'verified', ...(mappingTier && mappingTier !== 'exact' ? { mappingTier } : {}), ...(changedValue ? { verifiedValue } : {}) }
    }
    throw new Error('readback_mismatch')
  } catch (error) {
    closePopups(document)
    if (original) {
      const current = fresh()
      const input = textInput(current)
      if (current?.field.editable && input && input.value !== original) nativeWrite(input, original)
      closePopups(document)
      if (textInput(fresh())?.value !== original) return { status: 'blocked', verified: false, reason: 'rollback_unverified' }
    }
    return { status: 'failed', verified: false, reason: error instanceof Error ? error.message : 'write_failed' }
  }
}

function verify(root: ScanRoot, action: FillAction): boolean {
  if (action.type === 'add_record') {
    const key = action.fieldId.startsWith(`${addPrefix}:`) ? action.fieldId.slice(addPrefix.length + 1) : ''
    const section = sectionByKey.get(key)
    return !!section && recordNodes(root, section).length >= (action.recordIndex || 0) + 1
  }
  const unit = resolved(root, action.fieldId)
  if (!unit) return false
  const values = Array.isArray(action.value) ? action.value.map(String) : [String(action.value)]
  if (unit.spec.kind === 'month_range') {
    const inputs = monthInputs(unit.element)
    return clean(inputs[0]?.value) === values[0] && clean(inputs[1]?.value) === (values[1] || values[0])
  }
  if (unit.spec.kind === 'checkbox' || unit.spec.kind === 'consent') {
    const checked = !!unit.element.querySelector<HTMLInputElement>('input[type="checkbox"]')?.checked
    return checked === /^(true|是|checked)$/i.test(values[0])
  }
  const current = currentValue(unit.element, unit.spec)
  if (unit.spec.kind === 'brick_select' || unit.spec.kind === 'ant_select' || unit.spec.kind === 'radio' || (unit.spec.kind === 'award_name' && awardNameIsSelect(unit.element))) {
    return same(current, values[0]) || sameRankingBucket(values[0], current)
  }
  if (unit.spec.kind === 'textarea') return sameConfirmedLines(current, values[0])
  return current === values[0]
}

/** 百度招聘专用适配器；只写简历字段，不触发保存、取消、条款勾选与任何上传。 */
export const baiduSiteAdapter: SiteAdapter = {
  platform: 'baidu',
  parser,
  refreshAfterWrite: true,
  detect: root => {
    const document = documentOf(root)
    const scope = scopeOf(root)
    if (!isBaiduResumeUrl(document.URL)) return false
    if (!['resume-base-info', 'resume-edu-info', 'resume-work-info', 'resume-project-info', 'resume-portfolio-info'].every(id => !!scope.querySelector(`#${id}`))) return false
    if (scope.querySelectorAll('.brick-field').length < 10) return false
    return Array.from(scope.querySelectorAll('.brick-form-actions button')).some(button => clean(button.textContent) === '保存')
  },
  capture,
  plan,
  execute,
  verify,
}
