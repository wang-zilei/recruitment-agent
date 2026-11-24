/** 文件作用：校验资料表单标准选项覆盖常用值和可扩展入口。 */
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  awardTypeOptions,
  certificateTypeOptions,
  emergencyRelationshipOptions,
  idTypeOptions,
  inventorOrderOptions,
  majorCategoryOptions,
  maritalStatusOptions,
  nationalityOptions,
  patentTypeOptions,
  rankingOptions,
  skillOptions,
  studyModeOptions,
  studyLengthOptions,
} from '../src/lib/profileOptions'

test('profile select options cover common applicant values without duplicates', () => {
  assert.ok(idTypeOptions.includes('居民身份证'))
  assert.ok(idTypeOptions.includes('护照'))
  assert.ok(emergencyRelationshipOptions.includes('父亲'))
  assert.ok(emergencyRelationshipOptions.includes('配偶'))
  assert.deepEqual(maritalStatusOptions, ['未婚', '已婚', '离异', '丧偶', '其他', '不愿透露'])
  assert.ok(studyLengthOptions.includes('4年'))
  assert.ok(rankingOptions.includes('前10%'))
  assert.ok(studyModeOptions.includes('全日制（统招）'))
  assert.ok(studyModeOptions.includes('海外留学生'))
  assert.deepEqual(patentTypeOptions, ['发明专利', '实用新型专利', '外观设计专利', '软件著作权（软著）'])
  assert.ok(inventorOrderOptions.includes('共同第一发明人'))
  assert.ok(certificateTypeOptions.includes('执业资格'))
  assert.ok(awardTypeOptions.includes('竞赛奖项'))
  assert.ok(awardTypeOptions.includes('奖学金'))
  assert.ok(awardTypeOptions.includes('荣誉称号'))
  assert.ok(skillOptions.includes('需求分析'))
  assert.ok(skillOptions.includes('SQL'))
  assert.equal(new Set(skillOptions).size, skillOptions.length)
  assert.ok(majorCategoryOptions.includes('计算机类'))
  assert.equal(nationalityOptions[0], '中国')
  assert.ok(nationalityOptions.includes('美国'))
  assert.equal(new Set(nationalityOptions).size, nationalityOptions.length)
})
