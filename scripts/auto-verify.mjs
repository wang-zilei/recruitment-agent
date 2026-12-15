/** 文件作用：加载真实插件、在目标招聘页触发自动填写，并输出「哪些没填 + 原因码 + 页面错误」报告。 */
import { chromium } from 'playwright'
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const extensionPath = path.join(root, 'extension/dist')

const CONTENT_FILES = ['legacy/profile.js', 'legacy/mapping.js', 'legacy/antd.js', 'legacy/form-executor.js', 'legacy/jd-adapter.js', 'legacy/site-adapters.js', 'legacy/audited-adapters.js', 'legacy/companies/bytedance.js', 'legacy/companies/alibaba.js', 'legacy/companies/pdd.js', 'legacy/companies/tencent.js', 'legacy/companies/meituan.js', 'legacy/companies/baidu.js', 'legacy/companies/antgroup.js', 'legacy/companies/xiaohongshu.js', 'legacy/form-engine.js', 'content.js']

const usage = `用法:
  node scripts/auto-verify.mjs <目标网址> [选项]

选项:
  --profile <目录>   持久化浏览器资料目录，默认 .local/auto-verify-profile
  --channel <名称>   chromium（默认）| chrome | msedge
  --web <地址>       先打开的 Web 端地址，用于建立工作区连接，默认 http://127.0.0.1:5186
  --no-web           不打开 Web 端
  --timeout <秒>     等待填写结束的最长时间，默认 120
  --report <文件>    报告输出路径，默认 .local/auto-verify-report.json

脚本只读取页面，不点击保存、提交、投递、上传或删除。首次使用需要在打开的浏览器里手动登录目标网站。`

const args = process.argv.slice(2)
if (!args.length || args[0] === '--help') { console.log(usage); process.exit(0) }
const target = args[0]
const option = (name, fallback) => { const index = args.indexOf(name); return index >= 0 ? args[index + 1] : fallback }
const profileDir = path.resolve(root, option('--profile', '.local/auto-verify-profile'))
const channel = option('--channel', 'chromium')
const webUrl = option('--web', 'http://127.0.0.1:5186')
const openWeb = !args.includes('--no-web')
const timeoutMs = Number(option('--timeout', '120')) * 1000
const reportPath = path.resolve(root, option('--report', '.local/auto-verify-report.json'))

await mkdir(profileDir, { recursive: true })
const context = await chromium.launchPersistentContext(profileDir, {
  headless: false,
  ...(channel === 'chromium' ? {} : { channel }),
  args: [`--disable-extensions-except=${extensionPath}`, `--load-extension=${extensionPath}`],
})
context.on('dialog', dialog => dialog.accept().catch(() => {}))

const serviceWorker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker', { timeout: 20000 })
const extensionId = new URL(serviceWorker.url()).host

if (openWeb) {
  const web = await context.newPage()
  await web.goto(webUrl).catch(() => {})
  await web.waitForTimeout(2500)
  await web.close()
}

const page = await context.newPage()
await page.goto(target, { waitUntil: 'domcontentloaded' })
await page.bringToFront()
await page.waitForTimeout(2500)

// 目标标签页按 host + pathname 精确匹配，避免误注入到 Web 端标签页
const tabId = await serviceWorker.evaluate(async ([files, targetUrl]) => {
  const wanted = new URL(targetUrl)
  const tabs = await chrome.tabs.query({})
  const tab = tabs.find(item => {
    try { const url = new URL(item.url || ''); return url.host === wanted.host && url.pathname === wanted.pathname } catch { return false }
  })
  if (!tab) return null
  await chrome.scripting.executeScript({ target: { tabId: tab.id }, files })
  return tab.id
}, [CONTENT_FILES, target])

if (!tabId) {
  console.error('未找到目标标签页，请确认页面已打开')
  await context.close()
  process.exit(1)
}

const readRuntime = () => serviceWorker.evaluate(async (id) => {
  const result = await chrome.scripting.executeScript({
    target: { tabId: id },
    func: () => {
      const content = globalThis.__recruitmentContent
      if (!content) return { mounted: false }
      const state = content.runtime.getState()
      return { mounted: true, version: content.version, status: state.status, reason: state.reason, eligible: state.eligible, detection: state.detection?.reason, summary: state.summary, coverage: state.coverage, results: state.results }
    },
  })
  return result[0]?.result
}, tabId)

await page.waitForTimeout(1500)
const before = await readRuntime()
if (!before?.mounted) { console.error('内容脚本未挂载'); await context.close(); process.exit(1) }
if (!before.eligible) {
  console.error(`页面未被识别为可填写表单：${before.detection}`)
  await context.close()
  process.exit(1)
}

await serviceWorker.evaluate(async (id) => {
  await chrome.scripting.executeScript({ target: { tabId: id }, func: () => { void globalThis.__recruitmentContent?.runtime.startFill() } })
}, tabId)

const settled = new Set(['closed', 'failed', 'blocked', 'unconnected', 'ready'])
const deadline = Date.now() + timeoutMs
let after = before
while (Date.now() < deadline) {
  await page.waitForTimeout(1000)
  after = await readRuntime()
  if (after?.status && settled.has(after.status)) break
}

const dom = await page.evaluate(() => {
  const clean = value => (value || '').replace(/\s+/g, ' ').trim()
  const rows = [...document.querySelectorAll('.ant-row.ant-form-item, .rocket-form-field-item')].filter(row => row.offsetParent !== null)
  return rows.map(row => {
    const label = clean(row.querySelector('.ant-form-item-label, .rocket-form-field-item-label')?.textContent).replace(/[：:]\s*$/, '')
    const control = row.querySelector('input:not([type="hidden"]):not([type="file"]):not([type="radio"]), textarea, .ant-select, .rocket-select, .ant-calendar-picker')
    const selected = control?.querySelector?.('.ant-select-selection-selected-value, .rocket-select-selection-item')
    const value = selected ? clean(selected.getAttribute('title') || selected.textContent) : (control && 'value' in control ? clean(control.value) : '')
    return { label, required: !!row.querySelector('.ant-form-item-required, .rocket-form-field-item-required'), value, error: clean(row.querySelector('.ant-form-explain')?.textContent) || null, disabled: !!control?.disabled }
  }).filter(row => row.label)
})

const results = after?.results || []
const unfilled = dom.filter(row => row.required && !row.value && !row.disabled)
const withError = dom.filter(row => row.error)
const report = {
  target, extensionVersion: before.version, detection: before.detection, status: after?.status, reason: after?.reason,
  summary: after?.summary, coverage: after?.coverage,
  fields: { total: dom.length, required: dom.filter(row => row.required).length, unfilledRequired: unfilled.length, withPageError: withError.length },
  unfilledRequired: unfilled, pageErrors: withError,
  results: results.map(item => ({ fieldId: item.fieldId, label: item.label, status: item.status, reason: item.reason, verified: item.verified })),
}
await mkdir(path.dirname(reportPath), { recursive: true })
await writeFile(reportPath, JSON.stringify(report, null, 2))

console.log(`插件版本 ${report.extensionVersion}｜识别 ${report.detection}｜状态 ${report.status}${report.reason ? `（${report.reason}）` : ''}`)
console.log(`字段 ${report.fields.total}｜必填 ${report.fields.required}｜必填未填 ${report.fields.unfilledRequired}｜页面报错 ${report.fields.withPageError}`)
console.log(`结果 filled ${report.summary?.filled ?? 0} / failed ${report.summary?.failed ?? 0} / manual ${report.summary?.manual ?? 0} / skipped ${report.summary?.skipped ?? 0}`)
if (unfilled.length) { console.log('\n必填未填:'); for (const row of unfilled) console.log(`  - ${row.label}`) }
if (withError.length) { console.log('\n页面报错:'); for (const row of withError) console.log(`  - ${row.label}：${row.error}`) }
const failed = results.filter(item => item.status === 'failed')
if (failed.length) { console.log('\n写入失败:'); for (const item of failed) console.log(`  - ${item.label || item.fieldId}：${item.reason}`) }
console.log(`\n报告：${reportPath}`)
await context.close()
