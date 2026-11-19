/** 文件作用：跨端集成测试，在内存中运行真实模块和模拟浏览器接口。 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { harness } from '../server/test/helpers'
import { ChromeHarness, contentHarness, extensionId, readManifest, serverOrigin } from './support/mv3'

test('real worker uses the narrow API, refreshes remote revisions and preserves cache offline', async t => {
  const h = await harness(t, { extensionOrigins: [`chrome-extension://${extensionId}`] })
  const worker = new ChromeHarness(await readManifest())
  worker.network.handler = async call => {
    assert.equal(new URL(call.url).origin, serverOrigin)
    const response = await h.app.inject({ method: call.method as 'GET', url: new URL(call.url).pathname, headers: { ...call.headers, origin: `chrome-extension://${extensionId}` }, ...(call.body !== undefined ? { payload: JSON.stringify(call.body) } : {}) })
    return new Response(response.body, { status: response.statusCode, headers: { 'content-type': 'application/json' } })
  }
  await worker.start()
  const bridge = await contentHarness(worker)
  const connection = { serverUrl: serverOrigin, workspaceId: h.auth.workspaceId, token: h.auth.token }
  const connected = await bridge.request('CONNECT', connection)
  assert.equal(connected.type, 'CONNECTED')
  assert.equal(connected.payload.resumes[0].revision, 1)
  const edited = structuredClone(h.resume)
  edited.profile.basic.fullName = 'Synthetic updated fact'
  const saved = await h.request(`/v1/profiles/${edited.id}`, h.auth.token, edited, 'PUT')
  const current = await (await worker.transport()).loadWorkspace()
  assert.equal(current.resumes[0].revision, saved.revision)
  assert.equal(current.resumes[0].profile.basic.fullName, edited.profile.basic.fullName)
  assert.ok(worker.network.calls.every(call => new URL(call.url).pathname === '/v1/extension-context'))
  assert.ok(!('candidates' in connected.payload))
  assert.ok(!('sessions' in connected.payload))
  worker.network.handler = () => { throw new Error('synthetic-offline') }
  const offline = await (await worker.transport()).loadWorkspace()
  assert.equal(offline.offline, true)
  assert.equal(offline.resumes[0].revision, saved.revision)
  assert.ok(!JSON.stringify(connected.payload).includes(h.auth.token))
})
