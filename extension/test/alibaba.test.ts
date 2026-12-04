/** Covers the Alibaba FillPlan allowlist and structure-only snapshot boundary. */
import assert from 'node:assert/strict'
import test from 'node:test'
import { educationSchema, fieldSnapshotSchema, fillPlanSchema, pageSnapshotSchema } from '@recruitment/contracts'
import { emptyProfile } from '@recruitment/profile'
import { alibabaSiteAdapter } from '../src/sites/alibaba'

const page = {
  platform: 'alibaba', hostname: 'campus-talent.alibaba.com', title: '阿里巴巴校园招聘',
  url: 'https://campus-talent.alibaba.com/personal/resume',
}

function native(sectionId: string, id: string, label: string, controlType = 'text', controlSignals: string[] = []) {
  return fieldSnapshotSchema.parse({
    fieldId: `alibaba:${sectionId}:${id}`, sectionId, name: id, label, controlType,
    evidence: { labelSource: 'native_label', labelCandidates: [{ source: 'native_label', text: label }], controlSignals, confidence: 1 },
  })
}

function snapshot(fields: unknown[], url = page.url) {
  return pageSnapshotSchema.parse({
    snapshotVersion: 1, capturedAt: '2026-12-04', page: { ...page, url }, fields, sections: [], repeatableGroups: [],
  })
}

function profile() {
  const facts = emptyProfile()
  Object.assign(facts.basic, { fullName: 'TEST_NAME', email: 'test@example.invalid', phone: 'TEST_PHONE' })
  facts.selfEvaluation = 'TEST_LINE_ONE\nTEST_LINE_TWO'
  facts.education = [educationSchema.parse({ id: 'TEST_EDU', college: 'TEST_COLLEGE', schoolLocation: {} })]
  return facts
}

test('Alibaba plans only exact allowlisted native text from the confirmed profile', () => {
  const plan = fillPlanSchema.parse(alibabaSiteAdapter.plan(snapshot([
    native('personalInfo', 'name', '姓名'),
    native('personalInfo', 'email', '邮箱'),
    native('other', 'otherInformation', '自我评价或其它补充信息', 'textarea'),
    native('educationInfo', 'tfitem_1.academy', '所在院系'),
    native('personalInfo', 'mobile', '手机', 'popup'),
    native('educationInfo', 'period', '时间', 'date_range'),
    native('other', 'fileMark', '简历附件', 'file'),
    native('other', 'consent', '声明或同意（需本人处理）', 'consent'),
  ]), profile()))
  assert.deepEqual(plan.actions.map(a => [a.type, a.source.type, a.source.path]), [
    ['set_text', 'profile', 'basic.fullName'], ['set_text', 'profile', 'basic.email'],
    ['set_text', 'profile', 'selfEvaluation'],
  ])
  assert.deepEqual(plan.manualFields.map(f => f.reason), [
    'unsupported_control', 'unsupported_control', 'unsupported_control', 'user_only_control', 'user_only_control',
  ])
  assert.equal(plan.recordTasks, undefined)
})

test('Alibaba preserves occupancy and rejects missing facts and incompatible evidence', () => {
  const data = profile()
  data.basic.email = ''
  const wrongLabel = native('other', 'otherInformation', '未标注控件', 'textarea')
  const plan = alibabaSiteAdapter.plan(snapshot([
    native('personalInfo', 'name', '姓名', 'text', ['alibaba:existing_value']),
    native('personalInfo', 'email', '邮箱'), wrongLabel,
  ]), data)
  assert.deepEqual(plan.actions, [])
  assert.deepEqual(plan.manualFields.map(f => f.reason), [
    'existing_value_preserved', 'missing_confirmed_fact', 'unsupported_control',
  ])
  const name = native('personalInfo', 'name', '姓名')
  assert.equal(alibabaSiteAdapter.plan(snapshot([name], 'https://example.invalid/personal/resume'), data).actions.length, 0)
  assert.equal(alibabaSiteAdapter.plan(snapshot([{ ...name, evidence: undefined }]), data).actions.length, 0)
})

test('Alibaba requires the exact origin and path, not a lookalike or a login page', () => {
  for (const URL of ['https://example.invalid/personal/resume', 'https://campus-talent.alibaba.com/login', page.url]) {
    const document = { nodeType: 9, URL, querySelectorAll: () => [] } as unknown as Document
    assert.equal(alibabaSiteAdapter.detect(document), false)
    assert.equal(alibabaSiteAdapter.capture(document).fields.length, 0)
  }
})
