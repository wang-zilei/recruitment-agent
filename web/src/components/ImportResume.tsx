/** 文件作用：网页端模块，负责资料工作台、任务记录和插件连接。 */
import { useMemo, useRef, useState } from 'react'
import { CheckCircle2, FileUp, LoaderCircle } from 'lucide-react'
import type { Profile } from '@recruitment/contracts'
import { extractResumeText, parseResumeTextWithEvidence } from '../lib/parser'
import type { ProfileOptionEvidence } from '../lib/profileOptionMatch'
import { Dialog } from './ui'

export function ImportResume({ onClose, onImport }: { onClose: () => void; onImport: (profile: Profile, name: string) => void }) {
  const [text, setText] = useState('')
  const [name, setName] = useState('导入的简历')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const parsed = useMemo(() => {
    if (!text.trim()) return null
    try { return { ...parseResumeTextWithEvidence(text), error: '' } }
    catch (reason) { return { profile: null, choiceEvidence: [] as ProfileOptionEvidence[], error: reason instanceof Error ? reason.message : '文本结构无效。' } }
  }, [text])
  const read = async (file?: File) => {
    if (!file) return
    setBusy(true); setError('')
    try { setText(await extractResumeText(file)); setName(file.name.replace(/\.[^.]+$/, '').slice(0, 100) || '导入的简历') }
    catch (reason) { setError(reason instanceof Error ? reason.message : '无法解析此文件。') }
    finally { setBusy(false); if (input.current) input.current.value = '' }
  }
  const counts = parsed?.profile ? [
    ['基本信息', [parsed.profile.basic.fullName, parsed.profile.basic.phone, parsed.profile.basic.email, parsed.profile.basic.targetPosition, parsed.profile.basic.currentLocation.city].filter(Boolean).length],
    ['教育', parsed.profile.education.length],
    ['工作', parsed.profile.work.length],
    ['实习', parsed.profile.internships.length],
    ['项目', parsed.profile.projects.length],
    ['论文', parsed.profile.papers.length],
    ['专利', parsed.profile.patents.length],
    ['证书', parsed.profile.certificates.length],
    ['语言', parsed.profile.languages.length],
    ['作品', parsed.profile.portfolio.length],
    ['荣誉', parsed.profile.awards.length],
  ] as const : []
  const totalRecords = counts.slice(1).reduce((count, [, value]) => count + value, 0)
  const mappedChoices = parsed?.choiceEvidence.filter(item => item.tier && item.tier !== 'exact').length ?? 0
  const pendingChoices = parsed?.choiceEvidence.filter(item => !item.tier).length ?? 0
  return <Dialog title="从文件或文本导入" onClose={onClose} wide>
    <div className="import-file"><button className="button secondary" disabled={busy} onClick={() => input.current?.click()}>{busy ? <LoaderCircle size={16} className="spin" /> : <FileUp size={16} />}{busy ? '正在本地提取' : '选择 PDF / DOCX / TXT'}</button><span className="muted">最大 5 MB · 原文件不上传</span><input ref={input} type="file" accept=".pdf,.docx,.txt" aria-label="选择本地简历文件" className="sr-only" onChange={event => void read(event.target.files?.[0])} /></div>
    <div className="field"><label htmlFor="import-name">简历名称</label><input id="import-name" maxLength={100} value={name} onChange={event => setName(event.target.value)} /></div>
    <div className="import-review">
      <div className="field"><label htmlFor="import-text">导入文本预览</label><textarea id="import-text" rows={13} maxLength={120000} value={text} placeholder="选择文件，或在此粘贴并检查简历文本" onChange={event => setText(event.target.value)} /></div>
      <section className="import-summary" aria-live="polite">
        <div className="import-summary-head"><div><span className="eyebrow">解析预览</span><h3>{parsed?.profile ? `识别到 ${totalRecords} 条结构化记录` : '等待简历文本'}</h3></div>{parsed?.profile && <CheckCircle2 size={22} />}</div>
        {counts.length ? <div className="import-counts">{counts.map(([label, value]) => <div key={label}><span>{label}</span><strong>{value}</strong></div>)}</div> : <p className="muted">选择文件或粘贴文本后，这里只显示识别数量，不展示敏感字段值。</p>}
        {parsed?.profile && <p className="import-note">生成草稿后仍需按字段核对。缺失信息保持为空，不按简历常识补全。</p>}
        {parsed?.profile && (mappedChoices > 0 || pendingChoices > 0) && <p className="import-note" data-testid="import-choice-evidence">已按标准选项匹配 {mappedChoices} 项{pendingChoices ? `，${pendingChoices} 项未找到唯一选项并保留原值` : ''}；请核对后再确认保存。</p>}
        {parsed?.error && <p className="error-text" role="alert">{parsed.error}</p>}
      </section>
    </div>
    {error && <p role="alert" className="error-text">{error}</p>}
    <div className="dialog-actions"><button className="button secondary" onClick={onClose}>取消导入</button><button className="button primary" disabled={busy || !parsed?.profile || !name.trim()} onClick={() => {
      if (!parsed?.profile) return
      onImport(parsed.profile, name.trim()); onClose()
    }}>核对结果并生成草稿</button></div>
  </Dialog>
}
