/** Browser-level regression for the isolated Feishu ATSX adapter using a synthetic fixture. */
const assert = (await import('node:assert/strict')).default
const spaces = await listTaskSpaces()
const existing = spaces.find(space => space.name === '招聘 Agent Feishu 脱敏表单验收')
if (existing && existing.ownership !== 'agent') throw new Error('验收空间已交给用户，停止自动化。')
const task = await taskSpace(existing ? existing.id : '招聘 Agent Feishu 脱敏表单验收')
const page = task.page('p1')
const modules = '/@fs/Users/admin/Documents/ChatGPT/recruitment-agent/'
const fixtureUrl = 'http://127.0.0.1:5186/fixtures/feishu/application.html'

await page.goto(fixtureUrl)
await page.waitForFunction(() => window.FeishuFixtureReady === true, undefined, { timeout: 10000 })
await page.evaluate(async modules => {
  const { RecruitmentRuntime } = await import(`${modules}extension/src/runtime.ts`)
  const { testProfile } = await import(`${modules}tests/support/profile.ts`)
  window.__feishuRun = { done: false }
  void (async () => {
    const profile = testProfile()
    profile.basic.nationality = '中国'
    profile.projects[0].end = ''
    profile.awards[0].date = '2025-06-15'
    const runtime = new RecruitmentRuntime(document.querySelector('form.atsx-form'), {
      loadWorkspace: async () => ({
        resumes: [{ id: 'test', name: 'TEST_RESUME', profile, revision: 1, updatedAt: '' }],
        activeResumeId: 'test',
        installId: 'test',
        connected: false,
        offline: true,
      }),
      selectResume: async () => {},
      saveLog: async () => {},
    })
    await runtime.init()
    const initial = runtime.capture()
    const state = await runtime.startFill()
    const final = runtime.capture()
    const recordValues = selector => [...document.querySelectorAll(selector)].map(record => ({
      text: [...record.querySelectorAll('input.atsx-input,textarea.atsx-input')].map(input => input.value),
      selects: [...record.querySelectorAll('.atsx-select-selection-selected-value')].map(item => item.textContent.trim()),
      periods: [...record.querySelectorAll('.atsx-date-picker-period-month')].map(item => item.textContent.replace(/\s+/g, ' ').trim()),
    }))
    const output = {
      status: state.status,
      summary: state.summary,
      failed: state.results.filter(item => item.status === 'failed'),
      fills: state.results.filter(item => item.status === 'filled').length,
      additions: state.results.filter(item => item.reason === 'record_count_increased').length,
      initialGroups: initial.repeatableGroups.map(group => ({ key: group.canonicalGroup, count: group.recordCount })),
      groups: final.repeatableGroups.map(group => ({ key: group.canonicalGroup, count: group.recordCount })),
      values: {
        name: document.querySelector('#name')?.value,
        email: document.querySelector('#email')?.value,
        nationality: document.querySelector('#nationalityId .atsx-select-selection-selected-value')?.textContent?.trim(),
        education: recordValues('.resumeEditForm-education .resumeEditForm-item'),
        work: recordValues('.resumeEditForm-career .resumeEditForm-item'),
        internships: recordValues('.resumeEditForm-internship .resumeEditForm-item'),
        projects: recordValues('.resumeEditForm-project .resumeEditForm-item'),
        portfolio: recordValues('.resumeEditForm-work .resumeEditForm-item'),
        awards: recordValues('.resumeEditForm-award .resumeEditForm-item'),
        languages: recordValues('.resumeEditForm-language .resumeEditForm-item'),
        selfEvaluation: document.querySelector('#selfEvaluation')?.value,
      },
      projectUntilNow: document.querySelector('.resumeEditForm-project .atsx-date-picker-period-month-label-toToday')?.textContent?.trim(),
      popups: [...document.querySelectorAll('.atsx-select-dropdown,.atsx-date-picker-dropdown')].filter(node => !!node.getClientRects().length).length,
      audit: window.FeishuFixtureAudit,
    }
    await runtime.destroy()
    window.__feishuRun = { done: true, result: output }
  })().catch(error => {
    window.__feishuRun = { done: true, error: error instanceof Error ? error.stack || error.message : String(error) }
  })
}, modules)
await page.waitForFunction(() => window.__feishuRun?.done === true, undefined, { timeout: 60000 })
const run = await page.evaluate(() => window.__feishuRun)
if (run.error) throw new Error(run.error)
const result = run.result

console.log(JSON.stringify(result, null, 2))
assert.equal(result.status, 'closed')
assert.equal(result.summary.failed, 0)
assert.deepEqual(result.failed, [])
assert.ok(result.fills >= 20, `expected at least 20 verified fills, got ${result.fills}`)
assert.equal(result.additions, 7)
assert.deepEqual(result.groups, [
  { key: 'education', count: 2 },
  { key: 'work', count: 1 },
  { key: 'internships', count: 1 },
  { key: 'projects', count: 1 },
  { key: 'portfolio', count: 1 },
  { key: 'awards', count: 1 },
  { key: 'languages', count: 1 },
])
assert.equal(result.values.name, 'TEST_NAME')
assert.equal(result.values.email, 'test@example.invalid')
assert.equal(result.values.nationality, '中国')
assert.equal(result.values.education.length, 2)
assert.deepEqual(result.values.education.map(item => item.selects[0]), ['TEST_SCHOOL_A', 'TEST_SCHOOL_B'])
assert.deepEqual(result.values.education.map(item => item.text[0]), ['TEST_MAJOR', 'TEST_MAJOR'])
assert.equal(result.values.work[0].text[0], 'TEST_COMPANY')
assert.equal(result.values.internships[0].text[0], 'TEST_ORGANIZATION')
assert.equal(result.values.projects[0].text[0], 'TEST_PROJECT')
assert.equal(result.values.portfolio[0].text[0], 'https://example.invalid/portfolio')
assert.equal(result.values.awards[0].text[0], 'TEST_AWARD')
assert.equal(result.values.awards[0].text[1], '2025')
assert.deepEqual(result.values.languages[0].selects, ['英语', '熟练'])
assert.equal(result.values.selfEvaluation, 'TEST_SELF_EVALUATION')
assert.equal(result.projectUntilNow, '至今')
assert.equal(result.popups, 0)
assert.equal(result.audit.added, 7)
assert.equal(result.audit.years, 1)
assert.equal(result.audit.uploads + result.audit.saves + result.audit.submits, 0)

console.log('Feishu fixture regression passed: detection, ATSX controls, 至今, repeat additions and readback')

await page.goto(`${fixtureUrl}?failEndDate=1`)
await page.waitForFunction(() => window.FeishuFixtureReady === true, undefined, { timeout: 10000 })
await page.evaluate(async modules => {
  const { fillFeishuField, resolveFeishuField } = await import(`${modules}extension/src/platforms/feishu/index.ts`)
  const root = document.querySelector('form.atsx-form')
  const binding = resolveFeishuField(root, {
    fieldKey: 'feishu:education:0:0:起止时间',
    sectionKey: 'education',
    recordIndex: 0,
    label: '起止时间',
    occurrence: 0,
  })
  if (!binding) throw new Error('Feishu rollback fixture binding not found')
  const outcome = await fillFeishuField(binding, ['2019-09', '2023-06'])
  const labelText = selector => document.querySelector(selector)?.textContent?.replace(/\s+/g, ' ').trim() || ''
  window.__feishuRollback = {
    outcome,
    begin: labelText('[data-cy="education[0].periodInputBegin"]'),
    end: labelText('[data-cy="education[0].periodInputEnd"]'),
    dateRanges: window.FeishuFixtureAudit.dateRanges,
    popups: [...document.querySelectorAll('.atsx-date-picker-dropdown')].filter(node => !!node.getClientRects().length).length,
  }
}, modules)
const rollback = await page.evaluate(() => window.__feishuRollback)
console.log(JSON.stringify(rollback, null, 2))
assert.equal(rollback.outcome.status, 'failed')
assert.equal(rollback.outcome.reason, 'date_range_readback_mismatch')
assert.equal(rollback.begin, 'YYYY - MM')
assert.equal(rollback.end, 'YYYY - MM')
assert.equal(rollback.dateRanges, 0)
assert.equal(rollback.popups, 0)
console.log('Feishu rollback regression passed: failed end month restored an empty period')

await page.goto(`${fixtureUrl}?dateObstruction=internal`)
await page.waitForFunction(() => window.FeishuFixtureReady === true, undefined, { timeout: 10000 })
await page.evaluate(async modules => {
  const { fillFeishuField, resolveFeishuField } = await import(`${modules}extension/src/platforms/feishu/index.ts`)
  const root = document.querySelector('form.atsx-form')
  const binding = resolveFeishuField(root, {
    fieldKey: 'feishu:education:0:0:起止时间',
    sectionKey: 'education',
    recordIndex: 0,
    label: '起止时间',
    occurrence: 0,
  })
  if (!binding) throw new Error('Feishu internal obstruction fixture binding not found')
  window.__feishuInternalObstruction = await fillFeishuField(binding, ['2019-09', '2023-06'])
}, modules)
const internalObstruction = await page.evaluate(() => window.__feishuInternalObstruction)
console.log(JSON.stringify(internalObstruction, null, 2))
assert.equal(internalObstruction.status, 'filled')
assert.equal(internalObstruction.verified, true)
console.log('Feishu internal span regression passed: same-surface hit accepted')

await page.goto(`${fixtureUrl}?dateObstruction=external`)
await page.waitForFunction(() => window.FeishuFixtureReady === true, undefined, { timeout: 10000 })
await page.evaluate(async modules => {
  const { fillFeishuField, resolveFeishuField } = await import(`${modules}extension/src/platforms/feishu/index.ts`)
  const root = document.querySelector('form.atsx-form')
  const binding = resolveFeishuField(root, {
    fieldKey: 'feishu:education:0:0:起止时间',
    sectionKey: 'education',
    recordIndex: 0,
    label: '起止时间',
    occurrence: 0,
  })
  if (!binding) throw new Error('Feishu external obstruction fixture binding not found')
  window.__feishuExternalObstruction = await fillFeishuField(binding, ['2019-09', '2023-06'])
}, modules)
const externalObstruction = await page.evaluate(() => window.__feishuExternalObstruction)
assert.equal(externalObstruction.status, 'failed')
assert.equal(externalObstruction.reason, 'control_obstructed:span:period_begin_trigger')
console.log('Feishu external span regression passed: field failed without page-level block')

await page.goto(`${fixtureUrl}?dateObstruction=external`)
await page.waitForFunction(() => window.FeishuFixtureReady === true, undefined, { timeout: 10000 })
await page.evaluate(async modules => {
  const { RecruitmentRuntime } = await import(`${modules}extension/src/runtime.ts`)
  const { testProfile } = await import(`${modules}tests/support/profile.ts`)
  const profile = testProfile()
  const runtime = new RecruitmentRuntime(document.querySelector('form.atsx-form'), {
    loadWorkspace: async () => ({
      resumes: [{ id: 'test', name: 'TEST_RESUME', profile, revision: 1, updatedAt: '' }],
      activeResumeId: 'test',
      installId: 'test',
      connected: false,
      offline: true,
    }),
    selectResume: async () => {},
    saveLog: async () => {},
  })
  await runtime.init()
  const state = await runtime.startFill()
  window.__feishuObstructionRuntime = {
    status: state.status,
    summary: state.summary,
    failed: state.results.filter(item => item.status === 'failed').map(item => ({ label: item.label, reason: item.reason })),
    added: state.results.filter(item => item.reason === 'record_count_increased').length,
  }
  await runtime.destroy()
}, modules)
const obstructionRuntime = await page.evaluate(() => window.__feishuObstructionRuntime)
assert.equal(obstructionRuntime.status, 'closed')
assert.ok(obstructionRuntime.summary.failed >= 1)
assert.ok(obstructionRuntime.failed.some(item => item.reason.includes('control_obstructed:span')))
assert.ok(obstructionRuntime.added >= 1)
console.log('Feishu obstruction runtime passed: field failed and later records still ran')

await page.goto(fixtureUrl)
await page.waitForFunction(() => window.FeishuFixtureReady === true, undefined, { timeout: 10000 })
await page.evaluate(async modules => {
  const { RecruitmentRuntime } = await import(`${modules}extension/src/runtime.ts`)
  const { testProfile } = await import(`${modules}tests/support/profile.ts`)
  const profile = testProfile()
  const baseInternship = profile.internships[0]
  profile.education = []
  profile.work = []
  profile.projects = []
  profile.portfolio = []
  profile.awards = []
  profile.languages = []
  profile.selfEvaluation = ''
  profile.internships = ['A', 'B', 'C'].map((suffix, index) => ({
    ...baseInternship,
    id: `future-intern-${index}`,
    organization: `TEST_INTERN_${suffix}`,
    start: '2027-07',
    end: '2027-11',
  }))
  const runtime = new RecruitmentRuntime(document.querySelector('form.atsx-form'), {
    loadWorkspace: async () => ({
      resumes: [{ id: 'test', name: 'TEST_RESUME', profile, revision: 1, updatedAt: '' }],
      activeResumeId: 'test',
      installId: 'test',
      connected: false,
      offline: true,
    }),
    selectResume: async () => {},
    saveLog: async () => {},
  })
  await runtime.init()
  const state = await runtime.startFill()
  const final = runtime.capture()
  window.__feishuFutureInternships = {
    status: state.status,
    summary: state.summary,
    internshipResults: state.results
      .filter(item => item.label === '公司名称' || item.label === '起止时间')
      .map(item => ({ label: item.label, status: item.status, reason: item.reason })),
    additions: state.results.filter(item => item.reason === 'record_count_increased').length,
    internshipCount: final.repeatableGroups.find(group => group.canonicalGroup === 'internships')?.recordCount,
  }
  await runtime.destroy()
}, modules)
const futureInternships = await page.evaluate(() => window.__feishuFutureInternships)
assert.equal(futureInternships.status, 'closed')
assert.equal(futureInternships.internshipCount, 3)
assert.ok(futureInternships.additions >= 3)
assert.ok(futureInternships.internshipResults.some(item => item.reason === 'period_option_not_found:2027'))
console.log('Feishu future-year internship regression passed: all repeat records added despite unavailable start year')
