/** 文件作用：浏览器插件模块，负责招聘页面识别、结构采集、本地填写和学习队列。 */
import { DemoStore, DemoTransport, type Connection } from './client'
import { mountFloating } from './floating'
import { RecruitmentRuntime } from './runtime'
import { ownerWindow } from './dom'

export type DemoOptions = Connection & { root?: HTMLElement }


export function mountDemo({ root, ...connection }: DemoOptions) {
  const scope = root || document.querySelector<HTMLElement>('[data-recruitment-fixture],#application-form')
  if (!scope) throw new Error('fixture_root_required')
  const view = ownerWindow(scope)
  const store = new DemoStore(view.indexedDB, connection.workspaceId)
  const transport = new DemoTransport(connection, store)
  const runtime = new RecruitmentRuntime(scope, transport)
  const floating = mountFloating(runtime, true, () => { void hooks.destroy() })
  const ready = runtime.init()
  const onOnline = () => { void transport.drain().catch(() => {}) }
  view.addEventListener('online', onOnline)
  const interval = view.setInterval(() => { void transport.drain().catch(() => {}) }, 10000)
  const hooks = {
    runtime: {
      getState: () => runtime.getState(),
      capture: () => runtime.capture(),
      configure: (input: Parameters<RecruitmentRuntime['configure']>[0]) => runtime.configure(input),
      startFill: () => runtime.startFill(),
      stopLearning: () => runtime.stopLearning(),
      refresh: () => runtime.refresh(),
    },
    ready,
    capture: () => runtime.capture(),
    getState: () => runtime.getState(),
    startFill: () => runtime.startFill(),
    stopLearning: () => runtime.stopLearning(),
    destroy: async () => {
      await runtime.destroy()
      transport.release()
      floating.destroy()
      view.clearInterval(interval)
      view.removeEventListener('online', onOnline)
      if ((view as unknown as { RecruitmentDemo?: unknown }).RecruitmentDemo === hooks) delete (view as unknown as { RecruitmentDemo?: unknown }).RecruitmentDemo
    },
  }
  ;(view as unknown as { RecruitmentDemo: typeof hooks }).RecruitmentDemo = hooks
  return hooks
}
