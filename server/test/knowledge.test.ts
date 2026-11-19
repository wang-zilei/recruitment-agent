/** 文件作用：服务端测试，使用测试占位值验证接口、状态机和安全边界。 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { cacheOptions, pruneOptions, CATALOG_VERSION, siteKnowledge, type OptionCacheEntry } from '../src/knowledge'
test('versioned knowledge contains allowlisted field aliases', () => {
  assert.equal(siteKnowledge.version, CATALOG_VERSION)
  assert.ok(siteKnowledge.aliases.some(item => item.path === 'education[].school'))
})
test('options cache excludes runtime IDs, separates sites and invalidates obsolete vocabulary', () => {
  const entries: OptionCacheEntry[] = []
  cacheOptions(entries, 'one.example', { label: '学历', controlType: 'select' }, [{ id: 'runtime-1', label: '本科', value: 'bachelor' }], 1000)
  cacheOptions(entries, 'two.example', { label: '学历', controlType: 'select' }, [{ id: 'runtime-2', label: '本科', value: 'bachelor' }], 1000)
  assert.equal(entries.length, 2)
  assert.ok(!JSON.stringify(entries).includes('runtime-'))
  assert.equal(pruneOptions(entries, 1001).length, 2)
  assert.equal(pruneOptions(entries, 1000 + 24 * 60 * 60 * 1000).length, 0)
  entries[0].catalogVersion = 'old'
  assert.equal(pruneOptions(entries, 1001).length, 1)
})
