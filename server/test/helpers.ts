/** 文件作用：服务端测试，使用测试占位值验证接口、状态机和安全边界。 */
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { TestContext } from 'node:test'
import { testProfile } from '../../tests/support/profile'
import { fieldSnapshotSchema, type FieldSnapshot, type PageSnapshot, type Resume, type FillPlan, type PageModel } from '@recruitment/contracts'
import { buildApp, type AppOptions } from '../src/app.js'


export function field(fieldId: string, label: string, patch: Partial<FieldSnapshot> = {}): FieldSnapshot {
  return fieldSnapshotSchema.parse({ fieldId, label, name: '', controlType: 'text', ...patch })
}


export function snapshot(fields: FieldSnapshot[] = [field('name', '姓名', { name: 'fullName', currentValue: 'TEST_PREFILLED_NAME' })]): PageSnapshot {
  return { snapshotVersion: 1, capturedAt: '2026-10-11T00:00:00.000Z', page: { hostname: 'example.com', url: 'https://example.com/apply?discard=yes#fragment', title: '脱敏申请表' }, sections: [{ sectionId: 'basic', label: '基本信息', canonicalGroup: 'basic' }], repeatableGroups: [], iframes: [], fields }
}


export async function harness(t: TestContext, options: AppOptions = {}) {
  const root = resolve(import.meta.dirname, '.tmp')
  await mkdir(root, { recursive: true })
  const directory = await mkdtemp(resolve(root, 'api-'))
  const dataFile = resolve(directory, 'state.json')
  let time = Date.parse('2026-10-11T00:00:00.000Z')
  const app = buildApp({ dataFile, now: () => time, model: {}, ...options })
  t.after(async () => { await app.close(); await rm(directory, { recursive: true, force: true }) })
  const request = async (path: string, token?: string, body?: unknown, method = body === undefined ? 'GET' : 'POST', expected = 200, origin?: string) => {
    const response = await app.inject({ method: method as 'GET', url: path, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(origin ? { origin } : {}), ...(body !== undefined ? { 'content-type': 'application/json' } : {}) }, ...(body !== undefined ? { payload: JSON.stringify(body) } : {}) })
    assert.equal(response.statusCode, expected, `${method} ${path}: ${response.body}`)
    return response.json()
  }
  const auth = await request('/v1/auth/anonymous', undefined, {}) as { workspaceId: string; token: string }
  const initial: Resume = { id: 'resume-1', name: '脱敏简历', profile: testProfile(), updatedAt: new Date(time).toISOString(), revision: 1 }
  initial.profile.basic.targetPosition = ''
  const resume = await request(`/v1/profiles/${initial.id}`, auth.token, initial, 'PUT') as Resume
  const create = async (extensionVersion = '0.1.0') => request('/v1/sessions', auth.token, { installId: 'test-device', extensionVersion, hostname: 'example.com', pageUrl: 'https://example.com/apply?secret=discarded#token', company: 'TEST_COMPANY', position: 'TEST_POSITION', resumeId: resume.id }) as Promise<{ sessionId: string; sessionToken: string }>
  const ready = async (page = snapshot()) => {
    const session = await create(), path = `/v1/sessions/${session.sessionId}`
    const model = await request(`${path}/analyze-page`, session.sessionToken, page) as PageModel
    const plan = await request(`${path}/build-plan`, session.sessionToken, { pageModel: model }) as FillPlan
    return { ...session, path, model, plan, page }
  }
  return { app, request, auth, resume, create, ready, dataFile, now: () => time, advance: (ms: number) => { time += ms } }
}
