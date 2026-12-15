/** 文件作用：浏览器插件模块，负责招聘页面识别、结构采集、本地填写和回读。 */
import { z } from 'zod'
import { clientPlanSchema, diagnosticLogSchema, fieldCoverageSchema, fieldResultSchema, fillPlanSchema, optionSchema, pageModelSchema, pageSnapshotSchema, platformIds, summarySchema } from '@recruitment/contracts'
import { ClientError, readExtensionContext, requestJson, validateConnection, VERSION, type Connection, type RuntimeLog, type WorkspaceCache } from './client'
import { scrubSnapshot, safePageUrl } from './safety'

export const STORAGE_KEY = 'recruitment.extension.v1'
export const WEB_ORIGINS = new Set(['http://127.0.0.1:5186', 'http://localhost:5186'])
export const WEB_TAB_PATTERNS = ['http://127.0.0.1:5186/*', 'http://localhost:5186/*']
export const LEGACY_CONTENT_FILES = ['legacy/profile.js', 'legacy/mapping.js', 'legacy/antd.js', 'legacy/form-executor.js', 'legacy/jd-adapter.js', 'legacy/site-adapters.js', 'legacy/audited-adapters.js', 'legacy/companies/bytedance.js', 'legacy/companies/alibaba.js', 'legacy/companies/pdd.js', 'legacy/companies/tencent.js', 'legacy/companies/meituan.js', 'legacy/companies/baidu.js', 'legacy/companies/antgroup.js', 'legacy/companies/xiaohongshu.js', 'legacy/form-engine.js', 'content.js']
type SavedTask = { sessionId: string; sessionToken: string; tabId: number; pageUrl: string; workspaceId: string; status: string }
type SavedState = { installId: string; connection?: Connection; cache: WorkspaceCache; tasks: Record<string, SavedTask>; logs: RuntimeLog[]; drafts: Record<string, string>; overwriteExisting?: boolean }
export type BackgroundMessage = { source?: string; op: string; payload?: unknown }
export type BackgroundResponse = { ok: true; data: unknown } | { ok: false; error: string; status?: number }

const sessionInputSchema = z.object({ installId: z.string().max(200), extensionVersion: z.string().max(100), runtimeVersion: z.string().max(100).optional(), platform: z.enum(platformIds).optional(), parser: z.string().max(100).optional(), hostname: z.string().max(300), pageUrl: z.string().max(2000), company: z.string().max(300), position: z.string().max(300), resumeId: z.string().max(200) }).strict()
const connectionSchema = z.object({ serverUrl: z.string().max(300), token: z.string().min(1).max(200), workspaceId: z.string().min(1).max(200) }).strict()
const webCredentialsSchema = z.object({ workspaceId: z.string().min(1).max(200), token: z.string().min(1).max(200) }).strict()
const eventSchema = z.object({ event: z.enum(['started', 'filled', 'timeout', 'closed']), summary: summarySchema.optional(), coverage: fieldCoverageSchema.optional(), results: z.array(fieldResultSchema).max(2000).optional() }).strict()
const logSchema = z.object({ at: z.string(), sessionId: z.string().nullable(), hostname: z.string().max(300), status: z.string().max(100), extensionVersion: z.string().max(100), runtimeVersion: z.string().max(100), platform: z.enum(platformIds).optional(), parser: z.string().max(100), summary: summarySchema, coverage: fieldCoverageSchema.optional(), results: z.array(fieldResultSchema).max(2000), diagnostics: z.array(diagnosticLogSchema).max(500).optional() }).strict()
const idSchema = z.string().min(1).max(200)
const tabReference = z.object({ tabId: z.number().int().nonnegative() }).strict()
const meituanPageActionSchema = z.object({
  id: z.string().regex(/^mt-[a-z0-9-]+$/).max(80),
  kind: z.enum(['activate', 'hover', 'select']),
  value: z.string().max(2000).optional(),
  region: z.boolean().optional(),
  match: z.enum(['college', 'languageExam']).optional(),
}).strict()
const panelOnly = new Set(['PANEL_STATE', 'AUTO_CONNECT', 'ACTIVATE_TAB', 'INSPECT_PAGE', 'START_FILL', 'AUTO_RECOGNITION', 'OPEN_WEB', 'READ_PAGE', 'DRAFT', 'CLEAR_LOGS', 'SET_OVERWRITE'])

/** Prevents a wedged content runtime from leaving a side-panel action pending forever. */
async function within<T>(operation: Promise<T>, timeout: number, code: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      operation,
      new Promise<T>((_, reject) => { timer = setTimeout(() => reject(new ClientError(code)), timeout) }),
    ])
  } finally {
    if (timer) clearTimeout(timer)
  }
}

/** Runs one whitelisted MTD component action in the page world where React props are visible. */
export async function meituanPageAction(payload: z.infer<typeof meituanPageActionSchema>): Promise<{ handled: boolean; reason?: string; selectedLabel?: string; mappingTier?: 'exact' | 'normalized' | 'fuzzy'; matchScore?: number; matchMargin?: number; runnerUpLabel?: string }> {
  const clean = (value: unknown) => String(value || '').replace(/\s+/g, ' ').trim()
  const normalize = (value: unknown) => clean(value).toLowerCase().replace(/[\s()（）_\-/.]+/g, '')
  const propsChain = (element: Element): Record<string, unknown>[] => {
    const key = Object.keys(element).find(item => item.startsWith('__reactInternalInstance$'))
    let fiber = key ? (element as unknown as Record<string, { return?: unknown; memoizedProps?: Record<string, unknown> } | undefined>)[key] : undefined
    const output: Record<string, unknown>[] = []
    for (let depth = 0; depth < 12 && fiber; depth++) {
      if (fiber.memoizedProps) output.push(fiber.memoizedProps)
      fiber = fiber.return as typeof fiber
    }
    return output
  }
  const optionLabel = (option: Record<string, unknown>) => clean(option.name || option.label || option.value)
  const bigramDice = (left: string, right: string) => {
    if (left === right) return 1
    if (left.length < 2 || right.length < 2) return 0
    const counts = new Map<string, number>()
    for (let index = 0; index < left.length - 1; index++) counts.set(left.slice(index, index + 2), (counts.get(left.slice(index, index + 2)) || 0) + 1)
    let shared = 0
    for (let index = 0; index < right.length - 1; index++) {
      const bigram = right.slice(index, index + 2)
      const remaining = counts.get(bigram) || 0
      if (remaining > 0) { shared++; counts.set(bigram, remaining - 1) }
    }
    return (2 * shared) / (left.length - 1 + right.length - 1)
  }
  const collegeStem = (value: string) => normalize(value).replace(/(学院|系|院|学部|研究院|中心|实验室)$/, '')
  const languageExamStem = (value: string) => {
    const compact = clean(value).toUpperCase().replace(/[\s_-]/g, '')
    return ({
      CET4: 'CET4', '大学英语四级': 'CET4', '英语四级': 'CET4', '四级': 'CET4',
      CET6: 'CET6', '大学英语六级': 'CET6', '英语六级': 'CET6', '六级': 'CET6',
      TEM4: 'TEM4', '英语专业四级': 'TEM4', '专四': 'TEM4', TEM8: 'TEM8', '英语专业八级': 'TEM8', '专八': 'TEM8',
      TOEFL: 'TOEFL', '托福': 'TOEFL', IELTS: 'IELTS', '雅思': 'IELTS', GRE: 'GRE', OTHER: 'OTHER', '其他': 'OTHER',
    } as Record<string, string>)[compact] || compact
  }
  const exactOption = (target: string, options: Record<string, unknown>[], region = false, mode?: 'college' | 'languageExam') => {
    const wanted = clean(target)
    const exact = options.filter(option => optionLabel(option) === wanted)
    if (exact.length === 1) return { option: exact[0], mappingTier: 'exact' as const, matchScore: 1, matchMargin: 1 }
    const normalized = options.filter(option => normalize(optionLabel(option)) === normalize(wanted))
    if (normalized.length === 1) return { option: normalized[0], mappingTier: 'normalized' as const, matchScore: 0.98, matchMargin: 0.98 }
    if (region) {
      const suffix = /(特别行政区|壮族自治区|回族自治区|维吾尔自治区|自治区|省|市|地区|盟|县|区)$/
      const loose = options.filter(option => normalize(optionLabel(option).replace(suffix, '')) === normalize(wanted.replace(suffix, '')))
      if (loose.length === 1) return { option: loose[0], mappingTier: 'normalized' as const, matchScore: 0.96, matchMargin: 0.96 }
    }
    if (!mode) return undefined
    const stem = mode === 'college' ? collegeStem : languageExamStem
    const wantedStem = stem(wanted)
    if (mode === 'languageExam') {
      const canonical = options.filter(option => stem(optionLabel(option)) === wantedStem)
      if (canonical.length === 1) return { option: canonical[0], mappingTier: 'normalized' as const, matchScore: 0.96, matchMargin: 0.96 }
    }
    const scored = options.map(option => {
      const candidateStem = stem(optionLabel(option))
      let score = bigramDice(wantedStem, candidateStem)
      if (wantedStem === candidateStem) score = 0.96
      else if (wantedStem.length >= 4 && candidateStem.length >= 4 && (wantedStem.includes(candidateStem) || candidateStem.includes(wantedStem))) score = Math.max(score, 0.9)
      return { option, score }
    }).filter(entry => entry.score > 0).sort((left, right) => right.score - left.score || optionLabel(left.option).localeCompare(optionLabel(right.option)))
    const [winner, runnerUp] = scored
    if (!winner || winner.score < 0.8) return undefined
    const margin = runnerUp ? winner.score - runnerUp.score : winner.score
    if (runnerUp && margin < 0.08) return undefined
    return { option: winner.option, mappingTier: 'fuzzy' as const, matchScore: winner.score, matchMargin: margin, runnerUpLabel: runnerUp ? optionLabel(runnerUp.option) : undefined }
  }
  const element = document.querySelector(`[data-recruitment-meituan-id="${payload.id}"]`)
  if (!element) return { handled: false, reason: 'element_unavailable' }
  if (payload.kind === 'select') {
    const component = propsChain(element).filter(props => typeof props.onFetchData === 'function' && typeof props.onChange === 'function').at(-1)
    if (!component) return { handled: false, reason: 'react_select_unavailable' }
    let options: Record<string, unknown>[] = []
    for (const filter of [payload.value || '', '']) {
      try {
        const result = await (component.onFetchData as (value: string) => unknown)(filter)
        if (Array.isArray(result)) options = result.filter((item): item is Record<string, unknown> => !!item && typeof item === 'object')
      } catch { /* Try the empty filter before reporting the option missing. */ }
      if (exactOption(payload.value || '', options, payload.region, payload.match)) break
    }
    const match = exactOption(payload.value || '', options, payload.region, payload.match)
    if (!match) return { handled: false, reason: 'page_option_not_found' }
    await (component.onChange as (value: Record<string, unknown>) => unknown)(match.option)
    return { handled: true, selectedLabel: optionLabel(match.option), mappingTier: match.mappingTier, matchScore: match.matchScore, matchMargin: match.matchMargin, runnerUpLabel: match.runnerUpLabel }
  }
  const target = element.matches('[role="button"]')
    ? element
    : element.querySelector('[role="button"]') || element.closest('[role="button"]') || element
  const names = payload.kind === 'hover' ? ['onMouseEnter', 'onMouseOver', 'onMouseMove', 'onMouseDown', 'onClick'] : ['onMouseDown', 'onClick']
  for (const props of propsChain(target)) {
    for (const name of names) {
      const handler = props[name]
      if (typeof handler !== 'function') continue
      await handler({
        type: name, target, currentTarget: target, button: 0, nativeEvent: {},
        preventDefault() {}, stopPropagation() {}, isDefaultPrevented() { return false }, isPropagationStopped() { return false },
      })
      return { handled: true }
    }
  }
  if (payload.kind === 'activate' && target instanceof HTMLElement) {
    target.click()
    return { handled: true }
  }
  return { handled: false, reason: 'react_handler_unavailable' }
}


export function createBackground(api: typeof chrome) {
  let serial: Promise<unknown> = Promise.resolve()
  const exclusive = <T>(operation: () => Promise<T>): Promise<T> => {
    const next = serial.catch(() => {}).then(operation)
    serial = next.catch(() => {})
    return next
  }
  const fresh = (): SavedState => {
    const installId = crypto.randomUUID()
    return { installId, cache: { resumes: [], activeResumeId: null, installId, connected: false, offline: false }, tasks: {}, logs: [], drafts: {} }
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
  function publicCache(state: SavedState): WorkspaceCache { return { ...state.cache, installId: state.installId, connected: !!state.connection && state.cache.connected, offline: !state.cache.connected && state.cache.resumes.length > 0, overwriteExisting: state.overwriteExisting === true } }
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
  async function ensureRuntime(tabId: number) {
    let current: { ok?: boolean; version?: string } | undefined
    try { current = await within(api.tabs.sendMessage(tabId, { source: 'recruitment-background', op: 'PING_RUNTIME' }), 1200, 'page_runtime_unresponsive') } catch { /* No content script in this document yet. */ }
    if (!current?.ok || current.version !== VERSION) {
      // Extension reloads can leave a dead or stale isolated-world runtime in the tab.
      // Detach its message listener before injecting the current build so the old version
      // cannot win the PING response race.
      try {
        await within(api.scripting.executeScript({ target: { tabId }, func: () => {
          const local = globalThis as typeof globalThis & { __recruitmentContent?: { detach?(): void; destroy?(): Promise<void> } }
          const stale = local.__recruitmentContent
          stale?.detach?.()
          void stale?.destroy?.().catch(() => {})
          delete local.__recruitmentContent
        } }), 2000, 'page_runtime_unresponsive')
      } catch { /* Injection below is the final recovery path. */ }
      try { await within(api.scripting.executeScript({ target: { tabId }, files: LEGACY_CONTENT_FILES }), 4000, 'page_runtime_unresponsive') }
      catch { throw new ClientError('page_activation_failed') }
      for (let attempt = 0; attempt < 50; attempt++) {
        try {
          const ready = await within(api.tabs.sendMessage(tabId, { source: 'recruitment-background', op: 'PING_RUNTIME' }), 1200, 'page_runtime_unresponsive')
          if (ready?.ok && ready.version === VERSION) break
        } catch { /* An older content runtime is still finishing its scoped task. */ }
        if (attempt === 49) throw new ClientError('page_runtime_outdated')
        await new Promise(resolve => setTimeout(resolve, 100))
      }
    }
  }

  async function activate(tabId: number) {
    await ensureRuntime(tabId)
    await within(api.tabs.sendMessage(tabId, { source: 'recruitment-background', op: 'REFRESH' }), 5000, 'page_runtime_unresponsive')
  }


  async function handleMessage(message: BackgroundMessage, sender: chrome.runtime.MessageSender): Promise<BackgroundResponse> {
    // Content refresh/fill requests call this worker again; never hold the storage queue while waiting for them.
    if (message?.op === 'ACTIVATE_TAB' || message?.op === 'INSPECT_PAGE' || message?.op === 'START_FILL' || message?.op === 'PAGE_STATUS') {
      try {
        if (!trustedPanel(sender)) throw new ClientError('panel_only', 403)
        const tabId = message.op === 'PAGE_STATUS' ? tabReference.parse(message.payload).tabId : await activeBrowserTab()
        if (message.op === 'START_FILL' && message.payload !== undefined && tabReference.parse(message.payload).tabId !== tabId) {
          throw new ClientError('form_route_changed')
        }
        if (message.op === 'PAGE_STATUS') {
          const response = await api.tabs.sendMessage(tabId, { source: 'recruitment-background', op: 'RUNTIME_STATUS' })
          return { ok: true, data: response?.state || null }
        }
        if (message.op === 'ACTIVATE_TAB') {
          await activate(tabId)
          return { ok: true, data: { activated: true } }
        }
        await ensureRuntime(tabId)
        if (message.op === 'INSPECT_PAGE') {
          // The read-only preview can use saved confirmed facts while a network refresh is pending.
          const { cache } = await within(read(), 1500, 'page_inspection_timeout')
          const resume = cache.resumes.find(item => item.id === cache.activeResumeId) ?? cache.resumes[0] ?? null
          const response = await within(api.tabs.sendMessage(tabId, { source: 'recruitment-background', op: 'INSPECT', resume }), 8000, 'page_inspection_timeout')
          if (!response?.inspection) throw new ClientError('page_inspection_unavailable')
          return { ok: true, data: { ...response.inspection, tabId } }
        }
        const response = await within(api.tabs.sendMessage(tabId, { source: 'recruitment-background', op: 'START_FILL' }), 5000, 'page_runtime_unresponsive')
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
          case 'MEITUAN_PAGE_ACTION': {
            if (panel) throw new ClientError('content_only', 403)
            const input = meituanPageActionSchema.parse(message.payload)
            const results = await api.scripting.executeScript({
              target: { tabId },
              world: 'MAIN',
              func: meituanPageAction,
              args: [input],
            })
            data = results[0]?.result || { handled: false, reason: 'page_world_unavailable' }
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
            const input = z.object({ sessionId: idSchema, snapshot: pageSnapshotSchema, skipModel: z.boolean().optional() }).strict().parse(message.payload)
            const task = state.tasks[input.sessionId]
            if (!task || safePageUrl(input.snapshot.page.url) !== task.pageUrl || safePageUrl(sender.tab!.url || sender.url!) !== task.pageUrl) throw new ClientError('page_scope_forbidden', 403)
            data = pageModelSchema.parse(await requestJson(scoped(state, input.sessionId, tabId), `/v1/sessions/${encodeURIComponent(input.sessionId)}/analyze-page${input.skipModel ? '?skipModel=1' : ''}`, scrubSnapshot(input.snapshot)))
            task.status = 'page_analyzed'; break
          }
          case 'PLAN': {
            const input = z.object({ sessionId: idSchema, pageModel: pageModelSchema, company: z.string().max(300), position: z.string().max(300), skipModel: z.boolean().optional() }).strict().parse(message.payload)
            // 只转发服务端 schema 认识的字段，避免严格校验报 unknown_property。
            data = fillPlanSchema.parse(await requestJson(scoped(state, input.sessionId, tabId), `/v1/sessions/${encodeURIComponent(input.sessionId)}/build-plan${input.skipModel ? '?skipModel=1' : ''}`, { pageModel: input.pageModel, company: input.company, position: input.position, overwriteExisting: state.overwriteExisting === true }))
            state.tasks[input.sessionId].status = 'values_ready'; break
          }
          case 'CLIENT_PLAN': {
            const { sessionId, plan } = z.object({ sessionId: idSchema, plan: clientPlanSchema }).strict().parse(message.payload)
            await requestJson(scoped(state, sessionId, tabId), `/v1/sessions/${encodeURIComponent(sessionId)}/client-plan`, plan)
            state.tasks[sessionId].status = 'values_ready'; break
          }
          case 'CLIENT_EVENT': {
            const { sessionId, input } = z.object({ sessionId: idSchema, input: eventSchema }).strict().parse(message.payload)
            const scope = scoped(state, sessionId, tabId)
            await requestJson(scope, `/v1/sessions/${encodeURIComponent(sessionId)}/client-event`, input)
            state.tasks[sessionId].status = input.event === 'started' ? 'client_filling' : input.event === 'timeout' ? 'client_timeout' : 'closed'
            data = { status: state.tasks[sessionId].status }; break
          }
          case 'POPUP': {
            const input = z.object({ sessionId: idSchema, fieldId: idSchema, value: z.union([z.string().max(12000), z.array(z.string().max(300)).max(3)]), options: z.array(optionSchema).max(500) }).strict().parse(message.payload)
            const { sessionId, ...body } = input
            const result = await requestJson<{ optionId: string | null; path?: string[] }>(scoped(state, sessionId, tabId), `/v1/sessions/${encodeURIComponent(sessionId)}/popup-decision`, body)

            data = { optionId: input.options.some(option => option.id === result.optionId) ? result.optionId : null, ...(result.path?.every(part => typeof part === 'string') ? { path: result.path.slice(0, 3) } : {}) }; break
          }
          case 'LOG': {
            const log = logSchema.parse(message.payload)

            state.logs.push({ at: log.at, sessionId: log.sessionId, hostname: log.hostname, status: log.status, extensionVersion: log.extensionVersion, runtimeVersion: log.runtimeVersion, platform: log.platform, parser: log.parser, summary: log.summary, coverage: log.coverage, results: log.results.map(result => ({ actionId: result.actionId, fieldId: result.fieldId, status: result.status, verified: result.verified, label: result.label, reason: result.reason })), diagnostics: log.diagnostics })
            if (state.connection) for (const diagnostic of log.diagnostics || []) await requestJson(state.connection, '/v1/diagnostics', diagnostic).catch(() => {})
            state.logs = state.logs.slice(-200); data = { stored: true }; break
          }
          case 'PANEL_STATE': data = { ...publicCache(state), version: VERSION, logs: state.logs, drafts: state.drafts }; break
          case 'SET_OVERWRITE': {
            const input = z.object({ enabled: z.boolean() }).strict().parse(message.payload)
            state.overwriteExisting = input.enabled
            data = { ...publicCache(state), version: VERSION, logs: state.logs, drafts: state.drafts }
            break
          }
          case 'CLEAR_LOGS': state.logs = []; data = { cleared: true }; break
          case 'DRAFT': {
            const { resumeId, text } = z.object({ resumeId: idSchema, text: z.string().max(50000) }).strict().parse(message.payload)
            if (!state.cache.resumes.some(resume => resume.id === resumeId)) throw new ClientError('resume_not_cached', 404)
            state.drafts[resumeId] = text; data = { stored: true }; break
          }
          case 'AUTO_RECOGNITION': {
            await api.scripting.unregisterContentScripts({ ids: ['recruitment-authorized'] }).catch(() => {})
            data = { enabled: false }; break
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


  async function initialize(): Promise<void> {
    await api.storage.local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' })
    // The old persistent loader injected the full legacy engine on every page. Analysis is now on demand.
    await api.scripting.unregisterContentScripts({ ids: ['recruitment-authorized'] }).catch(() => {})
    await api.sidePanel.setPanelBehavior({ openPanelOnActionClick: true })
    const state = await read()
    await write(state)
  }
  return { handleMessage, initialize }
}


if (typeof chrome !== 'undefined' && chrome.runtime?.id) {
  const background = createBackground(chrome)
  const initialized = background.initialize()
  chrome.runtime.onMessage.addListener((message, sender, respond) => {
    void initialized.then(() => background.handleMessage(message, sender)).then(respond).catch(() => respond({ ok: false, error: 'storage_unavailable' }))
    return true
  })
}
