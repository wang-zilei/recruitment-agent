/** 文件作用：服务端模块，负责请求校验、任务编排和受限业务结果。 */
import Fastify, { type FastifyInstance, type FastifyRequest } from 'fastify'
import { resolve } from 'node:path'
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { calculateFieldCoverage, clientPlanSchema, diagnosticLogSchema, fieldCoverageSchema, fieldResultSchema, fillPlanSchema, optionSchema, pageModelSchema, pageSnapshotSchema, platformIds, profileContextSchema, resumeSchema, summarySchema, type AgentSession, type Workspace } from '@recruitment/contracts'
import { analyze, chooseOption, fact, plan, reuseGenericMappings } from './planner.js'
import { ModelGateway, type ModelOptions } from './model.js'
import { allowedPath, ApiError, auditLabel, cleanUrl, Limiter, newToken, prohibited, sanitizeSnapshot, tokenHash, tokenMatches, validate } from './security.js'
import { JsonStore, prune, type Database, type SavedSession, type SavedWorkspace } from './store.js'
import { requireTransition, transition } from './state.js'
import { cacheOptions } from './knowledge.js'
import { fieldCatalog, derivedFields, mergeAchievementsIntoDescription, platformFieldMappings, FIELD_CATALOG_VERSION } from '@recruitment/profile'

export type AppOptions = {
  dataFile?: string; webOrigin?: string; extensionOrigins?: string[]; now?: () => number;
  model?: ModelOptions; unknownFormFallback?: boolean; rateLimit?: number; audit?: (entry: { event: string; status: number }) => void
}
const idSchema = z.object({ id: z.string().min(1).max(200) }).strict()
const createSessionSchema = z.object({ installId: z.string().min(1).max(200), extensionVersion: z.string().min(1).max(100), runtimeVersion: z.string().min(1).max(100).optional(), platform: z.enum(platformIds).optional(), parser: z.string().min(1).max(100).optional(), hostname: z.string().min(1).max(300), pageUrl: z.string().max(2000), company: z.string().max(300), position: z.string().max(300), resumeId: z.string().min(1).max(200) }).strict()
const buildSchema = z.object({ pageModel: pageModelSchema, profileContext: profileContextSchema.optional(), company: z.string().max(300).optional(), position: z.string().max(300).optional(), overwriteExisting: z.boolean().optional() }).strict()
const eventSchema = z.object({ event: z.enum(['started', 'filled', 'timeout', 'closed']), summary: summarySchema.optional(), coverage: fieldCoverageSchema.optional(), results: z.array(fieldResultSchema).max(2000).optional() }).strict()
const popupSchema = z.object({ fieldId: z.string().min(1).max(200), value: z.union([z.string().max(12000), z.array(z.string().max(300)).max(3)]), options: z.array(optionSchema).max(500) }).strict()
const diagnosticInputSchema = diagnosticLogSchema.omit({ id: true }).extend({ id: z.string().optional() }).strict()


export function buildApp(options: AppOptions = {}): FastifyInstance {
  const app = Fastify({ logger: false, bodyLimit: 1_048_576, requestTimeout: 60_000, routerOptions: { ignoreTrailingSlash: true } })
  const store = new JsonStore(options.dataFile ?? resolve('server/data/state.json'))
  const now = options.now ?? Date.now
  const configuredTimeout = Number(process.env.MODEL_TIMEOUT_MS)
  const modelOptions = options.model ?? {
    baseUrl: process.env.MODEL_BASE_URL, key: process.env.MODEL_KEY ?? process.env.MODEL_API_KEY, name: process.env.MODEL_NAME,
    timeoutMs: Number.isFinite(configuredTimeout) && configuredTimeout > 0 ? configuredTimeout : undefined,
  }
  const gateway = new ModelGateway(modelOptions)
  const unknownFormFallback = options.unknownFormFallback ?? process.env.UNKNOWN_FORM_FALLBACK !== 'false'
  const origins = new Set([options.webOrigin ?? process.env.WEB_ORIGIN ?? 'http://127.0.0.1:5186', ...(options.extensionOrigins ?? (process.env.EXTENSION_ORIGINS ?? process.env.EXTENSION_ORIGIN ?? 'chrome-extension://bajnnjlmmlkddclpipnmjpempnkmible').split(',').filter(Boolean))])
  for (const origin of origins) {
    if (!/^https?:\/\/[^/]+$/.test(origin) && !/^chrome-extension:\/\/[a-p]{32}$/.test(origin)) throw new Error('invalid_origin_configuration')
  }
  const limiter = new Limiter()
  const iso = () => new Date(now()).toISOString()
  function bearer(request: FastifyRequest, kind: 'ws' | 'ss'): string {
    const match = request.headers.authorization?.match(new RegExp(`^Bearer (${kind}_[A-Za-z0-9_-]{43})$`))
    if (!match) throw new ApiError(401, 'unauthorized')
    return match[1]
  }
  function workspace(db: Database, request: FastifyRequest): SavedWorkspace {
    const token = bearer(request, 'ws')
    const saved = db.workspaces.find(item => tokenMatches(token, item.tokenHash))
    if (!saved) throw new ApiError(401, 'unauthorized')
    limiter.take(`workspace:${saved.workspaceId}`, options.rateLimit ?? 120, now())
    return saved
  }
  function task(db: Database, request: FastifyRequest): SavedSession {
    const token = bearer(request, 'ss'), id = validate(idSchema, request.params).id
    const saved = db.sessions.find(item => item.session.sessionId === id)
    if (!saved || !tokenMatches(token, saved.tokenHash)) throw new ApiError(401, 'unauthorized')
    if (Date.parse(saved.session.expiresAt) <= now()) throw new ApiError(401, 'session_expired')
    limiter.take(`session:${id}`, options.rateLimit ?? 120, now())
    return saved
  }
  function view(db: Database, saved: SavedWorkspace): Workspace {
    return { resumes: saved.resumes, activeResumeId: saved.activeResumeId, sessions: db.sessions.filter(item => item.workspaceId === saved.workspaceId).map(item => item.session), diagnostics: saved.diagnostics }
  }
  function transaction<T>(operation: (db: Database) => T | Promise<T>): Promise<T> {
    return store.transaction(db => { prune(db, now()); return operation(db) })
  }

  app.addHook('onRequest', async (request, reply) => {
    limiter.take(`ip:${request.ip}`, (options.rateLimit ?? 120) * 5, now())
    const origin = request.headers.origin
    if (origin && !origins.has(origin)) throw new ApiError(403, 'origin_forbidden')
    if (origin) { reply.header('Access-Control-Allow-Origin', origin); reply.header('Vary', 'Origin') }
    reply.header('Cache-Control', 'no-store').header('X-Content-Type-Options', 'nosniff')
    if (request.method === 'OPTIONS') {
      const method = request.headers['access-control-request-method']
      if (!origin || !method || !['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) throw new ApiError(400, 'invalid_preflight')
      const headers = String(request.headers['access-control-request-headers'] ?? '').toLowerCase().split(',').map(item => item.trim()).filter(Boolean)
      if (headers.some(header => !['authorization', 'content-type'].includes(header))) throw new ApiError(400, 'invalid_preflight')
      reply.header('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE').header('Access-Control-Allow-Headers', 'Authorization, Content-Type')
      return reply.code(204).send()
    }
  })
  app.addHook('onResponse', async (request, reply) => {

    options.audit?.({ event: `${request.method} ${request.routeOptions.url ?? 'unknown_route'}`, status: reply.statusCode })
  })
  app.setErrorHandler((error, _request, reply) => {
    let status = 500, code = 'internal_error'
    if (error instanceof ApiError) { status = error.statusCode; code = error.code }
    else if (error instanceof z.ZodError) { status = 400; code = 'validation_error' }
    else if (error && typeof error === 'object' && 'statusCode' in error && typeof error.statusCode === 'number' && error.statusCode >= 400 && error.statusCode < 500) { status = error.statusCode; code = status === 413 ? 'payload_too_large' : status === 415 ? 'unsupported_media_type' : 'invalid_request' }
    reply.code(status).send({ error: { code, message: code } })
  })
  app.setNotFoundHandler((_request, reply) => reply.code(404).send({ error: { code: 'not_found', message: 'not_found' } }))
  app.get('/health', async () => ({ ok: true, modelMode: gateway.configured ? 'configured' : 'mock', version: '0.1.0' }))
  app.get('/v1/config', async () => ({ modelMode: gateway.configured ? 'configured' : 'mock', modelConfigured: gateway.configured }))

  app.post('/v1/auth/anonymous', async request => {
    const input = validate(z.object({ token: z.string().max(200).optional() }).strict(), request.body)
    limiter.take(`anonymous:${request.ip}`, 20, now())
    return transaction(db => {
      if (input.token !== undefined) {
        if (!/^ws_[A-Za-z0-9_-]{43}$/.test(input.token)) throw new ApiError(401, 'unauthorized')
        const saved = db.workspaces.find(item => tokenMatches(input.token!, item.tokenHash))
        if (!saved) throw new ApiError(401, 'unauthorized')
        return { workspaceId: saved.workspaceId, token: input.token }
      }
      const token = newToken('workspace'), workspaceId = randomUUID()
      db.workspaces.push({ workspaceId, tokenHash: tokenHash(token), createdAt: iso(), resumes: [], activeResumeId: null, diagnostics: [] })
      return { workspaceId, token }
    })
  })
  app.get('/v1/workspace', request => transaction(db => view(db, workspace(db, request))))
  app.get('/v1/field-catalog', request => transaction(db => {
    workspace(db, request)
    return { version: FIELD_CATALOG_VERSION, fields: fieldCatalog.filter(field => !field.legacy), derivedFields, mappings: platformFieldMappings }
  }))
  app.get('/v1/diagnostics', request => transaction(db => ({ diagnostics: workspace(db, request).diagnostics })))
  app.post('/v1/diagnostics', request => transaction(db => {
    const saved = workspace(db, request)
    const input = validate(diagnosticInputSchema, request.body)
    const entry = diagnosticLogSchema.parse({ ...input, id: input.id || randomUUID() })
    saved.diagnostics = [...saved.diagnostics, entry].slice(-500)
    return entry
  }))

  app.get('/v1/extension-context', request => transaction(db => {
    const saved = workspace(db, request)
    return { workspaceId: saved.workspaceId, resumes: saved.resumes, activeResumeId: saved.activeResumeId }
  }))
  app.patch('/v1/workspace', request => transaction(db => {
    const saved = workspace(db, request), input = validate(z.object({ activeResumeId: z.string().max(200).nullable() }).strict(), request.body)
    if (input.activeResumeId !== null && !saved.resumes.some(resume => resume.id === input.activeResumeId)) throw new ApiError(404, 'resume_not_found')
    saved.activeResumeId = input.activeResumeId
    return view(db, saved)
  }))
  app.put('/v1/profiles/:id', request => transaction(db => {
    const saved = workspace(db, request), id = validate(idSchema, request.params).id, resume = validate(resumeSchema, request.body)
    mergeAchievementsIntoDescription(resume.profile)
    if (resume.id !== id) throw new ApiError(400, 'resume_id_mismatch')
    const index = saved.resumes.findIndex(item => item.id === id), previous = saved.resumes[index]
    if (previous && previous.revision !== resume.revision) throw new ApiError(409, 'resume_revision_conflict')
    const confirmed = { ...resume, updatedAt: iso(), revision: previous ? previous.revision + 1 : 1 }
    if (previous) saved.resumes[index] = confirmed
    else { if (saved.resumes.length >= 50) throw new ApiError(409, 'resume_limit'); saved.resumes.push(confirmed) }
    if (!saved.activeResumeId) saved.activeResumeId = id
    return confirmed
  }))
  app.delete('/v1/profiles/:id', request => transaction(db => {
    const saved = workspace(db, request), id = validate(idSchema, request.params).id
    if (!saved.resumes.some(resume => resume.id === id)) throw new ApiError(404, 'resume_not_found')
    saved.resumes = saved.resumes.filter(resume => resume.id !== id)
    if (saved.activeResumeId === id) saved.activeResumeId = saved.resumes[0]?.id ?? null
    for (const task of db.sessions.filter(item => item.workspaceId === saved.workspaceId && item.session.resumeId === id)) {
      if (task.session.status !== 'closed') transition(task.session, 'closed', iso(), 'resume_deleted')
      delete task.snapshot; delete task.pageModel; task.actions = []
    }
    return { ok: true }
  }))
  app.get('/v1/sessions', request => transaction(db => ({ sessions: view(db, workspace(db, request)).sessions })))
  app.get('/v1/sessions/:id', request => transaction(db => {
    const saved = workspace(db, request), id = validate(idSchema, request.params).id
    const task = db.sessions.find(item => item.workspaceId === saved.workspaceId && item.session.sessionId === id)
    if (!task) throw new ApiError(404, 'session_not_found')
    return task.session
  }))
  app.post('/v1/sessions', request => transaction(db => {
    const saved = workspace(db, request), input = validate(createSessionSchema, request.body)
    if (!saved.resumes.some(resume => resume.id === input.resumeId)) throw new ApiError(404, 'resume_not_found')
    limiter.take(`install:${saved.workspaceId}:${input.installId}`, 20, now())
    const sessionId = randomUUID(), sessionToken = newToken('session'), at = iso()
    const session: AgentSession = { sessionId, status: 'created', installId: input.installId, resumeId: input.resumeId, hostname: input.hostname, pageUrl: cleanUrl(input.pageUrl, input.hostname), company: auditLabel(input.company), position: input.position, extensionVersion: input.extensionVersion, runtimeVersion: input.runtimeVersion, platform: input.platform, parser: input.parser, createdAt: at, updatedAt: at, expiresAt: new Date(now() + 3_600_000).toISOString(), events: [{ status: 'created', at, message: 'created' }] }
    db.sessions.push({ workspaceId: saved.workspaceId, tokenHash: tokenHash(sessionToken), extensionVersion: input.extensionVersion, session, actions: [], manualFieldIds: [] })
    return { sessionId, sessionToken, status: 'created' }
  }))
  app.post('/v1/sessions/:id/analyze-page', request => transaction(async db => {
    const saved = task(db, request)
    requireTransition(saved.session, 'page_analyzed')
    const skipModel = (request.query as { skipModel?: string } | undefined)?.skipModel === '1'
    const snapshot = sanitizeSnapshot(validate(pageSnapshotSchema, request.body))
    if (snapshot.page.hostname !== saved.session.hostname || snapshot.page.url !== saved.session.pageUrl) throw new ApiError(400, 'page_scope_mismatch')
    for (const field of snapshot.fields) if (!prohibited(field)) cacheOptions(db.optionCache, snapshot.page.hostname, field, field.options, now())
    try {
      const rules = analyze(snapshot)
      const mappedBefore = rules.fields.filter(field => field.canonicalPath).length
      const reused = unknownFormFallback ? reuseGenericMappings(snapshot, rules, saved.snapshot, saved.pageModel) : 0
      const unknown = new Set(rules.fields.filter(item => !item.canonicalPath).map(item => item.fieldId))
      // 新增记录时只补充首次出现或值域发生变化的未知字段，保留已经验证过的映射。
      const prior = new Map(saved.snapshot?.page.platform === 'generic' ? saved.snapshot.fields.map(field => [field.fieldId, field]) : [])
      const pending = new Set(snapshot.fields.filter(field => {
        if (!unknown.has(field.fieldId) || !field.editable || field.semanticRole || prohibited(field)) return false
        const old = prior.get(field.fieldId)
        return !old?.editable || old.label !== field.label || old.placeholder !== field.placeholder || old.sectionId !== field.sectionId ||
          old.controlType !== field.controlType || JSON.stringify(old.options) !== JSON.stringify(field.options)
      }).map(field => field.fieldId))
      const eligible = pending.size > 0
      const skipReason = !unknownFormFallback ? 'disabled' : skipModel ? 'replan' : !eligible ? 'no_eligible_fields' : undefined
      // 状态仅属于本次请求。跳过模型时不能沿用上一轮（或另一会话）的成功记录。
      const supplement = gateway.configured && !skipReason ? new ModelGateway(modelOptions) : undefined
      const model = pageModelSchema.parse(supplement ? await supplement.supplement(snapshot, rules, pending) : rules)
      saved.snapshot = snapshot; saved.pageModel = model
      if (gateway.configured) {
        const mappedAfter = model.fields.filter(field => field.canonicalPath).length
        const status = skipReason || supplement?.lastStatus || 'not_configured'
        const applied = mappedAfter - mappedBefore - reused
        const failure = !skipReason && status !== 'success'
        const workspace = db.workspaces.find(item => item.workspaceId === saved.workspaceId)
        if (workspace) workspace.diagnostics = [...workspace.diagnostics, diagnosticLogSchema.parse({
          id: randomUUID(), at: iso(), sessionId: saved.session.sessionId, hostname: saved.session.hostname,
          pageUrl: saved.session.pageUrl, pageTitle: snapshot.page.title, phase: 'analyze',
          level: failure ? 'warning' : 'info',
          code: skipReason ? 'model_supplement_skipped' : failure ? 'model_supplement_fallback' : applied ? 'model_supplement_applied' : 'model_supplement_no_change',
          message: skipReason ? `本轮跳过模型，复用 ${reused} 个字段映射` : failure ? `模型补充失败，已退回规则映射（${status}）` : `模型新增 ${applied} 个字段映射`,
          parser: saved.session.parser || 'ark-server-v1', counts: { fields: snapshot.fields.length, mapped: mappedAfter, manual: snapshot.fields.length - mappedAfter },
          details: [{ field: `mapped_before=${mappedBefore};mapped_after=${mappedAfter};reused=${reused}`, status }],
        })].slice(-500)
      }
      transition(saved.session, 'page_analyzed', iso())
      return model
    } catch (error) {
      transition(saved.session, 'analysis_failed', iso())
      return { failure: error instanceof ApiError ? error.code : 'analysis_failed' }
    }
  }).then(result => { if ('failure' in result) throw new ApiError(502, result.failure ?? 'analysis_failed'); return result }))
  app.post('/v1/sessions/:id/build-plan', request => transaction(async db => {
    const saved = task(db, request)
    requireTransition(saved.session, 'values_ready')
    const skipModel = (request.query as { skipModel?: string } | undefined)?.skipModel === '1'
    const input = validate(buildSchema, request.body)
    if (!saved.snapshot || !saved.pageModel) throw new ApiError(409, 'analysis_required')
    if (JSON.stringify(input.pageModel) !== JSON.stringify(saved.pageModel)) throw new ApiError(409, 'page_model_mismatch')
    if (input.profileContext && input.profileContext.resumeId !== saved.session.resumeId) throw new ApiError(403, 'resume_scope_mismatch')
    if (input.profileContext?.paths?.some(path => !allowedPath(path))) throw new ApiError(400, 'unsafe_profile_path')
    const owner = db.workspaces.find(item => item.workspaceId === saved.workspaceId)!
    const resume = owner.resumes.find(item => item.id === saved.session.resumeId)
    if (!resume) throw new ApiError(404, 'resume_not_found')
    try {
      // 老插件缺参或关闭覆盖时沿用原授权范围，Moka 维持原有默认覆盖行为。
      const overwriteExisting = saved.snapshot.page.platform === 'moka' || input.overwriteExisting === true
      const first = plan(saved.snapshot, saved.pageModel, resume.profile, input.position ?? saved.session.position, gateway.configured ? 'configured' : 'mock', { overwriteExisting })
      let expanded = first
      if (unknownFormFallback && !skipModel) {
        expanded = await gateway.supplementAnswers(saved.snapshot, saved.pageModel, resume.profile, expanded)
        expanded = await gateway.supplementChoices(saved.snapshot, saved.pageModel, resume.profile, expanded)
      }
      const result = fillPlanSchema.parse(expanded)
      const ledger = new Map(saved.actions.map(action => [action.actionId, action]))
      for (const { actionId, fieldId, type } of result.actions) ledger.set(actionId, { actionId, fieldId, type })
      if (ledger.size > 2000) throw new ApiError(409, 'action_limit')
      saved.actions = [...ledger.values()]
      saved.manualFieldIds = [...new Set([...saved.manualFieldIds, ...result.manualFields.map(field => field.fieldId)])]
      if (input.position !== undefined) saved.session.position = input.position
      transition(saved.session, 'values_ready', iso())
      return result
    } catch {
      transition(saved.session, 'answer_failed', iso())
      return { failure: 'answer_failed' }
    }
  }).then(result => { if ('failure' in result) throw new ApiError(502, result.failure ?? 'answer_failed'); return result }))
  app.post('/v1/sessions/:id/client-plan', request => transaction(db => {
    const saved = task(db, request), input = validate(clientPlanSchema, request.body)
    if (!saved.snapshot) throw new ApiError(409, 'analysis_required')
    if (!['page_analyzed', 'values_ready'].includes(saved.session.status)) throw new ApiError(409, 'invalid_session_state')
    if (saved.session.extensionVersion !== input.runtimeVersion) throw new ApiError(409, 'runtime_version_mismatch')
    if (new Set(input.actions.map(action => action.actionId)).size !== input.actions.length) throw new ApiError(400, 'duplicate_plan_action')
    if (new Set(input.manualFieldIds).size !== input.manualFieldIds.length) throw new ApiError(400, 'duplicate_manual_field')
    const fieldsById = new Map(saved.snapshot.fields.map(field => [field.fieldId, field]))
    const addButtonIds = new Set(saved.snapshot.repeatableGroups.map(group => group.addButtonId).filter((id): id is string => !!id))
    for (const action of input.actions) {
      const actionField = fieldsById.get(action.fieldId)
      const validAdd = action.type === 'add_record' && addButtonIds.has(action.fieldId)
      if (!actionField && !validAdd) throw new ApiError(400, 'invalid_plan_field')
      if (actionField && prohibited(actionField)) throw new ApiError(400, 'invalid_plan_field')
    }
    for (const fieldId of input.manualFieldIds) if (!fieldsById.has(fieldId)) throw new ApiError(400, 'invalid_manual_field')
    if (input.manualFieldIds.some(fieldId => input.actions.some(action => action.fieldId === fieldId))) throw new ApiError(400, 'plan_field_conflict')
    const ledger = new Map(saved.actions.map(action => [action.actionId, action]))
    for (const action of input.actions) ledger.set(action.actionId, action)
    if (ledger.size > 2000) throw new ApiError(409, 'action_limit')
    saved.actions = [...ledger.values()]
    saved.manualFieldIds = [...new Set([...saved.manualFieldIds, ...input.manualFieldIds])]
    saved.session.runtimeVersion = input.runtimeVersion
    saved.session.platform = input.platform
    saved.session.parser = input.parser
    if (saved.session.status === 'page_analyzed') transition(saved.session, 'values_ready', iso(), 'client_plan_registered')
    else saved.session.updatedAt = iso()
    return { status: saved.session.status, runtimeVersion: saved.session.runtimeVersion, platform: saved.session.platform, parser: saved.session.parser }
  }))
  app.post('/v1/sessions/:id/client-event', request => transaction(db => {
    const saved = task(db, request), input = validate(eventSchema, request.body)
    const next: AgentSession['status'] = input.event === 'started' ? 'client_filling' : input.event === 'filled' ? 'closed' : input.event === 'timeout' ? 'client_timeout' : 'closed'
    if (input.event === 'filled' && !['client_filling', 'closed'].includes(saved.session.status)) throw new ApiError(409, 'invalid_session_state')
    if (input.event !== 'filled' && (input.results || input.summary || input.coverage)) throw new ApiError(400, 'results_only_on_filled')
    if (input.event === 'filled') {
      if (saved.session.status === 'closed') return saved.session
      const results = input.results ?? []
      if (new Set(results.map(result => result.actionId)).size !== results.length) throw new ApiError(400, 'duplicate_result')
      for (const result of results) {
        const binding = saved.actions.find(action => action.actionId === result.actionId && action.fieldId === result.fieldId)
        const manual = result.status === 'manual' && saved.manualFieldIds.includes(result.fieldId)
        if (!binding && !manual) throw new ApiError(400, 'unknown_result_action')
        if (result.status === 'filled' && !result.verified) throw new ApiError(400, 'unverified_filled_result')
      }
      const byField = new Map<string, typeof results>()
      for (const result of results) byField.set(result.fieldId, [...byField.get(result.fieldId) || [], result])
      for (const duplicates of byField.values()) if (duplicates.length > 1 && !duplicates.every(result => saved.actions.some(action => action.actionId === result.actionId && action.fieldId === result.fieldId && (action.type === 'add_record' || !action.type && saved.snapshot?.repeatableGroups.some(group => group.addButtonId === action.fieldId))))) throw new ApiError(400, 'duplicate_field_result')
      const summary = { filled: 0, failed: 0, manual: 0, skipped: 0 }
      for (const result of results) summary[result.status]++
      if (input.summary) {

        if (input.summary.filled !== summary.filled || input.summary.failed !== summary.failed || input.summary.skipped !== summary.skipped || input.summary.manual < summary.manual || input.summary.manual > saved.manualFieldIds.length + results.filter(result => result.status === 'manual' && saved.actions.some(action => action.actionId === result.actionId)).length) throw new ApiError(400, 'summary_mismatch')
        summary.manual = input.summary.manual
      }
      const coverage = calculateFieldCoverage(saved.snapshot?.fields || [], results)
      if (input.coverage && JSON.stringify(input.coverage) !== JSON.stringify(coverage)) throw new ApiError(400, 'coverage_mismatch')
      requireTransition(saved.session, next)
      saved.session.summary = summary
      saved.session.coverage = coverage
      saved.session.results = results.map(result => ({ actionId: saved.actions.some(action => action.actionId === result.actionId) ? result.actionId : `manual_${result.fieldId}`, fieldId: result.fieldId, status: result.status, verified: result.verified, label: auditLabel(saved.snapshot?.fields.find(field => field.fieldId === result.fieldId)?.label ?? 'repeat_record'), ...(result.reason ? { reason: result.status === 'filled' ? 'verified' : /^[a-z][a-z0-9_:-]{0,119}$/.test(result.reason) ? result.reason : 'client_reported' } : {}) }))
    }
    if (saved.session.status === next && ['client_filling', 'closed', 'client_timeout'].includes(next)) return saved.session
    requireTransition(saved.session, next)
    transition(saved.session, next, iso())
    if (next === 'closed') { delete saved.snapshot; delete saved.pageModel; saved.actions = [] }
    return saved.session
  }))
  app.post('/v1/sessions/:id/popup-decision', request => transaction(async db => {
    const saved = task(db, request), input = validate(popupSchema, request.body)
    if (!['values_ready', 'client_filling'].includes(saved.session.status)) throw new ApiError(409, 'invalid_session_state')
    const field = saved.snapshot?.fields.find(item => item.fieldId === input.fieldId), mapping = saved.pageModel?.fields.find(item => item.fieldId === input.fieldId)
    if (!field || !mapping || prohibited(field) || !['popup', 'cascade', 'search_select'].includes(field.controlType)) throw new ApiError(400, 'invalid_popup_field')
    if (new Set(input.options.map(option => option.id)).size !== input.options.length) throw new ApiError(400, 'duplicate_option_id')
    cacheOptions(db.optionCache, saved.session.hostname, field, input.options, now())
    const owner = db.workspaces.find(item => item.workspaceId === saved.workspaceId)!, resume = owner.resumes.find(item => item.id === saved.session.resumeId)
    if (!resume) throw new ApiError(404, 'resume_not_found')
    let value: unknown = mapping.canonicalPath ? fact(resume.profile, mapping.canonicalPath, mapping.recordIndex) : undefined
    if (!value) return { optionId: null }
    if (typeof value === 'object') value = Object.values(value).filter(Boolean)
    const offered = chooseOption(input.options, value as string | string[])
    if (offered) return { optionId: offered.id, ...(Array.isArray(value) ? { path: value } : offered.path ? { path: offered.path } : {}) }
    if (unknownFormFallback) {
      const optionId = await gateway.choosePopupOption(field, value as string | string[], input.options)
      if (optionId) return { optionId, ...(Array.isArray(value) ? { path: value } : {}) }
    }
    return { optionId: null }
  }))
  return app
}
