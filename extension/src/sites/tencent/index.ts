/** 腾讯校招简历：Element UI 长表单，按区块与记录采集、写入并逐字段回读；整页只有提交，不实现记录保存。 */
import type { FieldSnapshot, FillAction, FillPlan, PageOption, PageSnapshot, Profile, RepeatableKey } from '@recruitment/contracts'
import { matchRankingBucket, normalizeOptionText, projectCalendarDate, resolveProfileFact, sameConfirmedLines, sameRankingBucket } from '@recruitment/profile'
import { nativeWrite, ownerWindow, type ScanRoot } from '../../dom'
import { captureEdits, userEdited, type SiteAdapter } from '../site-adapter'

const parser = 'tencent-element-v1'
const occupiedSignal = 'tencent:existing_value'
const recordSignal = 'tencent:existing_record'
const moreSignal = 'tencent:education_more_collapsed'
const addPrefix = 'tencent:add'

type ControlKind = 'text' | 'textarea' | 'name_search' | 'select' | 'dropdown' | 'cascade' | 'radio' | 'checkbox' | 'date' | 'date_year'
type ItemSpec = {
  key: string
  label: string
  matchLabel?: string
  kind: ControlKind
  /** 获奖类型为竞赛获奖时，奖项名称会从输入框变成可筛选下拉。 */
  dynamicKind?: boolean
  path?: string
  part?: 'start' | 'end' | 'ongoing'
  transform?: 'level' | 'idType' | 'ranking' | 'awardType' | 'awardName' | 'foreignLevel' | 'ongoing' | 'gpa' | 'gpaBase'
  manualReason?: string
  sensitive?: boolean
  inMore?: boolean
}
type SectionSpec = {
  key: string
  domId: string
  title: string
  canonicalGroup?: RepeatableKey
  repeatable?: boolean
  recordSelector?: string
  /** 教育把「添加」放在每条记录内，其他区块是区块级按钮。 */
  addScope?: 'record' | 'section'
  addLabel?: string
  items: ItemSpec[]
  extraItems?: ItemSpec[]
}
type Control = { element?: HTMLElement; trigger?: HTMLElement; container?: HTMLElement }
type Unit = {
  field: FieldSnapshot
  box: HTMLElement
  record: HTMLElement
  section: HTMLElement
  spec: ItemSpec
  /** 采集时解析出的真实控件形态；获奖类型会让奖项名称在输入框和下拉之间切换。 */
  kind: ControlKind
  sectionSpec: SectionSpec
  control: Control
  recordIndex: number
  moreCollapsed: boolean
}

const dateStart: ItemSpec = { key: 'startDate', label: '开始时间', matchLabel: '起止时间', kind: 'date', part: 'start', path: 'start' }
const dateEnd: ItemSpec = { key: 'endDate', label: '结束时间', matchLabel: '起止时间', kind: 'date', part: 'end', path: 'end' }
const ongoing: ItemSpec = { key: 'ongoing', label: '至今', matchLabel: '起止时间', kind: 'checkbox', part: 'ongoing', path: 'end', transform: 'ongoing' }
const noSource = 'no_profile_source'
const siteQuestion = 'user_application_answer_required'

const sections: SectionSpec[] = [
  {
    key: 'innerCode', domId: 'page-resume-sections0', title: '内推串码', items: [
      { key: 'interpolationCode', label: '内推串码', kind: 'text', manualReason: noSource },
    ],
  },
  {
    key: 'basic', domId: 'page-resume-sections2', title: '基础信息', items: [
      { key: 'name', label: '姓名', kind: 'text', path: 'basic.fullName', sensitive: true },
      { key: 'gender', label: '性别', kind: 'radio', path: 'basic.gender', sensitive: true },
      { key: 'nationality', label: '国家/地区', matchLabel: '证件信息', kind: 'select', path: 'basic.nationality', sensitive: true },
      { key: 'idType', label: '个人证件', kind: 'dropdown', path: 'basic.idType', transform: 'idType', sensitive: true },
      { key: 'idNumber', label: '个人证件', kind: 'text', path: 'basic.idNumber', sensitive: true },
      { key: 'phone', label: '手机号码', kind: 'text', path: 'basic.phone', manualReason: 'phone_verification_required', sensitive: true },
      { key: 'email', label: '邮箱', kind: 'text', path: 'basic.email', sensitive: true },
      { key: 'currentLocation', label: '当前所处地', kind: 'cascade', path: 'basic.currentLocation', sensitive: true },
      { key: 'wechat', label: '微信号', kind: 'text', path: 'basic.wechat', sensitive: true },
      { key: 'qq', label: 'QQ号', kind: 'text', manualReason: noSource, sensitive: true },
      { key: 'emergencyContact', label: '紧急联系人', kind: 'text', path: 'basic.emergencyContact', sensitive: true },
      { key: 'emergencyPhone', label: '紧急联系人电话', kind: 'text', path: 'basic.emergencyPhone', sensitive: true },
    ],
  },
  {
    key: 'intention', domId: 'page-resume-sections3', title: '意向信息', items: [
      { key: 'jobCity', label: '期望工作城市', kind: 'select', manualReason: siteQuestion },
      { key: 'jobCityDistributable', label: '除上述选择外，是否还接受其他城市分配', kind: 'radio', manualReason: siteQuestion },
      { key: 'applicantGroup', label: '感兴趣的事业群', kind: 'select', manualReason: siteQuestion },
      { key: 'applicantDep', label: '感兴趣的部门', kind: 'radio', manualReason: siteQuestion },
      { key: 'interviewCity', label: '参加面试城市', kind: 'select', manualReason: siteQuestion },
      { key: 'startPracticeTime', label: '最早可入职时间', kind: 'date', manualReason: siteQuestion },
      { key: 'practiceTimeLength', label: '实习时长', kind: 'select', manualReason: siteQuestion },
      { key: 'weekAttendanceDay', label: '每周可出勤天数', kind: 'select', manualReason: siteQuestion },
      { key: 'technicalDirection', label: '技术方向', kind: 'select', manualReason: siteQuestion },
      { key: 'topicWillingness1', label: '课题意愿1', kind: 'select', manualReason: siteQuestion },
      { key: 'topicWillingness2', label: '课题意愿2', kind: 'select', manualReason: siteQuestion },
      { key: 'topicWillingness3', label: '课题意愿3', kind: 'select', manualReason: siteQuestion },
      { key: 'researchWillingness', label: '科研意愿', kind: 'text', manualReason: siteQuestion },
    ],
  },
  {
    key: 'education', domId: 'page-resume-sections4', title: '教育经历', canonicalGroup: 'education', repeatable: true,
    recordSelector: '.send_content > .experience_box', addScope: 'record', addLabel: '添加学历', items: [
      { key: 'level', label: '学历', kind: 'select', path: 'education[].level', transform: 'level' },
      { key: 'school', label: '学校名称', kind: 'name_search', path: 'education[].school' },
      { key: 'schoolLocation', label: '目前就读地', kind: 'cascade', path: 'education[].schoolLocation' },
      { ...dateStart, path: 'education[].start' },
      { ...dateEnd, path: 'education[].end' },
      { key: 'college', label: '院系', kind: 'text', path: 'education[].college' },
      { key: 'major', label: '专业', kind: 'name_search', path: 'education[].major' },
      { key: 'ranking', label: '成绩排名', kind: 'select', path: 'education[].classRanking', transform: 'ranking' },
      { key: 'gpa', label: 'GPA-GPA', kind: 'text', path: 'education[].gpa', transform: 'gpa' },
      { key: 'gpaBase', label: 'GPA-BASE', kind: 'text', transform: 'gpaBase' },
      { key: 'tutor', label: '导师', kind: 'text', path: 'education[].tutorName', inMore: true },
      { key: 'lab', label: '实验室', kind: 'text', path: 'education[].laboratory', inMore: true },
      { key: 'researchDirection', label: '研究方向', kind: 'text', path: 'education[].researchDirection', inMore: true },
      { key: 'paper', label: '论文', kind: 'textarea', manualReason: 'no_unique_source', inMore: true },
    ],
  },
  {
    key: 'internship', domId: 'page-resume-sections5', title: '实习经历', canonicalGroup: 'internships', repeatable: true,
    recordSelector: '.send_content > .experience_box > .info_list', addScope: 'section', addLabel: '添加实习经历', items: [
      { key: 'organization', label: '公司', kind: 'name_search', path: 'internships[].organization' },
      { key: 'position', label: '职位', kind: 'text', path: 'internships[].role' },
      { ...dateStart, path: 'internships[].start' },
      { ...dateEnd, path: 'internships[].end' },
      { ...ongoing, path: 'internships[].end' },
      { key: 'description', label: '描述', kind: 'textarea', path: 'internships[].description' },
    ],
  },
  {
    key: 'project', domId: 'page-resume-sections6', title: '项目经历', canonicalGroup: 'projects', repeatable: true,
    recordSelector: '.send_content > .experience_box > .info_list', addScope: 'section', addLabel: '添加项目经历', items: [
      { key: 'name', label: '项目名称', kind: 'text', path: 'projects[].name' },
      { key: 'role', label: '在项目中担任的角色', kind: 'text', path: 'projects[].role' },
      { ...dateStart, path: 'projects[].start' },
      { ...dateEnd, path: 'projects[].end' },
      { ...ongoing, path: 'projects[].end' },
      { key: 'description', label: '描述', kind: 'textarea', path: 'projects[].description' },
    ],
  },
  {
    key: 'award', domId: 'page-resume-sections8', title: '获奖信息', canonicalGroup: 'awards', repeatable: true,
    recordSelector: '.send_content > .experience_box > .info_list', addScope: 'section', addLabel: '添加获奖信息', items: [
      { key: 'prizeType', label: '获奖类型', kind: 'select', path: 'awards[].type', transform: 'awardType' },
      { key: 'prizeName', label: '奖项名称', kind: 'text', dynamicKind: true, path: 'awards[].name', transform: 'awardName' },
      { key: 'prizeTime', label: '获奖时间', kind: 'date_year', path: 'awards[].date' },
      { key: 'prizeRemark', label: '奖项说明', kind: 'textarea', path: 'awards[].description' },
    ],
  },
  {
    key: 'aiSkill', domId: 'page-resume-sections9', title: 'AI应用技能', items: [
      { key: 'aiTools', label: '请列出你常用的 AI 工具&模型', kind: 'textarea', manualReason: noSource },
      { key: 'aiTask', label: '请描述一个或多个你与AI协作完成的项目或任务', kind: 'textarea', manualReason: noSource },
      { key: 'aiLink', label: '相关项目或作品链接', kind: 'text', manualReason: noSource },
    ],
  },
  {
    key: 'language', domId: 'page-resume-sections10', title: '语言能力', items: [
      { key: 'foreignLevel', label: '外语考试/等级', kind: 'dropdown', transform: 'foreignLevel' },
      { key: 'foreignScore', label: '外语考试/等级', kind: 'text', transform: 'foreignLevel' },
      { key: 'devLanguage', label: '开发语言', kind: 'select', manualReason: noSource },
    ],
  },
  {
    key: 'portfolio', domId: 'page-resume-sections11', title: '作品或个人主页', canonicalGroup: 'portfolio', repeatable: true,
    recordSelector: '.send_content > .experience_box > .info_list > .box-continer', addScope: 'section', addLabel: '添加作品链接', items: [
      { key: 'name', label: '作品名称', kind: 'text', path: 'portfolio[].name' },
      { key: 'url', label: '作品链接', kind: 'text', path: 'portfolio[].url' },
    ],
    extraItems: [
      { key: 'homePage', label: '个人主页链接', kind: 'text', manualReason: noSource },
    ],
  },
  {
    key: 'certifier', domId: 'page-resume-sections12', title: '资料证明人', items: [
      { key: 'certifierName', label: '以上资料证明人', kind: 'text', manualReason: noSource, sensitive: true },
      { key: 'certifierIden', label: '证明人身份', kind: 'text', manualReason: noSource },
      { key: 'certifierPhone', label: '联系电话', kind: 'text', manualReason: noSource, sensitive: true },
    ],
  },
  {
    key: 'other', domId: 'page-resume-sections13', title: '其他关键信息', items: [
      { key: 'supplement', label: '补充信息', kind: 'textarea', path: 'selfEvaluation' },
    ],
  },
]

const sectionByKey = new Map(sections.map(section => [section.key, section]))
const clean = (value: string | null | undefined) => (value || '').replace(/\s+/g, ' ').replace(/^[*＊\s]+|[*＊\s]+$/g, '').replace(/[：:]$/, '').trim()
const same = (left: string, right: string) => normalizeOptionText(left) === normalizeOptionText(right)

function documentOf(root: ScanRoot): Document {
  return root.nodeType === 9 ? root as Document : root.ownerDocument!
}

function scopeOf(root: ScanRoot): Document | HTMLElement {
  return root.nodeType === 9 ? root as Document : root as HTMLElement
}

function shown(element: Element | null | undefined): boolean {
  if (!element || !(element as HTMLElement).isConnected) return false
  const view = ownerWindow(element)
  for (let node: Element | null = element; node; node = node.parentElement) {
    const style = view.getComputedStyle(node)
    if (style.display === 'none' || style.visibility === 'hidden') return false
  }
  return (element as HTMLElement).offsetParent !== null || view.getComputedStyle(element).position === 'fixed'
}

function pointer(element: Element) {
  const view = ownerWindow(element)
  for (const type of ['mousedown', 'mouseup', 'click']) element.dispatchEvent(new view.MouseEvent(type, { bubbles: true, cancelable: true, view, button: 0 }))
}

function interactivePopup(node: Element): boolean {
  return shown(node) && !(node as HTMLElement).className.includes('-leave') && ownerWindow(node).getComputedStyle(node).pointerEvents !== 'none'
}

function visibleBy<T extends Element>(selector: string, document: Document): T | undefined {
  return Array.from(document.querySelectorAll<T>(selector)).find(interactivePopup)
}

/** 记录打开前的可见弹层，避免把上一步残留的弹层当成当前控件的弹层。 */
function popupsBefore(document: Document, selector: string): Set<Element> {
  return new Set(Array.from(document.querySelectorAll(selector)).filter(shown))
}

function popupAfter<T extends Element>(document: Document, selector: string, before: Set<Element>): T | undefined {
  return Array.from(document.querySelectorAll<T>(selector)).find(node => interactivePopup(node) && !before.has(node)) || visibleBy<T>(selector, document)
}

/** 页面级弹层统一用 body 指针事件关闭；Escape 在日期面板深层状态下无效。 */
function closePopups(document: Document) {
  const view = ownerWindow(document.body)
  for (const type of ['mousedown', 'mouseup', 'click']) document.body.dispatchEvent(new view.MouseEvent(type, { bubbles: true, cancelable: true, view, button: 0 }))
  const active = document.activeElement as HTMLElement | null
  active?.blur?.()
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

/** 等待某个节点真正出现并返回它；弹层选项在可见后的下一帧才渲染完成。 */
async function untilNode<T extends Element>(node: Node, read: () => T | undefined, timeout: number, signal: AbortSignal): Promise<T | undefined> {
  const started = Date.now()
  for (;;) {
    if (signal.aborted) throw new Error('operation_cancelled')
    const found = read()
    if (found) return found
    if (Date.now() - started >= timeout) return undefined
    await pause(node, 60, signal)
  }
}

function sectionElement(root: ScanRoot, spec: SectionSpec): HTMLElement | undefined {
  return scopeOf(root).querySelector<HTMLElement>(`#${spec.domId}`) || undefined
}

function recordNodes(section: HTMLElement, spec: SectionSpec): HTMLElement[] {
  if (!spec.repeatable || !spec.recordSelector) return [section]
  return Array.from(section.querySelectorAll<HTMLElement>(spec.recordSelector)).filter(shown)
}

function subtitleOf(box: HTMLElement): string {
  return clean(box.querySelector<HTMLElement>('.subtitle, .subtitleBold')?.textContent)
}

function boxFor(scope: HTMLElement, spec: ItemSpec): HTMLElement | undefined {
  const wanted = clean(spec.matchLabel || spec.label)
  return Array.from(scope.querySelectorAll<HTMLElement>('.info_box')).find(box => subtitleOf(box) === wanted)
}

function addControlFor(section: HTMLElement, spec: SectionSpec): HTMLElement | undefined {
  const wanted = clean(spec.addLabel)
  const buttons = Array.from(section.querySelectorAll<HTMLElement>('button#add_btn')).filter(shown)
  if (spec.addScope === 'record') return buttons.at(-1)
  return buttons.find(button => clean(button.textContent) === wanted) || buttons.at(-1)
}

function resolveKind(box: HTMLElement, spec: ItemSpec): ControlKind {
  if (!spec.dynamicKind) return spec.kind
  return box.querySelector('.el-select') ? 'select' : 'text'
}

function controlFor(box: HTMLElement, spec: ItemSpec): Control {
  const kind = resolveKind(box, spec)
  return controlForKind(box, spec, kind)
}

function controlForKind(box: HTMLElement, spec: ItemSpec, kind: ControlKind): Control {
  if (kind === 'text') {
    // 输入框不能命中下拉、日期、级联和自研下拉内部的隐藏 input。
    const element = Array.from(box.querySelectorAll<HTMLInputElement>('input.el-input__inner'))
      .find(node => !node.closest('.el-select, .el-date-editor, .el-dropdown, .el-cascader'))
    return { element, trigger: element, container: element?.closest<HTMLElement>('.el-input') || undefined }
  }
  if (kind === 'textarea') {
    const element = box.querySelector<HTMLTextAreaElement>('textarea.el-textarea__inner') || undefined
    return { element, trigger: element }
  }
  if (kind === 'name_search') {
    const container = box.querySelector<HTMLElement>('div.select') || undefined
    const element = container?.querySelector<HTMLInputElement>('input.inp') || undefined
    return { element, trigger: container, container }
  }
  if (kind === 'select') {
    const container = box.querySelector<HTMLElement>('.el-select') || undefined
    return { element: container?.querySelector<HTMLInputElement>('input.el-input__inner') || undefined, trigger: container, container }
  }
  if (kind === 'dropdown') {
    const container = box.querySelector<HTMLElement>('.el-dropdown') || undefined
    const trigger = container?.querySelector<HTMLElement>('.el-dropdown-link') || container
    return { element: trigger, trigger, container }
  }
  if (kind === 'cascade') {
    const container = box.querySelector<HTMLElement>('.el-cascader') || undefined
    return { element: container?.querySelector<HTMLInputElement>('input.el-input__inner') || undefined, trigger: container, container }
  }
  if (kind === 'radio') {
    const element = box.querySelector<HTMLElement>('.el-radio') || undefined
    return { element, trigger: element, container: box.querySelector<HTMLElement>('.input_box') || box }
  }
  if (kind === 'checkbox') {
    const container = box.querySelector<HTMLElement>('.sofar_check, .el-checkbox') || undefined
    const element = container?.querySelector<HTMLInputElement>('input[type="checkbox"]') || undefined
    return { element, trigger: container, container }
  }
  const editors = Array.from(box.querySelectorAll<HTMLElement>('.el-date-editor'))
  const editor = editors[spec.part === 'end' ? 1 : 0] || editors[0]
  const element = editor?.querySelector<HTMLInputElement>('input.el-input__inner') || undefined
  return { element, trigger: editor, container: editor }
}

function pickerKind(container: HTMLElement | undefined): 'date' | 'year' | 'month' {
  const className = container?.className || ''
  if (/el-date-editor--year/.test(className)) return 'year'
  if (/el-date-editor--month/.test(className)) return 'month'
  return 'date'
}

function valueOf(unit: { control: Control; box: HTMLElement; kind: ControlKind }): string {
  const { control, box, kind: specKind } = unit
  const spec = { kind: specKind } as ItemSpec
  if (spec.kind === 'radio') return box.querySelector('.el-radio.is-checked') ? clean(box.querySelector('.el-radio.is-checked')?.textContent) : ''
  if (spec.kind === 'checkbox') return (control.element as HTMLInputElement | undefined)?.checked ? 'true' : ''
  if (spec.kind === 'dropdown') {
    const text = clean(control.element?.textContent)
    return !text || text === '请选择' || control.element?.querySelector('.place-select') ? '' : text
  }
  if (spec.kind === 'select') {
    const tags = Array.from(control.container?.querySelectorAll<HTMLElement>('.el-select__tags .el-tag') || []).map(tag => clean(tag.textContent))
    if (tags.length) return tags.join(',')
    return (control.element as HTMLInputElement | undefined)?.value.trim() || ''
  }
  return (control.element as HTMLInputElement | HTMLTextAreaElement | undefined)?.value.trim() || ''
}

function occupiedOf(unit: { control: Control; box: HTMLElement; kind: ControlKind }): boolean {
  if (unit.kind === 'checkbox') return !!(unit.control.element as HTMLInputElement | undefined)?.checked
  return valueOf(unit) !== ''
}

function editableOf(unit: { control: Control; box: HTMLElement; kind: ControlKind }): boolean {
  const { control, kind: specKind } = unit
  const spec = { kind: specKind } as ItemSpec
  const element = control.element as HTMLInputElement | HTMLTextAreaElement | undefined
  if (element && ('disabled' in element) && element.disabled) return false
  if (element?.getAttribute('type') === 'file') return false
  if (element && 'readOnly' in element && element.readOnly && (spec.kind === 'text' || spec.kind === 'textarea' || spec.kind === 'name_search')) return false
  if (control.container?.classList.contains('is-disabled')) return false
  if (control.trigger?.classList.contains('is-disabled')) return false
  return true
}

function optionsOf(unit: { control: Control; box: HTMLElement; kind: ControlKind }): PageOption[] {
  const { control, box, kind: specKind } = unit
  const spec = { kind: specKind } as ItemSpec
  const fromNodes = (nodes: HTMLElement[]) => nodes.flatMap((node, index) => {
    const label = clean(node.textContent)
    return label ? [{ id: `option-${index}`, label, value: label }] : []
  })
  if (spec.kind === 'select') return fromNodes(Array.from(control.container?.querySelectorAll<HTMLElement>('.el-select-dropdown .el-select-dropdown__item') || []))
  if (spec.kind === 'dropdown') return fromNodes(Array.from(control.container?.querySelectorAll<HTMLElement>('.el-dropdown-menu .el-dropdown-menu__item') || []))
  if (spec.kind === 'radio') return fromNodes(Array.from(box.querySelectorAll<HTMLElement>('.el-radio')))
  if (spec.kind === 'cascade') {
    const menu = control.container?.querySelector<HTMLElement>('.el-cascader__dropdown .el-cascader-menu')
    return fromNodes(Array.from(menu?.querySelectorAll<HTMLElement>('.el-cascader-node') || []))
  }
  return []
}

function controlTypeOf(spec: ItemSpec): FieldSnapshot['controlType'] {
  if (spec.kind === 'name_search') return 'text'
  if (spec.kind === 'dropdown') return 'select'
  if (spec.kind === 'date_year') return 'date'
  return spec.kind
}

function evidence(label: string, signals: string[], options: PageOption[]): NonNullable<FieldSnapshot['evidence']> {
  return { labelSource: 'adapter', labelCandidates: [{ source: 'adapter', text: label }], controlSignals: [...signals, `tencent:options:${options.length}`], confidence: 1 }
}

function moreContainerOf(box: HTMLElement): HTMLElement | undefined {
  return box.closest<HTMLElement>('.education_more') || undefined
}

function scan(root: ScanRoot): { units: Unit[]; fields: FieldSnapshot[]; groups: PageSnapshot['repeatableGroups']; sections: PageSnapshot['sections'] } {
  const units: Unit[] = []
  const fields: FieldSnapshot[] = []
  const groups: PageSnapshot['repeatableGroups'] = []
  const outputSections: PageSnapshot['sections'] = []
  for (const sectionSpec of sections) {
    const section = sectionElement(root, sectionSpec)
    if (!section || !shown(section)) continue
    outputSections.push({ sectionId: sectionSpec.key, label: sectionSpec.title, canonicalGroup: sectionSpec.canonicalGroup || null })
    const records = recordNodes(section, sectionSpec)
    if (sectionSpec.repeatable && sectionSpec.canonicalGroup) {
      const add = addControlFor(section, sectionSpec)
      groups.push({
        groupId: `tencent:${sectionSpec.key}`, sectionId: sectionSpec.key, label: sectionSpec.title,
        canonicalGroup: sectionSpec.canonicalGroup, recordCount: records.length,
        addButtonId: add ? `${addPrefix}:${sectionSpec.key}` : null,
      })
    }
    const collect = (scope: HTMLElement, record: HTMLElement, recordIndex: number, specs: ItemSpec[]) => {
      const raws = specs.flatMap(spec => {
        const box = boxFor(scope, spec)
        if (!box) return []
        const kind = resolveKind(box, spec)
        const control = controlForKind(box, spec, kind)
        if (!control.element) return []
        const more = moreContainerOf(box)
        return [{ spec, kind, box, control, moreCollapsed: !!more && !shown(more) }]
      })
      // 记录占用仅作结构证据，不阻止同序覆盖。
      const recordOccupied = !!sectionSpec.repeatable && raws.some(raw => occupiedOf(raw))
      for (const raw of raws) {
        const unit = { control: raw.control, box: raw.box, spec: raw.spec, kind: raw.kind, record, section, recordIndex, moreCollapsed: raw.moreCollapsed }
        const options = optionsOf(unit)
        const valueOccupied = occupiedOf(unit)
        const signals: string[] = []
        if (recordOccupied) signals.push(recordSignal)
        if (valueOccupied) signals.push(occupiedSignal)
        if (raw.moreCollapsed) signals.push(moreSignal)
        const fieldId = `tencent:${sectionSpec.key}:${recordIndex}:${raw.spec.key}`
        const field: FieldSnapshot = {
          fieldId, sectionId: sectionSpec.key, recordIndex, label: raw.spec.label,
          controlType: controlTypeOf({ ...raw.spec, kind: raw.kind }),
          placeholder: (raw.control.element as HTMLInputElement | undefined)?.getAttribute?.('placeholder') || '',
          name: raw.spec.key, ariaLabel: raw.control.element?.getAttribute?.('aria-label') || '',
          required: !!raw.box.querySelector('.subtitle.must'), currentValue: '', occupied: valueOccupied, options,
          editable: editableOf(unit), framePath: [], sensitive: !!raw.spec.sensitive, adapterId: 'element',
          evidence: evidence(raw.spec.label, signals, options),
        }
        units.push({ ...unit, field, sectionSpec })
        fields.push(field)
      }
    }
    for (const [recordIndex, record] of records.entries()) collect(record, record, recordIndex, sectionSpec.items)
    if (sectionSpec.extraItems?.length) collect(section, section, 0, sectionSpec.extraItems)
    if (sectionSpec.repeatable && sectionSpec.canonicalGroup) {
      const add = addControlFor(section, sectionSpec)
      if (add) {
        const fieldId = `${addPrefix}:${sectionSpec.key}`
        fields.push({
          fieldId, sectionId: sectionSpec.key, recordIndex: records.length, label: clean(add.textContent) || sectionSpec.addLabel || '添加记录',
          controlType: 'text', placeholder: '', name: sectionSpec.canonicalGroup, ariaLabel: '', required: false, currentValue: '', occupied: false,
          options: [], editable: true, framePath: [], sensitive: false, semanticRole: 'add_record', adapterId: 'element',
          evidence: evidence(clean(add.textContent) || sectionSpec.addLabel || '添加记录', ['tencent:add_record'], []),
        })
      }
    }
  }
  return { units, fields, groups, sections: outputSections }
}

function capture(root: ScanRoot, signal?: AbortSignal): PageSnapshot {
  const result = scan(root)
  if (signal) captureEdits(root, signal, result.units, unit => unit.control.container || unit.control.trigger || unit.control.element)
  const document = documentOf(root)
  return {
    snapshotVersion: 1,
    capturedAt: new Date().toISOString(),
    page: { platform: 'tencent', url: document.URL, hostname: new URL(document.URL).hostname, title: document.title },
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

const levelTargets: Record<string, string> = {
  本科: '本科', 学士: '本科', 硕士: '硕士研究生', 硕士研究生: '硕士研究生', 博士: '博士研究生', 博士研究生: '博士研究生',
  大专: '大专', 专科: '大专', 高中: '高中',
}
const idTypeTargets: Record<string, string> = {
  居民身份证: '中国-居民身份证', 中国居民身份证: '中国-居民身份证', 身份证: '中国-居民身份证', 护照: '护照', 其他: '其他',
  港澳永久身份证: '中国-港澳永久身份证', 中国港澳永久身份证: '中国-港澳永久身份证', 台胞证: '中国-台胞证', 中国台胞证: '中国-台胞证',
  港澳非永久身份证: '中国-港澳非永久身份证', 中国港澳非永久身份证: '中国-港澳非永久身份证',
}
const awardTypeTargets: Record<string, string> = { 奖学金: '奖学金', 竞赛: '竞赛获奖', 竞赛获奖: '竞赛获奖', 竞赛类: '竞赛获奖', 其他: '其他' }
const foreignLevels = ['CET-4', 'CET-6', 'TOEFL', 'GRE', 'GMAT', 'IELTS', 'TEM', 'SAT', 'ACT', 'CERF']
const rankOptions = ['前5%', '前10%', '前20%', '其他']

function rankingTarget(value: string): string | undefined {
  const text = value.replace(/\s+/g, '')
  if (rankOptions.includes(text)) return text
  const percent = /^前?(\d+)%$/.exec(text)
  if (percent && ['5', '10', '20'].includes(percent[1])) return `前${percent[1]}%`
  return undefined
}

function foreignLevelFact(profile: Profile): { level: string; score?: string; source: FillAction['source'] } | undefined {
  const rows = profile.languages.flatMap(row => {
    const candidates = [row.certificate, row.name].map(value => value.replace(/[\s-]/g, '').toUpperCase())
    const match = foreignLevels.find(level => candidates.includes(level.replace(/[\s-]/g, '').toUpperCase()))
    return match ? [{ row, level: match }] : []
  })
  if (rows.length !== 1) return undefined
  const { row, level } = rows[0]
  return { level, score: row.score.trim() || undefined, source: { type: 'derived', path: 'derived.foreignLanguage', inputPaths: ['languages[].certificate', 'languages[].name', 'languages[].score'], recordIds: [row.id] } }
}

/** 页面 GPA 输入框在 input 事件里重写取值：只留数字和点、最多两位小数、0 会被清空、整数部分最多三位。 */
function pageNumber(value: string): string {
  const stripped = value.replace(/[^\d.]+/g, '').replace(/^0+(\d)/, '$1').replace(/^\./, '0.')
  const matched = stripped.match(/^\d*(\.?\d{0,2})/)
  const result = matched ? matched[0] : ''
  if (!result || Number(result) === 0) return ''
  if (Number(result) > 999) {
    const [integer, decimal] = result.split('.')
    return decimal ? `${integer.slice(0, 3)}.${decimal}` : integer.slice(0, 3)
  }
  return result
}

function roundToPagePrecision(value: string): string | undefined {
  const numeric = Number(value)
  if (!Number.isFinite(numeric)) return undefined
  return String(Number(numeric.toFixed(2)))
}

/** Web 简历里的 GPA 常写成「3.8/4.0」，拆成页面要求的绩点与满绩绩点；无法解析时保持人工。 */
function gpaFacts(profile: Profile, recordIndex: number): { gpa: string; gpaBase?: string; source: FillAction['source'] } | undefined {
  const fact = factText(profile, 'education[].gpa', recordIndex)
  if (!fact) return undefined
  const text = fact.text.trim()
  const pair = /^(\d+(?:\.\d+)?)\s*[/／]\s*(\d+(?:\.\d+)?)$/.exec(text)
  const rawGpa = pair ? pair[1] : /^\d+(?:\.\d+)?$/.test(text) ? text : undefined
  if (!rawGpa) return undefined
  const gpa = roundToPagePrecision(rawGpa)
  if (!gpa || pageNumber(gpa) !== gpa) return undefined
  const gpaBase = pair ? roundToPagePrecision(pair[2]) : undefined
  if (pair && (!gpaBase || pageNumber(gpaBase) !== gpaBase)) return undefined
  return {
    gpa,
    gpaBase,
    source: { type: 'derived', path: 'education[].gpa', inputPaths: ['education[].gpa'], ...(fact.source.recordIds ? { recordIds: fact.source.recordIds } : {}) },
  }
}

function optionExists(field: FieldSnapshot, target: string): boolean {
  return !field.options.length || field.options.some(option => same(option.label, target))
}

/** 页面显式提供「其他/其它」候选时返回它，用于无法精确匹配时的兜底。 */
function otherOption(field: FieldSnapshot): string | undefined {
  return field.options.find(option => /^(其他|其它)$/.test(clean(option.label)))?.label
}

function plan(snapshot: PageSnapshot, profile: Profile): FillPlan {
  const actions: FillAction[] = []
  const manualFields: FillPlan['manualFields'] = []
  const manual = (field: FieldSnapshot, reason: string) => manualFields.push({ fieldId: field.fieldId, reason })
  if (snapshot.page.platform !== 'tencent' || !isResumeUrl(snapshot.page.url)) return { status: 'values_ready', modelMode: 'rules', actions, manualFields }
  const push = (field: FieldSnapshot, type: FillAction['type'], value: FillAction['value'], source: FillAction['source'], mappingTier?: FillAction['mappingTier']) => {
    const groupId = sectionByKey.get(field.sectionId)?.canonicalGroup ? `tencent:${field.sectionId}` : undefined
    actions.push({ actionId: `fill:${field.fieldId}`, fieldId: field.fieldId, type, value, source, confidence: 1, recordIndex: field.recordIndex, ...(mappingTier ? { mappingTier } : {}), ...(groupId ? { groupId } : {}) })
  }
  for (const field of snapshot.fields) {
    if (field.semanticRole) continue
    const sectionSpec = sectionByKey.get(field.sectionId)
    const spec = sectionSpec?.items.find(item => item.key === field.name) || sectionSpec?.extraItems?.find(item => item.key === field.name)
    if (!sectionSpec || !spec) { manual(field, 'unsupported_control'); continue }
    if (!field.editable) { manual(field, 'not_editable'); continue }
    if (spec.manualReason) { manual(field, spec.manualReason); continue }
    const group = sectionSpec.canonicalGroup
    if (group && field.recordIndex >= profile[group].length) { manual(field, 'no_profile_record'); continue }
    if (spec.transform === 'ongoing') {
      const raw = factText(profile, spec.path, field.recordIndex)?.text || ''
      if (!raw) manual(field, 'missing_confirmed_fact')
      else if (/^(?:至今|现在|present|now)$/i.test(raw)) push(field, 'choose_checkbox', 'true', { type: 'derived', path: spec.path!, inputPaths: [spec.path!] })
      else manual(field, 'not_applicable')
      continue
    }
    if (spec.transform === 'gpa' || spec.transform === 'gpaBase') {
      const facts = gpaFacts(profile, field.recordIndex)
      const value = facts?.[spec.transform]
      if (!facts || !value) { manual(field, spec.transform === 'gpa' ? 'gpa_value_not_page_safe' : noSource); continue }
      push(field, 'set_text', value, facts.source)
      continue
    }
    if (spec.transform === 'foreignLevel') {
      const fact = foreignLevelFact(profile)
      if (!fact) { manual(field, 'missing_confirmed_fact'); continue }
      if (spec.kind === 'dropdown') {
        if (!optionExists(field, fact.level)) { manual(field, 'page_option_not_found'); continue }
        push(field, 'select_option', fact.level, fact.source)
      } else {
        if (!fact.score) { manual(field, 'missing_confirmed_fact'); continue }
        push(field, 'set_text', fact.score, fact.source)
      }
      continue
    }
    if (spec.kind === 'cascade') {
      const province = factText(profile, `${spec.path}.province`, field.recordIndex)?.text || ''
      const city = factText(profile, `${spec.path}.city`, field.recordIndex)?.text || ''
      const district = factText(profile, `${spec.path}.district`, field.recordIndex)?.text || ''
      if (!province || !city) { manual(field, 'cascade_path_unresolved'); continue }
      if (field.options.length && !field.options.some(option => same(option.label, '中国大陆'))) { manual(field, 'cascade_path_unresolved'); continue }
      const source = factText(profile, `${spec.path}.province`, field.recordIndex)?.source || { type: 'profile' as const, path: spec.path! }
      // 直辖市的第三级可能是区县而不是城市，最后一级按「城市｜区县」顺序尝试。
      push(field, 'select_option', ['中国大陆', province, [city, district].filter(Boolean).join('|')], source)
      continue
    }
    if (spec.kind === 'date' || spec.kind === 'date_year') {
      const fact = factText(profile, spec.path, field.recordIndex)
      if (!fact) {
        // 结束时间为空时由「至今」复选框表达，不写结束日期。
        manual(field, spec.part === 'end' && sectionSpec.canonicalGroup !== 'education' ? 'not_applicable' : 'missing_confirmed_fact')
        continue
      }
      const target = projectCalendarDate(fact.text, spec.kind === 'date_year' ? 'year' : 'date')
      if (!target) { manual(field, 'date_precision_insufficient'); continue }
      push(field, 'set_date', target, fact.source)
      continue
    }
    const fact = factText(profile, spec.path, field.recordIndex)
    if (!fact) { manual(field, 'missing_confirmed_fact'); continue }
    if (sectionSpec.canonicalGroup === 'education' && (spec.key === 'college' || spec.key === 'major')) {
      const level = factText(profile, 'education[].level', field.recordIndex)
      if (level && levelTargets[level.text] === '高中') { manual(field, 'field_hidden_for_level'); continue }
    }
    if (spec.transform === 'level') {
      const target = levelTargets[fact.text]
      if (!target || !optionExists(field, target)) { manual(field, 'page_option_not_found'); continue }
      push(field, 'select_option', target, fact.source)
      continue
    }
    if (spec.transform === 'idType') {
      const target = idTypeTargets[fact.text]
      if (!target || !optionExists(field, target)) { manual(field, 'page_option_not_found'); continue }
      push(field, 'select_option', target, fact.source)
      continue
    }
    if (spec.transform === 'ranking') {
      const fallbackFact = factText(profile, 'education[].majorRanking', field.recordIndex)
      const raw = fact.text || fallbackFact?.text || ''
      const labels = field.options.map(option => option.label).filter(Boolean)
      if (labels.length) {
        const bucket = matchRankingBucket(raw, labels)
        if (bucket) { push(field, 'select_option', bucket.value, fact.source, bucket.tier); continue }
      } else {
        const target = rankingTarget(raw)
        if (target && optionExists(field, target)) { push(field, 'select_option', target, fact.source); continue }
      }
      manual(field, 'page_option_not_found')
      continue
    }
    if (spec.transform === 'awardType') {
      const other = otherOption(field)
      const target = awardTypeTargets[fact.text]
      if (target && optionExists(field, target)) { push(field, 'select_option', target, fact.source); continue }
      // 获奖类型不是身份/学历事实；页面提供「其他」时可以落到「其他」。
      if (other) { push(field, 'select_option', other, { type: 'derived', path: spec.path!, inputPaths: [spec.path!] }); continue }
      manual(field, 'page_option_not_found')
      continue
    }
    if (spec.transform === 'awardName') {
      if (field.controlType === 'select' && !optionExists(field, fact.text)) { manual(field, 'award_name_option_missing'); continue }
      push(field, field.controlType === 'select' ? 'select_option' : 'set_text', fact.text, fact.source)
      continue
    }
    if (spec.kind === 'select' || spec.kind === 'dropdown') {
      if (!optionExists(field, fact.text)) { manual(field, 'page_option_not_found'); continue }
      push(field, 'select_option', fact.text, fact.source)
      continue
    }
    if (spec.kind === 'radio') {
      if (!optionExists(field, fact.text)) { manual(field, 'page_option_not_found'); continue }
      push(field, 'choose_radio', fact.text, fact.source)
      continue
    }
    if (/\r/.test(fact.text) || (spec.kind !== 'textarea' && /\n/.test(fact.text))) { manual(field, 'unsupported_control'); continue }
    push(field, 'set_text', fact.text, fact.source)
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
  const recordTasks = snapshot.repeatableGroups.map(group => ({ groupId: group.groupId, canonicalGroup: group.canonicalGroup, targetCount: profile[group.canonicalGroup].length }))
  return { status: 'values_ready', modelMode: 'rules', actions, manualFields, recordTasks }
}

function resolved(root: ScanRoot, fieldId: string): Unit | undefined {
  return scan(root).units.find(unit => unit.field.fieldId === fieldId)
}

function optionNode(nodes: HTMLElement[], label: string): HTMLElement | undefined {
  const target = clean(label)
  const optionLabel = (node: HTMLElement) => clean(node.getAttribute('label') || node.getAttribute('title') || node.textContent)
  const exact = nodes.filter(node => optionLabel(node) === target)
  if (exact.length === 1) return exact[0]
  const normalized = nodes.filter(node => same(optionLabel(node), target))
  return normalized.length === 1 ? normalized[0] : undefined
}

async function ensureMoreVisible(unit: Unit, signal: AbortSignal) {
  const more = moreContainerOf(unit.box)
  if (!more || shown(more)) return
  const button = Array.from(unit.record.querySelectorAll<HTMLElement>('button')).find(node => clean(node.textContent) === '更多' && shown(node))
  if (!button) throw new Error('education_more_not_expanded')
  pointer(button)
  if (!await until(unit.box, () => shown(more), 1500, signal)) throw new Error('education_more_not_expanded')
}

async function chooseSelect(unit: Unit, values: string[], signal: AbortSignal) {
  const document = documentOf(unit.box)
  let before = popupsBefore(document, '.el-select-dropdown')
  const open = async () => {
    closePopups(document)
    await pause(unit.box, 80, signal)
    before = popupsBefore(document, '.el-select-dropdown')
    pointer(unit.control.trigger?.querySelector('input') || unit.control.trigger || unit.box)
    if (!await until(unit.box, () => !!popupAfter<HTMLElement>(document, '.el-select-dropdown', before), 1800, signal)) throw new Error('popup_not_opened')
  }
  for (const [index, value] of values.entries()) {
    if (index === 0 || !popupAfter<HTMLElement>(document, '.el-select-dropdown', before)) await open()
    // 选项在弹层可见后的下一帧才渲染完成，必须等目标候选真正出现。
    const node = await untilNode(unit.box, () => {
      const dropdown = popupAfter<HTMLElement>(document, '.el-select-dropdown', before)
      return optionNode(Array.from(dropdown?.querySelectorAll<HTMLElement>('.el-select-dropdown__item') || []).filter(shown), value)
    }, 1800, signal)
    if (!node) { closePopups(document); throw new Error('page_option_not_found') }
    node.scrollIntoView({ block: 'nearest' })
    pointer(node)
    await pause(unit.box, 260, signal)
  }
  if (!await until(unit.box, () => !popupAfter<HTMLElement>(document, '.el-select-dropdown', before), 1200, signal)) {
    closePopups(document)
    throw new Error('popup_not_closed')
  }
}

async function chooseDropdown(unit: Unit, value: string, signal: AbortSignal) {
  const document = documentOf(unit.box)
  closePopups(document)
  await pause(unit.box, 80, signal)
  const before = popupsBefore(document, '.el-dropdown-menu')
  pointer(unit.control.trigger || unit.box)
  if (!await until(unit.box, () => !!popupAfter<HTMLElement>(document, '.el-dropdown-menu', before), 1800, signal)) throw new Error('popup_not_opened')
  const node = await untilNode(unit.box, () => {
    const menu = popupAfter<HTMLElement>(document, '.el-dropdown-menu', before)
    return optionNode(Array.from(menu?.querySelectorAll<HTMLElement>('.el-dropdown-menu__item') || []).filter(shown), value)
  }, 1800, signal)
  if (!node) { closePopups(document); throw new Error('page_option_not_found') }
  pointer(node)
  if (!await until(unit.box, () => !popupAfter<HTMLElement>(document, '.el-dropdown-menu', before), 1200, signal)) {
    closePopups(document)
    throw new Error('popup_not_closed')
  }
  await pause(unit.box, 120, signal)
}

async function chooseCascade(unit: Unit, values: string[], signal: AbortSignal) {
  const document = documentOf(unit.box)
  closePopups(document)
  await pause(unit.box, 80, signal)
  const before = popupsBefore(document, '.el-cascader__dropdown')
  pointer(unit.control.trigger?.querySelector('input') || unit.control.trigger || unit.box)
  if (!await until(unit.box, () => !!popupAfter<HTMLElement>(document, '.el-cascader__dropdown', before), 1800, signal)) throw new Error('popup_not_opened')
  for (const [index, value] of values.entries()) {
    // 只把已经渲染出节点的菜单算作有效层级，避免选中空菜单。
    const menusWithNodes = () => Array.from(popupAfter<HTMLElement>(document, '.el-cascader__dropdown', before)?.querySelectorAll<HTMLElement>('.el-cascader-menu') || [])
      .filter(menu => shown(menu) && menu.querySelector('.el-cascader-node'))
    // 按层级取菜单，不能取最后一个：克隆或历史状态下更深的菜单可能已经有候选。
    const candidates = value.split('|').map(part => part.trim()).filter(Boolean)
    const node = await untilNode(unit.box, () => {
      const menu = menusWithNodes()[index]
      const nodes = Array.from(menu?.querySelectorAll<HTMLElement>('.el-cascader-node') || []).filter(shown)
      for (const candidate of candidates) {
        const found = optionNode(nodes, candidate)
        if (found) return found
      }
      return undefined
    }, 1800, signal)
    if (!node) { closePopups(document); throw new Error('page_option_not_found') }
    node.scrollIntoView({ block: 'nearest' })
    pointer(node.querySelector('.el-cascader-node__label') || node)
    await pause(unit.box, 280, signal)
    if (index < values.length - 1 && !await until(unit.box, () => menusWithNodes().length > index + 1, 1200, signal)) {
      closePopups(document)
      throw new Error('page_option_not_found')
    }
  }
  if (!await until(unit.box, () => !popupAfter<HTMLElement>(document, '.el-cascader__dropdown', before), 1200, signal)) {
    closePopups(document)
    throw new Error('popup_not_closed')
  }
}

const chineseMonth = ['一月', '二月', '三月', '四月', '五月', '六月', '七月', '八月', '九月', '十月', '十一月', '十二月']

async function chooseDate(unit: Unit, value: string, signal: AbortSignal) {
  const input = unit.control.element as HTMLInputElement
  const document = documentOf(unit.box)
  const kind = pickerKind(unit.control.container)
  closePopups(document)
  await pause(unit.box, 80, signal)
  const before = popupsBefore(document, '.el-picker-panel')
  // 日期面板由输入框的 focus 事件打开；后台标签页没有文档焦点，必须显式派发 focus。
  const view = ownerWindow(input)
  input.focus()
  input.dispatchEvent(typeof view.FocusEvent === 'function' ? new view.FocusEvent('focus', { bubbles: false }) : new view.Event('focus'))
  pointer(input)
  if (!await until(unit.box, () => !!popupAfter<HTMLElement>(document, '.el-picker-panel', before), 1800, signal)) throw new Error('popup_not_opened')
  const panel = () => popupAfter<HTMLElement>(document, '.el-picker-panel', before)
  const yearCell = () => Array.from(panel()?.querySelectorAll<HTMLElement>('.el-year-table td') || []).filter(shown).find(cell => clean(cell.textContent) === value.split('-')[0])
  if (kind === 'year') {
    for (let step = 0; step < 12 && !yearCell(); step++) {
      const cells = Array.from(panel()?.querySelectorAll<HTMLElement>('.el-year-table td') || []).filter(shown)
      const first = Number(clean(cells[0]?.textContent))
      const button = panel()?.querySelector<HTMLElement>(Number(value.split('-')[0]) < first ? '.el-date-picker__prev-btn' : '.el-date-picker__next-btn')
      if (!button) throw new Error('date_out_of_range')
      pointer(button)
      await pause(unit.box, 160, signal)
    }
    const cell = yearCell()
    if (!cell || cell.classList.contains('disabled')) throw new Error('date_out_of_range')
    pointer(cell.querySelector('a') || cell)
    await pause(unit.box, 260, signal)
    return
  }
  const header = panel()?.querySelector<HTMLElement>('.el-date-picker__header-label')
  if (!header) throw new Error('date_panel_missing')
  pointer(header)
  if (!await until(unit.box, () => Array.from(panel()?.querySelectorAll<HTMLElement>('.el-year-table td') || []).some(shown), 1500, signal)) throw new Error('date_panel_missing')
  for (let step = 0; step < 12 && !yearCell(); step++) {
    const cells = Array.from(panel()?.querySelectorAll<HTMLElement>('.el-year-table td') || []).filter(shown)
    const first = Number(clean(cells[0]?.textContent))
    const button = Array.from(panel()?.querySelectorAll<HTMLElement>(Number(value.split('-')[0]) < first ? '.el-date-picker__prev-btn' : '.el-date-picker__next-btn') || []).find(shown)
    if (!button) throw new Error('date_out_of_range')
    pointer(button)
    await pause(unit.box, 160, signal)
  }
  const year = yearCell()
  if (!year) throw new Error('date_out_of_range')
  pointer(year.querySelector('a') || year)
  await pause(unit.box, 220, signal)
  // 月表和日表都在点击后的下一帧渲染，必须等待目标单元格真正出现。
  const month = await untilNode(unit.box, () => Array.from(panel()?.querySelectorAll<HTMLElement>('.el-month-table td') || []).filter(shown)
    .find(cell => clean(cell.textContent) === chineseMonth[Number(value.split('-')[1]) - 1]), 1800, signal)
  if (!month) throw new Error('date_panel_missing')
  pointer(month.querySelector('a') || month)
  await pause(unit.box, 220, signal)
  const day = await untilNode(unit.box, () => Array.from(panel()?.querySelectorAll<HTMLElement>('.el-date-table td') || []).filter(shown)
    .find(cell => !cell.classList.contains('prev-month') && !cell.classList.contains('next-month') && clean(cell.textContent) === String(Number(value.split('-')[2]))), 1800, signal)
  if (!day) throw new Error('date_out_of_range')
  pointer(day.querySelector('span') || day)
  if (!await until(unit.box, () => !panel(), 1200, signal)) {
    closePopups(document)
    throw new Error('popup_not_closed')
  }
  await pause(unit.box, 120, signal)
}

async function chooseRadio(unit: Unit, value: string, signal: AbortSignal) {
  const nodes = Array.from(unit.box.querySelectorAll<HTMLElement>('.el-radio')).filter(shown)
  const node = optionNode(nodes, value)
  if (!node) throw new Error('page_option_not_found')
  pointer(node.querySelector('.el-radio__inner') || node)
  await pause(unit.box, 220, signal)
}

async function chooseCheckbox(unit: Unit, want: boolean, signal: AbortSignal) {
  const input = unit.control.element as HTMLInputElement
  if (input.checked !== want) pointer(unit.control.trigger?.querySelector('.el-checkbox__inner') || unit.control.trigger || input)
  await pause(unit.box, 220, signal)
}

async function addRecord(root: ScanRoot, action: FillAction, signal: AbortSignal) {
  const sectionKey = action.fieldId.startsWith(`${addPrefix}:`) ? action.fieldId.slice(addPrefix.length + 1) : ''
  const sectionSpec = sectionByKey.get(sectionKey)
  const section = sectionSpec ? sectionElement(root, sectionSpec) : undefined
  if (!sectionSpec || !section) return { status: 'failed' as const, verified: false, reason: 'add_precondition_failed' }
  const before = recordNodes(section, sectionSpec).length
  if (action.recordIndex !== before) return { status: 'failed' as const, verified: false, reason: 'add_precondition_failed' }
  const button = addControlFor(section, sectionSpec)
  if (!button) return { status: 'failed' as const, verified: false, reason: 'record_add_unavailable' }
  pointer(button)
  const grew = await until(button, () => recordNodes(section, sectionSpec).length > before, 3000, signal)
  if (!grew) return { status: 'failed' as const, verified: false, reason: 'record_not_added' }
  return { status: 'filled' as const, verified: true, reason: 'verified' }
}

async function execute(root: ScanRoot, action: FillAction, signal: AbortSignal) {
  if (signal.aborted) return { status: 'failed' as const, verified: false, reason: 'operation_cancelled' }
  if (userEdited(root, action.fieldId, signal)) return { status: 'failed' as const, verified: false, reason: 'trusted_user_edit_before_write' }
  if (action.type === 'add_record') return addRecord(root, action, signal)
  const unit = resolved(root, action.fieldId)
  if (!unit || !unit.field.editable) return { status: 'failed' as const, verified: false, reason: 'unsafe_or_unavailable_control' }
  if (verify(root, action)) return { status: 'filled' as const, verified: true, reason: 'verified', ...(action.mappingTier ? { mappingTier: action.mappingTier } : {}) }
  const document = documentOf(unit.box)
  const text = ['text', 'textarea', 'name_search'].includes(unit.kind) ? unit.control.element as HTMLInputElement | HTMLTextAreaElement : undefined
  const original = text?.value
  const failure = (reason: string) => {
    if (userEdited(root, action.fieldId, signal)) return { status: 'failed' as const, verified: false, reason: 'trusted_user_edit_before_write' }
    if (original) {
      const live = resolved(root, action.fieldId)
      const input = live?.control.element
      if (live?.field.editable && (input instanceof HTMLInputElement || input instanceof HTMLTextAreaElement) && input.value !== original) {
        try { nativeWrite(input, original) } catch { /* 下方检查恢复结果 */ }
        if (input.value !== original) return { status: 'blocked' as const, verified: false, reason: 'rollback_unverified' }
      }
    }
    return { status: 'failed' as const, verified: false, reason }
  }
  try {
    await ensureMoreVisible(unit, signal)
    if (userEdited(root, action.fieldId, signal)) throw new Error('trusted_user_edit_before_write')
    const values = Array.isArray(action.value) ? action.value.map(String) : [String(action.value)]
    // 获奖类型写入后，奖项名称可能由输入框变成下拉；按执行时的真实控件形态选择动作。
    const type = unit.kind === 'select' && action.type === 'set_text' ? 'select_option'
      : (unit.kind === 'text' || unit.kind === 'name_search') && action.type === 'select_option' ? 'set_text'
      : action.type
    if (type === 'set_text' && (unit.kind === 'text' || unit.kind === 'textarea' || unit.kind === 'name_search')) {
      const element = unit.control.element as HTMLInputElement | HTMLTextAreaElement
      if (element.maxLength >= 0 && values[0].length > element.maxLength) throw new Error('unsupported_control')
      if (unit.spec.key === 'email' && element.tagName === 'INPUT') {
        const input = element as HTMLInputElement
        const original = input.value
        const view = ownerWindow(input)
        const setter = Object.getOwnPropertyDescriptor(view.HTMLInputElement.prototype, 'value')?.set
        if (!setter) throw new Error('native_setter_unavailable')
        input.focus()
        setter.call(input, values[0])
        input.dispatchEvent(new view.Event('input', { bubbles: true, composed: true }))
        await pause(unit.box, 120, signal)
        if (userEdited(root, action.fieldId, signal)) throw new Error('trusted_user_edit_before_write')
        if (unit.box.querySelector('.verify-tip') || document.querySelector('.el-message-box, .m-modal')) {
          setter.call(input, original)
          input.dispatchEvent(new view.Event('input', { bubbles: true, composed: true }))
          throw new Error('email_verification_required')
        }
        input.dispatchEvent(new view.Event('change', { bubbles: true, composed: true }))
        input.blur()
      } else nativeWrite(element, values[0])
      if (unit.spec.key === 'email' && (unit.box.querySelector('.verify-tip') || document.querySelector('.el-message-box, .m-modal'))) throw new Error('email_verification_required')
    } else if (type === 'select_option' && unit.kind === 'select') {
      await chooseSelect(unit, values, signal)
    } else if (type === 'select_option' && unit.kind === 'dropdown') {
      await chooseDropdown(unit, values[0], signal)
    } else if (type === 'select_option' && unit.kind === 'cascade') {
      await chooseCascade(unit, values, signal)
    } else if (type === 'set_date' && (unit.kind === 'date' || unit.kind === 'date_year')) {
      await chooseDate(unit, values[0], signal)
    } else if (type === 'choose_radio' && unit.kind === 'radio') {
      await chooseRadio(unit, values[0], signal)
    } else if (type === 'choose_checkbox' && unit.kind === 'checkbox') {
      await chooseCheckbox(unit, values[0] === 'true', signal)
    } else throw new Error('unsupported_action')
    closePopups(document)
    await pause(unit.box, 160, signal)
    if (verify(root, action)) {
      return { status: 'filled' as const, verified: true, reason: 'verified', ...(action.mappingTier ? { mappingTier: action.mappingTier } : {}) }
    }
    return failure('readback_mismatch')
  } catch (error) {
    closePopups(document)
    const reason = error instanceof Error ? error.message : 'write_failed'
    if (reason === 'email_verification_required') return { status: 'blocked' as const, verified: false, reason }
    return failure(reason)
  }
}

function verify(root: ScanRoot, action: FillAction): boolean {
  if (action.type === 'add_record') {
    const sectionKey = action.fieldId.startsWith(`${addPrefix}:`) ? action.fieldId.slice(addPrefix.length + 1) : ''
    const sectionSpec = sectionByKey.get(sectionKey)
    const section = sectionSpec ? sectionElement(root, sectionSpec) : undefined
    return !!section && recordNodes(section, sectionSpec!).length >= (action.recordIndex || 0) + 1
  }
  const unit = resolved(root, action.fieldId)
  if (!unit) return false
  const values = Array.isArray(action.value) ? action.value.map(String) : [String(action.value)]
  if (unit.kind === 'checkbox') return valueOf(unit) === values[0]
  if (unit.kind === 'radio') return same(valueOf(unit), values[0])
  if (unit.kind === 'cascade') {
    const current = normalizeOptionText(valueOf(unit))
    const head = values.slice(0, -1).every(part => current.includes(normalizeOptionText(part)))
    const last = values.at(-1)?.split('|').map(part => part.trim()).filter(Boolean) || []
    return head && last.some(part => current.includes(normalizeOptionText(part)))
  }
  if (unit.spec.transform === 'gpa' || unit.spec.transform === 'gpaBase') {
    const current = valueOf(unit)
    return current === values[0] || current === pageNumber(values[0])
  }
  if (unit.kind === 'select') {
    const current = valueOf(unit).split(',').map(part => part.trim()).filter(Boolean)
    return values.every(value => current.some(part => same(part, value) || sameRankingBucket(value, part)))
  }
  if (unit.kind === 'dropdown') return same(valueOf(unit), values[0])
  if (unit.kind === 'textarea') return sameConfirmedLines(valueOf(unit), values[0])
  return valueOf(unit) === values[0]
}

function isResumeUrl(value: string): boolean {
  try {
    const url = new URL(value)
    return url.origin === 'https://join.qq.com' && url.pathname === '/resumeedit.html'
  } catch { return false }
}

/** 腾讯校招简历专用适配器；URL 或结构不匹配时不降级到通用层。 */
export const tencentSiteAdapter: SiteAdapter = {
  platform: 'tencent',
  parser,
  /** 不启用逐次重采集：重新规划会把本轮已写入的记录判成「已有值」，只保留增栏后的重采集。 */
  refreshAfterWrite: false,
  detect: root => {
    const document = documentOf(root)
    const basic = scopeOf(root).querySelector<HTMLElement>('#page-resume-sections2')
    const title = clean(basic?.querySelector('.send_title')?.textContent)
    const submit = Array.from(scopeOf(root).querySelectorAll<HTMLElement>('.send_bottom button')).some(button => clean(button.textContent) === '提交简历')
    return isResumeUrl(document.URL) && title === '基础信息' && submit
  },
  capture,
  plan,
  execute,
  verify,
}
