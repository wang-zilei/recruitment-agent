/** 文件作用：浏览器插件模块，负责招聘页面识别、结构采集、本地填写和学习队列。 */
import { ExtensionTransport } from './client'
import { RecruitmentRuntime } from './runtime'

const webOrigins = new Set(['http://127.0.0.1:5186', 'http://localhost:5186'])
type ContentWindow = Window & { __recruitmentContent?: { runtime: RecruitmentRuntime; destroy(): Promise<void> } }


export function mountContent(view: Window = window) {
  const local = view as ContentWindow
  if (local.__recruitmentContent) { void local.__recruitmentContent.runtime.refresh(); return local.__recruitmentContent }
  const transport = new ExtensionTransport()

  const onWeb = webOrigins.has(view.location.origin)
  const mokaPage = view.document.querySelector('#moka-version,[data-nav-id^="block-"]')
  const pageRoot = mokaPage ? view.document.querySelector<HTMLElement>('[class*="apply-form-"],.complete-form,.apply-container') : null
  const root = onWeb ? view.document.querySelector<HTMLElement>('[data-recruitment-fixture],#application-form') : pageRoot || view.document.body
  const runtime = new RecruitmentRuntime(root || view.document.createElement('div'), transport)
  let destroyed = false

  if (root) {
    void runtime.init()
  }
  const bridge = async (event: MessageEvent) => {
    if (!onWeb || event.source !== view || event.origin !== view.location.origin || !webOrigins.has(event.origin)) return
    const message = event.data
    if (message?.source !== 'recruitment-web' || !['CONNECT', 'SYNC', 'PING'].includes(message.type) || typeof message.requestId !== 'string' || message.requestId.length > 200) return
    try {
      const response = await chrome.runtime.sendMessage({ source: 'recruitment-bridge', op: message.type, payload: message.payload })
      view.postMessage({ source: 'recruitment-extension', type: response?.ok ? message.type === 'PING' ? 'STATUS' : 'CONNECTED' : 'ERROR', requestId: message.requestId, payload: response?.ok ? response.data : { connected: false, error: response?.error || 'connection_failed' } }, event.origin)
      if (response?.ok && message.type !== 'PING') await runtime.refresh()
    } catch { view.postMessage({ source: 'recruitment-extension', type: 'ERROR', requestId: message.requestId, payload: { connected: false, error: 'extension_unavailable' } }, event.origin) }
  }
  view.addEventListener('message', bridge)
  const messages: Parameters<typeof chrome.runtime.onMessage.addListener>[0] = (message, sender, respond) => {
    if (sender.id !== chrome.runtime.id || message?.source !== 'recruitment-background') return
    if (message.op === 'CAPTURE') { respond({ snapshot: runtime.capture() }); return }
    if (message.op === 'REFRESH') { void runtime.refresh().then(() => respond({ ok: true })); return true }
    if (message.op === 'START_FILL') {
      void runtime.startFill().then(state => respond({ ok: state.status !== 'failed', state })).catch(() => respond({ ok: false, error: 'runtime_failed' }))
      return true
    }
    return undefined
  }
  chrome.runtime.onMessage.addListener(messages)
  const handle = { runtime, destroy: async () => { destroyed = true; await runtime.destroy(); view.removeEventListener('message', bridge); chrome.runtime.onMessage.removeListener(messages); delete local.__recruitmentContent } }
  local.__recruitmentContent = handle
  return handle
}

if (typeof chrome !== 'undefined' && chrome.runtime?.id) mountContent()
