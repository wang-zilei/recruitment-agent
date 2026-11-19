/** 文件作用：网页端模块，负责资料工作台、任务记录、候选审核和插件连接。 */
import { useRef, useState } from 'react'
import { FileUp, LoaderCircle } from 'lucide-react'
import type { Profile } from '@recruitment/contracts'
import { extractResumeText, parseResumeText } from '../lib/parser'
import { Dialog } from './ui'

export function ImportResume({ onClose, onImport }: { onClose: () => void; onImport: (profile: Profile, name: string) => void }) {
  const [text, setText] = useState('')
  const [name, setName] = useState('导入的简历')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const read = async (file?: File) => {
    if (!file) return
    setBusy(true); setError('')
    try { setText(await extractResumeText(file)); setName(file.name.replace(/\.[^.]+$/, '').slice(0, 100) || '导入的简历') }
    catch (reason) { setError(reason instanceof Error ? reason.message : '无法解析此文件。') }
    finally { setBusy(false); if (input.current) input.current.value = '' }
  }
  return <Dialog title="从文件或文本导入" onClose={onClose} wide>
    <div className="import-file"><button className="button secondary" disabled={busy} onClick={() => input.current?.click()}>{busy ? <LoaderCircle size={16} className="spin" /> : <FileUp size={16} />}{busy ? '正在本地提取' : '选择 PDF / DOCX / TXT'}</button><span className="muted">最大 5 MB · 原文件不上传</span><input ref={input} type="file" accept=".pdf,.docx,.txt" aria-label="选择本地简历文件" className="sr-only" onChange={event => void read(event.target.files?.[0])} /></div>
    <div className="field"><label htmlFor="import-name">简历名称</label><input id="import-name" maxLength={100} value={name} onChange={event => setName(event.target.value)} /></div>
    <div className="field"><label htmlFor="import-text">导入文本预览</label><textarea id="import-text" rows={14} maxLength={120000} value={text} placeholder="选择文件，或在此粘贴并检查简历文本" onChange={event => setText(event.target.value)} /></div>
    {error && <p role="alert" className="error-text">{error}</p>}
    <div className="dialog-actions"><button className="button secondary" onClick={onClose}>取消导入</button><button className="button primary" disabled={busy || !text.trim() || !name.trim()} onClick={() => {
      try { onImport(parseResumeText(text), name.trim()); onClose() }
      catch (reason) { setError(reason instanceof Error ? reason.message : '文本结构无效。') }
    }}>确认文本并生成草稿</button></div>
  </Dialog>
}
