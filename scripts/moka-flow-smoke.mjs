/** Exercise real DOM record sequencing and blocking using synthetic Moka forms only. */
const assert = (await import('node:assert/strict')).default
const spaces = await listTaskSpaces()
const existing = spaces.find(space => space.name === '招聘 Agent 本地 Demo 验收')
if (existing && existing.ownership !== 'agent') throw new Error('验收空间由用户控制，停止自动化。')
const task = await taskSpace(existing ? existing.id : '招聘 Agent 本地 Demo 验收')
const page = task.page('p1')
console.log({ spaceId: task.spaceId })
const modules = '/@fs/Users/admin/Documents/ChatGPT/recruitment-agent/'
for (const close of ['normal', 'outside', 'gate-stuck', 'gate-uncloseable', 'online']) {
  await page.goto(`http://127.0.0.1:5186/fixtures/platform-adapters.html?mode=moka&close=${close}`)
  await page.evaluate(async ({ modules, close }) => {
    const { RecruitmentRuntime } = await import(modules + 'extension/src/runtime.ts')
    const { testProfile } = await import(modules + 'tests/support/profile.ts')
    const { DemoTransport, DemoStore } = await import(modules + 'extension/src/client.ts')
    const profile = testProfile(); profile.projects[0].end = '至今'
    const trace = [], logs = []
    document.querySelector('[data-add-record="education"]').addEventListener('click', () => {
      const row = document.querySelector('[data-nav-id="block-educationInfo"] .record')
      trace.push({ event: 'add', school: row.querySelector('[placeholder="输入学校"]').value, major: row.querySelector('[placeholder="输入专业"]').value, dates: [...row.querySelectorAll('[data-date-part] .sd-Input-display-value-test')].map(node => node.textContent.trim()) })
    }, true)
    let online, onlineAuth
    if (close === 'online') {
      onlineAuth = await (await fetch('http://127.0.0.1:4318/v1/auth/anonymous', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).json()
      await fetch('http://127.0.0.1:4318/v1/profiles/synthetic', { method: 'PUT', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${onlineAuth.token}` }, body: JSON.stringify({ id: 'synthetic', name: 'TEST_RESUME', profile, revision: 1, updatedAt: new Date().toISOString() }) })
      online = new DemoTransport({ serverUrl: 'http://127.0.0.1:4318', token: onlineAuth.token, workspaceId: onlineAuth.workspaceId }, new DemoStore(undefined, 'synthetic-moka-online'))
    }
    const runtime = new RecruitmentRuntime(document.body, online || {
      loadWorkspace: async () => ({ resumes: [{ id: 'synthetic', name: 'TEST_RESUME', profile, revision: 1, updatedAt: new Date().toISOString() }], activeResumeId: 'synthetic', installId: 'synthetic', connected: false, offline: true }),
      selectResume: async () => {}, createSession: async () => { throw new Error('offline') }, analyze: async () => { throw new Error('offline') }, plan: async () => { throw new Error('offline') }, event: async () => {}, popup: async () => ({ optionId: null }), saveLog: async log => logs.push(log),
    })
    runtime.subscribe(state => trace.push({ event: 'state', status: state.status, field: state.currentField }))
    await runtime.init()
    window.FlowCheck = { runtime, trace, logs, done: false, online, onlineAuth }
    runtime.startFill().then(state => { window.FlowCheck.state = state; window.FlowCheck.done = true })
  }, { modules, close })
  await page.waitForFunction(() => window.FlowCheck.done, undefined, { timeout: 60000 })
  const result = await page.evaluate(async () => {
    const { runtime, trace, logs, state, online, onlineAuth } = window.FlowCheck
    const snapshot = runtime.capture()
    const output = { status: state.status, summary: state.summary, results: state.results.map(result => ({ status: result.status, reason: result.reason, label: result.label })), initialAnalyzed: trace.find(item => item.event === 'state' && item.status === 'analyzing'), adds: trace.filter(item => item.event === 'add'), groups: snapshot.repeatableGroups.map(group => ({ key: group.canonicalGroup, count: group.recordCount })), menus: [...document.querySelectorAll('.sd-Select-menu-test')].filter(menu => !menu.closest('[hidden]')).length, gateDetails: snapshot.repeatableGroups.flatMap(group => group.records || []).map(record => record.gateState), diagnostics: logs.flatMap(log => log.diagnostics || []).map(item => item.code) }
    await runtime.destroy()
    if (onlineAuth) {
      const response = await fetch(`http://127.0.0.1:4318/v1/sessions/${state.sessionId}`, { headers: { Authorization: `Bearer ${onlineAuth.token}` } })
      const saved = await response.json()
      output.saved = { status: saved.status, platform: saved.platform, runtimeVersion: saved.runtimeVersion, parser: saved.parser, summary: saved.summary, coverage: saved.coverage, resultCount: saved.results?.length, analysisRounds: saved.events.filter(event => event.status === 'page_analyzed').length }
    }
    return output
  })
  console.log(JSON.stringify({ close, ...result }, null, 2))
  assert.ok(result.initialAnalyzed)
  if (close === 'gate-uncloseable') {
    assert.equal(result.status, 'closed')
    assert.equal(result.adds.length, 0)
    assert.equal(result.results.some(result => result.reason?.startsWith('popup_not_closed')), true)
    assert.equal(result.results.filter(result => result.label === '学校名称' && result.status === 'filled').length, 0)
  } else {
    assert.equal(result.status, 'closed')
    assert.equal(result.summary.failed, 0)
    assert.equal(result.summary.filled, 20)
    assert.equal(result.adds.length, 1)
    assert.deepEqual(result.adds[0], { event: 'add', school: 'TEST_SCHOOL_A', major: 'TEST_MAJOR', dates: ['2019', '09', '2023', '06'] })
    assert.equal(result.groups.find(group => group.key === 'education').count, 2)
    assert.deepEqual(result.gateDetails, ['yes', 'yes', 'yes', 'yes'])
    assert.equal(result.menus, 0)
  }
  if (close === 'online') {
    assert.equal(result.saved.status, 'closed')
    assert.equal(result.saved.platform, 'moka')
    assert.equal(result.saved.runtimeVersion, '0.2.44')
    assert.equal(result.saved.parser, 'moka-sugar-v1')
    assert.equal(result.saved.coverage.failed, 0)
    assert.equal(result.saved.coverage.unaccounted, 0)
    assert.equal(result.saved.resultCount, 21)
    assert.equal(result.saved.summary.filled, 20)
    assert.equal(result.saved.summary.manual, 1)
    assert.ok(result.saved.analysisRounds >= 5)
  }
}
console.log('Moka stateful runtime passed: analyze first, fill/readback before add, trigger-close recovery and uncloseable-menu click isolation')
