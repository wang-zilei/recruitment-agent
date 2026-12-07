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
    const values = () => Object.fromEntries(['name', 'phone', 'email', 'company', 'role', 'start', 'school', 'major'].map(
      key => [key, document.querySelector(`[name="${key}"]`)?.value]))
    const profile = testProfile()
    const preview = (candidate = profile) => {
      const session = new GenericFillSession(route.forms, candidate)
      try { return session.preview() } finally { session.dispose() }
    }
    const ambiguousProfile = preview().find(row => row.label === '毕业院校')?.reason
    profile.education = profile.education.slice(0, 1)
    const employer = document.querySelector('[name="company"]')
    employer.value = 'TEST_EXISTING_COMPANY'
    const occupiedRecord = preview().find(row => row.label === '职位')?.reason
    employer.value = ''
    const work = document.querySelector('.work-module')
    const duplicate = work.cloneNode(true)
    work.after(duplicate)
    const multi = routeForm(document)
    const check = new GenericFillSession(multi.forms, profile)
    const ambiguousPage = check.preview().filter(row => row.label === '工作单位').map(row => row.reason)
    check.dispose()
    duplicate.remove()
    const session = new GenericFillSession(route.forms, profile)
    const beforePreview = JSON.stringify(values())
    const rows = session.preview()
    const previewReadOnly = beforePreview === JSON.stringify(values())
    const groups = session.registration().snapshot.repeatableGroups.map(group => [group.canonicalGroup, group.recordCount])
    const results = await session.execute(undefined, () => routeForm(document).kind === 'generic')
    session.dispose()
    return {
      kind: route.kind,
      forms: route.forms.length,
      recognized: route.detection.recognized,
      ambiguousPage, ambiguousProfile, occupiedRecord, previewReadOnly, groups,
      fields: rows.length,
      rows,
      ready: rows.filter(row => row.status === 'ready').length,
      filled: results.filter(row => row.status === 'filled' && row.verified).length,
      failed: results.filter(row => row.status === 'failed'),
      popupReason: rows.find(row => row.label === '出生日期')?.reason,
      values: {
        ...values(),
        gender: document.querySelector('[name="gender"]:checked')?.value,
      },
    }
  })
  console.log(JSON.stringify(result, null, 2))
  assert.equal(result.kind, 'generic')
  assert.equal(result.forms, 6)
  assert.ok(result.recognized >= 2)
  assert.equal(result.ready, 9)
  assert.equal(result.filled, 9)
  assert.deepEqual(result.groups, [['work', 1], ['education', 1]])
  assert.equal(result.previewReadOnly, true)
  assert.equal(result.ambiguousProfile, 'record_ownership_unresolved')
  assert.deepEqual(result.ambiguousPage, ['record_ownership_unresolved', 'record_ownership_unresolved'])
  assert.equal(result.occupiedRecord, 'existing_record_preserved')
  assert.deepEqual(result.failed, [])
  assert.equal(result.popupReason, 'popup_control_requires_platform_route')
  assert.deepEqual(result.values, { name: 'TEST_NAME', phone: '00000000000', email: 'test@example.invalid', gender: '女',
    company: 'TEST_COMPANY', role: 'TEST_ROLE', start: '2024-07', school: 'TEST_SCHOOL_A', major: 'TEST_MAJOR' })
} finally {
  await task.finish({ keep: [] })
}
