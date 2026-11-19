/** 文件作用：网页端模块，负责资料工作台、任务记录、候选审核和插件连接。 */
import { useState } from 'react'
import { Search, Lightbulb, Eye, EyeOff, Check, X, Trash2, RefreshCw } from 'lucide-react'
import type { MemoryCandidate } from '@recruitment/contracts'
import type { WorkspaceController } from '../hooks/useWorkspace'
import { Dialog, IconButton, formatTime } from '../components/ui'

const scopes = { profile: '稳定资料', application: '本次申请', site: '网站偏好' }
const labels = { pending: '待确认', confirmed: '已确认', rejected: '已拒绝' }

export function Candidates({ controller, notify }: { controller: WorkspaceController; notify: (message: string, error?: boolean) => void }) {
  const [tab, setTab] = useState<MemoryCandidate['status']>('pending')
  const [search, setSearch] = useState('')
  const [visible, setVisible] = useState<Set<string>>(new Set())
  const [decision, setDecision] = useState<{ candidate: MemoryCandidate; action: 'confirm' | 'reject' | 'delete' } | null>(null)
  const [apply, setApply] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const candidates = controller.workspace.candidates.filter(candidate => candidate.status === tab && `${candidate.sourceLabel} ${candidate.hostname}`.toLowerCase().includes(search.toLowerCase()))
  const open = (candidate: MemoryCandidate, action: 'confirm' | 'reject' | 'delete') => { setDecision({ candidate, action }); setApply(false); setError('') }
  const submit = async () => {
    if (!decision) return
    setBusy(true); setError('')
    try {
      if (decision.action === 'delete') await controller.deleteCandidate(decision.candidate.id)
      else await controller.decideCandidate(decision.candidate.id, decision.action === 'reject' ? 'rejected' : 'confirmed', apply)
      notify(decision.action === 'delete' ? '候选已删除并回读核实。' : decision.action === 'reject' ? '候选已拒绝，正式资料未改变。' : apply ? '候选已确认并应用到正式资料，已回读核实。' : '候选已确认，未改写正式资料。')
      setDecision(null)
    } catch (reason) { setError(reason instanceof Error ? reason.message : '候选操作未完成。') }
    finally { setBusy(false) }
  }
  return <section data-testid="candidates-view"><div className="page-heading"><div><h1>学习候选</h1><p className="page-meta">{controller.workspace.candidates.filter(item => item.status === 'pending').length} 条待确认</p></div><button className="button secondary" disabled={controller.loading} onClick={() => void controller.refresh()}><RefreshCw size={16} />刷新候选</button></div>
    <div className="list-toolbar"><div className="tabs" role="tablist" aria-label="候选状态">{(['pending', 'confirmed', 'rejected'] as const).map(status => <button key={status} role="tab" aria-selected={tab === status} className={tab === status ? 'active' : ''} onClick={() => setTab(status)}>{labels[status]}<span className="mono">{controller.workspace.candidates.filter(item => item.status === status).length}</span></button>)}</div><div className="search-input"><Search size={16} /><input aria-label="搜索学习候选" placeholder="字段或网站" value={search} onChange={event => setSearch(event.target.value)} /></div></div>
    <div role="tabpanel" aria-label={labels[tab]} className="candidate-list">{candidates.length ? candidates.map(candidate => {
      const resume = controller.workspace.resumes.find(item => item.id === candidate.resumeId)
      return <article className="candidate-row" key={candidate.id} data-testid="candidate-row"><div className="candidate-main"><div className="candidate-title"><h2>{candidate.sourceLabel}</h2><span className="badge">{scopes[candidate.scope]}</span><span className="badge">{labels[candidate.status]}</span></div><div className="candidate-value"><span>{visible.has(candidate.id) ? candidate.value : '内容已隐藏'}</span><IconButton icon={visible.has(candidate.id) ? EyeOff : Eye} label={`${visible.has(candidate.id) ? '隐藏' : '显示'}候选 ${candidate.sourceLabel}`} onClick={() => { const next = new Set(visible); if (next.has(candidate.id)) next.delete(candidate.id); else next.add(candidate.id); setVisible(next) }} /></div><div className="candidate-meta"><span>{resume?.name || '来源简历已删除'}</span><span>{candidate.hostname}</span><time>{formatTime(candidate.createdAt)}</time><span>页面观察 · 未推断</span></div></div><div className="candidate-actions">
        {candidate.status === 'pending' && <><button className="button secondary small" disabled={!controller.online} aria-label={`拒绝候选 ${candidate.sourceLabel}`} onClick={() => open(candidate, 'reject')}><X size={14} />拒绝</button><button className="button primary small" disabled={!controller.online} aria-label={`确认候选 ${candidate.sourceLabel}`} onClick={() => open(candidate, 'confirm')}><Check size={14} />确认</button></>}
        {candidate.status === 'confirmed' && candidate.scope === 'profile' && candidate.profilePath && resume && <button className="button secondary small" disabled={!controller.online} aria-label={`应用候选 ${candidate.sourceLabel} 到资料`} onClick={() => open(candidate, 'confirm')}>应用到资料</button>}
        <IconButton icon={Trash2} label={`删除候选 ${candidate.sourceLabel}`} disabled={!controller.online} onClick={() => open(candidate, 'delete')} />
      </div></article>
    }) : <div className="list-empty"><Lightbulb size={27} /><h2>{search ? '没有匹配的候选' : `没有${labels[tab]}的学习候选`}</h2></div>}</div>
    {decision && <Dialog title={decision.action === 'delete' ? '删除学习候选？' : decision.action === 'reject' ? '拒绝学习候选？' : '确认学习候选'} onClose={() => !busy && setDecision(null)}>
      <dl className="candidate-review"><dt>来源字段</dt><dd>{decision.candidate.sourceLabel}</dd><dt>观察内容</dt><dd>{decision.candidate.value}</dd>{decision.candidate.previousValue !== undefined && <><dt>填写时资料</dt><dd>{decision.candidate.previousValue || '空值'}</dd></>}<dt>对应简历</dt><dd>{controller.workspace.resumes.find(item => item.id === decision.candidate.resumeId)?.name || '简历不存在'}</dd></dl>
      {decision.action === 'confirm' && decision.candidate.scope === 'profile' && decision.candidate.profilePath ? <label className="checkbox-line"><input type="checkbox" checked={apply} disabled={!controller.workspace.resumes.some(item => item.id === decision.candidate.resumeId)} onChange={event => setApply(event.target.checked)} /><span>将此内容应用到正式简历资料</span></label> : decision.action === 'confirm' && <p className="muted">本次申请与网站偏好不会写入正式简历。</p>}
      {decision.action === 'delete' && <p className="error-text">此操作不可撤销，不会恢复已应用过的资料。</p>}
      {error && <p role="alert" className="error-text">{error}</p>}
      <div className="dialog-actions"><button className="button secondary" disabled={busy} onClick={() => setDecision(null)}>取消</button><button className={`button ${decision.action === 'confirm' ? 'primary' : 'danger'}`} disabled={busy || !controller.online} onClick={() => void submit()}>{decision.action === 'delete' ? '确认删除候选' : decision.action === 'reject' ? '确认拒绝候选' : apply ? '确认并应用到资料' : '仅确认候选'}</button></div>
    </Dialog>}
  </section>
}
