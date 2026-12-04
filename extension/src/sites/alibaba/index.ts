/** Alibaba Atlantis résumé: structural inventory and allowlisted native text only. */
import type { FieldSnapshot, FillAction, FillPlan, PageSnapshot, Profile } from '@recruitment/contracts'
import { resolveProfileFact } from '@recruitment/profile'
import { labelText, ownerWindow, visible, type ScanRoot } from '../../dom'
import { forbiddenControl } from '../../safety'
import type { SiteAdapter } from '../site-adapter'

const resumeUrl = 'https://campus-talent.alibaba.com/personal/resume'
const sections = [
  { sectionId: 'personalInfo', label: '个人信息', canonicalGroup: 'basic' },
  { sectionId: 'educationInfo', label: '教育信息', canonicalGroup: 'education' },
  { sectionId: 'experienceInfo', label: '经历信息', canonicalGroup: null },
  { sectionId: 'other', label: '其他信息', canonicalGroup: null },
] as const
const safeText = {
  'personalInfo:name': { path: 'basic.fullName', label: '姓名', type: 'text' },
  'personalInfo:email': { path: 'basic.email', label: '邮箱', type: 'text' },
  'other:otherInformation': { path: 'selfEvaluation', label: '自我评价或其它补充信息', type: 'textarea' },
} as const
const userOnly = new Set(['readonly', 'file', 'consent', 'captcha'])
const compound = '.next-select,.next-number-picker,.next-range-picker,[role="combobox"],[aria-expanded],[aria-haspopup]'
const occupied = 'alibaba:existing_value'
const siteLabels = new Set([
  '姓名', '国家/地区', '身份证号', '手机', '邮箱', '家庭所在城市', '学校所在城市',
  '学历', '时间', '学校全称', '所在院系', '专业类别', '专业', '实验室', '导师', 'GPA成绩',
  '是否获得国家奖学金', '该学历是否为交换生', '毕业时间', '研究方向', 'Github', '会议/期刊',
  '等级', '是否第一、二或通讯作者', '是否为主会论文', '语言能力', '公司或组织名称', '至今',
  '职位或职责', '工作描述', '大赛经历', '奖励与荣誉', '招聘信息来源',
])

type Rule = typeof safeText[keyof typeof safeText]
type Control = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
type Binding = { field: FieldSnapshot; element: Control | null; rule?: Rule }

function ruleFor(sectionId: string, id: string): Rule | undefined {
  const key = `${sectionId}:${id}` as keyof typeof safeText
  return Object.hasOwn(safeText, key) ? safeText[key] : undefined
}

function ownerDocument(root: ScanRoot) {
  return root.nodeType === 9 ? root as Document : root.ownerDocument!
}

function resumeForm(root: ScanRoot): Element | undefined {
  const url = new URL(ownerDocument(root).URL)
  if (`${url.origin}${url.pathname}` !== resumeUrl) return
  const forms = Array.from(root.querySelectorAll('.resume-form'))
  if (root.nodeType === 1 && (root as HTMLElement).matches('.resume-form')) forms.push(root as HTMLElement)
  if (forms.length !== 1 || !visible(forms[0])) return
  const form = forms[0]
  return sections.slice(0, 3).every(({ sectionId }) => {
    const matches = form.querySelectorAll(`:scope > #${sectionId}`)
    return matches.length === 1 && !!matches[0].querySelector('form.next-form .next-form-item-control')
  }) ? form : undefined
}

function classify(element: Control, sectionId: string): FieldSnapshot['controlType'] {
  if (element.id === 'fileMark' || element.type === 'file') return 'file'
  if (element.type === 'checkbox') return sectionId === 'other' ? 'consent' : 'checkbox'
  if (element.closest('.next-range-picker')) return 'date_range'
  if (element.closest('.next-number-picker')) return 'popup'
  const select = element.closest('.next-select')
  if (select) return select.classList.contains('next-has-search') ? 'search_select' : 'select'
  if (element.closest(compound) || element.matches(':disabled,[readonly]')) return 'readonly'
  if (element.tagName === 'TEXTAREA') return 'textarea'
  if (element.tagName === 'INPUT' && ['text', 'email'].includes(element.type)) return 'text'
  return 'readonly'
}

function bindings(root: ScanRoot): Binding[] {
  const form = resumeForm(root)
  if (!form) return []
  const output: Binding[] = []
  const compounds = new Set<Element>()
  const idCounts = new Map<string, number>()
  for (const node of form.querySelectorAll('[id]')) idCounts.set(node.id, (idCounts.get(node.id) || 0) + 1)
  for (const element of form.querySelectorAll<Control>('input,textarea,select')) {
    if (element.type === 'hidden' || !visible(element)) continue
    const sectionId = element.closest('#personalInfo,#educationInfo,#experienceInfo')?.id || 'other'
    const row = element.closest('.next-form-item')
    const phone = sectionId === 'personalInfo' && !!row?.querySelector('[id="mobile"]')
    const type = phone ? 'popup' : classify(element, sectionId)
    const owner = element.closest('.next-range-picker') || (phone ? row : null)
    if (owner && compounds.has(owner)) continue
    if (owner) compounds.add(owner)

    const rowLabel = row?.querySelector(':scope > .next-form-item-label > label')
    const labels = [...(element.labels || [])]
    const nativeLabel = labels.length === 1 ? labels[0] : undefined
    const sourceLabel = nativeLabel || rowLabel
    const label = sourceLabel ? labelText(sourceLabel).replace(/^\*\s*|[：:]$/g, '').trim() : ''
    const candidate = ruleFor(sectionId, element.id)
    const labelMatches = candidate?.path === 'selfEvaluation'
      ? /^其它/.test(label) && element.getAttribute('placeholder') === '请输入自我评价或其它补充信息'
      : candidate?.label === label
    const nativeInput = candidate && candidate.type === type && nativeLabel === rowLabel && !!nativeLabel && labelMatches
      && element.matches('.next-form-item-control > .next-input > :is(input,textarea)')
      && !element.hasAttribute('role') && !element.closest(compound)
      && !element.closest('[inert],[aria-disabled="true"],[aria-readonly="true"]')
      && !forbiddenControl(element, candidate.label)
      && idCounts.get(element.id) === 1
    const rule = nativeInput ? candidate : undefined
    const fieldLabel = rule?.label || (type === 'file' ? '简历附件' : type === 'consent' ? '声明或同意（需本人处理）'
      : element.id === 'otherInformation' ? safeText['other:otherInformation'].label
        : element.id.endsWith('.languageRank') ? '语言等级' : siteLabels.has(label) ? label : '未标注控件')
    const fieldId = rule ? `alibaba:${sectionId}:${element.id}` : `alibaba:${sectionId}:manual:${output.length}`
    output.push({ element, rule, field: {
      fieldId, sectionId, label: fieldLabel, recordIndex: 0, controlType: type,
      // Keep values and arbitrary input attributes out of the snapshot. Only expose occupancy for write candidates.
      placeholder: '', name: rule ? element.id : '', ariaLabel: '', currentValue: '', options: [], framePath: [],
      required: element.hasAttribute('required') || !!sourceLabel?.hasAttribute('required'),
      editable: !userOnly.has(type) && !element.matches(':disabled') && (!element.hasAttribute('readonly') || !!element.closest('.next-select,.next-range-picker')),
      sensitive: sectionId === 'personalInfo',
      evidence: rule ? { labelSource: 'native_label', labelCandidates: [{ source: 'native_label', text: fieldLabel }],
        controlSignals: element.value !== '' ? [occupied] : [], confidence: 1 } : undefined,
    } })
    if (output.length >= 1000) break
  }
  return output
}

/** Capture the read-only card state without reading preview text or treating it as editable. */
function previewBindings(root: ScanRoot): Binding[] {
  const form = resumeForm(root)
  if (!form) return []
  const output: Binding[] = []
  const seen = new Set<string>()
  for (const row of form.querySelectorAll('.next-form-item')) {
    const control = row.querySelector(':scope > .next-form-item-control > .next-form-preview, :scope > .next-form-item-control > .next-input-textarea, :scope > .next-form-item-control > .next-range-picker, :scope > .next-form-item-control > .next-select, :scope > .next-form-item-control > .next-checkbox, :scope > .next-form-item-control > .next-checkbox-group')
    const labelNode = row.querySelector(':scope > .next-form-item-label > label')
    const checkboxLabel = row.querySelector(':scope > .next-form-item-control .next-checkbox-label')
    if (!control && !checkboxLabel) continue
    const section = row.closest('#personalInfo,#educationInfo,#experienceInfo,#otherInfo,#attachmentUpload,#resumeUpload')
    const rawSection = section?.id || 'other'
    const sectionId = rawSection === 'otherInfo' || rawSection === 'attachmentUpload' || rawSection === 'resumeUpload' ? 'other' : rawSection
    const label = labelNode ? labelText(labelNode).replace(/^\*\s*|[：:]$/g, '').trim() : labelText(checkboxLabel || row).slice(0, 300)
    const element = control || checkboxLabel
    if (!element || !label) continue
    const identity = `${sectionId}:${(element as HTMLElement).id || label}:${output.length}`
    if (seen.has(identity)) continue
    seen.add(identity)
    const isConsent = !!checkboxLabel || !!row.querySelector('.next-checkbox-group')
    const type: FieldSnapshot['controlType'] = isConsent ? 'consent'
      : element.matches('.next-range-picker,.deep-range-picker') ? 'date_range'
        : element.matches('.next-select,[class*="select"]') ? 'select'
          : element.matches('textarea,.next-input-textarea') ? 'textarea' : 'readonly'
    output.push({ element: null, field: {
      fieldId: `alibaba:${sectionId}:preview:${output.length}`, sectionId, recordIndex: 0, label,
      controlType: type, placeholder: '', name: '', ariaLabel: '', required: row.querySelector('[required]') !== null,
      currentValue: '', options: [], editable: false, framePath: [], sensitive: sectionId === 'personalInfo',
      evidence: { labelSource: labelNode ? 'row_label' : 'none', labelCandidates: labelNode ? [{ source: 'row_label', text: label }] : [],
        controlSignals: ['preview_readonly'], confidence: 1 },
    } })
    if (output.length >= 1000) break
  }
  if (form.querySelector('#attachmentUpload,#resumeUpload')) {
    output.push({ element: null, field: {
      fieldId: 'alibaba:other:preview:attachment', sectionId: 'other', recordIndex: 0, label: '简历附件',
      controlType: 'file', placeholder: '', name: '', ariaLabel: '', required: false, currentValue: '', options: [],
      editable: false, framePath: [], sensitive: false,
      evidence: { labelSource: 'adapter', labelCandidates: [{ source: 'adapter', text: '简历附件' }], controlSignals: ['preview_readonly'], confidence: 1 },
    } })
  }
  return output
}

function capture(root: ScanRoot): PageSnapshot {
  const live = bindings(root)
  const editable = live.some(({ field }) => field.editable && !userOnly.has(field.controlType))
  const entries = editable ? live : previewBindings(root)
  const fields = entries.map(({ field }) => field)
  return {
    snapshotVersion: 1, capturedAt: new Date().toISOString(),
    page: { url: fields.length ? resumeUrl : 'about:blank', title: fields.length ? '阿里巴巴校园招聘' : '',
      hostname: fields.length ? 'campus-talent.alibaba.com' : '', platform: 'alibaba' },
    sections: sections.filter(({ sectionId }) => fields.some(field => field.sectionId === sectionId)),
    fields, repeatableGroups: [], iframes: [],
  }
}

function plan(snapshot: PageSnapshot, profile: Profile): FillPlan {
  const actions: FillAction[] = []
  const manualFields: FillPlan['manualFields'] = []
  for (const field of snapshot.fields) {
    const { fieldId, sectionId, name } = field
    const rule = ruleFor(sectionId, name)
    const manual = (reason: string) => manualFields.push({ fieldId, reason })
    if (!field.editable || userOnly.has(field.controlType)) { manual('user_only_control'); continue }
    if (snapshot.page.platform !== 'alibaba' || snapshot.page.url !== resumeUrl || !rule || field.controlType !== rule.type || field.label !== rule.label
      || fieldId !== `alibaba:${sectionId}:${name}` || field.evidence?.labelSource !== 'native_label') {
      manual('unsupported_control'); continue
    }
    if (field.evidence.controlSignals.includes(occupied)) { manual('existing_value_preserved'); continue }
    const fact = resolveProfileFact(profile, rule.path)
    if (!fact || typeof fact.value !== 'string' || !fact.value.trim()) { manual('missing_confirmed_fact'); continue }
    if (containsUnsupportedLineBreak(rule, fact.value)) { manual('unsupported_control'); continue }
    actions.push({ actionId: `fill:${fieldId}`, fieldId, type: 'set_text', value: fact.value, source: fact.source, confidence: 1 })
  }
  return { status: 'values_ready', modelMode: 'rules', actions, manualFields }
}

function actionBinding(root: ScanRoot, action: FillAction): Binding | undefined {
  if (action.type !== 'set_text' || action.source.type !== 'profile' || typeof action.value !== 'string' || !action.value.trim()) return
  const binding = bindings(root).find(({ field }) => field.fieldId === action.fieldId)
  return binding?.rule && binding.field.editable && action.source.path === binding.rule.path ? binding : undefined
}

function containsUnsupportedLineBreak(rule: Rule, value: string) {
  return /\r/.test(value) || (rule.type === 'text' && /\n/.test(value))
}

function verify(root: ScanRoot, action: FillAction): boolean {
  const element = actionBinding(root, action)?.element
  return !!element && element.value === action.value && element.validity.valid
}

function writeWithoutFocus(element: Control, value: string) {
  const win = ownerWindow(element)
  const prototype = element.tagName === 'TEXTAREA' ? win.HTMLTextAreaElement.prototype : win.HTMLInputElement.prototype
  const setter = Object.getOwnPropertyDescriptor(prototype, 'value')?.set
  if (!setter) throw new Error('native_setter_unavailable')
  setter.call(element, value)
  element.dispatchEvent(new win.Event('input', { bubbles: true, composed: true }))
  if (element.isConnected) element.dispatchEvent(new win.Event('change', { bubbles: true, composed: true }))
}

const failed = (reason: string) => ({ status: 'failed' as const, verified: false, reason })
const blocked = (reason: string) => ({ status: 'blocked' as const, verified: false, reason })

async function execute(root: ScanRoot, action: FillAction, signal: AbortSignal) {
  if (signal.aborted) return failed('operation_cancelled')
  const original = actionBinding(root, action)
  if (!original?.rule) return failed('unsafe_or_unavailable_control')
  const element = original.element as HTMLInputElement | HTMLTextAreaElement
  if (element.value !== '') return failed('existing_value_preserved')
  const value = action.value as string
  if ((element.maxLength >= 0 && value.length > element.maxLength) || containsUnsupportedLineBreak(original.rule, value)
    || (element.type === 'email' && value !== value.trim())) {
    return failed('unsupported_control')
  }
  // Await rerenders before readback, and never erase a differing value on a replacement node.
  const settle = () => new Promise<void>(resolve => ownerWindow(element).setTimeout(resolve, 100))
  let userEdited = false
  let ownDispatch = false
  const observeUserEdit = (event: Event) => {
    // Native events dispatched by this adapter are ignored; real or host-side edits are not.
    if (!ownDispatch || event.isTrusted) userEdited = true
  }
  element.addEventListener('beforeinput', observeUserEdit)
  element.addEventListener('input', observeUserEdit)
  element.addEventListener('change', observeUserEdit)
  try {
    try {
      ownDispatch = true
      writeWithoutFocus(element, value)
      ownDispatch = false
      await settle()
      if (!signal.aborted && !userEdited && verify(root, action)) return { status: 'filled' as const, verified: true, reason: 'verified' }
    } catch { /* Check whether a failed write changed the field before returning. */ }
    ownDispatch = false
    if (userEdited) return failed('existing_value_preserved')
    const reason = signal.aborted ? 'operation_cancelled' : 'readback_mismatch'
    const current = actionBinding(root, action)?.element
    if (current?.value === '') return failed(`${reason}:restored`)
    if (current === element && current.value === value) {
      try {
        ownDispatch = true
        writeWithoutFocus(element, '')
        ownDispatch = false
        await settle()
        if (userEdited) return failed('existing_value_preserved')
        const restored = actionBinding(root, action)?.element
        if (restored?.value === '') return failed(`${reason}:restored`)
      } catch { /* Do not retry writes when the state is uncertain. */ }
    }
    return blocked(`${reason}:rollback_unverified`)
  } finally {
    ownDispatch = false
    element.removeEventListener('beforeinput', observeUserEdit)
    element.removeEventListener('input', observeUserEdit)
    element.removeEventListener('change', observeUserEdit)
  }
}

/** Independent adapter for the verified Alibaba campus résumé route. */
export const alibabaSiteAdapter: SiteAdapter = {
  platform: 'alibaba', parser: 'alibaba-atlantis-v1',
  detect: root => !!resumeForm(root), capture, plan, execute, verify,
}
