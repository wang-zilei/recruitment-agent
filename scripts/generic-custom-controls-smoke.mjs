/** Browser regression for a server-AI decision on a custom generic select. */
const assert = (await import('node:assert/strict')).default
const task = await taskSpace('通用自定义控件回归')
const page = task.page('p1')
try {
  await page.goto('http://127.0.0.1:5186/fixtures/generic-fill/custom-controls.html')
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
    const profile = testProfile()
    profile.basic.politicalStatus = '中共党员'
    const plan = planOffline(snapshot, profile)
    const political = snapshot.fields.find(field => field.label === '政治面貌')
    const executor = new FormExecutor(capture, async (_fieldId, _value, options) => ({
      optionId: options.find(option => option.label === '中国共产党党员')?.id || null,
    }))
    const results = await executor.execute(plan)
    return {
      kind: route.kind,
      parser: route.parser,
      fields: snapshot.fields.map(field => [field.label, field.controlType]),
      politicalType: political?.controlType,
      politicalValue: document.querySelector('.ant-select-selection-item')?.textContent,
      phoneValue: document.querySelector('[name="phone"]')?.value,
      phoneVerified: results.some(item => item.fieldId === snapshot.fields.find(field => field.label === '手机号')?.fieldId && item.status === 'filled' && item.verified),
      filled: results.filter(item => item.status === 'filled' && item.verified).length,
      failed: results.filter(item => item.status === 'failed'),
      popupOpen: !document.querySelector('.ant-select-dropdown')?.hidden,
    }
  })
  console.log(JSON.stringify(result, null, 2))
  assert.equal(result.kind, 'generic')
  assert.equal(result.parser, 'ark-server-v1')
  assert.equal(result.politicalType, 'search_select')
  assert.equal(result.politicalValue, '中国共产党党员')
  assert.equal(result.phoneValue, '00000000000')
  assert.equal(result.phoneVerified, true)
  assert.equal(result.filled, 3)
  assert.deepEqual(result.failed, [])
  assert.equal(result.popupOpen, false)
} finally {
  await task.finish({ keep: [] })
}
