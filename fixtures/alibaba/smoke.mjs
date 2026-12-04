/** Run the adapter against the synthetic fixture in ego-browser, never against production. */
const { readFileSync } = await import('node:fs')
const { execFileSync } = await import('node:child_process')
const repo = '/Users/admin/Documents/ChatGPT/recruitment-agent'
const bundle = execFileSync(`${repo}/node_modules/.bin/esbuild`, [
  'extension/src/sites/alibaba/index.ts', '--bundle', '--format=iife', '--global-name=AlibabaFixture',
], { cwd: repo, encoding: 'utf8' })
const html = readFileSync(`${repo}/fixtures/alibaba/application.html`, 'utf8')
const name = 'Alibaba isolated synthetic form regression'
const existing = (await listTaskSpaces()).find(space => space.name === name)
if (existing && existing.ownership !== 'agent') throw new Error('fixture_space_user_controlled')
const task = await taskSpace(existing?.id ?? name)
const page = task.page('p1')
console.log({ spaceId: task.spaceId, tab: page.label })
await page.goto(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`)

console.log(await page.evaluate(async (bundle) => {
  if (location.protocol !== 'data:') throw new Error('local_fixture_required')
  const { alibabaSiteAdapter: adapter } = new Function(`${bundle}\nreturn AlibabaFixture;`)()
  const rootAt = url => new Proxy(document, { get(target, key) {
    if (key === 'URL') return url
    const value = Reflect.get(target, key, target)
    return typeof value === 'function' ? value.bind(target) : value
  } })
  const root = rootAt('https://campus-talent.alibaba.com/personal/resume')
  const fresh = () => new AbortController().signal
  const assert = (ok, name) => { if (!ok) throw new Error(name) }
  const profile = {
    basic: { fullName: 'TEST_NAME', email: 'test@example.invalid' },
    selfEvaluation: 'TEST_LINE_ONE\nTEST_LINE_TWO',
  }
  let safetyActions = 0
  document.addEventListener('click', () => safetyActions++)
  document.addEventListener('submit', event => { event.preventDefault(); safetyActions++ })
  const snapshot = adapter.capture(root)
  const plan = adapter.plan(snapshot, profile)
  assert(adapter.detect(root), 'detected')
  assert(!adapter.detect(rootAt('https://example.invalid/personal/resume')), 'reject_wrong_origin')
  assert(!adapter.detect(rootAt('https://campus-talent.alibaba.com/login')), 'reject_wrong_path')
  assert(snapshot.fields.length === 13 && plan.actions.length === 3 && plan.manualFields.length === 10, 'field_coverage')
  assert(snapshot.fields.every(f => f.currentValue === '' && f.options.length === 0), 'structure_only')
  assert(snapshot.fields.filter(f => f.controlType === 'date_range').length === 1, 'date_range_deduped')
  assert(snapshot.fields.filter(f => f.label === '手机').length === 1, 'phone_deduped')
  assert(snapshot.fields.filter(f => f.controlType === 'file').length === 1, 'attachment_deduped')

  const [name, email] = plan.actions
  const nameInput = document.getElementById('name')
  nameInput.maxLength = 4
  const tooLong = await adapter.execute(root, name, fresh())
  assert(tooLong.reason === 'unsupported_control' && nameInput.value === '', 'maxlength_guard')
  nameInput.maxLength = 524288
  for (const action of plan.actions) {
    const result = await adapter.execute(root, action, fresh())
    assert(result.status === 'filled' && result.verified && adapter.verify(root, action), 'exact_readback')
  }
  assert(!adapter.plan(adapter.capture(root), profile).actions.length, 'occupied_not_planned')
  nameInput.value = 'TEST_HAND_EDIT'
  const preserve = await adapter.execute(root, name, fresh())
  assert(preserve.reason === 'existing_value_preserved' && nameInput.value === 'TEST_HAND_EDIT', 'late_existing_preserved')

  const emailInput = document.getElementById('email')
  emailInput.value = ''
  emailInput.oninput = () => { emailInput.value = '' }
  const rejected = await adapter.execute(root, email, fresh())
  assert(rejected.reason === 'readback_mismatch:restored' && emailInput.value === '', 'failed_reverted')
  emailInput.oninput = () => { emailInput.value = 'TEST_UNCERTAIN' }
  const blocked = await adapter.execute(root, email, fresh())
  assert(blocked.status === 'blocked' && emailInput.value === 'TEST_UNCERTAIN', 'uncertain_value_not_erased')
  emailInput.oninput = null
  emailInput.value = ''
  emailInput.oninput = () => {
    const replacement = emailInput.cloneNode()
    replacement.value = 'TEST_RETAINED'
    emailInput.replaceWith(replacement)
  }
  const retained = await adapter.execute(root, email, fresh())
  assert(retained.status === 'blocked' && document.getElementById('email').value === 'TEST_RETAINED', 'retained_node_not_erased')
  const currentEmail = document.getElementById('email')
  currentEmail.oninput = null
  currentEmail.value = ''
  const controller = new AbortController()
  currentEmail.addEventListener('input', () => controller.abort(), { once: true })
  const cancelled = await adapter.execute(root, email, controller.signal)
  assert(cancelled.reason === 'operation_cancelled:restored' && document.getElementById('email').value === '', 'cancel_rollback')

  nameInput.after(nameInput.cloneNode())
  assert(!adapter.verify(root, name), 'duplicate_id_rejected')
  assert((await adapter.execute(root, name, fresh())).reason === 'unsafe_or_unavailable_control', 'no_write_on_duplicate')

  const mixedTemplate = document.getElementById('mixed-mode')
  document.querySelector('.resume-form').replaceWith(mixedTemplate.content.cloneNode(true))
  const mixed = adapter.capture(root)
  const mixedPlan = adapter.plan(mixed, profile)
  const expected = {
    personalInfo: ['姓名:readonly', '手机:readonly', '未标注控件:readonly', '未标注控件:readonly'],
    educationInfo: ['所在院系:text', '时间:date_range', '导师:readonly'],
    experienceInfo: ['时间:date_range', '至今:checkbox', '工作描述:readonly'],
    other: ['简历附件:file', '简历附件:file', '自我评价或其它补充信息:readonly', '声明或同意（需本人处理）:consent', '声明或同意（需本人处理）:consent'],
  }
  for (const [section, fields] of Object.entries(expected)) {
    const actual = mixed.fields.filter(f => f.sectionId === section).map(f => `${f.label}:${f.controlType}`)
    assert(JSON.stringify(actual.sort()) === JSON.stringify(fields.sort()), `mixed_rows:${section}`)
  }
  assert(mixed.fields.length === 15 && new Set(mixed.fields.map(f => f.fieldId)).size === 15, 'mixed_unique_field_coverage')
  const preview = mixed.fields.filter(f => f.evidence?.controlSignals.includes('preview_readonly'))
  assert(preview.length === 11 && preview.every(f => !f.editable), 'mixed_previews_are_readonly')
  assert(mixedPlan.actions.length === 0 && mixedPlan.manualFields.length === 15, 'mixed_all_rows_accounted')
  assert(!JSON.stringify(mixed).includes('TEST_PRIVATE_'), 'mixed_no_preview_or_label_values')
  assert(mixed.fields.every(f => f.currentValue === '' && f.options.length === 0), 'mixed_structure_only')
  assert(safetyActions === 0, 'no_click_or_submit')
  return { captured: snapshot.fields.length, filled: plan.actions.length, manual: plan.manualFields.length, mixed: mixed.fields.length, mixedManual: mixedPlan.manualFields.length, safetyActions }
}, bundle))
