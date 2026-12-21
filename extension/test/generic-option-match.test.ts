/** Guards option matching and requiredness evidence used by the server-AI generic route. */
import assert from 'node:assert/strict'
import test from 'node:test'
import { CONFIDENCE_THRESHOLD, RUNNER_UP_MARGIN, isOptionMatch, isOpaqueTarget, isPlaceholderOption, matchOption, resolveRequiredness, scoreOptionText } from '@recruitment/profile'
import { classifyFailure, fieldSnapshotSchema, type FillAction, type FieldResult } from '@recruitment/contracts'
import { reconcileFinalFieldResult } from '../src/runtime'

const option = (id: string, label: string, value = label) => ({ id, label, value })

test('已有值只有在只读展示态才免复核，可编辑字段必须仍与目标相符', () => {
  const result: FieldResult = { actionId: 'write', fieldId: 'name', status: 'filled', verified: true, reason: 'verified' }
  const action: FillAction = { actionId: 'write', fieldId: 'name', type: 'set_text', source: { type: 'profile', path: 'basic.fullName' }, value: 'TEST_NAME', confidence: 1 }
  const currentField = fieldSnapshotSchema.parse({ fieldId: 'name', label: '姓名', occupied: true, editable: true, controlType: 'text' })
  const input = { result, action, currentField, canVerify: true, verify: () => false }
  assert.deepEqual(reconcileFinalFieldResult(input), { ...result, status: 'failed', verified: false, reason: 'readback_changed_after_write' })
  assert.deepEqual(reconcileFinalFieldResult({ ...input, verify: () => true }), result)
  assert.deepEqual(reconcileFinalFieldResult({ ...input, currentField: { ...currentField, editable: false, controlType: 'readonly' } }), result)
})

test('exact option match wins before any similarity scoring', () => {
  const matched = matchOption('女', [option('a', '女', 'f'), option('b', '男', 'm')])
  assert.ok(isOptionMatch(matched))
  assert.equal(matched.tier, 'exact')
  assert.equal(matched.option.value, 'f')
  assert.equal(matched.score, 1)
})

test('normalized match tolerates decoration but still records its tier', () => {
  const matched = matchOption('Bachelor of Arts', [option('a', 'bachelor of arts', 'ba'), option('b', 'Master of Arts', 'ma')])
  assert.ok(isOptionMatch(matched))
  assert.equal(matched.tier, 'normalized')
  assert.equal(matched.score, 0.98)
})

test('bounded aliases resolve common value-domain variants without inventing a fact', () => {
  const idType = matchOption('居民身份证', [option('id', '身份证', 'ID_CARD'), option('passport', '护照', 'PASSPORT')])
  assert.ok(isOptionMatch(idType))
  assert.equal(idType.option.value, 'ID_CARD')
  assert.equal(idType.tier, 'exact')
  const nationality = matchOption('中国大陆', [option('cn', '中国', 'CN'), option('us', '美国', 'US')])
  assert.ok(isOptionMatch(nationality))
  assert.equal(nationality.option.value, 'CN')
})

test('failure results expose stable layers and reason codes', () => {
  assert.deepEqual(classifyFailure('option_not_found', 'manual'), { failureLayer: 'value_domain', reasonCode: 'option_not_found' })
  assert.deepEqual(classifyFailure('readback_mismatch:rollback_unverified', 'failed'), { failureLayer: 'control', reasonCode: 'readback_mismatch' })
  assert.deepEqual(classifyFailure('record_dependency_unresolved', 'skipped'), { failureLayer: 'orchestration', reasonCode: 'record_dependency_unresolved' })
  assert.deepEqual(classifyFailure('missing_confirmed_fact', 'manual'), { failureLayer: 'data_gap', reasonCode: 'missing_confirmed_fact' })
  assert.deepEqual(classifyFailure('existing_value_preserved', 'manual'), { failureLayer: 'policy', reasonCode: 'existing_value_preserved' })
})

test('fuzzy match refuses a weak winner and a close runner-up', () => {
  assert.equal(CONFIDENCE_THRESHOLD, 0.76)
  assert.equal(RUNNER_UP_MARGIN, 0.08)
  const weak = matchOption('计算机科学与技术', [option('a', '软件工程'), option('b', '网络工程')])
  assert.ok(!isOptionMatch(weak))
  const tied = matchOption('电子信息工程', [option('a', '电子信息科学与技术'), option('b', '电子信息科学')])
  assert.ok(!isOptionMatch(tied) || tied.margin >= RUNNER_UP_MARGIN)
})

test('short targets never enter fuzzy scoring', () => {
  const short = matchOption('女', [option('a', '女性'), option('b', '男性')])
  assert.ok(!isOptionMatch(short))
  assert.equal(short.reason, 'fuzzy_target_too_short')
})

test('opaque identifiers and placeholder options are refused', () => {
  assert.ok(isOpaqueTarget('a'.repeat(32)))
  assert.ok(isOpaqueTarget('3f2504e0-4f89-11d3-9a0c-0305e82c3301'))
  assert.ok(isOpaqueTarget('question_17'))
  assert.ok(!isOpaqueTarget('女'))
  assert.ok(isPlaceholderOption(option('a', '请选择', '')))
  assert.ok(isPlaceholderOption(option('b', 'Please Select', 'x')))
  assert.ok(!isPlaceholderOption(option('c', '女', 'f')))
  const placeholder = matchOption('女', [option('a', '请选择', ''), option('b', '女', 'f')])
  assert.ok(isOptionMatch(placeholder))
  assert.equal(placeholder.option.value, 'f')
})

test('scoring refuses punctuation-bearing and unequal-word candidates', () => {
  assert.equal(scoreOptionText('C++', 'C'), 0)
  assert.equal(scoreOptionText('Bachelor of Arts', 'Bachelor of Science in Education'), 0)
  assert.equal(scoreOptionText('Art', 'Arts'), 0)
})

test('requiredness reads attributes, classes and prompt text and fails closed on conflict', () => {
  const element = (attributes: Record<string, string>, text = '') => ({
    getAttribute: (name: string) => attributes[name] ?? null,
    hasAttribute: (name: string) => name in attributes,
    ownerDocument: { defaultView: null },
    textContent: text,
  }) as unknown as Element
  assert.equal(resolveRequiredness(element({ required: '' })).required, true)
  assert.equal(resolveRequiredness(element({ 'aria-required': 'true' })).required, true)
  assert.equal(resolveRequiredness(element({ 'data-required': '1' })).required, true)
  assert.equal(resolveRequiredness(element({ class: 'field-required' })).required, true)
  assert.equal(resolveRequiredness(element({}, '姓名 *')).required, true)
  assert.equal(resolveRequiredness(element({ 'aria-required': 'false' })).required, false)
  assert.equal(resolveRequiredness(element({ class: 'is-optional' })).required, false)
  const conflict = resolveRequiredness(element({ required: '', class: 'is-optional' }))
  assert.equal(conflict.required, false)
})
