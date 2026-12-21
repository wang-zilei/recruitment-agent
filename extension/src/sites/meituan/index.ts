/** 美团校招简历：按 MTD 模块和记录采集，写入年月、下拉、级联与复选框并逐字段回读。 */
import type { FieldSnapshot, FillAction, FillPlan, PageOption, PageSnapshot, Profile, RepeatableKey } from '@recruitment/contracts'
import { matchRankingBucket, normalizeOptionText, parseCalendarDate, projectCalendarDate, resolveProfileFact, sameConfirmedLines } from '@recruitment/profile'
import { nativeWrite, ownerWindow, visible, type ScanRoot } from '../../dom'
import { captureEdits, userEdited, type SiteAdapter } from '../site-adapter'

const parser = 'meituan-mtd-v1'
/** 美团论文「影响因子」的真实页面校验：整数或最多三位小数，禁止负数与多余字符。 */
const influenceFactorPattern = /^[0-9]\d{0,36}(\.\d{1,3})?$|^0(\.\d{1,3})?$/
const occupied = 'meituan:existing_value'
const occupiedRecord = 'meituan:existing_record'
const addPrefix = 'meituan:add'
const selectedMatchesByRoot = new WeakMap<ScanRoot, Map<string, SelectMatch & { target: string }>>()

type ControlKind = 'text' | 'textarea' | 'select' | 'date' | 'checkbox' | 'cascade'
type ItemSpec = {
  key: string
  label?: string
  selector?: string
  kind: ControlKind
  maxLength?: number
  manualReason?: string
  sensitive?: boolean
  /** 页面候选无匹配时改选的页面兜底选项；仅在真实页面提供该选项时使用。 */
  fallbackOption?: string
}
type SectionSpec = {
  key: string
  title: string
  moduleClass: string
  canonicalGroup?: RepeatableKey
  repeatable?: boolean
  addLabel?: string
  items: ItemSpec[]
}
type Unit = {
  field: FieldSnapshot
  item: HTMLElement
  element: HTMLInputElement | HTMLTextAreaElement
  trigger?: HTMLElement
  spec: ItemSpec
  recordIndex: number
}
type RecordSource = {
  row: Record<string, unknown>
  path: string
  kind?: 'work' | 'internship'
  order: number
}
type SelectMatch = {
  label: string
  mappingTier: 'exact' | 'normalized' | 'fuzzy' | 'fallback_other'
  matchScore: number
  matchMargin: number
  runnerUpLabel?: string
}
type Fact = { value: string | string[]; source: FillAction['source']; mappingTier?: FillAction['mappingTier']; matchScore?: number; matchMargin?: number; runnerUpLabel?: string } | { reason: string }

const sections: SectionSpec[] = [
  {
    key: 'basic', title: '基础信息', moduleClass: 'base_info_edit', items: [
      { key: 'name', label: '姓名', kind: 'text', maxLength: 50, sensitive: true },
      { key: 'gender', label: '性别', kind: 'select', sensitive: true },
      { key: 'phoneCountryCode', selector: '.form_item_phone_code', kind: 'select', sensitive: true },
      { key: 'phone', selector: '.form_item_phone', kind: 'text', sensitive: true },
      { key: 'email', label: '邮箱', kind: 'text', maxLength: 200, sensitive: true },
      { key: 'idType', label: '证件号码', kind: 'select', sensitive: true },
      { key: 'idNumber', selector: 'input[placeholder="请输入证件号码"]', kind: 'text', sensitive: true },
      { key: 'cityName', label: '当前居住城市', kind: 'select' },
    ],
  },
  {
    key: 'education', title: '教育经历', moduleClass: 'edu_experience_edit', canonicalGroup: 'education', repeatable: true, addLabel: '添加教育经历', items: [
      { key: 'school', label: '学校名称', kind: 'select' },
      { key: 'collegeName', label: '学院名称', kind: 'select' },
      { key: 'major', label: '专业名称', kind: 'select' },
      { key: 'degreeName', label: '学历', kind: 'select' },
      { key: 'startDate', selector: '.form_item_start_date_campus', kind: 'date' },
      { key: 'endDate', selector: '.form_item_end_date_campus', kind: 'date' },
      { key: 'scoreRankingName', label: '成绩排名', kind: 'select' },
      { key: 'fullTimeStatus', label: '是否全日制', kind: 'select' },
      { key: 'labLevelName', label: '实验室', kind: 'select' },
      { key: 'laboratory', selector: 'input[placeholder="请输入实验室"]', kind: 'text' },
      { key: 'mentor', label: '导师', kind: 'text', maxLength: 50 },
      { key: 'researchDirection', label: '研究方向', kind: 'text' },
    ],
  },
  {
    key: 'language', title: '语言水平', moduleClass: 'language_standard_edit', canonicalGroup: 'languages', repeatable: true, addLabel: '添加语言水平', items: [
      { key: 'languageName', label: '语言类型', kind: 'select' },
      { key: 'levelName', label: '语言水平', kind: 'select' },
      { key: 'examinationName', label: '语言考试', kind: 'select' },
      { key: 'score', label: '考试分数', kind: 'text' },
    ],
  },
  {
    key: 'work', title: '工作/实习经历', moduleClass: 'work_experience_edit', canonicalGroup: 'work', repeatable: true, addLabel: '添加工作/实习经历', items: [
      { key: 'companyName', label: '公司名称', kind: 'select' },
      { key: 'department', label: '部门名称', kind: 'text', maxLength: 100 },
      { key: 'position', label: '职位名称', kind: 'text', maxLength: 20 },
      { key: 'workTypeName', label: '工作类型', kind: 'select' },
      { key: 'startDate', selector: '.form_item_start_date', kind: 'date' },
      { key: 'endDate', selector: '.form_item_end_date', kind: 'date' },
      { key: 'ongoing', selector: '.form_item_up_to_now', kind: 'checkbox' },
      { key: 'workDescription', label: '工作描述', kind: 'textarea', maxLength: 2000 },
    ],
  },
  {
    key: 'projects', title: '项目经历', moduleClass: 'project_experience_edit', canonicalGroup: 'projects', repeatable: true, addLabel: '添加项目经历', items: [
      { key: 'projectName', label: '项目名称', kind: 'text', maxLength: 100 },
      { key: 'projectPosition', label: '项目角色', kind: 'text', maxLength: 100 },
      { key: 'startDate', selector: '.form_item_start_date', kind: 'date' },
      { key: 'endDate', selector: '.form_item_end_date', kind: 'date' },
      { key: 'ongoing', selector: '.form_item_up_to_now', kind: 'checkbox' },
      { key: 'projectUrl', label: '项目链接', kind: 'text', maxLength: 1000 },
      { key: 'projectDescription', label: '项目描述', kind: 'textarea', maxLength: 2000 },
    ],
  },
  {
    key: 'campus', title: '校园经历', moduleClass: 'campus_experience_edit', canonicalGroup: 'campusActivities', repeatable: true, addLabel: '添加校园经历', items: [
      { key: 'experienceName', label: '校园经历名称', kind: 'text', maxLength: 100 },
      { key: 'role', label: '角色', kind: 'text', maxLength: 100 },
      { key: 'startDate', selector: '.form_item_start_date', kind: 'date' },
      { key: 'endDate', selector: '.form_item_end_date', kind: 'date' },
      { key: 'ongoing', selector: '.form_item_up_to_now', kind: 'checkbox' },
      { key: 'experienceDescription', label: '校园经历描述', kind: 'textarea', maxLength: 2000 },
    ],
  },
  {
    key: 'honor', title: '荣誉', moduleClass: 'honor_edit', canonicalGroup: 'awards', repeatable: true, addLabel: '添加荣誉', items: [
      { key: 'honorName', label: '荣誉名称', kind: 'text', maxLength: 1000 },
      { key: 'honorDesc', label: '荣誉描述', kind: 'textarea', maxLength: 2000 },
    ],
  },
  {
    key: 'certificate', title: '证书', moduleClass: 'certificate_edit', canonicalGroup: 'certificates', repeatable: true, addLabel: '添加证书', items: [
      { key: 'name', label: '证书名称', kind: 'text', maxLength: 200 },
    ],
  },
  {
    key: 'paper', title: '论文', moduleClass: 'paper_edit', canonicalGroup: 'papers', repeatable: true, addLabel: '添加论文', items: [
      { key: 'thesisName', label: '论文名称', kind: 'text', maxLength: 1000 },
      { key: 'thesisLevelName', label: '发表渠道', kind: 'select', fallbackOption: '其他' },
      { key: 'authorOrderName', label: '作者顺序', kind: 'select' },
      { key: 'influenceFactor', label: '影响因子', kind: 'text', maxLength: 41 },
      { key: 'thesisUrl', label: '论文链接', kind: 'text', manualReason: 'missing_confirmed_fact' },
    ],
  },
  {
    key: 'competition', title: '竞赛', moduleClass: 'competition_edit', canonicalGroup: 'awards', repeatable: true, addLabel: '添加竞赛', items: [
      { key: 'competition', label: '获奖大赛', kind: 'cascade' },
    ],
  },
]

const sectionByKey = new Map(sections.map(section => [section.key, section]))
const clean = (value: string | null | undefined) => (value || '').replace(/\s+/g, ' ').replace(/^[*＊\s]+|[*＊\s]+$/g, '').replace(/[：:]$/, '').trim()
const categoryAwards = (profile: Profile) => profile.awards.filter(row => /竞赛|competition/i.test(row.type))
const honorAwards = (profile: Profile) => profile.awards.filter(row => !/竞赛|competition/i.test(row.type))

function isResumeUrl(value: string): boolean {
  try {
    const url = new URL(value)
    if (url.origin !== 'https://zhaopin.meituan.com') return false
    if (url.pathname === '/web/delivery-confirm') return true
    return url.pathname === '/web/personal-center/resume-detail'
      && url.searchParams.get('type') === 'campus'
      && url.searchParams.get('mode') === 'edit'
  } catch { return false }
}

function documentOf(root: ScanRoot): Document {
  return root.nodeType === 9 ? root as Document : root.ownerDocument!
}

function resumeRoot(root: ScanRoot): HTMLElement | undefined {
  const scope = root.nodeType === 9 ? root as Document : root as HTMLElement
  if (scope.nodeType === 1 && (scope as HTMLElement).classList.contains('resume_detail_edit')) return scope as HTMLElement
  return scope.querySelector<HTMLElement>('.resume_detail_edit') || undefined
}

function moduleFor(root: ScanRoot, section: SectionSpec): HTMLElement | undefined {
  const container = resumeRoot(root)
  if (!container) return undefined
  return Array.from(container.children).find(node => node.classList.contains(section.moduleClass)) as HTMLElement | undefined
}

function recordNodes(module: HTMLElement): HTMLElement[] {
  return Array.from(module.querySelectorAll<HTMLElement>(':scope > .model_list')).filter(visible)
}

function addControlFor(module: HTMLElement): HTMLElement | undefined {
  return Array.from(module.querySelectorAll<HTMLElement>(':scope > .list_add')).find(visible)
}

function itemsIn(scope: Element): HTMLElement[] {
  return Array.from(scope.querySelectorAll<HTMLElement>('.mtd-form-item')).filter(visible)
}

function itemLabel(item: HTMLElement): string {
  return clean(item.querySelector<HTMLElement>(':scope .mtd-form-item-body > .label, :scope .label')?.textContent)
}

function kindIn(item: HTMLElement): ControlKind | undefined {
  if (item.querySelector('.mtd-cascader')) return 'cascade'
  if (item.querySelector('.mtd-date-picker')) return 'date'
  if (item.querySelector('.mtd-select')) return 'select'
  if (item.querySelector('.mtd-checkbox')) return 'checkbox'
  if (item.querySelector('textarea')) return 'textarea'
  if (item.querySelector('input:not([type="checkbox"])')) return 'text'
  return undefined
}

function itemFor(scope: Element, spec: ItemSpec): HTMLElement | undefined {
  const items = itemsIn(scope)
  if (spec.selector) {
    const selector = spec.selector
    const direct = items.find(item => item.matches(selector) || !!item.querySelector(selector))
    if (direct) return direct
  }
  return items.find(item => itemLabel(item) === clean(spec.label) && kindIn(item) === spec.kind)
}

function controlFor(item: HTMLElement, spec: ItemSpec): { element?: HTMLInputElement | HTMLTextAreaElement; trigger?: HTMLElement } {
  if (spec.kind === 'textarea') {
    const element = item.querySelector<HTMLTextAreaElement>('textarea') || undefined
    return { element, trigger: element }
  }
  if (spec.kind === 'checkbox') {
    const element = item.querySelector<HTMLInputElement>('input[type="checkbox"]') || undefined
    return { element, trigger: element?.closest<HTMLElement>('.mtd-checkbox') || element }
  }
  if (spec.kind === 'select') {
    const trigger = item.querySelector<HTMLElement>('.mtd-select') || undefined
    return { element: trigger?.querySelector<HTMLInputElement>('input') || item.querySelector<HTMLInputElement>('input') || undefined, trigger }
  }
  if (spec.kind === 'cascade') {
    const trigger = item.querySelector<HTMLElement>('.mtd-cascader') || undefined
    return { element: trigger?.querySelector<HTMLInputElement>('input') || item.querySelector<HTMLInputElement>('input') || undefined, trigger }
  }
  if (spec.kind === 'date') {
    const trigger = item.querySelector<HTMLElement>('.mtd-date-picker') || undefined
    return { element: trigger?.querySelector<HTMLInputElement>('input') || item.querySelector<HTMLInputElement>('input') || undefined, trigger }
  }
  const element = item.querySelector<HTMLInputElement>('input:not([type="checkbox"])') || undefined
  return { element, trigger: element }
}

function selectedText(trigger: HTMLElement | undefined): string {
  if (!trigger) return ''
  const label = trigger.querySelector<HTMLElement>('.mtd-select-filter-label')
  if (!label || label.classList.contains('mtd-select-filter-hint')) return ''
  return clean(label.getAttribute('label') || label.getAttribute('title') || label.textContent)
}

function controlValue(element: HTMLInputElement | HTMLTextAreaElement, trigger: HTMLElement | undefined, spec: ItemSpec): string {
  if (spec.kind === 'checkbox') return (element as HTMLInputElement).checked ? 'checked' : ''
  if (spec.kind === 'select' || spec.kind === 'cascade') return selectedText(trigger)
  return element.value.trim()
}

function optionsOf(item: HTMLElement, spec: ItemSpec): PageOption[] {
  if (!['select', 'cascade'].includes(spec.kind)) return []
  const raw = item.getAttribute('data-options') || item.querySelector<HTMLElement>('.mtd-select,.mtd-cascader')?.getAttribute('data-options')
  if (!raw) return []
  try {
    const values = JSON.parse(raw) as unknown
    if (!Array.isArray(values)) return []
    return values.flatMap((value, index) => typeof value === 'string' && value.trim()
      ? [{ id: `option-${index}`, label: value.trim(), value: value.trim() }]
      : [])
  } catch { return [] }
}

function evidence(label: string, signals: string[], options: PageOption[]): NonNullable<FieldSnapshot['evidence']> {
  return {
    labelSource: 'adapter',
    labelCandidates: [{ source: 'adapter', text: label }],
    controlSignals: [...signals, `meituan:options:${options.length}`],
    confidence: 1,
  }
}

function disabledControl(element: HTMLInputElement | HTMLTextAreaElement, trigger: HTMLElement | undefined): boolean {
  return element.disabled || !!trigger?.classList.contains('mtd-select-disabled') || !!trigger?.classList.contains('mtd-cascader-disabled')
}

function sectionUnits(root: ScanRoot): { units: Unit[]; fields: FieldSnapshot[]; groups: PageSnapshot['repeatableGroups']; sections: PageSnapshot['sections'] } {
  const units: Unit[] = []
  const fields: FieldSnapshot[] = []
  const groups: PageSnapshot['repeatableGroups'] = []
  const outputSections: PageSnapshot['sections'] = []
  for (const section of sections) {
    const module = moduleFor(root, section)
    if (!module || !visible(module)) continue
    outputSections.push({ sectionId: section.key, label: section.title, canonicalGroup: section.canonicalGroup || null })
    const records = section.repeatable ? recordNodes(module) : [undefined]
    if (section.repeatable && section.canonicalGroup) {
      const add = addControlFor(module)
      groups.push({
        groupId: `meituan:${section.key}`,
        sectionId: section.key,
        label: section.title,
        canonicalGroup: section.canonicalGroup,
        recordCount: records.length,
        addButtonId: add ? `${addPrefix}:${section.key}` : null,
      })
    }
    for (const [recordIndex, record] of records.entries()) {
      const scope = record || module
      const candidates = section.items.flatMap(spec => {
        const item = itemFor(scope, spec)
        if (!item) return []
        const control = controlFor(item, spec)
        if (!control.element) return []
        return [{ spec, item, element: control.element, trigger: control.trigger }]
      })
      const anyOccupied = !!section.repeatable && candidates.some(candidate => !!controlValue(candidate.element, candidate.trigger, candidate.spec))
      for (const candidate of candidates) {
        const { spec, item, element, trigger } = candidate
        const options = optionsOf(item, spec)
        const valueOccupied = !!controlValue(element, trigger, spec)
        const signals = [occupiedRecord, occupied].filter((_, index) => index === 0 ? anyOccupied : valueOccupied)
        const fieldId = `meituan:${section.key}:${recordIndex}:${spec.key}`
        const field: FieldSnapshot = {
          fieldId, sectionId: section.key, recordIndex, label: spec.label || clean(itemLabel(item)) || spec.key,
          controlType: spec.kind === 'date' ? 'month' : spec.kind,
          placeholder: element.getAttribute('placeholder') || '',
          name: spec.key,
          ariaLabel: element.getAttribute('aria-label') || '',
          required: !!item.querySelector(':scope .label .icon') || item.classList.contains('mtd-form-item-required'),
          currentValue: '', occupied: valueOccupied, options, editable: !disabledControl(element, trigger) && !(['text', 'textarea'].includes(spec.kind) && (element.readOnly || element.type === 'file')),
          framePath: [], sensitive: !!spec.sensitive, adapterId: 'mtd', evidence: evidence(spec.label || spec.key, signals, options),
        }
        units.push({ field, item, element, trigger, spec, recordIndex })
        fields.push(field)
      }
    }
    if (section.repeatable && section.canonicalGroup) {
      const add = addControlFor(module)
      if (add) {
        const fieldId = `${addPrefix}:${section.key}`
        fields.push({
          fieldId, sectionId: section.key, recordIndex: records.length, label: clean(add.textContent) || section.addLabel || section.title,
          controlType: 'text', placeholder: '', name: section.canonicalGroup, ariaLabel: '', required: false,
          currentValue: '', occupied: false, options: [], editable: true, framePath: [], sensitive: false,
          semanticRole: 'add_record', adapterId: 'mtd', evidence: evidence(clean(add.textContent), ['meituan:add_record'], []),
        })
      }
    }
  }
  return { units, fields, groups, sections: outputSections }
}

function capture(root: ScanRoot, signal?: AbortSignal): PageSnapshot {
  const scan = sectionUnits(root)
  if (signal) captureEdits(root, signal, scan.units, unit => unit.trigger || unit.element)
  const document = documentOf(root)
  return {
    snapshotVersion: 1,
    capturedAt: new Date().toISOString(),
    page: { platform: 'meituan', url: document.URL, hostname: new URL(document.URL).hostname, title: document.title },
    sections: scan.sections,
    fields: scan.fields,
    repeatableGroups: scan.groups,
    iframes: [],
  }
}

function basicFact(profile: Profile, path: string): Fact {
  const fact = resolveProfileFact(profile, path)
  if (!fact || (typeof fact.value !== 'string' && typeof fact.value !== 'number')) return { reason: 'missing_confirmed_fact' }
  const value = String(fact.value).trim()
  return value ? { value, source: fact.source } : { reason: 'missing_confirmed_fact' }
}

function sourceRecord(section: SectionSpec, profile: Profile, recordIndex: number): RecordSource | undefined {
  if (section.key === 'education') {
    const row = profile.education[recordIndex]
    return row ? { row, path: 'education[]', order: recordIndex } : undefined
  }
  if (section.key === 'language') {
    const row = profile.languages[recordIndex]
    return row ? { row, path: 'languages[]', order: recordIndex } : undefined
  }
  if (section.key === 'work') {
    const merged: RecordSource[] = [
      ...profile.internships.map((row, order) => ({ row, path: 'internships[]', kind: 'internship' as const, order })),
      ...profile.work.map((row, order) => ({ row, path: 'work[]', kind: 'work' as const, order: order + profile.internships.length })),
    ]
    const rank = (row: RecordSource) => {
      const date = parseCalendarDate(String(row.row.start || ''))
      return date ? Number(date.year) * 12 + Number(date.month || 0) : -1
    }
    return merged.sort((left, right) => rank(right) - rank(left) || left.order - right.order)[recordIndex]
  }
  if (section.key === 'projects') {
    const row = profile.projects[recordIndex]
    return row ? { row, path: 'projects[]', order: recordIndex } : undefined
  }
  if (section.key === 'campus') {
    const row = profile.campusActivities[recordIndex]
    return row ? { row, path: 'campusActivities[]', order: recordIndex } : undefined
  }
  if (section.key === 'honor') {
    const row = honorAwards(profile)[recordIndex]
    return row ? { row, path: 'awards[]', order: recordIndex } : undefined
  }
  if (section.key === 'certificate') {
    const row = profile.certificates[recordIndex]
    return row ? { row, path: 'certificates[]', order: recordIndex } : undefined
  }
  if (section.key === 'paper') {
    const row = profile.papers[recordIndex]
    return row ? { row, path: 'papers[]', order: recordIndex } : undefined
  }
  if (section.key === 'competition') {
    const row = categoryAwards(profile)[recordIndex]
    return row ? { row, path: 'awards[]', order: recordIndex } : undefined
  }
  return undefined
}

function targetCount(section: SectionSpec, profile: Profile): number {
  if (section.key === 'basic') return 1
  if (section.key === 'education') return profile.education.length
  if (section.key === 'language') return profile.languages.length
  if (section.key === 'work') return profile.work.length + profile.internships.length
  if (section.key === 'projects') return profile.projects.length
  if (section.key === 'campus') return profile.campusActivities.length
  if (section.key === 'honor') return honorAwards(profile).length
  if (section.key === 'certificate') return profile.certificates.length
  if (section.key === 'paper') return profile.papers.length
  if (section.key === 'competition') return categoryAwards(profile).length
  return 0
}

function sourceFor(record: RecordSource, key: string, inputPaths: string[] = [key]): FillAction['source'] {
  return { type: 'profile', path: `${record.path}.${key}`, inputPaths: inputPaths.map(path => `${record.path}.${path}`), recordIds: [String(record.row.id || '')] }
}

function text(record: RecordSource, key: string): string {
  const value = record.row[key]
  return value == null ? '' : String(value).trim()
}

function factText(record: RecordSource, key: string): Fact {
  const value = text(record, key)
  return value ? { value, source: sourceFor(record, key) } : { reason: 'missing_confirmed_fact' }
}

function educationLevelTarget(value: string): string | undefined {
  const target = ({
    博士: '博士研究生', 博士研究生: '博士研究生', 硕士: '硕士研究生', 硕士研究生: '硕士研究生',
    本科: '大学本科', 大学本科: '大学本科', 专科: '大学专科', 大专: '大学专科', 大学专科: '大学专科',
    高中: '高中/中专', 中专: '高中/中专', 初中: '初中及以下',
  } as Record<string, string>)[value.trim()]
  return target
}

function fullTimeTarget(value: string): string | undefined {
  if (['全日制统招', '全日制非统招'].includes(value.trim())) return '是'
  if (value.trim() === '非全日制') return '否'
  return undefined
}

function languageTarget(value: string): string | undefined {
  const target = ({ '中文': '普通话', '汉语': '普通话', '普通话': '普通话' } as Record<string, string>)[value.trim()] || value.trim()
  return target || undefined
}

function proficiencyTarget(value: string): string | undefined {
  return ({
    '母语': '母语／双语', '母语／双语': '母语／双语', '精通': '无障碍商务沟通', '无障碍商务沟通': '无障碍商务沟通',
    '熟练': '商务会话', '商务会话': '商务会话', '良好': '日常会话', '日常会话': '日常会话', '一般': '入门', '入门': '入门',
  } as Record<string, string>)[value.trim()]
}

function authorOrderTarget(value: string): string | undefined {
  return ({ 第一作者: '一作', 一作: '一作', 第二作者: '二作', 二作: '二作', 第三作者: '三作', 三作: '三作' } as Record<string, string>)[value.trim()]
}

function idTypeTarget(value: string): string | undefined {
  const target = ({ 护照: '中国护照', 香港居民身份证: '香港身份证', 澳门居民身份证: '中国澳门护照' } as Record<string, string>)[value.trim()] || value.trim()
  if (!target || target === '以上都不是') return undefined
  return target
}

function competitionParts(record: RecordSource): Fact {
  const name = text(record, 'name')
  const parents = ['ACM Final', 'ACM Regional', 'IOI', 'NOI', 'Code Jam', 'Top Coder', 'Code Forces', 'KDD Cup', 'Hacker Cup', 'CodeM']
  const awards = ['冠军', '亚军', '季军', '第一', '第二', '第三', '金牌', '银牌', '铜牌', '国家队成员']
  const normalized = normalizeOptionText(name)
  for (const parent of parents) {
    const parentText = normalizeOptionText(parent)
    if (!normalized.startsWith(parentText)) continue
    const rest = normalized.slice(parentText.length).replace(/^[\s/·,，:：-]+|[\s/·,，:：-]+$/g, '')
    const award = awards.find(item => normalizeOptionText(item) === rest)
    if (award) return { value: [parent, award], source: sourceFor(record, 'name') }
  }
  return { reason: 'page_option_not_found' }
}

function factFor(section: SectionSpec, spec: ItemSpec, profile: Profile, recordIndex: number): Fact {
  if (section.key === 'basic') {
    if (spec.key === 'name') return basicFact(profile, 'basic.fullName')
    if (spec.key === 'email') return basicFact(profile, 'basic.email')
    if (spec.key === 'cityName') return basicFact(profile, 'basic.currentLocation.city')
    if (spec.key === 'gender') {
      const fact = basicFact(profile, 'basic.gender')
      if ('reason' in fact) return fact
      const target = ['男', '女'].includes(String(fact.value)) ? String(fact.value) : ''
      return target ? { value: target, source: fact.source } : { reason: 'page_option_not_found' }
    }
    if (spec.key === 'idType') {
      const fact = basicFact(profile, 'basic.idType')
      if ('reason' in fact) return fact
      const target = idTypeTarget(String(fact.value))
      return target ? { value: target, source: fact.source } : { reason: 'page_option_not_found' }
    }
    if (spec.key === 'idNumber') {
      if (!idTypeTarget(profile.basic.idType)) return { reason: 'record_dependency_unresolved' }
      return basicFact(profile, 'basic.idNumber')
    }
    if (spec.key === 'phone' || spec.key === 'phoneCountryCode') return { reason: 'not_editable' }
    return { reason: 'missing_confirmed_fact' }
  }
  const record = sourceRecord(section, profile, recordIndex)
  if (!record) return { reason: 'extra_records_manual' }
  if (spec.kind === 'checkbox') {
    const ongoing = /^(?:至今|现在|present|now)$/i.test(text(record, 'end'))
    return ongoing ? { value: 'true', source: sourceFor(record, 'end') } : { reason: 'not_applicable' }
  }
  if (section.key === 'education') {
    if (spec.key === 'collegeName') return factText(record, 'college')
    if (spec.key === 'mentor') return factText(record, 'tutorName')
    if (spec.key === 'labLevelName') return factText(record, 'labLevel')
    if (spec.key === 'laboratory') {
      const level = text(record, 'labLevel')
      if (!level) return { reason: 'record_dependency_unresolved' }
      if (level === '无') return { reason: 'not_applicable' }
      return factText(record, 'laboratory')
    }
    if (['school', 'major', 'researchDirection'].includes(spec.key)) return factText(record, spec.key)
    if (spec.key === 'degreeName') {
      const value = text(record, 'level') || text(record, 'degree')
      const target = educationLevelTarget(value)
      return target ? { value: target, source: sourceFor(record, 'level', ['level', 'degree']) } : { reason: 'page_option_not_found' }
    }
    if (spec.key === 'scoreRankingName') {
      const value = text(record, 'classRanking') || text(record, 'majorRanking') || text(record, 'ranking')
      return value ? { value, source: sourceFor(record, 'classRanking', ['classRanking', 'majorRanking', 'ranking']) } : { reason: 'missing_confirmed_fact' }
    }
    if (spec.key === 'fullTimeStatus') {
      const target = fullTimeTarget(text(record, 'studyMode'))
      return target ? { value: target, source: sourceFor(record, 'studyMode') } : { reason: 'page_option_not_found' }
    }
    if (spec.key === 'labLevelName' || spec.key === 'laboratory') return { reason: 'missing_confirmed_fact' }
    if (spec.key === 'startDate' || spec.key === 'endDate') {
      const key = spec.key === 'startDate' ? 'start' : 'end'
      const raw = text(record, key)
      if (/^(?:至今|现在|present|now)$/i.test(raw) && spec.key === 'endDate') return { reason: 'not_applicable' }
      return raw ? { value: raw, source: sourceFor(record, key) } : { reason: 'missing_confirmed_fact' }
    }
  }
  if (section.key === 'language') {
    if (spec.key === 'languageName') {
      const target = languageTarget(text(record, 'name'))
      return target ? { value: target, source: sourceFor(record, 'name') } : { reason: 'missing_confirmed_fact' }
    }
    if (spec.key === 'levelName') {
      const target = proficiencyTarget(text(record, 'proficiency'))
      return target ? { value: target, source: sourceFor(record, 'proficiency') } : { reason: 'page_option_not_found' }
    }
    if (spec.key === 'examinationName') return factText(record, 'certificate')
    if (spec.key === 'score') return factText(record, 'score')
  }
  if (section.key === 'work') {
    if (spec.key === 'companyName') return factText(record, 'organization')
    if (spec.key === 'position') return factText(record, 'role')
    if (spec.key === 'department') return factText(record, 'department')
    if (spec.key === 'workTypeName') return { value: record.kind === 'internship' ? '实习' : '正式', source: sourceFor(record, 'organization') }
    if (spec.key === 'startDate' || spec.key === 'endDate') {
      const key = spec.key === 'startDate' ? 'start' : 'end'
      const raw = text(record, key)
      if (/^(?:至今|现在|present|now)$/i.test(raw) && spec.key === 'endDate') return { reason: 'not_applicable' }
      return raw ? { value: raw, source: sourceFor(record, key) } : { reason: 'missing_confirmed_fact' }
    }
    if (spec.key === 'workDescription') return factText(record, 'description')
  }
  if (section.key === 'projects') {
    if (spec.key === 'projectName' || spec.key === 'projectPosition' || spec.key === 'projectUrl') {
      const key = spec.key === 'projectName' ? 'name' : spec.key === 'projectPosition' ? 'role' : 'url'
      return factText(record, key)
    }
    if (spec.key === 'startDate' || spec.key === 'endDate') {
      const key = spec.key === 'startDate' ? 'start' : 'end'
      const raw = text(record, key)
      if (/^(?:至今|现在|present|now)$/i.test(raw) && spec.key === 'endDate') return { reason: 'not_applicable' }
      return raw ? { value: raw, source: sourceFor(record, key) } : { reason: 'missing_confirmed_fact' }
    }
    if (spec.key === 'projectDescription') return factText(record, 'description')
  }
  if (section.key === 'campus') {
    if (spec.key === 'experienceName') {
      const value = text(record, 'name') || text(record, 'organization')
      return value ? { value, source: sourceFor(record, text(record, 'name') ? 'name' : 'organization') } : { reason: 'missing_confirmed_fact' }
    }
    if (spec.key === 'role') return factText(record, 'role')
    if (spec.key === 'startDate' || spec.key === 'endDate') {
      const key = spec.key === 'startDate' ? 'start' : 'end'
      const raw = text(record, key)
      if (/^(?:至今|现在|present|now)$/i.test(raw) && spec.key === 'endDate') return { reason: 'not_applicable' }
      return raw ? { value: raw, source: sourceFor(record, key) } : { reason: 'missing_confirmed_fact' }
    }
    if (spec.key === 'experienceDescription') return factText(record, 'description')
  }
  if (section.key === 'honor') return factText(record, spec.key === 'honorName' ? 'name' : 'description')
  if (section.key === 'certificate') return factText(record, 'name')
  if (section.key === 'paper') {
    if (spec.key === 'thesisName') return factText(record, 'title')
    if (spec.key === 'thesisLevelName') {
      const channel = text(record, 'submissionChannel')
      const value = channel || text(record, 'venue')
      return value ? { value, source: sourceFor(record, channel ? 'submissionChannel' : 'venue') } : { reason: 'missing_confirmed_fact' }
    }
    if (spec.key === 'authorOrderName') {
      const target = authorOrderTarget(text(record, 'authorOrder'))
      return target ? { value: target, source: sourceFor(record, 'authorOrder') } : { reason: 'page_option_not_found' }
    }
    if (spec.key === 'influenceFactor') {
      const value = text(record, 'influenceFactor')
      if (!value) return { reason: 'missing_confirmed_fact' }
      return influenceFactorPattern.test(value) ? { value, source: sourceFor(record, 'influenceFactor') } : { reason: 'page_format_invalid' }
    }
    return { reason: 'missing_confirmed_fact' }
  }
  if (section.key === 'competition') return competitionParts(record)
  return { reason: 'missing_confirmed_fact' }
}

function plan(snapshot: PageSnapshot, profile: Profile): FillPlan {
  const actions: FillAction[] = []
  const manualFields: FillPlan['manualFields'] = []
  const manual = (field: FieldSnapshot, reason: string) => manualFields.push({ fieldId: field.fieldId, reason })
  if (snapshot.page.platform !== 'meituan' || !isResumeUrl(snapshot.page.url)) return { status: 'values_ready', modelMode: 'rules', actions, manualFields }
  for (const field of snapshot.fields) {
    if (field.semanticRole) continue
    const section = sectionByKey.get(field.sectionId)
    const spec = section?.items.find(item => item.key === field.name)
    if (!section || !spec) { manual(field, 'unsupported_control'); continue }
    if (field.recordIndex >= targetCount(section, profile)) { manual(field, 'extra_records_manual'); continue }
    if (!field.editable) { manual(field, 'not_editable'); continue }
    if (spec.manualReason) { manual(field, spec.manualReason); continue }
    const fact = factFor(section, spec, profile, field.recordIndex)
    if ('reason' in fact) { manual(field, fact.reason); continue }
    const base = {
      actionId: `fill:${field.fieldId}`, fieldId: field.fieldId, source: fact.source, confidence: 1,
      mappingTier: fact.mappingTier, matchScore: fact.matchScore, matchMargin: fact.matchMargin, runnerUpLabel: fact.runnerUpLabel,
      groupId: section.repeatable ? `meituan:${section.key}` : undefined, recordIndex: field.recordIndex,
    }
    if (spec.kind === 'text' || spec.kind === 'textarea') {
      const value = String(fact.value)
      if (spec.maxLength && value.length > spec.maxLength) { manual(field, 'source_exceeds_field_max'); continue }
      actions.push({ ...base, type: 'set_text', value, expected: { text: value } })
    } else if (spec.kind === 'date') {
      const value = projectCalendarDate(String(fact.value), 'month')
      if (!value) { manual(field, 'date_precision_insufficient'); continue }
      actions.push({ ...base, type: 'set_date', value, expected: { text: value } })
    } else if (spec.kind === 'select') {
      if (spec.key === 'scoreRankingName' && field.options.length) {
        const bucket = matchRankingBucket(String(fact.value), field.options.map(option => option.label))
        if (!bucket) { manual(field, 'page_option_not_found'); continue }
        actions.push({ ...base, type: 'select_option', value: bucket.value, mappingTier: bucket.tier, expected: { text: bucket.value } })
      } else {
        actions.push({ ...base, type: 'select_option', value: String(fact.value), expected: { text: String(fact.value) } })
      }
    } else if (spec.kind === 'cascade') {
      const values = Array.isArray(fact.value) ? fact.value.map(String) : [String(fact.value)]
      actions.push({ ...base, type: 'select_option', value: values, expected: { text: values.join('/') } })
    } else if (spec.kind === 'checkbox') {
      actions.push({ ...base, type: 'choose_checkbox', value: 'true' })
    } else {
      manual(field, 'unsupported_control')
    }
  }
  for (const field of snapshot.fields) {
    if (field.semanticRole !== 'add_record') continue
    const group = snapshot.repeatableGroups.find(item => item.addButtonId === field.fieldId)
    if (!group) continue
    const section = sectionByKey.get(group.sectionId)
    if (!section || targetCount(section, profile) <= group.recordCount) continue
    actions.push({
      actionId: `add:${group.groupId}:${group.recordCount}`,
      fieldId: field.fieldId,
      type: 'add_record',
      value: '',
      source: { type: 'rule' },
      confidence: 1,
      groupId: group.groupId,
      recordIndex: group.recordCount,
    })
  }
  const recordTasks = snapshot.repeatableGroups.map(group => {
    const section = sectionByKey.get(group.sectionId)
    return { groupId: group.groupId, canonicalGroup: group.canonicalGroup, targetCount: section ? targetCount(section, profile) : 0 }
  })
  return { status: 'values_ready', modelMode: 'rules', actions, manualFields, recordTasks }
}

function resolved(root: ScanRoot, fieldId: string): Unit | undefined {
  return sectionUnits(root).units.find(unit => unit.field.fieldId === fieldId)
}

function visibleBy<T extends Element>(selector: string, document: Document): T | undefined {
  return Array.from(document.querySelectorAll<T>(selector))
    .filter(node => visible(node) && !node.className.includes('-leave') && ownerWindow(node).getComputedStyle(node).pointerEvents !== 'none')
    .at(-1)
}

function pointer(element: Element) {
  const view = ownerWindow(element)
  element.dispatchEvent(new view.MouseEvent('mousedown', { bubbles: true, cancelable: true, view, button: 0 }))
  element.dispatchEvent(new view.MouseEvent('mouseup', { bubbles: true, cancelable: true, view, button: 0 }))
  element.dispatchEvent(new view.MouseEvent('click', { bubbles: true, cancelable: true, view, button: 0 }))
}

/** MTD ignores untrusted pointer events for some menu portals; invoke the owning React handler first. */
type PageAction = {
  handled: boolean
  reason?: string
  selectedLabel?: string
  mappingTier?: SelectMatch['mappingTier']
  matchScore?: number
  matchMargin?: number
  runnerUpLabel?: string
}

async function pageWorldAction(element: Element, kind: 'activate' | 'hover' | 'select', payload: { value?: string; region?: boolean; match?: 'college' | 'languageExam' } = {}): Promise<PageAction> {
  if (typeof chrome === 'undefined' || !chrome.runtime?.id) return { handled: false, reason: 'extension_bridge_unavailable' }
  const id = `mt-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`
  element.setAttribute('data-recruitment-meituan-id', id)
  try {
    const response = await chrome.runtime.sendMessage({
      source: 'recruitment-content-page-world',
      op: 'MEITUAN_PAGE_ACTION',
      payload: { id, kind, ...payload },
    }) as { ok?: boolean; data?: PageAction; error?: string } | undefined
    return response?.ok && response.data ? response.data : { handled: false, reason: response?.error || 'page_world_unavailable' }
  } finally {
    element.removeAttribute('data-recruitment-meituan-id')
  }
}

async function activate(element: Element) {
  const action = await pageWorldAction(element, 'activate')
  if (action.handled) return
  const target = element.matches('[role="button"]')
    ? element
    : element.querySelector<HTMLElement>('[role="button"]') || element.closest<HTMLElement>('[role="button"]') || element
  const reactKey = Object.keys(target).find(key => key.startsWith('__reactInternalInstance$') || key.startsWith('__reactEventHandlers$'))
  const props = reactKey ? (target as unknown as Record<string, { memoizedProps?: Record<string, unknown> } & Record<string, unknown>>)[reactKey] : undefined
  const handlers = props?.memoizedProps || props
  for (const name of ['onMouseDown', 'onClick'] as const) {
    const handler = handlers?.[name]
    if (typeof handler !== 'function') continue
    handler({
      type: name === 'onMouseDown' ? 'mousedown' : 'click', target, currentTarget: target, button: 0, nativeEvent: {},
      preventDefault() {}, stopPropagation() {}, isDefaultPrevented() { return false }, isPropagationStopped() { return false },
    })
    return
  }
  pointer(element)
}

function hover(element: Element) {
  const view = ownerWindow(element)
  element.dispatchEvent(new view.MouseEvent('mouseover', { bubbles: true, cancelable: true, view }))
  element.dispatchEvent(new view.MouseEvent('mouseenter', { bubbles: false, cancelable: true, view }))
  element.dispatchEvent(new view.MouseEvent('mousemove', { bubbles: true, cancelable: true, view }))
}

async function hoverReact(element: Element): Promise<boolean> {
  const action = await pageWorldAction(element, 'hover')
  if (action.handled) return true
  hover(element)
  return false
}

function closePopups(document: Document) {
  const target = document.activeElement || document.body
  const view = ownerWindow(target)
  target.dispatchEvent(new view.KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }))
  target.dispatchEvent(new view.KeyboardEvent('keyup', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }))
  pointer(document.body)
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
    await pause(node, 50, signal)
  }
  return test()
}

function optionLabel(node: HTMLElement): string {
  return clean(node.getAttribute('label') || node.getAttribute('title') || node.textContent)
}

function optionMatchFor(value: string, nodes: HTMLElement[], region = false): HTMLElement | undefined {
  const target = clean(value)
  const exact = nodes.filter(node => optionLabel(node) === target)
  if (exact.length === 1) return exact[0]
  const normalized = nodes.filter(node => normalizeOptionText(optionLabel(node)) === normalizeOptionText(target))
  if (normalized.length === 1) return normalized[0]
  if (!region) return undefined
  const suffix = /(特别行政区|壮族自治区|回族自治区|维吾尔自治区|自治区|省|市|地区|盟|县|区)$/
  const wanted = normalizeOptionText(target.replace(suffix, ''))
  const loose = nodes.filter(node => normalizeOptionText(optionLabel(node).replace(suffix, '')) === wanted)
  return loose.length === 1 ? loose[0] : undefined
}

function setQueryValue(input: HTMLInputElement, value: string) {
  const view = ownerWindow(input)
  input.focus()
  const setter = Object.getOwnPropertyDescriptor(view.HTMLInputElement.prototype, 'value')?.set
  if (!setter) throw new Error('native_setter_unavailable')
  setter.call(input, value)
  input.dispatchEvent(new view.Event('input', { bubbles: true, composed: true }))
}

type ReactProps = Record<string, unknown>

function reactPropsChain(element: Element): ReactProps[] {
  const key = Object.keys(element).find(item => item.startsWith('__reactInternalInstance$'))
  let fiber = key ? (element as unknown as Record<string, { return?: unknown; memoizedProps?: ReactProps } | undefined>)[key] : undefined
  const output: ReactProps[] = []
  for (let depth = 0; depth < 12 && fiber; depth++) {
    if (fiber.memoizedProps) output.push(fiber.memoizedProps)
    fiber = fiber.return as typeof fiber
  }
  return output
}

function remoteOptionLabel(option: Record<string, unknown>): string {
  return clean(String(option.name || option.label || option.value || ''))
}

function bigramDice(left: string, right: string): number {
  if (left === right) return 1
  if (left.length < 2 || right.length < 2) return 0
  const counts = new Map<string, number>()
  for (let index = 0; index < left.length - 1; index++) counts.set(left.slice(index, index + 2), (counts.get(left.slice(index, index + 2)) || 0) + 1)
  let shared = 0
  for (let index = 0; index < right.length - 1; index++) {
    const bigram = right.slice(index, index + 2)
    const remaining = counts.get(bigram) || 0
    if (remaining > 0) { shared++; counts.set(bigram, remaining - 1) }
  }
  return (2 * shared) / (left.length - 1 + right.length - 1)
}

function collegeStem(value: string): string {
  return normalizeOptionText(value).replace(/(学院|系|院|学部|研究院|中心|实验室)$/, '')
}

function languageExamStem(value: string): string {
  const compact = value.trim().toUpperCase().replace(/[\s_-]/g, '')
  return ({
    CET4: 'CET4', '大学英语四级': 'CET4', '英语四级': 'CET4', '四级': 'CET4',
    CET6: 'CET6', '大学英语六级': 'CET6', '英语六级': 'CET6', '六级': 'CET6',
    TEM4: 'TEM4', '英语专业四级': 'TEM4', '专四': 'TEM4',
    TEM8: 'TEM8', '英语专业八级': 'TEM8', '专八': 'TEM8',
    TOEFL: 'TOEFL', '托福': 'TOEFL', IELTS: 'IELTS', '雅思': 'IELTS', GRE: 'GRE', OTHER: 'OTHER', '其他': 'OTHER',
  } as Record<string, string>)[compact] || compact
}

function selectMatchFor(target: string, options: Array<{ label: string; option?: Record<string, unknown>; node?: HTMLElement }>, mode?: 'city' | 'college' | 'languageExam' | 'ranking'): (SelectMatch & { option?: Record<string, unknown>; node?: HTMLElement }) | undefined {
  const wanted = clean(target)
  const exact = options.filter(option => option.label === wanted)
  if (exact.length === 1) return { ...exact[0], mappingTier: 'exact', matchScore: 1, matchMargin: 1 }
  const normalized = options.filter(option => normalizeOptionText(option.label) === normalizeOptionText(wanted))
  if (normalized.length === 1) return { ...normalized[0], mappingTier: 'normalized', matchScore: 0.98, matchMargin: 0.98 }
  if (mode === 'ranking') {
    const bucket = matchRankingBucket(wanted, options.map(option => option.label))
    if (!bucket) return undefined
    const ranked = options.filter(option => normalizeOptionText(option.label) === normalizeOptionText(bucket.value))
    return ranked.length === 1 ? { ...ranked[0], mappingTier: bucket.tier, matchScore: bucket.tier === 'exact' ? 1 : 0.98, matchMargin: 1 } : undefined
  }
  if (mode === 'city') {
    const suffix = /(特别行政区|壮族自治区|回族自治区|维吾尔自治区|自治区|省|市|地区|盟|县|区)$/
    const loose = options.filter(option => normalizeOptionText(option.label.replace(suffix, '')) === normalizeOptionText(wanted.replace(suffix, '')))
    if (loose.length === 1) return { ...loose[0], mappingTier: 'normalized', matchScore: 0.96, matchMargin: 0.96 }
    return undefined
  }
  if (mode !== 'college' && mode !== 'languageExam') return undefined
  const stem = mode === 'college' ? collegeStem : languageExamStem
  const wantedStem = stem(wanted)
  if (mode === 'languageExam') {
    const canonical = options.filter(option => stem(option.label) === wantedStem)
    if (canonical.length === 1) return { ...canonical[0], mappingTier: 'normalized', matchScore: 0.96, matchMargin: 0.96 }
  }
  const scored = options.map(option => {
    const candidateStem = stem(option.label)
    let score = bigramDice(wantedStem, candidateStem)
    if (wantedStem === candidateStem) score = 0.96
    else if (wantedStem.length >= 4 && candidateStem.length >= 4 && (wantedStem.includes(candidateStem) || candidateStem.includes(wantedStem))) score = Math.max(score, 0.9)
    return { option, score }
  }).filter(entry => entry.score > 0).sort((left, right) => right.score - left.score || left.option.label.localeCompare(right.option.label))
  const [winner, runnerUp] = scored
  if (!winner || winner.score < 0.8) return undefined
  const margin = runnerUp ? winner.score - runnerUp.score : winner.score
  if (runnerUp && margin < 0.08) return undefined
  return { ...winner.option, mappingTier: 'fuzzy', matchScore: winner.score, matchMargin: margin, runnerUpLabel: runnerUp?.option.label }
}

function remoteOptions(options: Record<string, unknown>[]) {
  return options.map(option => ({ option, label: remoteOptionLabel(option) })).filter(option => !!option.label)
}

async function chooseReactSelect(trigger: HTMLElement, value: string, mode?: 'city' | 'college' | 'languageExam' | 'ranking'): Promise<SelectMatch | undefined> {
  const action = await pageWorldAction(trigger, 'select', { value, region: mode === 'city', match: mode === 'college' ? 'college' : mode === 'languageExam' ? 'languageExam' : undefined })
  if (action.handled && action.selectedLabel && action.mappingTier && action.matchScore !== undefined && action.matchMargin !== undefined) {
    return { label: action.selectedLabel, mappingTier: action.mappingTier, matchScore: action.matchScore, matchMargin: action.matchMargin, runnerUpLabel: action.runnerUpLabel }
  }
  if (action.reason === 'page_option_not_found' && mode !== 'ranking') throw new Error('page_option_not_found')
  const candidates = reactPropsChain(trigger).filter(props => typeof props.onFetchData === 'function' && typeof props.onChange === 'function')
  const props = candidates.at(-1)
  if (!props) return undefined
  let options: Record<string, unknown>[] = []
  for (const filter of [value, '']) {
    try {
      const result = await (props.onFetchData as (filter: string) => unknown)(filter)
      if (Array.isArray(result)) options = result.filter((item): item is Record<string, unknown> => !!item && typeof item === 'object')
    } catch { /* Try the next filter or fall back to the rendered popup. */ }
    if (selectMatchFor(value, remoteOptions(options), mode)) break
  }
  const match = selectMatchFor(value, remoteOptions(options), mode)
  if (!match?.option) return undefined
  await (props.onChange as (option: Record<string, unknown>) => unknown)(match.option)
  return { label: match.label, mappingTier: match.mappingTier, matchScore: match.matchScore, matchMargin: match.matchMargin, runnerUpLabel: match.runnerUpLabel }
}

async function chooseSelect(unit: Unit, value: string, signal: AbortSignal): Promise<SelectMatch> {
  if (!unit.trigger) throw new Error('unsafe_or_unavailable_control')
  const document = documentOf(unit.element)
  const mode = unit.spec.key === 'cityName' ? 'city' : unit.spec.key === 'collegeName' ? 'college' : unit.spec.key === 'examinationName' ? 'languageExam' : unit.spec.key === 'scoreRankingName' ? 'ranking' : undefined
  let reactMatch: SelectMatch | undefined
  try { reactMatch = await chooseReactSelect(unit.trigger, value, mode) }
  catch (error) {
    if (!unit.spec.fallbackOption || !(error instanceof Error && error.message === 'page_option_not_found')) throw error
  }
  if (reactMatch) {
    if (await until(unit.trigger, () => normalizeOptionText(selectedText(unit.trigger)) === normalizeOptionText(reactMatch.label), 1200, signal)) return reactMatch
  }
  const filter = unit.trigger.querySelector<HTMLElement>('.mtd-select-filter') || unit.trigger
  await activate(filter)
  const opened = await until(unit.trigger, () => !!visibleBy<HTMLElement>('.mtd-select-popup-wrapper', document), 1800, signal)
  if (!opened) throw new Error('popup_not_opened')
  const popup = () => visibleBy<HTMLElement>('.mtd-select-popup-wrapper', document)
  const nodes = () => Array.from(popup()?.querySelectorAll<HTMLElement>('.mtd-select-item') || []).filter(visible)
  let match = selectMatchFor(value, nodes().map(node => ({ node, label: optionLabel(node) })), mode)
  if (!match) {
    const input = unit.trigger.querySelector<HTMLInputElement>('input') || (document.activeElement instanceof HTMLInputElement ? document.activeElement : undefined)
    if (input) {
      setQueryValue(input, '')
      setQueryValue(input, value)
    }
    await until(unit.trigger, () => !!selectMatchFor(value, nodes().map(node => ({ node, label: optionLabel(node) })), mode), 2600, signal)
    match = selectMatchFor(value, nodes().map(node => ({ node, label: optionLabel(node) })), mode)
  }
  if (!match?.node && unit.spec.fallbackOption) {
    const fallback = unit.spec.fallbackOption
    const fallbackNode = () => nodes().find(node => normalizeOptionText(optionLabel(node)) === normalizeOptionText(fallback))
    let node = fallbackNode()
    if (!node) {
      const input = unit.trigger.querySelector<HTMLInputElement>('input') || (document.activeElement instanceof HTMLInputElement ? document.activeElement : undefined)
      if (input) { setQueryValue(input, ''); setQueryValue(input, fallback) }
      await until(unit.trigger, () => !!fallbackNode(), 2600, signal)
      node = fallbackNode()
    }
    if (node) {
      node.scrollIntoView({ block: 'nearest' })
      await activate(node)
      if (!await until(unit.trigger, () => !popup(), 1200, signal)) { closePopups(document); throw new Error('popup_not_closed') }
      await pause(unit.element, 120, signal)
      return { label: optionLabel(node), mappingTier: 'fallback_other', matchScore: 0, matchMargin: 0 }
    }
  }
  if (!match?.node) { closePopups(document); throw new Error('page_option_not_found') }
  match.node.scrollIntoView({ block: 'nearest' })
  await activate(match.node)
  if (!await until(unit.trigger, () => !popup(), 1200, signal)) { closePopups(document); throw new Error('popup_not_closed') }
  await pause(unit.element, 120, signal)
  return { label: match.label, mappingTier: match.mappingTier, matchScore: match.matchScore, matchMargin: match.matchMargin, runnerUpLabel: match.runnerUpLabel }
}

function visibleDatePopup(document: Document): HTMLElement | undefined {
  return visibleBy<HTMLElement>('.mtd-datepicker-pop-wrapper', document)
}

async function chooseDate(unit: Unit, value: string, signal: AbortSignal) {
  const document = documentOf(unit.element)
  const [year, month] = value.split('-')
  if (!year || !month) throw new Error('date_precision_insufficient')
  unit.element.focus()
  pointer(unit.element)
  if (!await until(unit.element, () => !!visibleDatePopup(document), 1800, signal)) throw new Error('popup_not_opened')
  const popup = () => visibleDatePopup(document)
  const yearButton = popup()?.querySelector<HTMLElement>('.mtd-month-calendar-year-btn')
  if (!yearButton) throw new Error('date_panel_missing')
  await activate(yearButton)
  if (!await until(unit.element, () => !!popup()?.querySelector('.mtd-year-panel'), 1200, signal)) throw new Error('date_panel_missing')
  for (let attempt = 0; attempt < 12; attempt++) {
    const yearNode = Array.from(popup()?.querySelectorAll<HTMLElement>('.mtd-year-panel-list-data') || [])
      .filter(visible)
      .find(node => clean(node.textContent) === year && !node.closest('.disabled-year'))
    if (yearNode) {
      await activate(yearNode)
      await pause(unit.element, 140, signal)
      break
    }
    const range = clean(popup()?.querySelector<HTMLElement>('.mtd-month-calendar-year-header-range')?.textContent)
    const [from, to] = range.split('-').map(Number)
    if (!from || !to) throw new Error('date_panel_missing')
    const switcher = popup()?.querySelector<HTMLElement>(Number(year) < from ? '.mtd-month-calendar-year-header .left-switcher' : '.mtd-month-calendar-year-header .right-switcher')
    if (!switcher) throw new Error('date_out_of_range')
    await activate(switcher)
    await pause(unit.element, 120, signal)
  }
  const monthNode = Array.from(popup()?.querySelectorAll<HTMLElement>('.mtd-month-panel-list-data') || [])
    .filter(visible)
    .find(node => clean(node.textContent) === `${Number(month)}月` && !node.closest('.disabled-month'))
  if (!monthNode) throw new Error('date_out_of_range')
  await activate(monthNode)
  if (!await until(unit.element, () => !popup(), 1200, signal)) { closePopups(document); throw new Error('popup_not_closed') }
  await pause(unit.element, 120, signal)
}

async function chooseCascade(unit: Unit, values: string[], signal: AbortSignal) {
  if (!unit.trigger || !values.length) throw new Error('unsafe_or_unavailable_control')
  const document = documentOf(unit.element)
  const filter = unit.trigger.querySelector<HTMLElement>('.mtd-select-filter') || unit.trigger
  await activate(filter)
  if (!await until(unit.trigger, () => !!visibleBy<HTMLElement>('.mtd-cascader-popup-wrapper', document), 1800, signal)) throw new Error('popup_not_opened')
  const popup = () => visibleBy<HTMLElement>('.mtd-cascader-popup-wrapper', document)
  for (const [index, value] of values.entries()) {
    const menus = Array.from(popup()?.querySelectorAll<HTMLElement>('.mtd-cascader-menu') || []).filter(visible)
    const menu = menus[index]
    if (!menu) { closePopups(document); throw new Error('cascade_menu_missing') }
    const nodes = Array.from(menu.querySelectorAll<HTMLElement>('.mtd-cascader-menu-item')).filter(visible)
    const node = optionMatchFor(value, nodes)
    if (!node) { closePopups(document); throw new Error('page_option_not_found') }
    node.scrollIntoView({ block: 'nearest' })
    if (index < values.length - 1) {
      await hoverReact(node)
      if (!await until(unit.element, () => Array.from(popup()?.querySelectorAll<HTMLElement>('.mtd-cascader-menu') || []).filter(visible).length > index + 1, 1000, signal)) await activate(node)
      if (!await until(unit.element, () => Array.from(popup()?.querySelectorAll<HTMLElement>('.mtd-cascader-menu') || []).filter(visible).length > index + 1, 1000, signal)) throw new Error('cascade_menu_missing')
    } else {
      await activate(node)
      if (!await until(unit.element, () => !popup(), 1200, signal)) { closePopups(document); throw new Error('popup_not_closed') }
    }
    await pause(unit.element, 120, signal)
  }
}

async function chooseCheckbox(unit: Unit, signal: AbortSignal) {
  const input = unit.element as HTMLInputElement
  if (!input.checked) await activate(unit.trigger || input)
  await pause(input, 140, signal)
}

async function addRecord(root: ScanRoot, action: FillAction, signal: AbortSignal) {
  const section = sectionByKey.get(action.fieldId.startsWith(`${addPrefix}:`) ? action.fieldId.slice(addPrefix.length + 1) : '')
  const module = section ? moduleFor(root, section) : undefined
  if (!section || !module) return { status: 'failed' as const, verified: false, reason: 'record_add_unavailable' }
  const before = recordNodes(module).length
  if (action.recordIndex !== before) return { status: 'failed' as const, verified: false, reason: 'add_precondition_failed' }
  const button = addControlFor(module)
  if (!button) return { status: 'failed' as const, verified: false, reason: 'record_add_unavailable' }
  await activate(button)
  const grew = await until(button, () => recordNodes(module).length > before, 3000, signal)
  return grew ? { status: 'filled' as const, verified: true, reason: 'verified' } : { status: 'failed' as const, verified: false, reason: 'record_not_added' }
}

async function execute(root: ScanRoot, action: FillAction, signal: AbortSignal) {
  if (signal.aborted) return { status: 'failed' as const, verified: false, reason: 'operation_cancelled' }
  if (userEdited(root, action.fieldId, signal)) return { status: 'failed' as const, verified: false, reason: 'trusted_user_edit_before_write' }
  if (action.type === 'add_record') return addRecord(root, action, signal)
  if (action.type === 'save_record') return { status: 'failed' as const, verified: false, reason: 'unsupported_action' }
  const unit = resolved(root, action.fieldId)
  if (!unit || !unit.field.editable) return { status: 'failed' as const, verified: false, reason: 'unsafe_or_unavailable_control' }
  if (verify(root, action)) return { status: 'filled' as const, verified: true, reason: 'verified', ...(action.mappingTier ? { mappingTier: action.mappingTier } : {}) }
  const value = Array.isArray(action.value) ? action.value.map(String) : String(action.value)
  const document = documentOf(unit.element)
  let selectMatch: SelectMatch | undefined
  const original = action.type === 'set_text' ? unit.element.value : undefined
  const failure = (reason: string) => {
    if (userEdited(root, action.fieldId, signal)) return { status: 'failed' as const, verified: false, reason: 'trusted_user_edit_before_write' }
    if (original) {
      const live = resolved(root, action.fieldId)
      const input = live?.element
      if (live?.field.editable && (input instanceof HTMLInputElement || input instanceof HTMLTextAreaElement) && input.value !== original) {
        try { nativeWrite(input, original) } catch { /* 下方检查恢复结果 */ }
        if (input.value !== original) return { status: 'blocked' as const, verified: false, reason: 'rollback_unverified' }
      }
    }
    return { status: 'failed' as const, verified: false, reason }
  }
  try {
    if (action.type === 'set_text' && (unit.spec.kind === 'text' || unit.spec.kind === 'textarea')) {
      if (unit.spec.maxLength && String(value).length > unit.spec.maxLength) throw new Error('source_exceeds_field_max')
      nativeWrite(unit.element, String(value))
    } else if (action.type === 'select_option' && unit.spec.kind === 'select') {
      selectMatch = await chooseSelect(unit, String(value), signal)
      const matches = selectedMatchesByRoot.get(root) || new Map<string, SelectMatch & { target: string }>()
      matches.set(action.fieldId, { ...selectMatch, target: String(value) })
      selectedMatchesByRoot.set(root, matches)
    } else if (action.type === 'select_option' && unit.spec.kind === 'cascade' && Array.isArray(action.value)) {
      await chooseCascade(unit, action.value.map(String), signal)
    } else if (action.type === 'set_date' && unit.spec.kind === 'date') {
      await chooseDate(unit, String(value), signal)
    } else if (action.type === 'choose_checkbox' && unit.spec.kind === 'checkbox') {
      await chooseCheckbox(unit, signal)
    } else throw new Error('unsupported_action')
    await pause(unit.element, 120, signal)
    if (verify(root, action)) {
      return {
        status: 'filled' as const, verified: true, reason: 'verified',
        mappingTier: action.mappingTier && action.mappingTier !== 'exact' ? action.mappingTier : selectMatch?.mappingTier || action.mappingTier,
        matchScore: selectMatch?.matchScore ?? action.matchScore,
        matchMargin: selectMatch?.matchMargin ?? action.matchMargin,
        runnerUpLabel: selectMatch?.runnerUpLabel ?? action.runnerUpLabel,
      }
    }
    closePopups(document)
    return failure('readback_mismatch')
  } catch (error) {
    closePopups(document)
    return failure(error instanceof Error ? error.message : 'write_failed')
  }
}

function verify(root: ScanRoot, action: FillAction): boolean {
  if (action.type === 'add_record') {
    const section = sectionByKey.get(action.fieldId.startsWith(`${addPrefix}:`) ? action.fieldId.slice(addPrefix.length + 1) : '')
    const module = section ? moduleFor(root, section) : undefined
    return !!module && recordNodes(module).length > (action.recordIndex || 0)
  }
  const unit = resolved(root, action.fieldId)
  if (!unit) return false
  const value = Array.isArray(action.value) ? action.value.map(String) : String(action.value)
  if (unit.spec.kind === 'textarea') return sameConfirmedLines(unit.element.value, String(value))
  if (unit.spec.kind === 'text') return unit.element.value === String(value)
  if (unit.spec.kind === 'date') {
    const parts = parseCalendarDate(String(value))
    return !!parts?.month && unit.element.value.replace(/-/g, '/') === `${parts.year}/${parts.month}`
  }
  if (unit.spec.kind === 'select') {
    const match = selectedMatchesByRoot.get(root)?.get(action.fieldId)
    return normalizeOptionText(selectedText(unit.trigger)) === normalizeOptionText(match?.target === String(value) ? match.label : String(value))
  }
  if (unit.spec.kind === 'cascade') return Array.isArray(value) && normalizeOptionText(selectedText(unit.trigger)) === normalizeOptionText(value.join('/'))
  if (unit.spec.kind === 'checkbox') return (unit.element as HTMLInputElement).checked === (String(value) === 'true')
  return false
}

/** 美团校招个人中心简历专用适配器；编辑态结构不符时不降级通用层。 */
export const meituanSiteAdapter: SiteAdapter = {
  platform: 'meituan',
  parser,
  refreshAfterWrite: true,
  detect: root => {
    const document = documentOf(root)
    return isResumeUrl(document.URL)
      && !!document.querySelector('.resume_detail_edit')
      && !!document.querySelector('.resume_detail_edit .base_info_edit')
      && document.querySelectorAll('.resume_detail_edit > .model_edit').length >= 4
  },
  capture,
  plan,
  execute,
  verify,
}
