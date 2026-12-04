/** Fetch the China logo collection from public Logotyp.us archive snapshots. */
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

interface SourcePage {
  id: string
  timestamp: string
  url: string
  kind: 'html' | 'xml'
}

interface LogoRecord {
  slug: string
  name: string
  assetUrl: string
  sourcePage: string
  sourceId: string
  archiveTimestamp: string
}

interface DownloadRecord extends LogoRecord {
  status: 'downloaded' | 'download_failed'
  file: string | null
  bytes: number | null
  sha256: string | null
  archiveUrl: string | null
  assetArchiveTimestamp?: string | null
  archiveUrlKind?: 'resolved_capture_url' | 'requested_capture_url' | null
  error: string | null
}

const sources: SourcePage[] = [
  {
    id: 'country-root-2026',
    timestamp: '20261008193941',
    url: 'https://logotyp.us/country/china/',
    kind: 'html',
  },
  {
    id: 'country-root-2025',
    timestamp: '20250126162515',
    url: 'https://logotyp.us/country/china/',
    kind: 'html',
  },
  {
    id: 'country-root-2024',
    timestamp: '20240622140933',
    url: 'https://logotyp.us/country/china/',
    kind: 'html',
  },
  {
    id: 'country-root-2023',
    timestamp: '20230330025237',
    url: 'https://logotyp.us/country/china/',
    kind: 'html',
  },
  {
    id: 'country-root-2022',
    timestamp: '20221203202955',
    url: 'https://logotyp.us/country/china/',
    kind: 'html',
  },
  {
    id: 'country-page-2-2023',
    timestamp: '20230205143010',
    url: 'https://logotyp.us/country/china/page/2/',
    kind: 'html',
  },
  {
    id: 'country-page-3-2023',
    timestamp: '20230205140635',
    url: 'https://logotyp.us/country/china/page/3/',
    kind: 'html',
  },
  {
    id: 'country-page-4-2023',
    timestamp: '20230205134825',
    url: 'https://logotyp.us/country/china/page/4/',
    kind: 'html',
  },
  {
    id: 'country-index-2023',
    timestamp: '20230223155326',
    url: 'https://logotyp.us/country/china/index.xml',
    kind: 'xml',
  },
]

const userAgent = 'RecruitmentAgentLogoResearch/1.0'
const outputDirectory = resolve(option('--output-dir') ?? '.local/logotypus/china')
const concurrency = positiveInteger('--concurrency', 2)
const intervalMs = positiveInteger('--interval-ms', 1000)
const refresh = process.argv.includes('--refresh')

function option(name: string): string | undefined {
  const index = process.argv.indexOf(name)
  return index >= 0 ? process.argv[index + 1] : undefined
}

function positiveInteger(name: string, fallback: number): number {
  const raw = option(name)
  if (!raw) return fallback
  const value = Number(raw)
  if (!Number.isInteger(value) || value < 1) throw new Error(`${name} must be a positive integer`)
  return value
}

function sleep(milliseconds: number): Promise<void> {
  return new Promise(resolveSleep => setTimeout(resolveSleep, milliseconds))
}

class StartGate {
  private tail: Promise<void> = Promise.resolve()
  private nextStart = 0

  constructor(private readonly delayMs: number) {}

  async wait(): Promise<void> {
    const current = this.tail.then(async () => {
      const waitMs = Math.max(0, this.nextStart - Date.now())
      if (waitMs) await sleep(waitMs)
      this.nextStart = Date.now() + this.delayMs
    })
    this.tail = current.catch(() => undefined)
    await current
  }
}

const requestGate = new StartGate(intervalMs)

async function fetchWithRetry(url: string, accept: string): Promise<Response> {
  let lastError: unknown = null
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      await requestGate.wait()
      const response = await fetch(url, {
        headers: { Accept: accept, 'User-Agent': userAgent },
        signal: AbortSignal.timeout(30_000),
      })
      if (response.ok || response.status === 404) return response
      await response.body?.cancel()
      if (response.status === 401 || response.status === 403) {
        throw new Error(`access_blocked:HTTP_${response.status}`)
      }
      lastError = new Error(`HTTP ${response.status}`)
    } catch (error) {
      if (error instanceof Error && error.message.startsWith('access_blocked:')) throw error
      lastError = error
    }
    await sleep(500 * (attempt + 1))
  }
  throw lastError instanceof Error ? lastError : new Error('request_failed')
}

function archiveUrl(source: SourcePage): string {
  return `https://web.archive.org/web/${source.timestamp}id_/${source.url}`
}

/** Remove the site's preview/download suffix without changing the brand name. */
export function normalizeName(value: string): string {
  return value
    .replace(/\s+logo vector - free SVG download$/i, '')
    .replace(/\s+Logo Preview$/i, '')
    .replace(/\s+Logo$/i, '')
    .trim()
}

/** Read logo image URLs and names from a historical country page. */
export function parseHtml(html: string, source: SourcePage): LogoRecord[] {
  return parseMarkupRows(html, '//img', '@src', '@alt', true)
    .flatMap(([assetUrl, name]) => toLogoRecord(assetUrl, name, source))
}

/** Read each RSS item's title and image using XML paths, not image-caption suffixes. */
export function parseXml(xml: string, source: SourcePage): LogoRecord[] {
  return parseMarkupRows(xml, '/rss/channel/item', 'image/url', 'title', false)
    .flatMap(([assetUrl, name]) => toLogoRecord(assetUrl, name, source))
}

function parseMarkupRows(markup: string, path: string, first: string, second: string, html: boolean): string[][] {
  const args = ['--nonet', ...(html ? ['--html', '--recover', '--nowarning'] : [])]
  const query = (xpath: string) => execFileSync('xmllint', [...args, '--xpath', xpath, '-'], {
    input: markup,
    encoding: 'utf8',
    timeout: 10_000,
    maxBuffer: 10 * 1024 * 1024,
    stdio: ['pipe', 'pipe', 'pipe'],
  })
  const count = Number(query(`count(${path})`).trim())
  if (!Number.isInteger(count) || count < 1 || count > 2000) throw new Error('invalid_source_item_count')
  const fields = Array.from({ length: count }, (_, index) => {
    const item = `(${path})[${index + 1}]`
    return `string(${item}/${first}), '\t', string(${item}/${second}), '\n'`
  })
  return query(`concat(${fields.join(',')})`).trimEnd().split('\n').map(line => line.split('\t'))
}

function toLogoRecord(asset: string, name: string, source: SourcePage): LogoRecord[] {
  if (!asset || !name) return []
  const url = new URL(asset, source.url)
  const match = url.pathname.match(/^\/(file|files)\/([a-z0-9]+(?:-[a-z0-9]+)*)\.svg$/i)
  if (url.origin !== 'https://logotyp.us' || url.search || url.hash || !match) return []
  return [{
    slug: match[2],
    name: normalizeName(name),
    assetUrl: url.href,
    sourcePage: source.url,
    sourceId: source.id,
    archiveTimestamp: source.timestamp,
  }]
}

async function discover(): Promise<{ records: LogoRecord[]; errors: Array<{ source: SourcePage; error: string }> }> {
  const bySlug = new Map<string, LogoRecord>()
  const errors: Array<{ source: SourcePage; error: string }> = []
  for (const source of sources) {
    const url = archiveUrl(source)
    try {
      const response = await fetchWithRetry(url, source.kind === 'xml' ? 'application/xml' : 'text/html')
      if (response.status === 404) {
        errors.push({ source, error: 'archive_page_not_found' })
        continue
      }
      const body = await response.text()
      const records = source.kind === 'xml' ? parseXml(body, source) : parseHtml(body, source)
      for (const record of records) {
        if (!bySlug.has(record.slug)) bySlug.set(record.slug, record)
      }
      console.log(`Discovered ${records.length} entries from ${source.id}`)
    } catch (error) {
      errors.push({ source, error: error instanceof Error ? error.message : 'archive_page_fetch_failed' })
    }
  }
  return { records: [...bySlug.values()].sort((left, right) => left.slug.localeCompare(right.slug)), errors }
}

function alternateAssetUrl(record: LogoRecord): string {
  const path = new URL(record.assetUrl).pathname
  const alternatePath = path.startsWith('/file/')
    ? path.replace('/file/', '/files/')
    : path.replace('/files/', '/file/')
  return `https://logotyp.us${alternatePath}`
}

/** Validate downloaded SVG as XML; never load its external DTD or execute it. */
export function validateSvg(body: Uint8Array): void {
  if (body.byteLength < 64 || body.byteLength > 5 * 1024 * 1024) throw new Error('svg_size_invalid')
  const text = new TextDecoder().decode(body).trim()
  if (/<html[\s>]/i.test(text)) throw new Error('html_response')
  const svgStart = text.search(/<svg\b[^>]*>/i)
  if (svgStart < 0 || !/<\/svg>\s*$/i.test(text)) throw new Error('svg_root_invalid')
  if (/<!ENTITY\b/i.test(text)) throw new Error('svg_entity_declaration')
  try {
    const rootName = execFileSync('xmllint', ['--nonet', '--xpath', 'local-name(/*)', '-'], {
      input: body,
      encoding: 'utf8',
      timeout: 5000,
      stdio: ['pipe', 'pipe', 'pipe'],
    }).trim()
    if (rootName !== 'svg') throw new Error('svg_root_invalid')
  } catch {
    throw new Error('svg_xml_invalid')
  }
}

async function fetchSvg(record: LogoRecord): Promise<{ body: Uint8Array; url: string }> {
  const originalUrls = [record.assetUrl, alternateAssetUrl(record)]
  let lastError = 'svg_not_found_in_archive'
  for (const originalUrl of originalUrls) {
    const url = `https://web.archive.org/web/${record.archiveTimestamp}id_/${originalUrl}`
    const response = await fetchWithRetry(url, 'image/svg+xml')
    if (response.status === 404) {
      await response.body?.cancel()
      lastError = 'svg_not_found_in_archive'
      continue
    }
    const body = new Uint8Array(await response.arrayBuffer())
    try {
      validateSvg(body)
      return { body, url: response.url }
    } catch (error) {
      lastError = error instanceof Error ? error.message : 'svg_validation_failed'
    }
  }
  // A source page's date can precede the asset's first capture; query exact URLs only.
  for (const originalUrl of originalUrls) {
    const query = new URLSearchParams({ url: originalUrl, output: 'json', filter: 'statuscode:200', limit: '-1' })
    const response = await fetchWithRetry(`https://web.archive.org/cdx/search/cdx?${query}`, 'application/json')
    if (!response.ok) continue
    const rows: unknown = await response.json()
    if (!Array.isArray(rows) || rows.length < 2) continue
    const header = rows[0] as string[]
    const row = rows.at(-1) as string[]
    const timestamp = row[header.indexOf('timestamp')]
    if (!/^\d{14}$/.test(timestamp ?? '')) continue
    const assetResponse = await fetchWithRetry(`https://web.archive.org/web/${timestamp}id_/${originalUrl}`, 'image/svg+xml')
    if (!assetResponse.ok) continue
    const body = new Uint8Array(await assetResponse.arrayBuffer())
    try {
      validateSvg(body)
      return { body, url: assetResponse.url }
    } catch (error) {
      lastError = error instanceof Error ? error.message : 'svg_validation_failed'
    }
  }
  throw new Error(lastError)
}

async function mapConcurrent<T>(items: T[], worker: (item: T) => Promise<void>): Promise<void> {
  let nextIndex = 0
  const runners = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (nextIndex < items.length) {
      const index = nextIndex
      nextIndex += 1
      await worker(items[index])
    }
  })
  await Promise.all(runners)
}

async function main(): Promise<void> {
  const startedAt = new Date().toISOString()
  const discovery = await discover()
  const records: DownloadRecord[] = []
  let completed = 0
  let reused = 0
  let previousEntries: DownloadRecord[] = []
  try {
    const previous = JSON.parse(await readFile(join(outputDirectory, 'manifest.json'), 'utf8')) as { entries?: DownloadRecord[] }
    previousEntries = previous.entries ?? []
  } catch {
    // The first run has no manifest; no existing asset is assumed to be verified.
  }
  if (discovery.errors.length > 0) {
    const discoveredSlugs = new Set(discovery.records.map(record => record.slug))
    for (const previous of previousEntries) {
      if (!discoveredSlugs.has(previous.slug) && previous.assetUrl) discovery.records.push(previous)
    }
  }
  if (discovery.records.length === 0) throw new Error('No source entries found; existing manifest was preserved')

  await mkdir(join(outputDirectory, 'svgs'), { recursive: true })
  await mapConcurrent(discovery.records, async record => {
    const targetFile = join(outputDirectory, 'svgs', `${record.slug}.svg`)
    try {
      const previous = previousEntries.find(entry => entry.slug === record.slug && entry.status === 'downloaded')
      if (!refresh && previous?.sha256) {
        try {
          const body = await readFile(targetFile)
          validateSvg(body)
          if (createHash('sha256').update(body).digest('hex') === previous.sha256) {
            records.push({
              ...previous,
              name: normalizeName(record.name),
              assetArchiveTimestamp: previous.archiveUrlKind === 'resolved_capture_url'
                ? previous.assetArchiveTimestamp ?? null : null,
              archiveUrlKind: previous.archiveUrlKind ?? 'requested_capture_url',
            })
            reused += 1
            return
          }
        } catch {
          // Missing or damaged assets are downloaded again instead of trusted.
        }
      }
      const downloaded = await fetchSvg(record)
      const temporaryFile = `${targetFile}.tmp`
      await writeFile(temporaryFile, downloaded.body)
      await rename(temporaryFile, targetFile)
      records.push({
        ...record,
        status: 'downloaded',
        file: `svgs/${record.slug}.svg`,
        bytes: downloaded.body.byteLength,
        sha256: createHash('sha256').update(downloaded.body).digest('hex'),
        archiveUrl: downloaded.url,
        assetArchiveTimestamp: downloaded.url.match(/\/web\/(\d{14})/)?.[1] ?? null,
        archiveUrlKind: 'resolved_capture_url',
        error: null,
      })
    } catch (error) {
      records.push({
        ...record,
        status: 'download_failed',
        file: null,
        bytes: null,
        sha256: null,
        archiveUrl: null,
        assetArchiveTimestamp: null,
        archiveUrlKind: null,
        error: error instanceof Error ? error.message : 'svg_download_failed',
      })
    } finally {
      completed += 1
      process.stdout.write(`\rProcessed ${completed}/${discovery.records.length}`)
    }
  })
  process.stdout.write('\n')

  const sortedRecords = records.sort((left, right) => left.slug.localeCompare(right.slug))
  const downloaded = sortedRecords.filter(record => record.status === 'downloaded').length
  const failed = sortedRecords.length - downloaded
  const manifest = {
    version: 2,
    scope: 'Logotyp.us country/china',
    retrievedAt: new Date().toISOString(),
    startedAt,
    sourceMode: 'public-archive-snapshots',
    referenceCollection: {
      claimedLogoCount: 120,
      sourcePage: 'https://logotyp.us/country/china/',
      archiveTimestamp: '20261008193941',
    },
    completeness: 'current_collection_unverified',
    completenessNote: 'This is a union of historical country listings, not a verified current collection. Historical removals or reclassifications are unknown; subtracting its size from 120 does not establish a missing count.',
    discoveredLogoCount: discovery.records.length,
    downloadedLogoCount: downloaded,
    failedLogoCount: failed,
    notDiscoveredCount: null,
    reusedLogoCount: reused,
    sourcePages: sources.map(source => ({ ...source, archiveUrl: archiveUrl(source) })),
    discoveryErrors: discovery.errors,
    usageNotice: 'Local research snapshot only. Logos and trademarks remain owned by their respective holders; verify permissions before public or commercial use.',
    entries: sortedRecords,
  }
  await writeFile(join(outputDirectory, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`)
  const csv = (value: unknown) => `"${String(value ?? '').replace(/"/g, '""')}"`
  await writeFile(join(outputDirectory, 'catalog.csv'), [
    ['slug', 'name', 'status', 'file', 'bytes', 'sha256', 'sourcePage', 'archiveUrl', 'archiveUrlKind', 'assetArchiveTimestamp', 'error'].join(','),
    ...sortedRecords.map(record => [record.slug, record.name, record.status, record.file, record.bytes, record.sha256,
      record.sourcePage, record.archiveUrl, record.archiveUrlKind, record.assetArchiveTimestamp, record.error].map(csv).join(',')),
  ].join('\n') + '\n')
  await writeFile(join(outputDirectory, 'README.md'), `# Logotyp.us China Archive Snapshot\n\n` +
    `Downloaded: ${downloaded}; failed: ${failed}; historical unique entries: ${discovery.records.length}.\n\n` +
    `The 2026-10-08 country page stated 120 logos. This folder merges listings from 2022-2026 and does not prove current full coverage.\n\n` +
    `archiveTimestamp is the listing's date. assetArchiveTimestamp is populated only when the actual asset redirect was recorded; otherwise archiveUrlKind marks a requested, not verified, capture URL.\n\n` +
    `See manifest.json for URLs, per-file SHA256 and failures. Public/commercial usage permissions have not been verified.\n`)
  console.log(`Saved ${downloaded}/${discovery.records.length} SVG files to ${outputDirectory}`)
  console.log(`Reused ${reused} verified files; current collection completeness is unverified`)
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  await main()
}
