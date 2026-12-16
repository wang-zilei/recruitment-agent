/** 小红书校招投递页：按真实 Ant Design Vue 4 DOM 采集分区/记录，只填写并逐字段回读，不保存或提交。 */
import type { FieldSnapshot, FillAction, FillPlan, PageOption, PageSnapshot, Profile, RepeatableKey } from '@recruitment/contracts'
import { joinConfirmedLines, matchRankingBucket, normalizeOptionText, projectCalendarDate, resolveProfileFact, sameConfirmedLines } from '@recruitment/profile'
import { controlDisabled, ownerWindow, visible, type ScanRoot } from '../../dom'
import type { SiteAdapter } from '../site-adapter'

const parser = 'xiaohongshu-apply-v1'
const targetUrl = 'https://job.xiaohongshu.com/campus/position/22065/apply'
const occupied = 'xiaohongshu:existing_value'
const occupiedRecord = 'xiaohongshu:existing_record'
const siteDefault = 'xiaohongshu:site_default_certificate_type'
const addPrefix = 'xiaohongshu:add'
const resumeUploadId = 'xiaohongshu:resume:0:upload'

const degreeOptions = ['高中', '中专', '大专', '本科', '硕士研究生', '博士研究生']
const scoreRankOptions = ['TOP5%', 'TOP10%', 'TOP20%', 'TOP25%', 'TOP50%', '其他']
const natureOptions = ['全职', '实习', '其他']
const certificateTypeOptions = ['身份证', '港澳台通行证', '护照']
const workplaceOptions = ['北京市', '上海市']
const awardOptions = [
  'ACM国际大学生程序设计竞赛（ICPC）', '中国大学生程序设计竞赛（CCPC）', 'Google Code Jam', 'Facebook Hacker Cup',
  '微软编程大赛（Imagine Cup）', 'Kaggle竞赛', 'KDD竞赛（数据科学与数据挖掘）',
  'CCF大学生计算机系统与程序设计竞赛（CCSP）', '全国大学生信息安全竞赛', '阿里云天池大数据竞赛', '华为ICT大赛',
  '百度之星·程序设计大赛', '浪潮算法大赛', 'HarmonyOS创新赛', '华为奖学金', '腾讯奖学金', '微软学者奖学金',
  '字节跳动奖学金', '百度奖学金', '小米奖学金', 'CCF全国优秀大学生奖', 'CCF优秀博士学位论文奖', '国家奖学金',
]
const awardRanks: Record<string, string[]> = {
  'ACM国际大学生程序设计竞赛（ICPC）': ['金牌', '银牌', '铜牌'],
  '中国大学生程序设计竞赛（CCPC）': ['金牌', '银牌', '铜牌'],
  'KDD竞赛（数据科学与数据挖掘）': ['最佳论文奖', '新星奖', '创新奖'],
  'CCF大学生计算机系统与程序设计竞赛（CCSP）': ['一等奖', '二等奖', '三等奖'],
  '全国大学生信息安全竞赛': ['一等奖', '二等奖', '三等奖'],
}

type ControlKind = 'text' | 'textarea' | 'select' | 'multi_select' | 'autocomplete' | 'date' | 'date_range' | 'date_range_ongoing' | 'number' | 'radio' | 'file'
type ItemSpec = {
  key: string
  label: string
  sourceLabel?: string
  kind: ControlKind
  sensitive?: boolean
  manualReason?: string
  maxLength?: number
}
type SectionKey = 'application' | 'referral' | 'basic' | 'education' | 'work' | 'awards' | 'attachments' | 'adjustment'
type SectionSpec = {
  key: SectionKey
  title: string
  canonicalGroup?: RepeatableKey
  repeatable?: boolean
  addLabel?: string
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
  siteDefault?: boolean
}
type RowEntry = { row: Record<string, unknown>; collection: 'education' | 'work' | 'internships' | 'awards'; localIndex: number }
type MappingValue = { value: string | string[]; source: FillAction['source']; mappingTier?: FillAction['mappingTier'] }
type Mapping = MappingValue | { reason: string }
type Live = () => Unit | undefined

const sections: SectionSpec[] = [
  {
    key: 'application', title: '申请信息', items: [
      { key: 'workplaceIntentionList', label: '意向工作城市', kind: 'multi_select' },
    ],
  },
  {
    key: 'referral', title: '推荐人信息', items: [
      { key: 'referralCode', label: '推荐码', kind: 'text', manualReason: 'no_profile_source' },
      { key: 'referrerName', label: '推荐人', kind: 'text', manualReason: 'no_profile_source' },
    ],
  },
  {
    key: 'basic', title: '基础信息', items: [
      { key: 'name', label: '姓名', kind: 'text', sensitive: true, maxLength: 100 },
      // 页面在身份证号变化时会派生性别/出生年月；先写这两个字段，避免派生值抢先占用。
      { key: 'gender', label: '性别', kind: 'select', sensitive: true },
      { key: 'birthday', label: '出生年月', kind: 'date', sensitive: true },
      { key: 'certificateType', label: '证件类型', sourceLabel: '证件号码（用于实名认证）', kind: 'select', sensitive: true },
      { key: 'certificateNo', label: '证件号码（用于实名认证）', kind: 'text', sensitive: true, maxLength: 100 },
      { key: 'mobile', label: '手机号', kind: 'text', sensitive: true, maxLength: 100 },
      { key: 'email', label: '邮箱', kind: 'text', sensitive: true, maxLength: 100 },
    ],
  },
  {
    key: 'education', title: '教育经历', canonicalGroup: 'education', repeatable: true, addLabel: '添加教育经历', items: [
      { key: 'startDate', label: '起止时间', kind: 'date_range' },
      { key: 'degree', label: '学历', kind: 'select' },
      { key: 'schoolName', label: '学校', kind: 'text', maxLength: 100 },
      { key: 'city', label: '学校所在城市', kind: 'text', maxLength: 100 },
      { key: 'collegeName', label: '院系', kind: 'text', maxLength: 100 },
      { key: 'major', label: '专业', kind: 'text', maxLength: 100 },
      { key: 'scoreRank', label: '成绩排名', kind: 'select' },
      { key: 'mentor', label: '导师', kind: 'text', maxLength: 100 },
      { key: 'laboratory', label: '实验室', kind: 'text', maxLength: 100 },
      { key: 'researchDirection', label: '研究方向', kind: 'text', maxLength: 100 },
    ],
  },
  {
    key: 'work', title: '工作/实习经历', canonicalGroup: 'work', repeatable: true, addLabel: '添加实习经历', items: [
      { key: 'startDate', label: '起止时间', kind: 'date_range_ongoing' },
      { key: 'companyName', label: '公司', kind: 'text', maxLength: 100 },
      { key: 'department', label: '部门', kind: 'text', maxLength: 100 },
      { key: 'title', label: '职位', kind: 'text', maxLength: 100 },
      { key: 'jobNature', label: '工作性质', kind: 'select' },
      { key: 'description', label: '工作描述', kind: 'textarea', maxLength: 1500 },
    ],
  },
  {
    key: 'awards', title: '竞赛/奖项', canonicalGroup: 'awards', repeatable: true, addLabel: '添加竞赛/奖项', items: [
      { key: 'name', label: '竞赛/奖项名称', kind: 'autocomplete' },
      { key: 'rank', label: '获奖名次', kind: 'autocomplete' },
      { key: 'time', label: '获奖时间', kind: 'date' },
      { key: 'remark', label: '获奖情况描述/链接', kind: 'textarea', maxLength: 1500 },
    ],
  },
  {
    key: 'attachments', title: '作品/其他附件', items: [
      { key: 'workLink', label: 'Github 链接', kind: 'textarea', maxLength: 1500 },
      { key: 'githubStar', label: 'Github 星级', kind: 'number', manualReason: 'no_profile_source' },
      { key: 'attachmentUrl', label: '上传附件', kind: 'file', manualReason: 'file_metadata_local_only' },
    ],
  },
  {
    key: 'adjustment', title: '是否服从调剂', items: [
      { key: 'allowAdjustment', label: '是否服从调剂', kind: 'radio', manualReason: 'user_application_answer_required' },
    ],
  },
]

const sectionByKey = new Map(sections.map(section => [section.key, section]))
const writableRecordsByRoot = new WeakMap<ScanRoot, Set<string>>()

const clean = (value: unknown) => String(value ?? '').replace(/\s+/g, ' ').trim()
const rawText = (value: unknown) => String(value ?? '').trim()
const same = (left: unknown, right: unknown) => normalizeOptionText(clean(left)) === normalizeOptionText(clean(right))
const documentOf = (root: ScanRoot): Document => root.nodeType === 9 ? root as Document : root.ownerDocument!
const scopeOf = (root: ScanRoot): Document | Element | ShadowRoot => root

function isTargetUrl(value: string): boolean {
  try {
    const url = new URL(value)
    return url.hostname === 'job.xiaohongshu.com' && /^\/campus\/position\/22065\/apply\/?$/.test(url.pathname)
  } catch { return false }
}

function formOf(root: ScanRoot): HTMLFormElement | undefined {
  return Array.from(scopeOf(root).querySelectorAll<HTMLFormElement>('form.ant-form')).find(visible)
}

function sectionFor(root: ScanRoot, section: SectionSpec): { spec: SectionSpec; element: HTMLElement; body: HTMLElement } | undefined {
  const form = formOf(root)
  if (!form) return undefined
  for (const child of Array.from(form.children)) {
    if (!(child instanceof HTMLElement) || !visible(child)) continue
    const heading = Array.from(child.querySelectorAll<HTMLElement>('.flex.items-center.text-h6.font-medium')).find(node => clean(node.textContent))
    if (!heading || !same(heading.textContent, section.title)) continue
    const body = child.children[1] instanceof HTMLElement ? child.children[1] : child
    return { spec: section, element: child, body }
  }
  return undefined
}

function listContainer(section: { element: HTMLElement; body: HTMLElement }): HTMLElement | undefined {
  return Array.from(section.body.children).find((child): child is HTMLElement =>
    child instanceof HTMLElement && child.classList.contains('flex') && child.classList.contains('flex-col') && child.classList.contains('gap-4')) || section.body
}

function recordBlocks(root: ScanRoot, spec: SectionSpec): HTMLElement[] {
  if (!spec.repeatable) return []
  const section = sectionFor(root, spec)
  if (!section) return []
  const list = listContainer(section)
  if (!list) return []
  return Array.from(list.children).filter((child): child is HTMLElement => child instanceof HTMLElement && visible(child) && !!child.querySelector('.ant-form-item'))
}

function addButtonFor(root: ScanRoot, spec: SectionSpec): HTMLButtonElement | undefined {
  if (!spec.repeatable) return undefined
  const section = sectionFor(root, spec)
  if (!section) return undefined
  const list = listContainer(section)
  if (!list) return undefined
  return Array.from(list.querySelectorAll<HTMLButtonElement>('button')).find(button => visible(button) && clean(button.textContent) === spec.addLabel && !button.disabled && button.getAttribute('aria-disabled') !== 'true')
}

function itemLabel(item: HTMLElement): string {
  return clean(item.querySelector('.ant-form-item-label label')?.textContent).replace(/[：:]\s*$/, '')
}

function itemForSection(section: { body: HTMLElement }, spec: ItemSpec, record?: HTMLElement): HTMLElement | undefined {
  const scope = record || section.body
  if (spec.key === 'allowAdjustment') {
    const group = scope.querySelector<HTMLElement>('.ant-radio-group')
    const item = group?.closest<HTMLElement>('.ant-form-item')
    return item || undefined
  }
  const wanted = spec.sourceLabel || spec.label
  return Array.from(scope.querySelectorAll<HTMLElement>('.ant-form-item')).find(item => same(itemLabel(item), wanted))
}

function pickersOf(item: HTMLElement): HTMLElement[] {
  return Array.from(item.querySelectorAll<HTMLElement>('.ant-picker')).filter(visible)
}

function inputOf(element: HTMLElement, spec: ItemSpec): HTMLInputElement | HTMLTextAreaElement | undefined {
  if (spec.kind === 'file') return element.matches('input[type="file"]') ? element as HTMLInputElement : element.querySelector<HTMLInputElement>('input[type="file"]') || undefined
  if (spec.kind === 'date') return element.querySelector<HTMLInputElement>('input') || undefined
  if (spec.kind === 'number') return element.matches('input') ? element as HTMLInputElement : element.querySelector<HTMLInputElement>('input.ant-input-number-input, input') || undefined
  if (spec.kind === 'autocomplete') return element.querySelector<HTMLInputElement>('input') || undefined
  if (spec.kind === 'textarea') return element.matches('textarea') ? element as HTMLTextAreaElement : element.querySelector<HTMLTextAreaElement>('textarea') || undefined
  if (spec.kind === 'text') return element.matches('input') ? element as HTMLInputElement : element.querySelector<HTMLInputElement>('input.ant-input:not([type="search"]), input:not([type="hidden"]):not([type="file"]):not([type="radio"]):not([type="search"])') || undefined
  return undefined
}

function controlOf(item: HTMLElement, spec: ItemSpec): HTMLElement | undefined {
  if (spec.kind === 'file') return item.querySelector<HTMLElement>('input[type="file"]') || undefined
  if (spec.kind === 'radio') return item.querySelector<HTMLElement>('.ant-radio-group') || undefined
  if (spec.kind === 'date') return item.querySelector<HTMLElement>('.ant-picker') || undefined
  if (spec.kind === 'date_range' || spec.kind === 'date_range_ongoing') return pickersOf(item).length >= 2 ? item : undefined
  if (spec.kind === 'select' || spec.kind === 'multi_select') {
    return Array.from(item.querySelectorAll<HTMLElement>('.ant-select')).find(select => !select.classList.contains('ant-select-auto-complete'))
  }
  if (spec.kind === 'autocomplete') return item.querySelector<HTMLElement>('.ant-select-auto-complete') || undefined
  if (spec.kind === 'number') return item.querySelector<HTMLElement>('.ant-input-number') || inputOf(item, spec)
  const input = inputOf(item, spec)
  return input || undefined
}

function selectedValues(select: HTMLElement): string[] {
  return Array.from(select.querySelectorAll<HTMLElement>('.ant-select-selection-item'))
    .map(element => clean(element.getAttribute('label') || element.getAttribute('title') || element.textContent))
    .filter(Boolean)
}

function controlValue(unit: Unit): string | string[] {
  if (unit.spec.kind === 'multi_select') return selectedValues(unit.element)
  if (unit.spec.kind === 'select') return selectedValues(unit.element)[0] || ''
  if (unit.spec.kind === 'autocomplete') return clean(inputOf(unit.element, unit.spec)?.value)
  if (unit.spec.kind === 'textarea') return rawText(inputOf(unit.element, unit.spec)?.value)
  if (unit.spec.kind === 'date') return clean(inputOf(unit.element, unit.spec)?.value)
  if (unit.spec.kind === 'date_range' || unit.spec.kind === 'date_range_ongoing') {
    const inputs = Array.from(unit.item.querySelectorAll<HTMLElement>('.ant-picker')).map(picker => picker.querySelector<HTMLInputElement>('input'))
    const ongoing = !!unit.item.querySelector<HTMLInputElement>('input[type="checkbox"]')?.checked
    return ongoing ? [clean(inputs[0]?.value), '至今'] : [clean(inputs[0]?.value), clean(inputs[1]?.value)]
  }
  if (unit.spec.kind === 'radio') return clean(unit.element.querySelector('.ant-radio-wrapper-checked')?.textContent)
  if (unit.spec.kind === 'file') return ''
  return clean(inputOf(unit.element, unit.spec)?.value)
}

function isOccupied(unit: Unit): boolean {
  if (unit.spec.kind === 'file') return !!(inputOf(unit.element, unit.spec) as HTMLInputElement | undefined)?.files?.length
  if (unit.spec.kind === 'date_range' || unit.spec.kind === 'date_range_ongoing') {
    const inputs = Array.from(unit.item.querySelectorAll<HTMLElement>('.ant-picker')).map(picker => picker.querySelector<HTMLInputElement>('input'))
    return inputs.some(input => !!clean(input?.value)) || !!unit.item.querySelector<HTMLInputElement>('input[type="checkbox"]')?.checked
  }
  if (unit.spec.kind === 'select' || unit.spec.kind === 'multi_select') return selectedValues(unit.element).length > 0
  if (unit.spec.kind === 'radio') return !!unit.element.querySelector('.ant-radio-wrapper-checked')
  if (unit.spec.kind === 'autocomplete' || unit.spec.kind === 'date') return !!clean(inputOf(unit.element, unit.spec)?.value)
  return !!clean(inputOf(unit.element, unit.spec)?.value)
}

function editableFor(unit: Unit): boolean {
  if (unit.spec.kind === 'file') return false
  if (unit.spec.kind === 'date_range' || unit.spec.kind === 'date_range_ongoing') {
    const pickers = pickersOf(unit.item)
    return pickers.length >= 2 && !pickers.every(picker => controlDisabled(picker) || picker.classList.contains('ant-picker-disabled'))
  }
  if (unit.spec.kind === 'text' || unit.spec.kind === 'textarea' || unit.spec.kind === 'number') {
    const input = inputOf(unit.element, unit.spec)
    return !!input && !controlDisabled(input) && !input.readOnly
  }
  if (unit.spec.kind === 'date') return !controlDisabled(unit.element) && !unit.element.classList.contains('ant-picker-disabled')
  return !controlDisabled(unit.element)
}

function controlTypeFor(spec: ItemSpec): FieldSnapshot['controlType'] {
  if (spec.kind === 'multi_select' || spec.kind === 'select') return 'select'
  if (spec.kind === 'autocomplete') return 'search_select'
  if (spec.kind === 'date') return 'month'
  if (spec.kind === 'date_range' || spec.kind === 'date_range_ongoing') return 'date_range'
  if (spec.kind === 'radio') return 'radio'
  if (spec.kind === 'file') return 'file'
  if (spec.kind === 'textarea') return 'textarea'
  return 'text'
}

function optionLabelsFor(sectionKey: SectionKey, spec: ItemSpec): string[] {
  if (spec.key === 'workplaceIntentionList') return workplaceOptions
  if (spec.key === 'certificateType') return certificateTypeOptions
  if (spec.key === 'gender') return ['男', '女']
  if (spec.key === 'degree') return degreeOptions
  if (spec.key === 'scoreRank') return scoreRankOptions
  if (spec.key === 'jobNature') return natureOptions
  if (sectionKey === 'awards' && spec.key === 'name') return awardOptions
  if (sectionKey === 'awards' && spec.key === 'rank') return []
  if (spec.key === 'allowAdjustment') return ['是，服从调剂', '否，不调剂']
  return []
}

function optionsOf(sectionKey: SectionKey, spec: ItemSpec): PageOption[] {
  return optionLabelsFor(sectionKey, spec).map((label, index) => ({ id: `xiaohongshu:${sectionKey}:${spec.key}:${index}`, label, value: label }))
}

function evidenceFor(label: string, signals: string[]): NonNullable<FieldSnapshot['evidence']> {
  return { labelSource: 'adapter', labelCandidates: [{ source: 'adapter', text: label }], controlSignals: [...signals].slice(0, 16), confidence: 1 }
}

function writableRecords(root: ScanRoot): Set<string> {
  const existing = writableRecordsByRoot.get(root)
  if (existing) return existing
  const created = new Set<string>()
  writableRecordsByRoot.set(root, created)
  return created
}

function fieldFromUnit(unit: Unit, writable: Set<string>, signal: string[]): FieldSnapshot {
  const fieldId = `xiaohongshu:${unit.section.key}:${unit.recordIndex}:${unit.spec.key}`
  const input = inputOf(unit.element, unit.spec)
  return {
    fieldId,
    sectionId: unit.section.key,
    recordIndex: unit.recordIndex,
    label: unit.spec.label,
    controlType: controlTypeFor(unit.spec),
    placeholder: clean(input?.getAttribute('placeholder')),
    name: unit.spec.key,
    ariaLabel: clean(input?.getAttribute('aria-label')),
    required: !!unit.item.querySelector('.ant-form-item-required'),
    currentValue: '',
    occupied: unit.siteDefault ? false : isOccupied(unit),
    options: optionsOf(unit.section.key, unit.spec),
    editable: editableFor(unit),
    framePath: [],
    sensitive: !!unit.spec.sensitive,
    adapterId: 'ant',
    evidence: evidenceFor(unit.spec.label, [...signal, `xiaohongshu:${unit.spec.kind}`]),
  }
}

function scan(root: ScanRoot): { fields: FieldSnapshot[]; groups: PageSnapshot['repeatableGroups']; sections: PageSnapshot['sections']; units: Unit[] } {
  const fields: FieldSnapshot[] = []
  const groups: PageSnapshot['repeatableGroups'] = []
  const outputSections: PageSnapshot['sections'] = []
  const units: Unit[] = []
  const form = formOf(root)
  if (!form) return { fields, groups, sections: outputSections, units }
  const writable = writableRecords(root)
  const document = documentOf(root)
  const outsideFiles = Array.from(scopeOf(root).querySelectorAll<HTMLInputElement>('input[type="file"]')).filter(input => !form.contains(input))
  const resumeFile = outsideFiles[0]
  if (resumeFile) {
    outputSections.push({ sectionId: 'resume', label: '上传简历', canonicalGroup: null })
    fields.push({
      fieldId: resumeUploadId, sectionId: 'resume', recordIndex: 0, label: '上传简历', controlType: 'file',
      placeholder: '', name: 'upload', ariaLabel: '', required: true, currentValue: '', occupied: !!resumeFile.files?.length,
      options: [], editable: false, framePath: [], sensitive: false, adapterId: 'ant',
      evidence: evidenceFor('上传简历', ['xiaohongshu:file']),
    })
  }
  for (const spec of sections) {
    const section = sectionFor(root, spec)
    if (!section) continue
    outputSections.push({ sectionId: spec.key, label: spec.title, canonicalGroup: spec.canonicalGroup || null })
    if (spec.repeatable) {
      const blocks = recordBlocks(root, spec)
      const addButton = addButtonFor(root, spec)
      const addFieldId = addButton ? `${addPrefix}:${spec.key}` : null
      const detailByIndex: string[][] = []
      for (const [recordIndex, block] of blocks.entries()) {
        const recordKey = `${spec.key}:${recordIndex}`
        const recordUnits: Unit[] = []
        for (const itemSpec of spec.items) {
          const item = itemForSection(section, itemSpec, block)
          if (!item) continue
          const element = controlOf(item, itemSpec)
          if (!element) continue
          const unit: Unit = { field: undefined as unknown as FieldSnapshot, section: spec, spec: itemSpec, item, element, recordIndex, recordOccupied: false }
          recordUnits.push(unit)
        }
        const anyOccupied = recordUnits.some(unit => isOccupied(unit))
        if (!anyOccupied) writable.add(recordKey)
        for (const unit of recordUnits) {
          unit.recordOccupied = anyOccupied
          const signals = [occupied].filter(() => !!unit.siteDefault ? false : isOccupied(unit))
          if (anyOccupied && !writable.has(recordKey)) signals.push(occupiedRecord)
          unit.field = fieldFromUnit(unit, writable, signals)
          units.push(unit)
          fields.push(unit.field)
          detailByIndex[recordIndex] = [...(detailByIndex[recordIndex] || []), unit.field.fieldId]
        }
      }
      const groupId = `xiaohongshu:${spec.key}`
      if (addFieldId) {
        const addLabel = addButton?.textContent ? clean(addButton.textContent) : spec.addLabel || '添加记录'
        const addField: FieldSnapshot = {
          fieldId: addFieldId, sectionId: spec.key, recordIndex: blocks.length, label: addLabel,
          controlType: 'text', placeholder: '', name: `add_${spec.key}`, ariaLabel: '', required: false, currentValue: '', occupied: false,
          options: [], editable: true, framePath: [], sensitive: false, semanticRole: 'add_record', adapterId: 'ant',
          evidence: evidenceFor(addLabel, ['xiaohongshu:add_record']),
        }
        fields.push(addField)
      }
      groups.push({
        groupId, sectionId: spec.key, label: spec.title, canonicalGroup: spec.canonicalGroup!,
        recordCount: blocks.length, addButtonId: addFieldId,
        records: blocks.map((_, index) => ({ recordIndex: index, gateFieldId: null, gateState: 'unset', detailFieldIds: detailByIndex[index] || [] })),
      })
      continue
    }
    const sectionUnits: Unit[] = []
    for (const itemSpec of spec.items) {
      const item = itemForSection(section, itemSpec)
      if (!item) continue
      const element = controlOf(item, itemSpec)
      if (!element) continue
      const unit: Unit = { field: undefined as unknown as FieldSnapshot, section: spec, spec: itemSpec, item, element, recordIndex: 0, recordOccupied: false }
      sectionUnits.push(unit)
    }
    if (spec.key === 'basic') {
      const certificateType = sectionUnits.find(unit => unit.spec.key === 'certificateType')
      const certificateNo = sectionUnits.find(unit => unit.spec.key === 'certificateNo')
      if (certificateType && certificateNo && same(selectedValues(certificateType.element)[0], '身份证') && !isOccupied(certificateNo) && editableFor(certificateType)) {
        certificateType.siteDefault = true
      }
    }
    for (const unit of sectionUnits) {
      const signals = [occupied].filter(() => !unit.siteDefault && isOccupied(unit))
      if (unit.siteDefault) signals.push(siteDefault)
      unit.field = fieldFromUnit(unit, writable, signals)
      units.push(unit)
      fields.push(unit.field)
    }
  }
  return { fields, groups, sections: outputSections, units }
}

function capture(root: ScanRoot): PageSnapshot {
  const result = scan(root)
  const document = documentOf(root)
  return {
    snapshotVersion: 1,
    capturedAt: new Date().toISOString(),
    page: { platform: 'xiaohongshu', url: document.URL, hostname: new URL(document.URL).hostname, title: document.title },
    sections: result.sections,
    fields: result.fields,
    repeatableGroups: result.groups,
    iframes: [],
  }
}

type MappedRows = ReturnType<typeof rowsFor>
function rowsFor(profile: Profile, section: SectionSpec): RowEntry[] {
  if (section.key === 'education') return profile.education.map((row, localIndex) => ({ row: row as unknown as Record<string, unknown>, collection: 'education' as const, localIndex }))
  if (section.key === 'work') {
    const work = profile.work.map((row, localIndex) => ({ row: row as unknown as Record<string, unknown>, collection: 'work' as const, localIndex }))
    const internships = profile.internships.map((row, localIndex) => ({ row: row as unknown as Record<string, unknown>, collection: 'internships' as const, localIndex }))
    return [...work, ...internships].sort((left, right) => clean(right.row.start).localeCompare(clean(left.row.start)))
  }
  if (section.key === 'awards') return profile.awards.map((row, localIndex) => ({ row: row as unknown as Record<string, unknown>, collection: 'awards' as const, localIndex }))
  return []
}

function targetCount(profile: Profile, section: SectionSpec): number {
  return section.repeatable ? rowsFor(profile, section).length : 0
}

function mapAlias(table: Record<string, string>, value: string): string | undefined {
  if (!value) return undefined
  return table[value] || table[value.replace(/\s+/g, '')] || Object.values(table).find(target => same(target, value))
}

const genderAliases: Record<string, string> = { 男: '男', 男性: '男', 女: '女', 女性: '女' }
const degreeAliases: Record<string, string> = {
  高中: '高中', 中专: '中专', 大专: '大专', 专科: '大专', 本科: '本科', 大学本科: '本科',
  硕士研究生: '硕士研究生', 硕士: '硕士研究生', 博士研究生: '博士研究生', 博士: '博士研究生',
}
const idTypeAliases: Record<string, string> = {
  身份证: '身份证', 居民身份证: '身份证', 中国居民身份证: '身份证', 中华人民共和国居民身份证: '身份证',
  港澳台通行证: '港澳台通行证', 港澳居民来往内地通行证: '港澳台通行证', 台湾居民来往大陆通行证: '港澳台通行证', 护照: '护照',
}
function awardName(raw: string): string | undefined {
  const value = clean(raw)
  if (!value) return undefined
  const exact = awardOptions.find(option => same(option, value))
  if (exact) return exact
  const aliases: Record<string, string> = {
    icpc: 'ACM国际大学生程序设计竞赛（ICPC）', 'acm-icpc': 'ACM国际大学生程序设计竞赛（ICPC）', 'acmicpc': 'ACM国际大学生程序设计竞赛（ICPC）',
    ccpc: '中国大学生程序设计竞赛（CCPC）', googlecodejam: 'Google Code Jam', facebookhackercup: 'Facebook Hacker Cup',
    微软编程大赛: '微软编程大赛（Imagine Cup）', kaggle: 'Kaggle竞赛', kdd: 'KDD竞赛（数据科学与数据挖掘）',
    ccsp: 'CCF大学生计算机系统与程序设计竞赛（CCSP）', 信息安全竞赛: '全国大学生信息安全竞赛',
    阿里云天池: '阿里云天池大数据竞赛', 华为ict: '华为ICT大赛', 百度之星: '百度之星·程序设计大赛', harmonyos: 'HarmonyOS创新赛',
  }
  return aliases[normalizeOptionText(value)]
}

function factFor(profile: Profile, path: string, recordIndex = 0): { value: string; source: FillAction['source'] } | undefined {
  const fact = resolveProfileFact(profile, path, recordIndex)
  return fact ? { value: clean(fact.value), source: fact.source } : undefined
}

function recordSource(entry: RowEntry, key: string): FillAction['source'] {
  const id = clean(entry.row.id)
  return { type: 'profile', path: `${entry.collection}[].${key}`, ...(id ? { recordIds: [id] } : {}) }
}

function projectMonth(raw: string): string | null {
  return projectCalendarDate(clean(raw), 'month')
}

function isOngoingEnd(raw: string): boolean {
  return /^(至今|现在|目前|present|current)$/i.test(clean(raw))
}

function isGitHubLink(line: string): boolean {
  const raw = line.trim()
  if (!raw) return false
  try {
    const url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`)
    const host = url.hostname.toLowerCase().replace(/^www\./, '')
    return host === 'github.com' || host.endsWith('.github.com')
  } catch { return false }
}

function isExplicitLink(line: string): boolean {
  const raw = line.trim()
  if (!raw) return false
  try {
    const url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`)
    return (url.protocol === 'http:' || url.protocol === 'https:') && url.hostname.includes('.')
  } catch { return false }
}

/** 从任意确认文本中提取全部 GitHub 链接，支持空格、逗号、分号、换行和裸域名分隔。 */
function githubLinkLines(value: unknown): string[] {
  const raw = String(value ?? '').replace(/\r\n?/g, '\n')
  const pattern = /(?:^|[\s,，;；、|｜:：(\[（【"'“”‘’<>「『])((?:https?:\/\/)?(?:www\.)?(?:[a-z0-9-]+\.)*github\.com(?:\/[^\s,，;；、|｜"'“”‘’<>）】」』]*)?)/gi
  const found: string[] = []
  for (const match of raw.matchAll(pattern)) {
    const candidate = (match[1] || '').replace(/[.,。;；:：!?！？]+$/, '')
    if (!candidate) continue
    for (const part of candidate.split(/(?=https?:\/\/)/i).map(clean).filter(Boolean)) {
      if (isGitHubLink(part)) found.push(part)
    }
  }
  return found
}

/** 收集明确作品/项目链接字段中的全部 URL，不按域名过滤。 */
function explicitLinkLines(value: unknown): string[] {
  const raw = String(value ?? '').replace(/\r\n?/g, '\n')
  const found: string[] = []
  for (const token of raw.split(/[\s,，;；、|｜]+/)) {
    const cleaned = token.replace(/^[\[（(【"'“”‘’<>「『]+|[\]）)】"'“”‘’<>」』.,。;；:：!?！？]+$/g, '')
    if (!cleaned) continue
    for (const part of cleaned.split(/(?=https?:\/\/)/i).map(clean).filter(Boolean)) {
      if (isExplicitLink(part)) found.push(part)
    }
  }
  return found
}

/** 扫描已确认简历：作品/项目链接字段合并全部 URL，其余文本只提取 GitHub 链接，按原序去重后交给同一个自由文本框。 */
function confirmedGitHubLinks(profile: Profile): MappingValue | undefined {
  const values: string[] = []
  const paths = new Set<string>()
  const recordIds = new Set<string>()
  const seen = new Set<string>()
  const collect = (path: string, id: string, value: unknown, anyHost: boolean) => {
    for (const line of anyHost ? explicitLinkLines(value) : githubLinkLines(value)) {
      if (seen.has(line)) continue
      seen.add(line)
      values.push(line)
      paths.add(path)
      if (id) recordIds.add(id)
    }
  }
  const visit = (value: unknown, path: string, id: string, group: string) => {
    if (typeof value === 'string') {
      const anyHost = (group === 'portfolio' || group === 'projects') && /(?:^|\.)url$/.test(path)
      collect(path, id, value, anyHost)
      return
    }
    if (Array.isArray(value)) {
      for (const item of value) {
        const itemId = item && typeof item === 'object' && 'id' in item ? clean((item as { id?: unknown }).id) : id
        visit(item, `${path}[]`, itemId, group)
      }
      return
    }
    if (value && typeof value === 'object') {
      for (const [key, child] of Object.entries(value)) visit(child, path ? `${path}.${key}` : key, id, group)
    }
  }
  for (const item of profile.portfolio) visit(item, 'portfolio[]', clean(item.id), 'portfolio')
  for (const item of profile.projects) visit(item, 'projects[]', clean(item.id), 'projects')
  for (const [key, value] of Object.entries(profile)) {
    if (['portfolio', 'projects', 'confirmedAbsences'].includes(key)) continue
    visit(value, key, '', key)
  }
  const value = joinConfirmedLines(values)
  if (!value) return undefined
  return {
    value,
    source: { type: 'profile', path: [...paths][0], inputPaths: [...paths], ...(recordIds.size ? { recordIds: [...recordIds] } : {}) },
  }
}

function mappedValue(profile: Profile, section: SectionSpec, spec: ItemSpec, field: FieldSnapshot): Mapping | undefined {
  if (section.key === 'application' && spec.key === 'workplaceIntentionList') {
    const fact = factFor(profile, 'basic.targetLocations')
    if (!fact) return { reason: 'missing_confirmed_fact' }
    const tokens = fact.value.split(/[、,，;；/|\s]+/).map(clean).filter(Boolean)
    const mapped = tokens.map(token => workplaceOptions.find(option => same(option.replace(/市$/, ''), token.replace(/市$/, '')))).filter(Boolean) as string[]
    const unique = [...new Set(mapped)]
    return unique.length ? { value: unique, source: fact.source } : { reason: 'page_option_not_found' }
  }
  if (section.key === 'referral') return { reason: spec.manualReason || 'no_profile_source' }
  if (section.key === 'attachments') {
    if (spec.key === 'workLink') {
      return confirmedGitHubLinks(profile) || { reason: 'no_profile_source' }
    }
    return { reason: spec.manualReason || 'no_profile_source' }
  }
  if (section.key === 'adjustment') return { reason: 'user_application_answer_required' }
  if (section.key === 'basic') {
    if (spec.key === 'name') return factFor(profile, 'basic.fullName')
    if (spec.key === 'certificateType') {
      const fact = factFor(profile, 'basic.idType')
      if (!fact) return { reason: 'missing_confirmed_fact' }
      const value = mapAlias(idTypeAliases, fact.value)
      return value ? { value, source: fact.source } : { reason: 'page_option_not_found' }
    }
    if (spec.key === 'certificateNo') {
      const typeFact = factFor(profile, 'basic.idType')
      const fact = factFor(profile, 'basic.idNumber')
      if (!typeFact || !fact) return { reason: 'missing_confirmed_fact' }
      const type = mapAlias(idTypeAliases, typeFact.value)
      if (!type) return { reason: 'page_option_not_found' }
      const pattern = type === '身份证' ? /^\d{17}[\dX]$/i : /^[a-z0-9]+$/i
      return pattern.test(fact.value) ? fact : { reason: 'value_format_invalid' }
    }
    if (spec.key === 'gender') {
      const fact = factFor(profile, 'basic.gender')
      if (!fact) return { reason: 'missing_confirmed_fact' }
      const value = mapAlias(genderAliases, fact.value)
      return value ? { value, source: fact.source } : { reason: 'page_option_not_found' }
    }
    if (spec.key === 'birthday') {
      const fact = factFor(profile, 'basic.birthDate')
      if (!fact) return { reason: 'missing_confirmed_fact' }
      const value = projectMonth(fact.value)
      return value ? { value, source: fact.source } : { reason: 'date_precision_or_format' }
    }
    if (spec.key === 'mobile') return factFor(profile, 'basic.phone') || { reason: 'missing_confirmed_fact' }
    if (spec.key === 'email') return factFor(profile, 'basic.email') || { reason: 'missing_confirmed_fact' }
  }
  if (section.key === 'education') {
    const entry = rowsFor(profile, section)[field.recordIndex]
    if (!entry) return { reason: 'missing_confirmed_fact' }
    const row = entry.row
    if (spec.key === 'startDate') {
      const start = projectMonth(clean(row.start))
      const rawEnd = clean(row.end)
      if (isOngoingEnd(rawEnd)) return { reason: 'ongoing_not_supported' }
      const end = projectMonth(rawEnd)
      if (!start) return { reason: 'date_precision_or_format' }
      if (!end) return { reason: 'date_range_incomplete' }
      if (end <= start) return { reason: 'invalid_date_range' }
      return { value: [start, end], source: { type: 'profile', path: 'education[].start', inputPaths: ['education[].start', 'education[].end'], ...(clean(row.id) ? { recordIds: [clean(row.id)] } : {}) } }
    }
    if (spec.key === 'degree') {
      const fact = resolveProfileFact(profile, 'education[].level', entry.localIndex)
      if (!fact) return { reason: 'missing_confirmed_fact' }
      const value = mapAlias(degreeAliases, clean(fact.value))
      return value ? { value, source: fact.source } : { reason: 'page_option_not_found' }
    }
    if (spec.key === 'schoolName') return factFor(profile, 'education[].school', entry.localIndex) || { reason: 'missing_confirmed_fact' }
    if (spec.key === 'city') return factFor(profile, 'education[].schoolLocation.city', entry.localIndex) || { reason: 'missing_confirmed_fact' }
    if (spec.key === 'collegeName') return factFor(profile, 'education[].college', entry.localIndex) || { reason: 'missing_confirmed_fact' }
    if (spec.key === 'major') return factFor(profile, 'education[].major', entry.localIndex) || { reason: 'missing_confirmed_fact' }
    if (spec.key === 'scoreRank') {
      const key = clean(row.classRanking) ? 'classRanking' : clean(row.majorRanking) ? 'majorRanking' : clean(row.ranking) ? 'ranking' : ''
      if (!key) return { reason: 'missing_confirmed_fact' }
      const raw = clean(row[key])
      const mapped = matchRankingBucket(raw, scoreRankOptions)
      return mapped ? { value: mapped.value, source: recordSource(entry, key), mappingTier: mapped.tier } : { reason: 'page_option_not_found' }
    }
    if (spec.key === 'mentor') return factFor(profile, 'education[].tutorName', entry.localIndex) || { reason: 'missing_confirmed_fact' }
    if (spec.key === 'laboratory') return factFor(profile, 'education[].laboratory', entry.localIndex) || { reason: 'missing_confirmed_fact' }
    if (spec.key === 'researchDirection') return factFor(profile, 'education[].researchDirection', entry.localIndex) || { reason: 'missing_confirmed_fact' }
  }
  if (section.key === 'work') {
    const entry = rowsFor(profile, section)[field.recordIndex]
    if (!entry) return { reason: 'missing_confirmed_fact' }
    const row = entry.row
    if (spec.key === 'startDate') {
      const start = projectMonth(clean(row.start))
      const rawEnd = clean(row.end)
      const ongoing = isOngoingEnd(rawEnd)
      if (!start) return { reason: 'date_precision_or_format' }
      if (ongoing) {
        const priorOngoing = rowsFor(profile, section).slice(0, field.recordIndex).some(item => isOngoingEnd(clean(item.row.end)))
        if (priorOngoing) return { reason: 'ongoing_not_supported' }
        return { value: [start, '至今'], source: { type: 'profile', path: `${entry.collection}[].start`, inputPaths: [`${entry.collection}[].start`, `${entry.collection}[].end`], ...(clean(row.id) ? { recordIds: [clean(row.id)] } : {}) } }
      }
      const end = projectMonth(rawEnd)
      if (!end) return { reason: 'date_range_incomplete' }
      if (end <= start) return { reason: 'invalid_date_range' }
      return { value: [start, end], source: { type: 'profile', path: `${entry.collection}[].start`, inputPaths: [`${entry.collection}[].start`, `${entry.collection}[].end`], ...(clean(row.id) ? { recordIds: [clean(row.id)] } : {}) } }
    }
    if (spec.key === 'companyName') return clean(row.organization) ? { value: clean(row.organization), source: recordSource(entry, 'organization') } : { reason: 'missing_confirmed_fact' }
    if (spec.key === 'department') return clean(row.department) ? { value: clean(row.department), source: recordSource(entry, 'department') } : { reason: 'missing_confirmed_fact' }
    if (spec.key === 'title') return clean(row.role) ? { value: clean(row.role), source: recordSource(entry, 'role') } : { reason: 'missing_confirmed_fact' }
    if (spec.key === 'jobNature') return { value: entry.collection === 'internships' ? '实习' : '全职', source: { type: 'rule', inputPaths: [`${entry.collection}[]`] } }
    if (spec.key === 'description') return rawText(row.description) ? { value: rawText(row.description), source: recordSource(entry, 'description') } : { reason: 'missing_confirmed_fact' }
  }
  if (section.key === 'awards') {
    const entry = rowsFor(profile, section)[field.recordIndex]
    if (!entry) return { reason: 'missing_confirmed_fact' }
    const row = entry.row
    if (spec.key === 'name') {
      const raw = clean(row.name)
      if (!raw) return { reason: 'missing_confirmed_fact' }
      return { value: awardName(raw) || raw, source: recordSource(entry, 'name') }
    }
    if (spec.key === 'rank') {
      const levelValue = clean(row.level)
      if (!levelValue) return { reason: 'missing_confirmed_fact' }
      const selectedAward = awardName(clean(row.name))
      const candidates = selectedAward ? awardRanks[selectedAward] || [] : []
      const value = candidates.find(candidate => same(candidate, levelValue))
      return { value: value || levelValue, source: recordSource(entry, 'level') }
    }
    if (spec.key === 'time') {
      const value = projectMonth(clean(row.date))
      return value ? { value, source: recordSource(entry, 'date') } : { reason: clean(row.date) ? 'date_precision_or_format' : 'missing_confirmed_fact' }
    }
    if (spec.key === 'remark') {
      const value = rawText(row.description)
      return value ? { value, source: recordSource(entry, 'description') } : { reason: 'missing_confirmed_fact' }
    }
  }
  return undefined
}

function actionFor(field: FieldSnapshot, spec: ItemSpec, mapping: MappingValue): FillAction | undefined {
  const values = Array.isArray(mapping.value) ? mapping.value : [mapping.value]
  const shared = {
    source: mapping.source,
    confidence: 1,
    ...(mapping.mappingTier ? { mappingTier: mapping.mappingTier } : {}),
    ...(field.recordIndex ? { recordIndex: field.recordIndex } : {}),
  }
  if (spec.kind === 'text' || spec.kind === 'textarea' || spec.kind === 'number') {
    const value = values[0]
    if (spec.maxLength && value.length > spec.maxLength) return undefined
    if (spec.kind !== 'textarea' && /[\r\n]/.test(value)) return undefined
    return { actionId: `set_text:${field.fieldId}`, fieldId: field.fieldId, type: 'set_text', value, ...shared }
  }
  if (spec.kind === 'select' || spec.kind === 'multi_select' || spec.kind === 'autocomplete') {
    return { actionId: `select_option:${field.fieldId}`, fieldId: field.fieldId, type: 'select_option', value: mapping.value, ...shared }
  }
  if (spec.kind === 'date') {
    return { actionId: `set_date:${field.fieldId}`, fieldId: field.fieldId, type: 'set_date', value: values[0], ...shared }
  }
  if (spec.kind === 'date_range' || spec.kind === 'date_range_ongoing') {
    return { actionId: `set_date_range:${field.fieldId}`, fieldId: field.fieldId, type: 'set_date_range', value: values, ...shared }
  }
  if (spec.kind === 'radio') {
    return { actionId: `choose_radio:${field.fieldId}`, fieldId: field.fieldId, type: 'choose_radio', value: values[0], ...shared }
  }
  return undefined
}

function plan(snapshot: PageSnapshot, profile: Profile): FillPlan {
  const actions: FillAction[] = []
  const manualFields: FillPlan['manualFields'] = []
  const manual = (field: FieldSnapshot, reason: string) => manualFields.push({ fieldId: field.fieldId, reason })
  for (const field of snapshot.fields) {
    if (field.semanticRole === 'add_record') continue
    if (field.fieldId === resumeUploadId) { manual(field, 'file_metadata_local_only'); continue }
    const section = sectionByKey.get(field.sectionId as SectionKey)
    const spec = section?.items.find(item => item.key === field.fieldId.split(':').at(-1))
    if (!section || !spec) { manual(field, 'unsupported_control'); continue }
    if (field.evidence?.controlSignals.includes(occupiedRecord)) { manual(field, 'existing_record_preserved'); continue }
    if (spec.key === 'allowAdjustment') { manual(field, 'user_application_answer_required'); continue }
    if (!field.editable) { manual(field, spec.manualReason || 'not_editable'); continue }
    if (field.occupied) { manual(field, spec.manualReason || 'existing_value_preserved'); continue }
    if (spec.kind === 'file') { manual(field, spec.manualReason || 'file_metadata_local_only'); continue }
    if (spec.manualReason && (spec.key === 'referrerName' || spec.key === 'referralCode')) { manual(field, spec.manualReason); continue }
    const mapped = mappedValue(profile, section, spec, field)
    if (!mapped) { manual(field, 'missing_confirmed_fact'); continue }
    if ('reason' in mapped) { manual(field, mapped.reason); continue }
    if (spec.maxLength) {
      const value = Array.isArray(mapped.value) ? mapped.value[0] : mapped.value
      if (value.length > spec.maxLength) { manual(field, 'value_too_long'); continue }
    }
    const action = actionFor(field, spec, mapped)
    if (action) actions.push(action)
    else manual(field, 'unsupported_control')
  }
  for (const group of snapshot.repeatableGroups) {
    const section = sectionByKey.get(group.sectionId as SectionKey)
    if (!section) continue
    const wanted = targetCount(profile, section)
    if (wanted > group.recordCount && group.addButtonId) {
      const addField = snapshot.fields.find(field => field.fieldId === group.addButtonId && field.semanticRole === 'add_record')
      if (addField) {
        actions.push({
          actionId: `add:${group.groupId}:${group.recordCount}`, fieldId: addField.fieldId, type: 'add_record', value: '',
          source: { type: 'rule' }, confidence: 1, groupId: group.groupId, recordIndex: group.recordCount, waitFor: 'record_count',
        })
      }
    }
  }
  const recordTasks = snapshot.repeatableGroups.map(group => ({
    groupId: group.groupId,
    canonicalGroup: group.canonicalGroup!,
    targetCount: targetCount(profile, sectionByKey.get(group.sectionId as SectionKey)!),
  }))
  return { status: 'values_ready', modelMode: 'rules', actions, manualFields, recordTasks }
}

function resolved(root: ScanRoot, fieldId: string): Unit | undefined {
  const result = scan(root)
  return result.units.find(unit => unit.field.fieldId === fieldId)
}

function pointer(element: HTMLElement) {
  const view = ownerWindow(element)
  const rect = element.getBoundingClientRect()
  const init = { bubbles: true, cancelable: true, view, button: 0, clientX: rect.left + Math.min(8, Math.max(1, rect.width / 2)), clientY: rect.top + Math.min(8, Math.max(1, rect.height / 2)) }
  for (const type of ['mousedown', 'mouseup', 'click']) element.dispatchEvent(new view.MouseEvent(type, init))
}

function writeInput(input: HTMLInputElement | HTMLTextAreaElement, value: string, blur = true) {
  const view = ownerWindow(input)
  const prototype = input.tagName === 'TEXTAREA' ? view.HTMLTextAreaElement.prototype : view.HTMLInputElement.prototype
  const setter = Object.getOwnPropertyDescriptor(prototype, 'value')?.set
  if (!setter) throw new Error('native_setter_unavailable')
  input.focus()
  setter.call(input, value)
  input.dispatchEvent(typeof view.InputEvent === 'function'
    ? new view.InputEvent('input', { bubbles: true, composed: true, inputType: 'insertText', data: value })
    : new view.Event('input', { bubbles: true, composed: true }))
  input.dispatchEvent(new view.Event('change', { bubbles: true, composed: true }))
  if (blur) input.blur()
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

function visiblePopups(document: Document): HTMLElement[] {
  return Array.from(document.querySelectorAll<HTMLElement>('.ant-select-dropdown,.ant-picker-dropdown,.ant-cascader-dropdown')).filter(visible)
}

async function closePopups(document: Document, signal: AbortSignal): Promise<boolean> {
  if (!visiblePopups(document).length) return true
  const safe = document.querySelector<HTMLElement>('.text-title')
  const target = safe && safe.tagName !== 'BUTTON' && !safe.closest('button') ? safe : document.body
  pointer(target)
  if (await until(document.body, () => visiblePopups(document).length === 0, 700, signal)) return true
  const active = document.activeElement
  if (active instanceof HTMLElement) active.blur()
  await pause(document.body, 120, signal)
  if (!visiblePopups(document).length) return true
  document.dispatchEvent(new (ownerWindow(document.body).KeyboardEvent)('keydown', { key: 'Escape', code: 'Escape', bubbles: true }))
  if (await until(document.body, () => visiblePopups(document).length === 0, 500, signal)) return true
  pointer(document.body)
  return until(document.body, () => visiblePopups(document).length === 0, 600, signal)
}

function listboxId(control: HTMLElement): string {
  const input = control.querySelector<HTMLInputElement>('input[aria-controls], input[aria-owns], input[role="combobox"]')
  return clean(input?.getAttribute('aria-controls') || input?.getAttribute('aria-owns'))
}

function visibleDropdownFor(control: HTMLElement): HTMLElement | undefined {
  const document = documentOf(control)
  const popups = Array.from(document.querySelectorAll<HTMLElement>('.ant-select-dropdown')).filter(visible)
  const id = listboxId(control)
  if (id) {
    const exact = popups.find(popup => Array.from(popup.querySelectorAll<HTMLElement>('[id]')).some(node => node.id === id))
    if (exact) return exact
  }
  const own = popups.find(popup => control.contains(popup))
  if (own) return own
  const rect = control.getBoundingClientRect()
  return popups.sort((left, right) => Math.abs(left.getBoundingClientRect().top - rect.bottom) - Math.abs(right.getBoundingClientRect().top - rect.bottom))[0]
}

function optionText(option: HTMLElement): string {
  return clean(option.getAttribute('label') || option.getAttribute('title') || option.querySelector<HTMLElement>('.ant-select-item-option-content')?.textContent || option.textContent)
}

function optionsIn(dropdown: HTMLElement): HTMLElement[] {
  return Array.from(dropdown.querySelectorAll<HTMLElement>('.ant-select-item-option')).filter(visible)
}

function matchesIn(dropdown: HTMLElement, value: string): HTMLElement[] {
  return optionsIn(dropdown).filter(option => same(optionText(option), value))
}

async function activate(element: HTMLElement, done: () => boolean, signal: AbortSignal) {
  element.click()
  if (await until(element, done, 500, signal)) return
  pointer(element)
  if (await until(element, done, 900, signal)) return
  throw new Error('option_not_applied')
}

async function openSelect(control: HTMLElement, signal: AbortSignal): Promise<HTMLElement> {
  const document = documentOf(control)
  const trigger = control.querySelector<HTMLElement>('.ant-select-selector') || control
  trigger.scrollIntoView({ block: 'center', inline: 'nearest' })
  await closePopups(document, signal)
  trigger.click()
  if (!await until(control, () => !!visibleDropdownFor(control), 900, signal)) {
    pointer(trigger)
    if (!await until(control, () => !!visibleDropdownFor(control), 1200, signal)) throw new Error('popup_not_opened')
  }
  return visibleDropdownFor(control)!
}

function valueMatches(unit: Unit, expected: string | string[]): boolean {
  if (unit.spec.kind === 'multi_select') {
    const actual = selectedValues(unit.element)
    const wanted = Array.isArray(expected) ? expected : [String(expected)]
    return wanted.length > 0 && actual.length === wanted.length && wanted.every(value => actual.some(item => same(item, value)))
  }
  if (unit.spec.kind === 'date_range' || unit.spec.kind === 'date_range_ongoing') {
    const actual = controlValue(unit)
    const wanted = Array.isArray(expected) ? expected : [String(expected)]
    return Array.isArray(actual) && same(actual[0], wanted[0]) && same(actual[1], wanted[1] || '')
  }
  if (unit.spec.kind === 'autocomplete') return clean(controlValue(unit)) === clean(Array.isArray(expected) ? expected[0] : expected)
  if (unit.spec.kind === 'textarea') return sameConfirmedLines(controlValue(unit), Array.isArray(expected) ? expected.join('\n') : expected)
  const actual = controlValue(unit)
  return same(Array.isArray(actual) ? actual.join('、') : actual, Array.isArray(expected) ? expected.join('、') : expected)
}

/** 筛选型 AutoComplete 无候选时先提交确认文本，再以稳定回读区分可自定义与纯候选控件。 */
async function commitCustomAutocomplete(unit: Unit, value: string, original: string, signal: AbortSignal, fresh: Live) {
  const input = inputOf(unit.element, unit.spec) as HTMLInputElement | undefined
  if (!input || input.disabled || input.readOnly) throw new Error('page_option_not_found')
  writeInput(input, value, true)
  await pause(unit.element, 240, signal)
  if (!await closePopups(documentOf(unit.element), signal)) {
    const current = inputOf(unit.element, unit.spec)
    if (current && !controlDisabled(current)) writeInput(current, original, true)
    throw new Error('page_popup_blocked')
  }
  await pause(unit.element, 160, signal)
  const first = fresh()
  const firstValue = first ? inputOf(first.element, first.spec)?.value || '' : ''
  await pause(unit.element, 120, signal)
  const second = fresh()
  const secondValue = second ? inputOf(second.element, second.spec)?.value || '' : ''
  if (clean(firstValue) === clean(value) && clean(secondValue) === clean(value)) return
  const current = inputOf(unit.element, unit.spec)
  if (current && !controlDisabled(current)) {
    try { writeInput(current, original, true) } catch { /* best-effort restore */ }
  }
  throw new Error('page_option_not_found')
}

async function chooseSingleSelect(unit: Unit, value: string, signal: AbortSignal, fresh: Live) {
  if (same(controlValue(unit), value)) return
  const control = unit.element
  const autocomplete = unit.spec.kind === 'autocomplete'
  const input = autocomplete ? inputOf(control, unit.spec) as HTMLInputElement | undefined : undefined
  const original = input?.value || ''
  if (autocomplete && (!input || input.disabled || input.readOnly)) throw new Error('page_option_not_found')
  let dropdown: HTMLElement
  try { dropdown = await openSelect(control, signal) }
  catch (error) {
    if (autocomplete && error instanceof Error && error.message === 'popup_not_opened') {
      await commitCustomAutocomplete(unit, value, original, signal, fresh)
      return
    }
    throw error
  }
  let matches = matchesIn(dropdown, value)
  if (!matches.length && autocomplete) {
    writeInput(input!, value, false)
    await pause(control, 320, signal)
    const filtered = visibleDropdownFor(control)
    matches = filtered ? matchesIn(filtered, value) : []
    if (!matches.length) {
      await commitCustomAutocomplete(unit, value, original, signal, fresh)
      return
    }
  }
  if (matches.length > 1) throw new Error('ambiguous_option')
  if (!matches.length) throw new Error('page_option_not_found')
  matches[0].scrollIntoView({ block: 'nearest' })
  await activate(matches[0], () => { const now = fresh(); return !!now && valueMatches(now, value) }, signal)
  if (!await closePopups(documentOf(control), signal)) throw new Error('page_popup_blocked')
}

async function chooseMultiSelect(unit: Unit, values: string[], signal: AbortSignal, fresh: Live) {
  if (!values.length) throw new Error('page_option_not_found')
  const current = selectedValues(unit.element)
  const remaining = values.filter(value => !current.some(item => same(item, value)))
  if (!remaining.length) return
  await openSelect(unit.element, signal)
  for (const value of remaining) {
    const now = fresh() || unit
    let dropdown = visibleDropdownFor(now.element)
    if (!dropdown) dropdown = await openSelect(now.element, signal)
    const matches = matchesIn(dropdown, value)
    if (matches.length > 1) throw new Error('ambiguous_option')
    if (!matches.length) throw new Error('page_option_not_found')
    matches[0].scrollIntoView({ block: 'nearest' })
    await activate(matches[0], () => { const next = fresh(); return !!next && selectedValues(next.element).some(item => same(item, value)) }, signal)
    await pause(now.element, 120, signal)
  }
  if (!await closePopups(documentOf(unit.element), signal)) throw new Error('page_popup_blocked')
}

function visiblePickerPanel(item: HTMLElement): HTMLElement | undefined {
  const interactive = (node: HTMLElement) => visible(node) && !node.className.includes('-leave') &&
    ownerWindow(node).getComputedStyle(node).pointerEvents !== 'none'
  const inside = Array.from(item.querySelectorAll<HTMLElement>('.ant-picker-dropdown')).find(interactive)
  if (inside) return inside
  const picker = item.querySelector<HTMLElement>('.ant-picker')
  if (!picker) return undefined
  const rect = picker.getBoundingClientRect()
  return Array.from(documentOf(item).querySelectorAll<HTMLElement>('.ant-picker-dropdown')).filter(interactive)
    .sort((left, right) => Math.abs(left.getBoundingClientRect().top - rect.bottom) - Math.abs(right.getBoundingClientRect().top - rect.bottom))[0]
}

async function openPicker(item: HTMLElement, index: number, signal: AbortSignal): Promise<HTMLElement> {
  const picker = pickersOf(item)[index]
  if (!picker) throw new Error('unsupported_control')
  const input = picker.querySelector<HTMLInputElement>('input')
  if (!input || controlDisabled(picker) || picker.classList.contains('ant-picker-disabled')) throw new Error('not_editable')
  await closePopups(documentOf(item), signal)
  picker.scrollIntoView({ block: 'center', inline: 'nearest' })
  input.focus()
  pointer(input)
  if (!await until(item, () => !!visiblePickerPanel(item), 1100, signal)) {
    pointer(picker.querySelector<HTMLElement>('.ant-picker-suffix') || picker)
    if (!await until(item, () => !!visiblePickerPanel(item), 1200, signal)) throw new Error('popup_not_opened')
  }
  return visiblePickerPanel(item)!
}

async function chooseMonthForItem(item: HTMLElement, index: number, value: string, signal: AbortSignal) {
  const [year, month] = value.split('-')
  if (!year || !month) throw new Error('date_precision_or_format')
  const picker = pickersOf(item)[index]
  const current = clean(picker?.querySelector<HTMLInputElement>('input')?.value)
  if (current === value) return
  let panel = await openPicker(item, index, signal)
  if (panel.querySelector('.ant-picker-year-btn')) {
    const yearButton = panel.querySelector<HTMLElement>('.ant-picker-year-btn')!
    await activate(yearButton, () => { const next = visiblePickerPanel(item); return !!next && !!next.querySelector('.ant-picker-decade-btn') }, signal)
  }
  const targetDecade = Math.floor(Number(year) / 10) * 10
  for (let step = 0; step < 20; step += 1) {
    panel = visiblePickerPanel(item)!
    const decade = clean(panel.querySelector('.ant-picker-decade-btn')?.textContent).match(/(\d{4})-(\d{4})/)
    if (!decade) throw new Error('date_out_of_range')
    const start = Number(decade[1])
    const end = Number(decade[2])
    if (targetDecade >= start && targetDecade <= end) break
    const nav = panel.querySelector<HTMLElement>(targetDecade < start ? '.ant-picker-header-super-prev-btn' : '.ant-picker-header-super-next-btn')
    if (!nav) throw new Error('date_out_of_range')
    const before = decade[0]
    await activate(nav, () => { const next = visiblePickerPanel(item)?.querySelector('.ant-picker-decade-btn')?.textContent || ''; return clean(next) !== before }, signal)
    if (step === 19) throw new Error('date_out_of_range')
  }
  panel = visiblePickerPanel(item)!
  const yearCell = Array.from(panel.querySelectorAll<HTMLElement>('.ant-picker-cell-in-view')).find(cell => cell.getAttribute('title') === year)
    || Array.from(panel.querySelectorAll<HTMLElement>('.ant-picker-cell')).find(cell => cell.getAttribute('title') === year)
  if (!yearCell) throw new Error('date_out_of_range')
  if (yearCell.classList.contains('ant-picker-cell-disabled')) throw new Error('date_out_of_range')
  await activate(yearCell, () => clean(visiblePickerPanel(item)?.querySelector('.ant-picker-year-btn')?.textContent).replace(/年$/, '') === year, signal)
  panel = visiblePickerPanel(item)!
  const monthValue = `${year}-${String(Number(month)).padStart(2, '0')}`
  const monthCell = Array.from(panel.querySelectorAll<HTMLElement>('.ant-picker-cell')).find(cell => cell.getAttribute('title') === monthValue)
  if (!monthCell || monthCell.classList.contains('ant-picker-cell-disabled')) throw new Error('date_out_of_range')
  await activate(monthCell, () => clean(pickersOf(item)[index]?.querySelector<HTMLInputElement>('input')?.value) === monthValue, signal)
  if (!await closePopups(documentOf(item), signal)) throw new Error('page_popup_blocked')
}

async function chooseDate(unit: Unit, value: string, signal: AbortSignal) {
  await chooseMonthForItem(unit.item, 0, value, signal)
}

async function chooseDateRange(unit: Unit, values: string[], signal: AbortSignal, fresh: Live) {
  if (!values[0]) throw new Error('date_precision_or_format')
  const ongoingWanted = values[1] === '至今'
  let now = unit
  const checkbox = now.item.querySelector<HTMLInputElement>('input[type="checkbox"]')
  if (ongoingWanted) {
    if (!checkbox) throw new Error('page_option_not_found')
    if (!checkbox.checked) {
      if (checkbox.disabled) throw new Error('page_option_not_found')
      const wrapper = checkbox.closest<HTMLElement>('.ant-checkbox-wrapper') || checkbox
      await activate(wrapper, () => !!fresh()?.item.querySelector<HTMLInputElement>('input[type="checkbox"]')?.checked, signal)
    }
  } else if (checkbox?.checked) {
    if (checkbox.disabled) throw new Error('page_option_not_found')
    const wrapper = checkbox.closest<HTMLElement>('.ant-checkbox-wrapper') || checkbox
    await activate(wrapper, () => !fresh()?.item.querySelector<HTMLInputElement>('input[type="checkbox"]')?.checked, signal)
  }
  now = fresh() || now
  await chooseMonthForItem(now.item, 0, values[0], signal)
  if (ongoingWanted) return
  now = fresh() || now
  await chooseMonthForItem(now.item, 1, values[1], signal)
}

async function chooseRadio(unit: Unit, value: string, signal: AbortSignal, fresh: Live) {
  const choices = Array.from(unit.element.querySelectorAll<HTMLElement>('.ant-radio-wrapper')).filter(node => same(node.textContent, value))
  if (choices.length !== 1) throw new Error(choices.length ? 'ambiguous_option' : 'page_option_not_found')
  await activate(choices[0], () => { const now = fresh(); return !!now && same(controlValue(now), value) }, signal)
  await pause(unit.element, 120, signal)
}

async function addRecord(root: ScanRoot, action: FillAction, signal: AbortSignal): Promise<{ status: 'filled' | 'failed'; verified: boolean; reason: string }> {
  const key = action.fieldId.startsWith(`${addPrefix}:`) ? action.fieldId.slice(addPrefix.length + 1) as SectionKey : undefined
  const section = key ? sectionByKey.get(key) : undefined
  if (!section) return { status: 'failed', verified: false, reason: 'record_add_unavailable' }
  const before = recordBlocks(root, section).length
  const control = addButtonFor(root, section)
  if (!control) return { status: 'failed', verified: false, reason: 'record_add_unavailable' }
  control.scrollIntoView({ block: 'center' })
  await activate(control, () => recordBlocks(root, section).length > before, signal)
  writableRecords(root).add(`${section.key}:${before}`)
  return { status: 'filled', verified: true, reason: 'verified' }
}

async function execute(root: ScanRoot, action: FillAction, signal: AbortSignal): Promise<{ status: 'filled' | 'failed' | 'blocked'; verified: boolean; reason: string; mappingTier?: FillAction['mappingTier'] }> {
  if (signal.aborted) return { status: 'failed', verified: false, reason: 'operation_cancelled' }
  if (action.type === 'add_record') {
    try { return await addRecord(root, action, signal) }
    catch (error) { return { status: 'failed', verified: false, reason: error instanceof Error ? error.message : 'record_count_unchanged' } }
  }
  const unit = resolved(root, action.fieldId)
  if (!unit) return { status: 'failed', verified: false, reason: 'binding_not_found' }
  const document = documentOf(unit.element)
  const recordKey = `${unit.section.key}:${unit.recordIndex}`
  if (unit.section.repeatable && unit.recordOccupied && !writableRecords(root).has(recordKey)) return { status: 'failed', verified: false, reason: 'existing_record_preserved' }
  if (unit.spec.key === 'allowAdjustment') return { status: 'failed', verified: false, reason: 'user_application_answer_required' }
  if (unit.spec.kind === 'file') return { status: 'failed', verified: false, reason: 'file_metadata_local_only' }
  if (isOccupied(unit) && !unit.siteDefault) return { status: 'failed', verified: false, reason: 'existing_value_preserved' }
  if (!editableFor(unit)) return { status: 'failed', verified: false, reason: 'not_editable' }
  const fresh: Live = () => resolved(root, action.fieldId)
  const values = Array.isArray(action.value) ? action.value.map(String) : [String(action.value)]
  let originalText: string | undefined
  try {
    await closePopups(document, signal)
    await pause(unit.element, 50, signal)
    unit.element.scrollIntoView({ block: 'center', inline: 'nearest' })
    if (action.type === 'set_text' && (unit.spec.kind === 'text' || unit.spec.kind === 'textarea' || unit.spec.kind === 'number')) {
      const input = inputOf(unit.element, unit.spec)
      if (!input) throw new Error('unsupported_control')
      if (input.maxLength > 0 && values[0].length > input.maxLength) throw new Error('value_too_long')
      if (unit.spec.kind !== 'textarea' && /[\r\n]/.test(values[0])) throw new Error('unsupported_control')
      originalText = input.value
      writeInput(input, values[0], true)
    } else if (action.type === 'select_option' && unit.spec.kind === 'multi_select') {
      await chooseMultiSelect(unit, values, signal, fresh)
    } else if (action.type === 'select_option' && (unit.spec.kind === 'select' || unit.spec.kind === 'autocomplete')) {
      if (values.length !== 1) throw new Error('unsupported_action')
      await chooseSingleSelect(unit, values[0], signal, fresh)
    } else if (action.type === 'set_date' && unit.spec.kind === 'date') {
      await chooseDate(unit, values[0], signal)
    } else if (action.type === 'set_date_range' && (unit.spec.kind === 'date_range' || unit.spec.kind === 'date_range_ongoing')) {
      if (values.length < 2) throw new Error('date_range_incomplete')
      await chooseDateRange(unit, values, signal, fresh)
    } else if (action.type === 'choose_radio' && unit.spec.kind === 'radio') {
      await chooseRadio(unit, values[0], signal, fresh)
    } else {
      throw new Error('unsupported_action')
    }
    await pause(unit.element, 80, signal)
    if (!verify(root, action)) {
      if (originalText !== undefined) {
        const input = inputOf(unit.element, unit.spec)
        if (input && !controlDisabled(input)) writeInput(input, originalText, true)
      }
      await closePopups(document, signal)
      return { status: 'failed', verified: false, reason: 'readback_mismatch' }
    }
    if (unit.section.repeatable) writableRecords(root).add(recordKey)
    return { status: 'filled', verified: true, reason: 'verified', ...(action.mappingTier ? { mappingTier: action.mappingTier } : {}) }
  } catch (error) {
    if (originalText !== undefined) {
      const input = inputOf(unit.element, unit.spec)
      if (input && !controlDisabled(input)) {
        try { writeInput(input, originalText, true) } catch { /* best-effort restore */ }
      }
    }
    await closePopups(document, signal).catch(() => false)
    return { status: 'failed', verified: false, reason: error instanceof Error ? error.message : 'write_failed' }
  }
}

function verify(root: ScanRoot, action: FillAction): boolean {
  if (action.type === 'add_record') {
    const key = action.fieldId.startsWith(`${addPrefix}:`) ? action.fieldId.slice(addPrefix.length + 1) as SectionKey : undefined
    const section = key ? sectionByKey.get(key) : undefined
    return !!section && recordBlocks(root, section).length >= (action.recordIndex || 0) + 1
  }
  const unit = resolved(root, action.fieldId)
  if (!unit) return false
  return valueMatches(unit, action.value)
}

/** 小红书校招投递页专用适配器；只写简历字段，不触发保存、提交、上传、删除或条款勾选。 */
export const xiaohongshuSiteAdapter: SiteAdapter = {
  platform: 'xiaohongshu',
  parser,
  detect: root => {
    const document = documentOf(root)
    if (!isTargetUrl(document.URL)) return false
    if (!formOf(root)) return false
    return ['application', 'basic', 'education'].every(key => !!sectionFor(root, sectionByKey.get(key as SectionKey)!))
  },
  capture,
  plan,
  execute,
  verify,
}
