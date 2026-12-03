/** Verify incremental record plans, retained action evidence and strict result identities. */
import test from 'node:test'
import assert from 'node:assert/strict'
import { harness, field, snapshot } from './helpers'

test('hidden record gates appear in the analyzed structure and generate derived gate actions', async t => {
  const h = await harness(t)
  const page = snapshot([field('gate', '是否有实习经历', { sectionId: 'internships', semanticRole: 'record_gate', controlType: 'search_select' })])
  page.sections = [{ sectionId: 'internships', label: '实习经历', canonicalGroup: 'internships' }]
  page.repeatableGroups = [{ groupId: 'internships', sectionId: 'internships', label: '实习经历', canonicalGroup: 'internships', recordCount: 1, addButtonId: 'internships_add', records: [{ recordIndex: 0, gateFieldId: 'gate', gateState: 'unset', detailFieldIds: [] }] }]
  const ready = await h.ready(page)
  assert.equal(ready.model.repeatableGroups[0].records?.[0].gateFieldId, 'gate')
  const action = ready.plan.actions[0]
  assert.equal(action.purpose, 'record_gate')
  assert.equal(action.value, '是')
  assert.equal(action.waitFor, 'record_details')
  assert.deepEqual(action.source.recordIds, h.resume.profile.internships.map(row => row.id))
  assert.equal(ready.plan.manualFields.some(item => item.fieldId === 'gate'), false)

  await h.request(`${ready.path}/client-event`, ready.sessionToken, { event: 'started' })
  const expanded = structuredClone(page)
  expanded.repeatableGroups[0].records![0] = { recordIndex: 0, gateFieldId: 'gate', gateState: 'yes', detailFieldIds: ['company'] }
  expanded.fields.push(field('company', '实习公司', { sectionId: 'internships' }))
  const model = await h.request(`${ready.path}/analyze-page`, ready.sessionToken, expanded)
  const next = await h.request(`${ready.path}/build-plan`, ready.sessionToken, { pageModel: model })
  await h.request(`${ready.path}/client-event`, ready.sessionToken, { event: 'started' })
  const company = next.actions.find((item: { fieldId: string }) => item.fieldId === 'company')!
  await h.request(`${ready.path}/client-event`, ready.sessionToken, { event: 'filled', results: [{ actionId: action.actionId, fieldId: 'gate', status: 'filled', verified: true }, { actionId: company.actionId, fieldId: 'company', status: 'filled', verified: true }] })
  const saved = await h.request(ready.path, h.auth.token)
  assert.equal(saved.status, 'closed')
  assert.equal(saved.summary.filled, 2)
})

test('an empty gate stays manual unless the confirmed profile explicitly declares no records', async t => {
  const h = await harness(t)
  const profile = structuredClone(h.resume.profile)
  profile.projects = []
  await h.request(`/v1/profiles/${h.resume.id}`, h.auth.token, { ...h.resume, profile }, 'PUT')
  const page = snapshot([field('gate', '是否有项目经验', { sectionId: 'projects', semanticRole: 'record_gate', controlType: 'search_select' })])
  page.sections = [{ sectionId: 'projects', label: '项目经历', canonicalGroup: 'projects' }]
  page.repeatableGroups = [{ groupId: 'projects', sectionId: 'projects', label: '项目经历', canonicalGroup: 'projects', recordCount: 1, addButtonId: null, records: [{ recordIndex: 0, gateFieldId: 'gate', gateState: 'unset', detailFieldIds: [] }] }]
  const unknown = await h.ready(page)
  assert.equal(unknown.plan.actions.some((action: { purpose?: string }) => action.purpose === 'record_gate'), false)
  assert.equal(unknown.plan.manualFields.find((item: { fieldId: string }) => item.fieldId === 'gate')?.reason, 'missing_experience_declaration')

  profile.confirmedAbsences = ['projects']
  await h.request(`/v1/profiles/${h.resume.id}`, h.auth.token, { ...h.resume, profile, revision: h.resume.revision + 1 }, 'PUT')
  const absent = await h.ready(page)
  const gate = absent.plan.actions.find((action: { purpose?: string }) => action.purpose === 'record_gate')
  assert.equal(gate?.value, '否')
  assert.equal(absent.plan.manualFields.some((item: { fieldId: string }) => item.fieldId === 'gate'), false)
})

test('multiple planned additions for one button coexist with manual results, but duplicate field writes do not', async t => {
  const h = await harness(t)
  const profile = structuredClone(h.resume.profile)
  profile.internships = Array.from({ length: 4 }, (_, index) => ({ ...profile.internships[0], id: `synthetic-${index}` }))
  await h.request(`/v1/profiles/${h.resume.id}`, h.auth.token, { ...h.resume, profile }, 'PUT')
  const page = snapshot([field('name', '姓名'), field('unknown', '未知问题')])
  page.sections.push({ sectionId: 'internships', label: '实习经历', canonicalGroup: 'internships' })
  page.repeatableGroups = [{ groupId: 'internships', sectionId: 'internships', label: '实习经历', canonicalGroup: 'internships', recordCount: 1, addButtonId: 'internships_add' }]
  const ready = await h.ready(page)
  const results = ready.plan.actions.map(action => ({ actionId: action.actionId, fieldId: action.fieldId, status: action.type === 'add_record' ? 'skipped' : 'filled', verified: action.type !== 'add_record' }))
  assert.equal(results.filter(result => result.fieldId === 'internships_add').length, 3)
  await h.request(`${ready.path}/client-event`, ready.sessionToken, { event: 'started' })
  await h.request(`${ready.path}/client-event`, ready.sessionToken, { event: 'filled', results: [...results, { actionId: 'manual:unknown', fieldId: 'unknown', status: 'manual', verified: false }] })
  assert.equal((await h.request(ready.path, h.auth.token)).status, 'closed')
  const next = await h.ready(page)
  await h.request(`${next.path}/client-event`, next.sessionToken, { event: 'started' })
  const name = next.plan.actions.find(action => action.fieldId === 'name')!
  await h.request(`${next.path}/client-event`, next.sessionToken, { event: 'filled', results: [{ actionId: name.actionId, fieldId: 'name', status: 'filled', verified: true }, { actionId: 'manual:name', fieldId: 'name', status: 'manual', verified: false }] }, 'POST', 400)
})

test('two projects plan one structural addition when the page starts with one record', async t => {
  const h = await harness(t)
  const profile = structuredClone(h.resume.profile)
  profile.projects = [profile.projects[0], { ...profile.projects[0], id: 'test-project-2', name: 'TEST_PROJECT_2' }]
  await h.request(`/v1/profiles/${h.resume.id}`, h.auth.token, { ...h.resume, profile }, 'PUT')
  const page = snapshot([field('name', '姓名')])
  page.sections.push({ sectionId: 'projects', label: '项目经历', canonicalGroup: 'projects' })
  page.repeatableGroups = [{ groupId: 'projects', sectionId: 'projects', label: '项目经历', canonicalGroup: 'projects', recordCount: 1, addButtonId: 'projects_add' }]
  const ready = await h.ready(page)
  const additions = ready.plan.actions.filter(action => action.type === 'add_record' && action.groupId === 'projects')
  assert.equal(additions.length, 1)
  assert.equal(additions[0].recordIndex, 1)
  assert.equal(ready.plan.recordTasks?.find(task => task.groupId === 'projects')?.targetCount, 2)
})
