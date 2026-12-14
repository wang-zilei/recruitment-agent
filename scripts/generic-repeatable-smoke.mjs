/** Browser regression for generic repeatable-record planning, adding and readback. */
const assert = (await import('node:assert/strict')).default
const task = await taskSpace('通用重复记录回归')
const page = task.page('p1')
try {
  await page.goto('http://127.0.0.1:5186/fixtures/generic-fill/repeatable-records.html')
  const result = await page.evaluate(async () => {
    const modules = '/@fs/Users/admin/Documents/ChatGPT/recruitment-agent/'
    const { routeForm } = await import(`${modules}extension/src/form-router.ts`)
    const { PageCapture, genericCaptureAdapter } = await import(`${modules}extension/src/capture.ts`)
    const { planOffline } = await import(`${modules}extension/src/planner.ts`)
    const { FormExecutor } = await import(`${modules}extension/src/executor.ts`)
    const { testProfile } = await import(`${modules}tests/support/profile.ts`)

    const route = routeForm(document)
    if (route.kind !== 'generic') return { kind: route.kind, reason: route.detection.reason }
    let capture = new PageCapture(route.root, genericCaptureAdapter)
    let snapshot = capture.capture()
    let plan = planOffline(snapshot, testProfile())
    let executor = new FormExecutor(capture, async (_fieldId, _value, options) => ({ optionId: options[0]?.id || null }))
    const firstRecord = snapshot.repeatableGroups.find(group => group.canonicalGroup === 'education')?.records?.[0]
    const firstIds = new Set(firstRecord?.detailFieldIds || [])
    const firstResults = await executor.execute({ ...plan, actions: plan.actions.filter(action => firstIds.has(action.fieldId)) })
    const add = plan.actions.find(action => action.type === 'add_record' && action.groupId === snapshot.repeatableGroups.find(group => group.canonicalGroup === 'education')?.groupId)
    if (!add) return { kind: route.kind, error: 'missing_add_record' }
    const addResult = await executor.executeAction(add, undefined, new Set([`${add.groupId}:0`]))

    capture = new PageCapture(route.root, genericCaptureAdapter)
    snapshot = capture.capture()
    plan = planOffline(snapshot, testProfile())
    executor = new FormExecutor(capture, async (_fieldId, _value, options) => ({ optionId: options[0]?.id || null }))
    const secondRecord = snapshot.repeatableGroups.find(group => group.canonicalGroup === 'education')?.records?.[1]
    const secondIds = new Set(secondRecord?.detailFieldIds || [])
    const secondResults = await executor.execute({ ...plan, actions: plan.actions.filter(action => secondIds.has(action.fieldId)) })
    const records = [...document.querySelectorAll('.record')].map(record => Object.fromEntries(
      ['school', 'major', 'start', 'end'].map(key => [key, record.querySelector(`[name="${key}"]`)?.value]),
    ))
    return {
      kind: route.kind,
      parser: route.parser,
      firstFilled: firstResults.filter(item => item.status === 'filled' && item.verified).length,
      addVerified: addResult.status === 'filled' && addResult.verified,
      secondFilled: secondResults.filter(item => item.status === 'filled' && item.verified).length,
      failures: [...firstResults, addResult, ...secondResults].filter(item => item.status === 'failed'),
      records,
    }
  })
  console.log(JSON.stringify(result, null, 2))
  assert.equal(result.kind, 'generic')
  assert.equal(result.parser, 'ark-server-v1')
  assert.equal(result.firstFilled, 4)
  assert.equal(result.addVerified, true)
  assert.equal(result.secondFilled, 4)
  assert.deepEqual(result.failures, [])
  assert.deepEqual(result.records, [
    { school: 'TEST_SCHOOL_A', major: 'TEST_MAJOR', start: '2019-09', end: '2023-06' },
    { school: 'TEST_SCHOOL_B', major: 'TEST_MAJOR', start: '2023-09', end: '2026-06' },
  ])
} finally {
  await task.finish({ keep: [] })
}
