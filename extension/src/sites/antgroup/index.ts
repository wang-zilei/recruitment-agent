/** 蚂蚁集团校招投递页：意向门控、Ant Design 4 简历编辑态写入与逐字段回读；不保存、不投递、不上传、不勾选条款。 */
import type { FieldSnapshot, FillAction, FillPlan, PageOption, PageSnapshot, Profile, RepeatableKey } from '@recruitment/contracts'
import { joinConfirmedLines, matchRankingBucket, normalizeOptionText, projectCalendarDate, resolveProfileFact, sameConfirmedLines, sameRankingBucket } from '@recruitment/profile'
import { controlDisabled, nativeWrite, ownerWindow, visible, type ScanRoot } from '../../dom'
import type { SiteAdapter } from '../site-adapter'

const parser = 'antgroup-antd-v1'
/** 共享契约暂未增加 antgroup 平台枚举；扩展内用 generic 承载，路由与 parser 仍保持专用隔离。 */
const platform = 'generic' as const
const occupied = 'antgroup:existing_value'
const occupiedRecord = 'antgroup:existing_record'
const addPrefix = 'antgroup:add'
const gatePrefix = 'antgroup:gate'
const applyHost = 'talent.antgroup.com'
const applyPath = '/campus-apply'
const positionCardSelector = 'li[class*="positionCard"], [class*="positionCard___"]'
const writableRecordsByRoot = new WeakMap<ScanRoot, Set<string>>()
const antd4OptionSelector = '.ant-select-item-option'

type ControlKind = 'text' | 'textarea' | 'number' | 'phone' | 'select' | 'multi_select' | 'region' | 'school' | 'month_range' | 'file' | 'consent'
type Transform = 'nationality' | 'degree' | 'ranking' | 'gpaScore' | 'gpaTotal' | 'nationalScholarship' | 'schoolCity' | 'language' | 'languageRank' | 'competitionText' | 'competitionLevels' | 'rewardText' | 'paperLevels' | 'paperStatus' | 'platformName' | 'homepageURL' | 'developmentLanguages' | 'regionCity'
type OptionSpec = { label: string; value: string }
type ItemSpec = {
  key: string
  label: string
  kind: ControlKind
  path?: string
  transform?: Transform
  maxLength?: number
  required?: boolean
  manualReason?: string
  options?: readonly OptionSpec[]
  idSuffix?: string
  sensitive?: boolean
}
type SectionSpec = {
  key: string
  title: string
  root: string
  mode: 'single' | 'records'
  recordSelector?: string
  excludeSelector?: string
  canonicalGroup?: RepeatableKey
  addLabel?: string
  maxRecords?: number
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
  recordKey: string
}
type Mapped = { value: string | string[]; source: FillAction['source']; mappingTier?: FillAction['mappingTier'] } | { reason: string }
type PlanContext = {
  targetCities: string[]
  highest?: { row: Profile['education'][number]; index: number }
  languageRows: Array<{ row: Profile['languages'][number]; label: string }>
  homepageRows: Array<{ row: Profile['portfolio'][number]; url: string; platform: string }>
  competitionAwards: Profile['awards']
  honorAwards: Profile['awards']
  competitionText: string
  rewardText: string
  competitionLevels: string[]
  developmentLanguages: string[]
}

const nationalityOptions: readonly OptionSpec[] = [
  { label: '中国', value: 'CHN' },
  { label: '中国香港', value: 'HKG' },
  { label: '中国澳门', value: 'MAC' },
  { label: '中国台湾', value: 'TWN' },
  { label: '其他', value: 'OTHERS' },
]
const degreeOptions: readonly OptionSpec[] = [
  { label: '高中', value: 'high_school' },
  { label: '中专', value: 'polytechnic_school' },
  { label: '大专', value: 'college' },
  { label: '本科', value: 'bachelor' },
  { label: '硕士', value: 'master' },
  { label: '博士', value: 'doctorate' },
  { label: '其他', value: 'other' },
]
const rankingOptions: readonly OptionSpec[] = [
  { label: '前5%', value: '5%' },
  { label: '前10%', value: '10%' },
  { label: '前20%', value: '20%' },
  { label: '前30%', value: '30%' },
  { label: '前50%', value: '50%' },
  { label: '其他', value: 'Other' },
]
const languageOptions: readonly OptionSpec[] = ['英语', '德语', '法语', '普通话', '韩语', '意大利语', '西班牙语', '俄语', '葡萄牙语'].map(label => ({ label, value: label }))
const languageRankOptions: readonly OptionSpec[] = [
  { label: '入门', value: '1' },
  { label: '日常会话', value: '2' },
  { label: '商务会话', value: '3' },
  { label: '母语', value: '4' },
]
const paperLevelOptions: readonly OptionSpec[] = [
  { label: 'SCI', value: 'SCI' },
  { label: 'EI', value: 'EI' },
  { label: 'CCF-A', value: 'CCF-A' },
  { label: 'CCF-B', value: 'CCF-B' },
  { label: 'CCF-C', value: 'CCF-C' },
  { label: '其他等级', value: '其他' },
]
const paperStatusOptions: readonly OptionSpec[] = [
  { label: '已发布', value: 'accepted' },
  { label: '投稿中', value: 'posting' },
]
const competitionLevelOptions: readonly OptionSpec[] = [
  { label: '国际级', value: 'international' },
  { label: '国家级', value: 'national' },
  { label: '省市级', value: 'provincial_municipal' },
  { label: '院校级', value: 'college' },
  { label: '其他级别', value: 'others' },
]
const developmentLanguageOptions: readonly OptionSpec[] = ['Java', 'JavaScript', 'C', 'C++', 'C#', 'Go', 'PHP', 'Python', 'Groovy', 'Ruby', 'Scala', 'Kotlin', 'Swift', '其他'].map(label => ({ label, value: label === '其他' ? 'Other' : label }))
const platformOptions: readonly OptionSpec[] = [
  { label: 'GitHub', value: 'GitHub' }, { label: 'CSDN', value: 'CSDN' }, { label: '谷歌学术', value: 'Google Scholar' }, { label: '力扣', value: 'LeetCode' },
  { label: '知乎', value: 'Zhihu' }, { label: '小红书', value: 'Xiaohongshu' }, { label: '牛客', value: 'Nowcoder' }, { label: '脉脉', value: 'Maimai' },
  { label: '微博', value: 'Weibo' }, { label: 'Instagram', value: 'Instagram' }, { label: 'Twitter', value: 'Twitter' }, { label: 'Facebook', value: 'Facebook' },
  { label: 'Reddit', value: 'Reddit' }, { label: '个人网站', value: 'Personal Website' }, { label: '其他', value: 'Other' },
]
const informationSourceOptions: readonly OptionSpec[] = ['内推', '蚂蚁集团招聘官网', '蚂蚁集团招聘公众号', '学校就业网', '高校教师渠道', '校园大使', '微信群', '牛客', '海外渠道', '前程无忧', '智联招聘', '其他'].map(label => ({ label, value: label }))
const yesNoOptions: readonly OptionSpec[] = [{ label: '是', value: 'Y' }, { label: '否', value: 'N' }]

const sections: SectionSpec[] = [
  {
    key: 'personal', title: '个人信息', root: '#schoolPersonalInfo', mode: 'single', items: [
      { key: 'name', label: '姓名', kind: 'text', path: 'basic.fullName', maxLength: 20, required: true, sensitive: true },
      { key: 'nationality', label: '国家/地区', kind: 'select', path: 'basic.nationality', transform: 'nationality', options: nationalityOptions, sensitive: true },
      { key: 'mobile', label: '手机号', kind: 'phone', path: 'basic.phone', required: true, sensitive: true },
      { key: 'email', label: '邮箱', kind: 'text', path: 'basic.email', maxLength: 100, required: true, sensitive: true },
      { key: 'familyCity', label: '家庭所在城市', kind: 'region', manualReason: 'ambiguous_profile_mapping' },
      { key: 'schoolCity', label: '学校所在城市', kind: 'region', transform: 'schoolCity' },
    ],
  },
  {
    key: 'education', title: '教育经历', root: '#schoolEducation', recordSelector: '[class*="formDynamicItem"]', mode: 'records', canonicalGroup: 'education', addLabel: '添加教育经历', items: [
      { key: 'topDegree', label: '学历', kind: 'select', path: 'education[].level', transform: 'degree', required: true, options: degreeOptions },
      { key: 'time', label: '时间', kind: 'month_range', path: 'education[].start', required: true },
      { key: 'school', label: '学校全称', kind: 'school', path: 'education[].school', maxLength: 100, required: true },
      { key: 'academy', label: '所在院系', kind: 'text', path: 'education[].college', maxLength: 50, required: true },
      { key: 'major', label: '专业', kind: 'text', path: 'education[].major', maxLength: 50, required: true },
      { key: 'professionalRanking', label: '专业排名', kind: 'select', path: 'education[].majorRanking', transform: 'ranking', options: rankingOptions },
      { key: 'gpaTotalScore', label: 'GPA总分', kind: 'number', path: 'education[].gpa', transform: 'gpaTotal' },
      { key: 'gpaScore', label: '个人GPA', kind: 'number', path: 'education[].gpa', transform: 'gpaScore' },
      { key: 'tutor', label: '导师', kind: 'text', path: 'education[].tutorName', maxLength: 20 },
      { key: 'laboratory', label: '实验室', kind: 'text', path: 'education[].laboratory', maxLength: 100 },
      { key: 'researchField', label: '研究方向', kind: 'text', path: 'education[].researchDirection', maxLength: 200 },
      { key: 'isRecommended', label: '该学历是否保送', kind: 'select', path: 'education[].postgraduateRecommendation', options: yesNoOptions },
      { key: 'hasNationalScholarship', label: '是否获得国家奖学金', kind: 'select', transform: 'nationalScholarship', options: yesNoOptions },
    ],
  },
  {
    key: 'language', title: '语言类别', root: '#schoolEducation', recordSelector: '[class*="languagesItem"]', mode: 'records', canonicalGroup: 'languages', addLabel: '添加语言类别', items: [
      { key: 'language', label: '语言类别', kind: 'select', idSuffix: '_language', transform: 'language', required: true, options: languageOptions },
      { key: 'languageRank', label: '熟练程度', kind: 'select', idSuffix: '_languageRank', transform: 'languageRank', required: true, options: languageRankOptions },
    ],
  },
  {
    key: 'internship', title: '实习经历', root: '#schoolPractice', recordSelector: '[class*="formDynamicItem"]', mode: 'records', canonicalGroup: 'internships', addLabel: '添加实习经历', items: [
      { key: 'name', label: '公司名称', kind: 'text', path: 'internships[].organization', maxLength: 100, required: true },
      { key: 'time', label: '起止时间', kind: 'month_range', path: 'internships[].start' },
      { key: 'responsibility', label: '职位', kind: 'text', path: 'internships[].role', maxLength: 100 },
      { key: 'description', label: '工作描述', kind: 'textarea', path: 'internships[].description', maxLength: 3000 },
    ],
  },
  {
    key: 'project', title: '项目经历', root: '#schoolProject', recordSelector: '[class*="formDynamicItem"]', mode: 'records', canonicalGroup: 'projects', addLabel: '添加项目经历', items: [
      { key: 'name', label: '项目名称', kind: 'text', path: 'projects[].name', maxLength: 100, required: true },
      { key: 'time', label: '起止时间', kind: 'month_range', path: 'projects[].start' },
      { key: 'role', label: '项目角色', kind: 'text', path: 'projects[].role', maxLength: 100 },
      { key: 'description', label: '项目描述', kind: 'textarea', path: 'projects[].description', maxLength: 3000 },
      { key: 'projectURL', label: '项目链接', kind: 'text', path: 'projects[].url', maxLength: 500 },
    ],
  },
  {
    key: 'reward', title: '大赛经历与荣誉', root: '#schoolReward', mode: 'single', items: [
      { key: 'competitionsExp', label: '大赛经历', kind: 'textarea', transform: 'competitionText', maxLength: 3000 },
      { key: 'competitionLevelCodes', label: '大赛等级', kind: 'multi_select', transform: 'competitionLevels', options: competitionLevelOptions },
      { key: 'reward', label: '奖励与荣誉', kind: 'textarea', transform: 'rewardText', maxLength: 3000 },
    ],
  },
  {
    key: 'paper', title: '论文发表', root: '#schoolPaper', recordSelector: '[class*="formDynamicItem"]', mode: 'records', canonicalGroup: 'papers', addLabel: '添加论文', maxRecords: 10, items: [
      { key: 'name', label: '论文名称', kind: 'text', path: 'papers[].title', maxLength: 100, required: true },
      { key: 'paperLevels', label: '论文发表等级', kind: 'multi_select', path: 'papers[].venue', transform: 'paperLevels', options: paperLevelOptions },
      { key: 'status', label: '论文发表状态', kind: 'select', path: 'papers[].publishedAt', transform: 'paperStatus', options: paperStatusOptions },
      { key: 'description', label: '论文描述', kind: 'textarea', path: 'papers[].details', maxLength: 3000 },
    ],
  },
  {
    key: 'attachment', title: '附件上传', root: '#schoolEnclosure', mode: 'single', items: [
      { key: 'works', label: '作品', kind: 'file', manualReason: 'file_metadata_local_only' },
      { key: 'others', label: '其他', kind: 'file', manualReason: 'file_metadata_local_only' },
    ],
  },
  {
    key: 'homepage', title: '个人主页', root: '#schoolOther', recordSelector: '[class*="homepageItem"]', mode: 'records', canonicalGroup: 'portfolio', addLabel: '添加个人主页', items: [
      { key: 'platformName', label: '平台', kind: 'select', idSuffix: '_platformName', transform: 'platformName', required: true, options: platformOptions },
      { key: 'homepageURL', label: '主页链接', kind: 'text', idSuffix: '_homepageURL', transform: 'homepageURL', required: true },
    ],
  },
  {
    key: 'other', title: '其他', root: '#schoolOther', mode: 'single', excludeSelector: '[class*="homepageItem"]', items: [
      { key: 'proficientDevelopmentLanguages', label: '技术开发语言', kind: 'multi_select', transform: 'developmentLanguages', options: developmentLanguageOptions },
      { key: 'otherInformation', label: '其他信息', kind: 'textarea', manualReason: 'no_profile_source', maxLength: 3000 },
      { key: 'informationSource', label: '招聘信息来源', kind: 'select', manualReason: 'no_profile_source', required: true, options: informationSourceOptions },
    ],
  },
  {
    key: 'clause', title: '声明条款', root: '#schoolClause', mode: 'single', items: [
      { key: 'consent', label: '声明条款', kind: 'consent', manualReason: 'user_consent_required' },
    ],
  },
]
const sectionByKey = new Map(sections.map(section => [section.key, section]))
const resumeFileSpec: ItemSpec = { key: 'file', label: '简历附件', kind: 'file', manualReason: 'file_metadata_local_only' }
const resumeFileSection: SectionSpec = { key: 'resumeFile', title: '简历附件', root: '#resumeAnalysis', mode: 'single', items: [resumeFileSpec] }

const clean = (value: unknown) => String(value ?? '').replace(/\s+/g, ' ').trim()
const rawClean = (value: unknown) => String(value ?? '').replace(/\r\n?/g, '\n').trim()
const same = (left: unknown, right: unknown) => normalizeOptionText(clean(left)) === normalizeOptionText(clean(right))
const documentOf = (root: ScanRoot): Document => root.nodeType === 9 ? root as Document : root.ownerDocument!
const scopeOf = (root: ScanRoot): ParentNode => root.nodeType === 9 ? root as Document : root as HTMLElement | ShadowRoot
const optionsOf = (spec: ItemSpec): PageOption[] => (spec.options || []).map(option => ({ id: option.value, label: option.label, value: option.value }))
const unique = <T,>(values: T[]) => [...new Set(values)]

function isApplyUrl(value: string): boolean {
  try {
    const url = new URL(value)
    return url.hostname === applyHost && (url.pathname === applyPath || url.pathname === `${applyPath}/`)
  } catch { return false }
}

function evidence(label: string, signals: string[], optionCount = 0): NonNullable<FieldSnapshot['evidence']> {
  return {
    labelSource: 'adapter',
    labelCandidates: [{ source: 'adapter', text: label }],
    controlSignals: [...signals, `antgroup:options:${optionCount}`].slice(0, 16),
    confidence: 1,
  }
}

function writableRecords(root: ScanRoot): Set<string> {
  const existing = writableRecordsByRoot.get(root)
  if (existing) return existing
  const created = new Set<string>()
  writableRecordsByRoot.set(root, created)
  return created
}

function visibleElement<T extends Element = HTMLElement>(scope: ParentNode, selector: string): T | undefined {
  return [...scope.querySelectorAll<T>(selector)].find(visible)
}

function buttonByText(scope: ParentNode, text: string): HTMLButtonElement | undefined {
  return [...scope.querySelectorAll<HTMLButtonElement>('button')].find(button => visible(button) && !button.disabled && clean(button.textContent) === text)
}

function isEditMode(root: ScanRoot): boolean {
  const scope = scopeOf(root)
  return !!buttonByText(scope, '保存简历') && !!visibleElement(scope, '#schoolPersonalInfo .ant-form-item')
}

function isResumeStep(root: ScanRoot): boolean {
  const scope = scopeOf(root)
  return !!visibleElement(scope, '#resumeWrapper') || !!visibleElement(scope, '#schoolPersonalInfo')
}

function isPreviewMode(root: ScanRoot): boolean {
  return isResumeStep(root) && !isEditMode(root) && !!buttonByText(scopeOf(root), '编辑简历')
}

function isIntentionStep(root: ScanRoot): boolean {
  const scope = scopeOf(root)
  return !!buttonByText(scope, '确认意向并继续') && !!visibleElement(scope, positionCardSelector)
}

function formItemLabel(item: HTMLElement): string {
  const root = item.querySelector<HTMLElement>('.ant-form-item-label')
  if (!root) return ''
  const primary = [...root.querySelectorAll<HTMLElement>('[class*="formItemLabel"]')].find(node => !/Wrap|Tip/i.test(String(node.className)) && clean(node.textContent))
  if (primary) return clean(primary.textContent)
  const clone = root.cloneNode(true) as HTMLElement
  clone.querySelectorAll('[class*="formItemTip"], [class*="tooltip"], .ant-form-item-tooltip, [role="img"]').forEach(node => node.remove())
  return clean(clone.textContent).replace(/[：:]\s*$/, '')
}

function labelMatches(actual: string, expected: string): boolean {
  if (same(actual, expected)) return true
  return expected === '时间' && normalizeOptionText(actual).startsWith(normalizeOptionText('时间'))
}

function formItemRequired(item: HTMLElement): boolean {
  return !!item.querySelector('.ant-form-item-required') || item.querySelector('[aria-required="true"]')?.getAttribute('aria-required') === 'true'
}

function itemByLabel(container: HTMLElement, label: string, excludeSelector?: string): HTMLElement | undefined {
  return [...container.querySelectorAll<HTMLElement>('.ant-form-item')].filter(item => visible(item) && (!excludeSelector || !item.closest(excludeSelector))).find(item => labelMatches(formItemLabel(item), label))
}

function recordNodes(root: ScanRoot, section: SectionSpec): HTMLElement[] {
  const container = scopeOf(root).querySelector<HTMLElement>(section.root)
  if (!container || !visible(container)) return []
  if (section.mode === 'single') return [container]
  return [...container.querySelectorAll<HTMLElement>(section.recordSelector || '[class*="formDynamicItem"]')].filter(visible)
}

function addButtonFor(root: ScanRoot, section: SectionSpec): HTMLButtonElement | undefined {
  if (!section.addLabel) return undefined
  const container = scopeOf(root).querySelector<HTMLElement>(section.root)
  if (!container || !visible(container)) return undefined
  return buttonByText(container, section.addLabel)
}

function controlTypeOf(spec: ItemSpec): FieldSnapshot['controlType'] {
  switch (spec.kind) {
    case 'text': case 'number': case 'phone': return 'text'
    case 'textarea': return 'textarea'
    case 'select': case 'multi_select': return 'select'
    case 'region': case 'school': return 'search_select'
    case 'month_range': return 'date_range'
    case 'file': return 'file'
    case 'consent': return 'consent'
  }
}

function controlInItem(item: HTMLElement, spec: ItemSpec): HTMLElement | undefined {
  if (spec.kind === 'phone') return item.querySelector<HTMLElement>('input.ant-input:not(.ant-select-selection-search-input)') || undefined
  if (spec.kind === 'number') return item.querySelector<HTMLElement>('input.ant-input-number-input') || undefined
  if (spec.kind === 'text') return item.querySelector<HTMLElement>('input.ant-input:not(.ant-select-selection-search-input)') || undefined
  if (spec.kind === 'textarea') return item.querySelector<HTMLElement>('textarea.ant-input') || undefined
  if (spec.kind === 'select' || spec.kind === 'multi_select' || spec.kind === 'region' || spec.kind === 'school') return item.querySelector<HTMLElement>('.ant-select') || undefined
  if (spec.kind === 'month_range') return item.querySelector<HTMLElement>('.ant-form-item-control-input-content') || item
  if (spec.kind === 'file') return item.querySelector<HTMLElement>('.ant-upload') || item
  if (spec.kind === 'consent') return item
  return undefined
}

function unitInRecord(record: HTMLElement, spec: ItemSpec): { item: HTMLElement; element: HTMLElement } | undefined {
  if (spec.idSuffix) {
    const input = [...record.querySelectorAll<HTMLInputElement>('input,textarea')].find(node => node.id.endsWith(spec.idSuffix!))
    const item = input?.closest<HTMLElement>('.ant-form-item') || record
    const element = controlInItem(item, spec)
    return element ? { item, element } : undefined
  }
  const item = itemByLabel(record, spec.label)
  if (!item) return undefined
  const element = controlInItem(item, spec)
  return element ? { item, element } : undefined
}

function selectValues(element: HTMLElement): string[] {
  return [...element.querySelectorAll<HTMLElement>('.ant-select-selection-item, .ant-select-selection-selected-value')]
    .map(node => clean(node.getAttribute('label') || node.getAttribute('title') || node.textContent)).filter(Boolean)
}

function pickerInputs(element: HTMLElement): HTMLInputElement[] {
  return [...element.querySelectorAll<HTMLInputElement>('.ant-picker-input input')]
}

function currentValue(element: HTMLElement, spec: ItemSpec): string {
  if (spec.kind === 'text' || spec.kind === 'textarea' || spec.kind === 'number' || spec.kind === 'phone') return (element as HTMLInputElement | HTMLTextAreaElement).value || ''
  if (spec.kind === 'select' || spec.kind === 'multi_select' || spec.kind === 'region') return selectValues(element).join(' / ')
  if (spec.kind === 'school') return (element.querySelector<HTMLInputElement>('input.ant-select-selection-search-input, input')?.value || '').trim()
  if (spec.kind === 'month_range') {
    const inputs = pickerInputs(element)
    const start = inputs[0]?.value.trim() || ''
    const end = inputs[1]?.value.trim() || ''
    const ongoing = !end && inputs[1]?.getAttribute('placeholder') === '至今'
    return start || end || ongoing ? `${start}~${ongoing ? '至今' : end}` : ''
  }
  if (spec.kind === 'file') return element.querySelectorAll('.ant-upload-list-item').length ? 'file' : ''
  if (spec.kind === 'consent') return [...element.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')].some(input => input.checked) ? 'checked' : ''
  return ''
}

function fieldOccupied(element: HTMLElement, spec: ItemSpec): boolean {
  if (spec.kind === 'month_range') {
    const inputs = pickerInputs(element)
    return inputs.some(input => !!input.value.trim()) || inputs.some(input => input.getAttribute('placeholder') === '至今' && !input.value.trim())
  }
  return !!clean(currentValue(element, spec))
}

function placeholderOf(element: HTMLElement, spec: ItemSpec): string {
  if (spec.kind === 'select' || spec.kind === 'multi_select' || spec.kind === 'region' || spec.kind === 'school') {
    return clean(element.querySelector('.ant-select-selection-placeholder')?.textContent || element.querySelector('input')?.getAttribute('placeholder'))
  }
  if (spec.kind === 'month_range') return pickerInputs(element)[0]?.getAttribute('placeholder') || ''
  return element.getAttribute('placeholder') || ''
}

function disabledControl(element: HTMLElement, item: HTMLElement): boolean {
  return item.classList.contains('ant-form-item-disabled') || item.querySelector('.ant-select-disabled, .ant-picker-disabled') !== null || controlDisabled(element)
}

function scan(root: ScanRoot): { units: Unit[]; fields: FieldSnapshot[]; groups: PageSnapshot['repeatableGroups']; sections: PageSnapshot['sections'] } {
  const scope = scopeOf(root)
  const fields: FieldSnapshot[] = []
  const units: Unit[] = []
  const groups: PageSnapshot['repeatableGroups'] = []
  const outputSections: PageSnapshot['sections'] = []
  const writable = writableRecords(root)

  const resumeUpload = scope.querySelector<HTMLElement>('#resumeAnalysis')
  if (resumeUpload && visible(resumeUpload)) {
    outputSections.push({ sectionId: 'resumeFile', label: '简历附件', canonicalGroup: null })
    const field: FieldSnapshot = {
      fieldId: 'antgroup:resumeFile:0:file', sectionId: 'resumeFile', recordIndex: 0, label: resumeFileSpec.label, controlType: 'file',
      placeholder: '', name: 'resumeFile', ariaLabel: '', required: false, currentValue: '', occupied: false, options: [], editable: false,
      framePath: [], sensitive: false, adapterId: 'ant', evidence: evidence(resumeFileSpec.label, ['antgroup:file', resumeFileSpec.manualReason!], 0),
    }
    fields.push(field)
    units.push({ field, section: resumeFileSection, spec: resumeFileSpec, item: resumeUpload, element: resumeUpload, recordIndex: 0, recordOccupied: false, recordKey: 'resumeFile:0' })
  }

  for (const section of sections) {
    const container = scope.querySelector<HTMLElement>(section.root)
    if (!container || !visible(container)) continue
    outputSections.push({ sectionId: section.key, label: section.title, canonicalGroup: section.canonicalGroup || null })
    if (section.mode === 'records') {
      const records = recordNodes(root, section)
      const candidatesByRecord = records.map((record, recordIndex) => {
        const recordKey = `${section.key}:${recordIndex}`
        const candidates = section.items.flatMap(spec => {
          const found = unitInRecord(record, spec)
          if (!found) return []
          return [{ spec, item: found.item, element: found.element, occupied: fieldOccupied(found.element, spec) }]
        })
        return { record, recordIndex, recordKey, candidates, anyOccupied: candidates.some(candidate => candidate.occupied) }
      })
      // 只有本轮看到时为空或由适配器新增的记录才可写；任何非本轮用户记录都保护整组，避免按 DOM 序号错配。
      const userOwned = candidatesByRecord.some(record => record.anyOccupied && !writable.has(record.recordKey))
      if (!userOwned) candidatesByRecord.forEach(record => writable.add(record.recordKey))
      for (const record of candidatesByRecord) {
        for (const candidate of record.candidates) {
          const { spec, item, element } = candidate
          const options = optionsOf(spec)
          const signals = [
            ...(userOwned ? [occupiedRecord] : []),
            ...(candidate.occupied ? [occupied] : []),
            `antgroup:kind:${spec.kind}`,
            ...(spec.transform ? [`antgroup:transform:${spec.transform}`] : []),
          ]
          const field: FieldSnapshot = {
            fieldId: `antgroup:${section.key}:${record.recordIndex}:${spec.key}`, sectionId: section.key, recordIndex: record.recordIndex,
            label: spec.label, controlType: controlTypeOf(spec), placeholder: placeholderOf(element, spec), name: spec.key,
            ariaLabel: element.getAttribute('aria-label') || '', required: spec.required ?? formItemRequired(item), currentValue: '',
            occupied: candidate.occupied, options, editable: !['file', 'consent'].includes(spec.kind) && !disabledControl(element, item),
            framePath: [], sensitive: !!spec.sensitive, adapterId: 'ant', evidence: evidence(spec.label, signals, options.length),
          }
          fields.push(field)
          units.push({ field, section, spec, item, element, recordIndex: record.recordIndex, recordOccupied: userOwned, recordKey: record.recordKey })
        }
      }
      const add = addButtonFor(root, section)
      groups.push({
        groupId: `antgroup:${section.key}`, sectionId: section.key, label: section.title, canonicalGroup: section.canonicalGroup!,
        recordCount: records.length, addButtonId: add ? `${addPrefix}:${section.key}` : null,
      })
      if (add) {
        const label = clean(add.textContent) || section.addLabel || '添加记录'
        fields.push({
          fieldId: `${addPrefix}:${section.key}`, sectionId: section.key, recordIndex: records.length, label, controlType: 'text',
          placeholder: '', name: section.canonicalGroup || section.key, ariaLabel: '', required: false, currentValue: '', occupied: false,
          options: [], editable: true, framePath: [], sensitive: false, semanticRole: 'add_record', adapterId: 'ant', evidence: evidence(label, ['antgroup:add_record'], 0),
        })
      }
      continue
    }

    const containerItems = [...container.querySelectorAll<HTMLElement>('.ant-form-item')].filter(item => visible(item) && (!section.excludeSelector || !item.closest(section.excludeSelector)))
    const seenItems = new Set<HTMLElement>()
    for (const spec of section.items) {
      if (spec.kind === 'consent') {
        const consentRoot = container
        const checkboxes = [...consentRoot.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')]
        if (!checkboxes.length) continue
        const options: PageOption[] = []
        const field: FieldSnapshot = {
          fieldId: `antgroup:${section.key}:0:${spec.key}`, sectionId: section.key, recordIndex: 0, label: spec.label, controlType: 'consent',
          placeholder: '', name: spec.key, ariaLabel: '', required: false, currentValue: '', occupied: checkboxes.some(input => input.checked), options,
          editable: false, framePath: [], sensitive: false, adapterId: 'ant', evidence: evidence(spec.label, ['antgroup:consent', spec.manualReason || 'user_only_control'], 0),
        }
        fields.push(field)
        units.push({ field, section, spec, item: consentRoot, element: consentRoot, recordIndex: 0, recordOccupied: false, recordKey: `${section.key}:0` })
        continue
      }
      const chosen = itemByLabel(container, spec.label, section.excludeSelector)
      if (!chosen) continue
      const element = controlInItem(chosen, spec)
      if (!element) continue
      seenItems.add(chosen)
      const options = optionsOf(spec)
      const owner = fieldOccupied(element, spec)
      const field: FieldSnapshot = {
        fieldId: `antgroup:${section.key}:0:${spec.key}`, sectionId: section.key, recordIndex: 0, label: spec.label, controlType: controlTypeOf(spec),
        placeholder: placeholderOf(element, spec), name: spec.key, ariaLabel: element.getAttribute('aria-label') || '', required: spec.required ?? formItemRequired(chosen),
        currentValue: '', occupied: owner, options, editable: !['file', 'consent'].includes(spec.kind) && !disabledControl(element, chosen),
        framePath: [], sensitive: !!spec.sensitive, adapterId: 'ant', evidence: evidence(spec.label, [`antgroup:kind:${spec.kind}`, ...(spec.transform ? [`antgroup:transform:${spec.transform}`] : []), ...(owner ? [occupied] : [])], options.length),
      }
      fields.push(field)
      units.push({ field, section, spec, item: chosen, element, recordIndex: 0, recordOccupied: false, recordKey: `${section.key}:0` })
    }
    for (const [index, item] of containerItems.entries()) {
      if (seenItems.has(item)) continue
      const label = formItemLabel(item)
      if (!label) continue
      const control = controlInItem(item, { key: 'unknown', label, kind: 'text' })
      if (!control) continue
      const anyOption = [...item.querySelectorAll<HTMLElement>('.ant-select-item-option')].length
      fields.push({
        fieldId: `antgroup:${section.key}:0:unknown_${index}`, sectionId: section.key, recordIndex: 0, label, controlType: controlTypeOf({ key: 'unknown', label, kind: 'text' }),
        placeholder: placeholderOf(control, { key: 'unknown', label, kind: 'text' }), name: 'unknown', ariaLabel: control.getAttribute('aria-label') || '', required: formItemRequired(item),
        currentValue: '', occupied: !!(control as HTMLInputElement).value, options: [], editable: false, framePath: [], sensitive: false, adapterId: 'ant', evidence: evidence(label, ['antgroup:unknown_field'], anyOption),
      })
    }
  }

  return { units, fields, groups, sections: outputSections }
}

function gateField(fieldId: string, sectionId: string, label: string, options: PageOption[], occupiedValue: boolean): FieldSnapshot {
  return {
    fieldId, sectionId, recordIndex: 0, label, controlType: 'checkbox', placeholder: '', name: 'record_gate', ariaLabel: '', required: sectionId === 'intention',
    currentValue: '', occupied: occupiedValue, options, editable: true, framePath: [], sensitive: false, adapterId: 'ant',
    evidence: evidence(label, [sectionId === 'intention' ? 'antgroup:step_gate' : 'antgroup:edit_gate'], options.length),
  }
}

function capture(root: ScanRoot): PageSnapshot {
  const document = documentOf(root)
  const page = { platform, url: document.URL, hostname: new URL(document.URL).hostname, title: document.title }
  const base = { snapshotVersion: 1 as const, capturedAt: new Date().toISOString(), page, iframes: [] }
  if (isIntentionStep(root)) {
    const cards = [...scopeOf(root).querySelectorAll<HTMLElement>(positionCardSelector)].filter(visible)
    const cityOptions = cards.flatMap(card => [...card.querySelectorAll<HTMLElement>('label.ant-checkbox-wrapper')].filter(visible).map(label => {
      const input = label.querySelector<HTMLInputElement>('input[type="checkbox"]')
      return { id: input?.value || clean(label.textContent), label: clean(label.textContent), value: input?.value || clean(label.textContent) }
    }))
    const deduped = cityOptions.filter((option, index) => cityOptions.findIndex(item => item.id === option.id && item.label === option.label) === index)
    const checked = cards.some(card => [...card.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')].some(input => input.checked))
    return {
      ...base,
      sections: [{ sectionId: 'intention', label: '意向确认', canonicalGroup: null }],
      repeatableGroups: [],
      fields: [gateField(`${gatePrefix}:intention`, 'intention', '确认意向并继续', deduped, checked)],
    }
  }
  if (isResumeStep(root) && isPreviewMode(root)) {
    return {
      ...base,
      sections: [{ sectionId: 'resumeEdit', label: '简历确认', canonicalGroup: null }],
      repeatableGroups: [],
      fields: [gateField(`${gatePrefix}:resumeEdit`, 'resumeEdit', '进入简历编辑', [{ id: 'true', label: '进入简历编辑', value: 'true' }], false)],
    }
  }
  if (!isResumeStep(root)) return { ...base, sections: [], repeatableGroups: [], fields: [] }
  const result = scan(root)
  return { ...base, sections: result.sections, repeatableGroups: result.groups, fields: result.fields }
}

function factText(profile: Profile, path: string, recordIndex = 0): { text: string; source: FillAction['source'] } | undefined {
  const fact = resolveProfileFact(profile, path, recordIndex)
  if (!fact) return undefined
  const value = typeof fact.value === 'string' ? fact.value.trim() : fact.value === null || fact.value === undefined ? '' : String(fact.value).trim()
  return value ? { text: value, source: fact.source } : undefined
}

function stripAdministrativeSuffix(value: string): string {
  return clean(value)
    .replace(/(特别行政区|自治区|自治州|自治县|地区|省|市|盟)$/u, '')
    .replace(/(维吾尔|壮族|回族|藏族|蒙古族|朝鲜族|土家族|苗族|侗族|彝族|傣族|白族|哈尼族|哈萨克族|黎族|傈僳族|佤族|畲族|高山族|拉祜族|水族|东乡族|纳西族|景颇族|柯尔克孜族|土族|达斡尔族|仫佬族|羌族|布朗族|撒拉族|毛南族|仡佬族|锡伯族|阿昌族|普米族|塔吉克族|怒族|乌孜别克族|俄罗斯族|鄂温克族|德昂族|保安族|裕固族|京族|塔塔尔族|独龙族|鄂伦春族|赫哲族|门巴族|珞巴族|基诺族)$/u, '')
    .trim()
}

function regionTokens(value: string): string[] {
  return clean(value).split(/[-/·／\s]+/).map(token => stripAdministrativeSuffix(token)).filter(Boolean)
}

function sameCity(left: string, right: string): boolean {
  const a = normalizeOptionText(stripAdministrativeSuffix(left))
  const b = normalizeOptionText(stripAdministrativeSuffix(right))
  return !!a && a === b
}

function parseTargetCities(value: unknown): string[] {
  const raw = Array.isArray(value) ? value.join('、') : clean(value)
  return raw.split(/[、,，;；/|]+/).map(item => item.trim()).filter(Boolean)
}

function mapNationality(value: string): string | undefined {
  const key = normalizeOptionText(value)
  if (['中国', '中国大陆', '中国内地', '中华人民共和国'].some(item => key === normalizeOptionText(item))) return '中国'
  if (['中国香港', '香港'].some(item => key === normalizeOptionText(item))) return '中国香港'
  if (['中国澳门', '澳门'].some(item => key === normalizeOptionText(item))) return '中国澳门'
  if (['中国台湾', '台湾'].some(item => key === normalizeOptionText(item))) return '中国台湾'
  return undefined
}

function mapDegree(value: string): { value: string; tier: FillAction['mappingTier'] } | undefined {
  const key = normalizeOptionText(value)
  const aliases: Array<[string, string[]]> = [
    ['高中', ['高中']], ['中专', ['中专', '中技']], ['大专', ['大专', '专科', '大学专科']], ['本科', ['本科', '大学本科', '学士']],
    ['硕士', ['硕士', '硕士研究生', '研究生']], ['博士', ['博士', '博士研究生']], ['博士后', ['博士后']], ['其他', ['其他', '其它']],
  ]
  for (const [label, values] of aliases) {
    if (values.some(item => normalizeOptionText(item) === key)) return { value: label, tier: normalizeOptionText(value) === normalizeOptionText(label) ? 'exact' : 'normalized' }
  }
  return undefined
}

function mapRanking(value: string, field: FieldSnapshot): { value: string; tier: FillAction['mappingTier'] } | undefined {
  const labels = field.options.length ? field.options.map(option => option.label) : rankingOptions.map(option => option.label)
  const bucket = matchRankingBucket(value, labels)
  if (!bucket) return undefined
  if (field.options.length && !field.options.some(option => normalizeOptionText(option.label) === normalizeOptionText(bucket.value))) return undefined
  return { value: bucket.value, tier: bucket.tier }
}

function mapLanguageName(value: string): string | undefined {
  const key = normalizeOptionText(value)
  const aliases: Array<[string, string[]]> = [
    ['英语', ['英语', '英文', 'english']], ['德语', ['德语', '德文', 'german']], ['法语', ['法语', '法文', 'french']],
    ['普通话', ['普通话', 'mandarin']], ['韩语', ['韩语', '朝鲜语', 'korean']], ['意大利语', ['意大利语', 'italian']],
    ['西班牙语', ['西班牙语', 'spanish']], ['俄语', ['俄语', 'russian']], ['葡萄牙语', ['葡萄牙语', 'portuguese']],
  ]
  return aliases.find(([, values]) => values.some(item => normalizeOptionText(item) === key))?.[0]
}

function mapLanguageRank(value: string): string | undefined {
  const key = normalizeOptionText(value)
  const aliases: Array<[string, string[]]> = [
    ['入门', ['入门', '一般', '基础', '初级']], ['日常会话', ['日常会话', '良好', '日常', 'conversational']],
    ['商务会话', ['商务会话', '无障碍沟通', '无障碍商务沟通', '熟练', '精通', '流利', 'fluent', 'business']], ['母语', ['母语', '母语者', 'native']],
  ]
  return aliases.find(([, values]) => values.some(item => normalizeOptionText(item) === key))?.[0]
}

function mapCompetitionLevel(value: string): { value: string; tier: FillAction['mappingTier'] } | undefined {
  const key = normalizeOptionText(value)
  if (!key) return undefined
  const aliases: Array<[string, string[]]> = [
    ['国际级', ['国际级', '国际']], ['国家级', ['国家级', '国家', '全国级']], ['省市级', ['省市级', '省级', '市级', '省']],
    ['院校级', ['院校级', '校级', '院级']], ['其他级别', ['其他级别', '其他', '其它']],
  ]
  for (const [label, values] of aliases) if (values.some(item => normalizeOptionText(item) === key)) return { value: label, tier: normalizeOptionText(value) === normalizeOptionText(label) ? 'exact' : 'normalized' }
  return { value: '其他级别', tier: 'fallback_other' }
}

function competitionAward(award: Profile['awards'][number]): boolean {
  return /竞赛|大赛|比赛/i.test(award.type) || (!clean(award.type) && /挑战杯|互联网\+|ACM|ICPC|CCPC|数学建模|蓝桥杯|软件杯|计算机设计|机器人大赛/i.test(award.name))
}

function awardLines(awards: Profile['awards']): string {
  return joinConfirmedLines(awards.flatMap(award => {
    const head = clean(award.name) || clean(award.type)
    if (!head) return []
    const meta = [clean(award.level), clean(award.date)].filter(Boolean).join('，')
    const description = clean(award.description)
    return [`${head}${meta ? `（${meta}）` : ''}${description ? `：${description}` : ''}`]
  }))
}

function portfolioPlatform(value: string): { url: string; platform: string } | undefined {
  const raw = clean(value)
  if (!raw) return undefined
  try {
    const url = new URL(raw)
    if (!['http:', 'https:'].includes(url.protocol)) return undefined
    const host = url.hostname.toLowerCase()
    const platform = host === 'github.com' || host.endsWith('.github.com') ? 'GitHub'
      : host === 'csdn.net' || host.endsWith('.csdn.net') ? 'CSDN'
        : /^scholar\.google\./i.test(host) ? '谷歌学术'
          : /(^|\.)leetcode\.(cn|com)$/i.test(host) ? '力扣'
            : /(^|\.)zhihu\.com$/i.test(host) ? '知乎'
              : /(^|\.)xiaohongshu\.com$/i.test(host) ? '小红书'
                : /(^|\.)nowcoder\.com$/i.test(host) ? '牛客'
                  : /(^|\.)maimai\.cn$/i.test(host) ? '脉脉'
                    : /(^|\.)weibo\.com$/i.test(host) ? '微博'
                      : /(^|\.)instagram\.com$/i.test(host) ? 'Instagram'
                        : /(^|\.)(twitter\.com|x\.com)$/i.test(host) ? 'Twitter'
                          : /(^|\.)facebook\.com$/i.test(host) ? 'Facebook'
                            : /(^|\.)reddit\.com$/i.test(host) ? 'Reddit' : '个人网站'
    return { url: url.href, platform }
  } catch { return undefined }
}

function explicitPaperLevels(paper: Profile['papers'][number]): string[] {
  const text = `${paper.venue} ${paper.submissionChannel}`.toUpperCase()
  const levels: string[] = []
  if (/\bSCI\b/.test(text)) levels.push('SCI')
  if (/\bEI\b/.test(text)) levels.push('EI')
  if (/CCF[\s-]*A/.test(text)) levels.push('CCF-A')
  if (/CCF[\s-]*B/.test(text)) levels.push('CCF-B')
  if (/CCF[\s-]*C/.test(text)) levels.push('CCF-C')
  return unique(levels)
}

function paperStatus(paper: Profile['papers'][number]): string | undefined {
  if (/投稿中|在投|under\s*review|submitted/i.test(paper.submissionChannel)) return '投稿中'
  if (projectCalendarDate(paper.publishedAt, 'date')) return '已发布'
  return undefined
}

function developmentLanguages(profile: Profile): string[] {
  const tokens = clean(profile.basic.skills).split(/[\s,，、;；/|]+/).map(token => normalizeOptionText(token)).filter(Boolean)
  if (!tokens.length) return []
  return developmentLanguageOptions.filter(option => option.label !== '其他' && tokens.includes(normalizeOptionText(option.label))).map(option => option.label)
}

function educationRank(level: string): number {
  const ranks: Record<string, number> = { 高中: 1, 中专: 2, 大专: 3, 本科: 4, 硕士: 5, 博士: 6, 博士后: 7 }
  return ranks[clean(level)] || 0
}

function highestEducation(profile: Profile): PlanContext['highest'] {
  if (!profile.education.length) return undefined
  const rows = profile.education.map((row, index) => ({ row, index, rank: educationRank(row.level || row.degree) }))
  const maxRank = Math.max(...rows.map(item => item.rank))
  let leaders = rows.filter(item => item.rank === maxRank)
  if (leaders.length > 1) {
    const endScore = (row: Profile['education'][number]) => projectCalendarDate(row.end, 'month')?.replace('-', '') || ''
    const maxEnd = leaders.map(item => endScore(item.row)).sort().at(-1) || ''
    leaders = leaders.filter(item => endScore(item.row) === maxEnd)
  }
  return leaders.length === 1 ? { row: leaders[0].row, index: leaders[0].index } : undefined
}

function buildContext(profile: Profile): PlanContext {
  const languageRows = profile.languages.flatMap(row => {
    const label = mapLanguageName(row.name)
    return label ? [{ row, label }] : []
  })
  const homepageRows = profile.portfolio.flatMap(row => {
    const target = portfolioPlatform(row.url)
    return target ? [{ row, url: target.url, platform: target.platform }] : []
  })
  const competitionAwards = profile.awards.filter(competitionAward)
  const honorAwards = profile.awards.filter(award => !competitionAward(award))
  return {
    targetCities: parseTargetCities(resolveProfileFact(profile, 'basic.targetLocations')?.value),
    highest: highestEducation(profile),
    languageRows,
    homepageRows,
    competitionAwards,
    honorAwards,
    competitionText: awardLines(competitionAwards),
    rewardText: awardLines(honorAwards),
    competitionLevels: unique(competitionAwards.map(award => mapCompetitionLevel(award.level)?.value).filter((value): value is string => !!value)),
    developmentLanguages: developmentLanguages(profile),
  }
}

function textWithin(value: string, spec: ItemSpec): { text: string } | { reason: string } {
  const text = spec.kind === 'textarea' ? rawClean(value) : clean(value)
  if (!text) return { reason: 'missing_confirmed_fact' }
  if (spec.maxLength && text.length > spec.maxLength) return { reason: 'value_too_long' }
  if (spec.kind !== 'textarea' && /[\r\n]/.test(text)) return { reason: 'unsupported_control' }
  return { text }
}

function parseGpa(raw: string): { score: string; total?: string } | { reason: string } {
  const value = clean(raw).replace(/／/g, '/')
  if (!value) return { reason: 'missing_confirmed_fact' }
  const pair = /^(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)$/.exec(value)
  const single = /^(\d+(?:\.\d+)?)$/.exec(value)
  if (!pair && !single) return { reason: 'gpa_value_not_page_safe' }
  const score = Number(pair?.[1] || single?.[1])
  const total = pair ? Number(pair[2]) : undefined
  if (!Number.isFinite(score) || score < 0 || score > 9999.99) return { reason: 'gpa_value_not_page_safe' }
  if (total !== undefined && (!Number.isFinite(total) || total < 0 || total > 9999.99 || score > total)) return { reason: 'gpa_value_not_page_safe' }
  return { score: String(score), ...(total === undefined ? {} : { total: String(total) }) }
}

function monthRangeMapped(row: { id?: string; start: string; end: string }, basePath: string): Mapped {
  const startText = clean(row.start)
  const endText = clean(row.end)
  if (!startText) return { reason: 'missing_confirmed_fact' }
  const start = projectCalendarDate(startText, 'month')
  if (!start) return { reason: 'date_precision_insufficient' }
  let end: string
  if (/^(至今|现在|present|now)$/i.test(endText)) end = '至今'
  else if (!endText) return { reason: 'date_range_incomplete' }
  else {
    const parsed = projectCalendarDate(endText, 'month')
    if (!parsed) return { reason: 'date_precision_insufficient' }
    if (start >= parsed) return { reason: 'invalid_date_range' }
    end = parsed
  }
  const source: FillAction['source'] = {
    type: 'derived', path: `${basePath}.start`, inputPaths: [`${basePath}.start`, `${basePath}.end`],
    ...(row.id ? { recordIds: [row.id] } : {}),
  }
  return { value: [start, end], source, mappingTier: 'normalized' }
}

function mappedValue(profile: Profile, section: SectionSpec, spec: ItemSpec, field: FieldSnapshot, ctx: PlanContext): Mapped {
  const index = field.recordIndex
  if (section.key === 'reward') {
    if (spec.transform === 'competitionText' || spec.transform === 'rewardText') {
      const text = spec.transform === 'competitionText' ? ctx.competitionText : ctx.rewardText
      const checked = textWithin(text, spec)
      if ('reason' in checked) return { reason: checked.reason }
      return { value: checked.text, source: { type: 'derived', path: 'awards[]', inputPaths: ['awards[].type', 'awards[].name', 'awards[].level', 'awards[].date', 'awards[].description'] } }
    }
    if (spec.transform === 'competitionLevels') {
      if (!ctx.competitionLevels.length) return { reason: 'missing_confirmed_fact' }
      return { value: ctx.competitionLevels, source: { type: 'derived', path: 'awards[].level', inputPaths: ['awards[].level'] }, mappingTier: 'normalized' }
    }
  }
  if (section.key === 'homepage') {
    const row = ctx.homepageRows[index]
    if (!row) return { reason: 'missing_confirmed_fact' }
    if (spec.transform === 'platformName') return { value: row.platform, source: { type: 'derived', path: 'portfolio[].url', inputPaths: ['portfolio[].url'], ...(row.row.id ? { recordIds: [row.row.id] } : {}) }, mappingTier: row.platform === '个人网站' ? 'normalized' : 'normalized' }
    if (spec.transform === 'homepageURL') {
      const checked = textWithin(row.url, { ...spec, maxLength: 12000 })
      if ('reason' in checked) return { reason: checked.reason }
      return { value: checked.text, source: { type: 'profile', path: 'portfolio[].url', ...(row.row.id ? { recordIds: [row.row.id] } : {}) } }
    }
  }
  if (section.key === 'education' && spec.key === 'isRecommended') {
    const fact = factText(profile, 'education[].postgraduateRecommendation', index)
    if (!fact) return { reason: 'missing_confirmed_fact' }
    const text = clean(fact.text)
    const target = /^(?:是|有|true|yes|y)$/i.test(text) ? '是' : /^(?:否|无|false|no|n)$/i.test(text) ? '否' : undefined
    if (!target) return { reason: 'page_option_not_found' }
    if (field.options.length && !field.options.some(option => same(option.label, target))) return { reason: 'page_option_not_found' }
    return { value: target, source: fact.source, mappingTier: same(text, target) ? 'exact' : 'normalized' }
  }
  if (spec.transform === 'nationality') {
    const fact = factText(profile, 'basic.nationality')
    if (!fact) return { reason: 'missing_confirmed_fact' }
    const target = mapNationality(fact.text)
    if (!target) return { reason: 'page_option_not_found' }
    if (field.options.length && !field.options.some(option => same(option.label, target))) return { reason: 'page_option_not_found' }
    return { value: target, source: fact.source, mappingTier: same(fact.text, target) ? 'exact' : 'normalized' }
  }
  if (spec.transform === 'degree') {
    const fact = factText(profile, 'education[].level', index) || factText(profile, 'education[].degree', index)
    if (!fact) return { reason: 'missing_confirmed_fact' }
    const target = mapDegree(fact.text)
    if (!target) return { reason: 'page_option_not_found' }
    if (field.options.length && !field.options.some(option => same(option.label, target.value))) return { reason: 'page_option_not_found' }
    return { value: target.value, source: fact.source, mappingTier: target.tier }
  }
  if (spec.transform === 'ranking') {
    const fact = factText(profile, 'education[].majorRanking', index)
    if (!fact) return { reason: 'missing_confirmed_fact' }
    const target = mapRanking(fact.text, field)
    if (!target) return { reason: 'page_option_not_found' }
    return { value: target.value, source: fact.source, mappingTier: target.tier }
  }
  if (spec.transform === 'gpaScore' || spec.transform === 'gpaTotal') {
    const row = profile.education[index]
    if (!row) return { reason: 'missing_confirmed_fact' }
    const parsed = parseGpa(row.gpa)
    if ('reason' in parsed) return { reason: parsed.reason }
    if (spec.transform === 'gpaTotal' && !parsed.total) return { reason: 'missing_confirmed_fact' }
    return {
      value: spec.transform === 'gpaTotal' ? parsed.total! : parsed.score,
      source: { type: 'derived', path: 'education[].gpa', inputPaths: ['education[].gpa'], ...(row.id ? { recordIds: [row.id] } : {}) },
    }
  }
  if (spec.transform === 'nationalScholarship') {
    const award = profile.awards.find(item => /国家奖学金/.test(item.name) && !/国家励志奖学金/.test(item.name))
    if (award) return { value: '是', source: { type: 'profile', path: 'awards[].name', ...(award.id ? { recordIds: [award.id] } : {}) } }
    if (profile.confirmedAbsences.includes('awards')) return { value: '否', source: { type: 'derived', path: 'confirmedAbsences', inputPaths: ['confirmedAbsences'] } }
    return { reason: 'no_profile_source' }
  }
  if (spec.transform === 'schoolCity') {
    const row = ctx.highest?.row
    if (!row) return { reason: 'missing_confirmed_fact' }
    const province = clean(row.schoolLocation?.province)
    const city = clean(row.schoolLocation?.city)
    if (!city) return { reason: 'missing_confirmed_fact' }
    return {
      value: province ? [province, city] : [city],
      source: { type: 'derived', path: 'education[].schoolLocation', inputPaths: ['education[].schoolLocation.province', 'education[].schoolLocation.city'], ...(row.id ? { recordIds: [row.id] } : {}) },
      mappingTier: 'normalized',
    }
  }
  if (spec.transform === 'language') {
    const row = ctx.languageRows[index]?.row
    if (!row) return { reason: 'missing_confirmed_fact' }
    const target = mapLanguageName(row.name)
    if (!target) return { reason: 'page_option_not_found' }
    return { value: target, source: { type: 'profile', path: 'languages[].name', ...(row.id ? { recordIds: [row.id] } : {}) }, mappingTier: same(row.name, target) ? 'exact' : 'normalized' }
  }
  if (spec.transform === 'languageRank') {
    const row = ctx.languageRows[index]?.row
    if (!row) return { reason: 'missing_confirmed_fact' }
    const target = mapLanguageRank(row.proficiency)
    if (!target) return { reason: row.proficiency ? 'page_option_not_found' : 'missing_confirmed_fact' }
    return { value: target, source: { type: 'profile', path: 'languages[].proficiency', ...(row.id ? { recordIds: [row.id] } : {}) }, mappingTier: same(row.proficiency, target) ? 'exact' : 'normalized' }
  }
  if (spec.transform === 'paperLevels') {
    const row = profile.papers[index]
    if (!row) return { reason: 'missing_confirmed_fact' }
    const levels = explicitPaperLevels(row)
    if (!levels.length) return { reason: 'no_profile_source' }
    return { value: levels, source: { type: 'derived', path: 'papers[].venue', inputPaths: ['papers[].venue', 'papers[].submissionChannel'], ...(row.id ? { recordIds: [row.id] } : {}) }, mappingTier: 'normalized' }
  }
  if (spec.transform === 'paperStatus') {
    const row = profile.papers[index]
    if (!row) return { reason: 'missing_confirmed_fact' }
    const status = paperStatus(row)
    if (!status) return { reason: 'missing_confirmed_fact' }
    return { value: status, source: { type: 'derived', path: 'papers[].publishedAt', inputPaths: ['papers[].publishedAt', 'papers[].submissionChannel'], ...(row.id ? { recordIds: [row.id] } : {}) }, mappingTier: 'normalized' }
  }
  if (spec.transform === 'developmentLanguages') {
    if (!ctx.developmentLanguages.length) return { reason: 'missing_confirmed_fact' }
    return { value: ctx.developmentLanguages, source: { type: 'derived', path: 'basic.skills', inputPaths: ['basic.skills'] }, mappingTier: 'normalized' }
  }
  if (section.key === 'education' && spec.key === 'time') {
    const row = profile.education[index]
    if (!row) return { reason: 'missing_confirmed_fact' }
    return monthRangeMapped(row, 'education[]')
  }
  if (section.key === 'internship' && spec.key === 'time') {
    const row = profile.internships[index]
    if (!row) return { reason: 'missing_confirmed_fact' }
    return monthRangeMapped(row, 'internships[]')
  }
  if (section.key === 'project' && spec.key === 'time') {
    const row = profile.projects[index]
    if (!row) return { reason: 'missing_confirmed_fact' }
    return monthRangeMapped(row, 'projects[]')
  }
  if (spec.kind === 'phone') {
    const fact = factText(profile, 'basic.phone')
    if (!fact) return { reason: 'missing_confirmed_fact' }
    const code = resolveProfileFact(profile, 'derived.phoneCountryCode')?.value
    if (code !== '+86') return { reason: 'phone_country_code_unsupported' }
    const digits = fact.text.replace(/\D/g, '').replace(/^(?:0086|86)(?=1[3-9]\d{9}$)/, '')
    if (!/^1[3-9]\d{9}$/.test(digits)) return { reason: 'phone_invalid' }
    return { value: digits, source: { type: 'derived', path: 'basic.phone', inputPaths: ['basic.phone'] } }
  }
  if (spec.kind === 'school') {
    if (!spec.path) return { reason: spec.manualReason || 'no_profile_source' }
    const fact = factText(profile, spec.path, index)
    if (!fact) return { reason: 'missing_confirmed_fact' }
    const checked = textWithin(fact.text, spec)
    if ('reason' in checked) return { reason: checked.reason }
    return { value: checked.text, source: fact.source, mappingTier: 'exact' }
  }
  if (spec.kind === 'text' || spec.kind === 'textarea' || spec.kind === 'number') {
    if (!spec.path) return { reason: spec.manualReason || 'no_profile_source' }
    const fact = factText(profile, spec.path, index)
    if (!fact) return { reason: 'missing_confirmed_fact' }
    const checked = textWithin(fact.text, spec)
    if ('reason' in checked) return { reason: checked.reason }
    return { value: checked.text, source: fact.source }
  }
  return { reason: spec.manualReason || 'unsupported_control' }
}

function targetCount(section: SectionSpec, group: PageSnapshot['repeatableGroups'][number], ctx: PlanContext, profile: Profile, protectedGroup: boolean): number {
  if (protectedGroup) return group.recordCount
  const desired = section.key === 'education' ? profile.education.length
    : section.key === 'language' ? ctx.languageRows.length
      : section.key === 'internship' ? profile.internships.length
        : section.key === 'project' ? profile.projects.length
          : section.key === 'paper' ? Math.min(profile.papers.length, section.maxRecords || 10)
            : section.key === 'homepage' ? ctx.homepageRows.length : 0
  const capped = section.maxRecords ? Math.min(desired, section.maxRecords) : desired
  if (!group.addButtonId) return group.recordCount
  return Math.max(group.recordCount, capped)
}

function plan(snapshot: PageSnapshot, profile: Profile): FillPlan {
  const actions: FillAction[] = []
  const manualFields: FillPlan['manualFields'] = []
  const manual = (field: FieldSnapshot, reason: string) => { if (!manualFields.some(item => item.fieldId === field.fieldId)) manualFields.push({ fieldId: field.fieldId, reason }) }
  if (!isApplyUrl(snapshot.page.url)) return { status: 'values_ready', modelMode: 'rules', actions, manualFields }
  const gate = snapshot.fields.find(field => field.fieldId === `${gatePrefix}:intention` || field.fieldId === `${gatePrefix}:resumeEdit`)
  if (gate) {
    const ctx = buildContext(profile)
    if (gate.sectionId === 'intention') {
      if (!gate.occupied && !ctx.targetCities.length) manual(gate, 'target_city_required')
      else actions.push({
        actionId: `gate:${gate.fieldId}`, fieldId: gate.fieldId, type: 'choose_checkbox', value: ctx.targetCities.length ? ctx.targetCities : ['__keep__'],
        source: ctx.targetCities.length ? { type: 'profile', path: 'basic.targetLocations' } : { type: 'rule' }, confidence: 1, purpose: 'record_gate',
      })
    } else {
      actions.push({ actionId: `gate:${gate.fieldId}`, fieldId: gate.fieldId, type: 'choose_checkbox', value: 'true', source: { type: 'rule' }, confidence: 1, purpose: 'record_gate' })
    }
    return { status: 'values_ready', modelMode: 'rules', actions, manualFields }
  }

  const ctx = buildContext(profile)
  const protectedGroups = new Set(snapshot.fields.filter(field => field.evidence?.controlSignals.includes(occupiedRecord)).map(field => field.sectionId))
  const groupBySection = new Map(snapshot.repeatableGroups.map(group => [group.sectionId, group]))
  for (const field of snapshot.fields) {
    if (field.semanticRole) continue
    if (field.sectionId === 'resumeFile') { manual(field, 'file_metadata_local_only'); continue }
    const section = sectionByKey.get(field.sectionId)
    if (!section) { manual(field, 'unsupported_control'); continue }
    const spec = section.items.find(item => item.key === field.fieldId.split(':').at(-1) || item.key === field.name)
    if (!spec) { manual(field, 'unsupported_control'); continue }
    if (field.evidence?.controlSignals.includes(occupiedRecord)) { manual(field, 'existing_record_preserved'); continue }
    if (field.occupied) { manual(field, 'existing_value_preserved'); continue }
    if (!field.editable) { manual(field, spec.manualReason || 'not_editable'); continue }
    if (spec.manualReason) { manual(field, spec.manualReason); continue }
    if (spec.kind === 'file' || spec.kind === 'consent') { manual(field, spec.manualReason || 'user_only_control'); continue }
    const mapped = mappedValue(profile, section, spec, field, ctx)
    if ('reason' in mapped) { manual(field, mapped.reason); continue }
    if (spec.kind === 'select' || spec.kind === 'multi_select') {
      const wanted = Array.isArray(mapped.value) ? mapped.value : [mapped.value]
      if (!wanted.length) { manual(field, 'missing_confirmed_fact'); continue }
      if (field.options.length && wanted.some(value => !field.options.some(option => same(option.label, value)))) { manual(field, 'page_option_not_found'); continue }
      actions.push({
        actionId: `fill:${field.fieldId}`, fieldId: field.fieldId, type: 'select_option', value: Array.isArray(mapped.value) ? mapped.value : mapped.value,
        source: mapped.source, confidence: 1, recordIndex: field.recordIndex, ...(mapped.mappingTier ? { mappingTier: mapped.mappingTier } : {}),
        ...(spec.kind === 'select' ? { expected: { text: String(mapped.value) } } : {}),
      })
      continue
    }
    if (spec.kind === 'month_range') {
      if (!Array.isArray(mapped.value) || mapped.value.length < 2) { manual(field, 'date_range_incomplete'); continue }
      actions.push({ actionId: `fill:${field.fieldId}`, fieldId: field.fieldId, type: 'set_date_range', value: mapped.value, source: mapped.source, confidence: 1, recordIndex: field.recordIndex })
      continue
    }
    if (spec.kind === 'region' || spec.kind === 'school') {
      const wanted = Array.isArray(mapped.value) ? mapped.value : [mapped.value]
      if (!wanted.length || wanted.every(value => !value)) { manual(field, 'missing_confirmed_fact'); continue }
      actions.push({
        actionId: `fill:${field.fieldId}`, fieldId: field.fieldId, type: 'select_option', value: mapped.value, source: mapped.source, confidence: 1,
        recordIndex: field.recordIndex, ...(mapped.mappingTier ? { mappingTier: mapped.mappingTier } : {}),
      })
      continue
    }
    const value = Array.isArray(mapped.value) ? mapped.value.join(' / ') : mapped.value
    actions.push({
      actionId: `fill:${field.fieldId}`, fieldId: field.fieldId, type: 'set_text', value, source: mapped.source, confidence: 1, recordIndex: field.recordIndex,
    })
  }

  for (const field of snapshot.fields) {
    if (field.semanticRole !== 'add_record') continue
    const group = snapshot.repeatableGroups.find(item => item.addButtonId === field.fieldId)
    const section = sectionByKey.get(field.sectionId)
    if (!group || !section) continue
    const target = targetCount(section, group, ctx, profile, protectedGroups.has(section.key))
    if (target <= group.recordCount) continue
    actions.push({
      actionId: `add:${group.groupId}:${group.recordCount}`, fieldId: field.fieldId, type: 'add_record', value: '', source: { type: 'rule' },
      confidence: 1, groupId: group.groupId, recordIndex: group.recordCount, waitFor: 'record_count',
    })
  }
  const recordTasks = snapshot.repeatableGroups.map(group => {
    const section = sectionByKey.get(group.sectionId)!
    return { groupId: group.groupId, canonicalGroup: group.canonicalGroup, targetCount: targetCount(section, group, ctx, profile, protectedGroups.has(section.key)) }
  })
  return { status: 'values_ready', modelMode: 'rules', actions, manualFields, recordTasks }
}

async function closeAntPopups(document: Document, signal?: AbortSignal): Promise<boolean> {
  const view = ownerWindow(document.documentElement)
  const visiblePopups = () => [...document.querySelectorAll<HTMLElement>('.ant-select-dropdown, .ant-picker-dropdown')].filter(element => visible(element) && !element.classList.contains('ant-select-dropdown-hidden') && !element.classList.contains('ant-picker-dropdown-hidden'))
  if (!visiblePopups().length) return true
  const active = document.activeElement as HTMLElement | null
  const keyEvent = { key: 'Escape', code: 'Escape', keyCode: 27, which: 27, bubbles: true, cancelable: true }
  for (const target of [active, document, document.body].filter(Boolean)) {
    try { target!.dispatchEvent(new view.KeyboardEvent('keydown', keyEvent)) } catch { /* older browsers */ }
  }
  active?.blur?.()
  await pause(document.documentElement, 80, signal)
  if (!visiblePopups().length) return true
  const outside = document.body
  for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup']) {
    try {
      const Ctor = type.startsWith('pointer') && typeof view.PointerEvent === 'function' ? view.PointerEvent : view.MouseEvent
      outside.dispatchEvent(new Ctor(type, { bubbles: true, cancelable: true, view, button: 0, clientX: 1, clientY: 1 }))
    } catch { /* ignore */ }
  }
  // AntD 4 plays a close animation and updates the hidden class asynchronously; wait before declaring the popup stuck.
  const deadline = Date.now() + 900
  while (Date.now() < deadline) {
    if (!visiblePopups().length) return true
    await pause(document.documentElement, 60, signal)
  }
  if (visiblePopups().length) {
    const neutral = document.querySelector<HTMLElement>('#resumeWrapper .leftConTitle, #schoolPersonalInfo .leftConTitle, #resumeWrapper h2')
    if (neutral) {
      const rect = neutral.getBoundingClientRect()
      const init = { bubbles: true, cancelable: true, composed: true, view, button: 0, clientX: rect.left + 2, clientY: rect.top + 2 }
      for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) {
        try { neutral.dispatchEvent(new (type.startsWith('pointer') && typeof view.PointerEvent === 'function' ? view.PointerEvent : view.MouseEvent)(type, init)) } catch { /* ignore */ }
      }
      await pause(document.documentElement, 120, signal)
    }
  }
  return !visiblePopups().length
}

async function pause(node: Node, ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) throw new Error('operation_cancelled')
  await new Promise<void>((resolve, reject) => {
    const view = ownerWindow(node)
    const timer = view.setTimeout(() => { if (signal?.aborted) reject(new Error('operation_cancelled')); else resolve() }, ms)
    signal?.addEventListener('abort', () => { view.clearTimeout(timer); reject(new Error('operation_cancelled')) }, { once: true })
  })
}

async function waitFor<T>(node: Node, read: () => T | undefined | false, timeout: number, signal?: AbortSignal): Promise<T | undefined> {
  const start = Date.now()
  do {
    if (signal?.aborted) throw new Error('operation_cancelled')
    const value = read()
    if (value !== false && value !== undefined) return value
    await pause(node, 40, signal)
  } while (Date.now() - start < timeout)
  return undefined
}

function clickElement(element: HTMLElement): void {
  element.scrollIntoView?.({ block: 'center', inline: 'nearest' })
  const view = ownerWindow(element)
  const rect = element.getBoundingClientRect()
  const init = { bubbles: true, cancelable: true, composed: true, view, button: 0, clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2 }
  for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) {
    try {
      const Ctor = type.startsWith('pointer') && typeof view.PointerEvent === 'function' ? view.PointerEvent : view.MouseEvent
      element.dispatchEvent(new Ctor(type, init))
    } catch { /* ignore */ }
  }
}

function visibleDropdowns(document: Document, selector: string): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>(selector)].filter(element => visible(element) && !element.classList.contains('ant-select-dropdown-hidden') && !element.classList.contains('ant-picker-dropdown-hidden'))
}

function nearestPopup(trigger: HTMLElement, selector: string): HTMLElement | undefined {
  const rect = trigger.getBoundingClientRect()
  return visibleDropdowns(documentOf(trigger), selector).sort((left, right) => Math.abs(left.getBoundingClientRect().top - rect.bottom) - Math.abs(right.getBoundingClientRect().top - rect.bottom))[0]
}

async function openSelect(shell: HTMLElement, signal: AbortSignal): Promise<{ popup: HTMLElement; ownsClose: boolean }> {
  const document = documentOf(shell)
  if (!await closeAntPopups(document, signal)) throw new Error('page_popup_blocked')
  const trigger = shell.querySelector<HTMLElement>('.ant-select-selector') || shell
  clickElement(trigger)
  const popup = await waitFor(shell, () => nearestPopup(shell, '.ant-select-dropdown'), 1200, signal)
  if (!popup) throw new Error('popup_not_opened')
  return { popup, ownsClose: true }
}

function optionText(option: HTMLElement): string {
  return clean(option.getAttribute('label') || option.getAttribute('title') || option.textContent)
}

async function findOption(popup: HTMLElement, predicate: (text: string, option: HTMLElement) => boolean, signal: AbortSignal): Promise<HTMLElement | undefined> {
  const options = () => [...popup.querySelectorAll<HTMLElement>(antd4OptionSelector)].filter(visible)
  const direct = options().find(option => predicate(optionText(option), option))
  if (direct) return direct
  const holder = popup.querySelector<HTMLElement>('.rc-virtual-list-holder')
  if (!holder || holder.scrollHeight <= holder.clientHeight) return undefined
  const step = Math.max(80, holder.clientHeight * 0.8)
  for (let top = 0; top <= holder.scrollHeight; top += step) {
    holder.scrollTop = Math.min(top, holder.scrollHeight)
    holder.dispatchEvent(new Event('scroll', { bubbles: true }))
    await pause(holder, 60, signal)
    const found = options().find(option => predicate(optionText(option), option))
    if (found) return found
  }
  return undefined
}

async function chooseAntSelect(unit: Unit, values: string[], signal: AbortSignal): Promise<{ label: string[] }> {
  const multiple = unit.spec.kind === 'multi_select'
  const current = () => selectValues(unit.element)
  if (!multiple && values.length === 1 && same(current()[0], values[0])) return { label: current() }
  let { popup } = await openSelect(unit.element, signal)
  for (const value of values) {
    if (multiple && current().some(item => same(item, value))) continue
    if (!visible(popup)) popup = (await openSelect(unit.element, signal)).popup
    const option = await findOption(popup, text => same(text, value), signal)
    if (!option) { await closeAntPopups(documentOf(unit.element), signal); throw new Error('page_option_not_found') }
    clickElement(option)
    if (multiple) {
      const added = await waitFor(unit.element, () => current().some(item => same(item, value)), 800, signal)
      if (!added) { await closeAntPopups(documentOf(unit.element), signal); throw new Error('write_failed') }
      await pause(unit.element, 80, signal)
    } else {
      await waitFor(unit.element, () => !visible(popup), 800, signal)
    }
  }
  if (multiple && !await closeAntPopups(documentOf(unit.element), signal)) throw new Error('popup_not_closed')
  return { label: current() }
}

function regionMatch(option: HTMLElement, province: string, city: string): boolean {
  const tokens = regionTokens(optionText(option))
  if (!tokens.length || !city) return false
  if (tokens.at(-1) !== city) return false
  if (province && tokens.length >= 2 && tokens[1] !== province) return false
  return true
}

async function chooseRegion(unit: Unit, values: string[], signal: AbortSignal): Promise<{ label: string }> {
  const province = stripAdministrativeSuffix(values.length >= 2 ? values[0] : '')
  const city = stripAdministrativeSuffix(values.length >= 2 ? values[1] : values[0] || '')
  if (!city) throw new Error('missing_confirmed_fact')
  const input = unit.element.querySelector<HTMLInputElement>('input.ant-select-selection-search-input, input')
  if (!input) throw new Error('binding_not_found')
  const document = documentOf(unit.element)
  if (!await closeAntPopups(document, signal)) throw new Error('page_popup_blocked')
  clickElement(input)
  nativeWrite(input, city, false, false)
  let matches: HTMLElement[] = []
  const deadline = Date.now() + 2800
  while (Date.now() < deadline) {
    if (signal.aborted) throw new Error('operation_cancelled')
    const popup = nearestPopup(unit.element, '.ant-select-dropdown')
    if (popup) {
      const options = [...popup.querySelectorAll<HTMLElement>(antd4OptionSelector)].filter(visible)
      matches = options.filter(option => regionMatch(option, province, city))
      if (matches.length) break
    }
    await pause(unit.element, 80, signal)
  }
  if (matches.length > 1) { await closeAntPopups(document, signal); throw new Error('ambiguous_option') }
  if (!matches.length) { await closeAntPopups(document, signal); throw new Error('page_option_not_found') }
  const label = optionText(matches[0])
  clickElement(matches[0])
  const selected = await waitFor(unit.element, () => selectValues(unit.element).some(item => same(item, label)), 1500, signal)
  if (!selected) { await closeAntPopups(document, signal); throw new Error('readback_mismatch') }
  input.blur()
  return { label }
}

async function chooseSchool(unit: Unit, value: string, signal: AbortSignal): Promise<{ label: string }> {
  const input = unit.element.querySelector<HTMLInputElement>('input.ant-select-selection-search-input, input')
  if (!input) throw new Error('binding_not_found')
  const document = documentOf(unit.element)
  if (!await closeAntPopups(document, signal)) throw new Error('page_popup_blocked')
  clickElement(input)
  nativeWrite(input, '', false, false)
  nativeWrite(input, value, false, false)
  const deadline = Date.now() + 2600
  let option: HTMLElement | undefined
  while (Date.now() < deadline) {
    if (signal.aborted) throw new Error('operation_cancelled')
    const popup = nearestPopup(unit.element, '.ant-select-dropdown')
    if (popup) {
      option = [...popup.querySelectorAll<HTMLElement>(antd4OptionSelector)].filter(visible).find(candidate => same(optionText(candidate), value))
      if (option) break
    }
    await pause(unit.element, 80, signal)
  }
  if (!option) { await closeAntPopups(document, signal); throw new Error('page_option_not_found') }
  clickElement(option)
  const selected = await waitFor(unit.element, () => same(currentValue(unit.element, unit.spec), value), 1500, signal)
  if (!selected) { await closeAntPopups(document, signal); throw new Error('readback_mismatch') }
  input.blur()
  return { label: value }
}

async function openPicker(input: HTMLInputElement, signal: AbortSignal): Promise<HTMLElement> {
  const document = documentOf(input)
  if (!await closeAntPopups(document, signal)) throw new Error('page_popup_blocked')
  clickElement(input)
  const popup = await waitFor(input, () => nearestPopup(input, '.ant-picker-dropdown'), 1000, signal)
  if (!popup) throw new Error('popup_not_opened')
  return popup
}

async function chooseMonth(input: HTMLInputElement, value: string, signal: AbortSignal): Promise<void> {
  const [year, month] = value.split('-')
  if (!/^\d{4}$/.test(year || '') || !/^\d{2}$/.test(month || '')) throw new Error('date_precision_insufficient')
  let popup = await openPicker(input, signal)
  const monthCell = () => [...popup.querySelectorAll<HTMLElement>('.ant-picker-cell')].find(cell => cell.getAttribute('title') === value && visible(cell))
  if (!monthCell()) {
    const yearButton = popup.querySelector<HTMLElement>('.ant-picker-year-btn') || popup.querySelector<HTMLElement>('.ant-picker-decade-btn')
    if (!yearButton) { await closeAntPopups(documentOf(input), signal); throw new Error('date_out_of_range') }
    clickElement(yearButton)
    await waitFor(input, () => popup.querySelector('.ant-picker-decade-btn') ? true : false, 600, signal)
    for (let guard = 0; guard < 20; guard++) {
      if (signal.aborted) throw new Error('operation_cancelled')
      const currentYearCell = [...popup.querySelectorAll<HTMLElement>('.ant-picker-cell-in-view')].find(cell => cell.getAttribute('title') === year && visible(cell))
      if (currentYearCell) { clickElement(currentYearCell); break }
      const decadeText = clean(popup.querySelector('.ant-picker-decade-btn')?.textContent)
      const bounds = decadeText.match(/(\d{4})\D+(\d{4})/)
      if (!bounds) { await closeAntPopups(documentOf(input), signal); throw new Error('date_out_of_range') }
      const start = Number(bounds[1])
      const end = Number(bounds[2])
      const nav = popup.querySelector<HTMLElement>(Number(year) < start ? '.ant-picker-header-super-prev-btn' : Number(year) > end ? '.ant-picker-header-super-next-btn' : '')
      if (!nav) { await closeAntPopups(documentOf(input), signal); throw new Error('date_out_of_range') }
      clickElement(nav)
      await pause(input, 140, signal)
    }
    await waitFor(input, () => !!popup.querySelector('.ant-picker-year-btn'), 600, signal)
  }
  const cell = monthCell()
  if (!cell) { await closeAntPopups(documentOf(input), signal); throw new Error('date_out_of_range') }
  clickElement(cell.querySelector<HTMLElement>('.ant-picker-cell-inner') || cell)
  const updated = await waitFor(input, () => input.value === value, 800, signal)
  if (!updated) { await closeAntPopups(documentOf(input), signal); throw new Error('readback_mismatch') }
  await waitFor(input, () => !visible(popup), 800, signal)
}

async function chooseOngoing(input: HTMLInputElement, signal: AbortSignal): Promise<void> {
  const popup = await openPicker(input, signal)
  const link = [...popup.querySelectorAll<HTMLElement>('.ant-picker-footer-extra a, .ant-picker-footer a')].find(node => clean(node.textContent) === '至今')
  if (!link) { await closeAntPopups(documentOf(input), signal); throw new Error('page_option_not_found') }
  clickElement(link)
  const updated = await waitFor(input, () => input.value === '' && input.getAttribute('placeholder') === '至今', 800, signal)
  if (!updated) { await closeAntPopups(documentOf(input), signal); throw new Error('readback_mismatch') }
  await waitFor(input, () => !visible(popup), 800, signal)
}

async function setMonthRange(unit: Unit, values: string[], signal: AbortSignal): Promise<void> {
  const inputs = pickerInputs(unit.element)
  if (inputs.length < 2) throw new Error('unsupported_control')
  if (inputs.some(input => input.value.trim() || input.getAttribute('placeholder') === '至今')) throw new Error('existing_value_preserved')
  await chooseMonth(inputs[0], values[0], signal)
  if (values[1] === '至今') await chooseOngoing(inputs[1], signal)
  else await chooseMonth(inputs[1], values[1], signal)
}

async function addRecord(root: ScanRoot, action: FillAction, signal: AbortSignal): Promise<{ status: 'filled' | 'failed'; verified: boolean; reason: string }> {
  const key = action.fieldId.startsWith(`${addPrefix}:`) ? action.fieldId.slice(addPrefix.length + 1) : ''
  const section = sectionByKey.get(key)
  if (!section) return { status: 'failed', verified: false, reason: 'unsupported_action' }
  const before = recordNodes(root, section).length
  const button = addButtonFor(root, section)
  if (!button) return { status: 'failed', verified: false, reason: 'record_add_unavailable' }
  clickElement(button)
  const after = await waitFor(root as unknown as Node, () => recordNodes(root, section).length > before ? recordNodes(root, section).length : false, 900, signal)
  if (!after) return { status: 'failed', verified: false, reason: 'record_add_unavailable' }
  return { status: 'filled', verified: true, reason: 'verified' }
}

async function executeIntentionGate(root: ScanRoot, action: FillAction, signal: AbortSignal): Promise<{ status: 'filled' | 'failed'; verified: boolean; reason: string }> {
  const document = documentOf(root)
  const cards = [...scopeOf(root).querySelectorAll<HTMLElement>(positionCardSelector)].filter(visible)
  if (!cards.length) return { status: 'failed', verified: false, reason: 'step_gate_unavailable' }
  const targets = (Array.isArray(action.value) ? action.value : [action.value]).map(String).filter(value => value && value !== '__keep__')
  for (const card of cards) {
    const labels = [...card.querySelectorAll<HTMLElement>('label.ant-checkbox-wrapper')].filter(visible)
    if (!labels.length) return { status: 'failed', verified: false, reason: 'step_gate_unavailable' }
    if (labels.some(label => label.querySelector<HTMLInputElement>('input[type="checkbox"]')?.checked)) continue
    let chosen: HTMLElement | undefined
    for (const target of targets) {
      chosen = labels.find(label => sameCity(clean(label.textContent), target))
      if (chosen) break
    }
    if (!chosen) return { status: 'failed', verified: false, reason: 'no_target_city_match' }
    const input = chosen.querySelector<HTMLInputElement>('input[type="checkbox"]')
    if (!input) return { status: 'failed', verified: false, reason: 'target_city_not_selected' }
    input.click()
    const selected = await waitFor(input, () => input.checked, 1000, signal)
    if (!selected) return { status: 'failed', verified: false, reason: 'target_city_not_selected' }
  }
  const continueButton = buttonByText(scopeOf(root), '确认意向并继续')
  if (!continueButton) return { status: 'failed', verified: false, reason: 'step_gate_unavailable' }
  clickElement(continueButton)
  const advanced = await waitFor(root as unknown as Node, () => isEditMode(root) || isPreviewMode(root), 5000, signal)
  if (!advanced) return { status: 'failed', verified: false, reason: 'intention_step_not_advanced' }
  // 未保存简历的账号会先短暂渲染「简历确认」占位态，再自动切到编辑态；等它落定，避免把过渡态当成预览页。
  await waitFor(root as unknown as Node, () => isEditMode(root), 600, signal)
  return { status: 'filled', verified: true, reason: 'verified' }
}

async function executeEditGate(root: ScanRoot, _action: FillAction, signal: AbortSignal): Promise<{ status: 'filled' | 'failed'; verified: boolean; reason: string }> {
  // 过渡态可能在计划执行前已自动进入编辑态，此时直接视为门控完成。
  if (isEditMode(root)) return { status: 'filled', verified: true, reason: 'verified' }
  const deadline = Date.now() + 1500
  let button = buttonByText(scopeOf(root), '编辑简历')
  while (!button && !isEditMode(root) && Date.now() < deadline) {
    await pause(root as unknown as Node, 80, signal)
    button = buttonByText(scopeOf(root), '编辑简历')
  }
  if (isEditMode(root)) return { status: 'filled', verified: true, reason: 'verified' }
  if (!button) return { status: 'failed', verified: false, reason: 'step_gate_unavailable' }
  clickElement(button)
  const entered = await waitFor(root as unknown as Node, () => isEditMode(root), 4000, signal)
  if (!entered) return { status: 'failed', verified: false, reason: 'edit_gate_not_advanced' }
  return { status: 'filled', verified: true, reason: 'verified' }
}

function resolveLive(root: ScanRoot, fieldId: string): Unit | undefined {
  return scan(root).units.find(unit => unit.field.fieldId === fieldId)
}

async function executeField(root: ScanRoot, action: FillAction, signal: AbortSignal): Promise<{ status: 'filled' | 'failed' | 'blocked'; verified: boolean; reason: string; mappingTier?: FillAction['mappingTier']; matchScore?: number; matchMargin?: number; runnerUpLabel?: string }> {
  if (action.type === 'save_record') return { status: 'blocked', verified: false, reason: 'save_not_declared' }
  const unit = resolveLive(root, action.fieldId)
  if (!unit) return { status: 'failed', verified: false, reason: 'binding_not_found' }
  const recordKey = unit.recordKey
  if (unit.section.mode === 'records' && unit.recordOccupied && !writableRecords(root).has(recordKey)) return { status: 'failed', verified: false, reason: 'existing_record_preserved' }
  if (fieldOccupied(unit.element, unit.spec)) return { status: 'failed', verified: false, reason: 'existing_value_preserved' }
  if (!unit.field.editable) return { status: 'failed', verified: false, reason: unit.spec.manualReason || 'not_editable' }
  const values = (Array.isArray(action.value) ? action.value : [action.value]).map(String)
  try {
    if (unit.spec.kind === 'phone') {
      const code = clean(unit.item.querySelector('.ant-input-group-addon .ant-select-selection-item')?.textContent)
      if (code !== '86') return { status: 'failed', verified: false, reason: 'phone_country_code_unsupported' }
      nativeWrite(unit.element as HTMLInputElement, values[0])
    } else if (unit.spec.kind === 'text' || unit.spec.kind === 'textarea' || unit.spec.kind === 'number') {
      nativeWrite(unit.element as HTMLInputElement | HTMLTextAreaElement, values[0])
    } else if (unit.spec.kind === 'select' || unit.spec.kind === 'multi_select') {
      await chooseAntSelect(unit, values, signal)
    } else if (unit.spec.kind === 'region') {
      await chooseRegion(unit, values, signal)
    } else if (unit.spec.kind === 'school') {
      await chooseSchool(unit, values[0], signal)
    } else if (unit.spec.kind === 'month_range') {
      await setMonthRange(unit, values, signal)
    } else {
      return { status: 'failed', verified: false, reason: 'unsupported_action' }
    }
    await pause(unit.element, 100, signal)
    if (!await closeAntPopups(documentOf(root), signal)) return { status: 'failed', verified: false, reason: 'popup_not_closed' }
    if (!verify(root, action)) return { status: 'failed', verified: false, reason: 'readback_mismatch' }
    return { status: 'filled', verified: true, reason: 'verified', ...(action.mappingTier ? { mappingTier: action.mappingTier, matchScore: action.mappingTier === 'normalized' ? 0.98 : 1, matchMargin: 1 } : {}) }
  } catch (error) {
    await closeAntPopups(documentOf(root), signal)
    return { status: 'failed', verified: false, reason: error instanceof Error ? error.message : 'write_failed' }
  }
}

async function execute(root: ScanRoot, action: FillAction, signal: AbortSignal): Promise<{ status: 'filled' | 'failed' | 'blocked'; verified: boolean; reason: string; mappingTier?: FillAction['mappingTier']; matchScore?: number; matchMargin?: number; runnerUpLabel?: string }> {
  if (action.type === 'add_record') return addRecord(root, action, signal)
  if (action.type === 'save_record') return { status: 'blocked', verified: false, reason: 'save_not_declared' }
  if (action.fieldId === `${gatePrefix}:intention`) return executeIntentionGate(root, action, signal)
  if (action.fieldId === `${gatePrefix}:resumeEdit`) return executeEditGate(root, action, signal)
  return executeField(root, action, signal)
}

function verify(root: ScanRoot, action: FillAction): boolean {
  if (action.type === 'add_record') {
    const key = action.fieldId.startsWith(`${addPrefix}:`) ? action.fieldId.slice(addPrefix.length + 1) : ''
    const section = sectionByKey.get(key)
    return !!section && recordNodes(root, section).length >= (action.recordIndex || 0) + 1
  }
  if (action.fieldId === `${gatePrefix}:intention`) return isResumeStep(root)
  if (action.fieldId === `${gatePrefix}:resumeEdit`) return isEditMode(root)
  const unit = resolveLive(root, action.fieldId)
  if (!unit) return false
  const values = (Array.isArray(action.value) ? action.value : [action.value]).map(String)
  if (unit.spec.kind === 'month_range') {
    const inputs = pickerInputs(unit.element)
    if (inputs.length < 2) return false
    if (values[1] === '至今') return inputs[0].value.trim() === values[0] && inputs[1].value === '' && inputs[1].getAttribute('placeholder') === '至今'
    return inputs[0].value.trim() === values[0] && inputs[1].value.trim() === values[1]
  }
  if (unit.spec.kind === 'multi_select') {
    const current = selectValues(unit.element)
    return values.every(value => current.some(item => same(item, value))) && current.length === values.length
  }
  if (unit.spec.kind === 'select') {
    const current = currentValue(unit.element, unit.spec)
    return same(current, values[0]) || sameRankingBucket(values[0], current)
  }
  if (unit.spec.kind === 'region') {
    const province = stripAdministrativeSuffix(values.length >= 2 ? values[0] : '')
    const city = stripAdministrativeSuffix(values.length >= 2 ? values[1] : values[0] || '')
    const tokens = regionTokens(currentValue(unit.element, unit.spec))
    if (!city || tokens.at(-1) !== city) return false
    return !province || tokens.length < 2 || tokens[1] === province
  }
  if (unit.spec.kind === 'number') {
    const current = currentValue(unit.element, unit.spec).trim()
    return current !== '' && Number(current) === Number(values[0])
  }
  if (unit.spec.kind === 'textarea') return sameConfirmedLines(currentValue(unit.element, unit.spec), values[0])
  return currentValue(unit.element, unit.spec) === values[0]
}

function detect(root: ScanRoot): boolean {
  const document = documentOf(root)
  if (!isApplyUrl(document.URL)) return false
  return (isIntentionStep(root) && !!visibleElement(scopeOf(root), positionCardSelector)) || isResumeStep(root)
}

/** 蚂蚁集团校招投递页专用适配器；命中公司路由但结构不符时不降级到通用层。 */
export const antgroupSiteAdapter: SiteAdapter = {
  platform,
  parser,
  refreshAfterWrite: true,
  detect,
  capture,
  plan,
  execute,
  verify,
}
