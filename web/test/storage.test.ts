/** 文件作用：网页端测试，使用测试占位值验证解析、存储、备份和连接。 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { testProfile } from '../../tests/support/profile'
import { createBackup, parseBackup, cloneAsNew, readDrafts, removeDraft, storeDraft } from '../src/lib/storage'
import type { Resume } from '@recruitment/contracts'

const resume: Resume = { id: 'test-resume', name: '脱敏验收', profile: testProfile(), revision: 1, updatedAt: '2026-10-11T00:00:00.000Z' }
test('confirmed-only backup roundtrips and contains no credentials or raw resume text', () => {
  const backup = createBackup([resume], resume.id)
  assert.deepEqual(parseBackup(JSON.stringify(backup)), backup)
  assert.deepEqual(Object.keys(backup), ['schemaVersion', 'exportedAt', 'resumes', 'activeResumeId'])
  assert.ok(!/token|apikey|rawresumetext/i.test(JSON.stringify(backup)))
})
test('backup validation rejects unknown versions, secret fields, duplicate IDs and invalid active selection', () => {
  const backup = createBackup([resume], resume.id)
  assert.throws(() => parseBackup('{broken'))
  assert.throws(() => parseBackup(JSON.stringify({ ...backup, schemaVersion: 2 })))
  assert.throws(() => parseBackup(JSON.stringify({ ...backup, token: 'synthetic-token' })))
  assert.throws(() => parseBackup(JSON.stringify({ ...backup, resumes: [resume, resume] })))
  assert.throws(() => parseBackup(JSON.stringify({ ...backup, activeResumeId: 'missing' })))
})
test('duplicated profiles receive new identities without changing the original', () => {
  const copy = cloneAsNew(resume)
  assert.notEqual(copy.id, resume.id)
  assert.notEqual(copy.profile.education[0].id, resume.profile.education[0].id)
  assert.equal(copy.profile.basic.fullName, resume.profile.basic.fullName)
  copy.profile.basic.fullName = '草稿'
  assert.equal(resume.profile.basic.fullName, 'TEST_NAME')
})
test('drafts remain scoped to each workspace and resume without mutating confirmed data', () => {
  const memory = new Map<string, string>()
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (key: string) => memory.get(key) ?? null, setItem: (key: string, value: string) => { memory.set(key, value) } } })
  try {
    const draft = cloneAsNew(resume)
    draft.profile.basic.fullName = '仅草稿'
    storeDraft('work-a', { resume: draft, baseRevision: null, savedAt: resume.updatedAt })
    assert.equal(readDrafts('work-a')[0].resume.profile.basic.fullName, '仅草稿')
    assert.equal(readDrafts('work-b').length, 0)
    assert.equal(resume.profile.basic.fullName, 'TEST_NAME')
    removeDraft('work-a', draft.id)
    assert.equal(readDrafts('work-a').length, 0)
  } finally {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous)
    else Reflect.deleteProperty(globalThis, 'localStorage')
  }
})

test('older backups retain ambiguous education facts without guessing new semantic fields', () => {
  const backup = JSON.parse(JSON.stringify(createBackup([resume], resume.id)))
  for (const record of backup.resumes[0].profile.education) {
    delete record.level; delete record.academicDegree; delete record.classRanking; delete record.majorRanking
    record.degree = '硕士'; record.ranking = '前10%'
  }
  const readback = parseBackup(JSON.stringify(backup)).resumes[0].profile.education[0]
  assert.equal(readback.degree, '硕士')
  assert.equal(readback.ranking, '前10%')
  assert.equal(readback.level, '')
  assert.equal(readback.academicDegree, '')
})
