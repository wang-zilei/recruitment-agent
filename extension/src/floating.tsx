/** 文件作用：浏览器插件模块，负责招聘页面识别、结构采集、本地填写和学习队列。 */
import React, { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { ChevronDown, ClipboardCheck, Play, RefreshCw, Square, X } from 'lucide-react'
import { RecruitmentRuntime, type RuntimeState } from './runtime'
import { ownerWindow } from './dom'

const styles = `
:host{all:initial;font:13px -apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC",sans-serif;color:#263431;letter-spacing:0}
*{box-sizing:border-box}button,input,select{font:inherit;letter-spacing:0}button{cursor:pointer}button:disabled{cursor:default;opacity:.5}button:focus-visible,input:focus-visible,select:focus-visible{outline:2px solid #20705e;outline-offset:2px}
.dock{position:fixed;right:16px;bottom:16px;z-index:2147483646;width:320px;max-width:calc(100vw - 24px);background:#fff;border:1px solid #c5d3ce;border-radius:8px;box-shadow:0 8px 24px #102a1d22;overflow:hidden}
header{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:12px 14px;border-bottom:1px solid #dde6e2;background:#f5f8f7}h2{font-size:14px;margin:0;font-weight:650}small{font-size:11px;color:#687b74;display:block;margin-top:3px}.tools{display:flex;gap:3px}.icon{display:grid;place-items:center;width:28px;height:28px;padding:4px;border:0;background:transparent;color:#536d62;border-radius:4px}.icon:hover{background:#e5eeea}
.content{padding:12px 14px;display:grid;gap:10px;max-height:min(620px,75vh);overflow:auto}.field{display:grid;gap:5px;color:#52655c;font-size:12px}input,select{width:100%;min-width:0;border:1px solid #c9d6d0;border-radius:4px;padding:7px 8px;color:#243b30;background:white;height:34px}.context{display:grid;grid-template-columns:1fr 1fr;gap:8px}.primary{display:flex;justify-content:center;align-items:center;gap:7px;width:100%;height:36px;border:0;border-radius:4px;background:#226c56;color:white;font-weight:600}.stop{background:#a04b35}.status{display:flex;justify-content:space-between;gap:8px;font-size:12px;align-items:center}.badge{color:#23664f}.muted{color:#76817b}progress{width:100%;height:6px;accent-color:#24735a}.summary{display:grid;grid-template-columns:repeat(4,1fr);border-top:1px solid #dce5e0;border-bottom:1px solid #dce5e0;padding:9px 0;gap:4px}.summary span{display:block;color:#64756b;font-size:11px}.summary strong{font-size:17px;font-variant-numeric:tabular-nums;display:block}.manual{color:#946b22}.failed{color:#a23f36}details{font-size:12px}summary{cursor:pointer;padding:4px 0;color:#51685a}.results{list-style:none;margin:6px 0 0;padding:0;max-height:150px;overflow:auto}.results li{padding:7px 0;border-top:1px solid #edf0ee;overflow-wrap:anywhere}.results small{margin-top:3px}.notice{font-size:12px;color:#905539;margin:0;line-height:1.5;overflow-wrap:anywhere}.collapsed{width:auto}.launch{display:flex;align-items:center;gap:8px;background:#226c56;color:#fff;border:0;padding:11px 16px}.empty{font-size:13px;color:#6d776f;line-height:1.6}a{color:#216d57;text-decoration:underline}
@media(max-width:400px){.dock{right:12px;bottom:12px}.content{max-height:65vh}}
`
const statusText: Record<RuntimeState['status'], string> = { loading: '读取确认资料', unconnected: '未连接', ready: '可开始填写', preparing: '补齐经历栏', analyzing: '分析表单', filling: '正在填写', blocked: '弹层阻塞，已停止', learning: '正在观察补填', stopping: '暂存学习快照', closed: '本轮已结束', failed: '本轮执行异常' }
const reasonText: Record<string, string> = { no_confirmed_resume: '没有已确认简历', reconnect_required: '凭证无效，请在网页端重新连接', session_expired_reconnect_required: '任务凭证过期，快照已保留，等待重新连接', offline_cached_plan: '网络不可用，使用确认资料缓存', network_unavailable: '服务不可用，本地缓存仍可使用', filled_event_pending: '填写结果等待同步', queued_retry: '学习快照已暂存，等待重试', learning_queue_unavailable: '学习快照持久保存失败', not_recruitment_form: '当前页面未识别为招聘表单', extension_unavailable: '插件连接不可用', runtime_failed: '执行异常，未处理字段保持原状' }


function Floating({ runtime, demo, onClose }: { runtime: RecruitmentRuntime; demo: boolean; onClose: () => void }) {
  const [state, setState] = useState(runtime.getState())
  const [collapsed, collapse] = useState(false)
  useEffect(() => runtime.subscribe(setState), [runtime])
  if (!state.eligible && state.status !== 'learning' && state.status !== 'filling') return null
  const busy = ['loading', 'preparing', 'analyzing', 'filling', 'stopping'].includes(state.status)
  const locked = busy || state.status === 'learning'
  const review = state.results.filter(result => result.status !== 'filled')
  if (collapsed) return <div className="dock collapsed"><button className="launch" onClick={() => collapse(false)}><ClipboardCheck size={16} />简历小填填<ChevronDown size={14} /></button></div>
  return <aside className="dock" aria-label={demo ? '本地模拟执行端' : '简历小填填'}>
    <header><div><h2>招聘资料助手</h2><small>{demo ? '本地模拟执行端' : state.connected ? '已连接网页资料' : state.offline ? '已确认资料缓存' : '未连接网页端'}</small></div><div className="tools"><button className="icon" title="同步确认资料" aria-label="同步确认资料" disabled={locked} onClick={() => void runtime.refresh()}><RefreshCw size={15} /></button><button className="icon" title="收起" aria-label="收起" onClick={() => collapse(true)}><ChevronDown size={17} /></button><button className="icon" title="关闭并结束学习" aria-label="关闭并结束学习" onClick={onClose}><X size={16} /></button></div></header>
    <div className="content">
      {!state.resumes.length ? <div className="empty">没有已确认简历。<br /><a href="http://127.0.0.1:5186" target="_blank" rel="noreferrer">前往网页资料</a></div> : <>
        <label className="field">当前简历<select aria-label="当前简历" value={state.activeResumeId || ''} disabled={locked} onChange={event => void runtime.configure({ resumeId: event.target.value })}>{state.resumes.map(resume => <option key={resume.id} value={resume.id}>{resume.name}</option>)}</select></label>
        <div className="context"><label className="field">公司<input aria-label="公司" value={state.company} disabled={locked} onChange={event => void runtime.configure({ company: event.target.value })} /></label><label className="field">职位<input aria-label="职位" value={state.position} disabled={locked} onChange={event => void runtime.configure({ position: event.target.value })} /></label></div>
        <div className="status"><span>{statusText[state.status]}</span><span className="muted">{state.progress.total ? `${state.progress.completed} / ${state.progress.total}` : state.offline ? '离线规则' : ''}</span></div>
        <progress aria-label="填写进度" value={state.progress.completed} max={state.progress.total || 1} />
        {state.results.length > 0 && <div className="summary"><div><strong>{state.summary.filled}</strong><span>已回读</span></div><div className="manual"><strong>{state.summary.manual}</strong><span>人工处理</span></div><div className="failed"><strong>{state.summary.failed}</strong><span>写入失败</span></div><div><strong>{state.summary.skipped}</strong><span>跳过</span></div></div>}
        {state.status === 'learning' ? <><div className="status"><span className="badge">学习中</span><span className="muted">补填变化 {state.learning.changes}</span></div><button className="primary stop" onClick={() => void runtime.stopLearning()}><Square size={14} />结束学习</button></> : <button className="primary" disabled={busy || !state.activeResumeId} onClick={() => void runtime.startFill()}><Play size={15} />{busy ? statusText[state.status] : state.status === 'closed' ? '再次填写' : '开始填写'}</button>}
        {state.learning.pending && <p className="notice">学习快照待同步</p>}
        {review.length > 0 && <details open={state.summary.failed > 0}><summary>人工处理与回读详情 · {review.length}</summary><ul className="results">{review.map(result => <li key={result.actionId}>{result.label || '未识别字段'} · {result.status === 'failed' ? '写入失败' : result.status === 'manual' ? '人工处理' : '已跳过'}<small>{result.reason || '待确认'}</small></li>)}</ul></details>}
      </>}
      {state.reason && <p className="notice">{reasonText[state.reason] || '当前状态待确认'}</p>}
      <small>只填写当前页，不自动上传、不自动保存、不自动提交。</small>
    </div>
  </aside>
}


export function mountFloating(runtime: RecruitmentRuntime, demo = false, onClose?: () => void): { destroy(): void; host: HTMLElement } {
  const document = runtime.root.nodeType === 9 ? runtime.root as Document : runtime.root.ownerDocument!
  const host = document.createElement('div')
  host.setAttribute('data-recruitment-ui', 'floating')
  document.body.append(host)
  const shadow = host.attachShadow({ mode: 'open' })
  const style = document.createElement('style')
  style.textContent = styles
  shadow.append(style)
  const target = document.createElement('div')
  shadow.append(target)
  const root = createRoot(target)
  const destroy = () => { root.unmount(); host.remove() }
  root.render(<Floating runtime={runtime} demo={demo} onClose={onClose || (() => { void runtime.destroy().finally(destroy) })} />)
  void ownerWindow(host)
  return { destroy, host }
}
