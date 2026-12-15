/** 文件作用：服务端模块，负责请求校验、任务编排和受限业务结果。 */
import { mkdir, open, readFile, rename, unlink } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { diagnosticLogSchema, pageModelSchema, pageSnapshotSchema, resumeSchema, sessionSchema } from '@recruitment/contracts'
import { mergeAchievementsIntoDescription } from '@recruitment/profile'
import { ApiError } from './security.js'
import { pruneOptions, CATALOG_VERSION } from './knowledge.js'

const savedSessionSchema = z.object({
  workspaceId: z.string(), tokenHash: z.string().regex(/^[a-f0-9]{64}$/), extensionVersion: z.string(), session: sessionSchema,
  snapshot: pageSnapshotSchema.optional(), pageModel: pageModelSchema.optional(),
  actions: z.array(z.object({ actionId: z.string(), fieldId: z.string(), type: z.string().optional() })).default([]), manualFieldIds: z.array(z.string()).default([]),
})
const savedWorkspaceSchema = z.object({ workspaceId: z.string(), tokenHash: z.string().regex(/^[a-f0-9]{64}$/), createdAt: z.string(), resumes: z.array(resumeSchema), activeResumeId: z.string().nullable(), diagnostics: z.array(diagnosticLogSchema).default([]) })
const optionCacheSchema = z.object({ hostname: z.string(), signature: z.string(), catalogVersion: z.string(), options: z.array(z.object({ label: z.string(), value: z.string(), path: z.array(z.string()).optional() })), expiresAt: z.number() })
const databaseSchema = z.object({ version: z.literal(1), catalogVersion: z.string().default(CATALOG_VERSION), optionCache: z.array(optionCacheSchema).default([]), workspaces: z.array(savedWorkspaceSchema), sessions: z.array(savedSessionSchema) })
export type Database = z.infer<typeof databaseSchema>
export type SavedSession = z.infer<typeof savedSessionSchema>
export type SavedWorkspace = z.infer<typeof savedWorkspaceSchema>
const queues = new Map<string, Promise<unknown>>()

/** Remove the retired passive-learning state from old local databases before validation. */
function migrateLegacyDatabase(input: unknown): unknown {
  if (!input || typeof input !== 'object') return input
  const db = input as { workspaces?: Array<Record<string, unknown>>; sessions?: Array<Record<string, unknown>> }
  for (const workspace of db.workspaces || []) delete workspace.candidates
  for (const workspace of db.workspaces || []) {
    for (const resume of (workspace.resumes as Array<{ profile?: unknown }>) || []) {
      if (resume?.profile && typeof resume.profile === 'object') mergeAchievementsIntoDescription(resume.profile as Parameters<typeof mergeAchievementsIntoDescription>[0])
    }
  }
  for (const saved of db.sessions || []) {
    const session = saved.session as Record<string, unknown> | undefined
    if (!session) continue
    if (!session.extensionVersion && typeof saved.extensionVersion === 'string') session.extensionVersion = saved.extensionVersion
    if (session.status === 'learning' || session.status === 'learning_failed') { session.status = 'closed'; delete session.error }
    for (const event of Array.isArray(session.events) ? session.events as Array<Record<string, unknown>> : []) {
      if (event.status === 'learning' || event.status === 'learning_failed') event.status = 'closed'
    }
    delete saved.learningDigest; delete saved.learningCandidateIds; delete saved.candidateTargets
  }
  const diagnostics = db.workspaces?.flatMap(workspace => Array.isArray(workspace.diagnostics) ? workspace.diagnostics as Array<Record<string, unknown>> : []) || []
  for (const diagnostic of diagnostics) if (diagnostic.phase === 'learning') diagnostic.phase = 'readback'
  return db
}

async function diskLock(file: string): Promise<() => Promise<void>> {
  const lock = `${file}.lock`
  const deadline = Date.now() + 15_000
  while (true) {
    try {
      const handle = await open(lock, 'wx', 0o600)
      await handle.writeFile(JSON.stringify({ pid: process.pid }))
      await handle.close()
      return async () => { await unlink(lock).catch(() => {}) }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
      try {
        const { pid } = JSON.parse(await readFile(lock, 'utf8')) as { pid: number }
        if (Number.isInteger(pid) && pid > 0) {
          try { process.kill(pid, 0) } catch (e) {
            if ((e as NodeJS.ErrnoException).code === 'ESRCH') await unlink(lock).catch(() => {})
          }
        }
      } catch { /* A live writer may not have finished its lock file yet. */ }
      if (Date.now() >= deadline) throw new ApiError(503, 'storage_busy')
      await new Promise(resolveWait => setTimeout(resolveWait, 20))
    }
  }
}

export class JsonStore {
  readonly file: string

  constructor(file: string) { this.file = resolve(file) }


  async transaction<T>(operation: (db: Database) => T | Promise<T>): Promise<T> {
    const previous = queues.get(this.file) ?? Promise.resolve()
    const next = previous.catch(() => {}).then(async () => {
      await mkdir(dirname(this.file), { recursive: true, mode: 0o700 })
      const release = await diskLock(this.file)
      const temp = `${this.file}.${randomUUID()}.tmp`
      try {
        let db: Database
        try { db = databaseSchema.parse(migrateLegacyDatabase(JSON.parse(await readFile(this.file, 'utf8')))) }
        catch (error) {
          if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw new ApiError(503, 'storage_invalid')
          db = { version: 1, catalogVersion: CATALOG_VERSION, optionCache: [], workspaces: [], sessions: [] }
        }
        const result = await operation(db)
        const handle = await open(temp, 'wx', 0o600)
        try { await handle.writeFile(JSON.stringify(databaseSchema.parse(db))); await handle.sync() }
        finally { await handle.close() }
        await rename(temp, this.file)
        const directory = await open(dirname(this.file), 'r')
        try { await directory.sync() } finally { await directory.close() }
        return result
      } finally { await unlink(temp).catch(() => {}); await release() }
    })
    queues.set(this.file, next)
    try { return await next } finally { if (queues.get(this.file) === next) queues.delete(this.file) }
  }
}


export function prune(db: Database, now: number): void {
  db.optionCache = pruneOptions(db.optionCache, now)
  db.catalogVersion = CATALOG_VERSION
  db.sessions = db.sessions.filter(saved => now - Date.parse(saved.session.updatedAt) < 30 * 86_400_000)
  for (const saved of db.sessions) {
    if (Date.parse(saved.session.expiresAt) <= now || saved.session.status === 'closed') {
      delete saved.snapshot; delete saved.pageModel; saved.actions = []
    }
  }
}
