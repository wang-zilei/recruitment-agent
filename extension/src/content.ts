/** 文件作用：浏览器插件模块，负责招聘页面识别、结构采集、本地填写和回读。 */
import { ExtensionTransport, VERSION } from './client'
import { RecruitmentRuntime } from './runtime'
import { detectMokaPage } from './platforms/moka'

const webOrigins = new Set(['http://127.0.0.1:5186', 'http://localhost:5186'])
type ContentWindow = Window & { __recruitmentContent?: { version?: string; runtime: RecruitmentRuntime; detach?(): void; destroy(): Promise<void> } }


export async function mountContent(view: Window = window) {
  const local = view as ContentWindow
  if (local.__recruitmentContent?.version === VERSION) return local.__recruitmentContent
  const previous = local.__recruitmentContent
  if (previous) {
    previous.detach?.()
    void previous.destroy().catch(() => {})
  }
  const transport = new ExtensionTransport()

  const onWeb = webOrigins.has(view.location.origin)
  const mokaPage = detectMokaPage(view.document) ? view.document.querySelector('#moka-version,[data-nav-id^="block-"]') : null
  const feishuPage = view.document.querySelector<HTMLElement>('.resumeEditForm-wrapper form.atsx-form, form.atsx-form')
  const pageRoot = mokaPage
    ? view.document.querySelector<HTMLElement>('[class*="apply-form-"],.complete-form,.apply-container')
    : feishuPage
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
    if (message.op === 'PING_RUNTIME') { respond({ ok: true, version: VERSION }); return }
    if (message.op === 'RUNTIME_STATUS') {
      const { status, progress, summary, analysis, currentField, reason, fieldSummary, coverage } = runtime.getState()
      respond({ state: { status, progress, summary, analysis, currentField, reason, fieldSummary, coverage } }); return
    }
    if (message.op === 'INSPECT') {
      void runtime.inspect(message.resume)
        .then(inspection => respond({ inspection }))
        .catch(() => respond({ ok: false, error: 'page_inspection_failed' }))
      return true
    }
    if (message.op === 'CAPTURE') { respond({ snapshot: runtime.capture() }); return }
    if (message.op === 'REFRESH') { void runtime.refresh().then(() => respond({ ok: true })); return true }
    if (message.op === 'START_FILL') {
      const filling = runtime.startFill()
      void filling.catch(() => {})
      respond({ ok: true, started: true }); return
    }
    return undefined
  }
  chrome.runtime.onMessage.addListener(messages)
  const detach = () => {
    view.removeEventListener('message', bridge)
    chrome.runtime.onMessage.removeListener(messages)
  }
  const handle = {
    version: VERSION,
    runtime,
    detach,
    destroy: async () => {
      destroyed = true
      detach()
      await runtime.destroy()
      if (local.__recruitmentContent === handle) delete local.__recruitmentContent
    },
  }
  local.__recruitmentContent = handle
  return handle
}

if (typeof chrome !== 'undefined' && chrome.runtime?.id) mountContent()
