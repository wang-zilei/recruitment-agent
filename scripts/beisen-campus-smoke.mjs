/** 文件作用：在脱敏校招教育变体页回归北森地区下钻、日期分流、增栏、派生字段和只读 DOM 审计。 */
import assert from 'node:assert/strict'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { auditBeisenDom } from './beisen-dom-audit.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
let server
let browser
try {
  server = await createServer({
    root: path.join(root, 'web'),
    configFile: path.join(root, 'web/vite.config.ts'),
    server: { host: '127.0.0.1', port: 5190, strictPort: false },
    logLevel: 'error',
  })
  await server.listen()
  const address = server.httpServer?.address()
  const port = typeof address === 'object' && address ? address.port : 5190
  const origin = `http://127.0.0.1:${port}`
  browser = await chromium.launch({ headless: true })
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
  page.on('pageerror', error => console.error('fixture pageerror', error.message))
  await page.goto(`${origin}/fixtures/beisen/campus-education-variant.html`, { waitUntil: 'networkidle' })

  const result = await page.evaluate(async modules => {
    const { RecruitmentRuntime } = await import(modules + 'extension/src/runtime.ts')
    const { testProfile } = await import(modules + 'tests/support/profile.ts')
    const profile = testProfile()
    const baseEducation = testProfile().education[0]
    const baseLanguage = testProfile().languages[0]
    profile.basic.nativePlace = { province: '江苏省', city: '南京市', district: '鼓楼区' }
    profile.basic.birthDate = '1998-05-12'
    profile.basic.phone = '00000000000'
    profile.basic.email = 'test@example.invalid'
    profile.basic.ethnicity = '汉族'
    profile.basic.politicalStatus = '共青团员'
    profile.languages = [
      { ...baseLanguage, id: 'test-lang-en', name: '英语', certificate: 'CET-6', score: '586' },
      { ...baseLanguage, id: 'test-lang-ja', name: '日语', certificate: 'JLPT N2', score: '148' },
      { ...baseLanguage, id: 'test-lang-fr', name: '法语', certificate: 'DELF B1', score: '76' },
    ]
    profile.education = [
      { ...baseEducation, id: 'test-edu-1', school: '测试大学', level: '本科', major: '测试专业一', start: '2015-09-01', end: '2019-06-30', gpa: '3.82/4.0', majorRanking: '前15%', studyMode: '全日制统招', courses: '测试课程一' },
      { ...baseEducation, id: 'test-edu-2', school: '示例大学', level: '硕士', major: '测试专业二', start: '2019-09-01', end: '2022-06-30', gpa: '3.76/4.0', majorRanking: '前20%', studyMode: '全日制统招', courses: '测试课程二' },
      { ...baseEducation, id: 'test-edu-3', school: '样例大学', level: '博士', major: '测试专业三', start: '2022-09-01', end: '2025-06-30', gpa: '3.88/4.0', majorRanking: '前10%', studyMode: '全日制统招', courses: '测试课程三', isHighestDegree: '是' },
    ]
    const runtime = new RecruitmentRuntime(document.body, {
      loadWorkspace: async () => ({
        resumes: [{ id: 'test', name: 'TEST_RESUME', profile, revision: 1, updatedAt: '' }],
        activeResumeId: 'test',
        installId: 'test',
        connected: false,
        offline: true,
      }),
      selectResume: async () => {},
      saveLog: async () => {},
    })
    await runtime.init()
    const state = await runtime.startFill()
    const snapshot = runtime.capture()
    const values = label => [...document.querySelectorAll('.form-item--phoenix')]
      .filter(item => item.querySelector('.form-item__text')?.textContent.replace(/\s+/g, ' ').trim() === label)
      .map(item => {
        const text = item.querySelector('input.phoenix-input__input,textarea.phoenix-textarea__realTextarea')
        if (text) return text.value
        const radio = item.querySelector('.phoenix-radio--checked .phoenix-radio__radio-text')
        if (radio) return radio.textContent
        return item.querySelector('.phoenix-select__content')?.getAttribute('label') || ''
      })
    return {
      status: state.status,
      summary: state.summary,
      failed: state.results.filter(item => item.status === 'failed'),
      skipped: state.results.filter(item => item.status === 'skipped'),
      manual: state.results.filter(item => item.status === 'manual').map(item => ({ label: item.label, reason: item.reason })),
      sections: snapshot.sections.map(section => section.label),
      groups: snapshot.repeatableGroups.map(group => ({ key: group.canonicalGroup, count: group.recordCount })),
      values: {
        nativePlace: values('籍贯'),
        graduation: values('毕业时间'),
        studyMode: values('学习形式'),
        languages: values('外语语种'),
        languageLevel: values('外语等级水平'),
        englishScore: values('英语等级成绩'),
        schools: values('学校名称'),
        ranks: values('专业排名'),
        courses: values('专业课程'),
        phone: values('手机号码'),
        question: [...document.querySelectorAll('section')].find(section => section.firstElementChild?.textContent === '附加问题')?.querySelector('textarea')?.value || '',
      },
      fixtureAudit: window.BeisenCampusFixtureAudit,
    }
  }, `${origin}/@fs${root}/`)

  const audit = await page.evaluate(auditBeisenDom)
  assert.equal(result.status, 'closed')
  assert.deepEqual(result.summary, { filled: 39, failed: 0, manual: 11, skipped: 0 })
  assert.deepEqual(result.failed, [])
  assert.deepEqual(result.skipped, [])
  assert.deepEqual(result.sections, ['个人信息', '教育经历', '简历附件', '附加问题'])
  assert.deepEqual(result.groups, [{ key: 'education', count: 3 }])
  assert.equal(result.fixtureAudit.added, 2)
  assert.deepEqual(result.values, {
    nativePlace: ['鼓楼区'],
    graduation: ['2025-06-30'],
    studyMode: ['全国普通高等院校全日制'],
    languages: ['英语、日语、法语'],
    languageLevel: ['CET-6、JLPT N2、DELF B1'],
    englishScore: ['586'],
    schools: ['测试大学', '示例大学', '样例大学'],
    ranks: ['前20%', '前20%', '前10%'],
    courses: ['测试课程一', '测试课程二', '测试课程三'],
    phone: ['13900000000'],
    question: '',
  })
  assert.equal(audit.length, 48)
  assert.equal(audit.filter(row => row.required).length, 44)
  assert.deepEqual(audit.filter(row => row.error), [])
  assert.deepEqual(
    audit.filter(row => row.required && !row.value && !row.disabled).map(row => row.label),
    ['海外留学经历', '通讯地址', '证件照', '是否接受调剂', '意向工作地点（精确到省）', '是否接受海外调派', '是否挂科，并说明', '简历附件（重要：请上传简历附件）', '请仔细阅读岗位介绍，列出本人与岗位相关的课程、或实习实践经历、或科研经历等其中一项即可（字数不限）'],
  )

  await page.reload({ waitUntil: 'networkidle' })
  const language = page.locator('.form-item').filter({ has: page.locator('.form-item__text', { hasText: /^外语语种$/ }) }).locator('input.phoenix-input__input')
  await language.focus()
  await language.blur()
  const errorAudit = await page.evaluate(auditBeisenDom)
  const errorRow = errorAudit.find(row => row.label === '外语语种')
  assert.equal(errorRow?.error, '必填')

  console.log(JSON.stringify({
    status: result.status,
    summary: result.summary,
    educationRecords: result.groups[0]?.count,
    domAudit: {
      total: audit.length,
      required: audit.filter(row => row.required).length,
      unfilledRequired: audit.filter(row => row.required && !row.value && !row.disabled).map(row => row.label),
      errors: audit.filter(row => row.error).length,
    },
    errorAudit: { label: errorRow?.label, error: errorRow?.error },
  }, null, 2))
} finally {
  await browser?.close().catch(() => {})
  await server?.close().catch(() => {})
}
