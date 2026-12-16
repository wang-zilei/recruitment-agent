/** Integration coverage for the web-confirmed fact boundary and derived-value provenance. */
import test from 'node:test'
import assert from 'node:assert/strict'
import { field, harness, snapshot } from './helpers'

test('field catalog is authenticated and aliases do not create duplicate profile facts', async t => {
  const h = await harness(t)
  await h.request('/v1/field-catalog', undefined, undefined, 'GET', 401)
  const catalog = await h.request('/v1/field-catalog', h.auth.token)
  assert.equal(catalog.version, '2026-12-16.1')
  assert.equal(catalog.fields.find((field: { path: string }) => field.path === 'languages[].certificateDate')?.kind, 'date')
  assert.equal(catalog.fields.filter((field: { path: string }) => field.path === 'education[].school').length, 1)
  assert.equal(catalog.fields.filter((field: { path: string }) => ['basic.wechat', 'basic.skills', 'basic.hobbies', 'languages[].certificateDate'].includes(field.path)).length, 4)
  assert.equal(catalog.fields.filter((field: { path: string }) => ['basic.maritalStatus', 'basic.height', 'basic.weight'].includes(field.path)).length, 3)
  assert.ok(!catalog.fields.some((field: { legacy?: boolean }) => field.legacy))
})

test('derived actions carry paths and record IDs', async t => {
  const h = await harness(t)
  const ready = await h.ready(snapshot([field('highest', '毕业时间（月）', { controlType: 'month' })]))
  const action = ready.plan.actions[0]
  assert.equal(action.value, '2026-06')
  assert.equal(action.source.type, 'derived')
  assert.deepEqual(action.source.recordIds, ['test-education-1'])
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

test('unknown-form model fallback maps only to an allowlisted profile path when configured', async t => {
  let calls = 0
  const h = await harness(t, { model: { baseUrl: 'https://model.example/v1', key: 'SYNTHETIC_KEY', name: 'test', fetch: async () => {
    calls++
    return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ fields: [{ fieldId: 'unknown', canonicalPath: 'selfEvaluation' }] }) } }] }))
  } } })
  const ready = await h.ready(snapshot([field('unknown', '未适配说明字段')]))
  assert.equal(calls, 1)
  assert.equal(ready.model.fields[0].canonicalPath, 'selfEvaluation')
  assert.equal(ready.plan.actions[0].value, h.resume.profile.selfEvaluation)
})
