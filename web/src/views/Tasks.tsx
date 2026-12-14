/** 文件作用：网页端模块，负责资料工作台、任务记录和插件连接。 */
import { useEffect, useRef, useState } from 'react'
import { Search, RefreshCw, ChevronRight, ListChecks, XCircle, CheckCircle2, Circle, Clock3, Bug } from 'lucide-react'
import type { AgentSession, FieldCoverage } from '@recruitment/contracts'
import type { WorkspaceController } from '../hooks/useWorkspace'
import { Dialog, formatTime } from '../components/ui'
import { SelectField } from '../components/SelectField'

export const statusLabels: Record<AgentSession['status'], string> = {
  created: '已创建', page_analyzed: '页面已识别', values_ready: '答案已就绪', client_filling: '正在填写', closed: '已结束',
  analysis_failed: '页面分析失败', answer_failed: '答案生成失败', client_timeout: '执行端超时',
}
const stages: AgentSession['status'][] = ['created', 'page_analyzed', 'values_ready', 'client_filling', 'closed']
export const isTaskFailure = (status: AgentSession['status']) => status.endsWith('_failed') || status === 'client_timeout'
export const fieldReasonText = (reason?: string) => {
  const code = reason?.split(':')[0] || ''
  const labels: Record<string, string> = {
    missing_confirmed_fact: '确认简历缺少这个事实',
    missing_experience_declaration: '请在 Web 补充对应经历；空白记录不代表已确认没有',
    experience_declaration_conflict: '已有经历记录与底层缺席声明冲突，需要人工核对',
    unknown_field: '字段尚未匹配到标准资料',
    user_only_control: '需要本人操作',
    user_application_answer_required: '每次投递需要本人回答',
    file_metadata_local_only: '文件由本人选择上传',
    option_not_found: '页面没有唯一匹配选项',
    popup_option_not_found: '下拉候选未加载或没有可匹配项',
    select_control_not_found: '下拉控件未打开',
    popup_not_opened: '选择弹层没有打开',
    date_precision_insufficient: '页面日期精度高于资料精度',
    date_precision_or_format: '资料日期格式不完整',
    date_range_incomplete: '起止时间不完整',
    invalid_date_range: '起止时间顺序或范围无效',
    study_mode_ambiguous: '学习形式需要确认统招或非统招',
    gpa_category_required: '页面要求选择 GPA 分段，数值绩点不能直接映射',
    extra_records_manual: '页面存在简历之外的记录',
    record_dependency_unresolved: '前置记录未完成',
    page_popup_blocked: '弹层未关闭，后续操作已停止',
    operation_cancelled: '本轮已取消',
    verified: '已回读',
  }
  return labels[code] || reason || '无额外说明'
}
export const failureLayerText = (layer?: string) => ({ mapping: '字段映射', value_domain: '页面值域', control: '控件写入/回读', orchestration: '记录编排', data_gap: '资料缺口', policy: '安全策略' }[layer || ''] || layer || '')

export const coveragePending = (coverage: FieldCoverage) => coverage.missingProfile + coverage.unsupported + coverage.failed + coverage.skipped + coverage.unaccounted

export function taskOutcome(task: AgentSession): string {
  if (isTaskFailure(task.status)) return '任务异常'
  if (task.coverage) {
    const pending = coveragePending(task.coverage)
    if (task.coverage.fullyResolved) return '全部采集字段均已回读'
    if (task.coverage.autoFillComplete) return task.coverage.needsUser ? `自动字段均已完成 · ${task.coverage.needsUser} 项需本人处理` : '全部自动字段均已完成'
    return `仍有自动字段未完成 · ${pending} 项待处理`
  }
  if (!task.summary) return task.status === 'closed' ? '已结束 · 无填写统计' : '尚未回传结果'
  const { filled, failed, manual, skipped } = task.summary
  const verified = task.results?.filter(result => result.status === 'filled' && result.verified).length || 0
  if (failed || manual || skipped || verified < filled) return '部分填写 · 需人工核对'
  return filled > 0 && verified >= filled ? '已填写字段均已核验' : '没有成功填写字段'
}

export function Tasks({ controller }: { controller: WorkspaceController }) {
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('all')
  const [selected, setSelected] = useState<string | null>(null)
  const [detail, setDetail] = useState<AgentSession | null>(null)
  const [error, setError] = useState('')
  const reader = useRef(controller.getSession)
  reader.current = controller.getSession
  useEffect(() => {
    if (!selected) return
    let current = true
    const load = async () => {
      try { const task = await reader.current(selected); if (current) { setDetail(task); setError('') } }
      catch (reason) { if (current) setError(reason instanceof Error ? reason.message : '任务详情读取失败。') }
    }
    void load()
    const timer = window.setInterval(() => { if (!document.hidden) void load() }, 5000)
    return () => { current = false; window.clearInterval(timer) }
  }, [selected])
  const sessions = controller.workspace.sessions.filter(task => `${task.company} ${task.position} ${task.hostname}`.toLowerCase().includes(search.toLowerCase()) && (filter === 'all' || filter === 'failed' && isTaskFailure(task.status) || filter === 'closed' && task.status === 'closed' || filter === 'running' && !isTaskFailure(task.status) && task.status !== 'closed')).sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  return <section data-testid="tasks-view">
    <div className="page-heading"><div><h1>填写任务</h1><p className="page-meta">{controller.workspace.sessions.length} 条执行记录</p></div><button className="button secondary" disabled={controller.loading} onClick={() => void controller.refresh()}><RefreshCw size={16} />刷新任务</button></div>
    <div className="list-toolbar"><div className="search-input"><Search size={16} /><input aria-label="搜索填写任务" placeholder="公司、岗位或网站" value={search} onChange={event => setSearch(event.target.value)} /></div><SelectField ariaLabel="任务状态筛选" value={filter} options={[{ value: 'all', label: '全部状态' }, { value: 'running', label: '进行中' }, { value: 'closed', label: '已结束' }, { value: 'failed', label: '异常' }]} allowEmpty={false} variant="compact" onChange={setFilter} /><span className="muted mono">{sessions.length} 条</span></div>
    <div className="task-table" role="table" aria-label="填写任务列表"><div className="task-row table-heading" role="row"><span role="columnheader">公司 / 岗位</span><span role="columnheader">任务状态</span><span role="columnheader">填写结果</span><span role="columnheader">创建时间</span><span /></div>
      {sessions.length ? sessions.map(task => <button className="task-row" role="row" key={task.sessionId} aria-label={`查看任务 ${task.company} ${task.position}`} onClick={() => { setSelected(task.sessionId); setDetail(task); setError('') }}><span role="cell"><strong>{task.company || '未记录公司'}</strong><span className="muted">{task.position || '未记录岗位'} · {task.hostname}</span></span><span role="cell"><span className={`badge ${isTaskFailure(task.status) ? 'red' : task.status === 'closed' ? '' : 'green'}`}>{statusLabels[task.status]}</span></span><span role="cell"><span className="result-label">{taskOutcome(task)}</span>{task.coverage ? <span className="muted mono">字段回读 {task.coverage.verified}/{task.coverage.captured} · 需本人 {task.coverage.needsUser} · 未完成 {coveragePending(task.coverage)}</span> : task.summary && <span className="muted mono">成功 {task.summary.filled} / 失败 {task.summary.failed} / 人工 {task.summary.manual} / 跳过 {task.summary.skipped}</span>}</span><span role="cell" className="muted mono">{formatTime(task.createdAt)}</span><ChevronRight size={16} /></button>) : <div className="list-empty"><ListChecks size={27} /><h2>{search || filter !== 'all' ? '没有匹配的任务' : '还没有填写任务'}</h2></div>}
    </div>
    <section className="diagnostics-panel" aria-labelledby="diagnostics-heading"><div className="diagnostics-heading"><div><h2 id="diagnostics-heading"><Bug size={17} />运行诊断</h2><p className="muted">记录解析、映射、填写、回读和网络阶段的失败原因，不保存答案值。</p></div><span className="badge mono">{controller.workspace.diagnostics.length} 条</span></div>{controller.workspace.diagnostics.length ? <div className="diagnostics-list">{[...controller.workspace.diagnostics].reverse().slice(0, 20).map(item => <article className={`diagnostic-row ${item.level}`} key={item.id}><div className="diagnostic-main"><div className="diagnostic-title"><strong>{item.message}</strong><span className={`badge ${item.level === 'error' ? 'red' : item.level === 'warning' ? '' : 'green'}`}>{item.code}</span></div><div className="muted">{item.phase} · {item.parser || 'native-v1'} · {item.hostname} · {formatTime(item.at)}</div></div><div className="diagnostic-counts">{Object.entries(item.counts).filter(([, value]) => value !== undefined).map(([key, value]) => <span key={key}>{key} {value}</span>)}</div>{item.details.length > 0 && <details><summary>字段详情 · {item.details.length}</summary><ul>{item.details.slice(0, 30).map((detail, index) => <li key={`${item.id}-${index}`}>{detail.field} · {detail.status}{detail.reason ? ` · ${detail.reason}` : ''}</li>)}</ul></details>}</article>)}</div> : <div className="diagnostics-empty"><Bug size={22} /><span>手动测试开始后，解析和填写失败会显示在这里。</span></div>}</section>
    {selected && detail && <Dialog title={`${detail.company || '填写任务'} · ${detail.position || '未记录岗位'}`} onClose={() => setSelected(null)} wide>
      {error && <p className="error-text" role="alert">{error}</p>}
      <div className="task-detail-status"><span className={`badge ${isTaskFailure(detail.status) ? 'red' : 'green'}`}>{statusLabels[detail.status]}</span><strong>{taskOutcome(detail)}</strong></div>
      <div className="task-statistics">{detail.coverage ? <>
        <div><span className="muted">采集字段</span><strong className="mono">{detail.coverage.captured}</strong></div>
        <div><span className="muted">已回读</span><strong className="mono">{detail.coverage.verified}</strong></div>
        <div><span className="muted">自动未完成</span><strong className="mono">{coveragePending(detail.coverage)}</strong></div>
        <div><span className="muted">需本人处理</span><strong className="mono">{detail.coverage.needsUser}</strong></div>
      </> : [['成功', detail.summary?.filled], ['失败', detail.summary?.failed], ['需人工', detail.summary?.manual], ['跳过', detail.summary?.skipped]].map(([label, value]) => <div key={label}><span className="muted">{label}</span><strong className="mono">{value ?? '未采集'}</strong></div>)}</div>
      {detail.coverage && <div className={`coverage-summary ${detail.coverage.fullyResolved ? 'complete' : detail.coverage.autoFillComplete ? 'partial' : 'incomplete'}`} data-testid="field-coverage"><strong>{detail.coverage.fullyResolved ? '全部采集字段均已成功回读' : detail.coverage.autoFillComplete ? `可自动填写字段已全部完成 · ${detail.coverage.needsUser} 项需本人处理` : `仍有 ${coveragePending(detail.coverage)} 个自动字段未完成`}</strong><span>补资料 {detail.coverage.missingProfile} · 页面不支持 {detail.coverage.unsupported} · 写入失败 {detail.coverage.failed} · 跳过 {detail.coverage.skipped} · 未记录 {detail.coverage.unaccounted}{detail.coverage.requiredUnresolved ? ` · 必填未完成 ${detail.coverage.requiredUnresolved}` : ''}</span></div>}
      <h3 className="detail-subheading">任务进度</h3><ol className="lifecycle">{stages.map((stage, index) => {
        const event = detail.events.find(item => item.status === stage)
        const finished = stages.indexOf(detail.status) >= index || !!event
        return <li key={stage} className={finished ? 'reached' : ''}>{finished ? <CheckCircle2 size={15} /> : <Circle size={15} />}<span>{statusLabels[stage]}</span><time className="muted mono">{event ? formatTime(event.at) : '尚未到达'}</time></li>
      })}</ol>
      {!!detail.events.filter(event => isTaskFailure(event.status)).length && <div className="error-text">{detail.events.filter(event => isTaskFailure(event.status)).map((event, index) => <p key={index}><XCircle size={14} /> {statusLabels[event.status]} · {formatTime(event.at)}</p>)}</div>}
      <h3 className="detail-subheading">逐字段结果</h3><div className="field-results">{detail.results?.length ? detail.results.map((result, index) => <div key={`${result.actionId}-${index}`} data-testid="field-result"><strong>{result.label || result.fieldId}</strong><span className={`badge ${result.status === 'failed' ? 'red' : result.status === 'filled' && result.verified ? 'green' : ''}`}>{({ filled: '已填写', failed: '失败', manual: '需人工', skipped: '跳过' })[result.status]}{result.status === 'filled' ? result.verified ? ' · 已回读' : ' · 未核验' : ''}</span><span className="muted">{fieldReasonText(result.reason)}{result.failureLayer ? ` · ${failureLayerText(result.failureLayer)}` : ''}</span></div>) : <p className="empty-inline">尚未采集字段结果。</p>}</div>
      <div className="task-runtime-meta"><span>扩展 <strong className="mono">{detail.extensionVersion ? `v${detail.extensionVersion}` : '未记录'}</strong></span><span>运行时 <strong className="mono">{detail.runtimeVersion ? `v${detail.runtimeVersion}` : '未记录'}</strong></span><span>平台 <strong className="mono">{detail.platform || '未记录'}</strong></span><span>解析器 <strong className="mono">{detail.parser || '未记录'}</strong></span></div>
      <div className="task-detail-meta"><span><Clock3 size={14} />最近更新 {formatTime(detail.updatedAt)}</span><span className="mono">任务 {detail.sessionId.slice(0, 8)}</span></div>
    </Dialog>}
  </section>
}
