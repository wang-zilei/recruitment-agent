/** Platform fingerprints and selector roles, independently implemented from ATS behavior research. */
import type { ScanRoot } from './dom'

export type FormPlatform = 'beisen' | 'feishu' | 'moka' | 'dayee' | 'generic'
export const platformProfiles = [
  { id: 'beisen' as const, signals: ['.phoenix-select', '.form-item__text'], sections: '.sc-iAKWXU,.sc-cTAqQK', records: '.sc-khQegj' },
  { id: 'feishu' as const, signals: ['form.atsx-form', '.createFormSection-container', '.atsx-form-item'], sections: '.createFormSection-container', records: '.resumeEditForm-item' },
  { id: 'moka' as const, signals: ['[data-nav-id^="block-"]', '[class*="apply-fields-"]', '[class*="ctrl-"]', '[class*="sd-Dropdown-"]'], sections: '[class*="apply-block-"],[class*="basic-block-"]', records: '[class*="apply-fields-"][class*="multi-"]' },
  { id: 'dayee' as const, signals: ['script[src*="/pb/js/resumeOperation.js"]', '.form-cell', '.tit-wrap .tit'], sections: '.form-cell', records: '.form-cell-item,.resume-item' },
]

/** Require all independent signals; a company hostname alone never establishes a platform. */
export function detectPlatform(root: ScanRoot): FormPlatform {
  const document = root.nodeType === 9 ? root : root.ownerDocument || root
  const matched = platformProfiles.filter(profile => profile.signals.every(selector => !!(selector.startsWith('script[') ? document : root).querySelector(selector)))
  return matched.length === 1 ? matched[0].id : 'generic'
}

export const selectShellSelector = '.phoenix-select,.atsx-select,.ant-select,.el-select,.next-select,[class*="sd-Select-container"],[class*="sd-Dropdown-container"]'
export const platformSectionSelector = platformProfiles.map(profile => profile.sections).join(',')
export const platformRecordSelector = platformProfiles.map(profile => profile.records).join(',')
export const platformHeadingSelector = '.sc-efQSVx,.sc-jObWnj,.send_title,.createFormSection-text,.tit-wrap .tit,[class*="blockTitle-"]'

/** Check adapter selectors before exposing a platform page to the common capture/planner pipeline. */
export function platformCompatible(root: ScanRoot, platform: FormPlatform): boolean {
  if (platform === 'generic') return false
  return !!root.querySelector('input,select,textarea,[role="combobox"]') && !!root.querySelector(platformHeadingSelector)
}
