/** 阿里巴巴校园招聘简历：按记录卡采集结构，用已验证的 Next.js 控件写入器逐字段回读。 */
import type { FieldSnapshot, FillAction, FillPlan, PageSnapshot, Profile } from '@recruitment/contracts'
import { groupLabels, isOptionMatch, joinConfirmedLines, matchOption, normalizeOptionText, projectCalendarDate, resolveProfileFact, sameConfirmedLines } from '@recruitment/profile'
import { labelText, ownerWindow, visible, type ScanRoot } from '../../dom'
import { forbiddenControl } from '../../safety'
import type { SiteAdapter } from '../site-adapter'

const resumeUrl = 'https://campus-talent.alibaba.com/personal/resume'
const parser = 'alibaba-atlantis-v2'
const occupied = 'alibaba:existing_value'
const fieldLimit = 400
const userOnly = new Set<FieldSnapshot['controlType']>(['file', 'captcha', 'consent', 'readonly'])
const uploadSection = '#resumeUpload,#attachmentUpload'
const overlaySelector = 'body > div.next-overlay-wrapper'
const leftPanel = '.next-range-picker-panel-body > div.next-calendar-panel:nth-child(1)'
const rightPanel = '.next-range-picker-panel-body > div.next-calendar-panel:nth-child(2)'
const consentLabel = '声明或同意（需本人处理）'
const fileLabel = '简历附件'
const unknownLabel = '未标注控件'
/** 允许离开页面的行标签白名单；其它标签只登记为未标注控件。 */
const siteLabels = new Set([
  '姓名', '国家/地区', '身份证号', '手机', '邮箱', '家庭所在城市', '学校所在城市',
  '学历', '时间', '学校全称', '所在院系', '专业类别', '专业', '实验室', '导师', 'GPA成绩',
  '是否获得国家奖学金', '该学历是否为交换生', '毕业时间', '研究方向', 'Github', '会议/期刊',
  '等级', '是否第一、二或通讯作者', '是否为主会论文', '语言能力', '公司或组织名称', '至今',
  '职位或职责', '工作描述', '大赛经历', '奖励与荣誉', '招聘信息来源',
])

const sections = [
  { sectionId: 'personalInfo', label: '个人信息', canonicalGroup: 'basic' },
  { sectionId: 'educationInfo', label: '教育情况', canonicalGroup: 'education' },
  { sectionId: 'experienceInfo', label: '实习/项目经历', canonicalGroup: 'internships' },
  { sectionId: 'otherInfo', label: '其他信息', canonicalGroup: null },
] as const

/** 已从真实页面取证的下拉选项标题；远程搜索型下拉不在此列。 */
const nationalityOptions = ['中国大陆', '中国香港', '中国澳门', '中国台湾', '外籍']
const degreeOptions = ['本科', '硕士', '博士', '博士后', '其他', '大专', '中专', '高中']
const authorOrderOptions = ['一作/共一', '二作', '通讯作者', '其他']
const languageOptions = ['英语', '德语', '法语', '普通话', '韩语', '意大利语', '西班牙语', '俄语', '葡萄牙语', '日语', '越南语', '阿拉伯语', '印地语', '马来语', '土耳其语', '波斯语']
const languageRankOptions = ['入门', '一般', '熟练', '精通']

type Writer = 'text' | 'textarea' | 'select' | 'remote' | 'range' | 'checkbox' | 'derived' | 'unsupported'
type Spec = {
  label: string
  writer: Writer
  path?: string
  options?: readonly string[]
  alias?: string
  multiple?: boolean
  region?: boolean
  /** 全局字段取最高学历记录（学校所在城市、研究方向）。 */
  highest?: boolean
  /** 首选来源为空时的兜底路径（家庭所在城市：籍贯优先，现居地兜底）。 */
  fallback?: string
  /** 记录来源是合并后的经历行。 */
  experience?: boolean
  /** 由奖项拼装出的文本域。 */
  awards?: 'competition' | 'reward'
}

/** 字段目录：路径对齐 portal.js 里 resumeData / payload 的真实字段名。 */
const specs: Record<string, Record<string, Spec>> = {
  personalInfo: {
    name: { label: '姓名', writer: 'text', path: 'basic.fullName' },
    nationality: { label: '国家/地区', writer: 'select', path: 'basic.nationality', options: nationalityOptions, alias: 'nationality' },
    idCard: { label: '身份证号', writer: 'text', path: 'basic.idNumber' },
    mobile: { label: '手机区号', writer: 'unsupported' },
    phone: { label: '手机', writer: 'text', path: 'basic.phone' },
    email: { label: '邮箱', writer: 'text', path: 'basic.email' },
    familyCity: { label: '家庭所在城市', writer: 'remote', path: 'basic.nativePlace.city', fallback: 'basic.currentLocation.city', region: true },
    schoolCity: { label: '学校所在城市', writer: 'remote', path: 'education[].schoolLocation.city', region: true, highest: true },
  },
  educationInfo: {
    topDegree: { label: '学历', writer: 'select', path: 'education[].level', options: degreeOptions, alias: 'degree' },
    timeRange: { label: '时间', writer: 'range', path: 'education[].start' },
    school: { label: '学校全称', writer: 'remote', path: 'education[].school' },
    academy: { label: '所在院系', writer: 'text', path: 'education[].college' },
    majorCategory: { label: '专业类别', writer: 'remote', path: 'education[].majorCategory' },
    major: { label: '专业', writer: 'remote', path: 'education[].major' },
    laboratory: { label: '实验室', writer: 'remote', path: 'education[].laboratory' },
    tutor: { label: '导师', writer: 'text', path: 'education[].tutorName' },
    gpaScore: { label: 'GPA成绩', writer: 'text', path: 'education[].gpa' },
    hasNationalScholarship: { label: '是否获得国家奖学金', writer: 'unsupported' },
    isExchangeStudent: { label: '该学历是否为交换生', writer: 'unsupported' },
    researchField: { label: '研究方向', writer: 'remote', path: 'education[].researchDirection', multiple: true, highest: true },
    github: { label: 'Github', writer: 'unsupported' },
    paper: { label: '会议/期刊', writer: 'remote', path: 'papers[].venue' },
    level: { label: '等级', writer: 'derived' },
    isMainAuthor: { label: '是否第一、二或通讯作者', writer: 'select', path: 'papers[].authorOrder', options: authorOrderOptions, alias: 'author' },
    isMainPaper: { label: '是否为主会论文', writer: 'unsupported' },
    language: { label: '语言能力', writer: 'select', path: 'languages[].name', options: languageOptions },
    languageRank: { label: '语言等级', writer: 'select', path: 'languages[].proficiency', options: languageRankOptions, alias: 'rank' },
  },
  experienceInfo: {
    name: { label: '公司或组织名称', writer: 'text', experience: true },
    timeRange: { label: '时间', writer: 'range', experience: true },
    timeRangeToPresent: { label: '至今', writer: 'checkbox', experience: true },
    responsibility: { label: '职位或职责', writer: 'text', experience: true },
    description: { label: '工作描述', writer: 'textarea', experience: true },
    competitionsExp: { label: '大赛经历', writer: 'textarea', awards: 'competition' },
    reward: { label: '奖励与荣誉', writer: 'textarea', awards: 'reward' },
  },
  otherInfo: {
    otherInformation: { label: '自我评价或其它补充信息', writer: 'textarea', path: 'selfEvaluation' },
    informationSource: { label: '招聘信息来源', writer: 'unsupported' },
  },
}

/** Web 简历常见写法 → 页面选项标签；只做同义收敛，不改事实。 */
const valueAliases: Record<string, Record<string, string>> = {
  'nationality': { '中国': '中国大陆', '中国大陆': '中国大陆', '中国香港': '中国香港', '中国澳门': '中国澳门', '中国台湾': '中国台湾', '外籍': '外籍' },
  'degree': {
    '本科': '本科', '大学本科': '本科', '学士': '本科', '硕士': '硕士', '硕士研究生': '硕士', '博士': '博士', '博士研究生': '博士',
    '博士后': '博士后', '大专': '大专', '专科': '大专', '中专': '中专', '高中': '高中', '其他': '其他',
  },
  'author': {
    '第一作者': '一作/共一', '共同第一作者': '一作/共一', '共一': '一作/共一', '一作': '一作/共一', '一作/共一': '一作/共一',
    '第二作者': '二作', '二作': '二作', '通讯作者': '通讯作者', '通信作者': '通讯作者', '其他': '其他',
  },
  'rank': { 入门: '入门', '一般': '一般', '熟练': '熟练', '精通': '精通' },
}

function aliasOf(kind: string | undefined, raw: string): string {
  const trimmed = raw.trim()
  if (!kind) return trimmed
  return valueAliases[kind]?.[trimmed] || trimmed
}

type UnitKind = 'text' | 'textarea' | 'select' | 'range' | 'checkbox' | 'consent' | 'file' | 'readonly'
type Unit = {
  fieldId: string
  sectionId: string
  key: string
  group: string | null
  recordIndex: number
  kind: UnitKind
  controlType: FieldSnapshot['controlType']
  required: boolean
  label: string
  row?: Element
  element?: HTMLElement
  select?: Element
  triggers?: HTMLInputElement[]
}

type TextControl = HTMLInputElement | HTMLTextAreaElement

const failed = (reason: string) => ({ status: 'failed' as const, verified: false, reason })
const blocked = (reason: string) => ({ status: 'blocked' as const, verified: false, reason })
const filled = () => ({ status: 'filled' as const, verified: true, reason: 'verified' })

function ownerDocument(root: ScanRoot): Document {
  return root.nodeType === 9 ? root as Document : root.ownerDocument!
}

function keyOf(name: string): string {
  return name.replace(/^tfitem_\d+\./, '')
}

function specFor(sectionId: string, key: string): Spec | undefined {
  return specs[sectionId]?.[key]
}

function sectionOf(node: Element): string {
  return node.closest('#personalInfo,#educationInfo,#experienceInfo,#otherInfo')?.id || 'otherInfo'
}

function groupOf(container: Element | null): string | null {
  if (!container) return null
  if (/educations/.test(container.className)) return 'education'
  if (/paperLevelList/.test(container.className)) return 'papers'
  if (/languageList/.test(container.className)) return 'languages'
  return container.closest('#experienceInfo') ? 'internships' : null
}

/** 记录卡按 DOM 顺序编号；tfitem_N 是全局计数器，不能当作记录序号。 */
function recordOf(row: Element): { group: string | null; index: number } {
  const tiled = row.closest('.table-field-tiled-item')
  if (!tiled) return { group: null, index: 0 }
  const container = tiled.closest('.deep-table-form-field')
  const items = container ? [...container.querySelectorAll('.table-field-tiled-item')] : [tiled]
  return { group: groupOf(container), index: Math.max(0, items.indexOf(tiled)) }
}

function resumeForm(root: ScanRoot): Element | undefined {
  let url: URL
  try { url = new URL(ownerDocument(root).URL) } catch { return }
  if (`${url.origin}${url.pathname}` !== resumeUrl) return
  const forms = [...root.querySelectorAll('.resume-form')]
  if (root.nodeType === 1 && (root as HTMLElement).matches('.resume-form')) forms.push(root as HTMLElement)
  if (forms.length !== 1 || !visible(forms[0])) return
  const form = forms[0]
  return sections.slice(0, 3).every(({ sectionId }) => {
    const matches = form.querySelectorAll(`:scope > #${sectionId}`)
    return matches.length === 1 && !!matches[0].querySelector('form.next-form .next-form-item-control')
  }) ? form : undefined
}

function selectControlType(select: Element): FieldSnapshot['controlType'] {
  return select.classList.contains('next-select-tag') || select.classList.contains('next-has-search') ? 'search_select' : 'select'
}

/** Next.js 下拉的真实值在 .next-select-values 内，input.value 永远是空串。 */
function selectValues(select: Element): string[] {
  const tags = [...select.querySelectorAll<HTMLElement>('.next-tag-body')]
    .map(node => node.getAttribute('label') || node.getAttribute('title') || node.parentElement?.getAttribute('title') || node.textContent?.trim() || '')
    .filter(Boolean)
  if (tags.length) return tags
  return [...select.querySelectorAll('.next-select-values em')].map(node => node.getAttribute('label') || node.getAttribute('title') || node.textContent?.trim() || '').filter(Boolean)
}

function occupiedValue(unit: Unit): boolean {
  if (unit.kind === 'text' || unit.kind === 'textarea') return (unit.element as TextControl).value.trim() !== ''
  if (unit.kind === 'select') return selectValues(unit.select!).length > 0
  if (unit.kind === 'range') return unit.triggers!.some(input => input.value.trim() !== '')
  if (unit.kind === 'checkbox') return (unit.element as HTMLInputElement).checked
  return false
}

function labelFor(sectionId: string, key: string, raw: string): string {
  const spec = specFor(sectionId, key)
  if (spec) return spec.label
  const cleaned = raw.replace(/^\*\s*/, '').replace(/[：:]$/, '').trim()
  return cleaned || unknownLabel
}

function units(form: Element): Unit[] {
  const output: Unit[] = []
  const seen = new Set<string>()
  // 重复 ID 会让写入落到错误控件上，这类行一律降级为只读。
  const idCounts = new Map<string, number>()
  for (const node of form.querySelectorAll('[id]')) idCounts.set(node.id, (idCounts.get(node.id) || 0) + 1)
  const duplicated = (id: string | null | undefined) => !!id && idCounts.get(id) !== 1
  const push = (unit: Unit) => {
    if (seen.has(unit.fieldId) || output.length >= fieldLimit) return
    seen.add(unit.fieldId)
    output.push(unit)
  }
  for (const row of form.querySelectorAll('.next-form-item')) {
    const labelNode = row.querySelector(':scope > .next-form-item-label > label')
    if (!labelNode || !visible(row)) continue
    const forId = labelNode.getAttribute('for') || ''
    const sectionId = sectionOf(row)
    const { group, index } = recordOf(row)
    const required = labelNode.hasAttribute('required')
    const raw = labelText(labelNode)
    const base = { sectionId, group, recordIndex: index, required, row }

    if (row.querySelector('.next-range-picker-trigger')) {
      const triggers = [...row.querySelectorAll<HTMLInputElement>('.next-range-picker-trigger input')]
      if (triggers.length !== 2) continue
      const key = keyOf(forId)
      push({ ...base, fieldId: `alibaba:${sectionId}:${forId}`, key, kind: 'range', controlType: 'date_range', label: labelFor(sectionId, key, raw), triggers })
      continue
    }

    const checkbox = row.querySelector<HTMLInputElement>('input[type="checkbox"]')
    if (checkbox) {
      const name = forId || checkbox.id
      const key = keyOf(name)
      const consent = !!row.closest('.resume-footer')
      push({ ...base, fieldId: `alibaba:${sectionId}:${name}`, key, kind: consent ? 'consent' : 'checkbox', controlType: consent ? 'consent' : 'checkbox', label: consent ? consentLabel : labelFor(sectionId, key, raw), element: checkbox })
      continue
    }

    for (const select of row.querySelectorAll('.next-select')) {
      if (select.parentElement?.closest('.next-select')) continue
      const input = select.querySelector<HTMLInputElement>('input')
      if (!input) continue
      const name = input.id || forId
      const key = keyOf(name)
      const derived = specFor(sectionId, key)?.writer === 'derived'
      const disabled = input.matches(':disabled') || input.getAttribute('aria-disabled') === 'true'
      const blocked = derived || disabled || forbiddenControl(input, labelFor(sectionId, key, raw)) || duplicated(input.id)
      push({ ...base, fieldId: `alibaba:${sectionId}:${name}`, key, kind: blocked ? 'readonly' : 'select', controlType: blocked ? 'readonly' : selectControlType(select), label: labelFor(sectionId, key, raw), element: input, select })
    }

    for (const textarea of row.querySelectorAll('textarea')) {
      if (textarea.closest('.next-select')) continue
      const name = textarea.id || forId
      const key = keyOf(name)
      const blocked = textarea.readOnly || textarea.matches(':disabled') || textarea.getAttribute('aria-disabled') === 'true' || forbiddenControl(textarea, labelFor(sectionId, key, raw)) || duplicated(textarea.id)
      push({ ...base, fieldId: `alibaba:${sectionId}:${name}`, key, kind: blocked ? 'readonly' : 'textarea', controlType: blocked ? 'readonly' : 'textarea', label: labelFor(sectionId, key, raw), element: textarea })
    }

    for (const input of row.querySelectorAll('input')) {
      if (input.closest('.next-select') || input.closest('.next-range-picker-trigger')) continue
      if (['checkbox', 'radio', 'file', 'hidden', 'submit', 'button', 'reset', 'image'].includes(input.type)) continue
      const name = input.id || (forId === 'mobile' ? 'phone' : forId)
      const key = keyOf(name)
      const blocked = input.readOnly || input.matches(':disabled') || input.getAttribute('aria-disabled') === 'true' || forbiddenControl(input, labelFor(sectionId, key, raw)) || duplicated(input.id)
      push({ ...base, fieldId: `alibaba:${sectionId}:${name}`, key, kind: blocked ? 'readonly' : 'text', controlType: blocked ? 'readonly' : 'text', label: labelFor(sectionId, key, raw), element: input })
    }
  }
  let uploadIndex = 0
  for (const wrapper of form.querySelectorAll(uploadSection)) {
    if (!visible(wrapper)) continue
    push({ fieldId: `alibaba:otherInfo:file:${uploadIndex++}`, sectionId: 'otherInfo', key: 'file', group: null, recordIndex: 0, kind: 'file', controlType: 'file', required: false, label: fileLabel, row: wrapper })
  }
  return output
}

/** 页面四个可增栏区块的按钮文案；缺少按钮时不生成增栏动作。 */
const addButtons = [
  { group: 'education', text: '添加教育情况', sectionId: 'educationInfo' },
  { group: 'papers', text: '添加论文发表信息', sectionId: 'educationInfo' },
  { group: 'languages', text: '添加语言能力', sectionId: 'educationInfo' },
  { group: 'internships', text: '添加更多项目经历', sectionId: 'experienceInfo' },
] as const

const groupContainers: Record<string, RegExp> = {
  education: /EducationInfo--educations--/,
  papers: /EducationInfo--paperLevelList--/,
  languages: /EducationInfo--languageList--/,
}

function addButtonFor(form: Element, group: string): HTMLElement | undefined {
  const button = [...form.querySelectorAll<HTMLElement>('button')].find(node =>
    node.closest('.table-field-buttons') && visible(node) && node.textContent?.trim() === addButtonText(group) && !(node as HTMLButtonElement).disabled)
  return button
}

function addButtonText(group: string): string {
  return addButtons.find(item => item.group === group)?.text || ''
}

/** 记录卡数量；增栏前后用它验证结构真的变了。 */
function recordCountFor(form: Element, group: string): number {
  if (group === 'internships') return form.querySelectorAll('#experienceInfo .table-field-tiled-item').length
  const pattern = groupContainers[group]
  if (!pattern) return 0
  const container = [...form.querySelectorAll('.deep-table-form-field')].find(node => pattern.test(node.className) && node.querySelector(':scope > .next-form-item-control'))
  return container ? container.querySelectorAll('.table-field-tiled-item').length : 0
}

/** 增栏按钮登记为结构字段；它不进入字段覆盖统计。 */
function addFields(form: Element, live: Unit[]): FieldSnapshot[] {
  const output: FieldSnapshot[] = []
  for (const item of addButtons) {
    if (!addButtonFor(form, item.group)) continue
    const count = recordCountFor(form, item.group)
    if (live.length + output.length >= fieldLimit) break
    output.push({
      fieldId: `alibaba:${item.sectionId}:add:${item.group}`,
      sectionId: item.sectionId,
      recordIndex: count,
      label: item.text,
      controlType: 'text',
      semanticRole: 'add_record',
      placeholder: '', name: item.group, ariaLabel: '',
      required: false, currentValue: '', occupied: false, options: [], editable: true, framePath: [], sensitive: false,
      evidence: { labelSource: 'adapter', labelCandidates: [{ source: 'adapter', text: item.text }], controlSignals: [], confidence: 1 },
    })
  }
  return output
}

function toField(unit: Unit): FieldSnapshot {
  const spec = specFor(unit.sectionId, unit.key)
  const editable = !userOnly.has(unit.controlType) && unit.kind !== 'readonly' && !unit.triggers?.some(input => input.disabled) && !unit.element?.matches(':disabled,[aria-disabled="true"],[aria-readonly="true"]')
  return {
    fieldId: unit.fieldId,
    sectionId: unit.sectionId,
    recordIndex: unit.recordIndex,
    label: unit.label,
    controlType: unit.controlType,
    placeholder: '',
    name: unit.key,
    ariaLabel: '',
    required: unit.required,
    // 页面值不进入快照；只暴露「是否已占用」这一个写入前置信号。
    currentValue: '', occupied: occupiedValue(unit),
    options: spec?.options ? spec.options.map(label => ({ id: label, label, value: label })) : [],
    editable,
    framePath: [],
    sensitive: unit.sectionId === 'personalInfo',
    evidence: {
      labelSource: spec ? 'adapter' : 'row_label',
      labelCandidates: [{ source: spec ? 'adapter' : 'row_label', text: unit.label }],
      controlSignals: occupiedValue(unit) ? [occupied] : [],
      confidence: spec ? 1 : 0.5,
    },
  }
}

function groupsOf(list: Unit[]): PageSnapshot['repeatableGroups'] {
  const byGroup = new Map<string, Unit[]>()
  for (const unit of list) {
    if (!unit.group) continue
    const bucket = byGroup.get(unit.group)
    if (bucket) bucket.push(unit)
    else byGroup.set(unit.group, [unit])
  }
  const output: PageSnapshot['repeatableGroups'] = []
  for (const [group, items] of byGroup) {
    const count = Math.max(...items.map(unit => unit.recordIndex)) + 1
    output.push({
      groupId: `alibaba:${group}`,
      sectionId: items[0].sectionId,
      label: groupLabels[group as keyof typeof groupLabels] || group,
      canonicalGroup: group as PageSnapshot['repeatableGroups'][number]['canonicalGroup'],
      recordCount: count,
      addButtonId: `alibaba:${items[0].sectionId}:add:${group}`,
      records: Array.from({ length: count }, (_, index) => ({
        recordIndex: index,
        gateFieldId: null,
        gateState: 'unset' as const,
        detailFieldIds: items.filter(unit => unit.recordIndex === index).map(unit => unit.fieldId),
      })),
    })
  }
  return output
}

/** 预览态行没有可写控件；只登记标签与控件类型，绝不读取预览内容。 */
function previewFields(form: Element, live: Unit[]): FieldSnapshot[] {
  const output: FieldSnapshot[] = []
  const liveRows = new Set(live.map(unit => unit.row).filter((row): row is Element => !!row))
  const add = (sectionId: string, label: string, controlType: FieldSnapshot['controlType'], required: boolean, labelSource: 'row_label' | 'adapter' | 'none') => {
    if (live.length + output.length >= fieldLimit) return
    output.push({
      fieldId: `alibaba:${sectionId}:preview:${output.length}`, sectionId, recordIndex: 0, label, controlType,
      placeholder: '', name: '', ariaLabel: '', required, currentValue: '', occupied: false, options: [], editable: false, framePath: [],
      sensitive: sectionId === 'personalInfo',
      evidence: { labelSource, labelCandidates: labelSource === 'none' ? [] : [{ source: labelSource, text: label }], controlSignals: ['preview_readonly'], confidence: labelSource === 'none' ? 0 : 1 },
    })
  }
  for (const row of form.querySelectorAll('.next-form-item')) {
    if (live.length + output.length >= fieldLimit) break
    if (liveRows.has(row) || row.closest(`${uploadSection},[behavior="HIDDEN"]`)) continue
    const control = row.querySelector(':scope > .next-form-item-control')
    if (!control) continue
    const preview = control.querySelector(':scope > .next-form-preview, :scope > .deep-checkbox > .next-form-preview')
    const consent = !!row.closest('.resume-footer') && !!control.querySelector(':is([id="realResume"],[id="readCarefully"])')
    if (!visible(control) || (!consent && (!preview || !visible(preview)))) continue
    const sectionId = sectionOf(row)
    const labelNode = row.querySelector(':scope > .next-form-item-label > label')
    const required = !!labelNode?.hasAttribute('required')
    const key = labelNode?.getAttribute('for') || preview?.id || ''
    if (consent) { add(sectionId, consentLabel, 'consent', required, 'adapter'); continue }
    const rawLabel = labelNode && !labelNode.querySelector('.next-form-preview')
      ? labelText(labelNode).replace(/^\*\s*|[：:]$/g, '').trim() : ''
    const label = key === 'otherInformation' ? specs.otherInfo.otherInformation.label
      : key.endsWith('.languageRank') ? '语言等级'
        : key.endsWith('.timeRangeToPresent') ? '至今'
          : siteLabels.has(rawLabel) ? rawLabel : unknownLabel
    const type = preview?.matches('.next-range-picker,.deep-range-picker') ? 'date_range'
      : key.endsWith('.timeRangeToPresent') ? 'checkbox' : 'readonly'
    add(sectionId, label, type, required, label === unknownLabel ? 'none' : label === rawLabel ? 'row_label' : 'adapter')
  }
  return output
}

function capture(root: ScanRoot): PageSnapshot {
  const form = resumeForm(root)
  const list = form ? units(form) : []
  const fields = form ? [...list.map(toField), ...previewFields(form, list), ...addFields(form, list)] : []
  return {
    snapshotVersion: 1,
    capturedAt: new Date().toISOString(),
    page: {
      url: fields.length ? resumeUrl : 'about:blank',
      title: fields.length ? '阿里巴巴校园招聘' : '',
      hostname: fields.length ? 'campus-talent.alibaba.com' : '',
      platform: 'alibaba',
    },
    sections: sections.filter(({ sectionId }) => fields.some(field => field.sectionId === sectionId)),
    fields,
    repeatableGroups: groupsOf(list),
    iframes: [],
  }
}

/** 起止时间统一降到月粒度；缺月不补造，结束时间为空视为「至今」。 */
function rangeFacts(profile: Profile, path: string, recordIndex: number) {
  const endPath = path.replace(/\.start$/, '.end')
  const startFact = resolveProfileFact(profile, path, recordIndex)
  const endFact = resolveProfileFact(profile, endPath, recordIndex)
  const start = startFact ? projectCalendarDate(String(startFact.value), 'month') : null
  const rawEnd = endFact ? String(endFact.value).trim() : ''
  const ongoing = !rawEnd || /^至今$|^present$/i.test(rawEnd)
  const end = ongoing ? null : projectCalendarDate(rawEnd, 'month')
  return { start, end, ongoing, startFact, endFact, startPath: path, endPath }
}

type ExperienceRow = { id: string; name: string; role: string; description: string; start: string; end: string; path: string }

/** 页面只有一段「实习/项目经历」，按 实习 → 项目 → 工作 的顺序合并。 */
function experienceRows(profile: Profile): ExperienceRow[] {
  return [
    ...profile.internships.map(row => ({ id: row.id, name: row.organization, role: row.role, description: row.description, start: row.start, end: row.end, path: 'internships[]' })),
    ...profile.projects.map(row => ({ id: row.id, name: row.name, role: row.role, description: row.description, start: row.start, end: row.end, path: 'projects[]' })),
    ...profile.work.map(row => ({ id: row.id, name: row.organization, role: row.role, description: row.description, start: row.start, end: row.end, path: 'work[]' })),
  ]
}

const levelRanks = [/^小学$/, /^初中$/, /^(高中|中专)$/, /^(大专|专科)$/, /^本科$/, /^硕士(?:研究生)?$/, /^博士(?:研究生)?$/]

/** 全局「学校所在城市 / 研究方向」取最高学历记录。 */
function highestEducationIndex(profile: Profile): number {
  let index = 0
  let best = -1
  profile.education.forEach((row, position) => {
    const rank = levelRanks.findIndex(rule => rule.test(String(row.level || row.degree || '').trim()))
    if (rank >= best) { best = rank; index = position }
  })
  return index
}

function awardLines(profile: Profile, competition: boolean): string {
  return joinConfirmedLines(profile.awards
    .filter(row => /竞赛/.test(row.type) === competition)
    .map(row => [row.name, row.level, row.date].filter(Boolean).join(' | ')))
}

/** 记录字段属于哪个重复组；决定是否受「页面卡片数 vs 简历记录数」约束。 */
function groupOfKey(sectionId: string, key: string): string | null {
  if (sectionId === 'educationInfo') {
    if (['topDegree', 'timeRange', 'school', 'academy', 'majorCategory', 'major', 'laboratory', 'tutor', 'gpaScore', 'hasNationalScholarship', 'isExchangeStudent'].includes(key)) return 'education'
    if (['paper', 'level', 'isMainAuthor', 'isMainPaper'].includes(key)) return 'papers'
    if (['language', 'languageRank'].includes(key)) return 'languages'
    return null
  }
  if (sectionId === 'experienceInfo' && ['name', 'timeRange', 'timeRangeToPresent', 'responsibility', 'description'].includes(key)) return 'internships'
  return null
}

type Fact = { text: string; source: FillAction['source'] }

function factText(profile: Profile, path: string, recordIndex = 0): Fact | undefined {
  const fact = resolveProfileFact(profile, path, recordIndex)
  if (!fact) return undefined
  const text = String(fact.value ?? '').trim()
  return text ? { text, source: fact.source } : undefined
}

/** 按区块把页面字段解析成一条已确认事实；没有来源就返回 undefined，不生成动作。 */
function factFor(profile: Profile, field: FieldSnapshot, spec: Spec, highest: number, experiences: ExperienceRow[]): Fact | undefined {
  if (spec.experience) {
    const row = experiences[field.recordIndex]
    if (!row) return undefined
    const source: FillAction['source'] = { type: 'profile', path: `${row.path}.${field.name === 'name' ? 'organization' : field.name === 'responsibility' ? 'role' : 'description'}`, recordIds: [row.id] }
    const text = field.name === 'name' ? row.name : field.name === 'responsibility' ? row.role : row.description
    return text ? { text, source } : undefined
  }
  if (spec.awards) return { text: awardLines(profile, spec.awards === 'competition'), source: { type: 'derived', path: 'awards[]', inputPaths: ['awards[].name', 'awards[].level', 'awards[].date'] } }
  if (!spec.path) return undefined
  const primary = spec.highest ? factText(profile, spec.path, highest) : factText(profile, spec.path, field.recordIndex)
  if (primary) return primary
  return spec.fallback ? factText(profile, spec.fallback) : undefined
}

function plan(snapshot: PageSnapshot, profile: Profile): FillPlan {
  const actions: FillAction[] = []
  // 页面没有对应 Web 字段时直接跳过，不写人工原因。
  const manualFields: FillPlan['manualFields'] = []
  if (snapshot.page.platform !== 'alibaba' || snapshot.page.url !== resumeUrl) return { status: 'values_ready', modelMode: 'rules', actions, manualFields }
  const highest = highestEducationIndex(profile)
  const experiences = experienceRows(profile)
  const wants: Record<string, number> = {
    education: profile.education.length,
    papers: profile.papers.length,
    languages: profile.languages.length,
    internships: experiences.length,
  }
  const push = (field: FieldSnapshot, type: FillAction['type'], value: FillAction['value'], source: FillAction['source'], extra: Partial<FillAction> = {}) => {
    actions.push({ actionId: `fill:${field.fieldId}`, fieldId: field.fieldId, type, value, source, confidence: 1, ...extra })
  }

  for (const field of snapshot.fields) {
    if (field.semanticRole === 'add_record') continue
    const spec = specFor(field.sectionId, field.name)
    if (!spec || spec.writer === 'derived' || spec.writer === 'unsupported') continue
    if (!field.editable || userOnly.has(field.controlType)) continue
    // 已确认简历是本轮填写的唯一事实来源；可编辑字段默认用本轮事实覆盖页面旧值。
    const group = groupOfKey(field.sectionId, field.name)
    if (group && field.recordIndex >= (wants[group] ?? 0)) continue

    if (spec.writer === 'range') {
      const row = spec.experience ? experiences[field.recordIndex] : undefined
      const basePath = spec.experience ? row?.path : spec.path!.replace(/\.start$/, '')
      const start = projectCalendarDate(String(spec.experience ? row?.start || '' : factText(profile, `${basePath}.start`, field.recordIndex)?.text || ''), 'month')
      if (!start) continue
      const rawEnd = String(spec.experience ? row?.end || '' : factText(profile, `${basePath}.end`, field.recordIndex)?.text || '').trim()
      const ongoing = !rawEnd || /^至今$|^present$/i.test(rawEnd)
      const end = ongoing ? null : projectCalendarDate(rawEnd, 'month')
      if (!ongoing && !end) continue
      if (!ongoing && start > end!) continue
      const startPath = `${basePath}.start`
      push(field, 'set_date_range', [start, ongoing ? '至今' : end!], {
        type: ongoing ? 'derived' : 'profile',
        path: startPath,
        inputPaths: [startPath, `${basePath}.end`],
        ...(row ? { recordIds: [row.id] } : {}),
      }, { recordIndex: field.recordIndex })
      continue
    }

    if (spec.writer === 'checkbox') {
      const row = experiences[field.recordIndex]
      if (!row || !projectCalendarDate(row.start, 'month')) continue
      const ongoing = !row.end.trim() || /^至今$|^present$/i.test(row.end.trim())
      if (!ongoing && (!field.occupied || !projectCalendarDate(row.end, 'month'))) continue
      push(field, 'choose_checkbox', String(ongoing), { type: 'derived', path: `${row.path}.end`, inputPaths: [`${row.path}.start`, `${row.path}.end`], recordIds: [row.id] }, { recordIndex: field.recordIndex })
      continue
    }

    const fact = factFor(profile, field, spec, highest, experiences)
    if (!fact || !fact.text) continue

    if (spec.writer === 'text' || spec.writer === 'textarea') {
      if (field.name === 'phone') {
        const code = resolveProfileFact(profile, 'derived.phoneCountryCode')
        const digits = fact.text.replace(/^\+?86[\s-]*/, '').replace(/\D/g, '')
        if (code?.value !== '+86' || !digits) continue
        push(field, 'set_text', digits, { type: 'derived', path: 'basic.phone', inputPaths: ['basic.phone'] })
        continue
      }
      if (/\r/.test(fact.text)) continue
      if (spec.writer === 'text' && /\n/.test(fact.text)) continue
      push(field, 'set_text', fact.text, fact.source)
      continue
    }

    if (spec.writer === 'select') {
      const target = aliasOf(spec.alias, fact.text)
      const match = matchOption(target, field.options)
      // 只接受精确 / 规范化命中，避免模糊命中混入精确成功率。
      if (!isOptionMatch(match) || match.tier === 'fuzzy') continue
      push(field, 'select_option', match.option.label, fact.source, {
        confidence: match.score, expected: { text: match.option.label }, mappingTier: match.tier,
        ...(match.tier === 'normalized' ? { matchScore: match.score, matchMargin: match.margin } : {}),
      })
      continue
    }

    if (spec.writer === 'remote') {
      const targets = spec.multiple ? [...new Set(fact.text.split(/[,，、;；/|\s]+/).map(part => part.trim()).filter(Boolean))] : [fact.text]
      if (!targets.length) continue
      push(field, 'select_option', spec.multiple ? targets : targets[0], fact.source)
    }
  }

  // 增栏放在最后：每成功新增一张卡，运行时会重新采集并重新规划。
  for (const field of snapshot.fields) {
    if (field.semanticRole !== 'add_record') continue
    const group = field.name
    const state = snapshot.repeatableGroups.find(item => item.canonicalGroup === group)
    if (!state) continue
    if ((wants[group] ?? 0) <= state.recordCount) continue
    actions.push({
      actionId: `add:${group}:${state.recordCount}`,
      fieldId: field.fieldId,
      type: 'add_record',
      value: '',
      source: { type: 'rule' },
      confidence: 1,
      groupId: `alibaba:${group}`,
      recordIndex: state.recordCount,
    })
  }
  return { status: 'values_ready', modelMode: 'rules', actions, manualFields }
}

function pause(node: Node, milliseconds: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) { reject(new Error('operation_cancelled')); return }
    const view = ownerWindow(node)
    const abort = () => { view.clearTimeout(timer); reject(new Error('operation_cancelled')) }
    const timer = view.setTimeout(() => { signal.removeEventListener('abort', abort); resolve() }, milliseconds)
    signal.addEventListener('abort', abort, { once: true })
  })
}

async function until(node: Node, read: () => boolean, timeout: number, signal: AbortSignal): Promise<boolean> {
  const started = Date.now()
  while (Date.now() - started < timeout) {
    if (signal.aborted) throw new Error('operation_cancelled')
    if (read()) return true
    await pause(node, 60, signal)
  }
  return read()
}

function openOverlay(document: Document): Element | undefined {
  return [...document.querySelectorAll<HTMLElement>(overlaySelector)].find(layer => layer.style.display !== 'none')
}

function optionEntries(overlay: Element | undefined): { node: HTMLElement; label: string }[] {
  if (!overlay) return []
  return [...overlay.querySelectorAll<HTMLElement>('li[role="option"]')]
    .map(node => ({ node, label: node.getAttribute('label') || node.getAttribute('title') || node.textContent?.trim() || '' }))
    .filter(entry => entry.label)
}

/** 远程候选只接受精确或规范化命中，模糊相似度不允许把资料值改写成另一个候选。 */
function exactOption(target: string, entries: { node: HTMLElement; label: string }[]) {
  const trimmed = target.trim()
  const exact = entries.filter(entry => entry.label.trim() === trimmed)
  if (exact.length === 1) return exact[0]
  if (exact.length > 1) return undefined
  const normalized = entries.filter(entry => normalizeOptionText(entry.label) === normalizeOptionText(trimmed))
  return normalized.length === 1 ? normalized[0] : undefined
}

/** 地区下拉按「中国-省-市」路径返回，去掉行政后缀后按路径段唯一命中。 */
const regionSuffix = /(特别行政区|壮族自治区|回族自治区|维吾尔自治区|自治区|省|市|地区|盟|县|区)$/

function regionOption(target: string, entries: { node: HTMLElement; label: string }[]) {
  const trimmed = target.trim()
  const wanted = trimmed.replace(regionSuffix, '')
  if (!wanted || wanted === trimmed) return undefined
  const matches = entries.filter(entry => entry.label.split('-').some(segment => normalizeOptionText(segment) === normalizeOptionText(wanted)))
  return matches.length === 1 ? matches[0] : undefined
}

function nativeSet(element: TextControl, value: string) {
  const view = ownerWindow(element)
  const prototype = element.tagName === 'TEXTAREA' ? view.HTMLTextAreaElement.prototype : view.HTMLInputElement.prototype
  const setter = Object.getOwnPropertyDescriptor(prototype, 'value')?.set
  if (!setter) throw new Error('native_setter_unavailable')
  setter.call(element, value)
}

function dispatch(element: Element, type: string) {
  const view = ownerWindow(element)
  element.dispatchEvent(new view.Event(type, { bubbles: true, composed: true }))
}

/** 弹层清理不跟随 signal：写入失败或被取消时也必须把弹层关掉，否则会阻塞后续字段。 */
async function closeOverlay(document: Document, node: Node) {
  for (let attempt = 0; attempt < 3 && openOverlay(document); attempt++) {
    document.body.click()
    await settle(node)
  }
  if (openOverlay(document)) throw new Error('popup_not_closed')
}

/** 写入原生文本；settle 不检查 signal，取消与回滚由调用方统一裁决。 */
function writeTextNow(element: TextControl, value: string) {
  nativeSet(element, value)
  dispatch(element, 'input')
  if (element.isConnected) dispatch(element, 'change')
}

const settle = (node: Node) => new Promise<void>(resolve => ownerWindow(node).setTimeout(resolve, 220))

/** 文本写入带手填保护与失败回滚：任何真实用户编辑都优先保留。 */
async function writeTextWithRollback(root: ScanRoot, unit: Unit, action: FillAction, value: string, signal: AbortSignal) {
  const element = unit.element as TextControl
  const original = element.value
  let userEdited = false
  let ownDispatch = false
  const observe = (event: Event) => { if (!ownDispatch || event.isTrusted) userEdited = true }
  element.addEventListener('beforeinput', observe)
  element.addEventListener('input', observe)
  element.addEventListener('change', observe)
  try {
    try {
      ownDispatch = true
      writeTextNow(element, value)
      ownDispatch = false
      await settle(element)
      if (!signal.aborted && !userEdited && verify(root, action)) return filled()
    } catch { /* 先确认失败写入是否真的改变了字段。 */ }
    ownDispatch = false
    if (userEdited) return failed('trusted_user_edit_before_write')
    const reason = signal.aborted ? 'operation_cancelled' : 'readback_mismatch'
    const current = resolveUnit(root, action.fieldId)?.element as TextControl | undefined
    if (current?.value === original) return failed(`${reason}:restored`)
    if (current === element && !element.disabled && !element.readOnly && (!current.value || (unit.kind === 'textarea' ? sameConfirmedLines(current.value, value) : current.value === value))) {
      try {
        ownDispatch = true
        writeTextNow(element, original)
        ownDispatch = false
        await settle(element)
        if (userEdited) return failed('trusted_user_edit_before_write')
        if ((resolveUnit(root, action.fieldId)?.element as TextControl | undefined)?.value === original) return failed(`${reason}:restored`)
      } catch { /* 状态不确定时不重试写入。 */ }
    }
    return blocked(`${reason}:rollback_unverified`)
  } finally {
    ownDispatch = false
    element.removeEventListener('beforeinput', observe)
    element.removeEventListener('input', observe)
    element.removeEventListener('change', observe)
  }
}

/** 只用于写入前为空的非文本控件。 */
async function restoreUnit(unit: Unit, signal: AbortSignal): Promise<boolean> {
  if (unit.kind === 'checkbox') {
    const input = unit.element as HTMLInputElement
    if (!input.checked) return true
    input.click()
    await pause(input, 200, signal)
    return !input.checked
  }
  if (unit.kind === 'select' && unit.select) {
    const before = selectValues(unit.select).length
    if (!before) return true
    for (const button of [...unit.select.querySelectorAll<HTMLElement>('.next-tag-close-btn')]) button.click()
    const clear = unit.select.querySelector<HTMLElement>('.next-select-clear')
    if (clear) clear.click()
    await pause(unit.element!, 240, signal)
    return selectValues(unit.select).length === 0
  }
  return false
}

async function writeSelect(unit: Unit, targets: string[], region: boolean, signal: AbortSignal) {
  const select = unit.select!
  const multiple = specFor(unit.sectionId, unit.key)?.multiple
  const previous = selectValues(select)
  // 只在全部目标已回读后移除旧标签。失败时仅撤销本次新增的标签，不点整框清空。
  const retainTags = (keep: string[]) => {
    const labels = selectValues(select)
    const tags = [...select.querySelectorAll('.next-tag-body')]
    const removals = labels.flatMap((label, index) => keep.some(value => optionMatches(label, value, region)) ? [] : [tags[index]?.parentElement?.querySelector<HTMLElement>('.next-tag-close-btn')])
    if (removals.some(button => !button)) throw new Error('tag_control_unavailable')
    for (const button of removals) button!.click()
  }
  const trigger = unit.element as HTMLInputElement
  const document = ownerDocument(trigger)
  const searchable = select.classList.contains('next-has-search') || select.classList.contains('next-select-tag')
  trigger.click()
  if (!await until(trigger, () => !!openOverlay(document) && select.getAttribute('aria-expanded') === 'true', 2000, signal)) throw new Error('popup_not_opened')
  try {
    for (const target of targets) {
      if (multiple && previous.some(label => optionMatches(label, target, region))) continue
      let entries = optionEntries(openOverlay(document))
      let chosen = exactOption(target, entries)
      if (!chosen && searchable) {
        // 远程搜索有防抖和限流：每个查询最多重试两次，地区字段再补一次去后缀查询。
        const queries = region
          ? [target, target.trim().replace(regionSuffix, '')].filter((query, index, all) => query && all.indexOf(query) === index)
          : [target]
        for (const query of queries) {
          for (let attempt = 0; attempt < 2 && !chosen; attempt++) {
            await pause(trigger, attempt ? 700 : 200, signal)
            nativeSet(trigger, '')
            dispatch(trigger, 'input')
            await pause(trigger, 180, signal)
            nativeSet(trigger, query)
            dispatch(trigger, 'input')
            await until(trigger, () => optionEntries(openOverlay(document)).length > 0, 5000, signal)
            entries = optionEntries(openOverlay(document))
            chosen = exactOption(query, entries) || (region ? regionOption(target, entries) : undefined)
          }
          if (chosen) break
        }
      }
      if (!chosen) throw new Error('page_option_not_found')
      chosen.node.click()
      await pause(trigger, 240, signal)
    }
    if (multiple) {
      const labels = selectValues(select)
      if (!targets.every(target => labels.some(label => optionMatches(label, target, region)))) throw new Error('readback_mismatch')
      retainTags(targets)
      await settle(trigger)
    }
  } catch (error) {
    if (multiple && !signal.aborted) retainTags(previous)
    throw error
  } finally {
    await closeOverlay(document, trigger).catch(() => { /* 残留弹层由 execute 的兜底清理处理。 */ })
  }
}

async function pickMonth(document: Document, panelSelector: string, value: string, signal: AbortSignal) {
  const [year, month] = value.split('-')
  const panel = () => document.querySelector<HTMLElement>(panelSelector)
  const header = () => panel()?.querySelector<HTMLElement>('.next-calendar-panel-header-full button')
  if (!panel() || !header()) throw new Error('date_panel_missing')
  if (header()!.textContent?.trim() !== year) {
    header()!.click()
    if (!await until(document.body, () => !!panel()?.querySelector('div.next-calendar-year'), 1500, signal)) throw new Error('year_panel_missing')
    for (let step = 0; step < 12; step++) {
      const text = header()?.textContent?.trim() || ''
      if (/^\d{4}$/.test(text)) break
      const [from, to] = text.split('-').map(Number)
      if (Number.isNaN(from) || Number.isNaN(to)) throw new Error('year_panel_missing')
      if (+year >= from && +year <= to) break
      const button = panel()?.querySelector<HTMLElement>(+year < from ? '.next-calendar-btn-prev-decade' : '.next-calendar-btn-next-decade')
      if (!button) throw new Error('date_out_of_range')
      button.click()
      await pause(document.body, 300, signal)
    }
    const cell = panel()?.querySelector<HTMLElement>(`div.next-calendar-year[title="${year}"]`)
    if (!cell || cell.getAttribute('aria-disabled') === 'true') throw new Error('date_out_of_range')
    cell.click()
    if (!await until(document.body, () => !!panel()?.querySelector('td[title]'), 1500, signal)) throw new Error('date_panel_missing')
  }
  const cell = panel()?.querySelector<HTMLElement>(`td[title="${Number(month)}月"]`)
  if (!cell || cell.getAttribute('aria-disabled') === 'true') throw new Error('date_out_of_range')
  cell.click()
  await pause(document.body, 260, signal)
}

async function writeRange(unit: Unit, start: string, end: string, signal: AbortSignal) {
  const triggers = unit.triggers!
  const document = ownerDocument(triggers[0])
  triggers[0].click()
  if (!await until(triggers[0], () => !!document.querySelector('.next-range-picker-panel-body'), 2000, signal)) throw new Error('popup_not_opened')
  try {
    await pickMonth(document, leftPanel, start, signal)
    if (end && end !== '至今') await pickMonth(document, rightPanel, end, signal)
  } finally {
    await closeOverlay(document, triggers[0]).catch(() => { /* 残留弹层由 execute 的兜底清理处理。 */ })
  }
}

async function writeCheckbox(unit: Unit, want: boolean, signal: AbortSignal) {
  const input = unit.element as HTMLInputElement
  if (input.checked === want) return
  input.click()
  await pause(input, 260, signal)
  if (input.checked !== want) throw new Error('readback_mismatch')
}

/** 回读比较与写入匹配保持同一套规则：精确、规范化，地区字段另按路径段命中。 */
function optionMatches(label: string, target: string, region: boolean): boolean {
  if (normalizeOptionText(label) === normalizeOptionText(target)) return true
  if (!region) return false
  const wanted = target.trim().replace(regionSuffix, '')
  return !!wanted && wanted !== target.trim() && label.split('-').some(segment => normalizeOptionText(segment) === normalizeOptionText(wanted))
}

function verifyUnit(unit: Unit, action: FillAction, region = false): boolean {
  if (unit.kind === 'textarea') return sameConfirmedLines((unit.element as TextControl).value, String(action.value))
  if (unit.kind === 'text') return (unit.element as TextControl).value === String(action.value)
  if (unit.kind === 'select') {
    const labels = selectValues(unit.select!)
    const targets = Array.isArray(action.value) ? action.value.map(String) : [String(action.value)]
    return labels.length === targets.length && targets.every(target => labels.some(label => optionMatches(label, target, region)))
  }
  if (unit.kind === 'range') {
    const parts = Array.isArray(action.value) ? action.value.map(String) : String(action.value).split(/\s*\/\s*|\s+至\s+/)
    if (parts.length !== 2) return false
    const [from, to] = unit.triggers!
    return from.value === parts[0] && (parts[1] === '至今' ? to.value === '' : to.value === parts[1])
  }
  if (unit.kind === 'checkbox') return (unit.element as HTMLInputElement).checked === (String(action.value) === 'true')
  return false
}

function resolveUnit(root: ScanRoot, fieldId: string): Unit | undefined {
  const form = resumeForm(root)
  return form ? units(form).find(unit => unit.fieldId === fieldId) : undefined
}

function verify(root: ScanRoot, action: FillAction): boolean {
  if (action.type === 'add_record') {
    const form = resumeForm(root)
    return !!form && recordCountFor(form, action.fieldId.split(':').pop() || '') >= (action.recordIndex ?? 0) + 1
  }
  const unit = resolveUnit(root, action.fieldId)
  return !!unit && verifyUnit(unit, action, !!specFor(unit.sectionId, unit.key)?.region)
}

/** 增栏是结构操作：点击按钮后必须看到记录卡数量增加，点成功不算数。 */
async function executeAddRecord(root: ScanRoot, action: FillAction, signal: AbortSignal) {
  const form = resumeForm(root)
  if (!form) return failed('unsafe_or_unavailable_control')
  const group = action.fieldId.split(':').pop() || ''
  const before = recordCountFor(form, group)
  if (before !== action.recordIndex) return failed('record_count_changed')
  const button = addButtonFor(form, group)
  if (!button) return failed('unsafe_or_unavailable_control')
  button.click()
  const grew = await until(button, () => recordCountFor(form, group) > before, 4000, signal)
  if (grew) await settle(button)
  return grew ? filled() : failed('record_not_added')
}

async function execute(root: ScanRoot, action: FillAction, signal: AbortSignal) {
  if (signal.aborted) return failed('operation_cancelled')
  if (action.type === 'add_record') return executeAddRecord(root, action, signal)
  const unit = resolveUnit(root, action.fieldId)
  const spec = unit && specFor(unit.sectionId, unit.key)
  if (!unit || !spec || spec.writer === 'derived' || spec.writer === 'unsupported' || !toField(unit).editable) return failed('unsafe_or_unavailable_control')
  const hadValue = occupiedValue(unit)
  if (hadValue && verifyUnit(unit, action, !!spec.region)) return filled()
  if (spec.writer === 'text' || spec.writer === 'textarea') {
    const element = unit.element as TextControl
    const value = String(action.value)
    if (element.maxLength >= 0 && value.length > element.maxLength) return failed('unsupported_control')
    if (/\r/.test(value) || (spec.writer === 'text' && /\n/.test(value))) return failed('unsupported_control')
    if (element.type === 'email' && value !== value.trim()) return failed('unsupported_control')
    return writeTextWithRollback(root, unit, action, value, signal)
  }
  try {
    if (spec.writer === 'select' || spec.writer === 'remote') {
      await writeSelect(unit, Array.isArray(action.value) ? action.value.map(String) : [String(action.value)], !!spec.region, signal)
    } else if (spec.writer === 'range') {
      const parts = Array.isArray(action.value) ? action.value.map(String) : String(action.value).split(/\s*\/\s*|\s+至\s+/)
      if (parts.length !== 2) return failed('date_range_incomplete')
      await writeRange(unit, parts[0], parts[1], signal)
    } else if (spec.writer === 'checkbox') {
      await writeCheckbox(unit, String(action.value) === 'true', signal)
    } else return failed('unsupported_control')
    if (signal.aborted) return failed('operation_cancelled')
    if (verifyUnit(unit, action, !!spec.region)) return { ...filled(), ...(action.mappingTier && action.mappingTier !== 'exact' ? { mappingTier: action.mappingTier } : {}) }
    const reason = signal.aborted ? 'operation_cancelled' : 'readback_mismatch'
    if (hadValue) return blocked(`${reason}:rollback_unverified`)
    const restored = await restoreUnit(unit, signal).catch(() => false)
    return restored ? failed(`${reason}:restored`) : blocked(`${reason}:rollback_unverified`)
  } catch (error) {
    const reason = error instanceof Error ? error.message : 'write_failed'
    await closeOverlay(ownerDocument(root), root as Node).catch(() => {})
    return failed(reason === 'operation_cancelled' ? 'operation_cancelled' : reason)
  }
}

/** 阿里巴巴校园招聘简历专用适配器；专用路径失败不降级到通用层。 */
export const alibabaSiteAdapter: SiteAdapter = {
  platform: 'alibaba',
  parser,
  detect: root => !!resumeForm(root),
  capture,
  plan,
  execute,
  verify,
}
