/** 文件作用：服务端测试，使用测试占位值验证接口、状态机和安全边界。 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import { ModelGateway } from '../src/model.js'
import { analyze, plan, reuseGenericMappings } from '../src/planner.js'
import { testProfile } from '../../tests/support/profile'
import { field, harness, snapshot } from './helpers.js'
import { planOffline } from '../../extension/src/planner'

test('通用页的模型映射保留诊断证据，敏感、跨组或低置信字段不产生执行动作', async t => {
  const fields = [
    { fieldId: 'authorization', canonicalPath: 'basic.fullName' },
    { fieldId: 'alien', canonicalPath: 'work[].role' },
    { fieldId: 'uncertain', canonicalPath: 'basic.fullName', confidence: 0.3 },
  ]
  const h = await harness(t, { unknownFormFallback: true, model: {
    baseUrl: 'https://model.invalid', key: 'test', name: 'fixture',
    fetch: async () => Response.json({ choices: [{ message: { content: JSON.stringify({ fields }) } }] }),
  } })
  const page = snapshot([field('authorization', '工作授权'), field('alien', '其他条目'), field('uncertain', '待核对项目')])
  page.page.platform = 'generic'
  const ready = await h.ready(page)
  assert.deepEqual(ready.model.fields.map(mapping => mapping.mappingTier), ['model', 'model', 'model'])
  assert.deepEqual(ready.plan.actions, [])
  assert.deepEqual(ready.plan.manualFields.map(item => item.reason), ['mapping_conflict', 'mapping_conflict', 'low_confidence'])
  const next = analyze(page)
  assert.equal(reuseGenericMappings(page, next, page, ready.model), 0)
})

test('重规划不跨页面、不覆盖当前规则、不继承含糊的记录模板或已变更的控件', () => {
  const alias = (index: number) => field(`f${index}`, '学府信息', { sectionId: 'education', recordIndex: index, name: `edu[${index}].alias` })
  const page = snapshot([alias(0), alias(1)])
  page.page.platform = 'generic'
  page.sections.push({ sectionId: 'education', label: '教育经历', canonicalGroup: 'education' })
  page.repeatableGroups.push({ sectionId: 'education', groupId: 'edu', canonicalGroup: 'education', label: '教育经历', recordCount: 2, addButtonId: 'add' })
  const previous = analyze(page)
  for (const mapping of previous.fields) Object.assign(mapping, { canonicalPath: 'education[].school', mappingTier: 'model', confidence: 0.91 })
  const fresh = structuredClone(page)
  fresh.fields.push(alias(2))
  fresh.repeatableGroups[0].recordCount = 3
  const current = analyze(fresh)
  assert.equal(reuseGenericMappings(fresh, current, page, previous), 3)
  assert.equal(current.fields[2].recordIndex, 2)
  assert.equal(current.fields[2].canonicalPath, 'education[].school')
  previous.fields[1].canonicalPath = 'education[].major'
  fresh.fields[0].placeholder = '页面已更新'
  const changed = analyze(fresh)
  changed.fields[1].canonicalPath = 'education[].level'
  assert.equal(reuseGenericMappings(fresh, changed, page, previous), 0)
  assert.deepEqual(changed.fields.map(mapping => mapping.canonicalPath), [null, 'education[].level', null])
  fresh.page.url += '/other'
  assert.equal(reuseGenericMappings(fresh, analyze(fresh), page, previous), 0)
})

test('在线与离线日期范围都保留日精度，只有明确的月份控件才截断到月', () => {
  const page = snapshot([field('range', '在校时间', { sectionId: 'education', controlType: 'date_range' })])
  page.page.platform = 'generic'
  page.sections.push({ sectionId: 'education', label: '教育经历', canonicalGroup: 'education' })
  const profile = testProfile()
  Object.assign(profile.education[0], { start: '2019-09-01', end: '2023-06-30' })
  const values = () => [plan(page, analyze(page), profile, ''), planOffline(page, profile)].map(output => output.actions[0]?.value)
  assert.deepEqual(values(), Array(2).fill(['2019-09-01', '2023-06-30']))
  page.fields[0].evidence = { labelSource: 'explicit', labelCandidates: [], controlSignals: ['range_month'], confidence: 1 }
  assert.deepEqual(values(), Array(2).fill(['2019-09', '2023-06']))
  page.fields[0].evidence.controlSignals = ['range_date']
  profile.education[0].end = '2023-06'
  assert.deepEqual(values(), [undefined, undefined])
})

test('configured alias mapping is catalog/section constrained and does not transmit resume facts', async t => {
  const bodies: unknown[] = []
  const fake: typeof fetch = async (_url, init) => {
    bodies.push(JSON.parse(String(init?.body)))
    return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ fields: [{ fieldId: 'alias', canonicalPath: 'education[].school' }, { fieldId: 'authorization', canonicalPath: 'basic.fullName' }, { fieldId: 'job', canonicalPath: 'work[].role' }] }) } }] }))
  }
  const h = await harness(t, { unknownFormFallback: true, model: { baseUrl: 'https://model.example/v1', key: 'SYNTHETIC_KEY', name: 'test', fetch: fake } })
  const page = snapshot([field('alias', '学府信息', { sectionId: 'education' }), field('authorization', '工作授权'), field('job', '意向岗位', { controlType: 'popup' })])
  page.sections.push({ sectionId: 'education', label: '教育经历', canonicalGroup: 'education' })
  const ready = await h.ready(page)
  assert.equal(ready.plan.actions.find(action => action.fieldId === 'alias')?.value, h.resume.profile.education[0].school)
  // 模型映射已不再按标签黑名单拦截：映射照做，但敏感标签必须留痕，便于统计和复核。
  const authorization = ready.model.fields.find(field => field.fieldId === 'authorization')
  assert.equal(authorization?.canonicalPath, 'basic.fullName')
  assert.equal(authorization?.mappingTier, 'model')
  assert.ok(authorization?.mappingEvidence?.includes('sensitive_label'))
  assert.equal(ready.model.fields.find(field => field.fieldId === 'job')?.canonicalPath, 'basic.targetPosition')
  assert.equal(ready.plan.actions.find(action => action.fieldId === 'job'), undefined)
  for (const secret of [h.resume.profile.basic.phone, h.resume.profile.basic.email, h.resume.profile.education[0].school]) assert.ok(!JSON.stringify(bodies).includes(secret))
})

test('open introduction answers accept exact supplied facts only; invented experience is discarded', async () => {
  const profile = testProfile(), page = snapshot([field('intro', '请用一段话介绍自己', { controlType: 'textarea' })]), model = analyze(page)
  let answer = profile.selfEvaluation
  const gateway = new ModelGateway({ baseUrl: 'https://model.example/v1', key: 'SYNTHETIC_KEY', name: 'test', fetch: async () => new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ answers: [{ fieldId: 'intro', value: answer, sourcePath: 'selfEvaluation' }] }) } }] })) })
  const accepted = await gateway.supplementAnswers(page, model, profile, plan(page, model, profile, '', 'configured'))
  assert.equal(accepted.actions[0]?.source.type, 'model')
  assert.equal(accepted.actions[0]?.value, profile.selfEvaluation)
  answer = '拥有十年大型团队管理经验'
  const rejected = await gateway.supplementAnswers(page, model, profile, plan(page, model, profile, '', 'configured'))
  assert.equal(rejected.actions.length, 0)
  assert.equal(rejected.manualFields.length, 1)
})

test('popup model choice accepts only one offered option id', async () => {
  const target = field('city', '现居城市', { controlType: 'popup' })
  const options = [{ id: 'sh', label: '上海市', value: '上海市' }, { id: 'bj', label: '北京市', value: '北京市' }]
  const gateway = new ModelGateway({ baseUrl: 'https://model.example/v1', key: 'SYNTHETIC_KEY', name: 'test', fetch: async () => new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ optionId: 'bj' }) } }] })) })
  assert.equal(await gateway.choosePopupOption(target, '北京市', options), 'bj')
  const invalid = new ModelGateway({ baseUrl: 'https://model.example/v1', key: 'SYNTHETIC_KEY', name: 'test', fetch: async () => new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ optionId: 'forged' }) } }] })) })
  assert.equal(await invalid.choosePopupOption(target, '北京市', options), null)
})

test('static choice fallback can resolve only an offered option id', async () => {
  const page = snapshot([field('politics', '政治面貌', { controlType: 'radio', options: [{ id: 'cpc', label: '中国共产党党员', value: 'cpc' }, { id: 'masses', label: '群众', value: 'masses' }] })])
  const model = analyze(page), profile = testProfile()
  profile.basic.politicalStatus = '中共党员'
  const initial = plan(page, model, profile, '', 'configured')
  assert.deepEqual(initial.manualFields.map(item => item.reason), ['option_not_found'])
  const gateway = new ModelGateway({ baseUrl: 'https://model.example/v1', key: 'SYNTHETIC_KEY', name: 'test', fetch: async () => new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ choices: [{ fieldId: 'politics', optionIds: ['cpc'] }] }) } }] })) })
  const expanded = await gateway.supplementChoices(page, model, profile, initial)
  assert.equal(expanded.actions[0].type, 'choose_radio')
  assert.equal(expanded.actions[0].value, '中国共产党党员')
  assert.equal(expanded.manualFields.length, 0)
})

test('generic plan records bounded option-match evidence for aliased values', () => {
  const profile = testProfile()
  profile.basic.nationality = '中国大陆'
  const page = snapshot([field('nationality', '国籍', { controlType: 'select', options: [{ id: 'cn', label: '中国', value: 'CN' }, { id: 'us', label: '美国', value: 'US' }] })])
  const model = analyze(page)
  const output = plan(page, model, profile, '', 'rules')
  assert.equal(output.manualFields.length, 0)
  assert.equal(output.actions[0]?.value, 'CN')
  assert.equal(output.actions[0]?.mappingTier, 'exact')
  assert.equal(output.actions[0]?.matchScore, 1)
})

test('missing key makes no provider request; malformed JSON, HTTP errors and transport exceptions safely fall back', async () => {
  const page = snapshot([field('unknown', '未知内容')])
  let calls = 0
  const offline = new ModelGateway({ baseUrl: 'https://model.example/v1', name: 'test', fetch: async () => { calls++; throw new Error('should_not_call') } })
  assert.equal(offline.configured, false)
  await offline.supplement(page, analyze(page)); assert.equal(calls, 0)
  for (const fake of [async () => new Response('{invalid', { status: 200 }), async () => new Response('failed', { status: 503 }), async () => { throw new Error('PRIVATE_PROVIDER_ERROR') }]) {
    const gateway = new ModelGateway({ baseUrl: 'https://model.example/v1', key: 'SYNTHETIC_KEY', name: 'test', fetch: fake })
    const model = await gateway.supplement(page, analyze(page))
    assert.equal(model.fields[0].canonicalPath, null)
  }
})

test('corrupt database produces stable failure without overwriting the original file', async t => {
  const h = await harness(t)

  await writeFile(h.dataFile, '{invalid_database', { mode: 0o600 })
  const error = await h.request('/v1/workspace', h.auth.token, undefined, 'GET', 503)
  assert.equal(error.error.code, 'storage_invalid')
  assert.equal(await readFile(h.dataFile, 'utf8'), '{invalid_database')
})
