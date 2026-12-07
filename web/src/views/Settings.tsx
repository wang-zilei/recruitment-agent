/** 文件作用：网页端模块，负责资料工作台、任务记录和插件连接。 */
import { useRef, useState } from 'react'
import { Download, Upload, RefreshCw, ShieldCheck, Database, FlaskConical } from 'lucide-react'
import type { Resume } from '@recruitment/contracts'
import type { WorkspaceController } from '../hooks/useWorkspace'
import { createBackup, parseBackup, cloneAsNew, type Backup, readStored, cacheKey, cacheSchema } from '../lib/storage'
import { Dialog, formatTime } from '../components/ui'
import { downloadJSON } from '../App'

export function SettingsView({ controller, notify, onImport }: { controller: WorkspaceController; notify: (message: string, error?: boolean) => void; onImport: (resumes: Resume[]) => void }) {
  const [backup, setBackup] = useState<Backup | null>(null)
  const [exporting, setExporting] = useState(false)
  const [fixtureLoading, setFixtureLoading] = useState(false)
  const [acknowledged, setAcknowledged] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const cached = readStored(cacheKey(controller.scope), cacheSchema)
  const read = async (file?: File) => {
    if (!file) return
    try {
      if (file.size > 5_000_000) throw new Error('备份文件超过 5 MB。')
      setBackup(parseBackup(await file.text())); setAcknowledged(false)
    } catch (reason) { notify(reason instanceof Error ? reason.message : '备份读取失败。', true) }
    finally { if (input.current) input.current.value = '' }
  }
  const loadFullProfileFixture = async () => {
    setFixtureLoading(true)
    try {
      const response = await fetch('/fixtures/full-profile.acceptance.backup.json', { cache: 'no-store' })
      if (!response.ok) throw new Error('全字段 Mock 资料读取失败。')
      setBackup(parseBackup(await response.text())); setAcknowledged(false)
    } catch (reason) { notify(reason instanceof Error ? reason.message : '全字段 Mock 资料读取失败。', true) }
    finally { setFixtureLoading(false) }
  }
  return <section data-testid="settings-view"><div className="page-heading"><div><h1>设置 / 备份</h1><p className="page-meta">工作区配置与数据管理</p></div><button className="button secondary" disabled={controller.loading} onClick={() => void controller.refresh()}><RefreshCw size={16} />刷新配置</button></div>
    <section className="settings-section"><h2>模型连接</h2><dl className="settings-rows"><div><dt>服务端模型状态</dt><dd><span className={`badge ${controller.online && controller.config?.modelConfigured ? 'green' : ''}`}>{!controller.online || !controller.config ? '未核实' : controller.config.modelConfigured ? '已配置' : '未配置 · 规则 / 模拟网关'}</span></dd></div><div><dt>凭证管理</dt><dd><ShieldCheck size={15} />仅服务端环境变量，网页不接收 API Key</dd></div></dl></section>
    <section className="settings-section"><h2>本机资料缓存</h2><dl className="settings-rows"><div><dt>已确认简历</dt><dd>{controller.workspace.resumes.length} 份</dd></div><div><dt>缓存更新时间</dt><dd className="mono">{cached ? formatTime(cached.cachedAt) : '尚无确认资料缓存'}</dd></div><div><dt>等待同步</dt><dd>{controller.queued.length} 份确认保存请求</dd></div><div><dt>匿名工作区</dt><dd>{controller.credentials ? '已通过服务端验证 · 凭证仅保存在本机' : '尚未通过服务端验证'}</dd></div></dl></section>
    <section className="settings-section"><h2><Database size={18} />资料备份</h2><div className="backup-actions"><button className="button secondary" data-testid="backup-export" disabled={!controller.workspace.resumes.length} onClick={() => setExporting(true)}><Download size={16} />导出 JSON 备份</button><button className="button secondary" data-testid="backup-import" onClick={() => input.current?.click()}><Upload size={16} />导入 JSON 备份</button><button className="button secondary" data-testid="load-full-profile-fixture" disabled={fixtureLoading} onClick={() => void loadFullProfileFixture()}><FlaskConical size={16} />{fixtureLoading ? '读取 Mock 资料' : '载入全字段 Mock'}</button><input ref={input} type="file" accept=".json,application/json" aria-label="选择 JSON 备份文件" className="sr-only" onChange={event => void read(event.target.files?.[0])} /></div><div className="backup-summary"><span className="badge mono">Schema v1</span><span className="muted">仅已确认资料 · 不含凭证、任务、原始简历文本和模型配置</span></div></section>
    {exporting && <Dialog title="导出已确认资料备份" onClose={() => setExporting(false)}><p>将导出 {controller.workspace.resumes.length} 份已确认简历。文件包含联系方式等个人资料，请妥善保管。本地未确认草稿不在备份中。</p><div className="dialog-actions"><button className="button secondary" onClick={() => setExporting(false)}>取消</button><button className="button primary" onClick={() => {
      downloadJSON(createBackup(controller.workspace.resumes, controller.workspace.activeResumeId), `简历小填填-资料备份-${new Date().toISOString().slice(0, 10)}.json`); setExporting(false); notify('已生成资料备份，不含凭证和原始文本。')
    }}><Download size={16} />确认导出备份</button></div></Dialog>}
    {backup && <Dialog title="确认导入备份" onClose={() => setBackup(null)}><p>已校验 Schema v1，将新增 {backup.resumes.length} 份独立本地草稿。不会覆盖现有简历或自动上传。</p><ul className="backup-resumes">{backup.resumes.map(resume => <li key={resume.id}>{resume.name}</li>)}</ul><label className="checkbox-line"><input type="checkbox" checked={acknowledged} onChange={event => setAcknowledged(event.target.checked)} /><span>我已核对备份来源，确认导入为待审核草稿</span></label><div className="dialog-actions"><button className="button secondary" onClick={() => setBackup(null)}>取消导入</button><button className="button primary" disabled={!acknowledged || !backup.resumes.length} onClick={() => { onImport(backup.resumes.map(resume => cloneAsNew(resume, `${resume.name}（导入）`))); setBackup(null) }}>确认导入为草稿</button></div></Dialog>}
  </section>
}
