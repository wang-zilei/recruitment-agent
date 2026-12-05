/** Selects the only route allowed to analyze and write each recruitment form. */
import { excludedPage, type Detection } from './detector'
import { visible, type ScanRoot } from './dom'
import { GenericCapture } from './generic-fill/capture'
import { genericFieldMapping } from './generic-fill/plan'
import { legacyEngine, type LegacyEngine } from './legacy'
import { matchAtsPlatforms, type AtsPlatform } from './platforms'
import { companySiteAdapters, type CompanyRouteEntry } from './sites'
import type { SiteAdapter } from './sites/site-adapter'

const ats = {
  moka: { parser: 'moka-sugar-v1', controls: '[class*="apply-field-"]' },
  beisen: { parser: 'beisen-phoenix-v1', controls: '.form-item--phoenix' },
  feishu: { parser: 'feishu-atsx-v1', controls: '.atsx-form-item' },
  dayee: { parser: 'dayee-antd-v1', controls: '.form-cell .ant-form-item' },
} as const

export const genericParser = 'generic-native-v1'
export type FormRoute =
  | { kind: 'ats'; platform: AtsPlatform; parser: string; detection: Detection }
  | { kind: 'site'; adapter: SiteAdapter; parser: string; detection: Detection }
  | { kind: 'legacy'; engine: LegacyEngine; parser: string; detection: Detection }
  | { kind: 'generic'; form: HTMLFormElement; parser: string; detection: Detection }
  | { kind: 'none'; detection: Detection }

function rejected(reason: string, controls = 0, recognized = 0): FormRoute {
  return { kind: 'none', detection: { eligible: false, reason, controls, recognized } }
}

function isJdResumePage(url: URL): boolean {
  return url.hostname === 'campus.jd.com' && /^#\/resume(?:[/?]|$)/.test(url.hash)
}

/** Company registrations match the complete origin/path/query identity, without fragments. */
export function routeUrl(value: string | URL): string {
  const url = typeof value === 'string' ? new URL(value) : value
  const pathname = url.pathname.length > 1 ? url.pathname.replace(/\/+$/, '') : url.pathname
  return `${url.origin}${pathname}${url.search}`
}

/** Runs the ATS, company and native probes in order; probe errors never permit fallback. */
export function routeForm(root: ScanRoot, sites: readonly CompanyRouteEntry[] = companySiteAdapters): FormRoute {
  const document = root.nodeType === 9 ? root as Document : root.ownerDocument
  if (!document || excludedPage(document.URL)) return rejected('excluded_route')
  try {
    const url = new URL(document.URL)
    if (!['http:', 'https:'].includes(url.protocol)) return rejected('excluded_route')
    const matchedAts = matchAtsPlatforms(root)
    if (matchedAts.length > 1) return rejected('ats_route_ambiguous')
    const [platform] = matchedAts
    if (platform) {
      const { parser, controls: selector } = ats[platform]
      const controls = root.querySelectorAll(selector).length
      return { kind: 'ats', platform, parser, detection: { eligible: true, reason: `platform_${platform}`, controls, recognized: controls } }
    }
    const matches = sites.filter(site => routeUrl(site.url) === routeUrl(url))
    if (matches.length > 1) return rejected('site_route_ambiguous')
    if (matches.length === 1) {
      const { adapter } = matches[0]
      if (!adapter.detect(root)) return rejected('site_structure_unavailable')
      return { kind: 'site', adapter, parser: adapter.parser, detection: { eligible: true, reason: `site_${adapter.platform}`, controls: 0, recognized: 0 } }
    }
    if (isJdResumePage(url)) {
      const engine = legacyEngine(root)
      if (!engine || engine.kind !== 'jd') return rejected('site_structure_unavailable')
      const page = engine.detect()
      const controls = Array.from(root.querySelectorAll<HTMLElement>('input,textarea,select,[role="combobox"]')).filter(visible).length
      if (!page.fillable) return rejected('site_structure_unavailable', controls)
      return { kind: 'legacy', engine, parser: 'jd-dom-v1', detection: { eligible: true, reason: 'site_jd', controls, recognized: controls } }
    }
    const forms = (root.nodeType === 1 && (root as Element).tagName === 'FORM' ? [root as HTMLFormElement] : Array.from(root.querySelectorAll<HTMLFormElement>('form')))
      .filter(form => form.isConnected && visible(form) && !form.closest('[inert]'))
    if (forms.length !== 1) return rejected(forms.length > 1 ? 'generic_form_ambiguous' : 'not_recruitment_form')
    const [form] = forms
    if (form.querySelector('input[type="password"],input[autocomplete~="current-password"],input[autocomplete~="new-password"]')) return rejected('generic_login_form')
    const recruitment = `${document.title} ${url.pathname} ${form.getAttribute('aria-label') || ''} ${form.querySelector('h1,h2,legend')?.textContent || ''}`
    if (!/招聘|应聘|求职|网申|简历|recruit|career|resume|job[\s/-]+application/i.test(recruitment)) return rejected('not_recruitment_form')
    const { snapshot, evidence, truncated } = new GenericCapture(form).scan()
    if (truncated) return rejected('generic_scan_limit', snapshot.fields.length)
    const paths = snapshot.fields.flatMap(field => genericFieldMapping(field, evidence.get(field.fieldId)).path ?? [])
    const recognized = new Set(paths.filter(path => paths.indexOf(path) === paths.lastIndexOf(path))).size
    if (recognized < 3) return rejected('not_recruitment_form', snapshot.fields.length, recognized)
    return { kind: 'generic', form, parser: genericParser, detection: { eligible: true, reason: 'generic_fallback', controls: snapshot.fields.length, recognized } }
  } catch { return rejected('form_route_failed') }
}
