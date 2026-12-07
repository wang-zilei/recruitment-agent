/** Validate that the importable Web fixture covers every resume field and is safe to load. */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { repeatableKeys } from '@recruitment/contracts'
import { fieldCatalog, formatValue, getProfileValue } from '@recruitment/profile'
import { parseBackup } from '../src/lib/storage'
import { fullCoverageBackup } from '../../tests/support/fullProfile'

const fixturePath = fileURLToPath(new URL('../../fixtures/full-profile.acceptance.backup.json', import.meta.url))

test('full-profile Web fixture is current and covers every field catalog path', async () => {
  const text = await readFile(fixturePath, 'utf8')
  assert.deepEqual(JSON.parse(text), fullCoverageBackup())
  const backup = parseBackup(text)
  const profile = backup.resumes[0].profile
  for (const group of repeatableKeys) assert.ok(profile[group].length >= 3, `${group}: expected at least 3 records`)
  for (const field of fieldCatalog) {
    const group = field.path.match(/^(\w+)\[\]\./)?.[1]
    const count = group ? profile[group as keyof ProfileCollections].length : 1
    for (let index = 0; index < count; index++) {
      assert.notEqual(formatValue(getProfileValue(profile, field.path, index)).trim(), '', field.path)
    }
  }
  assert.match(profile.papers[0].publishedAt, /^\d{4}-\d{2}-\d{2}$/)
  assert.match(profile.papers.at(-1)!.publishedAt, /^\d{4}-\d{2}$/)
  assert.match(profile.languages[0].certificateDate, /^\d{4}-\d{2}$/)
  assert.deepEqual(profile.confirmedAbsences, [])
})

type ProfileCollections = {
  education: unknown[]
  work: unknown[]
  internships: unknown[]
  projects: unknown[]
  campusActivities: unknown[]
  papers: unknown[]
  patents: unknown[]
  certificates: unknown[]
  languages: unknown[]
  portfolio: unknown[]
  awards: unknown[]
}
