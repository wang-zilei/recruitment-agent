/** 网易互娱校招简历：Ant Design 3 长表单按记录采集，写入后逐字段回读；不执行暂存或提交。 */
import type { FieldSnapshot, FillAction, FillPlan, PageOption, PageSnapshot, Profile, RepeatableKey } from '@recruitment/contracts'
import { matchRankingBucket, normalizeOptionText, projectCalendarDate, resolveProfileFact, sameConfirmedLines } from '@recruitment/profile'
import { nativeWrite, ownerWindow, visible, type ScanRoot } from '../../dom'
import type { SiteAdapter } from '../site-adapter'

const parser = 'netease-ant3-v1'
const occupied = 'netease:existing_value'
const occupiedRecord = 'netease:existing_record'
const addPrefix = 'netease:add'
/** 采集时为空或由适配器新增/写入过的记录，允许在后续重采集中继续写。 */
const writableRecordsByRoot = new WeakMap<ScanRoot, Set<string>>()
/** 按快照时间保留可写记录键；计划阶段只有快照，没有 root，但必须知道记录是否由本轮创建。 */
const writableCaptures = new Map<string, Set<string>>()

type ControlKind = 'text' | 'textarea' | 'select' | 'search_select' | 'radio' | 'checkbox' | 'date' | 'year' | 'month_range' | 'cascade' | 'file' | 'readonly'
type AliasKey = 'gender' | 'nationality' | 'educationLevel' | 'workType' | 'companyType' | 'contestGrade' | 'language' | 'mastery'
type Transform = 'gender' | 'nationality' | 'educationLevel' | 'classRank' | 'workType' | 'companyType' | 'contestName' | 'contestGrade' | 'contestRemark' | 'language' | 'mastery' | 'schoolLocation' | 'hometown' | 'graduateDate'
type ItemSpec = {
  key: string
  label: string
  kind: ControlKind
  domId?: string
  path?: string
  field?: string
  transform?: Transform
  sensitive?: boolean
  maxLength?: number
  manualReason?: string
}
type SectionMode = 'single' | 'direct' | 'subtitle' | 'id_rows'
type SectionSpec = {
  key: string
  title: string
  rootSelector: string
  mode: SectionMode
  subtitle?: string
  idPrefix?: string
  canonicalGroup?: RepeatableKey
  addLabel?: string
  rowIdPrefix?: string
  items: ItemSpec[]
}
type Unit = {
  field: FieldSnapshot
  section: SectionSpec
  spec: ItemSpec
  item: HTMLElement
  element: HTMLElement
  recordIndex: number
  recordOccupied: boolean
}
type RowEntry = { row: Record<string, unknown>; collection: string; kind?: 'work' | 'internship' }

const sections: SectionSpec[] = [
  {
    key: 'basic', title: '个人信息', rootSelector: '#base', mode: 'single', items: [
      { key: 'name', label: '姓名', kind: 'text', domId: 'name', path: 'basic.fullName', sensitive: true, maxLength: 100 },
      { key: 'nationality', label: '国籍', kind: 'select', domId: 'nationality', path: 'basic.nationality', transform: 'nationality' },
      { key: 'idCard', label: '证件信息', kind: 'readonly', domId: 'idCard', path: 'basic.idNumber', sensitive: true, manualReason: 'unsafe_or_unavailable_control' },
      { key: 'birthDate', label: '出生日期', kind: 'date', domId: 'birthDate', path: 'basic.birthDate', sensitive: true },
      { key: 'gender', label: '性别', kind: 'radio', path: 'basic.gender', transform: 'gender', sensitive: true },
      { key: 'email', label: '邮箱', kind: 'readonly', domId: 'email', path: 'basic.email', sensitive: true, manualReason: 'unsafe_or_unavailable_control' },
      { key: 'mobile', label: '手机号码', kind: 'readonly', domId: 'mobile', path: 'basic.phone', sensitive: true, manualReason: 'unsafe_or_unavailable_control' },
      { key: 'wechat', label: '微信号', kind: 'text', domId: 'wechat', path: 'basic.wechat' },
      { key: 'schoolCity', label: '学校所在地', kind: 'cascade', domId: 'schoolCityCode', transform: 'schoolLocation' },
      { key: 'hometown', label: '家庭所在地', kind: 'cascade', domId: 'hometownCityCode', transform: 'hometown' },
      { key: 'graduateDate', label: '预计毕业时间', kind: 'date', domId: 'graduateDate', transform: 'graduateDate' },
      { key: 'avatar', label: '照片', kind: 'file', domId: 'avatar', manualReason: 'file_metadata_local_only' },
    ],
  },
  {
    key: 'education', title: '教育背景', rootSelector: '#education', mode: 'direct', idPrefix: 'resume_education_form_', canonicalGroup: 'education', addLabel: '添加教育经历', items: [
      { key: 'degree', label: '学历', kind: 'select', domId: 'degree', field: 'level', transform: 'educationLevel' },
      { key: 'fullTime', label: '全日制', kind: 'checkbox', domId: 'degree', field: 'studyMode' },
      { key: 'time', label: '时间', kind: 'month_range', domId: 'time', field: 'start' },
      { key: 'gapSchoolFlag', label: '曾经休学', kind: 'radio', domId: 'gapSchoolFlag', manualReason: 'no_profile_source' },
      { key: 'school', label: '学校', kind: 'search_select', domId: 'schoolId', field: 'school' },
      { key: 'college', label: '所在学院', kind: 'text', domId: 'academyName', field: 'college', maxLength: 100 },
      { key: 'major', label: '专业', kind: 'text', domId: 'majorName', field: 'major', maxLength: 100 },
      { key: 'laboratory', label: '实验室', kind: 'text', domId: 'labName', field: 'laboratory', maxLength: 100 },
      { key: 'tutor', label: '导师', kind: 'text', domId: 'mentorName', field: 'tutorName', maxLength: 50 },
      { key: 'classRank', label: '班级排名', kind: 'select', transform: 'classRank' },
      { key: 'honoraryAward', label: '荣誉奖项', kind: 'textarea', domId: 'honoraryAward', manualReason: 'no_profile_source', maxLength: 1000 },
    ],
  },
  {
    key: 'work', title: '工作/实习经历', rootSelector: '#work', mode: 'direct', idPrefix: 'resume_work_form_', canonicalGroup: 'work', addLabel: '添加工作/实习经历', items: [
      { key: 'time', label: '工作时间', kind: 'month_range', domId: 'time', field: 'start' },
      { key: 'jobType', label: '工作性质', kind: 'select', domId: 'jobType', transform: 'workType' },
      { key: 'company', label: '公司名称', kind: 'search_select', domId: 'companyName', field: 'organization' },
      { key: 'companyType', label: '公司类型', kind: 'select', domId: 'companyType', field: 'industry', transform: 'companyType' },
      { key: 'department', label: '所在部门', kind: 'text', domId: 'departmentName', field: 'department', maxLength: 100 },
      { key: 'position', label: '岗位名称', kind: 'text', domId: 'positionName', field: 'role', maxLength: 100 },
      { key: 'duty', label: '工作职责', kind: 'textarea', domId: 'duty', field: 'description', maxLength: 1000 },
    ],
  },
  {
    key: 'project', title: '项目/活动经历', rootSelector: '#project', mode: 'direct', idPrefix: 'resume_project_form_', canonicalGroup: 'projects', addLabel: '添加项目/活动经历', items: [
      { key: 'time', label: '项目时间', kind: 'month_range', domId: 'time', field: 'start' },
      { key: 'name', label: '项目名称', kind: 'text', domId: 'projectName', field: 'name', maxLength: 100 },
      { key: 'description', label: '项目描述', kind: 'textarea', domId: 'description', field: 'description', maxLength: 1000 },
    ],
  },
  {
    key: 'contest', title: '大赛经历', rootSelector: '#practice', mode: 'subtitle', subtitle: '大赛经历', idPrefix: 'resume_practice_form_', canonicalGroup: 'awards', addLabel: '添加大赛经历', items: [
      { key: 'contest', label: '大赛名称', kind: 'select', domId: 'contest', transform: 'contestName' },
      { key: 'contestGrade', label: '大赛成绩', kind: 'select', transform: 'contestGrade' },
      { key: 'contestTime', label: '获奖时间', kind: 'year', field: 'date' },
      { key: 'contestRemark', label: '奖项说明', kind: 'textarea', transform: 'contestRemark', maxLength: 200 },
    ],
  },
  {
    key: 'cadre', title: '学生干部经历', rootSelector: '#practice', mode: 'subtitle', subtitle: '学生干部经历', idPrefix: 'resume_practice_form_', canonicalGroup: 'campusActivities', addLabel: '添加学生干部经历', items: [
      { key: 'time', label: '就任时间', kind: 'month_range', domId: 'time', field: 'start' },
      { key: 'position', label: '职位名称', kind: 'text', domId: 'positionName', field: 'role', maxLength: 100 },
      { key: 'duty', label: '工作职责', kind: 'textarea', domId: 'duty', field: 'description', maxLength: 1000 },
    ],
  },
  {
    key: 'club', title: '社团经历', rootSelector: '#practice', mode: 'subtitle', subtitle: '社团经历', idPrefix: 'resume_practice_form_', canonicalGroup: 'campusActivities', addLabel: '添加社团经历', items: [
      { key: 'time', label: '起止时间', kind: 'month_range', domId: 'schoolClubTime', field: 'start' },
      { key: 'clubName', label: '社团名称', kind: 'text', domId: 'clubName', field: 'name', maxLength: 100 },
      { key: 'clubPosition', label: '担任职位', kind: 'text', domId: 'clubPosition', field: 'role', maxLength: 100 },
    ],
  },
  {
    key: 'game', title: '游戏经历', rootSelector: '#game', mode: 'direct', idPrefix: 'resume_game_form_', items: [
      { key: 'gameCategory', label: '游戏品类', kind: 'select', domId: 'gameCategory', manualReason: 'no_profile_source' },
      { key: 'gameName', label: '游戏名称', kind: 'text', domId: 'gameName', manualReason: 'no_profile_source', maxLength: 100 },
      { key: 'gameInvolvement', label: '游戏时长', kind: 'select', domId: 'gameInvolvement', manualReason: 'no_profile_source' },
      { key: 'gameDescription', label: '游玩程度', kind: 'textarea', domId: 'gamePalyDesc', manualReason: 'no_profile_source', maxLength: 500 },
    ],
  },
  {
    key: 'language', title: '语言能力', rootSelector: '#major', mode: 'subtitle', subtitle: '语言能力', canonicalGroup: 'languages', addLabel: '添加语言能力', items: [
      { key: 'language', label: '语种', kind: 'select', domId: 'languageId', field: 'name', transform: 'language' },
      { key: 'level', label: '掌握程度', kind: 'select', domId: 'languageLevel', field: 'proficiency', transform: 'mastery' },
    ],
  },
  {
    key: 'itSkill', title: 'IT技能', rootSelector: '#major', mode: 'subtitle', subtitle: 'IT技能', canonicalGroup: 'certificates', addLabel: '添加IT技能', items: [
      { key: 'skillName', label: '技能名称', kind: 'text', domId: 'skillName', field: 'name', maxLength: 100 },
      { key: 'skillLevel', label: '掌握程度', kind: 'select', manualReason: 'no_profile_source' },
    ],
  },
  {
    key: 'otherSkill', title: '其他技能/证书', rootSelector: '#major', mode: 'subtitle', subtitle: '其他技能/证书', canonicalGroup: 'certificates', addLabel: '添加其他技能/证书', items: [
      { key: 'certificate', label: '技能/证书名称', kind: 'text', domId: 'ohterSkillName', field: 'name', maxLength: 100 },
    ],
  },
  {
    key: 'files', title: '附件', rootSelector: '#appendix', mode: 'single', items: [
      { key: 'resumeFile', label: '简历', kind: 'file', domId: 'resumeFileList', manualReason: 'file_metadata_local_only' },
      { key: 'appendixFile', label: '其他附件', kind: 'file', domId: 'appendixList', manualReason: 'file_metadata_local_only' },
    ],
  },
  {
    key: 'portfolio', title: '在线作品', rootSelector: '#appendix', mode: 'id_rows', idPrefix: '', canonicalGroup: 'portfolio', addLabel: '添加在线作品', rowIdPrefix: 'workName', items: [
      { key: 'name', label: '在线作品/博客名称', kind: 'text', domId: 'workName', field: 'name', maxLength: 100 },
      { key: 'url', label: '链接', kind: 'text', domId: 'workUrl', field: 'url', maxLength: 1000 },
    ],
  },
]

const sectionByKey = new Map(sections.map(section => [section.key, section]))

const aliases: Record<AliasKey, Record<string, string>> = {
  gender: { 男: '男', 男性: '男', 女: '女', 女性: '女' },
  nationality: { 中国: '中国', 中华人民共和国: '中国', 中国大陆: '中国', 中国香港: '中国（香港地区居民）', 中国澳门: '中国（澳门地区居民）', 中国台湾: '中国（台湾地区居民）' },
  educationLevel: { 本科: '本科', 大学本科: '本科', 学士: '本科', 硕士: '硕士', 硕士研究生: '硕士', 研究生: '硕士', 博士: '博士', 博士研究生: '博士', MBA: 'MBA', 大专: '大专', 专科: '大专' },
  workType: { 全职: '全职', 兼职: '兼职', 实习: '实习', 创业: '创业' },
  companyType: { 游戏: '游戏行业', 游戏行业: '游戏行业', 互联网: '软件和信息技术（除游戏外其他互联网信息服务、软件开发等）', 软件: '软件和信息技术（除游戏外其他互联网信息服务、软件开发等）', 信息技术: '软件和信息技术（除游戏外其他互联网信息服务、软件开发等）', 咨询: '咨询服务行业（广告公司、战略咨询、行研机构等）', 科研: '科学研究（自然、工程、农业、医学等）', 金融: '金融业', 其他: '其他' },
  contestGrade: { top3: 'top3', TOP3: 'top3', top10: 'top10', TOP10: 'top10', 入围决赛: '入围决赛' },
  language: { 英语: '英语', 英文: '英语', 日语: '日语', 德语: '德语', 法语: '法语', 西班牙语: '西班牙语', 意大利语: '意大利语', 葡萄牙语: '葡萄牙语', 朝鲜语: '朝鲜语', 韩语: '韩语', 阿拉伯语: '阿拉伯语' },
  mastery: { 一般: '一般', 良好: '良好', 熟练: '熟练', 精通: '精通' },
}

const competitions: Array<{ target: string; pattern: RegExp }> = [
  { target: '国际大学生程序设计竞赛（ACMICPC）', pattern: /ACM\s*-?\s*ICPC|国际大学生程序设计竞赛/i },
  { target: '中国大学生程序设计竞赛（ACMCCPC）', pattern: /ACM\s*-?\s*CCPC|中国大学生程序设计竞赛/i },
  { target: '全国大学生数学建模竞赛', pattern: /全国大学生数学建模/ },
  { target: '美国大学生数学建模竞赛', pattern: /美国大学生数学建模|MCM\s*\/?\s*ICM/i },
  { target: '蓝桥杯大赛', pattern: /蓝桥杯/ },
  { target: '中国软件杯大学生软件设计竞赛', pattern: /中国软件杯/ },
  { target: '中国大学生计算机设计大赛', pattern: /中国大学生计算机设计大赛/ },
  { target: '全国大学生信息安全竞赛', pattern: /信息安全竞赛/ },
  { target: '全国大学生数学竞赛', pattern: /全国大学生数学竞赛/ },
  { target: '全国大学生电子设计竞赛', pattern: /电子设计竞赛/ },
  { target: '机器人世界杯（RoboCup）', pattern: /RoboCup/i },
  { target: '全国大学生机器人大赛-RoboMaster', pattern: /RoboMaster/i },
]

const clean = (value: unknown) => String(value ?? '').replace(/\s+/g, ' ').trim()
const same = (left: unknown, right: unknown) => normalizeOptionText(clean(left)) === normalizeOptionText(clean(right))
const documentOf = (root: ScanRoot): Document => root.nodeType === 9 ? root as Document : root.ownerDocument!
const scopeOf = (root: ScanRoot): Document | HTMLElement => root.nodeType === 9 ? root as Document : root as HTMLElement

function isNeteaseUrl(value: string): boolean {
  try {
    const url = new URL(value)
    return url.hostname === 'campus.game.163.com' && /^\/app\/sendFlow\/1\/?$/.test(url.pathname)
  } catch { return false }
}

function sectionRoot(root: ScanRoot, section: SectionSpec): HTMLElement | undefined {
  return scopeOf(root).querySelector<HTMLElement>(section.rootSelector) || undefined
}

function directWrapNodes(container: HTMLElement): HTMLElement[] {
  const form = container.querySelector<HTMLFormElement>('form')
  return form ? Array.from(form.children).filter((node): node is HTMLElement => node instanceof HTMLElement && node.classList.contains('u-wraps') && visible(node)) : []
}

function subtitleRecords(container: HTMLElement, subtitle: string): HTMLElement[] {
  const title = Array.from(container.querySelectorAll<HTMLElement>('.u-subtitle')).find(node => clean(node.textContent) === subtitle)
  if (!title) return []
  const records: HTMLElement[] = []
  for (let node = title.nextElementSibling; node; node = node.nextElementSibling) {
    if (node instanceof HTMLElement && node.classList.contains('u-subtitle')) break
    if (node instanceof HTMLElement && node.classList.contains('u-wraps') && visible(node)) records.push(node)
  }
  return records
}

function recordNodes(root: ScanRoot, section: SectionSpec): HTMLElement[] {
  const container = sectionRoot(root, section)
  if (!container) return []
  if (section.mode === 'single') return [container]
  if (section.mode === 'subtitle') return subtitleRecords(container, section.subtitle || '')
  if (section.mode === 'id_rows') {
    return directWrapNodes(container).filter(record => !!record.querySelector(`[id^="${section.rowIdPrefix || ''}["]`))
  }
  return directWrapNodes(container)
}

function itemFor(scope: HTMLElement, label: string): HTMLElement | undefined {
  return Array.from(scope.querySelectorAll<HTMLElement>('.ant-form-item')).find(item => clean(item.querySelector('.ant-form-item-label')?.textContent) === label)
}

function recordKey(record: HTMLElement, fallback: number): string {
  for (const node of record.querySelectorAll<HTMLElement>('[id]')) {
    const match = node.id.match(/\[(\d+)\]\s*$/)
    if (match) return match[1]
  }
  return String(fallback)
}

function domId(section: SectionSpec, spec: ItemSpec, key: string): string | undefined {
  if (!spec.domId) return undefined
  return `${section.idPrefix || ''}${spec.domId}[${key}]`
}

function controlFor(record: HTMLElement, section: SectionSpec, spec: ItemSpec, key: string): { element?: HTMLElement; item?: HTMLElement } {
  const id = domId(section, spec, key)
  const anchor = id ? record.querySelector<HTMLElement>(`[id="${id}"]`) : undefined
  const item = anchor?.closest<HTMLElement>('.ant-form-item') || itemFor(record, spec.label)
  if (!item) return {}
  if (spec.kind === 'select' || spec.kind === 'search_select') {
    const select = anchor?.closest<HTMLElement>('.ant-select') || item.querySelector<HTMLElement>('.ant-select')
    return select ? { element: select, item } : {}
  }
  if (spec.kind === 'cascade') {
    const cascade = anchor?.closest<HTMLElement>('.ant-cascader-picker') || item.querySelector<HTMLElement>('.ant-cascader-picker')
    return cascade ? { element: cascade, item } : {}
  }
  if (spec.kind === 'date' || spec.kind === 'year') {
    const picker = anchor?.closest<HTMLElement>('.ant-calendar-picker') || item.querySelector<HTMLElement>('.ant-calendar-picker')
    return picker ? { element: picker, item } : {}
  }
  if (spec.kind === 'month_range') return { element: item, item }
  if (spec.kind === 'radio') {
    const group = anchor?.closest<HTMLElement>('.ant-radio-group') || item.querySelector<HTMLElement>('.ant-radio-group')
    return group ? { element: group, item } : {}
  }
  if (spec.kind === 'checkbox') {
    const checkbox = item.querySelector<HTMLElement>('.ant-checkbox-wrapper')
    return checkbox ? { element: checkbox, item } : {}
  }
  if (spec.kind === 'file') {
    const input = item.querySelector<HTMLElement>('input[type="file"]') || anchor
    return input ? { element: input, item } : {}
  }
  if (spec.kind === 'readonly') {
    const input = anchor?.matches('input,textarea') ? anchor : item.querySelector<HTMLElement>('input,textarea')
    return input ? { element: input, item } : {}
  }
  const input = anchor?.matches('input,textarea') ? anchor : item.querySelector<HTMLElement>('input:not([type="checkbox"]):not([type="file"]),textarea')
  return input ? { element: input, item } : {}
}

function selectedText(element: HTMLElement): string {
  const selected = element.querySelector<HTMLElement>('.ant-select-selection-selected-value, .ant-select-selection__choice, .ant-select-selection-item')
  return clean(selected?.getAttribute('label') || selected?.getAttribute('title') || selected?.textContent)
}

function monthInputs(element: HTMLElement): { start?: HTMLInputElement; end?: HTMLInputElement; display?: HTMLInputElement } {
  return {
    start: element.querySelector<HTMLInputElement>('.ant-calendar-picker-input') || undefined,
    end: element.querySelector<HTMLInputElement>('.hitherto-date-picker .ant-calendar-picker-input') || undefined,
    display: element.querySelector<HTMLInputElement>('.hitherto-input input') || undefined,
  }
}

function currentValue(element: HTMLElement, spec: ItemSpec): string {
  if (spec.kind === 'select' || spec.kind === 'search_select') return selectedText(element)
  if (spec.kind === 'cascade') return clean(element.querySelector('.ant-cascader-picker-label')?.textContent)
  if (spec.kind === 'date' || spec.kind === 'year') return (element.querySelector<HTMLInputElement>('.ant-calendar-picker-input')?.value || '').trim()
  if (spec.kind === 'month_range') {
    const inputs = monthInputs(element)
    const start = inputs.start?.value.trim() || ''
    const end = inputs.display?.value.trim() || inputs.end?.value.trim() || ''
    return start || end ? `${start}~${end}` : ''
  }
  if (spec.kind === 'radio') return clean(element.querySelector('.ant-radio-wrapper-checked')?.textContent)
  if (spec.kind === 'checkbox') return element.querySelector<HTMLInputElement>('input[type="checkbox"]')?.checked ? clean(element.textContent) || 'checked' : ''
  if (spec.kind === 'file') return element.querySelectorAll('.ant-upload-list-item, .ehr-ui-upload-list-item').length ? 'file' : ''
  return element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement ? element.value.trim() : ''
}

function optionsFor(element: HTMLElement, spec: ItemSpec): PageOption[] {
  if (spec.kind === 'radio') {
    return Array.from(element.querySelectorAll<HTMLElement>('.ant-radio-wrapper')).map(node => clean(node.textContent)).filter(Boolean).map(label => ({ id: label, label, value: label }))
  }
  if (spec.kind === 'checkbox') {
    return Array.from(element.closest('.ant-form-item')?.querySelectorAll<HTMLElement>('.ant-checkbox-wrapper') || []).map(node => clean(node.textContent)).filter(Boolean).map(label => ({ id: label, label, value: label }))
  }
  return []
}

function controlDisabled(element: HTMLElement, item: HTMLElement): boolean {
  if (item.classList.contains('ant-form-item-disabled')) return true
  if (element.matches('input,textarea') && (element as HTMLInputElement).disabled) return true
  if (element.classList.contains('ant-select-disabled') || element.querySelector('input[disabled],textarea[disabled]')) return true
  return false
}

function evidence(label: string, signals: string[], options: PageOption[]): NonNullable<FieldSnapshot['evidence']> {
  return { labelSource: 'adapter', labelCandidates: [{ source: 'adapter', text: label }], controlSignals: [...signals, `netease:options:${options.length}`], confidence: 1 }
}

function scan(root: ScanRoot): { units: Unit[]; fields: FieldSnapshot[]; groups: PageSnapshot['repeatableGroups']; sections: PageSnapshot['sections']; blankRecords: Set<string> } {
  const units: Unit[] = []
  const fields: FieldSnapshot[] = []
  const groups: PageSnapshot['repeatableGroups'] = []
  const outputSections: PageSnapshot['sections'] = []
  const blankRecords = new Set<string>()
  const writable = writableRecords(root)
  for (const section of sections) {
    const container = sectionRoot(root, section)
    if (!container || !visible(container)) continue
    outputSections.push({ sectionId: section.key, label: section.title, canonicalGroup: section.canonicalGroup || null })
    const records = recordNodes(root, section)
    if (section.canonicalGroup) {
      const add = addControl(root, section)
      groups.push({ groupId: `netease:${section.key}`, sectionId: section.key, label: section.title, canonicalGroup: section.canonicalGroup, recordCount: records.length, addButtonId: add ? `${addPrefix}:${section.key}` : null })
    }
    for (const [recordIndex, record] of records.entries()) {
      const key = recordKey(record, recordIndex)
      const candidates = section.items.flatMap(spec => {
        const control = controlFor(record, section, spec, key)
        return control.element ? [{ spec, element: control.element, item: control.item || record }] : []
      })
      const anyOccupied = section.mode !== 'single' && candidates.some(candidate => !!currentValue(candidate.element, candidate.spec))
      if (section.mode !== 'single' && !anyOccupied) {
        blankRecords.add(`${section.key}:${recordIndex}`)
        writable.add(`${section.key}:${recordIndex}`)
      }
      for (const candidate of candidates) {
        const { spec, element, item } = candidate
        const value = currentValue(element, spec)
        const options = optionsFor(element, spec)
        const signals = [occupiedRecord, occupied].filter((_, index) => index === 0 ? anyOccupied : !!value)
        const field: FieldSnapshot = {
          fieldId: `netease:${section.key}:${recordIndex}:${spec.key}`, sectionId: section.key, recordIndex, label: spec.label,
          controlType: spec.kind === 'search_select' ? 'search_select' : spec.kind === 'month_range' ? 'date_range' : spec.kind === 'year' ? 'date' : spec.kind,
          placeholder: element.getAttribute('placeholder') || '', name: spec.key, ariaLabel: element.getAttribute('aria-label') || '',
          required: !!item.querySelector('.ant-form-item-required'), currentValue: '', occupied: !!value, options, editable: !['file', 'readonly'].includes(spec.kind) && !controlDisabled(element, item),
          framePath: [], sensitive: !!spec.sensitive, adapterId: 'ant', evidence: evidence(spec.label, signals, options),
        }
        units.push({ field, section, spec, item, element, recordIndex, recordOccupied: anyOccupied })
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
          options: [], editable: true, framePath: [], sensitive: false, semanticRole: 'add_record', adapterId: 'ant', evidence: evidence(label, ['netease:add_record'], []),
        })
      }
    }
  }
  return { units, fields, groups, sections: outputSections, blankRecords }
}

function writableRecords(root: ScanRoot): Set<string> {
  const existing = writableRecordsByRoot.get(root)
  if (existing) return existing
  const created = new Set<string>()
  writableRecordsByRoot.set(root, created)
  return created
}

function capture(root: ScanRoot): PageSnapshot {
  const result = scan(root)
  const capturedAt = new Date().toISOString()
  writableCaptures.set(capturedAt, new Set(writableRecords(root)))
  while (writableCaptures.size > 40) writableCaptures.delete(writableCaptures.keys().next().value!)
  return {
    snapshotVersion: 1, capturedAt,
    page: { platform: 'netease', url: documentOf(root).URL, hostname: new URL(documentOf(root).URL).hostname, title: documentOf(root).title },
    sections: result.sections, fields: result.fields, repeatableGroups: result.groups, iframes: [],
  }
}

function addControl(root: ScanRoot, section: SectionSpec): HTMLElement | undefined {
  const container = sectionRoot(root, section)
  if (!container) return undefined
  const records = recordNodes(root, section)
  const local = records.length ? Array.from(records.at(-1)?.querySelectorAll<HTMLElement>('.anticon-plus-circle') || []) : []
  const localVisible = local.find(visible)
  if (localVisible) return localVisible.closest<HTMLElement>('.f-link, .f-cp') || localVisible
  const text = section.addLabel || '添加'
  const builtIn = Array.from(container.querySelectorAll<HTMLElement>('.u-add .f-cp, .add-btn')).find(node => visible(node) && clean(node.textContent).includes(text))
    || Array.from(container.querySelectorAll<HTMLElement>('.u-add')).find(node => visible(node) && clean(node.textContent).includes(text))
  return builtIn
}

function combinedWork(profile: Profile): RowEntry[] {
  return [
    ...profile.work.map(row => ({ row: row as unknown as Record<string, unknown>, collection: 'work', kind: 'work' as const })),
    ...profile.internships.map(row => ({ row: row as unknown as Record<string, unknown>, collection: 'internships', kind: 'internship' as const })),
  ].sort((left, right) => clean(right.row.start).localeCompare(clean(left.row.start)))
}

function isCompetition(row: Record<string, unknown>): boolean {
  return /竞赛|比赛|contest|competition/i.test(`${clean(row.type)} ${clean(row.name)}`)
}

function isCadre(row: Record<string, unknown>): boolean {
  return /学生会|团委|班委|学生干部|干部/.test(`${clean(row.name)} ${clean(row.organization)} ${clean(row.role)}`)
}

function isClub(row: Record<string, unknown>): boolean {
  return /社团|协会|俱乐部|社联/.test(`${clean(row.name)} ${clean(row.organization)} ${clean(row.role)}`)
}

function isItCertificate(row: Record<string, unknown>): boolean {
  return /IT|技能|编程|软件|计算机/i.test(`${clean(row.type)} ${clean(row.name)}`)
}

function rowsFor(profile: Profile, section: SectionSpec): RowEntry[] {
  if (section.key === 'education') return profile.education.map(row => ({ row: row as unknown as Record<string, unknown>, collection: 'education' }))
  if (section.key === 'work') return combinedWork(profile)
  if (section.key === 'project') return profile.projects.map(row => ({ row: row as unknown as Record<string, unknown>, collection: 'projects' }))
  if (section.key === 'contest') return profile.awards.filter(row => isCompetition(row as unknown as Record<string, unknown>)).map(row => ({ row: row as unknown as Record<string, unknown>, collection: 'awards' }))
  if (section.key === 'cadre') return profile.campusActivities.filter(row => isCadre(row as unknown as Record<string, unknown>) && !isClub(row as unknown as Record<string, unknown>)).map(row => ({ row: row as unknown as Record<string, unknown>, collection: 'campusActivities' }))
  if (section.key === 'club') return profile.campusActivities.filter(row => isClub(row as unknown as Record<string, unknown>)).map(row => ({ row: row as unknown as Record<string, unknown>, collection: 'campusActivities' }))
  if (section.key === 'language') return profile.languages.map(row => ({ row: row as unknown as Record<string, unknown>, collection: 'languages' }))
  if (section.key === 'itSkill') return profile.certificates.filter(row => isItCertificate(row as unknown as Record<string, unknown>)).map(row => ({ row: row as unknown as Record<string, unknown>, collection: 'certificates' }))
  if (section.key === 'otherSkill') return profile.certificates.filter(row => !isItCertificate(row as unknown as Record<string, unknown>)).map(row => ({ row: row as unknown as Record<string, unknown>, collection: 'certificates' }))
  if (section.key === 'portfolio') return profile.portfolio.map(row => ({ row: row as unknown as Record<string, unknown>, collection: 'portfolio' }))
  return []
}

function targetCount(profile: Profile, section: SectionSpec): number {
  return section.canonicalGroup ? rowsFor(profile, section).length : 0
}

function mapAlias(kind: AliasKey, value: string): string | undefined {
  if (!value) return undefined
  const table = aliases[kind]
  return table[value] || table[value.replace(/\s+/g, '')] || (Object.values(table).find(target => same(target, value)) as string | undefined)
}

function highestEducation(profile: Profile) {
  const school = resolveProfileFact(profile, 'derived.highestSchool')
  if (school) {
    const matches = profile.education.filter(row => clean(row.school) === clean(school.value))
    if (matches.length === 1) return matches[0]
  }
  const marked = profile.education.filter(row => /^(是|true|1|yes)$/i.test(row.isHighestDegree))
  return marked.length === 1 ? marked[0] : undefined
}

function locationValues(value: { province: string; city: string; district: string }): string[] | undefined {
  const parts = ['中国', value.province, value.city, value.district].map(clean).filter(Boolean)
  return parts.length >= 3 ? parts : undefined
}

function companyType(value: string): string | undefined {
  if (!value) return undefined
  if (/游戏/.test(value)) return aliases.companyType.游戏行业
  if (/软件|互联网|信息技术|计算机/.test(value)) return aliases.companyType.软件
  if (/咨询|广告|行研|战略/.test(value)) return aliases.companyType.咨询
  if (/科研|研究|工程|农业|医学/.test(value)) return aliases.companyType.科研
  if (/金融|银行|证券|保险/.test(value)) return aliases.companyType.金融
  // 页面值域固定且含「其他」；资料行业无法归入任一明确分类时保留为其他，不留空或猜测具体行业。
  return mapAlias('companyType', value) || '其他'
}

function contestName(value: string): string[] {
  const match = competitions.find(item => item.pattern.test(value) || same(item.target, value))
  if (match) return [match.target]
  return ['其他', value]
}

function mappedValue(profile: Profile, section: SectionSpec, spec: ItemSpec, recordIndex: number): { value: string | string[]; source: FillAction['source']; mappingTier?: FillAction['mappingTier']; reason?: string } | undefined {
  if (section.key === 'basic') {
    if (spec.transform === 'schoolLocation') {
      const row = highestEducation(profile)
      const value = row && locationValues(row.schoolLocation)
      return value ? { value, source: { type: 'derived', path: 'education[].schoolLocation', recordIds: [row.id] } } : undefined
    }
    if (spec.transform === 'hometown') {
      const value = locationValues(profile.basic.nativePlace)
      return value ? { value, source: { type: 'profile', path: 'basic.nativePlace' } } : undefined
    }
    if (spec.transform === 'graduateDate') {
      const fact = resolveProfileFact(profile, 'derived.highestGraduation')
      const value = fact && projectCalendarDate(clean(fact.value), 'date')
      return value ? { value, source: fact!.source } : undefined
    }
    if (!spec.path) return undefined
    const fact = resolveProfileFact(profile, spec.path)
    if (!fact) return undefined
    let value = clean(fact.value)
    if (spec.transform === 'nationality') value = mapAlias('nationality', value) || ''
    if (spec.transform === 'gender') value = mapAlias('gender', value) || ''
    return value ? { value, source: fact.source } : undefined
  }
  const entry = rowsFor(profile, section)[recordIndex]
  if (!entry) return undefined
  const row = entry.row
  const sourcePath = `${entry.collection}[].${spec.field || spec.key}`
  const source: FillAction['source'] = { type: 'profile', path: sourcePath, recordIds: [clean(row.id)] }
  if (spec.kind === 'month_range') {
    const start = projectCalendarDate(clean(row.start), 'month')
    const rawEnd = clean(row.end)
    const ongoing = /^(至今|现在|目前|present|current)$/i.test(rawEnd)
    const end = ongoing ? '' : projectCalendarDate(rawEnd, 'month')
    if (ongoing && section.key === 'education') return { value: '', source, reason: 'ongoing_not_supported' }
    if (!start || (!ongoing && !end)) return { value: '', source, reason: !start ? 'date_precision_or_format' : 'date_range_incomplete' }
    return { value: [start, end || ''], source: { ...source, path: `${entry.collection}[].start`, inputPaths: [`${entry.collection}[].start`, `${entry.collection}[].end`] } }
  }
  if (spec.kind === 'year') {
    const value = projectCalendarDate(clean(row.date), 'year')
    return value ? { value, source } : { value: '', source, reason: 'date_precision_or_format' }
  }
  if (spec.transform === 'educationLevel') {
    const value = mapAlias('educationLevel', clean(row.level))
    return value ? { value, source } : undefined
  }
  if (spec.transform === 'classRank') {
    const mapped = matchRankingBucket(clean(row.classRanking || row.ranking), ['前5%', '前10%', '前20%', '其他'])
    return mapped ? { value: mapped.value, source, mappingTier: mapped.tier } : { value: '', source, reason: 'page_option_not_found' }
  }
  if (spec.transform === 'workType') {
    const value = mapAlias('workType', entry.kind === 'internship' ? '实习' : '全职')
    return value ? { value, source: { type: 'rule', inputPaths: [sourcePath] } } : undefined
  }
  if (spec.transform === 'companyType') {
    const value = companyType(clean(row.industry))
    return value ? { value, source } : undefined
  }
  if (spec.transform === 'contestName') {
    const values = contestName(clean(row.name))
    if (values[0] === '其他' && clean(row.description)) values[1] = `${values[1]}：${clean(row.description)}`
    return { value: values, source }
  }
  if (spec.transform === 'contestGrade') {
    const value = mapAlias('contestGrade', clean(row.level))
    return value ? { value, source } : undefined
  }
  if (spec.transform === 'contestRemark') {
    const value = clean(row.description) || clean(row.name)
    return value ? { value, source } : undefined
  }
  if (spec.transform === 'language') {
    const value = mapAlias('language', clean(row.name))
    return value ? { value, source } : undefined
  }
  if (spec.transform === 'mastery') {
    const value = mapAlias('mastery', clean(row.proficiency))
    return value ? { value, source } : undefined
  }
  if (spec.key === 'fullTime') {
    return /全日制|full.?time/i.test(clean(row.studyMode)) ? { value: 'true', source } : undefined
  }
  const value = spec.field ? clean(row[spec.field]) : ''
  return value ? { value, source } : undefined
}

function push(actions: FillAction[], field: FieldSnapshot, type: FillAction['type'], value: string | string[], source: FillAction['source'], expected?: string, mappingTier?: FillAction['mappingTier']) {
  actions.push({
    actionId: `${type}:${field.fieldId}`, fieldId: field.fieldId, type, value, source, confidence: 1,
    recordIndex: field.recordIndex, ...(expected ? { expected: { text: expected } } : {}), ...(mappingTier ? { mappingTier } : {}),
  })
}

function plan(snapshot: PageSnapshot, profile: Profile): FillPlan {
  const actions: FillAction[] = []
  const manualFields: FillPlan['manualFields'] = []
  const manual = (field: FieldSnapshot, reason: string) => manualFields.push({ fieldId: field.fieldId, reason })
  const writable = writableCaptures.get(snapshot.capturedAt)
  for (const field of snapshot.fields) {
    if (field.semanticRole === 'add_record') continue
    const section = sectionByKey.get(field.sectionId)
    if (!section) { manual(field, 'unsupported_control'); continue }
    const spec = section.items.find(item => item.key === field.fieldId.split(':').at(-1))
    if (!spec) { manual(field, 'unsupported_control'); continue }
    if (!field.editable) { manual(field, spec.manualReason || 'unsafe_or_unavailable_control'); continue }
    if (field.evidence?.controlSignals.includes(occupiedRecord) && !writable?.has(`${section.key}:${field.recordIndex}`)) { manual(field, 'existing_record_preserved'); continue }
    if (field.occupied) { manual(field, 'existing_value_preserved'); continue }
    if (spec.manualReason) { manual(field, spec.manualReason); continue }
    if (section.key === 'game') { manual(field, 'no_profile_source'); continue }
    const mapped = mappedValue(profile, section, spec, field.recordIndex)
    if (!mapped) { manual(field, section.key === 'contest' && spec.key === 'contestGrade' ? 'page_option_not_found' : 'missing_confirmed_fact'); continue }
    if (mapped.reason) { manual(field, mapped.reason); continue }
    const text = Array.isArray(mapped.value) ? mapped.value[0] : mapped.value
    if (spec.kind === 'text' || spec.kind === 'textarea') {
      if (spec.maxLength && text.length > spec.maxLength) { manual(field, 'value_too_long'); continue }
      if (spec.kind === 'text' && /[\r\n]/.test(text)) { manual(field, 'unsupported_control'); continue }
      push(actions, field, 'set_text', mapped.value, mapped.source, text)
    } else if (spec.kind === 'month_range') push(actions, field, 'set_date_range', mapped.value, mapped.source)
    else if (spec.kind === 'date' || spec.kind === 'year') push(actions, field, 'set_date', mapped.value, mapped.source, text)
    else if (spec.kind === 'radio') push(actions, field, 'choose_radio', mapped.value, mapped.source, text)
    else if (spec.kind === 'checkbox') push(actions, field, 'choose_checkbox', mapped.value, mapped.source, text)
    else if (spec.kind === 'select' || spec.kind === 'search_select' || spec.kind === 'cascade') push(actions, field, 'select_option', mapped.value, mapped.source, text, mapped.mappingTier)
    else manual(field, 'unsupported_control')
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

function pointer(element: HTMLElement) {
  const view = ownerWindow(element)
  for (const type of ['mousedown', 'mouseup', 'click']) element.dispatchEvent(new view.MouseEvent(type, { bubbles: true, cancelable: true, view, button: 0 }))
}

function closePopups(document: Document) {
  const view = ownerWindow(document.body)
  for (const type of ['mousedown', 'mouseup', 'click']) document.body.dispatchEvent(new view.MouseEvent(type, { bubbles: true, cancelable: true, view, button: 0 }))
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

function typeInto(input: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const view = ownerWindow(input)
  const prototype = input.tagName === 'TEXTAREA' ? view.HTMLTextAreaElement.prototype : view.HTMLInputElement.prototype
  const setter = Object.getOwnPropertyDescriptor(prototype, 'value')?.set
  if (!setter) throw new Error('native_setter_unavailable')
  input.focus()
  setter.call(input, value)
  input.dispatchEvent(new view.Event('input', { bubbles: true, composed: true }))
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

function visibleDropdown(trigger: HTMLElement, selector: string): HTMLElement | undefined {
  const document = documentOf(trigger)
  const rect = trigger.getBoundingClientRect()
  return Array.from(document.querySelectorAll<HTMLElement>(selector))
    .filter(visible)
    .sort((left, right) => Math.abs(left.getBoundingClientRect().top - rect.bottom) - Math.abs(right.getBoundingClientRect().top - rect.bottom))[0]
}

function selectOptions(dropdown: HTMLElement): HTMLElement[] {
  return Array.from(dropdown.querySelectorAll<HTMLElement>('[role="option"], .ant-select-dropdown-menu-item')).filter(visible)
}

function optionText(option: HTMLElement): string {
  return clean(option.getAttribute('label') || option.getAttribute('title') || option.textContent)
}

function optionMatches(candidate: string, value: string): boolean {
  if (same(candidate, value)) return true
  const target = normalizeOptionText(value)
  const text = normalizeOptionText(candidate)
  return !!target && (text.startsWith(`${target}｜`) || text.startsWith(`${target}|`))
}

async function chooseSelect(select: HTMLElement, value: string, signal: AbortSignal) {
  const search = select.querySelector<HTMLInputElement>('input.ant-select-search__field')
  const trigger = select.querySelector<HTMLElement>('.ant-select-selection') || select
  pointer(trigger)
  if (!await until(select, () => !!visibleDropdown(select, '.ant-select-dropdown'), 1600, signal)) throw new Error('popup_not_opened')
  if (search && !search.disabled && !search.readOnly) {
    typeInto(search, value)
    await pause(select, 320, signal)
  }
  let matches: HTMLElement[] = []
  await until(select, () => {
    const dropdown = visibleDropdown(select, '.ant-select-dropdown')
    const options = dropdown ? selectOptions(dropdown) : []
    const exact = options.filter(option => same(optionText(option), value))
    // 中英双语候选可能同时包含精确项和带英文后缀项；精确项唯一时不再把前缀项算作歧义。
    matches = exact.length ? exact : options.filter(option => optionMatches(optionText(option), value))
    return matches.length > 0
  }, 1800, signal)
  if (matches.length > 1) throw new Error('ambiguous_option')
  if (!matches.length) throw new Error('page_option_not_found')
  matches[0].scrollIntoView({ block: 'nearest' })
  pointer(matches[0])
  await pause(select, 260, signal)
  await until(select, () => !visibleDropdown(select, '.ant-select-dropdown'), 800, signal)
}

async function chooseRadio(unit: Unit, value: string, signal: AbortSignal) {
  const choices = Array.from(unit.element.querySelectorAll<HTMLElement>('.ant-radio-wrapper')).filter(node => same(node.textContent, value))
  if (choices.length !== 1) throw new Error(choices.length ? 'ambiguous_option' : 'page_option_not_found')
  pointer(choices[0])
  await pause(unit.element, 160, signal)
}

async function chooseCheckbox(unit: Unit, value: string, signal: AbortSignal) {
  const input = unit.element.querySelector<HTMLInputElement>('input[type="checkbox"]')
  if (!input) throw new Error('unsupported_action')
  const wanted = /^(true|是|全日制|checked)$/i.test(value)
  if (input.checked !== wanted) pointer(unit.element)
  await pause(unit.element, 120, signal)
}

function visibleCalendar(trigger: HTMLElement): HTMLElement | undefined {
  return visibleDropdown(trigger, '.ant-calendar-picker-container')
}

function findYearCell(container: HTMLElement, year: string): HTMLElement | undefined {
  return Array.from(container.querySelectorAll<HTMLElement>('.ant-calendar-year-panel-year')).find(node => {
    const cell = node.parentElement
    return clean(node.textContent) === year && !cell?.classList.contains('ant-calendar-year-panel-last-decade-cell') && !cell?.classList.contains('ant-calendar-year-panel-next-decade-cell')
  })
}

function calendarCellTarget(node: HTMLElement): HTMLElement {
  return node.closest<HTMLElement>('td[role="gridcell"]') || node
}

const monthNames = ['一月', '二月', '三月', '四月', '五月', '六月', '七月', '八月', '九月', '十月', '十一月', '十二月']

function monthCell(container: HTMLElement, month: string): HTMLElement | undefined {
  const index = Number(month) - 1
  return Array.from(container.querySelectorAll<HTMLElement>('.ant-calendar-month-panel-month'))
    .find(node => clean(node.textContent) === monthNames[index] || clean(node.textContent) === `${Number(month)}月`)
}

async function selectYear(container: HTMLElement, year: string, signal: AbortSignal) {
  let cell = findYearCell(container, year)
  for (let step = 0; !cell && step < 12; step += 1) {
    const range = clean(container.querySelector('.ant-calendar-year-panel-decade-select')?.textContent).match(/(\d{4})-(\d{4})/)
    const next = range ? Number(year) > Number(range[2]) : false
    const nav = container.querySelector<HTMLElement>(next ? '.ant-calendar-year-panel-next-decade-btn' : '.ant-calendar-year-panel-prev-decade-btn')
    if (!nav) break
    pointer(nav)
    await pause(container, 80, signal)
    cell = findYearCell(container, year)
  }
  if (!cell) throw new Error('page_option_not_found')
  pointer(calendarCellTarget(cell))
  await pause(container, 100, signal)
}

async function chooseMonth(trigger: HTMLElement, value: string, signal: AbortSignal, openTarget: HTMLElement = trigger) {
  const [year, month] = value.split('-')
  pointer(openTarget.querySelector<HTMLElement>('.ant-calendar-picker-input') || openTarget)
  if (!await until(trigger, () => !!visibleCalendar(trigger), 1600, signal)) throw new Error('popup_not_opened')
  const container = visibleCalendar(trigger)!
  const yearSelect = container.querySelector<HTMLElement>('.ant-calendar-month-panel-year-select')
  if (yearSelect && yearSelect.textContent?.match(/\d{4}/)?.[0] !== year) {
    pointer(yearSelect)
    await pause(container, 100, signal)
    await selectYear(container, year, signal)
    await until(container, () => !!monthCell(container, month), 1000, signal)
  }
  const cell = monthCell(container, month)
  if (!cell) throw new Error('page_option_not_found')
  pointer(calendarCellTarget(cell))
  if (!await until(trigger, () => !visibleCalendar(trigger), 900, signal)) throw new Error('popup_not_closed')
}

async function chooseYear(trigger: HTMLElement, value: string, signal: AbortSignal) {
  pointer(trigger.querySelector<HTMLElement>('.ant-calendar-picker-input') || trigger)
  if (!await until(trigger, () => !!visibleCalendar(trigger), 1600, signal)) throw new Error('popup_not_opened')
  const container = visibleCalendar(trigger)!
  await selectYear(container, value, signal)
  if (!await until(trigger, () => !visibleCalendar(trigger), 900, signal)) throw new Error('popup_not_closed')
}

async function chooseDay(trigger: HTMLElement, value: string, signal: AbortSignal) {
  pointer(trigger.querySelector<HTMLElement>('.ant-calendar-picker-input') || trigger)
  if (!await until(trigger, () => !!visibleCalendar(trigger), 1600, signal)) throw new Error('popup_not_opened')
  const container = visibleCalendar(trigger)!
  const input = container.querySelector<HTMLInputElement>('.ant-calendar-input')
  if (!input) throw new Error('unsupported_action')
  typeInto(input, value)
  pressEnter(input)
  if (!await until(trigger, () => !visibleCalendar(trigger), 1000, signal)) throw new Error('popup_not_closed')
}

async function chooseMonthRange(unit: Unit, values: string[], signal: AbortSignal) {
  const startTrigger = unit.item.querySelector<HTMLElement>('.ant-col-11 .ant-calendar-picker')
  const endTrigger = unit.item.querySelector<HTMLElement>('.hitherto-date-picker')
  const endDisplay = unit.item.querySelector<HTMLElement>('.hitherto-input')
  if (!startTrigger || !endTrigger || !endDisplay) throw new Error('unsupported_action')
  const endOpenTarget = endDisplay.querySelector<HTMLElement>('input') || endDisplay
  if (!values[0]) throw new Error('date_precision_or_format')
  await chooseMonth(startTrigger, values[0], signal)
  if (!values[1]) {
    pointer(endOpenTarget)
    if (!await until(endTrigger, () => !!visibleCalendar(endTrigger), 1600, signal)) throw new Error('popup_not_opened')
    const container = visibleCalendar(endTrigger)!
    const ongoing = Array.from(container.querySelectorAll<HTMLElement>('.ant-calendar-footer .f-cp, .ant-calendar-footer a')).find(node => same(node.textContent, '至今'))
    if (!ongoing) throw new Error('page_option_not_found')
    pointer(ongoing)
    await until(endTrigger, () => !visibleCalendar(endTrigger), 900, signal)
  } else {
    await chooseMonth(endTrigger, values[1], signal, endOpenTarget)
  }
}

function regionMatch(options: HTMLElement[], value: string): HTMLElement[] {
  const strip = (text: string) => normalizeOptionText(text).replace(/(特别行政区|壮族自治区|回族自治区|维吾尔自治区|自治区|省|市|地区|盟|县|区)$/g, '')
  return options.filter(option => same(optionText(option), value) || strip(optionText(option)) === strip(value))
}

async function chooseCascade(element: HTMLElement, values: string[], signal: AbortSignal) {
  pointer(element)
  if (!await until(element, () => !!visibleDropdown(element, '.ant-cascader-menus'), 1600, signal)) throw new Error('popup_not_opened')
  for (const [index, value] of values.entries()) {
    const menus = visibleDropdown(element, '.ant-cascader-menus')
    if (!menus) throw new Error('popup_not_opened')
    const menu = menus.querySelectorAll<HTMLElement>('.ant-cascader-menu')[index]
    if (!menu) throw new Error('page_option_not_found')
    const options = Array.from(menu.querySelectorAll<HTMLElement>('.ant-cascader-menu-item')).filter(visible)
    const matches = regionMatch(options, value)
    if (matches.length !== 1) throw new Error(matches.length ? 'ambiguous_option' : 'page_option_not_found')
    pointer(matches[0])
    await pause(element, 120, signal)
  }
  await until(element, () => !visibleDropdown(element, '.ant-cascader-menus'), 700, signal)
}

async function executeContest(root: ScanRoot, unit: Unit, values: string[], signal: AbortSignal) {
  await chooseSelect(unit.element, values[0], signal)
  await pause(unit.element, 180, signal)
  const fresh = resolved(root, unit.field.fieldId)
  if (!fresh) throw new Error('binding_changed')
  if (values[0] === '其他') {
    const remark = fresh.item.querySelector<HTMLTextAreaElement>('textarea')
    if (!remark) throw new Error('binding_changed')
    nativeWrite(remark, values[1] || '')
    return
  }
  const gradeItem = itemFor(fresh.item, '大赛成绩')
  const gradeSelect = gradeItem?.querySelector<HTMLElement>('.ant-select')
  if (values[1]) {
    if (!gradeSelect) throw new Error('binding_changed')
    await chooseSelect(gradeSelect, values[1], signal)
  }
  const yearItem = itemFor(fresh.item, '获奖时间')
  const yearPicker = yearItem?.querySelector<HTMLElement>('.ant-calendar-picker')
  if (values[2]) {
    if (!yearPicker) throw new Error('binding_changed')
    await chooseYear(yearPicker, values[2], signal)
  }
}

async function addRecord(root: ScanRoot, action: FillAction, signal: AbortSignal) {
  const key = action.fieldId.startsWith(`${addPrefix}:`) ? action.fieldId.slice(addPrefix.length + 1) : ''
  const section = sectionByKey.get(key)
  if (!section) return { status: 'failed' as const, verified: false, reason: 'add_control_not_found' }
  const before = recordNodes(root, section).length
  const control = addControl(root, section)
  if (!control) return { status: 'failed' as const, verified: false, reason: 'add_control_not_found' }
  pointer(control)
  const grown = await until(sectionRoot(root, section) || documentOf(root).body, () => recordNodes(root, section).length > before, 1800, signal)
  if (grown) writableRecords(root).add(`${section.key}:${before}`)
  return grown ? { status: 'filled' as const, verified: true, reason: 'verified' } : { status: 'failed' as const, verified: false, reason: 'record_count_unchanged' }
}

async function execute(root: ScanRoot, action: FillAction, signal: AbortSignal): Promise<{ status: 'filled' | 'failed' | 'blocked'; verified: boolean; reason: string; mappingTier?: FillAction['mappingTier'] }> {
  if (signal.aborted) return { status: 'failed' as const, verified: false, reason: 'operation_cancelled' }
  if (action.type === 'add_record') return addRecord(root, action, signal)
  const unit = resolved(root, action.fieldId)
  if (!unit || !unit.field.editable) return { status: 'failed' as const, verified: false, reason: 'unsafe_or_unavailable_control' }
  const recordKey = `${unit.field.sectionId}:${unit.field.recordIndex}`
  if (unit.recordOccupied && !writableRecords(root).has(recordKey)) return { status: 'failed' as const, verified: false, reason: 'existing_record_preserved' }
  if (currentValue(unit.element, unit.spec)) return { status: 'failed' as const, verified: false, reason: 'existing_value_preserved' }
  const values = Array.isArray(action.value) ? action.value.map(String) : [String(action.value)]
  const document = documentOf(unit.element)
  try {
    if (action.type === 'set_text' && (unit.spec.kind === 'text' || unit.spec.kind === 'textarea')) {
      const element = unit.element as HTMLInputElement | HTMLTextAreaElement
      if (element.maxLength >= 0 && values[0].length > element.maxLength) throw new Error('value_too_long')
      nativeWrite(element, values[0])
    } else if (action.type === 'select_option' && unit.spec.kind === 'select' && unit.section.key === 'contest') await executeContest(root, unit, values, signal)
    else if (action.type === 'select_option' && (unit.spec.kind === 'select' || unit.spec.kind === 'search_select')) await chooseSelect(unit.element, values[0], signal)
    else if (action.type === 'select_option' && unit.spec.kind === 'cascade') await chooseCascade(unit.element, values, signal)
    else if (action.type === 'choose_radio') await chooseRadio(unit, values[0], signal)
    else if (action.type === 'choose_checkbox') await chooseCheckbox(unit, values[0], signal)
    else if (action.type === 'set_date' && unit.spec.kind === 'date') await chooseDay(unit.element, values[0], signal)
    else if (action.type === 'set_date' && unit.spec.kind === 'year') await chooseYear(unit.element, values[0], signal)
    else if (action.type === 'set_date_range' && unit.spec.kind === 'month_range') await chooseMonthRange(unit, values, signal)
    else throw new Error('unsupported_action')
    await pause(unit.element, 160, signal)
    if (verify(root, action)) {
      writableRecords(root).add(recordKey)
      return { status: 'filled' as const, verified: true, reason: 'verified', ...(action.mappingTier ? { mappingTier: action.mappingTier } : {}) }
    }
    closePopups(document)
    return { status: 'failed' as const, verified: false, reason: 'readback_mismatch' }
  } catch (error) {
    closePopups(document)
    return { status: 'failed' as const, verified: false, reason: error instanceof Error ? error.message : 'write_failed' }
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
    const current = currentValue(unit.element, unit.spec)
    return current === `${values[0]}~${values[1] || '至今'}`
  }
  if (unit.spec.kind === 'cascade') {
    const current = currentValue(unit.element, unit.spec)
    return values.every(value => normalizeOptionText(current).includes(normalizeOptionText(value)))
  }
  if (unit.spec.kind === 'checkbox') {
    const checked = !!unit.element.querySelector<HTMLInputElement>('input[type="checkbox"]')?.checked
    return checked === /^(true|是|全日制|checked)$/i.test(values[0])
  }
  if (unit.section.key === 'contest') {
    if (!same(currentValue(unit.element, unit.spec), values[0])) return false
    const fresh = resolved(root, action.fieldId)
    if (!fresh) return false
    if (values[0] === '其他') return !!values[1] && clean(fresh.item.querySelector<HTMLTextAreaElement>('textarea')?.value).includes(clean(values[1]))
    const grade = itemFor(fresh.item, '大赛成绩')?.querySelector<HTMLElement>('.ant-select')
    const time = itemFor(fresh.item, '获奖时间')?.querySelector<HTMLInputElement>('.ant-calendar-picker-input')
    return (!values[1] || same(selectedText(grade || documentOf(root).body), values[1])) && (!values[2] || time?.value === values[2])
  }
  const current = currentValue(unit.element, unit.spec)
  if (unit.spec.kind === 'select' || unit.spec.kind === 'search_select' || unit.spec.kind === 'radio') return optionMatches(current, values[0])
  if (unit.spec.kind === 'textarea') return sameConfirmedLines(current, values[0])
  return current === values[0]
}

/** 网易互娱校招专用适配器；只写简历字段，不触发暂存、下一步或投递。 */
export const neteaseSiteAdapter: SiteAdapter = {
  platform: 'netease',
  parser,
  refreshAfterWrite: true,
  detect: root => {
    const document = documentOf(root)
    const scope = scopeOf(root)
    return isNeteaseUrl(document.URL)
      && !!scope.querySelector('input#name')
      && !!scope.querySelector('form#resume_education_form')
      && ['base', 'education', 'work', 'project', 'practice', 'major', 'appendix'].every(id => !!scope.querySelector(`#${id}`))
  },
  capture,
  plan,
  execute,
  verify,
}
