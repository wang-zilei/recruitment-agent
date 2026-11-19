/** 文件作用：网页端模块，负责资料工作台、任务记录、候选审核和插件连接。 */
import { useEffect, useRef, useState } from 'react'
import { FlaskConical, RotateCcw, ExternalLink, AlertCircle } from 'lucide-react'
import type { WorkspaceController } from './hooks/useWorkspace'
import { SERVER_URL } from './lib/api'

export function Demo({ controller, onProfiles }: { controller: WorkspaceController; onProfiles: () => void }) {
  const [generation, setGeneration] = useState(0)
  const [loaded, setLoaded] = useState(false)
  const [state, setState] = useState('等待本地页面加载')
  const [error, setError] = useState('')
  const iframe = useRef<HTMLIFrameElement>(null)
  const [runtimeReady, setRuntimeReady] = useState(false)
  useEffect(() => {
    if (!loaded || !controller.credentials || !controller.workspace.activeResumeId) return
    let cancelled = false
    let instance: { destroy?: () => void | Promise<void>; ready?: Promise<void> } | undefined
    const destroy = () => { if (instance?.destroy) void Promise.resolve(instance.destroy()).catch(() => {}) }
    setState('正在连接本地模拟执行端'); setError(''); setRuntimeReady(false)
    const mount = async () => {
      try {
        const root = iframe.current?.contentDocument?.body
        if (!root || !root.querySelector('#application-form')) throw new Error('本地申请表未加载。请检查 fixtures/application.html 后重置页面。')
        const { mountDemo } = await import('../../extension/src/demo')
        if (cancelled) return
        const mounted = mountDemo({ serverUrl: SERVER_URL, token: controller.credentials!.token, workspaceId: controller.credentials!.workspaceId, root })
        await mounted.ready
        instance = mounted
        if (cancelled) destroy()
        else {
          await instance?.ready
          if (!cancelled) { setState('本地模拟执行端就绪'); setRuntimeReady(true) }
        }
      } catch (reason) { if (!cancelled) { setError(reason instanceof Error ? reason.message : '本地执行端无法启动。'); setState('本地执行端未启动') } }
    }
    void mount()
    return () => { cancelled = true; destroy() }
  }, [loaded, generation, controller.credentials?.workspaceId, controller.credentials?.token, controller.workspace.activeResumeId])
  return <section className="demo-view" data-testid="demo-view"><div className="page-heading"><div><h1>本地体验</h1></div><button className="button secondary" onClick={() => { setLoaded(false); setRuntimeReady(false); setError(''); setGeneration(value => value + 1) }}><RotateCcw size={16} />重置申请表</button></div>
    <div className="demo-toolbar"><span className="badge"><FlaskConical size={14} />本地模拟执行端</span><span className="muted" role="status">{state}</span><span className={`badge ${runtimeReady ? 'green' : ''}`}>{controller.workspace.resumes.find(resume => resume.id === controller.workspace.activeResumeId)?.name || '尚无当前简历'}</span></div>
    {!controller.workspace.activeResumeId && <div className="notice"><AlertCircle size={16} /><span>请先确认保存一份简历，并设为当前简历。</span><button className="text-button" onClick={onProfiles}>前往简历资料<ExternalLink size={14} /></button></div>}
    {!controller.online && <p className="error-text">服务未连接。已有确认缓存可用于离线填写，学习快照将保留到重连。</p>}
    {error && <p role="alert" className="error-text demo-error">{error}</p>}
    <iframe key={generation} ref={iframe} src="/fixtures/application.html" title="本地招聘表单" data-testid="demo-frame" className="demo-frame" onLoad={() => setLoaded(true)} />
  </section>
}
