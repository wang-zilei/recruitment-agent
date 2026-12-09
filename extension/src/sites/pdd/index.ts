/** 拼多多校园招聘简历页：antd v4 + rocket 混合控件按记录采集与保存；不执行上传、门控切换、删除与任何提交。 */
import type { FieldSnapshot, FillAction, FillPlan, PageSnapshot, Profile, RepeatableKey } from '@recruitment/contracts'
import { normalizeOptionText, projectCalendarDate, resolveProfileFact } from '@recruitment/profile'
import { nativeWrite, ownerWindow, visible, type ScanRoot } from '../../dom'
import type { SiteAdapter } from '../site-adapter'

const parser = 'pdd-rocket-v1'
const occupied = 'pdd:existing_value'
const occupiedRecord = 'pdd:existing_record'
const addPrefix = 'pdd:add'
/** 适配器自己新增或写过、仍停在编辑态的记录，允许在后续重采集中继续写。 */
const writableRecordsByRoot = new WeakMap<ScanRoot, Set<string>>()
/** 本轮写过的记录范围；重规划时字段已全部占用，保存动作必须靠它保留。 */
const pendingSaveRecords = new Set<string>()

/** antd 月面板用中文月份名，真实页面没有「9月」这种写法。 */
const monthNames = ['一月', '二月', '三月', '四月', '五月', '六月', '七月', '八月', '九月', '十月', '十一月', '十二月']

type ControlKind = 'text' | 'textarea' | 'ant_select' | 'rocket_select' | 'rocket_multi' | 'cascader' | 'month' | 'radio' | 'file'
type Transform = 'gender' | 'ethnicity' | 'idType' | 'educationLevel' | 'scoreRank' | 'studyMode' | 'languageLevel' | 'address'
type ItemSpec = {
  key: string
  /** 页面 label，去掉冒号后精确匹配。 */
  label: string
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
type SectionSpec = {
  key: string
  title: string
  rootSelector: string
  mode: 'single' | 'records'
  canonicalGroup?: RepeatableKey
  /** 结构入口按钮文案：新增记录或进入编辑态。 */
  entryLabel?: string
  /** 是否允许适配器新增记录；上传必填或无来源的区块不新增。 */
  expandable?: boolean
  /** 记录级保存按钮归属：section 表示区块级，record 表示每条记录各自保存。 */
  saveScope: 'section' | 'record'
  items: ItemSpec[]
}
type Unit = {
  field: FieldSnapshot
  section: SectionSpec
  spec: ItemSpec
  row: HTMLElement
  element: HTMLElement
  recordIndex: number
  recordOccupied: boolean
}
type RowEntry = { row: Record<string, unknown>; collection: string }

const sections: SectionSpec[] = [
  {
    key: 'basic', title: '基本信息', rootSelector: '#basic', mode: 'single', entryLabel: '编辑', saveScope: 'section', items: [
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
  },
  {
    key: 'certificate', title: '个人证书', rootSelector: '#certificate', mode: 'records', canonicalGroup: 'certificates', entryLabel: '添加证书', expandable: false, saveScope: 'record', items: [
      { key: 'certificateName', label: '证书名称', kind: 'text', field: 'name', maxLength: 200 },
      { key: 'certificateFiles', label: '证书附件', kind: 'file', manualReason: 'file_metadata_local_only' },
    ],
  },
  {
    key: 'education', title: '教育经历', rootSelector: '#education', mode: 'records', canonicalGroup: 'education', entryLabel: '添加教育经历', expandable: true, saveScope: 'record', items: [
      { key: 'startDate', label: '开始年月', kind: 'month', field: 'start' },
      { key: 'endDate', label: '毕业年月', kind: 'month', field: 'end' },
      { key: 'school', label: '学校名称', kind: 'rocket_select', field: 'school' },
      { key: 'education', label: '学历', kind: 'ant_select', field: 'level', transform: 'educationLevel' },
      { key: 'speciality', label: '专业名称', kind: 'text', field: 'major', maxLength: 100 },
      { key: 'rank', label: '成绩排名', kind: 'ant_select', field: 'ranking', transform: 'scoreRank' },
      { key: 'college', label: '学院', kind: 'text', field: 'college', maxLength: 100 },
      { key: 'laboratory', label: '实验室', kind: 'text', manualReason: 'no_profile_source' },
      { key: 'degreeType', label: '学历类型', kind: 'ant_select', field: 'studyMode', transform: 'studyMode' },
      { key: 'hasPostgraduateRecommendation', label: '是否保研', kind: 'ant_select', manualReason: 'missing_confirmed_fact' },
      { key: 'hasPreAssociateDegree', label: '是否专转本/专升本/自考本科/持有前置专科学历', kind: 'ant_select', manualReason: 'missing_confirmed_fact' },
      { key: 'hasDeparture', label: '留学期间是否有出境记录', kind: 'ant_select', manualReason: 'missing_confirmed_fact' },
      { key: 'hasOffline', label: '留学期间是否参加线下授课', kind: 'ant_select', manualReason: 'missing_confirmed_fact' },
      { key: 'offlineDuration', label: '线下授课累计时长', kind: 'ant_select', manualReason: 'missing_confirmed_fact' },
    ],
  },
  {
    key: 'language', title: '语言能力', rootSelector: '#language', mode: 'records', canonicalGroup: 'languages', entryLabel: '添加语言能力', expandable: true, saveScope: 'record', items: [
      { key: 'type', label: '语种', kind: 'rocket_select', field: 'name', createDefault: '英语' },
      { key: 'selfAssessmentLevel', label: '等级自评', kind: 'rocket_select', field: 'proficiency', transform: 'languageLevel' },
      { key: 'relatedCertificates', label: '相关证书', kind: 'rocket_multi', field: 'certificate' },
      { key: 'translationExperience', label: '笔译经验', kind: 'rocket_select', manualReason: 'missing_confirmed_fact' },
      { key: 'interpretationExperience', label: '口译经验', kind: 'rocket_select', manualReason: 'missing_confirmed_fact' },
      { key: 'studyOverseaLivingExperience', label: '留学/生活经验', kind: 'rocket_select', manualReason: 'missing_confirmed_fact' },
      { key: 'certificateFiles', label: '证书附件', kind: 'file', manualReason: 'file_metadata_local_only' },
    ],
  },
  {
    key: 'selfAssessment', title: '自我评价', rootSelector: '#selfAssessment', mode: 'single', entryLabel: '添加自我评价', saveScope: 'section', items: [
      { key: 'selfAssessment', label: '自我评价', kind: 'textarea', path: 'selfEvaluation', maxLength: 10000 },
    ],
  },
  {
    key: 'account', title: '社交账号', rootSelector: '#account', mode: 'records', entryLabel: '添加社交账号', expandable: false, saveScope: 'record', items: [
      { key: 'platform', label: '社交平台', kind: 'text', manualReason: 'no_profile_source', maxLength: 100 },
      { key: 'account', label: '用户ID/URL', kind: 'text', manualReason: 'no_profile_source', maxLength: 500 },
    ],
  },
]

const sectionByKey = new Map(sections.map(section => [section.key, section]))

const aliases: Record<string, Record<string, string>> = {
  gender: { 男: '男', 男性: '男', 女: '女', 女性: '女' },
  ethnicity: { 汉: '汉族', 汉族: '汉族', 回: '回族', 回族: '回族', 满: '满族', 满族: '满族', 壮: '壮族', 壮族: '壮族', 苗: '苗族', 苗族: '苗族', 彝: '彝族', 彝族: '彝族', 藏: '藏族', 藏族: '藏族', 蒙: '蒙古族', 蒙古: '蒙古族', 蒙古族: '蒙古族', 维: '维吾尔族', 维吾尔: '维吾尔族', 维吾尔族: '维吾尔族', 朝: '朝鲜族', 朝鲜: '朝鲜族', 朝鲜族: '朝鲜族', 侗: '侗族', 侗族: '侗族', 瑶: '瑶族', 瑶族: '瑶族', 白: '白族', 白族: '白族', 土家: '土家族', 土家族: '土家族', 哈尼: '哈尼族', 哈尼族: '哈尼族', 哈萨克: '哈萨克族', 哈萨克族: '哈萨克族', 傣: '傣族', 傣族: '傣族', 黎: '黎族', 黎族: '黎族', 傈僳: '傈僳族', 傈僳族: '傈僳族', 佤: '佤族', 佤族: '佤族', 畲: '畲族', 畲族: '畲族', 高山: '高山族', 高山族: '高山族', 拉祜: '拉祜族', 拉祜族: '拉祜族', 水: '水族', 水族: '水族', 东乡: '东乡族', 东乡族: '东乡族', 纳西: '纳西族', 纳西族: '纳西族', 景颇: '景颇族', 景颇族: '景颇族', 柯尔克孜: '柯尔克孜族', 柯尔克孜族: '柯尔克孜族', 土: '土族', 土族: '土族', 达斡尔: '达斡尔族', 达斡尔族: '达斡尔族', 仫佬: '仫佬族', 仫佬族: '仫佬族', 羌: '羌族', 羌族: '羌族', 布朗: '布朗族', 布朗族: '布朗族', 撒拉: '撒拉族', 撒拉族: '撒拉族', 毛南: '毛南族', 毛南族: '毛南族', 仡佬: '仡佬族', 仡佬族: '仡佬族', 锡伯: '锡伯族', 锡伯族: '锡伯族', 阿昌: '阿昌族', 阿昌族: '阿昌族', 普米: '普米族', 普米族: '普米族', 塔吉克: '塔吉克族', 塔吉克族: '塔吉克族', 怒: '怒族', 怒族: '怒族', 乌孜别克: '乌孜别克族', 乌孜别克族: '乌孜别克族', 俄罗斯: '俄罗斯族', 俄罗斯族: '俄罗斯族', 鄂温克: '鄂温克族', 鄂温克族: '鄂温克族', 德昂: '德昂族', 德昂族: '德昂族', 保安: '保安族', 保安族: '保安族', 裕固: '裕固族', 裕固族: '裕固族', 京: '京族', 京族: '京族', 塔塔尔: '塔塔尔族', 塔塔尔族: '塔塔尔族', 独龙: '独龙族', 独龙族: '独龙族', 鄂伦春: '鄂伦春族', 鄂伦春族: '鄂伦春族', 赫哲: '赫哲族', 赫哲族: '赫哲族', 门巴: '门巴族', 门巴族: '门巴族', 珞巴: '珞巴族', 珞巴族: '珞巴族', 基诺: '基诺族', 基诺族: '基诺族' },
  idType: { 居民身份证: '身份证', 中国居民身份证: '身份证', 身份证: '身份证', 护照: '护照', 港澳居民来往内地通行证: '港澳居民来往内地通行证', 台湾居民来往大陆通行证: '台湾居民来往大陆通行证', 永久居留证: '永久居留证', 香港身份证: '香港身份证', 澳门身份证: '澳门身份证', 其他: '其他', 其它: '其他' },
  educationLevel: { 博士: '博士', 博士研究生: '博士', 硕士: '硕士', 硕士研究生: '硕士', 研究生: '硕士', 本科: '本科', 大学本科: '本科', 学士: '本科', 大专: '大专', 专科: '大专', 中专: '中专', 高中: '高中', 初中: '初中', 小学: '小学' },
  scoreRank: { '前5%': 'top10%', '前10%': 'top10%', '前10': 'top10%', top10: 'top10%', '前20%': 'top30%', '前30%': 'top30%', '前30': 'top30%', top30: 'top30%', '前50%': 'top50%', '前50': 'top50%', top50: 'top50%', 其他: '其他', 其它: '其他' },
  studyMode: { 全日制统招: '统招全日制', 统招全日制: '统招全日制', 全日制: '统招全日制', 统招非全日制: '统招非全日制', 非全日制: '统招非全日制', 海外及港澳台: '海外及港澳台', 海外: '海外及港澳台', 港澳台: '海外及港澳台', 自考: '自考', 其他: '其他', 其它: '其他' },
  languageLevel: { 母语: '母语者', 母语者: '母语者', 完全专业水平: '完全专业水平', 专业工作水平: '专业工作水平', 工作水平: '工作水平', 有限工作水平: '有限工作水平', 初级: '初级水平', 初级水平: '初级水平' },
}

function documentOf(root: ScanRoot): Document {
  return root.nodeType === 9 ? root as Document : root.ownerDocument!
}

function scopeOf(root: ScanRoot): ParentNode {
  return root.nodeType === 9 ? (root as Document) : (root as HTMLElement | ShadowRoot)
}

function clean(value: string | null | undefined): string {
  return (value || '').replace(/\s+/g, ' ').trim()
}

function same(left: string, right: string): boolean {
  return normalizeOptionText(left) === normalizeOptionText(right)
}

function isResumeUrl(url: string): boolean {
  try {
    const parsed = new URL(url)
    return parsed.hostname === 'careers.pddglobalhr.com' && /^\/campus\/personal-center\/resume-detail\/?$/.test(parsed.pathname)
  } catch { return false }
}

function evidence(label: string, signals: string[]) {
  return { labelSource: 'adapter' as const, labelCandidates: [{ source: 'adapter' as const, text: label }], controlSignals: signals, confidence: 1 }
}

function writableRecords(root: ScanRoot): Set<string> {
  const existing = writableRecordsByRoot.get(root)
  if (existing) return existing
  const created = new Set<string>()
  writableRecordsByRoot.set(root, created)
  return created
}

function sectionRoot(root: ScanRoot, section: SectionSpec): HTMLElement | undefined {
  return scopeOf(root).querySelector<HTMLElement>(section.rootSelector) || undefined
}

function listOf(container: HTMLElement): HTMLElement {
  return container.querySelector<HTMLElement>('[class*="wrapper-education-experience_list"]') || container
}

/** 六个区块共用同一套 CSS 模块类名前缀，记录根只能靠「含标题的可见直接子节点」识别。 */
function recordNodes(root: ScanRoot, section: SectionSpec): HTMLElement[] {
  const container = sectionRoot(root, section)
  if (!container) return []
  return Array.from(listOf(container).children).filter((child): child is HTMLElement => {
    if (!(child instanceof HTMLElement) || !visible(child)) return false
    return !!child.querySelector('[class*="wrapper-education-experience_title"]')
  })
}

function recordEditing(record: HTMLElement): boolean {
  return !!record.querySelector('[class*="wrapper-education-experience_saveBtn"]')
}

function rowElements(scope: HTMLElement): HTMLElement[] {
  return Array.from(scope.querySelectorAll<HTMLElement>('.ant-row.ant-form-item, .rocket-form-field-item')).filter(row => visible(row))
}

function rowLabel(row: HTMLElement): string {
  const label = row.querySelector('.ant-form-item-label, .rocket-form-field-item-label')
  return clean(label?.textContent).replace(/[：:]\s*$/, '')
}

function rowRequired(row: HTMLElement): boolean {
  return !!row.querySelector('.ant-form-item-required, .rocket-form-field-item-required')
}

function controlOf(row: HTMLElement, kind: ControlKind): HTMLElement | undefined {
  if (kind === 'text' || kind === 'textarea') {
    // 手机号这类组合控件里还藏着下拉的搜索输入，必须跳过选择器外壳里的 input。
    const inputs = Array.from(row.querySelectorAll<HTMLElement>('input:not([type="hidden"]):not([type="file"]):not([type="radio"]), textarea'))
    return inputs.find(node => !node.closest('.rocket-select, .ant-select')) || inputs[0]
  }
  if (kind === 'radio') return row.querySelector<HTMLElement>('.ant-radio-group, .rocket-radio-group') || undefined
  if (kind === 'month') return row.querySelector<HTMLElement>('.ant-calendar-picker') || row.querySelector<HTMLElement>('input') || undefined
  if (kind === 'file') return row.querySelector<HTMLElement>('.ant-upload, .rocket-upload, input[type="file"]') || undefined
  return row.querySelector<HTMLElement>('.ant-select, .rocket-select, .ant-cascader') || undefined
}

function firstLineText(item: HTMLElement): string {
  const inner = item.querySelector('div > div') || item.firstElementChild
  return clean(inner?.textContent || item.textContent)
}

/** rocket 选项把标签放在 label 属性里，文本还拼了说明文案，匹配必须优先用属性。 */
function optionLabel(option: HTMLElement): string {
  return clean(option.getAttribute('label') || option.getAttribute('title') || option.textContent)
}

function antSelectValue(shell: HTMLElement): string {
  const node = shell.querySelector<HTMLElement>('.ant-select-selection-selected-value')
  return node ? clean(node.getAttribute('title') || node.textContent) : ''
}

function rocketSelectValues(shell: HTMLElement): string[] {
  return Array.from(shell.querySelectorAll<HTMLElement>('.rocket-select-selection-item'))
    .map(item => clean(item.getAttribute('title') || firstLineText(item)))
    .filter(Boolean)
}

function currentValue(element: HTMLElement, kind: ControlKind): string {
  if (kind === 'text' || kind === 'textarea') return (element as HTMLInputElement | HTMLTextAreaElement).value || ''
  if (kind === 'month') {
    const input = element.querySelector<HTMLInputElement>('input') || (element as HTMLInputElement)
    return input?.value || ''
  }
  if (kind === 'ant_select' || kind === 'cascader') return antSelectValue(element)
  if (kind === 'rocket_select' || kind === 'rocket_multi') return rocketSelectValues(element).join(' / ')
  if (kind === 'radio') {
    const checked = element.querySelector('.ant-radio-wrapper-checked, .rocket-radio-wrapper-checked')
    return clean(checked?.textContent)
  }
  return ''
}

function controlTypeOf(kind: ControlKind): FieldSnapshot['controlType'] {
  switch (kind) {
    case 'text': return 'text'
    case 'textarea': return 'textarea'
    case 'ant_select': return 'select'
    case 'rocket_select': return 'search_select'
    case 'rocket_multi': return 'select'
    case 'cascader': return 'cascade'
    case 'month': return 'month'
    case 'radio': return 'radio'
    case 'file': return 'file'
  }
}

function controlDisabled(element: HTMLElement): boolean {
  if (element.hasAttribute('disabled') || element.getAttribute('aria-disabled') === 'true') return true
  if (element.matches('.ant-select-disabled,.rocket-select-disabled,.ant-input-disabled')) return true
  const inputs = Array.from(element.querySelectorAll<HTMLInputElement>('input:not([type="hidden"]):not([type="file"]),textarea'))
  return inputs.length > 0 && inputs.every(input => input.disabled)
}

/** 结构入口按钮：单记录区块是「编辑/添加」，记录区块是「添加X」。 */
function entryControl(root: ScanRoot, section: SectionSpec): HTMLElement | undefined {
  const container = sectionRoot(root, section)
  if (!container || !section.entryLabel) return undefined
  const wanted = section.entryLabel
  const button = Array.from(container.querySelectorAll<HTMLElement>('button')).find(node => visible(node) && clean(node.textContent).includes(wanted))
  if (button) return button
  // 文案相同的包裹层和叶子节点并存时，取后代最少的那个，避免点在外层容器上。
  return Array.from(container.querySelectorAll<HTMLElement>('span, div'))
    .filter(node => visible(node) && clean(node.textContent) === wanted)
    .sort((left, right) => left.querySelectorAll('*').length - right.querySelectorAll('*').length)[0]
}

function saveControl(scope: HTMLElement, section: SectionSpec): HTMLElement | undefined {
  if (section.saveScope === 'section') {
    return Array.from(scope.querySelectorAll<HTMLElement>('[class*="index_save"], span, button'))
      .find(node => visible(node) && clean(node.textContent) === '保存' && !node.querySelector('span,button')) || undefined
  }
  return Array.from(scope.querySelectorAll<HTMLElement>('[class*="wrapper-education-experience_saveBtn"] span'))
    .find(node => visible(node) && clean(node.textContent) === '保存') || undefined
}

function fieldFor(scope: HTMLElement, spec: ItemSpec): { row: HTMLElement; element: HTMLElement } | undefined {
  for (const row of rowElements(scope)) {
    if (!same(rowLabel(row), spec.label)) continue
    const element = controlOf(row, spec.kind)
    if (element) return { row, element }
  }
  return undefined
}

function scan(root: ScanRoot): { units: Unit[]; fields: FieldSnapshot[]; groups: PageSnapshot['repeatableGroups']; sections: PageSnapshot['sections'] } {
  const units: Unit[] = []
  const fields: FieldSnapshot[] = []
  const groups: PageSnapshot['repeatableGroups'] = []
  const outputSections: PageSnapshot['sections'] = []
  const writable = writableRecords(root)
  for (const section of sections) {
    const container = sectionRoot(root, section)
    if (!container || !visible(container)) continue
    outputSections.push({ sectionId: section.key, label: section.title, canonicalGroup: section.canonicalGroup || null })
    const records = section.mode === 'records' ? recordNodes(root, section) : [container]
    if (section.canonicalGroup) {
      const entry = section.expandable === true ? entryControl(root, section) : undefined
      groups.push({ groupId: `pdd:${section.key}`, sectionId: section.key, label: section.title, canonicalGroup: section.canonicalGroup, recordCount: records.length, addButtonId: entry ? `${addPrefix}:${section.key}` : null })
    }
    for (const [recordIndex, record] of records.entries()) {
      const scope = section.mode === 'records' ? record : container
      const editing = section.mode === 'records' ? recordEditing(record) : !!saveControl(container, section)
      const recordKey = `${section.key}:${recordIndex}`
      // 单记录区块未进入编辑态时只暴露结构入口，避免把展示态文本误报成人工字段。
      if (section.mode === 'single' && !editing) continue
      if (section.mode === 'records' && !editing) {
        // 展示态记录整条保护：只登记字段，不允许写入。
        for (const row of rowElements(scope)) {
          const spec = section.items.find(item => same(rowLabel(row), item.label))
          if (!spec) continue
          fields.push({
            fieldId: `pdd:${section.key}:${recordIndex}:${spec.key}`, sectionId: section.key, recordIndex, label: spec.label,
            controlType: 'readonly', placeholder: '', name: spec.key, ariaLabel: '', required: rowRequired(row), currentValue: '',
            occupied: true, options: [], editable: false, framePath: [], sensitive: !!spec.sensitive, evidence: evidence(spec.label, [occupiedRecord]),
          })
        }
        continue
      }
      const candidates = section.items.flatMap(spec => {
        const found = fieldFor(scope, spec)
        return found ? [{ spec, row: found.row, element: found.element }] : []
      })
      const isDefaultValue = (spec: ItemSpec, value: string) => !!spec.createDefault && same(value, spec.createDefault)
      const anyOccupied = candidates.some(candidate => {
        const value = currentValue(candidate.element, candidate.spec.kind)
        return !!value && !isDefaultValue(candidate.spec, value)
      })
      // 记录级保护只作用于重复记录区块；单记录区块按字段各自判断占用。
      const recordOccupied = section.mode === 'records' && !writable.has(recordKey) && anyOccupied
      if (section.mode === 'records' && editing && !anyOccupied) writable.add(recordKey)
      for (const candidate of candidates) {
        const { spec, row, element } = candidate
        const value = currentValue(element, spec.kind)
        // 页面预置默认值不算占用：单记录区块的表单默认值，以及适配器自己新增记录里的预置语种。
        const occupiedField = !!value && !(isDefaultValue(spec, value) && (section.mode === 'single' || writable.has(recordKey)))
        const signals = [occupiedRecord, occupied].filter((_, index) => index === 0 ? recordOccupied : occupiedField)
        const field: FieldSnapshot = {
          fieldId: `pdd:${section.key}:${recordIndex}:${spec.key}`, sectionId: section.key, recordIndex, label: spec.label,
          controlType: controlTypeOf(spec.kind), placeholder: element.getAttribute('placeholder') || '', name: spec.key,
          ariaLabel: element.getAttribute('aria-label') || '', required: rowRequired(row), currentValue: '', occupied: occupiedField,
          options: [], editable: editing && !['file'].includes(spec.kind) && !controlDisabled(element), framePath: [],
          sensitive: !!spec.sensitive, evidence: evidence(spec.label, signals),
        }
        units.push({ field, section, spec, row, element, recordIndex, recordOccupied })
        fields.push(field)
      }
      const save = editing ? saveControl(scope, section) : undefined
      if (save) {
        fields.push({
          fieldId: `pdd:${section.key}:${recordIndex}:save`, sectionId: section.key, recordIndex, label: '保存',
          controlType: 'text', placeholder: '', name: 'save', ariaLabel: '', required: false, currentValue: '', occupied: false,
          options: [], editable: true, framePath: [], sensitive: false, semanticRole: 'save_record', evidence: evidence('保存', ['pdd:save_record']),
        })
      }
    }
    const entry = entryControl(root, section)
    const entryAvailable = entry && (section.mode === 'records' ? section.expandable === true : true)
    if (entry && entryAvailable) {
      const label = clean(entry.textContent) || section.entryLabel || '添加记录'
      fields.push({
        fieldId: `${addPrefix}:${section.key}`, sectionId: section.key, recordIndex: records.length, label,
        controlType: 'text', placeholder: '', name: section.canonicalGroup || section.key, ariaLabel: '', required: false, currentValue: '', occupied: false,
        options: [], editable: true, framePath: [], sensitive: false, semanticRole: 'add_record', evidence: evidence(label, ['pdd:add_record']),
      })
    }
  }
  return { units, fields, groups, sections: outputSections }
}

function capture(root: ScanRoot): PageSnapshot {
  const result = scan(root)
  const document = documentOf(root)
  return {
    snapshotVersion: 1, capturedAt: new Date().toISOString(),
    page: { platform: 'pdd', url: document.URL, hostname: new URL(document.URL).hostname, title: document.title },
    sections: result.sections, fields: result.fields, repeatableGroups: result.groups, iframes: [],
  }
}

function rowsFor(profile: Profile, section: SectionSpec): RowEntry[] {
  if (section.canonicalGroup === 'education') return profile.education.map(row => ({ row: row as unknown as Record<string, unknown>, collection: 'education' }))
  if (section.canonicalGroup === 'languages') return profile.languages.map(row => ({ row: row as unknown as Record<string, unknown>, collection: 'languages' }))
  if (section.canonicalGroup === 'certificates') return profile.certificates.map(row => ({ row: row as unknown as Record<string, unknown>, collection: 'certificates' }))
  return []
}

/** 附件必填或无来源的区块永不增栏，避免产生无法保存的半成品记录。 */
function targetCount(profile: Profile, section: SectionSpec): number {
  if (!section.canonicalGroup || section.expandable !== true) return 0
  return Math.min(rowsFor(profile, section).length, 10)
}

/** 复用共享的最高学历派生，避免在适配器里复制排序规则。 */
function highestEducation(profile: Profile): Profile['education'][number] | undefined {
  const fact = resolveProfileFact(profile, 'derived.highestSchool')
  const id = fact?.source.recordIds?.[0]
  return id ? profile.education.find(row => row.id === id) : undefined
}

function mapAlias(kind: string, value: string): string | undefined {
  if (!value) return undefined
  const table = aliases[kind]
  if (!table) return undefined
  return table[value] || table[value.replace(/\s+/g, '')] || (Object.values(table).find(target => same(target, value)) as string | undefined)
}

function basicFact(profile: Profile, path: string): string {
  const fact = resolveProfileFact(profile, path)
  return fact ? clean(String(fact.value)) : ''
}

function joinedList(rows: Array<Record<string, unknown>>, keys: string[], limit = 500): string {
  const parts = rows.map(row => keys.map(key => clean(String(row[key] || ''))).filter(Boolean).join(' ')).filter(Boolean)
  return parts.join('；').slice(0, limit)
}

function mappedValue(profile: Profile, section: SectionSpec, spec: ItemSpec, recordIndex: number): { value: string | string[]; source: FillAction['source']; reason?: string } | undefined {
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
    const mapped = mapAlias(spec.transform, raw)
    return mapped ? { value: mapped, source: sourceOf(`${section.canonicalGroup}[].${spec.field}`) } : { value: '', source: sourceOf(`${section.canonicalGroup}[].${spec.field}`), reason: 'page_option_not_found' }
  }
  const value = spec.field ? clean(String(row[spec.field] || '')) : ''
  return value ? { value, source: sourceOf(`${section.canonicalGroup}[].${spec.field}`) } : { value: '', source: sourceOf(`${section.canonicalGroup}[].${spec.field || ''}`), reason: 'missing_confirmed_fact' }
}

function push(actions: FillAction[], field: FieldSnapshot, type: FillAction['type'], value: string | string[], source: FillAction['source'], expected?: string) {
  actions.push({
    actionId: `${type}:${field.fieldId}`, fieldId: field.fieldId, type, value, source, confidence: 1,
    recordIndex: field.recordIndex, ...(expected ? { expected: { text: expected } } : {}),
  })
}

function plan(snapshot: PageSnapshot, profile: Profile): FillPlan {
  const actions: FillAction[] = []
  const manualFields: FillPlan['manualFields'] = []
  const manual = (field: FieldSnapshot, reason: string) => manualFields.push({ fieldId: field.fieldId, reason })
  const plannedScopes = new Set<string>()
  const blockedScopes = new Set<string>()
  for (const field of snapshot.fields) {
    if (field.semanticRole) continue
    const section = sectionByKey.get(field.sectionId)
    if (!section) { manual(field, 'unsupported_control'); continue }
    const spec = section.items.find(item => item.key === field.fieldId.split(':').at(-1))
    if (!spec) { manual(field, 'unsupported_control'); continue }
    const scopeKey = `${field.sectionId}:${field.recordIndex}`
    if (field.evidence?.controlSignals.includes(occupiedRecord)) { manual(field, 'existing_record_preserved'); blockedScopes.add(scopeKey); continue }
    // 页面禁用且已有值的必填字段（例如已绑定手机号）已经满足要求，不阻断保存。
    if (!field.editable) { manual(field, spec.manualReason || 'unsafe_or_unavailable_control'); if (field.required && !field.occupied) blockedScopes.add(scopeKey); continue }
    if (field.occupied) { manual(field, 'existing_value_preserved'); continue }
    if (spec.manualReason) { manual(field, spec.manualReason); if (field.required) blockedScopes.add(scopeKey); continue }
    const mapped = mappedValue(profile, section, spec, field.recordIndex)
    if (!mapped) { manual(field, 'missing_confirmed_fact'); if (field.required) blockedScopes.add(scopeKey); continue }
    if (mapped.reason) { manual(field, mapped.reason); if (field.required) blockedScopes.add(scopeKey); continue }
    const text = Array.isArray(mapped.value) ? mapped.value[0] : mapped.value
    if (spec.kind === 'text' || spec.kind === 'textarea') {
      if (spec.maxLength && text.length > spec.maxLength) { manual(field, 'value_too_long'); if (field.required) blockedScopes.add(scopeKey); continue }
      if (spec.kind !== 'textarea' && /[\r\n]/.test(text)) { manual(field, 'unsupported_control'); if (field.required) blockedScopes.add(scopeKey); continue }
      push(actions, field, 'set_text', mapped.value, mapped.source, text)
    } else if (spec.kind === 'month') push(actions, field, 'set_date', mapped.value, mapped.source, text)
    else if (spec.kind === 'radio') push(actions, field, 'choose_radio', mapped.value, mapped.source, text)
    else if (spec.kind === 'cascader') push(actions, field, 'select_option', mapped.value, mapped.source, Array.isArray(mapped.value) ? mapped.value.join('/') : text)
    else push(actions, field, 'select_option', mapped.value, mapped.source, text)
    plannedScopes.add(scopeKey)
    pendingSaveRecords.add(scopeKey)
  }
  for (const field of snapshot.fields) {
    if (field.semanticRole !== 'save_record') continue
    const scopeKey = `${field.sectionId}:${field.recordIndex}`
    // 只要本轮写过且必填全部可解就保存；字段写完后重规划不再产出写入动作，必须靠 pendingSaveRecords 保留。
    if (!pendingSaveRecords.has(scopeKey) || blockedScopes.has(scopeKey)) continue
    actions.push({
      actionId: `save:${field.fieldId}`, fieldId: field.fieldId, type: 'save_record', value: '',
      source: { type: 'rule' }, confidence: 1, recordIndex: field.recordIndex, groupId: `pdd:${field.sectionId}`,
    })
  }
  for (const field of snapshot.fields) {
    if (field.semanticRole !== 'add_record') continue
    const section = sectionByKey.get(field.sectionId)
    if (!section) continue
    if (section.mode === 'records') {
      const group = snapshot.repeatableGroups.find(item => item.addButtonId === field.fieldId)
      if (!group) continue
      const wanted = targetCount(profile, section)
      if (wanted <= group.recordCount) continue
      // 页面在有编辑态记录时拒绝新增，因此必须先保存完当前记录。
      const editing = snapshot.fields.some(item => item.sectionId === section.key && item.semanticRole === 'save_record')
      if (editing) continue
      actions.push({
        actionId: `add:${group.groupId}:${group.recordCount}`, fieldId: field.fieldId, type: 'add_record', value: '',
        source: { type: 'rule' }, confidence: 1, groupId: group.groupId, recordIndex: group.recordCount, waitFor: 'record_count',
      })
    } else {
      const hasSave = snapshot.fields.some(item => item.sectionId === section.key && item.semanticRole === 'save_record')
      if (hasSave) continue
      actions.push({
        actionId: `add:pdd:${section.key}`, fieldId: field.fieldId, type: 'add_record', value: '',
        source: { type: 'rule' }, confidence: 1, recordIndex: 0, waitFor: 'record_count',
      })
    }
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

async function activate(element: HTMLElement, done: () => boolean, signal: AbortSignal) {
  element.click()
  if (await until(element, done, 500, signal)) return
  pointer(element)
  if (await until(element, done, 900, signal)) return
  throw new Error('option_not_applied')
}

function visiblePopups<T extends HTMLElement>(document: Document, selector: string): T[] {
  return Array.from(document.querySelectorAll<T>(selector)).filter(visible)
}

/** 弹层挂在 body 下，选择离触发点最近的一个，避免命中残留面板。 */
function nearestPopup<T extends HTMLElement>(trigger: HTMLElement, selector: string): T | undefined {
  const document = documentOf(trigger)
  const rect = trigger.getBoundingClientRect()
  return visiblePopups<T>(document, selector)
    .sort((left, right) => Math.abs(left.getBoundingClientRect().top - rect.bottom) - Math.abs(right.getBoundingClientRect().top - rect.bottom))[0]
}

type Live = () => Unit | undefined

async function chooseAntSelect(unit: Unit, value: string, signal: AbortSignal, fresh: Live) {
  const trigger = unit.element.querySelector<HTMLElement>('.ant-select-selection') || unit.element
  pointer(trigger)
  if (!await until(unit.element, () => !!nearestPopup(unit.element, '.ant-select-dropdown'), 1600, signal)) throw new Error('popup_not_opened')
  const popup = nearestPopup(unit.element, '.ant-select-dropdown')!
  const options = Array.from(popup.querySelectorAll<HTMLElement>('.ant-select-dropdown-menu-item')).filter(visible)
  const matches = options.filter(option => same(clean(option.getAttribute('title') || option.textContent), value))
  if (!matches.length) { closePopups(documentOf(unit.element)); throw new Error('page_option_not_found') }
  if (matches.length > 1) { closePopups(documentOf(unit.element)); throw new Error('ambiguous_option') }
  await activate(matches[0], () => { const now = fresh(); return !!now && same(currentValue(now.element, now.spec.kind), value) }, signal)
  await until(unit.element, () => !nearestPopup(unit.element, '.ant-select-dropdown'), 1200, signal)
}

/** rocket-select 的搜索输入在点开后才可写；学校必须点选候选，自由输入不会落值。 */
async function chooseRocketSelect(unit: Unit, values: string[], signal: AbortSignal, fresh: Live) {
  const shell = unit.element
  const trigger = shell.querySelector<HTMLElement>('.rocket-select-selector') || shell
  pointer(trigger)
  const editable = await until(shell, () => {
    const node = shell.querySelector<HTMLInputElement>('.rocket-select-selection-search-input')
    return !!node && !node.readOnly && !node.disabled
  }, 900, signal)
  const searchInput = editable ? shell.querySelector<HTMLInputElement>('.rocket-select-selection-search-input') : undefined
  if (searchInput && values.length === 1) {
    nativeWrite(searchInput, values[0], false, false)
    await pause(shell, 120, signal)
    await until(shell, () => !!nearestPopup(shell, '.rocket-select-dropdown')?.querySelector('.rocket-select-item-option'), 2500, signal)
  }
  const popup = nearestPopup(shell, '.rocket-select-dropdown')
  if (!popup) throw new Error('popup_not_opened')
  for (const value of values) {
    const options = Array.from(popup.querySelectorAll<HTMLElement>('.rocket-select-item-option')).filter(visible)
    const matches = options.filter(option => same(optionLabel(option), value))
    if (!matches.length) { closePopups(documentOf(shell)); throw new Error('page_option_not_found') }
    if (matches.length > 1) { closePopups(documentOf(shell)); throw new Error('ambiguous_option') }
    const target = matches[0]
    target.scrollIntoView({ block: 'center' })
    await activate(target, () => {
      const now = fresh()
      if (!now) return false
      // 多选逐个写入：每次只确认刚点击的这一项，全部写完由 verify 统一回读。
      return rocketSelectValues(now.element).some(item => same(item, value))
    }, signal)
    await pause(shell, 120, signal)
  }
  closePopups(documentOf(shell))
}

async function chooseCascader(unit: Unit, path: string[], signal: AbortSignal, fresh: Live) {
  const shell = unit.element
  const trigger = shell.querySelector<HTMLElement>('.ant-select-selection') || shell
  pointer(trigger)
  if (!await until(shell, () => !!nearestPopup(shell, '.ant-cascader-menus'), 1600, signal)) throw new Error('popup_not_opened')
  for (const segment of path) {
    const menus = nearestPopup(shell, '.ant-cascader-menus')!
    const options = Array.from(menus.querySelectorAll<HTMLElement>('.ant-cascader-menu-item')).filter(visible)
    const matches = options.filter(option => same(clean(option.getAttribute('title') || option.textContent), segment))
    if (!matches.length) { closePopups(documentOf(shell)); throw new Error('page_option_not_found') }
    const target = matches[matches.length - 1]
    target.scrollIntoView({ block: 'center' })
    pointer(target)
    await pause(shell, 180, signal)
  }
  await until(shell, () => { const now = fresh(); return !!now && same(currentValue(now.element, 'cascader'), path.join('/')) }, 1500, signal)
  closePopups(documentOf(shell))
}

/** 年面板一次只显示一个年代，必须按年代箭头逐步逼近目标年份。 */
async function selectPanelYear(container: HTMLElement, year: string, signal: AbortSignal): Promise<boolean> {
  const cells = () => Array.from(container.querySelectorAll<HTMLElement>('.ant-calendar-year-panel-cell'))
  const titles = () => cells().map(cell => cell.getAttribute('title') || '')
  if (titles().includes(year)) return true
  for (let step = 0; step < 12; step++) {
    const numbers = titles().map(Number).filter(Number.isFinite)
    if (!numbers.length) return false
    const nav = container.querySelector<HTMLElement>(Number(year) < Math.min(...numbers) ? '.ant-calendar-year-panel-prev-decade-btn' : '.ant-calendar-year-panel-next-decade-btn')
    if (!nav) return false
    const before = titles().join(',')
    await activate(nav, () => titles().join(',') !== before, signal)
    if (titles().includes(year)) return true
  }
  return false
}

async function chooseMonth(unit: Unit, value: string, signal: AbortSignal, fresh: Live) {
  const [year, month] = value.split('-')
  const shell = unit.element
  const input = shell.querySelector<HTMLInputElement>('input') || (shell as HTMLInputElement)
  const view = ownerWindow(input)
  const rect = input.getBoundingClientRect()
  input.focus()
  for (const type of ['mousedown', 'mouseup', 'click']) input.dispatchEvent(new view.MouseEvent(type, { bubbles: true, cancelable: true, view, button: 0, clientX: rect.left + 8, clientY: rect.top + rect.height / 2 }))
  const opened = await until(shell, () => !!nearestPopup(shell, '.ant-calendar-picker-container'), 1500, signal)
  if (!opened) throw new Error('popup_not_opened')
  const container = nearestPopup(shell, '.ant-calendar-picker-container')!
  const yearTrigger = container.querySelector<HTMLElement>('.ant-calendar-year-select')
  if (yearTrigger) {
    await activate(yearTrigger, () => !!container.querySelector('.ant-calendar-year-panel'), signal)
    if (!await selectPanelYear(container, year, signal)) { closePopups(documentOf(shell)); throw new Error('date_out_of_range') }
    const target = Array.from(container.querySelectorAll<HTMLElement>('.ant-calendar-year-panel-cell')).find(cell => cell.getAttribute('title') === year)
    if (target) await activate(target, () => !container.querySelector('.ant-calendar-year-panel'), signal)
  }
  const monthCells = Array.from(container.querySelectorAll<HTMLElement>('.ant-calendar-month-panel-cell'))
  const monthCell = monthCells.find(cell => clean(cell.getAttribute('title')) === monthNames[Number(month) - 1])
  if (!monthCell) { closePopups(documentOf(shell)); throw new Error('page_option_not_found') }
  const monthTarget = monthCell.querySelector<HTMLElement>('.ant-calendar-month-panel-month') || monthCell
  await activate(monthTarget, () => { const now = fresh(); return !!now && same(currentValue(now.element, 'month'), value) }, signal)
  await until(shell, () => !nearestPopup(shell, '.ant-calendar-picker-container'), 1200, signal)
}

async function chooseRadio(unit: Unit, value: string, signal: AbortSignal, fresh: Live) {
  const wrappers = Array.from(unit.element.querySelectorAll<HTMLElement>('.ant-radio-wrapper, .rocket-radio-wrapper')).filter(visible)
  const matches = wrappers.filter(wrapper => same(clean(wrapper.textContent), value))
  if (!matches.length) throw new Error('page_option_not_found')
  await activate(matches[0], () => { const now = fresh(); return !!now && same(currentValue(now.element, 'radio'), value) }, signal)
}

/** 保存前必须确认本记录必填已解且没有错误态，避免点一次注定失败的保存。 */
function scopeReadyForSave(scope: HTMLElement): boolean {
  for (const row of rowElements(scope)) {
    if (!rowRequired(row)) continue
    if (row.querySelector('.ant-form-explain, .ant-form-item-has-error, .rocket-form-field-item-error')) return false
    // 页面自己禁用且已有值的必填行（例如已绑定手机号）不由适配器负责。
    if (row.querySelector('input[disabled], textarea[disabled], .ant-select-disabled, .rocket-select-disabled')) continue
    const spec = sections.flatMap(section => section.items).find(item => same(rowLabel(row), item.label))
    const element = spec ? controlOf(row, spec.kind) : undefined
    if (!element || !currentValue(element, spec!.kind)) return false
  }
  return true
}

async function addRecord(root: ScanRoot, action: FillAction, signal: AbortSignal) {
  const section = sectionByKey.get(action.fieldId.startsWith(`${addPrefix}:`) ? action.fieldId.slice(addPrefix.length + 1) : '')
  if (!section) return { status: 'failed' as const, verified: false, reason: 'pdd_add_precondition_failed' }
  const container = sectionRoot(root, section)
  const button = container ? entryControl(root, section) : undefined
  if (!container || !button) return { status: 'failed' as const, verified: false, reason: 'record_add_unavailable' }
  const before = section.mode === 'records' ? recordNodes(root, section).length : 0
  const hadSave = !!saveControl(section.mode === 'records' ? container : container, section)
  pointer(button)
  const changed = await until(button, () => {
    if (section.mode === 'records') return recordNodes(root, section).length > before
    return !hadSave && !!saveControl(container, section)
  }, 3000, signal)
  if (!changed) return { status: 'failed' as const, verified: false, reason: 'record_not_added' }
  if (section.mode === 'records') writableRecords(root).add(`${section.key}:${before}`)
  await pause(button, 200, signal)
  return { status: 'filled' as const, verified: true, reason: 'verified' }
}

async function saveRecord(root: ScanRoot, action: FillAction, signal: AbortSignal) {
  const [sectionKey, recordIndexText] = action.fieldId.split(':').slice(1, 3)
  const section = sectionByKey.get(sectionKey)
  const recordIndex = Number(recordIndexText)
  const container = section ? sectionRoot(root, section) : undefined
  if (!section || !container) return { status: 'failed' as const, verified: false, reason: 'record_save_unavailable' }
  const scope = section.mode === 'records' ? recordNodes(root, section)[recordIndex] : container
  if (!scope) return { status: 'failed' as const, verified: false, reason: 'record_save_unavailable' }
  if (!scopeReadyForSave(scope)) return { status: 'failed' as const, verified: false, reason: 'record_required_fields_unresolved' }
  const button = saveControl(scope, section)
  if (!button) return { status: 'failed' as const, verified: false, reason: 'record_save_unavailable' }
  pointer(button)
  const saved = await until(button, () => {
    if (section.mode === 'records') {
      const current = recordNodes(root, section)[recordIndex]
      return !!current && !recordEditing(current)
    }
    return !saveControl(container, section)
  }, 4500, signal)
  if (!saved) return { status: 'failed' as const, verified: false, reason: 'record_not_saved' }
  pendingSaveRecords.delete(`${sectionKey}:${recordIndex}`)
  await pause(button, 280, signal)
  return { status: 'filled' as const, verified: true, reason: 'verified' }
}

async function execute(root: ScanRoot, action: FillAction, signal: AbortSignal) {
  if (signal.aborted) return { status: 'failed' as const, verified: false, reason: 'operation_cancelled' }
  if (action.type === 'add_record') return addRecord(root, action, signal)
  if (action.type === 'save_record') return saveRecord(root, action, signal)
  const unit = resolved(root, action.fieldId)
  if (!unit || !unit.field.editable) return { status: 'failed' as const, verified: false, reason: 'unsafe_or_unavailable_control' }
  if (unit.recordOccupied) return { status: 'failed' as const, verified: false, reason: 'existing_record_preserved' }
  const existing = currentValue(unit.element, unit.spec.kind)
  const isPageDefault = !!unit.spec.createDefault && same(existing, unit.spec.createDefault) && (unit.section.mode === 'single' || writableRecords(root).has(`${unit.section.key}:${unit.recordIndex}`))
  if (existing && !isPageDefault) return { status: 'failed' as const, verified: false, reason: 'existing_value_preserved' }
  const values = Array.isArray(action.value) ? action.value.map(String) : [String(action.value)]
  const fresh: Live = () => resolved(root, action.fieldId)
  const document = documentOf(unit.element)
  try {
    closePopups(document)
    await pause(unit.element, 60, signal)
    if (action.type === 'set_text' && (unit.spec.kind === 'text' || unit.spec.kind === 'textarea')) {
      const element = unit.element as HTMLInputElement | HTMLTextAreaElement
      if (element.maxLength > 0 && values[0].length > element.maxLength) throw new Error('value_too_long')
      nativeWrite(element, values[0])
    } else if (action.type === 'select_option' && unit.spec.kind === 'ant_select') await chooseAntSelect(unit, values[0], signal, fresh)
    else if (action.type === 'select_option' && (unit.spec.kind === 'rocket_select' || unit.spec.kind === 'rocket_multi')) await chooseRocketSelect(unit, values, signal, fresh)
    else if (action.type === 'select_option' && unit.spec.kind === 'cascader') await chooseCascader(unit, values, signal, fresh)
    else if (action.type === 'set_date' && unit.spec.kind === 'month') await chooseMonth(unit, values[0], signal, fresh)
    else if (action.type === 'choose_radio' && unit.spec.kind === 'radio') await chooseRadio(unit, values[0], signal, fresh)
    else throw new Error('unsupported_action')
    await pause(unit.element, 160, signal)
    if (verify(root, action)) return { status: 'filled' as const, verified: true, reason: 'verified' }
    closePopups(document)
    return { status: 'failed' as const, verified: false, reason: 'readback_mismatch' }
  } catch (error) {
    closePopups(document)
    return { status: 'failed' as const, verified: false, reason: error instanceof Error ? error.message : 'write_failed' }
  }
}

function verify(root: ScanRoot, action: FillAction): boolean {
  if (action.type === 'add_record') {
    const section = sectionByKey.get(action.fieldId.startsWith(`${addPrefix}:`) ? action.fieldId.slice(addPrefix.length + 1) : '')
    if (!section) return false
    if (section.mode === 'records') return recordNodes(root, section).length >= (action.recordIndex || 0) + 1
    const container = sectionRoot(root, section)
    return !!container && !!saveControl(container, section)
  }
  if (action.type === 'save_record') {
    const [sectionKey, recordIndexText] = action.fieldId.split(':').slice(1, 3)
    const section = sectionByKey.get(sectionKey)
    const container = section ? sectionRoot(root, section) : undefined
    if (!section || !container) return false
    if (section.mode === 'records') {
      const record = recordNodes(root, section)[Number(recordIndexText)]
      return !!record && !recordEditing(record)
    }
    return !saveControl(container, section)
  }
  const unit = resolved(root, action.fieldId)
  if (!unit) return false
  const values = Array.isArray(action.value) ? action.value.map(String) : [String(action.value)]
  if (unit.spec.kind === 'rocket_multi') {
    const current = rocketSelectValues(unit.element)
    return values.every(value => current.some(item => same(item, value)))
  }
  // 级联回读的是「省/市」全路径，不能只比第一段。
  if (unit.spec.kind === 'cascader') return same(currentValue(unit.element, 'cascader'), values.join('/'))
  return same(currentValue(unit.element, unit.spec.kind), values[0])
}

/** 拼多多校园招聘简历专用适配器；URL 或结构不匹配时不降级到通用层。 */
export const pddSiteAdapter: SiteAdapter = {
  platform: 'pdd',
  parser,
  refreshAfterWrite: true,
  detect: root => {
    const document = documentOf(root)
    if (!isResumeUrl(document.URL)) return false
    const scope = scopeOf(root)
    if (!scope.querySelector('#basic') || !scope.querySelector('#education')) return false
    if (!scope.querySelector('[class*="divider-title_title"]')) return false
    return !!scope.querySelector('[class*="index_edit"], [class*="addBtn"]')
  },
  capture,
  plan,
  execute,
  verify,
  dispose: root => { writableRecordsByRoot.delete(root); pendingSaveRecords.clear() },
}
