/** Run the adapter against the synthetic fixture in ego-browser, never against production. */
const { readFileSync } = await import('node:fs')
const { execFileSync } = await import('node:child_process')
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
  assert(plan.actions.length === 3 && plan.actions.length + plan.manualFields.length === snapshot.fields.length, 'field_coverage')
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
  document.getElementById('email').oninput = null
  document.getElementById('email').value = ''
  const controller = new AbortController()
  emailInput.addEventListener('input', () => controller.abort(), { once: true })
  const cancelled = await adapter.execute(root, email, controller.signal)
  assert(cancelled.reason === 'operation_cancelled:restored' && emailInput.value === '', 'cancel_rollback')

  nameInput.after(nameInput.cloneNode())
  assert(!adapter.verify(root, name), 'duplicate_id_rejected')
  assert((await adapter.execute(root, name, fresh())).reason === 'unsafe_or_unavailable_control', 'no_write_on_duplicate')
  assert(safetyActions === 0, 'no_click_or_submit')
  return { captured: snapshot.fields.length, filled: plan.actions.length, manual: plan.manualFields.length, safetyActions }
}, bundle))
