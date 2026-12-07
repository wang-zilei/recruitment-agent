/** Calendar projection must not turn partial or invalid facts into complete dates. */
import assert from 'node:assert/strict'
import test from 'node:test'
import { projectCalendarDate } from '../src/calendarDate'

test('calendar projection validates the input before lowering precision', () => {
  assert.equal(projectCalendarDate('2024年2月29日', 'date'), '2024-02-29')
  assert.equal(projectCalendarDate('2024年2月29日', 'month'), '2024-02')
  assert.equal(projectCalendarDate('2024-02', 'year'), '2024')
  assert.equal(projectCalendarDate('2024-02', 'date'), null)
  assert.equal(projectCalendarDate('2024', 'month'), null)
  assert.equal(projectCalendarDate('2025-02-29', 'month'), null)
  assert.equal(projectCalendarDate('2024-02-00', 'month'), null)
  assert.equal(projectCalendarDate('至今', 'date'), null)
})
