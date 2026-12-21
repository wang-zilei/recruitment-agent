/** 文件作用：服务端测试，使用测试占位值验证接口、状态机和安全边界。 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile, stat } from 'node:fs/promises'
import { fieldCatalog } from '@recruitment/profile'
import { testProfile } from '../../tests/support/profile'
import { fillPlanSchema, pageModelSchema, repeatableKeys, workspaceSchema, type FieldResult, type Profile, type Resume } from '@recruitment/contracts'
import { buildApp } from '../src/app.js'
import { projectFacts } from '../src/planner.js'
import { field, harness, snapshot } from './helpers.js'

test('workspace CRUD, active selection, backup readback and validated anonymous recovery', async t => {
  const h = await harness(t)
  assert.deepEqual(await h.request('/v1/auth/anonymous', undefined, { token: h.auth.token }), h.auth)
  await h.request('/v1/auth/anonymous', undefined, { token: 'invalid' }, 'POST', 401)
  const extra = await h.request('/v1/profiles/resume-2', h.auth.token, { ...h.resume, id: 'resume-2', name: '第二份简历' }, 'PUT')
  const active = await h.request('/v1/workspace', h.auth.token, { activeResumeId: extra.id }, 'PATCH')
  assert.equal(active.activeResumeId, extra.id)
  const updated = await h.request(`/v1/profiles/${extra.id}`, h.auth.token, { ...extra, name: '确认更新' }, 'PUT')
  assert.equal(updated.revision, 2)
  await h.request(`/v1/profiles/${extra.id}`, h.auth.token, extra, 'PUT', 409)
  await h.request('/v1/profiles/wrong-id', h.auth.token, extra, 'PUT', 400)
  await h.request('/v1/workspace', h.auth.token, { activeResumeId: 'missing' }, 'PATCH', 404)
  await h.request(`/v1/profiles/${extra.id}`, h.auth.token, undefined, 'DELETE')
  const backup = workspaceSchema.parse(await h.request('/v1/workspace', h.auth.token))
  assert.equal(backup.activeResumeId, h.resume.id)
  assert.deepEqual(backup.resumes[0].profile, h.resume.profile)
  await h.request(`/v1/profiles/${h.resume.id}`, h.auth.token, undefined, 'DELETE')
  assert.equal((await h.request('/v1/workspace', h.auth.token)).activeResumeId, null)
})

test('覆盖授权仅对本次计划生效，旧插件缺参或关闭时保留预填值，岗位不能代替简历事实', async t => {
  const h = await harness(t)
  const page = snapshot([
    field('name', '姓名', { name: 'fullName', currentValue: 'TEST_PREFILLED_NAME' }),
    field('authorization', '工作授权', { currentValue: 'TEST_EXISTING_VALUE' }), field('id', '身份证号'),
    field('job', '意向岗位', { controlType: 'popup' }), field('file', '简历附件', { controlType: 'file', occupied: true }),
    field('locked', '姓名', { editable: false, occupied: true }),
    field('captcha', '验证码', { controlType: 'captcha' }), field('password', '登录密码'), field('consent', '我同意隐私条款', { controlType: 'checkbox' }),
  ])
  page.page.platform = 'generic'
  const ready = await h.ready(page)
  const build = async (overwriteExisting?: boolean) => fillPlanSchema.parse(await h.request(`${ready.path}/build-plan`, ready.sessionToken, { pageModel: ready.model, overwriteExisting }))
  const plan = await build(true)
  assert.equal(plan.modelMode, 'mock')
  assert.deepEqual(plan.actions.map(action => [action.fieldId, action.source.path, action.value]), [['name', 'basic.fullName', h.resume.profile.basic.fullName]])
  for (const id of ['authorization', 'id', 'job', 'file', 'locked', 'captcha', 'password', 'consent']) {
    assert.ok(plan.manualFields.some(item => item.fieldId === id))
    assert.ok(!plan.actions.some(action => action.fieldId === id))
  }
  for (const legacy of [ready.plan, await build(false), await build()]) {
    assert.equal(legacy.actions.some(item => item.fieldId === 'name'), false)
    assert.equal(legacy.manualFields.find(item => item.fieldId === 'name')?.reason, 'existing_value_preserved')
  }
  const disk = await readFile(h.dataFile, 'utf8')
  assert.ok(!disk.includes('TEST_PREFILLED_NAME') && !disk.includes('TEST_EXISTING_VALUE'))
  assert.ok(!disk.includes('discarded') && !disk.includes('#token'))
  assert.deepEqual(await h.request('/health'), { ok: true, modelMode: 'mock', version: '0.1.0' })
  assert.deepEqual(await h.request('/v1/config'), { modelMode: 'mock', modelConfigured: false })
})

test('Moka 保留原有的缺参覆盖策略', async t => {
  const h = await harness(t)
  const page = snapshot([field('name', '姓名', { occupied: true })])
  page.page.platform = 'moka'
  const ready = await h.ready(page)
  assert.equal(ready.plan.actions[0]?.value, h.resume.profile.basic.fullName)
})

test('all repeat groups respect sections and recordIndex; education adds then reanalyzes before started', async t => {
  const h = await harness(t), page = snapshot([])
  page.sections = repeatableKeys.map(group => ({ sectionId: group, label: group, canonicalGroup: group }))
  page.repeatableGroups = repeatableKeys.map(group => ({ groupId: `g-${group}`, sectionId: group, label: group, canonicalGroup: group, recordCount: 1, addButtonId: `${group}-add` }))
  for (const group of repeatableKeys) for (const item of fieldCatalog.filter(item => item.path.startsWith(`${group}[].`))) {
    page.fields.push(field(`${group}-${item.path.split('.').at(-1)}`, item.label, { sectionId: group, name: item.path.split('.').at(-1)! }))
  }
  const ready = await h.ready(page)
  assert.deepEqual(ready.plan.actions.filter(action => action.type === 'add_record').map(action => action.groupId), ['g-education'])
  for (const group of repeatableKeys) assert.ok(ready.plan.actions.some(action => action.fieldId.startsWith(`${group}-`)), group)
  assert.equal(ready.model.fields.find(item => item.fieldId === 'internships-organization')?.canonicalPath, 'internships[].organization')
  const expanded = structuredClone(page)
  expanded.repeatableGroups[0].recordCount = 2
  expanded.fields.push(field('education-school-2', '毕业院校', { sectionId: 'education', recordIndex: 1, name: 'school' }))
  const model = await h.request(`${ready.path}/analyze-page`, ready.sessionToken, expanded)
  const plan = await h.request(`${ready.path}/build-plan`, ready.sessionToken, { pageModel: model })
  assert.ok(!plan.actions.some((action: { type: string }) => action.type === 'add_record'))
  assert.equal(plan.actions.find((action: { fieldId: string }) => action.fieldId === 'education-school-2').value, h.resume.profile.education[1].school)
  await h.request(`${ready.path}/client-event`, ready.sessionToken, { event: 'started' })
  const updatedModel = await h.request(`${ready.path}/analyze-page`, ready.sessionToken, expanded)
  assert.equal(updatedModel.fields.length, expanded.fields.length)
})

test('dedicated client plans register action metadata and preserve answer values off the session payload', async t => {
  const h = await harness(t), created = await h.create('0.1.26'), path = `/v1/sessions/${created.sessionId}`
  const page = snapshot([
    field('name', '姓名'),
    field('captcha', '验证码', { controlType: 'captcha', sensitive: true }),
  ])
  page.repeatableGroups = [{ groupId: 'education', sectionId: 'education', label: '教育经历', canonicalGroup: 'education', recordCount: 1, addButtonId: 'education-add' }]
  await h.request(`${path}/analyze-page`, created.sessionToken, page)
  const clientPlan = {
    runtimeVersion: '0.1.26',
    platform: 'dayee',
    parser: 'dayee-antd-v1',
    actions: [
      { actionId: 'local-name', fieldId: 'name', type: 'set_text' },
      { actionId: 'add-education-1', fieldId: 'education-add', type: 'add_record' },
    ],
    manualFieldIds: ['captcha'],
  }
  await h.request(`${path}/client-plan`, created.sessionToken, { ...clientPlan, runtimeVersion: '0.1.21' }, 'POST', 409)
  await h.request(`${path}/client-plan`, created.sessionToken, clientPlan)
  await h.request(`${path}/client-plan`, created.sessionToken, clientPlan)
  await h.request(`${path}/client-plan`, created.sessionToken, { ...clientPlan, actions: [{ actionId: 'forged', fieldId: 'unknown', type: 'set_text' }] }, 'POST', 400)
  await h.request(`${path}/client-plan`, created.sessionToken, { ...clientPlan, actions: [{ actionId: 'local-name', fieldId: 'name', type: 'set_text', value: 'PRIVATE_ANSWER' }] }, 'POST', 400)
  const registered = await h.request(path, h.auth.token)
  assert.equal(registered.status, 'values_ready')
  assert.equal(registered.extensionVersion, '0.1.26')
  assert.equal(registered.runtimeVersion, '0.1.26')
  assert.equal(registered.platform, 'dayee')
  assert.equal(registered.parser, 'dayee-antd-v1')
  await h.request(`${path}/client-event`, created.sessionToken, { event: 'started' })
  const finished = await h.request(`${path}/client-event`, created.sessionToken, {
    event: 'filled',
    coverage: { captured: 2, verified: 1, missingProfile: 0, needsUser: 1, unsupported: 0, failed: 0, skipped: 0, unaccounted: 0, requiredUnresolved: 0, autoFillComplete: true, fullyResolved: false },
    results: [
      { actionId: 'local-name', fieldId: 'name', status: 'filled', verified: true },
      { actionId: 'add-education-1', fieldId: 'education-add', status: 'filled', verified: true },
      { actionId: 'manual:captcha', fieldId: 'captcha', status: 'manual', verified: false, reason: 'user_only_control' },
    ],
    summary: { filled: 2, failed: 0, manual: 1, skipped: 0 },
  })
  assert.equal(finished.status, 'closed')
  assert.equal(finished.coverage?.captured, 2)
  assert.equal(finished.coverage?.autoFillComplete, true)
  assert.deepEqual(finished.events.map((event: { status: string }) => event.status), ['created', 'page_analyzed', 'values_ready', 'client_filling', 'closed'])
  const disk = await readFile(h.dataFile, 'utf8')
  assert.ok(disk.includes('local-name'))
  assert.ok(!disk.includes('TEST_PREFILLED_NAME') && !disk.includes('PRIVATE_ANSWER'))
})

test('dates, date ranges, region projection, enum aliases and ambiguous options are conservative', async t => {
  const h = await harness(t), profile = structuredClone(h.resume.profile)
  profile.basic.birthDate = '2000年6月12日'; profile.education[0].start = '2019/9/25'; profile.education[0].level = '本科'; profile.education[0].academicDegree = '学士'
  profile.work[0].end = '至今'
  await h.request(`/v1/profiles/${h.resume.id}`, h.auth.token, { ...h.resume, profile }, 'PUT')
  const page = snapshot([
    field('birth', '出生日期', { controlType: 'date' }), field('location', '现居地', { controlType: 'cascade' }),
    field('city', '现居城市'), field('gender', '性别', { controlType: 'radio', options: [{ id: 'm', label: 'Male', value: 'M' }, { id: 'f', label: 'Female', value: 'F' }] }),
    field('start', '入学时间', { sectionId: 'education', controlType: 'month' }),
    field('degree', '学历', { sectionId: 'education', controlType: 'select', options: [{ id: 'b', label: '本科', value: 'bachelor' }] }),
    field('range', '工作时间', { sectionId: 'work', controlType: 'date_range' }),
    field('ambiguous', '性别', { controlType: 'select', options: [{ id: 'f1', label: '女', value: '女' }, { id: 'f2', label: '女', value: '女' }] }),
  ])
  page.sections.push({ sectionId: 'education', label: '教育经历', canonicalGroup: 'education' }, { sectionId: 'work', label: '工作经历', canonicalGroup: 'work' })
  const ready = await h.ready(page), actions = ready.plan.actions
  assert.equal(actions.find(action => action.fieldId === 'birth')?.value, '2000-06-12')
  assert.equal(actions.find(action => action.fieldId === 'start')?.value, '2019-09')
  assert.equal(actions.find(action => action.fieldId === 'gender')?.value, 'F')
  assert.equal(actions.find(action => action.fieldId === 'degree')?.value, 'bachelor')
  assert.deepEqual(actions.find(action => action.fieldId === 'range')?.value, ['2024-07', '至今'])
  assert.deepEqual(actions.find(action => action.fieldId === 'location')?.value, ['上海市', '上海市', '浦东新区'])
  assert.ok(ready.plan.manualFields.some(field => field.fieldId === 'ambiguous'))
  const projected = projectFacts(profile, pageModelSchema.parse(ready.model))
  assert.ok(!JSON.stringify(projected).includes(profile.basic.phone))
  assert.ok(!JSON.stringify(projected).includes(profile.basic.email))
})

test('popup choice is bounded to offered IDs and the task fact, not caller-proposed values', async t => {
  const h = await harness(t)
  const profile = structuredClone(h.resume.profile); profile.basic.targetPosition = 'CONFIRMED_POSITION'
  await h.request(`/v1/profiles/${h.resume.id}`, h.auth.token, { ...h.resume, profile }, 'PUT')
  const ready = await h.ready(snapshot([field('location', '现居地', { controlType: 'cascade' }), field('job', '意向岗位', { controlType: 'popup' })]))
  const location = await h.request(`${ready.path}/popup-decision`, ready.sessionToken, { fieldId: 'location', value: '北京市', options: [{ id: 'sh', label: '上海市', value: '上海市' }, { id: 'bj', label: '北京市', value: '北京市' }] })
  assert.equal(location.optionId, 'sh')
  assert.deepEqual(location.path, ['上海市', '上海市', '浦东新区'])
  const job = await h.request(`${ready.path}/popup-decision`, ready.sessionToken, { fieldId: 'job', value: 'TEST_POSITION', options: [{ id: 'pm', label: 'CONFIRMED_POSITION', value: 'CONFIRMED_POSITION' }, { id: 'spoof', label: 'TEST_POSITION', value: 'TEST_POSITION' }] })
  assert.equal(job.optionId, 'pm')
  assert.deepEqual(await h.request(`${ready.path}/popup-decision`, ready.sessionToken, { fieldId: 'job', value: '', options: [] }), { optionId: null })
  await h.request(`${ready.path}/popup-decision`, ready.sessionToken, { fieldId: 'unknown', value: '', options: [] }, 'POST', 400)
})

test('workspace/session token types, cross-workspace and cross-task access cannot cross ownership', async t => {
  const h = await harness(t), first = await h.create(), second = await h.create()
  const other = await h.request('/v1/auth/anonymous', undefined, {})
  for (const path of ['/v1/workspace', '/v1/sessions', `/v1/sessions/${first.sessionId}`]) await h.request(path, first.sessionToken, undefined, 'GET', 401)
  await h.request(`/v1/sessions/${first.sessionId}`, other.token, undefined, 'GET', 404)
  await h.request(`/v1/sessions/${second.sessionId}/analyze-page`, first.sessionToken, snapshot(), 'POST', 401)
  await h.request(`/v1/sessions/${first.sessionId}/analyze-page`, h.auth.token, snapshot(), 'POST', 401)
  await h.request(`/v1/profiles/${h.resume.id}`, other.token, undefined, 'DELETE', 404)
  const foreign = await h.request('/v1/workspace', other.token)
  assert.equal(foreign.resumes.length, 0)
  const ready = await h.ready(), poisoned = structuredClone(ready.model)
  poisoned.fields[0].canonicalPath = 'basic.email'
  await h.request(`${ready.path}/build-plan`, ready.sessionToken, { pageModel: poisoned }, 'POST', 409)
  await h.request(`${ready.path}/build-plan`, ready.sessionToken, { pageModel: ready.model, profileContext: { resumeId: 'foreign', profile: testProfile() } }, 'POST', 403)
  await h.request(`${ready.path}/build-plan`, ready.sessionToken, { pageModel: ready.model, profileContext: { resumeId: h.resume.id, profile: testProfile(), paths: ['__proto__.polluted'] } }, 'POST', 400)
  const forged = testProfile(); forged.basic.fullName = '非确认姓名'
  const plan = await h.request(`${ready.path}/build-plan`, ready.sessionToken, { pageModel: ready.model, profileContext: { resumeId: h.resume.id, profile: forged } })
  assert.equal(plan.actions[0].value, h.resume.profile.basic.fullName)
})

test('retired learning snapshot and memory endpoints are absent', async t => {
  const h = await harness(t), ready = await h.ready()
  await h.request('/v1/memories', h.auth.token, undefined, 'GET', 404)
  await h.request(`${ready.path}/learning-snapshot`, ready.sessionToken, { baseline: ready.page, final: ready.page, resumeId: h.resume.id, reason: 'stop', capturedAt: ready.page.capturedAt }, 'POST', 404)
})

test('TTL denies all task mutations after one hour, but workspace history remains readable', async t => {
  const h = await harness(t), ready = await h.ready()
  h.advance(3_600_000)
  for (const [route, body] of [['analyze-page', snapshot()], ['build-plan', { pageModel: ready.model }], ['client-event', { event: 'started' }], ['popup-decision', { fieldId: 'name', value: '', options: [] }]] as const) {
    const error = await h.request(`${ready.path}/${route}`, ready.sessionToken, body, 'POST', 401)
    assert.equal(error.error.code, 'session_expired')
  }
  assert.equal((await h.request(ready.path, h.auth.token)).status, 'values_ready')
  h.advance(30 * 86_400_000)
  assert.equal((await h.request('/v1/sessions', h.auth.token)).sessions.length, 0)
  assert.equal((await h.request('/v1/workspace', h.auth.token)).resumes.length, 1)
})

test('import-safe factory, persistence after restart, hashed tokens and private file modes', async t => {
  const h = await harness(t), ready = await h.ready()
  assert.equal(h.app.server.listening, false)
  const disk = await readFile(h.dataFile, 'utf8')
  assert.ok(!disk.includes(h.auth.token) && !disk.includes(ready.sessionToken))
  assert.equal((await stat(h.dataFile)).mode & 0o777, 0o600)
  await h.app.close()
  const restarted = buildApp({ dataFile: h.dataFile, now: h.now, model: {} })
  t.after(() => restarted.close())
  const resumed = await restarted.inject({ method: 'POST', url: '/v1/auth/anonymous', payload: { token: h.auth.token } })
  assert.equal(resumed.statusCode, 200)
  assert.equal(resumed.json().workspaceId, h.auth.workspaceId)
  const plan = await restarted.inject({ method: 'POST', url: `${ready.path}/build-plan`, headers: { authorization: `Bearer ${ready.sessionToken}` }, payload: { pageModel: ready.model } })
  assert.equal(plan.statusCode, 200)
  assert.equal(plan.json().actions[0].value, h.resume.profile.basic.fullName)
})

test('atomic concurrent writes retain every resume across two app instances', async t => {
  const h = await harness(t), second = buildApp({ dataFile: h.dataFile, now: h.now, model: {} })
  t.after(() => second.close())
  await Promise.all(Array.from({ length: 15 }, async (_, index) => {
    const app = index % 2 ? second : h.app
    const resume = { ...h.resume, id: `concurrent-${index}` }
    const response = await app.inject({ method: 'PUT', url: `/v1/profiles/${resume.id}`, headers: { authorization: `Bearer ${h.auth.token}` }, payload: resume })
    assert.equal(response.statusCode, 200)
  }))
  assert.equal((await h.request('/v1/workspace', h.auth.token)).resumes.length, 16)
  assert.equal(JSON.parse(await readFile(h.dataFile, 'utf8')).workspaces[0].resumes.length, 16)
})

test('allowlisted CORS, explicit extension origin and stable JSON for unsafe/unknown payloads', async t => {
  const extensionOrigin = `chrome-extension://${'a'.repeat(32)}`, h = await harness(t, { extensionOrigins: [extensionOrigin] })
  const good = await h.app.inject({ method: 'OPTIONS', url: '/v1/sessions', headers: { origin: extensionOrigin, 'access-control-request-method': 'POST', 'access-control-request-headers': 'authorization,content-type' } })
  assert.equal(good.statusCode, 204); assert.equal(good.headers['access-control-allow-origin'], extensionOrigin)
  assert.equal((await h.app.inject({ url: '/health', headers: { origin: 'https://evil.example' } })).statusCode, 403)
  const configured = await h.app.inject({ url: '/health', headers: { origin: 'http://127.0.0.1:5186' } })
  assert.equal(configured.headers['access-control-allow-origin'], 'http://127.0.0.1:5186')
  await h.request('/unknown?token=must-not-echo', undefined, undefined, 'GET', 404)
  await h.request('/v1/auth/anonymous', undefined, { unexpected: 1 }, 'POST', 400)
  const ready = await h.ready()
  for (const extra of [{ html: '<form>private</form>' }, { selector: '#submit' }, { js: 'alert(1)' }, { profilePath: 'basic.fullName' }]) {
    await h.request(`${ready.path}/analyze-page`, ready.sessionToken, { ...snapshot(), ...extra }, 'POST', 400)
  }
  const sensitive = snapshot([field('password', '密码', { currentValue: 'must-not-echo' })])
  const error = await h.request(`${ready.path}/analyze-page`, ready.sessionToken, sensitive, 'POST', 400)
  assert.ok(!JSON.stringify(error).includes('must-not-echo'))
  const invalid = await h.app.inject({ method: 'POST', url: '/v1/auth/anonymous', headers: { 'content-type': 'application/json' }, payload: '{broken' })
  assert.equal(invalid.statusCode, 400); assert.ok(invalid.json().error.code)
  const shape = await h.request(`${ready.path}/analyze-page`, ready.sessionToken, { fields: 'invalid' }, 'POST', 400)
  assert.equal(shape.error.code, 'validation_error')
})

test('summary permits missing manual details and synthetic results, but no unverified or fabricated success', async t => {
  const h = await harness(t), page = snapshot([field('name', '姓名'), field('unknown', '工作授权')]), ready = await h.ready(page)
  await h.request(`${ready.path}/client-event`, ready.sessionToken, { event: 'started' })
  const result: FieldResult = { actionId: ready.plan.actions[0].actionId, fieldId: 'name', status: 'filled', verified: true }
  await h.request(`${ready.path}/client-event`, ready.sessionToken, { event: 'filled', results: [{ ...result, verified: false }] }, 'POST', 400)
  await h.request(`${ready.path}/client-event`, ready.sessionToken, { event: 'filled', results: [{ ...result, actionId: 'forged' }] }, 'POST', 400)
  await h.request(`${ready.path}/client-event`, ready.sessionToken, { event: 'filled', summary: { filled: 1, failed: 0, skipped: 0, manual: 1 } }, 'POST', 400)
  await h.request(`${ready.path}/client-event`, ready.sessionToken, { event: 'filled', results: [result], summary: { filled: 1, failed: 0, skipped: 0, manual: 99 } }, 'POST', 400)
  const aggregate = await h.request(`${ready.path}/client-event`, ready.sessionToken, { event: 'filled', results: [result], summary: { filled: 1, failed: 0, skipped: 0, manual: 1 } })
  assert.equal(aggregate.summary.manual, 1)
  const next = await h.ready(page)
  await h.request(`${next.path}/client-event`, next.sessionToken, { event: 'started' })
  const details = await h.request(`${next.path}/client-event`, next.sessionToken, { event: 'filled', results: [{ actionId: next.plan.actions[0].actionId, fieldId: 'name', status: 'filled', verified: true }, { actionId: 'synthetic-private-value', fieldId: 'unknown', status: 'manual', verified: false }], summary: { filled: 1, failed: 0, skipped: 0, manual: 1 } })
  assert.equal(details.summary.manual, 1)
  assert.equal(details.results[1].actionId, 'manual_unknown')
})

test('history and request audit contain labels/status/counts, not answers, reason values, keys or URL secrets', async t => {
  const audit: unknown[] = [], h = await harness(t, { audit: entry => { audit.push(entry) } }), ready = await h.ready()
  await h.request(`${ready.path}/client-event`, ready.sessionToken, { event: 'started' })
  await h.request(`${ready.path}/client-event`, ready.sessionToken, { event: 'filled', results: [{ actionId: ready.plan.actions[0].actionId, fieldId: 'name', status: 'filled', verified: true, reason: 'PRIVATE_REASON_VALUE', label: 'PRIVATE_ANSWER_VALUE' }] })
  const history = JSON.stringify(await h.request('/v1/sessions', h.auth.token)), readback = JSON.stringify(await h.request(ready.path, h.auth.token))
  for (const secret of [h.resume.profile.basic.fullName, h.resume.profile.basic.phone, 'PRIVATE_REASON_VALUE', 'PRIVATE_ANSWER_VALUE', h.auth.token, ready.sessionToken, 'discarded', '#token']) {
    assert.ok(!history.includes(secret) && !readback.includes(secret) && !JSON.stringify(audit).includes(secret))
  }
  assert.ok(!JSON.stringify(audit).includes(ready.sessionId))
  assert.ok(history.includes('姓名'))
})

test('configured mode falls back safely when model proposes code or new personal facts', async t => {
  const seen: string[] = []
  const fakeFetch: typeof fetch = async (_url, init) => {
    seen.push(String(init?.body))
    return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ fields: [{ fieldId: 'authorization', canonicalPath: 'basic.idNumber' }], js: 'steal()' }) } }] }), { status: 200 })
  }
  const h = await harness(t, { model: { baseUrl: 'https://model.example/v1', key: 'FAKE_SERVER_KEY', name: 'mock-provider', fetch: fakeFetch } })
  const ready = await h.ready(snapshot([field('name', '姓名'), field('authorization', '工作授权'), field('job', '意向岗位', { controlType: 'popup' })]))
  assert.equal(ready.plan.modelMode, 'configured')
  assert.equal(ready.plan.actions.find(action => action.fieldId === 'job'), undefined)
  assert.ok(ready.plan.manualFields.some(field => field.fieldId === 'authorization'))
  for (const input of seen) for (const value of [h.resume.profile.basic.phone, h.resume.profile.basic.email, h.resume.profile.basic.fullName]) assert.ok(!input.includes(value))
  assert.ok(!JSON.stringify(await h.request('/v1/config')).includes('FAKE_SERVER_KEY'))
  assert.ok(!(await readFile(h.dataFile, 'utf8')).includes('FAKE_SERVER_KEY'))
})

test('credential and IP rate limits are bounded and reset with the configured clock', async t => {
  const h = await harness(t, { rateLimit: 3 })
  await h.request('/v1/workspace', h.auth.token); await h.request('/v1/workspace', h.auth.token)
  const limited = await h.request('/v1/workspace', h.auth.token, undefined, 'GET', 429)
  assert.equal(limited.error.code, 'rate_limited')
  h.advance(60_001)
  assert.equal((await h.request('/v1/workspace', h.auth.token)).resumes.length, 1)
})
