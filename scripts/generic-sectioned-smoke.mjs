/** Browser regression for one resume surface rendered as several repeated section forms. */
const assert = (await import('node:assert/strict')).default
const task = await taskSpace('通用分模块表单回归')
const page = task.page('p1')
try {
  await page.goto('http://127.0.0.1:5186/fixtures/generic-fill/sectioned-forms.html')
  const result = await page.evaluate(async () => {
    const modules = '/@fs/Users/admin/Documents/ChatGPT/recruitment-agent/'
    const { routeForm } = await import(`${modules}extension/src/form-router.ts`)
    const { GenericFillSession } = await import(`${modules}extension/src/generic-fill/session.ts`)
    const { testProfile } = await import(`${modules}tests/support/profile.ts`)
    const route = routeForm(document)
    if (route.kind !== 'generic') return { kind: route.kind, reason: route.detection.reason }
    const session = new GenericFillSession(route.forms, testProfile())
    const rows = session.preview()
    const results = await session.execute()
    session.dispose()
    return {
      kind: route.kind,
      forms: route.forms.length,
      recognized: route.detection.recognized,
      fields: rows.length,
      rows,
      ready: rows.filter(row => row.status === 'ready').length,
      filled: results.filter(row => row.status === 'filled' && row.verified).length,
      failed: results.filter(row => row.status === 'failed'),
      popupReason: rows.find(row => row.label === '出生日期')?.reason,
      values: {
        name: document.querySelector('[name="name"]')?.value,
        phone: document.querySelector('[name="phone"]')?.value,
        email: document.querySelector('[name="email"]')?.value,
        gender: document.querySelector('[name="gender"]:checked')?.value,
      },
    }
  })
  console.log(JSON.stringify(result, null, 2))
  assert.equal(result.kind, 'generic')
  assert.equal(result.forms, 6)
  assert.ok(result.recognized >= 2)
  assert.ok(result.ready >= 3)
  assert.ok(result.filled >= 3)
  assert.deepEqual(result.failed, [])
  assert.equal(result.popupReason, 'popup_control_requires_platform_route')
  assert.deepEqual(result.values, { name: 'TEST_NAME', phone: '00000000000', email: 'test@example.invalid', gender: '女' })
} finally {
  await task.finish({ keep: [] })
}
