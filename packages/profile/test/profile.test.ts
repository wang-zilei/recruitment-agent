/** 文件作用：标准资料模型，定义字段目录、重复记录和本地资料读取方法。 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { repeatableKeys, profileSchema } from '@recruitment/contracts'
import { clipboardEntries, emptyProfile, emptyRecord, getProfileValue, mergeAchievementsIntoDescription } from '../src/index'
import { testProfile } from '../../../tests/support/profile'
test('all repeated constructors satisfy the full profile schema', () => {
  for (const key of repeatableKeys) {
    const profile = emptyProfile()
    ;(profile[key] as unknown[]).push(emptyRecord(key))
    assert.equal(profileSchema.safeParse(profile).success, true, key)
  }
})
test('legacy achievements merge into description once and clear the field', () => {
  const profile = testProfile()
  profile.work[0].description = 'TEST_DESCRIPTION'
  profile.work[0].achievements = 'TEST_ACHIEVEMENTS'
  mergeAchievementsIntoDescription(profile)
  assert.equal(profile.work[0].description, 'TEST_DESCRIPTION\nTEST_ACHIEVEMENTS')
  assert.equal(profile.work[0].achievements, '')
  mergeAchievementsIntoDescription(profile)
  assert.equal(profile.work[0].description, 'TEST_DESCRIPTION\nTEST_ACHIEVEMENTS')
})
test('clipboard hides phone, email and birth date by default', () => {
  const entries = clipboardEntries(testProfile())
  assert.ok(entries.length > 0)
  assert.ok(!entries.some(entry => entry.sensitive))
  assert.ok(!entries.some(entry => ['basic.maritalStatus', 'basic.height', 'basic.weight'].includes(entry.path)))
  assert.ok(clipboardEntries(testProfile(), true).some(entry => entry.path === 'basic.phone'))
  assert.ok(clipboardEntries(testProfile(), true).some(entry => entry.path === 'basic.height'))
})
test('record indexing does not copy record zero to later records', () => {
  assert.equal(getProfileValue(testProfile(), 'education[].school', 1), 'TEST_SCHOOL_B')
  assert.equal(getProfileValue(testProfile(), 'education[].school', 2), undefined)
})
