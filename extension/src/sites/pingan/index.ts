/** 平安招聘简历：按可见模块和重复记录采集 Element UI 控件，逐字段写入并回读。 */
import type { FieldSnapshot, FillAction, FillPlan, PageOption, PageSnapshot, Profile, RepeatableKey } from '@recruitment/contracts'
import { isOptionMatch, matchOption, normalizeOptionText, parseCalendarDate, projectCalendarDate, resolveProfileFact, sameConfirmedLines } from '@recruitment/profile'
import { nativeWrite, ownerWindow, visible, type ScanRoot } from '../../dom'
import { safeField } from '../../safety'
import type { SiteAdapter } from '../site-adapter'

const parser = 'pingan-element-v1'
const occupied = 'pingan:existing_value'
const occupiedRecord = 'pingan:existing_record'
const addPrefix = 'pingan:add'
// 只有从空表单开始且确实回读成功的写入可续接保存，不能按网址和序号借用其他卡的资格。
const verifiedDrafts = new WeakMap<HTMLFormElement, Map<string, FillAction>>()
const draftStoragePrefix = 'pingan:adapter-draft'

function draftKey(sectionKey: string, recordIndex: number): string {
  return `${draftStoragePrefix}:${sectionKey}:${recordIndex}`
}

/** 适配器新增的未保存记录跨 runtime 续接；本地只存布尔草稿标记，不存页面值。 */
function hasDraftMarker(root: ScanRoot, sectionKey: string, recordIndex: number): boolean {
  try { return ownerWindow(root).localStorage.getItem(draftKey(sectionKey, recordIndex)) === '1' } catch { return false }
}

function markDraft(root: ScanRoot, sectionKey: string, recordIndex: number) {
  try { ownerWindow(root).localStorage.setItem(draftKey(sectionKey, recordIndex), '1') } catch { /* 内存状态仍保留 */ }
}

function clearDraft(root: ScanRoot, sectionKey: string, recordIndex: number) {
  try { ownerWindow(root).localStorage.removeItem(draftKey(sectionKey, recordIndex)) } catch { /* no-op */ }
}

type ControlKind = 'text' | 'textarea' | 'select' | 'cascade' | 'autocomplete' | 'radio' | 'date' | 'checkbox'
type ItemSpec = {
  key: string
  label: string
  matchLabel?: string
  kind: ControlKind
  path?: string
  /** A second fact is needed to navigate a two-level cascader. */
  parentPath?: string
  transform?: 'phone' | 'height' | 'ongoing'
  manualReason?: string
  sensitive?: boolean
  list?: boolean
}
type SectionSpec = {
  key: string
  title: string
  canonicalGroup?: RepeatableKey
  repeatable?: boolean
  items: ItemSpec[]
  addLabel?: string
}
type Unit = {
  field: FieldSnapshot
  item: HTMLElement
  element: HTMLInputElement | HTMLTextAreaElement
  trigger?: HTMLElement
  spec: ItemSpec
  recordIndex: number
  recordOccupied: boolean
}

const commonDateStart: ItemSpec = { key: 'startDate', label: '开始时间', kind: 'date', path: 'start' }
const commonDateEnd: ItemSpec = { key: 'endDate', label: '结束时间', kind: 'date', path: 'end' }
const ongoing: ItemSpec = { key: 'ongoing', label: '结束时间（至今）', matchLabel: '结束时间', kind: 'checkbox', path: 'end', transform: 'ongoing' }

const sections: SectionSpec[] = [
  {
    key: 'basic', title: '基本信息', items: [
      { key: 'name', label: '姓名', kind: 'text', path: 'basic.fullName', sensitive: true },
      { key: 'gender', label: '性别', kind: 'radio', path: 'basic.gender', sensitive: true, list: true },
      { key: 'dateOfBirth', label: '出生日期', kind: 'date', path: 'basic.birthDate', sensitive: true },
      { key: 'highestDegree', label: '最高学历', kind: 'select', path: 'derived.highestLevel' },
      { key: 'workYear', label: '工作年限', kind: 'text' },
      { key: 'hasPinganRelatives', label: '是否有平安亲属', kind: 'select', manualReason: 'user_application_answer_required' },
      { key: 'nationality', label: '国籍/地区', kind: 'select', path: 'basic.nationality', sensitive: true },
      { key: 'nativePlace', label: '籍贯', kind: 'cascade', path: 'basic.nativePlace', sensitive: true },
      { key: 'idType', label: '证件类型', kind: 'select', path: 'basic.idType', sensitive: true },
      { key: 'ethnicity', label: '民族', kind: 'select', path: 'basic.ethnicity', sensitive: true },
      { key: 'politicalStatus', label: '政治面貌', kind: 'select', path: 'basic.politicalStatus', sensitive: true },
      { key: 'height', label: '身高', kind: 'text', path: 'basic.height', transform: 'height', sensitive: true },
    ],
  },
  {
    key: 'contact', title: '联系信息', items: [
      { key: 'phoneCountryCode', label: '手机号', kind: 'select', path: 'derived.phoneCountryCode' },
      { key: 'phone', label: '手机号', kind: 'text', path: 'basic.phone', transform: 'phone', sensitive: true },
      { key: 'email', label: '邮箱', kind: 'text', path: 'basic.email', sensitive: true },
    ],
  },
  {
    key: 'relatives', title: '平安亲属', repeatable: true, addLabel: '添加平安亲属', items: [
      { key: 'name', label: '姓名', kind: 'text' },
      { key: 'relationship', label: '关系', kind: 'select' },
      { key: 'isPinganEmp', label: '是否平安员工', kind: 'radio' },
      { key: 'dateOfBirth', label: '出生日期', kind: 'date' },
      { key: 'contact', label: '联系方式', kind: 'text' },
      { key: 'company', label: '工作单位', kind: 'text' },
      { key: 'title', label: '职位', kind: 'text' },
      { key: 'homeAddr', label: '家庭地址', kind: 'text' },
    ],
  },
  {
    key: 'apply', title: '求职意向', items: [
      { key: 'residence', label: '现居地点', kind: 'cascade', path: 'basic.currentLocation' },
      { key: 'purposeCity', label: '意向地点', kind: 'cascade', manualReason: 'user_application_answer_required' },
      { key: 'toworkDate', label: '到岗时间', kind: 'select', manualReason: 'user_application_answer_required' },
    ],
  },
  {
    key: 'salary', title: '薪酬信息', items: [
      { key: 'annualSalary', label: '当前薪资', kind: 'text' },
      { key: 'basicSalary', label: '固薪', kind: 'text' },
      { key: 'bonusesSalary', label: '奖金', kind: 'text' },
      { key: 'benefitSalary', label: '福利', kind: 'text' },
      { key: 'incentiveSalary', label: '长期激励', kind: 'text' },
      { key: 'applySalary', label: '期望薪资', kind: 'text' },
      { key: 'salaryNote', label: '备注', kind: 'textarea' },
    ],
  },
  {
    key: 'work', title: '工作经历', canonicalGroup: 'work', repeatable: true, addLabel: '添加工作经历', items: [
      { key: 'organization', label: '工作单位', kind: 'text', path: 'work[].organization' },
      { key: 'department', label: '部门', kind: 'text', path: 'work[].department' },
      { key: 'role', label: '职位', kind: 'text', path: 'work[].role' },
      { key: 'positionLevel', label: '岗位级别', kind: 'text' },
      { key: 'abroad', label: '境外经历', kind: 'select' },
      { ...commonDateStart, path: 'work[].start' },
      { ...commonDateEnd, path: 'work[].end' },
      ongoing,
      { key: 'contactPerson', label: '证明人', kind: 'text' },
      { key: 'contactPhone', label: '联系方式', kind: 'text' },
      { key: 'description', label: '工作描述', kind: 'textarea', path: 'work[].description' },
    ],
  },
  {
    key: 'exJob', title: '外部兼岗', repeatable: true, addLabel: '添加外部兼岗', items: [
      { key: 'companyCode', label: '单位名称', kind: 'select' },
      { key: 'jobUnionOtherName', label: '其他名称', kind: 'text' },
      { key: 'jobName', label: '职务名称', kind: 'text' },
      commonDateStart,
      commonDateEnd,
      ongoing,
    ],
  },
  {
    key: 'education', title: '教育经历', canonicalGroup: 'education', repeatable: true, addLabel: '添加教育经历', items: [
      { key: 'schoolName', label: '毕业院校', kind: 'autocomplete', path: 'education[].school' },
      { key: 'major', label: '专业', kind: 'cascade', path: 'education[].major', parentPath: 'education[].majorCategory' },
      { key: 'degree', label: '学位', kind: 'select', path: 'education[].academicDegree' },
      { key: 'diploma', label: '学历', kind: 'select', path: 'education[].level' },
      { key: 'unifiedRecruit', label: '学习形式', kind: 'select', path: 'education[].studyMode' },
      { ...commonDateStart, path: 'education[].start' },
      { ...commonDateEnd, path: 'education[].end' },
    ],
  },
  {
    key: 'projects', title: '项目经历', canonicalGroup: 'projects', repeatable: true, addLabel: '添加项目经历', items: [
      { key: 'name', label: '项目名称', kind: 'text', path: 'projects[].name' },
      { ...commonDateStart, path: 'projects[].start' },
      { ...commonDateEnd, path: 'projects[].end' },
      ongoing,
      { key: 'description', label: '项目描述', kind: 'textarea', path: 'projects[].description' },
      { key: 'projectRole', label: '职责描述', kind: 'textarea', path: 'projects[].responsibilities' },
    ],
  },
  {
    key: 'training', title: '培训经历', repeatable: true, addLabel: '添加培训经历', items: [
      { key: 'trainName', label: '培训名称', kind: 'text' },
      { key: 'organization', label: '培训机构', kind: 'text' },
      commonDateStart,
      commonDateEnd,
      ongoing,
      { key: 'certificate', label: '证书名称', kind: 'text' },
      { key: 'description', label: '详细说明', kind: 'textarea' },
    ],
  },
  {
    key: 'skills', title: '专业技能', repeatable: true, addLabel: '添加专业技能', items: [
      { key: 'name', label: '技能名称', kind: 'text' },
      { key: 'proficiency', label: '掌握程度', kind: 'select' },
      { key: 'longForUse', label: '使用时间', kind: 'text' },
    ],
  },
  {
    key: 'certificates', title: '证书', canonicalGroup: 'certificates', repeatable: true, addLabel: '添加证书', items: [
      { key: 'certTypeKind', label: '证书类型', kind: 'select', path: 'certificates[].type' },
      { key: 'certificateName', label: '证书名称', kind: 'text', path: 'certificates[].name' },
      { key: 'gainDate', label: '生效日期', kind: 'date', path: 'certificates[].issuedAt' },
    ],
  },
  {
    key: 'languages', title: '语言技能', canonicalGroup: 'languages', repeatable: true, addLabel: '添加语言技能', items: [
      { key: 'languageType', label: '语种', kind: 'select', path: 'languages[].name' },
      { key: 'languageLevel', label: '掌握程度', kind: 'select', path: 'languages[].proficiency' },
    ],
  },
  {
    key: 'selfEvaluation', title: '综合能力简述', items: [
      { key: 'selfEvaluation', label: '综合能力简述', kind: 'textarea', path: 'selfEvaluation' },
    ],
  },
  {
    key: 'hobbies', title: '特长兴趣', items: [
      { key: 'hobbies', label: '特长兴趣', kind: 'textarea', path: 'basic.hobbies' },
    ],
  },
]

const sectionByKey = new Map(sections.map(section => [section.key, section]))
const clean = (value: string | null | undefined) => (value || '').replace(/\s+/g, ' ').replace(/^[*＊\s]+|[*＊\s]+$/g, '').replace(/[：:]$/, '').trim()
const labelOf = (item: Element) => clean(item.querySelector<HTMLElement>(':scope > .el-form-item__label')?.textContent)
const inputOf = (item: Element) => item.querySelector<HTMLInputElement>('input.el-input__inner:not([type="radio"]):not([type="checkbox"])')
const pointer = (element: Element) => {
  const view = ownerWindow(element)
  element.dispatchEvent(new view.MouseEvent('mousedown', { bubbles: true, cancelable: true, view, button: 0 }))
  element.dispatchEvent(new view.MouseEvent('mouseup', { bubbles: true, cancelable: true, view, button: 0 }))
  element.dispatchEvent(new view.MouseEvent('click', { bubbles: true, cancelable: true, view, button: 0 }))
}

function isResumeUrl(value: string): boolean {
  try {
    const url = new URL(value)
    return url.origin === 'https://talent.pingan.com'
      && url.pathname === '/recruit/personalcenter.html'
      && /^#\/resume(?:[/?]|$)/.test(url.hash)
  } catch { return false }
}

function documentOf(root: ScanRoot): Document {
  return root.nodeType === 9 ? root as Document : root.ownerDocument!
}

function wrapper(root: ScanRoot): HTMLElement | undefined {
  const scope = root.nodeType === 9 ? root as Document : root as HTMLElement
  return scope.querySelector<HTMLElement>('.cv-wrapper > div') || undefined
}

function moduleFor(root: ScanRoot, section: SectionSpec): HTMLElement | undefined {
  const container = wrapper(root)
  if (!container) return undefined
  return Array.from(container.children).find(node => clean(node.querySelector<HTMLElement>('.title-wrapper .title')?.textContent).startsWith(section.title)) as HTMLElement | undefined
}

function recordNodes(module: HTMLElement): HTMLElement[] {
  return Array.from(module.querySelectorAll<HTMLElement>(':scope > .content > .experience')).filter(visible)
}

/** Element UI switches the add control from `.newAdd` to `.add` after saved records render. */
function addControlFor(module: HTMLElement, section: SectionSpec): HTMLElement | undefined {
  return Array.from(module.querySelectorAll<HTMLElement>('.title-wrapper .newAdd,.title-wrapper .add')).find(node => {
    if (!visible(node)) return false
    const text = clean(node.textContent)
    return text === '添加' || text === clean(section.addLabel) || text.startsWith(clean(section.addLabel))
  })
}

/** The only save button the adapter may click is the current record form's own save action. */
function saveControlFor(form: Element): HTMLButtonElement | undefined {
  return Array.from(form.querySelectorAll<HTMLButtonElement>('button')).find(button => {
    return visible(button) && !button.disabled && button.type !== 'submit' && clean(button.textContent) === '保存'
  })
}

function formFor(module: HTMLElement, record?: HTMLElement): HTMLFormElement | undefined {
  return Array.from((record || module).querySelectorAll<HTMLFormElement>('form.el-form.resume')).find(visible)
}

function itemFor(form: Element, label: string): HTMLElement | undefined {
  return Array.from(form.querySelectorAll<HTMLElement>('.el-form-item')).find(item => labelOf(item) === clean(label))
}

function controlFor(item: HTMLElement, spec: ItemSpec): { element?: HTMLInputElement | HTMLTextAreaElement; trigger?: HTMLElement } {
  if (spec.kind === 'textarea') {
    const element = item.querySelector<HTMLTextAreaElement>('textarea.el-textarea__inner') || undefined
    return { element, trigger: element }
  }
  if (spec.kind === 'radio') {
    const trigger = item.querySelector<HTMLElement>('.el-radio-group') || undefined
    const element = item.querySelector<HTMLInputElement>('input[type="radio"]') || undefined
    return { element, trigger }
  }
  if (spec.kind === 'checkbox') {
    const element = item.querySelector<HTMLInputElement>('.el-checkbox input[type="checkbox"]') || undefined
    return { element, trigger: element?.closest<HTMLElement>('.el-checkbox') || element }
  }
  if (spec.kind === 'select') {
    const trigger = item.querySelector<HTMLElement>('.el-select') || undefined
    return { element: trigger?.querySelector<HTMLInputElement>('input.el-input__inner') || inputOf(item) || undefined, trigger }
  }
  if (spec.kind === 'cascade') {
    const trigger = item.querySelector<HTMLElement>('.el-cascader') || undefined
    return { element: inputOf(item) || undefined, trigger }
  }
  if (spec.kind === 'autocomplete') {
    const trigger = item.querySelector<HTMLElement>('.el-autocomplete') || undefined
    const element = trigger?.querySelector<HTMLInputElement>('input.el-input__inner') || inputOf(item) || undefined
    return { element, trigger }
  }
  if (spec.kind === 'date') {
    const trigger = item.querySelector<HTMLElement>('.el-date-editor') || undefined
    return { element: inputOf(item) || undefined, trigger }
  }
  const element = item.querySelector<HTMLInputElement>('.mobile input.el-input__inner') || Array.from(item.querySelectorAll<HTMLInputElement>('input.el-input__inner')).find(node => !node.closest('.el-select'))
  return { element, trigger: element }
}

function controlValue(element: HTMLInputElement | HTMLTextAreaElement, item: HTMLElement, spec: ItemSpec): string {
  if (spec.kind === 'radio') return Array.from(item.querySelectorAll<HTMLInputElement>('input[type="radio"]')).some(input => input.checked) ? 'occupied' : ''
  if (spec.kind === 'checkbox') return (element as HTMLInputElement).checked ? 'occupied' : ''
  return element.value.trim()
}

function optionsOf(item: HTMLElement, spec: ItemSpec): PageOption[] {
  if (spec.kind === 'radio') {
    return Array.from(item.querySelectorAll<HTMLElement>('.el-radio-button')).flatMap((node, index) => {
      const label = clean(node.getAttribute('label') || node.getAttribute('title') || node.textContent)
      return label ? [{ id: `radio-${index}`, label, value: label }] : []
    })
  }
  if (spec.kind !== 'select') return []
  const dropdown = item.querySelector<HTMLElement>('.el-select-dropdown')
  return Array.from(dropdown?.querySelectorAll<HTMLElement>('.el-select-dropdown__item') || []).flatMap((node, index) => {
    const label = clean(node.getAttribute('label') || node.getAttribute('title') || node.textContent)
    return label ? [{ id: `option-${index}`, label, value: label }] : []
  })
}

function evidence(label: string, signals: string[], options: PageOption[]): NonNullable<FieldSnapshot['evidence']> {
  return {
    labelSource: 'adapter',
    labelCandidates: [{ source: 'adapter', text: label }],
    controlSignals: [...signals, `pingan:options:${options.length}`],
    confidence: 1,
  }
}

function atField(unit: { element: HTMLInputElement | HTMLTextAreaElement; item: HTMLElement }, spec: ItemSpec) {
  return Boolean(unit.element.disabled || unit.item.classList.contains('is-disabled') || unit.element.readOnly && ['text', 'textarea', 'autocomplete'].includes(spec.kind))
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
      const add = addControlFor(module, section)
      groups.push({
        groupId: `pingan:${section.key}`,
        sectionId: section.key,
        label: section.title,
        canonicalGroup: section.canonicalGroup,
        recordCount: records.length,
        addButtonId: add ? `${addPrefix}:${section.key}` : null,
      })
    }
    for (const [recordIndex, record] of records.entries()) {
      const form = record ? formFor(module, record) : formFor(module)
      if (!form) continue
      const candidates = section.items.flatMap(spec => {
        const item = itemFor(form, spec.matchLabel || spec.label)
        if (!item) return []
        const control = controlFor(item, spec)
        if (!control.element) return []
        return [{ spec, item, element: control.element, trigger: control.trigger }]
      })
      const anyOccupied = !!section.repeatable && candidates.some(candidate => !!controlValue(candidate.element, candidate.item, candidate.spec))
      const adapterDraft = section.repeatable && (verifiedDrafts.has(form) || hasDraftMarker(root, section.key, recordIndex))
      const recordOccupied = anyOccupied && !verifiedDrafts.has(form)
      for (const candidate of candidates) {
        const { spec, item, element, trigger } = candidate
        const options = optionsOf(item, spec)
        const valueOccupied = !!controlValue(element, item, spec)
        const signals = [occupiedRecord, occupied].filter((_, index) => index === 0 ? recordOccupied : valueOccupied)
        const fieldId = `pingan:${section.key}:${recordIndex}:${spec.key}`
        const field: FieldSnapshot = {
          fieldId, sectionId: section.key, recordIndex, label: spec.label,
          controlType: spec.kind === 'autocomplete' ? 'text' : spec.kind === 'cascade' ? 'cascade' : spec.kind === 'checkbox' ? 'checkbox' : spec.kind === 'radio' ? 'radio' : spec.kind,
          placeholder: element.getAttribute('placeholder') || '', name: spec.key, ariaLabel: element.getAttribute('aria-label') || '',
          required: item.classList.contains('is-required'), currentValue: '', occupied: valueOccupied, options, editable: !atField({ element, item }, spec),
          framePath: [], sensitive: !!spec.sensitive, adapterId: 'element', evidence: evidence(spec.label, signals, options),
        }
        units.push({ field, item, element, trigger, spec, recordIndex, recordOccupied })
        fields.push(field)
      }
      if (section.repeatable) {
        const save = saveControlFor(form)
        if (save) {
          const label = `保存${section.title}记录`
          fields.push({
            fieldId: `pingan:${section.key}:${recordIndex}:saveRecord`, sectionId: section.key, recordIndex, label,
            controlType: 'text', placeholder: '', name: 'saveRecord', ariaLabel: save.getAttribute('aria-label') || '',
            required: false, currentValue: '', occupied: false, options: [], editable: !save.disabled,
            framePath: [], sensitive: false, semanticRole: 'save_record', adapterId: 'element',
            evidence: evidence(label, ['pingan:save_record', ...(recordOccupied ? [occupiedRecord] : []), ...(adapterDraft ? ['pingan:adapter_draft'] : [])], []),
          })
        }
      }
    }
    if (section.repeatable && section.canonicalGroup) {
      const add = addControlFor(module, section)
      if (add) {
        const fieldId = `${addPrefix}:${section.key}`
        fields.push({
          fieldId, sectionId: section.key, recordIndex: records.length, label: clean(add.textContent) || section.addLabel!, name: section.canonicalGroup,
          controlType: 'text', placeholder: '', ariaLabel: '', required: false, currentValue: '', occupied: false, options: [], editable: true,
          framePath: [], sensitive: false, semanticRole: 'add_record', adapterId: 'element', evidence: evidence(clean(add.textContent), ['pingan:add_record'], []),
        })
      }
    }
  }
  return { units, fields, groups, sections: outputSections }
}

function capture(root: ScanRoot): PageSnapshot {
  const scan = sectionUnits(root)
  const document = documentOf(root)
  return {
    snapshotVersion: 1,
    capturedAt: new Date().toISOString(),
    page: { platform: 'pingan', url: document.URL, hostname: new URL(document.URL).hostname, title: document.title },
    sections: scan.sections,
    fields: scan.fields,
    repeatableGroups: scan.groups,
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

const educationRanks = [/^小学$/, /^初中$/, /^(高中|中专)$/, /^(大专|专科)$/, /^本科$/, /^硕士(?:研究生)?$/, /^博士(?:研究生)?$/]

/** Select the highest confirmed education level without requiring the optional highest-degree mark. */
function highestLevelFact(profile: Profile): { text: string; source: FillAction['source'] } | undefined {
  const ranked = profile.education.flatMap(row => {
    const raw = String(row.level || (['大专', '专科', '本科', '硕士', '博士', '硕士研究生', '博士研究生'].includes(row.degree) ? row.degree : '')).trim()
    const rank = educationRanks.findIndex(pattern => pattern.test(raw))
    return rank >= 0 ? [{ row, raw, rank }] : []
  })
  if (!ranked.length) return undefined
  const max = Math.max(...ranked.map(item => item.rank))
  const highest = ranked.filter(item => item.rank === max)
  const targets = [...new Set(highest.map(item => educationLevelTarget(item.raw)).filter((value): value is string => !!value))]
  if (targets.length !== 1) return undefined
  return {
    text: targets[0],
    source: {
      type: 'derived',
      path: 'derived.highestLevel',
      inputPaths: ['education[].level', 'education[].degree'],
      recordIds: highest.map(item => item.row.id),
    },
  }
}

function monthNumber(date: { year: string; month: string }): number {
  return Number(date.year) * 12 + Number(date.month) - 1
}

/** Derive completed work years from confirmed non-overlapping work intervals only. */
function workYearsFact(profile: Profile): { text: string; source: FillAction['source'] } | undefined {
  if (!profile.work.length) {
    const presence = resolveProfileFact(profile, 'derived.hasWorkExperience')
    return presence?.value === '否'
      ? { text: '0', source: { type: 'derived', path: 'derived.workYears', inputPaths: ['confirmedAbsences'] } }
      : undefined
  }
  const intervals: [number, number][] = []
  for (const row of profile.work) {
    const start = parseCalendarDate(row.start)
    if (!start?.month) return undefined
    const ongoing = /^(?:至今|现在|present|now)$/i.test(row.end.trim())
    const end = ongoing ? { year: String(new Date().getFullYear()), month: String(new Date().getMonth() + 1) } : parseCalendarDate(row.end)
    if (!end?.month) return undefined
    const from = monthNumber(start)
    const to = monthNumber(end)
    if (to < from) return undefined
    intervals.push([from, to])
  }
  intervals.sort((left, right) => left[0] - right[0] || left[1] - right[1])
  const merged: [number, number][] = []
  for (const interval of intervals) {
    const last = merged.at(-1)
    if (last && interval[0] <= last[1] + 1) last[1] = Math.max(last[1], interval[1])
    else merged.push([...interval])
  }
  const months = merged.reduce((total, [start, end]) => total + end - start + 1, 0)
  const years = Math.floor(months / 12)
  if (years < 0 || years > 99) return undefined
  return {
    text: String(years),
    source: { type: 'derived', path: 'derived.workYears', inputPaths: ['work[].start', 'work[].end'], recordIds: profile.work.map(row => row.id) },
  }
}

function educationLevelTarget(value: string): string | undefined {
  const text = value.trim()
  if (text === '专科') return '大专'
  if (text === '小学' || text === '初中') return '初中及以下'
  if (text === '硕士') return '硕士研究生'
  if (text === '博士') return '博士研究生'
  if (text === '其他') return '其它'
  return ['博士研究生', 'MPA', 'EMBA', 'MBA', '硕士研究生', '本科', '大专', '中专', '技校/职高', '高中', '初中及以下', '其它'].includes(text) ? text : undefined
}

function educationDegreeTarget(value: string): string | undefined {
  const text = value.trim().replace(/学位$/, '')
  if (text === '无') return '无'
  return ['MBA', '博士', '硕士', '双学士', '学士', '无'].includes(text) ? text : undefined
}

function studyModeTarget(value: string): string | undefined {
  const text = value.trim()
  if (text === '全日制统招') return '全国统招'
  return ['全国统招', '成人教育', '自学考试'].includes(text) ? text : undefined
}

function mappedSelectTarget(key: string, value: string): string | undefined {
  if (key === 'highestDegree' || key === 'diploma') return educationLevelTarget(value)
  if (key === 'degree') return educationDegreeTarget(value)
  if (key === 'unifiedRecruit') return studyModeTarget(value)
  if (key === 'ethnicity') {
    const text = value.trim()
    if (text === '其他') return undefined
    if (text.endsWith('族')) return text
    return /^(?:汉|回|满|壮|苗|彝|藏|蒙|维|朝|侗|瑶|白|土家|哈尼|哈萨克|傣|黎|傈僳|佤|畲|高山|拉祜|水|东乡|纳西|景颇|柯尔克孜|土|达斡尔|仫佬|羌|布朗|撒拉|毛南|仡佬|锡伯|阿昌|普米|塔吉克|怒|乌孜别克|俄罗斯|鄂温克|德昂|保安|裕固|京|塔塔尔|独龙|鄂伦春|赫哲|门巴|珞巴|基诺)$/.test(text) ? `${text}族` : text
  }
  if (key === 'politicalStatus') {
    return ({ 中共党员: '中国共产党党员', 民主党派: '其它党派', 共青团员: '共青团员', 群众: '群众' } as Record<string, string>)[value.trim()]
  }
  if (key === 'idType') {
    const text = value.trim()
    if (['居民身份证', '中国居民身份证', '身份证'].includes(text)) return '身份证'
    return ({ 港澳居民来往内地通行证: '港澳通行证', 台湾居民来往大陆通行证: '台湾通行证' } as Record<string, string>)[text] || text
  }
  return value
}

function phoneDigits(value: string): string | undefined {
  const stripped = value.replace(/^\+?86[\s-]*/, '').replace(/\D/g, '')
  return stripped.length >= 7 ? stripped : undefined
}

function regionParts(profile: Profile, path: string): string[] {
  const province = factText(profile, `${path}.province`, 0)?.text || ''
  const city = factText(profile, `${path}.city`, 0)?.text || ''
  return [province, city].filter(Boolean)
}

function exactOrNormalized(target: string, options: PageOption[]): PageOption | undefined {
  const match = matchOption(target, options)
  return isOptionMatch(match) && match.tier !== 'fuzzy' ? match.option : undefined
}

function plan(snapshot: PageSnapshot, profile: Profile): FillPlan {
  const actions: FillAction[] = []
  const manualFields: FillPlan['manualFields'] = []
  const touchedRecords = new Set<string>()
  const manual = (field: FieldSnapshot, reason: string) => manualFields.push({ fieldId: field.fieldId, reason })
  if (snapshot.page.platform !== 'pingan' || !isResumeUrl(snapshot.page.url)) return { status: 'values_ready', modelMode: 'rules', actions, manualFields }
  const push = (field: FieldSnapshot, type: FillAction['type'], value: FillAction['value'], source: FillAction['source'], extra: Partial<FillAction> = {}) => {
    actions.push({ actionId: `fill:${field.fieldId}`, fieldId: field.fieldId, type, value, source, confidence: 1, ...extra })
    touchedRecords.add(`${field.sectionId}:${field.recordIndex}`)
  }
  for (const field of snapshot.fields) {
    if (field.semanticRole) continue
    const section = sectionByKey.get(field.sectionId)
    const spec = section?.items.find(item => item.key === field.name)
    if (!section || !spec) { manual(field, 'unsupported_control'); continue }
    if (!safeField(field)) { manual(field, 'not_editable'); continue }
    if (section.canonicalGroup && !profile[section.canonicalGroup][field.recordIndex]) { manual(field, 'missing_confirmed_fact'); continue }
    if (spec.transform === 'ongoing') {
      const raw = factText(profile, spec.path, field.recordIndex)?.text || ''
      if (/^(?:至今|现在|present|now)$/i.test(raw)) push(field, 'choose_checkbox', 'true', { type: 'derived', path: spec.path, inputPaths: [spec.path!] })
      else manual(field, 'not_applicable')
      continue
    }
    const ownFact = spec.key === 'workYear' ? workYearsFact(profile) : spec.key === 'highestDegree' ? highestLevelFact(profile) : undefined
    if (spec.key === 'workYear') {
      if (!ownFact) { manual(field, 'missing_confirmed_fact'); continue }
      push(field, 'set_text', ownFact.text, ownFact.source, { recordIndex: field.recordIndex })
      continue
    }
    if (!spec.path && !ownFact) { manual(field, spec.manualReason || 'user_only_control'); continue }
    if (spec.kind === 'cascade') {
      const cascadePath = spec.path
      if (!cascadePath) { manual(field, spec.manualReason || 'missing_confirmed_fact'); continue }
      const values = spec.parentPath
        ? [factText(profile, spec.parentPath, field.recordIndex)?.text || '', factText(profile, cascadePath, field.recordIndex)?.text || ''].filter(Boolean)
        : cascadePath.startsWith('basic.') ? regionParts(profile, cascadePath) : [factText(profile, cascadePath, field.recordIndex)?.text || ''].filter(Boolean)
      if (!values.length) { manual(field, 'missing_confirmed_fact'); continue }
      const source = factText(profile, cascadePath, field.recordIndex)?.source
        || factText(profile, `${cascadePath}.province`, field.recordIndex)?.source
        || { type: 'profile' as const, path: cascadePath }
      push(field, 'select_option', values, source, { recordIndex: field.recordIndex })
      continue
    }
    const fact = ownFact || (spec.path ? factText(profile, spec.path, field.recordIndex) : undefined)
    if (!fact) { manual(field, 'missing_confirmed_fact'); continue }
    if (spec.kind === 'date') {
      const date = projectCalendarDate(fact.text, 'date')
      if (!date) { manual(field, 'date_precision_insufficient'); continue }
      push(field, 'set_date', date, fact.source, { expected: { text: date }, recordIndex: field.recordIndex })
      continue
    }
    if (spec.kind === 'select') {
      const target = mappedSelectTarget(spec.key, fact.text)
      if (!target) { manual(field, 'page_option_not_found'); continue }
      const option = field.options.length ? exactOrNormalized(target, field.options) : undefined
      if (field.options.length && !option) { manual(field, 'page_option_not_found'); continue }
      const value = option?.label || target
      push(field, 'select_option', value, fact.source, {
        expected: { text: value }, recordIndex: field.recordIndex,
        mappingTier: normalizeOptionText(fact.text) === normalizeOptionText(value) ? 'exact' : 'normalized',
      })
      continue
    }
    if (spec.kind === 'radio') {
      const option = field.options.length ? exactOrNormalized(fact.text, field.options) : undefined
      if (!option) { manual(field, 'page_option_not_found'); continue }
      push(field, 'choose_radio', option.label, fact.source, {
        expected: { text: option.label }, recordIndex: field.recordIndex,
        mappingTier: normalizeOptionText(fact.text) === normalizeOptionText(option.label) ? 'exact' : 'normalized',
      })
      continue
    }
    if (spec.transform === 'phone') {
      const digits = phoneDigits(fact.text)
      if (!digits || factText(profile, 'derived.phoneCountryCode', 0)?.text !== '+86') { manual(field, 'unsupported_control'); continue }
      push(field, 'set_text', digits, { type: 'derived', path: 'basic.phone', inputPaths: ['basic.phone'] }, { recordIndex: field.recordIndex })
      continue
    }
    if (spec.transform === 'height') {
      const digits = fact.text.replace(/[^\d.]/g, '').replace(/\.$/, '')
      if (!digits || digits.length > 3) { manual(field, 'unsupported_control'); continue }
      push(field, 'set_text', digits, fact.source, { recordIndex: field.recordIndex })
      continue
    }
    if (spec.kind === 'text' || spec.kind === 'textarea' || spec.kind === 'autocomplete') {
      if (/\r/.test(fact.text) || (spec.kind !== 'textarea' && /\n/.test(fact.text))) { manual(field, 'unsupported_control'); continue }
      push(field, 'set_text', fact.text, fact.source, { recordIndex: field.recordIndex })
      continue
    }
    manual(field, 'unsupported_control')
  }
  for (const field of snapshot.fields) {
    if (field.semanticRole !== 'save_record') continue
    if (!field.editable || !touchedRecords.has(`${field.sectionId}:${field.recordIndex}`)) continue
    const draft = field.evidence?.controlSignals.includes('pingan:adapter_draft')
    if (snapshot.fields.some(item => item.sectionId === field.sectionId && item.recordIndex === field.recordIndex &&
      (item.evidence?.controlSignals.includes(occupiedRecord) || (!draft && item.occupied)))) continue
    const section = sectionByKey.get(field.sectionId)
    const group = section?.canonicalGroup
    if (!section || !group || field.recordIndex >= profile[group].length) continue
    actions.push({
      actionId: `save:${field.fieldId}`, fieldId: field.fieldId, type: 'save_record', value: '',
      source: { type: 'rule' }, confidence: 1, groupId: `pingan:${section.key}`, recordIndex: field.recordIndex,
    })
  }
  for (const field of snapshot.fields) {
    if (field.semanticRole !== 'add_record') continue
    const group = snapshot.repeatableGroups.find(item => item.addButtonId === field.fieldId)
    if (!group) continue
    const wanted = profile[group.canonicalGroup].length
    if (wanted <= group.recordCount) continue
    actions.push({
      actionId: `add:${group.groupId}:${group.recordCount}`, fieldId: field.fieldId, type: 'add_record', value: '',
      source: { type: 'rule' }, confidence: 1, groupId: group.groupId, recordIndex: group.recordCount,
    })
  }
  const recordTasks = snapshot.repeatableGroups.map(group => ({
    groupId: group.groupId,
    canonicalGroup: group.canonicalGroup,
    targetCount: profile[group.canonicalGroup].length,
  }))
  return { status: 'values_ready', modelMode: 'rules', actions, manualFields, recordTasks }
}

function resolved(root: ScanRoot, fieldId: string): Unit | undefined {
  return sectionUnits(root).units.find(unit => unit.field.fieldId === fieldId)
}

function visibleBy<T extends Element>(selector: string, document: Document): T | undefined {
  return Array.from(document.querySelectorAll<T>(selector))
    .find(node => visible(node) && !node.className.includes('-leave') && ownerWindow(node).getComputedStyle(node).pointerEvents !== 'none')
}

function closePopups(document: Document) {
  for (const type of ['mousedown', 'mouseup', 'click']) document.body.dispatchEvent(new (ownerWindow(document.body).MouseEvent)(type, { bubbles: true, cancelable: true, view: ownerWindow(document.body), button: 0 }))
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

function optionMatchFor(label: string, nodes: HTMLElement[], region = false): HTMLElement | undefined {
  const target = clean(label)
  const optionLabel = (node: HTMLElement) => clean(node.getAttribute('label') || node.getAttribute('title') || node.textContent)
  const exact = nodes.filter(node => optionLabel(node) === target)
  if (exact.length === 1) return exact[0]
  const normalized = nodes.filter(node => normalizeOptionText(optionLabel(node)) === normalizeOptionText(target))
  if (normalized.length === 1) return normalized[0]
  if (!region) return undefined
  const suffix = /(特别行政区|壮族自治区|回族自治区|维吾尔自治区|自治区|省|市|地区|盟|县|区)$/
  const wanted = normalizeOptionText(target.replace(suffix, ''))
  const matches = nodes.filter(node => normalizeOptionText(optionLabel(node).replace(suffix, '')) === wanted)
  return matches.length === 1 ? matches[0] : undefined
}

/** Element Autocomplete: click exact candidate when present, otherwise accept only a stable committed custom value. */
async function chooseAutocomplete(root: ScanRoot, unit: Unit, value: string, signal: AbortSignal) {
  const document = documentOf(unit.element)
  const input = unit.element
  const view = ownerWindow(input)
  const setter = Object.getOwnPropertyDescriptor(view.HTMLInputElement.prototype, 'value')?.set
  if (!setter) throw new Error('native_setter_unavailable')
  const suggestions = () => Array.from(document.querySelectorAll<HTMLElement>('.el-autocomplete-suggestion li,.el-autocomplete-suggestion__list li,.el-autocomplete-suggestion__wrap li')).filter(visible)
  const liveInput = () => resolved(root, unit.field.fieldId)?.element || input
  const currentText = () => controlValue(liveInput(), unit.item, unit.spec).trim()
  input.focus()
  for (let index = 1; index <= value.length; index++) {
    if (signal.aborted) throw new Error('operation_cancelled')
    setter.call(input, value.slice(0, index))
    input.dispatchEvent(new view.Event('input', { bubbles: true, composed: true }))
    await pause(input, 30, signal)
  }
  await pause(input, 220, signal)
  if (!suggestions().length) await until(input, () => suggestions().length > 0, 1200, signal)
  const matches = suggestions().filter(item => normalizeOptionText(clean(item.getAttribute('label') || item.getAttribute('title') || item.textContent)) === normalizeOptionText(value))
  if (matches.length > 1) { closePopups(document); throw new Error('ambiguous_option') }
  if (matches.length === 1) {
    pointer(matches[0])
    await pause(unit.element, 220, signal)
    closePopups(document)
    if (normalizeOptionText(currentText()) === normalizeOptionText(value)) return
    throw new Error('readback_mismatch')
  }
  nativeWrite(input, value)
  closePopups(document)
  await pause(input, 180, signal)
  const first = currentText()
  await pause(input, 100, signal)
  const second = currentText()
  if (first && second && normalizeOptionText(first) === normalizeOptionText(value) && normalizeOptionText(second) === normalizeOptionText(value)) return
  closePopups(document)
  throw new Error('page_option_not_found')
}

async function chooseSelect(unit: Unit, value: string, signal: AbortSignal) {
  if (!unit.trigger) throw new Error('unsafe_or_unavailable_control')
  const document = documentOf(unit.element)
  pointer(unit.trigger.querySelector('input') || unit.trigger)
  const opened = await until(unit.trigger, () => !!visibleBy<HTMLElement>('.el-select-dropdown', document), 1600, signal)
  if (!opened) throw new Error('popup_not_opened')
  const available = await until(unit.trigger, () => {
    const dropdown = visibleBy<HTMLElement>('.el-select-dropdown', document)
    const nodes = Array.from(dropdown?.querySelectorAll<HTMLElement>('.el-select-dropdown__item') || []).filter(visible)
    return !!optionMatchFor(value, nodes)
  }, 1800, signal)
  if (!available) { closePopups(document); throw new Error('page_option_not_found') }
  const dropdown = visibleBy<HTMLElement>('.el-select-dropdown', document)!
  const node = optionMatchFor(value, Array.from(dropdown.querySelectorAll<HTMLElement>('.el-select-dropdown__item')).filter(visible))!
  node.scrollIntoView({ block: 'nearest' })
  pointer(node)
  if (!await until(unit.trigger, () => !visibleBy<HTMLElement>('.el-select-dropdown', document), 1200, signal)) { closePopups(document); throw new Error('popup_not_closed') }
  await pause(node, 120, signal)
}

const chineseMonth = ['一月', '二月', '三月', '四月', '五月', '六月', '七月', '八月', '九月', '十月', '十一月', '十二月']

async function chooseDate(unit: Unit, value: string, signal: AbortSignal) {
  const input = unit.element
  const document = documentOf(input)
  input.focus()
  pointer(unit.trigger || input)
  if (!await until(input, () => !!visibleBy<HTMLElement>('.el-picker-panel.el-date-picker', document), 1800, signal)) throw new Error('popup_not_opened')
  const panel = () => visibleBy<HTMLElement>('.el-picker-panel.el-date-picker', document)
  const [year, month, day] = value.split('-').map(Number)
  const yearHeader = () => panel()?.querySelector<HTMLElement>('.el-date-picker__header-label')
  yearHeader() && pointer(yearHeader()!)
  if (!await until(input, () => !!panel()?.querySelector('.el-year-table'), 1200, signal)) throw new Error('date_panel_missing')
  for (let step = 0; step < 20; step++) {
    const header = yearHeader()?.textContent?.replace(/\s+/g, ' ').trim() || ''
    const range = header.match(/(\d{4})\s*年\s*-\s*(\d{4})\s*年/)
    if (range && year >= +range[1] && year <= +range[2]) break
    const next = year < Number(range?.[1] || 9999)
    const button = panel()?.querySelector<HTMLElement>(next ? '.el-date-picker__prev-btn' : '.el-date-picker__next-btn')
    if (!button || !range) throw new Error('date_out_of_range')
    pointer(button)
    await pause(input, 120, signal)
  }
  const yearCell = Array.from(panel()?.querySelectorAll<HTMLElement>('.el-year-table td.available') || []).find(cell => clean(cell.textContent) === String(year))
  if (!yearCell) throw new Error('date_out_of_range')
  pointer(yearCell.querySelector('a') || yearCell)
  if (!await until(input, () => !!panel()?.querySelector('.el-month-table td'), 1200, signal)) throw new Error('date_panel_missing')
  const monthCell = Array.from(panel()?.querySelectorAll<HTMLElement>('.el-month-table td') || []).find(cell => clean(cell.textContent) === chineseMonth[month - 1])
  if (!monthCell) throw new Error('date_panel_missing')
  pointer(monthCell.querySelector('a') || monthCell)
  if (!await until(input, () => !!panel()?.querySelector('.el-date-table td.available'), 1200, signal)) throw new Error('date_panel_missing')
  const dayCell = Array.from(panel()?.querySelectorAll<HTMLElement>('.el-date-table td.available') || [])
    .find(cell => !cell.classList.contains('prev-month') && !cell.classList.contains('next-month') && clean(cell.textContent) === String(day))
  if (!dayCell) throw new Error('date_out_of_range')
  pointer(dayCell.querySelector('span') || dayCell)
  if (!await until(input, () => !panel(), 1200, signal)) { closePopups(document); throw new Error('popup_not_closed') }
  await pause(input, 120, signal)
}

async function chooseCascade(unit: Unit, values: string[], signal: AbortSignal) {
  if (!unit.trigger || !values.length) throw new Error('unsafe_or_unavailable_control')
  const document = documentOf(unit.element)
  pointer(unit.trigger.querySelector('input') || unit.trigger)
  if (!await until(unit.trigger, () => !!visibleBy<HTMLElement>('.el-cascader__dropdown', document), 1600, signal)) throw new Error('popup_not_opened')
  for (const [index, value] of values.entries()) {
    const dropdown = visibleBy<HTMLElement>('.el-cascader__dropdown', document)
    const menus = Array.from(dropdown?.querySelectorAll<HTMLElement>('.el-cascader-menu') || []).filter(visible)
    const menu = menus[menus.length - 1]
    const nodes = Array.from(menu?.querySelectorAll<HTMLElement>('.el-cascader-node') || []).filter(visible)
    const node = optionMatchFor(value, nodes, true)
    if (!node) { closePopups(document); throw new Error('page_option_not_found') }
    node.scrollIntoView({ block: 'nearest' })
    pointer(node.querySelector('.el-cascader-node__label') || node)
    await pause(unit.element, 260, signal)
    if (index < values.length - 1 && !await until(unit.element, () => Array.from(dropdown?.querySelectorAll<HTMLElement>('.el-cascader-menu') || []).filter(visible).length > index + 1, 1000, signal)) throw new Error('cascade_menu_missing')
  }
  if (!await until(unit.element, () => !visibleBy<HTMLElement>('.el-cascader__dropdown', document), 1200, signal)) { closePopups(document); throw new Error('popup_not_closed') }
}

async function chooseRadio(unit: Unit, value: string, signal: AbortSignal) {
  const options = Array.from(unit.item.querySelectorAll<HTMLElement>('.el-radio-button'))
  const optionText = (option: HTMLElement) => {
    const label = option.querySelector<HTMLElement>('.el-radio-button__inner') || option
    return clean(option.getAttribute('label') || option.getAttribute('title') || label.getAttribute('label') || label.getAttribute('title') || label.textContent)
  }
  const node = options.find(option => normalizeOptionText(optionText(option)) === normalizeOptionText(value))
  if (!node) throw new Error('page_option_not_found')
  pointer(node.querySelector('.el-radio-button__inner') || node)
  await pause(unit.element, 220, signal)
}

async function chooseCheckbox(unit: Unit, want: boolean, signal: AbortSignal) {
  const element = unit.element as HTMLInputElement
  if (element.checked !== want) pointer(unit.trigger || element)
  await pause(element, 220, signal)
}

async function addRecord(root: ScanRoot, action: FillAction, signal: AbortSignal) {
  const section = sectionByKey.get(action.fieldId.startsWith(`${addPrefix}:`) ? action.fieldId.slice(addPrefix.length + 1) : '')
  if (!section) return { status: 'failed' as const, verified: false, reason: 'pingan_add_precondition_failed' }
  const module = moduleFor(root, section)
  if (!module) return { status: 'failed' as const, verified: false, reason: 'pingan_add_precondition_failed' }
  const before = recordNodes(module).length
  const button = addControlFor(module, section)
  if (!button) return { status: 'failed' as const, verified: false, reason: 'record_add_unavailable' }
  pointer(button)
  const grew = await until(button, () => recordNodes(module).length > before, 3000, signal)
  if (grew) markDraft(root, section.key, before)
  return grew ? { status: 'filled' as const, verified: true, reason: 'verified' } : { status: 'failed' as const, verified: false, reason: 'record_not_added' }
}

function recordReadyForSave(form: Element): boolean {
  for (const item of Array.from(form.querySelectorAll<HTMLElement>('.el-form-item')).filter(visible)) {
    if (item.classList.contains('is-error')) return false
    const error = Array.from(item.querySelectorAll<HTMLElement>('.el-form-item__error')).find(visible)
    if (error && clean(error.textContent)) return false
    if (!item.classList.contains('is-required')) continue
    const checked = item.querySelector<HTMLInputElement>('input[type="checkbox"]:checked')
    if (checked) continue
    const radios = Array.from(item.querySelectorAll<HTMLInputElement>('input[type="radio"]'))
    if (radios.length) {
      if (!radios.some(input => input.checked)) return false
      continue
    }
    const controls = [
      ...item.querySelectorAll<HTMLInputElement>('input.el-input__inner:not([type="radio"]):not([type="checkbox"])'),
      ...item.querySelectorAll<HTMLTextAreaElement>('textarea'),
    ].filter(visible)
    if (!controls.some(control => control.value.trim())) return false
  }
  return true
}

async function saveRecord(root: ScanRoot, action: FillAction, signal: AbortSignal) {
  const [sectionKey, recordIndexText] = action.fieldId.split(':').slice(1, 3)
  const section = sectionByKey.get(sectionKey)
  const recordIndex = Number(recordIndexText)
  const module = section ? moduleFor(root, section) : undefined
  const record = module ? recordNodes(module)[recordIndex] : undefined
  const form = module && record ? formFor(module, record) : undefined
  if (!section || !module || !record || !form) return { status: 'failed' as const, verified: false, reason: 'record_save_unavailable' }
  const writes = verifiedDrafts.get(form)
  if (!writes?.size || !section.canonicalGroup || action.recordIndex !== recordIndex || !recordReadyForSave(form)
    || Array.from(writes.values()).some(write => write.recordIndex !== recordIndex || !verify(root, write))) {
    return { status: 'failed' as const, verified: false, reason: 'record_required_fields_unresolved' }
  }
  const button = saveControlFor(form)
  if (!button) return { status: 'failed' as const, verified: false, reason: 'record_save_unavailable' }
  pointer(button)
  const saved = await until(button, () => {
    const current = module ? recordNodes(module)[recordIndex] : undefined
    return !!current && !formFor(module!, current)
  }, 4500, signal)
  if (!saved) return { status: 'failed' as const, verified: false, reason: 'record_not_saved' }
  verifiedDrafts.delete(form)
  clearDraft(root, sectionKey, recordIndex)
  // Element UI may insert the next blank form or the add control after the save request settles.
  await pause(button, 280, signal)
  return { status: 'filled' as const, verified: true, reason: 'verified' }
}

async function execute(root: ScanRoot, action: FillAction, signal: AbortSignal) {
  if (signal.aborted) return { status: 'failed' as const, verified: false, reason: 'operation_cancelled' }
  if (action.type === 'add_record') return addRecord(root, action, signal)
  if (action.type === 'save_record') return saveRecord(root, action, signal)
  const unit = resolved(root, action.fieldId)
  if (!unit || !safeField(unit.field)) return { status: 'failed' as const, verified: false, reason: 'unsafe_or_unavailable_control' }
  if (!['profile', 'derived'].includes(action.source.type) || !action.source.path || !String(action.value).trim()) return { status: 'failed' as const, verified: false, reason: 'missing_confirmed_fact' }
  const success = { status: 'filled' as const, verified: true, reason: 'verified', ...(action.mappingTier ? { mappingTier: action.mappingTier } : {}) }
  if (verify(root, action)) return success
  const form = unit.element.form
  const original = unit.element.value
  const value = Array.isArray(action.value) ? action.value.map(String) : String(action.value)
  const document = documentOf(unit.element)
  try {
    if (action.type === 'set_text' && (unit.spec.kind === 'text' || unit.spec.kind === 'textarea')) {
      const text = String(value)
      if (unit.element.maxLength >= 0 && text.length > unit.element.maxLength) throw new Error('unsupported_control')
      nativeWrite(unit.element, text)
    } else if (action.type === 'set_text' && unit.spec.kind === 'autocomplete') {
      await chooseAutocomplete(root, unit, String(value), signal)
    } else if (action.type === 'select_option' && unit.spec.kind === 'select') {
      await chooseSelect(unit, String(value), signal)
    } else if (action.type === 'select_option' && unit.spec.kind === 'cascade' && Array.isArray(action.value)) {
      await chooseCascade(unit, action.value.map(String), signal)
    } else if (action.type === 'set_date' && unit.spec.kind === 'date') {
      await chooseDate(unit, String(value), signal)
    } else if (action.type === 'choose_radio' && unit.spec.kind === 'radio') {
      await chooseRadio(unit, String(value), signal)
    } else if (action.type === 'choose_checkbox' && unit.spec.kind === 'checkbox') {
      await chooseCheckbox(unit, String(value) === 'true', signal)
    } else throw new Error('unsupported_action')
    await pause(unit.element, 160, signal)
    if (!verify(root, action)) throw new Error('readback_mismatch')
    if (form && !unit.recordOccupied && sectionByKey.get(unit.field.sectionId)?.canonicalGroup) {
      const writes = verifiedDrafts.get(form) || new Map<string, FillAction>()
      writes.set(action.fieldId, action)
      verifiedDrafts.set(form, writes)
    }
    return success
  } catch (error) {
    closePopups(document)
    if (form) verifiedDrafts.delete(form)
    if (action.type === 'set_text') {
      const live = resolved(root, action.fieldId)
      if (live?.field.editable && live.element.value !== original) nativeWrite(live.element, original)
      if (resolved(root, action.fieldId)?.element.value !== original) return { status: 'blocked' as const, verified: false, reason: 'rollback_unverified' }
    }
    return { status: 'failed' as const, verified: false, reason: error instanceof Error ? error.message : 'write_failed' }
  }
}

function verify(root: ScanRoot, action: FillAction): boolean {
  if (action.type === 'add_record') {
    const section = sectionByKey.get(action.fieldId.startsWith(`${addPrefix}:`) ? action.fieldId.slice(addPrefix.length + 1) : '')
    const module = section ? moduleFor(root, section) : undefined
    return !!module && recordNodes(module).length >= (action.recordIndex || 0) + 1
  }
  if (action.type === 'save_record') {
    const [sectionKey, recordIndexText] = action.fieldId.split(':').slice(1, 3)
    const section = sectionByKey.get(sectionKey)
    const module = section ? moduleFor(root, section) : undefined
    const record = module ? recordNodes(module)[Number(recordIndexText)] : undefined
    return !!module && !!record && !formFor(module, record)
  }
  const unit = resolved(root, action.fieldId)
  if (!unit) return false
  const value = Array.isArray(action.value) ? action.value.map(String) : String(action.value)
  if (unit.spec.kind === 'textarea') return sameConfirmedLines(unit.element.value, value)
  if (unit.spec.kind === 'text' || unit.spec.kind === 'autocomplete') return unit.element.value === value
  if (unit.spec.kind === 'date') return unit.element.value === value
  if (unit.spec.kind === 'select') return normalizeOptionText(unit.element.value) === normalizeOptionText(String(value))
  if (unit.spec.kind === 'cascade') return Array.isArray(value) && value.every(part => normalizeOptionText(unit.element.value).includes(normalizeOptionText(part)))
  if (unit.spec.kind === 'radio') return Array.from(unit.item.querySelectorAll<HTMLInputElement>('input[type="radio"]:checked')).some(input => {
    const label = input.closest('.el-radio-button')
    return normalizeOptionText(clean(label?.getAttribute('label') || label?.getAttribute('title') || label?.textContent)) === normalizeOptionText(String(value))
  })
  if (unit.spec.kind === 'checkbox') return (unit.element as HTMLInputElement).checked === (String(value) === 'true')
  return false
}

/** 平安个人中心简历专用适配器；URL 或结构不匹配时不降级到通用层。 */
export const pinganSiteAdapter: SiteAdapter = {
  platform: 'pingan',
  parser,
  detect: root => {
    const document = documentOf(root)
    return isResumeUrl(document.URL)
      && !!document.querySelector('.cv-module .basic-module form.el-form.resume')
  },
  capture,
  plan,
  execute,
  verify,
}
