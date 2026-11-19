/** 文件作用：浏览器插件模块，负责招聘页面识别、结构采集、本地填写和学习队列。 */
import { fillPlanSchema, type DiagnosticLog, type FieldResult, type FillSummary, type LearningSnapshot, type PageSnapshot, type Resume } from '@recruitment/contracts'
import { PageCapture } from './capture'
import { ClientError, VERSION, type RuntimeLog, type RuntimeTransport, type SessionInput, type WorkspaceCache } from './client'
import { detectPage, watchDetection, type Detection } from './detector'
import { ownerWindow, type ScanRoot } from './dom'
import { FormExecutor } from './executor'
import { LearningObserver } from './learning'
import { planOffline } from './planner'
import { legacyEngine, legacyResults } from './legacy'

function detectRuntime(root: ScanRoot): Detection {
  const legacy = legacyEngine(root)
  if (legacy) {
    const page = legacy.detect()
    return { eligible: !!page.fillable, reason: page.reason || (page.fillable ? 'legacy_form' : 'legacy_not_ready'), recognized: page.recognizedFields?.length || 0, controls: page.controls || 0 }
  }
  return detectPage(root)
}

export type RuntimeStatus = 'loading' | 'unconnected' | 'ready' | 'preparing' | 'analyzing' | 'filling' | 'learning' | 'stopping' | 'closed' | 'failed'
export type RuntimeState = {
  status: RuntimeStatus; sessionId: string | null; connected: boolean; offline: boolean; eligible: boolean; detection: Detection;
  resumes: { id: string; name: string; revision: number }[]; activeResumeId: string | null; company: string; position: string;
  progress: { completed: number; total: number }; summary: FillSummary; results: FieldResult[]; repeatResults: FieldResult[];
  log: RuntimeLog[]; learning: { changes: number; pending: boolean }; reason?: string; mode: 'rules' | 'mock' | 'configured';
}
const zeroSummary = (): FillSummary => ({ filled: 0, failed: 0, manual: 0, skipped: 0 })


export function summarize(results: FieldResult[]): FillSummary {
  const summary = zeroSummary()
  for (const result of results) summary[result.status]++
  return summary
}


export class RecruitmentRuntime {
  readonly captureEngine: PageCapture
  private workspace?: WorkspaceCache
  private selectedResumeId?: string
  private observer?: LearningObserver
  private learningStarted = false
  private unwatch?: () => void
  private disposed = false
  private busy = false
  private operation?: AbortController
  private destroying?: Promise<void>
  private diagnostics: DiagnosticLog[] = []
  private closingSessions = new Map<string, Promise<void>>()
  private listeners = new Set<(state: RuntimeState) => void>()
  private input?: SessionInput
  private state: RuntimeState
  constructor(readonly root: ScanRoot, readonly transport: RuntimeTransport) {
    this.captureEngine = new PageCapture(root)
    const detection = detectRuntime(root)
    const document = root.nodeType === 9 ? root as Document : root.ownerDocument!
    this.state = { status: 'loading', sessionId: null, connected: false, offline: false, eligible: detection.eligible, detection, resumes: [], activeResumeId: null, company: '', position: document.title.match(/([^·|]+)(?:申请表|招聘)/)?.[1]?.trim() || '', progress: { completed: 0, total: 0 }, summary: zeroSummary(), results: [], repeatResults: [], log: [], learning: { changes: 0, pending: false }, mode: 'rules' }
  }


  async init(): Promise<void> {
    if (this.disposed || this.unwatch) return
    this.unwatch = watchDetection(this.root, detection => this.update({ detection, eligible: detection.eligible }))
    if (this.disposed) { this.unwatch(); this.unwatch = undefined; return }
    await this.refresh()
  }

  async refresh(): Promise<void> {
    if (this.disposed) return
    try {
      const workspace = await this.transport.loadWorkspace()
      if (this.disposed) return
      this.workspace = workspace
      const { resumes, activeResumeId, connected, offline, reason } = this.workspace
      if (this.selectedResumeId && !resumes.some(resume => resume.id === this.selectedResumeId)) this.selectedResumeId = undefined
      const selected = this.selectedResumeId || activeResumeId
      this.update({ resumes: resumes.map(({ id, name, revision }) => ({ id, name, revision })), activeResumeId: resumes.some(resume => resume.id === selected) ? selected : resumes[0]?.id || null, connected, offline, reason, ...(!this.busy && !['learning', 'stopping'].includes(this.state.status) ? { status: resumes.length ? 'ready' : 'unconnected' } : {}) })
    } catch {
      if (this.disposed) return
      const cached = !!this.workspace?.resumes.length
      this.update({ connected: false, offline: cached, reason: 'extension_unavailable', ...(!this.busy && !['learning', 'stopping'].includes(this.state.status) ? { status: cached ? 'ready' : 'unconnected' } : {}) })
    }
  }

  getState(): RuntimeState { return structuredClone(this.state) }

  subscribe(listener: (state: RuntimeState) => void): () => void { if (!this.disposed) this.listeners.add(listener); listener(this.getState()); return () => { this.listeners.delete(listener) } }

  capture() { return this.captureEngine.capture() }

  async configure(input: { resumeId?: string; company?: string; position?: string }): Promise<void> {
    if (this.disposed || this.operation || this.busy || ['learning', 'stopping'].includes(this.state.status)) return
    if (input.resumeId) {
      if (!this.workspace?.resumes.some(resume => resume.id === input.resumeId)) throw new ClientError('resume_not_cached')
      await this.transport.selectResume(input.resumeId)
      if (this.disposed) return
      this.selectedResumeId = input.resumeId
      this.update({ activeResumeId: input.resumeId })
    }
    this.update({ ...(input.company !== undefined ? { company: input.company.slice(0, 300) } : {}), ...(input.position !== undefined ? { position: input.position.slice(0, 300) } : {}) })
  }


  startFill(): Promise<RuntimeState> {
    if (this.disposed || this.operation || this.busy || ['learning', 'stopping'].includes(this.state.status)) return Promise.resolve(this.getState())
    const operation = new AbortController()
    this.operation = operation
    return this.fill(operation.signal).finally(() => { if (this.operation === operation) this.operation = undefined; this.busy = false })
  }

  private async fill(signal: AbortSignal): Promise<RuntimeState> {
    await this.refresh()
    if (signal.aborted || this.disposed) return this.getState()
    const legacy = legacyEngine(this.root)
    if (legacy) {
      const page = legacy.detect()
      this.addDiagnostic({ phase: 'detect', level: page.fillable ? 'info' : 'warning', code: page.reason || (page.fillable ? 'legacy_form_detected' : 'legacy_form_not_ready'), message: page.fillable ? '旧版解析引擎已识别当前页面' : '旧版解析引擎未确认当前页面可填写', adapter: page.adapter || 'legacy-form-engine', parser: 'legacy-v1', counts: { controls: page.controls, fields: page.recognizedFields?.length } })
      const resume = this.workspace?.resumes.find(item => item.id === this.state.activeResumeId)
      if (!page.fillable || !resume) { this.update({ reason: !resume ? 'no_confirmed_resume' : page.reason || 'not_recruitment_form' }); return this.getState() }
      const captured = legacy.capture({ page, allowResumePage: true })
      this.addDiagnostic({ phase: 'capture', level: captured.ok ? 'info' : 'error', code: captured.reason || (captured.ok ? 'legacy_capture_succeeded' : 'legacy_capture_failed'), message: captured.ok ? '旧版解析引擎已完成页面采集' : '旧版解析引擎未采集到可用字段', adapter: page.adapter || 'legacy-form-engine', parser: 'legacy-v1', counts: { controls: page.controls, fields: captured.summary?.fields, mapped: captured.summary?.mapped }, details: (captured.capture?.records || []).map(record => ({ field: record.sourceLabel, status: record.status, recordIndex: record.recordIndex })) })
      if (!captured.ok) { this.update({ reason: captured.reason || 'capture_failed', status: 'failed' }); await this.recordLog(); return this.getState() }
      this.update({ status: 'filling', mode: 'rules', progress: { completed: 0, total: captured.summary?.fields || 0 } })
      try {
        const result = await legacy.fill(resume.profile)
        const converted = legacyResults(result)
        this.addDiagnostic({ phase: 'readback', level: result.ok ? 'info' : 'warning', code: result.reason || (result.ok ? 'legacy_fill_succeeded' : 'legacy_fill_partial'), message: result.ok ? '旧版解析引擎填写完成，已返回逐字段报告' : '旧版解析引擎填写完成，但存在待复核或失败字段', adapter: page.adapter || 'legacy-form-engine', parser: 'legacy-v1', counts: { filled: converted.summary.filled, failed: converted.summary.failed, manual: converted.summary.manual, skipped: converted.summary.skipped }, details: (result.report || []).map(item => ({ field: item.field || 'unknown', status: item.status || 'unknown', reason: item.reason, recordIndex: item.recordIndex })) })
        this.update({ status: 'closed', results: converted.results, summary: converted.summary, progress: { completed: converted.results.length, total: converted.results.length } })
        await this.recordLog()
      } catch (error) {
        this.addDiagnostic({ phase: 'fill', level: 'error', code: 'legacy_fill_exception', message: error instanceof Error ? error.message : '旧版解析引擎执行异常', adapter: page.adapter || 'legacy-form-engine', parser: 'legacy-v1' })
        this.update({ status: 'failed', reason: 'legacy_fill_exception' }); await this.recordLog()
      }
      return this.getState()
    }
    const detection = detectRuntime(this.root)
    this.addDiagnostic({ phase: 'detect', level: detection.eligible ? 'info' : 'warning', code: detection.reason, message: detection.eligible ? '页面已识别为可填写表单' : '页面未达到可填写条件', parser: 'native-v1', counts: { controls: detection.controls, fields: detection.recognized } })
    const resume = this.workspace?.resumes.find(item => item.id === this.state.activeResumeId)
    if (!detection.eligible || !resume) { this.addDiagnostic({ phase: 'detect', level: 'warning', code: !resume ? 'no_confirmed_resume' : 'not_recruitment_form', message: !resume ? '没有可用的确认简历' : '当前页面不是可填写招聘表单', parser: 'native-v1' }); this.update({ reason: !resume ? 'no_confirmed_resume' : 'not_recruitment_form' }); return this.getState() }
    this.busy = true
    this.observer = undefined
    this.learningStarted = false
    this.update({ status: 'preparing', sessionId: null, reason: undefined, summary: zeroSummary(), progress: { completed: 0, total: 0 }, results: [], repeatResults: [], learning: { changes: 0, pending: false } })
    if (signal.aborted || this.disposed) return this.getState()
    const first = this.captureEngine.capture()
    this.input = { installId: this.workspace!.installId, extensionVersion: VERSION, hostname: first.page.hostname, pageUrl: first.page.url, company: this.state.company, position: this.state.position, resumeId: resume.id }
    const executor = new FormExecutor(this.captureEngine, (fieldId, value, options) => {
      if (signal.aborted || this.disposed || !this.state.sessionId || !this.state.connected) return Promise.resolve({ optionId: null })
      return this.transport.popup(this.state.sessionId, fieldId, value, options)
    })
    try {

      const repeats = await executor.ensureRecords(resume.profile, signal)
      this.update({ repeatResults: repeats })
      if (signal.aborted || this.disposed) return this.getState()
      this.update({ status: 'analyzing' })
      if (signal.aborted || this.disposed) return this.getState()
      const snapshot = this.captureEngine.capture()
      this.addDiagnostic({ phase: 'capture', level: 'info', code: 'snapshot_captured', message: '已完成当前页面结构采集', parser: 'native-v1', counts: { fields: snapshot.fields.length, mapped: snapshot.fields.filter(field => field.editable).length } })
      let plan = planOffline(snapshot, resume.profile, this.state.position)
      if (this.state.connected) {
        try {
          const sessionId = await this.transport.createSession(this.input)
          this.update({ sessionId })
          if (signal.aborted || this.disposed) { await this.closeSession(sessionId); return this.getState() }
          const model = await this.transport.analyze(sessionId, snapshot)
          this.addDiagnostic({ phase: 'analyze', level: 'info', code: 'page_analyzed', message: '服务端页面分析完成', parser: 'native-v1', counts: { fields: model.fields.length, mapped: model.fields.filter(field => !!field.canonicalPath).length } })
          if (signal.aborted || this.disposed) return this.getState()
          const remotePlan = await this.transport.plan(sessionId, model, this.state.company, this.state.position)
          this.addDiagnostic({ phase: 'plan', level: 'info', code: 'fill_plan_ready', message: '填写计划已生成', parser: 'native-v1', counts: { fields: remotePlan.actions.length, manual: remotePlan.manualFields.length } })
          if (signal.aborted || this.disposed) return this.getState()
          plan = fillPlanSchema.parse(remotePlan)
          await this.transport.event(sessionId, { event: 'started' })
          if (signal.aborted || this.disposed) return this.getState()
        } catch (error) {
          if (signal.aborted || this.disposed) return this.getState()
          this.update({ offline: true, connected: false, reason: error instanceof ClientError && error.status === 401 ? 'reconnect_required' : 'offline_cached_plan' })
          if (this.state.sessionId) void this.closeSession(this.state.sessionId)
          this.update({ sessionId: null })

          plan = planOffline(snapshot, resume.profile, this.state.position)
        }
      }
      if (signal.aborted || this.disposed) return this.getState()
      const unique = new Set<string>()
      plan.actions = plan.actions.filter(action => {
        if (unique.has(action.actionId)) return false
        unique.add(action.actionId)
        return true
      })
      this.update({ status: 'filling', mode: plan.modelMode, progress: { completed: 0, total: plan.actions.length } })
      const results = await executor.execute(plan, (result, completed) => this.update({ progress: { completed, total: plan.actions.length }, results: [...this.state.results, result], summary: summarize([...this.state.results, result]) }), signal)
      this.addDiagnostic({ phase: 'readback', level: results.some(result => result.status === 'failed') ? 'warning' : 'info', code: results.some(result => result.status === 'failed') ? 'field_readback_partial' : 'field_readback_success', message: '字段执行与回读已完成', parser: 'native-v1', counts: summarize(results), details: results.map(result => ({ field: result.label || result.fieldId, status: result.status, reason: result.reason })) })
      if (signal.aborted || this.disposed) return this.getState()
      const actionFields = new Set(plan.actions.map(action => action.fieldId))
      for (const manual of plan.manualFields) {
        if (actionFields.has(manual.fieldId)) continue
        results.push({ actionId: `manual:${manual.fieldId}`, fieldId: manual.fieldId, status: 'manual', reason: manual.reason, verified: false, label: this.captureEngine.resolve(manual.fieldId)?.field.label })
        actionFields.add(manual.fieldId)
      }
      const summary = summarize(results)
      const postFillBaseline = this.captureEngine.capture(true)
      this.update({ results, summary })
      if (signal.aborted || this.disposed) return this.getState()
      if (this.state.sessionId && this.state.connected) {
        try { await this.transport.event(this.state.sessionId, { event: 'filled', results, summary }) }
        catch (error) { this.update({ learning: { changes: 0, pending: true }, reason: error instanceof ClientError && error.status === 401 ? 'session_expired_reconnect_required' : 'filled_event_pending' }) }
      }
      if (signal.aborted || this.disposed) return this.getState()
      this.beginLearning(resume, postFillBaseline, signal)
      if (signal.aborted || this.disposed) return this.getState()
      this.update({ status: 'learning' })
      await this.recordLog()
    } catch (error) {
      if (!signal.aborted && !this.disposed) { this.addDiagnostic({ phase: 'transport', level: 'error', code: 'runtime_failed', message: error instanceof Error ? error.message : '运行时执行异常', parser: 'native-v1' }); this.update({ status: 'failed', reason: 'runtime_failed' }); await this.recordLog().catch(() => {}) }
    } finally {
      if ((signal.aborted || this.disposed) && this.state.sessionId && !this.learningStarted) await this.closeSession(this.state.sessionId)
    }
    return this.getState()
  }


  async stopLearning(reason: LearningSnapshot['reason'] = 'stop'): Promise<RuntimeState> {
    if (!this.observer || this.state.status !== 'learning') return this.getState()
    this.update({ status: 'stopping' })
    try { await this.observer.stop(reason); this.update({ status: 'closed' }) }
    catch { this.update({ status: 'closed', learning: { ...this.state.learning, pending: true }, reason: 'learning_queue_unavailable' }) }
    await this.recordLog().catch(() => {})
    return this.getState()
  }

  destroy(): Promise<void> {
    if (this.destroying) return this.destroying
    this.disposed = true
    this.operation?.abort()
    this.unwatch?.()
    this.unwatch = undefined
    this.listeners.clear()
    this.destroying = this.finishDestroy()
    return this.destroying
  }
  private async finishDestroy(): Promise<void> {
    if (this.observer) {

      this.update({ status: 'stopping' })
      try { await this.observer.stop('close') }
      catch { this.update({ learning: { ...this.state.learning, pending: true }, reason: 'learning_queue_unavailable' }) }
      this.observer = undefined
    }
    this.update({ status: 'closed', ...(this.busy || this.operation ? { reason: 'operation_cancelled' } : {}) })
    if (this.state.sessionId && !this.learningStarted) await this.closeSession(this.state.sessionId)
    await this.recordLog().catch(() => {})
  }
  private closeSession(sessionId: string): Promise<void> {
    const pending = this.closingSessions.get(sessionId)
    if (pending) return pending
    const closing = this.transport.event(sessionId, { event: 'closed' }).catch(() => { this.update({ reason: 'session_close_pending' }) })
    this.closingSessions.set(sessionId, closing)
    return closing
  }
  private beginLearning(resume: Resume, postFillBaseline: PageSnapshot, signal: AbortSignal) {
    if (signal.aborted || this.disposed) return
    const sessionId = this.state.sessionId
    const input = this.input
    const deliver = async (snapshot: LearningSnapshot, ended: boolean) => {
      const delivery = await this.transport.learning(sessionId, snapshot, ended, input)
      if (ended) this.update({ status: 'closed', learning: { ...this.state.learning, pending: delivery.pending }, ...(delivery.reason ? { reason: delivery.reason } : {}) })
    }
    this.observer = new LearningObserver(this.captureEngine, resume.id, snapshot => deliver(snapshot, false), snapshot => deliver(snapshot, true), changes => this.update({ learning: { ...this.state.learning, changes } }))
    this.learningStarted = true
    this.observer.start(postFillBaseline)
  }
  private async recordLog() {
    const document = this.root.nodeType === 9 ? this.root as Document : this.root.ownerDocument!
    const log: RuntimeLog = { at: new Date().toISOString(), sessionId: this.state.sessionId, hostname: ownerWindow(this.root).location.hostname, status: this.state.status, summary: this.state.summary, results: this.state.results, diagnostics: this.diagnostics.splice(0) }
    this.update({ log: [...this.state.log, log].slice(-20) })
    await this.transport.saveLog(log)
  }
  private addDiagnostic(input: Omit<DiagnosticLog, 'id' | 'at' | 'sessionId' | 'hostname' | 'pageUrl' | 'pageTitle' | 'counts' | 'details'> & Partial<Pick<DiagnosticLog, 'counts' | 'details'>>) {
    const document = this.root.nodeType === 9 ? this.root as Document : this.root.ownerDocument!
    this.diagnostics.push({ ...input, counts: input.counts || {}, details: input.details || [], id: crypto.randomUUID(), at: new Date().toISOString(), sessionId: this.state.sessionId, hostname: ownerWindow(this.root).location.hostname, pageUrl: ownerWindow(this.root).location.href, pageTitle: document.title })
  }
  private update(patch: Partial<RuntimeState>) {
    this.state = { ...this.state, ...patch, ...(this.disposed ? { status: 'closed' as const } : {}) }
    for (const listener of this.listeners) listener(this.getState())
  }
}
