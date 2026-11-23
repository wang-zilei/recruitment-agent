/** 文件作用：浏览器插件模块，负责招聘页面识别、结构采集、本地填写和学习队列。 */
import { z } from 'zod'
import { diagnosticLogSchema, fieldResultSchema, fillPlanSchema, learningSnapshotSchema, optionSchema, pageModelSchema, pageSnapshotSchema, summarySchema, type LearningSnapshot, type PageModel } from '@recruitment/contracts'
import { ClientError, readExtensionContext, requestJson, validateConnection, VERSION, type ClientEvent, type Connection, type RuntimeLog, type SessionInput, type WorkspaceCache } from './client'
import { scrubSnapshot, safePageUrl } from './safety'

export const STORAGE_KEY = 'recruitment.extension.v1'
export const WEB_ORIGINS = new Set(['http://127.0.0.1:5186', 'http://localhost:5186'])
export const WEB_TAB_PATTERNS = ['http://127.0.0.1:5186/*', 'http://localhost:5186/*']
export const LEGACY_CONTENT_FILES = ['legacy/profile.js', 'legacy/mapping.js', 'legacy/antd.js', 'legacy/form-executor.js', 'legacy/jd-adapter.js', 'legacy/site-adapters.js', 'legacy/audited-adapters.js', 'legacy/companies/bytedance.js', 'legacy/companies/alibaba.js', 'legacy/companies/pdd.js', 'legacy/companies/tencent.js', 'legacy/companies/meituan.js', 'legacy/companies/baidu.js', 'legacy/companies/antgroup.js', 'legacy/companies/xiaohongshu.js', 'legacy/form-engine.js', 'content.js']
type SavedTask = { sessionId: string; sessionToken: string; tabId: number; pageUrl: string; workspaceId: string; status: string; event?: ClientEvent }
type QueueEntry = { id: string; tabId: number; workspaceId: string; sessionId: string | null; sessionToken?: string; snapshot: LearningSnapshot; ended: boolean; input?: SessionInput; event?: ClientEvent; reason?: string; lastAttempt?: number; phase?: 'created' | 'page_analyzed' | 'values_ready' | 'client_filling' | 'learning'; model?: PageModel }
type SavedState = { installId: string; connection?: Connection; cache: WorkspaceCache; tasks: Record<string, SavedTask>; queue: QueueEntry[]; logs: RuntimeLog[]; drafts: Record<string, string>; lastDrain: number }
export type BackgroundMessage = { source?: string; op: string; payload?: unknown }
export type BackgroundResponse = { ok: true; data: unknown } | { ok: false; error: string; status?: number }

const sessionInputSchema = z.object({ installId: z.string().max(200), extensionVersion: z.string().max(100), hostname: z.string().max(300), pageUrl: z.string().max(2000), company: z.string().max(300), position: z.string().max(300), resumeId: z.string().max(200) }).strict()
const connectionSchema = z.object({ serverUrl: z.string().max(300), token: z.string().min(1).max(200), workspaceId: z.string().min(1).max(200) }).strict()
const webCredentialsSchema = z.object({ workspaceId: z.string().min(1).max(200), token: z.string().min(1).max(200) }).strict()
const eventSchema = z.object({ event: z.enum(['started', 'filled', 'timeout', 'closed']), summary: summarySchema.optional(), results: z.array(fieldResultSchema).max(2000).optional() }).strict()
const logSchema = z.object({ at: z.string(), sessionId: z.string().nullable(), hostname: z.string().max(300), status: z.string().max(100), summary: summarySchema, results: z.array(fieldResultSchema).max(2000), diagnostics: z.array(diagnosticLogSchema).max(500).optional() }).strict()
const idSchema = z.string().min(1).max(200)
const panelOnly = new Set(['PANEL_STATE', 'AUTO_CONNECT', 'ACTIVATE_TAB', 'START_FILL', 'AUTHORIZE_ALL', 'OPEN_WEB', 'READ_PAGE', 'DRAFT', 'RETRY_QUEUE', 'CLEAR_LOGS'])


export function createBackground(api: typeof chrome) {
  let serial: Promise<unknown> = Promise.resolve()
  const exclusive = <T>(operation: () => Promise<T>): Promise<T> => {
    const next = serial.catch(() => {}).then(operation)
    serial = next.catch(() => {})
    return next
  }
  const fresh = (): SavedState => {
    const installId = crypto.randomUUID()
    return { installId, cache: { resumes: [], activeResumeId: null, installId, connected: false, offline: false }, tasks: {}, queue: [], logs: [], drafts: {}, lastDrain: 0 }
  }
  async function read(): Promise<SavedState> {
    const stored = (await api.storage.local.get(STORAGE_KEY))[STORAGE_KEY] as SavedState | undefined
    return stored || fresh()
  }
  async function write(state: SavedState): Promise<void> { await api.storage.local.set({ [STORAGE_KEY]: state }) }
  function origin(url: string | undefined): string { try { return new URL(url || '').origin } catch { return '' } }
  function trustedPanel(sender: chrome.runtime.MessageSender): boolean { return sender.id === api.runtime.id && !!sender.url?.startsWith(`chrome-extension://${api.runtime.id}/`) && !sender.tab }
  function validTab(sender: chrome.runtime.MessageSender): number {
    if (sender.id !== api.runtime.id || sender.tab?.id === undefined || (sender.frameId !== undefined && sender.frameId !== 0) || !/^https?:$/.test(new URL(sender.url || sender.tab.url || 'about:blank').protocol)) throw new ClientError('sender_forbidden', 403)
    return sender.tab.id
  }
  function connected(state: SavedState): Connection {
    if (!state.connection) throw new ClientError('not_connected', 401)
    return state.connection
  }
  function scoped(state: SavedState, sessionId: string, tabId: number) {
    const task = state.tasks[sessionId]
    if (!task || task.tabId !== tabId || task.workspaceId !== state.connection?.workspaceId) throw new ClientError('session_scope_forbidden', 403)
    return { serverUrl: connected(state).serverUrl, token: task.sessionToken }
  }
  function publicCache(state: SavedState): WorkspaceCache { return { ...state.cache, installId: state.installId, connected: !!state.connection && state.cache.connected, offline: !state.cache.connected && state.cache.resumes.length > 0 } }
  function bridgeStatus(state: SavedState) { return { ...publicCache(state), workspaceId: state.connection?.workspaceId ?? null, version: VERSION } }
  async function sync(state: SavedState): Promise<WorkspaceCache> {
    try {
      const workspace = await readExtensionContext(connected(state))
      state.cache = { resumes: workspace.resumes, activeResumeId: workspace.activeResumeId, installId: state.installId, connected: true, offline: false }
    } catch (error) {
      state.cache = { ...state.cache, connected: false, offline: !!state.cache.resumes.length, reason: error instanceof ClientError && error.status === 401 ? 'reconnect_required' : 'network_unavailable' }
      throw error
    } finally { await write(state) }
    return publicCache(state)
  }
  async function findWebTab(): Promise<number> {
    const tabs = await api.tabs.query({ url: WEB_TAB_PATTERNS })
    const existing = tabs.find(tab => tab.active) || tabs[0]
    if (existing?.id !== undefined) return existing.id
    const created = await api.tabs.create({ url: 'http://127.0.0.1:5186/#connection', active: false })
    if (created.id === undefined) throw new ClientError('tab_unavailable')
    return created.id
  }
  async function activeBrowserTab(): Promise<number> {
    for (const query of [
      { active: true, lastFocusedWindow: true },
      { active: true, currentWindow: true },
    ]) {
      const tabs = await api.tabs.query(query)
      if (tabs[0]?.id !== undefined) return tabs[0].id
    }
    throw new ClientError('tab_unavailable')
  }
  async function readWebCredentials(tabId: number): Promise<z.infer<typeof webCredentialsSchema>> {
    for (let attempt = 0; attempt < 24; attempt++) {
      try {
        const results = await api.scripting.executeScript({
          target: { tabId },
          func: () => localStorage.getItem('recruitment.web.v1.anonymous'),
        })
        const raw = results[0]?.result
        if (typeof raw === 'string') {
          const parsed = webCredentialsSchema.safeParse(JSON.parse(raw))
          if (parsed.success) return parsed.data
        }
      } catch { /* The Web app may still be loading its anonymous workspace. */ }
      await new Promise(resolve => setTimeout(resolve, 250))
    }
    throw new ClientError('web_workspace_unavailable')
  }
  async function activate(tabId: number) {
    let current: { ok?: boolean; version?: string } | undefined
    try { current = await api.tabs.sendMessage(tabId, { source: 'recruitment-background', op: 'PING_RUNTIME' }) } catch { /* No content script in this document yet. */ }
    if (!current?.ok || current.version !== VERSION) {
      try { await api.scripting.executeScript({ target: { tabId }, files: LEGACY_CONTENT_FILES }) }
      catch (error) { throw new ClientError(error instanceof Error && /permission|access|scripted/i.test(error.message) ? 'page_access_required' : 'page_activation_failed') }
      for (let attempt = 0; attempt < 20; attempt++) {
        try {
          const ready = await api.tabs.sendMessage(tabId, { source: 'recruitment-background', op: 'PING_RUNTIME' })
          if (ready?.ok && ready.version === VERSION) break
        } catch { /* An older content runtime is still finishing its scoped task. */ }
        if (attempt === 19) throw new ClientError('page_runtime_outdated')
        await new Promise(resolve => setTimeout(resolve, 100))
      }
    }
    await api.tabs.sendMessage(tabId, { source: 'recruitment-background', op: 'REFRESH' })
  }


  async function handleMessage(message: BackgroundMessage, sender: chrome.runtime.MessageSender): Promise<BackgroundResponse> {
    // Content refresh/fill requests call this worker again; never hold the storage queue while waiting for them.
    if (message?.op === 'ACTIVATE_TAB' || message?.op === 'START_FILL' || message?.op === 'PAGE_STATUS') {
      try {
        if (!trustedPanel(sender)) throw new ClientError('panel_only', 403)
        const tabId = message.op === 'PAGE_STATUS' ? z.object({ tabId: z.number().int().nonnegative() }).strict().parse(message.payload).tabId : await activeBrowserTab()
        if (message.op === 'PAGE_STATUS') {
          const response = await api.tabs.sendMessage(tabId, { source: 'recruitment-background', op: 'RUNTIME_STATUS' })
          return { ok: true, data: response?.state || null }
        }
        await activate(tabId)
        if (message.op === 'ACTIVATE_TAB') return { ok: true, data: { activated: true } }
        const response = await api.tabs.sendMessage(tabId, { source: 'recruitment-background', op: 'START_FILL' })
        if (!response?.ok) throw new ClientError(response?.error || 'runtime_failed')
        return { ok: true, data: { started: true, tabId } }
      } catch (error) {
        return { ok: false, error: error instanceof ClientError ? error.code : 'page_activation_failed', ...(error instanceof ClientError ? { status: error.status } : {}) }
      }
    }
    return exclusive(async () => {
      let state = await read()
      try {
        if (!message || typeof message.op !== 'string' || sender.id !== api.runtime.id) throw new ClientError('sender_forbidden', 403)
        const panel = trustedPanel(sender)
        const tabId = panel ? -1 : validTab(sender)
        if (panelOnly.has(message.op) && !panel) throw new ClientError('panel_only', 403)
        let data: unknown
        switch (message.op) {
          case 'CONNECT': {
            if (panel || !WEB_ORIGINS.has(origin(sender.url))) throw new ClientError('bridge_origin_forbidden', 403)
            const input = validateConnection(connectionSchema.parse(message.payload))

            const workspace = await readExtensionContext(input)
            if (state.connection?.workspaceId !== input.workspaceId) {
              state.cache = { resumes: [], activeResumeId: null, installId: state.installId, connected: false, offline: false }
              state.drafts = {}
            }
            state.connection = input
            state.cache = { resumes: workspace.resumes, activeResumeId: workspace.activeResumeId, installId: state.installId, connected: true, offline: false }
            data = bridgeStatus(state)
            break
          }
          case 'AUTO_CONNECT': {
            const tabId = await findWebTab()
            const credentials = await readWebCredentials(tabId)
            const input = validateConnection({ serverUrl: 'http://127.0.0.1:4318', ...credentials })
            const workspace = await readExtensionContext(input)
            if (state.connection?.workspaceId !== input.workspaceId) {
              state.cache = { resumes: [], activeResumeId: null, installId: state.installId, connected: false, offline: false }
              state.drafts = {}
            }
            state.connection = input
            state.cache = { resumes: workspace.resumes, activeResumeId: workspace.activeResumeId, installId: state.installId, connected: true, offline: false }
            data = bridgeStatus(state)
            break
          }
          case 'SYNC':
            if (!panel && !WEB_ORIGINS.has(origin(sender.url))) throw new ClientError('bridge_origin_forbidden', 403)
            if (!panel) {
              const input = validateConnection(connectionSchema.parse(message.payload))
              const current = connected(state)
              if (input.workspaceId !== current.workspaceId || input.token !== current.token || input.serverUrl !== current.serverUrl) throw new ClientError('workspace_scope_mismatch', 403)
            }
            await sync(state); data = bridgeStatus(state); break
          case 'PING':
            if (!panel && !WEB_ORIGINS.has(origin(sender.url))) throw new ClientError('bridge_origin_forbidden', 403)
            data = bridgeStatus(state); break
          case 'WORKSPACE':
            if (state.connection) {
              try { await sync(state) } catch { /* Confirmed cache remains the usable offline source. */ }
            }
            data = publicCache(state); break
          case 'SELECT_RESUME': {
            const { id } = z.object({ id: idSchema }).strict().parse(message.payload)
            if (!state.cache.resumes.some(resume => resume.id === id)) throw new ClientError('resume_not_cached', 404)
            state.cache.activeResumeId = id
            if (state.connection) try { await requestJson(state.connection, '/v1/workspace', { activeResumeId: id }, 'PATCH') } catch { state.cache.offline = true; state.cache.connected = false }
            data = { activeResumeId: id }; break
          }
          case 'CREATE_SESSION': {
            const input = sessionInputSchema.parse(message.payload)
            if (input.hostname !== new URL(sender.tab!.url || sender.url!).hostname || safePageUrl(input.pageUrl) !== safePageUrl(sender.tab!.url || sender.url!)) throw new ClientError('page_scope_forbidden', 403)
            if (!state.cache.resumes.some(resume => resume.id === input.resumeId)) throw new ClientError('resume_not_cached', 404)
            const created = await requestJson<{ sessionId: string; sessionToken: string }>(connected(state), '/v1/sessions', { ...input, installId: state.installId, extensionVersion: VERSION, pageUrl: safePageUrl(input.pageUrl) })
            if (!created.sessionId || !created.sessionToken) throw new ClientError('invalid_session_response')
            state.tasks[created.sessionId] = { ...created, tabId, pageUrl: safePageUrl(input.pageUrl), workspaceId: state.connection!.workspaceId, status: 'created' }
            data = created.sessionId; break
          }
          case 'ANALYZE': {
            const input = z.object({ sessionId: idSchema, snapshot: pageSnapshotSchema }).strict().parse(message.payload)
            const task = state.tasks[input.sessionId]
            if (!task || safePageUrl(input.snapshot.page.url) !== task.pageUrl || safePageUrl(sender.tab!.url || sender.url!) !== task.pageUrl) throw new ClientError('page_scope_forbidden', 403)
            data = pageModelSchema.parse(await requestJson(scoped(state, input.sessionId, tabId), `/v1/sessions/${encodeURIComponent(input.sessionId)}/analyze-page`, scrubSnapshot(input.snapshot)))
            task.status = 'page_analyzed'; break
          }
          case 'PLAN': {
            const input = z.object({ sessionId: idSchema, pageModel: pageModelSchema, company: z.string().max(300), position: z.string().max(300) }).strict().parse(message.payload)
            const { sessionId, ...body } = input
            data = fillPlanSchema.parse(await requestJson(scoped(state, sessionId, tabId), `/v1/sessions/${encodeURIComponent(sessionId)}/build-plan`, body))
            state.tasks[sessionId].status = 'values_ready'; break
          }
          case 'CLIENT_EVENT': {
            const { sessionId, input } = z.object({ sessionId: idSchema, input: eventSchema }).strict().parse(message.payload)
            const scope = scoped(state, sessionId, tabId)
            if (input.event === 'filled') state.tasks[sessionId].event = input
            await write(state)
            await requestJson(scope, `/v1/sessions/${encodeURIComponent(sessionId)}/client-event`, input)
            state.tasks[sessionId].status = input.event === 'filled' ? 'learning' : input.event === 'started' ? 'client_filling' : input.event === 'timeout' ? 'client_timeout' : 'closed'
            delete state.tasks[sessionId].event
            data = { status: state.tasks[sessionId].status }; break
          }
          case 'POPUP': {
            const input = z.object({ sessionId: idSchema, fieldId: idSchema, value: z.union([z.string().max(12000), z.array(z.string().max(300)).max(3)]), options: z.array(optionSchema).max(500) }).strict().parse(message.payload)
            const { sessionId, ...body } = input
            const result = await requestJson<{ optionId: string | null; path?: string[] }>(scoped(state, sessionId, tabId), `/v1/sessions/${encodeURIComponent(sessionId)}/popup-decision`, body)

            data = { optionId: input.options.some(option => option.id === result.optionId) ? result.optionId : null, ...(result.path?.every(part => typeof part === 'string') ? { path: result.path.slice(0, 3) } : {}) }; break
          }
          case 'LEARNING': {
            const input = z.object({ sessionId: idSchema.nullable(), snapshot: learningSnapshotSchema, ended: z.boolean(), input: sessionInputSchema.optional() }).strict().parse(message.payload)
            const task = input.sessionId ? state.tasks[input.sessionId] : undefined
            if (input.sessionId) scoped(state, input.sessionId, tabId)
            const snapshot = { ...input.snapshot, baseline: scrubSnapshot(input.snapshot.baseline, true), final: scrubSnapshot(input.snapshot.final, true) }
            if (snapshot.baseline.page.url !== snapshot.final.page.url || snapshot.resumeId !== input.input?.resumeId && input.input) throw new ClientError('learning_scope_forbidden', 403)
            const workspaceId = task?.workspaceId || state.connection?.workspaceId
            if (!workspaceId) throw new ClientError('not_connected', 401)
            const id = input.sessionId || `offline:${tabId}:${snapshot.baseline.capturedAt}`
            const entry: QueueEntry = { id, tabId, workspaceId, sessionId: input.sessionId, sessionToken: task?.sessionToken, snapshot, ended: input.ended, input: input.input, event: task?.event }
            const previous = state.queue.findIndex(item => item.id === id)
            if (previous < 0) state.queue.push(entry)
            else {
              const wasEnded = state.queue[previous].ended
              const exitReason = state.queue[previous].snapshot.reason
              state.queue[previous] = { ...state.queue[previous], ...entry, ended: wasEnded || entry.ended }
              if (wasEnded && !entry.ended) state.queue[previous].snapshot.reason = exitReason
            }
            await write(state)
            if (input.ended) await drain(state)
            const remaining = state.queue.find(item => item.id === id)
            data = { pending: !!remaining, ...(remaining?.reason ? { reason: remaining.reason } : {}) }; break
          }
          case 'LOG': {
            const log = logSchema.parse(message.payload)

            state.logs.push({ at: log.at, sessionId: log.sessionId, hostname: log.hostname, status: log.status, summary: log.summary, results: log.results.map(result => ({ actionId: result.actionId, fieldId: result.fieldId, status: result.status, verified: result.verified, label: result.label, reason: result.reason })), diagnostics: log.diagnostics })
            if (state.connection) for (const diagnostic of log.diagnostics || []) await requestJson(state.connection, '/v1/diagnostics', diagnostic).catch(() => {})
            state.logs = state.logs.slice(-200); data = { stored: true }; break
          }
          case 'PANEL_STATE': data = { ...publicCache(state), version: VERSION, logs: state.logs, drafts: state.drafts, queue: state.queue.map(({ id, ended, reason }) => ({ id, ended, reason })) }; break
          case 'CLEAR_LOGS': state.logs = []; data = { cleared: true }; break
          case 'DRAFT': {
            const { resumeId, text } = z.object({ resumeId: idSchema, text: z.string().max(50000) }).strict().parse(message.payload)
            if (!state.cache.resumes.some(resume => resume.id === resumeId)) throw new ClientError('resume_not_cached', 404)
            state.drafts[resumeId] = text; data = { stored: true }; break
          }
          case 'AUTHORIZE_ALL': {

            if (!await api.permissions.contains({ origins: ['https://*/*', 'http://*/*'] })) throw new ClientError('permission_required')
            await api.scripting.unregisterContentScripts({ ids: ['recruitment-authorized'] }).catch(() => {})
            await api.scripting.registerContentScripts([{ id: 'recruitment-authorized', matches: ['https://*/*', 'http://*/*'], excludeMatches: ['http://127.0.0.1:5186/*', 'http://localhost:5186/*'], js: LEGACY_CONTENT_FILES, runAt: 'document_idle', allFrames: false, persistAcrossSessions: true }])
            data = { registered: true }; break
          }
          case 'OPEN_WEB': {
            await api.tabs.create({ url: 'http://127.0.0.1:5186/#connection' })
            data = { opened: true }; break
          }
          case 'READ_PAGE': {
            const tabId = await activeBrowserTab()
            const response = await api.tabs.sendMessage(tabId, { source: 'recruitment-background', op: 'CAPTURE' })
            data = scrubSnapshot(pageSnapshotSchema.parse(response?.snapshot)); break
          }
          case 'RETRY_QUEUE': await drain(state); data = { pending: state.queue.filter(item => item.ended).length }; break
          default: throw new ClientError('unknown_operation', 400)
        }
        await write(state)
        return { ok: true, data }
      } catch (error) {
        if (error instanceof ClientError && error.status === 401) state.cache = { ...state.cache, connected: false, offline: !!state.cache.resumes.length, reason: 'reconnect_required' }
        await write(state)
        return { ok: false, error: error instanceof ClientError ? error.code : error instanceof z.ZodError ? 'invalid_payload' : 'operation_failed', ...(error instanceof ClientError ? { status: error.status } : {}) }
      }
    })
  }


  async function recover(state: SavedState, entry: QueueEntry): Promise<void> {
    const connection = connected(state)
    if (entry.workspaceId !== connection.workspaceId || !entry.input) throw new ClientError('reconnect_required', 401)
    const input = { ...entry.input, installId: state.installId, extensionVersion: VERSION }
    if (!entry.phase) {
      const created = await requestJson<{ sessionId: string; sessionToken: string }>(connection, '/v1/sessions', input)
      entry.sessionId = created.sessionId; entry.sessionToken = created.sessionToken; entry.phase = 'created'; delete entry.event
      await write(state)
    }
    const scope = { serverUrl: connection.serverUrl, token: entry.sessionToken! }
    const path = `/v1/sessions/${encodeURIComponent(entry.sessionId!)}`
    if (entry.phase === 'created') {
      entry.model = pageModelSchema.parse(await requestJson(scope, `${path}/analyze-page`, scrubSnapshot(entry.snapshot.baseline)))
      entry.phase = 'page_analyzed'; await write(state)
    }
    if (entry.phase === 'page_analyzed') {
      const plan = fillPlanSchema.parse(await requestJson(scope, `${path}/build-plan`, { pageModel: entry.model, company: input.company, position: input.position }))
      const results = plan.actions.map(action => ({ actionId: action.actionId, fieldId: action.fieldId, status: 'skipped' as const, verified: false, reason: 'offline_learning_replay' }))
      entry.event = { event: 'filled', results, summary: { filled: 0, failed: 0, manual: plan.manualFields.length, skipped: results.length } }
      entry.phase = 'values_ready'; await write(state)
    }
    if (entry.phase === 'values_ready') { await requestJson(scope, `${path}/client-event`, { event: 'started' }); entry.phase = 'client_filling'; await write(state) }
    if (entry.phase === 'client_filling') { await requestJson(scope, `${path}/client-event`, entry.event); entry.phase = 'learning'; delete entry.event; await write(state) }
  }
  async function drain(state: SavedState): Promise<void> {
    if (!state.queue.some(entry => entry.ended && entry.workspaceId === state.connection?.workspaceId)) return
    if (Date.now() - state.lastDrain < 10000) return
    state.lastDrain = Date.now()
    await write(state)
    for (const entry of [...state.queue].filter(item => item.ended)) {
      if (!state.connection || entry.workspaceId !== state.connection.workspaceId) { entry.reason = 'reconnect_required'; continue }
      try {
        if (!entry.sessionId || !entry.sessionToken || entry.phase) await recover(state, entry)
        const scope = { serverUrl: state.connection.serverUrl, token: entry.sessionToken! }
        const path = `/v1/sessions/${encodeURIComponent(entry.sessionId!)}`
        if (entry.event) await requestJson(scope, `${path}/client-event`, entry.event)
        await requestJson(scope, `${path}/learning-snapshot`, entry.snapshot)
        state.queue.splice(state.queue.indexOf(entry), 1)
        if (entry.sessionId) delete state.tasks[entry.sessionId]
      } catch (error) {
        entry.reason = error instanceof ClientError && error.status === 401 ? 'session_expired_reconnect_required' : 'queued_retry'
        if (error instanceof ClientError && error.code === 'session_expired') { entry.sessionId = null; delete entry.sessionToken; delete entry.phase; delete entry.model }
      }
      await write(state)
    }
    await write(state)
  }


  async function endTab(tabId: number, reason: LearningSnapshot['reason'], newUrl?: string): Promise<void> {
    return exclusive(async () => {
      const state = await read()
      for (const entry of state.queue.filter(item => item.tabId === tabId && !item.ended)) {
        if (newUrl && safePageUrl(newUrl) === entry.snapshot.baseline.page.url) continue
        entry.ended = true; entry.snapshot.reason = reason; entry.snapshot.capturedAt = new Date().toISOString()
      }
      await write(state)
      await drain(state)
    })
  }


  async function initialize(): Promise<void> {
    await api.storage.local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' })
    await api.sidePanel.setPanelBehavior({ openPanelOnActionClick: true })
    const state = await read()
    await write(state)
    await api.alarms.create('recruitment-learning-retry', { periodInMinutes: 0.5 })
  }
  function drainQueue() { return exclusive(async () => { const state = await read(); await drain(state) }) }
  return { handleMessage, initialize, endTab, drainQueue }
}


if (typeof chrome !== 'undefined' && chrome.runtime?.id) {
  const background = createBackground(chrome)
  const initialized = background.initialize()
  chrome.runtime.onMessage.addListener((message, sender, respond) => {
    void initialized.then(() => background.handleMessage(message, sender)).then(respond).catch(() => respond({ ok: false, error: 'storage_unavailable' }))
    return true
  })
  chrome.tabs.onRemoved.addListener(tabId => { void initialized.then(() => background.endTab(tabId, 'close')).catch(() => {}) })
  chrome.tabs.onUpdated.addListener((tabId, change) => { if (change.url) void initialized.then(() => background.endTab(tabId, 'navigation', change.url)).catch(() => {}) })
  chrome.alarms.onAlarm.addListener(alarm => { if (alarm.name === 'recruitment-learning-retry') void initialized.then(() => background.drainQueue()).catch(() => {}) })
}
