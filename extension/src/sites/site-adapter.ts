/** Contract for an independently verified company recruitment form. */
import type { FillAction, FillPlan, PageSnapshot, Profile } from '@recruitment/contracts'
import type { ScanRoot } from '../dom'

export type SiteAdapter = {
  platform: 'alibaba' | 'bytedance' | 'pingan'
  parser: string
  detect(root: ScanRoot): boolean
  capture(root: ScanRoot): PageSnapshot
  plan(snapshot: PageSnapshot, profile: Profile): FillPlan
  execute(root: ScanRoot, action: FillAction, signal: AbortSignal): Promise<{ status: 'filled' | 'failed' | 'blocked'; verified: boolean; reason: string }>
  verify(root: ScanRoot, action: FillAction): boolean
  dispose?(root: ScanRoot): void
}
