/** Sync the official Fortune Global 500 company list into a traceable local source file. */
import { createHash } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'

interface FortuneJsonLd {
  headline?: string
  datePublished?: string
  dateModified?: string
  itemListElement?: Array<{
    position?: number
    item?: {
      '@id'?: string
      name?: string
    }
  }>
}

function option(name: string): string | undefined {
  const index = process.argv.indexOf(name)
  return index >= 0 ? process.argv[index + 1] : undefined
}

const sourceUrl = option('--url') ?? 'https://fortune.com/ranking/global500/'
const outputPath = resolve(option('--output') ?? 'assets/company-logos/sources/fortune-global-500-2026.json')
const response = await fetch(sourceUrl, {
  headers: {
    Accept: 'text/html',
    'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/145 Safari/537.36',
  },
  signal: AbortSignal.timeout(30_000),
})
if (!response.ok) throw new Error(`Fortune request failed with HTTP ${response.status}`)
const html = await response.text()
const scriptMatch = html.match(/<script[^>]*id="json-schema"[^>]*>([\s\S]*?)<\/script>/)
if (!scriptMatch) throw new Error('Fortune JSON-LD script was not found')
const jsonLd = JSON.parse(scriptMatch[1]) as FortuneJsonLd
const companies = (jsonLd.itemListElement ?? [])
  .map(item => ({
    rank: item.position,
    name: item.item?.name,
    fortuneUrl: item.item?.['@id'],
    fortuneSlug: item.item?.['@id']?.match(/\/company\/([^/]+)\/?$/)?.[1],
  }))
  .sort((left, right) => (left.rank ?? 0) - (right.rank ?? 0))

if (companies.length !== 500) throw new Error(`Expected 500 Fortune companies, received ${companies.length}`)
for (const [index, company] of companies.entries()) {
  if (company.rank !== index + 1 || !company.name || !company.fortuneUrl || !company.fortuneSlug) {
    throw new Error(`Invalid Fortune company entry at rank ${index + 1}`)
  }
}

const output = {
  version: 1,
  edition: '2026',
  source: {
    name: 'Fortune Global 500',
    url: sourceUrl,
    headline: jsonLd.headline ?? null,
    datePublishedRaw: jsonLd.datePublished ?? null,
    dateModifiedRaw: jsonLd.dateModified ?? null,
    retrievedAt: new Date().toISOString(),
    sourceSha256: createHash('sha256').update(html).digest('hex'),
  },
  companies,
}
await mkdir(dirname(outputPath), { recursive: true })
await writeFile(outputPath, `${JSON.stringify(output, null, 2)}\n`)
console.log(`Wrote ${companies.length} Fortune Global 500 companies to ${outputPath}`)
