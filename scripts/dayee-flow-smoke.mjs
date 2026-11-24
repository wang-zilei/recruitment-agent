/** Browser-level regression for the isolated Dayee Hotjob Ant Design adapter. */
const assert = (await import('node:assert/strict')).default
const spaces = await listTaskSpaces()
const existing = spaces.find(space => space.name === '招聘 Agent Dayee 脱敏表单验收')
if (existing && existing.ownership !== 'agent') throw new Error('验收空间已交给用户，停止自动化。')
const task = await taskSpace(existing ? existing.id : '招聘 Agent Dayee 脱敏表单验收')
const page = task.page('p1')
const modules = '/@fs/Users/admin/Documents/ChatGPT/recruitment-agent/'
const fixtureUrl = 'http://127.0.0.1:5186/fixtures/dayee/application.html'

await page.goto(fixtureUrl)
await page.waitForFunction(() => window.DayeeFixtureReady === true, undefined, { timeout: 10000 })
const result = await page.evaluate(async modules => {
  const adapter = await import(`${modules}extension/src/platforms/dayee/index.ts`)
  const { testProfile } = await import(`${modules}tests/support/profile.ts`)
  const root = document.querySelector('form.ant-form')
  const initial = adapter.dayeePageSnapshot(root)
  const capture = adapter.captureDayeePage(root)
  const locate = (sectionKey, label) => {
    const field = capture.fields.find(item => item.sectionKey === sectionKey && item.label === label)
    if (!field) throw new Error(`missing_fixture_field:${sectionKey}:${label}`)
    const binding = adapter.resolveDayeeField(root, field)
    if (!binding) throw new Error(`unresolved_fixture_field:${sectionKey}:${label}`)
    return binding
  }
  const values = []
  values.push(await adapter.fillDayeeText(locate('basic', '姓名'), 'TEST_NAME'))
  values.push(await adapter.chooseDayeeRadio(locate('basic', '性别'), '女'))
  values.push(await adapter.chooseDayeeSelect(locate('basic', '国籍'), '中国'))
  values.push(await adapter.setDayeeDate(locate('basic', '出生日期'), '2000-06-12'))
  values.push(await adapter.chooseDayeeSelect(locate('education', '毕业学校'), 'TEST_SCHOOL_A'))
  values.push(await adapter.chooseDayeeDictionary(locate('education', '专业'), 'TEST_MAJOR', '本科'))
  values.push(await adapter.chooseDayeeSelect(locate('education', '学历'), '本科'))
  values.push(await adapter.chooseDayeeRadio(locate('education', '是否最高学历'), '是'))
  const added = await adapter.addDayeeRecord(root, 'internships')
  const afterAdd = adapter.captureDayeePage(root)
  const internship = label => {
    const field = afterAdd.fields.find(item => item.sectionKey === 'internships' && item.label === label)
    return field ? adapter.resolveDayeeField(root, field) : null
  }
  values.push(await adapter.fillDayeeText(internship('企业名称'), 'TEST_ORGANIZATION'))
  values.push(await adapter.fillDayeeText(internship('职位名称'), 'TEST_ROLE'))
  values.push(await adapter.setDayeeDate(internship('开始时间'), '2025-03-01'))
  values.push(await adapter.setDayeeDate(internship('结束时间'), '2025-09-30'))
  values.push(await adapter.fillDayeeText(internship('工作描述'), 'TEST_DESCRIPTION'))
  const final = adapter.dayeePageSnapshot(root)
  const plan = adapter.planDayee(initial, testProfile())
  return {
    detected: adapter.detectDayeePage(root),
    platform: initial.page.platform,
    sections: initial.sections.length,
    fields: initial.fields.length,
    groups: initial.repeatableGroups.map(group => ({ key: group.canonicalGroup, count: group.recordCount })),
    finalGroups: final.repeatableGroups.map(group => ({ key: group.canonicalGroup, count: group.recordCount })),
    actions: values.map(value => value.reason),
    verified: values.every(value => value.verified),
    added,
    planManualReasons: plan.manualFields.map(field => field.reason),
    planHasAdd: plan.actions.some(action => action.type === 'add_record' && action.groupId === 'dayee:internships'),
    values: {
      name: document.querySelector('.form-cell#fixture-basic input[placeholder="请填写姓名"]')?.value,
      gender: document.querySelector('.form-cell#fixture-basic .ant-radio-wrapper-checked')?.textContent?.trim(),
      nationality: document.querySelector('.form-cell#fixture-basic .ant-select-selection-selected-value')?.textContent?.trim(),
      birthDate: document.querySelector('.form-cell#fixture-basic input.ant-calendar-picker-input')?.value,
      school: document.querySelector('.form-cell#fixture-education .ant-select-selection-selected-value')?.textContent?.trim(),
      major: document.querySelector('.form-cell#fixture-education input[placeholder="请选择专业"]')?.value,
      organizations: [...document.querySelectorAll('.form-cell#fixture-internships .form-cell-inner input[placeholder="请填写企业名称"]')].map(input => input.value),
      descriptions: [...document.querySelectorAll('.form-cell#fixture-internships .form-cell-inner textarea')].map(input => input.value),
      internshipDates: [...document.querySelectorAll('.form-cell#fixture-internships .form-cell-inner input.ant-calendar-picker-input')].map(input => input.value),
    },
    popups: document.querySelectorAll('.ant-select-dropdown,.ant-calendar-picker-container,.ant-modal-wrap.school-wrap').length,
    audit: window.DayeeFixtureAudit,
  }
}, modules)

console.log(JSON.stringify(result, null, 2))
assert.equal(result.detected, true)
assert.equal(result.platform, 'dayee')
assert.equal(result.sections, 5)
assert.ok(result.fields >= 13)
assert.deepEqual(result.groups, [
  { key: 'education', count: 1 },
  { key: 'internships', count: 0 },
])
assert.deepEqual(result.finalGroups, [
  { key: 'education', count: 1 },
  { key: 'internships', count: 1 },
])
assert.equal(result.verified, true)
assert.equal(result.added.reason, 'record_count_increased')
assert.equal(result.planManualReasons.filter(reason => reason === 'date_precision_insufficient').length, 2)
assert.equal(result.planHasAdd, true)
assert.equal(result.values.name, 'TEST_NAME')
assert.equal(result.values.gender, '女')
assert.equal(result.values.nationality, '中国')
assert.equal(result.values.birthDate, '2000-06-12')
assert.equal(result.values.school, 'TEST_SCHOOL_A')
assert.equal(result.values.major, 'TEST_MAJOR')
assert.deepEqual(result.values.organizations, ['TEST_ORGANIZATION'])
assert.deepEqual(result.values.descriptions, ['TEST_DESCRIPTION'])
assert.deepEqual(result.values.internshipDates, ['2025-03-01', '2025-09-30'])
assert.equal(result.popups, 0)
assert.equal(result.audit.adds, 1)
assert.equal(result.audit.saves + result.audit.submits + result.audit.uploads + result.audit.autoSaves, 0)

console.log('Dayee fixture regression passed: capture, exact select, autocomplete, dictionary, dates, radio, add and readback')
