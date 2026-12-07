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
  window.PanelCheck = { requests: [], phase: 'analyzing', inspections: 0, starts: 0, statuses: [] }
  Object.defineProperty(window, 'chrome', { configurable: true, value: {
    runtime: { sendMessage: async message => {
      if (message.op === 'PANEL_STATE') return { ok: true, data: { resumes: [{ id: 'test', name: 'TEST_RESUME', profile, revision: 1 }], activeResumeId: 'test', installId: 'test', connected: true, offline: false, version: '0.1.48', logs: [], drafts: {} } }
      if (message.op === 'INSPECT_PAGE') { window.PanelCheck.inspections++; return { ok: true, data: { capturedAt: '2026-12-07', page: { url: 'https://example.test/apply', title: '招聘申请', hostname: 'example.test' }, detection: { eligible: true, reason: 'generic_fallback', controls: 58, recognized: 31 }, platform: 'generic', parser: 'generic-native-v2', tabId: 41, autoFillable: 31, manualFields: 27, sections: [], fields: Array.from({ length: 58 }, (_, index) => ({ fieldId: `f${index}`, sectionId: 'basic', label: index ? `字段 ${index}` : '姓名', controlType: 'text', required: false, editable: true, status: index < 31 ? 'ready' : 'manual', ...(index >= 31 ? { reason: 'unknown_field' } : {}) })) } } }
      if (message.op === 'START_FILL') { window.PanelCheck.starts++; return { ok: true, data: { started: true, tabId: 41 } } }
      if (message.op === 'PAGE_STATUS') {
        window.PanelCheck.statuses.push(message.payload.tabId)
        return { ok: true, data: { status: window.PanelCheck.phase, reason: window.PanelCheck.phase === 'blocked' ? 'page_popup_blocked' : undefined, analysis: { groups: 3, fields: 58, mapped: 31 }, currentField: '学校名称', progress: { completed: 2, total: 20 }, summary: { filled: 2, failed: 0, manual: 0, skipped: 0 } } }
      }
      return { ok: true, data: {} }
    } },
  } })
  await import('/@fs/Users/admin/Documents/ChatGPT/recruitment-agent/extension/src/panel.tsx')
})
await page.waitForSelector('text="确认填写当前页 · 31 个字段"')
await page.click('text="确认填写当前页 · 31 个字段"')
await page.waitForSelector('text="分析表单结构"')
await page.evaluate(() => { window.PanelCheck.phase = 'preparing' })
await page.waitForSelector('text="处理记录依赖"')
await page.evaluate(() => { window.PanelCheck.phase = 'filling' })
await page.waitForSelector('text="填写并回读"')
await page.evaluate(() => { window.PanelCheck.phase = 'blocked' })
await page.waitForTimeout(1200)
const result = await page.evaluate(() => ({ ...window.PanelCheck, text: document.body.textContent, overflow: document.documentElement.scrollWidth > innerWidth }))
assert.equal(result.requests.length, 0)
assert.ok(result.inspections >= 2)
assert.equal(result.starts, 1)
assert.ok(result.statuses.length >= 4 && result.statuses.every(tab => tab === 41))
assert.equal(result.overflow, false)
assert.ok(result.text.includes('可填写 31') && result.text.includes('后续填写已停止'))
console.log(JSON.stringify({ inspections: result.inspections, starts: result.starts, permissionRequests: result.requests, scopedTab: result.statuses[0], overflow: result.overflow }, null, 2))
console.log(await page.screenshot())
