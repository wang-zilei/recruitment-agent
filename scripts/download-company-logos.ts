/** Download company-level SVG logos from Worldvectorlogo without browser automation. */
import { createHash } from 'node:crypto'
import { mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises'
import { basename, dirname, join, relative, resolve } from 'node:path'
import {
  isAllowedSvgUrl,
  matchableCompanyName,
  normalizeCompanyName,
  selectCompanyLogo,
  validateSvg,
  type CandidateEvaluation,
  type CompanyLogoRules,
  type LogoSearchCandidate,
  type LogoSelection,
} from './company-logo-matcher'

interface FortuneCompany {
  rank: number
  name: string
  fortuneUrl: string
  fortuneSlug: string
}

interface FortuneSource {
  version: number
  edition: string
  source: {
    name: string
    url: string
    headline: string | null
    datePublishedRaw: string | null
    dateModifiedRaw: string | null
    retrievedAt: string
    sourceSha256: string
  }
  companies: FortuneCompany[]
}

interface DomesticCompany {
  id: string
  name: string
  aliases: string[]
  query: string
  fallbackQueries: string[]
}

interface DomesticSource {
  version: number
  scope: string
  companies: DomesticCompany[]
}

interface FortuneOverride {
  query?: string
  aliases?: string[]
}

interface RulesSource extends CompanyLogoRules {
  version: number
  fortuneOverrides: Record<string, FortuneOverride>
  forcedSelections?: Record<string, string>
  rejectedSlugs?: Record<string, string[]>
}

interface SearchResponse {
  data?: LogoSearchCandidate[]
  meta?: {
    current_page?: number
    total?: number
    last_page?: number
  }
  error?: {
    code?: string
    message?: string
  }
}

interface CachedSearch {
  query: string
  fetchedAt: string
  remaining: number | null
  response: SearchResponse
}

interface CompanyEntity {
  key: string
  id: string
  rank: number | null
  name: string
  fortuneUrl: string | null
  fortuneSlug: string | null
  aliases: string[]
  queries: string[]
  collections: string[]
  domesticIds: string[]
}

type EntryStatus = 'downloaded' | 'no_match' | 'ambiguous' | 'download_failed'

interface CatalogEntry {
  entityId: string
  source: 'fortune-global-500-2026' | 'domestic-internet'
  sourceId: string
  collections: string[]
  rank: number | null
  company: string
  query: string
  attemptedQueries: string[]
  status: EntryStatus
  match: {
    status: LogoSelection['status']
    reason: string
    score: number | null
    logoName: string | null
    logoSlug: string | null
    sourcePage: string | null
    svgUrl: string | null
  }
  alternatives: Array<{
    name: string
    slug: string
    downloads: number
    score: number
    reason: string
  }>
  file: string | null
  bytes: number | null
  sha256: string | null
  retrievedAt: string
  error: string | null
}

interface SearchState {
  remaining: number | null
  requests: number
  cacheHits: number
  limit: number
}

interface ExistingCatalog {
  entries?: Array<Omit<CatalogEntry, 'entityId'> & { entityId?: string }>
}

function option(name: string): string | undefined {
  const index = process.argv.indexOf(name)
  return index >= 0 ? process.argv[index + 1] : undefined
}

function flag(name: string): boolean {
  return process.argv.includes(name)
}

function positiveInteger(name: string, fallback: number): number {
  const raw = option(name)
  if (!raw) return fallback
  const value = Number(raw)
  if (!Number.isInteger(value) || value < 1) throw new Error(`${name} must be a positive integer`)
  return value
}

function nonNegativeInteger(name: string): number {
  const raw = option(name)
  if (!raw) throw new Error(`${name} requires an integer`)
  const value = Number(raw)
  if (!Number.isInteger(value) || value < 0) throw new Error(`${name} must be a non-negative integer`)
  return value
}

function unique(values: string[]): string[] {
  const seen = new Set<string>()
  return values.filter(value => {
    const trimmed = value.trim()
    const key = trimmed.toLowerCase()
    if (!trimmed || seen.has(key)) return false
    seen.add(key)
    return true
  })
}

async function readJson<T>(path: string): Promise<T> {
  return JSON.parse(await readFile(path, 'utf8')) as T
}

async function writeJson(path: string, value: unknown): Promise<void> {
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, `${JSON.stringify(value, null, 2)}\n`)
}

function assertRules(value: RulesSource): void {
  for (const key of ['decorativeTokens', 'legalSuffixTokens', 'productMarkerTokens'] as const) {
    if (!Array.isArray(value[key]) || !value[key].every(item => typeof item === 'string')) {
      throw new Error(`rules.json is missing string array ${key}`)
    }
  }
  if (!value.fortuneOverrides || typeof value.fortuneOverrides !== 'object') {
    throw new Error('rules.json is missing fortuneOverrides')
  }
}

function identityKeys(company: { name: string; aliases?: string[] }, rules: CompanyLogoRules): string[] {
  return [company.name, ...(company.aliases ?? [])]
    .map(name => matchableCompanyName(name, rules))
    .filter(Boolean)
}

function buildEntities(
  fortune: FortuneSource,
  domestic: DomesticSource,
  rules: RulesSource,
): CompanyEntity[] {
  const entities: CompanyEntity[] = fortune.companies.map(company => {
    const override = rules.fortuneOverrides[company.fortuneSlug] ?? {}
    return {
      key: `fortune:${company.fortuneSlug}`,
      id: company.fortuneSlug,
      rank: company.rank,
      name: company.name,
      fortuneUrl: company.fortuneUrl,
      fortuneSlug: company.fortuneSlug,
      aliases: unique([company.name, ...(override.aliases ?? [])]),
      queries: unique([override.query ?? company.name, company.name]),
      collections: ['fortune-global-500-2026'],
      domesticIds: [],
    }
  })
  const identityIndex = new Map<string, CompanyEntity>()
  for (const entity of entities) {
    for (const key of identityKeys(entity, rules)) {
      const existing = identityIndex.get(key)
      if (existing && existing !== entity) throw new Error(`Duplicate Fortune identity: ${key}`)
      identityIndex.set(key, entity)
    }
  }

  for (const company of domestic.companies) {
    const matched = unique(identityKeys(company, rules)).map(key => identityIndex.get(key)).find(Boolean)
    const target = matched ?? {
      key: `domestic:${company.id}`,
      id: company.id,
      rank: null,
      name: company.name,
      fortuneUrl: null,
      fortuneSlug: null,
      aliases: unique([company.name, ...company.aliases]),
      queries: unique([company.query, ...company.fallbackQueries]),
      collections: ['domestic-internet'],
      domesticIds: [company.id],
    }
    if (!matched) entities.push(target)
    if (matched) {
      target.collections = unique([...target.collections, 'domestic-internet'])
      target.domesticIds = unique([...target.domesticIds, company.id])
      target.queries = unique([...target.queries, company.query, ...company.fallbackQueries])
      target.aliases = unique([...target.aliases, company.name, ...company.aliases])
    }
    for (const key of identityKeys(company, rules)) identityIndex.set(key, target)
  }

  for (const entity of entities) {
    const primaryQuery = entity.queries[0]
    const compactName = matchableCompanyName(entity.name, rules)
    entity.queries = unique([
      primaryQuery,
      ...entity.aliases,
      compactName,
      ...entity.queries.slice(1),
    ])
  }

  return entities.sort((left, right) => {
    if (left.rank !== null && right.rank !== null) return left.rank - right.rank
    if (left.rank !== null) return -1
    if (right.rank !== null) return 1
    return left.name.localeCompare(right.name, 'en')
  })
}

function sleep(milliseconds: number): Promise<void> {
  return new Promise(resolveSleep => setTimeout(resolveSleep, milliseconds))
}

class StartGate {
  private tail: Promise<void> = Promise.resolve()
  private nextStart = 0

  constructor(private readonly intervalMs: number) {}

  async wait(): Promise<void> {
    const current = this.tail.then(async () => {
      const waitMs = Math.max(0, this.nextStart - Date.now())
      if (waitMs) await sleep(waitMs)
      this.nextStart = Date.now() + this.intervalMs
    })
    this.tail = current.catch(() => undefined)
    return current
  }
}

async function mapConcurrent<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length)
  let nextIndex = 0
  const runners = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (nextIndex < items.length) {
      const index = nextIndex
      nextIndex += 1
      results[index] = await worker(items[index], index)
    }
  })
  await Promise.all(runners)
  return results
}

function parseCandidates(response: SearchResponse): LogoSearchCandidate[] {
  if (!Array.isArray(response.data)) throw new Error('Worldvectorlogo search response is missing data[]')
  return response.data.filter(candidate => (
    typeof candidate.slug === 'string'
    && typeof candidate.name === 'string'
    && Number.isFinite(candidate.downloads)
    && typeof candidate.svg_url === 'string'
  ))
}

async function requestUsage(apiKey: string): Promise<number | null> {
  const response = await fetch('https://worldvectorlogo.com/api/v1/account/usage', {
    headers: { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' },
    signal: AbortSignal.timeout(20_000),
  })
  if (!response.ok) throw new Error(`Worldvectorlogo usage check failed with HTTP ${response.status}`)
  const body = await response.json() as {
    data?: {
      credits?: {
        plan_remaining?: number
        addon_remaining?: number
      }
    }
  }
  const credits = body.data?.credits
  return credits ? (credits.plan_remaining ?? 0) + (credits.addon_remaining ?? 0) : null
}

function searchCachePath(query: string, cacheDirectory: string): string {
  const cacheKey = createHash('sha256').update(normalizeCompanyName(query)).digest('hex')
  return join(cacheDirectory, `${cacheKey}.json`)
}

async function hasCachedSearch(query: string, cacheDirectory: string): Promise<boolean> {
  try {
    const cached = await readJson<CachedSearch>(searchCachePath(query, cacheDirectory))
    return cached.query.toLowerCase() === query.toLowerCase() && Array.isArray(cached.response.data)
  } catch {
    return false
  }
}

async function searchLogos(
  query: string,
  apiKey: string,
  cacheDirectory: string,
  refresh: boolean,
  gate: StartGate,
  state: SearchState,
): Promise<SearchResponse> {
  const cachePath = searchCachePath(query, cacheDirectory)
  if (!refresh) {
    try {
      const cached = await readJson<CachedSearch>(cachePath)
      if (cached.query.toLowerCase() === query.toLowerCase() && Array.isArray(cached.response.data)) {
        state.cacheHits += 1
        return cached.response
      }
    } catch {
      // A missing or malformed cache entry is replaced by a fresh API request.
    }
  }
  if (state.requests >= state.limit) throw new Error(`Search request budget exhausted at ${state.limit}`)

  await gate.wait()
  state.requests += 1
  let response: Response | null = null
  let body: SearchResponse | null = null
  for (let attempt = 0; attempt < 2; attempt += 1) {
    response = await fetch(`https://worldvectorlogo.com/api/v1/logos/search?${new URLSearchParams({ q: query, per_page: '50' })}`, {
      headers: { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' },
      signal: AbortSignal.timeout(30_000),
    })
    body = await response.json() as SearchResponse
    if (response.status !== 429 || body.error?.code !== 'rate_limit_exceeded') break
    const retryAfter = Number(response.headers.get('retry-after') ?? '2')
    await sleep(Math.max(1, retryAfter) * 1000)
  }
  if (!response || !body) throw new Error('Worldvectorlogo search did not return a response')
  const remaining = Number(response.headers.get('x-ratelimit-remaining'))
  if (Number.isFinite(remaining)) state.remaining = remaining
  if (response.status === 401) throw new Error('Worldvectorlogo API key was rejected')
  if (response.status === 429 && body.error?.code === 'insufficient_credits') {
    throw new Error('Worldvectorlogo account has insufficient credits; no retry was attempted')
  }
  if (!response.ok) throw new Error(`Worldvectorlogo search failed with HTTP ${response.status}: ${body.error?.code ?? 'unknown_error'}`)
  await writeJson(cachePath, {
    query,
    fetchedAt: new Date().toISOString(),
    remaining: Number.isFinite(remaining) ? remaining : null,
    response: body,
  } satisfies CachedSearch)
  return body
}

function evaluateSearch(
  entity: CompanyEntity,
  query: string,
  response: SearchResponse,
  rules: RulesSource,
): LogoSelection {
  const forcedSlug = rules.forcedSelections?.[entity.id]
  const rejectedSlugs = new Set(rules.rejectedSlugs?.[entity.id] ?? [])
  const candidates = parseCandidates(response).filter(candidate => !rejectedSlugs.has(candidate.slug))
  if (forcedSlug) {
    const forced = candidates.find(candidate => candidate.slug === forcedSlug)
    if (forced) {
      return {
        status: 'selected',
        selected: forced,
        reason: 'manual_override',
        evaluations: [{
          candidate: forced,
          score: 100,
          rejected: false,
          reason: 'manual_override',
          matchedName: entity.name,
          normalizedName: normalizeCompanyName(forced.name),
        }],
      }
    }
  }
  return selectCompanyLogo({ name: entity.name, aliases: entity.aliases }, candidates, rules)
}

function safeFilePart(value: string): string {
  return value.normalize('NFKD').toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '') || 'company'
}

function logoFilePath(entity: CompanyEntity): string {
  if (entity.rank !== null && entity.fortuneSlug) {
    return `fortune-global-500-2026/${String(entity.rank).padStart(4, '0')}-${safeFilePart(entity.fortuneSlug)}.svg`
  }
  return `domestic-internet/${safeFilePart(entity.id)}.svg`
}

async function downloadSvg(
  candidate: LogoSearchCandidate,
  targetPath: string,
): Promise<{ bytes: number; sha256: string }> {
  if (!isAllowedSvgUrl(candidate.svg_url)) throw new Error('Candidate SVG URL is outside the allowed CDN')
  const response = await fetch(candidate.svg_url, {
    headers: { Accept: 'image/svg+xml' },
    signal: AbortSignal.timeout(30_000),
  })
  if (!response.ok) throw new Error(`SVG download failed with HTTP ${response.status}`)
  const contentType = response.headers.get('content-type') ?? ''
  if (!contentType.toLowerCase().includes('svg')) throw new Error(`Unexpected SVG content type: ${contentType || 'missing'}`)
  const body = new Uint8Array(await response.arrayBuffer())
  const validation = validateSvg(body)
  if (!validation.valid) throw new Error(`Invalid SVG: ${validation.reason}`)
  await mkdir(dirname(targetPath), { recursive: true })
  const temporaryPath = `${targetPath}.tmp`
  await writeFile(temporaryPath, body)
  await rename(temporaryPath, targetPath)
  return { bytes: body.byteLength, sha256: createHash('sha256').update(body).digest('hex') }
}

function alternativesFrom(selection: LogoSelection): CatalogEntry['alternatives'] {
  return selection.evaluations.slice(0, 5).map((item: CandidateEvaluation) => ({
    name: item.candidate.name,
    slug: item.candidate.slug,
    downloads: item.candidate.downloads,
    score: item.score,
    reason: item.reason,
  }))
}

function csvCell(value: unknown): string {
  const text = value === null || value === undefined ? '' : String(value)
  return `"${text.replace(/"/g, '""')}"`
}

function htmlEscape(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function renderHtml(catalog: {
  generatedAt: string
  summary: Record<EntryStatus, number>
  entries: CatalogEntry[]
}): string {
  const card = (entry: CatalogEntry) => {
    const image = entry.file && entry.status === 'downloaded'
      ? `<img src="${htmlEscape(entry.file)}" alt="${htmlEscape(entry.match.logoName ?? entry.company)}" loading="lazy">`
      : `<div class="missing">${htmlEscape(entry.status)}</div>`
    const title = entry.rank ? `#${entry.rank} ${entry.company}` : entry.company
    return `<article class="card ${entry.status}" data-status="${entry.status}" data-collections="${htmlEscape(entry.collections.join(' '))}">
${image}
<h3>${htmlEscape(title)}</h3>
<p>${htmlEscape(entry.match.logoName ?? entry.match.reason)}</p>
${entry.collections.includes('domestic-internet') ? '<span class="tag">国内互联网</span>' : ''}
${entry.collections.includes('fortune-global-500-2026') ? '<span class="tag">Global 500</span>' : ''}
</article>`
  }
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Company Logo Catalog</title>
<style>
:root{font-family:Inter,Arial,"PingFang SC",sans-serif;color:#17211b;background:#eef1ec}
*{box-sizing:border-box}body{margin:0}header{padding:28px max(20px,4vw);background:#17211b;color:#fff;position:sticky;top:0;z-index:2}
h1{margin:0 0 8px;font-size:28px}header p{margin:4px 0;color:#cbd4cc}.metrics{display:flex;gap:22px;flex-wrap:wrap;margin-top:16px}
.metric strong{display:block;font-size:22px}.metric span{font-size:12px;color:#aebdb1}.toolbar{display:flex;gap:8px;flex-wrap:wrap;margin-top:14px}
button{border:1px solid #59675d;background:#25332a;color:#fff;border-radius:5px;padding:7px 10px;cursor:pointer}
main{padding:24px max(20px,4vw) 60px}.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:10px}
.card{min-height:178px;background:#fff;border:1px solid #d5dbd4;border-radius:6px;padding:14px;display:flex;flex-direction:column;align-items:flex-start}
.card img{width:100%;height:82px;object-fit:contain;object-position:left center;margin-bottom:12px}
.card h3{font-size:13px;line-height:1.35;margin:auto 0 5px}.card p{font-size:11px;line-height:1.35;color:#647067;margin:0}
.tag{display:inline-block;margin-top:8px;margin-right:4px;font-size:10px;background:#e7ece6;padding:2px 5px;border-radius:3px}
.missing{height:82px;width:100%;display:grid;place-items:center;background:#f3f0ec;color:#876e58;font-size:11px;margin-bottom:12px}
.ambiguous,.no_match,.download_failed{border-color:#d8c5ae}footer{color:#657168;font-size:12px;margin-top:28px;max-width:820px;line-height:1.6}
</style>
</head>
<body>
<header>
<h1>Company Logo Catalog</h1>
<p>Worldvectorlogo API · Fortune Global 500 2026 + 国内互联网企业</p>
<div class="metrics">
<div class="metric"><strong>${catalog.summary.downloaded}</strong><span>已下载</span></div>
<div class="metric"><strong>${catalog.summary.no_match}</strong><span>无匹配</span></div>
<div class="metric"><strong>${catalog.summary.ambiguous}</strong><span>待复核</span></div>
<div class="metric"><strong>${catalog.summary.download_failed}</strong><span>下载失败</span></div>
</div>
<div class="toolbar">
<button data-filter="all">全部</button>
<button data-filter="downloaded">已下载</button>
<button data-filter="no_match">无匹配</button>
<button data-filter="ambiguous">待复核</button>
<button data-collection="domestic-internet">国内互联网</button>
</div>
</header>
<main>
<div class="grid">${catalog.entries.map(card).join('\n')}</div>
<footer>生成时间：${htmlEscape(catalog.generatedAt)}。Logo 及相关商标归各公司所有，此目录仅用于公司身份识别，不代表合作、赞助或授权。</footer>
</main>
<script>
const cards=[...document.querySelectorAll('.card')];
document.querySelectorAll('[data-filter]').forEach(button=>button.addEventListener('click',()=>cards.forEach(card=>card.hidden=button.dataset.filter!=='all'&&card.dataset.status!==button.dataset.filter)));
document.querySelectorAll('[data-collection]').forEach(button=>button.addEventListener('click',()=>cards.forEach(card=>card.hidden=!card.dataset.collections.split(' ').includes(button.dataset.collection))));
</script>
</body>
</html>
`
}

const apiKey = process.env.WORLDVECTORLOGO_API_KEY
if (!apiKey) throw new Error('Set WORLDVECTORLOGO_API_KEY in the process environment before running this command')
const sourcePath = resolve(option('--source') ?? 'assets/company-logos/sources/fortune-global-500-2026.json')
const domesticPath = resolve(option('--domestic') ?? 'assets/company-logos/domestic-internet-companies.json')
const rulesPath = resolve(option('--rules') ?? 'assets/company-logos/rules.json')
const outputDirectory = resolve(option('--output-dir') ?? 'assets/company-logos')
const cacheDirectory = resolve(option('--cache-dir') ?? '.local/company-logo-search-cache')
const concurrency = positiveInteger('--concurrency', 3)
const intervalMs = positiveInteger('--interval-ms', 300)
const requestedLimit = positiveInteger('--max-search-requests', 900)
const companyLimit = option('--limit') ? positiveInteger('--limit', 0) : null
const maxQueriesPerCompany = positiveInteger('--max-queries-per-company', 3)
const newSearchLimit = option('--new-searches-per-company')
  ? nonNegativeInteger('--new-searches-per-company')
  : null
const collectionFilters = unique((option('--collection') ?? '').split(',').filter(Boolean))
const refreshSearch = flag('--refresh-search')
const failOnReview = flag('--fail-on-review')

const [fortune, domestic, rules] = await Promise.all([
  readJson<FortuneSource>(sourcePath),
  readJson<DomesticSource>(domesticPath),
  readJson<RulesSource>(rulesPath),
])
assertRules(rules)
if (fortune.companies.length !== 500) throw new Error(`Fortune source must contain 500 companies, received ${fortune.companies.length}`)
const entities = buildEntities(fortune, domestic, rules)
const filteredEntities = collectionFilters.length
  ? entities.filter(entity => entity.collections.some(collection => collectionFilters.includes(collection)))
  : entities
const selectedEntities = companyLimit ? filteredEntities.slice(0, companyLimit) : filteredEntities
const availableCredits = await requestUsage(apiKey)
const state: SearchState = {
  remaining: availableCredits,
  requests: 0,
  cacheHits: 0,
  limit: availableCredits === null ? requestedLimit : Math.min(requestedLimit, Math.max(0, availableCredits - 5)),
}
if (state.limit < 1) throw new Error('Worldvectorlogo account does not have enough credits for this run')
console.log(`Prepared ${entities.length} unique companies; processing ${selectedEntities.length}`)

const gate = new StartGate(intervalMs)
const searchPromises = new Map<string, Promise<SearchResponse>>()
let completed = 0
const startedAt = new Date().toISOString()
const processedEntries = await mapConcurrent(selectedEntities, concurrency, async entity => {
  const attemptedQueries: string[] = []
  let selection: LogoSelection | null = null
  let selectedQuery = entity.queries[0]
  let searchError: string | null = null
  let newSearches = 0

  for (const query of entity.queries.slice(0, maxQueriesPerCompany)) {
    const cached = !refreshSearch && await hasCachedSearch(query, cacheDirectory)
    if (!cached && newSearchLimit !== null && newSearches >= newSearchLimit) continue
    if (!cached) newSearches += 1
    attemptedQueries.push(query)
    selectedQuery = query
    try {
      const normalizedQuery = query.toLowerCase()
      let promise = searchPromises.get(normalizedQuery)
      if (!promise) {
        promise = searchLogos(query, apiKey, cacheDirectory, refreshSearch, gate, state)
        searchPromises.set(normalizedQuery, promise)
      }
      const response = await promise
      selection = evaluateSearch(entity, query, response, rules)
      if (selection.status === 'selected') break
    } catch (error) {
      searchError = error instanceof Error ? error.message : 'unknown_search_error'
      break
    }
  }

  completed += 1
  if (completed % 10 === 0 || completed === selectedEntities.length) {
    process.stdout.write(`\rSearched ${completed}/${selectedEntities.length}; requests=${state.requests}; cache=${state.cacheHits}`)
  }

  const fallbackSelection: LogoSelection = {
    status: 'no_match',
    selected: null,
    reason: searchError ?? 'No search query produced a company-level match.',
    evaluations: [],
  }
  const resolvedSelection = selection ?? fallbackSelection
  const baseEntry: CatalogEntry = {
    entityId: entity.id,
    source: entity.rank !== null ? 'fortune-global-500-2026' : 'domestic-internet',
    sourceId: entity.fortuneSlug ?? entity.domesticIds[0] ?? entity.id,
    collections: entity.collections,
    rank: entity.rank,
    company: entity.name,
    query: selectedQuery,
    attemptedQueries,
    status: resolvedSelection.status === 'selected' ? 'downloaded' : resolvedSelection.status,
    match: {
      status: resolvedSelection.status,
      reason: resolvedSelection.reason,
      score: resolvedSelection.selected
        ? resolvedSelection.evaluations.find(item => item.candidate.slug === resolvedSelection.selected?.slug)?.score ?? null
        : null,
      logoName: resolvedSelection.selected?.name ?? null,
      logoSlug: resolvedSelection.selected?.slug ?? null,
      sourcePage: resolvedSelection.selected?.links?.web ?? null,
      svgUrl: resolvedSelection.selected?.svg_url ?? null,
    },
    alternatives: alternativesFrom(resolvedSelection),
    file: null,
    bytes: null,
    sha256: null,
    retrievedAt: new Date().toISOString(),
    error: searchError,
  }

  if (!resolvedSelection.selected) return baseEntry
  const file = logoFilePath(entity)
  try {
    const downloaded = await downloadSvg(resolvedSelection.selected, join(outputDirectory, file))
    return {
      ...baseEntry,
      status: 'downloaded' as const,
      file,
      bytes: downloaded.bytes,
      sha256: downloaded.sha256,
    }
  } catch (error) {
    return {
      ...baseEntry,
      status: 'download_failed' as const,
      error: error instanceof Error ? error.message : 'unknown_download_error',
    }
  }
})

let retainedEntries: CatalogEntry[] = []
if (selectedEntities.length !== entities.length) {
  try {
    const existing = await readJson<ExistingCatalog>(join(outputDirectory, 'catalog.json'))
    retainedEntries = (existing.entries ?? [])
      .filter(entry => !selectedEntities.some(entity => entity.id === (entry.entityId ?? entry.sourceId)))
      .map(entry => ({ ...entry, entityId: entry.entityId ?? entry.sourceId }))
  } catch {
    throw new Error('Filtered collection updates require an existing catalog.json to preserve unprocessed companies')
  }
}
const entityOrder = new Map(entities.map((entity, index) => [entity.id, index]))
const entries = [...retainedEntries, ...processedEntries].sort(
  (left, right) => (entityOrder.get(left.entityId) ?? Number.MAX_SAFE_INTEGER) - (entityOrder.get(right.entityId) ?? Number.MAX_SAFE_INTEGER),
)

const summary = entries.reduce<Record<EntryStatus, number>>((counts, entry) => {
  counts[entry.status] += 1
  return counts
}, { downloaded: 0, no_match: 0, ambiguous: 0, download_failed: 0 })
const generatedAt = new Date().toISOString()
const catalog = {
  version: 1,
  generatedAt,
  sources: {
    fortuneGlobal500: {
      edition: fortune.edition,
      url: fortune.source.url,
      retrievedAt: fortune.source.retrievedAt,
      sourceSha256: fortune.source.sourceSha256,
    },
    domesticInternet: {
      scope: domestic.scope,
      companyCount: domestic.companies.length,
    },
    worldvectorlogo: {
      apiBase: 'https://worldvectorlogo.com/api/v1',
      documentation: 'https://worldvectorlogo.com/api/docs',
      searchCacheDirectory: relative(process.cwd(), cacheDirectory),
    },
  },
  selectionRules: {
    exactCompanyOrAliasOnly: true,
    productMarkersRejected: rules.productMarkerTokens,
    ambiguousScoresAreNotDownloaded: true,
  },
  usage: {
    startedAt,
    completedAt: generatedAt,
    apiRequests: state.requests,
    cacheHits: state.cacheHits,
    creditsRemaining: state.remaining,
  },
  summary,
  entries,
}
await writeJson(join(outputDirectory, 'catalog.json'), catalog)

const csvRows = [
  ['collections', 'rank', 'company', 'status', 'query', 'logo_name', 'logo_slug', 'file', 'sha256', 'source_page', 'reason'],
  ...entries.map(entry => [
    entry.collections.join('|'),
    entry.rank ?? '',
    entry.company,
    entry.status,
    entry.query,
    entry.match.logoName ?? '',
    entry.match.logoSlug ?? '',
    entry.file ?? '',
    entry.sha256 ?? '',
    entry.match.sourcePage ?? '',
    entry.error ?? entry.match.reason,
  ]),
]
await writeFile(join(outputDirectory, 'catalog.csv'), `${csvRows.map(row => row.map(csvCell).join(',')).join('\n')}\n`)
await writeFile(join(outputDirectory, 'index.html'), renderHtml({ generatedAt, summary, entries }))
await writeFile(join(outputDirectory, 'selection-report.md'), [
  '# Company Logo Selection Report',
  '',
  `Generated: ${generatedAt}`,
  '',
  `- Downloaded: ${summary.downloaded}`,
  `- No match: ${summary.no_match}`,
  `- Ambiguous: ${summary.ambiguous}`,
  `- Download failed: ${summary.download_failed}`,
  `- API requests: ${state.requests}`,
  `- Cache hits: ${state.cacheHits}`,
  `- Credits remaining: ${state.remaining ?? 'unknown'}`,
  '',
  '## Needs review',
  '',
  ...entries.filter(entry => entry.status !== 'downloaded').map(entry => {
    const rank = entry.rank ? `#${entry.rank} ` : ''
    const alternatives = entry.alternatives.slice(0, 3).map(item => `${item.name} (${item.slug})`).join('; ')
    return `- ${rank}${entry.company}: ${entry.status}; ${entry.error ?? entry.match.reason}${alternatives ? `; candidates: ${alternatives}` : ''}`
  }),
  '',
].join('\n'))

console.log(`\nDownloaded ${summary.downloaded}/${entries.length} logos`)
console.log(`No match: ${summary.no_match}; ambiguous: ${summary.ambiguous}; failed: ${summary.download_failed}`)
console.log(`API requests: ${state.requests}; cache hits: ${state.cacheHits}; credits remaining: ${state.remaining ?? 'unknown'}`)
console.log(`Catalog: ${join(outputDirectory, 'index.html')}`)
if (failOnReview && (summary.no_match || summary.ambiguous || summary.download_failed)) process.exitCode = 1
