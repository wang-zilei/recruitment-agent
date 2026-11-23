/** Browser-level checks of independently implemented platform mechanisms using synthetic pages only. */
const assert = (await import('node:assert/strict')).default
const spaces = await listTaskSpaces()
const existing = spaces.find(space => space.name === '招聘 Agent 本地 Demo 验收')
if (existing && existing.ownership !== 'agent') throw new Error('验收空间已交给用户，停止自动化。')
const task = await taskSpace(existing ? existing.id : '招聘 Agent 本地 Demo 验收')
const page = task.page('p1')
const modules = '/@fs/Users/admin/Documents/ChatGPT/recruitment-agent/'
console.log({ spaceId: task.spaceId })
await page.goto('http://127.0.0.1:5186/fixtures/platform-adapters.html?mode=beisen')
const beisen = await page.evaluate(async modules => {
  const { PageCapture } = await import(modules + 'extension/src/capture.ts')
  const { FormExecutor } = await import(modules + 'extension/src/executor.ts')
  const { planOffline } = await import(modules + 'extension/src/planner.ts')
  const { testProfile } = await import(modules + 'tests/support/profile.ts')
  const capture = new PageCapture(document.body)
  const snapshot = capture.capture()
  const results = await new FormExecutor(capture).execute(planOffline(snapshot, testProfile()))
  return { platform: snapshot.page.platform, fields: snapshot.fields.length, results, value: document.querySelector('.phoenix-select').getAttribute('aria-valuetext'), staleClicks: window.AdapterAudit.staleClicks }
}, modules)
assert.equal(beisen.platform, 'beisen')
assert.equal(beisen.fields, 1)
assert.equal(beisen.results.length, 1)
assert.equal(beisen.results[0].verified, true)
assert.equal(beisen.value, '女')
assert.equal(beisen.staleClicks, 0)
await page.goto('http://127.0.0.1:5186/fixtures/platform-adapters.html?mode=dayee')
const dayee = await page.evaluate(async modules => {
  const { PageCapture } = await import(modules + 'extension/src/capture.ts')
  const { FormExecutor } = await import(modules + 'extension/src/executor.ts')
  const { planOffline } = await import(modules + 'extension/src/planner.ts')
  const { testProfile } = await import(modules + 'tests/support/profile.ts')
  const capture = new PageCapture(document.body)
  const snapshot = capture.capture()
  const plan = planOffline(snapshot, testProfile())
  const results = await new FormExecutor(capture).execute(plan)
  return { platform: snapshot.page.platform, adapter: snapshot.fields[0]?.adapterId, results, value: document.querySelector('.ant-input').value, confirms: window.AdapterAudit.dictionaryConfirms, context: plan.actions[0]?.selectionContext }
}, modules)
assert.equal(dayee.platform, 'dayee')
assert.equal(dayee.adapter, 'dayee-dictionary')
assert.equal(dayee.results[0]?.verified, true)
assert.equal(dayee.value, 'TEST_SCHOOL_A')
assert.equal(dayee.confirms, 1)
assert.equal(dayee.context.educationLevel, '本科')
await page.goto('http://127.0.0.1:5186/fixtures/platform-adapters.html?mode=moka')
const moka = await page.evaluate(async modules => {
  const { PageCapture } = await import(modules + 'extension/src/capture.ts')
  const { FormExecutor } = await import(modules + 'extension/src/executor.ts')
  const { planOffline } = await import(modules + 'extension/src/planner.ts')
  const { testProfile } = await import(modules + 'tests/support/profile.ts')
  const capture = new PageCapture(document.body)
  const initial = capture.capture()
  const profile = testProfile()
  const executor = new FormExecutor(capture)
  const repeats = await executor.ensureRecords(profile)
  const snapshot = capture.capture()
  const plan = planOffline(snapshot, profile)
  const results = await executor.execute(plan)
  return {
    platform: snapshot.page.platform,
    initialFields: initial.fields.length,
    fields: snapshot.fields.map(field => ({ label: field.label, type: field.controlType })),
    repeats,
    actions: plan.actions.map(action => action.type),
    results,
    values: {
      name: document.querySelector('[placeholder="姓名"]').value,
      gender: document.querySelector('.sd-Input-display-value-test').textContent,
      email: document.querySelector('[placeholder="邮箱"]').value,
      schools: [...document.querySelectorAll('.record')].map(record => record.querySelector('[placeholder="学校名称"]').value),
    },
  }
}, modules)
assert.equal(moka.platform, 'moka')
assert.equal(moka.initialFields, 5)
assert.equal(moka.fields.filter(field => field.label === '性别').length, 1)
assert.equal(moka.repeats[0]?.verified, true)
assert.equal(moka.actions.every(type => type !== 'set_date_range'), true)
assert.equal(moka.results.length, moka.actions.length)
assert.equal(moka.results.every(result => result.status === 'filled'), true)
assert.equal(moka.values.name, 'TEST_NAME')
assert.equal(moka.values.gender, '女')
assert.equal(moka.values.email, 'test@example.invalid')
assert.deepEqual(moka.values.schools, ['TEST_SCHOOL_A', 'TEST_SCHOOL_B'])
console.log(JSON.stringify({ beisen, dayee, moka }, null, 2))
console.log('Platform fixture regression passed: Moka shell dedupe, text writes, menu selection, repeat add and readback')
