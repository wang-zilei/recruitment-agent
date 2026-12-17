/** Capture Moka Sugar Design application forms with platform-owned selectors and date semantics. */
import type { FieldSnapshot, RepeatableKey } from '@recruitment/contracts'
import type { ScanRoot } from '../../dom'
import { PageCapture, compoundDateType, type CaptureAdapter } from '../../capture'

const navGroups: Array<[RegExp, RepeatableKey]> = [
  [/education/i, 'education'],
  [/practice|internship/i, 'internships'],
  [/project/i, 'projects'],
  [/campus|activit|校内活动|校园活动|社团/i, 'campusActivities'],
  [/work/i, 'work'],
  [/paper/i, 'papers'],
  [/patent|invention|copyright/i, 'patents'],
  [/certificate|credential|license/i, 'certificates'],
  [/language/i, 'languages'],
  [/portfolio/i, 'portfolio'],
  [/award|scholarship|honou?r/i, 'awards'],
]

/** Moka labels that describe the same confirmed profile fact with tenant-specific wording. */
const mappingAliases: Array<[RegExp, string]> = [
  [/^学习类型$/, '受教育类型'],
  [/^所属学院$/, '学院'],
  [/^外语能力类型$/, '语言'],
  [/^(?:英语|日语|朝鲜语|韩语|越南语)能力等级$/, '考试名称'],
]

export function detectMokaPage(root: ScanRoot): boolean {
  const document = root.nodeType === 9 ? root as Document : root.ownerDocument || root
  return !!document.querySelector('[data-nav-id^="block-"]')
    && !!document.querySelector('[class*="apply-fields-"]')
    && !!document.querySelector('[class*="ctrl-"]')
    && !!document.querySelector('[class*="sd-Dropdown-"]')
}

/** Moka uses separate single-date, range, and checkbox-backed range row variants. */
export function mokaDateGroupKind(className: string): 'date' | null {
  return /(?:day_info|date_info|date_group_info)/.test(className) ? 'date' : null
}

function mokaDateGroup(element: HTMLElement): { members: HTMLElement[]; ongoing?: HTMLInputElement } | null {
  const row = element.closest<HTMLElement>('[class*="apply-field-"]')
  if (!row || !mokaDateGroupKind(row.className)) return null
  const members = Array.from(row.querySelectorAll<HTMLElement>('[class*="sd-Select-container"]'))
  if (members.length < 2 || members.length > 4) return null
  const ongoing = row.querySelector<HTMLInputElement>('input[type="checkbox"]') || undefined
  return { members, ongoing }
}

function mokaControlType(element: HTMLElement, _label: string): FieldSnapshot['controlType'] | null {
  const row = element.closest<HTMLElement>('[class*="apply-field-"]')
  if (!row) return null
  if (/confirm_info/.test(row.className)) return 'consent'
  if (element.matches('[class*="sd-Dropdown-container"]')) {
    if (/(?:day_info|date_info)/.test(row.className)) return 'readonly'
    if (/(?:select_info|bool_info|Select-)/.test(row.className)) return 'search_select'
  }
  return null
}

/** Keep the page label visible while exposing one exact profile alias to the shared matcher. */
function mokaLabelAlias(_element: HTMLElement, label: string): string | undefined {
  return mappingAliases.find(([pattern]) => pattern.test(label))?.[1]
}

/** Sugar Design marks required rows with an asterisk element instead of native required attributes. */
function mokaRequired(element: HTMLElement): boolean {
  return !!element.closest('[class*="apply-field-"]')?.querySelector('[class*="required-asterisk-"]')
}

function mokaLabel(element: HTMLElement, label: string): string {
  const row = element.closest<HTMLElement>('[class*="apply-field-"]')
  const rowLabel = row?.querySelector<HTMLElement>('[class*="title-"]')?.textContent?.trim()
  if (rowLabel) label = rowLabel
  if (label === '证件号码' && element.matches('[class*="sd-Dropdown-container"]')) return '证件类型'
  const selected = element.querySelector('[class*="sd-Input-display-value-"]')?.textContent?.trim() || ''
  if (label === '手机号码' && /^\+\d{1,4}$/.test(selected)) return '手机区号'
  return label
}

function mokaGroupKey(element: Element): RepeatableKey | null {
  const key = element.getAttribute('data-repeat-group') || element.getAttribute('data-section')
  if (['education', 'work', 'internships', 'projects', 'campusActivities', 'papers', 'patents', 'certificates', 'languages', 'portfolio', 'awards'].includes(key || '')) return key as RepeatableKey
  const navId = element.getAttribute('data-nav-id') || ''
  return navGroups.find(([pattern]) => pattern.test(navId))?.[1] || null
}

export const mokaCaptureAdapter: CaptureAdapter = {
  platform: 'moka',
  controlSelector: 'input,select,textarea,[role="combobox"],[role="radiogroup"],[role="checkbox"],[role="radio"],[aria-haspopup="dialog"],[data-date-range],.ant-picker-range,.el-date-editor--daterange,[class*="sd-Select-container"],[class*="sd-Dropdown-container"]',
  sectionSelector: '[data-nav-id^="block-"],[class*="apply-block-"],[class*="basic-block-"]',
  recordSelector: '[class*="apply-fields-"][class*="multi-"],[data-record-index]',
  headingSelector: '[class*="blockTitle-"],:scope > h2,:scope > h3,:scope > header,:scope > .section-title',
  selectShellSelector: '[class*="sd-Select-container"],[class*="sd-Dropdown-container"]',
  optionSelector: '[role="option"],[class*="sd-Select-common-item-"],[class*="sd-Menu-container-"],[class*="sd-Tag-container-"],[class*="sd-Cascader-menu-item-"],[class*="sd-Menu-content-item-"]',
  popupSelector: '[role="listbox"],[role="dialog"],dialog[open],[class*="sd-Dropdown-dropdown-"],[class*="sd-Dropdown-panel"],[class*="sd-Select-menu-"],[class*="sd-Cascader-panel-"],[class*="sd-Cascader-menuContainer-"],[class*="sd-Menu-container-"]',
  selectedValueSelector: '[class*="sd-Input-display-value-"],[class*="sd-Input-tag-container-"]',
  skipControl: element => element.matches('[class*="sd-Select-container"]') && element.closest('[class*="sd-Dropdown-container"]') !== element,
  dateGroupOwner: element => element.closest<HTMLElement>('[class*="sd-Dropdown-container"]'),
  dateGroupContainer: element => element.closest<HTMLElement>('[class*="apply-field-"]') || element,
  groupKey: mokaGroupKey,
  dateGroup: mokaDateGroup,
  controlType: mokaControlType,
  label: mokaLabel,
  labelAlias: mokaLabelAlias,
  required: mokaRequired,
  adapterId: element => mokaDateGroupKind(element.closest<HTMLElement>('[class*="apply-field-"]')?.className || '') ? 'sd-date' : undefined,
  dictionary: () => false,
}

export function createMokaCapture(root: ScanRoot): PageCapture {
  return new PageCapture(root, mokaCaptureAdapter)
}

export function mokaPageSnapshot(root: ScanRoot) {
  return createMokaCapture(root).capture()
}

export { compoundDateType }
