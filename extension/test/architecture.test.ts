/** Guard the platform boundary: shared capture/execution must not absorb ATS-specific behavior. */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const source = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')

test('shared capture and executor contain no Moka-specific behavior', () => {
  const capture = source('../src/capture.ts')
  const executor = source('../src/executor.ts')
  const runtime = source('../src/runtime.ts')
  for (const token of ['mokaDateGroup', 'mokaLabel', 'mokaControlType', '[class*="sd-']) {
    assert.equal(capture.includes(token), false, `capture.ts still contains ${token}`)
    assert.equal(executor.includes(token), false, `executor.ts still contains ${token}`)
  }
  assert.equal(runtime.includes("platform === 'moka'"), false)
  assert.equal(runtime.includes("snapshot.page.platform === 'moka'"), false)
})

test('Moka adapter owns its detection, capture and Sugar control surfaces', () => {
  const capture = source('../src/platforms/moka/capture.ts')
  const controls = source('../src/platforms/moka/controls.ts')
  assert.match(capture, /platform: 'moka'/)
  assert.match(capture, /dateGroup: mokaDateGroup/)
  assert.match(controls, /isSugarDropdown/)
  assert.match(controls, /optionClickTarget/)
})
