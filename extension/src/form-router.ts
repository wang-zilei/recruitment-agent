/** Selects the only route allowed to analyze and write each recruitment form. */
import { excludedPage, type Detection } from './detector'
import type { PageSnapshot } from '@recruitment/contracts'
import { resolveFormMapping } from '@recruitment/profile'
import { PageCapture, genericCaptureAdapter } from './capture'
import { contexts, visible, type ScanRoot } from './dom'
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

export const genericParser = 'ark-server-v1'
export type FormRoute =
  | { kind: 'ats'; platform: AtsPlatform; parser: string; detection: Detection }
  | { kind: 'site'; adapter: SiteAdapter; parser: string; detection: Detection }
  | { kind: 'legacy'; engine: LegacyEngine; parser: string; detection: Detection }
  | { kind: 'generic'; root: ScanRoot; parser: string; detection: Detection }
  | { kind: 'none'; detection: Detection; snapshot?: PageSnapshot }

function rejected(reason: string, controls = 0, recognized = 0, detail?: string, snapshot?: PageSnapshot): FormRoute {
  return { kind: 'none', snapshot, detection: { eligible: false, reason, controls, recognized, ...(detail ? { detail } : {}) } }
}

function isJdResumePage(url: URL): boolean {
  return url.hostname === 'campus.jd.com' && /^#\/resume(?:[/?]|$)/.test(url.hash)
}

/** Retired owned URLs must stop explicitly instead of falling through to generic AI filling. */
export function retiredCompanyRoute(value: string | URL): string | undefined {
  const url = typeof value === 'string' ? new URL(value) : value
  if (url.hostname === 'careers.pddglobalhr.com' && /^\/campus\/resume-apply\/?$/.test(url.pathname)) return 'site_pdd_apply'
  return undefined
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

type SurfaceProbe = {
  root: ScanRoot
  snapshot: PageSnapshot
  recognized: number
  login: boolean
}

function documentOf(root: ScanRoot): Document {
  return root.nodeType === 9 ? root as Document : root.ownerDocument!
}

function controlsIn(root: ScanRoot): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>('input,textarea,select,[role="combobox"]'))
}

/** One fact counts once even when several page records expose it. */
function recognizedFacts(snapshot: PageSnapshot): number {
  const facts = new Set<string>()
  for (const field of snapshot.fields) {
    if (!field.editable) continue
    const group = snapshot.repeatableGroups.find(item => item.sectionId === field.sectionId)?.canonicalGroup
    const path = resolveFormMapping(snapshot.page, field, group || null).path
    if (path) facts.add(`${path}:${field.recordIndex}`)
  }
  return facts.size
}

function probeSurface(root: ScanRoot): SurfaceProbe {
  const snapshot = new PageCapture(root, genericCaptureAdapter).capture()
  const login = !!root.querySelector('input[type="password"],input[autocomplete~="current-password"],input[autocomplete~="new-password"]')
    || controlsIn(root).some(control => visible(control)
      && control.matches('input[type="password"],input[autocomplete~="current-password"],input[autocomplete~="new-password"]'))
  return { root, snapshot, recognized: recognizedFacts(snapshot), login }
}

function visibleForms(root: ScanRoot): HTMLFormElement[] {
  return Array.from(root.querySelectorAll<HTMLFormElement>('form'))
    .filter(form => form.isConnected && visible(form) && !form.closest('[inert]'))
}

/** Selects one coherent form group, or the formless controls owned directly by this context. */
function chooseContextSurface(root: ScanRoot): SurfaceProbe | undefined {
  const forms = visibleForms(root)
  if (!forms.length) return probeSurface(root)
  if (forms.length === 1) {
    const formProbe = probeSurface(forms[0])
    const rootProbe = probeSurface(root)
    // Resume editors frequently mix one real form with adjacent formless sections.
    return !rootProbe.login && (root.nodeType === 1 || rootProbe.snapshot.fields.length >= formProbe.snapshot.fields.length + 3)
      ? { ...rootProbe, recognized: Math.max(rootProbe.recognized, formProbe.recognized) } : formProbe
  }
  // A resume editor may split one logical form into several section forms. Prefer the
  // nearest shared container so AI receives adjacent labels and record boundaries.
  let container = forms[0].parentElement
  while (container && !forms.every(form => container!.contains(form))) container = container.parentElement
  if (container && !/^(HTML|BODY)$/i.test(container.tagName)) {
    const grouped = probeSurface(container)
    if (!grouped.login && grouped.snapshot.fields.length >= forms.length) return grouped
  }
  const probes = forms.map(form => probeSurface(form))
  return probes.sort((left, right) => right.recognized - left.recognized || right.snapshot.fields.length - left.snapshot.fields.length)[0]
}

function recruitmentSemantic(document: Document): boolean {
  const text = `${document.title} ${document.location?.pathname || ''} ${document.body?.innerText.slice(0, 30000) || ''}`
  return /招聘|应聘|求职|网申|简历|申请|投递|教育经历|工作经历|recruit|career|resume|job[\s/-]+application|application|apply|education|employment/i.test(text)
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
    const retiredRoute = retiredCompanyRoute(url)
    if (retiredRoute) return rejected('retired_company_route', 0, 0, retiredRoute)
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
    const contextProbes = contexts(root).contexts.map(context => chooseContextSurface(context.root)).filter((probe): probe is SurfaceProbe => !!probe)
    const eligible = contextProbes.filter(probe => !probe.login && probe.snapshot.fields.length >= 3)
    const best = [...contextProbes].sort((left, right) => right.recognized - left.recognized || right.snapshot.fields.length - left.snapshot.fields.length)[0]
    if (!recruitmentSemantic(document)) return rejected('not_recruitment_form', best?.snapshot.fields.length || 0, best?.recognized || 0, undefined, best?.snapshot)
    if (eligible.length) {
      const [probe] = eligible
      return { kind: 'generic', root: probe.root, parser: genericParser, detection: { eligible: true, reason: 'generic_ai_route', controls: probe.snapshot.fields.length, recognized: probe.recognized } }
    }
    const allControls = contextProbes.flatMap(probe => controlsIn(probe.root))
    const uniqueControls = [...new Set(allControls)]
    const visibleControls = uniqueControls.filter(visible)
    const hiddenControls = uniqueControls.length - visibleControls.length
    const visibleFormCount = contexts(root).contexts.reduce((count, context) => count + visibleForms(context.root).length, 0)
    if (visibleFormCount > 1) return rejected('generic_form_ambiguous', best?.snapshot.fields.length || 0, best?.recognized || 0, undefined, best?.snapshot)
    if (best?.login || contextProbes.some(probe => controlsIn(probe.root).some(control => visible(control) && control.matches('input[type="password"]')))) {
      return rejected('generic_login_form', best?.snapshot.fields.length || 0, best?.recognized || 0, undefined, best?.snapshot)
    }
    // Read-only resume overviews render hidden section editors behind visible "编辑" actions.
    if (visibleControls.length === 0 && hiddenControls > 0) return rejected('resume_edit_required', 0, 0, 'resume_edit_required', best?.snapshot)
    return rejected('not_recruitment_form', 0, 0, undefined, best?.snapshot)
  } catch { return rejected('form_route_failed') }
}
