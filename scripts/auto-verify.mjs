/** 文件作用：加载真实插件、在目标招聘页触发自动填写，并输出「哪些没填 + 原因码 + 页面错误」报告。 */
import { chromium } from 'playwright'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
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
  --login            只打开目标页并保持浏览器不退出，用于首次手动登录
  --seed <文件>      往 Web 端匿名工作区写入一份确认简历（备份导出格式），默认不写入
  --watch            填完当前步骤后保持浏览器不退出；你点保存进入下一步后自动继续并输出该步报告
  --serve            启动带远程调试端口的浏览器并常驻；之后的验收命令会附着到它，不再重新启动
  --port <端口>      常驻浏览器的调试端口，默认 9333

脚本只读取页面，不点击保存、提交、投递、上传或删除。首次使用需要在打开的浏览器里手动登录目标网站。`

const args = process.argv.slice(2)
if (!args.length || args[0] === '--help') { console.log(usage); process.exit(0) }
const target = args[0]
const option = (name, fallback) => { const index = args.indexOf(name); return index >= 0 ? args[index + 1] : fallback }
const profileDir = path.resolve(root, option('--profile', '.local/auto-verify-profile'))
const channel = option('--channel', 'chromium')
const webUrl = option('--web', 'http://127.0.0.1:5186')
const openWeb = !args.includes('--no-web')
const loginOnly = args.includes('--login')
const seedPath = option('--seed', '')
const watchSteps = args.includes('--watch')
const serveOnly = args.includes('--serve')
const cdpPort = Number(option('--port', '9333'))
const cdpEndpoint = `http://127.0.0.1:${cdpPort}`
const timeoutMs = Number(option('--timeout', '120')) * 1000
const reportPath = path.resolve(root, option('--report', '.local/auto-verify-report.json'))

await mkdir(profileDir, { recursive: true })

// 常驻模式：启动一次带调试端口的浏览器并等待，之后的验收命令附着到它。
if (serveOnly) {
  const served = await chromium.launchPersistentContext(profileDir, {
    headless: false,
    ...(channel === 'chromium' ? {} : { channel }),
    ignoreDefaultArgs: ['--enable-automation'],
    args: [
      `--disable-extensions-except=${extensionPath}`,
      `--load-extension=${extensionPath}`,
      '--disable-blink-features=AutomationControlled',
      `--remote-debugging-port=${cdpPort}`,
    ],
  })
  // 常驻进程同样控制浏览器；没有处理器时它会把页面的 confirm 自动拒绝。
  served.on('dialog', dialog => dialog.accept().catch(() => {}))
  console.log(`浏览器已常驻，调试端口 ${cdpEndpoint}`)
  console.log(`登录态保存在 ${profileDir}。现在可以在浏览器里登录，之后运行验收命令会直接附着。`)
  console.log('按 Ctrl+C 结束常驻。')
  await new Promise(() => {})
}

// 优先附着到常驻浏览器，避免重复启动和多步流程中断。
let context = null
let attachedToServed = false
try {
  const attached = await chromium.connectOverCDP(cdpEndpoint, { timeout: 2000 })
  context = attached.contexts()[0]
  if (context) { attachedToServed = true; console.log(`已附着到常驻浏览器 ${cdpEndpoint}`) }
} catch { /* 没有常驻浏览器，按下面正常启动 */ }
if (!context) {
  // 站点风控会因自动化标记拦截验证码发送；登录必须由用户手动完成，这里只去掉自动化标识。
  context = await chromium.launchPersistentContext(profileDir, {
    headless: false,
    ...(channel === 'chromium' ? {} : { channel }),
    ignoreDefaultArgs: ['--enable-automation'],
    args: [
      `--disable-extensions-except=${extensionPath}`,
      `--load-extension=${extensionPath}`,
      '--disable-blink-features=AutomationControlled',
    ],
  })
}
await context.addInitScript(() => {
  Object.defineProperty(navigator, 'webdriver', { get: () => false, configurable: true })
})
context.on('dialog', dialog => dialog.accept().catch(() => {}))

/** 往当前匿名工作区写入确认简历，解决新 profile 没有资料可填的问题。 */
async function seedResume(web) {
  const credentials = await web.evaluate(() => {
    try { return JSON.parse(localStorage.getItem('recruitment.web.v1.anonymous') || 'null') } catch { return null }
  })
  if (!credentials?.token) { console.error('未读到 Web 端匿名工作区凭证，跳过写入简历'); return }
  const api = webUrl.replace(/\/$/, '').replace(':5186', ':4318')
  const headers = { 'content-type': 'application/json', authorization: `Bearer ${credentials.token}` }
  const existing = await fetch(`${api}/v1/workspace`, { headers }).then(response => response.json()).catch(() => ({ resumes: [] }))
  const backup = JSON.parse(await readFile(path.resolve(root, seedPath), 'utf8'))
  const resumes = backup.resumes || []
  for (const resume of resumes) {
    const previous = (existing.resumes || []).find(item => item.id === resume.id)
    const response = await fetch(`${api}/v1/profiles/${resume.id}`, {
      method: 'PUT',
      headers,
      body: JSON.stringify({ id: resume.id, name: resume.name, profile: resume.profile, updatedAt: new Date().toISOString(), revision: previous ? previous.revision : 0 }),
    })
    if (!response.ok) { console.error(`写入简历失败：${resume.name}（${response.status}）${await response.text().catch(() => '')}`); continue }
    console.log(`已写入确认简历：${resume.name}${previous ? '（更新）' : '（新建）'}`)
  }
  if (backup.activeResumeId || resumes[0]) {
    await fetch(`${webUrl.replace(/\/$/, '').replace(':5186', ':4318')}/v1/workspace`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${credentials.token}` },
      body: JSON.stringify({ activeResumeId: backup.activeResumeId || resumes[0].id }),
    })
  }
  await web.reload().catch(() => {})
  await web.waitForTimeout(2000)
}

const serviceWorker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker', { timeout: 20000 })
const extensionId = new URL(serviceWorker.url()).host

if (openWeb) {
  const web = await context.newPage()
  await web.goto(webUrl).catch(() => {})
  await web.waitForTimeout(2500)
  if (seedPath) await seedResume(web)
  await web.close()
}

const page = await context.newPage()
// 附着模式下 context 级弹窗监听对已有浏览器不生效，必须在具体 page 上再注册一次。
page.on('dialog', dialog => dialog.accept().catch(() => {}))
await page.goto(target, { waitUntil: 'domcontentloaded' })
await page.bringToFront()
await page.waitForTimeout(2500)

if (loginOnly) {
  console.log('已打开目标页，请在浏览器里完成登录。')
  console.log(`登录态保存在 ${profileDir}，之后运行自动验收会复用。`)
  console.log('登录完成后按 Ctrl+C 结束本进程。')
  await new Promise(() => {})
}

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
  if (!attachedToServed) await context.close()
  process.exit(1)
}

const readRuntime = () => serviceWorker.evaluate(async (id) => {
  const result = await chrome.scripting.executeScript({
    target: { tabId: id },
    func: () => {
      const content = globalThis.__recruitmentContent
      if (!content) return { mounted: false }
      const state = content.runtime.getState()
      return { mounted: true, version: content.version, status: state.status, reason: state.reason, eligible: state.eligible, detection: state.detection?.reason, summary: state.summary, fieldSummary: state.fieldSummary, coverage: state.coverage, results: state.results, currentField: state.currentField }
    },
  })
  return result[0]?.result
}, tabId)

await page.waitForTimeout(1500)
let before = await readRuntime()
if (!before?.mounted) { console.error('内容脚本未挂载'); if (!attachedToServed) await context.close(); process.exit(1) }
// SPA pages can finish rendering after the content script watch interval; wait briefly before treating the page as unsupported.
const eligibleDeadline = Date.now() + 8000
while (before && !before.eligible && Date.now() < eligibleDeadline) {
  await page.waitForTimeout(500)
  before = await readRuntime()
}
if (!before.eligible) {
  const loginLike = await page.evaluate(() => /登录|注册|请登录|sign\s*in|log\s*in/i.test(document.body.innerText.slice(0, 3000)))
  if (loginLike) {
    console.error('当前浏览器未登录该网站。请先运行：')
    console.error(`  node scripts/auto-verify.mjs <目标网址> --login`)
    console.error('（如果已启动常驻浏览器，直接在那个窗口里登录即可，然后重跑本命令。）')
  } else {
    console.error(`页面未被识别为可填写表单：${before.detection}`)
  }
  if (!attachedToServed) await context.close()
  process.exit(1)
}

await serviceWorker.evaluate(async (id) => {
  await chrome.scripting.executeScript({ target: { tabId: id }, func: () => { void globalThis.__recruitmentContent?.runtime.startFill() } })
}, tabId)

const settled = new Set(['closed', 'failed', 'blocked', 'unconnected', 'ready'])
// 分步页面填完当前步骤后会等待用户保存，这一步视为本轮结束。
const deadline = Date.now() + timeoutMs
let after = before
while (Date.now() < deadline) {
  await page.waitForTimeout(1000)
  after = await readRuntime()
  if (after?.status && settled.has(after.status)) break
  if (after?.status === 'filling' && after?.currentField === '等待进入下一步') break
}

// Ant Design 4 renders `.ant-form-item` without `.ant-row`; keep the audit read-only and shared by both report paths.
const readDom = () => page.evaluate(() => {
  const clean = value => (value || '').replace(/\s+/g, ' ').trim()
  const mokaForm = document.querySelector('[class*="apply-form-"]')
  const isMoka = !!mokaForm && !!mokaForm.querySelector('[data-nav-id^="block-"]') && !!mokaForm.querySelector('[class*="sd-Dropdown-container-"]')
  if (mokaForm && isMoka) {
    const visible = element => !!element && !!element.getClientRects().length && !element.closest('[hidden],[aria-hidden="true"]') && getComputedStyle(element).visibility !== 'hidden' && getComputedStyle(element).display !== 'none'
    const rows = [...document.querySelectorAll('[class*="apply-field-"]')].filter(row => visible(row) && mokaForm.contains(row) && !row.closest('[class*="sd-Modal-portal"]'))
    return rows.map(row => {
      const label = clean(row.querySelector('[class*="title-"]')?.textContent).replace(/[：:]\s*$/, '')
      if (!label) return null
      const controls = []
      for (const dropdown of [...row.querySelectorAll('[class*="sd-Dropdown-container"]')].filter(visible)) {
        const display = dropdown.querySelector('[class*="sd-Input-display-value-"], [class*="sd-Input-tag-container-"]')
        const input = dropdown.querySelector('input:not([type="hidden"])')
        const disabled = !!input?.disabled || input?.getAttribute('aria-disabled') === 'true' || !!dropdown.querySelector('[class*="disabled-"]')
        controls.push({ kind: 'sd-select', filled: clean(display?.textContent) !== '' || !!input && input.type !== 'checkbox' && clean(input.value) !== '', disabled })
      }
      const radios = new Map()
      for (const input of [...row.querySelectorAll('textarea,input')].filter(element => visible(element) && !element.closest('[class*="sd-Dropdown-container"]'))) {
        if (input.matches('input[type="hidden"],input[type="file"]')) continue
        if (input.matches('input[type="radio"]')) {
          const name = input.getAttribute('name') || ''
          const group = radios.get(name) || { kind: 'radio', filled: false, disabled: true }
          group.filled = group.filled || input.checked
          group.disabled = group.disabled && (!!input.disabled || input.getAttribute('aria-disabled') === 'true')
          radios.set(name, group)
          continue
        }
        const checkbox = input.matches('input[type="checkbox"]')
        controls.push({ kind: checkbox ? 'checkbox' : input.tagName === 'TEXTAREA' ? 'textarea' : 'input', filled: checkbox ? input.checked : clean(input.value) !== '', disabled: !!input.disabled || input.getAttribute('aria-disabled') === 'true' })
      }
      controls.push(...radios.values())
      const dateRow = /(?:date_info|date_group_info)/.test(row.className)
      const ongoing = dateRow && row.querySelector('input[type="checkbox"]')?.checked
      if (ongoing && controls.length >= 3) for (const control of controls.slice(2)) control.optional = true
      const requiredControls = controls.filter(control => !control.optional)
      const filled = requiredControls.length > 0 && requiredControls.every(control => control.filled)
      const errorNode = [...row.querySelectorAll('[class*="error" i],[aria-invalid="true"]')].find(visible)
      const errorText = [...row.querySelectorAll('[class*="error" i]')].filter(visible).map(node => clean(node.textContent)).find(Boolean)
      const required = !!row.querySelector('[class*="required-asterisk-"]') || !!row.querySelector('[required],[aria-required="true"]')
      return {
        label,
        required,
        value: filled ? 'present' : '',
        error: errorNode ? (errorText || '表单校验未通过') : null,
        disabled: controls.length > 0 && controls.every(control => control.disabled),
        control: [...new Set(controls.map(control => control.kind))].join('+') || null,
      }
    }).filter(row => row && row.label)
  }
  const ctripForm = document.querySelector('.editCVContainer form#basicInfo')
  if (ctripForm) {
    return [...ctripForm.querySelectorAll('.ant-col')].filter(col => {
      if (!col.offsetParent) return false
      const wrap = col.firstElementChild
      if (!wrap || wrap.classList.contains('ant-form-item') || wrap.classList.contains('ant-row')) return false
      let label = ''
      for (const node of wrap.childNodes) {
        if (node.nodeType === 3) label += node.textContent || ''
        else if (node.nodeType === 1 && node.tagName === 'SPAN' && node.children.length === 0) label += node.textContent || ''
      }
      return !!clean(label).replace(/^\*\s*/, '') && !!col.querySelector('.ant-form-item')
    }).map(col => {
      const wrap = col.firstElementChild
      let label = ''
      let required = false
      for (const node of wrap.childNodes) {
        if (node.nodeType === 3) label += node.textContent || ''
        else if (node.nodeType === 1 && node.tagName === 'SPAN' && node.children.length === 0) {
          if (clean(node.textContent) === '*') required = true
          else label += node.textContent || ''
        }
      }
      label = clean(label).replace(/[：:]\s*$/, '')
      const controls = []
      const phone = col.querySelector('#phoneNumber, input[type="tel"]')
      if (phone) controls.push(phone)
      else {
        for (const select of col.querySelectorAll('.ant-select')) controls.push(select)
        for (const input of col.querySelectorAll('.ant-picker-input input')) controls.push(input)
        for (const textarea of col.querySelectorAll('textarea')) controls.push(textarea)
        for (const input of col.querySelectorAll('input:not([type="hidden"]):not([type="file"]):not([type="radio"]):not([type="search"])')) {
          if (!input.closest('.ant-select,.ant-picker')) controls.push(input)
        }
      }
      const readControl = control => {
        if (control.matches('.ant-select')) {
          const selected = control.querySelector('.ant-select-selection-item')
          return clean(selected?.getAttribute('title') || selected?.textContent || '')
        }
        if (control.matches('input,textarea')) return clean(control.value)
        return ''
      }
      const values = controls.map(readControl)
      const allFilled = controls.length > 0 && values.every(Boolean)
      const errorNode = col.querySelector('.ant-form-item-explain-error')
      const hasError = !!errorNode || !!col.querySelector('.ant-form-item-has-error')
      const error = hasError ? (clean(errorNode?.textContent) || '表单校验未通过') : null
      const disabled = controls.length > 0 && controls.every(control => control.matches('input,textarea')
        ? control.disabled
        : control.classList.contains('ant-select-disabled') || control.classList.contains('ant-picker-disabled'))
      return {
        label,
        required,
        value: allFilled ? 'present' : '',
        error,
        disabled,
        control: controls.map(control => control.matches('.ant-select') ? 'ant-select' : control.matches('textarea') ? 'textarea' : `input${control.id ? '#' + control.id : ''}`).join('+') || null,
      }
    }).filter(row => row.label)
  }
  const visible = element => !!element && !!element.getClientRects().length && !element.closest('[hidden],[aria-hidden="true"]')
  const isDisabled = element => !!element.disabled || element.getAttribute('aria-disabled') === 'true' || element.classList.contains('ant-select-disabled') || element.classList.contains('ant-picker-disabled') || element.classList.contains('ant-cascader-picker-disabled') || (element.classList.contains('is-disabled') && element.matches('.el-select,.el-input,.el-date-editor'))
  const labelOf = row => {
    const root = row.querySelector('.ant-form-item-label, .rocket-form-field-item-label')
    if (!root) return ''
    const primary = [...root.querySelectorAll('[class*="formItemLabel"]')].find(node => !/Wrap|Tip/i.test(String(node.className)) && clean(node.textContent))
    if (primary) return clean(primary.textContent)
    const clone = root.cloneNode(true)
    clone.querySelectorAll('[class*="formItemTip"], [class*="tooltip"], .ant-form-item-tooltip, [role="img"]').forEach(node => node.remove())
    return clean(clone.textContent).replace(/[：:]\s*$/, '')
  }
  const rows = [...document.querySelectorAll('.ant-row.ant-form-item, .ant-form-item, .rocket-form-field-item')].filter(visible)
  return rows.map(row => {
    const label = labelOf(row)
    const content = row.querySelector('.ant-form-item-control-input-content, .ant-form-item-control, .rocket-form-field-item-control') || row
    const radioGroup = content.querySelector('.ant-radio-group, .rocket-radio-group')
    const checkedRadio = radioGroup?.querySelector('.ant-radio-wrapper-checked, .rocket-radio-wrapper-checked')
    const pickerInputs = [...content.querySelectorAll('.ant-picker input')].filter(visible)
    // Ant Design Vue 4 的 Select 输入框是 search 类型，不能把筛选文本误当成已选值。
    const textInputs = [...content.querySelectorAll('input, textarea')].filter(element => {
      if (!visible(element) && !element.closest('.ant-picker')) return false
      if (element.matches('input[type="hidden"], input[type="file"], input[type="radio"], input[type="checkbox"]')) return false
      if (element.matches('input[type="search"]') && !element.closest('.ant-select-auto-complete')) return false
      if (element.closest('.ant-select:not(.ant-select-auto-complete)')) return false
      return true
    })
    const select = content.querySelector('.ant-select')
    const autoCompleteInput = content.querySelector('.ant-select-auto-complete input')
    const selectedItems = [...content.querySelectorAll('.ant-select-selection-item, .ant-select-selection-selected-value, .ant-cascader-picker-label, .rocket-select-selection-item')].filter(visible)
    const selectedText = selectedItems.map(element => clean(element.getAttribute('title') || element.textContent)).filter(Boolean)
    const ongoing = content.querySelector('input[type="checkbox"]')?.checked === true
    const checkedList = [...content.querySelectorAll('input[type="radio"]:checked, input[type="checkbox"]:checked')].map(node => clean(node.closest('label')?.textContent)).filter(Boolean)
    let value = ''
    if (pickerInputs.length) {
      const parts = pickerInputs.map(input => clean(input.value) || (input.getAttribute('placeholder') === '至今' ? '至今' : ''))
      const nonEmpty = parts.filter(Boolean)
      value = parts.every(Boolean) || (ongoing && nonEmpty.length) ? (ongoing && !nonEmpty.includes('至今') ? [...nonEmpty, '至今'] : nonEmpty).join('~') : ''
    } else if (radioGroup) {
      value = clean(checkedRadio?.textContent)
    } else if (textInputs.length) {
      const parts = textInputs.map(element => clean(element.value))
      value = parts.every(Boolean) ? parts.join(' - ') : ''
    } else if (autoCompleteInput) {
      value = clean(autoCompleteInput.value)
    } else if (selectedText.length) {
      value = selectedText.join(' / ')
    } else if (checkedList.length) {
      value = checkedList.join(' / ')
    }
    const legacyControl = content.querySelector('input:not([type="hidden"]):not([type="file"]):not([type="radio"]), textarea, .ant-select, .ant-cascader-picker, .rocket-select, .ant-calendar-picker, .ant-radio-group, .rocket-radio-group')
    if (!value && legacyControl && !radioGroup) {
      const selected = legacyControl.querySelector('.ant-select-selection-selected-value, .ant-cascader-picker-label, .rocket-select-selection-item')
      const checkedLegacy = legacyControl.querySelector('.ant-radio-wrapper-checked, .rocket-radio-wrapper-checked')
      const input = legacyControl.matches('input, textarea') ? legacyControl : legacyControl.querySelector('input:not([type="hidden"]):not([type="file"]):not([type="radio"]), textarea')
      value = checkedLegacy ? clean(checkedLegacy.textContent) : selected ? clean(selected.getAttribute('title') || selected.textContent) : (input ? clean(input.value) : '')
    }
    const roots = [...new Set([
      ...textInputs,
      ...pickerInputs,
      ...(radioGroup ? [radioGroup] : []),
      ...content.querySelectorAll('.ant-select:not(.ant-select-auto-complete), .ant-picker, .ant-cascader-picker, .rocket-select, .ant-calendar-picker, .ant-input-number'),
    ].filter(Boolean))]
    const control = textInputs[0] || pickerInputs[0] || radioGroup || autoCompleteInput || select || roots[0] || legacyControl
    const disabled = row.classList.contains('ant-form-item-disabled') || (roots.length > 0 && roots.every(isDisabled)) || !!control?.disabled
    return { label, required: !!row.querySelector('.ant-form-item-required, .rocket-form-field-item-required, [aria-required="true"]'), value, error: clean(row.querySelector('.ant-form-item-explain-error, .ant-form-explain')?.textContent) || null, disabled, control: control ? `${control.tagName.toLowerCase()}${control.id ? '#' + control.id : ''}` : null, rowHTML: row.outerHTML.slice(0, 400) }
  }).filter(row => row.label)
})

const dom = await readDom()
const mokaAudit = await page.evaluate(() => {
  const form = document.querySelector('[class*="apply-form-"]')
  if (!form || !form.querySelector('[data-nav-id^="block-"]') || !form.querySelector('[class*="sd-Dropdown-container-"]')) return null
  const clean = value => (value || '').replace(/\s+/g, ' ').trim()
  const visible = element => !!element && !!element.getClientRects().length && !element.closest('[hidden],[aria-hidden="true"]') && getComputedStyle(element).visibility !== 'hidden' && getComputedStyle(element).display !== 'none'
  return {
    mode: 'moka-sugar',
    pageErrorMessages: [...document.querySelectorAll('[class*="error-message-"],.sd-Message-error-')].filter(visible).map(node => clean(node.textContent)).filter(Boolean),
  }
})

const results = after?.results || []
const fieldSummary = after?.fieldSummary || after?.summary
const unfilled = dom.filter(row => row.required && !row.value && !row.disabled)
const withError = dom.filter(row => row.error)
const report = {
  target, extensionVersion: before.version, detection: before.detection, status: after?.status, reason: after?.reason,
  summary: after?.summary, coverage: after?.coverage,
  fieldSummary,
  structureFilled: results.filter(item => item.reason === 'record_count_increased').length,
  sessionClosed: after?.status === 'closed',
  domAudit: mokaAudit?.mode || null,
  fields: { total: dom.length, required: dom.filter(row => row.required).length, unfilledRequired: unfilled.length, withPageError: withError.length },
  unfilledRequired: unfilled, pageErrors: withError,
  pageErrorMessages: mokaAudit?.pageErrorMessages || [],
  results: results.map(item => ({
    fieldId: item.fieldId, label: item.label, status: item.status, reason: item.reason, verified: item.verified,
    ...(item.mappingTier ? { mappingTier: item.mappingTier } : {}),
    ...(item.matchScore !== undefined ? { matchScore: item.matchScore } : {}),
    ...(item.matchMargin !== undefined ? { matchMargin: item.matchMargin } : {}),
    ...(item.failureLayer ? { failureLayer: item.failureLayer } : {}),
    ...(item.reasonCode ? { reasonCode: item.reasonCode } : {}),
  })),
}
await mkdir(path.dirname(reportPath), { recursive: true })
await writeFile(reportPath, JSON.stringify(report, null, 2))

const printReport = (label, runtime, dom) => {
  const list = runtime?.results || []
  const fields = runtime?.fieldSummary || runtime?.summary
  const structureFilled = list.filter(item => item.reason === 'record_count_increased').length
  const empty = dom.filter(row => row.required && !row.value && !row.disabled)
  const errors = dom.filter(row => row.error)
  const failed = list.filter(item => item.status === 'failed')
  const manual = list.filter(item => item.status === 'manual')
  console.log(`\n=== ${label} ===`)
  console.log(`必填未填 ${empty.length}｜页面报错 ${errors.length}｜字段 filled ${fields?.filled ?? 0} / failed ${fields?.failed ?? 0} / manual ${fields?.manual ?? 0}${structureFilled ? `｜结构增栏 ${structureFilled}` : ''}`)
  if (empty.length) { console.log('必填未填:'); for (const row of empty) console.log(`  - ${row.label}`) }
  if (errors.length) { console.log('页面报错:'); for (const row of errors) console.log(`  - ${row.label}：${row.error}`) }
  if (failed.length) { console.log('写入失败:'); for (const item of failed) console.log(`  - ${item.label || item.fieldId}：${item.reason}`) }
  if (manual.length) { console.log('人工字段:'); for (const item of manual) console.log(`  - ${item.label || item.fieldId}：${item.reason}`) }
}

const readStep = () => page.evaluate(() => {
  const clean = value => (value || '').replace(/\s+/g, ' ').trim()
  const basic = document.querySelector('[class*="wrapper-base-info"]')
  const records = document.querySelector('[class*="wrapper-education-experience"]')
  const title = clean(records?.querySelector('[class*="divider-title_title"]')?.textContent) || (basic ? '基本信息' : '')
  const recordCount = document.querySelectorAll('[class*="wrapper-education-experience_title"]').length
  return `${title}|${recordCount}`
})

console.log(`插件版本 ${report.extensionVersion}｜识别 ${report.detection}｜状态 ${report.status}${report.reason ? `（${report.reason}）` : ''}`)
console.log(`字段 ${report.fields.total}｜必填 ${report.fields.required}`)
printReport('当前步骤', after, dom)
console.log(`\n报告：${reportPath}`)

if (watchSteps) {
  console.log('\n浏览器保持打开。请在页面上点击保存；检测到步骤切换后会自动继续并输出该步报告。')
  console.log('按 Ctrl+C 结束。')
  let lastStep = await readStep()
  let round = 1
  while (true) {
    await page.waitForTimeout(1500)
    const step = await readStep()
    const state = await readRuntime()
    if (step === lastStep) continue
    lastStep = step
    round += 1
    console.log(`\n检测到步骤切换：${step.split('|')[0]}（第 ${round} 轮）`)
    if (!settled.has(state?.status)) { await page.waitForTimeout(3000); continue }
    await serviceWorker.evaluate(async (id) => {
      await chrome.scripting.executeScript({ target: { tabId: id }, func: () => { void globalThis.__recruitmentContent?.runtime.startFill() } })
    }, tabId)
    const waitUntil = Date.now() + timeoutMs
    let next = state
    while (Date.now() < waitUntil) {
      await page.waitForTimeout(1000)
      next = await readRuntime()
      if (next?.status && settled.has(next.status)) break
      if (next?.status === 'filling' && next?.currentField === '等待进入下一步') break
    }
    printReport(`第 ${round} 轮 · ${step.split('|')[0]}`, next, await readDom())
  }
}

if (!attachedToServed) await context.close()
process.exit(0)
