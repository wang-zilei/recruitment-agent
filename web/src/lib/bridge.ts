/** 文件作用：网页端模块，负责资料工作台、任务记录、候选审核和插件连接。 */
import { z } from 'zod'
import { resumeSchema } from '@recruitment/contracts'
import { SERVER_URL } from './api'
import type { Credentials } from './storage'

const connectionSchema = z.object({ installId: z.string().min(1), workspaceId: z.string().nullable(), version: z.string().min(1), resumes: z.array(resumeSchema).optional(), activeResumeId: z.string().nullable().optional(), connected: z.boolean().optional() })
export type Connection = z.infer<typeof connectionSchema>


export function extensionRequest(type: 'CONNECT' | 'SYNC' | 'PING', credentials: Credentials | null): Promise<Connection> {
  return new Promise((resolve, reject) => {
    if (type !== 'PING' && !credentials) return reject(new Error('匿名会话尚未就绪，无法连接插件。'))
    const requestId = crypto.randomUUID()
    const timer = window.setTimeout(() => { cleanup(); reject(new Error('没有收到插件响应。请检查插件是否已安装并允许访问此页面。')) }, 4500)
    const cleanup = () => { window.clearTimeout(timer); window.removeEventListener('message', receive) }
    const receive = (event: MessageEvent) => {
      if (event.source !== window || event.origin !== location.origin) return
      const data = event.data
      if (!data || data.source !== 'recruitment-extension' || data.requestId !== requestId) return
      if (data.type === 'ERROR') { cleanup(); reject(new Error('插件连接操作失败，未修改连接状态。请检查服务与插件权限后重试。')); return }
      if (data.type !== (type === 'PING' ? 'STATUS' : 'CONNECTED')) return
      cleanup()
      const result = connectionSchema.safeParse(data.payload)
      if (!result.success || result.data.connected !== true || !credentials || result.data.workspaceId !== credentials.workspaceId) return reject(new Error('插件未连接到当前工作区，请连接当前工作区。'))
      resolve(result.data)
    }
    window.addEventListener('message', receive)
    window.postMessage({ source: 'recruitment-web', type, requestId, payload: type === 'PING' ? {} : { serverUrl: SERVER_URL, token: credentials!.token, workspaceId: credentials!.workspaceId } }, location.origin)
  })
}
