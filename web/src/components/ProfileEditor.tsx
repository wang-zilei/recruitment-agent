/** 文件作用：网页端长期简历表单，按 OpenJobAutofill 三栏工作台一次渲染全部资料分组。 */
import { useEffect, useState, type ReactNode } from 'react'
import { Plus, Trash2, UserRound, GraduationCap, BriefcaseBusiness, FolderKanban, BookOpen, Lightbulb, BadgeCheck, Languages, Link, Award, FileText, ShieldCheck, UsersRound, ClipboardCheck } from 'lucide-react'
import { absenceKeys, repeatableKeys, type AbsenceKey, type Profile, type RepeatableKey } from '@recruitment/contracts'
import { absenceLabels, emptyRecord, fieldCatalog, formatValue, getProfileValue, groupLabels, hasPotentialRecords, type CatalogField } from '@recruitment/profile'
import { ProfileField } from './Fields'
import { IconButton, Dialog } from './ui'

export type ProfileGroup = 'basic' | 'declarations' | RepeatableKey | 'selfEvaluation'
const icons = {
  basic: UserRound, education: GraduationCap, work: BriefcaseBusiness, internships: BriefcaseBusiness, projects: FolderKanban,
  campusActivities: UsersRound, papers: BookOpen, patents: Lightbulb, certificates: BadgeCheck, languages: Languages, portfolio: Link, awards: Award, selfEvaluation: FileText,
  declarations: ClipboardCheck,
}
export const profileGroups: ProfileGroup[] = ['basic', 'declarations', ...repeatableKeys, 'selfEvaluation']
const declarationKeys: AbsenceKey[] = [...absenceKeys]
const absenceParent: Partial<Record<AbsenceKey, AbsenceKey>> = {
  scholarships: 'awards',
  provincialCompetitions: 'awards',
  coreJournalPapers: 'papers',
}
const fieldOrder: Record<ProfileGroup, string[]> = {
  basic: [
    'basic.fullName', 'basic.gender', 'basic.birthDate', 'basic.maritalStatus', 'basic.height', 'basic.weight', 'basic.healthStatus',
    'basic.ethnicity', 'basic.nationality',
    'basic.phone', 'basic.email', 'basic.idType', 'basic.idNumber', 'basic.politicalStatus',
    'basic.nativePlace', 'basic.currentLocation', 'basic.currentAddress', 'basic.targetPosition',
    'basic.wechat', 'basic.skills', 'basic.hobbies',
    'basic.emergencyContact', 'basic.emergencyPhone', 'basic.emergencyRelationship',
  ],
  declarations: [],
  education: [
    'education[].start', 'education[].end', 'education[].school', 'education[].major',
    'education[].studyLength', 'education[].schoolLocation', 'education[].academicDegree',
    'education[].level', 'education[].studyMode', 'education[].schoolType', 'education[].college',
    'education[].courses', 'education[].researchDirection', 'education[].gpa',
    'education[].classRanking', 'education[].majorRanking', 'education[].majorCategory',
    'education[].tutorName', 'education[].isHighestDegree', 'education[].degree', 'education[].ranking',
  ],
  work: [
    'work[].start', 'work[].end', 'work[].organization', 'work[].department', 'work[].industry',
    'work[].location', 'work[].role', 'work[].description', 'work[].achievements',
  ],
  internships: [
    'internships[].start', 'internships[].end', 'internships[].organization',
    'internships[].department', 'internships[].industry', 'internships[].location',
    'internships[].role', 'internships[].description',
  ],
  projects: [
    'projects[].start', 'projects[].end', 'projects[].role', 'projects[].name',
    'projects[].description', 'projects[].responsibilities', 'projects[].achievements', 'projects[].url',
  ],
  campusActivities: ['campusActivities[].start', 'campusActivities[].end', 'campusActivities[].name', 'campusActivities[].organization', 'campusActivities[].role', 'campusActivities[].description', 'campusActivities[].achievements'],
  papers: ['papers[].publishedAt', 'papers[].venue', 'papers[].isCoreJournal', 'papers[].title', 'papers[].details', 'papers[].authorOrder'],
  patents: ['patents[].type', 'patents[].name', 'patents[].registrationNumber', 'patents[].registrationDate', 'patents[].inventorOrder', 'patents[].summary'],
  certificates: ['certificates[].type', 'certificates[].name', 'certificates[].number', 'certificates[].issuer', 'certificates[].issuedAt', 'certificates[].validUntil', 'certificates[].description'],
  languages: ['languages[].name', 'languages[].certificate', 'languages[].certificateDate', 'languages[].score', 'languages[].proficiency', 'languages[].listeningSpeaking', 'languages[].readingWriting'],
  portfolio: ['portfolio[].name', 'portfolio[].url', 'portfolio[].fileName', 'portfolio[].fileType', 'portfolio[].fileSize'],
  awards: ['awards[].type', 'awards[].level', 'awards[].name', 'awards[].date', 'awards[].description'],
  selfEvaluation: ['selfEvaluation'],
}
const sectionTips: Record<ProfileGroup, string[]> = {
  basic: ['先核对姓名、联系方式和证件信息。', '缺失值保持为空，不按常见信息补全。'],
  declarations: ['只勾选已经确认没有的经历或资料。', '未勾选表示尚未确认，系统不会自动回答“否”。'],
  education: ['学校、学院、学历、专业和起止时间分别核对。', '学历或学位为空时，毕业时间等派生字段无法自动填写。'],
  work: ['公司、岗位、起止时间和职责分别填写。', '没有内容的字段可以留空。'],
  internships: ['实习经历与正式工作分开维护。', '每条经历只保留自己的起止时间和职责。'],
  projects: ['项目名称、个人角色和职责分开填写。', '项目链接可以填写公开展示地址。'],
  campusActivities: ['活动名称、组织、角色和起止时间分别维护。', '校内活动与项目经历分开保存。'],
  papers: ['论文名称、作者顺序、期刊级别和发表信息分别核对。', '公开链接可以放在论文详情中。'],
  patents: ['成果类型、登记号、登记日期和发明人排名分别核对。', '核心简介只写确认过的技术方案、创新点和应用场景。'],
  certificates: ['证书名称、编号、发证机构和获得日期分别维护。', '长期有效的证书可以保持有效期为空。'],
  languages: ['语种、熟练程度、证书和成绩分别维护。', '综合、听说和读写能力分别确认，不互相补齐。'],
  portfolio: ['作品链接可以自动填写，文件只保留元数据。', '招聘网站文件上传仍由你本人选择。'],
  awards: ['竞赛、奖学金和荣誉称号使用同一模块，通过奖项类型区分。', '奖项名称、级别和获得时间分别维护。'],
  selfEvaluation: ['使用完整句子描述方向、能力和代表经历。', '内容会用于表单答案生成，需要你主动确认。'],
}

function sectionFields(profile: Profile, group: ProfileGroup): CatalogField[] {
  if (group === 'declarations') return []
  return fieldCatalog.filter(field => {
    const inGroup = group === 'selfEvaluation'
      ? field.path === group
      : field.path.startsWith(group === 'basic' ? 'basic.' : `${group}[].`)
    return inGroup && (!field.legacy || profile.education.some(row => !!(row as unknown as Record<string, unknown>)[field.path.split('.').at(-1)!]))
  }).sort((a, b) => {
    const order = fieldOrder[group]
    const aIndex = order.indexOf(a.path)
    const bIndex = order.indexOf(b.path)
    return (aIndex < 0 ? Number.MAX_SAFE_INTEGER : aIndex) - (bIndex < 0 ? Number.MAX_SAFE_INTEGER : bIndex)
  })
}

function completion(profile: Profile, group: ProfileGroup) {
  if (group === 'declarations') return { filled: profile.confirmedAbsences.filter(key => declarationKeys.includes(key)).length, total: declarationKeys.length }
  const fields = sectionFields(profile, group)
  if (!fields.length) return { filled: 0, total: 0 }
  if (group === 'basic' || group === 'selfEvaluation') {
    return { filled: fields.filter(field => formatValue(getProfileValue(profile, field.path)).trim()).length, total: fields.length }
  }
  const records = profile[group]
  const filled = records.reduce((count, _record, index) => count + fields.filter(field => formatValue(getProfileValue(profile, field.path, index)).trim()).length, 0)
  return { filled, total: fields.length * Math.max(records.length, 1) }
}


export function ProfileEditor({ profile, onChange, header, footer }: { profile: Profile; onChange: (profile: Profile) => void; header?: ReactNode; footer?: ReactNode }) {
  const [activeGroup, setActiveGroup] = useState<ProfileGroup>('basic')
  const [deleting, setDeleting] = useState<string | null>(null)
  const setField = (path: string, value: unknown, recordIndex = 0) => {
    const next = structuredClone(profile)
    if (path === 'selfEvaluation') next.selfEvaluation = String(value)
    else if (path.startsWith('basic.')) (next.basic as unknown as Record<string, unknown>)[path.slice(6)] = value
    else {
      const [recordGroup, field] = path.split('[].')
      const record = next[recordGroup as RepeatableKey][recordIndex] as unknown as Record<string, unknown>
      record[field] = value
      if (path === 'languages[].name') {
        record.certificate = ''
        record.score = ''
      }
      if (path === 'awards[].type') {
        const absence = value === '奖学金' ? 'scholarships' : value === '竞赛奖项' ? 'provincialCompetitions' : null
        if (absence) next.confirmedAbsences = next.confirmedAbsences.filter(key => key !== absence)
      }
      if (path === 'papers[].isCoreJournal' && value === '是') next.confirmedAbsences = next.confirmedAbsences.filter(key => key !== 'coreJournalPapers')
    }
    onChange(next)
  }
  const addRecord = (group: RepeatableKey) => {
    const next = structuredClone(profile)
    ;(next[group] as Profile[RepeatableKey][number][]).push(emptyRecord(group))
    const inheritedAbsences = group === 'awards'
      ? new Set<AbsenceKey>(['awards', 'scholarships', 'provincialCompetitions'])
      : group === 'papers'
        ? new Set<AbsenceKey>(['papers', 'coreJournalPapers'])
        : new Set<AbsenceKey>([group])
    next.confirmedAbsences = next.confirmedAbsences.filter(key => !inheritedAbsences.has(key))
    onChange(next)
  }
  const toggleAbsence = (key: AbsenceKey, checked: boolean) => {
    const next = structuredClone(profile)
    const values = new Set(next.confirmedAbsences)
    if (checked) values.add(key)
    else values.delete(key)
    next.confirmedAbsences = [...values]
    onChange(next)
  }
  const navigate = (group: ProfileGroup) => {
    setActiveGroup(group)
    document.getElementById(`profile-section-${group}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }
  const deletingGroup = profileGroups.find((group): group is RepeatableKey => group !== 'basic' && group !== 'declarations' && group !== 'selfEvaluation' && profile[group].some(item => item.id === deleting))

  useEffect(() => {
    const sections = profileGroups.map(group => document.getElementById(`profile-section-${group}`)).filter((section): section is HTMLElement => !!section)
    if (!sections.length) return
    const observer = new IntersectionObserver(entries => {
      const visible = entries.filter(entry => entry.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)
      const group = visible[0]?.target.getAttribute('data-profile-group') as ProfileGroup | null
      if (group) setActiveGroup(group)
    }, { rootMargin: '-18% 0px -68% 0px', threshold: 0 })
    for (const section of sections) observer.observe(section)
    return () => observer.disconnect()
  }, [])

  return <div className="resume-workbench">
    <aside className="resume-nav card" aria-label="资料分组滚动索引">{profileGroups.map(item => {
      const SectionIcon = icons[item]
      const state = completion(profile, item)
      const ratio = state.total ? state.filled / state.total : 0
      const label = item === 'declarations' ? '经历声明' : groupLabels[item]
      return <button type="button" key={item} className={item === activeGroup ? 'active' : ''} onClick={() => navigate(item)} aria-label={`滚动到${label}`}><SectionIcon size={16} /><span className="nav-title">{label}</span><span className={`completion-badge ${ratio >= 0.8 ? 'is-good' : ratio >= 0.2 ? 'is-partial' : 'is-empty'}`}>{item === 'declarations' ? `已声明 ${state.filled}` : `${state.filled}/${state.total}`}</span></button>
    })}</aside>
    <section className="profile-card card">
      <div className="profile-card-head">{header}</div>
      <div className="profile-sections">
      {profileGroups.map(group => {
        const repeats = group !== 'basic' && group !== 'declarations' && group !== 'selfEvaluation'
        const records = repeats ? profile[group] : []
        const fields = sectionFields(profile, group)
        const Icon = icons[group]
        const label = group === 'declarations' ? '经历声明' : groupLabels[group]
        return <section className="profile-section" id={`profile-section-${group}`} data-profile-group={group} aria-labelledby={`group-heading-${group}`} data-testid={`profile-${group}`} key={group}>
          <div className="section-heading"><h2 id={`group-heading-${group}`}><Icon size={19} />{label}</h2>{repeats && <button type="button" className="button secondary" disabled={records.length >= 30} onClick={() => addRecord(group as RepeatableKey)}><Plus size={16} />添加记录</button>}</div>
          {group === 'declarations' ? <div className="absence-grid">{declarationKeys.map(key => {
            const hasRecords = hasPotentialRecords(profile, key)
            const inheritedFrom = absenceParent[key]
            const inherited = !!inheritedFrom && profile.confirmedAbsences.includes(inheritedFrom)
            const checked = profile.confirmedAbsences.includes(key) || inherited
            const disabled = hasRecords || inherited
            return <label className={`absence-option ${checked ? 'checked' : ''}`} key={key}>
              <input type="checkbox" data-testid={`absence-${key}`} checked={checked} disabled={disabled} onChange={event => toggleAbsence(key, event.target.checked)} />
              <span><strong>{absenceLabels[key]}</strong><small>{hasRecords ? '已有相关记录，不能声明没有' : inherited ? `已随“${absenceLabels[inheritedFrom!]}”声明为没有` : checked ? '已确认没有，可自动回答“否”' : '尚未确认'}</small></span>
            </label>
          })}</div> : repeats ? records.length ? records.map((record, index) => <article key={record.id} className="record" data-testid={`record-${group}-${index}`}>
            <div className="record-heading"><div className="record-index mono">{String(index + 1).padStart(2, '0')}</div><h3>{String((record as unknown as Record<string, unknown>).school || (record as unknown as Record<string, unknown>).organization || (record as unknown as Record<string, unknown>).name || (record as unknown as Record<string, unknown>).title || `记录 ${index + 1}`)}</h3><IconButton icon={Trash2} label={`删除${groupLabels[group]}记录 ${index + 1}`} onClick={() => setDeleting(record.id)} /></div>
            <div className="field-grid">{fields.map(field => <ProfileField key={field.path} field={field} value={getProfileValue(profile, field.path, index)} record={record as unknown as Record<string, unknown>} onChange={value => setField(field.path, value, index)} />)}</div>
          </article>) : <div className="section-empty"><Icon size={26} /><p>尚无{groupLabels[group]}</p><button type="button" className="button secondary" onClick={() => addRecord(group as RepeatableKey)}><Plus size={16} />添加第一条记录</button></div>
            : <div className="field-grid">{fields.map(field => <ProfileField key={field.path} field={field} value={getProfileValue(profile, field.path)} onChange={value => setField(field.path, value)} />)}</div>}
        </section>
      })}
      </div>
      {footer}
    </section>
    <aside className="resume-tips" aria-label="资料填写提示">
      <div className="privacy-card">
        <div className="privacy-title"><ShieldCheck size={17} />隐私边界</div>
        <p>只有已确认资料会同步给插件。</p>
        <p>草稿和历史答案不能替代缺失字段。</p>
        <p>插件不自动提交、上传或处理验证码。</p>
      </div>
      <article className="tip-card">
        <div className="tip-kicker">当前模块</div>
        <h3>{activeGroup === 'declarations' ? '经历声明' : groupLabels[activeGroup]}</h3>
        {sectionTips[activeGroup].map(tip => <p key={tip}>{tip}</p>)}
      </article>
      <article className="tip-card">
        <div className="tip-kicker">填写规则</div>
        <p>一个值只维护一次，由字段映射适配不同招聘网站。</p>
        <p>没有明确依据时留空，不编造经历、技能或工作授权。</p>
        <p>经历类模块可以添加多条，记录之间不会共享内容。</p>
      </article>
    </aside>
    {deleting && deletingGroup && <Dialog title="删除这条记录？" onClose={() => setDeleting(null)}><p>此操作只修改本地草稿。取消整份草稿可恢复已确认记录。</p><div className="dialog-actions"><button className="button secondary" onClick={() => setDeleting(null)}>保留记录</button><button className="button danger" onClick={() => {
      const next = structuredClone(profile)
      const mutable = next as unknown as Record<RepeatableKey, { id: string }[]>
      mutable[deletingGroup] = mutable[deletingGroup].filter(item => item.id !== deleting)
      onChange(next); setDeleting(null)
    }}>删除记录</button></div></Dialog>}
  </div>
}
