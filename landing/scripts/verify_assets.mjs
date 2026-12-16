/** Validate the university logo catalog, files, hashes, dimensions, and CSV parity. */
import { createHash } from 'node:crypto'
import { readFile, readdir } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const ASSET_ROOT = join(ROOT, 'assets', 'universities')
const CATALOG_PATH = join(ASSET_ROOT, 'catalog.json')
const CSV_PATH = join(ASSET_ROOT, 'catalog.csv')
const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
const SUPPORTED_SUFFIXES = new Set(['.png', '.svg'])
const REQUIRED_ITEM_STRINGS = [
  'id',
  'nameZh',
  'nameEn',
  'format',
  'original',
  'white',
]
const REQUIRED_SOURCE_STRINGS = [
  'publisher',
  'pageUrl',
  'assetUrl',
  'retrievedAt',
  'evidence',
]
const EXPECTED_CSV_HEADER = [
  'id',
  'nameZh',
  'nameEn',
  'format',
  'width',
  'height',
  'original',
  'white',
  'originalSha256',
  'whiteSha256',
  'sourcePageUrl',
  'sourceAssetUrl',
  'retrievedAt',
  'processing',
]

const errors = []
let checkedFiles = 0

function fail(message) {
  errors.push(message)
}

function sha256(buffer) {
  return createHash('sha256').update(buffer).digest('hex')
}

function parsePng(buffer) {
  if (buffer.length < 33 || !buffer.subarray(0, 8).equals(PNG_SIGNATURE)) {
    throw new Error('invalid PNG signature')
  }
  if (buffer.toString('ascii', 12, 16) !== 'IHDR') {
    throw new Error('missing PNG IHDR chunk')
  }
  return {
    width: buffer.readUInt32BE(16),
    height: buffer.readUInt32BE(20),
    bitDepth: buffer[24],
    colorType: buffer[25],
  }
}

function parseSvg(text) {
  const match = text.match(/viewBox=["']([^"']+)["']/i)
  if (!match) throw new Error('missing SVG viewBox')
  const parts = match[1].trim().split(/[ ,]+/).map(Number)
  if (parts.length !== 4 || parts.some(Number.isNaN)) {
    throw new Error(`invalid SVG viewBox: ${match[1]}`)
  }
  return { width: parts[2], height: parts[3] }
}

function parseCsv(text) {
  const rows = []
  let row = []
  let value = ''
  let quoted = false

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index]
    if (quoted) {
      if (char === '"' && text[index + 1] === '"') {
        value += '"'
        index += 1
      } else if (char === '"') {
        quoted = false
      } else {
        value += char
      }
      continue
    }
    if (char === '"') quoted = true
    else if (char === ',') {
      row.push(value)
      value = ''
    } else if (char === '\n') {
      row.push(value.replace(/\r$/, ''))
      if (row.some((cell) => cell.length > 0)) rows.push(row)
      row = []
      value = ''
    } else {
      value += char
    }
  }
  if (value.length > 0 || row.length > 0) {
    row.push(value.replace(/\r$/, ''))
    rows.push(row)
  }
  return rows
}

function assertNumberClose(actual, expected, label) {
  if (Math.abs(actual - expected) > 0.02) {
    fail(`${label}: catalog=${expected}, actual=${actual}`)
  }
}

async function inspectAsset(relativePath, item, kind) {
  const absolutePath = join(ASSET_ROOT, relativePath)
  let buffer
  try {
    buffer = await readFile(absolutePath)
  } catch {
    fail(`${item.id}: missing ${kind} file ${relativePath}`)
    return null
  }
  checkedFiles += 1

  const suffix = relativePath.slice(relativePath.lastIndexOf('.')).toLowerCase()
  let metadata
  if (suffix === '.png') {
    try {
      metadata = parsePng(buffer)
    } catch (error) {
      fail(`${item.id}: invalid ${kind} PNG (${error.message})`)
      return null
    }
    if (metadata.bitDepth !== 8 || metadata.colorType !== 6) {
      fail(
        `${item.id}: ${kind} PNG must be 8-bit RGBA, got bitDepth=${metadata.bitDepth}, colorType=${metadata.colorType}`,
      )
    }
  } else if (suffix === '.svg') {
    try {
      metadata = parseSvg(buffer.toString('utf8'))
    } catch (error) {
      fail(`${item.id}: invalid ${kind} SVG (${error.message})`)
      return null
    }
    if (kind === 'white') {
      const colors = [...buffer.toString('utf8').matchAll(/#[0-9a-f]{3,8}\b/gi)].map(
        (match) => match[0].toUpperCase(),
      )
      const nonWhite = colors.filter((color) => color !== '#FFFFFF')
      if (nonWhite.length > 0) {
        fail(`${item.id}: white SVG contains non-white colors ${[...new Set(nonWhite)].join(', ')}`)
      }
    }
  } else {
    fail(`${item.id}: unsupported file suffix ${suffix}`)
    return null
  }

  const expectedCategory = relativePath.split('/')[0]
  if (expectedCategory !== kind) {
    fail(`${item.id}: ${kind} path must start with ${kind}/, got ${relativePath}`)
  }

  return {
    buffer,
    metadata,
    sha256: sha256(buffer),
    suffix,
  }
}

async function main() {
  let catalog
  try {
    catalog = JSON.parse(await readFile(CATALOG_PATH, 'utf8'))
  } catch (error) {
    console.error(`Cannot read catalog: ${error.message}`)
    process.exit(1)
  }

  for (const key of ['version', 'updatedAt', 'scope', 'usageNotice', 'items']) {
    if (!(key in catalog)) fail(`catalog missing top-level field: ${key}`)
  }
  if (!Array.isArray(catalog.items) || catalog.items.length === 0) {
    fail('catalog.items must be a non-empty array')
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(catalog.updatedAt ?? '')) {
    fail(`catalog.updatedAt must be YYYY-MM-DD, got ${catalog.updatedAt}`)
  }

  const seenIds = new Set()
  const expectedOriginal = new Set()
  const expectedWhite = new Set()
  const rows = []

  for (const item of catalog.items ?? []) {
    for (const field of REQUIRED_ITEM_STRINGS) {
      if (typeof item[field] !== 'string' || item[field].length === 0) {
        fail(`catalog item missing string field ${field}: ${JSON.stringify(item)}`)
      }
    }
    if (seenIds.has(item.id)) fail(`duplicate catalog id: ${item.id}`)
    seenIds.add(item.id)

    for (const field of ['width', 'height']) {
      if (typeof item[field] !== 'number' || item[field] <= 0) {
        fail(`${item.id}: ${field} must be a positive number`)
      }
    }
    if (!item.source || typeof item.source !== 'object') {
      fail(`${item.id}: missing source object`)
    } else {
      for (const field of REQUIRED_SOURCE_STRINGS) {
        if (typeof item.source[field] !== 'string' || item.source[field].length === 0) {
          fail(`${item.id}: source.${field} is required`)
        }
      }
      for (const field of ['pageUrl', 'assetUrl']) {
        if (!/^https:\/\//.test(item.source[field] ?? '')) {
          fail(`${item.id}: source.${field} must be an https URL`)
        }
      }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(item.source.retrievedAt ?? '')) {
        fail(`${item.id}: source.retrievedAt must be YYYY-MM-DD`)
      }
    }
    if (!Array.isArray(item.processing) || item.processing.length === 0) {
      fail(`${item.id}: processing must list at least one step`)
    }
    if (!item.sha256?.original || !item.sha256?.white) {
      fail(`${item.id}: missing original/white SHA256 values`)
    }

    const originalExt = item.original?.slice(item.original.lastIndexOf('.')).toLowerCase()
    const whiteExt = item.white?.slice(item.white.lastIndexOf('.')).toLowerCase()
    if (!SUPPORTED_SUFFIXES.has(originalExt) || originalExt !== whiteExt) {
      fail(`${item.id}: original and white must share a supported extension`)
    }
    if (!item.original?.startsWith('original/') || !item.white?.startsWith('white/')) {
      fail(`${item.id}: asset paths must live under original/ and white/`)
    }
    if (item.original?.split('/').at(-1) !== item.white?.split('/').at(-1)) {
      fail(`${item.id}: original and white filenames must match`)
    }
    const extensionFormat = originalExt === '.png' ? 'PNG' : 'SVG'
    if (item.format !== extensionFormat) {
      fail(`${item.id}: format=${item.format} does not match extension ${originalExt}`)
    }

    expectedOriginal.add(item.original)
    expectedWhite.add(item.white)

    const original = await inspectAsset(item.original, item, 'original')
    const white = await inspectAsset(item.white, item, 'white')
    if (!original || !white) continue

    assertNumberClose(original.metadata.width, item.width, `${item.id} original width`)
    assertNumberClose(original.metadata.height, item.height, `${item.id} original height`)
    assertNumberClose(white.metadata.width, item.width, `${item.id} white width`)
    assertNumberClose(white.metadata.height, item.height, `${item.id} white height`)

    if (original.sha256 !== item.sha256.original) {
      fail(`${item.id}: original SHA256 mismatch`)
    }
    if (white.sha256 !== item.sha256.white) {
      fail(`${item.id}: white SHA256 mismatch`)
    }

    rows.push([
      item.id,
      item.nameZh,
      item.nameEn,
      item.format,
      String(item.width),
      String(item.height),
      item.original,
      item.white,
      original.sha256,
      white.sha256,
      item.source.pageUrl,
      item.source.assetUrl,
      item.source.retrievedAt,
      (item.processing ?? []).join('; '),
    ])
  }

  for (const [folder, expected] of [
    ['original', expectedOriginal],
    ['white', expectedWhite],
  ]) {
    const names = await readdir(join(ASSET_ROOT, folder))
    for (const name of names) {
      if (!SUPPORTED_SUFFIXES.has(name.slice(name.lastIndexOf('.')).toLowerCase())) continue
      const relativePath = `${folder}/${name}`
      if (!expected.has(relativePath)) fail(`orphan asset: ${relativePath}`)
    }
  }

  try {
    const csvRows = parseCsv(await readFile(CSV_PATH, 'utf8'))
    const [header, ...body] = csvRows
    if (JSON.stringify(header) !== JSON.stringify(EXPECTED_CSV_HEADER)) {
      fail('catalog.csv header does not match expected columns')
    }
    if (body.length !== rows.length) {
      fail(`catalog.csv has ${body.length} rows, expected ${rows.length}`)
    }
    body.forEach((row, index) => {
      if (JSON.stringify(row) !== JSON.stringify(rows[index])) {
        fail(`catalog.csv row ${index + 2} is out of sync with catalog.json`)
      }
    })
  } catch (error) {
    fail(`catalog.csv check failed: ${error.message}`)
  }

  if (errors.length > 0) {
    console.error(`Landing asset verification failed (${errors.length} issue(s)):`)
    for (const error of errors) console.error(`- ${error}`)
    process.exit(1)
  }

  const pngCount = (catalog.items ?? []).filter((item) => item.format === 'PNG').length
  const svgCount = (catalog.items ?? []).filter((item) => item.format === 'SVG').length
  console.log(
    `Landing asset verification passed: ${catalog.items.length} schools, ${checkedFiles} files (${pngCount} PNG + ${svgCount} SVG per variant), 0 missing, 0 orphan, all SHA256 matched.`,
  )
}

await main()
