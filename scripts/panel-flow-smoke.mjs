/** Render the real panel with a synthetic Chrome boundary to verify live stage feedback. */
const assert = (await import('node:assert/strict')).default
const spaces = await listTaskSpaces()
const existing = spaces.find(space => space.name === '招聘 Agent 本地 Demo 验收')
if (existing && existing.ownership !== 'agent') throw new Error('验收空间由用户控制，停止自动化。')
const task = await taskSpace(existing ? existing.id : '招聘 Agent 本地 Demo 验收')
const page = task.page('p1')
console.log({ spaceId: task.spaceId })
await page.goto('http://127.0.0.1:5186/fixtures/platform-adapters.html?mode=moka')
await page.evaluate(async () => {
  const RefreshRuntime = (await import('/@react-refresh')).default
  RefreshRuntime.injectIntoGlobalHook(window)
  window.$RefreshReg$ = () => {}
  window.$RefreshSig$ = () => type => type
  window.__vite_plugin_react_preamble_installed__ = true
  const { emptyProfile } = await import('/@fs/Users/admin/Documents/ChatGPT/recruitment-agent/packages/profile/src/index.ts')
  document.body.innerHTML = '<div id="app"></div>'
  const profile = emptyProfile()
  window.PanelCheck = { requests: [], phase: 'analyzing', starts: 0, statuses: [] }
  Object.defineProperty(window, 'chrome', { configurable: true, value: {
    permissions: { contains: async () => true, request: async input => { window.PanelCheck.requests.push(input); return true } },
    runtime: { sendMessage: async message => {
      if (message.op === 'PANEL_STATE') return { ok: true, data: { resumes: [{ id: 'test', name: 'TEST_RESUME', profile, revision: 1 }], activeResumeId: 'test', installId: 'test', connected: true, offline: false, version: '0.1.5', logs: [], drafts: {}, queue: [] } }
      if (message.op === 'START_FILL') { window.PanelCheck.starts++; return { ok: true, data: { started: true, tabId: 41 } } }
      if (message.op === 'PAGE_STATUS') {
        window.PanelCheck.statuses.push(message.payload.tabId)
        return { ok: true, data: { status: window.PanelCheck.phase, analysis: { groups: 3, fields: 58, mapped: 31 }, currentField: '学校名称', progress: { completed: 2, total: 20 }, summary: { filled: 2, failed: 0, manual: 0, skipped: 0 } } }
      }
      return { ok: true, data: {} }
    } },
  } })
  await import('/@fs/Users/admin/Documents/ChatGPT/recruitment-agent/extension/src/panel.tsx')
})
await page.waitForSelector('text="自动填写当前页"')
await page.click('text="自动填写当前页"')
await page.waitForSelector('text="分析表单结构"')
await page.evaluate(() => { window.PanelCheck.phase = 'preparing' })
await page.waitForSelector('text="处理记录依赖"')
await page.evaluate(() => { window.PanelCheck.phase = 'filling' })
await page.waitForSelector('text="填写并回读"')
await page.evaluate(() => { window.PanelCheck.phase = 'blocked' })
await page.waitForSelector('text="弹层阻塞，已停止"')
const result = await page.evaluate(() => ({ ...window.PanelCheck, text: document.body.textContent, overflow: document.documentElement.scrollWidth > innerWidth }))
assert.equal(result.requests.length, 0)
assert.equal(result.starts, 1)
assert.ok(result.statuses.length >= 4 && result.statuses.every(tab => tab === 41))
assert.equal(result.overflow, false)
assert.ok(result.text.includes('可填写 31') && result.text.includes('后续填写已停止'))
console.log(JSON.stringify({ starts: result.starts, permissionRequests: result.requests, scopedTab: result.statuses[0], overflow: result.overflow }, null, 2))
console.log(await page.screenshot())
