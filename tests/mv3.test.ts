/** 文件作用：跨端集成测试，在内存中运行真实模块和模拟浏览器接口。 */
import test from 'node:test'
import assert from 'node:assert/strict'
import type { FillPlan, LearningSnapshot, PageModel, PageSnapshot, Resume, Workspace } from '@recruitment/contracts'
import { emptyProfile } from '@recruitment/profile'
import type { RuntimeTransport, SessionInput } from '../extension/src/client'
import { ChromeHarness, Clock, bridgeWindow, contentHarness, extensionId, readManifest, runBundle, serverOrigin, settle, webOrigin } from './support/mv3'

const connection = { serverUrl: serverOrigin, workspaceId: 'synthetic-workspace', token: 'synthetic-workspace-token' }


function workspace(revision = 1): Workspace {
  const profile = emptyProfile()
  profile.basic.fullName = `Synthetic confirmed ${revision}`
  const resume: Resume = { id: 'synthetic-resume', name: 'Synthetic resume', profile, revision, updatedAt: '2026-10-11T00:00:00.000Z' }
  return { resumes: [resume], activeResumeId: resume.id, candidates: [], sessions: [], diagnostics: [] }
}


function extensionContext(revision = 1, workspaceId = connection.workspaceId) {
  const data = workspace(revision)
  return { workspaceId, resumes: data.resumes, activeResumeId: data.activeResumeId }
}


async function connectedHarness() {
  const worker = new ChromeHarness(await readManifest())
  worker.network.handler = call => {
    assert.equal(call.url, `${serverOrigin}/v1/extension-context`)
    assert.equal(call.method, 'GET')
    assert.equal(call.headers.authorization, `Bearer ${connection.token}`)
    return extensionContext()
  }
  await worker.start()
  const bridge = await contentHarness(worker)
  return { worker, bridge }
}


async function queueHarness() {
  const { worker, bridge } = await connectedHarness()
  const connected = await bridge.request('CONNECT', connection)
  const input: SessionInput = { installId: connected.payload.installId, extensionVersion: worker.manifest.version, hostname: '127.0.0.1', pageUrl: `${webOrigin}/fixture`, company: 'Synthetic company', position: 'Synthetic position', resumeId: 'synthetic-resume' }
  const sessionId = 'synthetic-session'
  const sessionToken = 'synthetic-session-token'
  worker.network.handler = call => {
    if (call.url === `${serverOrigin}/v1/extension-context`) return extensionContext()
    if (call.url === `${serverOrigin}/v1/sessions`) {
      assert.equal(call.headers.authorization, `Bearer ${connection.token}`)
      assert.equal(call.body.resumeId, input.resumeId)
      return { sessionId, sessionToken, status: 'created' }
    }
    assert.equal(call.headers.authorization, `Bearer ${sessionToken}`, 'session operations must not use broad workspace credentials')
    if (call.url.endsWith('/analyze-page')) return pageModel()
    if (call.url.endsWith('/build-plan')) return fillPlan()
    if (call.url.endsWith('/client-event')) return { sessionId, status: call.body.event === 'filled' ? 'learning' : 'client_filling' }
    if (call.url.endsWith('/learning-snapshot')) return { candidates: [], status: 'closed' }
    throw new Error(`unexpected_mock_request:${call.url}`)
  }
  const transport: RuntimeTransport = await worker.transport()
  assert.equal(await transport.createSession(input), sessionId)
  const model = await transport.analyze(sessionId, snapshot())
  await transport.plan(sessionId, model, input.company, input.position)
  await transport.event(sessionId, { event: 'started' })
  await transport.event(sessionId, { event: 'filled', results: [], summary: { filled: 0, failed: 0, manual: 0, skipped: 0 } })
  const learning: LearningSnapshot = { baseline: snapshot(), final: snapshot('synthetic-user-edit'), resumeId: input.resumeId, reason: 'close', capturedAt: '2026-10-11T00:00:10.000Z' }
  return { worker, bridge, transport, input, sessionId, sessionToken, learning }
}


function snapshot(value = 'synthetic-baseline'): PageSnapshot {
  return {
    snapshotVersion: 1, capturedAt: '2026-10-11T00:00:00.000Z', page: { url: `${webOrigin}/fixture?secret=synthetic#fragment`, title: 'Synthetic application', hostname: '127.0.0.1' },
    sections: [{ sectionId: 'basic', label: 'Basic', canonicalGroup: 'basic' }], repeatableGroups: [], iframes: [],
    fields: [
      { fieldId: 'name', sectionId: 'basic', recordIndex: 0, label: 'Full name', controlType: 'text', placeholder: '', name: 'fullName', ariaLabel: '', required: false, currentValue: value, options: [], editable: true, framePath: [], sensitive: false, domPath: '#local-only' },
      { fieldId: 'captcha', sectionId: 'basic', recordIndex: 0, label: 'Captcha', controlType: 'captcha', placeholder: '', name: 'captcha', ariaLabel: '', required: false, currentValue: 'synthetic-protected', options: [], editable: false, framePath: [], sensitive: true },
    ],
  }
}


function pageModel(): PageModel {
  const page = snapshot()
  return { status: 'page_analyzed', pageType: 'application_form', sections: page.sections, repeatableGroups: [], needsPopupDecision: false, fields: page.fields.map(field => ({ fieldId: field.fieldId, canonicalPath: field.editable ? 'basic.fullName' : null, recordIndex: 0, confidence: 1, controlType: field.controlType, required: false, optionSource: 'none' })) }
}


function fillPlan(): FillPlan {
  return { status: 'values_ready', modelMode: 'mock', actions: [{ actionId: 'synthetic-name-action', fieldId: 'name', type: 'set_text', value: 'Synthetic confirmed 1', confidence: 1, source: { type: 'profile', path: 'basic.fullName' } }], manualFields: [{ fieldId: 'captcha', reason: 'user_only_control' }] }
}


async function learningHarness() {
  const clock = new Clock()
  const dom = bridgeWindow(clock, `${webOrigin}/fixture`)
  const stages: LearningSnapshot[] = []
  const finishes: LearningSnapshot[] = []
  let latest = snapshot()
  const { exports } = await runBundle('extension/src/learning.ts', clock.globals())
  assert.equal(typeof exports.LearningObserver, 'function', 'real LearningObserver export is required')
  const observer = new exports.LearningObserver({ root: dom.document, capture: () => structuredClone(latest) }, 'synthetic-resume', async (data: LearningSnapshot) => { stages.push(structuredClone(data)) }, async (data: LearningSnapshot) => { finishes.push(structuredClone(data)) })
  return { clock, dom, stages, finishes, observer, setValue: (value: string) => { latest = snapshot(value) } }
}

test('manifest grants persistent site access while static injection stays limited to local Web', async () => {
  const manifest = await readManifest()
  assert.equal(manifest.manifest_version, 3)
  assert.equal(manifest.background.type, 'module')
  assert.ok(manifest.permissions.includes('storage'))
  assert.ok(manifest.permissions.includes('alarms'))
  assert.ok(!manifest.externally_connectable, 'web bridge must not expose a second external runtime ingress')
  const matches = manifest.content_scripts.flatMap((script: any) => script.matches).sort()
  assert.deepEqual(matches, ['http://127.0.0.1:5186/*', 'http://localhost:5186/*'])
  assert.deepEqual([...manifest.host_permissions].sort(), ['http://*/*', 'https://*/*'])
  assert.equal(manifest.optional_host_permissions, undefined)
  assert.equal(manifest.permissions.includes('activeTab'), false)
  assert.equal(manifest.content_security_policy.extension_pages, "script-src 'self'; object-src 'self'")
  assert.equal(manifest.action.default_popup, undefined)
  assert.equal(manifest.side_panel.default_path, 'sidepanel.html')
})

test('side panel one-click start injects the active tab, refreshes content, and starts filling', async () => {
  const worker = new ChromeHarness(await readManifest())
  worker.activeTab = { id: 41, url: 'https://jobs.example.test/application/42', windowId: 7 }
  const messages: string[] = []
  worker.tabMessageHandler = async (_tabId, message) => { messages.push(message.op); return { ok: true, version: worker.manifest.version } }
  await worker.start()
  assert.deepEqual(worker.sidePanelBehavior, { openPanelOnActionClick: true })
  const started = await worker.send({ op: 'START_FILL' })
  assert.equal(started.ok, true)
  assert.deepEqual(messages, ['PING_RUNTIME', 'REFRESH', 'START_FILL'])
  assert.equal(worker.tabMessages[0].tabId, 41)
  assert.equal(worker.tabMessages[2].tabId, 41)
  assert.equal(worker.tabMessages[0].message.source, 'recruitment-background')
  assert.equal(worker.tabMessages[1].message.source, 'recruitment-background')
  assert.equal(worker.registeredScripts.length, 0)
  const opened = await worker.send({ op: 'OPEN_WEB' })
  assert.equal(opened.ok, true)
})

test('side panel fill does not depend on tab URL being visible to background', async () => {
  const worker = new ChromeHarness(await readManifest())
  worker.activeTab = { id: 42, windowId: 7, active: true }
  const messages: string[] = []
  worker.tabMessageHandler = async (_tabId, message) => { messages.push(message.op); return { ok: true, version: worker.manifest.version } }
  await worker.start()
  const started = await worker.send({ op: 'START_FILL' })
  assert.equal(started.ok, true)
  assert.deepEqual(messages, ['PING_RUNTIME', 'REFRESH', 'START_FILL'])
})

test('activation injects once, waits for the matching runtime version and then reuses it', async () => {
  const worker = new ChromeHarness(await readManifest())
  worker.activeTab = { id: 41, url: 'https://jobs.example.test/apply' }
  let injections = 0
  worker.api.scripting.executeScript = async () => { injections++; return [] }
  worker.tabMessageHandler = async (_tabId, message) => message.op === 'PING_RUNTIME' ? injections ? { ok: true, version: worker.manifest.version } : undefined : { ok: true }
  await worker.start()
  assert.equal((await worker.send({ op: 'START_FILL' })).ok, true)
  assert.equal((await worker.send({ op: 'START_FILL' })).ok, true)
  assert.equal(injections, 1)
  assert.deepEqual(worker.tabMessages.map(item => item.message.op), ['PING_RUNTIME', 'PING_RUNTIME', 'REFRESH', 'START_FILL', 'PING_RUNTIME', 'REFRESH', 'START_FILL'])
})

test('panel status stays scoped to the started tab and content cannot invoke it', async () => {
  const worker = new ChromeHarness(await readManifest())
  worker.activeTab = { id: 99, url: 'https://other.example.test/' }
  worker.tabMessageHandler = async (tabId, message) => ({ state: { status: 'analyzing', tabId, op: message.op } })
  await worker.start()
  const response = await worker.send({ op: 'PAGE_STATUS', payload: { tabId: 41 } })
  assert.equal(response.ok, true)
  assert.equal(response.data.tabId, 41)
  assert.equal((await worker.send({ op: 'PAGE_STATUS', payload: { tabId: 41 } }, { id: extensionId, url: 'https://jobs.example.test/', tab: { id: 41 } })).ok, false)
})

test('auto recognition toggles without runtime permission requests', async () => {
  const worker = new ChromeHarness(await readManifest())
  await worker.start()
  const enabled = await worker.send({ op: 'AUTO_RECOGNITION', payload: { enabled: true } })
  assert.equal(enabled.ok, true)
  assert.equal(worker.registeredScripts.length, 1)
  assert.deepEqual(worker.registeredScripts[0].matches, ['https://*/*', 'http://*/*'])
  const disabled = await worker.send({ op: 'AUTO_RECOGNITION', payload: { enabled: false } })
  assert.equal(disabled.ok, true)
  assert.equal(worker.registeredScripts.length, 0)
})

test('side panel auto-connects from the open Web workspace without requesting another manual handshake', async () => {
  const worker = new ChromeHarness(await readManifest())
  worker.activeTab = { id: 51, url: `${webOrigin}/#connection`, windowId: 7, active: true }
  worker.scriptResult = JSON.stringify({ workspaceId: connection.workspaceId, token: connection.token })
  worker.network.handler = call => {
    assert.equal(call.url, `${serverOrigin}/v1/extension-context`)
    assert.equal(call.headers.authorization, `Bearer ${connection.token}`)
    return extensionContext(3)
  }
  await worker.start()
  const connected = await worker.send({ op: 'AUTO_CONNECT' })
  assert.equal(connected.ok, true)
  assert.equal(connected.data.connected, true)
  assert.equal(connected.data.workspaceId, connection.workspaceId)
  assert.equal(connected.data.resumes[0].revision, 3)
  const state = await worker.send({ op: 'PANEL_STATE' })
  assert.equal(state.data.connected, true)
  assert.equal(state.data.resumes[0].revision, 3)
})

test('side panel auto-connect opens the local Web page when no Web tab exists', async () => {
  const worker = new ChromeHarness(await readManifest())
  worker.activeTab = null
  worker.scriptResult = JSON.stringify({ workspaceId: connection.workspaceId, token: connection.token })
  worker.network.handler = call => {
    assert.equal(call.url, `${serverOrigin}/v1/extension-context`)
    return extensionContext(4)
  }
  await worker.start()
  const connected = await worker.send({ op: 'AUTO_CONNECT' })
  assert.equal(connected.ok, true)
  assert.deepEqual(worker.createdTabs, [{ url: `${webOrigin}/#connection`, active: false }])
  assert.equal(connected.data.resumes[0].revision, 4)
})

test('page activation releases the worker state queue for nested content workspace requests', async () => {
  const { worker, bridge } = await connectedHarness()
  await bridge.request('CONNECT', connection)
  worker.activeTab = { id: 41, url: `${webOrigin}/fixture`, windowId: 7 }
  const sender = { id: extensionId, url: `${webOrigin}/fixture`, frameId: 0, tab: { id: 41, url: `${webOrigin}/fixture` } }
  const nested: string[] = []
  worker.tabMessageHandler = async (_tabId, message) => {
    const response = await worker.send({ op: 'WORKSPACE' }, sender)
    assert.equal(response.ok, true)
    assert.equal(response.data.resumes[0].id, 'synthetic-resume')
    nested.push(message.op)
    return { ok: true, version: worker.manifest.version }
  }
  assert.equal((await worker.send({ op: 'START_FILL' })).ok, true)
  assert.deepEqual(nested, ['PING_RUNTIME', 'REFRESH', 'START_FILL'])
  assert.equal((await worker.send({ op: 'ACTIVATE_TAB' })).ok, true)
  assert.equal(nested.length, 5)
})

test('actual content/background CONNECT and SYNC persist only confirmed workspace data', async () => {
  const { worker, bridge } = await connectedHarness()
  const response = await bridge.request('CONNECT', connection)
  assert.equal(response.type, 'CONNECTED')
  assert.ok(response.payload.installId)
  assert.equal(response.payload.version, worker.manifest.version)
  assert.deepEqual(response.payload.resumes, workspace().resumes)
  assert.equal(response.payload.activeResumeId, 'synthetic-resume')
  assert.ok(worker.storage.writes.length > 0, 'CONNECT must persist the confirmed cache')
  assert.deepEqual(worker.storage.accessLevels, ['TRUSTED_CONTEXTS'])
  assert.ok(!JSON.stringify(response.payload).includes(connection.token), 'public bridge response must not expose workspace credentials')
  assert.match(JSON.stringify(worker.storage.snapshot()), /Synthetic confirmed 1/)
  worker.network.handler = call => {
    assert.equal(call.url, `${serverOrigin}/v1/extension-context`)
    assert.equal(call.headers.authorization, `Bearer ${connection.token}`)
    return extensionContext(2)
  }
  const synced = await bridge.request('SYNC', connection)
  assert.equal(synced.type, 'CONNECTED')
  assert.deepEqual(synced.payload.resumes, workspace(2).resumes)
  assert.match(JSON.stringify(worker.storage.snapshot()), /Synthetic confirmed 2/)
  const callCount = worker.network.calls.length
  const status = await bridge.request('PING')
  assert.equal(status.type, 'STATUS')
  assert.equal(status.payload.installId, response.payload.installId)
  assert.equal(worker.network.calls.length, callCount, 'PING must read local connection without inference or network')
})
test('panel log cleanup removes audit logs only, preserving confirmed cache and queued learning', async () => {
  const { worker, bridge } = await connectedHarness()
  await bridge.request('CONNECT', connection)
  const log = { at: '2026-10-11T00:00:00.000Z', sessionId: null, hostname: 'example.com', status: 'closed', summary: { filled: 1, failed: 0, manual: 0, skipped: 0 }, results: [{ actionId: 'synthetic', fieldId: 'name', status: 'filled', verified: true, label: '姓名' }] }
  assert.equal((await worker.send({ op: 'LOG', payload: log })).ok, true)
  assert.equal((await worker.send({ op: 'PANEL_STATE' })).data.logs.length, 1)
  assert.equal((await worker.send({ op: 'CLEAR_LOGS' })).ok, true)
  const state = (await worker.send({ op: 'PANEL_STATE' })).data
  assert.equal(state.logs.length, 0)
  assert.deepEqual(state.resumes, workspace().resumes)
})

test('SYNC transport failure preserves confirmed offline cache across worker restart', async () => {
  const { worker, bridge } = await connectedHarness()
  const initial = await bridge.request('CONNECT', connection)
  worker.network.handler = () => { throw new Error('synthetic-offline') }
  const failed = await bridge.request('SYNC', connection)
  assert.equal(failed.type, 'ERROR', 'failed transport must not publish CONNECTED')
  assert.equal(failed.payload.connected, false)
  const persisted = JSON.stringify(worker.storage.snapshot())
  assert.match(persisted, /Synthetic confirmed 1/, 'offline SYNC must not drop confirmed resumes')
  const restarted = new ChromeHarness(worker.manifest, worker.storage)
  restarted.network.handler = () => { throw new Error('synthetic-offline') }
  await restarted.start()
  const reloaded = await contentHarness(restarted)
  const status = await reloaded.request('PING')
  assert.equal(status.payload.installId, initial.payload.installId, 'install identity survives service worker restart')
  assert.equal(status.payload.connected, false)
  assert.equal(status.payload.offline, true)
  assert.match(JSON.stringify(status.payload), /Synthetic confirmed 1/, 'offline confirmed facts remain available to the execution bridge')
})

test('WORKSPACE refreshes confirmed revisions without an explicit manual SYNC', async () => {
  const { worker, bridge } = await connectedHarness()
  await bridge.request('CONNECT', connection)
  worker.network.handler = call => {
    assert.equal(call.url, `${serverOrigin}/v1/extension-context`)
    return extensionContext(3)
  }
  const current = await (await worker.transport()).loadWorkspace()
  assert.equal(current.resumes[0].revision, 3)
  assert.equal(current.connected, true)
  worker.network.handler = () => { throw new Error('synthetic-offline') }
  const offline = await (await worker.transport()).loadWorkspace()
  assert.equal(offline.resumes[0].revision, 3)
  assert.equal(offline.connected, false)
  assert.equal(offline.offline, true)
})

test('valid credentials for another workspace cannot replace the existing confirmed cache', async () => {
  const { worker, bridge } = await connectedHarness()
  await bridge.request('CONNECT', connection)
  worker.network.handler = () => extensionContext(7, 'actual-other-workspace')
  const response = await bridge.request('CONNECT', { ...connection, token: 'other-synthetic-token', workspaceId: 'claimed-other-workspace' })
  assert.equal(response.type, 'ERROR')
  const cache = (await worker.send({ op: 'PANEL_STATE' })).data
  assert.equal(cache.resumes[0].revision, 1)
  assert.ok(!JSON.stringify(worker.storage.snapshot()).includes('other-synthetic-token'))
})

test('web SYNC cannot use a different workspace connection while PING identifies cache ownership', async () => {
  const { worker, bridge } = await connectedHarness()
  await bridge.request('CONNECT', connection)
  const calls = worker.network.calls.length
  const response = await bridge.request('SYNC', { ...connection, workspaceId: 'different-workspace' })
  assert.equal(response.type, 'ERROR')
  assert.equal(worker.network.calls.length, calls)
  const status = await bridge.request('PING')
  assert.equal(status.payload.workspaceId, connection.workspaceId)
  assert.equal(status.payload.connected, true)
})

test('unconnected PING reports no confirmed cache; failed CONNECT does not invent a connection', async () => {
  const { worker, bridge } = await connectedHarness()
  const initial = await bridge.request('PING')
  assert.equal(initial.type, 'STATUS')
  assert.equal(initial.payload.connected, false)
  assert.deepEqual(initial.payload.resumes, [])
  assert.equal(worker.network.calls.length, 0)
  worker.network.handler = () => Response.json({ error: { code: 'unauthorized' } }, { status: 401 })
  const failed = await bridge.request('CONNECT', connection)
  assert.equal(failed.type, 'ERROR')
  assert.equal(failed.payload.connected, false)
  const after = await bridge.request('PING')
  assert.equal(after.payload.connected, false)
  assert.deepEqual(after.payload.resumes, [])
})

test('rejected CONNECT preserves an existing workspace connection and confirmed cache', async () => {
  const { worker, bridge } = await connectedHarness()
  await bridge.request('CONNECT', connection)
  worker.network.handler = () => { throw new Error('synthetic-offline') }
  const rejected = await bridge.request('CONNECT', { ...connection, workspaceId: 'synthetic-other-workspace', token: 'synthetic-invalid-token' })
  assert.equal(rejected.type, 'ERROR')
  const stored = worker.storage.snapshot()
  assert.match(JSON.stringify(stored), /Synthetic confirmed 1/)
  assert.ok(!JSON.stringify(stored).includes('synthetic-invalid-token'))
  assert.ok(!JSON.stringify(stored).includes('synthetic-other-workspace'))
  const status = await bridge.request('PING')
  assert.deepEqual(status.payload.resumes, workspace().resumes)
})

test('actual content bridge rejects foreign origins, foreign windows and malformed requests', async () => {
  const { worker, bridge } = await connectedHarness()
  const valid = { source: 'recruitment-web', type: 'CONNECT', requestId: 'synthetic-attack', payload: connection }
  const events = [
    { source: bridge.window, origin: 'https://attacker.example', data: valid },
    { source: {}, origin: webOrigin, data: valid },
    { source: bridge.window, origin: 'http://127.0.0.1:5187', data: valid },
    { source: bridge.window, origin: 'null', data: valid },
    { source: bridge.window, origin: webOrigin, data: { ...valid, source: 'another-product' } },
    { source: bridge.window, origin: webOrigin, data: { ...valid, type: 'EVAL_JS', payload: { script: 'arbitrary-code' } } },
    { source: bridge.window, origin: webOrigin, data: { ...valid, requestId: 7 } },
    { source: bridge.window, origin: webOrigin, data: null },
  ]
  const calls = bridge.runtimeCalls.length
  const storage = worker.storage.snapshot()
  for (const event of events) await bridge.emit('message', event)
  assert.equal(bridge.runtimeCalls.length, calls, 'untrusted events must not cross runtime boundary')
  assert.equal(worker.network.calls.length, 0)
  assert.deepEqual(worker.storage.snapshot(), storage)
  assert.equal(bridge.posts.length, 0)
})

test('content injected outside manifest origins cannot turn same-window messages into CONNECT', async () => {
  const worker = new ChromeHarness(await readManifest())
  await worker.start()
  const bridge = await contentHarness(worker, 'https://attacker.example/workspace')
  const index = bridge.runtimeCalls.length
  await bridge.emit('message', { source: bridge.window, origin: bridge.location.origin, data: { source: 'recruitment-web', type: 'CONNECT', requestId: 'synthetic-forged', payload: connection } })
  assert.equal(bridge.runtimeCalls.length, index, 'foreign origin cannot add a CONNECT request, independent of startup WORKSPACE reads')
  assert.equal(bridge.posts.length, 0)
  assert.equal(worker.network.calls.length, 0)
})

test('real connection validator refuses credential forwarding to non-service origins', async () => {
  const { exports } = await runBundle('extension/src/client.ts', new Clock().globals())
  assert.equal(typeof exports.validateConnection, 'function')
  for (const serverUrl of ['https://attacker.example', 'http://127.0.0.1:4319', 'http://127.0.0.1:4318.attacker.example', 'http://synthetic:password@127.0.0.1:4318', `${serverOrigin}/?token=synthetic`, `${serverOrigin}/#synthetic`]) {
    assert.throws(() => exports.validateConnection({ ...connection, serverUrl }), serverUrl)
  }
  assert.equal(exports.validateConnection(connection).serverUrl, serverOrigin)
  assert.equal(exports.validateConnection({ ...connection, serverUrl: 'http://localhost:4318/' }).serverUrl, 'http://localhost:4318')
})

test('actual worker staging persists learning snapshots without online inference or premature delivery', async () => {
  const harness = await queueHarness()
  const calls = harness.worker.network.calls.length
  const delivery = await harness.transport.learning(harness.sessionId, harness.learning, false, harness.input)
  assert.equal(delivery.pending, true)
  assert.match(JSON.stringify(harness.worker.storage.snapshot()), /synthetic-user-edit/, 'staged snapshot must be acknowledged only after durable persistence')
  assert.equal(harness.worker.network.calls.length, calls, 'staging must not analyze, build a plan or finalize the session')
  harness.learning.final = snapshot('synthetic-user-edit-later')
  await harness.transport.learning(harness.sessionId, harness.learning, false, harness.input)
  assert.match(JSON.stringify(harness.worker.storage.snapshot()), /synthetic-user-edit-later/)
  assert.equal(harness.worker.network.calls.length, calls)
  await harness.worker.retryAlarms()
  assert.equal(harness.worker.network.calls.length, calls, 'retry alarms must leave an active staged learning session local')
})

for (const trigger of ['tab-close', 'tab-navigation'] as const) {
  test(`actual worker ${trigger} finalizes only its own tab's staged learning snapshot`, async () => {
    const harness = await queueHarness()
    await harness.transport.learning(harness.sessionId, harness.learning, false, harness.input)
    const index = harness.worker.network.calls.length
    harness.worker.onRemoved.emit(42, { windowId: 1, isWindowClosing: false })
    harness.worker.onUpdated.emit(42, { url: `${webOrigin}/elsewhere` }, { id: 42, url: `${webOrigin}/elsewhere` })
    await settle(16)
    assert.equal(harness.worker.network.calls.length, index, 'another tab must not finalize this session')
    assert.ok(harness.worker.onRemoved.hasListeners(), 'tab-close listener is required')
    assert.ok(harness.worker.onUpdated.hasListeners(), 'navigation listener is required')
    if (trigger === 'tab-close') harness.worker.onRemoved.emit(41, { windowId: 1, isWindowClosing: false })
    else harness.worker.onUpdated.emit(41, { url: `${webOrigin}/elsewhere`, status: 'loading' }, { id: 41, url: `${webOrigin}/elsewhere` })
    await settle(16)
    const finalizations = harness.worker.network.calls.slice(index).filter(call => call.url.endsWith('/learning-snapshot'))
    assert.equal(finalizations.length, 1, 'unrelated tab events with no eligible ended entries must not consume the drain budget')
    assert.equal(finalizations[0].body.final.fields[0].currentValue, 'synthetic-user-edit')
    assert.equal(finalizations[0].body.reason, trigger === 'tab-close' ? 'close' : 'navigation')
    assert.equal(finalizations[0].headers.authorization, `Bearer ${harness.sessionToken}`)
    assert.ok(!JSON.stringify(harness.worker.storage.snapshot()).includes('synthetic-user-edit'), 'successful acknowledgement removes delivered queue entry')
    await harness.worker.clock.advance(10000)
    await harness.worker.retryAlarms()
    assert.equal(harness.worker.network.calls.slice(index).filter(call => call.url.endsWith('/learning-snapshot')).length, 1, 'later retry alarm must not duplicate acknowledged exit delivery')
  })
}

test('actual worker failed finalization survives restart and retries without regenerating answers', async () => {
  const harness = await queueHarness()
  harness.worker.network.handler = () => { throw new Error('synthetic-offline') }
  const delivery = await harness.transport.learning(harness.sessionId, { ...harness.learning, reason: 'stop' }, true, harness.input)
  assert.equal(delivery.pending, true)
  assert.match(JSON.stringify(harness.worker.storage.snapshot()), /synthetic-user-edit/)
  const restarted = new ChromeHarness(harness.worker.manifest, harness.worker.storage)
  restarted.network.handler = call => {
    assert.equal(call.url, `${serverOrigin}/v1/sessions/${harness.sessionId}/learning-snapshot`)
    assert.equal(call.headers.authorization, `Bearer ${harness.sessionToken}`)
    assert.equal(call.body.final.fields[0].currentValue, 'synthetic-user-edit')
    return { candidates: [], status: 'closed' }
  }
  await restarted.start()
  await restarted.clock.advance(9999)
  await restarted.retryAlarms()
  assert.equal(restarted.network.calls.length, 0, 'real ten-second retry throttle survives worker restart')
  await restarted.clock.advance(1)
  await restarted.retryAlarms()
  assert.equal(restarted.network.calls.length, 1)
  assert.ok(!JSON.stringify(restarted.storage.snapshot()).includes('synthetic-user-edit'))
  await restarted.retryAlarms()
  assert.equal(restarted.network.calls.length, 1, 'acknowledged snapshot must not deliver again')
})

test('actual worker retains unauthorized queue data and never falls back to workspace authorization', async () => {
  const harness = await queueHarness()
  const index = harness.worker.network.calls.length
  harness.worker.network.handler = () => Response.json({ error: { code: 'unauthorized' } }, { status: 401 })
  const delivery = await harness.transport.learning(harness.sessionId, harness.learning, true, harness.input)
  assert.equal(delivery.pending, true)
  assert.match(JSON.stringify(harness.worker.storage.snapshot()), /synthetic-user-edit/, 'expired session does not imply deletion of local changes')
  assert.ok(harness.worker.network.calls.length > index, 'test must actually attempt delivery')
  for (const call of harness.worker.network.calls.slice(index)) assert.equal(call.headers.authorization, `Bearer ${harness.sessionToken}`)
})

test('explicitly expired task recovers via a new scoped session and skipped replay, never broad authorization on the old session', async () => {
  const harness = await queueHarness()
  harness.worker.network.handler = call => {
    assert.equal(call.url, `${serverOrigin}/v1/sessions/${harness.sessionId}/learning-snapshot`)
    assert.equal(call.headers.authorization, `Bearer ${harness.sessionToken}`)
    return Response.json({ error: { code: 'session_expired' } }, { status: 401 })
  }
  assert.equal((await harness.transport.learning(harness.sessionId, harness.learning, true, harness.input)).pending, true)
  const newSession = 'synthetic-recovery-session'
  const newToken = 'synthetic-recovery-token'
  const calls = harness.worker.network.calls.length
  const browserMessages = harness.worker.tabMessages.length
  harness.worker.network.handler = call => {
    if (call.url === `${serverOrigin}/v1/extension-context`) return extensionContext()
    if (call.url === `${serverOrigin}/v1/sessions`) {
      assert.equal(call.headers.authorization, `Bearer ${connection.token}`, 'workspace token may create a replacement session')
      assert.equal(call.body.resumeId, harness.input.resumeId)
      return { sessionId: newSession, sessionToken: newToken, status: 'created' }
    }
    assert.ok(call.url.startsWith(`${serverOrigin}/v1/sessions/${newSession}/`), 'recovery must never use broad credentials against the expired session')
    assert.equal(call.headers.authorization, `Bearer ${newToken}`)
    if (call.url.endsWith('/analyze-page')) {
      assert.ok(call.body.fields.every((field: { currentValue: string; domPath?: string }) => field.currentValue === '' && field.domPath === undefined))
      return pageModel()
    }
    if (call.url.endsWith('/build-plan')) return fillPlan()
    if (call.url.endsWith('/client-event')) {
      if (call.body.event === 'filled') {
        assert.deepEqual(call.body.summary, { filled: 0, failed: 0, manual: fillPlan().manualFields.length, skipped: fillPlan().actions.length })
        assert.equal(call.body.results.length, 1)
        assert.equal(call.body.results[0].status, 'skipped')
        assert.equal(call.body.results[0].verified, false)
        assert.equal(call.body.results[0].reason, 'offline_learning_replay')
        assert.ok(!('value' in call.body.results[0]))
      }
      return { sessionId: newSession, status: call.body.event === 'filled' ? 'learning' : 'client_filling' }
    }
    assert.ok(call.url.endsWith('/learning-snapshot'))
    assert.equal(call.body.final.fields[0].currentValue, 'synthetic-user-edit')
    assert.equal(call.body.final.fields[1].currentValue, '')
    return { candidates: [], status: 'closed' }
  }
  await harness.worker.clock.advance(10000)
  await harness.worker.retryAlarms()
  assert.deepEqual(harness.worker.network.calls.slice(calls).map(call => new URL(call.url).pathname), ['/v1/sessions', `/v1/sessions/${newSession}/analyze-page`, `/v1/sessions/${newSession}/build-plan`, `/v1/sessions/${newSession}/client-event`, `/v1/sessions/${newSession}/client-event`, `/v1/sessions/${newSession}/learning-snapshot`])
  assert.ok(!JSON.stringify(harness.worker.storage.snapshot()).includes('synthetic-user-edit'))
  assert.equal(harness.worker.tabMessages.length, browserMessages, 'replay sends no browser execution messages')
  const current = await harness.transport.loadWorkspace()
  assert.deepEqual(current.resumes, workspace().resumes, 'learning recovery cannot rewrite confirmed profile')
})

test('background runtime rejects forged sender, subframe, foreign bridge origin and panel-only escalation', async () => {
  const { worker, bridge } = await connectedHarness()
  await bridge.request('CONNECT', connection)
  const local = { id: extensionId, url: `${webOrigin}/`, frameId: 0, tab: { id: 41, url: `${webOrigin}/` } }
  const index = worker.network.calls.length
  const requests = [
    { message: { op: 'WORKSPACE' }, sender: { ...local, id: 'untrusted-extension' } },
    { message: { op: 'WORKSPACE' }, sender: { ...local, frameId: 1 } },
    { message: { op: 'WORKSPACE' }, sender: { ...local, url: 'file:///synthetic.html', tab: { id: 41, url: 'file:///synthetic.html' } } },
    { message: { op: 'CONNECT', payload: connection }, sender: { ...local, url: 'https://attacker.example' } },
    { message: { op: 'PANEL_STATE' }, sender: local },
    { message: { op: 'AUTO_CONNECT' }, sender: local },
    { message: { op: 'AUTO_RECOGNITION', payload: { enabled: true } }, sender: local },
    { message: { op: 'RETRY_QUEUE' }, sender: local },
    { message: { op: 'CONNECT', payload: { ...connection, serverUrl: 'https://attacker.example' } }, sender: local },
  ]
  for (const { message, sender } of requests) {
    const result = await worker.send(message, sender)
    assert.equal(result?.ok, false, `${message.op} must be rejected`)
    assert.ok(result.error)
  }
  assert.equal(worker.network.calls.length, index, 'rejected ingress must not forward credentials or trigger server work')
  assert.equal(worker.registeredScripts.length, 0)
  assert.deepEqual((await (await worker.transport()).loadWorkspace()).resumes, workspace().resumes)
})

test('worker rejects cross-tab session use and mismatched page identity before server requests', async () => {
  const harness = await queueHarness()
  const other: RuntimeTransport = await harness.worker.transport(42)
  const index = harness.worker.network.calls.length
  await assert.rejects(other.analyze(harness.sessionId, snapshot()))
  await assert.rejects(other.learning(harness.sessionId, harness.learning, true, harness.input))
  await assert.rejects(harness.transport.createSession({ ...harness.input, pageUrl: `${webOrigin}/another-page` }))
  await assert.rejects(harness.transport.createSession({ ...harness.input, hostname: 'attacker.example' }))
  assert.equal(harness.worker.network.calls.length, index)
})

test('real observer to ExtensionTransport to worker stages passively, then sends only a scrubbed final snapshot', async () => {
  const harness = await queueHarness()
  const dom = bridgeWindow(harness.worker.clock, `${webOrigin}/fixture`)
  let latest = snapshot()
  const { exports } = await runBundle('extension/src/learning.ts', harness.worker.clock.globals())
  const observer = new exports.LearningObserver({ root: dom.document, capture: () => structuredClone(latest) }, harness.input.resumeId, (data: LearningSnapshot) => harness.transport.learning(harness.sessionId, data, false, harness.input), (data: LearningSnapshot) => harness.transport.learning(harness.sessionId, data, true, harness.input))
  const index = harness.worker.network.calls.length
  observer.start()
  await settle(16)
  latest = snapshot('synthetic-end-to-end-edit')
  await harness.worker.clock.advance(10000)
  assert.equal(harness.worker.network.calls.length, index, 'five-second local observation and staging never run online inference')
  assert.match(JSON.stringify(harness.worker.storage.snapshot()), /synthetic-end-to-end-edit/)
  await observer.stop('stop')
  const calls = harness.worker.network.calls.slice(index)
  assert.equal(calls.length, 1)
  assert.equal(calls[0].url, `${serverOrigin}/v1/sessions/${harness.sessionId}/learning-snapshot`)
  assert.equal(calls[0].body.final.fields[0].currentValue, 'synthetic-end-to-end-edit')
  assert.equal(calls[0].body.final.fields[1].currentValue, '')
  assert.equal(calls[0].body.final.page.url, `${webOrigin}/fixture`)
  assert.ok(!('domPath' in calls[0].body.final.fields[0]))
  assert.deepEqual((await harness.transport.loadWorkspace()).resumes, workspace().resumes)
})

test('real LearningObserver stages a scrubbed baseline; five-second observation does not finish or infer', async () => {
  const harness = await learningHarness()
  harness.observer.start()
  await settle()
  assert.equal(harness.stages.length, 1, 'baseline must be durable before a tab can close')
  harness.setValue('synthetic-edit')
  await harness.clock.advance(5000)
  assert.equal(harness.stages.length, 1, 'staging is throttled to ten seconds')
  await harness.clock.advance(5000)
  assert.equal(harness.stages.length, 2)
  assert.equal(harness.finishes.length, 0, 'passive observation must not send finalization')
  assert.equal(harness.stages[1].baseline.fields[0].currentValue, 'synthetic-baseline')
  assert.equal(harness.stages[1].final.fields[0].currentValue, 'synthetic-edit')
  assert.equal(harness.stages[1].final.fields[1].currentValue, '')
  assert.ok(!('domPath' in harness.stages[1].final.fields[0]))
  assert.equal(harness.stages[1].final.page.url, `${webOrigin}/fixture`)
  await harness.observer.stop()
})

for (const [event, reason] of [['pagehide', 'pagehide'], ['popstate', 'navigation'], ['hashchange', 'navigation']] as const) {
  test(`real LearningObserver finalizes once on ${event} and detaches all timers/listeners`, async () => {
    const harness = await learningHarness()
    harness.observer.start()
    await settle()
    harness.setValue('synthetic-last-edit')
    await harness.dom.emit(event)
    await harness.dom.emit(event)
    await harness.observer.stop()
    await harness.clock.advance(20000)
    assert.equal(harness.finishes.length, 1)
    assert.equal(harness.finishes[0].reason, reason)
    assert.equal(harness.finishes[0].final.fields[0].currentValue, 'synthetic-last-edit')
    assert.equal(harness.stages.length, 1)
    for (const name of ['pagehide', 'popstate', 'hashchange']) assert.equal(harness.dom.listeners.get(name)?.size, 0)
  })
}

test('real LearningObserver catches SPA URL changes at the next passive tick', async () => {
  const harness = await learningHarness()
  harness.observer.start()
  await settle()
  harness.setValue('synthetic-route-edit')
  harness.dom.location.pathname = '/another-route'
  await harness.clock.advance(5000)
  assert.equal(harness.finishes.length, 1)
  assert.equal(harness.finishes[0].reason, 'navigation')
  assert.equal(harness.finishes[0].final.fields[0].currentValue, 'synthetic-route-edit')
})
