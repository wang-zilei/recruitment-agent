/** 文件作用：项目工具脚本，负责启动、构建、校验或运行自动化测试。 */
const assert = (await import('node:assert/strict')).default
const spaces = await listTaskSpaces()
const existing = spaces.find(space => space.name === '招聘 Agent 本地 Demo 验收')
if (existing && existing.ownership !== 'agent') throw new Error('验收空间已交给用户。请先明确授权继续使用同一空间，不会新建空间绕过用户控制。')
const task = await taskSpace(existing ? existing.id : '招聘 Agent 本地 Demo 验收')
const page = task.page('p1')
async function centerSelect(label) {
  await page.evaluate(ariaLabel => {
    const trigger = [...document.querySelectorAll('[role="combobox"]')].find(node => node.getAttribute('aria-label') === ariaLabel)
    trigger?.scrollIntoView({ block: 'center' })
  }, label)
  await page.waitForTimeout(50)
}
async function clickCentered(selector) {
  await page.evaluate(targetSelector => {
    document.querySelector(targetSelector)?.scrollIntoView({ block: 'center' })
  }, selector)
  await page.waitForTimeout(50)
  await page.click(selector)
}
async function choose(label, option) {
  await centerSelect(label)
  await page.click(`loc=role:combobox[name="${label}"]`)
  await page.click(`loc=role:option[name="${option}"]`)
}
async function searchChoose(label, query, option, submitWithEnter = false) {
  await centerSelect(label)
  await page.click(`loc=role:combobox[name="${label}"]`)
  await page.waitForSelector('[data-testid=select-search]', { state: 'visible' })
  await page.fill('[data-testid=select-search]', query)
  await page.waitForSelector(`[data-option-value="${option}"]`, { state: 'visible' })
  if (submitWithEnter) await page.keyboard.press('Enter')
  else await page.click(`[data-option-value="${option}"]`)
}
await page.cdp('Emulation.setDeviceMetricsOverride', { width: 1440, height: 960, deviceScaleFactor: 1, mobile: false })
await page.goto('http://127.0.0.1:5186/#profiles')
// Use a disposable workspace without deleting or replacing any existing cached resumes.
const originalAuth = await page.evaluate(async () => {
  const original = localStorage.getItem('recruitment.web.v1.anonymous')
  const response = await fetch('http://127.0.0.1:4318/v1/auth/anonymous', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })
  if (!response.ok) throw new Error('test_workspace_unavailable')
  localStorage.setItem('recruitment.web.v1.anonymous', JSON.stringify(await response.json()))
  return original
})
try {
await page.reload()
await page.waitForFunction(() => document.body.textContent.includes('工作区在线'), undefined, { timeout: 10000 })
const testName = `网页验收-${Date.now()}`
await page.click('[data-testid=new-resume]')
console.log('Web acceptance: create')
await page.fill('#resume-name', testName)
await page.click('loc=role:button[name="创建草稿"]')
const editorSections = await page.evaluate(() => [...document.querySelectorAll('[data-testid^="profile-"]')].map(node => node.getAttribute('data-testid')))
assert.deepEqual(editorSections, [
  'profile-basic', 'profile-education', 'profile-work', 'profile-internships', 'profile-projects', 'profile-campusActivities',
  'profile-papers', 'profile-patents', 'profile-certificates', 'profile-languages', 'profile-portfolio',
  'profile-awards', 'profile-selfEvaluation',
])
const basicFieldOrder = await page.evaluate(() => [...document.querySelectorAll('#profile-section-basic .field')].map(node => node.getAttribute('data-field-path')))
assert.deepEqual(basicFieldOrder, [
  'basic.fullName', 'basic.gender', 'basic.birthDate', 'basic.maritalStatus', 'basic.height', 'basic.weight', 'basic.healthStatus',
  'basic.ethnicity', 'basic.nationality',
  'basic.phone', 'basic.email', 'basic.idType', 'basic.idNumber', 'basic.politicalStatus',
  'basic.nativePlace', 'basic.currentLocation', 'basic.currentAddress', 'basic.targetPosition',
  'basic.wechat', 'basic.skills', 'basic.hobbies',
  'basic.emergencyContact', 'basic.emergencyPhone', 'basic.emergencyRelationship',
])
const optionFieldRoles = await page.evaluate(paths => paths.map(path => ({
  path,
  role: document.querySelector(`[data-field-path="${path}"] [role="combobox"]`)?.getAttribute('role'),
})), ['basic.idType', 'basic.maritalStatus', 'basic.nationality', 'basic.emergencyRelationship'])
assert.ok(optionFieldRoles.every(item => item.role === 'combobox'))
await page.fill('loc=role:textbox[name="姓名"]', 'TEST_NAME')
await choose('证件类型', '港澳居民来往内地通行证')
await searchChoose('国籍', '美国', '美国', true)
await choose('与紧急联系人关系', '母亲')
await choose('其他技能', '需求分析')
await choose('其他技能', 'SQL')
await page.fill('loc=role:textbox[name="自定义技能"]', '业务建模')
await page.click('loc=role:button[name="添加自定义技能"]')
await page.focus('loc=role:combobox[name="性别"]')
await page.keyboard.press('ArrowDown')
await page.waitForSelector('.ui-select-menu', { state: 'visible', timeout: 3000 })
await page.waitForFunction(() => document.activeElement?.matches('[role="option"][data-option-value=""]'), undefined, { timeout: 3000 })
await page.keyboard.press('ArrowDown')
await page.keyboard.press('ArrowDown')
await page.keyboard.press('Enter')
await choose('出生日期年份', '1998')
await choose('出生日期月份', '5月')
await choose('出生日期日期', '12日')
await choose('婚姻状况', '未婚')
await page.fill('[data-field-path="basic.height"] input', '168')
await page.fill('[data-field-path="basic.weight"] input', '55.5')
await choose('健康状况', '无病史')
const declarationUi = await page.evaluate(() => ({
  sectionCount: document.querySelectorAll('#profile-section-declarations, [data-testid=profile-declarations]').length,
  navPresent: [...document.querySelectorAll('.resume-nav button')].some(button => button.textContent?.includes('经历声明')),
}))
assert.deepEqual(declarationUi, { sectionCount: 0, navPresent: false })
await page.click('[data-testid=save-resume]')
await page.waitForFunction(() => document.querySelector('[data-testid=save-resume]').disabled && !document.querySelector('[data-testid=save-resume] .spin') && document.body.textContent.includes('已确认资料'), undefined, { timeout: 10000 })
const confirmed = await page.evaluate(async name => {
  const auth = JSON.parse(localStorage.getItem('recruitment.web.v1.anonymous'))
  const response = await fetch('http://127.0.0.1:4318/v1/workspace', { headers: { Authorization: `Bearer ${auth.token}` } })
  const workspace = await response.json()
  const resume = workspace.resumes.find(item => item.name === name)
  window.WebAcceptance = { id: resume?.id }
  return {
    exists: !!resume,
    id: resume?.id,
    name: resume?.profile.basic.fullName,
    gender: resume?.profile.basic.gender,
    birthDate: resume?.profile.basic.birthDate,
    maritalStatus: resume?.profile.basic.maritalStatus,
    height: resume?.profile.basic.height,
    weight: resume?.profile.basic.weight,
    healthStatus: resume?.profile.basic.healthStatus,
    idType: resume?.profile.basic.idType,
    nationality: resume?.profile.basic.nationality,
    emergencyRelationship: resume?.profile.basic.emergencyRelationship,
    skills: resume?.profile.basic.skills,
    confirmedAbsences: resume?.profile.confirmedAbsences,
    revision: resume?.revision,
  }
}, testName)
assert.equal(confirmed.exists, true)
assert.equal(confirmed.name, 'TEST_NAME')
assert.equal(confirmed.gender, '女')
assert.equal(confirmed.birthDate, '1998-05-12')
assert.equal(confirmed.maritalStatus, '未婚')
assert.equal(confirmed.height, '168')
assert.equal(confirmed.weight, '55.5')
assert.equal(confirmed.healthStatus, '无病史')
assert.equal(confirmed.idType, '港澳居民来往内地通行证')
assert.equal(confirmed.nationality, '美国')
assert.equal(confirmed.emergencyRelationship, '母亲')
assert.equal(confirmed.skills, '需求分析、SQL、业务建模')
assert.deepEqual(confirmed.confirmedAbsences, [])
console.log('Web acceptance: save readback')
await page.click('.resume-nav > button >> nth=1')
await page.click('#profile-section-education button:has-text("添加第一条记录")')
await page.fill('loc=role:textbox[name="学校"]', 'TEST_SCHOOL')
await choose('学历', '本科')
await choose('学位', '学士学位')
await choose('学制', '2年')
await choose('学习形式', '全日制统招')
await choose('班级排名', '前10%')
await choose('专业排名', '前10%')
await searchChoose('入学时间年份', '2020', '2020', true)
await choose('入学时间月份', '9月')
await searchChoose('学校所在地省份', '江苏', '江苏省')
await searchChoose('学校所在地城市', '南京', '南京市')
await searchChoose('学校所在地区县', '鼓楼', '鼓楼区')
await page.click('loc=role:combobox[name="专业类别"]')
await page.fill('[data-testid=select-search]', '计算机')
await page.waitForSelector('[data-option-value="计算机类"]', { state: 'visible' })
const searchMenuDesktop = await page.evaluate(() => {
  const menu = document.querySelector('.ui-select-menu')
  const rect = menu?.getBoundingClientRect()
  return { left: Math.round(rect?.left || 0), right: Math.round(rect?.right || 0), width: Math.round(rect?.width || 0), viewport: innerWidth }
})
assert.ok(searchMenuDesktop.left >= 0 && searchMenuDesktop.right <= searchMenuDesktop.viewport)
await page.screenshot({ path: '/Users/admin/Documents/ChatGPT/recruitment-agent/docs/screenshots/workspace-desktop-search-controls.png' })
await page.click('[data-option-value="计算机类"]')
const internshipFieldPaths = await page.evaluate(() => [...document.querySelectorAll('#profile-section-internships .field')].map(node => node.getAttribute('data-field-path')))
assert.ok(!internshipFieldPaths.includes('internships[].achievements'))
await page.click('[aria-label="滚动到语言能力"]')
await page.click('#profile-section-languages button:has-text("添加第一条记录")')
await choose('语言', '英语')
await choose('语言证书', 'CET-6')
await page.fill('loc=role:textbox[name="语言成绩"]', '580')
await page.fill('loc=role:textbox[name="听说能力"]', '熟练')
await page.fill('loc=role:textbox[name="读写能力"]', '熟练')
await page.click('[aria-label="滚动到论文 / 期刊"]')
await page.click('#profile-section-papers button:has-text("添加第一条记录")')
await choose('是否核心期刊', '是')
await page.fill('loc=role:textbox[name="论文标题"]', 'TEST_PAPER')
await searchChoose('发表时间年份', '2025', '2025', true)
await choose('发表时间月份', '6月')
await choose('发表时间日期', '18日')
await page.click('[aria-label="滚动到专利 / 发明成果"]')
await page.click('#profile-section-patents button:has-text("添加第一条记录")')
await choose('成果类型', '发明专利')
await page.fill('loc=role:textbox[name="成果名称"]', 'TEST_PATENT')
await page.fill('loc=role:textbox[name="登记号"]', 'CN2025TEST')
await searchChoose('登记日期年份', '2025', '2025', true)
await choose('登记日期月份', '5月')
await choose('登记日期日期', '6日')
await choose('发明人排名', '第一发明人')
await page.fill('loc=role:textbox[name="核心简介"]', 'TEST_PATENT_SUMMARY')
await page.click('[aria-label="滚动到证书"]')
await page.click('#profile-section-certificates button:has-text("添加第一条记录")')
await choose('证书类型', '职业资格')
await page.fill('loc=role:textbox[name="证书名称"]', 'TEST_CERTIFICATE')
await page.fill('loc=role:textbox[name="证书编号"]', 'TEST_CERTIFICATE_NUMBER')
await page.fill('loc=role:textbox[name="发证机构"]', 'TEST_ISSUER')
await searchChoose('获得日期年份', '2025', '2025', true)
await choose('获得日期月份', '4月')
await choose('获得日期日期', '3日')
await page.click('[aria-label="滚动到荣誉奖励"]')
await page.click('#profile-section-awards button:has-text("添加第一条记录")')
await choose('奖项类型', '竞赛奖项')
await choose('竞赛级别', '国家级')
await page.fill('loc=role:textbox[name="竞赛名称"]', 'TEST_COMPETITION')
await page.fill('loc=role:textbox[name="获奖情况"]', 'TEST_AWARD_DESCRIPTION')
const educationFieldOrder = await page.evaluate(() => [...document.querySelectorAll('#profile-section-education .field')].map(node => node.getAttribute('data-field-path')))
assert.deepEqual(educationFieldOrder, [
  'education[].start', 'education[].end', 'education[].school', 'education[].major',
  'education[].studyLength', 'education[].schoolLocation', 'education[].academicDegree',
  'education[].level', 'education[].studyMode', 'education[].schoolType', 'education[].college',
  'education[].courses', 'education[].researchDirection', 'education[].gpa',
  'education[].classRanking', 'education[].majorRanking', 'education[].majorCategory',
  'education[].tutorName', 'education[].isHighestDegree',
])
await page.click('[data-testid=save-resume]')
await page.waitForFunction(() => document.querySelector('[data-testid=save-resume]').disabled && !document.querySelector('[data-testid=save-resume] .spin'), undefined, { timeout: 10000 })
const savedCollections = await page.evaluate(async id => {
  const auth = JSON.parse(localStorage.getItem('recruitment.web.v1.anonymous'))
  const workspace = await (await fetch('http://127.0.0.1:4318/v1/workspace', { headers: { Authorization: `Bearer ${auth.token}` } })).json()
  const profile = workspace.resumes.find(item => item.id === id).profile
  return {
    education: profile.education[0],
    patent: profile.patents[0],
    certificate: profile.certificates[0],
    language: profile.languages[0],
    paper: profile.papers[0],
    award: profile.awards[0],
  }
}, confirmed.id)
assert.equal(savedCollections.education.level, '本科')
assert.equal(savedCollections.education.academicDegree, '学士学位')
assert.equal(savedCollections.education.degree, '')
assert.equal(savedCollections.education.start, '2020-09')
assert.equal(savedCollections.education.studyLength, '2年')
assert.equal(savedCollections.education.studyMode, '全日制统招')
assert.equal(savedCollections.education.classRanking, '前10%')
assert.equal(savedCollections.education.majorRanking, '前10%')
assert.equal(savedCollections.education.majorCategory, '计算机类')
assert.deepEqual(savedCollections.education.schoolLocation, { province: '江苏省', city: '南京市', district: '鼓楼区' })
assert.equal(savedCollections.patent.type, '发明专利')
assert.equal(savedCollections.patent.name, 'TEST_PATENT')
assert.equal(savedCollections.patent.registrationNumber, 'CN2025TEST')
assert.equal(savedCollections.patent.registrationDate, '2025-05-06')
assert.equal(savedCollections.patent.inventorOrder, '第一发明人')
assert.equal(savedCollections.patent.summary, 'TEST_PATENT_SUMMARY')
assert.equal(savedCollections.certificate.type, '职业资格')
assert.equal(savedCollections.certificate.name, 'TEST_CERTIFICATE')
assert.equal(savedCollections.certificate.number, 'TEST_CERTIFICATE_NUMBER')
assert.equal(savedCollections.certificate.issuer, 'TEST_ISSUER')
assert.equal(savedCollections.certificate.issuedAt, '2025-04-03')
assert.equal(savedCollections.language.name, '英语')
assert.equal(savedCollections.language.certificate, 'CET-6')
assert.equal(savedCollections.language.score, '580')
assert.equal(savedCollections.language.listeningSpeaking, '熟练')
assert.equal(savedCollections.language.readingWriting, '熟练')
assert.equal(savedCollections.paper.isCoreJournal, '是')
assert.equal(savedCollections.paper.title, 'TEST_PAPER')
assert.equal(savedCollections.paper.publishedAt, '2025-06-18')
assert.equal(savedCollections.award.type, '竞赛奖项')
assert.equal(savedCollections.award.level, '国家级')
assert.equal(savedCollections.award.name, 'TEST_COMPETITION')
assert.equal(savedCollections.award.description, 'TEST_AWARD_DESCRIPTION')
await page.evaluate(() => document.getElementById('profile-section-education')?.scrollIntoView({ block: 'start' }))
await page.waitForTimeout(250)
await page.screenshot({ path: '/Users/admin/Documents/ChatGPT/recruitment-agent/docs/screenshots/workspace-desktop-controls.png' })
await page.cdp('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true })
await page.evaluate(() => document.getElementById('profile-section-education')?.scrollIntoView({ block: 'start' }))
await page.waitForTimeout(250)
const mobileProfile = await page.evaluate(() => ({ width: innerWidth, scroll: document.documentElement.scrollWidth, saveBottom: Math.round(document.querySelector('.profile-actions')?.getBoundingClientRect().bottom || 0) }))
assert.equal(mobileProfile.width, mobileProfile.scroll)
assert.ok(mobileProfile.saveBottom <= 844)
await page.screenshot({ path: '/Users/admin/Documents/ChatGPT/recruitment-agent/docs/screenshots/workspace-mobile-profile.png' })
await page.click('loc=role:combobox[name="专业类别"]')
await page.fill('[data-testid=select-search]', '计算机')
const searchMenuMobile = await page.evaluate(() => {
  const menu = document.querySelector('.ui-select-menu')
  const rect = menu?.getBoundingClientRect()
  return { left: Math.round(rect?.left || 0), right: Math.round(rect?.right || 0), viewport: innerWidth }
})
assert.ok(searchMenuMobile.left >= 0 && searchMenuMobile.right <= searchMenuMobile.viewport)
await page.screenshot({ path: '/Users/admin/Documents/ChatGPT/recruitment-agent/docs/screenshots/workspace-mobile-search-controls.png' })
await page.keyboard.press('Escape')
await page.cdp('Emulation.setDeviceMetricsOverride', { width: 1440, height: 960, deviceScaleFactor: 1, mobile: false })
await page.click('.resume-nav > button >> nth=0')
await page.fill('loc=role:textbox[name="姓名"]', 'TEST_DRAFT_NAME')
await page.waitForFunction(() => document.body.textContent.includes('本机草稿'), undefined, { timeout: 3000 })
await page.reload()
if ((await page.info()).dialog) await page.acceptDialog()
await page.waitForFunction(() => Array.from(document.querySelectorAll('input')).some(input => input.value === 'TEST_DRAFT_NAME'), undefined, { timeout: 10000 })
console.log('Web acceptance: draft reload')
await clickCentered('[data-testid=cancel-draft]')
await page.click('loc=role:button[name="确认取消草稿"]')
await page.waitForFunction(() => Array.from(document.querySelectorAll('input')).some(input => input.value === 'TEST_NAME'), undefined, { timeout: 5000 })
await page.click('loc=role:button[name="重命名简历"]')
await page.fill('#resume-name', `${testName}-重命名`)
await page.click('loc=role:button[name="更新草稿名称"]')
await page.click('[data-testid=save-resume]')
await page.waitForFunction(() => document.querySelector('[data-testid=save-resume]').disabled && !document.querySelector('[data-testid=save-resume] .spin'), undefined, { timeout: 10000 })
await page.click('loc=role:button[name="复制简历"]')
await page.waitForFunction(() => document.body.textContent.includes('副本'), undefined, { timeout: 3000 })
await clickCentered('[data-testid=cancel-draft]')
await page.click('loc=role:button[name="确认取消草稿"]')
await page.click('#resume-select')
await page.click(`[data-option-value="${confirmed.id}"]`)
await page.click('loc=role:button[name="删除简历"]')
await page.click('loc=role:button[name="确认删除简历"]')
await page.waitForFunction(name => !document.querySelector('#resume-select')?.textContent?.includes(name), testName, { timeout: 10000 })
await page.click('[data-testid=import-resume]')
await page.fill('#import-text', '姓名：TEST_NAME\n教育经历\n学校：TEST_SCHOOL_A\n工作经历\n公司名称：TEST_COMPANY')
await page.waitForFunction(() => document.body.textContent.includes('识别到 2 条结构化记录'), undefined, { timeout: 3000 })
const importSummary = await page.evaluate(() => ({ counts: document.querySelectorAll('.import-counts > div').length, hasSensitivePreview: document.querySelector('.import-summary')?.textContent?.includes('TEST_NAME') }))
assert.equal(importSummary.counts, 11)
assert.equal(importSummary.hasSensitivePreview, false)
await page.click('loc=role:button[name="取消导入"]')
await page.cdp('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true })
const layout = await page.evaluate(() => ({ width: innerWidth, scroll: document.documentElement.scrollWidth }))
assert.equal(layout.width, layout.scroll)
await page.screenshot({ path: '/Users/admin/Documents/ChatGPT/recruitment-agent/docs/screenshots/workspace-mobile.png' })
await page.cdp('Emulation.setDeviceMetricsOverride', { width: 1440, height: 960, deviceScaleFactor: 1, mobile: false })
await page.screenshot({ path: '/Users/admin/Documents/ChatGPT/recruitment-agent/docs/screenshots/workspace-desktop.png' })
console.log('Web acceptance passed: create, independent save readback, separate education qualification/degree, draft reload/cancel, rename, duplicate, delete, text import dialog and mobile layout')
} finally {
  await page.evaluate(original => {
    if (original === null) localStorage.removeItem('recruitment.web.v1.anonymous')
    else localStorage.setItem('recruitment.web.v1.anonymous', original)
  }, originalAuth)
}
