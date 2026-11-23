/** 文件作用：服务端模块，负责请求校验、任务编排和受限业务结果。 */
import type { AgentSession } from '@recruitment/contracts'
import { ApiError } from './security.js'

type Status = AgentSession['status']
const transitions: Record<Status, readonly Status[]> = {
  created: ['page_analyzed', 'analysis_failed', 'client_timeout', 'closed'],
  page_analyzed: ['page_analyzed', 'values_ready', 'analysis_failed', 'answer_failed', 'client_timeout', 'closed'],
  values_ready: ['page_analyzed', 'values_ready', 'client_filling', 'answer_failed', 'client_timeout', 'closed'],
  client_filling: ['page_analyzed', 'learning', 'client_timeout', 'closed'],
  learning: ['closed', 'learning_failed', 'client_timeout'],
  closed: [], analysis_failed: ['page_analyzed', 'closed'], answer_failed: ['values_ready', 'page_analyzed', 'closed'],
  client_timeout: ['closed'], learning_failed: ['closed'],
}


export function requireTransition(session: AgentSession, to: Status): void {
  if (!transitions[session.status].includes(to)) throw new ApiError(409, 'invalid_session_state')
}


export function transition(session: AgentSession, to: Status, at: string, message: string = to): void {
  requireTransition(session, to)
  session.status = to; session.updatedAt = at
  session.events.push({ status: to, at, message })
  session.events = session.events.slice(-100)
  if (to.endsWith('_failed') || to === 'client_timeout') session.error = to
  else delete session.error
}
