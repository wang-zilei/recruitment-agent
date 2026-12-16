/** 携程校招简历编辑页：Ant Design 4 表单按记录采集、写入并逐字段回读；不点击整页保存、上传或删除。 */
import type { FieldSnapshot, FillAction, FillPlan, PageSnapshot, Profile, RepeatableKey } from '@recruitment/contracts'
import { matchRankingBucket, normalizeOptionText, projectCalendarDate, resolveProfileFact, sameConfirmedLines, sameRankingBucket } from '@recruitment/profile'
import { nativeWrite, ownerWindow, visible, type ScanRoot } from '../../dom'
import type { SiteAdapter } from '../site-adapter'

const parser = 'ctrip-ant4-v1'
const occupied = 'ctrip:existing_value'
const occupiedRecord = 'ctrip:existing_record'
const addPrefix = 'ctrip:add'
const writableRecordsByRoot = new WeakMap<ScanRoot, Set<string>>()

type ControlKind = 'text' | 'textarea' | 'select' | 'school' | 'date' | 'file'
type Transform = 'idType' | 'educationLevel' | 'scoreRanking' | 'publicationChannel' | 'authorOrder' | 'languageLevel' | 'englishExam' | 'englishScore'

type ItemSpec = {
  key: string
  label: string
  kind: ControlKind
  path?: string
  fallbackPaths?: string[]
  transform?: Transform
  derived?: 'english'
  sensitive?: boolean
}

type SectionSpec = {
  key: string
  title: string
  mode: 'basic' | 'records' | 'single'
  canonicalGroup?: RepeatableKey
  addLabel?: string
  items: ItemSpec[]
}

type Unit = {
  field: FieldSnapshot
  section: SectionSpec
  spec: ItemSpec
  element: HTMLElement
  recordIndex: number
  recordOccupied: boolean
}

const sections: SectionSpec[] = [
  {
    key: 'basic', title: '基本信息', mode: 'basic', items: [
      { key: 'name', label: '姓名', kind: 'text', path: 'basic.fullName', sensitive: true },
      { key: 'idType', label: '证件', kind: 'select', path: 'basic.idType', transform: 'idType', sensitive: true },
      { key: 'idNumber', label: '证件', kind: 'text', path: 'basic.idNumber', sensitive: true },
      { key: 'mobile', label: '手机号', kind: 'text', path: 'basic.phone', sensitive: true },
      { key: 'email', label: '邮箱', kind: 'text', path: 'basic.email', sensitive: true },
    ],
  },
  {
    key: 'education', title: '教育背景', mode: 'records', canonicalGroup: 'education', addLabel: '添加教育背景', items: [
      { key: 'schoolName', label: '学校', kind: 'school', path: 'education[].school' },
      { key: 'collegeName', label: '学院名称', kind: 'text', path: 'education[].college' },
      { key: 'startDate', label: '入学日期', kind: 'date', path: 'education[].start' },
      { key: 'endDate', label: '毕业日期', kind: 'date', path: 'education[].end' },
      { key: 'majorName', label: '专业', kind: 'text', path: 'education[].major' },
      { key: 'highestDegree', label: '学历', kind: 'select', path: 'education[].level', fallbackPaths: ['education[].degree'], transform: 'educationLevel' },
      { key: 'gpa', label: '绩点', kind: 'text', path: 'education[].gpa' },
      { key: 'gradeRank', label: '成绩排名', kind: 'select', path: 'education[].classRanking', fallbackPaths: ['education[].ranking', 'education[].majorRanking'], transform: 'scoreRanking' },
      { key: 'laboratory', label: '实验室', kind: 'text', path: 'education[].laboratory' },
      { key: 'researchField', label: '领域方向', kind: 'text', path: 'education[].researchDirection' },
      { key: 'supervisor', label: '导师', kind: 'text', path: 'education[].tutorName' },
    ],
  },
  {
    key: 'internships', title: '实习经历', mode: 'records', canonicalGroup: 'internships', addLabel: '添加实习经历', items: [
      { key: 'companyName', label: '公司', kind: 'text', path: 'internships[].organization' },
      { key: 'positionName', label: '职位', kind: 'text', path: 'internships[].role' },
      { key: 'startDate', label: '开始日期', kind: 'date', path: 'internships[].start' },
      { key: 'endDate', label: '结束时间', kind: 'date', path: 'internships[].end' },
      { key: 'jobDuties', label: '工作职责', kind: 'textarea', path: 'internships[].description' },
    ],
  },
  {
    key: 'projects', title: '项目经验', mode: 'records', canonicalGroup: 'projects', addLabel: '添加项目经历', items: [
      { key: 'projectName', label: '项目名称', kind: 'text', path: 'projects[].name' },
      { key: 'duty', label: '项目职责', kind: 'text', path: 'projects[].role' },
      { key: 'startDate', label: '开始日期', kind: 'date', path: 'projects[].start' },
      { key: 'endDate', label: '结束时间', kind: 'date', path: 'projects[].end' },
      { key: 'projectDescription', label: '项目描述', kind: 'textarea', path: 'projects[].description' },
    ],
  },
  {
    key: 'papers', title: '论文', mode: 'records', canonicalGroup: 'papers', addLabel: '添加论文', items: [
      { key: 'paperName', label: '论文名称', kind: 'text', path: 'papers[].title' },
      { key: 'publicationChannel', label: '发表渠道', kind: 'select', path: 'papers[].submissionChannel', transform: 'publicationChannel' },
      { key: 'authorOrder', label: '作者顺序', kind: 'select', path: 'papers[].authorOrder', transform: 'authorOrder' },
      { key: 'impactFactor', label: '影响因子', kind: 'text', path: 'papers[].influenceFactor' },
    ],
  },
  {
    key: 'english', title: '英语能力', mode: 'single', items: [
      { key: 'languageType', label: '考试类型（最优成绩）', kind: 'select', transform: 'englishExam', derived: 'english' },
      { key: 'languageLevel', label: '成绩', kind: 'select', transform: 'englishScore', derived: 'english' },
    ],
  },
  {
    key: 'languages', title: '其他语言能力', mode: 'records', canonicalGroup: 'languages', addLabel: '添加其他语言能力', items: [
      { key: 'languageType', label: '语言', kind: 'text', path: 'languages[].name' },
      { key: 'languageLevel', label: '掌握程度', kind: 'select', path: 'languages[].proficiency', transform: 'languageLevel' },
    ],
  },
  {
    key: 'awards', title: '获奖经历', mode: 'records', canonicalGroup: 'awards', addLabel: '添加获奖经历', items: [
      { key: 'awardTime', label: '获奖时间', kind: 'date', path: 'awards[].date' },
      { key: 'awardName', label: '获奖名称', kind: 'text', path: 'awards[].name' },
    ],
  },
  {
    key: 'self', title: '自我描述', mode: 'single', items: [
      { key: 'evaluation', label: '自我描述', kind: 'textarea', path: 'selfEvaluation' },
    ],
  },
  {
    key: 'portfolio', title: '作品集或附件', mode: 'single', items: [
      { key: 'file', label: '作品集或附件', kind: 'file' },
    ],
  },
]

const sectionByKey = new Map(sections.map(section => [section.key, section]))

const aliasKey = (value: string) => normalizeOptionText(value).toUpperCase().replace(/[()[\]_\-/.]/g, '')

function aliasMap(entries: Record<string, string>): Map<string, string> {
  return new Map(Object.entries(entries).map(([key, value]) => [aliasKey(key), value]))
}

const idTypes = aliasMap({
  居民身份证: '身份证', 中国居民身份证: '身份证', 身份证: '身份证',
  港澳居民来往内地通行证: '港澳居民来往内地通行证', 港澳通行证: '港澳居民来往内地通行证',
  台湾居民来往内地通行证: '台湾居民来往内地通行证', 台湾通行证: '台湾居民来往内地通行证',
  外国人工作许可证: '外国人工作许可证', 外国人居留许可证: '外国人居留许可证',
  护照: '护照', 其他证件: '其他证件', 其它: '其他证件', 其他: '其他证件',
})
const educationLevels = aliasMap({
  高中: '高中', 高中毕业: '高中', 大专: '大专', 专科: '大专', 本科: '本科', 大学本科: '本科', 学士: '本科',
  硕士: '硕士', 硕士研究生: '硕士', 研究生: '硕士', 博士: '博士', 博士研究生: '博士', 其他: '其他',
})
const scoreRankOptions = ['前10%', '前20%', '前30%', '前40%', '前50%', '其他']
const publicationChannels = aliasMap({
  SCI: 'SCI', EI: 'EI', 'CCF-A': 'CCF-A', 'CCF-B': 'CCF-B', 'CCF-C': 'CCF-C', IEEE: 'IEEE', 其他: '其他',
})
const authorOrders = aliasMap({
  第一作者: '一作', 一作: '一作', 共一: '一作', 共同第一作者: '一作', 共同一作: '一作',
  第二作者: '二作', 二作: '二作', 第三作者: '三作', 三作: '三作',
})
const languageLevels = aliasMap({
  入门: '入门', 初学: '入门', 基础: '基础', 一般: '基础', 进阶: '进阶', 良好: '进阶', 熟练: '进阶', 熟悉: '进阶', 精通: '精通', 专家: '精通',
})
const englishExams = aliasMap({
  'CET-4': '大学英语四级（CET-4）', '大学英语四级': '大学英语四级（CET-4）', '大学英语四级（CET-4）': '大学英语四级（CET-4）', '英语四级': '大学英语四级（CET-4）', 四级: '大学英语四级（CET-4）',
  'CET-6': '大学英语六级（CET-6）', '大学英语六级': '大学英语六级（CET-6）', '大学英语六级（CET-6）': '大学英语六级（CET-6）', '英语六级': '大学英语六级（CET-6）', 六级: '大学英语六级（CET-6）',
  IELTS: '雅思（IELTS）', 雅思: '雅思（IELTS）', '雅思（IELTS）': '雅思（IELTS）', TOEFL: '托福（TOEFL）', 托福: '托福（TOEFL）', '托福（TOEFL）': '托福（TOEFL）',
  TOEIC: '托业（TOEIC）', 托业: '托业（TOEIC）', '托业（TOEIC）': '托业（TOEIC）',
  'TEM-4': '英语专业四级考试（TEM-4）', 专四: '英语专业四级考试（TEM-4）', '英语专业四级考试（TEM-4）': '英语专业四级考试（TEM-4）',
  'TEM-8': '英语专业八级考试（TEM-8）', 专八: '英语专业八级考试（TEM-8）', '英语专业八级考试（TEM-8）': '英语专业八级考试（TEM-8）',
  长期海外经历未参加上述英语考试: '长期海外经历，未参加上述英语考试',
  '长期海外经历，未参加上述英语考试': '长期海外经历，未参加上述英语考试',
  '长期海外经历,未参加上述英语考试': '长期海外经历，未参加上述英语考试',
  无英语考试成绩: '无英语考试成绩',
})

const examBands: Record<string, Array<{ label: string; min?: number; max?: number }>> = {
  '大学英语四级（CET-4）': [
    { label: '0~424', min: 0, max: 424 }, { label: '425~499', min: 425, max: 499 },
    { label: '500~649', min: 500, max: 649 }, { label: '650~710', min: 650, max: 710 },
  ],
  '大学英语六级（CET-6）': [
    { label: '0~424', min: 0, max: 424 }, { label: '425~499', min: 425, max: 499 },
    { label: '500~649', min: 500, max: 649 }, { label: '650~710', min: 650, max: 710 },
  ],
  '雅思（IELTS）': [
    { label: '0~4', min: 0, max: 4 }, { label: '4.5~5', min: 4.5, max: 5 },
    { label: '5.5~6.5', min: 5.5, max: 6.5 }, { label: '7~8.5', min: 7, max: 8.5 },
  ],
  '托福（TOEFL）': [
    { label: '0~30', min: 0, max: 30 }, { label: '31~41', min: 31, max: 41 }, { label: '42~71', min: 42, max: 71 },
    { label: '72~94', min: 72, max: 94 }, { label: '95~117', min: 95, max: 117 }, { label: '118~120', min: 118, max: 120 },
  ],
  '托业（TOEIC）': [
    { label: '0~224', min: 0, max: 224 }, { label: '225~549', min: 225, max: 549 }, { label: '550~784', min: 550, max: 784 },
    { label: '785~944', min: 785, max: 944 }, { label: '945~990', min: 945, max: 990 },
  ],
  '英语专业四级考试（TEM-4）': [{ label: '合格' }, { label: '良好' }, { label: '优秀' }],
  '英语专业八级考试（TEM-8）': [{ label: '合格' }, { label: '良好' }, { label: '优秀' }],
}

const clean = (value: unknown) => String(value ?? '').replace(/\s+/g, ' ').trim()
const trimText = (value: unknown) => String(value ?? '').trim()

function documentOf(node: Node): Document {
  return node.nodeType === 9 ? node as Document : node.ownerDocument!
}

function scopeOf(root: ScanRoot): Document | HTMLElement | ShadowRoot {
  return root.nodeType === 9 ? root as Document : root as HTMLElement | ShadowRoot
}

function isCtripUrl(value: string): boolean {
  try {
    const url = new URL(value)
    return url.hostname === 'job.ctrip.com' && url.hash.split('?')[0] === '#/campus/personal-homepage/editCV'
  } catch { return false }
}

function evidence(label: string, signals: string[]): NonNullable<FieldSnapshot['evidence']> {
  return {
    labelSource: 'adapter',
    labelCandidates: [{ source: 'adapter', text: label }],
    controlSignals: [...signals, 'ctrip:ant4'],
    confidence: 1,
  }
}

function isShown(element: Element | null): element is HTMLElement {
  if (!(element instanceof HTMLElement) || !visible(element)) return false
  const rect = element.getBoundingClientRect()
  return rect.width > 0 && rect.height > 0
}

function writableRecords(root: ScanRoot): Set<string> {
  const existing = writableRecordsByRoot.get(root)
  if (existing) return existing
  const created = new Set<string>()
  writableRecordsByRoot.set(root, created)
  return created
}

function labelOfColumn(col: HTMLElement): { label: string; required: boolean } {
  const wrap = col.firstElementChild
  if (!(wrap instanceof HTMLElement) || wrap.classList.contains('ant-form-item') || wrap.classList.contains('ant-row')) return { label: '', required: false }
  let text = ''
  let required = false
  for (const node of Array.from(wrap.childNodes)) {
    if (node.nodeType === Node.TEXT_NODE) text += node.textContent || ''
    else if (node instanceof HTMLElement && node.tagName === 'SPAN' && node.children.length === 0) {
      if (clean(node.textContent) === '*') required = true
      else text += node.textContent || ''
    }
  }
  return { label: clean(text).replace(/[：:]\s*$/, ''), required }
}

function modules(root: ScanRoot): HTMLElement[] {
  const scope = scopeOf(root)
  const direct = scope.querySelectorAll<HTMLElement>('.editCVContainer form#basicInfo > .moduleBlock')
  return Array.from(direct.length ? direct : scope.querySelectorAll<HTMLElement>('.editCVContainer .moduleBlock')).filter(isShown)
}

function moduleFor(root: ScanRoot, title: string): HTMLElement | undefined {
  return modules(root).find(module => clean(module.querySelector(':scope > .titles')?.textContent) === title)
}

function recordNodes(module: HTMLElement, section: SectionSpec): HTMLElement[] {
  if (section.mode === 'records') {
    return Array.from(module.querySelectorAll<HTMLElement>(':scope > .reSubBlock > .blockContainer')).filter(isShown)
  }
  if (section.mode === 'single') {
    const block = module.querySelector<HTMLElement>(':scope > .reSubBlock > .blockContainer')
    return block && isShown(block) ? [block] : []
  }
  return []
}

function addButtonFor(module: HTMLElement, section: SectionSpec): HTMLElement | undefined {
  const label = section.addLabel || ''
  return Array.from(module.querySelectorAll<HTMLElement>('.eduAddBtn')).filter(isShown)
    .find(button => clean(button.textContent).replace(/^\+\s*/, '').includes(label))
}

function columnsOf(scope: HTMLElement): HTMLElement[] {
  return Array.from(scope.querySelectorAll<HTMLElement>('.ant-row > .ant-col')).filter(col => {
    if (!isShown(col)) return false
    return !!labelOfColumn(col).label && !!col.querySelector('.ant-form-item')
  })
}

function controlFor(col: HTMLElement, spec: ItemSpec): HTMLElement | undefined {
  switch (spec.kind) {
    case 'select':
    case 'school': return col.querySelector<HTMLElement>('.ant-select') || undefined
    case 'date': return col.querySelector<HTMLElement>('.ant-picker') || col.querySelector<HTMLElement>('input') || undefined
    case 'textarea': return col.querySelector<HTMLElement>('textarea') || undefined
    case 'text': return col.querySelector<HTMLElement>('input:not([type="hidden"]):not([type="file"]):not([type="search"])') || col.querySelector<HTMLElement>('input') || undefined
    case 'file': return col.querySelector<HTMLElement>('input[type="file"]') || undefined
  }
}

function pickerInput(element: HTMLElement): HTMLInputElement | undefined {
  if (element instanceof HTMLInputElement) return element
  return element.querySelector<HTMLInputElement>('.ant-picker-input input, input') || undefined
}

function selectionText(select: HTMLElement): string {
  const item = select.querySelector<HTMLElement>('.ant-select-selection-item')
  return clean(item?.getAttribute('label') || item?.getAttribute('title') || item?.textContent || '')
}

function currentValue(element: HTMLElement, spec: ItemSpec): string {
  if (spec.kind === 'file') return ''
  if (spec.kind === 'select' || spec.kind === 'school') return selectionText(element)
  if (spec.kind === 'date') return trimText(pickerInput(element)?.value || '')
  if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) return element.value
  return trimText(element.textContent || '')
}

function controlDisabled(element: HTMLElement): boolean {
  if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) return element.disabled
  if (element.classList.contains('ant-select-disabled') || element.classList.contains('ant-picker-disabled')) return true
  return Array.from(element.querySelectorAll<HTMLElement>('input,textarea')).some(input => (input as HTMLInputElement).disabled)
}

function addField(fields: FieldSnapshot[], units: Unit[], section: SectionSpec, spec: ItemSpec, element: HTMLElement, recordIndex: number, recordOccupied: boolean, required: boolean, value: string): void {
  const controlType = spec.kind === 'school' ? 'search_select' : spec.kind
  const fieldId = `ctrip:${section.key}:${recordIndex}:${spec.key}`
  const signals = [occupiedRecord, occupied].filter((_, index) => index === 0 ? recordOccupied : !!value)
  if (spec.kind === 'file') signals.push('ctrip:file_upload')
  const field: FieldSnapshot = {
    fieldId,
    sectionId: section.key,
    recordIndex,
    label: spec.label,
    controlType,
    placeholder: clean(element.getAttribute('placeholder') || element.querySelector('.ant-select-selection-placeholder')?.textContent || ''),
    name: spec.key,
    ariaLabel: clean(element.getAttribute('aria-label') || ''),
    required,
    currentValue: '',
    occupied: !!value,
    options: [],
    editable: spec.kind !== 'file' && !controlDisabled(element),
    framePath: [],
    sensitive: !!spec.sensitive,
    adapterId: 'ant',
    evidence: evidence(spec.label, signals),
  }
  fields.push(field)
  units.push({ field, section, spec, element, recordIndex, recordOccupied })
}

function scan(root: ScanRoot): { units: Unit[]; fields: FieldSnapshot[]; groups: PageSnapshot['repeatableGroups']; sections: PageSnapshot['sections'] } {
  const units: Unit[] = []
  const fields: FieldSnapshot[] = []
  const groups: PageSnapshot['repeatableGroups'] = []
  const outputSections: PageSnapshot['sections'] = []
  const writable = writableRecords(root)
  const scope = scopeOf(root)
  const form = scope.querySelector<HTMLFormElement>('.editCVContainer form#basicInfo')

  if (form) {
    const basic = sectionByKey.get('basic')!
    outputSections.push({ sectionId: basic.key, label: basic.title, canonicalGroup: null })
    const basicCols = Array.from(form.querySelectorAll<HTMLElement>(':scope > .ant-row.cvRow > .ant-col')).filter(isShown)
    const byLabel = new Map<string, HTMLElement[]>()
    for (const col of basicCols) {
      const { label } = labelOfColumn(col)
      if (!label) continue
      byLabel.set(label, [...(byLabel.get(label) || []), col])
    }
    const findCol = (label: string, fallback?: (col: HTMLElement) => boolean) => (byLabel.get(label) || []).find(col => !fallback || fallback(col))
    for (const spec of basic.items) {
      let col: HTMLElement | undefined
      let element: HTMLElement | undefined
      if (spec.key === 'name') {
        col = findCol('姓名')
        element = col?.querySelector<HTMLElement>('#basicInfo_name') || col?.querySelector<HTMLElement>('input:not([type="hidden"]):not([type="search"])') || undefined
      } else if (spec.key === 'idType') {
        col = findCol('证件')
        element = col?.querySelector<HTMLElement>('.ant-select') || undefined
      } else if (spec.key === 'idNumber') {
        col = findCol('证件')
        element = col?.querySelector<HTMLElement>('#basicInfo_idNumber') || undefined
      } else if (spec.key === 'mobile') {
        col = basicCols.find(item => item.classList.contains('phone-editing')) || findCol('手机号')
        element = col?.querySelector<HTMLElement>('#phoneNumber, input[type="tel"]') || undefined
      } else if (spec.key === 'email') {
        col = findCol('邮箱')
        element = col?.querySelector<HTMLElement>('#basicInfo_email') || col?.querySelector<HTMLElement>('input:not([type="hidden"]):not([type="search"])') || undefined
      }
      if (!col || !element) continue
      const info = labelOfColumn(col)
      addField(fields, units, basic, spec, element, 0, false, info.required, currentValue(element, spec))
    }
  }

  for (const section of sections) {
    if (section.key === 'basic') continue
    const module = moduleFor(root, section.title)
    if (!module) continue
    outputSections.push({ sectionId: section.key, label: section.title, canonicalGroup: section.canonicalGroup || null })
    if (section.mode === 'records' && section.canonicalGroup) {
      const records = recordNodes(module, section)
      groups.push({
        groupId: `ctrip:${section.key}`,
        sectionId: section.key,
        label: section.title,
        canonicalGroup: section.canonicalGroup,
        recordCount: records.length,
        addButtonId: addButtonFor(module, section) ? `${addPrefix}:${section.key}` : null,
      })
      for (const [recordIndex, record] of records.entries()) {
        const cols = columnsOf(record)
        const candidates = section.items.flatMap(spec => {
          const col = cols.find(item => labelOfColumn(item).label === spec.label)
          const element = col ? controlFor(col, spec) : undefined
          return col && element ? [{ spec, col, element }] : []
        })
        const anyOccupied = candidates.some(candidate => !!trimText(currentValue(candidate.element, candidate.spec)))
        const recordKey = `${section.key}:${recordIndex}`
        if (!anyOccupied) writable.add(recordKey)
        const recordOccupied = anyOccupied && !writable.has(recordKey)
        for (const candidate of candidates) {
          const info = labelOfColumn(candidate.col)
          addField(fields, units, section, candidate.spec, candidate.element, recordIndex, recordOccupied, info.required, currentValue(candidate.element, candidate.spec))
        }
      }
      const add = addButtonFor(module, section)
      if (add) {
        const label = clean(add.textContent) || section.addLabel || '添加记录'
        fields.push({
          fieldId: `${addPrefix}:${section.key}`, sectionId: section.key, recordIndex: records.length, label,
          controlType: 'text', placeholder: '', name: section.canonicalGroup, ariaLabel: '', required: false, currentValue: '', occupied: false,
          options: [], editable: true, framePath: [], sensitive: false, semanticRole: 'add_record', adapterId: 'ant', evidence: evidence(label, ['ctrip:add_record']),
        })
      }
      continue
    }

    const record = recordNodes(module, section)[0] || module
    if (section.key === 'portfolio') {
      const file = module.querySelector<HTMLElement>('.cv-manualupload input[type="file"], input[type="file"]') || module
      addField(fields, units, section, section.items[0], file, 0, false, false, '')
      continue
    }
    const cols = columnsOf(record)
    const candidates = section.items.flatMap(spec => {
      const col = cols.find(item => labelOfColumn(item).label === spec.label)
      const element = col ? controlFor(col, spec) : undefined
      return col && element ? [{ spec, col, element }] : []
    })
    const anyOccupied = candidates.some(candidate => !!trimText(currentValue(candidate.element, candidate.spec)))
    const englishKey = 'english:0'
    if (section.key === 'english' && !anyOccupied) writable.add(englishKey)
    const pairOccupied = section.key === 'english' && anyOccupied && !writable.has(englishKey)
    for (const candidate of candidates) {
      const info = labelOfColumn(candidate.col)
      const value = currentValue(candidate.element, candidate.spec)
      const occupiedField = section.key === 'english' ? pairOccupied || !!trimText(value) : !!trimText(value)
      addField(fields, units, section, candidate.spec, candidate.element, 0, false, info.required, occupiedField ? (value || 'preserved') : '')
    }
  }
  return { units, fields, groups, sections: outputSections }
}

function capture(root: ScanRoot): PageSnapshot {
  const result = scan(root)
  const document = documentOf(root)
  return {
    snapshotVersion: 1,
    capturedAt: new Date().toISOString(),
    page: { platform: 'ctrip', url: document.URL, hostname: new URL(document.URL).hostname, title: document.title },
    sections: result.sections,
    fields: result.fields,
    repeatableGroups: result.groups,
    iframes: [],
  }
}

function factValue(profile: Profile, paths: string[], recordIndex: number): { text: string; source: FillAction['source'] } | undefined {
  for (const path of paths) {
    const resolved = resolveProfileFact(profile, path, recordIndex)
    if (!resolved || (typeof resolved.value !== 'string' && typeof resolved.value !== 'number')) continue
    const text = trimText(resolved.value)
    if (text) return { text, source: resolved.source }
  }
  return undefined
}

function factText(profile: Profile, path: string | undefined, recordIndex: number): { text: string; source: FillAction['source'] } | undefined {
  if (!path) return undefined
  return factValue(profile, [path], recordIndex)
}

/** 携程手机控件固定展示 86 区号，国家码只用于识别，不写入号码输入框。 */
function ctripMobileValue(raw: string): string | undefined {
  const compact = raw.replace(/[\s()\-]/g, '')
  const normalized = compact.replace(/^(?:\+?86|0086)(?=1\d{10}$)/, '')
  return /^\d{11}$/.test(normalized) ? normalized : undefined
}

function choice(raw: string, table: Map<string, string>, fallback?: string): { value: string; mappingTier: NonNullable<FillAction['mappingTier']> } | { reason: string } | undefined {
  if (!trimText(raw)) return undefined
  const target = table.get(aliasKey(raw))
  if (target) {
    return { value: target, mappingTier: normalizeOptionText(raw) === normalizeOptionText(target) ? 'exact' : 'normalized' }
  }
  return fallback ? { value: fallback, mappingTier: 'fallback_other' } : { reason: 'page_option_not_found' }
}

function englishExamFor(row: Profile['languages'][number]): { exam: string; source: FillAction['source'] } | undefined {
  for (const [field, value] of [['certificate', row.certificate], ['name', row.name]] as const) {
    const text = trimText(value)
    if (!text) continue
    const exam = englishExams.get(aliasKey(text))
    if (exam) return { exam, source: { type: 'profile', path: `languages[].${field}`, recordIds: [row.id] } }
  }
  return undefined
}

/** English 能力是考点类型与成绩的联动对；只在唯一英语条目能提供明确事实时映射。 */
function englishRow(profile: Profile): { row?: Profile['languages'][number]; reason?: string } {
  const rows = profile.languages.filter(row => /英语|英文|english/i.test(clean(row.name)))
  if (!rows.length) return { reason: 'missing_confirmed_fact' }
  const withExam = rows.filter(row => !!englishExamFor(row))
  if (withExam.length === 1) return { row: withExam[0] }
  if (rows.length === 1) return { row: rows[0] }
  return { reason: 'ambiguous_option' }
}

function normalizeBandText(value: string): string {
  return normalizeOptionText(value).replace(/[-—–－～]/g, '~').replace(/~/g, '~')
}

function englishBandFor(score: string, exam: string): string | undefined {
  const bands = examBands[exam] || []
  const text = trimText(score)
  if (!text || !bands.length) return undefined
  const normalized = normalizeBandText(text)
  const exact = bands.find(band => normalizeBandText(band.label) === normalized)
  if (exact) return exact.label
  const numeric = Number(text)
  if (!Number.isFinite(numeric)) return undefined
  const matches = bands.filter(band => band.min !== undefined && band.max !== undefined && numeric >= band.min && numeric <= band.max)
  return matches.length === 1 ? matches[0].label : undefined
}

function mappedValue(profile: Profile, section: SectionSpec, spec: ItemSpec, recordIndex: number): { value: string; source: FillAction['source']; mappingTier?: NonNullable<FillAction['mappingTier']>; reason?: string } | undefined {
  if (spec.derived === 'english') {
    const found = englishRow(profile)
    if (!found.row) return { value: '', source: { type: 'profile' }, reason: found.reason || 'missing_confirmed_fact' }
    const exam = englishExamFor(found.row)
    if (spec.key === 'languageType') {
      return exam ? { value: exam.exam, source: exam.source } : { value: '', source: { type: 'profile', path: 'languages[].certificate', recordIds: [found.row.id] }, reason: 'missing_confirmed_fact' }
    }
    if (!exam) return { value: '', source: { type: 'profile', path: 'languages[].certificate', recordIds: [found.row.id] }, reason: 'missing_confirmed_fact' }
    const band = englishBandFor(clean(found.row.score), exam.exam)
    return band
      ? { value: band, source: { type: 'derived', path: 'languages[]', inputPaths: ['languages[].certificate', 'languages[].score'], recordIds: [found.row.id] }, mappingTier: normalizeBandText(clean(found.row.score)) === normalizeBandText(band) ? 'exact' : 'normalized' }
      : { value: '', source: { type: 'derived', path: 'languages[]', inputPaths: ['languages[].certificate', 'languages[].score'], recordIds: [found.row.id] }, reason: 'page_option_not_found' }
  }
  if (section.key === 'basic') {
    const fact = factText(profile, spec.path, 0)
    if (!fact) return undefined
    if (spec.key === 'mobile') {
      const mobile = ctripMobileValue(fact.text)
      return mobile
        ? { value: mobile, source: fact.source }
        : { value: '', source: fact.source, reason: 'phone_format_unsupported' }
    }
    if (spec.key === 'email' && !fact.text.includes('@')) {
      return { value: '', source: fact.source, reason: 'email_format_unsupported' }
    }
    if (spec.transform === 'idType') {
      const mapped = choice(fact.text, idTypes)
      if (!mapped) return undefined
      return 'value' in mapped ? { ...mapped, source: fact.source } : { value: '', source: fact.source, reason: mapped.reason }
    }
    return { value: fact.text, source: fact.source }
  }
  if (section.key === 'self') {
    const fact = factText(profile, spec.path, 0)
    return fact ? { value: fact.text, source: fact.source } : undefined
  }

  const row = section.canonicalGroup ? profile[section.canonicalGroup][recordIndex] : undefined
  if (!row) return undefined
  if (spec.kind === 'date') {
    if (spec.key === 'endDate') {
      const end = trimText((row as unknown as Record<string, unknown>).end)
      if (/^(至今|现在|目前|present|now|current)$/i.test(end)) return { value: '', source: { type: 'profile', path: `${section.canonicalGroup}[].end`, recordIds: [row.id] }, reason: 'ongoing_not_supported' }
      if (!end) return { value: '', source: { type: 'profile', path: `${section.canonicalGroup}[].end`, recordIds: [row.id] }, reason: 'date_range_incomplete' }
    }
    const fact = factValue(profile, [spec.path || '', ...(spec.fallbackPaths || [])], recordIndex)
    if (!fact) return undefined
    const date = projectCalendarDate(fact.text, 'date')
    return date ? { value: date, source: fact.source } : { value: '', source: fact.source, reason: 'date_precision_or_format' }
  }
  const fact = factValue(profile, [spec.path || '', ...(spec.fallbackPaths || [])], recordIndex)
  if (!fact) return undefined
  if (spec.kind === 'school') return { value: fact.text, source: fact.source }
  if (spec.kind === 'select') {
    if (spec.transform === 'scoreRanking') {
      const bucket = matchRankingBucket(fact.text, scoreRankOptions)
      return bucket ? { value: bucket.value, source: fact.source, mappingTier: bucket.tier } : { value: '', source: fact.source, reason: 'page_option_not_found' }
    }
    const table = spec.transform === 'educationLevel' ? educationLevels
      : spec.transform === 'publicationChannel' ? publicationChannels
          : spec.transform === 'authorOrder' ? authorOrders
            : spec.transform === 'languageLevel' ? languageLevels
              : undefined
    if (!table) return undefined
    if (spec.transform === 'publicationChannel') {
      const mapped = choice(fact.text, table, '其他')
      if (!mapped) return undefined
      return 'value' in mapped ? { ...mapped, source: fact.source } : { value: '', source: fact.source, reason: mapped.reason }
    }
    const mapped = choice(fact.text, table)
    if (!mapped) return undefined
    return 'value' in mapped ? { ...mapped, source: fact.source } : { value: '', source: fact.source, reason: mapped.reason }
  }
  return { value: fact.text, source: fact.source }
}

function targetCount(profile: Profile, section: SectionSpec): number {
  return section.canonicalGroup ? Math.min(profile[section.canonicalGroup].length, 30) : 0
}

function plan(snapshot: PageSnapshot, profile: Profile): FillPlan {
  const actions: FillAction[] = []
  const manualFields: FillPlan['manualFields'] = []
  const manual = (field: FieldSnapshot, reason: string) => manualFields.push({ fieldId: field.fieldId, reason })
  const push = (field: FieldSnapshot, type: FillAction['type'], value: FillAction['value'], source: FillAction['source'], expected?: string, mappingTier?: FillAction['mappingTier']) => {
    actions.push({
      actionId: `${type}:${field.fieldId}`,
      fieldId: field.fieldId,
      type,
      value,
      source,
      confidence: 1,
      recordIndex: field.recordIndex,
      ...(expected !== undefined ? { expected: { text: expected } } : {}),
      ...(mappingTier ? { mappingTier } : {}),
    })
  }
  for (const field of snapshot.fields) {
    if (field.semanticRole) continue
    const section = sectionByKey.get(field.sectionId)
    const spec = section?.items.find(item => item.key === field.name)
    if (!section || !spec) { manual(field, 'unsupported_control'); continue }
    if (spec.kind === 'file') { manual(field, 'file_metadata_local_only'); continue }
    if (field.evidence?.controlSignals.includes(occupiedRecord)) { manual(field, 'existing_record_preserved'); continue }
    if (field.occupied || field.evidence?.controlSignals.includes(occupied)) { manual(field, 'existing_value_preserved'); continue }
    if (!field.editable) { manual(field, 'not_editable'); continue }
    if (!spec.path && !spec.derived) continue
    const mapped = mappedValue(profile, section, spec, field.recordIndex)
    if (!mapped) { if (field.required) manual(field, 'missing_confirmed_fact'); continue }
    if (mapped.reason) { manual(field, mapped.reason); continue }
    const value = mapped.value
    if (spec.kind === 'text' && (!value || /[\r\n]/.test(value))) { manual(field, value ? 'unsupported_control' : 'missing_confirmed_fact'); continue }
    if (spec.kind === 'textarea' && !value) { if (field.required) manual(field, 'missing_confirmed_fact'); continue }
    if (spec.kind === 'date') {
      push(field, 'set_date', value, mapped.source, value, mapped.mappingTier)
    } else if (spec.kind === 'select' || spec.kind === 'school') {
      push(field, 'select_option', value, mapped.source, value, mapped.mappingTier)
    } else if (spec.kind === 'text' || spec.kind === 'textarea') {
      push(field, 'set_text', value, mapped.source, value)
    } else {
      manual(field, 'unsupported_control')
    }
  }
  for (const field of snapshot.fields) {
    if (field.semanticRole !== 'add_record') continue
    const section = sectionByKey.get(field.sectionId)
    const group = snapshot.repeatableGroups.find(item => item.addButtonId === field.fieldId)
    if (!section || !group) continue
    if (targetCount(profile, section) <= group.recordCount) continue
    actions.push({
      actionId: `${addPrefix}:${group.groupId}:${group.recordCount}`, fieldId: field.fieldId, type: 'add_record', value: '',
      source: { type: 'rule' }, confidence: 1, groupId: group.groupId, recordIndex: group.recordCount, waitFor: 'record_count',
    })
  }
  const recordTasks = snapshot.repeatableGroups.map(group => ({
    groupId: group.groupId,
    canonicalGroup: group.canonicalGroup,
    targetCount: targetCount(profile, sectionByKey.get(group.sectionId)!),
  }))
  return { status: 'values_ready', modelMode: 'rules', actions, manualFields, recordTasks }
}

function resolved(root: ScanRoot, fieldId: string): Unit | undefined {
  return scan(root).units.find(unit => unit.field.fieldId === fieldId)
}

function pointer(element: HTMLElement) {
  const view = ownerWindow(element)
  for (const type of ['mousedown', 'mouseup', 'click']) {
    element.dispatchEvent(new view.MouseEvent(type, { bubbles: true, cancelable: true, view, button: 0 }))
  }
}

function mousedown(element: HTMLElement) {
  const view = ownerWindow(element)
  element.dispatchEvent(new view.MouseEvent('mousedown', { bubbles: true, cancelable: true, view, button: 0 }))
}

function closePopups(document: Document) {
  const view = ownerWindow(document.body)
  for (const type of ['mousedown', 'mouseup', 'click']) {
    document.body.dispatchEvent(new view.MouseEvent(type, { bubbles: true, cancelable: true, view, button: 0 }))
  }
  for (const key of ['Escape', 'Esc']) {
    const event = new view.KeyboardEvent('keydown', { key, code: 'Escape', bubbles: true, cancelable: true })
    Object.defineProperty(event, 'keyCode', { value: 27 })
    Object.defineProperty(event, 'which', { value: 27 })
    document.dispatchEvent(event)
    document.body.dispatchEvent(event)
  }
}

function visiblePopups(document: Document): HTMLElement[] {
  return Array.from(document.querySelectorAll<HTMLElement>('.ant-select-dropdown, .ant-picker-dropdown')).filter(isShown)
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

async function until(node: Node, test: () => boolean | undefined, timeout: number, signal: AbortSignal): Promise<boolean> {
  const started = Date.now()
  while (Date.now() - started < timeout) {
    if (signal.aborted) throw new Error('operation_cancelled')
    if (test()) return true
    await pause(node, 50, signal)
  }
  return !!test()
}

async function closeVisiblePopups(node: Node, signal: AbortSignal) {
  const document = documentOf(node)
  if (!visiblePopups(document).length) return
  closePopups(document)
  await until(node, () => !visiblePopups(document).length, 800, signal)
}

function portalDropdownFor(trigger: HTMLElement, selector: string): HTMLElement | undefined {
  const rect = trigger.getBoundingClientRect()
  return Array.from(documentOf(trigger).querySelectorAll<HTMLElement>(selector)).filter(isActivePopup)
    .sort((left, right) => {
      const a = left.getBoundingClientRect(); const b = right.getBoundingClientRect()
      return Math.abs(a.top - rect.bottom) + Math.abs(a.left - rect.left) * 0.05 - (Math.abs(b.top - rect.bottom) + Math.abs(b.left - rect.left) * 0.05)
    })[0]
}

/** Ant Design 会在新旧面板切换时短暂保留离开动画节点，交互只能命中仍可点击的面板。 */
function isActivePopup(element: HTMLElement): boolean {
  if (!isShown(element)) return false
  const style = ownerWindow(element).getComputedStyle(element)
  if (style.pointerEvents === 'none') return false
  return !Array.from(element.classList).some(name => name.includes('-leave'))
}

function optionNodes(dropdown: HTMLElement): HTMLElement[] {
  return Array.from(dropdown.querySelectorAll<HTMLElement>('.ant-select-item-option')).filter(isShown)
}

function optionLabel(node: HTMLElement): string {
  return clean(node.getAttribute('label') || node.getAttribute('title') || node.querySelector('.ant-select-item-option-content')?.textContent || node.textContent)
}

function typeInto(input: HTMLInputElement, value: string) {
  const view = ownerWindow(input)
  const setter = Object.getOwnPropertyDescriptor(view.HTMLInputElement.prototype, 'value')?.set
  if (!setter) throw new Error('native_setter_unavailable')
  input.focus()
  setter.call(input, value)
  input.dispatchEvent(new view.Event('input', { bubbles: true, composed: true }))
}

async function chooseSelect(select: HTMLElement, value: string, signal: AbortSignal) {
  const document = documentOf(select)
  await closeVisiblePopups(select, signal)
  pointer(select.querySelector<HTMLElement>('.ant-select-selector') || select)
  if (!await until(select, () => !!portalDropdownFor(select, '.ant-select-dropdown'), 1600, signal)) throw new Error('popup_not_opened')
  await until(select, () => {
    const dropdown = portalDropdownFor(select, '.ant-select-dropdown')
    return !!dropdown && optionNodes(dropdown).length > 0
  }, 1000, signal)
  const wanted = normalizeOptionText(value)
  const matching = () => {
    const dropdown = portalDropdownFor(select, '.ant-select-dropdown')
    return dropdown ? optionNodes(dropdown).filter(node => normalizeOptionText(optionLabel(node)) === wanted) : []
  }
  let matches = matching()
  const search = select.querySelector<HTMLInputElement>('.ant-select-selection-search-input')
  const originalSearch = search?.value || ''
  if (matches.length !== 1 && search && !search.readOnly) {
    typeInto(search, value)
    await pause(select, 260, signal)
    matches = matching()
  }
  if (matches.length !== 1) {
    if (search && !search.readOnly) typeInto(search, originalSearch)
    closePopups(document)
    throw new Error(matches.length ? 'ambiguous_option' : 'page_option_not_found')
  }
  matches[0].scrollIntoView({ block: 'nearest' })
  pointer(matches[0])
  await until(select, () => !select.isConnected || (normalizeOptionText(selectionText(select)) === wanted && !portalDropdownFor(select, '.ant-select-dropdown')), 1600, signal)
  // React may replace the select when a conditional sibling is mounted; verify resolves the fresh node.
  if (!select.isConnected) return
  if (normalizeOptionText(selectionText(select)) !== wanted) {
    closePopups(document)
    throw new Error('readback_mismatch')
  }
  if (portalDropdownFor(select, '.ant-select-dropdown')) await closeVisiblePopups(select, signal)
}

async function chooseSchool(select: HTMLElement, value: string, signal: AbortSignal) {
  const document = documentOf(select)
  await closeVisiblePopups(select, signal)
  pointer(select.querySelector<HTMLElement>('.ant-select-selector') || select)
  if (!await until(select, () => !!portalDropdownFor(select, '.ant-select-dropdown'), 1600, signal)) throw new Error('popup_not_opened')
  const search = select.querySelector<HTMLInputElement>('.ant-select-selection-search-input')
  const originalSearch = search?.value || ''
  if (search) typeInto(search, value)
  await pause(select, 260, signal)
  const wanted = normalizeOptionText(value)
  const matches = () => {
    const dropdown = portalDropdownFor(select, '.ant-select-dropdown')
    return dropdown ? optionNodes(dropdown).filter(node => normalizeOptionText(optionLabel(node)) === wanted) : []
  }
  let found = matches()
  if (!found.length) {
    await until(select, () => matches().length > 0 || optionNodes(portalDropdownFor(select, '.ant-select-dropdown') || document.body).some(node => /未找到院校|添加学校/.test(clean(node.textContent))), 1000, signal)
    found = matches()
  }
  if (found.length > 1) {
    closePopups(document)
    throw new Error('ambiguous_option')
  }
  if (found.length === 1) {
    found[0].scrollIntoView({ block: 'nearest' })
    pointer(found[0])
  } else {
    const dropdown = portalDropdownFor(select, '.ant-select-dropdown')
    const addOption = dropdown ? optionNodes(dropdown).find(node => /未找到院校|添加学校/.test(clean(node.textContent))) : undefined
    if (!addOption) {
      if (search && !search.readOnly) typeInto(search, originalSearch)
      closePopups(document)
      throw new Error('page_option_not_found')
    }
    const target = addOption.querySelector<HTMLElement>('.ant-select-item-option-content > div') || addOption.querySelector<HTMLElement>('.ant-select-item-option-content') || addOption
    mousedown(target)
    const panel = await until(select, () => {
      const current = portalDropdownFor(select, '.ant-select-dropdown')
      return !!current?.querySelector<HTMLElement>('.school-selector-custom-panel')
    }, 1200, signal) ? portalDropdownFor(select, '.ant-select-dropdown')?.querySelector<HTMLElement>('.school-selector-custom-panel') : undefined
    if (!panel) {
      closePopups(document)
      throw new Error('custom_school_panel_not_opened')
    }
    const input = panel.querySelector<HTMLInputElement>('.school-selector-custom-input')
    const confirm = panel.querySelector<HTMLElement>('.school-selector-btn-confirm')
    if (!input || !confirm) {
      closePopups(document)
      throw new Error('custom_school_control_unavailable')
    }
    nativeWrite(input, value)
    await pause(select, 140, signal)
    pointer(confirm)
  }
  await until(select, () => !select.isConnected || (normalizeOptionText(selectionText(select)) === wanted && !portalDropdownFor(select, '.ant-select-dropdown')), 1600, signal)
  if (!select.isConnected) return
  if (normalizeOptionText(selectionText(select)) !== wanted) {
    if (search && !search.readOnly) typeInto(search, originalSearch)
    closePopups(document)
    throw new Error('readback_mismatch')
  }
  await pause(select, 140, signal)
  if (!select.isConnected) return
  if (normalizeOptionText(selectionText(select)) !== wanted) {
    if (search && !search.readOnly) typeInto(search, originalSearch)
    closePopups(document)
    throw new Error('readback_mismatch')
  }
  if (portalDropdownFor(select, '.ant-select-dropdown')) await closeVisiblePopups(select, signal)
}

function monthNumber(text: string): number {
  const digits = /(\d{1,2})/.exec(text)
  if (digits) return Number(digits[1])
  return ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十', '十一', '十二'].indexOf(text.replace(/月$/, '')) + 1
}

function datePanelCells(dropdown: HTMLElement, panelSelector: string): HTMLElement[] {
  return Array.from(dropdown.querySelectorAll<HTMLElement>(`${panelSelector} .ant-picker-cell-in-view .ant-picker-cell-inner`)).filter(isShown)
}

function pickerDropdownFor(picker: HTMLElement): HTMLElement | undefined {
  return portalDropdownFor(picker, '.ant-picker-dropdown')
}

function visiblePickerPopups(document: Document): HTMLElement[] {
  return Array.from(document.querySelectorAll<HTMLElement>('.ant-picker-dropdown')).filter(isShown)
}

async function chooseMonthInPanel(picker: HTMLElement, month: number, signal: AbortSignal) {
  const dropdown = pickerDropdownFor(picker)
  if (!dropdown?.querySelector('.ant-picker-month-panel')) throw new Error('date_month_panel_unavailable')
  const target = datePanelCells(dropdown, '.ant-picker-month-panel').find(cell => monthNumber(clean(cell.textContent)) === month)
  if (!target) throw new Error('date_month_cell_missing')
  pointer(target)
  const returnedToDatePanel = await until(picker, () => {
    const current = pickerDropdownFor(picker)
    return !!current?.querySelector('.ant-picker-date-panel') && !current.querySelector('.ant-picker-month-panel')
  }, 1400, signal)
  if (!returnedToDatePanel) throw new Error('date_panel_unavailable')
}

async function chooseDate(picker: HTMLElement, value: string, signal: AbortSignal) {
  const document = documentOf(picker)
  const input = pickerInput(picker)
  if (!input) throw new Error('date_control_not_found')
  const parts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!parts) throw new Error('date_precision_or_format')
  const year = Number(parts[1]); const month = Number(parts[2]); const day = Number(parts[3])
  await closeVisiblePopups(picker, signal)
  pointer(input)
  if (!await until(picker, () => !!pickerDropdownFor(picker), 1000, signal)) {
    pointer(picker)
    if (!await until(picker, () => !!pickerDropdownFor(picker), 1600, signal)) throw new Error('popup_not_opened')
  }
  let dropdown = pickerDropdownFor(picker)
  if (!dropdown) throw new Error('popup_not_opened')
  const yearButton = dropdown.querySelector<HTMLElement>('.ant-picker-year-btn')
  if (yearButton && clean(yearButton.textContent) !== `${year}年`) {
    pointer(yearButton)
    if (!await until(picker, () => !!pickerDropdownFor(picker)?.querySelector('.ant-picker-year-panel'), 1200, signal)) throw new Error('date_year_panel_unavailable')
    let selectedYear = false
    for (let attempt = 0; attempt < 12; attempt++) {
      dropdown = pickerDropdownFor(picker)
      if (!dropdown) throw new Error('popup_not_opened')
      const cells = datePanelCells(dropdown, '.ant-picker-year-panel')
      const years = cells.map(cell => Number(clean(cell.textContent))).filter(Number.isFinite)
      if (!years.length) throw new Error('date_year_cell_missing')
      const min = Math.min(...years); const max = Math.max(...years)
      if (year >= min && year <= max) {
        const target = cells.find(cell => clean(cell.textContent) === String(year))
        if (!target) throw new Error('date_year_cell_missing')
        pointer(target)
        selectedYear = true
        break
      }
      const nav = dropdown.querySelector<HTMLElement>(year < min ? '.ant-picker-header-super-prev-btn' : '.ant-picker-header-super-next-btn')
      if (!nav) throw new Error('date_out_of_range')
      pointer(nav)
      await pause(picker, 180, signal)
    }
    if (!selectedYear) throw new Error('date_year_cell_missing')
    const movedToCalendar = await until(picker, () => {
      const current = pickerDropdownFor(picker)
      return !!current && !current.querySelector('.ant-picker-year-panel')
        && (!!current.querySelector('.ant-picker-date-panel') || !!current.querySelector('.ant-picker-month-panel'))
    }, 1400, signal)
    if (!movedToCalendar) throw new Error('date_panel_unavailable')
  }
  dropdown = pickerDropdownFor(picker)
  if (!dropdown) throw new Error('popup_not_opened')
  if (dropdown.querySelector('.ant-picker-month-panel')) {
    // 跨年代选年后，携程页面会先停在月份面板，必须再选一次月份才进入日期格。
    await chooseMonthInPanel(picker, month, signal)
  } else {
    const monthButton = dropdown.querySelector<HTMLElement>('.ant-picker-month-btn')
    if (monthButton && monthNumber(clean(monthButton.textContent)) !== month) {
      pointer(monthButton)
      if (!await until(picker, () => !!pickerDropdownFor(picker)?.querySelector('.ant-picker-month-panel'), 1200, signal)) throw new Error('date_month_panel_unavailable')
      await chooseMonthInPanel(picker, month, signal)
    }
  }
  if (!await until(picker, () => {
    const current = pickerDropdownFor(picker)
    return !!current?.querySelector('.ant-picker-date-panel') && !current.querySelector('.ant-picker-month-panel')
  }, 1200, signal)) throw new Error('date_panel_unavailable')
  dropdown = pickerDropdownFor(picker)
  if (!dropdown) throw new Error('popup_not_opened')
  const dayCell = datePanelCells(dropdown, '.ant-picker-date-panel').find(cell => clean(cell.textContent) === String(day))
  if (!dayCell || dayCell.closest('.ant-picker-cell')?.classList.contains('ant-picker-cell-disabled')) throw new Error('date_day_cell_missing')
  pointer(dayCell)
  await until(picker, () => pickerInput(picker)?.value === value && !pickerDropdownFor(picker), 1600, signal)
  if (pickerInput(picker)?.value !== value) throw new Error('readback_mismatch')
  if (visiblePickerPopups(document).length) {
    closePopups(document)
    await until(picker, () => !visiblePickerPopups(document).length, 800, signal)
  }
  if (visiblePickerPopups(document).length) throw new Error('popup_not_closed')
}

async function addRecord(root: ScanRoot, action: FillAction, signal: AbortSignal) {
  const section = sectionByKey.get(action.fieldId.startsWith(`${addPrefix}:`) ? action.fieldId.slice(addPrefix.length + 1) : '')
  if (!section) return { status: 'failed' as const, verified: false, reason: 'add_control_not_found' }
  const module = moduleFor(root, section.title)
  if (!module) return { status: 'failed' as const, verified: false, reason: 'add_control_not_found' }
  const before = recordNodes(module, section).length
  const button = addButtonFor(module, section)
  if (!button) return { status: 'failed' as const, verified: false, reason: 'record_add_unavailable' }
  pointer(button)
  const grown = await until(root, () => {
    const next = moduleFor(root, section.title)
    return !!next && recordNodes(next, section).length > before
  }, 2000, signal)
  if (!grown) return { status: 'failed' as const, verified: false, reason: 'record_not_added' }
  writableRecords(root).add(`${section.key}:${before}`)
  await pause(root, 160, signal)
  return { status: 'filled' as const, verified: true, reason: 'verified' }
}

async function execute(root: ScanRoot, action: FillAction, signal: AbortSignal) {
  if (signal.aborted) return { status: 'failed' as const, verified: false, reason: 'operation_cancelled' }
  if (action.type === 'add_record') return addRecord(root, action, signal)
  const unit = resolved(root, action.fieldId)
  if (!unit || !unit.field.editable) return { status: 'failed' as const, verified: false, reason: 'unsafe_or_unavailable_control' }
  if (unit.recordOccupied) return { status: 'failed' as const, verified: false, reason: 'existing_record_preserved' }
  if (trimText(currentValue(unit.element, unit.spec))) return { status: 'failed' as const, verified: false, reason: 'existing_value_preserved' }
  const values = Array.isArray(action.value) ? action.value.map(String) : [String(action.value)]
  const value = values[0]
  const document = documentOf(unit.element)
  try {
    if (action.type === 'set_text' && (unit.spec.kind === 'text' || unit.spec.kind === 'textarea')) {
      const element = unit.element as HTMLInputElement | HTMLTextAreaElement
      if (element.maxLength >= 0 && value.length > element.maxLength) throw new Error('value_too_long')
      nativeWrite(element, value)
    } else if (action.type === 'select_option' && unit.spec.kind === 'select') {
      await chooseSelect(unit.element, value, signal)
    } else if (action.type === 'select_option' && unit.spec.kind === 'school') {
      await chooseSchool(unit.element, value, signal)
    } else if (action.type === 'set_date' && unit.spec.kind === 'date') {
      await chooseDate(unit.element, value, signal)
    } else throw new Error('unsupported_action')
    await pause(unit.element, 120, signal)
    if (verify(root, action)) {
      const recordKey = `${unit.field.sectionId}:${unit.field.recordIndex}`
      if (unit.section.mode === 'records' || unit.section.key === 'english') writableRecords(root).add(recordKey)
      return {
        status: 'filled' as const, verified: true, reason: 'verified',
        ...(action.mappingTier ? { mappingTier: action.mappingTier } : {}),
        ...(action.matchScore !== undefined ? { matchScore: action.matchScore } : {}),
        ...(action.matchMargin !== undefined ? { matchMargin: action.matchMargin } : {}),
        ...(action.runnerUpLabel ? { runnerUpLabel: action.runnerUpLabel } : {}),
      }
    }
    closePopups(document)
    return { status: 'failed' as const, verified: false, reason: 'readback_mismatch' }
  } catch (error) {
    try { await closeVisiblePopups(unit.element, signal) } catch { closePopups(document) }
    return { status: 'failed' as const, verified: false, reason: error instanceof Error ? error.message : 'write_failed' }
  }
}

function verify(root: ScanRoot, action: FillAction): boolean {
  if (action.type === 'add_record') {
    const section = sectionByKey.get(action.fieldId.startsWith(`${addPrefix}:`) ? action.fieldId.slice(addPrefix.length + 1) : '')
    const module = section ? moduleFor(root, section.title) : undefined
    return !!section && !!module && recordNodes(module, section).length >= (action.recordIndex || 0) + 1
  }
  const unit = resolved(root, action.fieldId)
  if (!unit) return false
  const values = Array.isArray(action.value) ? action.value.map(String) : [String(action.value)]
  const value = values[0]
  const current = currentValue(unit.element, unit.spec)
  if (unit.spec.kind === 'select' || unit.spec.kind === 'school') return normalizeOptionText(current) === normalizeOptionText(value) || sameRankingBucket(value, current)
  if (unit.spec.kind === 'textarea') return sameConfirmedLines(current, value)
  if (unit.spec.kind === 'date') return current === value && !pickerDropdownFor(unit.element)
  return current === value
}

/** 携程校招简历编辑页专用适配器；结构与 URL 不命中时不降级通用层。 */
export const ctripSiteAdapter: SiteAdapter = {
  platform: 'ctrip',
  parser,
  refreshAfterWrite: true,
  detect: root => {
    const document = documentOf(root)
    const scope = scopeOf(root)
    return isCtripUrl(document.URL)
      && !!scope.querySelector('.editCVContainer')
      && !!scope.querySelector('form#basicInfo')
      && !!scope.querySelector('.uploadArea')
      && !!scope.querySelector('.editBar .btnSubmit')
      && scope.querySelectorAll('.moduleBlock').length >= 5
  },
  capture,
  plan,
  execute,
  verify,
}
