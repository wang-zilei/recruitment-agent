/** Unit coverage for Feishu ATSX recognition, control classification and month-range planning. */
import test from 'node:test'
import assert from 'node:assert/strict'
import type { ScanRoot } from '../src/dom'
import type { PageSnapshot } from '@recruitment/contracts'
import { fieldSnapshotSchema } from '@recruitment/contracts'
import { resolveFormMapping, sameRankingBucket } from '@recruitment/profile'
import { classifyFeishuControl, detectFeishuPage, feishuOptionCandidates, normalizeFeishuCityName, sameFeishuOptionDisplay } from '../src/platforms/feishu'
import { planFeishu } from '../src/platforms/feishu/planner'
import { testProfile } from '../../tests/support/profile'

function fakeRoot(): ScanRoot {
  const document = {
    body: { classList: { contains: (name: string) => name === 'saas-career' } },
    querySelector: (selector: string) => selector === '.resumeEditForm-wrapper' ? {} : null,
  }
  return {
    matches: (selector: string) => selector === 'form.atsx-form',
    ownerDocument: document,
    querySelector: (selector: string) => selector.includes('resumeEditForm-basicInfoSection') ? {} : null,
    querySelectorAll: (selector: string) => selector === '.createFormSection-container'
      ? [{}, {}]
      : selector === '.atsx-form-item'
        ? [{}, {}, {}]
        : [],
  } as unknown as ScanRoot
}

function fakeItem(signals: Record<string, boolean>): HTMLElement {
  return {
    querySelector: (selector: string) => {
      if (selector === 'input[type="file"]') return signals.file ? {} : null
      if (selector === '.atsx-date-picker-period-month') return signals.period ? {} : null
      if (selector === '.atsx-date-picker') return signals.date ? { querySelector: () => ({ getAttribute: () => 'YYYY' }) } : null
      if (selector === '.atsx-radio-group') return signals.radio ? {} : null
      if (selector === '.atsx-checkbox-wrapper') return signals.checkbox ? {} : null
      if (selector === '.atsx-select') {
        return signals.select ? {
          matches: (candidate: string) => signals.autocomplete === true && candidate === '.atsx-select-combobox',
        } : null
      }
      if (selector === 'textarea.atsx-input') return signals.textarea ? {} : null
      if (selector === 'input.atsx-input:not([type="radio"]):not([type="checkbox"]):not([type="file"]),textarea.atsx-input') return signals.text ? {} : null
      if (selector === '.atsx-form-item-children') return signals.readonly ? {} : null
      return null
    },
    querySelectorAll: () => [],
  } as unknown as HTMLElement
}

test('Feishu detection requires ATSX form, career shell and field structure together', () => {
  assert.equal(detectFeishuPage(fakeRoot()), true)
  assert.equal(detectFeishuPage({ querySelector: () => null } as unknown as ScanRoot), false)
})

test('Feishu control classification follows observed ATSX structures', () => {
  assert.equal(classifyFeishuControl(fakeItem({ period: true }), '起止时间'), 'month_range')
  assert.equal(classifyFeishuControl(fakeItem({ date: true }), '获奖时间'), 'year')
  assert.equal(classifyFeishuControl(fakeItem({ select: true, autocomplete: true }), '学校名称'), 'autocomplete')
  assert.equal(classifyFeishuControl(fakeItem({ select: true }), '学历'), 'select')
  assert.equal(classifyFeishuControl(fakeItem({ textarea: true }), '描述'), 'textarea')
  assert.equal(classifyFeishuControl(fakeItem({ text: true }), '姓名'), 'text')
  assert.equal(classifyFeishuControl(fakeItem({ radio: true }), '推荐方式'), 'radio')
  assert.equal(classifyFeishuControl(fakeItem({ checkbox: true }), '没有工作经历'), 'checkbox')
  assert.equal(classifyFeishuControl(fakeItem({ file: true }), '附件简历'), 'file')
  assert.equal(classifyFeishuControl(fakeItem({ readonly: true }), '意向城市'), 'readonly')
  const monthPicker = {
    querySelector: (selector: string) => selector === '.atsx-date-picker'
      ? { querySelector: () => ({ getAttribute: () => 'YYYY-MM' }) }
      : null,
    querySelectorAll: () => [],
  } as unknown as HTMLElement
  assert.equal(classifyFeishuControl(monthPicker, '出生日期'), 'month')
})

test('Feishu platform mappings cover descriptive labels without guessing options', () => {
  const page = { url: 'https://tenant.jobs.feishu.cn/campus/resume/1/apply', hostname: 'tenant.jobs.feishu.cn', title: '申请', platform: 'feishu' as const }
  const field = { label: '作品链接', ariaLabel: '', name: 'works[0].link', controlType: 'text' as const }
  assert.equal(resolveFormMapping(page, field, 'portfolio').path, 'portfolio[].url')
  assert.equal(resolveFormMapping(page, { ...field, label: '获奖名称' }, 'awards').path, 'awards[].name')
  assert.equal(resolveFormMapping(page, { ...field, label: '精通程度' }, 'languages').path, 'languages[].proficiency')
  assert.equal(resolveFormMapping(page, { ...field, label: '国籍（地区）' }, 'basic').path, 'basic.nationality')
  assert.equal(resolveFormMapping(page, { ...field, label: '描述' }, 'work').path, 'work[].description')
})

test('Feishu planner encodes ongoing work as 至今 and never invents an education end date', () => {
  const groupId = 'feishu:projects'
  const period = fieldSnapshotSchema.parse({
    fieldId: 'project-period',
    sectionId: groupId,
    recordIndex: 0,
    label: '起止时间',
    controlType: 'date_range',
    adapterId: 'feishu',
  })
  const snapshot: PageSnapshot = {
    snapshotVersion: 1,
    capturedAt: new Date(0).toISOString(),
    page: { url: 'https://tenant.jobs.feishu.cn/apply', title: '申请', hostname: 'tenant.jobs.feishu.cn', platform: 'feishu' },
    sections: [{ sectionId: groupId, label: '项目经历', canonicalGroup: 'projects' }],
    fields: [period],
    repeatableGroups: [{
      groupId,
      sectionId: groupId,
      label: '项目经历',
      canonicalGroup: 'projects',
      recordCount: 1,
      addButtonId: `${groupId}:add`,
      records: [{ recordIndex: 0, gateFieldId: null, gateState: 'unset', detailFieldIds: [period.fieldId] }],
    }],
    iframes: [],
  }
  const profile = testProfile()
  profile.projects[0].end = ''
  const ongoing = planFeishu(snapshot, profile)
  assert.deepEqual(ongoing.actions.find(action => action.fieldId === 'project-period')?.value, ['2025-03', '至今'])

  profile.projects[0].start = '2025-03-01'
  profile.projects[0].end = '2025-09-30'
  const fullDate = planFeishu(snapshot, profile)
  assert.deepEqual(fullDate.actions.find(action => action.fieldId === 'project-period')?.value, ['2025-03', '2025-09'])

  const educationId = 'feishu:education'
  const educationPeriod = fieldSnapshotSchema.parse({
    fieldId: 'education-period',
    sectionId: educationId,
    recordIndex: 0,
    label: '起止时间',
    controlType: 'date_range',
    adapterId: 'feishu',
  })
  profile.education[0].end = ''
  const educationSnapshot: PageSnapshot = {
    ...snapshot,
    sections: [{ sectionId: educationId, label: '教育经历', canonicalGroup: 'education' }],
    fields: [educationPeriod],
    repeatableGroups: [],
  }
  const education = planFeishu(educationSnapshot, profile)
  assert.equal(education.actions.some(action => action.fieldId === 'education-period'), false)
  assert.equal(education.manualFields.find(field => field.fieldId === 'education-period')?.reason, 'missing_confirmed_fact')

  profile.projects[0].start = '2025-09'
  profile.projects[0].end = '2025-06'
  const reversed = planFeishu(snapshot, profile)
  assert.equal(reversed.actions.some(action => action.fieldId === 'project-period'), false)
  assert.equal(reversed.manualFields.find(field => field.fieldId === 'project-period')?.reason, 'invalid_date_range')
})

test('Feishu planner reduces a confirmed award date to the year-only control', () => {
  const awardField = fieldSnapshotSchema.parse({
    fieldId: 'award-date',
    sectionId: 'feishu:awards',
    recordIndex: 0,
    label: '获奖时间',
    controlType: 'month',
    placeholder: 'YYYY',
    adapterId: 'feishu',
  })
  const snapshot: PageSnapshot = {
    snapshotVersion: 1,
    capturedAt: new Date(0).toISOString(),
    page: { url: 'https://tenant.jobs.feishu.cn/apply', title: '申请', hostname: 'tenant.jobs.feishu.cn', platform: 'feishu' },
    sections: [{ sectionId: 'feishu:awards', label: '获奖', canonicalGroup: 'awards' }],
    fields: [awardField],
    repeatableGroups: [],
    iframes: [],
  }
  const profile = testProfile()
  profile.awards[0].date = '2024-10-31'
  const plan = planFeishu(snapshot, profile)
  assert.equal(plan.actions.find(action => action.fieldId === 'award-date')?.value, '2024')
})

test('Feishu planner maps observed label hints, city tree and section-specific descriptions', () => {
  const fields = [
    fieldSnapshotSchema.parse({ fieldId: 'city', sectionId: 'feishu:basic', recordIndex: 0, label: '所在地点', name: 'current_city', controlType: 'select', required: true, adapterId: 'feishu' }),
    fieldSnapshotSchema.parse({ fieldId: 'native', sectionId: 'feishu:basic', recordIndex: 0, label: '籍贯（填写格式：xx省xx市）', controlType: 'text', required: true, adapterId: 'feishu' }),
    fieldSnapshotSchema.parse({ fieldId: 'current', sectionId: 'feishu:basic', recordIndex: 0, label: '目前所在地（填写格式：XX省XX市）', controlType: 'text', required: true, adapterId: 'feishu' }),
    fieldSnapshotSchema.parse({ fieldId: 'salary', sectionId: 'feishu:basic', recordIndex: 0, label: '要求待遇（年）', controlType: 'text', required: true, adapterId: 'feishu' }),
    fieldSnapshotSchema.parse({ fieldId: 'award-desc', sectionId: 'feishu:awards', recordIndex: 0, label: '描述', controlType: 'textarea', adapterId: 'feishu' }),
    fieldSnapshotSchema.parse({ fieldId: 'portfolio-desc', sectionId: 'feishu:portfolio', recordIndex: 0, label: '描述', controlType: 'textarea', adapterId: 'feishu' }),
  ]
  const snapshot: PageSnapshot = {
    snapshotVersion: 1,
    capturedAt: new Date(0).toISOString(),
    page: { url: 'https://tenant.jobs.feishu.cn/apply', title: '申请', hostname: 'tenant.jobs.feishu.cn', platform: 'feishu' },
    sections: [
      { sectionId: 'feishu:basic', label: '基本信息', canonicalGroup: 'basic' },
      { sectionId: 'feishu:awards', label: '获奖', canonicalGroup: 'awards' },
      { sectionId: 'feishu:portfolio', label: '作品', canonicalGroup: 'portfolio' },
    ],
    fields,
    repeatableGroups: [],
    iframes: [],
  }
  const profile = testProfile()
  profile.basic.nativePlace = { province: '江苏省', city: '南京市', district: '鼓楼区' }
  profile.awards[0].description = 'TEST_AWARD_DESCRIPTION'
  const plan = planFeishu(snapshot, profile)
  assert.equal(plan.actions.find(action => action.fieldId === 'city')?.value, '上海市')
  assert.equal(plan.actions.find(action => action.fieldId === 'city')?.source.path, 'basic.currentLocation.city')
  assert.equal(plan.actions.find(action => action.fieldId === 'native')?.value, '江苏省南京市')
  assert.equal(plan.actions.find(action => action.fieldId === 'current')?.value, '上海市')
  assert.equal(plan.actions.some(action => action.fieldId === 'salary'), false)
  assert.equal(plan.manualFields.find(field => field.fieldId === 'salary')?.reason, 'user_application_answer_required')
  assert.equal(plan.actions.find(action => action.fieldId === 'award-desc')?.value, 'TEST_AWARD_DESCRIPTION')
  assert.equal(plan.actions.some(action => action.fieldId === 'portfolio-desc'), false)
  assert.equal(plan.manualFields.find(field => field.fieldId === 'portfolio-desc')?.reason, 'missing_confirmed_fact')

  const withoutNativePlace = testProfile()
  const missing = planFeishu(snapshot, withoutNativePlace)
  assert.equal(missing.manualFields.find(field => field.fieldId === 'native')?.reason, 'missing_confirmed_fact')
})

test('Feishu select aliases and city normalization stay constrained to proven page semantics', () => {
  const proficiency = { sectionKey: 'languages' as const, label: '精通程度', controlType: 'select' as const, dataCy: 'language[0].proficiency' }
  assert.deepEqual(feishuOptionCandidates(proficiency, '熟练'), ['熟练', '商务会话'])
  assert.deepEqual(feishuOptionCandidates(proficiency, '精通'), ['精通', '无障碍沟通'])
  assert.deepEqual(feishuOptionCandidates(proficiency, '良好'), ['良好', '日常会话'])
  assert.deepEqual(feishuOptionCandidates(proficiency, '一般'), ['一般', '入门'])
  assert.equal(sameFeishuOptionDisplay(proficiency, '熟练', '商务会话', sameRankingBucket), true)

  const city = { sectionKey: 'basic' as const, label: '所在地点', controlType: 'select' as const, dataCy: 'current_city' }
  assert.deepEqual(feishuOptionCandidates(city, '上海市'), ['上海市', '上海'])
  assert.equal(normalizeFeishuCityName('上海市'), '上海')
  assert.equal(normalizeFeishuCityName('南京市'), '南京')
  assert.equal(sameFeishuOptionDisplay(city, '上海市', '上海', sameRankingBucket), true)
})
