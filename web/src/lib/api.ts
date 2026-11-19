/** 文件作用：网页端模块，负责资料工作台、任务记录、候选审核和插件连接。 */
import { z } from 'zod'
import { credentialsSchema, type Credentials } from './storage'

export const SERVER_URL = 'http://127.0.0.1:4318'
export class ApiError extends Error {
  constructor(message: string, public status: number, public offline = false) { super(message) }
}


export async function request<T>(path: string, schema: z.ZodType<T>, credentials?: Credentials | null, method = 'GET', body?: unknown): Promise<T> {
  let response: Response
  try {
    response = await fetch(`${SERVER_URL}${path}`, {
      method, signal: AbortSignal.timeout(12000),
      headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(credentials ? { Authorization: `Bearer ${credentials.token}` } : {}) },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    })
  } catch { throw new ApiError('服务暂时无法连接。已确认资料缓存仍可使用，草稿保留在本机。', 0, true) }
  if (!response.ok) {

    const messages: Record<number, string> = { 401: '匿名会话验证失败，请恢复服务后重试。不会自动切换账号或清除本地资料。', 403: '无权执行此操作。', 404: '资料或任务已不存在，请刷新列表。', 409: '服务端资料有新版本。请核对本地草稿后再保存。', 429: '请求过于频繁，请稍后重试。' }
    throw new ApiError(messages[response.status] || `服务端操作失败（HTTP ${response.status}），尚未确认保存。`, response.status)
  }
  try { return schema.parse(await response.json()) }
  catch { throw new ApiError('服务端返回结构不符合契约，操作结果尚未核实，请刷新后检查。', response.status) }
}


export function authenticate(existing: Credentials | null): Promise<Credentials> {
  return request('/v1/auth/anonymous', credentialsSchema, null, 'POST', existing ? { token: existing.token } : {})
}
