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
  capture(root: ScanRoot): PageSnapshot
  plan(snapshot: PageSnapshot, profile: Profile): FillPlan
  execute(root: ScanRoot, action: FillAction, signal: AbortSignal): Promise<{ status: 'filled' | 'failed' | 'blocked'; verified: boolean; reason: string; mappingTier?: FillAction['mappingTier']; matchScore?: number; matchMargin?: number; runnerUpLabel?: string; verifiedValue?: FillAction['value'] }>
  verify(root: ScanRoot, action: FillAction): boolean
  dispose?(root: ScanRoot): void
}
