/** 文件作用：浏览器插件模块，负责招聘页面识别、结构采集、本地填写和学习队列。 */
import type { LearningSnapshot, PageSnapshot } from '@recruitment/contracts'
import { PageCapture } from './capture'
import { ownerWindow } from './dom'
import { scrubSnapshot, safeField } from './safety'


export function learningDiff(baseline: PageSnapshot, latest: PageSnapshot): string[] {
  const old = new Map(baseline.fields.filter(safeField).filter(field => !field.semanticRole).map(field => [field.fieldId, field.currentValue]))
  return latest.fields.filter(safeField).filter(field => !field.semanticRole && old.get(field.fieldId) !== field.currentValue).map(field => field.fieldId)
}


export class LearningObserver {
  private baseline?: PageSnapshot
  private latest?: PageSnapshot
  private lastStagedSnapshot?: PageSnapshot
  private interval?: number
  private lastStaged = 0
  private pending = Promise.resolve()
  private stopped = false
  private route = ''
  private readonly view: Window & typeof globalThis
  constructor(readonly capture: PageCapture, readonly resumeId: string, readonly stage: (snapshot: LearningSnapshot) => Promise<void>, readonly finish: (snapshot: LearningSnapshot) => Promise<void>, readonly onChange: (count: number) => void = () => {}) {
    this.view = ownerWindow(capture.root)
  }


  start(postFillBaseline?: PageSnapshot) {
    this.baseline = scrubSnapshot(postFillBaseline || this.capture.capture(true), true)
    this.latest = this.baseline
    this.route = this.view.location.href
    this.stopped = false
    this.view.addEventListener('pagehide', this.onPagehide)
    this.view.addEventListener('popstate', this.onNavigation)
    this.view.addEventListener('hashchange', this.onNavigation)
    this.interval = this.view.setInterval(() => {
      if (this.route !== this.view.location.href) void this.stop('navigation').catch(() => {})
      else void this.compare().catch(() => {})
    }, 5000)

    this.enqueue(this.payload('close'), false)
  }


  async compare(): Promise<number> {
    if (!this.baseline || this.stopped) return 0
    this.latest = scrubSnapshot(this.capture.capture(true), true)
    const count = learningDiff(this.baseline, this.latest).length
    this.onChange(count)
    const changedSinceStage = this.lastStagedSnapshot && learningDiff(this.lastStagedSnapshot, this.latest).length > 0
    if (changedSinceStage && Date.now() - this.lastStaged >= 10000) this.enqueue(this.payload('close'), false)
    return count
  }


  async stop(reason: LearningSnapshot['reason'] = 'stop'): Promise<void> {
    if (!this.baseline || this.stopped) return this.pending
    const observed = scrubSnapshot(this.capture.capture(true), true)

    if (observed.page.url === this.baseline.page.url) this.latest = observed
    this.stopped = true
    this.detach()
    this.enqueue(this.payload(reason), true)
    await this.pending
  }


  private detach() {
    if (this.interval !== undefined) this.view.clearInterval(this.interval)
    this.view.removeEventListener('pagehide', this.onPagehide)
    this.view.removeEventListener('popstate', this.onNavigation)
    this.view.removeEventListener('hashchange', this.onNavigation)
  }
  private onPagehide = () => { void this.stop('pagehide').catch(() => {}) }
  private onNavigation = () => { void this.stop('navigation').catch(() => {}) }
  private payload(reason: LearningSnapshot['reason']): LearningSnapshot { return { baseline: this.baseline!, final: this.latest!, resumeId: this.resumeId, reason, capturedAt: new Date().toISOString() } }
  private enqueue(snapshot: LearningSnapshot, ended: boolean) {
    this.lastStaged = Date.now()
    this.lastStagedSnapshot = snapshot.final
    this.pending = this.pending.catch(() => {}).then(() => ended ? this.finish(snapshot) : this.stage(snapshot))

    void this.pending.catch(() => {})
  }
}
