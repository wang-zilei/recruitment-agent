/** Browser-level regression for the isolated Beisen repeat-record state machine and redraw readback. */
const assert = (await import('node:assert/strict')).default
const spaces = await listTaskSpaces()
const existing = spaces.find(space => space.name === '招聘 Agent 北森状态机验收')
if (existing && existing.ownership !== 'agent') throw new Error('验收空间已交给用户，停止自动化。')
const task = await taskSpace(existing ? existing.id : '招聘 Agent 北森状态机验收')
const page = task.page('p1')
const fixtureUrl = 'http://127.0.0.1:5186/fixtures/beisen/state-machine.html'
const modules = '/@fs/Users/admin/Documents/ChatGPT/recruitment-agent/'

await page.goto(fixtureUrl)
const normal = await page.evaluate(async ({ modules, fixtureUrl }) => {
  const { RecruitmentRuntime } = await import(modules + 'extension/src/runtime.ts')
  const { testProfile } = await import(modules + 'tests/support/profile.ts')
  const profile = testProfile()
  profile.basic.idNumber = 'TEST_ID_NUMBER'
  profile.internships.push({ ...profile.internships[0], id: 'test-intern-2', organization: 'TEST_ORGANIZATION_B' })
  profile.projects.push({ ...profile.projects[0], id: 'test-project-2', name: 'TEST_PROJECT_B' })
  const runtime = new RecruitmentRuntime(document.body, {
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
  const snapshot = runtime.capture()
  const sectionValues = label => {
    const heading = [...document.querySelectorAll('section > div:first-child')].find(item => item.textContent === label)
    return [...(heading?.parentElement?.querySelectorAll('.form input') || [])].map(input => input.value)
  }
  const output = {
    status: state.status,
    summary: state.summary,
    additions: state.results.filter(result => result.reason === 'record_count_increased').length,
    failed: state.results.filter(result => result.status === 'failed'),
    groups: snapshot.repeatableGroups.map(group => ({ key: group.canonicalGroup, count: group.recordCount })),
    idNumber: document.querySelector('#fixture_id_number').value,
    schools: sectionValues('教育经历'),
    organizations: sectionValues('实习经历'),
    projects: sectionValues('项目经历'),
    audit: window.BeisenFixtureAudit,
    url: location.origin + location.pathname,
  }
  await runtime.destroy()
  return output
}, { modules, fixtureUrl })

assert.equal(normal.status, 'closed')
assert.deepEqual(normal.summary, { filled: 10, failed: 0, manual: 0, skipped: 0 })
assert.equal(normal.additions, 3)
assert.deepEqual(normal.groups, [
  { key: 'education', count: 2 },
  { key: 'internships', count: 2 },
  { key: 'projects', count: 2 },
])
assert.equal(normal.idNumber, 'TEST_ID_NUMBER')
assert.deepEqual(normal.schools, ['TEST_SCHOOL_A', 'TEST_SCHOOL_B'])
assert.deepEqual(normal.organizations, ['TEST_ORGANIZATION', 'TEST_ORGANIZATION_B'])
assert.deepEqual(normal.projects, ['TEST_PROJECT', 'TEST_PROJECT_B'])
assert.equal(normal.audit.added, 3)

await page.goto(`${fixtureUrl}?idRedraw=delayed`)
const redraw = await page.evaluate(async modules => {
  const { RecruitmentRuntime } = await import(modules + 'extension/src/runtime.ts')
  const { testProfile } = await import(modules + 'tests/support/profile.ts')
  const profile = testProfile()
  profile.basic.idNumber = 'TEST_ID_NUMBER'
  profile.education = [profile.education[0]]
  const runtime = new RecruitmentRuntime(document.body, {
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
  const result = state.results.find(item => item.label === '证件号码')
  const output = {
    result,
    value: document.querySelector('#fixture_id_number').value,
    audit: window.BeisenFixtureAudit,
    search: location.search,
  }
  await runtime.destroy()
  return output
}, modules)

assert.equal(redraw.audit.idInvalidated, 1)
assert.equal(redraw.value, '')
assert.equal(redraw.result?.status, 'failed')
assert.equal(redraw.result?.reason, 'readback_lost_after_redraw')
assert.equal(redraw.result?.verified, false)

await page.goto(`${fixtureUrl}?add=noop`)
const unchanged = await page.evaluate(async modules => {
  const { RecruitmentRuntime } = await import(modules + 'extension/src/runtime.ts')
  const { testProfile } = await import(modules + 'tests/support/profile.ts')
  const profile = testProfile()
  profile.basic.idNumber = 'TEST_ID_NUMBER'
  profile.internships = [profile.internships[0]]
  profile.projects = [profile.projects[0]]
  const runtime = new RecruitmentRuntime(document.body, {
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
  const output = {
    summary: state.summary,
    addFailure: state.results.find(result => result.label === '新增教育经历'),
    educationResults: state.results.filter(result => result.fieldId.startsWith('beisen:education:')),
    groups: runtime.capture().repeatableGroups.map(group => ({ key: group.canonicalGroup, count: group.recordCount })),
    schools: [...document.querySelectorAll('section:nth-of-type(2) .form input')].map(input => input.value),
    audit: window.BeisenFixtureAudit,
  }
  await runtime.destroy()
  return output
}, modules)

assert.deepEqual(unchanged.summary, { filled: 4, failed: 1, manual: 0, skipped: 0 })
assert.equal(unchanged.addFailure?.status, 'failed')
assert.equal(unchanged.addFailure?.reason, 'record_count_unchanged')
assert.deepEqual(unchanged.educationResults.map(result => result.status), ['filled'])
assert.deepEqual(unchanged.groups, [
  { key: 'education', count: 1 },
  { key: 'internships', count: 1 },
  { key: 'projects', count: 1 },
])
assert.deepEqual(unchanged.schools, ['TEST_SCHOOL_A'])
assert.equal(unchanged.audit.added, 0)

console.log(JSON.stringify({ normal, redraw, unchanged }, null, 2))
console.log('Beisen fixture regression passed: repeat additions, delayed redraw rejection and unchanged-count failure')
