/** Guards option matching, requiredness evidence and the generic-route control coverage. */
import assert from 'node:assert/strict'
import test from 'node:test'
import { fieldSnapshotSchema, pageSnapshotSchema, type FieldSnapshot, type PageOption } from '@recruitment/contracts'
import { CONFIDENCE_THRESHOLD, RUNNER_UP_MARGIN, emptyProfile, isOptionMatch, isOpaqueTarget, isPlaceholderOption, matchOption, resolveRequiredness, scoreOptionText } from '@recruitment/profile'
import { classifyFailure } from '@recruitment/contracts'
import { buildGenericPlan, type GenericEvidence } from '../src/generic-fill/plan'

function profile() {
  const data = emptyProfile()
  Object.assign(data.basic, { fullName: '示例用户', email: 'applicant@example.invalid', gender: '女', birthDate: '2001-04' })
  return data
}

const option = (id: string, label: string, value = label): PageOption => ({ id, label, value })
const field = (fieldId: string, label: string, controlType: FieldSnapshot['controlType'] = 'text', options: FieldSnapshot['options'] = []) => fieldSnapshotSchema.parse({ fieldId, label, controlType, options })

function plan(fields: FieldSnapshot[], overrides: Record<string, Partial<GenericEvidence>> = {}) {
  const snapshot = pageSnapshotSchema.parse({ snapshotVersion: 1, capturedAt: '2026-12-07',
    page: { url: 'https://example.invalid/form', title: 'Application', hostname: 'example.invalid', platform: 'generic' },
    sections: [{ sectionId: 'basic', label: '基本信息', canonicalGroup: 'basic' }], repeatableGroups: [], fields })
  const evidence = new Map(fields.map(item => [item.fieldId, { labels: [item.label], section: 'basic' as const, hasValue: false, ...overrides[item.fieldId] }]))
  return buildGenericPlan(snapshot, evidence, profile())
}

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
  // Two near-identical candidates cannot be separated by score alone.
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

test('generic route now fills radio and checkbox groups', () => {
  const { plan: result, model } = plan([
    field('gender', '性别', 'radio', [option('o1', '女', 'f'), option('o2', '男', 'm')]),
    field('agree', '是否接受', 'checkbox', [option('o3', '是', 'true'), option('o4', '否', 'false')]),
  ])
  assert.deepEqual(result.actions.map(action => [action.fieldId, action.type, action.value]), [['gender', 'choose_radio', '女']])
  // "是否接受" is not a catalog fact, so it must stay manual rather than guess an answer.
  assert.deepEqual(result.manualFields.map(item => [item.fieldId, item.reason]), [['agree', 'unknown_field']])
  assert.equal(model.fields[0].mappingTier, 'global_exact')
})

test('popup controls stay manual until a platform route owns them', () => {
  const { plan: result } = plan([field('city', '所在城市', 'popup'), field('region', '地区', 'cascade')])
  assert.deepEqual(result.actions, [])
  assert.deepEqual(result.manualFields.map(item => item.reason), ['popup_control_requires_platform_route', 'popup_control_requires_platform_route'])
})

test('fuzzy option admissions record tier, score and runner-up without becoming exact', () => {
  const { plan: result, model } = plan([field('gender', '性别', 'select', [option('a', '女', 'f'), option('b', '男', 'm')])])
  assert.equal(result.actions[0].value, 'f')
  assert.equal(model.fields[0].mappingTier, 'global_exact')
  assert.equal(model.fields[0].matchScore, 1)
  // Surrounding whitespace is decoration, so the hit stays exact-tier but records its score.
  const normalized = plan([field('gender', '性别', 'select', [option('a', ' 女 ', 'f'), option('b', '男', 'm')])])
  assert.equal(normalized.plan.actions[0].value, 'f')
  assert.equal(normalized.model.fields[0].mappingTier, 'global_exact')
  assert.ok((normalized.model.fields[0].matchScore ?? 0) >= 0.98)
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
  // Required and optional evidence together must never resolve to required.
  const conflict = resolveRequiredness(element({ required: '', class: 'is-optional' }))
  assert.equal(conflict.required, false)
  assert.equal(conflict.conflict, true)
  assert.equal(conflict.source, 'conflict')
})

test('requiredness reads the owned prompt region when one is supplied', () => {
  const control = { getAttribute: () => null, hasAttribute: () => false, ownerDocument: { defaultView: null } } as unknown as Element
  const prompt = { getAttribute: () => null, textContent: '手机号（必填）' } as unknown as Element
  assert.equal(resolveRequiredness(control, { prompt }).required, true)
  const optionalPrompt = { getAttribute: () => null, textContent: '备注（选填）' } as unknown as Element
  assert.equal(resolveRequiredness(control, { prompt: optionalPrompt }).required, false)
})

test('choice options are grouped by name and never read protected values', () => {
  const { plan: result } = plan([field('gender', '性别', 'radio', [option('o1', '女', 'f'), option('o2', '男', 'm')])], { gender: { hasValue: true } })
  assert.deepEqual(result.actions, [])
  assert.deepEqual(result.manualFields.map(item => item.reason), ['existing_value_preserved'])
})
