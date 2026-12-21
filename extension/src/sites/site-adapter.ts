/** Contract for an independently verified company recruitment form. */
import type { FillAction, FillPlan, PageSnapshot, Profile } from '@recruitment/contracts'
import type { ScanRoot } from '../dom'

/** 旧整页填写结果的最小结构；供尚未转换为逐字段计划的已验证适配器桥接。 */
export type SiteProfileFillResult = {
  ok?: boolean
  reason?: string
  summary?: { filled: number; skipped: number; needsReview: number; failed: number }
  report?: Array<{ field?: string; status?: string; reason?: string; recordIndex?: number }>
}

export type SiteAdapter = {
  // `generic` is used by company adapters whose platform id is not in the shared contract yet;
  // the adapter identity is still isolated by route and parser.
  platform: 'alibaba' | 'baidu' | 'bytedance' | 'pingan' | 'meituan' | 'tencent' | 'kuaishou' | 'netease' | 'xiaohongshu' | 'pdd' | 'ctrip' | 'jd' | 'generic'
  parser: string
  /** 已验证但尚未改为逐字段计划的整页适配器；由统一运行时转换其结果。 */
  fillProfile?(profile: Profile): Promise<SiteProfileFillResult>
  /** 整页适配器执行前的用户确认文案。 */
  confirmation?: string
  /** Re-capture after every verified write when the page reveals dependent controls or records. */
  refreshAfterWrite?: boolean
  /** 分步页面：返回当前可填状态标识；变化时运行时继续填写下一步。返回 null 表示当前步骤没有可填内容。 */
  stepKey?(root: ScanRoot): string | null
  detect(root: ScanRoot): boolean
  capture(root: ScanRoot, signal?: AbortSignal): PageSnapshot
  plan(snapshot: PageSnapshot, profile: Profile): FillPlan
  execute(root: ScanRoot, action: FillAction, signal: AbortSignal): Promise<{ status: 'filled' | 'failed' | 'blocked'; verified: boolean; reason: string; mappingTier?: FillAction['mappingTier']; matchScore?: number; matchMargin?: number; runnerUpLabel?: string; verifiedValue?: FillAction['value'] }>
  verify(root: ScanRoot, action: FillAction): boolean
  dispose?(root: ScanRoot): void
}

type RunEdits = { root: ScanRoot; fields: Set<string>; controls: WeakMap<EventTarget, string>; stop(): void }
const runEdits = new WeakMap<AbortSignal, RunEdits>()

/** 只在本轮填写期间监听真实输入。重采时替换控件引用，不记录任何字段值。 */
export function captureEdits<T extends { field: { fieldId: string } }>(root: ScanRoot, signal: AbortSignal, units: T[], controlOf: (unit: T) => EventTarget | undefined | null) {
  if (signal.aborted) return
  let run = runEdits.get(signal)
  if (!run) {
    const events = ['beforeinput', 'input', 'pointerdown']
    const mark = (event: Event) => {
      if (!event.isTrusted || !run) return
      for (const node of event.composedPath()) {
        const id = run.controls.get(node)
        if (id) { run.fields.add(id); break }
      }
    }
    const stop = () => {
      for (const type of events) root.removeEventListener(type, mark, true)
      signal.removeEventListener('abort', stop)
      runEdits.delete(signal)
    }
    run = { root, fields: new Set(), controls: new WeakMap(), stop }
    runEdits.set(signal, run)
    for (const type of events) root.addEventListener(type, mark, true)
    signal.addEventListener('abort', stop, { once: true })
  }
  run.controls = new WeakMap()
  for (const unit of units) {
    const control = controlOf(unit)
    if (control) run.controls.set(control, unit.field.fieldId)
  }
}

/** 确认填写之前的值不算本轮手填。 */
export function userEdited(root: ScanRoot, fieldId: string, signal: AbortSignal): boolean {
  const run = runEdits.get(signal)
  return run?.root === root && run.fields.has(fieldId)
}

/** 完成、退出或中断时不保留页面监听。 */
export function stopCaptureEdits(signal: AbortSignal) { runEdits.get(signal)?.stop() }
