/** Moka 温氏申请表变体回归：Sugar Design 下拉、日期范围、无门控多记录、必填标记与只读 DOM 审计。 */
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { build } from 'esbuild'
import { chromium } from 'playwright'
import { testProfile } from '../../tests/support/profile'

type AuditRow = { label: string; required: boolean; value: string; error: string | null; disabled: boolean; context?: string; record?: number }
type AuditResult = { rows: AuditRow[]; pageErrors: string[] }
type RuntimeResult = { label?: string; status: string; reason: string; verified: boolean }

test('Moka 温氏租户结构：只采集申请表、识别必填、直接点选日期和月份面板并扩展多记录', {
  skip: existsSync(chromium.executablePath()) ? false : '需要本机 Playwright Chromium 执行 DOM 回归',
}, async () => {
  const html = await readFile(new URL('../../fixtures/moka/wens-92366.html', import.meta.url), 'utf8')
  const bundle = await build({
    stdin: {
      contents: [
        "export { mokaPageSnapshot } from './extension/src/platforms/moka'",
        "export { mokaCaptureAdapter } from './extension/src/platforms/moka'",
        "export { RecruitmentRuntime } from './extension/src/runtime'",
        "export { mokaDomAudit } from './scripts/moka-dom-audit.mjs'",
      ].join('\n'),
      resolveDir: new URL('../../', import.meta.url).pathname,
      loader: 'ts',
    },
    bundle: true, write: false, format: 'iife', globalName: 'mokaWensFixture', platform: 'browser',
  })

  const browser = await chromium.launch()
  try {
    const target = await browser.newPage({ serviceWorkers: 'block' })
    await target.route('**/*', route => route.request().isNavigationRequest()
      ? route.fulfill({ contentType: 'text/html; charset=utf-8', body: html })
      : route.abort())
    await target.goto('https://fixture.invalid/moka/wens-92366')
    await target.addScriptTag({ content: `${bundle.outputFiles[0].text}\nglobalThis.__name = fn => fn;` })

    const initial = await target.evaluate(() => {
      const fixture = (window as unknown as {
        mokaWensFixture: {
          mokaPageSnapshot: (root: Element) => {
            fields: Array<{ label: string; controlType: string; required: boolean; recordIndex: number }>
            repeatableGroups: Array<{ canonicalGroup: string; recordCount: number; addButtonId: string | null }>
          }
          mokaDomAudit: () => AuditResult
          mokaCaptureAdapter: { popupSelector: string }
        }
      }).mokaWensFixture
      const snapshot = fixture.mokaPageSnapshot(document.body)
      const audit = fixture.mokaDomAudit()
      const menu = document.querySelector('[class*="sd-Dropdown-dropdown-"]')
      const menuHtml = menu?.innerHTML || ''
      const popupReadyWithOptions = !!menu?.matches(fixture.mokaCaptureAdapter.popupSelector)
      if (menu) menu.innerHTML = '<div class="sd-Select-no-result-fixture">加载中</div>'
      const popupHiddenWhileLoading = !!menu?.matches(fixture.mokaCaptureAdapter.popupSelector)
      if (menu) menu.innerHTML = menuHtml
      return {
        labels: snapshot.fields.map(field => field.label),
        required: snapshot.fields.filter(field => field.required).map(field => field.label),
        types: Object.fromEntries(snapshot.fields.filter(field => ['毕业时间', '就读时间', '起止时间', '获奖时间', '出生日期 (年龄)'].includes(field.label)).map(field => [field.label, field.controlType])),
        groups: snapshot.repeatableGroups.map(group => ({ key: group.canonicalGroup, count: group.recordCount, add: !!group.addButtonId })),
        auditRows: audit.rows.length,
        auditRequired: audit.rows.filter(row => row.required).map(row => row.label),
        auditUnfilled: audit.rows.filter(row => row.required && !row.value && !row.disabled).map(row => row.label),
        pageErrors: audit.pageErrors,
        popupReadyWithOptions,
        popupHiddenWhileLoading,
      }
    })

    assert.equal(initial.labels.includes(''), false)
    assert.equal(initial.labels.includes('输入职位关键字'), false)
    assert.equal(initial.labels.includes('同步更新在线简历'), false)
    assert.equal(initial.labels.includes('意向工作城市'), true)
    assert.deepEqual(
      [...initial.required].sort(),
      ['意向工作城市', '姓名', '手机号码', '邮箱', '性别', '出生日期 (年龄)', '民族', '籍贯', '最高学历', '毕业时间', '是否接受工作地点调剂', '招聘信息获取渠道', '就读时间', '学校名称', '专业名称', '学历', '学习形式'].sort(),
    )
    assert.equal(initial.required.includes('手机区号'), false)
    assert.equal(initial.types['毕业时间'], 'month')
    assert.equal(initial.types['获奖时间'], 'month')
    assert.equal(initial.types['出生日期 (年龄)'], 'month')
    assert.equal(initial.types['就读时间'], 'date_range')
    assert.equal(initial.groups.filter(group => group.key !== 'education').every(group => group.count === 1 && group.add), true)
    assert.equal(initial.groups.find(group => group.key === 'education')?.add, true)
    assert.equal(initial.auditRows, 34)
    assert.equal(initial.auditRequired.length, 18)
    assert.equal(initial.auditUnfilled.includes('上传简历'), true)
    assert.equal(initial.pageErrors.length, 0)
    assert.equal(initial.popupReadyWithOptions, true)
    assert.equal(initial.popupHiddenWhileLoading, false)

    const errorAudit = await target.evaluate(() => {
      const fixture = (window as unknown as { mokaWensFixture: { mokaDomAudit: () => AuditResult } }).mokaWensFixture
      const nameRow = [...document.querySelectorAll('[class*="apply-field-"]')].find(row => (row.querySelector('[class*="title-"]')?.textContent || '').trim() === '姓名')
      nameRow?.querySelector('.ctrl-fixture')?.classList.add('error-ssB9wMzEaC')
      const message = document.createElement('span')
      message.className = 'sd-BaseInput-error-message-fixture'
      message.textContent = '必填项未填写'
      nameRow?.querySelector('.describe-fixture')?.append(message)
      const pageError = document.createElement('div')
      pageError.className = 'error-message-fixture'
      pageError.textContent = '页面级错误测试'
      document.body.append(pageError)
      const result = fixture.mokaDomAudit()
      nameRow?.querySelector('.ctrl-fixture')?.classList.remove('error-ssB9wMzEaC')
      message.remove()
      pageError.remove()
      return { nameError: result.rows.find(row => row.label === '姓名')?.error, pageErrors: result.pageErrors }
    })
    assert.equal(errorAudit.nameError, '必填项未填写')
    assert.equal(errorAudit.pageErrors.includes('页面级错误测试'), true)

    const profile = testProfile()
    profile.basic.ethnicity = '汉族'
    profile.basic.nativePlace = { province: 'TEST_PROVINCE', city: 'TEST_CITY', district: 'TEST_DISTRICT' }
    for (const row of profile.education) row.studyMode = '全日制'
    profile.internships.push({
      ...profile.internships[0], id: 'test-intern-2', organization: 'TEST_ORGANIZATION_B', role: 'TEST_ROLE_B',
      start: '2024-01', end: '2024-12', description: 'TEST_DESCRIPTION_B',
    })
    profile.projects.push({
      ...profile.projects[0], id: 'test-project-2', name: 'TEST_PROJECT_B', role: 'TEST_ROLE_B',
      start: '2024-03', end: '至今', description: 'TEST_DESCRIPTION_B', responsibilities: 'TEST_RESPONSIBILITY_B',
    })
    profile.awards.push({ ...profile.awards[0], id: 'test-award-2', name: 'TEST_AWARD_B', date: '2024-06-01' })

    const result = await target.evaluate(async ({ profile }) => {
      const fixture = (window as unknown as {
        mokaWensFixture: {
          RecruitmentRuntime: new (root: unknown, transport: unknown) => {
            init: () => Promise<unknown>
            startFill: () => Promise<{ status: string; summary: { filled: number; failed: number; manual: number }; results: RuntimeResult[] }>
            capture: () => { repeatableGroups: Array<{ canonicalGroup: string; recordCount: number }> }
          }
          mokaDomAudit: () => AuditResult
        }
      }).mokaWensFixture
      const phoneCode = document.querySelector('[data-phone-code] [class*="sd-Input-display-value-"]')
      const phoneNumber = document.querySelector('[data-phone-number]') as HTMLInputElement | null
      if (phoneCode) phoneCode.textContent = '+86'
      if (phoneNumber) phoneNumber.value = '13800138000'
      const previousProject = document.querySelector('[data-record-fixture="projects"]')!
      previousProject.querySelector<HTMLInputElement>('[data-ongoing]')!.click()
      const filesBefore = [...document.querySelectorAll('input[type="file"]')]
      const resume = { id: 'resume-1', name: 'Synthetic', revision: 1, updatedAt: new Date().toISOString(), profile }
      const transport = {
        loadWorkspace: async () => ({ resumes: [resume], activeResumeId: resume.id, installId: 'test', connected: false, offline: true }),
        selectResume: async () => {},
        createSession: async () => { throw new Error('offline') },
        analyze: async () => { throw new Error('offline') },
        plan: async () => { throw new Error('offline') },
        clientPlan: async () => {},
        event: async () => {},
        popup: async () => ({ optionId: null }),
        saveLog: async () => {},
      }
      const runtime = new fixture.RecruitmentRuntime(document.body, transport)
      await runtime.init()
      const state = await runtime.startFill()
      const snapshot = runtime.capture()
      const audit = fixture.mokaDomAudit()
      const fixtureAudit = (window as unknown as { FixtureAudit: { forbiddenClicks: string[]; syncToggles: number; optionClicks: number; monthPickerClicks: number; dateTyping: Array<{ part: string; query: string }> } }).FixtureAudit
      const phoneCodeAfter = document.querySelector('[data-phone-code] [class*="sd-Input-display-value-"]')?.textContent?.trim() || ''
      const phoneNumberAfter = document.querySelector('[data-phone-number]') as HTMLInputElement | null
      const birthInput = document.querySelector('.day_info-fixture input') as HTMLInputElement | null
      const educationDates = [...document.querySelectorAll('[data-record-fixture="education"]')].map(record => [...record.querySelectorAll('[data-date-row] [data-dropdown-id]')].map(part => (part.querySelector('[class*="sd-Input-display-value-"]')?.textContent || '').trim()))
      const ongoingRow = [...document.querySelectorAll('[data-record-fixture="projects"]')].at(-1)?.querySelector('[data-date-row]')
      return {
        status: state.status,
        summary: state.summary,
        results: state.results,
        groups: snapshot.repeatableGroups.map(group => ({ key: group.canonicalGroup, count: group.recordCount })),
        phoneCodeAfter,
        phoneNumberAfter: phoneNumberAfter?.value || '',
        filesUntouched: filesBefore.length > 0 && filesBefore.every(input => input.isConnected),
        projectDates: [...previousProject.querySelectorAll('[data-date-row] [data-dropdown-id] [class*="sd-Input-display-value-"]')].map(node => node.textContent?.trim()),
        birthValue: birthInput?.value || '',
        educationDates,
        ongoing: {
          checked: !!(ongoingRow?.querySelector('input[type="checkbox"]') as HTMLInputElement | null)?.checked,
          remainingDropdowns: ongoingRow?.querySelectorAll('[data-dropdown-id]').length,
        },
        auditUnfilled: audit.rows.filter(row => row.required && !row.value && !row.disabled).map(row => row.label),
        auditPageErrors: audit.pageErrors,
        forbiddenClicks: fixtureAudit.forbiddenClicks,
        syncToggles: fixtureAudit.syncToggles,
        syncChecked: (document.querySelector('[data-sync-resume]') as HTMLInputElement | null)?.checked,
        globalSearch: (document.querySelector('#globalJobSearch') as HTMLInputElement | null)?.value,
        optionClicks: fixtureAudit.optionClicks,
        monthPickerClicks: fixtureAudit.monthPickerClicks,
        monthTyping: fixtureAudit.dateTyping.filter(item => /month$/.test(item.part || '')),
      }
    }, { profile })

    assert.equal(result.status, 'closed')
    assert.equal(result.summary.failed, 0)
    assert.ok(result.summary.filled > 20)
    assert.equal(result.phoneCodeAfter, '+86')
    assert.equal(result.phoneNumberAfter, profile.basic.phone)
    assert.equal(result.filesUntouched, true)
    assert.deepEqual(result.projectDates, ['2025', '3', '2025', '9'])
    assert.equal(result.results.find(item => item.label === '手机号码')?.verified, true)
    const birthResult = result.results.find(item => item.label === '出生日期 (年龄)')
    assert.equal(birthResult?.status, 'filled')
    assert.equal(birthResult?.reason, 'verified')
    assert.equal(birthResult?.verified, true)
    assert.match(result.birthValue, /^2000-06 \(\d+岁\)$/)
    assert.equal(result.monthPickerClicks, 1)
    assert.deepEqual(result.educationDates, [['2019', '9', '2023', '6'], ['2023', '9', '2026', '6']])
    assert.deepEqual(result.ongoing, { checked: true, remainingDropdowns: 2 })
    assert.deepEqual(result.groups.map(group => group.count), [2, 2, 2, 2])
    assert.deepEqual(result.monthTyping, [])
    assert.ok(result.optionClicks > 20)
    assert.equal(result.forbiddenClicks.length, 0)
    assert.equal(result.syncToggles, 0)
    assert.equal(result.syncChecked, true)
    assert.equal(result.globalSearch, '')
    assert.equal(result.auditPageErrors.length, 0)
    assert.equal(result.auditUnfilled.includes('出生日期 (年龄)'), false)
    assert.equal(result.auditUnfilled.includes('上传简历'), true)
    assert.equal(result.auditUnfilled.includes('姓名'), false)
    assert.equal(result.auditUnfilled.includes('手机号码'), false)
  } finally {
    await browser.close()
  }
})
