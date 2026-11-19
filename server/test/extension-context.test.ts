/** 文件作用：服务端测试，使用测试占位值验证接口、状态机和安全边界。 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { harness } from './helpers'
test('extension sync excludes task history, candidates and credentials', async t => {
  const h = await harness(t)
  await h.create()
  const context = await h.request('/v1/extension-context', h.auth.token)
  assert.deepEqual(Object.keys(context), ['workspaceId', 'resumes', 'activeResumeId'])
  assert.equal(context.workspaceId, h.auth.workspaceId)
  assert.deepEqual(context.resumes, [h.resume])
  assert.equal(context.activeResumeId, h.resume.id)
  assert.ok(!JSON.stringify(context).includes(h.auth.token))
  await h.request('/v1/extension-context', undefined, undefined, 'GET', 401)
})
