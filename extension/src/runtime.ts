/** 文件作用：浏览器插件模块，负责招聘页面识别、结构采集、本地填写和回读。 */
import { calculateFieldCoverage, fillPlanSchema, type DiagnosticLog, type FieldCoverage, type FieldResult, type FillSummary, type PageSnapshot, type FillAction, type FillPlan, type Resume } from '@recruitment/contracts'
import { PageCapture, type CaptureAdapter } from './capture'
import { ClientError, VERSION, type RuntimeLog, type RuntimeTransport, type SessionInput, type WorkspaceCache } from './client'
import { detectPage, watchDetection, type Detection } from './detector'
import { ownerWindow, type ScanRoot } from './dom'
import { FormExecutor, genericControlAdapter, type ControlAdapter } from './executor'
import { planOffline } from './planner'
import { addBeisenRecord, beisenPageSnapshot, beisenValueMatches, captureBeisenPage, detectBeisenPage, fillBeisenField, planBeisen, resolveBeisenField } from './platforms/beisen'
import { addFeishuRecord, captureFeishuPage, detectFeishuPage, feishuPageSnapshot, feishuValueMatches, fillFeishuField, planFeishu, resolveFeishuField } from './platforms/feishu'
import { addDayeeRecord, captureDayeePage, dayeePageSnapshot, dayeeValueMatches, detectDayeePage, fillDayeeField, planDayee, resolveDayeeField } from './platforms/dayee'
import { createMokaCapture, detectMokaPage, mokaControlAdapter } from './platforms/moka'
import { safePageUrl } from './safety'
import { popupOpen } from './popups'

function detectRuntime(root: ScanRoot): Detection {
  if (detectMokaPage(root)) {
    const controls = root.querySelectorAll('[class*="apply-field-"]').length
    return { eligible: true, reason: 'platform_moka', recognized: controls, controls }
  }
  if (detectBeisenPage(root)) {
    const controls = root.querySelectorAll('.form-item--phoenix').length
    return { eligible: true, reason: 'platform_beisen', recognized: controls, controls }
  }
  if (detectFeishuPage(root)) {
    const controls = root.querySelectorAll('.atsx-form-item').length
    return { eligible: true, reason: 'platform_feishu', recognized: controls, controls }
  }
  if (detectDayeePage(root)) {
    const controls = root.querySelectorAll('.form-cell .ant-form-item').length
    return { eligible: true, reason: 'platform_dayee', recognized: controls, controls }
  }
  return detectPage(root)
}

export type RuntimeStatus = 'loading' | 'unconnected' | 'ready' | 'preparing' | 'analyzing' | 'filling' | 'blocked' | 'closed' | 'failed'
export type RuntimeState = {
  status: RuntimeStatus; sessionId: string | null; connected: boolean; offline: boolean; eligible: boolean; detection: Detection;
  resumes: { id: string; name: string; revision: number }[]; activeResumeId: string | null; company: string; position: string;
  progress: { completed: number; total: number }; summary: FillSummary; results: FieldResult[]; repeatResults: FieldResult[];
  analysis?: { fields: number; mapped: number; groups: number }; currentField?: string; fieldSummary?: FillSummary; coverage?: FieldCoverage;
  log: RuntimeLog[]; reason?: string; mode: 'rules' | 'mock' | 'configured';
}
const zeroSummary = (): FillSummary => ({ filled: 0, failed: 0, manual: 0, skipped: 0 })


export function summarize(results: FieldResult[]): FillSummary {
  const summary = zeroSummary()
  for (const result of results) summary[result.status]++
  return summary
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

/** Feishu can add the next record after verified progress; unresolved values remain for user correction. */
export function feishuRecordCanAdvance(targetCount: number, attempted: FieldResult[]): boolean {
  return targetCount > 0 && attempted.some(result => result.status === 'filled' && result.verified)
}


export class RecruitmentRuntime {
  readonly captureEngine: PageCapture
  readonly captureAdapter: CaptureAdapter
  readonly controlAdapter: ControlAdapter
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
  constructor(readonly root: ScanRoot, readonly transport: RuntimeTransport) {
    const moka = detectMokaPage(root)
    this.captureEngine = moka ? createMokaCapture(root) : new PageCapture(root)
    this.captureAdapter = this.captureEngine.adapter
    this.controlAdapter = moka ? mokaControlAdapter : genericControlAdapter
    const detection = detectRuntime(root)
    const document = root.nodeType === 9 ? root as Document : root.ownerDocument!
    this.state = { status: 'loading', sessionId: null, connected: false, offline: false, eligible: detection.eligible, detection, resumes: [], activeResumeId: null, company: '', position: document.title.match(/([^·|]+)(?:申请表|招聘)/)?.[1]?.trim() || '', progress: { completed: 0, total: 0 }, summary: zeroSummary(), results: [], repeatResults: [], log: [], mode: 'rules' }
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
      this.update({ resumes: resumes.map(({ id, name, revision }) => ({ id, name, revision })), activeResumeId: resumes.some(resume => resume.id === selected) ? selected : resumes[0]?.id || null, connected, offline, reason, ...(!this.busy ? { status: resumes.length ? 'ready' : 'unconnected' } : {}) })
    } catch {
      if (this.disposed) return
      const cached = !!this.workspace?.resumes.length
      this.update({ connected: false, offline: cached, reason: 'extension_unavailable', ...(!this.busy ? { status: cached ? 'ready' : 'unconnected' } : {}) })
    }
  }

  getState(): RuntimeState { return structuredClone(this.state) }

  subscribe(listener: (state: RuntimeState) => void): () => void { if (!this.disposed) this.listeners.add(listener); listener(this.getState()); return () => { this.listeners.delete(listener) } }

  capture() {
    if (detectBeisenPage(this.root)) return beisenPageSnapshot(this.root)
    if (detectFeishuPage(this.root)) return feishuPageSnapshot(this.root)
    if (detectDayeePage(this.root)) return dayeePageSnapshot(this.root)
    return this.captureEngine.capture()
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
    const detection = detectRuntime(this.root)
    this.addDiagnostic({ phase: 'detect', level: detection.eligible ? 'info' : 'warning', code: detection.reason, message: detection.eligible ? '页面已识别为可填写表单' : '页面未达到可填写条件', parser: 'native-v1', counts: { controls: detection.controls, fields: detection.recognized } })
    const resume = this.workspace?.resumes.find(item => item.id === this.state.activeResumeId)
    if (!detection.eligible || !resume) {
      const reason = !resume ? 'no_confirmed_resume' : 'not_recruitment_form'
      this.addDiagnostic({ phase: 'detect', level: 'warning', code: reason, message: !resume ? '没有可用的确认简历' : '当前页面不是可填写招聘表单', parser: 'native-v1' })
      this.update({ status: 'failed', reason })
      await this.recordLog().catch(() => {})
      return this.getState()
    }
    this.busy = true
    this.update({ status: 'analyzing', sessionId: null, reason: undefined, analysis: undefined, currentField: undefined, fieldSummary: zeroSummary(), coverage: undefined, summary: zeroSummary(), progress: { completed: 0, total: 0 }, results: [], repeatResults: [] })
    if (signal.aborted || this.disposed) return this.getState()
    if (detectBeisenPage(this.root)) return this.fillBeisen(signal, resume)
    if (detectFeishuPage(this.root)) return this.fillFeishu(signal, resume)
    if (detectDayeePage(this.root)) return this.fillDayee(signal, resume)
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
      if (this.state.connected) {
        try {
          const sessionId = await this.transport.createSession(sessionInput)
          this.update({ sessionId })
          if (signal.aborted || this.disposed) { await this.closeSession(sessionId); return this.getState() }
        } catch { this.update({ connected: false, offline: true, reason: 'offline_cached_plan' }) }
      }
      const buildPlan = async (): Promise<FillPlan> => {
        if (signal.aborted || this.disposed) throw new Error('operation_cancelled')
        this.update({ status: 'analyzing', currentField: undefined })
        this.addDiagnostic({ phase: 'capture', level: 'info', code: 'snapshot_captured', message: '已只读采集字段、记录和门控依赖', parser: 'native-v2', counts: { fields: snapshot.fields.length } })
        let next = planOffline(snapshot, resume.profile)
        if (this.state.sessionId && this.state.connected) {
          // A later analysis failure cannot switch answer sources after earlier page mutations.
          const model = await this.transport.analyze(this.state.sessionId, snapshot)
          if (signal.aborted || this.disposed) throw new Error('operation_cancelled')
          next = fillPlanSchema.parse(await this.transport.plan(this.state.sessionId, model, this.state.company, this.state.position))
          if (signal.aborted || this.disposed) throw new Error('operation_cancelled')
          await this.transport.event(this.state.sessionId, { event: 'started' })
        }
        const mapped = snapshot.fields.filter(field => next.actions.some(action => action.fieldId === field.fieldId && !action.purpose)).length
        next.recordTasks ??= planOffline(snapshot, resume.profile).recordTasks
        this.update({ analysis: { fields: snapshot.fields.length, mapped, groups: snapshot.repeatableGroups.length }, mode: next.modelMode })
        const sectionLabels = new Map(snapshot.sections.map(section => [section.sectionId, section.label]))
        this.addDiagnostic({ phase: 'analyze', level: 'info', code: 'page_analyzed', message: '字段映射和记录依赖分析完成', parser: 'native-v2', counts: { fields: snapshot.fields.length, mapped }, details: snapshot.fields.map(field => {
          const manual = next.manualFields.find(item => item.fieldId === field.fieldId)
          const action = next.actions.find(item => item.fieldId === field.fieldId)
          return { field: field.label || '未识别字段', status: action ? 'mapped' : manual ? 'manual' : 'ignored', reason: manual?.reason, recordIndex: field.recordIndex, section: sectionLabels.get(field.sectionId) || field.sectionId, controlType: field.controlType, placeholder: field.placeholder || undefined, name: field.name || undefined }
        }) })
        this.addDiagnostic({ phase: 'plan', level: 'info', code: 'fill_plan_ready', message: '已生成包含门控与增栏条件的填写计划', parser: 'native-v2', counts: { fields: next.actions.length, manual: next.manualFields.length } })
        return next
      }
      let plan = await buildPlan()
      const document = this.root.nodeType === 9 ? this.root as Document : this.root.ownerDocument!
      if (this.captureAdapter.blocksOnResidualPopup && Array.from(document.querySelectorAll(this.captureAdapter.popupSelector)).some(popupOpen)) executor.blocked = true
      const groupFor = (action: FillAction) => action.groupId || snapshot.repeatableGroups.find(group => group.sectionId === snapshot.fields.find(field => field.fieldId === action.fieldId)?.sectionId)?.groupId
      const append = (result: FieldResult) => {
        results.push(result)
        processed.add(result.fieldId)
        this.update({ results: [...results], summary: summarize(results), fieldSummary: summarize(results.filter(item => !structureIds.has(item.actionId))), progress: { completed: results.length, total: results.length + plan.actions.filter(action => !processed.has(action.fieldId)).length } })
      }
      for (let turn = 0; turn < 1000; turn++) {
        if (signal.aborted || this.disposed) return this.getState()
        if (executor.blocked) break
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
            batch = plan.actions.filter(action => action.type !== 'add_record' && !action.purpose && groupFor(action) === task.groupId && (action.recordIndex || 0) === index && !processed.has(action.fieldId))
            if (batch.length) break
            const fieldIds = new Set(snapshot.fields.filter(field => field.sectionId === group.sectionId && field.recordIndex === index && !field.semanticRole).map(field => field.fieldId))
            const attempted = results.filter(result => fieldIds.has(result.fieldId))
            // Manual fields stay user-filled. Moka createBlock() does not validate the current record, so they must not block the next structural expansion.
            if (!recordTaskCanAdvance(task.targetCount, attempted)) { blockedGroups.add(task.groupId); break }
            completeRecords.add(key)
          }
          if (batch.length) break
          if (!blockedGroups.has(task.groupId)) {
            const add = plan.actions.find(action => action.type === 'add_record' && action.groupId === task.groupId && action.recordIndex === group.recordCount && (action.afterRecordIndex === -1 || completeRecords.has(`${task.groupId}:${action.afterRecordIndex}`)))
            if (add) { batch = [add]; break }
          }
        }
        if (!batch.length) break
        let mutatedStructure = false
        for (const action of batch) {
          if (signal.aborted || this.disposed) return this.getState()
          this.update({ status: action.purpose || action.type === 'add_record' ? 'preparing' : 'filling', currentField: this.captureEngine.fields.get(action.fieldId)?.field.label || '新增经历' })
          if (action.purpose || action.type === 'add_record') structureIds.add(action.actionId)
          const result = await executor.executeAction(action, signal, completeRecords)
          append(result)
          if (action.purpose || action.type === 'add_record') {
            // Multiple additions share one field ID, but remain distinct planned actions.
            if (action.type === 'add_record') processed.delete(action.fieldId)
            if (result.status !== 'filled') { if (action.groupId) blockedGroups.add(action.groupId) }
            else mutatedStructure = true
            break
          }
          if (executor.blocked) break
        }
        if (executor.blocked) break
        if (mutatedStructure) { snapshot = this.captureEngine.capture(); plan = await buildPlan() }
      }
      if (signal.aborted || this.disposed) return this.getState()
      const executedActions = new Set(results.map(result => result.actionId))
      for (const action of plan.actions) if (!executedActions.has(action.actionId) && (!processed.has(action.fieldId) || action.type === 'add_record')) {
        if (action.purpose || action.type === 'add_record') structureIds.add(action.actionId)
        results.push({ actionId: action.actionId, fieldId: action.fieldId, status: 'skipped', verified: false, reason: executor.blocked ? 'page_popup_blocked' : 'record_dependency_unresolved', label: this.captureEngine.fields.get(action.fieldId)?.field.label || '新增经历' })
      }
      const actionFields = new Set(results.map(result => result.fieldId))
      for (const manual of plan.manualFields) if (!actionFields.has(manual.fieldId)) {
        results.push({ actionId: `manual:${manual.fieldId}`, fieldId: manual.fieldId, status: 'manual', reason: manual.reason, verified: false, label: this.captureEngine.fields.get(manual.fieldId)?.field.label })
        actionFields.add(manual.fieldId)
      }
      const summary = summarize(results)
      const coverage = calculateFieldCoverage(snapshot.fields, results)
      this.update({ results, summary, coverage, fieldSummary: summarize(results.filter(result => !structureIds.has(result.actionId))), currentField: undefined, reason: executor.blocked ? 'page_popup_blocked' : this.state.reason })
      this.addDiagnostic({ phase: 'readback', level: executor.blocked || summary.failed ? 'warning' : 'info', code: executor.blocked ? 'page_popup_blocked' : summary.failed || summary.manual ? 'field_readback_partial' : 'field_readback_success', message: executor.blocked ? '残留弹层阻塞，已停止后续页面操作' : '已完成本轮回读，未解决字段保留人工处理', parser: 'native-v2', counts: summary, details: results.map(result => {
        const field = snapshot.fields.find(item => item.fieldId === result.fieldId)
        return { field: result.label || field?.label || '未识别字段', status: result.status, reason: result.reason, recordIndex: field?.recordIndex, section: field ? snapshot.sections.find(item => item.sectionId === field.sectionId)?.label || field.sectionId : undefined, controlType: field?.controlType, placeholder: field?.placeholder || undefined, name: field?.name || undefined }
      }) })
      if (signal.aborted || this.disposed) return this.getState()
      let resultError: string | undefined
      if (this.state.sessionId && this.state.connected) {
        try { await this.transport.event(this.state.sessionId, { event: 'filled', results, summary, coverage }) }
        catch (error) { resultError = error instanceof ClientError ? `result_ack_${error.code}` : 'filled_event_pending'; this.addDiagnostic({ phase: 'transport', level: 'error', code: 'filled_event_pending', message: '结果尚未被服务端确认', parser: 'native-v2' }) }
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
      if (!signal.aborted && !this.disposed) { this.addDiagnostic({ phase: 'transport', level: 'error', code: 'runtime_failed', message: error instanceof ClientError ? `运行失败：${error.code}` : '运行时执行异常', parser: 'native-v2' }); this.update({ status: 'failed', reason: error instanceof ClientError ? error.code : 'runtime_failed' }); if (this.state.sessionId) await this.closeSession(this.state.sessionId); await this.recordLog().catch(() => {}) }
    } finally {
      if ((signal.aborted || this.disposed) && this.state.sessionId) await this.closeSession(this.state.sessionId)
    }
    return this.getState()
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
                result = {
                  actionId: action.actionId,
                  fieldId: action.fieldId,
                  status: outcome.status === 'filled' ? 'filled' : 'failed',
                  reason: outcome.reason,
                  verified: outcome.verified,
                  label,
                }
                if (outcome.status === 'blocked') blocked = true
              }
            }
          }
          results.push(result)
          processed.add(action.actionId)
          if (result.status === 'filled' && action.type !== 'add_record') executedActions.set(action.actionId, action)
          this.update({
            results: [...results],
            summary: summarize(results),
            fieldSummary: summarize(results.filter(item => !structureIds.has(item.actionId))),
            progress: { completed: results.length, total: Math.max(results.length, plan.actions.length) },
          })
          if (blocked || structure) break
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
        if (processed.has(action.actionId) || !(action.type === 'add_record' || action.purpose)) continue
        structureIds.add(action.actionId)
        const group = snapshot.repeatableGroups.find(item => item.groupId === action.groupId)
        results.push({
          actionId: action.actionId,
          fieldId: action.fieldId,
          status: 'skipped',
          reason: blocked ? 'page_popup_blocked' : 'record_dependency_unresolved',
          verified: false,
          label: action.type === 'add_record' ? group ? `新增${group.label}` : '新增经历' : catalog.fields.find(field => field.fieldKey === action.fieldId)?.label,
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
    let plan = planFeishu(snapshot, resume.profile)
    const results: FieldResult[] = []
    const processed = new Set<string>()
    const structureIds = new Set<string>()
    const completeRecords = new Set<string>()
    const blockedGroups = new Set<string>()
    const executedActions = new Map<string, FillAction>()
    let blocked = false
    this.addDiagnostic({ phase: 'capture', level: 'info', code: 'feishu_snapshot_captured', message: '已采集 Feishu ATSX 表单结构', parser: 'feishu-atsx-v1', counts: { fields: snapshot.fields.length } })
    this.update({
      status: 'analyzing',
      mode: 'rules',
      analysis: { fields: snapshot.fields.length, mapped: plan.actions.filter(action => action.type !== 'add_record' && !action.purpose).length, groups: snapshot.repeatableGroups.length },
      progress: { completed: 0, total: plan.actions.length },
    })

    try {
      const groupFor = (action: FillAction) => action.groupId || snapshot.repeatableGroups.find(group => group.sectionId === snapshot.fields.find(field => field.fieldId === action.fieldId)?.sectionId)?.groupId
      const refreshPlan = () => {
        catalog = captureFeishuPage(this.root)
        snapshot = feishuPageSnapshot(this.root)
        plan = planFeishu(snapshot, resume.profile)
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
                result = {
                  actionId: action.actionId,
                  fieldId: action.fieldId,
                  status: outcome.status === 'filled' ? 'filled' : 'failed',
                  reason: outcome.reason,
                  verified: outcome.verified,
                  label,
                }
                if (outcome.status === 'blocked') blocked = true
              }
            }
          }
          results.push(result)
          processed.add(action.actionId)
          if (result.status === 'filled' && action.type !== 'add_record') executedActions.set(action.actionId, action)
          this.update({
            results: [...results],
            summary: summarize(results),
            fieldSummary: summarize(results.filter(item => !structureIds.has(item.actionId))),
            progress: { completed: results.length, total: Math.max(results.length, plan.actions.length) },
          })
          if (blocked || structure) break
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
        if (processed.has(action.actionId) || !(action.type === 'add_record' || action.purpose)) continue
        structureIds.add(action.actionId)
        const group = snapshot.repeatableGroups.find(item => item.groupId === action.groupId)
        results.push({
          actionId: action.actionId,
          fieldId: action.fieldId,
          status: 'skipped',
          reason: blocked ? 'page_popup_blocked' : 'record_dependency_unresolved',
          verified: false,
          label: action.type === 'add_record' ? group ? `新增${group.label}` : '新增经历' : catalog.fields.find(field => field.fieldKey === action.fieldId)?.label,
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
        code: blocked ? 'page_popup_blocked' : 'feishu_field_readback_complete',
        message: blocked ? 'Feishu 页面操作受阻，已停止后续页面操作' : 'Feishu 逐字段回读和重绘后校验已完成',
        parser: 'feishu-atsx-v1',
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
        this.addDiagnostic({ phase: 'fill', level: 'error', code: 'feishu_fill_failed', message: error instanceof Error ? error.message.slice(0, 500) : 'Feishu 填写异常', parser: 'feishu-atsx-v1' })
        this.update({ status: 'failed', reason: 'feishu_fill_failed' })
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
                result = {
                  actionId: action.actionId,
                  fieldId: action.fieldId,
                  status: outcome.status === 'filled' ? 'filled' : 'failed',
                  reason: outcome.reason,
                  verified: outcome.verified,
                  label,
                }
                if (outcome.status === 'blocked') blocked = true
              }
            }
          }
          results.push(result)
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
  private runtimeInfo(): { platform: NonNullable<PageSnapshot['page']['platform']>; parser: string; runtimeVersion: string } {
    const reason = detectRuntime(this.root).reason
    if (reason === 'platform_beisen') return { platform: 'beisen', parser: 'beisen-phoenix-v1', runtimeVersion: VERSION }
    if (reason === 'platform_feishu') return { platform: 'feishu', parser: 'feishu-atsx-v1', runtimeVersion: VERSION }
    if (reason === 'platform_dayee') return { platform: 'dayee', parser: 'dayee-antd-v1', runtimeVersion: VERSION }
    if (reason === 'platform_moka') return { platform: 'moka', parser: 'moka-sugar-v1', runtimeVersion: VERSION }
    return { platform: 'generic', parser: 'native-v2', runtimeVersion: VERSION }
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
    this.diagnostics.push({ ...input, counts: input.counts || {}, details: input.details || [], id: crypto.randomUUID(), at: new Date().toISOString(), sessionId: this.state.sessionId, hostname: ownerWindow(this.root).location.hostname, pageUrl: safePageUrl(ownerWindow(this.root).location.href), pageTitle: document.title })
  }
  private update(patch: Partial<RuntimeState>) {
    this.state = { ...this.state, ...patch, ...(this.disposed ? { status: 'closed' as const } : {}) }
    for (const listener of this.listeners) listener(this.getState())
  }
}
