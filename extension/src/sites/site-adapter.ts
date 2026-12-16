/** Contract for an independently verified company recruitment form. */
import type { FillAction, FillPlan, PageSnapshot, Profile } from '@recruitment/contracts'
import type { ScanRoot } from '../dom'

export type SiteAdapter = {
  // `generic` is used by company adapters whose platform id is not in the shared contract yet;
  // the adapter identity is still isolated by route and parser.
  platform: 'alibaba' | 'baidu' | 'bytedance' | 'pingan' | 'meituan' | 'tencent' | 'kuaishou' | 'netease' | 'xiaohongshu' | 'pdd' | 'ctrip' | 'generic'
  parser: string
  /** Re-capture after every verified write when the page reveals dependent controls or records. */
  refreshAfterWrite?: boolean
  /** 分步页面：返回当前可填状态标识；变化时运行时继续填写下一步。返回 null 表示当前步骤没有可填内容。 */
  stepKey?(root: ScanRoot): string | null
  detect(root: ScanRoot): boolean
  capture(root: ScanRoot): PageSnapshot
  plan(snapshot: PageSnapshot, profile: Profile): FillPlan
  execute(root: ScanRoot, action: FillAction, signal: AbortSignal): Promise<{ status: 'filled' | 'failed' | 'blocked'; verified: boolean; reason: string; mappingTier?: FillAction['mappingTier']; matchScore?: number; matchMargin?: number; runnerUpLabel?: string }>
  verify(root: ScanRoot, action: FillAction): boolean
  dispose?(root: ScanRoot): void
}
