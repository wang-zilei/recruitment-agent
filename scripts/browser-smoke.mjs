/** 文件作用：项目工具脚本，负责启动、构建、校验或运行自动化测试。 */
const assert = (await import('node:assert/strict')).default
const spaces = await listTaskSpaces()
const active = spaces.find(space => space.name === '招聘 Agent 本地 Demo 验收')
if (active && active.ownership !== 'agent') throw new Error('验收空间已交给用户。请先明确授权继续使用同一空间，不会新建空间绕过用户控制。')
const task = await taskSpace(active ? active.id : '招聘 Agent 本地 Demo 验收')
const page = task.page('p1')
const base = 'http://127.0.0.1:5186'
console.log({ spaceId: task.spaceId, page: page.label })
await page.goto(`${base}/fixtures/application.html`)
await page.waitForFunction(() => !!document.querySelector('iframe')?.contentDocument?.querySelector('textarea'), undefined, { timeout: 10000 })
const execution = await page.evaluate(async () => {
  const modules = '/@fs/Users/admin/Documents/ChatGPT/recruitment-agent/'
  const { PageCapture, readBinding } = await import(`${modules}extension/src/capture.ts`)
  const { FormExecutor } = await import(`${modules}extension/src/executor.ts`)
  const { LearningObserver } = await import(`${modules}extension/src/learning.ts`)
  const { testProfile } = await import(`${modules}tests/support/profile.ts`)
  const profile = testProfile(), capture = new PageCapture(document.body)
  const auth = await (await fetch('http://127.0.0.1:4318/v1/auth/anonymous', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).json()
  const api = async (path, body, token = auth.token, method = 'POST') => {
    const response = await fetch(`http://127.0.0.1:4318${path}`, { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) })
    if (!response.ok) throw new Error(`${method} ${path}: ${response.status}`)
    return response.json()
  }
  const resumeId = crypto.randomUUID()
  await api(`/v1/profiles/${resumeId}`, { id: resumeId, name: '浏览器自动回归脱敏简历', profile, revision: 1, updatedAt: new Date().toISOString() }, auth.token, 'PUT')
  const session = await api('/v1/sessions', { installId: 'browser-regression', extensionVersion: '0.1.0', hostname: location.hostname, pageUrl: location.href, company: 'TEST_COMPANY', position: '产品经理', resumeId })
  const path = `/v1/sessions/${session.sessionId}`
  const executor = new FormExecutor(capture, (fieldId, value, options) => api(`${path}/popup-decision`, { fieldId, value, options }, session.sessionToken))
  const additions = await executor.ensureRecords(profile)
  const snapshot = capture.capture()
  const model = await api(`${path}/analyze-page`, snapshot, session.sessionToken)
  const plan = await api(`${path}/build-plan`, { pageModel: model }, session.sessionToken)
  await api(`${path}/client-event`, { event: 'started' }, session.sessionToken)
  const results = await executor.execute(plan)
  const normalize = value => value.replace(/[\s/]/g, '')
  const badReadbacks = plan.actions.filter(action => {
    const binding = capture.resolve(action.fieldId)
    return !binding || normalize(readBinding(binding)) !== normalize(Array.isArray(action.value) ? action.value.join(' / ') : action.value)
  }).map(action => action.fieldId)
  await api(`${path}/client-event`, { event: 'filled', results }, session.sessionToken)
  let observed = 0, stageCalls = 0
  const observer = new LearningObserver(capture, resumeId, async () => { stageCalls++ }, async input => { await api(`${path}/learning-snapshot`, input, session.sessionToken) }, count => { observed = count })
  observer.start()
  window.Regression = { observer, api, profile, resumeId, auth, path, sort: value => JSON.stringify(value), info: () => ({ observed, stageCalls }) }
  return { fields: snapshot.fields.length, groups: snapshot.repeatableGroups.map(group => ({ key: group.canonicalGroup, count: group.recordCount })), actions: plan.actions.length, filled: results.filter(result => result.status === 'filled' && result.verified).length, failed: results.filter(result => result.status === 'failed'), manual: plan.manualFields.length, additions, badReadbacks, safe: window.FixtureAudit, unknownPreserved: document.querySelector('[name=workAuthorization]').value === 'TEST_EXISTING_VALUE', idEmpty: document.querySelector('[name=idNumber]').value === '', consentUnchecked: !document.querySelector('[name=consent]').checked }
})
assert.equal(execution.filled, execution.actions)
assert.equal(execution.actions, 48)
assert.equal(execution.manual, 8)
assert.equal(execution.groups.length, 8)
assert.equal(execution.groups.find(group => group.key === 'education').count, 2)
assert.deepEqual(execution.badReadbacks, [])
assert.deepEqual(execution.failed, [])
assert.equal(execution.safe.saves + execution.safe.submits + execution.safe.uploads, 0)
assert.equal(execution.unknownPreserved && execution.idEmpty && execution.consentUnchecked, true)
await page.selectOption('select[name=adjustment]', '是')
await page.waitForFunction(() => window.Regression.info().observed === 1, undefined, { timeout: 8000 })
const learning = await page.evaluate(async () => {
  const x = window.Regression
  const before = await x.api('/v1/memories', undefined, x.auth.token, 'GET')
  await x.observer.stop()
  const after = await x.api('/v1/workspace', undefined, x.auth.token, 'GET')
  const canonical = value => Array.isArray(value) ? value.map(canonical) : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, child]) => [key, canonical(child)])) : value
  return { before: before.candidates.length, after: after.candidates.length, pending: after.candidates[0]?.status, scope: after.candidates[0]?.scope, profileUnchanged: JSON.stringify(canonical(after.resumes[0].profile)) === JSON.stringify(canonical(x.profile)), status: after.sessions[0]?.status, ...x.info() }
})
assert.equal(learning.before, 0)
assert.equal(learning.after, 1)
assert.equal(learning.pending, 'pending')
assert.equal(learning.scope, 'application')
assert.equal(learning.profileUnchanged, true)
assert.equal(learning.status, 'closed')
await page.goto(`${base}/fixtures/controlled.html`)
const controlled = await page.evaluate(async () => {
  const modules = '/@fs/Users/admin/Documents/ChatGPT/recruitment-agent/'
  const { PageCapture } = await import(`${modules}extension/src/capture.ts`)
  const { FormExecutor } = await import(`${modules}extension/src/executor.ts`)
  const { planOffline } = await import(`${modules}extension/src/planner.ts`)
  const { testProfile } = await import(`${modules}tests/support/profile.ts`)
  const capture = new PageCapture(document.body)
  const results = await new FormExecutor(capture).execute(planOffline(capture.capture(), testProfile()))
  return { results, nameOk: document.querySelector('[name=fullName]').value === 'TEST_NAME', oldPhonePreserved: document.querySelector('[name=phone]').value === 'PREFILL_VALUE', laterEmailOk: document.querySelector('[name=email]').value === 'test@example.invalid' }
})
assert.equal(controlled.nameOk && controlled.oldPhonePreserved && controlled.laterEmailOk, true)
assert.equal(controlled.results.filter(result => result.status === 'failed').length, 1)
await page.goto(`${base}/fixtures/controls.html`)
const compound = await page.evaluate(async () => {
  const modules = '/@fs/Users/admin/Documents/ChatGPT/recruitment-agent/'
  const { PageCapture } = await import(`${modules}extension/src/capture.ts`)
  const { FormExecutor } = await import(`${modules}extension/src/executor.ts`)
  const { planOffline } = await import(`${modules}extension/src/planner.ts`)
  const { testProfile } = await import(`${modules}tests/support/profile.ts`)
  const capture = new PageCapture(document.body), snapshot = capture.capture()
  const plan = planOffline(snapshot, testProfile())
  const checkbox = snapshot.fields.find(field => field.controlType === 'checkbox')
  // Executor-only synthetic action, not a production answer-source path.
  plan.actions.push({ actionId: 'synthetic-city-choice', fieldId: checkbox.fieldId, type: 'choose_checkbox', value: ['上海市', '北京市'], source: { type: 'rule' }, confidence: 1 })
  plan.manualFields = plan.manualFields.filter(field => field.fieldId !== checkbox.fieldId)
  const results = await new FormExecutor(capture).execute(plan)
  return { results, dates: Array.from(document.querySelectorAll('[data-date-range] input')).map(input => input.value), cities: Array.from(document.querySelectorAll('[name=cities]:checked')).map(input => input.value), radio: document.querySelector('[role=radio][aria-checked=true]')?.getAttribute('value') }
})
assert.ok(compound.results.every(result => result.status === 'filled' && result.verified))
assert.deepEqual(compound.dates, ['2024-07', '2026-09'])
assert.deepEqual(compound.cities, ['上海市', '北京市'])
assert.equal(compound.radio, '女')
console.log(JSON.stringify({ execution, learning, controlled, compound }, null, 2))
console.log('Browser regression passed: field-level readback, eight record types, safety, passive learning, redraw and failure preservation')
