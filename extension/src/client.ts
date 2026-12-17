/** 文件作用：浏览器插件模块，负责招聘页面识别、结构采集、本地填写和回读。 */
import { diagnosticLogSchema, extensionContextSchema, fillPlanSchema, pageModelSchema, type ClientPlan, type DiagnosticLog, type ExtensionContext, type FieldCoverage, type FieldResult, type FillPlan, type FillSummary, type PageModel, type PageOption, type PageSnapshot, type PlatformId, type Resume } from '@recruitment/contracts'
import { scrubSnapshot } from './safety'

export const VERSION = '0.2.49'
export type Connection = { serverUrl: string; token: string; workspaceId: string }
export type WorkspaceCache = { resumes: Resume[]; activeResumeId: string | null; installId: string; connected: boolean; offline: boolean; reason?: string; overwriteExisting?: boolean }
export type SessionInput = { installId: string; extensionVersion: string; runtimeVersion?: string; platform?: PlatformId; parser?: string; hostname: string; pageUrl: string; company: string; position: string; resumeId: string }
export type ClientEvent = { event: 'started' | 'filled' | 'timeout' | 'closed'; summary?: FillSummary; coverage?: FieldCoverage; results?: FieldResult[] }
export interface RuntimeTransport {
  loadWorkspace(): Promise<WorkspaceCache>
  selectResume(id: string): Promise<void>
  createSession(input: SessionInput): Promise<string>
  analyze(sessionId: string, snapshot: PageSnapshot, options?: { skipModel?: boolean }): Promise<PageModel>
  plan(sessionId: string, model: PageModel, company: string, position: string, options?: { skipModel?: boolean }): Promise<FillPlan>
  clientPlan(sessionId: string, plan: ClientPlan): Promise<void>
  event(sessionId: string, input: ClientEvent): Promise<void>
  popup(sessionId: string, fieldId: string, value: string | string[], options: PageOption[]): Promise<{ optionId: string | null; path?: string[] }>
  saveLog(log: RuntimeLog): Promise<void>
}
export type RuntimeLog = { at: string; sessionId: string | null; hostname: string; status: string; extensionVersion: string; runtimeVersion: string; platform?: PlatformId; parser: string; summary: FillSummary; coverage?: FieldCoverage; results: FieldResult[]; diagnostics?: DiagnosticLog[] }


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
  const timeout = setTimeout(() => abort.abort(), 45000)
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

export class DemoTransport implements RuntimeTransport {
  private readonly connection: Connection
  private readonly sessions = new Map<string, string>()
  constructor(connection: Connection, readonly store: DemoStore) { this.connection = validateConnection(connection) }

  async loadWorkspace(): Promise<WorkspaceCache> {
    const installId = await this.store.get<string>('installId') || crypto.randomUUID()
    await this.store.set('installId', installId)
    try {
      const workspace = await readExtensionContext(this.connection)
      const cache = { resumes: workspace.resumes, activeResumeId: workspace.activeResumeId, installId, connected: true, offline: false }
      await this.store.set('workspace', cache)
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
  async analyze(sessionId: string, snapshot: PageSnapshot, options?: { skipModel?: boolean }): Promise<PageModel> { return pageModelSchema.parse(await requestJson(this.scoped(sessionId), `/v1/sessions/${encodeURIComponent(sessionId)}/analyze-page${options?.skipModel ? '?skipModel=1' : ''}`, scrubSnapshot(snapshot))) }
  async plan(sessionId: string, pageModel: PageModel, company: string, position: string, options?: { skipModel?: boolean }): Promise<FillPlan> { return fillPlanSchema.parse(await requestJson(this.scoped(sessionId), `/v1/sessions/${encodeURIComponent(sessionId)}/build-plan${options?.skipModel ? '?skipModel=1' : ''}`, { pageModel, company, position })) }
  async clientPlan(sessionId: string, plan: ClientPlan): Promise<void> { await requestJson(this.scoped(sessionId), `/v1/sessions/${encodeURIComponent(sessionId)}/client-plan`, plan) }
  async event(sessionId: string, input: ClientEvent): Promise<void> { await requestJson(this.scoped(sessionId), `/v1/sessions/${encodeURIComponent(sessionId)}/client-event`, input) }
  async popup(sessionId: string, fieldId: string, value: string | string[], options: PageOption[]) { return requestJson<{ optionId: string | null; path?: string[] }>(this.scoped(sessionId), `/v1/sessions/${encodeURIComponent(sessionId)}/popup-decision`, { fieldId, value, options }) }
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
  analyze(sessionId: string, snapshot: PageSnapshot, options?: { skipModel?: boolean }) { return this.send<PageModel>('ANALYZE', { sessionId, snapshot: scrubSnapshot(snapshot), skipModel: options?.skipModel === true }) }
  plan(sessionId: string, pageModel: PageModel, company: string, position: string, options?: { skipModel?: boolean }) { return this.send<FillPlan>('PLAN', { sessionId, pageModel, company, position, skipModel: options?.skipModel === true }) }
  clientPlan(sessionId: string, plan: ClientPlan) { return this.send<void>('CLIENT_PLAN', { sessionId, plan }) }
  event(sessionId: string, input: ClientEvent) { return this.send<void>('CLIENT_EVENT', { sessionId, input }) }
  popup(sessionId: string, fieldId: string, value: string | string[], options: PageOption[]) { return this.send<{ optionId: string | null; path?: string[] }>('POPUP', { sessionId, fieldId, value, options }) }
  saveLog(log: RuntimeLog) { return this.send<void>('LOG', log) }
}
