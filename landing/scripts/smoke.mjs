/** Smoke-test the built landing page in Chromium at desktop and mobile widths. */
import { createServer } from 'node:http'
import { mkdir, readFile } from 'node:fs/promises'
import { dirname, extname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const DIST = join(ROOT, 'dist')
const ARTIFACTS = join(ROOT, '.artifacts')
const MIME = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
}

function startStaticServer() {
  return new Promise((resolveServer, reject) => {
    const server = createServer(async (request, response) => {
      try {
        const pathname = decodeURIComponent(
          new URL(request.url ?? '/', 'http://127.0.0.1').pathname,
        )
        if (pathname === '/favicon.ico') {
          response.writeHead(204).end()
          return
        }
        const relativePath = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '')
        const filePath = resolve(DIST, relativePath)
        if (!filePath.startsWith(DIST)) {
          response.writeHead(403).end('Forbidden')
          return
        }
        const file = await readFile(filePath)
        response.writeHead(200, {
          'content-type': MIME[extname(filePath)] ?? 'application/octet-stream',
        })
        response.end(file)
      } catch {
        response.writeHead(404).end('Not found')
      }
    })
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const address = server.address()
      if (!address || typeof address === 'string') {
        reject(new Error('Cannot resolve smoke server port'))
        return
      }
      resolveServer({ server, port: address.port })
    })
  })
}

async function waitForImages(page) {
  await page.waitForFunction(() =>
    [...document.images].every((image) => image.complete && image.naturalWidth > 0),
  )
  await page.waitForTimeout(900)
}

async function layoutSnapshot(page) {
  return page.evaluate(() => {
    const items = [...document.querySelectorAll('.logo-wall__item')]
    const rows = items.map((item) => Math.round(item.getBoundingClientRect().top))
    const list = document.querySelector('.logo-wall__list')?.getBoundingClientRect()
    const lastRowTop = Math.max(...rows)
    const lastRow = items
      .filter((_, index) => rows[index] === lastRowTop)
      .map((item) => item.getBoundingClientRect())
    const lastRowLeft = Math.min(...lastRow.map((rect) => rect.left))
    const lastRowRight = Math.max(...lastRow.map((rect) => rect.right))
    return {
      count: items.length,
      viewport: window.innerWidth,
      scrollWidth: document.documentElement.scrollWidth,
      rowCount: new Set(rows).size,
      firstRowCount: rows.filter((value) => value === rows[0]).length,
      lastCenterDelta:
        list && lastRow.length > 0
          ? Math.abs((lastRowLeft + lastRowRight) / 2 - (list.left + list.width / 2))
          : 999,
      images: [...document.images].map((image) => ({
        alt: image.alt,
        complete: image.complete,
        naturalWidth: image.naturalWidth,
        src: image.currentSrc || image.src,
      })),
    }
  })
}

async function main() {
  await mkdir(ARTIFACTS, { recursive: true })
  const { server, port } = await startStaticServer()
  const browser = await chromium.launch({ headless: true })
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  const browserErrors = []
  page.on('console', (message) => {
    if (message.type() === 'error') browserErrors.push(`console: ${message.text()}`)
  })
  page.on('pageerror', (error) => browserErrors.push(`page: ${error.message}`))

  const checks = []
  const assert = (condition, message) => {
    checks.push({ condition, message })
  }

  try {
    const url = `http://127.0.0.1:${port}/`
    await page.goto(url, { waitUntil: 'networkidle' })
    await waitForImages(page)

    const title = await page.locator('#university-wall-title').innerText()
    assert(title === '全国合作高校名单', 'section title is correct')
    assert(
      (await page.locator('.logo-wall').getAttribute('data-variant')) === 'white',
      'default variant is white',
    )

    const desktopWhite = await layoutSnapshot(page)
    assert(desktopWhite.count === 13, 'desktop renders 13 unique schools')
    assert(desktopWhite.firstRowCount === 5, 'desktop uses 5 columns')
    assert(desktopWhite.rowCount === 3, 'desktop balances 13 logos into 3 rows')
    assert(desktopWhite.lastCenterDelta < 8, 'desktop last row is centered')
    assert(
      desktopWhite.scrollWidth <= desktopWhite.viewport + 1,
      'desktop has no horizontal overflow',
    )
    assert(
      desktopWhite.images.every((image) => image.complete && image.naturalWidth > 0),
      'all desktop white logos loaded',
    )
    await page.screenshot({ path: join(ARTIFACTS, 'desktop-white.png'), fullPage: true })

    const whiteSources = desktopWhite.images.map((image) => image.src)
    await page.locator('button[data-mode="original"]').click()
    await page.waitForFunction(
      () => document.querySelector('.logo-wall')?.getAttribute('data-variant') === 'original',
    )
    await waitForImages(page)
    assert(
      await page.locator('.landing-shell--original').count() === 1,
      'original mode switches to light shell',
    )
    const desktopOriginal = await layoutSnapshot(page)
    assert(
      desktopOriginal.images.some((image, index) => image.src !== whiteSources[index]),
      'original mode swaps at least one logo source',
    )
    assert(
      desktopOriginal.images.every((image) => image.complete && image.naturalWidth > 0),
      'all desktop original logos loaded',
    )
    assert(
      desktopOriginal.scrollWidth <= desktopOriginal.viewport + 1,
      'original mode has no horizontal overflow',
    )
    await page.screenshot({ path: join(ARTIFACTS, 'desktop-original.png'), fullPage: true })

    await page.locator('button[data-mode="white"]').click()
    await page.setViewportSize({ width: 390, height: 844 })
    await waitForImages(page)
    const mobile = await layoutSnapshot(page)
    assert(mobile.count === 13, 'mobile renders 13 unique schools')
    assert(mobile.firstRowCount === 2, 'mobile uses 2 columns')
    assert(mobile.lastCenterDelta < 8, 'mobile final logo is centered')
    assert(mobile.scrollWidth <= mobile.viewport + 1, 'mobile has no horizontal overflow')
    assert(
      mobile.images.every((image) => image.complete && image.naturalWidth > 0),
      'all mobile logos loaded',
    )
    await page.screenshot({ path: join(ARTIFACTS, 'mobile-white.png'), fullPage: true })

    assert(browserErrors.length === 0, `browser produced no errors (${browserErrors.join('; ')})`)
  } finally {
    await browser.close()
    server.close()
  }

  const failed = checks.filter((check) => !check.condition)
  if (failed.length > 0) {
    console.error('Landing smoke failed:')
    for (const check of failed) console.error(`- ${check.message}`)
    process.exit(1)
  }

  console.log(
    'Landing smoke passed: desktop 5-column white/original + mobile 2-column, 13 logos loaded, no horizontal overflow.',
  )
  console.log(`Screenshots: ${ARTIFACTS}`)
}

await main()
