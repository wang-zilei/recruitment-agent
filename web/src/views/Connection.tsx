/** 文件作用：网页端模块，负责资料工作台、任务记录、候选审核和插件连接。 */
import { useEffect, useRef, useState } from 'react'
import { Plug, Unplug, RefreshCw, CheckCircle2, LoaderCircle } from 'lucide-react'
import { extensionRequest, type Connection } from '../lib/bridge'
import type { WorkspaceController } from '../hooks/useWorkspace'
import { formatTime } from '../components/ui'

export function ConnectionView({ controller, notify }: { controller: WorkspaceController; notify: (message: string, error?: boolean) => void }) {
  const [connection, setConnection] = useState<Connection | null>(null)
  const [busy, setBusy] = useState(false)
  const [checkedAt, setCheckedAt] = useState('')
  const [error, setError] = useState('')
  const alive = useRef(false)
  const credentials = useRef(controller.credentials)
  credentials.current = controller.credentials
  const pending = useRef(false)
  const probe = async (type: 'CONNECT' | 'SYNC' | 'PING', quiet = false) => {
    if (pending.current) return
    pending.current = true; setBusy(true)
    try {
      const result = await extensionRequest(type, credentials.current)
      if (!alive.current) return
      setConnection(result); setCheckedAt(new Date().toISOString()); setError('')
      if (!quiet) notify(type === 'SYNC' ? '插件已返回同步结果。' : type === 'CONNECT' ? '插件已连接到当前工作区。' : '已收到插件实时状态。')
    } catch (reason) {
      if (!alive.current) return
      setConnection(null); setCheckedAt(new Date().toISOString()); setError(reason instanceof Error ? reason.message : '插件未连接。')
    } finally { pending.current = false; if (alive.current) setBusy(false) }
  }
  useEffect(() => {
    alive.current = true
    void probe('PING', true)
    const timer = window.setInterval(() => { if (!document.hidden) void probe('PING', true) }, 10000)
    return () => { alive.current = false; window.clearInterval(timer) }
  }, [])
  return <section data-testid="connection-view"><div className="page-heading"><div><h1>插件连接</h1><p className="page-meta">{checkedAt ? `最近检测 ${formatTime(checkedAt)}` : '尚未检测连接状态'}</p></div><button className="button secondary" disabled={busy} onClick={() => void probe('PING')}><RefreshCw size={16} />检测插件</button></div>
    <div className={`connection-banner ${connection ? 'connected' : ''}`}><div className="connection-symbol">{connection ? <Plug size={27} /> : <Unplug size={27} />}</div><div><h2>{connection ? '插件已连接' : busy ? '正在检测插件' : '插件未连接'}</h2><span className="muted">{connection ? `版本 ${connection.version} · ${checkedAt ? `检测于 ${formatTime(checkedAt)}` : ''}` : '仅安装并允许访问此页面的插件可以连接'}</span></div><span className={`badge ${connection ? 'green' : ''}`}>{connection ? '真实桥接' : '未收到有效回包'}</span></div>
    {error && <p className="error-text connection-error" role="status">{error}</p>}
    <dl className="settings-rows"><div><dt>插件安装标识</dt><dd className="mono">{connection?.installId || '未连接'}</dd></div><div><dt>插件确认资料缓存</dt><dd>{connection?.resumes ? `${connection.resumes.length} 份简历` : '尚未核实'}</dd></div><div><dt>插件当前简历</dt><dd>{connection?.activeResumeId ? controller.workspace.resumes.find(item => item.id === connection.activeResumeId)?.name || '未在工作区找到' : '尚未核实'}</dd></div><div><dt>工作区当前简历</dt><dd>{controller.workspace.resumes.find(item => item.id === controller.workspace.activeResumeId)?.name || '尚未选择'}</dd></div><div><dt>服务地址</dt><dd className="mono">http://127.0.0.1:4318</dd></div></dl>
    <div className="actions section-actions"><button className="button primary" disabled={busy || !controller.online || !controller.credentials} onClick={() => void probe('CONNECT')}>{busy ? <LoaderCircle size={16} className="spin" /> : <Plug size={16} />}连接当前工作区</button><button className="button secondary" disabled={busy || !connection || !controller.online} onClick={() => void probe('SYNC')}><RefreshCw size={16} />同步已确认资料</button></div>
    <div className="safety-band"><CheckCircle2 size={17} /><span>插件仅执行招聘表单填写，不自动提交、上传文件或处理验证码。</span></div>
  </section>
}
