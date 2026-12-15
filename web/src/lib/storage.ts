/** 文件作用：网页端模块，负责资料工作台、任务记录和插件连接。 */
import { z } from 'zod'
import { repeatableKeys, resumeSchema, type Resume } from '@recruitment/contracts'
import { mergeAchievementsIntoDescription } from '@recruitment/profile'

export const credentialsSchema = z.object({ workspaceId: z.string().min(1), token: z.string().min(1) })
export type Credentials = z.infer<typeof credentialsSchema>
export const cacheSchema = z.object({ resumes: z.array(resumeSchema), activeResumeId: z.string().nullable(), cachedAt: z.string() })
export const draftSchema = z.object({ resume: resumeSchema, baseRevision: z.number().nullable(), savedAt: z.string() })
export type Draft = z.infer<typeof draftSchema>
const prefix = 'recruitment.web.v1'


export function readStored<T>(key: string, schema: z.ZodType<T>): T | null {
  try {
    const value = localStorage.getItem(key)
    return value ? schema.parse(JSON.parse(value)) : null
  } catch { return null }
}
export const authKey = `${prefix}.anonymous`
export const cacheKey = (scope: string) => `${prefix}.${scope}.confirmed`
export const draftsKey = (scope: string) => `${prefix}.${scope}.drafts`
export const selectionKey = (scope: string) => `${prefix}.${scope}.selection`
export const outboxKey = (scope: string) => `${prefix}.${scope}.outbox`
export const readCredentials = () => readStored(authKey, credentialsSchema)


export function writeStored(key: string, value: unknown): void {
  try { localStorage.setItem(key, JSON.stringify(value)) }
  catch { throw new Error('本地存储不可用或已满。请导出资料后释放空间，当前更改尚未备份。') }
}
export function readDrafts(scope: string): Draft[] { return readStored(draftsKey(scope), z.array(draftSchema)) || [] }
export function storeDraft(scope: string, draft: Draft): void {
  writeStored(draftsKey(scope), [...readDrafts(scope).filter(item => item.resume.id !== draft.resume.id), draft])
}
export function removeDraft(scope: string, id: string): void {
  writeStored(draftsKey(scope), readDrafts(scope).filter(item => item.resume.id !== id))
}


export function cloneAsNew(resume: Resume, name = `${resume.name}（副本）`): Resume {
  const profile = structuredClone(resume.profile)
  for (const group of repeatableKeys) for (const record of profile[group]) record.id = crypto.randomUUID()
  return { id: crypto.randomUUID(), name: name.slice(0, 100), profile, revision: 1, updatedAt: new Date().toISOString() }
}

const backupSchema = z.object({ schemaVersion: z.literal(1), exportedAt: z.string(), resumes: z.array(resumeSchema).max(100), activeResumeId: z.string().nullable() }).strict()
export type Backup = z.infer<typeof backupSchema>


export function createBackup(resumes: Resume[], activeResumeId: string | null): Backup {
  return backupSchema.parse({ schemaVersion: 1, exportedAt: new Date().toISOString(), resumes, activeResumeId })
}


export function parseBackup(text: string): Backup {
  if (text.length > 5_000_000) throw new Error('备份超过 5 MB，无法导入。')
  let raw: unknown
  try { raw = JSON.parse(text) } catch { throw new Error('不是有效的 JSON 文件，请检查文件内容。') }
  function guard(value: unknown): void {
    if (!value || typeof value !== 'object') return
    for (const [key, child] of Object.entries(value)) {
      if (/token|apikey|api_key|raw.*text|password|__proto__|constructor/i.test(key)) throw new Error('备份包含凭证、原始文本或不安全字段，已拒绝导入。')
      guard(child)
    }
  }
  guard(raw)
  const parsed = backupSchema.safeParse(raw)
  if (!parsed.success) throw new Error('备份结构或 schemaVersion 不兼容，仅支持版本 1 的资料备份。')
  const ids = new Set<string>()
  for (const resume of parsed.data.resumes) {
    if (!resume.id || !resume.name.trim() || ids.has(resume.id)) throw new Error('备份中存在空名称或重复的简历 ID。')
    ids.add(resume.id)
    const records = new Set<string>()
    for (const group of repeatableKeys) for (const record of resume.profile[group]) {
      if (!record.id || records.has(record.id)) throw new Error('备份中存在无效或重复的经历记录 ID。')
      records.add(record.id)
    }
  }
  if (parsed.data.activeResumeId && !ids.has(parsed.data.activeResumeId)) throw new Error('备份的当前简历不存在。')
  for (const resume of parsed.data.resumes) mergeAchievementsIntoDescription(resume.profile)
  return parsed.data
}
