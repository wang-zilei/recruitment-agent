/** Browser regression for the server-AI generic route across repeated section forms. */
const assert = (await import('node:assert/strict')).default
const task = await taskSpace('通用分模块表单回归')
const page = task.page('p1')
try {
  await page.goto('http://127.0.0.1:5186/fixtures/generic-fill/sectioned-forms.html')
  const result = await page.evaluate(async () => {
    const modules = '/@fs/Users/admin/Documents/ChatGPT/recruitment-agent/'
    const { routeForm } = await import(`${modules}extension/src/form-router.ts`)
    const { PageCapture, genericCaptureAdapter } = await import(`${modules}extension/src/capture.ts`)
    const { planOffline } = await import(`${modules}extension/src/planner.ts`)
    const { FormExecutor } = await import(`${modules}extension/src/executor.ts`)
    const { testProfile } = await import(`${modules}tests/support/profile.ts`)

    const route = routeForm(document)
    if (route.kind !== 'generic') return { kind: route.kind, reason: route.detection.reason }
    const capture = new PageCapture(route.root, genericCaptureAdapter)
    const snapshot = capture.capture()
    const plan = planOffline(snapshot, testProfile())
    const nativeActions = plan.actions.filter(action => {
      const field = snapshot.fields.find(item => item.fieldId === action.fieldId)
      return !!field && !['popup', 'cascade', 'search_select'].includes(field.controlType)
    })
    const values = () => Object.fromEntries(['name', 'birthDate', 'phone', 'email', 'company', 'role', 'start', 'school', 'major'].map(
      key => [key, document.querySelector(`[name="${key}"]`)?.value]))
    const before = JSON.stringify(values())
    const previewReadOnly = before === JSON.stringify(values())
    const executor = new FormExecutor(capture, async () => ({ optionId: null }))
    const results = await executor.execute({ ...plan, actions: nativeActions })
    return {
      kind: route.kind,
      parser: route.parser,
      recognized: route.detection.recognized,
      fields: snapshot.fields.length,
      fieldTypes: snapshot.fields.map(field => [field.label, field.controlType, field.editable, field.options.map(option => option.label)]),
      groups: snapshot.repeatableGroups.map(group => [group.canonicalGroup, group.recordCount]),
      actionFields: nativeActions.map(action => snapshot.fields.find(field => field.fieldId === action.fieldId)?.label),
      manualFields: plan.manualFields.map(item => [snapshot.fields.find(field => field.fieldId === item.fieldId)?.label, item.reason]),
      filled: results.filter(row => row.status === 'filled' && row.verified).length,
      failed: results.filter(row => row.status === 'failed'),
      previewReadOnly,
      values: {
        ...values(),
        gender: document.querySelector('[name="gender"]:checked')?.value,
      },
    }
  })
  console.log(JSON.stringify(result, null, 2))
  assert.equal(result.kind, 'generic')
  assert.equal(result.parser, 'ark-server-v1')
  assert.ok(result.fields >= 12)
  assert.equal(result.previewReadOnly, true)
  assert.deepEqual(result.groups, [['work', 1], ['education', 1]])
  assert.equal(result.filled, 10)
  assert.deepEqual(result.failed, [])
  assert.deepEqual(result.values, {
    name: 'TEST_NAME',
    birthDate: '2000-06-12',
    phone: '00000000000',
    email: 'test@example.invalid',
    gender: '女',
    company: 'TEST_COMPANY',
    role: 'TEST_ROLE',
    start: '2024-07',
    school: 'TEST_SCHOOL_A',
    major: 'TEST_MAJOR',
  })
} finally {
  await task.finish({ keep: [] })
}
