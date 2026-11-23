/** 文件作用：网页端模块，负责资料工作台、任务记录和插件连接。 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { z } from 'zod'
import { workspaceSchema, resumeSchema, sessionSchema, type Resume, type Workspace } from '@recruitment/contracts'
import { ApiError, authenticate, request } from '../lib/api'
import { authKey, cacheKey, cacheSchema, draftSchema, outboxKey, readCredentials, readStored, removeDraft, writeStored, type Credentials, type Draft } from '../lib/storage'

const emptyWorkspace: Workspace = { resumes: [], activeResumeId: null, sessions: [], diagnostics: [] }
export const configSchema = z.object({ modelMode: z.enum(['mock', 'configured']), modelConfigured: z.boolean() })


export function useWorkspace() {
  const [credentials, setCredentials] = useState<Credentials | null>(readCredentials)
  const [workspace, setWorkspace] = useState<Workspace>(() => {
    const auth = readCredentials()
    const cached = auth ? readStored(cacheKey(auth.workspaceId), cacheSchema) : null
    return cached ? { ...emptyWorkspace, resumes: cached.resumes, activeResumeId: cached.activeResumeId } : emptyWorkspace
  })
  const [online, setOnline] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [config, setConfig] = useState<z.infer<typeof configSchema> | null>(null)
  const [queued, setQueued] = useState<Draft[]>(() => {
    const auth = readCredentials()
    return readStored(outboxKey(auth?.workspaceId || 'local'), z.array(draftSchema)) || []
  })
  const authRef = useRef(credentials)
  const validatedAuth = useRef(false)
  const inflight = useRef(false)
  const mutation = useRef(false)
  const scope = credentials?.workspaceId || 'local'

  const accept = useCallback((data: Workspace, auth: Credentials) => {
    writeStored(cacheKey(auth.workspaceId), { resumes: data.resumes, activeResumeId: data.activeResumeId, cachedAt: new Date().toISOString() })
    setWorkspace(data); setOnline(true)
  }, [])

  const refresh = useCallback(async (quiet = false) => {
    if (inflight.current || mutation.current) return
    inflight.current = true
    if (!quiet) setLoading(true)
    try {
      const auth = validatedAuth.current && authRef.current ? authRef.current : await authenticate(authRef.current)
      if (!authRef.current) {
        const provisional = readStored(outboxKey('local'), z.array(draftSchema)) || []
        if (provisional.length) {
          const existing = readStored(outboxKey(auth.workspaceId), z.array(draftSchema)) || []
          writeStored(outboxKey(auth.workspaceId), [...existing, ...provisional.filter(item => !existing.some(saved => saved.resume.id === item.resume.id))])
          writeStored(outboxKey('local'), [])
        }
      }
      authRef.current = auth; validatedAuth.current = true; setCredentials(auth); writeStored(authKey, auth)
      const data = await request('/v1/workspace', workspaceSchema, auth)
      accept(data, auth); setError('')
      setQueued(readStored(outboxKey(auth.workspaceId), z.array(draftSchema)) || [])
      try { setConfig(await request('/v1/config', configSchema, auth)) } catch { setConfig(null) }
    } catch (reason) { setOnline(false); setError(reason instanceof Error ? reason.message : '无法读取工作区。') }
    finally { inflight.current = false; setLoading(false) }
  }, [accept])

  useEffect(() => {
    void refresh()
    const timer = window.setInterval(() => { if (!document.hidden) void refresh(true) }, 5000)
    const reconnect = () => { void refresh() }
    window.addEventListener('online', reconnect)
    return () => { window.clearInterval(timer); window.removeEventListener('online', reconnect) }
  }, [refresh])

  const authorized = () => {
    if (!authRef.current || !online) throw new ApiError('服务离线，此操作未执行。请重连后再试。', 0, true)
    return authRef.current
  }

  const perform = async <T,>(fn: (auth: Credentials) => Promise<T>): Promise<T> => {
    if (mutation.current) throw new Error('另一项保存正在执行，请稍后再试。')
    mutation.current = true
    try {
      const auth = authorized()
      const result = await fn(auth)
      accept(await request('/v1/workspace', workspaceSchema, auth), auth)
      setError(''); return result
    } catch (reason) {
      if (reason instanceof ApiError && reason.offline) setOnline(false)
      throw reason
    } finally { mutation.current = false }
  }

  const queue = (draft: Draft) => {
    const next = [...(readStored(outboxKey(scope), z.array(draftSchema)) || []).filter(item => item.resume.id !== draft.resume.id), draft]
    writeStored(outboxKey(scope), next); setQueued(next)
  }

  const saveResume = async (resume: Resume, baseRevision: number | null): Promise<'saved' | 'queued'> => {
    // Constructors and persisted JSON may order keys differently; compare canonical schema output.
    resume = resumeSchema.parse(resume)
    const draft: Draft = { resume: resumeSchema.parse(resume), baseRevision, savedAt: new Date().toISOString() }
    if (!online || !authRef.current) { queue(draft); return 'queued' }
    try {
      await perform(async auth => {
        const before = await request('/v1/workspace', workspaceSchema, auth)
        const remote = before.resumes.find(item => item.id === resume.id)
        if (remote && baseRevision !== null && remote.revision !== baseRevision) throw new ApiError('服务端已有新版本。本地草稿已保留，请取消草稿后查看最新资料，或复制为新简历。', 409)
        if (!remote && baseRevision !== null) throw new ApiError('这份简历已被删除，本地草稿仍保留。请复制为新简历。', 409)
        const saved = await request(`/v1/profiles/${encodeURIComponent(resume.id)}`, resumeSchema, auth, 'PUT', resume)
        if (saved.id !== resume.id || saved.name !== resume.name || JSON.stringify(saved.profile) !== JSON.stringify(resume.profile)) throw new Error('服务端返回资料与确认内容不一致。草稿已保留，请刷新核对。')
        const verified = await request('/v1/workspace', workspaceSchema, auth)
        const readback = verified.resumes.find(item => item.id === saved.id)
        if (!readback || JSON.stringify(readback.profile) !== JSON.stringify(saved.profile) || readback.name !== saved.name) throw new Error('保存请求已返回，但回读不一致。请刷新核对，不要重复创建。')

        if (verified.activeResumeId !== saved.id) await request('/v1/workspace', workspaceSchema, auth, 'PATCH', { activeResumeId: saved.id })
      })
      const remaining = (readStored(outboxKey(scope), z.array(draftSchema)) || []).filter(item => item.resume.id !== resume.id)
      writeStored(outboxKey(scope), remaining); setQueued(remaining)
      removeDraft(scope, resume.id)
      return 'saved'
    } catch (reason) {
      if (reason instanceof ApiError && reason.offline) { queue(draft); return 'queued' }
      throw reason
    }
  }

  const syncQueue = async () => {
    const items = readStored(outboxKey(scope), z.array(draftSchema)) || []
    for (const item of items) await saveResume(item.resume, item.baseRevision)
  }
  const cancelQueued = (id: string) => {
    const next = (readStored(outboxKey(scope), z.array(draftSchema)) || []).filter(item => item.resume.id !== id)
    writeStored(outboxKey(scope), next); setQueued(next)
  }

  return {
    credentials, scope, workspace, online, loading, error, config, queued, refresh, saveResume, syncQueue, cancelQueued,
    activateResume: (id: string) => perform(auth => request('/v1/workspace', workspaceSchema, auth, 'PATCH', { activeResumeId: id })),
    deleteResume: (id: string) => perform(async auth => {
      await request(`/v1/profiles/${encodeURIComponent(id)}`, z.object({ ok: z.literal(true) }), auth, 'DELETE')
      const readback = await request('/v1/workspace', workspaceSchema, auth)
      if (readback.resumes.some(item => item.id === id)) throw new Error('删除后仍能读到资料，请刷新核对。')
    }),
    getSession: (id: string) => request(`/v1/sessions/${encodeURIComponent(id)}`, sessionSchema, authorized()),
  }
}
export type WorkspaceController = ReturnType<typeof useWorkspace>
