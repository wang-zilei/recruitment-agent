/** Check least-privilege access reuse without browser permission prompts. */
import test from 'node:test'
import assert from 'node:assert/strict'
import { startAuthorizedPage } from '../src/pageAccess'

test('existing current-page access never requests broad or additional permissions', async () => {
  const requested: unknown[] = []
  const api = { permissions: { request: async (input: unknown) => { requested.push(input); return true } } } as unknown as typeof chrome
  await startAuthorizedPage(api, async () => {})
  assert.deepEqual(requested, [])
})

test('missing access requests only the active origin once and then retries', async () => {
  const requested: unknown[] = []
  let calls = 0
  const api = { tabs: { query: async () => [{ url: 'https://jobs.example.test/apply?private=discard' }] }, permissions: { contains: async () => false, request: async (input: unknown) => { requested.push(input); return true } } } as unknown as typeof chrome
  await startAuthorizedPage(api, async () => { if (++calls === 1) throw new Error('page_access_required') })
  assert.equal(calls, 2)
  assert.deepEqual(requested, [{ origins: ['https://jobs.example.test/*'] }])
})

test('permission denial never retries page execution', async () => {
  let calls = 0
  const api = { tabs: { query: async () => [{ url: 'https://jobs.example.test/' }] }, permissions: { contains: async () => false, request: async () => false } } as unknown as typeof chrome
  await assert.rejects(startAuthorizedPage(api, async () => { calls++; throw new Error('page_access_required') }), /page_permission_denied/)
  assert.equal(calls, 1)
})
