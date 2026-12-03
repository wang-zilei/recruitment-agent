/** Web date control regression tests for partial and legacy date formats. */
import test from 'node:test'
import assert from 'node:assert/strict'
import { parseDateParts, serializeDateParts } from '../src/lib/dateField'

test('date controls normalize single-digit and localized year-month values', () => {
  assert.deepEqual(parseDateParts('2025-6'), { year: '2025', month: '6', day: '', structured: true })
  assert.deepEqual(parseDateParts('2025年6月'), { year: '2025', month: '6', day: '', structured: true })
  assert.deepEqual(parseDateParts('2025/6/3'), { year: '2025', month: '6', day: '3', structured: true })
  assert.equal(serializeDateParts('2025', '6', '', true), '2025-06')
  assert.equal(serializeDateParts('2025', '6', '3', false), '2025-06-03')
})

test('date controls reject invalid months and dates without guessing', () => {
  assert.equal(parseDateParts('2025-13').structured, false)
  assert.equal(parseDateParts('2025-02-30').structured, false)
  assert.equal(parseDateParts('2025-06-00').structured, false)
})
