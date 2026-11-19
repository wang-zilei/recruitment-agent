/** 文件作用：项目工具脚本，负责启动、构建、校验或运行自动化测试。 */
import assert from 'node:assert/strict'
import { testProfile } from '../tests/support/profile'
import type { PageSnapshot, Resume } from '@recruitment/contracts'
const base = process.env.API_URL || 'http://127.0.0.1:4318'

async function api(path: string, token?: string, body?: unknown, method = body === undefined ? 'GET' : 'POST', expected = 200) {
  const response = await fetch(`${base}${path}`, { method, headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(15000) })
  assert.equal(response.status, expected, `${method} ${path}`)
  return response.json()
}
const health = await api('/health')
assert.equal(health.ok, true)
const auth = await api('/v1/auth/anonymous', undefined, {})
const other = await api('/v1/auth/anonymous', undefined, {})
const now = new Date().toISOString()
const resume: Resume = { id: crypto.randomUUID(), name: 'HTTP 脱敏验收', profile: testProfile(), updatedAt: now, revision: 1 }
await api(`/v1/profiles/${resume.id}`, auth.token, resume, 'PUT')
await api('/v1/workspace', auth.token, { activeResumeId: resume.id }, 'PATCH')
const context = await api('/v1/extension-context', auth.token)
assert.equal(context.workspaceId, auth.workspaceId)
assert.deepEqual(Object.keys(context), ['workspaceId', 'resumes', 'activeResumeId'])
assert.deepEqual(context.resumes[0].profile, resume.profile)
const created = await api('/v1/sessions', auth.token, { installId: 'http-test-device', extensionVersion: '0.1.0', hostname: 'example.com', pageUrl: 'https://example.com/apply?tracking=discarded', company: 'TEST_COMPANY', position: '产品经理', resumeId: resume.id })
assert.equal(created.status, 'created')
const path = `/v1/sessions/${created.sessionId}`
await api(path, other.token, undefined, 'GET', 404)
const snapshot: PageSnapshot = { snapshotVersion: 1, capturedAt: now, page: { hostname: 'example.com', url: 'https://example.com/apply', title: '脱敏招聘申请' }, sections: [{ sectionId: 'basic', label: '基本信息', canonicalGroup: 'basic' }], repeatableGroups: [], iframes: [], fields: [
  { fieldId: 'name', label: '姓名', name: 'fullName', controlType: 'text', sectionId: 'basic', recordIndex: 0, placeholder: '', ariaLabel: '', required: true, editable: true, currentValue: '', options: [], framePath: [], sensitive: false },
  { fieldId: 'adjustment', label: '是否接受调剂', name: 'adjustment', controlType: 'select', sectionId: 'basic', recordIndex: 0, placeholder: '', ariaLabel: '', required: false, editable: true, currentValue: '', options: [{ id: 'yes', label: '是', value: '是' }, { id: 'no', label: '否', value: '否' }], framePath: [], sensitive: false },
  { fieldId: 'file', label: '简历附件', name: 'file', controlType: 'file', sectionId: 'basic', recordIndex: 0, placeholder: '', ariaLabel: '', required: true, editable: false, currentValue: '', options: [], framePath: [], sensitive: false },
] }
const model = await api(`${path}/analyze-page`, created.sessionToken, snapshot)
const plan = await api(`${path}/build-plan`, created.sessionToken, { pageModel: model })
assert.equal(plan.actions.find((item: { fieldId: string }) => item.fieldId === 'name')?.value, resume.profile.basic.fullName)
assert.equal(plan.actions.some((item: { fieldId: string }) => item.fieldId === 'file'), false)
assert.equal(plan.manualFields.some((item: { fieldId: string }) => item.fieldId === 'adjustment'), true)
await api(`${path}/client-event`, created.sessionToken, { event: 'started' })
const filling = await api(`${path}/client-event`, created.sessionToken, { event: 'filled', summary: { filled: 1, failed: 0, skipped: 0, manual: 0 }, results: [{ actionId: plan.actions[0].actionId, fieldId: 'name', status: 'filled', verified: true }] })
assert.equal(filling.status, 'learning')
const before = await api('/v1/memories', auth.token)
assert.equal(before.candidates.length, 0)
const final = structuredClone(snapshot)
final.fields.find(field => field.fieldId === 'name')!.currentValue = resume.profile.basic.fullName
const baseline = structuredClone(final)
final.fields.find(field => field.fieldId === 'adjustment')!.currentValue = '是'
const learned = await api(`${path}/learning-snapshot`, created.sessionToken, { baseline, final, resumeId: resume.id, reason: 'stop', capturedAt: now })
assert.equal(learned.status, 'closed')
assert.equal(learned.candidates.length, 1)
const candidate = learned.candidates[0]
assert.equal(candidate.status, 'pending')
assert.equal(candidate.profilePath, null)
const readback = await api('/v1/workspace', auth.token)
assert.deepEqual(readback.resumes[0].profile, resume.profile)
await api(`/v1/memories/${candidate.id}`, auth.token, { status: 'confirmed' }, 'PATCH')
assert.equal((await api('/v1/memories', auth.token)).candidates[0].status, 'confirmed')
assert.equal((await api(path, auth.token)).status, 'closed')
console.log('Live HTTP smoke passed: auth isolation, safe planning, full lifecycle, passive learning, explicit candidate confirmation, unchanged profile')
