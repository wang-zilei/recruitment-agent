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
  const { RecruitmentRuntime } = await import(modules + 'extension/src/runtime.ts')
  const { PageCapture } = await import(modules + 'extension/src/capture.ts')
  const { FormExecutor } = await import(modules + 'extension/src/executor.ts')
  const { planOffline } = await import(modules + 'extension/src/planner.ts')
  const { testProfile } = await import(modules + 'tests/support/profile.ts')
  const capture = new PageCapture(document.body)
  const initial = capture.capture()
  const profile = testProfile()
  profile.basic.nativePlace = { province: 'TEST_PROVINCE', city: 'TEST_CITY', district: 'TEST_DISTRICT' }
  profile.projects[0].end = '至今'
  const runtime = new RecruitmentRuntime(document.body, { loadWorkspace: async () => ({ resumes: [{ id: 'test', name: 'TEST_RESUME', profile, revision: 1, updatedAt: '' }], activeResumeId: 'test', installId: 'test', connected: false, offline: true }), selectResume: async () => {}, learning: async () => ({ pending: false }), saveLog: async () => {} })
  await runtime.init()
  const state = await runtime.startFill()
  const snapshot = runtime.capture()
  const repeats = state.results.filter(result => result.reason === 'record_count_increased' || result.label?.startsWith('是否有'))
  const results = state.results
  const plan = planOffline(snapshot, profile)
  const field = label => [...document.querySelectorAll('.apply-field-test')].find(row => row.querySelector(':scope > .title-test')?.textContent?.trim() === label)
  const recordDates = selector => [...document.querySelectorAll(selector)].map(record => [...record.querySelectorAll('[data-date-part] .sd-Input-display-value-test')].map(item => item.textContent.trim()))
  await runtime.destroy()
  return {
    platform: snapshot.page.platform,
    initialFields: initial.fields.length,
    fields: snapshot.fields.map(field => ({ label: field.label, type: field.controlType })),
    groups: snapshot.repeatableGroups.map(group => ({ key: group.canonicalGroup, count: group.recordCount })),
    repeats,
    actions: plan.actions.filter(action => !action.purpose && action.type !== 'add_record').map(action => action.type),
    results,
    values: {
      name: document.querySelector('[placeholder="姓名"]').value,
      gender: field('性别').querySelector('.sd-Input-display-value-test').textContent.trim(),
      nativePlace: field('籍贯').querySelector('.sd-Input-tag-container-test').textContent.trim(),
      email: document.querySelector('[placeholder="邮箱"]').value,
      schools: [...document.querySelectorAll('[data-nav-id="block-educationInfo"] .record')].map(record => record.querySelector('[placeholder="输入学校"]').value),
      majors: [...document.querySelectorAll('[data-nav-id="block-educationInfo"] .record')].map(record => record.querySelector('[placeholder="输入专业"]').value),
      educationDates: recordDates('[data-nav-id="block-educationInfo"] .record'),
      internshipDates: recordDates('[data-nav-id="block-practiceInfo"] .record'),
      projectDates: recordDates('[data-nav-id="block-projectInfo"] .record'),
    },
    gates: [...document.querySelectorAll('.bool_info-test .sd-Input-display-value-test')].map(item => item.textContent.trim()),
    visibleDetails: [...document.querySelectorAll('.record-details-test')].filter(item => !item.hidden).length,
    visibleMenus: [...document.querySelectorAll('.sd-Select-menu-test')].filter(item => !item.closest('[hidden]')).length,
  }
}, modules)
assert.equal(moka.platform, 'moka')
assert.equal(moka.initialFields, 7)
assert.equal(moka.fields.filter(field => field.label === '性别').length, 1)
assert.equal(moka.fields.filter(field => field.label.startsWith('是否有')).length, 4)
assert.equal(moka.groups.find(group => group.key === 'education')?.count, 2)
assert.equal(moka.groups.find(group => group.key === 'internships')?.count, 1)
assert.equal(moka.groups.find(group => group.key === 'projects')?.count, 1)
assert.equal(moka.repeats.filter(result => result.reason === 'record_count_increased').length, 1)
assert.equal(moka.repeats.filter(result => result.reason === 'verified' && result.label?.startsWith('是否有')).length, 4)
assert.equal(moka.repeats.some(result => result.reason === 'extra_records_manual'), false)
assert.equal(moka.actions.filter(type => type === 'set_date_range').length, 4)
assert.equal(moka.results.length, moka.actions.length + 5)
assert.equal(moka.results.every(result => result.status === 'filled'), true)
assert.equal(moka.values.name, 'TEST_NAME')
assert.equal(moka.values.gender, '女')
assert.equal(moka.values.email, 'test@example.invalid')
assert.equal(moka.values.nativePlace, 'TEST_PROVINCE / TEST_CITY / TEST_DISTRICT')
assert.deepEqual(moka.values.schools, ['TEST_SCHOOL_A', 'TEST_SCHOOL_B'])
assert.deepEqual(moka.values.majors, ['TEST_MAJOR', 'TEST_MAJOR'])
assert.deepEqual(moka.values.educationDates, [['2019', '09', '2023', '06'], ['2023', '09', '2026', '06']])
assert.deepEqual(moka.values.internshipDates, [['2023', '07', '2023', '12']])
assert.deepEqual(moka.values.projectDates, [['2025', '03', '至今', '']])
assert.deepEqual(moka.gates, ['是', '是', '是', '是'])
assert.equal(moka.visibleDetails, 4)
assert.equal(moka.visibleMenus, 0)
await page.goto('http://127.0.0.1:5186/fixtures/platform-adapters.html?mode=moka')
const emptyMoka = await page.evaluate(async modules => {
  const { PageCapture } = await import(modules + 'extension/src/capture.ts')
  const { RecruitmentRuntime } = await import(modules + 'extension/src/runtime.ts')
  const { emptyProfile } = await import(modules + 'packages/profile/src/index.ts')
  const capture = new PageCapture(document.body)
  const profile = emptyProfile()
  const runtime = new RecruitmentRuntime(document.body, { loadWorkspace: async () => ({ resumes: [{ id: 'test', name: 'TEST_RESUME', profile, revision: 1, updatedAt: '' }], activeResumeId: 'test', installId: 'test', connected: false, offline: true }), selectResume: async () => {}, learning: async () => ({ pending: false }), saveLog: async () => {} })
  await runtime.init()
  const state = await runtime.startFill()
  const results = state.results.filter(result => result.label?.startsWith('是否有'))
  const snapshot = capture.capture()
  await runtime.destroy()
  return {
    groups: snapshot.repeatableGroups.map(group => ({ key: group.canonicalGroup, count: group.recordCount })),
    results,
    gates: [...document.querySelectorAll('.bool_info-test .sd-Input-display-value-test')].map(item => item.textContent.trim()),
    visibleDetails: [...document.querySelectorAll('.record-details-test')].filter(item => !item.hidden).length,
  }
}, modules)
assert.deepEqual(emptyMoka.groups.map(group => group.count), [1, 1, 1])
assert.equal(emptyMoka.results.filter(result => result.reason === 'record_count_increased').length, 0)
assert.equal(emptyMoka.results.every(result => result.status === 'filled' && result.reason === 'verified'), true)
assert.deepEqual(emptyMoka.gates, ['否', '否', '否'])
assert.equal(emptyMoka.visibleDetails, 0)
console.log(JSON.stringify({ beisen, dayee, moka }, null, 2))
console.log(JSON.stringify({ emptyMoka }, null, 2))
console.log('Platform fixture regression passed: Moka gates, exact menus, date ranges, popup closure, repeat add and readback')
