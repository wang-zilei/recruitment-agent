/** 文件作用：网页端长期简历表单，一次连续渲染全部资料分组。 */
import { useState } from 'react'
import { Plus, Trash2, UserRound, GraduationCap, BriefcaseBusiness, FolderKanban, BookOpen, Languages, Link, Award, FileText } from 'lucide-react'
import { repeatableKeys, type Profile, type RepeatableKey } from '@recruitment/contracts'
import { emptyRecord, fieldCatalog, getProfileValue, groupLabels } from '@recruitment/profile'
import { ProfileField } from './Fields'
import { IconButton, Dialog } from './ui'

export type ProfileGroup = 'basic' | RepeatableKey | 'selfEvaluation'
const icons = { basic: UserRound, education: GraduationCap, work: BriefcaseBusiness, internships: BriefcaseBusiness, projects: FolderKanban, papers: BookOpen, languages: Languages, portfolio: Link, awards: Award, selfEvaluation: FileText }
export const profileGroups: ProfileGroup[] = ['basic', ...repeatableKeys, 'selfEvaluation']


export function ProfileEditor({ profile, onChange }: { profile: Profile; onChange: (profile: Profile) => void }) {
  const [activeGroup, setActiveGroup] = useState<ProfileGroup>('basic')
  const [deleting, setDeleting] = useState<string | null>(null)
  const setField = (path: string, value: unknown, recordIndex = 0) => {
    const next = structuredClone(profile)
    if (path === 'selfEvaluation') next.selfEvaluation = String(value)
    else if (path.startsWith('basic.')) (next.basic as unknown as Record<string, unknown>)[path.slice(6)] = value
    else {
      const [recordGroup, field] = path.split('[].')
      ;(next[recordGroup as RepeatableKey][recordIndex] as unknown as Record<string, unknown>)[field] = value
    }
    onChange(next)
  }
  const addRecord = (group: RepeatableKey) => {
    const next = structuredClone(profile)
    ;(next[group] as Profile[RepeatableKey][number][]).push(emptyRecord(group))
    onChange(next)
  }
  const navigate = (group: ProfileGroup) => {
    setActiveGroup(group)
    document.getElementById(`profile-section-${group}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }
  const deletingGroup = profileGroups.find((group): group is RepeatableKey => group !== 'basic' && group !== 'selfEvaluation' && profile[group].some(item => item.id === deleting))

  return <div className="editor-layout">
    <aside className="section-nav" aria-label="资料分组滚动索引">{profileGroups.map(item => {
      const SectionIcon = icons[item]
      return <button type="button" key={item} className={item === activeGroup ? 'active' : ''} onClick={() => navigate(item)} aria-label={`滚动到${groupLabels[item]}`}><SectionIcon size={16} /><span>{groupLabels[item]}</span>{item !== 'basic' && item !== 'selfEvaluation' && <span className="mono count">{profile[item].length}</span>}</button>
    })}</aside>
    <div className="profile-sections">
      {profileGroups.map(group => {
        const repeats = group !== 'basic' && group !== 'selfEvaluation'
        const records = repeats ? profile[group] : []
        const fields = fieldCatalog.filter(field => (group === 'selfEvaluation' ? field.path === group : field.path.startsWith(group === 'basic' ? 'basic.' : `${group}[].`)) && (!field.legacy || profile.education.some(row => !!(row as unknown as Record<string, unknown>)[field.path.split('.').at(-1)!])))
        const Icon = icons[group]
        return <section className="profile-section" id={`profile-section-${group}`} aria-labelledby={`group-heading-${group}`} data-testid={`profile-${group}`} key={group}>
          <div className="section-heading"><h2 id={`group-heading-${group}`}><Icon size={19} />{groupLabels[group]}</h2>{repeats && <button type="button" className="button secondary" disabled={records.length >= 30} onClick={() => addRecord(group)}><Plus size={16} />添加记录</button>}</div>
          {repeats ? records.length ? records.map((record, index) => <article key={record.id} className="record" data-testid={`record-${group}-${index}`}>
            <div className="record-heading"><div className="record-index mono">{String(index + 1).padStart(2, '0')}</div><h3>{String((record as unknown as Record<string, unknown>).school || (record as unknown as Record<string, unknown>).organization || (record as unknown as Record<string, unknown>).name || (record as unknown as Record<string, unknown>).title || `记录 ${index + 1}`)}</h3><IconButton icon={Trash2} label={`删除${groupLabels[group]}记录 ${index + 1}`} onClick={() => setDeleting(record.id)} /></div>
            <div className="field-grid">{fields.map(field => <ProfileField key={field.path} field={field} value={getProfileValue(profile, field.path, index)} onChange={value => setField(field.path, value, index)} />)}</div>
          </article>) : <div className="section-empty"><Icon size={26} /><p>尚无{groupLabels[group]}</p><button type="button" className="button secondary" onClick={() => addRecord(group)}><Plus size={16} />添加第一条记录</button></div>
            : <div className="field-grid">{fields.map(field => <ProfileField key={field.path} field={field} value={getProfileValue(profile, field.path)} onChange={value => setField(field.path, value)} />)}</div>}
        </section>
      })}
    </div>
    {deleting && deletingGroup && <Dialog title="删除这条记录？" onClose={() => setDeleting(null)}><p>此操作只修改本地草稿。取消整份草稿可恢复已确认记录。</p><div className="dialog-actions"><button className="button secondary" onClick={() => setDeleting(null)}>保留记录</button><button className="button danger" onClick={() => {
      const next = structuredClone(profile)
      const mutable = next as unknown as Record<RepeatableKey, { id: string }[]>
      mutable[deletingGroup] = mutable[deletingGroup].filter(item => item.id !== deleting)
      onChange(next); setDeleting(null)
    }}>删除记录</button></div></Dialog>}
  </div>
}
