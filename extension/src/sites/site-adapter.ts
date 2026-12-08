/** Contract for an independently verified company recruitment form. */
import type { FillAction, FillPlan, PageSnapshot, Profile } from '@recruitment/contracts'
import type { ScanRoot } from '../dom'

export type SiteAdapter = {
  platform: 'alibaba' | 'baidu' | 'bytedance' | 'pingan' | 'meituan' | 'tencent' | 'kuaishou' | 'netease' | 'pdd'
  parser: string
  /** Re-capture after every verified write when the page reveals dependent controls or records. */
  refreshAfterWrite?: boolean
  detect(root: ScanRoot): boolean
  capture(root: ScanRoot): PageSnapshot
  plan(snapshot: PageSnapshot, profile: Profile): FillPlan
  execute(root: ScanRoot, action: FillAction, signal: AbortSignal): Promise<{ status: 'filled' | 'failed' | 'blocked'; verified: boolean; reason: string; mappingTier?: FillAction['mappingTier']; matchScore?: number; matchMargin?: number; runnerUpLabel?: string }>
  verify(root: ScanRoot, action: FillAction): boolean
  dispose?(root: ScanRoot): void
}
