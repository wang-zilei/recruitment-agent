/** Selects the only route allowed to analyze and write each recruitment form. */
import { excludedPage, type Detection } from './detector'
import type { PageSnapshot } from '@recruitment/contracts'
import { visible, type ScanRoot } from './dom'
import { GenericCapture } from './generic-fill/capture'
import { genericFieldMapping } from './generic-fill/plan'
import { genericFormScope, type GenericFormScope } from './generic-fill/scope'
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

export const genericParser = 'generic-native-v3'
export type FormRoute =
  | { kind: 'ats'; platform: AtsPlatform; parser: string; detection: Detection }
  | { kind: 'site'; adapter: SiteAdapter; parser: string; detection: Detection }
  | { kind: 'legacy'; engine: LegacyEngine; parser: string; detection: Detection }
  | { kind: 'generic'; forms: GenericFormScope; parser: string; detection: Detection }
  | { kind: 'none'; detection: Detection; snapshot?: PageSnapshot }

function rejected(reason: string, controls = 0, recognized = 0, detail?: string, snapshot?: PageSnapshot): FormRoute {
  return { kind: 'none', snapshot, detection: { eligible: false, reason, controls, recognized, ...(detail ? { detail } : {}) } }
}

function isJdResumePage(url: URL): boolean {
  return url.hostname === 'campus.jd.com' && /^#\/resume(?:[/?]|$)/.test(url.hash)
}

/** True when two route probes still point at the exact same ordered form nodes. */
export function sameGenericFormScope(left: GenericFormScope, right: GenericFormScope): boolean {
  return left.length === right.length && left.every((form, index) => form === right[index])
}

/** Company registrations match origin and path; query parameters never change which form is owned. */
export function routeUrl(value: string | URL): string {
  const url = typeof value === 'string' ? new URL(value) : value
  const pathname = url.pathname.length > 1 ? url.pathname.replace(/\/+$/, '') : url.pathname
  return `${url.origin}${pathname}`
}

/** Keeps query identity available for callers that must distinguish two postings on one path. */
export function routeUrlWithQuery(value: string | URL): string {
  const url = typeof value === 'string' ? new URL(value) : value
  return `${routeUrl(url)}${url.search}`
}

/**
 * Runs the standard ATS, owned company and generic probes in that order.
 * A dedicated route that matched but failed its own structure check never falls back.
 */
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
      if (!adapter.detect(root)) return rejected('site_structure_unavailable', 0, 0, `site_${adapter.platform}`)
      return { kind: 'site', adapter, parser: adapter.parser, detection: { eligible: true, reason: `site_${adapter.platform}`, controls: 0, recognized: 0 } }
    }
    if (isJdResumePage(url)) {
      const engine = legacyEngine(root)
      if (!engine || engine.kind !== 'jd') return rejected('site_structure_unavailable', 0, 0, 'site_jd')
      const page = engine.detect()
      const controls = Array.from(root.querySelectorAll<HTMLElement>('input,textarea,select,[role="combobox"]')).filter(visible).length
      if (!page.fillable) return rejected('site_structure_unavailable', controls, 0, 'site_jd')
      return { kind: 'legacy', engine, parser: 'jd-dom-v1', detection: { eligible: true, reason: 'site_jd', controls, recognized: controls } }
    }
    const forms = (root.nodeType === 1 && (root as Element).tagName === 'FORM' ? [root as HTMLFormElement] : Array.from(root.querySelectorAll<HTMLFormElement>('form')))
      .filter(form => form.isConnected && visible(form) && !form.closest('[inert]'))
    const scope = genericFormScope(forms)
    if (!scope) return rejected(forms.length > 1 ? 'generic_form_ambiguous' : 'not_recruitment_form')
    const [form] = scope
    if (scope.some(candidate => candidate.querySelector('input[type="password"],input[autocomplete~="current-password"],input[autocomplete~="new-password"]'))) return rejected('generic_login_form')
    const recruitment = `${document.title} ${url.pathname} ${form.getAttribute('aria-label') || ''} ${form.querySelector('h1,h2,legend')?.textContent || ''}`
    if (!/招聘|应聘|求职|网申|简历|recruit|career|resume|job[\s/-]+application/i.test(recruitment)) return rejected('not_recruitment_form')
    const { snapshot, evidence, truncated } = new GenericCapture(scope).scan()
    if (truncated) return rejected('generic_scan_limit', snapshot.fields.length, 0, undefined, snapshot)
    const counts = new Map<string, Map<number, number>>()
    for (const field of snapshot.fields) {
      const { path } = genericFieldMapping(field, evidence.get(field.fieldId))
      if (!path) continue
      const records = counts.get(path) ?? new Map<number, number>()
      records.set(field.recordIndex, (records.get(field.recordIndex) ?? 0) + 1)
      counts.set(path, records)
    }
    // One fact counts once, even when several independent records expose it.
    const recognized = [...counts.values()].filter(records => [...records.values()].some(count => count === 1)).length
    // A generic route needs enough independent evidence; one name-like search filter is too weak.
    if (recognized < 3) return rejected('not_recruitment_form', snapshot.fields.length, recognized, 'insufficient_unique_resume_facts', snapshot)
    return { kind: 'generic', forms: scope, parser: genericParser, detection: { eligible: true, reason: 'generic_fallback', controls: snapshot.fields.length, recognized } }
  } catch { return rejected('form_route_failed') }
}
