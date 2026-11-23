/** 文件作用：网页端模块，负责资料工作台、任务记录、候选审核和插件连接。 */
import { useState } from 'react'
import { clipboardEntries, groupLabels } from '@recruitment/profile'
import type { Resume } from '@recruitment/contracts'
import { Copy, Search, Eye, EyeOff } from 'lucide-react'
import { Dialog, IconButton } from './ui'
import { SelectField } from './SelectField'

export function Clipboard({ resume, onClose, notify }: { resume: Resume; onClose: () => void; notify: (message: string, error?: boolean) => void }) {
  const [search, setSearch] = useState('')
  const [group, setGroup] = useState('all')
  const [sensitive, setSensitive] = useState(false)
  const entries = clipboardEntries(resume.profile, sensitive).filter(entry => `${entry.label} ${entry.value}`.toLowerCase().includes(search.toLowerCase()) && (group === 'all' || entry.path.startsWith(group)))
  const copy = async (text: string) => {
    try {
      if (!navigator.clipboard?.writeText) throw new Error()
      await navigator.clipboard.writeText(text); notify('已复制到剪贴板。')
    } catch { notify('复制失败。请允许浏览器剪贴板权限，或手动选中资料复制。', true) }
  }
  return <Dialog title={`复制资料 · ${resume.name}`} onClose={onClose} wide>
    <div className="clipboard-toolbar"><div className="search-input"><Search size={16} /><input aria-label="搜索复制资料" placeholder="搜索字段或内容" value={search} onChange={event => setSearch(event.target.value)} /></div><SelectField ariaLabel="复制资料分组" value={group} options={[{ value: 'all', label: '全部分组' }, ...Object.entries(groupLabels).map(([value, label]) => ({ value, label }))]} allowEmpty={false} variant="compact" onChange={setGroup} /><IconButton icon={sensitive ? EyeOff : Eye} label={sensitive ? '隐藏敏感资料' : '显示敏感资料'} aria-pressed={sensitive} onClick={() => setSensitive(!sensitive)} /></div>
    <div className="clipboard-list">{entries.length ? entries.map(entry => <div className="clipboard-row" key={`${entry.path}-${entry.recordIndex}`}><div><span className="muted">{entry.label}{entry.sensitive ? ' · 敏感' : ''}</span><p>{entry.value}</p></div><IconButton icon={Copy} label={`复制${entry.label}`} onClick={() => void copy(entry.value)} /></div>) : <p className="empty-inline">没有匹配的已确认资料。</p>}</div>
    <div className="dialog-actions"><span className="muted">{entries.length} 项已确认资料{sensitive ? ' · 包含敏感字段' : ''}</span><button className="button primary" disabled={!entries.length} onClick={() => void copy(entries.map(item => `${item.label}：${item.value}`).join('\n'))}><Copy size={16} />{group === 'all' ? '复制筛选结果' : '复制当前分组'}</button></div>
  </Dialog>
}
