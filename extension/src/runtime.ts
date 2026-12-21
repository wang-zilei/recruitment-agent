/** 文件作用：浏览器插件模块，负责招聘页面识别、结构采集、本地填写和回读。 */
import { calculateFieldCoverage, classifyFailure, fillPlanSchema, pageSnapshotSchema, platformIds, type ClientPlan, type DiagnosticLog, type FieldCoverage, type FieldResult, type FillSummary, type PageSnapshot, type FillAction, type FillPlan, type Resume } from '@recruitment/contracts'
import { PageCapture, genericCaptureAdapter, readBinding, type CaptureAdapter } from './capture'
import { ClientError, VERSION, type RuntimeLog, type RuntimeTransport, type SessionInput, type WorkspaceCache } from './client'
import { watchDetection, type Detection } from './detector'
import { ownerWindow, type ScanRoot } from './dom'
import { FormExecutor, genericControlAdapter, type ControlAdapter } from './executor'
import { planOffline } from './planner'
import { addBeisenRecord, beisenPageSnapshot, beisenValueMatches, captureBeisenPage, fillBeisenField, planBeisen, resolveBeisenField } from './platforms/beisen'
import { addFeishuRecord, captureFeishuPage, feishuPageSnapshot, feishuValueMatches, fillFeishuField, planFeishu, resolveFeishuField } from './platforms/feishu'
import { addDayeeRecord, captureDayeePage, dayeePageSnapshot, dayeeValueMatches, fillDayeeField, planDayee, resolveDayeeField } from './platforms/dayee'
import { createMokaCapture, mokaControlAdapter } from './platforms/moka'
import { actionAllowed, safePageUrl } from './safety'
import { popupOpen } from './popups'
import { settleForm } from './genericInteraction'
import { resolveFormMapping, resolveGenericChoice } from '@recruitment/profile'
import { routeForm, type FormRoute } from './form-router'
import { legacyResults } from './legacy'
import { companySiteAdapters, type CompanyRouteEntry } from './sites'

type LocalRun = { snapshot: PageSnapshot; actions: ClientPlan['actions']; manualFieldIds: string[] }

export type RuntimeStatus = 'loading' | 'unconnected' | 'ready' | 'preparing' | 'analyzing' | 'filling' | 'blocked' | 'closed' | 'failed'
export type RuntimeState = {
  status: RuntimeStatus; sessionId: string | null; connected: boolean; offline: boolean; eligible: boolean; detection: Detection;
  resumes: { id: string; name: string; revision: number }[]; activeResumeId: string | null; company: string; position: string;
  progress: { completed: number; total: number }; summary: FillSummary; results: FieldResult[]; repeatResults: FieldResult[];
  analysis?: { fields: number; mapped: number; groups: number }; currentField?: string; fieldSummary?: FillSummary; coverage?: FieldCoverage;
  log: RuntimeLog[]; reason?: string; mode: 'rules' | 'mock' | 'configured';
}
export type RuntimeInspection = {
  capturedAt: string
  page: PageSnapshot['page']
  detection: Detection
  platform?: string
  parser: string
  analysisMode?: 'server-ai'
  autoFillable?: number
  manualFields?: number
  sections: { sectionId: string; label: string; canonicalGroup: string | null }[]
  fields: { fieldId: string; sectionId: string; recordIndex: number; label: string; controlType: string; required: boolean; editable: boolean; status: 'ready' | 'manual' | 'unknown'; reason?: string }[]
}
const zeroSummary = (): FillSummary => ({ filled: 0, failed: 0, manual: 0, skipped: 0 })


export function summarize(results: FieldResult[]): FillSummary {
  const summary = zeroSummary()
  for (const result of results) summary[result.status]++
  return summary
}

/** 重新采集后出现、但当前计划没有动作的字段必须进入结果，避免新增记录的人工字段漏报。 */
export function pendingManualResults(snapshot: PageSnapshot, plan: FillPlan, existing: FieldResult[]): FieldResult[] {
  const actions = new Set(plan.actions.map(action => action.fieldId))
  const seen = new Set(existing.map(result => result.fieldId))
  const reasons = new Map(plan.manualFields.map(field => [field.fieldId, field.reason]))
  return snapshot.fields
    .filter(field => !field.semanticRole && !actions.has(field.fieldId) && !seen.has(field.fieldId))
    .map(field => ({ actionId: `manual:${field.fieldId}`, fieldId: field.fieldId, label: field.label, status: 'manual' as const, verified: false, reason: reasons.get(field.fieldId) || 'unsupported_control' }))
}

/** 服务端覆盖率与字段校验只依赖这些结构字段；普通写入造成的回读值变化不需要重新登记。 */
export function companyStructureSignature(snapshot: PageSnapshot): string {
  return JSON.stringify({
    fields: snapshot.fields.map(field => `${field.fieldId}|${field.required ? 1 : 0}|${field.editable ? 1 : 0}|${field.controlType}|${field.semanticRole || ''}`).sort(),
    addButtons: snapshot.repeatableGroups.map(group => `${group.groupId}|${group.addButtonId || ''}`).sort(),
  })
}

function dayeeStructureSignature(catalog: ReturnType<typeof captureDayeePage>): string {
  return JSON.stringify({
    sections: catalog.sections.map(section => [section.sectionKey, section.recordCount, section.addButtonId]),
    fields: catalog.fields.map(field => `${field.fieldKey}|${field.controlType}|${field.label}`).sort(),
  })
}

/** A record can advance when every attempted action was filled and verified; manual fields remain user work. */
export function recordTaskCanAdvance(targetCount: number, attempted: FieldResult[]): boolean {
  const executed = attempted.filter(result => result.status !== 'manual')
  return targetCount > 0 && executed.length > 0 && executed.every(result => result.status === 'filled' && result.verified)
}

/** 仅比较待执行字段的结构，忽略填写动作自身造成的值变化。 */
function pendingStructure(snapshot: PageSnapshot, processed: Set<string>) {
  return JSON.stringify([
    snapshot.repeatableGroups.map(group => [group.groupId, group.recordCount, group.addButtonId]),
    snapshot.fields.filter(field => field.editable && !processed.has(field.fieldId))
      .map(field => [field.fieldId, field.required, field.occupied, field.options.map(option => [option.value, option.label])]),
  ])
}

/** Feishu can add the next record after verified progress; unresolved values remain for user correction. */
export function feishuRecordCanAdvance(targetCount: number, attempted: FieldResult[]): boolean {
  return targetCount > 0 && attempted.some(result => result.status === 'filled' && result.verified)
}

/** A company form that requires a user save before its add button appears must stop rather than auto-save. */
export function pendingRecordSaveGroup(snapshot: PageSnapshot, plan: FillPlan): string | undefined {
  for (const task of plan.recordTasks || []) {
    const group = snapshot.repeatableGroups.find(item => item.groupId === task.groupId)
    if (group && task.targetCount > group.recordCount && !group.addButtonId) return group.groupId
  }
  return undefined
}

/** 计划阶段已经把连续值归并成页面档位时，执行器不能把改写后的页面值重新记成 exact。 */
export function effectiveMappingTier(planned?: FillAction['mappingTier'], observed?: FillAction['mappingTier']): FillAction['mappingTier'] | undefined {
  if (!planned) return observed
  if (!observed) return planned
  if (planned === 'exact') return observed
  if (observed === 'exact') return planned
  if (planned === 'fallback_other' || observed === 'fallback_other') return 'fallback_other'
  if (planned === 'fuzzy' || observed === 'fuzzy') return 'fuzzy'
  if (planned === 'model' || observed === 'model') return 'model'
  return 'normalized'
}

/** A failed record save must only block its own section; independent experience groups continue. */
export function groupLocalSaveFailure(type: FillAction['type'], reason: string | undefined): boolean {
  return type === 'save_record' && (reason === 'record_required_fields_unresolved' || reason === 'record_not_saved')
}

/** A field-level site failure is reportable while the page route remains writable. */
export function siteFieldFailureContinues(routeWritable: boolean, actionType: FillAction['type']): boolean {
  return routeWritable && actionType !== 'add_record'
}

/** 记录保存或增栏会重排 DOM；已回读且进入展示态的值不能因旧节点消失被改判失败。 */
export function reconcileFinalFieldResult(input: {
  result: FieldResult
  action?: FillAction
  currentField?: PageSnapshot['fields'][number]
  canVerify: boolean
  verify: () => boolean
}): FieldResult {
  const { result, action, currentField, canVerify, verify } = input
  if (!action) return result
  if (result.status === 'filled' && result.verified) {
    if (currentField?.occupied || action.type === 'add_record' || action.type === 'save_record') return result
  }
  return !canVerify || !verify() ? { ...result, status: 'failed' as const, verified: false, reason: 'readback_changed_after_write' } : result
}


export class RecruitmentRuntime {
  captureEngine: PageCapture
  captureAdapter: CaptureAdapter
  controlAdapter: ControlAdapter
  private workspace?: WorkspaceCache
  private selectedResumeId?: string
  private unwatch?: () => void
  private disposed = false
  private busy = false
  private operation?: AbortController
  private destroying?: Promise<void>
  private diagnostics: DiagnosticLog[] = []
  private closingSessions = new Map<string, Promise<void>>()
  private listeners = new Set<(state: RuntimeState) => void>()
  private state: RuntimeState
  private runRoute?: FormRoute
  private companySnapshot?: PageSnapshot
  constructor(readonly root: ScanRoot, readonly transport: RuntimeTransport, private readonly sites: readonly CompanyRouteEntry[] = companySiteAdapters) {
    const route = this.route()
    const moka = route.kind === 'ats' && route.platform === 'moka'
    this.captureEngine = moka ? createMokaCapture(root) : new PageCapture(root)
    this.captureAdapter = this.captureEngine.adapter
    this.controlAdapter = moka ? mokaControlAdapter : genericControlAdapter
    const { detection } = route
    const document = root.nodeType === 9 ? root as Document : root.ownerDocument!
    this.state = { status: 'loading', sessionId: null, connected: false, offline: false, eligible: detection.eligible, detection, resumes: [], activeResumeId: null, company: '', position: document.title.match(/([^·|]+)(?:申请表|招聘)/)?.[1]?.trim() || '', progress: { completed: 0, total: 0 }, summary: zeroSummary(), results: [], repeatResults: [], log: [], mode: 'rules' }
  }


  async init(): Promise<void> {
    if (this.disposed || this.unwatch) return
    this.unwatch = watchDetection(this.root, detection => this.update({ detection, eligible: detection.eligible }), () => this.route().detection)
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
      this.update({ resumes: resumes.map(({ id, name, revision }) => ({ id, name, revision })), activeResumeId: resumes.some(resume => resume.id === selected) ? selected : resumes[0]?.id || null, connected, offline, reason, ...(!this.busy ? { status: resumes.length ? 'ready' : 'unconnected' } : {}) })
    } catch {
      if (this.disposed) return
      const cached = !!this.workspace?.resumes.length
      this.update({ connected: false, offline: cached, reason: 'extension_unavailable', ...(!this.busy ? { status: cached ? 'ready' : 'unconnected' } : {}) })
    }
  }

  getState(): RuntimeState { return structuredClone(this.state) }

  subscribe(listener: (state: RuntimeState) => void): () => void { if (!this.disposed) this.listeners.add(listener); listener(this.getState()); return () => { this.listeners.delete(listener) } }

  private route() { return routeForm(this.root, this.sites) }

  /** Gives client-rendered application surfaces a short window to expose their controls. */
  private async routeForInspection(): Promise<FormRoute> {
    let route = this.route()
    if (route.kind !== 'none' || ['excluded_route', 'generic_login_form', 'resume_edit_required'].includes(route.detection.reason)) return route
    for (let attempt = 0; attempt < 5; attempt++) {
      await new Promise<void>(resolve => ownerWindow(this.root).setTimeout(resolve, 200))
      const next = this.route()
      if (next.kind !== 'none' || next.detection.reason !== route.detection.reason) route = next
      if (route.kind !== 'none' || ['generic_login_form', 'resume_edit_required'].includes(route.detection.reason)) break
    }
    return route
  }

  /** Page inspection and execution use the same route priority. */
  capture(): PageSnapshot {
    if (this.busy && this.companySnapshot) return structuredClone(this.companySnapshot)
    return this.captureRoute(this.route())
  }

  private captureRoute(route: FormRoute): PageSnapshot {
    if (route.kind === 'site') {
      return route.adapter.capture(this.root)
    }
    if (route.kind === 'generic') return new PageCapture(route.root, genericCaptureAdapter).capture()
    if (route.kind === 'ats') {
      if (route.platform === 'beisen') return beisenPageSnapshot(this.root)
      if (route.platform === 'feishu') return feishuPageSnapshot(this.root)
      if (route.platform === 'dayee') return dayeePageSnapshot(this.root)
      return createMokaCapture(this.root).capture()
    }
    if (route.snapshot) return route.snapshot
    const location = ownerWindow(this.root).location
    return { snapshotVersion: 1, capturedAt: new Date().toISOString(), page: { url: safePageUrl(location.href), title: '', hostname: location.hostname }, fields: [], sections: [], repeatableGroups: [], iframes: [] }
  }

  /** Read-only preflight: resolve the route and return field metadata before any write is allowed. */
  async inspect(confirmedResume?: Resume | null): Promise<RuntimeInspection> {
    let route = await this.routeForInspection()
    if (route.kind === 'generic') {
      await settleForm(route.root, 'inspect')
      route = this.route()
    }
    const runtime = this.routeRuntime(route)
    const snapshot = this.captureRoute(route)
    let autoFillable: number | undefined
    let manualFields: number | undefined
    let previewByField = new Map<string, { status: 'ready' | 'manual'; reason?: string }>()
    if (route.kind === 'generic') {
      const resume = confirmedResume === undefined ? this.workspace?.resumes.find(item => item.id === this.state.activeResumeId) : confirmedResume
      if (resume) {
        const preview = planOffline(snapshot, resume.profile, '', { overwriteExisting: this.workspace?.overwriteExisting === true })
        autoFillable = preview.actions.length
        manualFields = preview.manualFields.length
        const manual = new Map(preview.manualFields.map(item => [item.fieldId, item.reason]))
        previewByField = new Map(snapshot.fields.map(field => [field.fieldId, preview.actions.some(action => action.fieldId === field.fieldId)
          ? { status: 'ready' as const }
          : manual.has(field.fieldId) ? { status: 'manual' as const, reason: manual.get(field.fieldId) } : { status: 'manual' as const, reason: 'server_ai_pending' }]))
      }
    }
    return {
      capturedAt: snapshot.capturedAt,
      page: snapshot.page,
      detection: route.detection,
      ...runtime,
      ...(route.kind === 'generic' ? { analysisMode: 'server-ai' as const } : {}),
      ...(autoFillable !== undefined ? { autoFillable, manualFields } : {}),
      sections: snapshot.sections.map(section => ({ sectionId: section.sectionId, label: section.label, canonicalGroup: section.canonicalGroup })),
      fields: snapshot.fields.map(field => ({
        fieldId: field.fieldId,
        sectionId: field.sectionId,
        recordIndex: field.recordIndex,
        label: field.label,
        controlType: field.controlType,
        required: field.required,
        editable: field.editable,
        status: previewByField.get(field.fieldId)?.status || 'unknown',
        ...(previewByField.get(field.fieldId)?.reason ? { reason: previewByField.get(field.fieldId)!.reason } : {}),
      })),
    }
  }

  async configure(input: { resumeId?: string; company?: string; position?: string }): Promise<void> {
    if (this.disposed || this.operation || this.busy) return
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
    if (this.disposed || this.operation || this.busy) return Promise.resolve(this.getState())
    const operation = new AbortController()
    this.operation = operation
    return this.fill(operation.signal).finally(() => { if (this.operation === operation) this.operation = undefined; this.busy = false })
  }

  private async fill(signal: AbortSignal): Promise<RuntimeState> {
    await this.refresh()
    if (signal.aborted || this.disposed) return this.getState()
    let route = this.route()
    if (route.kind === 'generic' || route.kind === 'none' && route.detection.reason === 'not_recruitment_form') {
      this.update({ status: 'analyzing', currentField: undefined })
      const start = Date.now()
      await settleForm(route.kind === 'generic' ? route.root : this.root, route.kind === 'generic' ? 'initial' : 'discovery', signal)
      if (signal.aborted || this.disposed) return this.getState()
      route = this.route()
      if (route.kind === 'generic') this.addDiagnostic({ phase: 'capture', level: 'info', code: 'form_settled', message: `初次采集前等待表单渲染 ${Date.now() - start} ms`, parser: route.parser, counts: { fields: route.detection.controls } })
    }
    this.runRoute = route
    const { detection } = route
    this.update({ detection, eligible: detection.eligible, sessionId: null })
    this.addDiagnostic({ phase: 'detect', level: detection.eligible ? 'info' : 'warning', code: detection.reason, message: detection.eligible ? '页面已识别为可填写表单' : '页面未达到可填写条件', parser: this.runtimeInfo().parser, counts: { controls: detection.controls, fields: detection.recognized } })
    const resume = this.workspace?.resumes.find(item => item.id === this.state.activeResumeId)
    if (route.kind === 'none' || !resume) {
      const reason = !resume ? 'no_confirmed_resume' : detection.reason
      this.addDiagnostic({ phase: 'detect', level: 'warning', code: reason, message: !resume ? '没有可用的确认简历' : '当前页面不是可填写招聘表单', parser: 'native-v1' })
      this.update({ status: 'failed', reason, sessionId: null, analysis: undefined, coverage: undefined, summary: zeroSummary(), fieldSummary: zeroSummary(), progress: { completed: 0, total: 0 }, results: [], repeatResults: [] })
      await this.recordLog().catch(() => {})
      return this.getState()
    }
    this.busy = true
    this.update({ status: 'analyzing', sessionId: null, reason: undefined, analysis: undefined, currentField: undefined, fieldSummary: zeroSummary(), coverage: undefined, summary: zeroSummary(), progress: { completed: 0, total: 0 }, results: [], repeatResults: [] })
    if (signal.aborted || this.disposed) return this.getState()
    if (route.kind === 'site') return this.fillCompany(route, signal, resume)
    if (route.kind === 'ats') {
      if (route.platform === 'beisen') return this.fillBeisen(signal, resume)
      if (route.platform === 'feishu') return this.fillFeishu(signal, resume)
      if (route.platform === 'dayee') return this.fillDayee(signal, resume)
      if (this.captureAdapter.platform !== 'moka') {
        this.captureEngine = createMokaCapture(this.root)
        this.captureAdapter = this.captureEngine.adapter
        this.controlAdapter = mokaControlAdapter
      }
    } else {
      this.captureEngine = new PageCapture(route.root, genericCaptureAdapter)
      this.captureAdapter = genericCaptureAdapter
      this.controlAdapter = genericControlAdapter
    }
    const first = this.captureEngine.capture()
    const runtime = this.runtimeInfo()
    const sessionInput = { installId: this.workspace!.installId, extensionVersion: VERSION, runtimeVersion: runtime.runtimeVersion, platform: runtime.platform, parser: runtime.parser, hostname: first.page.hostname, pageUrl: first.page.url, company: this.state.company, position: this.state.position, resumeId: resume.id }
    const executor = new FormExecutor(this.captureEngine, (fieldId, value, options) => {
      if (signal.aborted || this.disposed || !this.state.sessionId || !this.state.connected) return Promise.resolve({ optionId: null })
      return this.transport.popup(this.state.sessionId, fieldId, value, options)
    }, this.controlAdapter)
    try {
      let snapshot = first
      const results: FieldResult[] = []
      const processed = new Set<string>()
      const completeRecords = new Set<string>()
      const blockedGroups = new Set<string>()
      const structureIds = new Set<string>()
      const generic = route.kind === 'generic'
      const executed = new Map<string, FillAction>()
      const evidence = new Map<string, { path?: string; rule?: string; fact: 'confirmed' | 'missing' | 'unknown' }>()
      let preserved = new Map<string, FillAction>()
      if (this.state.connected) {
        try {
          const sessionId = await this.transport.createSession(sessionInput)
          this.update({ sessionId })
          if (signal.aborted || this.disposed) { await this.closeSession(sessionId); return this.getState() }
        } catch { this.update({ connected: false, offline: true, reason: 'offline_cached_plan' }) }
      }
      let planCount = 0
      // 同一标签在另一条记录中可以复用映射。新分组、字段类型和选项变化才需要重新判断。
      const reviewedTemplates = new Set<string>()
      let extraModelRounds = 0
      const buildPlan = async (): Promise<FillPlan> => {
        const reanalyzing = planCount++ > 0
        if (signal.aborted || this.disposed) throw new Error('operation_cancelled')
        this.update({ status: 'analyzing', currentField: undefined })
        this.addDiagnostic({ phase: 'capture', level: 'info', code: 'snapshot_captured', message: '已只读采集字段、记录和门控依赖', parser: runtime.parser, counts: { fields: snapshot.fields.length } })
        const local = planOffline(snapshot, resume.profile, '', { overwriteExisting: runtime.platform === 'moka' ? true : this.workspace?.overwriteExisting === true })
        let next = local
        if (generic && !this.workspace?.overwriteExisting && snapshot.fields.some(field => field.occupied && !processed.has(field.fieldId))) {
          // 只用于在本地比对已填记录，不把这份计划交给执行器。
          const compare = planOffline(snapshot, resume.profile, '', { overwriteExisting: true })
          preserved = new Map(compare.actions.filter(action => !action.purpose && action.type !== 'add_record').map(action => [action.fieldId, action]))
        }
        if (this.state.sessionId && this.state.connected) {
          const unknown = new Set(local.manualFields.filter(item => item.reason === 'unknown_field').map(item => item.fieldId))
          const fresh = new Set<string>()
          if (generic) for (const field of snapshot.fields) {
            if (processed.has(field.fieldId) || !field.editable || field.occupied || field.semanticRole || field.sensitive ||
              !unknown.has(field.fieldId) && !field.options.length) continue
            const template = JSON.stringify([field.sectionId, field.label, field.ariaLabel, field.name.replace(/\[\d+\]/g, '[]'),
              field.placeholder, field.controlType, field.options.map(item => item.label)])
            if (!reviewedTemplates.has(template)) fresh.add(template)
          }
          const incremental = reanalyzing && fresh.size > 0 && extraModelRounds < 4
          const skipModel = reanalyzing && !incremental
          if (incremental) {
            extraModelRounds++
            this.addDiagnostic({ phase: 'analyze', code: 'new_field_analysis', level: 'info', parser: runtime.parser,
              message: `新出现 ${fresh.size} 种字段或选项，按需请求补充分析（第 ${extraModelRounds} 轮）` })
          }
          fresh.forEach(template => reviewedTemplates.add(template))
          // A later analysis failure cannot switch answer sources after earlier page mutations.
          const model = await this.transport.analyze(this.state.sessionId, snapshot, { skipModel })
          if (signal.aborted || this.disposed) throw new Error('operation_cancelled')
          next = fillPlanSchema.parse(await this.transport.plan(this.state.sessionId, model, this.state.company, this.state.position, { skipModel }))
          if (signal.aborted || this.disposed) throw new Error('operation_cancelled')
          await this.transport.event(this.state.sessionId, { event: 'started' })
        }
        const mapped = snapshot.fields.filter(field => next.actions.some(action => action.fieldId === field.fieldId && !action.purpose)).length
        next.recordTasks ??= local.recordTasks
        if (generic && snapshot.repeatableGroups.length) {
          this.addDiagnostic({ phase: 'plan', level: 'info', code: 'section_discovery', parser: runtime.parser,
            message: '已核对经历模块、可见记录与新增入口', details: snapshot.repeatableGroups.map(group => {
              const target = next.recordTasks?.find(task => task.groupId === group.groupId)?.targetCount || 0
              const planned = next.actions.some(item => item.type === 'add_record' && item.groupId === group.groupId)
              return { field: group.label, section: group.label, status: planned ? 'planned' : 'skipped',
                reason: !target ? 'no_profile_records' : target <= group.recordCount ? 'records_present' : planned ? 'add_record' :
                  group.addButtonId ? 'no_confirmed_record' : 'no_unique_safe_add',
                attemptedStrategies: [`visible_records=${group.recordCount}`, `profile_records=${target}`] }
            }) })
        }
        this.update({ analysis: { fields: snapshot.fields.length, mapped, groups: snapshot.repeatableGroups.length }, mode: next.modelMode })
        const sectionLabels = new Map(snapshot.sections.map(section => [section.sectionId, section.label]))
        this.addDiagnostic({ phase: 'analyze', level: 'info', code: 'page_analyzed', message: '字段映射和记录依赖分析完成', parser: runtime.parser, counts: { fields: snapshot.fields.length, mapped }, details: snapshot.fields.map(field => {
          const manual = next.manualFields.find(item => item.fieldId === field.fieldId)
          const action = next.actions.find(item => item.fieldId === field.fieldId)
          if (generic && !processed.has(field.fieldId)) {
            const mapping = resolveFormMapping(snapshot.page, field, snapshot.sections.find(item => item.sectionId === field.sectionId)?.canonicalGroup)
            const path = action?.source.path || mapping.path || undefined
            const hasValue = !!action?.source.path || local.actions.some(item => item.fieldId === field.fieldId && item.source.path === path)
            evidence.set(field.fieldId, { path, rule: mapping.path === path && mapping.reason.startsWith('shared:') ? mapping.reason : undefined,
              fact: hasValue ? 'confirmed' : manual?.reason === 'missing_confirmed_fact' ? 'missing' : 'unknown' })
          }
          return { field: field.label || '未识别字段', status: action ? 'mapped' : manual ? 'manual' : 'ignored', reason: manual?.reason, recordIndex: field.recordIndex, section: sectionLabels.get(field.sectionId) || field.sectionId, controlType: field.controlType, placeholder: field.placeholder || undefined, name: field.name || undefined }
        }) })
        this.addDiagnostic({ phase: 'plan', level: 'info', code: 'fill_plan_ready', message: '已生成包含门控与增栏条件的填写计划', parser: runtime.parser, counts: { fields: next.actions.length, manual: next.manualFields.length } })
        return next
      }
      let plan = await buildPlan()
      const document = this.root.nodeType === 9 ? this.root as Document : this.root.ownerDocument!
      // 页面带来的选择器/日期残留先尝试收起；真正的模态对话框仍按页面阻断处理。
      const openPopups = Array.from(document.querySelectorAll(this.captureAdapter.popupSelector)).filter(popupOpen)
      const residualMenu = '[role="listbox"],.common-unmodeled-layer,.phoenix-selectList,.ant-select-dropdown,.ant-cascader-dropdown,.ant-picker-dropdown,.el-select-dropdown,.el-cascader__dropdown,.el-picker-panel,.next-overlay-wrapper,.ivu-select-dropdown,.mat-select-panel,.p-dropdown-panel,.nz-select-dropdown,.v-menu'
      if (openPopups.some(node => node.matches(residualMenu))) executor.residualPopup = true
      else if (openPopups.length) executor.blocked = true
      const groupFor = (action: FillAction) => action.groupId || snapshot.repeatableGroups.find(group => group.sectionId === snapshot.fields.find(field => field.fieldId === action.fieldId)?.sectionId)?.groupId
      const append = (result: FieldResult) => {
        results.push(this.annotateResult(result))
        processed.add(result.fieldId)
        this.update({ results: [...results], summary: summarize(results), fieldSummary: summarize(results.filter(item => !structureIds.has(item.actionId))), progress: { completed: results.length, total: results.length + plan.actions.filter(action => !processed.has(action.fieldId)).length } })
      }
      let refillPasses = 0
      // 通用页在下面的同一个循环逐条增栏，避免空组首次增栏失败后被重复点击。
      const expansion = generic ? [] : await this.expandRecordsWithoutSave(plan, executor, signal)
      for (const result of expansion) {
        structureIds.add(result.actionId)
        append(result)
        processed.delete(result.fieldId)
      }
      if (expansion.some(result => result.status === 'filled')) {
        snapshot = this.captureEngine.capture()
        plan = await buildPlan()
      }
      const replan = async (fresh: PageSnapshot) => {
        snapshot = fresh
        if (generic) completeRecords.clear()
        plan = await buildPlan()
      }
      const maxRefreshes = 6
      let replanLimit = false
      for (let turn = 0; turn < 1000; turn++) {
        if (signal.aborted || this.disposed) return this.getState()
        if (executor.blocked) break
        if (generic) {
          // 等待服务端分析时选项也可能已经换过。首个动作前就废弃过期的选项 ID。
          const current = this.captureEngine.capture()
          if (pendingStructure(snapshot, processed) !== pendingStructure(current, processed)) {
            if (refillPasses >= maxRefreshes) { replanLimit = true; break }
            refillPasses++
            await replan(current)
            continue
          }
        }
        let batch = plan.actions.filter(action => !groupFor(action) && !processed.has(action.fieldId))
        if (!batch.length) for (const task of plan.recordTasks || []) {
          if (blockedGroups.has(task.groupId)) continue
          const group = snapshot.repeatableGroups.find(group => group.groupId === task.groupId)
          if (!group) continue
          const recordLimit = task.targetCount === 0 ? 1 : Math.min(task.targetCount, group.recordCount)
          for (let index = 0; index < recordLimit; index++) {
            const key = `${task.groupId}:${index}`
            if (completeRecords.has(key)) continue
            const gate = plan.actions.find(action => action.groupId === task.groupId && action.recordIndex === index && action.purpose === 'record_gate' && !processed.has(action.fieldId))
            if (gate) { batch = [gate]; break }
            const record = group.records?.find(record => record.recordIndex === index)
            if (record?.gateFieldId && record.gateState !== 'yes' && task.targetCount > 0) { blockedGroups.add(task.groupId); break }
            const occupied = generic ? snapshot.fields.filter(field => field.sectionId === group.sectionId && field.recordIndex === index &&
              !field.semanticRole && field.occupied && !processed.has(field.fieldId)) : []
            const matchesExisting = (field: PageSnapshot['fields'][number]) => {
              const action = preserved.get(field.fieldId)
              const binding = this.captureEngine.fields.get(field.fieldId)
              if (!action || !binding || typeof action.value !== 'string') return false
              const current = readBinding(binding).trim()
              if (current === action.value.trim()) return true
              if (!current || !['select', 'radio', 'search_select', 'popup'].includes(field.controlType)) return false
              const options = field.options.length ? field.options : [{ id: 'current', label: current, value: current }]
              const choice = resolveGenericChoice(options, action.value, { path: action.source.path, level: action.selectionContext?.educationLevel, controlType: field.controlType })
              return !!choice.option && choice.strategy !== 'ranking_bucket' && [choice.option.label, choice.option.value].includes(current)
            }
            const conflicts = occupied.some(field => {
              const path = preserved.get(field.fieldId)?.source.path
              return path && /^(education\[\]\.school|(?:work|internships)\[\]\.organization|projects\[\]\.name)$/.test(path) && !matchesExisting(field)
            })
            batch = plan.actions.filter(action => action.type !== 'add_record' && !action.purpose && groupFor(action) === task.groupId && (action.recordIndex || 0) === index && !processed.has(action.fieldId))
            if (conflicts) {
              // 已填学校或单位与该行简历冲突时，不把另一段经历的细节混入当前记录。
              for (const action of batch) append({ actionId: action.actionId, fieldId: action.fieldId, label: this.captureEngine.fields.get(action.fieldId)?.field.label, status: 'manual', reason: 'existing_record_preserved', verified: false })
              batch = []
              continue
            }
            if (batch.length) break
            const fieldIds = new Set(snapshot.fields.filter(field => field.sectionId === group.sectionId && field.recordIndex === index && !field.semanticRole).map(field => field.fieldId))
            const attempted = results.filter(result => fieldIds.has(result.fieldId))
            if (generic) {
              // 已存在的其他记录可独立填写。只有回读仍成立或原值与本条简历一致时才允许继续增栏。
              const verified = attempted.some(result => executor.recheck(result).verified && result.status === 'filled')
              const consistent = occupied.length > 0 && occupied.every(matchesExisting)
              if (!verified && !consistent) continue
            } else if (!recordTaskCanAdvance(task.targetCount, attempted)) { blockedGroups.add(task.groupId); break }
            completeRecords.add(key)
          }
          if (batch.length) break
          if (!blockedGroups.has(task.groupId) && (!generic || group.records?.every(record => completeRecords.has(`${task.groupId}:${record.recordIndex}`)))) {
            const add = plan.actions.find(action => action.type === 'add_record' && (!generic || !executed.has(action.actionId)) && action.groupId === task.groupId && action.recordIndex === group.recordCount && (action.afterRecordIndex === -1 || completeRecords.has(`${task.groupId}:${action.afterRecordIndex}`)))
            if (add) { batch = [add]; break }
          }
        }
        if (!batch.length) {
          if (generic) {
            // 留一次异步联动窗口；覆盖率仍按服务端最后确认的快照计算。
            await settleForm(this.captureEngine.root, 'final', signal)
            if (signal.aborted || this.disposed) return this.getState()
            const fresh = this.captureEngine.capture()
            if (refillPasses < maxRefreshes && pendingStructure(snapshot, processed) !== pendingStructure(fresh, processed)) {
              refillPasses++
              await replan(fresh)
              continue
            }
          }
          break
        }
        let mutatedStructure = false
        for (const action of batch) {
          if (signal.aborted || this.disposed) return this.getState()
          this.update({ status: action.purpose || action.type === 'add_record' ? 'preparing' : 'filling', currentField: this.captureEngine.fields.get(action.fieldId)?.field.label || '新增经历' })
          if (action.purpose || action.type === 'add_record') structureIds.add(action.actionId)
          executed.set(action.actionId, action)
          const preserve = generic && !this.workspace?.overwriteExisting && !action.purpose && action.type !== 'add_record' && this.captureEngine.occupiedNow(action.fieldId)
          const result: FieldResult = preserve
            ? { fieldId: action.fieldId, actionId: action.actionId, label: this.captureEngine.fields.get(action.fieldId)?.field.label, status: 'manual', reason: 'existing_value_preserved', verified: false }
            : await executor.executeAction(action, signal, completeRecords)
          if (generic && action.type === 'add_record') {
            const owner = snapshot.repeatableGroups.find(group => group.groupId === action.groupId)
            if (owner) result.label = `新增${owner.label}（第${(action.recordIndex || 0) + 1}条）`
          }
          append(result)
          if (generic && result.status === 'filled') {
            // 文本只做短暂停顿。下拉、单选和增栏可能触发异步校验或新的一组控件。
            const simple = action.type === 'set_text' || action.type === 'set_date'
            await settleForm(this.captureEngine.root, simple ? 'text' : 'choice', signal)
            if (signal.aborted || this.disposed) return this.getState()
          }
          if (generic && !action.purpose && action.type !== 'add_record' && !executor.blocked) {
            const fresh = this.captureEngine.capture()
            if (pendingStructure(snapshot, processed) !== pendingStructure(fresh, processed)) {
              if (refillPasses >= maxRefreshes) {
                replanLimit = true
                this.addDiagnostic({ phase: 'plan', level: 'warning', code: 'replan_limit', message: '页面结构持续变化，停止执行旧计划', parser: runtime.parser })
                break
              }
              mutatedStructure = true
              refillPasses++
              break
            }
          } else if (!generic && !action.purpose && action.type !== 'add_record' && result.status === 'filled' && refillPasses < 2) {
            const fresh = this.captureEngine.capture()
            if (companyStructureSignature(fresh) !== companyStructureSignature(snapshot)) {
              mutatedStructure = true
              refillPasses += 1
            }
          }
          if (action.purpose || action.type === 'add_record') {
            // Multiple additions share one field ID, but remain distinct planned actions.
            if (action.type === 'add_record') processed.delete(action.fieldId)
            if (result.status !== 'filled') { if (action.groupId) blockedGroups.add(action.groupId) }
            else mutatedStructure = true
            break
          }
          if (executor.blocked) break
        }
        if (executor.blocked || replanLimit) break
        if (mutatedStructure) await replan(this.captureEngine.capture())
      }
      if (signal.aborted || this.disposed) return this.getState()
      const executedActions = new Set(results.map(result => result.actionId))
      for (const action of plan.actions) if (!executedActions.has(action.actionId) && (!processed.has(action.fieldId) || action.type === 'add_record')) {
        if (action.purpose || action.type === 'add_record') structureIds.add(action.actionId)
        results.push({ actionId: action.actionId, fieldId: action.fieldId, status: 'skipped', verified: false, reason: executor.blocked ? 'page_popup_blocked' : replanLimit ? 'replan_limit' : 'record_dependency_unresolved', label: this.captureEngine.fields.get(action.fieldId)?.field.label || '新增经历' })
      }
      const actionFields = new Set(results.map(result => result.fieldId))
      for (const manual of plan.manualFields) if (!actionFields.has(manual.fieldId)) {
        results.push({ actionId: `manual:${manual.fieldId}`, fieldId: manual.fieldId, status: 'manual', reason: manual.reason, verified: false, label: this.captureEngine.fields.get(manual.fieldId)?.field.label })
        actionFields.add(manual.fieldId)
      }
      if (generic) this.captureEngine.capture()
      const annotatedResults = results.map(result => this.annotateResult(generic ? executor.recheck(result) : result))
      results.splice(0, results.length, ...annotatedResults)
      const summary = summarize(results)
      const coverage = calculateFieldCoverage(snapshot.fields, results)
      this.update({ results, summary, coverage, fieldSummary: summarize(results.filter(result => !structureIds.has(result.actionId))), currentField: undefined, reason: executor.blocked ? 'page_popup_blocked' : this.state.reason })
      this.addDiagnostic({ phase: 'readback', level: executor.blocked || summary.failed ? 'warning' : 'info', code: executor.blocked ? 'page_popup_blocked' : summary.failed || summary.manual ? 'field_readback_partial' : 'field_readback_success', message: executor.blocked ? '残留弹层阻塞，已停止后续页面操作' : '已完成本轮回读，未解决字段保留人工处理', parser: runtime.parser, counts: summary, details: results.map(result => {
        const field = snapshot.fields.find(item => item.fieldId === result.fieldId)
        const action = executed.get(result.actionId) || plan.actions.find(item => item.actionId === result.actionId)
        const profileFact = result.reason === 'missing_confirmed_fact' || result.reason === 'date_precision_or_format' || result.reason === 'date_range_incomplete' ? 'missing' : action?.source.path ? 'confirmed' : 'unknown'
        const trace = executor.traceFor(result.actionId)
        const info = evidence.get(result.fieldId)
        const steps = [...(info?.rule ? [info.rule] : []), ...(action ? [action.type, action.mappingTier || action.source.type] : []), ...(trace?.steps || [])]
        return { field: result.label || field?.label || '未识别字段', status: result.status, reason: result.reason, failureLayer: result.failureLayer, reasonCode: result.reasonCode,
          sourcePath: steps.includes('education_level_options') ? 'education[].level' : action?.source.path || info?.path,
          profileFact: info?.fact || profileFact, attemptedStrategies: steps.length ? steps.slice(0, 20) : undefined,
          recordIndex: field?.recordIndex, section: field ? snapshot.sections.find(item => item.sectionId === field.sectionId)?.label || field.sectionId : undefined,
          controlType: field?.controlType, placeholder: field?.placeholder || undefined, name: field?.name || undefined, optionCount: trace?.optionCount ?? field?.options.length,
          optionLabels: generic ? undefined : field?.options.slice(0, 20).map(option => option.label) }
      }) })
      if (signal.aborted || this.disposed) return this.getState()
      let resultError: string | undefined
      if (this.state.sessionId && this.state.connected) {
        try { await this.transport.event(this.state.sessionId, { event: 'filled', results, summary, coverage }) }
        catch (error) {
          resultError = error instanceof ClientError ? `result_ack_${error.code}` : 'filled_event_pending'
          this.addDiagnostic({ phase: 'transport', level: 'error', code: 'filled_event_pending', message: '结果尚未被服务端确认', parser: runtime.parser })
          // 结果没被确认时也要收尾，避免会话一直停在填写中。
          await this.closeSession(this.state.sessionId).catch(() => {})
        }
      }
      if (signal.aborted || this.disposed) return this.getState()
      if (executor.blocked) {
        if (this.state.sessionId && this.state.connected) await this.closeSession(this.state.sessionId)
        this.update({ status: 'blocked' })
        await this.recordLog()
        return this.getState()
      }
      this.update(resultError ? { status: 'failed', reason: resultError } : { status: 'closed' })
      await this.recordLog()
    } catch (error) {
      if (!signal.aborted && !this.disposed) { this.addDiagnostic({ phase: 'transport', level: 'error', code: 'runtime_failed', message: error instanceof ClientError ? `运行失败：${error.code}` : '运行时执行异常', parser: runtime.parser }); this.update({ status: 'failed', reason: error instanceof ClientError ? error.code : 'runtime_failed' }); if (this.state.sessionId) await this.closeSession(this.state.sessionId); await this.recordLog().catch(() => {}) }
    } finally {
      if ((signal.aborted || this.disposed) && this.state.sessionId) await this.closeSession(this.state.sessionId)
    }
    return this.getState()
  }

  private async registerLocalRun(run: LocalRun, resume: Resume, signal: AbortSignal, options?: { skipModel?: boolean }) {
    if (!this.workspace || !this.state.connected || signal.aborted) return
    const { snapshot, actions, manualFieldIds } = run
    const { platform, parser, runtimeVersion } = this.runtimeInfo()
    if (!platform || platform !== snapshot.page.platform) return
    let sessionId: string | undefined
    try {
      sessionId = await this.transport.createSession({ installId: this.workspace.installId, extensionVersion: VERSION, runtimeVersion, platform, parser, hostname: snapshot.page.hostname, pageUrl: snapshot.page.url, company: this.state.company, position: this.state.position, resumeId: resume.id })
      if (signal.aborted) { await this.closeSession(sessionId); return }
      this.update({ sessionId })
      // 专用适配器已在本地给出完整计划，服务端模型补充只会拖慢首屏，这里显式跳过。
      await this.transport.analyze(sessionId, snapshot, { skipModel: options?.skipModel === true })
      if (signal.aborted) return
      await this.transport.clientPlan(sessionId, { platform, parser, runtimeVersion, actions, manualFieldIds })
      if (signal.aborted) return
      await this.transport.event(sessionId, { event: 'started' })
    } catch (error) {
      if (sessionId) await this.closeSession(sessionId)
      if (!signal.aborted) {
        const sessionError = error instanceof ClientError ? error.code : 'session_tracking_failed'
        this.update({ sessionId: null, reason: 'offline_cached_plan' })
        this.addDiagnostic({ phase: 'transport', level: 'warning', code: 'local_session_tracking_failed', message: `任务登记失败（${sessionError}），本轮仍使用本地确认资料`, parser })
      }
    }
  }

  /** 步骤切换或增栏后更新服务端快照并补登新增动作，让最终覆盖率能对上本轮结果。 */
  private async syncLocalRun(sessionId: string, snapshot: PageSnapshot, actions: ClientPlan['actions'], manualFieldIds: string[]): Promise<void> {
    const { platform, parser, runtimeVersion } = this.runtimeInfo()
    if (!platform || platform !== snapshot.page.platform) return
    await this.transport.analyze(sessionId, snapshot, { skipModel: true })
    await this.transport.clientPlan(sessionId, { platform, parser, runtimeVersion, actions, manualFieldIds })
    await this.transport.event(sessionId, { event: 'started' })
  }

  private async finishLocalRun(snapshot: PageSnapshot, results: FieldResult[], blocked: string | undefined, signal: AbortSignal) {
    if (signal.aborted) return this.getState()
    const summary = summarize(results)
    const coverage = calculateFieldCoverage(snapshot.fields, results)
    const structureIds = new Set(snapshot.fields.filter(field => field.semanticRole).map(field => field.fieldId))
    const fieldSummary = summarize(results.filter(result => !structureIds.has(result.fieldId)))
    this.update({ results, summary, fieldSummary, coverage, currentField: undefined, progress: { completed: results.length, total: results.length } })
    const parser = this.runtimeInfo().parser
    this.addDiagnostic({ phase: 'readback', level: blocked || coverage.failed ? 'warning' : 'info', code: blocked ?? 'field_readback_complete', message: blocked ? '页面状态无法确认，已停止后续写入' : '已完成逐字段回读', parser, counts: summary })
    let error: string | undefined
    if (this.state.sessionId) {
      try { await this.transport.event(this.state.sessionId, { event: 'filled', results, summary, coverage }) }
      catch { error = 'filled_event_pending'; await this.closeSession(this.state.sessionId) }
    }
    if (signal.aborted) return this.getState()
    this.update({ status: blocked ? 'blocked' : error ? 'failed' : 'closed', reason: blocked ?? error ?? this.state.reason })
    await this.recordLog().catch(() => {})
    return this.getState()
  }

  private async localRunFailed(signal: AbortSignal) {
    if (!signal.aborted) {
      this.update({ status: 'failed', reason: 'local_fill_failed' })
      this.addDiagnostic({ phase: 'fill', level: 'error', code: 'local_fill_failed', message: '当前路由无法完成填写，未切换到其他路由', parser: this.runtimeInfo().parser })
      if (this.state.sessionId) await this.closeSession(this.state.sessionId)
      await this.recordLog().catch(() => {})
    }
    return this.getState()
  }

  /** 承接已登记但尚未转为逐字段计划的整页适配器，并统一转换字段结果。 */
  private async fillProfileAdapter(route: Extract<FormRoute, { kind: 'site' }>, signal: AbortSignal, resume: Resume, carried: FieldResult[] = []) {
    const { adapter } = route
    const startUrl = ownerWindow(this.root).location.href
    try {
      if (!adapter.detect(this.root)) return await this.localRunFailed(signal)
      if (adapter.confirmation && !ownerWindow(this.root).confirm(adapter.confirmation)) {
        this.update({ status: 'blocked', reason: `${adapter.platform}_fill_not_confirmed` })
        await this.recordLog().catch(() => {})
        return this.getState()
      }
      this.update({ status: 'filling', mode: 'rules', analysis: { fields: 0, mapped: 0, groups: 0 }, progress: { completed: 0, total: 0 } })
      const result = await adapter.fillProfile!(resume.profile)
      if (signal.aborted || this.disposed) return this.getState()
      const results = [...carried, ...legacyResults(result).results]
      const summary = summarize(results)
      const nextRoute = this.route()
      const routeChanged = ownerWindow(this.root).location.href !== startUrl || nextRoute.kind !== 'site' || nextRoute.adapter !== adapter
      const blocked = routeChanged ? 'form_route_changed' : result.report?.find(item => item.status === 'blocked')?.reason
      this.update({
        results,
        summary,
        fieldSummary: summary,
        currentField: undefined,
        progress: { completed: results.length, total: results.length },
        analysis: { fields: results.length, mapped: results.filter(item => item.status === 'filled').length, groups: 0 },
        status: blocked ? 'blocked' : 'closed',
        reason: blocked ?? result.reason,
      })
      this.addDiagnostic({
        phase: 'readback',
        level: blocked || summary.failed ? 'warning' : 'info',
        code: blocked ?? result.reason ?? `${adapter.platform}_field_readback_complete`,
        message: blocked ? '页面或控件状态无法确认，已停止后续写入' : '站点专用适配器已完成字段填写与回读',
        parser: adapter.parser,
        counts: summary,
        details: results.map(item => ({ field: item.label || item.fieldId, status: item.status, reason: item.reason })),
      })
      await this.recordLog().catch(() => {})
      return this.getState()
    } catch {
      return await this.localRunFailed(signal)
    }
  }

  private async fillCompany(route: Extract<FormRoute, { kind: 'site' }>, signal: AbortSignal, resume: Resume, carried: FieldResult[] = []): Promise<RuntimeState> {
    const { adapter } = route
    if (adapter.fillProfile) return this.fillProfileAdapter(route, signal, resume, carried)
    const startUrl = ownerWindow(this.root).location.href
    let stepResults: FieldResult[] = []
    let stepSnapshot: PageSnapshot | undefined
    let stepBlocked: string | undefined
    let stepContinue = false
    const canWrite = () => {
      if (signal.aborted || ownerWindow(this.root).location.href !== startUrl) return false
      const current = this.route()
      return current.kind === 'site' && current.adapter === adapter
    }
    try {
      let snapshot = pageSnapshotSchema.parse(adapter.capture(this.root))
      this.companySnapshot = snapshot
      let fields = new Map(snapshot.fields.map(field => [field.fieldId, field]))
      if (!fields.size || fields.size !== snapshot.fields.length || snapshot.page.platform !== adapter.platform) return await this.localRunFailed(signal)
      const validate = (candidate: FillPlan, catalog: Map<string, typeof snapshot.fields[number]>) => {
        const actionFields = new Set(candidate.actions.map(action => action.fieldId))
        if (actionFields.size !== candidate.actions.length || new Set(candidate.actions.map(action => action.actionId)).size !== candidate.actions.length) return false
        return !candidate.actions.some(action => {
          const field = catalog.get(action.fieldId)
          return !field || !actionAllowed(action, field) || action.type === 'read_field' || action.source.type === 'model'
        })
      }
      let plan = fillPlanSchema.parse(adapter.plan(snapshot, resume.profile))
      if (!validate(plan, fields)) return await this.localRunFailed(signal)
      const results: FieldResult[] = [...carried, ...pendingManualResults(snapshot, plan, carried)]
      const run = { snapshot, actions: plan.actions.map(({ actionId, fieldId, type }) => ({ actionId, fieldId, type })), manualFieldIds: results.filter(result => result.status === 'manual').map(result => result.fieldId) }
      const mappedFields = (candidate: FillPlan) => candidate.actions.filter(action => !fields.get(action.fieldId)?.semanticRole).length
      this.update({ mode: plan.modelMode, analysis: { fields: fields.size, mapped: mappedFields(plan), groups: snapshot.repeatableGroups.length }, progress: { completed: results.length, total: fields.size } })
      if (carried.length === 0 && plan.actions.length && !ownerWindow(this.root).confirm(`专用填写：将尝试填写 ${plan.actions.length} 个字段。此网站可能自动保存，是否继续？`)) {
        this.update({ status: 'blocked', reason: 'site_not_confirmed' })
        await this.recordLog().catch(() => {})
        return this.getState()
      }
      // 步骤切换或增栏会改变字段集合；重新采集后把新快照与尚未登记的动作补送到当前会话，
      // 否则服务端只知道首次快照，结束时会把新增字段判为未知动作或覆盖率不一致。
      const sentActionIds = new Set<string>()
      const sentManualFieldIds = new Set<string>()
      let syncedStructure = ''
      let resyncFailed = false
      const manualIdsInSnapshot = () => {
        const fieldIds = new Set(snapshot.fields.map(field => field.fieldId))
        return [...new Set(results.filter(result => result.status === 'manual' && fieldIds.has(result.fieldId)).map(result => result.fieldId))]
      }
      const markSessionSynced = () => {
        for (const action of plan.actions) sentActionIds.add(action.actionId)
        for (const fieldId of manualIdsInSnapshot()) sentManualFieldIds.add(fieldId)
        syncedStructure = companyStructureSignature(snapshot)
      }
      const syncSessionIfNeeded = async () => {
        if (resyncFailed || !this.state.sessionId || !this.state.connected) return
        const structure = companyStructureSignature(snapshot)
        const actions = plan.actions.filter(action => !sentActionIds.has(action.actionId)).map(({ actionId, fieldId, type }) => ({ actionId, fieldId, type }))
        const manualFieldIds = manualIdsInSnapshot().filter(fieldId => !sentManualFieldIds.has(fieldId))
        if (structure === syncedStructure && !actions.length && !manualFieldIds.length) return
        try {
          await this.syncLocalRun(this.state.sessionId, snapshot, actions, manualFieldIds)
          markSessionSynced()
        } catch {
          resyncFailed = true
          this.addDiagnostic({ phase: 'transport', level: 'warning', code: 'local_session_resync_failed', message: '页面结构变化后未能同步任务记录', parser: adapter.parser })
        }
      }
      if (!this.state.sessionId) {
        await this.registerLocalRun(run, resume, signal, { skipModel: true })
        if (this.state.sessionId) markSessionSynced()
      } else {
        await syncSessionIfNeeded()
      }
      let blocked: string | undefined
      const blockedGroups = new Set<string>()
      const verified = new Map<string, FillAction>()
      const attempted = new Set<string>()
      // 增栏会改变页面结构：成功后重新采集并重新规划，让新卡片的字段进入队列。
      let queue = plan.actions.slice()
      for (let index = 0; index < queue.length; index++) {
        const action = queue[index]
        // 重新规划会重复产出未成功的动作，已经尝试过的不再重试，避免死循环。
        if (attempted.has(action.actionId)) continue
        attempted.add(action.actionId)
        if (signal.aborted) return this.getState()
        const field = fields.get(action.fieldId)
        const actionGroup = action.groupId || snapshot.repeatableGroups.find(group => group.sectionId === field?.sectionId)?.groupId
        const base = { actionId: action.actionId, fieldId: action.fieldId, label: field?.label, verified: false }
        if (actionGroup && blockedGroups.has(actionGroup)) {
          results.push({ ...base, status: 'skipped', reason: 'record_group_blocked' })
          continue
        }
        if (blocked || !canWrite()) {
          blocked ??= 'form_route_changed'
          results.push({ ...base, status: 'skipped', reason: blocked })
          continue
        }
        this.update({ status: 'filling', currentField: field?.label, progress: { completed: results.length, total: fields.size } })
        const outcome = await adapter.execute(this.root, action, signal)
        if (signal.aborted) return this.getState()
        const userOwned = ['existing_value_preserved', 'existing_record_preserved', 'trusted_user_edit_before_write'].includes(outcome.reason)
        // 单字段写入或回读失败只影响当前字段。只有页面路由/适配器身份变化才阻断整轮，
        // 记录级结构动作失败时阻断当前记录组，避免一个日期字段失败扩散成整页停止。
        const saveBlocked = groupLocalSaveFailure(action.type, outcome.reason)
        const needsUser = userOwned || outcome.reason === 'page_option_not_found' || saveBlocked
        const routeWritable = canWrite()
        const fieldFailureContinues = siteFieldFailureContinues(routeWritable, action.type)
        const verifyAction = outcome.verifiedValue !== undefined ? { ...action, value: outcome.verifiedValue } : action
        const verifiedWrite = outcome.status === 'filled' && outcome.verified && routeWritable && adapter.verify(this.root, verifyAction)
        if (!routeWritable) blocked ??= 'form_route_changed'
        if (!fieldFailureContinues && action.type === 'add_record' && !verifiedWrite && actionGroup) blockedGroups.add(actionGroup)
        const mappingTier = effectiveMappingTier(action.mappingTier, outcome.mappingTier)
        const matchScore = outcome.matchScore ?? action.matchScore
        const matchMargin = outcome.matchMargin ?? action.matchMargin
        const runnerUpLabel = outcome.runnerUpLabel ?? action.runnerUpLabel
        const matchEvidence = mappingTier ? { mappingTier, ...(matchScore === undefined ? {} : { matchScore }), ...(matchMargin === undefined ? {} : { matchMargin }), ...(runnerUpLabel ? { runnerUpLabel } : {}) } : {}
        if (verifiedWrite) {
          verified.set(action.actionId, verifyAction)
          results.push({ ...base, status: 'filled', verified: true, reason: 'verified', ...matchEvidence })
        } else {
          results.push({ ...base, status: outcome.status !== 'blocked' && needsUser ? 'manual' : 'failed', reason: outcome.status === 'filled' ? 'readback_mismatch' : outcome.reason, ...matchEvidence })
        }
        if (saveBlocked && actionGroup) blockedGroups.add(actionGroup)
        // 适配器显式返回 blocked 表示弹层、验证码或回滚无法确认，必须停在当前字段，不能继续点击后续控件。
        if (outcome.status === 'blocked') { blocked ??= outcome.reason || 'page_popup_blocked'; break }
        if (verifiedWrite && (action.type === 'add_record' || action.type === 'save_record' || adapter.refreshAfterWrite)) {
          snapshot = pageSnapshotSchema.parse(adapter.capture(this.root))
          this.companySnapshot = snapshot
          fields = new Map(snapshot.fields.map(item => [item.fieldId, item]))
          const next = fillPlanSchema.parse(adapter.plan(snapshot, resume.profile))
          if (!validate(next, fields)) { blocked ??= 'site_write_failed'; break }
          plan = next
          results.push(...pendingManualResults(snapshot, plan, results))
          queue = next.actions.filter(item => !attempted.has(item.actionId))
          index = -1
          this.update({ analysis: { fields: fields.size, mapped: mappedFields(plan), groups: snapshot.repeatableGroups.length } })
          await syncSessionIfNeeded()
        }
      }
      blocked ??= pendingRecordSaveGroup(snapshot, plan)
      const final = results.map(result => reconcileFinalFieldResult({
        result,
        action: verified.get(result.actionId),
        currentField: fields.get(result.fieldId),
        canVerify: canWrite(),
        verify: () => {
          const action = verified.get(result.actionId)
          return !!action && adapter.verify(this.root, action)
        },
      }))
      stepResults = final
      stepSnapshot = snapshot
      stepBlocked = blocked
      // 分步页面：用户保存并进入下一步后继续填写，结果累加到同一轮。
      // 等待下一步之前先发布本轮结果，否则面板和验收脚本读不到字段级数字。
      this.update({ results: final, summary: summarize(final), progress: { completed: final.length, total: final.length } })
      const key = adapter.stepKey?.(this.root)
      if (key && !blocked && canWrite()) stepContinue = await this.waitForStepChange(adapter, key, startUrl, signal)
    } catch { return await this.localRunFailed(signal) }
    finally {
      this.companySnapshot = undefined
      adapter.dispose?.(this.root)
    }
    if (stepContinue) return this.fillCompany(route, signal, resume, stepResults)
    return await this.finishLocalRun(stepSnapshot!, stepResults, stepBlocked, signal)
  }

  /** 等待用户保存并进入下一步；步骤没有可填内容、路由变化或超时都结束等待。 */
  private async waitForStepChange(adapter: Extract<FormRoute, { kind: 'site' }>['adapter'], key: string, startUrl: string, signal: AbortSignal): Promise<boolean> {
    const view = ownerWindow(this.root)
    const deadline = Date.now() + 90000
    this.update({ status: 'filling', currentField: '等待进入下一步' })
    while (Date.now() < deadline) {
      if (signal.aborted || this.disposed) return false
      await new Promise<void>(resolve => view.setTimeout(resolve, 500))
      if (ownerWindow(this.root).location.href !== startUrl) return false
      const next = adapter.stepKey?.(this.root)
      if (next === null || next === undefined) return false
      if (next !== key) return true
    }
    return false
  }

  /** 无记录级保存时先把记录全部增出来，再一次分析一次填完，避免每次增栏都重新分析。 */
  private async expandRecordsWithoutSave(plan: FillPlan, executor: FormExecutor, signal: AbortSignal): Promise<FieldResult[]> {
    const results: FieldResult[] = []
    if (plan.actions.some(action => action.purpose === 'record_gate')) return results
    for (const task of plan.recordTasks || []) {
      for (let guard = 0; guard < 30; guard++) {
        if (signal.aborted || this.disposed) return results
        const snapshot = this.captureEngine.capture()
        const group = snapshot.repeatableGroups.find(item => item.groupId === task.groupId)
        if (!group?.addButtonId || group.recordCount >= task.targetCount) break
        // 只执行计划里已登记的增栏动作，服务端结果校验要求 actionId 可追溯。
        const add = plan.actions.find(action => action.type === 'add_record' && action.groupId === task.groupId && action.recordIndex === group.recordCount && action.afterRecordIndex === -1)
        if (!add) break
        const result = await executor.executeAction(add, signal)
        results.push(result)
        if (result.status !== 'filled') break
        const binding = this.captureEngine.groups.get(task.groupId)
        const record = binding?.records[group.recordCount]
        // 出现记录级保存按钮时回到逐条流程，避免跳过当前记录必填校验。
        if (record && Array.from(record.querySelectorAll('button,[role="button"],input[type="submit"]')).some(button => /保存|确定|save|confirm/i.test(`${button.textContent || ''} ${button.getAttribute('aria-label') || ''}`))) return results
      }
    }
    return results
  }


  /** Beisen uses the isolated Phoenix adapter until the shared PlatformAdapter migration lands. */
  private async fillBeisen(signal: AbortSignal, resume: Resume): Promise<RuntimeState> {
    let catalog = captureBeisenPage(this.root)
    let snapshot = beisenPageSnapshot(this.root)
    let plan = planBeisen(snapshot, resume.profile)
    const results: FieldResult[] = []
    const processed = new Set<string>()
    const structureIds = new Set<string>()
    const completeRecords = new Set<string>()
    const blockedGroups = new Set<string>()
    const executedActions = new Map<string, FillAction>()
    let blocked = false
    this.addDiagnostic({ phase: 'capture', level: 'info', code: 'beisen_snapshot_captured', message: '已采集北森 Phoenix 表单结构', parser: 'beisen-phoenix-v1', counts: { fields: snapshot.fields.length } })
    this.update({
      status: 'analyzing',
      mode: 'rules',
      analysis: { fields: snapshot.fields.length, mapped: plan.actions.filter(action => action.type !== 'add_record' && !action.purpose).length, groups: snapshot.repeatableGroups.length },
      progress: { completed: 0, total: plan.actions.length },
    })

    try {
      const groupFor = (action: FillAction) => action.groupId || snapshot.repeatableGroups.find(group => group.sectionId === snapshot.fields.find(field => field.fieldId === action.fieldId)?.sectionId)?.groupId
      const refreshPlan = () => {
        catalog = captureBeisenPage(this.root)
        snapshot = beisenPageSnapshot(this.root)
        plan = planBeisen(snapshot, resume.profile)
        this.update({ analysis: { fields: snapshot.fields.length, mapped: plan.actions.filter(action => action.type !== 'add_record' && !action.purpose).length, groups: snapshot.repeatableGroups.length } })
      }
      for (let turn = 0; turn < 1000; turn++) {
        if (signal.aborted || this.disposed) return this.getState()
        let batch = plan.actions.filter(action => !groupFor(action) && action.type !== 'add_record' && !action.purpose && !processed.has(action.actionId))
        if (!batch.length) {
          for (const task of plan.recordTasks || []) {
            if (blockedGroups.has(task.groupId)) continue
            const group = snapshot.repeatableGroups.find(item => item.groupId === task.groupId)
            if (!group) continue
            const recordLimit = task.targetCount === 0 ? 1 : Math.min(task.targetCount, group.recordCount)
            for (let recordIndex = 0; recordIndex < recordLimit; recordIndex++) {
              const key = `${task.groupId}:${recordIndex}`
              if (completeRecords.has(key)) continue
              batch = plan.actions.filter(action =>
                groupFor(action) === task.groupId
                && action.type !== 'add_record'
                && !action.purpose
                && (action.recordIndex || 0) === recordIndex
                && !processed.has(action.actionId)
              )
              if (batch.length) break
              const fieldIds = new Set(snapshot.fields
                .filter(field => field.sectionId === group.sectionId && field.recordIndex === recordIndex && !field.semanticRole)
                .map(field => field.fieldId))
              const attempted = results.filter(result => fieldIds.has(result.fieldId) && !structureIds.has(result.actionId))
              if (!recordTaskCanAdvance(task.targetCount, attempted)) {
                blockedGroups.add(task.groupId)
                break
              }
              completeRecords.add(key)
            }
            if (batch.length) break
            if (!blockedGroups.has(task.groupId)) {
              const add = plan.actions.find(action =>
                action.type === 'add_record'
                && action.groupId === task.groupId
                && action.recordIndex === group.recordCount
                && (action.afterRecordIndex === -1 || completeRecords.has(`${task.groupId}:${action.afterRecordIndex}`))
              )
              if (add) {
                batch = [add]
                break
              }
            }
          }
        }
        if (!batch.length) break
        let mutatedStructure = false
        for (const action of batch) {
          if (signal.aborted || this.disposed) return this.getState()
          const structure = action.type === 'add_record' || !!action.purpose
          if (structure) structureIds.add(action.actionId)
          let result: FieldResult
          if (action.type === 'add_record') {
            const group = snapshot.repeatableGroups.find(item => item.groupId === action.groupId)
            const section = group ? catalog.sections.find(item => `beisen:${item.sectionKey}` === group.sectionId) : undefined
            this.update({ status: 'preparing', currentField: group ? `新增${group.label}` : '新增经历' })
            if (!group?.addButtonId || !section || action.fieldId !== group.addButtonId || action.recordIndex !== group.recordCount || (action.afterRecordIndex !== -1 && !completeRecords.has(`${action.groupId}:${action.afterRecordIndex}`))) {
              result = { actionId: action.actionId, fieldId: action.fieldId, status: 'failed', reason: 'beisen_add_precondition_failed', verified: false, label: group?.label || '新增经历' }
            } else {
              const outcome = await addBeisenRecord(this.root as Document | HTMLElement, section.sectionKey, group.addButtonId, group.recordCount)
              result = { actionId: action.actionId, fieldId: action.fieldId, status: outcome.status === 'filled' ? 'filled' : 'failed', reason: outcome.reason, verified: outcome.verified, label: `新增${group.label}` }
              if (outcome.status === 'blocked') blocked = true
              if (outcome.status === 'filled') mutatedStructure = true
              if (outcome.status !== 'filled' && action.groupId) blockedGroups.add(action.groupId)
            }
          } else {
            const field = catalog.fields.find(item => item.fieldKey === action.fieldId)
            const label = field?.label || action.fieldId
            if (!field || action.type === 'read_field') {
              result = { actionId: action.actionId, fieldId: action.fieldId, status: 'skipped', reason: 'unsupported_beisen_action', verified: false, label }
            } else {
              const binding = resolveBeisenField(this.root, {
                fieldKey: field.fieldKey,
                sectionKey: field.sectionKey,
                recordIndex: field.recordIndex,
                label: field.label,
                occurrence: field.occurrence,
              })
              if (!binding) {
                result = { actionId: action.actionId, fieldId: action.fieldId, status: 'failed', reason: 'beisen_binding_not_found', verified: false, label }
              } else {
                this.update({ status: 'filling', currentField: label })
                const outcome = await fillBeisenField(binding, action.value)
                const mappingTier = effectiveMappingTier(action.mappingTier, outcome.mappingTier)
                result = {
                  actionId: action.actionId,
                  fieldId: action.fieldId,
                  status: outcome.status === 'filled' ? 'filled' : 'failed',
                  reason: outcome.reason,
                  verified: outcome.verified,
                  label,
                  ...(mappingTier ? { mappingTier } : {}),
                }
                if (outcome.status === 'blocked') blocked = true
              }
            }
          }
          results.push(this.annotateResult(result))
          processed.add(action.actionId)
          if (result.status === 'filled' && action.type !== 'add_record') executedActions.set(action.actionId, action)
          this.update({
            results: [...results],
            summary: summarize(results),
            fieldSummary: summarize(results.filter(item => !structureIds.has(item.actionId))),
            progress: { completed: results.length, total: Math.max(results.length, plan.actions.length) },
          })
          if (blocked || structure) break
          if (result.status === 'filled' && ['select_option', 'choose_radio', 'choose_checkbox'].includes(action.type)) {
            await new Promise(resolve => ownerWindow(this.root).setTimeout(resolve, 160))
            if (companyStructureSignature(beisenPageSnapshot(this.root)) !== companyStructureSignature(snapshot)) {
              mutatedStructure = true
              break
            }
          }
        }
        if (blocked) break
        if (mutatedStructure) refreshPlan()
      }

      if (!blocked && !signal.aborted && !this.disposed) {
        const document = this.root.nodeType === 9 ? this.root as Document : this.root.ownerDocument!
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
        await new Promise(resolve => ownerWindow(this.root).setTimeout(resolve, 220))
        const resultIndexes = new Map(results.map((result, index) => [result.actionId, index]))
        for (const [actionId, action] of executedActions) {
          const index = resultIndexes.get(actionId)
          if (index === undefined) continue
          const result = results[index]
          if (result.status !== 'filled') continue
          const field = catalog.fields.find(item => item.fieldKey === action.fieldId)
          const binding = field ? resolveBeisenField(this.root, {
            fieldKey: field.fieldKey,
            sectionKey: field.sectionKey,
            recordIndex: field.recordIndex,
            label: field.label,
            occurrence: field.occurrence,
          }) : null
          if (!binding || !beisenValueMatches(binding, action.value)) {
            results[index] = { ...result, status: 'failed', reason: 'readback_lost_after_redraw', verified: false }
          }
        }
      }

      const actionFields = new Set(results.map(result => result.fieldId))
      for (const manual of plan.manualFields) {
        if (actionFields.has(manual.fieldId)) continue
        results.push({
          actionId: `manual:${manual.fieldId}`,
          fieldId: manual.fieldId,
          status: 'manual',
          reason: manual.reason,
          verified: false,
          label: catalog.fields.find(field => field.fieldKey === manual.fieldId)?.label,
        })
        actionFields.add(manual.fieldId)
      }
      for (const action of plan.actions) {
        if (processed.has(action.actionId)) continue
        const structure = action.type === 'add_record' || !!action.purpose
        if (structure) structureIds.add(action.actionId)
        const group = snapshot.repeatableGroups.find(item => item.groupId === action.groupId)
        results.push({
          actionId: action.actionId,
          fieldId: action.fieldId,
          status: 'skipped',
          reason: blocked ? 'page_popup_blocked' : structure ? 'record_dependency_unresolved' : 'not_executed',
          verified: false,
          label: action.type === 'add_record' ? group ? `新增${group.label}` : '新增经历' : catalog.fields.find(field => field.fieldKey === action.fieldId)?.label || action.fieldId,
        })
      }
      const summary = summarize(results)
      this.update({
        status: blocked ? 'blocked' : 'closed',
        results,
        summary,
        fieldSummary: summary,
        currentField: undefined,
        progress: { completed: results.length, total: plan.actions.length },
        reason: blocked ? 'page_popup_blocked' : undefined,
      })
      this.addDiagnostic({
        phase: 'readback',
        level: blocked || summary.failed ? 'warning' : 'info',
        code: blocked ? 'page_popup_blocked' : 'beisen_field_readback_complete',
        message: blocked ? '北森弹层未收起，已停止后续页面操作' : '北森逐字段回读和重绘后校验已完成',
        parser: 'beisen-phoenix-v1',
        counts: summary,
        details: results.map(result => {
          const field = snapshot.fields.find(item => item.fieldId === result.fieldId)
          return { field: result.label || field?.label || '未识别字段', status: result.status, reason: result.reason, recordIndex: field?.recordIndex, section: field ? snapshot.sections.find(item => item.sectionId === field.sectionId)?.label || field.sectionId : undefined, controlType: field?.controlType }
        }),
      })
      await this.recordLog().catch(() => {})
      return this.getState()
    } catch (error) {
      if (!signal.aborted && !this.disposed) {
        this.addDiagnostic({ phase: 'fill', level: 'error', code: 'beisen_fill_failed', message: error instanceof Error ? error.message.slice(0, 500) : '北森填写异常', parser: 'beisen-phoenix-v1' })
        this.update({ status: 'failed', reason: 'beisen_fill_failed' })
        await this.recordLog().catch(() => {})
      }
      return this.getState()
    }
  }

  /** Feishu remains isolated behind its ATSX adapter until the shared PlatformAdapter migration lands. */
  private async fillFeishu(signal: AbortSignal, resume: Resume): Promise<RuntimeState> {
    let catalog = captureFeishuPage(this.root)
    let snapshot = feishuPageSnapshot(this.root)
    let plan = planFeishu(snapshot, resume.profile, { overwriteExisting: true })
    const results: FieldResult[] = []
    const processed = new Set<string>()
    const structureIds = new Set<string>()
    const completeRecords = new Set<string>()
    const blockedGroups = new Set<string>()
    const executedActions = new Map<string, FillAction>()
    let blocked = false
    const sentActionIds = new Set<string>()
    const sentManualFieldIds = new Set<string>()
    let syncedStructure = ''
    let resyncFailed = false
    const clientActions = (candidate: FillPlan) => candidate.actions.map(({ actionId, fieldId, type }) => ({ actionId, fieldId, type }))
    const manualIdsForPlan = (candidate: FillPlan) => [...new Set(candidate.manualFields.map(item => item.fieldId))]
    const markSessionSynced = () => {
      for (const action of plan.actions) sentActionIds.add(action.actionId)
      for (const fieldId of manualIdsForPlan(plan)) sentManualFieldIds.add(fieldId)
      syncedStructure = companyStructureSignature(snapshot)
    }
    const syncSessionIfNeeded = async () => {
      if (resyncFailed || !this.state.sessionId || !this.state.connected) return
      const structure = companyStructureSignature(snapshot)
      const actions = plan.actions.filter(action => !sentActionIds.has(action.actionId)).map(({ actionId, fieldId, type }) => ({ actionId, fieldId, type }))
      const manualFieldIds = manualIdsForPlan(plan).filter(fieldId => !sentManualFieldIds.has(fieldId))
      if (structure === syncedStructure && !actions.length && !manualFieldIds.length) return
      try {
        await this.syncLocalRun(this.state.sessionId, snapshot, actions, manualFieldIds)
        markSessionSynced()
      } catch {
        resyncFailed = true
        this.addDiagnostic({ phase: 'transport', level: 'warning', code: 'feishu_session_resync_failed', message: '页面结构变化后未能同步飞书任务记录', parser: 'feishu-atsx-v1' })
      }
    }
    this.addDiagnostic({ phase: 'capture', level: 'info', code: 'feishu_snapshot_captured', message: '已采集 Feishu ATSX 表单结构', parser: 'feishu-atsx-v1', counts: { fields: snapshot.fields.length } })
    this.update({
      status: 'analyzing',
      mode: 'rules',
      analysis: { fields: snapshot.fields.length, mapped: plan.actions.filter(action => action.type !== 'add_record' && !action.purpose).length, groups: snapshot.repeatableGroups.length },
      progress: { completed: 0, total: plan.actions.length },
    })

    try {
      if (!this.state.sessionId) {
        await this.registerLocalRun({ snapshot, actions: clientActions(plan), manualFieldIds: manualIdsForPlan(plan) }, resume, signal, { skipModel: true })
        if (this.state.sessionId) markSessionSynced()
      }
      const groupFor = (action: FillAction) => action.groupId || snapshot.repeatableGroups.find(group => group.sectionId === snapshot.fields.find(field => field.fieldId === action.fieldId)?.sectionId)?.groupId
      const refreshPlan = () => {
        catalog = captureFeishuPage(this.root)
        snapshot = feishuPageSnapshot(this.root)
        plan = planFeishu(snapshot, resume.profile, { overwriteExisting: true })
        this.update({ analysis: { fields: snapshot.fields.length, mapped: plan.actions.filter(action => action.type !== 'add_record' && !action.purpose).length, groups: snapshot.repeatableGroups.length } })
      }
      for (let turn = 0; turn < 1000; turn++) {
        if (signal.aborted || this.disposed) return this.getState()
        let batch = plan.actions.filter(action => !groupFor(action) && action.type !== 'add_record' && !action.purpose && !processed.has(action.actionId))
        if (!batch.length) {
          for (const task of plan.recordTasks || []) {
            if (blockedGroups.has(task.groupId)) continue
            const group = snapshot.repeatableGroups.find(item => item.groupId === task.groupId)
            if (!group) continue
            const recordLimit = task.targetCount === 0 ? 1 : Math.min(task.targetCount, group.recordCount)
            for (let recordIndex = 0; recordIndex < recordLimit; recordIndex++) {
              const key = `${task.groupId}:${recordIndex}`
              if (completeRecords.has(key)) continue
              batch = plan.actions.filter(action =>
                groupFor(action) === task.groupId
                && action.type !== 'add_record'
                && !action.purpose
                && (action.recordIndex || 0) === recordIndex
                && !processed.has(action.actionId)
              )
              if (batch.length) break
              const fieldIds = new Set(snapshot.fields
                .filter(field => field.sectionId === group.sectionId && field.recordIndex === recordIndex && !field.semanticRole)
                .map(field => field.fieldId))
              const attempted = results.filter(result => fieldIds.has(result.fieldId) && !structureIds.has(result.actionId))
              if (!feishuRecordCanAdvance(task.targetCount, attempted)) {
                blockedGroups.add(task.groupId)
                break
              }
              completeRecords.add(key)
            }
            if (batch.length) break
            if (!blockedGroups.has(task.groupId)) {
              const add = plan.actions.find(action =>
                action.type === 'add_record'
                && action.groupId === task.groupId
                && action.recordIndex === group.recordCount
                && (action.afterRecordIndex === -1 || completeRecords.has(`${task.groupId}:${action.afterRecordIndex}`))
              )
              if (add) {
                batch = [add]
                break
              }
            }
          }
        }
        if (!batch.length) break
        let mutatedStructure = false
        for (const action of batch) {
          if (signal.aborted || this.disposed) return this.getState()
          const structure = action.type === 'add_record' || !!action.purpose
          if (structure) structureIds.add(action.actionId)
          let result: FieldResult
          if (action.type === 'add_record') {
            const group = snapshot.repeatableGroups.find(item => item.groupId === action.groupId)
            const section = group ? catalog.sections.find(item => `feishu:${item.sectionKey}` === group.sectionId) : undefined
            this.update({ status: 'preparing', currentField: group ? `新增${group.label}` : '新增经历' })
            if (!group?.addButtonId || !section || action.fieldId !== group.addButtonId || action.recordIndex !== group.recordCount || (action.afterRecordIndex !== -1 && !completeRecords.has(`${action.groupId}:${action.afterRecordIndex}`))) {
              result = { actionId: action.actionId, fieldId: action.fieldId, status: 'failed', reason: 'feishu_add_precondition_failed', verified: false, label: group?.label || '新增经历' }
            } else {
              const outcome = await addFeishuRecord(this.root as Document | HTMLElement, section.sectionKey, group.recordCount)
              result = { actionId: action.actionId, fieldId: action.fieldId, status: outcome.status === 'filled' ? 'filled' : 'failed', reason: outcome.reason, verified: outcome.verified, label: `新增${group.label}` }
              if (outcome.status === 'blocked') blocked = true
              if (outcome.status === 'filled') mutatedStructure = true
              if (outcome.status !== 'filled' && action.groupId) blockedGroups.add(action.groupId)
            }
          } else {
            const field = catalog.fields.find(item => item.fieldKey === action.fieldId)
            const label = field?.label || action.fieldId
            if (!field || action.type === 'read_field') {
              result = { actionId: action.actionId, fieldId: action.fieldId, status: 'skipped', reason: 'unsupported_feishu_action', verified: false, label }
            } else {
              const binding = resolveFeishuField(this.root, {
                fieldKey: field.fieldKey,
                sectionKey: field.sectionKey,
                recordIndex: field.recordIndex,
                label: field.label,
                occurrence: field.occurrence,
              })
              if (!binding) {
                result = { actionId: action.actionId, fieldId: action.fieldId, status: 'failed', reason: 'feishu_binding_not_found', verified: false, label }
              } else {
                this.update({ status: 'filling', currentField: label })
                const outcome = await fillFeishuField(binding, action.value)
                const mappingTier = effectiveMappingTier(action.mappingTier, outcome.mappingTier)
                result = {
                  actionId: action.actionId,
                  fieldId: action.fieldId,
                  status: outcome.status === 'filled' ? 'filled' : 'failed',
                  reason: outcome.reason,
                  verified: outcome.verified,
                  label,
                  ...(mappingTier ? { mappingTier } : {}),
                }
                if (outcome.status === 'blocked') blocked = true
              }
            }
          }
          results.push(this.annotateResult(result))
          processed.add(action.actionId)
          if (result.status === 'filled' && action.type !== 'add_record') executedActions.set(action.actionId, action)
          this.update({
            results: [...results],
            summary: summarize(results),
            fieldSummary: summarize(results.filter(item => !structureIds.has(item.actionId))),
            progress: { completed: results.length, total: Math.max(results.length, plan.actions.length) },
          })
          if (blocked || structure) break
          if (result.status === 'filled' && ['select_option', 'choose_radio', 'choose_checkbox'].includes(action.type)) {
            await new Promise(resolve => ownerWindow(this.root).setTimeout(resolve, 160))
            if (companyStructureSignature(feishuPageSnapshot(this.root)) !== companyStructureSignature(snapshot)) {
              mutatedStructure = true
              break
            }
          }
        }
        if (blocked) break
        if (mutatedStructure) {
          refreshPlan()
          await syncSessionIfNeeded()
        }
      }

      if (!blocked && !signal.aborted && !this.disposed) {
        const document = this.root.nodeType === 9 ? this.root as Document : this.root.ownerDocument!
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
        await new Promise(resolve => ownerWindow(this.root).setTimeout(resolve, 220))
        const resultIndexes = new Map(results.map((result, index) => [result.actionId, index]))
        for (const [actionId, action] of executedActions) {
          const index = resultIndexes.get(actionId)
          if (index === undefined) continue
          const result = results[index]
          if (result.status !== 'filled') continue
          const field = catalog.fields.find(item => item.fieldKey === action.fieldId)
          const binding = field ? resolveFeishuField(this.root, {
            fieldKey: field.fieldKey,
            sectionKey: field.sectionKey,
            recordIndex: field.recordIndex,
            label: field.label,
            occurrence: field.occurrence,
          }) : null
          if (!binding || !feishuValueMatches(binding, action.value)) {
            results[index] = { ...result, status: 'failed', reason: 'readback_lost_after_redraw', verified: false }
          }
        }
      }

      const actionFields = new Set(results.map(result => result.fieldId))
      for (const manual of plan.manualFields) {
        if (actionFields.has(manual.fieldId)) continue
        results.push({
          actionId: `manual:${manual.fieldId}`,
          fieldId: manual.fieldId,
          status: 'manual',
          reason: manual.reason,
          verified: false,
          label: catalog.fields.find(field => field.fieldKey === manual.fieldId)?.label,
        })
        actionFields.add(manual.fieldId)
      }
      for (const action of plan.actions) {
        if (processed.has(action.actionId)) continue
        const structure = action.type === 'add_record' || !!action.purpose
        if (structure) structureIds.add(action.actionId)
        const group = snapshot.repeatableGroups.find(item => item.groupId === action.groupId)
        results.push({
          actionId: action.actionId,
          fieldId: action.fieldId,
          status: 'skipped',
          reason: blocked ? 'page_popup_blocked' : structure ? 'record_dependency_unresolved' : 'not_executed',
          verified: false,
          label: action.type === 'add_record' ? group ? `新增${group.label}` : '新增经历' : catalog.fields.find(field => field.fieldKey === action.fieldId)?.label || action.fieldId,
        })
      }
      await syncSessionIfNeeded()
      return await this.finishLocalRun(snapshot, results, blocked ? 'page_popup_blocked' : undefined, signal)
    } catch (error) {
      if (!signal.aborted && !this.disposed) {
        this.addDiagnostic({ phase: 'fill', level: 'error', code: 'feishu_fill_failed', message: error instanceof Error ? error.message.slice(0, 500) : 'Feishu 填写异常', parser: 'feishu-atsx-v1' })
        this.update({ status: 'failed', reason: 'feishu_fill_failed' })
        if (this.state.sessionId) await this.closeSession(this.state.sessionId)
        await this.recordLog().catch(() => {})
      }
      return this.getState()
    }
  }

  /** Create or refresh the server-visible task ledger without sending local plan answer values. */
  private async syncDayeeSession(snapshot: PageSnapshot, plan: FillPlan): Promise<boolean> {
    if (!this.workspace || !this.state.connected) return false
    const resumeId = this.state.activeResumeId
    if (!resumeId) return false
    let sessionId = this.state.sessionId
    try {
      if (!sessionId) {
        sessionId = await this.transport.createSession({
          installId: this.workspace.installId,
          extensionVersion: VERSION,
          hostname: snapshot.page.hostname,
          pageUrl: snapshot.page.url,
          company: this.state.company,
          position: this.state.position,
          resumeId,
        })
        this.update({ sessionId })
      }
      await this.transport.analyze(sessionId, snapshot)
      await this.transport.clientPlan(sessionId, {
        runtimeVersion: VERSION,
        platform: 'dayee',
        parser: 'dayee-antd-v1',
        actions: plan.actions.map(action => ({ actionId: action.actionId, fieldId: action.fieldId, type: action.type })),
        manualFieldIds: [...new Set(plan.manualFields.map(field => field.fieldId))],
      })
      await this.transport.event(sessionId, { event: 'started' })
      return true
    } catch {
      if (sessionId) await this.closeSession(sessionId)
      this.addDiagnostic({
        phase: 'transport',
        level: 'warning',
        code: 'dayee_session_tracking_failed',
        message: '服务端任务追踪不可用，继续使用本地确认资料',
        parser: 'dayee-antd-v1',
      })
      this.update({ sessionId: null, connected: false, offline: !!this.workspace?.resumes.length, reason: 'offline_cached_plan' })
      return false
    }
  }

  /** Dayee requires explicit acknowledgement because Hotjob persists form changes by itself. */
  private async fillDayee(signal: AbortSignal, resume: Resume): Promise<RuntimeState> {
    let catalog = captureDayeePage(this.root)
    let snapshot = dayeePageSnapshot(this.root)
    let plan = planDayee(snapshot, resume.profile)
    this.addDiagnostic({ phase: 'capture', level: 'info', code: 'dayee_snapshot_captured', message: '已采集 Hotjob Ant Design 表单结构', parser: 'dayee-antd-v1', counts: { fields: snapshot.fields.length } })
    this.update({
      status: 'analyzing',
      mode: 'rules',
      analysis: { fields: snapshot.fields.length, mapped: plan.actions.filter(action => action.type !== 'add_record' && !action.purpose).length, groups: snapshot.repeatableGroups.length },
      progress: { completed: 0, total: plan.actions.length },
    })

    const accepted = ownerWindow(this.root).confirm('Hotjob 会在填写过程中自动保存简历。是否继续填写？')
    if (!accepted) {
      const results: FieldResult[] = [
        ...plan.manualFields.map(manual => ({
          actionId: `manual:${manual.fieldId}`,
          fieldId: manual.fieldId,
          status: 'manual' as const,
          reason: manual.reason,
          verified: false,
          label: catalog.fields.find(field => field.fieldKey === manual.fieldId)?.label,
        })),
        ...plan.actions.map(action => ({
          actionId: action.actionId,
          fieldId: action.fieldId,
          status: 'skipped' as const,
          reason: 'dayee_auto_save_not_confirmed',
          verified: false,
          label: action.type === 'add_record'
            ? snapshot.repeatableGroups.find(group => group.groupId === action.groupId)?.label
            : catalog.fields.find(field => field.fieldKey === action.fieldId)?.label,
        })),
      ]
      const summary = summarize(results)
      this.addDiagnostic({
        phase: 'fill',
        level: 'warning',
        code: 'dayee_auto_save_not_confirmed',
        message: '用户未确认 Hotjob 自动保存，未修改页面',
        parser: 'dayee-antd-v1',
        counts: summary,
      })
      this.update({ status: 'blocked', results, summary, fieldSummary: summary, reason: 'dayee_auto_save_not_confirmed', progress: { completed: results.length, total: results.length } })
      await this.recordLog().catch(() => {})
      return this.getState()
    }

    await this.syncDayeeSession(snapshot, plan)
    const results: FieldResult[] = []
    const processed = new Set<string>()
    const structureIds = new Set<string>()
    const completeRecords = new Set<string>()
    const blockedGroups = new Set<string>()
    const executedActions = new Map<string, FillAction>()
    let blocked = false
    try {
      const groupFor = (action: FillAction) => action.groupId || snapshot.repeatableGroups.find(group => group.sectionId === snapshot.fields.find(field => field.fieldId === action.fieldId)?.sectionId)?.groupId
      const refreshPlan = async () => {
        catalog = captureDayeePage(this.root)
        snapshot = dayeePageSnapshot(this.root)
        plan = planDayee(snapshot, resume.profile)
        this.update({ analysis: { fields: snapshot.fields.length, mapped: plan.actions.filter(action => action.type !== 'add_record' && !action.purpose).length, groups: snapshot.repeatableGroups.length } })
        if (this.state.sessionId && this.state.connected) await this.syncDayeeSession(snapshot, plan)
      }
      for (let turn = 0; turn < 1000; turn++) {
        if (signal.aborted || this.disposed) return this.getState()
        let batch = plan.actions.filter(action => !groupFor(action) && action.type !== 'add_record' && !action.purpose && !processed.has(action.actionId))
        if (!batch.length) {
          for (const task of plan.recordTasks || []) {
            if (blockedGroups.has(task.groupId)) continue
            const group = snapshot.repeatableGroups.find(item => item.groupId === task.groupId)
            if (!group) continue
            const recordLimit = task.targetCount === 0 ? 1 : Math.min(task.targetCount, group.recordCount)
            for (let recordIndex = 0; recordIndex < recordLimit; recordIndex++) {
              const key = `${task.groupId}:${recordIndex}`
              if (completeRecords.has(key)) continue
              batch = plan.actions.filter(action =>
                groupFor(action) === task.groupId
                && action.type !== 'add_record'
                && !action.purpose
                && (action.recordIndex || 0) === recordIndex
                && !processed.has(action.actionId)
              )
              if (batch.length) break
              const fieldIds = new Set(snapshot.fields
                .filter(field => field.sectionId === group.sectionId && field.recordIndex === recordIndex && !field.semanticRole)
                .map(field => field.fieldId))
              const attempted = results.filter(result => fieldIds.has(result.fieldId) && !structureIds.has(result.actionId))
              if (!recordTaskCanAdvance(task.targetCount, attempted)) {
                blockedGroups.add(task.groupId)
                break
              }
              completeRecords.add(key)
            }
            if (batch.length) break
            if (!blockedGroups.has(task.groupId)) {
              const add = plan.actions.find(action =>
                action.type === 'add_record'
                && action.groupId === task.groupId
                && action.recordIndex === group.recordCount
                && (action.afterRecordIndex === -1 || completeRecords.has(`${task.groupId}:${action.afterRecordIndex}`))
              )
              if (add) {
                batch = [add]
                break
              }
            }
          }
        }
        if (!batch.length) break
        let mutatedStructure = false
        let refreshed = false
        for (const action of batch) {
          if (signal.aborted || this.disposed) return this.getState()
          const structure = action.type === 'add_record' || !!action.purpose
          if (structure) structureIds.add(action.actionId)
          let result: FieldResult
          if (action.type === 'add_record') {
            const group = snapshot.repeatableGroups.find(item => item.groupId === action.groupId)
            const section = group ? catalog.sections.find(item => `dayee:${item.sectionKey}` === group.sectionId) : undefined
            this.update({ status: 'preparing', currentField: group ? `新增${group.label}` : '新增经历' })
            if (!group?.addButtonId || !section || action.fieldId !== group.addButtonId || action.recordIndex !== group.recordCount || (action.afterRecordIndex !== -1 && !completeRecords.has(`${action.groupId}:${action.afterRecordIndex}`))) {
              result = { actionId: action.actionId, fieldId: action.fieldId, status: 'failed', reason: 'dayee_add_precondition_failed', verified: false, label: group?.label || '新增经历' }
            } else {
              const outcome = await addDayeeRecord(this.root, section.sectionKey)
              result = { actionId: action.actionId, fieldId: action.fieldId, status: outcome.status === 'filled' ? 'filled' : 'failed', reason: outcome.reason, verified: outcome.verified, label: `新增${group.label}` }
              if (outcome.status === 'blocked') blocked = true
              if (outcome.status === 'filled') mutatedStructure = true
              if (outcome.status !== 'filled' && action.groupId) blockedGroups.add(action.groupId)
            }
          } else {
            const field = catalog.fields.find(item => item.fieldKey === action.fieldId)
            const label = field?.label || action.fieldId
            if (!field || action.type === 'read_field' || typeof action.value !== 'string') {
              result = { actionId: action.actionId, fieldId: action.fieldId, status: 'skipped', reason: 'unsupported_dayee_action', verified: false, label }
            } else {
              const binding = resolveDayeeField(this.root, {
                fieldKey: field.fieldKey,
                sectionKey: field.sectionKey,
                recordIndex: field.recordIndex,
                label: field.label,
                occurrence: field.occurrence,
              })
              if (!binding) {
                result = { actionId: action.actionId, fieldId: action.fieldId, status: 'failed', reason: 'dayee_binding_not_found', verified: false, label }
              } else {
                this.update({ status: 'filling', currentField: label })
                const outcome = await fillDayeeField(binding, action.value, action.selectionContext?.educationLevel || '')
                const mappingTier = effectiveMappingTier(action.mappingTier, outcome.mappingTier)
                result = {
                  actionId: action.actionId,
                  fieldId: action.fieldId,
                  status: outcome.status === 'filled' ? 'filled' : 'failed',
                  reason: outcome.reason,
                  verified: outcome.verified,
                  label,
                  ...(mappingTier ? { mappingTier } : {}),
                }
                if (outcome.status === 'blocked') blocked = true
              }
            }
          }
          results.push(this.annotateResult(result))
          processed.add(action.actionId)
          if (result.status === 'filled' && action.type !== 'add_record') executedActions.set(action.actionId, action)
          this.update({
            results: [...results],
            summary: summarize(results),
            fieldSummary: summarize(results.filter(item => !structureIds.has(item.actionId))),
            progress: { completed: results.length, total: Math.max(results.length, plan.actions.length) },
          })
          if (blocked || structure) break
          // Conditional fields can render after a select/radio commit.
          if (action.type === 'select_option' || action.type === 'choose_radio') {
            await new Promise(resolve => ownerWindow(this.root).setTimeout(resolve, 250))
          }
          const nextCatalog = captureDayeePage(this.root)
          if (dayeeStructureSignature(nextCatalog) !== dayeeStructureSignature(catalog)) {
            await refreshPlan()
            refreshed = true
            break
          }
        }
        if (blocked) break
        if (refreshed) continue
        if (mutatedStructure) await refreshPlan()
      }

      if (!blocked && !signal.aborted && !this.disposed) {
        const document = this.root.nodeType === 9 ? this.root as Document : this.root.ownerDocument!
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
        await new Promise(resolve => ownerWindow(this.root).setTimeout(resolve, 220))
        const resultIndexes = new Map(results.map((result, index) => [result.actionId, index]))
        for (const [actionId, action] of executedActions) {
          const index = resultIndexes.get(actionId)
          if (index === undefined) continue
          const result = results[index]
          if (result.status !== 'filled') continue
          const field = catalog.fields.find(item => item.fieldKey === action.fieldId)
          const binding = field ? resolveDayeeField(this.root, {
            fieldKey: field.fieldKey,
            sectionKey: field.sectionKey,
            recordIndex: field.recordIndex,
            label: field.label,
            occurrence: field.occurrence,
          }) : null
          if (!binding || !dayeeValueMatches(binding, action.value as string)) {
            results[index] = { ...result, status: 'failed', reason: 'readback_lost_after_redraw', verified: false }
          }
        }
      }

      const actionFields = new Set(results.map(result => result.fieldId))
      for (const manual of plan.manualFields) {
        if (actionFields.has(manual.fieldId)) continue
        results.push({
          actionId: `manual:${manual.fieldId}`,
          fieldId: manual.fieldId,
          status: 'manual',
          reason: manual.reason,
          verified: false,
          label: catalog.fields.find(field => field.fieldKey === manual.fieldId)?.label,
        })
        actionFields.add(manual.fieldId)
      }
      for (const action of plan.actions) {
        if (processed.has(action.actionId)) continue
        const structure = action.type === 'add_record' || !!action.purpose
        if (structure) structureIds.add(action.actionId)
        const group = snapshot.repeatableGroups.find(item => item.groupId === action.groupId)
        results.push({
          actionId: action.actionId,
          fieldId: action.fieldId,
          status: 'skipped',
          reason: blocked ? 'page_popup_blocked' : structure ? 'record_dependency_unresolved' : 'not_executed',
          verified: false,
          label: action.type === 'add_record' ? group ? `新增${group.label}` : '新增经历' : catalog.fields.find(field => field.fieldKey === action.fieldId)?.label || action.fieldId,
        })
      }
      const summary = summarize(results)
      let resultError: string | undefined
      if (this.state.sessionId && this.state.connected) {
        try {
          await this.transport.event(this.state.sessionId, { event: 'filled', results, summary })
        } catch (error) {
          resultError = error instanceof ClientError ? `result_ack_${error.code}` : 'filled_event_pending'
          this.addDiagnostic({ phase: 'transport', level: 'error', code: 'filled_event_pending', message: '结果尚未被服务端确认', parser: 'dayee-antd-v1' })
          await this.closeSession(this.state.sessionId)
        }
      }
      this.update({
        status: blocked ? 'blocked' : resultError ? 'failed' : 'closed',
        results,
        summary,
        fieldSummary: summary,
        currentField: undefined,
        progress: { completed: results.length, total: plan.actions.length },
        reason: blocked ? 'page_popup_blocked' : resultError,
      })
      this.addDiagnostic({
        phase: 'readback',
        level: blocked || summary.failed ? 'warning' : 'info',
        code: blocked ? 'page_popup_blocked' : 'dayee_field_readback_complete',
        message: blocked ? 'Hotjob 页面操作受阻，已停止后续页面操作' : 'Hotjob 逐字段回读和重绘后校验已完成',
        parser: 'dayee-antd-v1',
        counts: summary,
        details: results.map(result => {
          const field = snapshot.fields.find(item => item.fieldId === result.fieldId)
          return { field: result.label || field?.label || '未识别字段', status: result.status, reason: result.reason, recordIndex: field?.recordIndex, section: field ? snapshot.sections.find(item => item.sectionId === field.sectionId)?.label || field.sectionId : undefined, controlType: field?.controlType }
        }),
      })
      await this.recordLog().catch(() => {})
      return this.getState()
    } catch (error) {
      if (!signal.aborted && !this.disposed) {
        this.addDiagnostic({ phase: 'fill', level: 'error', code: 'dayee_fill_failed', message: error instanceof Error ? error.message.slice(0, 500) : 'Hotjob 填写异常', parser: 'dayee-antd-v1' })
        this.update({ status: 'failed', reason: 'dayee_fill_failed' })
        if (this.state.sessionId) await this.closeSession(this.state.sessionId)
        await this.recordLog().catch(() => {})
      }
      return this.getState()
    }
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
    this.update({ status: 'closed', ...(this.busy || this.operation ? { reason: 'operation_cancelled' } : {}) })
    if (this.state.sessionId) await this.closeSession(this.state.sessionId)
    await this.recordLog().catch(() => {})
  }
  private closeSession(sessionId: string): Promise<void> {
    const pending = this.closingSessions.get(sessionId)
    if (pending) return pending
    const closing = this.transport.event(sessionId, { event: 'closed' }).catch(() => { this.update({ reason: 'session_close_pending' }) })
    this.closingSessions.set(sessionId, closing)
    return closing
  }
  private routeRuntime(route: FormRoute): Pick<SessionInput, 'platform' | 'parser'> & { parser: string; runtimeVersion: string } {
    if (route.kind === 'ats') return { platform: route.platform, parser: route.parser, runtimeVersion: VERSION }
    if (route.kind === 'site') return { platform: platformIds.find(id => id === route.adapter.platform), parser: route.parser, runtimeVersion: VERSION }
    if (route.kind === 'generic') return { platform: 'generic', parser: route.parser, runtimeVersion: VERSION }
    if (route.snapshot?.page.platform === 'generic') return { platform: 'generic', parser: 'generic-inspection-v1', runtimeVersion: VERSION }
    return { parser: 'unrouted', runtimeVersion: VERSION }
  }
  private runtimeInfo(): Pick<SessionInput, 'platform' | 'parser'> & { parser: string; runtimeVersion: string } {
    return this.routeRuntime(this.runRoute ?? this.route())
  }
  private async recordLog() {
    const document = this.root.nodeType === 9 ? this.root as Document : this.root.ownerDocument!
    const runtime = this.runtimeInfo()
    const log: RuntimeLog = { at: new Date().toISOString(), sessionId: this.state.sessionId, hostname: ownerWindow(this.root).location.hostname, status: this.state.status, extensionVersion: VERSION, ...runtime, summary: this.state.summary, coverage: this.state.coverage, results: [...this.state.repeatResults, ...this.state.results], diagnostics: this.diagnostics.splice(0) }
    this.update({ log: [...this.state.log, log].slice(-20) })
    await this.transport.saveLog(log)
  }
  private addDiagnostic(input: Omit<DiagnosticLog, 'id' | 'at' | 'sessionId' | 'hostname' | 'pageUrl' | 'pageTitle' | 'counts' | 'details'> & Partial<Pick<DiagnosticLog, 'counts' | 'details'>>) {
    const document = this.root.nodeType === 9 ? this.root as Document : this.root.ownerDocument!
    const details = input.details || []
    // 契约每条最多 200 个字段，大表单按批写入，避免整轮日志因一条超限丢失。
    for (let offset = 0; offset < Math.max(1, details.length); offset += 200) {
      this.diagnostics.push({ ...input, counts: input.counts || {}, details: details.slice(offset, offset + 200), id: crypto.randomUUID(), at: new Date().toISOString(), sessionId: this.state.sessionId, hostname: ownerWindow(this.root).location.hostname, pageUrl: safePageUrl(ownerWindow(this.root).location.href), pageTitle: document.title.slice(0, 300) })
    }
  }
  /** Attach a stable failure bucket while preserving the original user-facing reason. */
  private annotateResult(result: FieldResult): FieldResult {
    const failure = classifyFailure(result.reason, result.status)
    return failure ? { ...result, ...failure } : result
  }
  private update(patch: Partial<RuntimeState>) {
    this.state = { ...this.state, ...patch, ...(this.disposed ? { status: 'closed' as const } : {}) }
    for (const listener of this.listeners) listener(this.getState())
  }
}
