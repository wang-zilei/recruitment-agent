/** Build one company-named SVG per company from the verified logo sources. */
import { createHash } from 'node:crypto'
import { copyFile, mkdir, readdir, readFile, stat, unlink, writeFile } from 'node:fs/promises'
import { basename, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { validateSvg } from './fetch-logotypus-china'
import { companyNameTokens, matchableCompanyName, type CompanyLogoRules } from './company-logo-matcher'

interface CatalogEntry {
  entityId: string
  company: string
  collections: string[]
  status: 'downloaded' | 'no_match' | 'ambiguous' | 'download_failed'
  file: string | null
  bytes: number | null
  sha256: string | null
  retrievedAt: string
  match: {
    sourcePage: string | null
    svgUrl: string | null
    logoName: string | null
  }
}

interface Catalog {
  entries: CatalogEntry[]
}

interface DomesticSource {
  companies: Array<{
    id: string
    name: string
    aliases: string[]
    query: string
    fallbackQueries: string[]
  }>
}

interface RulesSource extends CompanyLogoRules {
  fortuneOverrides: Record<string, { query?: string; aliases?: string[] }>
}

interface ChinaManifest {
  entries: Array<{
    slug: string
    name: string
    status: 'downloaded' | 'download_failed'
    file: string | null
    bytes: number | null
    sha256: string | null
    sourcePage: string
    archiveUrl: string | null
    assetArchiveTimestamp: string | null
  }>
}

interface LogoIndexEntry {
  id: string
  title: string
  url: string
}

interface GankRecord {
  company_name: string
  job_titles: string | null
  locations: string | null
  recruitment_type: string | null
  target_audience: string | null
  updated_at: string | null
  source_record_id: string
}

interface GankSnapshot {
  source: {
    site: string
    url: string
    collected_at: string
    tab: string
  }
  validation: {
    extracted_rows: number
    row_count_matches_site_total: boolean
  }
  records: GankRecord[]
}

interface RecruitmentEvidence {
  status: 'third_party_hiring_signal'
  sourceSite: string
  collectedAt: string
  recordCount: number
  rawCompanyNames: string[]
  latestUpdatedAt: string | null
  recruitmentTypes: string[]
  locations: string[]
  examples: Array<{
    sourceRecordId: string
    jobTitles: string | null
    locations: string | null
    recruitmentType: string | null
    targetAudience: string | null
    updatedAt: string | null
  }>
}

interface CanonicalEntry {
  companyName: string
  companySlug: string
  entityId: string
  aliases: string[]
  collections: string[]
  canonicalFile: string
  bytes: number
  sha256: string
  sourceType: 'worldvectorlogo' | 'logotypus-archive'
  sourcePage: string | null
  sourceAssetUrl: string | null
  sourceFile: string
  retrievedAt: string
  recruitmentEvidence: RecruitmentEvidence | null
  additionalSources: Array<{
    sourceType: 'logotypus-china-archive'
    file: string
    sourcePage: string
    archiveUrl: string | null
  }>
}

const root = resolve('.')
const catalogPath = join(root, 'assets/company-logos/catalog.json')
const domesticPath = join(root, 'assets/company-logos/domestic-internet-companies.json')
const rulesPath = join(root, 'assets/company-logos/rules.json')
const outputDirectory = join(root, 'assets/company-logos/by-company')
const evidencePath = join(root, 'assets/company-logos/sources/china-hiring-evidence-2026-12-04.json')
const chinaManifestPath = join(root, '.local/logotypus/china/manifest.json')
const gankPath = join(root, 'job-discovery/data/gank-campus-latest-2026-12-04.json')
const logoIndexPath = join(root, '.local/logotypus/index/index-20261011.json')
const companyNameIndexPath = join(root, 'assets/company-logos/company-name-index.json')
const reportPath = join(root, 'assets/company-logos/company-library-report.md')
const cleanStale = process.argv.includes('--clean-stale')

const chinaExcluded = new Map<string, string>([
  ['beijing-chengfeng', 'sports_team'],
  ['changchun-yatai', 'sports_team'],
  ['guangzhou', 'sports_team'],
  ['guangzhou-city', 'sports_team'],
  ['jiangsu', 'sports_team'],
  ['kunlun-red-star', 'sports_team'],
  ['qingdao', 'sports_team'],
  ['shandong-taishan', 'sports_team'],
  ['shenzhen', 'sports_team'],
  ['tianjin-tianhai', 'sports_team'],
  ['olympics-2008-beijing', 'event'],
  ['olympics-2022-beijing', 'event'],
  ['expo-2010', 'event'],
  ['tsinghua-university', 'university'],
  ['cctv', 'public_media_organization'],
  ['cgtn', 'public_media_organization'],
  ['cgtn-africa', 'public_media_channel'],
  ['cgtn-america', 'public_media_channel'],
  ['cgtn-russian', 'public_media_channel'],
  ['tiktok', 'product_of_existing_company'],
  ['taobao', 'product_of_existing_company'],
  ['tmall-com', 'product_of_existing_company'],
  ['aliexpress', 'product_of_existing_company'],
  ['ele-me', 'product_of_existing_company'],
  ['discuz', 'software_product'],
  ['blued', 'product_brand'],
  ['shop', 'ambiguous_product'],
])

const approvedAliases = new Map<string, string>([
  ['agbank', 'agricultural-bank-of-china'],
  ['ccb', 'china-construction-bank'],
  ['cnooc group', 'china-national-offshore-oil'],
  ['lenovo', 'lenovo-group'],
  ['trip', 'trip-com-group'],
])

const additionalHiringLogoIds = ['iqvia', 'kla', 'applovin', 'formlabs', '3m', 'modec', 'sea']
const additionalHiringTargets = [{ id: 'keep', title: 'Keep' }]
const additionalIndexExclusions = [
  { id: 'zara', reason: 'product_brand_of_inditex' },
  { id: 'tiktok', reason: 'product_of_bytedance' },
  { id: 'fila', reason: 'brand_entity_requires_review' },
  { id: 'itc', reason: 'ambiguous_acronym' },
  { id: 'keep', reason: 'logotypus_entry_is_google_keep' },
]

function normalizeKey(value: string): string {
  return companyNameTokens(value).join(' ')
}

function cleanGankCompany(value: string): string {
  return value
    .normalize('NFKC')
    .replace(/\s*[（(](?:[^）)]*(?:岗位|专场|发布|批次|单位|合集|热招|急招|新增)[^）)]*)[）)]\s*$/g, '')
    .replace(/\s*[-—_]\s*(?:热招岗位|新增岗位|急招岗位|最新岗位|剩余岗位|第二次发布|校招合集|.*?专场)\s*$/g, '')
    .trim()
}

/** Convert a company identity into the required ASCII company filename. */
export function companyFileSlug(companyName: string, aliases: string[], fallback: string): string {
  const candidates = [companyName, ...aliases, fallback]
  for (const candidate of candidates) {
    const slug = candidate.normalize('NFKD').toLowerCase()
      .replace(/\p{Diacritic}/gu, '')
      .replace(/['’.]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
    if (slug) return slug
  }
  throw new Error(`Cannot derive company filename from ${companyName}`)
}

function unique(values: string[]): string[] {
  return [...new Set(values.map(value => value.trim()).filter(Boolean))]
}

async function readJson<T>(path: string): Promise<T> {
  return JSON.parse(await readFile(path, 'utf8')) as T
}

async function fileRecord(path: string, displayFile: string): Promise<{ bytes: number; sha256: string }> {
  const body = await readFile(path)
  validateSvg(body)
  return {
    bytes: (await stat(path)).size,
    sha256: createHash('sha256').update(body).digest('hex'),
  }
}

function buildAliases(catalog: Catalog, domestic: DomesticSource, rules: RulesSource): Map<string, string[]> {
  const aliases = new Map<string, string[]>()
  for (const entry of catalog.entries) {
    const override = rules.fortuneOverrides[entry.entityId]
    aliases.set(entry.entityId, unique([
      entry.company,
      ...(override?.aliases ?? []),
      ...(override?.query ? [override.query] : []),
    ]))
  }
  const byKey = new Map<string, string[]>()
  for (const [entityId, names] of aliases) {
    for (const name of names) {
      const key = normalizeKey(name)
      if (!byKey.has(key)) byKey.set(key, [])
      byKey.get(key)?.push(entityId)
    }
  }
  for (const company of domestic.companies) {
    const keys = [company.id, company.name, ...company.aliases, company.query, ...company.fallbackQueries]
    const entityId = unique(keys.flatMap(name => byKey.get(normalizeKey(name)) ?? []))[0]
    if (!entityId) continue
    aliases.set(entityId, unique([...(aliases.get(entityId) ?? []), company.name, ...company.aliases]))
  }
  return aliases
}

function buildAliasIndex(entries: Array<{ entityId: string; aliases: string[] }>): Map<string, string[]> {
  const index = new Map<string, string[]>()
  for (const entry of entries) {
    for (const alias of entry.aliases) {
      const key = normalizeKey(alias)
      if (!index.has(key)) index.set(key, [])
      index.get(key)?.push(entry.entityId)
    }
  }
  return index
}

async function downloadLogotypusSvg(entry: LogoIndexEntry): Promise<{
  body: Uint8Array
  archiveUrl: string
  captureTimestamp: string
  assetUrl: string
}> {
  const assetUrl = `https://logotyp.us/file/${entry.id}.svg`
  const query = new URLSearchParams({ url: assetUrl, output: 'json', filter: 'statuscode:200', limit: '-1' })
  const cdxResponse = await fetch(`https://web.archive.org/cdx/search/cdx?${query}`, {
    signal: AbortSignal.timeout(30_000),
  })
  if (!cdxResponse.ok) throw new Error(`archive_index_failed:${cdxResponse.status}`)
  const rows = await cdxResponse.json() as string[][]
  if (rows.length < 2) throw new Error('svg_not_found_in_archive')
  const header = rows[0]
  const row = rows.at(-1) ?? []
  const captureTimestamp = row[header.indexOf('timestamp')]
  if (!/^\d{14}$/.test(captureTimestamp ?? '')) throw new Error('archive_timestamp_invalid')
  const archiveUrl = `https://web.archive.org/web/${captureTimestamp}id_/${assetUrl}`
  const response = await fetch(archiveUrl, { signal: AbortSignal.timeout(30_000) })
  if (!response.ok) throw new Error(`svg_archive_failed:${response.status}`)
  const body = new Uint8Array(await response.arrayBuffer())
  validateSvg(body)
  return { body, archiveUrl: response.url, captureTimestamp, assetUrl }
}

function evidenceSummary(records: GankRecord[], source: GankSnapshot['source']): RecruitmentEvidence {
  const sorted = [...records].sort((left, right) => (right.updated_at ?? '').localeCompare(left.updated_at ?? ''))
  return {
    status: 'third_party_hiring_signal',
    sourceSite: source.site,
    collectedAt: source.collected_at,
    recordCount: records.length,
    rawCompanyNames: unique(records.map(record => record.company_name)).sort(),
    latestUpdatedAt: sorted.find(record => record.updated_at)?.updated_at ?? null,
    recruitmentTypes: unique(records.map(record => record.recruitment_type ?? '')).sort(),
    locations: unique(records.flatMap(record => (record.locations ?? '').split(/[，,、/ ]+/))).sort(),
    examples: sorted.slice(0, 3).map(record => ({
      sourceRecordId: record.source_record_id,
      jobTitles: record.job_titles,
      locations: record.locations,
      recruitmentType: record.recruitment_type,
      targetAudience: record.target_audience,
      updatedAt: record.updated_at,
    })),
  }
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

async function main(): Promise<void> {
  const [catalog, domestic, rules, china, gank, logoIndex] = await Promise.all([
    readJson<Catalog>(catalogPath),
    readJson<DomesticSource>(domesticPath),
    readJson<RulesSource>(rulesPath),
    readJson<ChinaManifest>(chinaManifestPath),
    readJson<GankSnapshot>(gankPath),
    readJson<LogoIndexEntry[]>(logoIndexPath),
  ])
  await mkdir(outputDirectory, { recursive: true })
  await mkdir(join(root, 'assets/company-logos/sources'), { recursive: true })

  const catalogAliases = buildAliases(catalog, domestic, rules)
  const entries = new Map<string, CanonicalEntry>()
  const excluded: Array<{ slug: string; reason: string }> = []
  const errors: Array<{ source: string; item: string; error: string }> = []

  const register = (entry: CanonicalEntry) => {
    const existing = entries.get(entry.companySlug)
    if (existing && existing.entityId !== entry.entityId) {
      throw new Error(`Company filename collision: ${entry.companySlug} (${existing.entityId}, ${entry.entityId})`)
    }
    if (existing) {
      existing.additionalSources.push(...entry.additionalSources)
      existing.aliases = unique([...existing.aliases, ...entry.aliases])
      return existing
    }
    entries.set(entry.companySlug, entry)
    return entry
  }

  for (const entry of catalog.entries) {
    if (entry.status !== 'downloaded' || !entry.file) continue
    const aliases = catalogAliases.get(entry.entityId) ?? [entry.company]
    const slug = companyFileSlug(entry.company, aliases, entry.entityId)
    const sourceFile = join(root, 'assets/company-logos', entry.file)
    try {
      const file = await fileRecord(sourceFile, entry.file)
      const canonicalFile = `by-company/${slug}.svg`
      const target = join(root, 'assets/company-logos', canonicalFile)
      await copyFile(sourceFile, target)
      register({
        companyName: entry.company,
        companySlug: slug,
        entityId: entry.entityId,
        aliases,
        collections: entry.collections,
        canonicalFile,
        bytes: file.bytes,
        sha256: file.sha256,
        sourceType: 'worldvectorlogo',
        sourcePage: entry.match.sourcePage,
        sourceAssetUrl: entry.match.svgUrl,
        sourceFile: entry.file,
        retrievedAt: entry.retrievedAt,
        recruitmentEvidence: null,
        additionalSources: [],
      })
    } catch (error) {
      errors.push({ source: 'catalog', item: entry.entityId, error: error instanceof Error ? error.message : 'copy_failed' })
    }
  }

  const chinaAliasEntries = [...catalog.entries].map(entry => ({
    entityId: entry.entityId,
    aliases: catalogAliases.get(entry.entityId) ?? [entry.company],
  }))
  const chinaAliasIndex = buildAliasIndex(chinaAliasEntries)
  for (const [alias, entityId] of approvedAliases) {
    const key = normalizeKey(alias)
    if (!chinaAliasIndex.has(key)) chinaAliasIndex.set(key, [entityId])
  }

  for (const entry of china.entries) {
    const exclusionReason = chinaExcluded.get(entry.slug)
    if (exclusionReason) {
      excluded.push({ slug: entry.slug, reason: exclusionReason })
      continue
    }
    if (entry.status !== 'downloaded' || !entry.file) {
      errors.push({ source: 'logotypus-china', item: entry.slug, error: entry.status })
      continue
    }
    const matchedIds = unique(chinaAliasIndex.get(normalizeKey(entry.name)) ?? [])
    if (matchedIds.length > 1) {
      errors.push({ source: 'logotypus-china', item: entry.slug, error: `ambiguous_entity:${matchedIds.join(',')}` })
      continue
    }
    const matchedId = matchedIds[0] ?? null
    const catalogEntry = matchedId ? catalog.entries.find(candidate => candidate.entityId === matchedId) : null
    if (matchedId && !catalogEntry) {
      errors.push({ source: 'logotypus-china', item: entry.slug, error: `missing_catalog_entity:${matchedId}` })
      continue
    }
    const companyName = catalogEntry?.company ?? entry.name
    const aliases = unique([
      ...(catalogEntry ? catalogAliases.get(catalogEntry.entityId) ?? [] : []),
      entry.name,
    ])
    const entityId = catalogEntry?.entityId ?? `logotypus:${entry.slug}`
    const slug = companyFileSlug(companyName, aliases, entry.slug)
    const existing = entries.get(slug)
    if (existing) {
      existing.additionalSources.push({
        sourceType: 'logotypus-china-archive',
        file: entry.file,
        sourcePage: entry.sourcePage,
        archiveUrl: entry.archiveUrl,
      })
      existing.aliases = unique([...existing.aliases, ...aliases])
      continue
    }
    const sourceFile = join(root, '.local/logotypus/china', entry.file)
    try {
      const file = await fileRecord(sourceFile, entry.file)
      const canonicalFile = `by-company/${slug}.svg`
      await copyFile(sourceFile, join(root, 'assets/company-logos', canonicalFile))
      register({
        companyName,
        companySlug: slug,
        entityId,
        aliases,
        collections: ['logotypus-china'],
        canonicalFile,
        bytes: file.bytes,
        sha256: file.sha256,
        sourceType: 'logotypus-archive',
        sourcePage: entry.sourcePage,
        sourceAssetUrl: entry.archiveUrl,
        sourceFile: entry.file,
        retrievedAt: entry.assetArchiveTimestamp ?? entry.sourcePage,
        recruitmentEvidence: null,
        additionalSources: [],
      })
    } catch (error) {
      errors.push({ source: 'logotypus-china', item: entry.slug, error: error instanceof Error ? error.message : 'copy_failed' })
    }
  }

  for (const id of additionalHiringLogoIds) {
    const indexEntry = logoIndex.find(entry => entry.id === id)
    if (!indexEntry) {
      errors.push({ source: 'logotypus-index', item: id, error: 'logo_index_entry_not_found' })
      continue
    }
    const slug = companyFileSlug(indexEntry.title, [indexEntry.title], indexEntry.id)
    if (entries.has(slug)) continue
    try {
      const downloaded = await downloadLogotypusSvg(indexEntry)
      const canonicalFile = `by-company/${slug}.svg`
      await writeFile(join(root, 'assets/company-logos', canonicalFile), downloaded.body)
      register({
        companyName: indexEntry.title,
        companySlug: slug,
        entityId: `logotypus:${indexEntry.id}`,
        aliases: [indexEntry.title],
        collections: ['logotypus-china-hiring'],
        canonicalFile,
        bytes: downloaded.body.byteLength,
        sha256: createHash('sha256').update(downloaded.body).digest('hex'),
        sourceType: 'logotypus-archive',
        sourcePage: `https://logotyp.us${indexEntry.url}`,
        sourceAssetUrl: downloaded.archiveUrl,
        sourceFile: `${slug}.svg`,
        retrievedAt: downloaded.captureTimestamp,
        recruitmentEvidence: null,
        additionalSources: [],
      })
    } catch (error) {
      errors.push({ source: 'logotypus-index', item: id, error: error instanceof Error ? error.message : 'download_failed' })
    }
  }

  const canonical = [...entries.values()].sort((left, right) => left.companyName.localeCompare(right.companyName))
  const catalogEntityIds = new Set(catalog.entries.map(entry => entry.entityId))
  const evidenceAliasEntries = [
    ...catalog.entries.map(entry => ({
      entityId: entry.entityId,
      aliases: catalogAliases.get(entry.entityId) ?? [entry.company],
    })),
    ...canonical
      .filter(entry => !catalogEntityIds.has(entry.entityId))
      .map(entry => ({ entityId: entry.entityId, aliases: entry.aliases })),
    ...additionalHiringTargets.map(entry => ({
      entityId: `logotypus:${entry.id}`,
      aliases: [entry.title],
    })),
  ]
  const canonicalAliasIndex = buildAliasIndex(evidenceAliasEntries)
  for (const [alias, entityId] of approvedAliases) {
    const key = normalizeKey(alias)
    if (!canonicalAliasIndex.has(key)) canonicalAliasIndex.set(key, [entityId])
  }
  const evidenceByEntity = new Map<string, GankRecord[]>()
  for (const record of gank.records) {
    const key = normalizeKey(cleanGankCompany(record.company_name))
    for (const entityId of unique(canonicalAliasIndex.get(key) ?? [])) {
      if (!evidenceByEntity.has(entityId)) evidenceByEntity.set(entityId, [])
      evidenceByEntity.get(entityId)?.push(record)
    }
  }
  for (const entry of canonical) {
    const records = evidenceByEntity.get(entry.entityId)
    if (records?.length) entry.recruitmentEvidence = evidenceSummary(records, gank.source)
  }

  const canonicalByEntity = new Map(canonical.map(entry => [entry.entityId, entry]))
  const additionalTargetTitles = new Map(additionalHiringTargets.map(entry => [`logotypus:${entry.id}`, entry.title]))
  const evidenceTargets = [...evidenceByEntity.entries()]
    .map(([entityId, records]) => {
      const canonicalEntry = canonicalByEntity.get(entityId)
      const catalogEntry = catalog.entries.find(entry => entry.entityId === entityId)
      return {
        entityId,
        companyName: canonicalEntry?.companyName ?? catalogEntry?.company ?? additionalTargetTitles.get(entityId) ?? entityId,
        canonicalFile: canonicalEntry?.canonicalFile ?? null,
        ...evidenceSummary(records, gank.source),
      }
    })
    .sort((left, right) => left.companyName.localeCompare(right.companyName))
  const evidenceCompanies = evidenceTargets.filter(entry => entry.canonicalFile)
  const missingHiringCompanies = evidenceTargets.filter(entry => !entry.canonicalFile)
  await writeFile(evidencePath, `${JSON.stringify({
    version: 1,
    generatedAt: new Date().toISOString(),
    source: {
      site: gank.source.site,
      url: gank.source.url,
      collectedAt: gank.source.collected_at,
      tab: gank.source.tab,
      extractedRows: gank.validation.extracted_rows,
      rowCountMatchesSiteTotal: gank.validation.row_count_matches_site_total,
      evidenceBoundary: '第三方校招岗位发现信号；不等于公司官网仍在招聘或所有岗位均有效',
    },
    matchedCompanyCount: evidenceTargets.length,
    companiesWithLogo: evidenceCompanies.length,
    companiesWithoutLogotypusMatch: missingHiringCompanies.length,
    companies: evidenceTargets,
  }, null, 2)}\n`)

  const manifest = {
    version: 1,
    generatedAt: new Date().toISOString(),
    namingRule: 'by-company/{slugify(company-name)}.svg',
    summary: {
      canonicalCompanies: canonical.length,
      fromExistingCatalog: canonical.filter(entry => entry.sourceType === 'worldvectorlogo').length,
      fromLogotypusArchive: canonical.filter(entry => entry.sourceType === 'logotypus-archive').length,
      withChinaHiringSignal: evidenceCompanies.length,
      withoutChinaHiringSignal: canonical.length - evidenceCompanies.length,
      hiringEvidenceCompanies: evidenceTargets.length,
      hiringEvidenceWithoutLogo: missingHiringCompanies.length,
      excludedChinaEntries: excluded.length,
      errors: errors.length,
    },
    usageNotice: 'Company logos and trademarks remain owned by their respective holders. Verify brand rules and authorization before public or commercial use.',
    entries: canonical,
    excludedChinaEntries: excluded,
    excludedCompanyIndexEntries: additionalIndexExclusions,
    errors,
  }
  await writeFile(join(outputDirectory, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`)

  const nameIndex: Record<string, { companyName: string; file: string; entityId: string }> = {}
  for (const entry of canonical) {
    for (const alias of unique([entry.companyName, ...entry.aliases])) {
      const key = normalizeKey(alias)
      if (!key) continue
      const previous = nameIndex[key]
      if (previous && previous.file !== entry.canonicalFile) {
        throw new Error(`Company alias collision: ${alias} (${previous.file}, ${entry.canonicalFile})`)
      }
      nameIndex[key] = { companyName: entry.companyName, file: entry.canonicalFile, entityId: entry.entityId }
    }
  }
  await writeFile(companyNameIndexPath, `${JSON.stringify({
    version: 1,
    generatedAt: new Date().toISOString(),
    entries: nameIndex,
  }, null, 2)}\n`)

  const csvCell = (value: string | number) => `"${String(value).replace(/"/g, '""')}"`
  await writeFile(join(outputDirectory, 'company-index.csv'), [
    ['company_slug', 'company_name', 'canonical_file', 'has_china_hiring_signal', 'hiring_snapshot_rows'].join(','),
    ...canonical.map(entry => [
      entry.companySlug,
      entry.companyName,
      entry.canonicalFile,
      entry.recruitmentEvidence ? 'yes' : 'no',
      entry.recruitmentEvidence?.recordCount ?? 0,
    ].map(csvCell).join(',')),
  ].join('\n') + '\n')

  const reportRows = evidenceTargets
    .map(entry => `| ${escapeHtml(entry.companyName)} | ${entry.canonicalFile ? `\`${escapeHtml(entry.canonicalFile)}\`` : 'Not matched'} | ${entry.recordCount} | ${escapeHtml(entry.latestUpdatedAt ?? '')} |`)
  const report = `# Company Logo Library Report\n\n` +
    `Generated: ${new Date().toISOString()}\n\n` +
    `Canonical company logos: ${canonical.length}. Companies with a China hiring signal in the 2026-12-04 third-party campus snapshot: ${evidenceTargets.length}; ${evidenceCompanies.length} have a Logotyp.us or existing catalog logo, ${missingHiringCompanies.length} remain unmatched.\n\n` +
    `The hiring signal confirms discovery-source demand only. It does not prove an official career page is active now.\n\n` +
    `## Hiring Evidence Join\n\n` +
    `| Company | Canonical file | Snapshot rows | Latest update |\n| --- | --- | ---: | --- |\n${reportRows.join('\n')}\n\n` +
    `## Excluded China Page Entries\n\n` +
    excluded.map(item => `- \`${item.slug}\`: ${item.reason}`).join('\n') +
    `\n\n## Excluded Additional Index Matches\n\n` +
    additionalIndexExclusions.map(item => `- \`${item.id}\`: ${item.reason}`).join('\n') +
    `\n\n## Errors\n\n${errors.length ? errors.map(item => `- ${item.source}/${item.item}: ${item.error}`).join('\n') : 'None.'}\n`
  await writeFile(reportPath, report)

  const gallery = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">` +
    `<title>Company Logo Library</title><style>body{font:14px system-ui;background:#f4f5f2;color:#172018;margin:0;padding:24px}` +
    `h1{margin:0 0 8px}p{margin:0 0 20px;color:#58635b}.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:10px}` +
    `article{background:#fff;border:1px solid #d8ddd7;border-radius:6px;padding:12px;min-height:150px;display:flex;flex-direction:column}` +
    `img{width:100%;height:82px;object-fit:contain}strong{font-size:12px;margin-top:auto;word-break:break-word}</style>` +
    `<h1>Company Logo Library</h1><p>${canonical.length} canonical files, named by company.</p><div class="grid">` +
    canonical.map(entry => `<article><img src="${escapeHtml(basename(entry.canonicalFile))}" alt="${escapeHtml(entry.companyName)}" loading="lazy"><strong>${escapeHtml(entry.companyName)}</strong></article>`).join('') +
    `</div></html>`
  await writeFile(join(outputDirectory, 'index.html'), gallery)

  const expectedFiles = canonical.map(entry => basename(entry.canonicalFile)).sort()
  let actualFiles = (await readdir(outputDirectory)).filter(file => file.endsWith('.svg')).sort()
  const staleFiles = actualFiles.filter(file => !expectedFiles.includes(file))
  if (staleFiles.length && !cleanStale) {
    throw new Error(`Found stale generated SVG files: ${staleFiles.join(', ')}; rerun with --clean-stale`)
  }
  for (const file of staleFiles) await unlink(join(outputDirectory, file))
  actualFiles = (await readdir(outputDirectory)).filter(file => file.endsWith('.svg')).sort()
  if (JSON.stringify(actualFiles) !== JSON.stringify(expectedFiles)) {
    throw new Error('by-company SVG files do not match manifest entries; remove stale files before retrying')
  }
  for (const entry of canonical) {
    const source = await readFile(join(root, 'assets/company-logos', entry.canonicalFile))
    const hash = createHash('sha256').update(source).digest('hex')
    if (hash !== entry.sha256) throw new Error(`Canonical hash mismatch: ${entry.canonicalFile}`)
  }

  console.log(JSON.stringify(manifest.summary, null, 2))
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  await main()
}
