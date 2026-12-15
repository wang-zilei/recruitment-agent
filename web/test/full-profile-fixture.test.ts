/** Validate that the importable Web fixture covers every resume field and is safe to load. */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { profileSchema, repeatableKeys } from '@recruitment/contracts'
import { fieldCatalog, formatValue, getProfileValue } from '@recruitment/profile'
import { parseBackup } from '../src/lib/storage'
import { fullCoverageBackup, fullCoverageProfile } from '../../tests/support/fullProfile'

const fixturePath = fileURLToPath(new URL('../../fixtures/full-profile.acceptance.backup.json', import.meta.url))
const metaText = /测试|示例|Mock|mock|Fixture|fixture|Demo|demo|自动化验收|用于验证/

function emptyValuePaths(value: unknown, path = ''): string[] {
  if (value === null || value === undefined) return [path]
  if (typeof value === 'string') return value.trim() ? [] : [path]
  if (Array.isArray(value)) return value.length ? value.flatMap((item, index) => emptyValuePaths(item, `${path}[${index}]`)) : [path]
  if (typeof value === 'object') return Object.entries(value).flatMap(([key, child]) => emptyValuePaths(child, path ? `${path}.${key}` : key))
  return []
}

test('full-profile Web fixture is current and covers every field catalog path', async () => {
  const text = await readFile(fixturePath, 'utf8')
  assert.deepEqual(JSON.parse(text), fullCoverageBackup())
  const rawProfile = profileSchema.parse(fullCoverageProfile())
  assert.deepEqual(emptyValuePaths(rawProfile, 'profile').filter(path => path !== 'profile.confirmedAbsences'), [])
  for (const group of ['work', 'internships', 'projects', 'campusActivities'] as const) {
    for (const [index, record] of rawProfile[group].entries()) {
      assert.ok(record.description.trim().length >= 70, `${group}[${index}].description should be detailed`)
      assert.ok(record.achievements.trim().length >= 30, `${group}[${index}].achievements should be detailed`)
    }
  }
  assert.doesNotMatch(JSON.stringify(fullCoverageBackup()), metaText)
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
  for (const group of ['work', 'internships', 'projects', 'campusActivities'] as const) {
    for (const [index, record] of profile[group].entries()) {
      assert.ok(record.description.includes(rawProfile[group][index].achievements), `${group}[${index}].achievements should remain in description after import`)
    }
  }
  for (const paper of profile.papers) assert.match(paper.publishedAt, /^\d{4}-\d{2}-\d{2}$/)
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
