/** 文件作用：网页端模块，负责资料工作台、任务记录、候选审核和插件连接。 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { FileText, ListChecks, Lightbulb, Plug, Settings2, FlaskConical, Plus, FileUp, Save, RotateCcw, Copy, Pencil, Trash2, Check, ChevronsUpDown, RefreshCw, LoaderCircle, Cloud, CloudOff, X, Layers, ShieldCheck } from 'lucide-react'
import { emptyProfile } from '@recruitment/profile'
import type { Profile, Resume } from '@recruitment/contracts'
import { useWorkspace } from './hooks/useWorkspace'
import { cloneAsNew, readDrafts, removeDraft, storeDraft, draftsKey, selectionKey, writeStored, type Draft } from './lib/storage'
import { ProfileEditor } from './components/ProfileEditor'
import { Dialog, IconButton, formatTime } from './components/ui'
import { Clipboard } from './components/Clipboard'
import { ImportResume } from './components/ImportResume'
import { Tasks } from './views/Tasks'
import { Candidates } from './views/Candidates'
import { ConnectionView } from './views/Connection'
import { SettingsView } from './views/Settings'
import { Demo } from './Demo'

export type View = 'profiles' | 'tasks' | 'candidates' | 'connection' | 'settings' | 'demo'
const navigation = [
  { id: 'profiles', label: '简历资料', icon: FileText }, { id: 'tasks', label: '填写任务', icon: ListChecks },
  { id: 'candidates', label: '学习候选', icon: Lightbulb }, { id: 'connection', label: '插件连接', icon: Plug },
  { id: 'settings', label: '设置 / 备份', icon: Settings2 }, { id: 'demo', label: '本地体验', icon: FlaskConical },
] as const


export function downloadJSON(value: unknown, filename: string) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(value, null, 2)], { type: 'application/json;charset=utf-8' }))
  const link = document.createElement('a'); link.href = url; link.download = filename; link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function App() {
  const controller = useWorkspace()
  const { workspace, scope, online, loading } = controller
  const [view, setView] = useState<View>(() => navigation.find(item => `#${item.id}` === location.hash)?.id || 'profiles')
  const [drafts, setDrafts] = useState<Draft[]>(() => readDrafts(scope))
  const initialSelection = () => {
    const id = localStorage.getItem(selectionKey(scope))
    const drafts = readDrafts(scope)
    return id && (workspace.resumes.some(item => item.id === id) || drafts.some(item => item.resume.id === id)) ? id : workspace.activeResumeId || drafts[0]?.resume.id || null
  }
  const [selectedId, setSelectedId] = useState<string | null>(initialSelection)
  const [editor, setEditor] = useState<Draft | null>(() => {
    const drafts = readDrafts(scope)
    return drafts.find(item => item.resume.id === initialSelection()) || null
  })
  const [dialog, setDialog] = useState<'new' | 'rename' | 'delete' | 'cancel' | 'import' | null>(null)
  const [dialogName, setDialogName] = useState('')
  const [clipboard, setClipboard] = useState(false)
  const [busy, setBusy] = useState(false)
  const [draftState, setDraftState] = useState('')
  const [toast, setToast] = useState<{ message: string; error: boolean } | null>(null)
  const currentScope = useRef(scope)
  const editorRef = useRef(editor)
  const remote = workspace.resumes.find(item => item.id === selectedId)
  const resume = editor?.resume || remote
  const localDraft = editor || drafts.find(item => item.resume.id === selectedId)
  const resumes = [...workspace.resumes, ...drafts.filter(item => !workspace.resumes.some(saved => saved.id === item.resume.id)).map(item => item.resume)]
  const pendingCandidates = workspace.candidates.filter(candidate => candidate.status === 'pending').length

  const notify = useCallback((message: string, error = false) => setToast({ message, error }), [])
  useEffect(() => {
    if (!toast || toast.error) return
    const timeout = window.setTimeout(() => setToast(null), 6000)
    return () => window.clearTimeout(timeout)
  }, [toast])
  useEffect(() => { editorRef.current = editor }, [editor])
  useEffect(() => {
    try { if (selectedId) localStorage.setItem(selectionKey(scope), selectedId) }
    catch { notify('当前编辑选择未能保存在本机。', true) }
  }, [scope, selectedId, notify])

  useEffect(() => {
    if (currentScope.current !== scope) {

      try {
        const fresh = readDrafts(scope)
        if (currentScope.current === 'local') {
          const provisional = readDrafts('local')
          for (const draft of provisional) if (!fresh.some(item => item.resume.id === draft.resume.id)) fresh.push(draft)
          writeStored(draftsKey(scope), fresh)
          writeStored(draftsKey('local'), [])
        }
        setDrafts(fresh); currentScope.current = scope
      } catch (reason) { notify(reason instanceof Error ? reason.message : '草稿恢复失败。', true) }
    }
    if (!selectedId && workspace.activeResumeId) {
      setSelectedId(workspace.activeResumeId)
      setEditor(readDrafts(scope).find(item => item.resume.id === workspace.activeResumeId) || null)
    }
    if (selectedId && !editorRef.current) {
      const restored = readDrafts(scope).find(item => item.resume.id === selectedId)
      if (restored) setEditor(restored)
    }
  }, [scope, workspace.activeResumeId, selectedId])

  const persist = useCallback((draft: Draft) => {
    const next = { ...draft, savedAt: new Date().toISOString() }
    storeDraft(scope, next)
    setDrafts(readDrafts(scope)); setDraftState(`本机草稿 · ${formatTime(next.savedAt)}`)
  }, [scope])
  useEffect(() => {
    if (!editor) { setDraftState(''); return }
    setDraftState('正在保存本机草稿…')
    const timeout = window.setTimeout(() => {
      try { persist(editor) } catch (reason) { setDraftState('草稿未备份'); notify(reason instanceof Error ? reason.message : '本地存储失败。', true) }
    }, 500)
    return () => window.clearTimeout(timeout)
  }, [editor, persist, notify])
  useEffect(() => {
    const flush = () => { if (editorRef.current) { try { storeDraft(scope, editorRef.current) } catch { /* 保留可见编辑内容，自动保存另行提示错误。 */ } } }
    const warn = (event: BeforeUnloadEvent) => { flush(); if (editorRef.current) { event.preventDefault(); event.returnValue = '' } }
    window.addEventListener('pagehide', flush); window.addEventListener('beforeunload', warn)
    return () => { window.removeEventListener('pagehide', flush); window.removeEventListener('beforeunload', warn) }
  }, [scope])

  const changeView = (next: View) => { setView(next); location.hash = next }
  useEffect(() => {
    const navigate = () => setView(navigation.find(item => `#${item.id}` === location.hash)?.id || 'profiles')
    window.addEventListener('hashchange', navigate)
    return () => window.removeEventListener('hashchange', navigate)
  }, [])
  const selectResume = (id: string) => {
    if (editor) persist(editor)
    setSelectedId(id); setEditor(readDrafts(scope).find(item => item.resume.id === id) || null)
  }
  const makeDraft = (profile: Profile, name: string) => {
    if (editor) persist(editor)
    const next: Draft = { resume: { id: crypto.randomUUID(), name, profile, revision: 1, updatedAt: new Date().toISOString() }, baseRevision: null, savedAt: new Date().toISOString() }
    persist(next); setEditor(next); setSelectedId(next.resume.id); changeView('profiles')
  }
  const mutate = (profile: Profile, name = resume?.name) => {
    if (!resume || !name) return
    setEditor({ resume: { ...resume, name, profile, updatedAt: new Date().toISOString() }, baseRevision: editor?.baseRevision ?? remote?.revision ?? null, savedAt: new Date().toISOString() })
  }
  const run = async (fn: () => Promise<void>) => {
    setBusy(true)
    try { await fn() } catch (reason) { notify(reason instanceof Error ? reason.message : '操作未完成。', true) }
    finally { setBusy(false) }
  }
  const save = () => void run(async () => {
    if (!editor) return
    const snapshot = editor
    persist(snapshot)
    const result = await controller.saveResume(snapshot.resume, snapshot.baseRevision)
    if (result === 'saved') {
      setEditor(null); setDrafts(readDrafts(scope)); notify('资料已确认保存，并从服务端回读核实。')
    } else notify('已记录确认保存请求，尚未同步服务端。重连后可同步待传资料。', true)
  })
  const cancel = () => {
    if (!selectedId) return
    removeDraft(scope, selectedId); controller.cancelQueued(selectedId); setDrafts(readDrafts(scope)); setEditor(null)
    if (!remote) setSelectedId(workspace.activeResumeId)
    setDialog(null); notify('已取消本地草稿，未修改已确认资料。')
  }

  return <div className="app-shell">
    <a className="skip-link" href="#workspace-main">跳到工作区</a>
    <header className="workspace-header">
      <button type="button" className="app-brand" onClick={() => changeView('profiles')} aria-label="返回简历资料">
        <span className="brand-mark"><FileText size={21} strokeWidth={1.8} /><Check className="brand-check" size={11} strokeWidth={3} /></span>
        <span className="brand-copy"><strong>简历小填填</strong><small>求职资料工作台</small></span>
      </button>
      <nav className="app-nav" aria-label="主导航">{navigation.map(item => <button type="button" key={item.id} className={`app-nav-item ${view === item.id ? 'active' : ''}`} aria-current={view === item.id ? 'page' : undefined} data-testid={`nav-${item.id}`} onClick={() => changeView(item.id)}><item.icon size={16} /><span>{item.label}</span>{item.id === 'candidates' && pendingCandidates > 0 && <span className="nav-count mono">{pendingCandidates}</span>}</button>)}</nav>
      <div className="app-status"><span className={`topbar-status ${online ? 'is-online' : ''}`}>{online ? <Cloud size={15} /> : <CloudOff size={15} />}<span>{loading ? '连接中' : online ? '工作区在线' : '本机缓存可用'}</span></span><IconButton icon={RefreshCw} label="重新连接工作区" disabled={loading} onClick={() => void controller.refresh()} /></div>
    </header>
    <main id="workspace-main" className="workspace-main" tabIndex={-1}>
      {controller.error && <div className="notice error" role="status"><CloudOff size={17} /><span>{controller.error}</span><button className="text-button" disabled={loading} onClick={() => void controller.refresh()}>重试</button></div>}
      {controller.queued.length > 0 && <div className="notice"><Cloud size={17} /><span>{controller.queued.length} 份已确认的保存请求等待同步，当前服务端资料未改变。</span><button className="text-button" disabled={!online || busy} onClick={() => void run(async () => { await controller.syncQueue(); setDrafts(readDrafts(scope)); setEditor(null); notify('待传资料已同步并回读。') })}>同步待传资料</button></div>}
      <div className="page-frame">
      {view === 'profiles' ? <>
        <section className="hero">
          <div className="hero-copy"><p className="eyebrow">RECRUITMENT AGENT</p><h1>维护求职资料</h1><p className="hint">当前工作区有 {workspace.resumes.length} 份已确认简历、{drafts.length} 份本地草稿。未确认内容不会用于插件填写。</p></div>
          <div className="hero-actions"><button className="button secondary" data-testid="import-resume" onClick={() => setDialog('import')}><FileUp size={16} />导入文件</button><button className="button primary" data-testid="new-resume" onClick={() => { setDialogName(''); setDialog('new') }}><Plus size={16} />新建简历</button></div>
        </section>
        <section className="workspace-overview card" aria-label="工作区摘要">
          <div className="overview-lead"><span className="eyebrow">当前工作区</span><strong>{online ? '服务端已连接' : '本机缓存可用'}</strong></div>
          <dl className="overview-items"><div><dt>已确认简历</dt><dd>{workspace.resumes.length}</dd></div><div><dt>本地草稿</dt><dd>{drafts.length}</dd></div><div><dt>当前简历</dt><dd>{workspace.resumes.find(item => item.id === workspace.activeResumeId)?.name || '尚未选择'}</dd></div><div><dt>待确认候选</dt><dd>{pendingCandidates}</dd></div></dl>
        </section>
        {loading && !resumes.length ? <div className="workspace-empty" role="status" aria-live="polite"><LoaderCircle className="spin" size={24} /><span className="muted">正在读取简历资料</span></div> : !resumes.length ? <div className="workspace-empty" data-testid="resume-empty"><div className="empty-document"><FileText size={32} strokeWidth={1.4} /></div><h2>还没有简历资料</h2><div className="empty-actions"><button className="button primary" onClick={() => { setDialogName(''); setDialog('new') }}><Plus size={16} />创建空白简历</button><button className="button secondary" onClick={() => setDialog('import')}><FileUp size={16} />从文件导入</button></div></div>
          : <>
            <div className="resume-strip card"><div className="resume-selector"><Layers size={18} /><label className="sr-only" htmlFor="resume-select">选择简历</label><select id="resume-select" value={selectedId || ''} onChange={event => selectResume(event.target.value)}><option value="" disabled>选择简历</option>{resumes.map(item => <option key={item.id} value={item.id}>{drafts.find(draft => draft.resume.id === item.id)?.resume.name || item.name}{item.id === workspace.activeResumeId ? ' · 当前' : ''}{drafts.some(draft => draft.resume.id === item.id) ? ' · 草稿' : ''}</option>)}</select><ChevronsUpDown size={15} /></div><div className="resume-tools">
              {remote?.id === workspace.activeResumeId ? <span className="badge green"><Check size={13} />当前简历</span> : remote && <button className="button secondary small" disabled={!online || busy} onClick={() => void run(async () => { await controller.activateResume(remote.id); notify('已设为当前简历。') })}>设为当前</button>}
              <IconButton icon={Pencil} label="重命名简历" disabled={!resume} onClick={() => { setDialogName(resume?.name || ''); setDialog('rename') }} />
              <IconButton icon={Copy} label="复制简历" disabled={!resume} onClick={() => { if (resume) { const next = cloneAsNew(resume); makeDraft(next.profile, next.name); notify('已复制为新草稿，请确认保存。') } }} />
              <IconButton icon={Trash2} label="删除简历" disabled={!resume || busy} onClick={() => setDialog('delete')} />
            </div></div>
            {localDraft && <div className="notice draft-notice"><Pencil size={16} /><span>正在编辑本地草稿{localDraft.baseRevision && remote && localDraft.baseRevision !== remote.revision ? '，服务端已有新版本' : ''}</span><span className="muted">未确认内容不会用于填写</span></div>}
            {resume ? <fieldset className="editor-fields" disabled={busy} aria-label="简历资料编辑"><ProfileEditor
              profile={resume.profile}
              onChange={profile => mutate(profile)}
              header={<><div><div className="profile-title-row"><h2>简历资料</h2><span className={`badge ${editor ? '' : 'green'}`}>{editor ? '本地草稿' : '已确认'}</span></div><p className="profile-description">{editor ? draftState : `版本 ${resume.revision} · ${formatTime(resume.updatedAt)}`}</p></div><div className="profile-head-actions"><span className="current-resume-name">{resume.name}</span><button type="button" className="button secondary" disabled={!remote} onClick={() => setClipboard(true)}><Copy size={16} />复制资料</button></div></>}
              footer={<div className="profile-actions"><div className="profile-feedback">{editor ? <><Pencil size={15} /><span>{draftState}</span></> : <><Check size={15} /><span>已确认资料</span></>}</div><div className="actions"><button className="button secondary" disabled={!editor || busy} data-testid="cancel-draft" onClick={() => setDialog('cancel')}><RotateCcw size={16} />取消草稿</button><button className="button primary" disabled={!editor || busy} data-testid="save-resume" onClick={save}>{busy ? <LoaderCircle size={16} className="spin" /> : <Save size={16} />}确认保存</button></div></div>}
            /></fieldset> : <div className="empty-inline">请选择一份简历。</div>}
          </>}
      </> : <section className="view-surface card">{view === 'tasks' ? <Tasks controller={controller} />
        : view === 'candidates' ? <Candidates controller={controller} notify={notify} />
        : view === 'connection' ? <ConnectionView controller={controller} notify={notify} />
        : view === 'settings' ? <SettingsView controller={controller} notify={notify} onImport={items => {
          if (editor) persist(editor)
          for (const item of items) storeDraft(scope, { resume: item, baseRevision: null, savedAt: new Date().toISOString() })
          setDrafts(readDrafts(scope))
          if (items[0]) { setSelectedId(items[0].id); setEditor(readDrafts(scope).find(item => item.resume.id === items[0].id) || null) }
          changeView('profiles'); notify('备份已导入为独立本地草稿，请逐份核对并确认保存。')
        }} /> : <Demo controller={controller} onProfiles={() => changeView('profiles')} />}</section>}
      </div>
    </main>
    <footer className="workspace-footer"><span><ShieldCheck size={13} />不自动提交申请</span><span>公开网页端 · 已确认资料</span></footer>
    {dialog === 'import' && <ImportResume onClose={() => setDialog(null)} onImport={(profile, name) => makeDraft(profile, name)} />}
    {(dialog === 'new' || dialog === 'rename') && <Dialog title={dialog === 'new' ? '新建简历' : '重命名简历'} onClose={() => setDialog(null)}><form onSubmit={event => {
      event.preventDefault(); if (!dialogName.trim()) return
      if (dialog === 'new') makeDraft(emptyProfile(), dialogName.trim())
      else if (resume) mutate(resume.profile, dialogName.trim())
      setDialog(null)
    }}><div className="field"><label htmlFor="resume-name">简历名称</label><input id="resume-name" autoFocus required maxLength={100} placeholder="例如：产品经理 · 校招" value={dialogName} onChange={event => setDialogName(event.target.value)} /></div><div className="dialog-actions"><button type="button" className="button secondary" onClick={() => setDialog(null)}>取消</button><button type="submit" className="button primary" disabled={!dialogName.trim()}>{dialog === 'new' ? '创建草稿' : '更新草稿名称'}</button></div></form></Dialog>}
    {dialog === 'cancel' && <Dialog title="取消本地草稿？" onClose={() => setDialog(null)}><p>{remote ? '未确认更改和等待同步请求将被移除。已确认资料不会改变。' : '这份尚未确认的简历草稿将被移除。'}</p><div className="dialog-actions"><button className="button secondary" onClick={() => setDialog(null)}>继续编辑</button><button className="button danger" onClick={cancel}>确认取消草稿</button></div></Dialog>}
    {dialog === 'delete' && resume && <Dialog title="删除这份简历？" onClose={() => setDialog(null)}><p>将删除“{resume.name}”{remote ? '的已确认资料及本地草稿，此操作不可撤销。' : '的本地草稿。'}</p><div className="dialog-actions"><button className="button secondary" onClick={() => setDialog(null)}>保留简历</button><button className="button danger" disabled={busy || (!!remote && !online)} onClick={() => void run(async () => {
      const id = resume.id; if (remote) await controller.deleteResume(id)
      removeDraft(scope, id); controller.cancelQueued(id); setDrafts(readDrafts(scope)); setEditor(null); setSelectedId(null); setDialog(null); notify('简历已删除。')
    })}>确认删除简历</button></div></Dialog>}
    {clipboard && remote && <Clipboard resume={remote} onClose={() => setClipboard(false)} notify={notify} />}
    {toast && <div className={`toast ${toast.error ? 'error' : ''}`} role={toast.error ? 'alert' : 'status'}><span>{toast.message}</span><IconButton icon={X} label="关闭提示" onClick={() => setToast(null)} /></div>}
  </div>
}
