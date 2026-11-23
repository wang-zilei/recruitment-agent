/** 文件作用：校验资料表单标准选项覆盖常用值和可扩展入口。 */
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  emergencyRelationshipOptions,
  idTypeOptions,
  majorCategoryOptions,
  nationalityOptions,
  rankingOptions,
  studyLengthOptions,
} from '../src/lib/profileOptions'

test('profile select options cover common applicant values without duplicates', () => {
  assert.ok(idTypeOptions.includes('居民身份证'))
  assert.ok(idTypeOptions.includes('护照'))
  assert.ok(emergencyRelationshipOptions.includes('父亲'))
  assert.ok(emergencyRelationshipOptions.includes('配偶'))
  assert.ok(studyLengthOptions.includes('4年'))
  assert.ok(rankingOptions.includes('前10%'))
  assert.ok(majorCategoryOptions.includes('计算机类'))
  assert.equal(nationalityOptions[0], '中国')
  assert.ok(nationalityOptions.includes('美国'))
  assert.equal(new Set(nationalityOptions).size, nationalityOptions.length)
})
