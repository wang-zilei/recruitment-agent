/** Verify task wording keeps unique field coverage separate from structure actions. */
import test from 'node:test'
import assert from 'node:assert/strict'
import type { AgentSession, FieldCoverage } from '@recruitment/contracts'
import { coveragePending, taskOutcome } from '../src/views/Tasks'

const coverage = (patch: Partial<FieldCoverage> = {}): FieldCoverage => ({
  captured: 10, verified: 8, missingProfile: 1, needsUser: 1, unsupported: 0,
  failed: 0, skipped: 0, unaccounted: 0, requiredUnresolved: 0,
  autoFillComplete: false, fullyResolved: false, ...patch,
})

const task = (fieldCoverage: FieldCoverage) => ({
  status: 'closed', coverage: fieldCoverage,
}) as AgentSession

test('task outcome distinguishes full completion, user-only work and automatic gaps', () => {
  assert.equal(taskOutcome(task(coverage({ verified: 10, missingProfile: 0, needsUser: 0, autoFillComplete: true, fullyResolved: true }))), '全部采集字段均已回读')
  assert.equal(taskOutcome(task(coverage({ autoFillComplete: true }))), '自动字段均已完成 · 1 项需本人处理')
  assert.equal(taskOutcome(task(coverage())), '仍有自动字段未完成 · 1 项待处理')
})

test('coverage pending never counts user-only fields as automatic failures', () => {
  assert.equal(coveragePending(coverage()), 1)
  assert.equal(coveragePending(coverage({ needsUser: 9 })), 1)
})
