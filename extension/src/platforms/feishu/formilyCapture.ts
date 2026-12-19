/** Capture Feishu's UD Formily ATSX variant using DOM capabilities, never tenant hostnames. */
import type { ScanRoot } from '../../dom'
import type {
  FeishuControlType,
  FeishuFieldBinding,
  FeishuFieldCapture,
  FeishuFieldLocator,
  FeishuPageCapture,
  FeishuSectionCapture,
  FeishuSectionKey,
} from './capture'

const repeatableKeys = new Set<FeishuSectionKey>([
  'education', 'work', 'internships', 'projects', 'portfolio', 'awards', 'entrepreneurship', 'languages',
])
const sensitivePattern = /姓名|手机|电话|邮箱|国籍|地区|证件|出生|性别|地址|微信|民族|籍贯|所在地|待遇|婚|emergency|email|phone|name|national/i
const titleAliases: Array<[FeishuSectionKey, string[]]> = [
  ['application', ['申请信息', 'application info', 'application']],
  ['resume_upload', ['简历', '附件简历', 'resume', 'resume attachment']],
  ['basic', ['基本信息', 'basic info', 'basic information']],
  ['education', ['教育经历', 'education']],
  ['work', ['工作经历', 'work experience', 'work']],
  ['internships', ['实习经历', 'internship experience', 'internships', 'internship']],
  ['projects', ['项目经历', 'project experience', 'projects', 'project']],
  ['portfolio', ['作品', 'portfolio', 'works']],
  ['awards', ['获奖', 'awards', 'award']],
  ['entrepreneurship', ['创业类经历', '创业经历', 'entrepreneurship', 'entrepreneurial experience']],
  ['languages', ['语言能力', 'languages', 'language']],
  ['self_evaluation', ['自我评价', 'self evaluation', 'self-evaluation', 'self introduction']],
  ['social', ['社交账号', 'social media', 'social accounts', 'social']],
]

function clean(value: string | null | undefined): string {
  return String(value ?? '').replace(/\s+/g, ' ').trim()
}

function isElement(value: ScanRoot | Element): value is HTMLElement {
  return typeof (value as HTMLElement).matches === 'function'
}

function isVisible(element: Element | null | undefined): boolean {
  if (!element) return false
  if (element.isConnected === false) return false
  const view = element.ownerDocument?.defaultView
  if (view) {
    for (let node: Element | null = element; node; node = node.parentElement) {
      const style = view.getComputedStyle(node)
      if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') return false
    }
  }
  if (typeof (element as HTMLElement).getBoundingClientRect === 'function') {
    const rect = element.getBoundingClientRect()
    return rect.width > 0 && rect.height > 0
  }
  return true
}

function documentOf(root: ScanRoot): Document | null {
  const document = root.nodeType === 9 ? root as Document : (root as HTMLElement).ownerDocument || null
  return document && typeof document.querySelector === 'function' ? document : null
}

function hasClassPattern(element: Element, pattern: RegExp): boolean {
  return Array.from(element.classList || []).some(name => pattern.test(name))
}

function isFormilyModule(element: Element | null | undefined): element is HTMLElement {
  return !!element
    && isElement(element)
    && hasClassPattern(element, /^applyFormModuleWrapper(?:__[a-z0-9]+)?$/i)
    && element.querySelector(':scope > .applyFormModuleWrapper-left') !== null
    && element.querySelector(':scope > .applyFormModuleWrapper-right') !== null
}

function collectModules(scope: Document | HTMLElement): HTMLElement[] {
  const found: HTMLElement[] = []
  if (isElement(scope) && isFormilyModule(scope)) found.push(scope)
  const nodes = typeof scope.querySelectorAll === 'function'
    ? Array.from(scope.querySelectorAll<HTMLElement>('div[class*="applyFormModuleWrapper"]'))
    : []
  for (const node of nodes) {
    if (isFormilyModule(node)) found.push(node)
  }
  return [...new Set(found)]
    .filter(isVisible)
    .filter((module, _, all) => !all.some(other => other !== module && module.contains(other)))
}

function moduleList(root: ScanRoot): HTMLElement[] {
  const document = documentOf(root)
  const scoped = isElement(root) ? collectModules(root) : document ? collectModules(document) : []
  if (scoped.length) return scoped
  return document ? collectModules(document) : []
}

function titleKey(title: string): FeishuSectionKey | null {
  const lowered = title.toLowerCase()
  for (const [key, aliases] of titleAliases) {
    if (aliases.some(alias => lowered === alias.toLowerCase() || lowered.includes(alias.toLowerCase()))) return key
  }
  return null
}

/** Locate the form or shell that owns the visible UD Formily modules. */
export function formilyFormRoot(root: ScanRoot): HTMLElement | null {
  const document = documentOf(root)
  if (!document) return null
  if (isElement(root) && root.matches('form')) return root
  if (isElement(root) && typeof root.closest === 'function') {
    const closest = root.closest<HTMLElement>('form')
    if (closest) return closest
  }
  const form = typeof document.querySelectorAll === 'function'
    ? Array.from(document.querySelectorAll<HTMLFormElement>('form')).find(candidate => !!candidate.querySelector('.applyFormModuleWrapper-title'))
    : null
  return form || document.querySelector<HTMLElement>('.resumeEditForm-wrapper') || document.body || null
}

/** New Feishu tenants render UD Formily modules; require the career shell and a labelled leaf field. */
export function detectFormilyFeishuPage(root: ScanRoot): boolean {
  const document = documentOf(root)
  if (!document) return false
  const shell = document.body?.classList?.contains('saas-career') || !!document.querySelector('.resumeEditForm-wrapper')
  if (!shell) return false
  const modules = moduleList(root)
  return modules.length > 0 && modules.some(module => {
    const label = module.querySelector('.ud-formily-item .ud-formily-item-label-content')
    return !!label && isVisible(label)
  })
}

function moduleTitle(module: HTMLElement): string {
  return clean(module.querySelector(
    ':scope > .applyFormModuleWrapper-left .applyFormModuleWrapper-title .applyFormModuleWrapper-text,' +
    ':scope > .applyFormModuleWrapper-left .applyFormModuleWrapper-title,' +
    '.applyFormModuleWrapper-title .applyFormModuleWrapper-text,.applyFormModuleWrapper-title',
  )?.textContent)
}

function sectionKeyFor(module: HTMLElement, title: string, index: number): FeishuSectionKey {
  const ids = new Set<string>()
  for (const element of Array.from(module.querySelectorAll<HTMLElement>('[data-form-field-id],[id^="formily-item-"]'))) {
    const dataField = element.getAttribute('data-form-field-id')
    if (dataField) ids.add(dataField)
    if (element.id.startsWith('formily-item-')) ids.add(element.id.slice('formily-item-'.length))
  }
  const has = (...keys: string[]) => keys.some(key => ids.has(key))
  if (has('code_type', 'application_preferred_city_list')) return 'application'
  if (has('attachment_resume') || module.querySelector('.uploadResume-section,.uploadResume') || title === '简历') return 'resume_upload'
  if (module.querySelector('.applyFormModuleWrapper-no-experience') || has('career_list')) return 'work'
  if (has('education_list')) return 'education'
  if (has('internship_list')) return 'internships'
  if (has('project_list')) return 'projects'
  if (has('works_list')) return 'portfolio'
  if (has('award_list')) return 'awards'
  if (has('entrepreneurship_list')) return 'entrepreneurship'
  if (has('language_list')) return 'languages'
  if (has('sns_list')) return 'social'
  if (has('email', 'mobile', 'name') && !has('education_list', 'internship_list', 'project_list', 'works_list', 'award_list', 'entrepreneurship_list', 'language_list')) return 'basic'
  return titleKey(title) || `custom_${index}`
}

function recordNodes(module: HTMLElement, key: FeishuSectionKey): HTMLElement[] {
  if (!repeatableKeys.has(key)) return []
  return Array.from(module.querySelectorAll<HTMLElement>('[class*="apply-form-array-card__"]'))
    .filter(card => hasClassPattern(card, /^apply-form-array-card__[a-z0-9]+$/i) && isVisible(card))
}

function addButtonFor(module: HTMLElement): HTMLElement | null {
  const buttons = Array.from(module.querySelectorAll<HTMLElement>('button,[role="button"]'))
    .filter(button => isVisible(button) && !button.hasAttribute('disabled') && button.getAttribute('aria-disabled') !== 'true' && /^添加$/.test(clean(button.textContent)))
  return buttons.at(-1) || null
}

function noExperienceFor(module: HTMLElement): { wrapper: HTMLElement; input: HTMLInputElement } | null {
  const wrapper = module.querySelector<HTMLElement>('label.applyFormModuleWrapper-no-experience,.applyFormModuleWrapper-no-experience')
  const input = wrapper?.querySelector<HTMLInputElement>('input[type="checkbox"]')
  return wrapper && input ? { wrapper, input } : null
}

function fieldLabel(item: HTMLElement): string {
  const label = item.querySelector<HTMLElement>(':scope > .ud-formily-item-label .ud-formily-item-label-content,:scope > .ud-formily-item-label')
  if (!label) return ''
  const clone = label.cloneNode(true) as HTMLElement
  if (typeof clone.querySelectorAll === 'function') {
    clone.querySelectorAll('.ud-formily-item-asterisk,.ud-formily-item-tooltip,[role="img"],[class*="desc"]').forEach(node => node.remove())
  }
  return clean(clone.textContent).replace(/^[*＊]\s*/, '').replace(/[*＊：:]\s*$/, '').trim()
}

function radioOptions(item: HTMLElement): string[] {
  return Array.from(item.querySelectorAll<HTMLElement>('.ud__radio__wrapper'))
    .map(wrapper => clean(wrapper.querySelector('.ud__radio__label-content')?.textContent || wrapper.textContent))
    .filter(Boolean)
}

function fieldPlaceholder(item: HTMLElement): string {
  const input = item.querySelector<HTMLInputElement | HTMLTextAreaElement>('input,textarea')
  const inputPlaceholder = clean(input?.getAttribute('placeholder'))
  if (inputPlaceholder) return inputPlaceholder
  return clean(item.querySelector('.ud__select__selector__placeholder')?.textContent)
}

function mainControl(item: HTMLElement): HTMLElement | null {
  return item.querySelector<HTMLElement>('input,textarea,select,[role="combobox"]')
}

function isMultiple(item: HTMLElement): boolean {
  return !!item.querySelector('.atsx-select-selection--multiple,.atsx-select-selection__choice,.ud__select__selector-multiple')
}

function firstMatch(item: HTMLElement, selectors: string[]): HTMLElement | null {
  for (const selector of selectors) {
    const node = item.querySelector<HTMLElement>(selector)
    if (node) return node
  }
  return null
}

/** Classify only controls observed on the UD Formily ATSX surface. */
export function classifyFormilyFeishuControl(item: HTMLElement, label = fieldLabel(item)): FeishuControlType {
  if (item.querySelector('input[type="file"]')) return 'file'
  if (firstMatch(item, ['.throne-biz-date-range-picker-wrapper', '.atsx-date-picker-period-month'])) return 'month_range'
  const atsxDatePicker = item.querySelector<HTMLElement>('.atsx-date-picker')
  if (atsxDatePicker) {
    const placeholder = atsxDatePicker.querySelector<HTMLInputElement>('input')?.getAttribute('placeholder') || ''
    if (/^Y{4}$/i.test(placeholder)) return 'year'
    return /DD|日/i.test(placeholder) ? 'date' : 'month'
  }
  const udPicker = item.querySelector<HTMLElement>('.ud__picker')
  if (udPicker) {
    const input = udPicker.querySelector<HTMLInputElement>('input') || item.querySelector<HTMLInputElement>('input.ud__picker-input')
    const placeholder = input?.getAttribute('placeholder') || ''
    if (/^Y{4}$/i.test(placeholder)) return 'year'
    return /DD|日/i.test(placeholder) ? 'date' : 'month'
  }
  if (firstMatch(item, ['.ud__radio-group', '.atsx-radio-group'])) return 'radio'
  if (firstMatch(item, ['.ud__checkbox-wrapper', '.ud__checkbox', '.atsx-checkbox-wrapper'])) return 'checkbox'
  const atsxSelect = item.querySelector<HTMLElement>('.atsx-select')
  if (atsxSelect) return atsxSelect.matches('.atsx-select-combobox') || /学校|院校/.test(label) ? 'autocomplete' : 'select'
  const udSelect = item.querySelector<HTMLElement>('.ud__select')
  if (udSelect) {
    const editable = firstMatch(udSelect, [
      '.ud__input input.ud__native-input',
      '.ud__select-combobox input',
      'input.ud__native-input:not([readonly]):not([type="file"]):not([type="search"])',
    ])
    return editable || /学校|院校/.test(label) ? 'autocomplete' : 'select'
  }
  if (firstMatch(item, ['textarea.atsx-input', 'textarea.ud__textarea', 'textarea.ud-scrollbar', 'textarea'])) return 'textarea'
  if (firstMatch(item, [
    '.ud__input input.ud__native-input',
    'input.ud__native-input:not([type="file"]):not([type="radio"]):not([type="checkbox"]):not([type="hidden"]):not([type="search"])',
    'input.atsx-input:not([type="radio"]):not([type="checkbox"]):not([type="file"])',
  ])) return 'text'
  if (firstMatch(item, ['.city-only-read__b989d9', '.wrapper__5ac24b', '.atsx-form-item-children', '.ud-formily-item-control-content-component'])) return 'readonly'
  return 'unsupported'
}

function collectRecordFields(module: HTMLElement, sectionKey: FeishuSectionKey, sectionLabel: string, recordIndex: number, scope: HTMLElement): FeishuFieldCapture[] {
  const output: FeishuFieldCapture[] = []
  const occurrences = new Map<string, number>()
  const items = Array.from(scope.querySelectorAll<HTMLElement>('.ud-formily-item[data-form-field-id]')).filter(isVisible)
  for (const item of items) {
    const label = fieldLabel(item)
    if (!label) continue
    const occurrence = occurrences.get(label) || 0
    occurrences.set(label, occurrence + 1)
    const controlType = classifyFormilyFeishuControl(item, label)
    const control = mainControl(item)
    const dataField = item.getAttribute('data-form-field-id') || item.getAttribute('data-form-field-name') || ''
    output.push({
      fieldKey: `feishu:${sectionKey}:${recordIndex}:${occurrence}:${label}`,
      sectionKey,
      sectionLabel,
      recordIndex,
      label,
      occurrence,
      controlType,
      required: !!item.querySelector(':scope > .ud-formily-item-label .ud-formily-item-asterisk'),
      placeholder: fieldPlaceholder(item),
      options: controlType === 'radio' ? radioOptions(item) : controlType === 'checkbox' ? ['true', 'false'] : [],
      sensitive: sensitivePattern.test(label),
      dataCy: item.getAttribute('data-cy') || control?.getAttribute('data-cy') || dataField,
      variant: 'atsx-formily',
      dataField,
      multiple: isMultiple(item),
    })
  }
  return output
}

/** Capture structural metadata for both empty and populated UD Formily states. */
export function captureFormilyFeishuPage(root: ScanRoot): FeishuPageCapture {
  const modules = moduleList(root)
  const sections: FeishuSectionCapture[] = []
  const fields: FeishuFieldCapture[] = []
  for (const [index, module] of modules.entries()) {
    const title = moduleTitle(module)
    if (!title) continue
    const sectionKey = sectionKeyFor(module, title, index)
    const records = recordNodes(module, sectionKey)
    if (repeatableKeys.has(sectionKey)) {
      for (const [recordIndex, record] of records.entries()) fields.push(...collectRecordFields(module, sectionKey, title, recordIndex, record))
    } else {
      fields.push(...collectRecordFields(module, sectionKey, title, 0, module))
    }
    const noExperience = sectionKey === 'work' ? noExperienceFor(module) : null
    if (noExperience && isVisible(noExperience.wrapper)) {
      fields.push({
        fieldKey: 'feishu:work:0:0:没有工作经历',
        sectionKey: 'work',
        sectionLabel: title,
        recordIndex: 0,
        label: '没有工作经历',
        occurrence: 0,
        controlType: 'checkbox',
        required: false,
        placeholder: '',
        options: ['true', 'false'],
        sensitive: false,
        dataCy: '',
        variant: 'atsx-formily',
        dataField: 'no_experience_work',
        semanticRole: 'record_gate',
      })
    }
    if (sectionKey === 'self_evaluation' && !fields.some(field => field.sectionKey === 'self_evaluation')) {
      const addButton = addButtonFor(module)
      if (addButton) {
        fields.push({
          fieldKey: 'feishu:self_evaluation:0:0:自我评价',
          sectionKey: 'self_evaluation',
          sectionLabel: title,
          recordIndex: 0,
          label: '自我评价',
          occurrence: 0,
          controlType: 'textarea',
          required: false,
          placeholder: '',
          options: [],
          sensitive: false,
          dataCy: '',
          variant: 'atsx-formily',
          dataField: 'self_evaluation',
          expandable: true,
        })
      }
    }
    const add = addButtonFor(module)
    sections.push({
      sectionKey,
      label: title,
      recordCount: repeatableKeys.has(sectionKey) ? records.length : 1,
      addButtonId: repeatableKeys.has(sectionKey) && (add || (sectionKey === 'work' && noExperience)) ? `feishu:${sectionKey}:add` : null,
    })
  }
  return { platform: 'feishu', variant: 'atsx-formily', sectionCount: sections.length, fieldCount: fields.length, sections, fields }
}

export function findFormilyModule(root: ScanRoot, sectionKey: FeishuSectionKey): HTMLElement | null {
  return moduleList(root).find((module, index) => sectionKeyFor(module, moduleTitle(module), index) === sectionKey) || null
}

export function countFormilyRecords(root: ScanRoot, sectionKey: FeishuSectionKey): number {
  const module = findFormilyModule(root, sectionKey)
  return module ? recordNodes(module, sectionKey).length : 0
}

function primaryElement(field: FeishuFieldCapture, item: HTMLElement): HTMLElement | null {
  if (field.controlType === 'month_range') return item.querySelector<HTMLElement>('.throne-biz-date-range-picker-wrapper') || item
  if (field.controlType === 'year' || field.controlType === 'month' || field.controlType === 'date') {
    return item.querySelector<HTMLElement>('input.ud__picker-input') || item.querySelector<HTMLElement>('.ud__picker') || item
  }
  if (field.controlType === 'select') return item.querySelector<HTMLElement>('.ud__select') || item.querySelector<HTMLElement>('.atsx-select') || item
  if (field.controlType === 'autocomplete') return item.querySelector<HTMLElement>('.ud__select') || item.querySelector<HTMLElement>('input,textarea') || item
  if (field.controlType === 'radio') return item.querySelector<HTMLElement>('.ud__radio-group') || item.querySelector<HTMLElement>('.atsx-radio-group') || item
  if (field.controlType === 'checkbox') return item.querySelector<HTMLElement>('input[type="checkbox"]') || item
  if (field.controlType === 'file') return item.querySelector<HTMLElement>('input[type="file"]') || item
  if (field.controlType === 'text' || field.controlType === 'textarea') return item.querySelector<HTMLElement>('input.ud__native-input,textarea') || item
  return item.querySelector<HTMLElement>('.ud-formily-item-control-content-component') || item
}

function itemForField(scope: HTMLElement, field: FeishuFieldCapture): HTMLElement | null {
  const items = Array.from(scope.querySelectorAll<HTMLElement>('.ud-formily-item[data-form-field-id]')).filter(isVisible)
  const byLabel = items.filter(item => fieldLabel(item) === field.label)
  const byData = field.dataField ? byLabel.filter(item => item.getAttribute('data-form-field-id') === field.dataField) : byLabel
  return (byData.length ? byData : byLabel)[field.occurrence] || (byData.length ? byData : byLabel)[0] || null
}

/** Resolve a fresh DOM binding after Formily re-renders, including collapsed self-evaluation. */
export function resolveFormilyFeishuField(root: ScanRoot, locator: FeishuFieldLocator): FeishuFieldBinding | null {
  const capture = captureFormilyFeishuPage(root)
  const field = capture.fields.find(item => item.fieldKey === locator.fieldKey)
    || capture.fields.find(item => item.sectionKey === locator.sectionKey && item.recordIndex === locator.recordIndex && item.occurrence === locator.occurrence && item.label === locator.label)
  if (!field) return null
  const module = findFormilyModule(root, field.sectionKey)
  if (!module) return null
  if (field.semanticRole === 'record_gate') {
    const gate = noExperienceFor(module)
    return gate && isVisible(gate.wrapper) ? { field, item: gate.wrapper, element: gate.input, variant: 'atsx-formily' } : null
  }
  const records = recordNodes(module, field.sectionKey)
  const scope = repeatableKeys.has(field.sectionKey) ? records[field.recordIndex] : module
  if (scope) {
    const item = itemForField(scope, field)
    if (item) {
      const element = primaryElement(field, item)
      if (element) return { field, item, element, variant: 'atsx-formily' }
    }
  }
  if (field.expandable) {
    const addButton = addButtonFor(module)
    if (addButton) return { field, item: module, element: addButton, variant: 'atsx-formily' }
  }
  return null
}

/** Work experience is gated by a checked "没有工作经历" checkbox; its first add action clears that gate. */
export function resolveFormilyFeishuAddButton(root: ScanRoot, sectionKey: FeishuSectionKey): HTMLElement | null {
  const module = findFormilyModule(root, sectionKey)
  if (!module) return null
  const button = addButtonFor(module)
  if (button) return button
  if (sectionKey === 'work') {
    const gate = noExperienceFor(module)
    if (gate?.input.checked && isVisible(gate.wrapper)) return gate.wrapper
  }
  return null
}

export function isFormilyFeishuFieldEditable(binding: FeishuFieldBinding, field: FeishuFieldCapture): boolean {
  if (['file', 'readonly', 'unsupported'].includes(field.controlType)) return false
  if (field.expandable && !binding.item.querySelector('textarea') && binding.element.tagName === 'BUTTON') return !binding.element.hasAttribute('disabled')
  if (field.controlType === 'autocomplete') {
    const input = binding.item.querySelector<HTMLInputElement>('input.ud__native-input:not([readonly]),.ud__select input.ud__native-input')
    return !!input && !input.disabled && !input.readOnly
  }
  if (field.controlType === 'select') {
    const atsx = binding.item.querySelector<HTMLElement>('.atsx-select')
    if (atsx) {
      return !!binding.item.querySelector('.atsx-select:not(.atsx-select-disabled)')
        && !atsx.querySelector('[aria-disabled="true"]')
        && (!binding.field.multiple || !!binding.item.querySelector('.atsx-select-selection--multiple,.atsx-select-selection__choice'))
    }
    const root = binding.item.querySelector<HTMLElement>('.ud__select')
    return !!root && !root.matches('.ud__select--disabled') && !root.querySelector('.ud__select__selector-disabled')
  }
  if (field.controlType === 'month_range') {
    const inputs = Array.from(binding.item.querySelectorAll<HTMLInputElement>('.throne-biz-date-range-picker-input input'))
    return inputs.length >= 2 && inputs.slice(0, 2).every(input => !input.disabled && !input.readOnly)
  }
  if (field.controlType === 'year' || field.controlType === 'month' || field.controlType === 'date') {
    const input = binding.item.querySelector<HTMLInputElement>('input.ud__picker-input,.ud__picker input')
    return !!input && !input.disabled && !input.readOnly && !input.closest('.ud__picker--disabled,.ud__input--disabled')
  }
  if (field.controlType === 'radio') {
    const wrappers = Array.from(binding.item.querySelectorAll<HTMLElement>('.ud__radio__wrapper,.atsx-radio-wrapper'))
    return wrappers.length > 0 && wrappers.some(wrapper => !wrapper.classList.contains('ud__radio__wrapper-disabled') && !wrapper.classList.contains('atsx-radio-disabled') && !wrapper.querySelector<HTMLInputElement>('input')?.disabled)
  }
  if (field.controlType === 'checkbox') {
    const input = binding.item.querySelector<HTMLInputElement>('input[type="checkbox"]')
    return !!input && !input.disabled
  }
  const control = binding.item.querySelector<HTMLInputElement | HTMLTextAreaElement>('input.ud__native-input,textarea')
  return !!control && !control.disabled && !control.readOnly
}
