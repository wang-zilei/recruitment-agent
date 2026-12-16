/** 文件作用：浏览器插件模块，负责招聘页面识别、结构采集、本地填写和回读。 */
import React, { useEffect, useMemo, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Clipboard, Copy, FileSearch, KeyRound, RefreshCw, ShieldCheck, Save, Play, WifiOff, ExternalLink, Download, Trash2 } from 'lucide-react'
import { clipboardEntries, type Profile } from '@recruitment/profile'
import type { RuntimeLog, WorkspaceCache } from './client'
import type { RuntimeInspection, RuntimeState } from './runtime'

type PanelState = WorkspaceCache & { version: string; logs: RuntimeLog[]; drafts: Record<string, string> }
type Inspection = RuntimeInspection & { tabId: number }
const css = `
:root{color-scheme:light}*{box-sizing:border-box}body{margin:0;width:360px;min-height:480px;background:#f7faf8;color:#26352d;font:13px -apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC",sans-serif;letter-spacing:0}button,input,select{font:inherit;letter-spacing:0}button{cursor:pointer}button:focus-visible,input:focus-visible,select:focus-visible{outline:2px solid #24725b;outline-offset:2px}.shell{min-height:480px}.top{display:flex;align-items:center;justify-content:space-between;padding:16px 16px 13px;background:#fff;border-bottom:1px solid #dce7e0}.brand{display:flex;align-items:center;gap:9px}.brand-mark{display:grid;place-items:center;width:30px;height:30px;border-radius:6px;background:#226c56;color:#fff}.brand h1{font-size:15px;line-height:1.1;margin:0;font-weight:700}.brand small{display:block;margin-top:3px;color:#76847d;font-size:11px}.connection{display:flex;align-items:center;gap:5px;color:#28674f;font-size:11px}.connection.offline{color:#91642b}.tabs{display:grid;grid-template-columns:repeat(4,1fr);gap:3px;padding:10px 12px 0;background:#fff}.tab{height:31px;border:0;border-bottom:2px solid transparent;background:transparent;color:#6c7a72;font-size:12px}.tab.active{color:#216b54;border-bottom-color:#216b54;font-weight:650}.body{padding:14px 14px 20px;display:grid;gap:13px}.section{display:grid;gap:9px}.section h2{font-size:13px;margin:0;color:#42534a}.row{display:flex;align-items:center;justify-content:space-between;gap:8px}.select{display:grid;gap:5px;color:#607169;font-size:12px}.select select,.draft{width:100%;min-width:0;height:35px;border:1px solid #cbd9d0;border-radius:4px;background:#fff;padding:7px 8px;color:#253d31}.btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;height:34px;padding:0 10px;border-radius:4px;border:1px solid #bfd1c7;background:#fff;color:#34604f}.btn:hover{background:#edf5f0}.btn.primary{background:#226c56;color:#fff;border-color:#226c56}.btn.danger{color:#9d503e;border-color:#e0c6bd}.btn.icon{width:30px;padding:0}.btn:disabled{opacity:.5;cursor:default}.notice{display:flex;gap:7px;align-items:flex-start;padding:9px 10px;border-radius:4px;background:#eef5f0;color:#52685b;font-size:12px;line-height:1.45}.notice.offline{background:#fff6e9;color:#805e2c}.cards{display:grid;gap:7px}.item{background:#fff;border:1px solid #d9e4dd;border-radius:6px;padding:10px}.item strong{font-weight:650}.meta{font-size:11px;color:#78857e;margin-top:4px;line-height:1.5}.log{display:flex;justify-content:space-between;align-items:flex-start;gap:10px}.log code{font-size:11px;color:#3f5d4d}.stat{display:grid;grid-template-columns:repeat(4,1fr);gap:5px;margin-top:8px}.stat div{background:#f4f8f5;border-radius:4px;padding:6px 4px;text-align:center}.stat strong{display:block;font-size:15px}.stat span{font-size:10px;color:#718077}.list{display:grid;gap:6px;max-height:240px;overflow:auto}.clipboard{display:grid;grid-template-columns:1fr auto;align-items:center;gap:7px;background:#fff;border:1px solid #d9e4dd;border-radius:5px;padding:8px}.clipboard small{color:#6c7d73}.clipboard code{display:block;margin-top:3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:#263b31}.empty{color:#76847d;line-height:1.6;text-align:center;padding:30px 10px}.page{display:grid;gap:7px}.page dl,.analysis dl{display:grid;grid-template-columns:82px 1fr;gap:5px 8px;margin:8px 0;font-size:12px}.page dt,.analysis dt{color:#748178}.page dd,.analysis dd{margin:0;overflow-wrap:anywhere}.analysis details{margin:8px 0}.analysis summary{cursor:pointer;color:#3f5d4d}.field-tags{display:grid;gap:4px;max-height:180px;overflow:auto;margin:7px 0;padding-left:16px;font-size:11px;color:#607169}.check{display:flex;gap:7px;align-items:center;color:#607169;font-size:12px}.check input{accent-color:#226c56}.footer{display:flex;gap:7px;flex-wrap:wrap}.footer .btn{flex:1}.hidden{display:none}
`


async function send<T>(op: string, payload?: unknown): Promise<T> {
  const response = await chrome.runtime.sendMessage({ source: 'recruitment-panel', op, payload })
  if (!response?.ok) throw new Error(response?.error || 'extension_unavailable')
  return response.data as T
}
const emptyState: PanelState = { resumes: [], activeResumeId: null, installId: '', connected: false, offline: false, version: '', logs: [], drafts: {} }


function InspectionReport({ inspection, reasonText, fieldReasonText }: { inspection: Inspection; reasonText: (reason?: string) => string; fieldReasonText: (reason?: string) => string }) {
  const sections = new Map(inspection.sections.map(section => [section.sectionId, section.label]))
  const readOnlyResume = inspection.detection.reason === 'resume_edit_required'
  return <div className="item analysis">
    <strong>{inspection.detection.eligible ? '页面结构已分析' : readOnlyResume ? '当前页是只读简历概览' : '当前页不可填写'}</strong>
    <div className="meta">{[inspection.page.hostname, inspection.platform, inspection.parser].filter(Boolean).join(' · ')}</div>
    <dl>
      <dt>识别结果</dt><dd>{inspection.detection.eligible ? '招聘表单' : reasonText(inspection.detection.detail || inspection.detection.reason)}</dd>
      <dt>采集字段</dt><dd>{inspection.fields.length} 个</dd>
      {inspection.autoFillable !== undefined ? <>
        <dt>{inspection.analysisMode === 'server-ai' ? '本地规则命中' : '预计自动填写'}</dt><dd>{inspection.autoFillable} 个</dd>
        <dt>{inspection.analysisMode === 'server-ai' ? '待 AI / 人工' : '保持人工'}</dt><dd>{inspection.manualFields ?? inspection.fields.length - inspection.autoFillable} 个</dd>
      </> : <><dt>唯一字段线索</dt><dd>{inspection.detection.recognized} 个</dd></>}
    </dl>
    {inspection.fields.length > 0 && <details>
      <summary>字段清单 · {inspection.fields.length}</summary>
      <ul className="field-tags">{inspection.fields.map(field => <li key={field.fieldId}>
        {sections.get(field.sectionId) ? `${sections.get(field.sectionId)} / ` : ''}{field.label || '未识别字段'}
        {' · '}{field.controlType}
        {' · '}{field.status === 'ready' ? '可填写' : field.status === 'manual' ? fieldReasonText(field.reason) : '待确认'}
        {field.required ? ' · 必填' : ''}
      </li>)}</ul>
    </details>}
  </div>
}


/** 侧栏直接展示简历事实、候选点击、确认和回读的差异，不展示值或候选内容。 */
function PickerDetails({ log }: { log: RuntimeLog }) {
  const fields = log.diagnostics?.filter(item => item.phase === 'readback').flatMap(item => item.details)
    .filter(item => item.attemptedStrategies?.includes('open_picker') || item.attemptedStrategies?.includes('cascade_search') ||
      item.attemptedStrategies?.includes('open_region') || item.attemptedStrategies?.includes('add_record') ||
      item.attemptedStrategies?.includes('last_choice') || item.status !== 'filled' && item.profileFact === 'confirmed') || []
  const sections = log.diagnostics?.filter(item => item.code === 'section_discovery').at(-1)?.details
    .filter(item => item.reason === 'no_unique_safe_add' || item.reason === 'no_confirmed_record') || []
  if (log.platform !== 'generic' || !(fields.length + sections.length)) return null
  return <details className="field-detail"><summary>选项与漏填诊断 · {fields.length + sections.length}</summary>
    {sections.map((item, i) => <div key={i}>{item.field} · {item.reason === 'no_confirmed_record' ? '没有可新增的已确认记录' : '没有唯一可用的新增入口，或已存在保存记录'}</div>)}
    <ul>{fields.map((field, index) => {
      const steps = field.attemptedStrategies || []
      const duration = steps.find(step => step.startsWith('elapsed_ms='))?.split('=')[1]
      return <li key={index}>{[
        field.section, field.field, field.profileFact === 'confirmed' && '简历有值',
        field.optionCount != null && `${field.optionCount} 个候选`, (steps.includes('search') || steps.includes('search_in_popup')) && '已搜索',
        steps.includes('cascade_search') && '已检索级联路径', steps.includes('cascade_column_1') && '已逐级选择',
        steps.includes('open_region') && `地址已检查 ${steps.filter(step => step.startsWith('region_column_')).length} 级`,
        steps.includes('education_level_options') && '按学历层次选择', steps.includes('study_mode_options') && '按学习形式选择',
        steps.includes('add_clicked') && '已点击新增', steps.includes('editor_detected') && '已发现编辑字段',
        steps.includes('editor_timeout') && '未等到编辑字段', field.reason === 'record_save_required' && '需手动保存本条经历',
        steps.includes('option_clicked') && '已点选', steps.includes('confirm_clicked') && '已点确认',
        steps.includes('auto_closed') && '菜单自动收起', field.status === 'filled' ? '回读通过' : '需核对',
        duration && `${duration} 毫秒`,
      ].filter(Boolean).join(' · ')}</li>
    })}</ul>
  </details>
}

function Panel() {
  const [running, setRunning] = useState(false)
  const [runningTab, setRunningTab] = useState<number | null>(null)
  const [execution, setExecution] = useState<Pick<RuntimeState, 'status' | 'progress' | 'summary' | 'analysis' | 'currentField' | 'reason' | 'fieldSummary' | 'coverage'> | null>(null)
  const [state, setState] = useState(emptyState)
  const [tab, setTab] = useState<'resume' | 'page' | 'logs' | 'clipboard'>('resume')
  const [inspection, setInspection] = useState<Inspection | null>(null)
  const [inspecting, setInspecting] = useState(false)
  const [error, setError] = useState('')
  const [includeSensitive, setIncludeSensitive] = useState(false)
  const [copied, setCopied] = useState('')
  const [draft, setDraft] = useState('')
  const [notice, setNotice] = useState('')
  const errorText = (reason: unknown, fallback: string) => {
    const code = reason instanceof Error ? reason.message : ''
    if (code === 'web_workspace_unavailable') return '没有读取到 Web 工作区。请打开网页端、确认保存简历后重试。'
    if (code === 'not_connected') return '插件尚未连接 Web 简历。'
    if (code === 'network_unavailable') return '服务暂时不可用，当前确认缓存仍可使用。'
    if (code === 'tab_unavailable') return '无法读取当前标签页。请切换到招聘表单页面后重试。'
    if (code === 'page_activation_failed') return '无法访问当前页面。请刷新招聘页、确认网站权限后重试。'
    if (code === 'page_inspection_unavailable') return '当前页面结构读取失败，未开始填写。'
    if (code === 'page_inspection_timeout') return '页面结构读取超时，未开始填写。请刷新招聘页后重试。'
    if (code === 'page_runtime_unresponsive') return '页面运行时无响应，未开始填写。'
    if (code === 'page_runtime_outdated') return '扩展已更新，但当前页面仍在运行旧版脚本。请重新加载扩展并刷新当前招聘页，然后重新分析。'
    if (code === 'form_route_changed') return '当前页面已切换，请重新分析后再确认。'
    return code || fallback
  }
  const runtimeReasonText = (reason?: string) => {
    if (reason === 'generic_not_confirmed' || reason === 'site_not_confirmed' || reason === 'jd_fill_not_confirmed') return '本次未确认，页面未修改。'
    if (reason === 'generic_rollback_unverified' || reason === 'site_write_blocked' || reason === 'jd_date_rollback_unverified') return '无法确认字段已恢复，已停止后续填写。'
    if (reason === 'generic_binding_changed' || reason === 'generic_plan_changed' || reason === 'generic_write_failed' || reason === 'site_write_failed') return '页面结构或字段回读失败，已停止后续填写。'
    if (reason === 'field_readback_partial') return '部分字段未能自动填写，已保留原状并交给你处理。'
    if (reason === 'site_structure_unavailable') return '专用表单尚未加载或结构已变化，本次未填写。'
    if (reason === 'site_route_ambiguous' || reason === 'ats_route_ambiguous') return '页面匹配到多个专用表单，未开始填写。'
    if (reason === 'form_route_changed') return '页面或表单已变化，已停止填写。'
    if (reason === 'generic_form_ambiguous') return '页面有多个表单，无法确认填写范围。'
    if (reason === 'resume_edit_required') return '当前页是只读简历概览，尚未打开可编辑字段。请点击页面对应区块的“编辑”，再重新分析。'
    if (reason === 'generic_login_form' || reason === 'not_recruitment_form') return '未识别到可填写的招聘表单。'
    if (reason === 'insufficient_unique_resume_facts') return '页面只有不足 3 个可确认的简历字段，未启用通用填写。'
    if (reason === 'generic_scan_limit') return '页面字段过多，已停止通用填写。'
    if (reason === 'local_fill_failed') return '当前填写流程未完成，未切换到其他方式。'
    if (reason === 'dayee_auto_save_not_confirmed') return 'Hotjob 会自动保存简历。本次未确认，页面未修改。'
    if (reason === 'dayee_fill_failed') return 'Hotjob 专用填写路径异常，请查看运行日志。'
    if (reason === 'page_popup_blocked') return '弹层未关闭，后续填写已停止。'
    if (reason === 'record_save_required') return '当前经历已填写，请先点击页面“保存”，再重新分析填写下一条。'
    if (reason === 'page_runtime_outdated') return '扩展已更新，但当前页面仍在运行旧版脚本。请重新加载扩展并刷新当前招聘页。'
    return reason || ''
  }
  const fieldReasonText = (reason?: string) => {
    const code = reason?.split(':')[0]
    if (code === 'record_save_required') return '当前经历需要手动保存，暂未添加下一条'
    if (code === 'confirm_disabled') return '已点选候选，弹层确认按钮仍不可用'
    if (code === 'confirm_ambiguous') return '弹层有多个确认按钮，已停止点击'
    if (code === 'confirm_unsafe') return '无法确认按钮只作用于当前选项，已停止点击'
    if (code === 'option_not_committed') return '已点选候选，但页面未确认选项'
    if (code === 'popup_not_closed') return '选择弹层未收起，请核对选中状态'
    if (code === 'popup_unavailable') return '未找到属于此字段的下拉菜单'
    if (code === 'ambiguous_option') return '有多个匹配选项，需本人选择'
    if (code === 'readback_changed_after_write') return '填写后页面又改动了该字段，请复查'
    if (code === 'readback_mismatch') return '页面显示值与目标值不一致'
    if (reason === 'record_ownership_unresolved') return '经历归属需要核对'
    if (reason === 'existing_value_preserved' || reason === 'trusted_user_edit_before_write') return '已保留页面上的值或本轮手填操作'
    if (reason === 'existing_record_preserved') return '该经历卡已有内容，请人工核对记录归属'
    if (reason === 'trusted_user_edit_after_write') return '检测到手动编辑，已保留内容并停止后续填写'
    if (reason === 'site_tracking_disposed') return '本轮填写已结束，未继续写入'
    if (reason === 'no_strong_label' || reason === 'label_conflict' || reason === 'duplicate_mapping') return '字段指向不明确，未写入'
    if (reason === 'unsupported_control' || reason === 'section_unresolved') return '当前未支持此控件或区块'
    if (reason === 'user_only_control') return '控件只读、需上传或只能由本人操作'
    if (reason === 'date_precision_insufficient') return '页面要求具体到日，请在 Web 简历补充日期后重试'
    if (reason === 'ongoing_not_supported') return '页面没有“至今”控件，需要手动选择结束日期'
    if (reason === 'record_required_fields_unresolved') return '当前记录仍有必填未完成，未点击保存'
    if (reason === 'record_not_saved') return '点击保存后页面未进入已保存状态'
    if (reason === 'record_group_blocked') return '当前经历记录未保存，已跳过该模块并继续其他经历'
    if (reason === 'missing_confirmed_fact') return '确认简历中没有这个事实'
    if (reason === 'missing_experience_declaration') return '请在 Web 补充对应经历；空白记录不代表已确认没有'
    if (reason === 'experience_declaration_conflict') return '已有经历记录与底层缺席声明冲突，需要人工核对'
    if (reason === 'user_application_answer_required') return '每次投递需要本人回答'
    if (reason === 'study_mode_ambiguous') return '学习形式需要确认统招或非统招'
    if (reason === 'gpa_category_required') return '页面要求选择 GPA 分段，数值绩点不能直接映射'
    if (reason === 'category_path_not_mapped') return '专业类别无法映射，请核对 Web 中的专业类别'
    if (reason === 'unknown_field') return '字段未匹配到标准资料'
    if (code === 'option_not_found') return '页面选项中没有唯一匹配项'
    if (reason === 'select_control_not_found') return '页面下拉控件未展开，未写入'
    if (reason === 'popup_control_requires_platform_route') return '该控件需要弹层操作，通用层不写入'
    return reason || ''
  }
  const reload = async (refreshWorkspace = false) => {
    try {
      setError('')
      let next = await send<PanelState>('PANEL_STATE')
      if (!next.connected) {
        try {
          await send('AUTO_CONNECT')
          next = await send<PanelState>('PANEL_STATE')
          if (refreshWorkspace && next.connected) setNotice('已从 Web 同步当前确认简历')
        } catch (reason) {
          if (refreshWorkspace) setNotice(errorText(reason, '确认资料刷新失败'))
        }
      } else if (refreshWorkspace) {
        try { await send('SYNC'); next = await send<PanelState>('PANEL_STATE') }
        catch (reason) { setNotice(errorText(reason, '确认资料刷新失败')) }
      }
      setState(next)
    } catch (reason) {
      setError(errorText(reason, '读取失败'))
    }
  }
  useEffect(() => { void reload(true); void inspectCurrentPage() }, [])
  useEffect(() => {
    if (!running) return
    let cancelled = false
    let timer: ReturnType<typeof setTimeout>
    const poll = async () => {
      try {
        const next = await send<NonNullable<typeof execution> | null>('PAGE_STATUS', { tabId: runningTab })
        if (cancelled) return
        if (next) {
          setExecution(next)
          if (['blocked', 'failed', 'closed'].includes(next.status)) {
            setRunning(false)
            setNotice(next.status === 'blocked' ? runtimeReasonText(next.reason) : next.status === 'failed' ? runtimeReasonText(next.reason) || '本轮未完成，请查看运行日志。' : '本轮填写已结束，请核对字段结果。')
            await reload()
            return
          }
        }
      } catch (reason) { if (!cancelled) { setError(errorText(reason, '无法读取当前执行状态')); setRunning(false) }; return }
      timer = setTimeout(poll, 400)
    }
    void poll()
    return () => { cancelled = true; clearTimeout(timer) }
  }, [running, runningTab])
  const resume = state.resumes.find(item => item.id === state.activeResumeId)
  useEffect(() => { setDraft(resume ? state.drafts[resume.id] || '' : '') }, [resume?.id, state.drafts])
  const entries = useMemo(() => resume ? clipboardEntries(resume.profile as Profile, includeSensitive) : [], [resume, includeSensitive])
  const copy = async (path: string, value: string) => {
    try { if (!navigator.clipboard) throw new Error('clipboard_unavailable'); await navigator.clipboard.writeText(value); setCopied(path); setTimeout(() => setCopied(''), 1500) }
    catch { setError('剪贴板写入失败') }
  }
  const perform = async (op: string, payload?: unknown): Promise<boolean> => {
    try { setError(''); await send(op, payload); await reload(); return true }
    catch (reason) { setError(errorText(reason, '操作失败')); return false }
  }
  const syncWeb = async () => {
    if (state.connected) {
      if (await perform('SYNC')) setNotice('已同步 Web 当前确认资料')
      return
    }
    if (await perform('AUTO_CONNECT')) setNotice('已连接 Web 并同步当前确认简历')
  }
  const inspectCurrentPage = async (quiet = false): Promise<Inspection | null> => {
    try {
      setInspecting(true)
      setError('')
      if (!quiet) setNotice('正在只读分析当前页面结构…')
      const next = await send<Inspection>('INSPECT_PAGE')
      setInspection(next)
      const stamp = new Date(next.capturedAt).toLocaleTimeString('zh-CN', { hour12: false })
      if (next.detection.eligible) setNotice(next.autoFillable !== undefined
        ? `${stamp} 已分析当前页：采集 ${next.fields.length} 个字段，预计自动填写 ${next.autoFillable} 个。`
        : `${stamp} 已分析当前页：采集 ${next.fields.length} 个字段，唯一字段线索 ${next.detection.recognized} 个。`)
      else setNotice(`${stamp} · ${runtimeReasonText(next.detection.detail || next.detection.reason) || '当前页面未识别为可填写招聘表单。'}`)
      return next
    } catch (reason) {
      setInspection(null)
      if (!quiet) setError(errorText(reason, '页面结构分析失败'))
      return null
    } finally {
      setInspecting(false)
    }
  }
  const startCurrentPage = async () => {
    if (running || !inspection) return
    try {
      setError('')
      setNotice('')
      const latest = await inspectCurrentPage(true)
      if (latest && (latest.tabId !== inspection.tabId || latest.page.url !== inspection.page.url || latest.parser !== inspection.parser)) {
        setNotice('当前页面已切换，请核对新的分析结果后再确认。')
        return
      }
      if (!latest?.detection.eligible) {
        setNotice(runtimeReasonText(latest?.detection.reason) || '请先分析当前页，确认可填写后再继续。')
        return
      }
      if (latest.autoFillable === 0 && latest.analysisMode !== 'server-ai') {
        setNotice(latest.manualFields ? `当前页没有可自动填写的空字段，${latest.manualFields} 个字段需要人工处理。` : '当前页没有可自动填写的空字段。')
        return
      }
      const started = await send<{ tabId: number }>('START_FILL', { tabId: latest.tabId })
      setRunningTab(started.tabId)
      setExecution({ status: 'analyzing', progress: { completed: 0, total: 0 }, summary: { filled: 0, failed: 0, manual: 0, skipped: 0 } })
      setRunning(true)
    } catch (reason) {
      setRunning(false); setError(errorText(reason, '页面填写未启动'))
    }
  }

  const saveDraft = async () => {
    if (resume && await perform('DRAFT', { resumeId: resume.id, text: draft })) setNotice('草稿已保留在插件本地')
  }

  const exportLogs = () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(state.logs, null, 2)], { type: 'application/json' }))
    const link = document.createElement('a'); link.href = url; link.download = 'recruitment-field-logs.json'; link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  const status = state.connected ? '已连接' : state.offline ? '离线缓存' : '未连接'
  return <div className="shell"><style>{css}</style><style>{`body{width:auto;min-width:300px}.shell{max-width:420px;margin:0 auto}textarea.draft{height:100px;resize:vertical;line-height:1.5}.field-detail{margin-top:8px;font-size:11px}.field-detail ul{padding-left:16px;line-height:1.7}.field-detail li{overflow-wrap:anywhere}.clipboard>div,.log>div{min-width:0;flex:1}.notice>svg{flex-shrink:0}.btn{white-space:nowrap}@media(max-width:320px){.body{padding:12px}.top{padding:12px}.brand h1{font-size:13px}}`}</style><header className="top"><div className="brand"><span className="brand-mark"><Clipboard size={16} /></span><div><h1>简历小填填</h1><small>浏览器侧栏 · v{state.version || '0.1.0'}</small></div></div><span className={`connection${state.offline ? ' offline' : ''}`}>{state.offline ? <WifiOff size={13} /> : <ShieldCheck size={13} />}{status}</span></header><nav className="tabs" aria-label="侧栏模块"><button className={`tab${tab === 'resume' ? ' active' : ''}`} onClick={() => setTab('resume')}>资料</button><button className={`tab${tab === 'page' ? ' active' : ''}`} onClick={() => setTab('page')}>页面读取</button><button className={`tab${tab === 'logs' ? ' active' : ''}`} onClick={() => setTab('logs')}>日志</button><button className={`tab${tab === 'clipboard' ? ' active' : ''}`} onClick={() => setTab('clipboard')}>剪贴板</button></nav><main className="body">{error && <div className="notice offline"><WifiOff size={15} />{error}</div>}{notice && <div className="notice">{notice}</div>}
    {tab === 'resume' && <><section className="section"><h2>当前确认资料</h2>{state.resumes.length ? <label className="select">选择简历<select value={state.activeResumeId || ''} onChange={event => void perform('SELECT_RESUME', { id: event.target.value })}>{state.resumes.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label> : <div className="empty">还没有确认简历。请在网页端确认保存后，点击“连接并同步简历”。</div>}<div className="row"><button className="btn" onClick={() => void syncWeb()}><RefreshCw size={14} />{state.connected ? '同步确认资料' : '连接并同步简历'}</button><button className="btn" onClick={() => void perform('OPEN_WEB')}><ExternalLink size={14} />打开网页端</button></div></section><section className="section"><label className="check"><input type="checkbox" checked={Boolean(state.overwriteExisting)} onChange={event => void perform('SET_OVERWRITE', { enabled: event.target.checked })} />覆盖页面上已有的值</label><div className="meta">默认保留页面已有值；开启后用确认简历覆盖它们。</div></section><section className="section"><div className="row"><h2>当前页面</h2><button className="btn icon" aria-label="重新分析当前页面" title="重新分析当前页面" disabled={inspecting || running} onClick={() => void inspectCurrentPage()}><FileSearch size={15} /></button></div>{inspecting && <div className="notice">正在只读分析页面结构…</div>}{inspection && <InspectionReport inspection={inspection} reasonText={runtimeReasonText} fieldReasonText={fieldReasonText} />}<button className="btn primary" disabled={inspecting || running || Boolean(inspection?.detection.eligible && (!resume || (inspection.autoFillable === 0 && inspection.analysisMode !== 'server-ai')))} onClick={() => void (inspection?.detection.eligible ? startCurrentPage() : inspectCurrentPage())}><Play size={14} />{inspecting ? '正在分析页面' : !inspection ? '分析当前页' : inspection.detection.eligible ? inspection.analysisMode === 'server-ai' ? `智能分析并填写 · ${inspection.fields.length} 个字段` : inspection.autoFillable === 0 ? '没有可自动填写的空字段' : resume ? `确认填写当前页 · ${inspection.autoFillable ?? inspection.detection.recognized} 个字段` : '连接简历后可填写' : inspection.detection.reason === 'resume_edit_required' ? '已进入编辑？重新分析' : '重新分析当前页'}</button><div className="meta">分析阶段只读取结构；确认后先由本地规则和服务端 AI 生成 FillPlan，再写入当前页，不主动保存或提交。</div></section>{resume && <section className="section"><h2>本地草稿</h2><textarea className="draft" aria-label="本地草稿" value={draft} maxLength={50000} onChange={event => { setDraft(event.target.value); setNotice('') }} /><div className="row"><span className="meta">未确认，不参与填写</span><button className="btn icon" title="保留本地草稿" aria-label="保留本地草稿" onClick={() => void saveDraft()}><Save size={15} /></button></div></section>}</>}
    {tab === 'page' && (inspection ? <InspectionReport inspection={inspection} reasonText={runtimeReasonText} fieldReasonText={fieldReasonText} /> : <div className="empty">点击“资料”页的“分析当前页”，先只读获取页面结构。</div>)}
    {tab === 'logs' && <section className="section"><div className="row"><h2>运行日志</h2><button className="btn icon" aria-label="刷新日志" title="刷新日志" onClick={() => void reload()}><RefreshCw size={15} /></button></div>{state.logs.length ? <div className="cards">{[...state.logs].reverse().map((log, index) => <article className="item log" key={`${log.at}-${index}`}><div><strong>{log.status}</strong><div className="meta">{new Date(log.at).toLocaleString()} · {log.hostname || '当前页面'} · 扩展 v{log.extensionVersion || '旧版'} · 运行时 v{log.runtimeVersion || '旧版'} · {log.parser || '旧解析器'}</div><div className="stat"><div><strong>{log.coverage?.verified ?? log.summary.filled}</strong><span>字段回读</span></div><div><strong>{log.coverage?.needsUser ?? log.summary.manual}</strong><span>需本人</span></div><div><strong>{log.coverage?.failed ?? log.summary.failed}</strong><span>失败</span></div><div><strong>{(log.coverage?.missingProfile || 0) + (log.coverage?.unsupported || 0)}</strong><span>待补/不支持</span></div></div>{log.coverage && <div className="meta">表单共 {log.coverage.captured} 个字段 · {log.coverage.autoFillComplete ? '可自动字段已完成' : '仍有未完成字段'}{log.coverage.requiredUnresolved ? ` · ${log.coverage.requiredUnresolved} 个必填未完成` : ''}</div>}<PickerDetails log={log} /><details className="field-detail"><summary>字段回读 · {log.results.length}</summary><ul>{log.results.map(result => <li key={result.actionId}>{result.label || '未识别字段'} · {result.status} · {result.verified ? '已验证' : '未验证'}{result.reason ? ` · ${fieldReasonText(result.reason)}` : ''}</li>)}</ul></details></div><code>{log.sessionId ? 'session' : 'offline'}</code></article>)}</div> : <div className="empty">还没有运行记录。</div>}</section>}
    {tab === 'clipboard' && <section className="section"><div className="row"><h2>复制兜底</h2><button className="btn icon" aria-label="刷新资料" title="刷新资料" onClick={() => void reload()}><RefreshCw size={15} /></button></div><label className="check"><input type="checkbox" checked={includeSensitive} onChange={event => setIncludeSensitive(event.target.checked)} />显示敏感字段</label>{entries.length ? <div className="list">{entries.map(entry => <div className="clipboard" key={`${entry.path}-${entry.recordIndex}`}><div><small>{entry.label}</small><code>{entry.value}</code></div><button className="btn icon" aria-label={`复制${entry.label}`} title={copied === entry.path ? '已复制' : '复制'} onClick={() => void copy(entry.path, entry.value)}><Copy size={14} /></button></div>)}</div> : <div className="empty">当前资料没有可复制内容。</div>}<div className="notice"><KeyRound size={15} />敏感字段默认隐藏，仅在本面板明确勾选后可复制。</div></section>}
    {tab === 'logs' && <div className="footer"><button className="btn" disabled={!state.logs.length} onClick={exportLogs}><Download size={14} />导出日志</button><button className="btn danger" disabled={!state.logs.length} onClick={() => { if (confirm('清空本地运行日志？已确认资料不会改变。')) void perform('CLEAR_LOGS') }}><Trash2 size={14} />清空日志</button></div>}
    {execution && <section className="section" aria-live="polite" style={{ order: -1 }}><h2>{({ analyzing: '分析表单结构', preparing: '处理记录依赖', filling: '填写并回读', blocked: '已停止', failed: '本轮执行异常', closed: '本轮结束' } as Record<string, string>)[execution.status] || '准备执行'}</h2>{execution.analysis && <div className="meta">区块 {execution.analysis.groups} · 已采集字段 {execution.analysis.fields} · 可填写 {execution.analysis.mapped}</div>}{execution.currentField && <div>{execution.currentField}</div>}{execution.reason && <div className="notice">{runtimeReasonText(execution.reason)}</div>}{execution.coverage ? <div className="meta">表单 {execution.coverage.captured} 个字段 · 已回读 {execution.coverage.verified} · 补资料 {execution.coverage.missingProfile} · 需本人 {execution.coverage.needsUser} · 失败 {execution.coverage.failed} · 未完成 {execution.coverage.missingProfile + execution.coverage.unsupported + execution.coverage.failed + execution.coverage.skipped + execution.coverage.unaccounted}</div> : <div className="meta">已记录结果 {execution.progress.completed} · 字段回读 {(execution.fieldSummary || execution.summary).filled} · 失败 {(execution.fieldSummary || execution.summary).failed} · 人工 {(execution.fieldSummary || execution.summary).manual}</div>}</section>}
  </main></div>
}

createRoot(document.getElementById('app')!).render(<Panel />)
