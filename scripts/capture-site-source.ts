/** Development-only collector for runtime DOM, loaded resources and manual control interactions. */
import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { createInterface } from 'node:readline/promises'
import { stdin, stdout } from 'node:process'
import { fileURLToPath } from 'node:url'
import { chromium, type BrowserContext, type Frame, type Page, type Response } from 'playwright'
import {
  classifyAsset,
  safeAssetName,
  safeDisplayUrl,
  shortError,
  slugifySiteName,
  sourceMapReferences,
  timestampDirectory,
  type SourceAssetKind,
} from './site-source-capture-lib'

type CliOptions = {
  url?: string
  name?: string
  out?: string
  profile?: string
  noWait: boolean
  settleMs: number
}

type AssetRecord = {
  kind: SourceAssetKind
  url: string
  resourceType: string
  contentType: string
  file: string
  bytes: number
  sha256: string
}

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const usage = `用法:
  npm run capture:site-source -- --url <网址> [--name moka] [--out <目录>]

选项:
  --url <网址>       初始页面地址；省略时由用户手动打开
  --name <名称>      站点目录名，默认取 hostname
  --out <目录>       输出目录，默认 .local/site-sources/<站点>/<时间>
  --profile <目录>   持久浏览器资料目录，默认 .local/browser-profiles/site-source
  --no-wait          页面加载后立即采集，不等待人工登录和交互
  --settle-ms <毫秒> 用户按回车后的稳定等待，默认 1200
  --help             显示帮助

脚本只被动记录用户手动完成的页面和控件操作。不会自动登录、同意条款、上传、保存或提交。`

function parseArguments(argv: string[]): CliOptions {
  const options: CliOptions = { noWait: false, settleMs: 1200 }
  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index]
    if (arg === '--help' || arg === '-h') {
      console.log(usage)
      process.exit(0)
    }
    if (arg === '--no-wait') {
      options.noWait = true
      continue
    }
    const value = argv[index + 1]
    if (!value) throw new Error(`missing_value:${arg}`)
    if (arg === '--url') options.url = value
    else if (arg === '--name') options.name = value
    else if (arg === '--out') options.out = value
    else if (arg === '--profile') options.profile = value
    else if (arg === '--settle-ms') options.settleMs = Math.max(0, Number(value) || 0)
    else throw new Error(`unknown_argument:${arg}`)
    index++
  }
  return options
}

function defaultSiteName(rawUrl?: string): string {
  try {
    return slugifySiteName(new URL(rawUrl || '').hostname)
  } catch {
    return 'site'
  }
}

async function installInteractionRecorder(context: BrowserContext): Promise<void> {
  await context.addInitScript(() => {
    type TraceRecord = Record<string, unknown>
    type TraceWindow = Window & {
      __siteSourceCapture?: {
        installed: boolean
        sequence: number
        events: TraceRecord[]
      }
    }
    const targetWindow = window as TraceWindow
    if (targetWindow.__siteSourceCapture?.installed) return

    const state = { installed: true, sequence: 0, events: [] as TraceRecord[] }
    targetWindow.__siteSourceCapture = state
    const ignored = (element: Element | null) => !!element?.closest('#jobfill-ark-ui,[data-recruitment-ui]')
    const attributes = (element: Element) => Object.fromEntries(
      Array.from(element.attributes)
        .filter(attribute => /^(aria-|role$|name$|type$|placeholder$|contenteditable$|data-)/.test(attribute.name))
        .filter(attribute => !/^value$/i.test(attribute.name))
        .slice(0, 40)
        .map(attribute => [attribute.name, attribute.value.slice(0, 300)]),
    )
    const path = (element: Element): string[] => {
      const output: string[] = []
      for (let node: Element | null = element; node && output.length < 10; node = node.parentElement) {
        const index = node.parentElement ? Array.from(node.parentElement.children).indexOf(node) : 0
        output.unshift(`${node.tagName.toLowerCase()}:nth-child(${index + 1})`)
      }
      return output
    }
    const describe = (target: EventTarget | null) => {
      if (!(target instanceof Element) || ignored(target)) return null
      return {
        tag: target.tagName.toLowerCase(),
        id: target.id.slice(0, 200),
        classes: Array.from(target.classList).slice(0, 20),
        text: (target.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 300),
        path: path(target),
        attributes: attributes(target),
      }
    }
    const redact = (node: Node): string => {
      if (!(node instanceof Element)) return (node.textContent || '').trim().slice(0, 2000)
      const clone = node.cloneNode(true) as Element
      clone.querySelectorAll('input,textarea,select,option').forEach(control => {
        control.removeAttribute('value')
        control.removeAttribute('checked')
        control.removeAttribute('selected')
      })
      return clone.outerHTML.slice(0, 4000)
    }
    const popupSnapshot = () => Array.from(document.querySelectorAll(
      '[role="listbox"],[role="dialog"],dialog[open],[class*="sd-Select-menu-"],[class*="sd-Dropdown-dropdown"],[class*="sd-Modal-modal"]',
    )).filter(node => {
      if (ignored(node)) return false
      const rect = node.getBoundingClientRect()
      const style = getComputedStyle(node)
      return rect.width > 0 && rect.height > 0 && style.display !== 'none' && style.visibility !== 'hidden' && style.opacity !== '0'
    }).slice(0, 20).map(node => ({ classes: Array.from(node.classList).slice(0, 20), html: redact(node) }))
    const captureMutation = (type: string, target: EventTarget | null) => {
      const described = describe(target)
      if (!described) return
      const record: TraceRecord = {
        id: ++state.sequence,
        type,
        at: new Date().toISOString(),
        url: `${location.origin}${location.pathname}`,
        target: described,
        mutations: [],
        popupsBefore: popupSnapshot(),
      }
      state.events.push(record)
      const observer = new MutationObserver(records => {
        const mutations = record.mutations as TraceRecord[]
        for (const mutation of records) {
          mutations.push({
            type: mutation.type,
            added: Array.from(mutation.addedNodes).slice(0, 30).map(redact),
            removed: Array.from(mutation.removedNodes).slice(0, 20).map(redact),
            attributeName: mutation.attributeName,
          })
          if (mutations.length >= 100) break
        }
      })
      if (document.documentElement) observer.observe(document.documentElement, { subtree: true, childList: true, attributes: true, characterData: true })
      for (const delay of [100, 600, 1400]) {
        setTimeout(() => {
          if (delay === 1400) observer.disconnect()
          state.events.push({ id: `${record.id}:popup:${delay}`, type: 'popup_snapshot', at: new Date().toISOString(), parentId: record.id, popups: popupSnapshot() })
        }, delay)
      }
    }
    document.addEventListener('pointerdown', event => captureMutation('pointerdown', event.target), true)
    document.addEventListener('click', event => {
      const described = describe(event.target)
      if (!described) return
      state.events.push({ id: `${++state.sequence}:click`, type: 'click', at: new Date().toISOString(), url: `${location.origin}${location.pathname}`, target: described })
    }, true)
    document.addEventListener('keydown', event => {
      if (!['Escape', 'Enter', 'ArrowDown', 'ArrowUp', 'Tab'].includes(event.key)) return
      const described = describe(event.target)
      if (!described) return
      state.events.push({ id: `${++state.sequence}:keydown`, type: 'keydown', at: new Date().toISOString(), key: event.key, target: described })
    }, true)
    document.addEventListener('focusin', event => {
      const described = describe(event.target)
      if (!described) return
      state.events.push({ id: `${++state.sequence}:focus`, type: 'focusin', at: new Date().toISOString(), target: described })
    }, true)
    document.addEventListener('change', event => {
      const described = describe(event.target)
      if (!described) return
      state.events.push({ id: `${++state.sequence}:change`, type: 'change', at: new Date().toISOString(), target: described })
    }, true)
  })
}

async function waitForUser(message: string): Promise<void> {
  const terminal = createInterface({ input: stdin, output: stdout })
  try {
    await terminal.question(`\n${message}\n完成后按回车开始采集：`)
  } finally {
    terminal.close()
  }
}

async function captureFrameDom(frame: Frame, outputDirectory: string, index: number): Promise<{ index: number; name: string; url: string; file?: string; error?: string }> {
  const fileName = `frame-${String(index).padStart(2, '0')}.html`
  try {
    await writeFile(join(outputDirectory, fileName), await frame.content(), 'utf8')
    return { index, name: frame.name(), url: safeDisplayUrl(frame.url()), file: fileName }
  } catch (error) {
    return { index, name: frame.name(), url: safeDisplayUrl(frame.url()), error: shortError(error) }
  }
}

async function captureShadowRoots(frame: Frame): Promise<unknown> {
  try {
    return await frame.evaluate(() => {
      const roots: Array<{ path: string; html: string; error?: string }> = []
      const walk = (root: Document | ShadowRoot, prefix: string) => {
        for (const element of Array.from(root.querySelectorAll('*')).slice(0, 5000)) {
          const host = element as HTMLElement
          if (!host.shadowRoot) continue
          const index = Array.from(host.parentElement?.children || []).indexOf(host)
          const path = `${prefix} > ${host.tagName.toLowerCase()}:nth-child(${index + 1})`
          roots.push({ path, html: host.shadowRoot.innerHTML.slice(0, 500000) })
          if (roots.length >= 100) return
          walk(host.shadowRoot, path)
        }
      }
      walk(document, 'document')
      return roots
    })
  } catch (error) {
    return { error: shortError(error) }
  }
}

async function captureInteractionTrace(page: Page): Promise<unknown[]> {
  const output: unknown[] = []
  for (const [index, frame] of page.frames().entries()) {
    try {
      const events = await frame.evaluate(() => {
        const target = window as Window & { __siteSourceCapture?: { events?: unknown[] } }
        return target.__siteSourceCapture?.events || []
      })
      output.push({ index, name: frame.name(), url: safeDisplayUrl(frame.url()), events })
    } catch (error) {
      output.push({ index, name: frame.name(), url: safeDisplayUrl(frame.url()), error: shortError(error), events: [] })
    }
  }
  return output
}

async function main(): Promise<void> {
  const options = parseArguments(process.argv.slice(2))
  const site = options.name || defaultSiteName(options.url)
  const outputDirectory = resolve(options.out || join(repoRoot, '.local', 'site-sources', slugifySiteName(site), timestampDirectory()))
  const profileDirectory = resolve(options.profile || join(repoRoot, '.local', 'browser-profiles', 'site-source'))
  await mkdir(join(outputDirectory, 'resources', 'html'), { recursive: true })
  await mkdir(join(outputDirectory, 'resources', 'js'), { recursive: true })
  await mkdir(join(outputDirectory, 'resources', 'css'), { recursive: true })
  await mkdir(join(outputDirectory, 'resources', 'maps'), { recursive: true })
  await mkdir(join(outputDirectory, 'dom'), { recursive: true })
  await mkdir(join(outputDirectory, 'interactions'), { recursive: true })
  await mkdir(join(outputDirectory, 'analysis'), { recursive: true })
  await mkdir(profileDirectory, { recursive: true })

  const context = await chromium.launchPersistentContext(profileDirectory, {
    channel: 'chrome',
    headless: false,
    viewport: null,
    acceptDownloads: false,
    args: ['--start-maximized'],
  })
  const assetIndex = new Map<string, AssetRecord>()
  const pendingWrites = new Set<Promise<void>>()
  const failures: string[] = []

  const saveAsset = async (url: string, body: Buffer, kind: SourceAssetKind, resourceType: string, contentType: string) => {
    const sha256 = createHash('sha256').update(body).digest('hex')
    const fileName = `${sha256.slice(0, 12)}-${safeAssetName(url)}`
    const relativeFile = join('resources', kind === 'map' ? 'maps' : kind, fileName)
    const absoluteFile = join(outputDirectory, relativeFile)
    await writeFile(absoluteFile, body)
    assetIndex.set(`${kind}:${safeDisplayUrl(url)}`, {
      kind,
      url: safeDisplayUrl(url),
      resourceType,
      contentType,
      file: relativeFile,
      bytes: body.byteLength,
      sha256,
    })
  }

  const saveResponse = async (response: Response) => {
    if (response.status() >= 300 && response.status() < 400) return
    const request = response.request()
    const resourceType = request.resourceType()
    const contentType = response.headers()['content-type'] || ''
    const kind = classifyAsset(resourceType, response.url(), contentType)
    if (!kind || ['font', 'image'].includes(kind)) return
    try {
      await saveAsset(response.url(), await response.body(), kind, resourceType, contentType)
    } catch (error) {
      failures.push(`response:${response.url()}:${shortError(error)}`)
    }
  }

  context.on('response', response => {
    const write = saveResponse(response).finally(() => pendingWrites.delete(write))
    pendingWrites.add(write)
  })
  await installInteractionRecorder(context)

  const page = context.pages()[0] || await context.newPage()
  page.setDefaultTimeout(15_000)
  try {
    if (options.url) await page.goto(options.url, { waitUntil: 'domcontentloaded', timeout: 60_000 })
    await page.waitForLoadState('networkidle', { timeout: 20_000 }).catch(() => {})
    if (options.noWait) await page.waitForTimeout(options.settleMs)
    else {
      console.log(`\n浏览器已打开：${options.url || '请手动打开目标页面'}`)
      console.log('请手动完成登录、隐私条款和页面导航，并操作需要分析的下拉、弹层、日期等控件。')
      console.log('脚本不会自动同意条款、保存或提交，也不会处理验证码。')
      await waitForUser('请在页面停留在待分析表单，并保留已展开或已选择的控件状态。')
      await page.waitForTimeout(options.settleMs)
    }

    await Promise.allSettled([...pendingWrites])

    const pages = context.pages()
    const activePage = pages.find(candidate => candidate === page) || pages.at(-1) || page
    await writeFile(join(outputDirectory, 'dom', 'rendered-dom.html'), await activePage.content(), 'utf8')
    const frameResults = await Promise.all(activePage.frames().map((frame, index) => captureFrameDom(frame, join(outputDirectory, 'dom'), index)))
    await writeFile(join(outputDirectory, 'dom', 'frames.json'), JSON.stringify(frameResults, null, 2))
    const shadowRoots = await Promise.all(activePage.frames().map(async (frame, index) => ({ index, url: safeDisplayUrl(frame.url()), roots: await captureShadowRoots(frame) })))
    await writeFile(join(outputDirectory, 'dom', 'shadow-roots.json'), JSON.stringify(shadowRoots, null, 2))
    await writeFile(join(outputDirectory, 'interactions', 'manual-trace.json'), JSON.stringify(await captureInteractionTrace(activePage), null, 2))
    try {
      await activePage.screenshot({ path: join(outputDirectory, 'page.png'), fullPage: true })
    } catch (error) {
      failures.push(`screenshot:${shortError(error)}`)
    }

    const scripts = [...assetIndex.values()].filter(asset => asset.kind === 'js')
    for (const script of scripts) {
      const source = await readFile(join(outputDirectory, script.file), 'utf8')
      for (const reference of sourceMapReferences(source)) {
        let sourceMapUrl: string
        try {
          sourceMapUrl = new URL(reference, script.url).href
        } catch {
          continue
        }
        try {
          const response = await context.request.get(sourceMapUrl, { timeout: 30_000 })
          if (!response.ok()) throw new Error(`http_${response.status()}`)
          await saveAsset(sourceMapUrl, await response.body(), 'map', 'source-map', response.headers()['content-type'] || 'application/json')
        } catch (error) {
          failures.push(`source-map:${sourceMapUrl}:${shortError(error)}`)
        }
      }
    }

    const assets = [...assetIndex.values()].sort((left, right) => left.kind.localeCompare(right.kind) || left.url.localeCompare(right.url))
    await writeFile(join(outputDirectory, 'assets.json'), JSON.stringify(assets, null, 2))
    await writeFile(join(outputDirectory, 'meta.json'), JSON.stringify({
      capturedAt: new Date().toISOString(),
      requestedUrl: options.url ? safeDisplayUrl(options.url) : undefined,
      finalUrl: safeDisplayUrl(activePage.url()),
      title: await activePage.title().catch(() => ''),
      frames: frameResults.map(frame => ({ index: frame.index, name: frame.name, url: frame.url, error: frame.error })),
      assets: assets.length,
      scripts: assets.filter(asset => asset.kind === 'js').length,
      styles: assets.filter(asset => asset.kind === 'css').length,
      sourceMaps: assets.filter(asset => asset.kind === 'map').length,
      failures,
    }, null, 2))
    await writeFile(join(outputDirectory, 'analysis', 'inspect.md'), [
      '# Source inspection',
      '',
      '```bash',
      `rg -n "sd-Select|sd-Dropdown|apply-field|candidate|option" "${join(outputDirectory, 'resources', 'js')}"`,
      `rg -n "sourceMappingURL" "${join(outputDirectory, 'resources', 'js')}"`,
      '```',
      '',
      'Open `dom/rendered-dom.html`, `dom/frames.json`, `dom/shadow-roots.json` and `interactions/manual-trace.json` together.',
      '',
    ].join('\n'))

    console.log(`\n采集完成：${outputDirectory}`)
    console.log(`静态资源 ${assets.length} 个，其中 JS ${assets.filter(asset => asset.kind === 'js').length}、CSS ${assets.filter(asset => asset.kind === 'css').length}、Source Map ${assets.filter(asset => asset.kind === 'map').length}`)
    if (failures.length) console.log(`有 ${failures.length} 个非阻断采集失败，详见 meta.json`)
  } finally {
    await context.close()
  }
}

main().catch(error => {
  console.error(shortError(error))
  process.exitCode = 1
})
