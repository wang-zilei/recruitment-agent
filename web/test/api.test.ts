/** 文件作用：网页端测试，使用测试占位值验证解析、存储、备份和连接。 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { z } from 'zod'
import { request } from '../src/lib/api'

test('empty DELETE sends authorization without an empty JSON body', async () => {
  const original = globalThis.fetch
  globalThis.fetch = async (_url, init) => {
    assert.equal(init?.method, 'DELETE')
    assert.equal(new Headers(init?.headers).has('content-type'), false)
    assert.equal(new Headers(init?.headers).get('authorization'), 'Bearer synthetic')
    assert.equal(init?.body, undefined)
    return Response.json({ ok: true })
  }
  try { assert.equal((await request('/v1/profiles/test', z.object({ ok: z.literal(true) }), { token: 'synthetic', workspaceId: 'test' }, 'DELETE')).ok, true) }
  finally { globalThis.fetch = original }
})
