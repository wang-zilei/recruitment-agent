/** 文件作用：网页端模块，负责资料工作台、任务记录、候选审核和插件连接。 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { FileText, ListChecks, Lightbulb, Plug, Settings2, FlaskConical, Plus, FileUp, Save, RotateCcw, Copy, Pencil, Trash2, Check, ChevronsUpDown, RefreshCw, LoaderCircle, PanelLeftClose, Menu, Cloud, CloudOff, X, Layers, ShieldCheck, ChevronRight, UserRound } from 'lucide-react'
import { emptyProfile } from '@recruitment/profile'
import type { Profile, Resume } from '@recruitment/contracts'
import { useWorkspace } from './hooks/useWorkspace'
import { cloneAsNew, readDrafts, removeDraft, storeDraft, draftsKey, selectionKey, writeStored, type Draft } from './lib/storage'
import { ProfileEditor, type ProfileGroup } from './components/ProfileEditor'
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
  const [mobileNav, setMobileNav] = useState(false)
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
  const [group, setGroup] = useState<ProfileGroup>('basic')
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

  useEffect(() => {
    if (!mobileNav) return
    const previous = document.activeElement as HTMLElement | null
    const overflow = document.body.style.overflow
    const controls = () => Array.from(document.querySelectorAll<HTMLButtonElement>('#main-navigation button:not(:disabled)')).filter(button => button.getClientRects().length)
    document.body.style.overflow = 'hidden'
    controls()[0]?.focus()
    const close = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMobileNav(false)
      if (event.key !== 'Tab') return
      const buttons = controls()
      const first = buttons[0], last = buttons[buttons.length - 1]
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus() }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus() }
    }
    window.addEventListener('keydown', close)
    return () => { window.removeEventListener('keydown', close); document.body.style.overflow = overflow; previous?.focus() }
  }, [mobileNav])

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

  const changeView = (next: View) => { setView(next); location.hash = next; setMobileNav(false) }
  useEffect(() => {
    const navigate = () => setView(navigation.find(item => `#${item.id}` === location.hash)?.id || 'profiles')
    window.addEventListener('hashchange', navigate)
    return () => window.removeEventListener('hashchange', navigate)
  }, [])
  const selectResume = (id: string) => {
    if (editor) persist(editor)
    setSelectedId(id); setEditor(readDrafts(scope).find(item => item.resume.id === id) || null); setGroup('basic')
  }
  const makeDraft = (profile: Profile, name: string) => {
    if (editor) persist(editor)
    const next: Draft = { resume: { id: crypto.randomUUID(), name, profile, revision: 1, updatedAt: new Date().toISOString() }, baseRevision: null, savedAt: new Date().toISOString() }
    persist(next); setEditor(next); setSelectedId(next.resume.id); setGroup('basic'); changeView('profiles')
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
    {mobileNav && <button type="button" className="nav-backdrop" aria-label="关闭导航遮罩" onClick={() => setMobileNav(false)} />}
    <aside className={`sidebar ${mobileNav ? 'open' : ''}`} id="main-navigation">
      <div className="brand"><div className="brand-mark"><FileText size={23} strokeWidth={1.8} /><Check className="brand-check" size={13} strokeWidth={3} /></div><div><strong>简历小填填</strong><span>资料工作台</span></div><span className="mobile-only"><IconButton icon={PanelLeftClose} label="关闭导航" onClick={() => setMobileNav(false)} /></span></div>
      <nav aria-label="主导航">{[{ label: '工作空间', items: navigation.slice(0, 3) }, { label: '管理与工具', items: navigation.slice(3) }].map(section => <div className="nav-group" key={section.label}><div className="nav-label">{section.label}</div>{section.items.map(item => <button type="button" key={item.id} className={`nav-item ${view === item.id ? 'active' : ''}`} aria-current={view === item.id ? 'page' : undefined} data-testid={`nav-${item.id}`} onClick={() => changeView(item.id)}><item.icon size={18} /><span>{item.label}</span>{item.id === 'candidates' && pendingCandidates > 0 && <span className="nav-count mono">{pendingCandidates}</span>}</button>)}</div>)}</nav>
      <div className="sidebar-bottom"><span className={`connection-dot ${online ? 'online' : ''}`} /><span>{loading && !workspace.resumes.length ? '正在连接工作区' : online ? '工作区在线' : '本机缓存可用'}</span><IconButton icon={RefreshCw} label="重新连接工作区" disabled={loading} onClick={() => void controller.refresh()} /></div>
    </aside>
    <div className="workspace-body">
      <header className="topbar"><span className="mobile-only"><IconButton icon={Menu} label="打开导航" aria-expanded={mobileNav} aria-controls="main-navigation" onClick={() => setMobileNav(true)} /></span><div className="breadcrumbs"><span>个人工作区</span><ChevronRight size={13} /><strong>{navigation.find(item => item.id === view)?.label}</strong></div><div className="topbar-account"><div className={`topbar-status ${online ? 'is-online' : ''}`}>{online ? <Cloud size={15} /> : <CloudOff size={15} />}<span>{loading ? '连接中' : online ? '服务已连接' : '离线模式'}</span></div><span className="account-mark" title="个人工作区"><UserRound size={17} /></span></div></header>
      {controller.error && <div className="notice error" role="status"><CloudOff size={17} /><span>{controller.error}</span><button className="text-button" disabled={loading} onClick={() => void controller.refresh()}>重试</button></div>}
      {controller.queued.length > 0 && <div className="notice"><Cloud size={17} /><span>{controller.queued.length} 份已确认的保存请求等待同步，当前服务端资料未改变。</span><button className="text-button" disabled={!online || busy} onClick={() => void run(async () => { await controller.syncQueue(); setDrafts(readDrafts(scope)); setEditor(null); notify('待传资料已同步并回读。') })}>同步待传资料</button></div>}
      <main id="workspace-main" tabIndex={-1}>
        {view === 'profiles' ? <>
          <div className="page-heading"><div><h1>简历资料</h1><p className="page-meta">{workspace.resumes.length} 份已确认简历<span className="meta-divider">/</span>{drafts.length} 份本地草稿</p></div><div className="actions"><button className="button secondary" data-testid="import-resume" onClick={() => setDialog('import')}><FileUp size={16} />导入文件</button><button className="button primary" data-testid="new-resume" onClick={() => { setDialogName(''); setDialog('new') }}><Plus size={16} />新建简历</button></div></div>
          {loading && !resumes.length ? <div className="workspace-empty" role="status" aria-live="polite"><LoaderCircle className="spin" size={24} /><span className="muted">正在读取简历资料</span></div> : !resumes.length ? <div className="workspace-empty" data-testid="resume-empty"><div className="empty-document"><FileText size={32} strokeWidth={1.4} /></div><h2>还没有简历资料</h2><div className="empty-actions"><button className="button primary" onClick={() => { setDialogName(''); setDialog('new') }}><Plus size={16} />创建空白简历</button><button className="button secondary" onClick={() => setDialog('import')}><FileUp size={16} />从文件导入</button></div></div>
            : <>
              <div className="resume-strip"><div className="resume-selector"><Layers size={18} /><label className="sr-only" htmlFor="resume-select">选择简历</label><select id="resume-select" value={selectedId || ''} onChange={event => selectResume(event.target.value)}><option value="" disabled>选择简历</option>{resumes.map(item => <option key={item.id} value={item.id}>{drafts.find(draft => draft.resume.id === item.id)?.resume.name || item.name}{item.id === workspace.activeResumeId ? ' · 当前' : ''}{drafts.some(draft => draft.resume.id === item.id) ? ' · 草稿' : ''}</option>)}</select><ChevronsUpDown size={15} /></div><div className="resume-tools">
                {remote?.id === workspace.activeResumeId ? <span className="badge green"><Check size={13} />当前简历</span> : remote && <button className="button secondary small" disabled={!online || busy} onClick={() => void run(async () => { await controller.activateResume(remote.id); notify('已设为当前简历。') })}>设为当前</button>}
                <IconButton icon={Pencil} label="重命名简历" disabled={!resume} onClick={() => { setDialogName(resume?.name || ''); setDialog('rename') }} />
                <IconButton icon={Copy} label="复制简历" disabled={!resume} onClick={() => { if (resume) { const next = cloneAsNew(resume); makeDraft(next.profile, next.name); notify('已复制为新草稿，请确认保存。') } }} />
                <IconButton icon={Trash2} label="删除简历" disabled={!resume || busy} onClick={() => setDialog('delete')} />
              </div></div>
              {resume ? <>
                <div className="resume-heading"><div><h2>{resume.name}</h2><span className="muted">{editor ? draftState : `已确认资料 · 版本 ${resume.revision} · ${formatTime(resume.updatedAt)}`}</span></div><button className="button secondary" disabled={!remote} onClick={() => setClipboard(true)}><Copy size={16} />复制资料</button></div>
                {localDraft && <div className="notice draft-notice"><Pencil size={16} /><span>正在编辑本地草稿{localDraft.baseRevision && remote && localDraft.baseRevision !== remote.revision ? '，服务端已有新版本' : ''}</span><span className="muted">未确认内容不会用于填写</span></div>}
                <fieldset className="editor-fields" disabled={busy} aria-label="简历资料编辑"><ProfileEditor profile={resume.profile} group={group} onGroup={setGroup} onChange={profile => mutate(profile)} /></fieldset>
                <div className="save-bar"><div className="save-status">{editor ? <Pencil size={15} /> : <Check size={15} />}<span>{editor ? draftState : '已确认资料'}</span></div><div className="actions"><button className="button secondary" disabled={!editor || busy} data-testid="cancel-draft" onClick={() => setDialog('cancel')}><RotateCcw size={16} />取消草稿</button><button className="button primary" disabled={!editor || busy} data-testid="save-resume" onClick={save}>{busy ? <LoaderCircle size={16} className="spin" /> : <Save size={16} />}确认保存</button></div></div>
              </> : <div className="empty-inline">请选择一份简历。</div>}
            </>}
        </> : view === 'tasks' ? <Tasks controller={controller} />
          : view === 'candidates' ? <Candidates controller={controller} notify={notify} />
          : view === 'connection' ? <ConnectionView controller={controller} notify={notify} />
          : view === 'settings' ? <SettingsView controller={controller} notify={notify} onImport={items => {
            if (editor) persist(editor)
            for (const item of items) storeDraft(scope, { resume: item, baseRevision: null, savedAt: new Date().toISOString() })
            setDrafts(readDrafts(scope))
            if (items[0]) { setSelectedId(items[0].id); setEditor(readDrafts(scope).find(item => item.resume.id === items[0].id) || null) }
            setGroup('basic'); changeView('profiles'); notify('备份已导入为独立本地草稿，请逐份核对并确认保存。')
          }} /> : <Demo controller={controller} onProfiles={() => changeView('profiles')} />}
      </main>
      <footer className="workspace-footer"><span><ShieldCheck size={13} />不自动提交申请</span><span>个人工作区</span></footer>
    </div>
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
