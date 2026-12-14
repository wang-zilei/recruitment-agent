/** Run the adapter against the synthetic fixture in ego-browser, never against production. */
const { readFileSync } = await import('node:fs')
const { execFileSync } = await import('node:child_process')
const repo = '/Users/admin/Documents/ChatGPT/recruitment-agent'
const bundle = execFileSync(`${repo}/node_modules/.bin/esbuild`, [
  'extension/src/sites/alibaba/index.ts', '--bundle', '--format=iife', '--global-name=AlibabaFixture',
], { cwd: repo, encoding: 'utf8' })
const html = readFileSync(`${repo}/fixtures/alibaba/application.html`, 'utf8')
const script = readFileSync(`${repo}/fixtures/alibaba/alibaba-fixture.js`, 'utf8')
// data: 页面不能加载相对脚本，弹层与日期面板的行为模拟必须内联。
const page = html.replace('<script src="alibaba-fixture.js"></script>', () => `<script>${script}</script>`)
const name = 'Alibaba isolated synthetic form regression'
const existing = (await listTaskSpaces()).find(space => space.name === name)
if (existing && existing.ownership !== 'agent') throw new Error('fixture_space_user_controlled')
const task = await taskSpace(existing?.id ?? name)
const target = task.page('p1')
console.log({ spaceId: task.spaceId, tab: target.label })
await target.goto(`data:text/html;charset=utf-8,${encodeURIComponent(page)}`)

console.log(await target.evaluate(async ({ bundle, facts, mixedFacts }) => {
  if (location.protocol !== 'data:') throw new Error('local_fixture_required')
  const { alibabaSiteAdapter: adapter } = new Function(`${bundle}\nreturn AlibabaFixture;`)()
  const rootAt = url => new Proxy(document, { get(key, prop) {
    if (prop === 'URL') return url
    const value = Reflect.get(key, prop, key)
    return typeof value === 'function' ? value.bind(key) : value
  } })
  const root = rootAt('https://campus-talent.alibaba.com/personal/resume')
  const fresh = () => new AbortController().signal
  const assert = (ok, label) => { if (!ok) throw new Error(label) }

  let unsafeClicks = 0
  let submits = 0
  document.addEventListener('click', event => {
    const node = event.target
    if (node.closest?.('.resume-footer, button[type="submit"], input[type="file"], .table-field-buttons')) unsafeClicks++
  })
  document.addEventListener('submit', event => { event.preventDefault(); submits++ })

  const snapshot = adapter.capture(root)
  const plan = adapter.plan(snapshot, facts)
  assert(adapter.detect(root), 'detected')
  assert(!adapter.detect(rootAt('https://example.invalid/personal/resume')), 'reject_wrong_origin')
  assert(!adapter.detect(rootAt('https://campus-talent.alibaba.com/login')), 'reject_wrong_path')
  assert(snapshot.fields.length === 44 && plan.actions.length === 24 && plan.manualFields.length === 0, 'field_coverage')
  assert(snapshot.fields.every(field => field.currentValue === ''), 'structure_only_values')
  assert(snapshot.fields.every(field => field.options.length === 0 || field.controlType === 'select'), 'options_only_for_static_selects')
  assert(snapshot.fields.filter(field => field.controlType === 'date_range').length === 2, 'date_range_deduped')
  assert(snapshot.fields.filter(field => field.label === '手机').length === 1, 'phone_deduped')
  assert(snapshot.fields.filter(field => field.controlType === 'file').length === 2, 'attachment_deduped')
  assert(snapshot.fields.filter(field => field.label === '等级').every(field => !field.editable), 'derived_level_not_editable')

  const nameAction = plan.actions.find(action => action.fieldId === 'alibaba:personalInfo:name')
  const nameInput = document.getElementById('name')
  nameInput.maxLength = 4
  const tooLong = await adapter.execute(root, nameAction, fresh())
  assert(tooLong.reason === 'unsupported_control' && nameInput.value === '', 'maxlength_guard')
  nameInput.maxLength = 524288
  for (const action of plan.actions) {
    const result = await adapter.execute(root, action, fresh())
    assert(result.status === 'filled' && result.verified && adapter.verify(root, action), `exact_readback:${action.fieldId}`)
  }
  assert(!adapter.plan(adapter.capture(root), facts).actions.length, 'occupied_not_planned')

  nameInput.value = 'TEST_HAND_EDIT'
  const preserve = await adapter.execute(root, nameAction, fresh())
  assert(preserve.reason === 'existing_value_preserved' && nameInput.value === 'TEST_HAND_EDIT', 'late_existing_preserved')

  const emailAction = plan.actions.find(action => action.fieldId === 'alibaba:personalInfo:email')
  const emailInput = document.getElementById('email')
  emailInput.value = ''
  emailInput.oninput = () => { emailInput.value = '' }
  const rejected = await adapter.execute(root, emailAction, fresh())
  assert(rejected.reason === 'readback_mismatch:restored' && emailInput.value === '', 'failed_reverted')
  emailInput.oninput = () => { emailInput.value = 'TEST_UNCERTAIN' }
  const blocked = await adapter.execute(root, emailAction, fresh())
  assert(blocked.status === 'blocked' && emailInput.value === 'TEST_UNCERTAIN', 'uncertain_value_not_erased')
  emailInput.oninput = null
  emailInput.value = ''
  emailInput.oninput = () => {
    const replacement = emailInput.cloneNode()
    replacement.value = 'TEST_RETAINED'
    emailInput.replaceWith(replacement)
  }
  const retained = await adapter.execute(root, emailAction, fresh())
  assert(retained.status === 'blocked' && document.getElementById('email').value === 'TEST_RETAINED', 'retained_node_not_erased')
  const currentEmail = document.getElementById('email')
  currentEmail.oninput = null
  currentEmail.value = ''
  const controller = new AbortController()
  currentEmail.addEventListener('input', () => controller.abort(), { once: true })
  const cancelled = await adapter.execute(root, emailAction, controller.signal)
  assert(cancelled.reason === 'operation_cancelled:restored' && document.getElementById('email').value === '', 'cancel_rollback')

  nameInput.after(nameInput.cloneNode())
  assert(!adapter.verify(root, nameAction), 'duplicate_id_rejected')
  assert((await adapter.execute(root, nameAction, fresh())).reason === 'unsafe_or_unavailable_control', 'no_write_on_duplicate')

  const mixedTemplate = document.getElementById('mixed-mode')
  document.querySelector('.resume-form').replaceWith(mixedTemplate.content.cloneNode(true))
  const mixed = adapter.capture(root)
  const mixedPlan = adapter.plan(mixed, mixedFacts)
  assert(mixed.fields.length === mixedPlan.actions.length + mixedPlan.manualFields.length, 'mixed_all_rows_accounted')
  assert(new Set(mixed.fields.map(field => field.fieldId)).size === mixed.fields.length, 'mixed_unique_field_coverage')
  const previews = mixed.fields.filter(field => field.evidence?.controlSignals.includes('preview_readonly'))
  assert(previews.length > 0 && previews.every(field => !field.editable), 'mixed_previews_are_readonly')
  assert(mixed.fields.filter(field => field.controlType === 'consent').length === 2, 'mixed_consent_rows')
  assert(mixed.fields.filter(field => field.sectionId === 'educationInfo').some(field => field.label === '所在院系' && field.controlType === 'text'), 'mixed_live_row_kept')
  assert(mixed.fields.filter(field => field.label === '时间').length === 2, 'mixed_range_rows')
  assert(mixed.fields.every(field => field.currentValue === '' && field.options.length === 0), 'mixed_structure_only')
  assert(!JSON.stringify(mixed).includes('TEST_PRIVATE_'), 'mixed_no_preview_or_label_values')
  assert(unsafeClicks === 0 && submits === 0, 'no_unsafe_click_or_submit')
  return {
    captured: snapshot.fields.length, filled: plan.actions.length, manual: plan.fields?.length ?? plan.manualFields.length,
    mixed: mixed.fields.length, mixedPreviews: previews.length, unsafeClicks, submits,
  }
}, { bundle, facts: {
  basic: { fullName: 'TEST_NAME', email: 'test@example.invalid', phone: '+86 13800000000', nationality: '中国大陆', nativePlace: {}, currentLocation: {} },
  education: [{ id: 'E', school: '清华大学', college: 'TEST_COLLEGE', level: '本科', major: '计算机科学与技术', majorCategory: '计算机类', tutorName: 'TEST_TUTOR', gpa: '3.9', start: '2022-09-01', end: '2026-06-30', schoolLocation: { province: '北京', city: '北京市', district: '' }, researchDirection: '机器学习', academicDegree: '', degree: '', studyMode: '', isHighestDegree: '', ranking: '', classRanking: '', majorRanking: '', studyLength: '', schoolType: '', courses: '' }],
  work: [], internships: [{ id: 'I', organization: 'TEST_COMPANY', role: 'TEST_ROLE', description: 'TEST_DESCRIPTION', start: '2025-07-01', end: '', department: '', industry: '', location: '', achievements: '' }],
  projects: [], campusActivities: [],
  papers: [{ id: 'P', title: '', authorOrder: '一作/共一', publishedAt: '', venue: 'CVPR（IEEE/CVF Computer Vision and Pattern Recognition Conference）', isCoreJournal: '', details: '' }],
  patents: [], certificates: [],
  languages: [{ id: 'L', name: '英语', proficiency: '熟练', listeningSpeaking: '', readingWriting: '', certificate: '', certificateDate: '', score: '' }],
  portfolio: [], awards: [], selfEvaluation: 'TEST_LINE_ONE\nTEST_LINE_TWO', confirmedAbsences: [],
}, mixedFacts: {
  basic: { fullName: 'TEST_NAME', email: 'test@example.invalid', nativePlace: {}, currentLocation: {} },
  education: [], work: [], internships: [], projects: [], campusActivities: [], papers: [], patents: [], certificates: [], languages: [], portfolio: [], awards: [],
  selfEvaluation: 'TEST_LINE_ONE\nTEST_LINE_TWO', confirmedAbsences: [],
} }))
await task.finish({ keep: [] })
