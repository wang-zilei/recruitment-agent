/** 文件作用：浏览器插件模块，负责招聘页面识别、结构采集、本地填写和学习队列。 */
import { diagnosticLogSchema, extensionContextSchema, fillPlanSchema, pageModelSchema, type DiagnosticLog, type ExtensionContext, type FieldResult, type FillPlan, type FillSummary, type LearningSnapshot, type PageModel, type PageOption, type PageSnapshot, type Resume } from '@recruitment/contracts'
import { scrubSnapshot } from './safety'

export const VERSION = '0.1.8'
export type Connection = { serverUrl: string; token: string; workspaceId: string }
export type WorkspaceCache = { resumes: Resume[]; activeResumeId: string | null; installId: string; connected: boolean; offline: boolean; reason?: string }
export type SessionInput = { installId: string; extensionVersion: string; hostname: string; pageUrl: string; company: string; position: string; resumeId: string }
export type ClientEvent = { event: 'started' | 'filled' | 'timeout' | 'closed'; summary?: FillSummary; results?: FieldResult[] }
export type LearningDelivery = { pending: boolean; reason?: string }
export interface RuntimeTransport {
  loadWorkspace(): Promise<WorkspaceCache>
  selectResume(id: string): Promise<void>
  createSession(input: SessionInput): Promise<string>
  analyze(sessionId: string, snapshot: PageSnapshot): Promise<PageModel>
  plan(sessionId: string, model: PageModel, company: string, position: string): Promise<FillPlan>
  event(sessionId: string, input: ClientEvent): Promise<void>
  popup(sessionId: string, fieldId: string, value: string | string[], options: PageOption[]): Promise<{ optionId: string | null; path?: string[] }>
  learning(sessionId: string | null, snapshot: LearningSnapshot, ended: boolean, input?: SessionInput): Promise<LearningDelivery>
  saveLog(log: RuntimeLog): Promise<void>
}
export type RuntimeLog = { at: string; sessionId: string | null; hostname: string; status: string; summary: FillSummary; results: FieldResult[]; diagnostics?: DiagnosticLog[] }


export function validateConnection(input: Connection): Connection {
  const url = new URL(input.serverUrl)
  if (!['http://127.0.0.1:4318', 'http://localhost:4318'].includes(url.origin) || url.username || url.password || url.search || url.hash || !input.token || input.token.length > 200 || !input.workspaceId || input.workspaceId.length > 200) throw new Error('invalid_connection')
  return { serverUrl: url.origin, token: input.token, workspaceId: input.workspaceId }
}


export class ClientError extends Error {
  constructor(readonly code: string, readonly status = 0) { super(code) }
}


export async function readExtensionContext(connection: Connection): Promise<ExtensionContext> {
  const context = extensionContextSchema.parse(await requestJson(connection, '/v1/extension-context'))
  if (context.workspaceId !== connection.workspaceId) throw new ClientError('workspace_scope_mismatch', 403)
  return context
}


export async function requestJson<T>(connection: Pick<Connection, 'serverUrl' | 'token'>, path: string, body?: unknown, method = body === undefined ? 'GET' : 'POST', keepalive = false): Promise<T> {
  const abort = new AbortController()
  const timeout = setTimeout(() => abort.abort(), 12000)
  try {
    const response = await fetch(`${connection.serverUrl}${path}`, { method, headers: { Authorization: `Bearer ${connection.token}`, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }), signal: abort.signal, keepalive })
    if (!response.ok) {
      let code = response.status === 401 ? 'unauthorized' : `http_${response.status}`
      try { const data = await response.json(); if (/^[a-z_]+$/.test(data?.error?.code)) code = data.error.code } catch { /* Non-JSON failures stay generic. */ }
      throw new ClientError(code, response.status)
    }
    return await response.json() as T
  } catch (error) { if (error instanceof ClientError) throw error; throw new ClientError('network_unavailable') }
  finally { clearTimeout(timeout) }
}


export class DemoStore {
  private static locks = new Map<string, Promise<unknown>>()
  private db?: Promise<IDBDatabase>
  private memory = new Map<string, unknown>()
  constructor(private readonly factory: IDBFactory | undefined, private readonly namespace: string) {}

  exclusive<T>(operation: () => Promise<T>): Promise<T> {
    const previous = DemoStore.locks.get(this.namespace) || Promise.resolve()
    const next = previous.catch(() => {}).then(operation)
    const settled = next.catch(() => {})
    DemoStore.locks.set(this.namespace, settled)
    void settled.finally(() => { if (DemoStore.locks.get(this.namespace) === settled) DemoStore.locks.delete(this.namespace) })
    return next
  }
  private open(): Promise<IDBDatabase> {
    if (!this.factory) return Promise.reject(new ClientError('storage_unavailable'))
    return this.db ||= new Promise((resolve, reject) => {
      const request = this.factory!.open('recruitment-demo-execution', 1)
      request.onupgradeneeded = () => request.result.createObjectStore('runtime')
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(new ClientError('storage_unavailable'))
    })
  }

  async get<T>(key: string): Promise<T | undefined> {
    if (!this.factory) return this.memory.get(key) as T | undefined
    const db = await this.open()
    return new Promise((resolve, reject) => {
      const request = db.transaction('runtime').objectStore('runtime').get(`${this.namespace}:${key}`)
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(new ClientError('storage_read_failed'))
    })
  }

  async set(key: string, value: unknown): Promise<void> {
    if (!this.factory) { this.memory.set(key, structuredClone(value)); return }
    const db = await this.open()
    return new Promise((resolve, reject) => {
      const transaction = db.transaction('runtime', 'readwrite')
      transaction.objectStore('runtime').put(value, `${this.namespace}:${key}`)
      transaction.oncomplete = () => resolve()
      transaction.onerror = () => reject(new ClientError('storage_write_failed'))
      transaction.onabort = () => reject(new ClientError('storage_write_failed'))
    })
  }
}

type DemoQueue = { id: string; sessionId: string | null; sessionToken?: string; snapshot: LearningSnapshot; ended: boolean; input?: SessionInput; event?: ClientEvent; reason?: string; ownerId?: string; phase?: 'created' | 'page_analyzed' | 'values_ready' | 'client_filling' | 'learning'; model?: PageModel }
const activeDemoTransports = new Set<string>()


export class DemoTransport implements RuntimeTransport {
  private readonly connection: Connection
  private readonly sessions = new Map<string, string>()
  private readonly pendingEvents = new Map<string, ClientEvent>()
  private drainPending?: Promise<void>
  private lastDrain = 0
  private readonly ownerId = crypto.randomUUID()
  constructor(connection: Connection, readonly store: DemoStore) { this.connection = validateConnection(connection); activeDemoTransports.add(this.ownerId) }

  release(): void { activeDemoTransports.delete(this.ownerId) }

  async loadWorkspace(): Promise<WorkspaceCache> {
    const installId = await this.store.get<string>('installId') || crypto.randomUUID()
    await this.store.set('installId', installId)
    await this.store.exclusive(async () => {
      const queue = await this.store.get<DemoQueue[]>('learning') || []
      for (const item of queue) {
        if (!item.ended && (!item.ownerId || !activeDemoTransports.has(item.ownerId))) { item.ended = true; item.snapshot.reason = 'pagehide' }
      }
      await this.store.set('learning', queue)
    })
    try {
      const workspace = await readExtensionContext(this.connection)
      const cache = { resumes: workspace.resumes, activeResumeId: workspace.activeResumeId, installId, connected: true, offline: false }
      await this.store.set('workspace', cache)
      void this.drain().catch(() => {})
      return cache
    } catch (error) {
      const cache = await this.store.get<WorkspaceCache>('workspace')
      const reason = error instanceof ClientError && error.status === 401 ? 'reconnect_required' : 'network_unavailable'
      return { resumes: cache?.resumes || [], activeResumeId: cache?.activeResumeId || null, installId, connected: false, offline: !!cache?.resumes.length, reason }
    }
  }
  async selectResume(id: string): Promise<void> {
    const cached = await this.store.get<WorkspaceCache>('workspace')
    if (!cached?.resumes.some(resume => resume.id === id)) throw new ClientError('resume_not_cached')
    await this.store.set('workspace', { ...cached, activeResumeId: id })
    try { await requestJson(this.connection, '/v1/workspace', { activeResumeId: id }, 'PATCH') } catch { /* Cached selection remains available offline. */ }
  }
  async createSession(input: SessionInput): Promise<string> {
    const data = await requestJson<{ sessionId: string; sessionToken: string }>(this.connection, '/v1/sessions', input)
    if (!data.sessionId || !data.sessionToken) throw new ClientError('invalid_session_response')
    this.sessions.set(data.sessionId, data.sessionToken)
    return data.sessionId
  }
  private scoped(sessionId: string) {
    const token = this.sessions.get(sessionId)
    if (!token) throw new ClientError('session_unavailable')
    return { serverUrl: this.connection.serverUrl, token }
  }
  async analyze(sessionId: string, snapshot: PageSnapshot): Promise<PageModel> { return pageModelSchema.parse(await requestJson(this.scoped(sessionId), `/v1/sessions/${encodeURIComponent(sessionId)}/analyze-page`, scrubSnapshot(snapshot))) }
  async plan(sessionId: string, pageModel: PageModel, company: string, position: string): Promise<FillPlan> { return fillPlanSchema.parse(await requestJson(this.scoped(sessionId), `/v1/sessions/${encodeURIComponent(sessionId)}/build-plan`, { pageModel, company, position })) }
  async event(sessionId: string, input: ClientEvent): Promise<void> {
    try { await requestJson(this.scoped(sessionId), `/v1/sessions/${encodeURIComponent(sessionId)}/client-event`, input); this.pendingEvents.delete(sessionId) }
    catch (error) { if (input.event === 'filled') this.pendingEvents.set(sessionId, input); throw error }
  }
  async popup(sessionId: string, fieldId: string, value: string | string[], options: PageOption[]) { return requestJson<{ optionId: string | null; path?: string[] }>(this.scoped(sessionId), `/v1/sessions/${encodeURIComponent(sessionId)}/popup-decision`, { fieldId, value, options }) }
  async learning(sessionId: string | null, snapshot: LearningSnapshot, ended: boolean, input?: SessionInput): Promise<LearningDelivery> {
    const id = sessionId || `offline:${snapshot.resumeId}:${snapshot.baseline.capturedAt}`
    await this.store.exclusive(async () => {
      const queue = await this.store.get<DemoQueue[]>('learning') || []
      const item: DemoQueue = { id, sessionId, snapshot, ended, input, ownerId: this.ownerId, sessionToken: sessionId ? this.sessions.get(sessionId) : undefined, event: sessionId ? this.pendingEvents.get(sessionId) : undefined }
      const index = queue.findIndex(entry => entry.id === id)
      if (index < 0) queue.push(item); else queue[index] = { ...queue[index], ...item }
      await this.store.set('learning', queue)
    })
    if (ended) await this.drain()
    const remaining = (await this.store.get<DemoQueue[]>('learning'))?.find(entry => entry.id === id)
    return { pending: !!remaining, reason: remaining?.reason }
  }

  async drain(): Promise<void> {
    if (this.drainPending) return this.drainPending
    if (Date.now() - this.lastDrain < 10000) return
    this.drainPending = this.store.exclusive(() => this.drainQueue()).finally(() => { this.drainPending = undefined })
    return this.drainPending
  }
  private async drainQueue() {
    const queue = await this.store.get<DemoQueue[]>('learning') || []
    if (!queue.some(item => item.ended)) return
    this.lastDrain = Date.now()
    for (const item of queue.filter(entry => entry.ended)) {
      try {
        if (!item.sessionId || !item.sessionToken || item.phase) await this.recover(item, queue)
        const scoped = { serverUrl: this.connection.serverUrl, token: item.sessionToken }
        if (item.event) await requestJson({ ...scoped, token: scoped.token! }, `/v1/sessions/${encodeURIComponent(item.sessionId!)}/client-event`, item.event)
        await requestJson({ ...scoped, token: scoped.token! }, `/v1/sessions/${encodeURIComponent(item.sessionId!)}/learning-snapshot`, item.snapshot)
        queue.splice(queue.indexOf(item), 1)
      } catch (error) {
        item.reason = error instanceof ClientError && error.status === 401 ? 'session_expired_reconnect_required' : 'queued_retry'
        if (error instanceof ClientError && error.code === 'session_expired') { item.sessionId = null; delete item.sessionToken; delete item.phase; delete item.model }
      }
      await this.store.set('learning', queue)
    }
    await this.store.set('learning', queue)
  }

  private async recover(item: DemoQueue, queue: DemoQueue[]) {
    if (!item.input) throw new ClientError('reconnect_required', 401)
    if (!item.phase) {
      const created = await requestJson<{ sessionId: string; sessionToken: string }>(this.connection, '/v1/sessions', item.input)
      if (!created.sessionId || !created.sessionToken) throw new ClientError('invalid_session_response')
      item.sessionId = created.sessionId; item.sessionToken = created.sessionToken; item.phase = 'created'; delete item.event
      await this.store.set('learning', queue)
    }
    const scoped = { serverUrl: this.connection.serverUrl, token: item.sessionToken! }
    const path = `/v1/sessions/${encodeURIComponent(item.sessionId!)}`
    if (item.phase === 'created') {
      item.model = pageModelSchema.parse(await requestJson(scoped, `${path}/analyze-page`, scrubSnapshot(item.snapshot.baseline)))
      item.phase = 'page_analyzed'; await this.store.set('learning', queue)
    }
    if (item.phase === 'page_analyzed') {
      const plan = fillPlanSchema.parse(await requestJson(scoped, `${path}/build-plan`, { pageModel: item.model, company: item.input.company, position: item.input.position }))
      const results = plan.actions.map(action => ({ actionId: action.actionId, fieldId: action.fieldId, status: 'skipped' as const, verified: false, reason: 'offline_learning_replay' }))
      item.event = { event: 'filled', results, summary: { filled: 0, failed: 0, manual: plan.manualFields.length, skipped: results.length } }
      item.phase = 'values_ready'; await this.store.set('learning', queue)
    }
    if (item.phase === 'values_ready') { await requestJson(scoped, `${path}/client-event`, { event: 'started' }); item.phase = 'client_filling'; await this.store.set('learning', queue) }
    if (item.phase === 'client_filling') { await requestJson(scoped, `${path}/client-event`, item.event); item.phase = 'learning'; delete item.event; await this.store.set('learning', queue) }
  }
  async saveLog(log: RuntimeLog): Promise<void> {
    const logs = await this.store.get<RuntimeLog[]>('logs') || []
    await this.store.set('logs', [...logs, log].slice(-200))
    for (const diagnostic of log.diagnostics || []) {
      try { await requestJson(this.connection, '/v1/diagnostics', diagnostic) } catch { /* 网络失败时保留插件本地日志，网页端下次可由本地日志导出。 */ }
    }
  }
}


export class ExtensionTransport implements RuntimeTransport {
  private async send<T>(op: string, payload?: unknown): Promise<T> {
    const response = await chrome.runtime.sendMessage({ source: 'recruitment-content', op, payload })
    if (!response?.ok) throw new ClientError(response?.error || 'extension_unavailable', response?.status || 0)
    return response.data as T
  }
  loadWorkspace() { return this.send<WorkspaceCache>('WORKSPACE') }
  selectResume(id: string) { return this.send<void>('SELECT_RESUME', { id }) }
  createSession(input: SessionInput) { return this.send<string>('CREATE_SESSION', input) }
  analyze(sessionId: string, snapshot: PageSnapshot) { return this.send<PageModel>('ANALYZE', { sessionId, snapshot: scrubSnapshot(snapshot) }) }
  plan(sessionId: string, pageModel: PageModel, company: string, position: string) { return this.send<FillPlan>('PLAN', { sessionId, pageModel, company, position }) }
  event(sessionId: string, input: ClientEvent) { return this.send<void>('CLIENT_EVENT', { sessionId, input }) }
  popup(sessionId: string, fieldId: string, value: string | string[], options: PageOption[]) { return this.send<{ optionId: string | null; path?: string[] }>('POPUP', { sessionId, fieldId, value, options }) }
  learning(sessionId: string | null, snapshot: LearningSnapshot, ended: boolean, input?: SessionInput) { return this.send<LearningDelivery>('LEARNING', { sessionId, snapshot, ended, input }) }
  saveLog(log: RuntimeLog) { return this.send<void>('LOG', log) }
}
