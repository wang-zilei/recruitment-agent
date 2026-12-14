/** 文件作用：跨端数据契约，定义网页、服务端和插件共享的结构与校验规则。 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { calculateFieldCoverage, fieldSnapshotSchema, fillPlanSchema, jsonSchemas, pageSnapshotSchema, profileSchema, type FieldResult, type FieldSnapshot } from '../src/index'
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
  delete basic.healthStatus
  delete legacy.campusActivities
  delete legacy.confirmedAbsences
  const parsed = profileSchema.parse(legacy)
  assert.deepEqual(parsed.patents, [])
  assert.deepEqual(parsed.certificates, [])
  assert.equal(parsed.basic.maritalStatus, '')
  assert.equal(parsed.basic.height, '')
  assert.equal(parsed.basic.weight, '')
  assert.equal(parsed.basic.healthStatus, '')
  assert.deepEqual(parsed.campusActivities, [])
  assert.deepEqual(parsed.confirmedAbsences, [])
})

test('field coverage counts unique fields and separates auto failures from user-only work', () => {
  const fields: FieldSnapshot[] = [
    { fieldId: 'name', sectionId: 'basic', recordIndex: 0, label: '姓名', controlType: 'text', placeholder: '', name: '', ariaLabel: '', required: true, currentValue: '', occupied: false, options: [], editable: true, framePath: [], sensitive: false },
    { fieldId: 'date', sectionId: 'education', recordIndex: 0, label: '入学时间', controlType: 'month', placeholder: '', name: '', ariaLabel: '', required: true, currentValue: '', occupied: false, options: [], editable: true, framePath: [], sensitive: false },
    { fieldId: 'file', sectionId: 'portfolio', recordIndex: 0, label: '简历附件', controlType: 'file', placeholder: '', name: '', ariaLabel: '', required: false, currentValue: '', occupied: false, options: [], editable: false, framePath: [], sensitive: false },
  ]
  const results: FieldResult[] = [
    { actionId: 'a', fieldId: 'name', status: 'filled', verified: true },
    { actionId: 'b', fieldId: 'date', status: 'manual', verified: false, reason: 'missing_confirmed_fact' },
    { actionId: 'c', fieldId: 'name', status: 'filled', verified: true },
  ]
  assert.deepEqual(calculateFieldCoverage(fields, results), {
    captured: 3, verified: 1, missingProfile: 1, needsUser: 1, unsupported: 0, failed: 0, skipped: 0, unaccounted: 0,
    requiredUnresolved: 1, autoFillComplete: false, fullyResolved: false,
  })
  assert.equal(calculateFieldCoverage(fields.slice(0, 1), [results[0]]).fullyResolved, true)
})
test('plan accepts only business action names', () => {
  assert.equal(fillPlanSchema.safeParse({ status: 'values_ready', actions: [{ actionId: '1', fieldId: '2', type: 'eval', value: 'alert(1)', source: { type: 'model' }, confidence: 1 }], manualFields: [] }).success, false)
})
test('preserved company values remain user work rather than unsupported automatic fields', () => {
  const reasons = ['existing_value_preserved', 'existing_record_preserved', 'trusted_user_edit_before_write']
  const fields = reasons.map((_, index) => fieldSnapshotSchema.parse({ fieldId: String(index), label: '姓名', controlType: 'text' }))
  const results: FieldResult[] = fields.map((field, index) => ({ actionId: field.fieldId, fieldId: field.fieldId, status: 'manual', verified: false, reason: reasons[index] }))
  const coverage = calculateFieldCoverage(fields, results)
  assert.equal(coverage.needsUser, 3)
  assert.equal(coverage.unsupported, 0)
  assert.equal(coverage.verified, 0)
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
