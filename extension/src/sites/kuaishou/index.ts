/** 快手校招在线简历：按 Ant Design 4 表单与 Form.List 采集、计划、写入并逐字段回读。 */
import type { FieldSnapshot, FillAction, FillPlan, PageOption, PageSnapshot, Profile, RepeatableKey } from '@recruitment/contracts'
import { matchRankingBucket, normalizeOptionText, projectCalendarDate, resolveProfileFact, sameConfirmedLines, sameRankingBucket } from '@recruitment/profile'
import { nativeWrite, ownerWindow, visible, type ScanRoot } from '../../dom'
import { captureEdits, userEdited, type SiteAdapter } from '../site-adapter'

const parser = 'kuaishou-antd-v1'
const occupied = 'kuaishou:existing_value'
const occupiedRecord = 'kuaishou:existing_record'
const addPrefix = 'kuaishou:add'
/** Inputs this run committed; a later verify must not fail them because another panel is open. */
const committedDates = new WeakSet<HTMLInputElement>()

type ControlKind = 'text' | 'textarea' | 'select' | 'multiselect' | 'school' | 'radio' | 'date' | 'date_range'
type AliasKey = 'educationLevel' | 'gender' | 'idType' | 'nationality' | 'score' | 'author' | 'language' | 'ability'
type ItemSpec = {
  key: string
  label: string
  kind: ControlKind
  path?: string
  /** A range control needs the closing fact as well. */
  endPath?: string
  alias?: AliasKey
  transform?: 'phone' | 'scoreBucket'
  /** Controls outside `candidateBase` carry their own form item id. */
  domId?: string
  sensitive?: boolean
  maxLength?: number
}
type SectionSpec = {
  key: string
  title: string
  /** `Form.List` name; the basic block has no list. */
  listName?: string
  canonicalGroup?: RepeatableKey
  /** Both award sections read one profile array, split by award type. */
  awardType?: 'competition' | 'honor'
  items: ItemSpec[]
}
type Unit = {
  field: FieldSnapshot
  spec: ItemSpec
  section: SectionSpec
  item: HTMLElement
  element: HTMLElement
  trigger?: HTMLElement
  recordIndex: number
}

const sections: SectionSpec[] = [
  {
    key: 'delivery', title: '意向选择', items: [
      { key: 'workLocationCodes', label: '意向地点', kind: 'multiselect', path: 'basic.targetLocations', domId: 'workLocationCodes' },
    ],
  },
  {
    key: 'basic', title: '基本信息', items: [
      { key: 'name', label: '姓名', kind: 'text', path: 'basic.fullName', sensitive: true, maxLength: 25 },
      { key: 'phoneInternationalCode', label: '区号', kind: 'select', path: 'derived.phoneCountryCode' },
      { key: 'phone', label: '手机', kind: 'text', path: 'basic.phone', transform: 'phone', sensitive: true, maxLength: 20 },
      { key: 'email', label: '邮箱', kind: 'text', path: 'basic.email', sensitive: true, maxLength: 50 },
      { key: 'stateCode', label: '国家地区', kind: 'select', path: 'basic.nationality', alias: 'nationality' },
      { key: 'identityTypeCode', label: '证件类型', kind: 'select', path: 'basic.idType', alias: 'idType', sensitive: true },
      { key: 'identityNumber', label: '证件号码', kind: 'text', path: 'basic.idNumber', sensitive: true, maxLength: 50 },
      { key: 'genderCode', label: '性别', kind: 'radio', path: 'basic.gender', alias: 'gender', sensitive: true },
      { key: 'birthdate', label: '出生日期', kind: 'date', path: 'basic.birthDate', sensitive: true },
      { key: 'presentAddress', label: '现居地', kind: 'text', path: 'basic.currentLocation.city', maxLength: 25 },
      { key: 'educationBackgroundCode', label: '最高学历', kind: 'select', path: 'derived.highestLevel', alias: 'educationLevel' },
      { key: 'school', label: '最高学历学校', kind: 'school', path: 'derived.highestSchool' },
      { key: 'educationProfessionCode', label: '最高学历专业', kind: 'select', path: 'derived.highestMajor' },
      { key: 'graduateDate', label: '最高学历毕业日期', kind: 'date', path: 'derived.highestGraduation' },
      { key: 'emergencyContactName', label: '紧急联系人', kind: 'text', path: 'basic.emergencyContact', sensitive: true, maxLength: 25 },
      { key: 'emergencyContactPhone', label: '紧急联系人电话', kind: 'text', path: 'basic.emergencyPhone', sensitive: true, maxLength: 25 },
      { key: 'recruitSourceCode', label: '招聘信息来源', kind: 'select' },
      { key: 'recruitSourceDetail', label: '具体招聘信息来源', kind: 'text' },
    ],
  },
  {
    key: 'educations', title: '教育经历', listName: 'educations', canonicalGroup: 'education', items: [
      { key: 'educationBackgroundCode', label: '学历', kind: 'select', path: 'education[].level', alias: 'educationLevel' },
      { key: 'date', label: '起止时间', kind: 'date_range', path: 'education[].start', endPath: 'education[].end' },
      { key: 'school', label: '学校', kind: 'school', path: 'education[].school' },
      { key: 'faculty', label: '学院', kind: 'text', path: 'education[].college', maxLength: 25 },
      { key: 'professionCode', label: '专业', kind: 'select', path: 'education[].major' },
      { key: 'scoreCode', label: '成绩排名', kind: 'select', path: 'education[].majorRanking', transform: 'scoreBucket' },
      { key: 'laboratory', label: '实验室', kind: 'text', path: 'education[].laboratory' },
      { key: 'tutorName', label: '导师姓名', kind: 'text', path: 'education[].tutorName', maxLength: 25 },
    ],
  },
  {
    key: 'interShips', title: '实习经历', listName: 'interShips', canonicalGroup: 'internships', items: [
      { key: 'date', label: '起止时间', kind: 'date_range', path: 'internships[].start', endPath: 'internships[].end' },
      { key: 'companyName', label: '公司名称', kind: 'text', path: 'internships[].organization', maxLength: 25 },
      { key: 'positionName', label: '职位名称', kind: 'text', path: 'internships[].role', maxLength: 25 },
      { key: 'responsibilityDescription', label: '职责描述', kind: 'textarea', path: 'internships[].description', maxLength: 3000 },
      { key: 'workAchievement', label: '工作业绩', kind: 'textarea' },
    ],
  },
  {
    key: 'projects', title: '项目经历', listName: 'projects', canonicalGroup: 'projects', items: [
      { key: 'date', label: '起止时间', kind: 'date_range', path: 'projects[].start', endPath: 'projects[].end' },
      { key: 'projectName', label: '项目名称', kind: 'text', path: 'projects[].name', maxLength: 25 },
      { key: 'projectDuty', label: '职务', kind: 'text', path: 'projects[].role', maxLength: 25 },
      { key: 'projectResponsibility', label: '项目职责', kind: 'textarea', path: 'projects[].responsibilities', maxLength: 3000 },
      { key: 'projectDescription', label: '项目描述', kind: 'textarea', path: 'projects[].description', maxLength: 3000 },
    ],
  },
  {
    key: 'papers', title: '论文', listName: 'papers', canonicalGroup: 'papers', items: [
      { key: 'paperName', label: '论文名称', kind: 'text', path: 'papers[].title', maxLength: 255 },
      { key: 'publishChannel', label: '发布渠道', kind: 'text', path: 'papers[].venue', maxLength: 255 },
      { key: 'authorCode', label: '作者顺序', kind: 'select', path: 'papers[].authorOrder', alias: 'author' },
      { key: 'paperLink', label: '论文链接', kind: 'text' },
    ],
  },
  {
    key: 'languages', title: '语言能力', listName: 'languages', canonicalGroup: 'languages', items: [
      { key: 'languageCode', label: '语种', kind: 'select', path: 'languages[].name', alias: 'language' },
      { key: 'listenSpeakAbilityCode', label: '听说能力', kind: 'select', path: 'languages[].listeningSpeaking', alias: 'ability' },
      { key: 'readWriteAbilityCode', label: '读写能力', kind: 'select', path: 'languages[].readingWriting', alias: 'ability' },
    ],
  },
  {
    key: 'itSkills', title: 'IT技能', listName: 'itSkills', items: [
      { key: 'itSkillCode', label: '技能类别', kind: 'select' },
      { key: 'familiarDegreeCode', label: '掌握程度', kind: 'select' },
    ],
  },
  {
    key: 'certs', title: '技能证书', listName: 'certs', canonicalGroup: 'certificates', items: [
      { key: 'certificate', label: '技能证书', kind: 'text', path: 'certificates[].name', maxLength: 25 },
    ],
  },
  {
    key: 'competitions', title: '竞赛获奖', listName: 'competitions', canonicalGroup: 'awards', awardType: 'competition', items: [
      { key: 'competitionName', label: '竞赛名称', kind: 'text', path: 'awards[].name', maxLength: 25 },
      { key: 'competitionLevel', label: '竞赛获奖等级', kind: 'text', path: 'awards[].level', maxLength: 25 },
      { key: 'competitionDate', label: '竞赛获奖时间', kind: 'date', path: 'awards[].date' },
    ],
  },
  {
    key: 'awards', title: '其他荣誉', listName: 'awards', canonicalGroup: 'awards', awardType: 'honor', items: [
      { key: 'awardsName', label: '荣誉名称', kind: 'text', path: 'awards[].name', maxLength: 25 },
    ],
  },
  {
    key: 'works', title: '作品信息', listName: 'works', canonicalGroup: 'portfolio', items: [
      { key: 'worksName', label: '作品名称', kind: 'text', path: 'portfolio[].name', maxLength: 25 },
      { key: 'worksLink', label: '作品链接', kind: 'text', path: 'portfolio[].url', maxLength: 255 },
    ],
  },
]

const sectionByKey = new Map(sections.map(section => [section.key, section]))

/** Short enumerations converge through explicit aliases; nothing here guesses a value. */
const aliasTables: Record<AliasKey, Record<string, string>> = {
  educationLevel: { 高中: '高中', 中专: '高中', 大专: '大专', 专科: '大专', 本科: '本科', 大学本科: '本科', 硕士: '硕士研究生', 硕士研究生: '硕士研究生', MBA: 'MBA/EMBA', EMBA: 'MBA/EMBA', 'MBA/EMBA': 'MBA/EMBA', 博士: '博士研究生', 博士研究生: '博士研究生' },
  gender: { 男: '男', 男性: '男', male: '男', M: '男', 女: '女', 女性: '女', female: '女', F: '女' },
  idType: { 身份证: '身份证', 居民身份证: '身份证', 中国居民身份证: '身份证', 护照: '护照', 香港身份证: '香港身份证', 台湾身份证: '台湾身份证', 台湾居民来往大陆通行证: '台湾居民来往大陆通行证', 港澳居民来往内地通行证: '港澳居民来往内地通行证' },
  nationality: { 中国: '中国', 中国大陆: '中国', 中华人民共和国: '中国', CHN: '中国' },
  score: { '前5%': '前5%', '前10%': '前10%', '前20%': '前20%', '前30%': '前30%', '前40%': '前40%', '前50%': '前50%', 其他: '其他' },
  author: { 一作: '一作', 第一作者: '一作', '一作/共一': '一作', 二作: '二作', 第二作者: '二作', 三作: '三作', 第三作者: '三作' },
  language: { 英语: '英语', english: '英语', 法语: '法语', 西班牙语: '西班牙语', 俄语: '俄语', 德语: '德语', 葡萄牙语: '葡萄牙语', 日语: '日语', 印尼语: '印尼语', 土耳其语: '土耳其语', 阿拉伯语: '阿拉伯语', 泰语: '泰语' },
  ability: { 一般: '一般', 良好: '良好', 熟悉: '熟悉', 精通: '精通' },
}

function clean(value: string | null | undefined): string {
  return String(value ?? '').replace(/\s+/g, ' ').trim()
}

function documentOf(root: ScanRoot): Document {
  return root.nodeType === 9 ? root as Document : root.ownerDocument!
}

function scopeOf(root: ScanRoot): Document | HTMLElement {
  return root.nodeType === 9 ? root as Document : root as HTMLElement
}

function isKuaishouUrl(value: string): boolean {
  try {
    const url = new URL(value)
    return url.hostname === 'campus.kuaishou.cn'
      && /^\/recruit\/campus\/e\/?$/.test(url.pathname)
      && /^#\/campus\/(job-info\/[^/]+\/apply|edit-resume)(?:[/?]|$)/.test(url.hash)
  } catch { return false }
}

/** Every visible block carries its own title, so duplicate section ids never decide ownership. */
function moduleFor(root: ScanRoot, section: SectionSpec): HTMLElement | undefined {
  return Array.from(scopeOf(root).querySelectorAll<HTMLElement>('.edit-resume-form-item'))
    .filter(visible)
    .find(node => clean(node.querySelector('.edit-resume-form-item-title')?.textContent) === section.title)
}

function recordNodes(module: HTMLElement, section: SectionSpec): HTMLElement[] {
  if (!section.listName) return []
  const selector = section.key === 'educations'
    ? '.eduction-container'
    : '.edit-resume-content > .edit-resume-form-item-container'
  return Array.from(module.querySelectorAll<HTMLElement>(selector)).filter(visible)
}

function itemFor(scope: HTMLElement, label: string): HTMLElement | undefined {
  return Array.from(scope.querySelectorAll<HTMLElement>('.ant-form-item'))
    .find(item => clean(item.querySelector('.ant-form-item-label')?.textContent) === label)
}

function domIdFor(section: SectionSpec, recordIndex: number, spec: ItemSpec): string {
  if (spec.domId) return spec.domId
  return section.listName ? `${section.listName}_${recordIndex}_${spec.key}` : `candidateBase_${spec.key}`
}

function controlFor(scope: HTMLElement, section: SectionSpec, recordIndex: number, spec: ItemSpec): { element?: HTMLElement; trigger?: HTMLElement; item?: HTMLElement } {
  const byId = scope.querySelector<HTMLElement>(`[id="${domIdFor(section, recordIndex, spec)}"]`)
  if (byId) {
    const select = byId.closest<HTMLElement>('.ant-select')
    if (select) return { element: select, trigger: select, item: byId.closest<HTMLElement>('.ant-form-item') || undefined }
    const picker = byId.closest<HTMLElement>('.ant-picker')
    if (picker) return { element: byId, trigger: picker, item: byId.closest<HTMLElement>('.ant-form-item') || undefined }
    const group = byId.matches('.ant-radio-group') ? byId : byId.closest<HTMLElement>('.ant-radio-group')
    if (group) return { element: group, trigger: group, item: group.closest<HTMLElement>('.ant-form-item') || undefined }
    return { element: byId, trigger: byId, item: byId.closest<HTMLElement>('.ant-form-item') || undefined }
  }
  // The school control drops the id antd injects, so its form item is the only anchor.
  const item = itemFor(scope, spec.label)
  if (!item) return {}
  const select = item.querySelector<HTMLElement>('.ant-select')
  if (select) return { element: select, trigger: select, item }
  const input = item.querySelector<HTMLElement>('input.ant-input,textarea.ant-input')
  return input ? { element: input, trigger: input, item } : {}
}

function selectionText(select: HTMLElement): string {
  return Array.from(select.querySelectorAll('.ant-select-selection-item'))
    .map(node => clean(node.getAttribute('label') || node.getAttribute('title') || node.textContent))
    .filter(Boolean)
    .join(' / ')
}

function currentValue(element: HTMLElement, spec: ItemSpec): string {
  if (spec.kind === 'radio') {
    const checked = element.querySelector<HTMLElement>('.ant-radio-wrapper-checked')
    return checked ? radioOptionText(checked) : ''
  }
  if (spec.kind === 'select' || spec.kind === 'multiselect' || (spec.kind === 'school' && element.matches('.ant-select'))) return selectionText(element)
  if (spec.kind === 'date_range') {
    const parts = Array.from(element.closest('.ant-picker')?.querySelectorAll<HTMLInputElement>('.ant-picker-input input') || [])
      .map(input => input.value.trim())
    return parts.some(Boolean) ? parts.join(' ~ ') : ''
  }
  if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) return element.value.trim()
  return ''
}

function radioOptionText(node: HTMLElement): string {
  const label = node.querySelector<HTMLElement>(':scope > .ant-radio + span, :scope > span:last-child') || node
  return clean(node.getAttribute('label') || node.getAttribute('title') || label.getAttribute('label') || label.getAttribute('title') || label.textContent)
}

function radioOptions(element: HTMLElement): PageOption[] {
  return Array.from(element.querySelectorAll<HTMLElement>('.ant-radio-wrapper'))
    .map(radioOptionText)
    .filter(Boolean)
    .map(label => ({ id: label, label, value: label }))
}

function evidence(label: string, signals: string[], options: PageOption[]): NonNullable<FieldSnapshot['evidence']> {
  return {
    labelSource: 'adapter',
    labelCandidates: [{ source: 'adapter', text: label }],
    controlSignals: [...signals, `kuaishou:options:${options.length}`],
    confidence: 1,
  }
}

function atField(unit: { element: HTMLElement; item?: HTMLElement }): boolean {
  if (unit.element.matches('input,textarea') && (unit.element as HTMLInputElement).disabled) return true
  if (unit.element.getAttribute('aria-disabled') === 'true') return true
  if (unit.element.querySelector('input[disabled],textarea[disabled]')) return true
  return !!unit.item?.classList.contains('ant-form-item-disabled')
}

function scan(root: ScanRoot): { units: Unit[]; fields: FieldSnapshot[]; groups: PageSnapshot['repeatableGroups']; sections: PageSnapshot['sections'] } {
  const units: Unit[] = []
  const fields: FieldSnapshot[] = []
  const groups: PageSnapshot['repeatableGroups'] = []
  const outputSections: PageSnapshot['sections'] = []
  for (const section of sections) {
    const module = moduleFor(root, section)
    if (!module) continue
    outputSections.push({ sectionId: section.key, label: section.title, canonicalGroup: section.canonicalGroup || null })
    const records = section.listName ? recordNodes(module, section) : [module]
    if (section.listName && section.canonicalGroup) {
      groups.push({
        groupId: `kuaishou:${section.key}`,
        sectionId: section.key,
        label: section.title,
        canonicalGroup: section.canonicalGroup,
        recordCount: records.length,
        addButtonId: addButtonFor(module, section) ? `${addPrefix}:${section.key}` : null,
      })
    }
    for (const [recordIndex, record] of records.entries()) {
      const candidates = section.items.flatMap(spec => {
        const control = controlFor(record, section, recordIndex, spec)
        if (!control.element) return []
        return [{ spec, element: control.element, trigger: control.trigger, item: control.item || record }]
      })
      const anyOccupied = !!section.listName && candidates.some(candidate => !!currentValue(candidate.element, candidate.spec))
      for (const candidate of candidates) {
        const { spec, element, trigger, item } = candidate
        const value = currentValue(element, spec)
        const options = spec.kind === 'radio' ? radioOptions(element) : []
        const signals = [occupiedRecord, occupied].filter((_, index) => index === 0 ? anyOccupied : !!value)
        const field: FieldSnapshot = {
          fieldId: `kuaishou:${section.key}:${recordIndex}:${spec.key}`,
          sectionId: section.key,
          recordIndex,
          label: spec.label,
          controlType: spec.kind === 'school' ? 'search_select' : spec.kind === 'textarea' ? 'textarea' : spec.kind === 'multiselect' ? 'select' : spec.kind,
          placeholder: element.getAttribute?.('placeholder') || '',
          name: spec.key,
          ariaLabel: element.getAttribute?.('aria-label') || '',
          required: !!item.querySelector?.('.ant-form-item-required') || !!element.closest?.('.ant-form-item-required'),
          currentValue: '',
          occupied: false,
          options,
          editable: !atField({ element, item }) && !(['text', 'textarea', 'school'].includes(spec.kind) && element.matches('input[readonly],textarea[readonly],input[type=file]')),
          framePath: [],
          sensitive: !!spec.sensitive,
          adapterId: 'ant',
          evidence: evidence(spec.label, signals, options),
        }
        units.push({ field, spec, section, item, element, trigger, recordIndex })
        fields.push(field)
      }
    }
    if (section.listName && section.canonicalGroup) {
      const add = addButtonFor(module, section)
      if (add) {
        const label = clean(add.textContent) || '添加'
        fields.push({
          fieldId: `${addPrefix}:${section.key}`, sectionId: section.key, recordIndex: records.length, label, name: section.canonicalGroup,
          controlType: 'text', placeholder: '', ariaLabel: '', required: false, currentValue: '', occupied: false, options: [], editable: true,
          framePath: [], sensitive: false, semanticRole: 'add_record', adapterId: 'ant', evidence: evidence(label, ['kuaishou:add_record'], []),
        })
      }
    }
  }
  return { units, fields, groups, sections: outputSections }
}

/** The add control only exists on the last record, or alone when the group is empty. */
function addButtonFor(module: HTMLElement, section: SectionSpec): HTMLElement | undefined {
  const scope = section.listName ? (recordNodes(module, section).at(-1) || module) : module
  return Array.from(scope.querySelectorAll<HTMLElement>('.action-button button'))
    .filter(visible)
    .find(button => clean(button.textContent) === '添加')
}

function capture(root: ScanRoot, signal?: AbortSignal): PageSnapshot {
  const result = scan(root)
  if (signal) captureEdits(root, signal, result.units, unit => unit.trigger || unit.element)
  const document = documentOf(root)
  return {
    snapshotVersion: 1,
    capturedAt: new Date().toISOString(),
    page: { platform: 'kuaishou', url: document.URL, hostname: new URL(document.URL).hostname, title: document.title },
    sections: result.sections,
    fields: result.fields,
    repeatableGroups: result.groups,
    iframes: [],
  }
}

function factText(profile: Profile, path: string | undefined, recordIndex: number): { text: string; source: FillAction['source'] } | undefined {
  if (!path) return undefined
  const fact = resolveProfileFact(profile, path, recordIndex)
  if (!fact || (typeof fact.value !== 'string' && typeof fact.value !== 'number')) return undefined
  const text = String(fact.value).trim()
  return text ? { text, source: fact.source } : undefined
}

function aliasTarget(key: AliasKey | undefined, value: string): string | undefined {
  if (!key) return value
  return aliasTables[key][value.trim()] || aliasTables[key][value.trim().toLowerCase()]
}

function phoneDigits(value: string): string | undefined {
  const digits = value.replace(/^\+?86[\s-]*/, '').replace(/\D/g, '')
  return /^1[3-9]\d{9}$/.test(digits) ? digits : undefined
}

/** Awards are split by type so one profile array never feeds two page sections. */
function awardIndexes(profile: Profile, type: 'competition' | 'honor'): number[] {
  return profile.awards.flatMap((row, index) => {
    const value = row.type.trim()
    const competition = /竞赛|比赛|contest|competition/i.test(value)
    const honor = /荣誉|奖励|award|honor/i.test(value) && !competition
    return (type === 'competition' ? competition : honor) ? [index] : []
  })
}

function targetCountFor(profile: Profile, section: SectionSpec): number {
  if (!section.canonicalGroup) return 0
  if (section.awardType) return awardIndexes(profile, section.awardType).length
  return profile[section.canonicalGroup].length
}

function plan(snapshot: PageSnapshot, profile: Profile): FillPlan {
  const actions: FillPlan['actions'] = []
  const manualFields: FillPlan['manualFields'] = []
  const manual = (field: FieldSnapshot, reason: string) => manualFields.push({ fieldId: field.fieldId, reason })
  const push = (field: FieldSnapshot, type: FillAction['type'], value: FillAction['value'], source: FillAction['source'], extra: Partial<FillAction> = {}) => {
    actions.push({ actionId: `${type}:${field.fieldId}`, fieldId: field.fieldId, type, value, source, confidence: 1, ...extra })
  }
  for (const field of snapshot.fields) {
    if (field.semanticRole) continue
    const section = sectionByKey.get(field.sectionId)
    const spec = section?.items.find(item => item.key === field.name)
    if (!section || !spec) continue
    if (!field.editable) { manual(field, 'not_editable'); continue }
    if (!spec.path) { manual(field, 'no_profile_source'); continue }
    if (section.listName && field.recordIndex >= targetCountFor(profile, section)) { manual(field, 'extra_records_manual'); continue }
    const recordIndex = section.awardType ? awardIndexes(profile, section.awardType)[field.recordIndex] : field.recordIndex
    if (section.awardType && recordIndex === undefined) continue
    if (spec.kind === 'date_range') {
      const start = factText(profile, spec.path, recordIndex)
      if (!start) { manual(field, 'missing_confirmed_fact'); continue }
      const startDate = projectCalendarDate(start.text, 'date')
      if (!startDate) { manual(field, 'date_precision_insufficient'); continue }
      const endText = factText(profile, spec.endPath, recordIndex)?.text || ''
      const ongoing = /^(?:至今|现在|present|now)$/i.test(endText)
      const endDate = ongoing ? '' : (endText ? projectCalendarDate(endText, 'date') : '')
      if (!ongoing && endText && !endDate) { manual(field, 'date_precision_insufficient'); continue }
      push(field, 'set_date_range', [startDate, endDate || ''], start.source, { recordIndex: field.recordIndex })
      continue
    }
    const fact = factText(profile, spec.path, recordIndex)
    if (!fact) { manual(field, 'missing_confirmed_fact'); continue }
    if (spec.kind === 'date') {
      const date = projectCalendarDate(fact.text, 'date')
      if (!date) { manual(field, 'date_precision_insufficient'); continue }
      push(field, 'set_date', date, fact.source, { expected: { text: date }, recordIndex: field.recordIndex })
      continue
    }
    if (spec.kind === 'multiselect') {
      const wanted = [...new Set(fact.text.split(/[、,，;；/]+/).map(part => part.trim()).filter(Boolean))]
      if (!wanted.length) { manual(field, 'missing_confirmed_fact'); continue }
      push(field, 'select_option', wanted, fact.source, { recordIndex: field.recordIndex })
      continue
    }
    if (spec.kind === 'select' || spec.kind === 'school' || spec.kind === 'radio') {
      if (spec.transform === 'scoreBucket') {
        const raw = fact.text.trim()
        const bucket = field.options.length ? matchRankingBucket(raw, field.options.map(option => option.label)) : undefined
        if (bucket) {
          push(field, 'select_option', bucket.value, fact.source, { expected: { text: bucket.value }, recordIndex: field.recordIndex, mappingTier: bucket.tier })
        } else {
          push(field, 'select_option', raw, fact.source, { expected: { text: raw }, recordIndex: field.recordIndex })
        }
        continue
      }
      const target = aliasTarget(spec.alias, fact.text)
      if (!target) { manual(field, 'page_option_not_found'); continue }
      if (spec.kind === 'radio') {
        const option = field.options.find(item => normalizeOptionText(item.label) === normalizeOptionText(target))
        if (!option) { manual(field, 'page_option_not_found'); continue }
        push(field, 'choose_radio', option.label, fact.source, { expected: { text: option.label }, recordIndex: field.recordIndex })
        continue
      }
      push(field, 'select_option', target, fact.source, { expected: { text: target }, recordIndex: field.recordIndex })
      continue
    }
    const text = spec.transform === 'phone' ? phoneDigits(fact.text) : fact.text
    if (!text) { manual(field, 'unsupported_control'); continue }
    if (spec.maxLength && text.length > spec.maxLength) { manual(field, 'value_too_long'); continue }
    if (spec.kind === 'text' && /[\r\n]/.test(text)) { manual(field, 'unsupported_control'); continue }
    push(field, 'set_text', text, fact.source, { recordIndex: field.recordIndex })
  }
  for (const field of snapshot.fields) {
    if (field.semanticRole !== 'add_record') continue
    const group = snapshot.repeatableGroups.find(item => item.addButtonId === field.fieldId)
    const section = sectionByKey.get(field.sectionId)
    if (!group || !section) continue
    const wanted = targetCountFor(profile, section)
    if (wanted <= group.recordCount) continue
    actions.push({
      actionId: `add:${group.groupId}:${group.recordCount}`, fieldId: field.fieldId, type: 'add_record', value: '',
      source: { type: 'rule' }, confidence: 1, groupId: group.groupId, recordIndex: group.recordCount, waitFor: 'record_count',
    })
  }
  const recordTasks = snapshot.repeatableGroups.map(group => ({
    groupId: group.groupId,
    canonicalGroup: group.canonicalGroup,
    targetCount: targetCountFor(profile, sectionByKey.get(group.sectionId)!),
  }))
  return { status: 'values_ready', modelMode: 'rules', actions, manualFields, recordTasks }
}

function resolved(root: ScanRoot, fieldId: string): Unit | undefined {
  return scan(root).units.find(unit => unit.field.fieldId === fieldId)
}

function pointer(element: HTMLElement) {
  const view = ownerWindow(element)
  element.dispatchEvent(new view.MouseEvent('mousedown', { bubbles: true, cancelable: true, view, button: 0 }))
  element.dispatchEvent(new view.MouseEvent('mouseup', { bubbles: true, cancelable: true, view, button: 0 }))
  element.dispatchEvent(new view.MouseEvent('click', { bubbles: true, cancelable: true, view, button: 0 }))
}

function closePopups(document: Document) {
  const view = ownerWindow(document.body)
  for (const type of ['mousedown', 'mouseup', 'click']) {
    document.body.dispatchEvent(new view.MouseEvent(type, { bubbles: true, cancelable: true, view, button: 0 }))
  }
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

/** The search input only filters; blurring it would close the menu before a choice exists. */
function typeInto(input: HTMLInputElement, value: string) {
  const view = ownerWindow(input)
  const setter = Object.getOwnPropertyDescriptor(view.HTMLInputElement.prototype, 'value')?.set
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

function dropdownFor(trigger: HTMLElement): HTMLElement | undefined {
  const document = documentOf(trigger)
  const rect = trigger.getBoundingClientRect()
  return Array.from(document.querySelectorAll<HTMLElement>('.ant-select-dropdown'))
    .filter(node => visible(node) && !node.className.includes('-leave') && ownerWindow(node).getComputedStyle(node).pointerEvents !== 'none')
    .sort((left, right) => Math.abs(left.getBoundingClientRect().top - rect.bottom) - Math.abs(right.getBoundingClientRect().top - rect.bottom))[0]
}

function optionNodes(dropdown: HTMLElement): HTMLElement[] {
  return Array.from(dropdown.querySelectorAll<HTMLElement>('.ant-select-item-option')).filter(visible)
}

function optionText(node: HTMLElement): string {
  return clean(node.getAttribute('label') || node.getAttribute('title') || node.querySelector('.ant-select-item-option-content')?.textContent || node.textContent)
}

async function chooseSelect(select: HTMLElement, value: string, signal: AbortSignal): Promise<{ label: string; mappingTier?: FillAction['mappingTier'] }> {
  const search = select.querySelector<HTMLInputElement>('.ant-select-selection-search-input')
  const originalSearch = search?.value || ''
  pointer(search || select.querySelector<HTMLElement>('.ant-select-selector') || select)
  if (!await until(select, () => !!dropdownFor(select), 1600, signal)) throw new Error('popup_not_opened')
  const wanted = normalizeOptionText(value)
  const matchesNow = (target = wanted) => {
    const dropdown = dropdownFor(select)
    return dropdown ? optionNodes(dropdown).filter(node => normalizeOptionText(optionText(node)) === target) : []
  }
  // A small dictionary renders every option, and a select without label filtering matches nothing once typed.
  await until(select, () => !!dropdownFor(select) && optionNodes(dropdownFor(select)!).length > 0, 900, signal)
  let matches = matchesNow()
  if (matches.length !== 1 && search) {
    typeInto(search, value)
    await pause(select, 260, signal)
    matches = matchesNow()
  }
  let mappingTier: FillAction['mappingTier'] | undefined
  if (matches.length !== 1) {
    if (search && !search.readOnly) typeInto(search, '')
    await pause(select, 120, signal)
    const dropdown = dropdownFor(select)
    const labels = dropdown ? optionNodes(dropdown).map(optionText) : []
    const bucket = matchRankingBucket(value, labels)
    if (bucket) {
      matches = matchesNow(normalizeOptionText(bucket.value))
      if (matches.length === 1) mappingTier = bucket.tier
    }
  }
  if (matches.length !== 1) {
    if (search) { try { typeInto(search, originalSearch) } catch { /* best-effort restore */ } }
    closePopups(documentOf(select))
    throw new Error(matches.length ? 'ambiguous_option' : 'page_option_not_found')
  }
  const label = optionText(matches[0])
  mappingTier ??= normalizeOptionText(label) === normalizeOptionText(value) ? 'exact' : 'normalized'
  matches[0].scrollIntoView({ block: 'nearest' })
  pointer(matches[0])
  await pause(select, 260, signal)
  if (!await until(select, () => !dropdownFor(select), 1000, signal)) { closePopups(documentOf(select)); throw new Error('popup_not_closed') }
  return { label, mappingTier }
}

/** A school outside the dictionary switches the control to a free text input. */
async function chooseSchool(unit: Unit, value: string, signal: AbortSignal): Promise<{ label: string; mappingTier?: FillAction['mappingTier'] }> {
  const item = unit.item
  if (unit.element instanceof HTMLInputElement) {
    nativeWrite(unit.element, value)
    return { label: value }
  }
  const select = item.querySelector<HTMLElement>('.ant-select')
  if (select) {
    try {
      return await chooseSelect(select, value, signal)
    } catch (error) {
      if (!(error instanceof Error) || error.message !== 'page_option_not_found') throw error
    }
  }
  const toggle = Array.from(item.querySelectorAll<HTMLElement>('button')).find(button => /这里添加/.test(clean(button.textContent)))
  if (!toggle) throw new Error('school_mode_unavailable')
  pointer(toggle)
  const input = await until(item, () => !!item.querySelector<HTMLInputElement>('input.ant-input'), 1200, signal)
  if (!input) throw new Error('school_mode_unavailable')
  const free = item.querySelector<HTMLInputElement>('input.ant-input')!
  if (free.disabled || free.readOnly || free.type === 'file') throw new Error('unsafe_or_unavailable_control')
  nativeWrite(free, value)
  await pause(free, 160, signal)
  return { label: value }
}

async function chooseRadio(unit: Unit, value: string, signal: AbortSignal) {
  const choices = Array.from(unit.element.querySelectorAll<HTMLElement>('.ant-radio-wrapper'))
    .filter(node => normalizeOptionText(radioOptionText(node)) === normalizeOptionText(value))
  if (choices.length !== 1) throw new Error('page_option_not_found')
  pointer(choices[0])
  await pause(unit.element, 160, signal)
}

/** A multiple select keeps its menu open, so every wanted option is clicked before closing. */
async function chooseMultiSelect(select: HTMLElement, values: string[], signal: AbortSignal) {
  const document = documentOf(select)
  const search = select.querySelector<HTMLInputElement>('.ant-select-selection-search-input')
  pointer(search || select.querySelector<HTMLElement>('.ant-select-selector') || select)
  if (!await until(select, () => !!dropdownFor(select), 1600, signal)) throw new Error('popup_not_opened')
  const current = selectionText(select).split(' / ').filter(Boolean)
  const has = (items: string[], value: string) => items.some(item => normalizeOptionText(item) === normalizeOptionText(value))
  // 先核对全部差异，再先增后减；避免候选缺失时清空原选择。
  const changes = [...values.filter(value => !has(current, value)), ...current.filter(value => !has(values, value))]
  const options = optionNodes(dropdownFor(select)!)
  for (const value of changes) {
    const count = options.filter(node => normalizeOptionText(optionText(node)) === normalizeOptionText(value)).length
    if (count !== 1) throw new Error(count ? 'ambiguous_option' : 'page_option_not_found')
  }
  for (const value of changes) {
    const dropdown = dropdownFor(select)
    if (!dropdown) throw new Error('popup_not_opened')
    const matches = optionNodes(dropdown).filter(node => normalizeOptionText(optionText(node)) === normalizeOptionText(value))
    if (matches.length !== 1) {
      closePopups(document)
      throw new Error(matches.length ? 'ambiguous_option' : 'page_option_not_found')
    }
    pointer(matches[0])
    await pause(select, 200, signal)
    if (has(selectionText(select).split(' / '), value) !== has(values, value)) throw new Error('readback_mismatch')
  }
  closePopups(document)
  if (!await until(select, () => !dropdownFor(select), 1000, signal)) throw new Error('popup_not_closed')
  await pause(select, 120, signal)
}

function pickerInputs(element: HTMLElement): HTMLInputElement[] {
  const picker = element.closest<HTMLElement>('.ant-picker') || element.closest<HTMLElement>('.ant-picker-range') || element
  return Array.from(picker.querySelectorAll<HTMLInputElement>('.ant-picker-input input'))
}

function pickerDropdownFor(input: HTMLElement): HTMLElement | undefined {
  const document = documentOf(input)
  const rect = input.getBoundingClientRect()
  return Array.from(document.querySelectorAll<HTMLElement>('.ant-picker-dropdown'))
    .filter(node => visible(node) && !node.className.includes('-leave') && ownerWindow(node).getComputedStyle(node).pointerEvents !== 'none')
    .sort((left, right) => Math.abs(left.getBoundingClientRect().top - rect.bottom) - Math.abs(right.getBoundingClientRect().top - rect.bottom))[0]
}

/** A range picker renders two panels, so every step must stay inside the panel that owns the active input. */
function activePanel(input: HTMLInputElement): HTMLElement | undefined {
  const dropdown = pickerDropdownFor(input)
  if (!dropdown) return undefined
  const panels = Array.from(dropdown.querySelectorAll<HTMLElement>('.ant-picker-panel')).filter(visible)
  if (!panels.length) return undefined
  // A panel that lost its cells after a view switch must not shadow the panel that now renders them.
  const rendered = panels.filter(panel => panelCells(panel).length > 0)
  const pool = rendered.length ? rendered : panels
  const focused = pool.find(panel => panel.classList.contains('ant-picker-panel-focused'))
  if (focused) return focused
  if (pool.length <= 1) return pool[0]
  const index = pickerInputs(input).indexOf(input)
  return pool[Math.min(Math.max(index, 0), pool.length - 1)]
}

function panelCells(panel: HTMLElement): HTMLElement[] {
  const inView = Array.from(panel.querySelectorAll<HTMLElement>('.ant-picker-cell-in-view .ant-picker-cell-inner')).filter(visible)
  return inView.length ? inView : Array.from(panel.querySelectorAll<HTMLElement>('.ant-picker-cell-inner')).filter(visible)
}

function monthNumber(text: string): number {
  const digits = /(\d{1,2})/.exec(text)
  if (digits) return Number(digits[1])
  return ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十', '十一', '十二'].indexOf(text.replace(/月$/, '')) + 1
}

const isYearText = (text: string) => /^\d{4}$/.test(text)
const isMonthText = (text: string) => /^(\d{1,2}|[一二三四五六七八九十]{1,3})月$/.test(text)

function panelHeader(panel: HTMLElement | undefined): { year: number; month: number } {
  const yearText = clean(panel?.querySelector('.ant-picker-year-btn')?.textContent)
  const monthText = clean(panel?.querySelector('.ant-picker-month-btn')?.textContent)
  return { year: Number(/(\d{4})/.exec(yearText)?.[1] || 0), month: monthText ? monthNumber(monthText) : 0 }
}

/** Clicking the input both opens the panel and makes it the active end of a range. */
async function openPicker(input: HTMLInputElement, signal: AbortSignal, preserve = false): Promise<boolean> {
  if (pickerDropdownFor(input) && !preserve) {
    closePopups(documentOf(input))
    // A closing panel stays in the DOM during its leave animation; clicking it would dismiss the new panel.
    await until(input, () => !pickerDropdownFor(input), 1200, signal)
  }
  if (!pickerDropdownFor(input)) {
    pointer(input)
    await until(input, () => !!pickerDropdownFor(input), 1600, signal)
  }
  return await until(input, () => !!pickerDropdownFor(input), 1600, signal)
}

/** This site returns to the date view right after a year is picked, so months move with the header buttons. */
async function navigatePanelToMonth(input: HTMLInputElement, year: number, month: number, signal: AbortSignal) {
  // The panel needs a frame to leave the year view; reading its header too early reports no buttons at all.
  await until(input, () => {
    const header = panelHeader(activePanel(input))
    return !!header.year && !!header.month
  }, 1600, signal)
  for (let step = 0; step < 60; step++) {
    const panel = activePanel(input)
    const header = panelHeader(panel)
    if (!header.year || !header.month) throw new Error('date_panel_header_missing')
    if (header.year === year && header.month === month) return
    const delta = (year - header.year) * 12 + (month - header.month)
    const selector = Math.abs(delta) >= 12
      ? (delta < 0 ? '.ant-picker-header-super-prev-btn' : '.ant-picker-header-super-next-btn')
      : (delta < 0 ? '.ant-picker-header-prev-btn' : '.ant-picker-header-next-btn')
    const button = panel?.querySelector<HTMLElement>(selector)
    if (!button) throw new Error('date_month_navigation_missing')
    pointer(button)
    await pause(input, 180, signal)
  }
  throw new Error('date_month_out_of_range')
}

async function pickDateInPanel(input: HTMLInputElement, value: string, signal: AbortSignal, preserve = false) {
  const [year, month, day] = value.split('-').map(Number)
  if (!year || !month || !day) throw new Error('date_precision_insufficient')
  const panel = () => activePanel(input)
  const cells = () => { const scope = panel(); return scope ? panelCells(scope) : [] }
  const find = (wanted: (text: string) => boolean) => cells().filter(node => wanted(clean(node.textContent)))
  const yearCells = () => find(isYearText)
  if (!await openPicker(input, signal, preserve)) throw new Error('date_panel_missing')
  const yearButton = panel()?.querySelector<HTMLElement>('.ant-picker-year-btn')
  if (yearButton) {
    pointer(yearButton)
    await until(input, () => yearCells().length > 0, 1600, signal)
    for (let step = 0; step < 40; step++) {
      const years = yearCells().map(node => Number(clean(node.textContent)))
      if (!years.length) break
      const lowest = Math.min(...years)
      const highest = Math.max(...years)
      if (year >= lowest && year <= highest) break
      const button = panel()?.querySelector<HTMLElement>(year < lowest ? '.ant-picker-header-super-prev-btn' : '.ant-picker-header-super-next-btn')
      if (!button) break
      pointer(button)
      await pause(input, 180, signal)
    }
    const target = yearCells().filter(node => clean(node.textContent) === String(year))
    if (target.length === 1) {
      pointer(target[0])
      // Wait until the panel leaves the year view before reading months or header buttons.
      await until(input, () => {
        const scope = panel()
        return !!scope && (!!scope.querySelector('.ant-picker-year-btn') || cells().some(node => isMonthText(clean(node.textContent))))
      }, 1600, signal)
    }
  }
  const monthCells = find(isMonthText)
  if (monthCells.length) {
    const target = monthCells.filter(node => monthNumber(clean(node.textContent)) === month)
    if (target.length !== 1) throw new Error('date_month_cell_missing')
    pointer(target[0])
    await pause(input, 260, signal)
  } else {
    await navigatePanelToMonth(input, year, month, signal)
  }
  const dayCells = find(text => text === String(day))
  if (dayCells.length !== 1) throw new Error('date_day_cell_missing')
  pointer(dayCells[0])
  await pause(input, 340, signal)
  committedDates.add(input)
}

async function chooseDate(unit: Unit, value: string, signal: AbortSignal) {
  const input = unit.element instanceof HTMLInputElement ? unit.element : pickerInputs(unit.element)[0]
  if (!input) throw new Error('date_control_not_found')
  // Every picker input on this site is read-only, so typed text can never commit a value.
  await pickDateInPanel(input, value, signal)
}

async function chooseDateRange(unit: Unit, values: string[], signal: AbortSignal) {
  const inputs = pickerInputs(unit.element)
  if (inputs.length < 2) throw new Error('date_control_not_found')
  // A range keeps its panel open after the first value, so typed text can never prove a commit.
  for (const [index, value] of values.entries()) {
    if (!value) continue
    await pickDateInPanel(inputs[index], value, signal, index > 0)
  }
  if (pickerDropdownFor(unit.element)) {
    closePopups(documentOf(unit.element))
    await until(unit.element, () => !pickerDropdownFor(unit.element), 900, signal)
  }
}

async function addRecord(root: ScanRoot, action: FillAction, signal: AbortSignal) {
  const section = sectionByKey.get(action.fieldId.startsWith(`${addPrefix}:`) ? action.fieldId.slice(addPrefix.length + 1) : '')
  const module = section ? moduleFor(root, section) : undefined
  if (!section || !module) return { status: 'failed' as const, verified: false, reason: 'add_control_not_found' }
  const before = recordNodes(module, section).length
  if (action.recordIndex !== before) return { status: 'failed' as const, verified: false, reason: 'add_precondition_failed' }
  const button = addButtonFor(module, section)
  if (!button) return { status: 'failed' as const, verified: false, reason: 'add_control_not_found' }
  pointer(button)
  const grown = await until(module, () => recordNodes(module, section).length > before, 1800, signal)
  return grown
    ? { status: 'filled' as const, verified: true, reason: 'verified' }
    : { status: 'failed' as const, verified: false, reason: 'record_count_unchanged' }
}

async function execute(root: ScanRoot, action: FillAction, signal: AbortSignal) {
  if (signal.aborted) return { status: 'failed' as const, verified: false, reason: 'operation_cancelled' }
  if (userEdited(root, action.fieldId, signal)) return { status: 'failed' as const, verified: false, reason: 'trusted_user_edit_before_write' }
  if (action.type === 'add_record') return addRecord(root, action, signal)
  const unit = resolved(root, action.fieldId)
  if (!unit || !unit.field.editable) return { status: 'failed' as const, verified: false, reason: 'unsafe_or_unavailable_control' }
  if (verify(root, action)) return { status: 'filled' as const, verified: true, reason: 'verified', ...(action.mappingTier ? { mappingTier: action.mappingTier } : {}) }
  const values = Array.isArray(action.value) ? action.value.map(String) : [String(action.value)]
  const value = values[0]
  const document = documentOf(unit.element)
  let verifiedValue: FillAction['value'] | undefined
  let mappingTier: FillAction['mappingTier'] | undefined
  if (unit.spec.kind === 'date_range' && !values[1] && pickerInputs(unit.element)[1]?.value) return { status: 'failed' as const, verified: false, reason: 'date_range_incomplete' }
  const text = ['text', 'textarea', 'school'].includes(unit.spec.kind) ? unit.element as HTMLInputElement | HTMLTextAreaElement : undefined
  const original = text?.value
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
      const element = unit.element as HTMLInputElement | HTMLTextAreaElement
      if (element.maxLength >= 0 && value.length > element.maxLength) throw new Error('value_too_long')
      nativeWrite(element, value)
    } else if (action.type === 'select_option' && unit.spec.kind === 'multiselect') {
      await chooseMultiSelect(unit.element, values, signal)
    } else if (action.type === 'select_option' && unit.spec.kind === 'select') {
      const chosen = await chooseSelect(unit.element, value, signal)
      verifiedValue = chosen.label
      mappingTier = chosen.mappingTier
    } else if (action.type === 'select_option' && unit.spec.kind === 'school') {
      const chosen = await chooseSchool(unit, value, signal)
      verifiedValue = chosen.label
      mappingTier = chosen.mappingTier
    } else if (action.type === 'choose_radio' && unit.spec.kind === 'radio') {
      await chooseRadio(unit, value, signal)
    } else if (action.type === 'set_date' && unit.spec.kind === 'date') {
      await chooseDate(unit, value, signal)
    } else if (action.type === 'set_date_range' && unit.spec.kind === 'date_range') {
      await chooseDateRange(unit, values, signal)
    } else throw new Error('unsupported_action')
    await pause(unit.element, 160, signal)
    if (verify(root, verifiedValue !== undefined ? { ...action, value: verifiedValue } : action)) {
      const mappedTier = action.mappingTier && action.mappingTier !== 'exact' ? action.mappingTier : mappingTier ?? action.mappingTier
      const changedValue = verifiedValue !== undefined && String(verifiedValue) !== String(action.value)
      return { status: 'filled' as const, verified: true, reason: 'verified', ...(mappedTier && mappedTier !== 'exact' ? { mappingTier: mappedTier } : {}), ...(changedValue ? { verifiedValue } : {}) }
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
    return !!section && !!module && recordNodes(module, section).length >= (action.recordIndex || 0) + 1
  }
  const unit = resolved(root, action.fieldId)
  if (!unit) return false
  const values = Array.isArray(action.value) ? action.value.map(String) : [String(action.value)]
  const value = values[0]
  const current = currentValue(unit.element, unit.spec)
  if (unit.spec.kind === 'date_range') {
    const inputs = pickerInputs(unit.element)
    return inputs.length >= 2 && !pickerDropdownFor(unit.element)
      && inputs[0].value.trim() === values[0] && inputs[1].value.trim() === (values[1] || '')
  }
  // An open panel means the typed text never committed, so the value must not count as written.
  if (unit.spec.kind === 'date') {
    const input = unit.element instanceof HTMLInputElement ? unit.element : pickerInputs(unit.element)[0]
    return !!input && current === value && !pickerDropdownFor(input)
  }
  if (unit.spec.kind === 'multiselect') {
    const actual = current.split(' / ').filter(Boolean).map(part => normalizeOptionText(part))
    return actual.length === values.length && values.every(part => actual.includes(normalizeOptionText(part)))
  }
  if (unit.spec.kind === 'radio' || unit.spec.kind === 'select' || unit.spec.kind === 'school') return normalizeOptionText(current) === normalizeOptionText(value) || sameRankingBucket(value, current)
  if (unit.spec.kind === 'textarea') return sameConfirmedLines(current, value)
  return current === value
}

/** 快手校招简历专用适配器；URL 或结构不匹配时不降级到通用层。 */
export const kuaishouSiteAdapter: SiteAdapter = {
  platform: 'kuaishou',
  parser,
  detect: root => {
    const document = documentOf(root)
    return isKuaishouUrl(document.URL)
      && !!scopeOf(root).querySelector('.edit-resume-page .edit-resume-form-item')
      && !!scopeOf(root).querySelector('[id="candidateBase"]')
  },
  capture,
  plan,
  execute,
  verify,
}
