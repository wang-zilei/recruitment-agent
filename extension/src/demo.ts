/** 文件作用：浏览器插件模块，负责招聘页面识别、结构采集、本地填写和回读。 */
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
  const hooks = {
    runtime: {
      getState: () => runtime.getState(),
      capture: () => runtime.capture(),
      configure: (input: Parameters<RecruitmentRuntime['configure']>[0]) => runtime.configure(input),
      startFill: () => runtime.startFill(),
      refresh: () => runtime.refresh(),
    },
    ready,
    capture: () => runtime.capture(),
    getState: () => runtime.getState(),
    startFill: () => runtime.startFill(),
    destroy: async () => {
      await runtime.destroy()
      floating.destroy()
      if ((view as unknown as { RecruitmentDemo?: unknown }).RecruitmentDemo === hooks) delete (view as unknown as { RecruitmentDemo?: unknown }).RecruitmentDemo
    },
  }
  ;(view as unknown as { RecruitmentDemo: typeof hooks }).RecruitmentDemo = hooks
  return hooks
}
