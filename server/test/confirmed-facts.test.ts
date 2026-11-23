/** Integration coverage for the web-confirmed fact boundary and derived-value provenance. */
import test from 'node:test'
import assert from 'node:assert/strict'
import { field, harness, snapshot } from './helpers'

test('field catalog is authenticated and aliases do not create duplicate profile facts', async t => {
  const h = await harness(t)
  await h.request('/v1/field-catalog', undefined, undefined, 'GET', 401)
  const catalog = await h.request('/v1/field-catalog', h.auth.token)
  assert.equal(catalog.version, '2026-11-23.2')
  assert.equal(catalog.fields.filter((field: { path: string }) => field.path === 'education[].school').length, 1)
  assert.ok(!catalog.fields.some((field: { legacy?: boolean }) => field.legacy))
})

test('derived actions carry paths/record IDs and learning cannot overwrite a derived source', async t => {
  const h = await harness(t)
  const ready = await h.ready(snapshot([field('highest', '毕业时间（月）', { controlType: 'month' })]))
  const action = ready.plan.actions[0]
  assert.equal(action.value, '2026-06')
  assert.equal(action.source.type, 'derived')
  assert.deepEqual(action.source.recordIds, ['test-education-1'])
  await h.request(`${ready.path}/client-event`, ready.sessionToken, { event: 'started' })
  await h.request(`${ready.path}/client-event`, ready.sessionToken, { event: 'filled' })
  const baseline = structuredClone(ready.page); baseline.fields[0].currentValue = '2026-06'
  const final = structuredClone(baseline); final.fields[0].currentValue = '2027-06'
  const result = await h.request(`${ready.path}/learning-snapshot`, ready.sessionToken, { baseline, final, resumeId: h.resume.id, reason: 'stop', capturedAt: baseline.capturedAt })
  assert.equal(result.candidates[0].scope, 'application')
  await h.request(`/v1/memories/${result.candidates[0].id}`, h.auth.token, { status: 'confirmed', applyToProfile: true }, 'PATCH', 409)
  assert.deepEqual((await h.request('/v1/workspace', h.auth.token)).resumes[0].profile, h.resume.profile)
})

test('phone country code derives from the confirmed phone without echoing the phone value', async t => {
  const h = await harness(t)
  const resume = structuredClone(h.resume)
  resume.profile.basic.phone = '+86 13900000000'
  await h.request(`/v1/profiles/${resume.id}`, h.auth.token, resume, 'PUT')
  const ready = await h.ready(snapshot([field('phone-code', '手机区号', { controlType: 'search_select', options: [{ id: '86', label: '+86', value: '+86' }] })]))
  assert.equal(ready.plan.actions[0].value, '+86')
  assert.equal(ready.plan.actions[0].source.type, 'derived')
  assert.deepEqual(ready.plan.actions[0].source.inputPaths, ['basic.phone'])
  assert.ok(!JSON.stringify(ready.plan).includes(resume.profile.basic.phone))
})

test('unknown-form model fallback is disabled even when a provider is configured', async t => {
  let calls = 0
  const h = await harness(t, { model: { baseUrl: 'https://model.example/v1', key: 'SYNTHETIC_KEY', name: 'test', fetch: async () => { calls++; throw new Error('unexpected') } } })
  const ready = await h.ready(snapshot([field('unknown', '未适配说明字段')]))
  assert.equal(calls, 0)
  assert.equal(ready.plan.actions.length, 0)
})
