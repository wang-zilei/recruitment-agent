/** Verify Web dropdown values use guarded matching and retain candidate evidence. */
import test from 'node:test'
import assert from 'node:assert/strict'
import { majorCategoryOptions, studyModeOptions } from '../src/lib/profileOptions'
import { resolveProfileOption, searchSelectOptions } from '../src/lib/profileOptionMatch'

const selectOptions = (values: string[]) => values.map(value => ({ value, label: value }))

test('Web option resolver normalizes aliases and refuses ambiguous or shortened study modes', () => {
  const level = resolveProfileOption('education[].level', '硕士研究生', ['本科', '硕士', '博士'])
  assert.equal(level.matched, true)
  assert.equal(level.matched ? level.value : '', '硕士')
  assert.equal(level.evidence.tier, 'normalized')
  assert.equal(level.evidence.score, 0.98)

  const nonFullTime = resolveProfileOption('education[].studyMode', '非全日制', studyModeOptions)
  assert.equal(nonFullTime.matched, true)
  assert.equal(nonFullTime.matched ? nonFullTime.value : '', '非全日制')

  const ambiguous = resolveProfileOption('education[].studyMode', '全日制', studyModeOptions)
  assert.equal(ambiguous.matched, false)
  assert.equal(ambiguous.evidence.reason, 'option_not_found')
})

test('Web option resolver records controlled fuzzy candidates for non-one-to-one values', () => {
  const resolved = resolveProfileOption('education[].majorCategory', '计算机类专业', majorCategoryOptions)
  assert.equal(resolved.matched, true)
  assert.equal(resolved.matched ? resolved.value : '', '计算机类')
  assert.equal(resolved.evidence.tier, 'fuzzy')
  assert.equal(resolved.evidence.score, 0.825)
  assert.equal(resolved.evidence.margin, 0.825)
  assert.deepEqual(resolved.evidence.candidates, [{ label: '计算机类', score: 0.825 }])
})

test('Web dropdown search prefers direct matches and uses shared fuzzy thresholds and margin', () => {
  const levels = selectOptions(['本科', '硕士', '博士'])
  const alias = searchSelectOptions(levels, '大学本科')
  assert.deepEqual(alias.map(item => [item.value, item.tier, item.autoSelectable]), [['本科', 'exact', true]])

  const direct = searchSelectOptions(selectOptions(['计算机科学与技术', '计算机应用技术', '软件工程']), '计算机')
  assert.deepEqual(direct.map(item => [item.value, item.autoSelectable]), [['计算机科学与技术', false], ['计算机应用技术', false]])
  const uniquePrefix = searchSelectOptions(selectOptions(['江苏省', '浙江省']), '江苏')
  assert.deepEqual(uniquePrefix.map(item => [item.value, item.autoSelectable]), [['江苏省', true]])

  const fuzzy = searchSelectOptions(selectOptions(['软件工程', '网络工程']), '软件工程学')
  assert.equal(fuzzy[0]?.value, '软件工程')
  assert.equal(fuzzy[0]?.tier, 'fuzzy')
  assert.equal(fuzzy[0]?.score, 0.9)
  assert.equal(fuzzy[0]?.autoSelectable, true)

  const ambiguous = searchSelectOptions(selectOptions(['计算机网络技术', '计算机网络安全']), '计算机网络')
  assert.equal(ambiguous.length, 2)
  assert.ok(ambiguous.every(item => item.tier === 'normalized' && !item.autoSelectable && !item.fuzzy))
  assert.ok(ambiguous.every(item => item.score > 0.82))
})
