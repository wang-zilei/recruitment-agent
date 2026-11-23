/** 文件作用：服务端测试，使用测试占位值验证接口、状态机和安全边界。 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { sessionStatuses, type AgentSession } from '@recruitment/contracts'
import { requireTransition, transition } from '../src/state.js'
import { harness, snapshot } from './helpers.js'

test('every permitted and rejected state-machine edge is explicit', () => {
  const edges: Record<AgentSession['status'], string[]> = {
    created: ['page_analyzed', 'analysis_failed', 'client_timeout', 'closed'], page_analyzed: ['page_analyzed', 'values_ready', 'analysis_failed', 'answer_failed', 'client_timeout', 'closed'],
    values_ready: ['page_analyzed', 'values_ready', 'client_filling', 'answer_failed', 'client_timeout', 'closed'], client_filling: ['page_analyzed', 'learning', 'client_timeout', 'closed'], learning: ['closed', 'learning_failed', 'client_timeout'],
    closed: [], analysis_failed: ['page_analyzed', 'closed'], answer_failed: ['values_ready', 'page_analyzed', 'closed'], client_timeout: ['closed'], learning_failed: ['closed'],
  }
  for (const from of sessionStatuses) for (const to of sessionStatuses) {
    const session: AgentSession = { sessionId: 'test', status: from, installId: 'test', company: '', position: '', hostname: 'example.com', pageUrl: 'https://example.com/apply', createdAt: '', updatedAt: '', expiresAt: '', events: [] }
    if (edges[from].includes(to)) {
      requireTransition(session, to); transition(session, to, '2026-10-11T00:00:00.000Z')
      assert.equal(session.status, to); assert.equal(session.events[0].status, to)
    } else assert.throws(() => requireTransition(session, to), { message: 'invalid_session_state' })
  }
})

test('API lifecycle is ordered, duplicate events are idempotent, timeout and close are terminal', async t => {
  const h = await harness(t), created = await h.create(), path = `/v1/sessions/${created.sessionId}`
  await h.request(`${path}/client-event`, created.sessionToken, { event: 'started' }, 'POST', 409)
  await h.request(`${path}/build-plan`, created.sessionToken, { pageModel: {} }, 'POST', 409)
  const ready = await h.ready()
  await h.request(`${ready.path}/client-event`, ready.sessionToken, { event: 'filled' }, 'POST', 409)
  await h.request(`${ready.path}/client-event`, ready.sessionToken, { event: 'started' })
  await h.request(`${ready.path}/client-event`, ready.sessionToken, { event: 'started' })
  await h.request(`${ready.path}/client-event`, ready.sessionToken, { event: 'filled' })
  await h.request(`${ready.path}/client-event`, ready.sessionToken, { event: 'filled' })
  await h.request(`${ready.path}/client-event`, ready.sessionToken, { event: 'closed' })
  await h.request(`${ready.path}/client-event`, ready.sessionToken, { event: 'closed' })
  await h.request(`${ready.path}/analyze-page`, ready.sessionToken, snapshot(), 'POST', 409)
  const history = await h.request(ready.path, h.auth.token)
  assert.deepEqual(history.events.map((event: { status: string }) => event.status), ['created', 'page_analyzed', 'values_ready', 'client_filling', 'learning', 'closed'])
  const timed = await h.ready()
  await h.request(`${timed.path}/client-event`, timed.sessionToken, { event: 'timeout' })
  await h.request(`${timed.path}/build-plan`, timed.sessionToken, { pageModel: timed.model }, 'POST', 409)
  assert.equal((await h.request(timed.path, h.auth.token)).error, 'client_timeout')
  await h.request(`${timed.path}/client-event`, timed.sessionToken, { event: 'closed' })
})

test('deleting a selected resume closes its task and prevents later answer generation', async t => {
  const h = await harness(t), ready = await h.ready()
  await h.request(`/v1/profiles/${h.resume.id}`, h.auth.token, undefined, 'DELETE')
  assert.equal((await h.request(ready.path, h.auth.token)).status, 'closed')
  await h.request(`${ready.path}/build-plan`, ready.sessionToken, { pageModel: ready.model }, 'POST', 409)
})
