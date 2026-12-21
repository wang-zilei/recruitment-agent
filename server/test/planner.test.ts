/** 验证非通用 ATS 计划保留真实选项命中层级，并复用连续排名档位规则。 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { analyze, plan } from '../src/planner.js'
import { testProfile } from '../../tests/support/profile'
import { field, snapshot } from './helpers.js'

test('通用计划默认按记录序号替换旧值，不触碰多余记录、无来源或只读字段', () => {
  const profile = testProfile()
  const page = snapshot([
    ...[0, 1, 2].map(recordIndex => field(`school-${recordIndex}`, '毕业院校', { sectionId: 'education', recordIndex, occupied: true })),
    field('file', '附件', { occupied: true, controlType: 'file' }),
    field('readonly', '姓名', { occupied: true, editable: false }),
    field('birth', '出生日期', { occupied: true, controlType: 'date' }),
  ])
  page.page.platform = 'generic'
  page.sections.push({ sectionId: 'education', label: '教育经历', canonicalGroup: 'education' })
  page.repeatableGroups.push({ groupId: 'education', sectionId: 'education', canonicalGroup: 'education', label: '教育经历', recordCount: 3, addButtonId: 'add' })
  const result = plan(page, analyze(page), profile, '')
  assert.deepEqual(result.actions.map(item => [item.fieldId, item.value]), [['school-0', 'TEST_SCHOOL_A'], ['school-1', 'TEST_SCHOOL_B'], ['birth', '2000-06-12']])
  assert.deepEqual(result.manualFields.map(item => [item.fieldId, item.reason]), [['school-2', 'missing_confirmed_fact'], ['file', 'user_only_control'], ['readonly', 'user_only_control']])
})

function mokaRankingSnapshot(options: Array<{ label: string }>) {
  const page = snapshot([field('rank', '专业成绩排名', {
    sectionId: 'education', recordIndex: 0, controlType: 'search_select',
    options: options.map((option, index) => ({ id: `o${index}`, label: option.label, value: option.label })),
  })])
  page.page.platform = 'moka'
  page.sections.push({ sectionId: 'education', label: '教育经历', canonicalGroup: 'education' })
  return page
}

test('Moka 排名按页面覆盖档位保守归并且记录 normalized', () => {
  const page = mokaRankingSnapshot([{ label: 'TOP10%' }, { label: 'TOP20%' }, { label: '其他' }])
  const profile = testProfile()
  profile.education[0].majorRanking = '前15%'
  const action = plan(page, analyze(page), profile, '', 'rules').actions.find(item => item.fieldId === 'rank')
  assert.equal(action?.value, 'TOP20%')
  assert.equal(action?.mappingTier, 'normalized')
})

test('Moka 排名超过最高档只在页面显式提供其他时落到 fallback_other', () => {
  const profile = testProfile()
  profile.education[0].majorRanking = '前60%'
  const withOtherPage = mokaRankingSnapshot([{ label: 'TOP10%' }, { label: 'TOP20%' }, { label: '其他' }])
  const withOther = plan(withOtherPage, analyze(withOtherPage), profile, '', 'rules')
  const otherAction = withOther.actions.find(item => item.fieldId === 'rank')
  assert.equal(otherAction?.value, '其他')
  assert.equal(otherAction?.mappingTier, 'fallback_other')
  const noOther = mokaRankingSnapshot([{ label: 'TOP10%' }, { label: 'TOP20%' }])
  const without = plan(noOther, analyze(noOther), profile, '', 'rules')
  assert.deepEqual(without.manualFields.map(item => item.reason), ['option_not_found'])
})

test('排名超过最高档时只有下拉框可以兜底其他，单选必须转人工', () => {
  const page = mokaRankingSnapshot([{ label: 'TOP10%' }, { label: '其他' }])
  page.fields[0].controlType = 'radio'
  const profile = testProfile()
  profile.education[0].majorRanking = '前60%'
  const result = plan(page, analyze(page), profile, '', 'rules')
  assert.equal(result.actions.some(item => item.fieldId === 'rank'), false)
  assert.equal(result.manualFields.find(item => item.fieldId === 'rank')?.reason, 'option_not_found')
})

test('非严格路径的模糊命中保留层级、实际得分和冠亚差', () => {
  const page = snapshot([field('industry', '行业', {
    sectionId: 'work', recordIndex: 0, controlType: 'select',
    options: [{ id: 'swe', label: '软件工程', value: 'swe' }, { id: 'net', label: '网络工程', value: 'net' }],
  })])
  page.page.platform = 'moka'
  page.sections.push({ sectionId: 'work', label: '工作经历', canonicalGroup: 'work' })
  const profile = testProfile()
  profile.work[0].industry = '软件工程学'
  const action = plan(page, analyze(page), profile, '', 'rules').actions.find(item => item.fieldId === 'industry')
  assert.equal(action?.value, 'swe')
  assert.equal(action?.mappingTier, 'fuzzy')
  assert.equal(action?.matchScore, 0.9)
  assert.equal(action?.matchMargin, 0.9)
})

test('非通用下拉的 mappingTier 来自原始确认值，不被改写后的页面值覆盖成 exact', () => {
  const page = snapshot([field('politics', '政治面貌', {
    controlType: 'radio',
    options: [{ id: 'cpc', label: '中国共产党党员', value: 'cpc' }],
  })])
  page.page.platform = 'moka'
  const profile = testProfile()
  profile.basic.politicalStatus = '中共党员'
  const action = plan(page, analyze(page), profile, '', 'rules').actions[0]
  assert.equal(action?.value, 'cpc')
  assert.equal(action?.mappingTier, 'normalized')
})
