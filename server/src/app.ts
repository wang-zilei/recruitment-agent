/** 文件作用：服务端模块，负责请求校验、任务编排和受限业务结果。 */
import Fastify, { type FastifyInstance, type FastifyRequest } from 'fastify'
import { resolve } from 'node:path'
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { diagnosticLogSchema, fieldResultSchema, fillPlanSchema, learningSnapshotSchema, optionSchema, pageModelSchema, pageSnapshotSchema, profileContextSchema, resumeSchema, summarySchema, type AgentSession, type Workspace } from '@recruitment/contracts'
import { analyze, chooseOption, fact, plan } from './planner.js'
import { applyCandidate, learn, learningDigest } from './learning.js'
import { ModelGateway, type ModelOptions } from './model.js'
import { allowedPath, ApiError, auditLabel, cleanUrl, Limiter, newToken, prohibited, sanitizeSnapshot, tokenHash, tokenMatches, validate } from './security.js'
import { JsonStore, prune, type Database, type SavedSession, type SavedWorkspace } from './store.js'
import { requireTransition, transition } from './state.js'
import { cacheOptions } from './knowledge.js'
import { fieldCatalog, derivedFields, platformFieldMappings, FIELD_CATALOG_VERSION } from '@recruitment/profile'

export type AppOptions = {
  dataFile?: string; webOrigin?: string; extensionOrigins?: string[]; now?: () => number;
  model?: ModelOptions; unknownFormFallback?: boolean; rateLimit?: number; audit?: (entry: { event: string; status: number }) => void
}
const idSchema = z.object({ id: z.string().min(1).max(200) }).strict()
const createSessionSchema = z.object({ installId: z.string().min(1).max(200), extensionVersion: z.string().min(1).max(100), hostname: z.string().min(1).max(300), pageUrl: z.string().max(2000), company: z.string().max(300), position: z.string().max(300), resumeId: z.string().min(1).max(200) }).strict()
const buildSchema = z.object({ pageModel: pageModelSchema, profileContext: profileContextSchema.optional(), company: z.string().max(300).optional(), position: z.string().max(300).optional() }).strict()
const eventSchema = z.object({ event: z.enum(['started', 'filled', 'timeout', 'closed']), summary: summarySchema.optional(), results: z.array(fieldResultSchema).max(2000).optional() }).strict()
const popupSchema = z.object({ fieldId: z.string().min(1).max(200), value: z.union([z.string().max(12000), z.array(z.string().max(300)).max(3)]), options: z.array(optionSchema).max(500) }).strict()
const memoryPatchSchema = z.object({ status: z.enum(['confirmed', 'rejected']), applyToProfile: z.boolean().optional() }).strict()
const diagnosticInputSchema = diagnosticLogSchema.omit({ id: true }).extend({ id: z.string().optional() }).strict()


export function buildApp(options: AppOptions = {}): FastifyInstance {
  const app = Fastify({ logger: false, bodyLimit: 1_048_576, requestTimeout: 15_000, routerOptions: { ignoreTrailingSlash: true } })
  const store = new JsonStore(options.dataFile ?? resolve('server/data/state.json'))
  const now = options.now ?? Date.now
  const gateway = new ModelGateway(options.model ?? {
    baseUrl: process.env.MODEL_BASE_URL, key: process.env.MODEL_KEY ?? process.env.MODEL_API_KEY, name: process.env.MODEL_NAME,
  })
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
    return { resumes: saved.resumes, activeResumeId: saved.activeResumeId, candidates: saved.candidates, sessions: db.sessions.filter(item => item.workspaceId === saved.workspaceId).map(item => item.session), diagnostics: saved.diagnostics }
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
      db.workspaces.push({ workspaceId, tokenHash: tokenHash(token), createdAt: iso(), resumes: [], activeResumeId: null, candidates: [], diagnostics: [] })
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
    saved.candidates = saved.candidates.filter(candidate => candidate.resumeId !== id)
    if (saved.activeResumeId === id) saved.activeResumeId = saved.resumes[0]?.id ?? null
    for (const task of db.sessions.filter(item => item.workspaceId === saved.workspaceId && item.session.resumeId === id)) {
      if (task.session.status !== 'closed') transition(task.session, 'closed', iso(), 'resume_deleted')
      task.candidateTargets = {}; delete task.snapshot; delete task.pageModel; task.actions = []
    }
    return { ok: true }
  }))
  app.get('/v1/memories', request => transaction(db => ({ candidates: workspace(db, request).candidates })))
  app.patch('/v1/memories/:id', request => transaction(db => {
    const saved = workspace(db, request), id = validate(idSchema, request.params).id, input = validate(memoryPatchSchema, request.body)
    const candidate = saved.candidates.find(item => item.id === id)
    if (!candidate) throw new ApiError(404, 'candidate_not_found')
    if (input.status === 'rejected' && input.applyToProfile) throw new ApiError(400, 'rejected_cannot_apply')
    if (candidate.status === 'rejected' && input.status !== 'rejected') throw new ApiError(409, 'candidate_already_rejected')
    if (candidate.status === 'confirmed' && input.status === 'rejected') throw new ApiError(409, 'candidate_already_confirmed')
    let resume
    if (input.status === 'confirmed' && input.applyToProfile) {
      const index = saved.resumes.findIndex(item => item.id === candidate.resumeId)
      if (index < 0) throw new ApiError(404, 'resume_not_found')
      const task = db.sessions.find(item => item.workspaceId === saved.workspaceId && item.session.sessionId === candidate.sessionId)
      const current = saved.resumes[index]
      if (candidate.status === 'confirmed' && candidate.profilePath && task?.candidateTargets[id]) {

        const target = task.candidateTargets[id]
        if (target.applied) return { candidate, resume: current }
      }
      resume = applyCandidate(candidate, task, current, iso()); saved.resumes[index] = resume
      if (task) task.candidateTargets[id].applied = true
    }
    candidate.status = input.status
    return { candidate, ...(resume ? { resume } : {}) }
  }))
  app.delete('/v1/memories/:id', request => transaction(db => {
    const saved = workspace(db, request), id = validate(idSchema, request.params).id
    if (!saved.candidates.some(candidate => candidate.id === id)) throw new ApiError(404, 'candidate_not_found')
    saved.candidates = saved.candidates.filter(candidate => candidate.id !== id)
    for (const task of db.sessions.filter(item => item.workspaceId === saved.workspaceId)) delete task.candidateTargets[id]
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
    const session: AgentSession = { sessionId, status: 'created', installId: input.installId, resumeId: input.resumeId, hostname: input.hostname, pageUrl: cleanUrl(input.pageUrl, input.hostname), company: auditLabel(input.company), position: input.position, createdAt: at, updatedAt: at, expiresAt: new Date(now() + 3_600_000).toISOString(), events: [{ status: 'created', at, message: 'created' }] }
    db.sessions.push({ workspaceId: saved.workspaceId, tokenHash: tokenHash(sessionToken), extensionVersion: input.extensionVersion, session, actions: [], manualFieldIds: [], candidateTargets: {} })
    return { sessionId, sessionToken, status: 'created' }
  }))
  app.post('/v1/sessions/:id/analyze-page', request => transaction(async db => {
    const saved = task(db, request)
    requireTransition(saved.session, 'page_analyzed')
    const snapshot = sanitizeSnapshot(validate(pageSnapshotSchema, request.body))
    if (snapshot.page.hostname !== saved.session.hostname || snapshot.page.url !== saved.session.pageUrl) throw new ApiError(400, 'page_scope_mismatch')
    for (const field of snapshot.fields) if (!prohibited(field)) cacheOptions(db.optionCache, snapshot.page.hostname, field, field.options, now())
    try {
      const rules = analyze(snapshot)
      const model = pageModelSchema.parse(options.unknownFormFallback === true ? await gateway.supplement(snapshot, rules) : rules)
      saved.snapshot = snapshot; saved.pageModel = model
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
    const input = validate(buildSchema, request.body)
    if (!saved.snapshot || !saved.pageModel) throw new ApiError(409, 'analysis_required')
    if (JSON.stringify(input.pageModel) !== JSON.stringify(saved.pageModel)) throw new ApiError(409, 'page_model_mismatch')
    if (input.profileContext && input.profileContext.resumeId !== saved.session.resumeId) throw new ApiError(403, 'resume_scope_mismatch')
    if (input.profileContext?.paths?.some(path => !allowedPath(path))) throw new ApiError(400, 'unsafe_profile_path')
    const owner = db.workspaces.find(item => item.workspaceId === saved.workspaceId)!
    const resume = owner.resumes.find(item => item.id === saved.session.resumeId)
    if (!resume) throw new ApiError(404, 'resume_not_found')
    try {
      const first = plan(saved.snapshot, saved.pageModel, resume.profile, input.position ?? saved.session.position, owner.candidates.filter(candidate => candidate.resumeId === resume.id), gateway.configured ? 'configured' : 'mock')
      const result = fillPlanSchema.parse(first)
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
  app.post('/v1/sessions/:id/client-event', request => transaction(db => {
    const saved = task(db, request), input = validate(eventSchema, request.body)
    const next: AgentSession['status'] = input.event === 'started' ? 'client_filling' : input.event === 'filled' ? 'learning' : input.event === 'timeout' ? 'client_timeout' : 'closed'
    if (input.event !== 'filled' && (input.results || input.summary)) throw new ApiError(400, 'results_only_on_filled')
    if (input.event === 'filled') {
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
      if (saved.session.status === 'learning') return saved.session
      requireTransition(saved.session, next)
      saved.session.summary = summary
      saved.session.results = results.map(result => ({ actionId: saved.actions.some(action => action.actionId === result.actionId) ? result.actionId : `manual_${result.fieldId}`, fieldId: result.fieldId, status: result.status, verified: result.verified, label: auditLabel(saved.snapshot?.fields.find(field => field.fieldId === result.fieldId)?.label ?? 'repeat_record'), ...(result.reason ? { reason: result.status === 'filled' ? 'verified' : 'client_reported' } : {}) }))
    }
    if (saved.session.status === next && ['client_filling', 'closed', 'client_timeout'].includes(next)) return saved.session
    requireTransition(saved.session, next)
    transition(saved.session, next, iso())
    if (next === 'closed') { delete saved.snapshot; delete saved.pageModel; saved.actions = [] }
    return saved.session
  }))
  app.post('/v1/sessions/:id/popup-decision', request => transaction(db => {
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
    return offered ? { optionId: offered.id, ...(Array.isArray(value) ? { path: value } : offered.path ? { path: offered.path } : {}) } : { optionId: null }
  }))
  app.post('/v1/sessions/:id/learning-snapshot', request => transaction(db => {
    const saved = task(db, request), input = validate(learningSnapshotSchema, request.body), digest = learningDigest(input)
    if (saved.session.status === 'closed' && saved.learningDigest === digest) {
      const owner = db.workspaces.find(item => item.workspaceId === saved.workspaceId)!
      return { candidates: owner.candidates.filter(candidate => saved.learningCandidateIds?.includes(candidate.id)), status: 'closed' }
    }
    if (saved.session.status !== 'learning') throw new ApiError(409, 'invalid_session_state')
    const owner = db.workspaces.find(item => item.workspaceId === saved.workspaceId)!, resume = owner.resumes.find(item => item.id === saved.session.resumeId)
    if (!resume) throw new ApiError(404, 'resume_not_found')
    let candidates
    try { candidates = learn(saved, resume, input, iso()) }
    catch (error) {
      if (error instanceof ApiError) throw error
      transition(saved.session, 'learning_failed', iso())
      return { failure: 'learning_failed' }
    }
    if (owner.candidates.length + candidates.length > 5000) throw new ApiError(409, 'candidate_limit')
    owner.candidates.push(...candidates); saved.learningDigest = digest; saved.learningCandidateIds = candidates.map(candidate => candidate.id)
    transition(saved.session, 'closed', iso(), 'learning_candidates_saved')
    delete saved.snapshot; delete saved.pageModel; saved.actions = []
    return { candidates, status: 'closed' }
  }).then(result => { if ('failure' in result) throw new ApiError(502, result.failure ?? 'learning_failed'); return result }))
  return app
}
