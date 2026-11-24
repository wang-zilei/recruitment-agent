/** 文件作用：跨端数据契约，定义网页、服务端和插件共享的结构与校验规则。 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { fillPlanSchema, jsonSchemas, pageSnapshotSchema, profileSchema } from '../src/index'
import { emptyProfile } from '@recruitment/profile'
import { testProfile } from '../../../tests/support/profile'
test('empty and synthetic profiles round trip every repeated collection', () => {
  assert.deepEqual(profileSchema.parse(emptyProfile()), emptyProfile())
  assert.equal(profileSchema.parse(testProfile()).education.length, 2)
})
test('legacy profiles receive defaults for newly added profile fields', () => {
  const legacy = structuredClone(testProfile()) as unknown as Record<string, unknown>
  delete legacy.patents
  delete legacy.certificates
  const basic = legacy.basic as Record<string, unknown>
  delete basic.maritalStatus
  delete basic.height
  delete basic.weight
  const parsed = profileSchema.parse(legacy)
  assert.deepEqual(parsed.patents, [])
  assert.deepEqual(parsed.certificates, [])
  assert.equal(parsed.basic.maritalStatus, '')
  assert.equal(parsed.basic.height, '')
  assert.equal(parsed.basic.weight, '')
})
test('plan accepts only business action names', () => {
  assert.equal(fillPlanSchema.safeParse({ status: 'values_ready', actions: [{ actionId: '1', fieldId: '2', type: 'eval', value: 'alert(1)', source: { type: 'model' }, confidence: 1 }], manualFields: [] }).success, false)
})
test('plans cannot smuggle executable code or selectors through extra keys', () => {
  assert.equal(fillPlanSchema.safeParse({ status: 'values_ready', actions: [{ actionId: '1', fieldId: '2', type: 'set_text', value: 'demo', source: { type: 'profile' }, confidence: 1, selector: '#submit', javascript: 'alert(1)' }], manualFields: [] }).success, false)
})
test('versioned snapshot refuses unknown control types', () => {
  assert.equal(pageSnapshotSchema.safeParse({ snapshotVersion: 1, fields: [{ controlType: 'javascript' }] }).success, false)
})
test('JSON Schema artifacts are available for all named contracts', () => {
  assert.deepEqual(Object.keys(jsonSchemas()), ['Profile', 'ProfileContext', 'PageSnapshot', 'PageModel', 'FillPlan', 'AgentSession'])
  assert.equal(jsonSchemas().FillPlan.type, 'object')
})
