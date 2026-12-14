/** 文件作用：跨端集成测试，在内存中运行真实模块和模拟浏览器接口。 */
import test from 'node:test'
import assert from 'node:assert/strict'
import type { FillPlan, PageModel, PageSnapshot, Resume, Workspace } from '@recruitment/contracts'
import { pageModelSchema } from '@recruitment/contracts'
import { emptyProfile } from '@recruitment/profile'
import type { RuntimeTransport, SessionInput } from '../extension/src/client'
import { ChromeHarness, Clock, bridgeWindow, contentHarness, extensionId, readManifest, runBundle, serverOrigin, settle, webOrigin } from './support/mv3'

const connection = { serverUrl: serverOrigin, workspaceId: 'synthetic-workspace', token: 'synthetic-workspace-token' }


function workspace(revision = 1): Workspace {
  const profile = emptyProfile()
  profile.basic.fullName = `Synthetic confirmed ${revision}`
  const resume: Resume = { id: 'synthetic-resume', name: 'Synthetic resume', profile, revision, updatedAt: '2026-10-11T00:00:00.000Z' }
  return { resumes: [resume], activeResumeId: resume.id, sessions: [], diagnostics: [] }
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
    if (call.url.endsWith('/client-plan')) return { status: 'values_ready', runtimeVersion: '0.1.26', platform: 'dayee', parser: 'dayee-antd-v1' }
    if (call.url.endsWith('/client-event')) return { sessionId, status: call.body.event === 'filled' ? 'closed' : 'client_filling' }
    throw new Error(`unexpected_mock_request:${call.url}`)
  }
  const transport: RuntimeTransport = await worker.transport()
  assert.equal(await transport.createSession(input), sessionId)
  const model = await transport.analyze(sessionId, snapshot())
  await transport.plan(sessionId, model, input.company, input.position)
  await transport.clientPlan(sessionId, { runtimeVersion: '0.1.26', platform: 'dayee', parser: 'dayee-antd-v1', actions: fillPlan().actions.map(action => ({ actionId: action.actionId, fieldId: action.fieldId, type: action.type })), manualFieldIds: ['captcha'] })
  await transport.event(sessionId, { event: 'started' })
  await transport.event(sessionId, { event: 'filled', results: [], summary: { filled: 0, failed: 0, manual: 0, skipped: 0 } })
  return { worker, bridge, transport, input, sessionId, sessionToken }
}


function snapshot(value = 'synthetic-baseline'): PageSnapshot {
  return {
    snapshotVersion: 1, capturedAt: '2026-10-11T00:00:00.000Z', page: { url: `${webOrigin}/fixture?secret=synthetic#fragment`, title: 'Synthetic application', hostname: '127.0.0.1' },
    sections: [{ sectionId: 'basic', label: 'Basic', canonicalGroup: 'basic' }], repeatableGroups: [], iframes: [],
    fields: [
      { fieldId: 'name', sectionId: 'basic', recordIndex: 0, label: 'Full name', controlType: 'text', placeholder: '', name: 'fullName', ariaLabel: '', required: false, currentValue: value, occupied: true, options: [], editable: true, framePath: [], sensitive: false, domPath: '#local-only' },
      { fieldId: 'captcha', sectionId: 'basic', recordIndex: 0, label: 'Captcha', controlType: 'captcha', placeholder: '', name: 'captcha', ariaLabel: '', required: false, currentValue: 'synthetic-protected', occupied: true, options: [], editable: false, framePath: [], sensitive: true },
    ],
  }
}


function pageModel(): PageModel {
  const page = snapshot()
  return pageModelSchema.parse({ status: 'page_analyzed', pageType: 'application_form', sections: page.sections, repeatableGroups: [], needsPopupDecision: false, fields: page.fields.map(field => ({ fieldId: field.fieldId, canonicalPath: field.editable ? 'basic.fullName' : null, recordIndex: 0, confidence: 1, controlType: field.controlType, required: false, optionSource: 'none' })) })
}


function fillPlan(): FillPlan {
  return { status: 'values_ready', modelMode: 'mock', actions: [{ actionId: 'synthetic-name-action', fieldId: 'name', type: 'set_text', value: 'Synthetic confirmed 1', confidence: 1, source: { type: 'profile', path: 'basic.fullName' } }], manualFields: [{ fieldId: 'captcha', reason: 'user_only_control' }] }
}


test('manifest grants persistent site access while static injection stays limited to local Web', async () => {
  const manifest = await readManifest()
  assert.equal(manifest.manifest_version, 3)
  assert.equal(manifest.background.type, 'module')
  assert.ok(manifest.permissions.includes('storage'))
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

test('side panel start injects the active tab and starts filling without a redundant refresh', async () => {
  const worker = new ChromeHarness(await readManifest())
  worker.activeTab = { id: 41, url: 'https://jobs.example.test/application/42', windowId: 7 }
  const messages: string[] = []
  worker.tabMessageHandler = async (_tabId, message) => { messages.push(message.op); return { ok: true, version: worker.manifest.version } }
  await worker.start()
  assert.deepEqual(worker.sidePanelBehavior, { openPanelOnActionClick: true })
  const changed = await worker.send({ op: 'START_FILL', payload: { tabId: 42 } })
  assert.equal(changed.error, 'form_route_changed')
  assert.deepEqual(messages, [])
  const started = await worker.send({ op: 'START_FILL', payload: { tabId: 41 } })
  assert.equal(started.ok, true)
  assert.deepEqual(messages, ['PING_RUNTIME', 'START_FILL'])
  assert.equal(worker.tabMessages[0].tabId, 41)
  assert.equal(worker.tabMessages[1].tabId, 41)
  assert.equal(worker.tabMessages[0].message.source, 'recruitment-background')
  assert.equal(worker.tabMessages[1].message.source, 'recruitment-background')
  assert.equal(worker.registeredScripts.length, 0)
  const opened = await worker.send({ op: 'OPEN_WEB' })
  assert.equal(opened.ok, true)
})

test('side panel analysis injects the active tab and returns a read-only inspection first', async () => {
  const worker = new ChromeHarness(await readManifest())
  worker.activeTab = { id: 43, url: 'https://jobs.example.test/application/43', windowId: 7 }
  const messages: string[] = []
  worker.tabMessageHandler = async (_tabId, message) => {
    messages.push(message.op)
    if (message.op === 'INSPECT') {
      assert.equal(message.resume, null)
      return { inspection: { capturedAt: '2026-12-07', detection: { eligible: true, reason: 'generic_fallback', controls: 12, recognized: 5 }, fields: [], sections: [], parser: 'generic-native-v3' } }
    }
    return { ok: true, version: worker.manifest.version }
  }
  await worker.start()
  const inspected = await worker.send({ op: 'INSPECT_PAGE' })
  assert.equal(inspected.ok, true)
  assert.equal(inspected.data.tabId, 43)
  assert.equal(inspected.data.detection.eligible, true)
  assert.deepEqual(messages, ['PING_RUNTIME', 'INSPECT'])
})

test('side panel analysis uses confirmed cache while a workspace refresh is pending', async () => {
  const { worker, bridge } = await connectedHarness()
  await bridge.request('CONNECT', connection)
  worker.activeTab = { id: 41, url: 'https://jobs.example.test/application' }
  let completeRefresh!: (value: ReturnType<typeof extensionContext>) => void
  worker.network.handler = () => new Promise(resolve => { completeRefresh = resolve })
  worker.tabMessageHandler = async (_tabId, message) => {
    if (message.op !== 'INSPECT') return { ok: true, version: worker.manifest.version }
    assert.equal(message.resume.revision, 1)
    assert.equal(message.resume.profile.basic.fullName, 'Synthetic confirmed 1')
    assert.ok(!JSON.stringify(message).includes(connection.token))
    return { inspection: { fields: [], parser: 'generic-native-v3' } }
  }
  const refresh = (await worker.transport()).loadWorkspace()
  await settle()
  try {
    const result = await worker.send({ op: 'INSPECT_PAGE' })
    assert.equal(result.ok, true)
    assert.ok(!JSON.stringify(result).includes('Synthetic confirmed 1'))
  } finally {
    completeRefresh(extensionContext(2))
    await refresh
  }
})

test('side panel fill does not depend on tab URL being visible to background', async () => {
  const worker = new ChromeHarness(await readManifest())
  worker.activeTab = { id: 42, windowId: 7, active: true }
  const messages: string[] = []
  worker.tabMessageHandler = async (_tabId, message) => { messages.push(message.op); return { ok: true, version: worker.manifest.version } }
  await worker.start()
  const started = await worker.send({ op: 'START_FILL' })
  assert.equal(started.ok, true)
  assert.deepEqual(messages, ['PING_RUNTIME', 'START_FILL'])
})

test('activation injects once, waits for the matching runtime version and then reuses it', async () => {
  const worker = new ChromeHarness(await readManifest())
  worker.activeTab = { id: 41, url: 'https://jobs.example.test/apply' }
  let injections = 0
  worker.api.scripting.executeScript = async (details: { files?: string[] }) => { if (details.files) injections++; return [] }
  worker.tabMessageHandler = async (_tabId, message) => message.op === 'PING_RUNTIME' ? injections ? { ok: true, version: worker.manifest.version } : undefined : { ok: true }
  await worker.start()
  assert.equal((await worker.send({ op: 'START_FILL' })).ok, true)
  assert.equal((await worker.send({ op: 'START_FILL' })).ok, true)
  assert.equal(injections, 1)
  assert.deepEqual(worker.tabMessages.map(item => item.message.op), ['PING_RUNTIME', 'PING_RUNTIME', 'START_FILL', 'PING_RUNTIME', 'START_FILL'])
})

test('activation detaches a stale page runtime before injecting the current content script', async () => {
  const worker = new ChromeHarness(await readManifest())
  worker.activeTab = { id: 44, url: 'https://jobs.example.test/apply' }
  let reset = false
  let files = 0
  worker.api.scripting.executeScript = async (details: { files?: string[] }) => {
    if (details.files) files++
    else reset = true
    return []
  }
  worker.tabMessageHandler = async (_tabId, message) => {
    if (message.op === 'PING_RUNTIME') return reset ? { ok: true, version: worker.manifest.version } : { ok: true, version: '0.1.57' }
    return { ok: true }
  }
  await worker.start()
  assert.equal((await worker.send({ op: 'START_FILL' })).ok, true)
  assert.equal(reset, true)
  assert.equal(files, 1)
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

test('startup removes the persistent legacy loader and auto recognition stays disabled', async () => {
  const worker = new ChromeHarness(await readManifest())
  worker.registeredScripts.push({ id: 'recruitment-authorized', matches: ['https://*/*'] })
  await worker.start()
  assert.equal(worker.registeredScripts.length, 0)
  const enabled = await worker.send({ op: 'AUTO_RECOGNITION', payload: { enabled: true } })
  assert.equal(enabled.ok, true)
  assert.equal(enabled.data.enabled, false)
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
  assert.deepEqual(nested, ['PING_RUNTIME', 'START_FILL'])
  assert.equal((await worker.send({ op: 'ACTIVATE_TAB' })).ok, true)
  assert.equal(nested.length, 4)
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
test('panel log cleanup removes audit logs only, preserving confirmed cache', async () => {
  const { worker, bridge } = await connectedHarness()
  await bridge.request('CONNECT', connection)
  const log = { at: '2026-10-11T00:00:00.000Z', sessionId: 'synthetic-session', hostname: 'example.com', status: 'closed', extensionVersion: '0.1.26', runtimeVersion: '0.1.26', platform: 'dayee', parser: 'dayee-antd-v1', summary: { filled: 1, failed: 0, manual: 0, skipped: 0 }, results: [{ actionId: 'synthetic', fieldId: 'name', status: 'filled', verified: true, label: '姓名' }] }
  assert.equal((await worker.send({ op: 'LOG', payload: log })).ok, true)
  const stored = (await worker.send({ op: 'PANEL_STATE' })).data.logs[0]
  assert.equal(stored.extensionVersion, '0.1.26')
  assert.equal(stored.runtimeVersion, '0.1.26')
  assert.equal(stored.parser, 'dayee-antd-v1')
  assert.equal((await worker.send({ op: 'CLEAR_LOGS' })).ok, true)
  const state = (await worker.send({ op: 'PANEL_STATE' })).data
  assert.equal(state.logs.length, 0)
  assert.deepEqual(state.resumes, workspace().resumes)
})

test('client plan bridge forwards action metadata without answer values', async () => {
  const harness = await queueHarness()
  const call = harness.worker.network.calls.find(item => item.url.endsWith('/client-plan'))
  assert.ok(call)
  assert.equal(call.method, 'POST')
  assert.equal(call.body.runtimeVersion, '0.1.26')
  assert.equal(call.body.platform, 'dayee')
  assert.equal(call.body.parser, 'dayee-antd-v1')
  assert.deepEqual(call.body.actions, [{ actionId: 'synthetic-name-action', fieldId: 'name', type: 'set_text' }])
  assert.deepEqual(call.body.manualFieldIds, ['captcha'])
  assert.equal('value' in call.body.actions[0], false)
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
  await assert.rejects(harness.transport.createSession({ ...harness.input, pageUrl: `${webOrigin}/another-page` }))
  await assert.rejects(harness.transport.createSession({ ...harness.input, hostname: 'attacker.example' }))
  assert.equal(harness.worker.network.calls.length, index)
})
