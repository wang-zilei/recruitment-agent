/** 验证 Moka 无法关闭的弹层只隔离点击动作，不再让整个共享填写流程停摆。 */
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { build } from 'esbuild'
import { chromium } from 'playwright'
import { mokaMonthReadback } from '../src/platforms/moka/controls'

test('Moka 月份回读只核对稳定年月，不把页面年龄显示当作字段值', () => {
  assert.equal(mokaMonthReadback('1990-02 (36岁)'), '1990-02')
  assert.equal(mokaMonthReadback('2000-06（测试）'), '2000-06')
  assert.equal(mokaMonthReadback('2000-06'), '2000-06')
  assert.equal(mokaMonthReadback(''), '')
})

test('Moka 弹层残留时停止后续点击和增栏，但不把整页流程判成 blocked', {
  skip: existsSync(chromium.executablePath()) ? false : '需要本机 Playwright Chromium 执行 DOM 回归',
}, async () => {
  const html = await readFile(new URL('../../fixtures/platform-adapters.html', import.meta.url), 'utf8')
  const bundle = await build({
    stdin: {
      contents: "export { RecruitmentRuntime } from './extension/src/runtime'\nexport { testProfile } from './tests/support/profile'",
      resolveDir: new URL('../../', import.meta.url).pathname,
      loader: 'ts',
    },
    bundle: true, write: false, format: 'iife', globalName: 'mokaRuntimeFixture', platform: 'browser',
  })
  const browser = await chromium.launch()
  try {
    const target = await browser.newPage({ serviceWorkers: 'block' })
    await target.route('**/*', route => route.request().isNavigationRequest()
      ? route.fulfill({ contentType: 'text/html; charset=utf-8', body: html })
      : route.abort())
    await target.goto('https://fixture.invalid/moka?mode=moka&close=gate-uncloseable')
    await target.addScriptTag({ content: `${bundle.outputFiles[0].text}\nglobalThis.__name = fn => fn;` })
    const output = await target.evaluate(async () => {
      const fixture = (window as unknown as {
        mokaRuntimeFixture: {
          RecruitmentRuntime: new (root: unknown, transport: unknown) => {
            init: () => Promise<unknown>
            startFill: () => Promise<{ status: string; results: Array<{ status: string; reason: string; label?: string }> }>
          }
          testProfile: () => { projects: Array<{ end: string }> }
        }
      }).mokaRuntimeFixture
      const profile = fixture.testProfile()
      profile.projects[0].end = '至今'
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
      let addClicks = 0
      document.addEventListener('click', event => {
        if ((event.target as Element | null)?.closest?.('[data-add-record]')) addClicks++
      }, true)
      const runtime = new fixture.RecruitmentRuntime(document.body, transport)
      await runtime.init()
      const state = await runtime.startFill()
      return {
        status: state.status,
        addClicks,
        popupNotClosed: state.results.some(result => result.reason?.startsWith('popup_not_closed')),
        schoolFilled: state.results.some(result => result.label === '学校名称' && result.status === 'filled'),
      }
    })
    assert.equal(output.status, 'closed')
    assert.equal(output.addClicks, 0)
    assert.equal(output.popupNotClosed, true)
    assert.equal(output.schoolFilled, false)
  } finally {
    await browser.close()
  }
})

test('Moka 租户 Sugar Design 表单：日期直选、必填标记、别名字段和联动语言字段回归', {
  skip: existsSync(chromium.executablePath()) ? false : '需要本机 Playwright Chromium 执行 DOM 回归',
}, async () => {
  const html = await readFile(new URL('../../fixtures/moka/sugar-tenant-form.html', import.meta.url), 'utf8')
  const bundle = await build({
    stdin: {
      contents: "export { RecruitmentRuntime } from './extension/src/runtime'\nexport { mokaPageSnapshot } from './extension/src/platforms/moka'\nexport { testProfile } from './tests/support/profile'",
      resolveDir: new URL('../../', import.meta.url).pathname,
      loader: 'ts',
    },
    bundle: true, write: false, format: 'iife', globalName: 'mokaTenantFixture', platform: 'browser',
  })
  const browser = await chromium.launch()
  try {
    const target = await browser.newPage({ serviceWorkers: 'block' })
    await target.route('**/*', route => route.request().isNavigationRequest()
      ? route.fulfill({ contentType: 'text/html; charset=utf-8', body: html })
      : route.abort())
    await target.goto('https://fixture.invalid/moka?mode=moka')
    await target.evaluate(() => {
      let sequence = 0
      if (!crypto.randomUUID) (crypto as unknown as { randomUUID: () => string }).randomUUID = () => `00000000-0000-4000-8000-${String(++sequence).padStart(12, '0')}`
    })
    await target.addScriptTag({ content: `${bundle.outputFiles[0].text}\nglobalThis.__name = fn => fn;` })
    const output = await target.evaluate(async () => {
      const fixture = (window as unknown as {
        mokaTenantFixture: {
          RecruitmentRuntime: new (root: unknown, transport: unknown) => {
            init: () => Promise<unknown>
            startFill: () => Promise<{ status: string; summary: { filled: number; failed: number; manual: number }; results: Array<{ fieldId: string; label?: string; status: string; reason: string; mappingTier?: string }> }>
          }
          mokaPageSnapshot: (root: unknown) => { fields: Array<{ label: string; ariaLabel: string; controlType: string; required: boolean; recordIndex: number }> }
          testProfile: () => {
            education: Array<Record<string, unknown>>
            internships: Array<Record<string, unknown>>
            languages: Array<Record<string, unknown>>
            awards: Array<Record<string, unknown>>
          }
        }
      }).mokaTenantFixture
      const before = fixture.mokaPageSnapshot(document)
      const profile = fixture.testProfile()
      profile.education = [
        { ...profile.education[0], id: 'edu-1', school: 'TEST_SCHOOL_A', college: 'TEST_COLLEGE_A', studyMode: '全日制统招', start: '2015-09-01', end: '2019-06-30' },
        { ...profile.education[1], id: 'edu-2', school: 'TEST_SCHOOL_B', college: 'TEST_COLLEGE_B', studyMode: '全日制统招', start: '2019-09-01', end: '2022-06-30' },
      ]
      profile.internships = [{ ...profile.internships[0], id: 'intern-1', organization: 'TEST_INTERN', start: '2017-07-01', end: '2017-09-30' }]
      profile.languages = [
        { ...profile.languages[0], id: 'lang-1', name: '英语', certificate: 'CET-6' },
        { ...profile.languages[0], id: 'lang-2', name: '日语', certificate: 'JLPT N2' },
        { ...profile.languages[0], id: 'lang-3', name: '法语', certificate: 'DELF B1' },
      ]
      profile.awards = [
        { ...profile.awards[0], id: 'award-1', name: 'TEST_AWARD_1', date: '2021-10-15' },
        { ...profile.awards[0], id: 'award-2', name: 'TEST_AWARD_2', date: '2022-06-20' },
      ]
      const resume = { id: 'resume-1', name: 'Synthetic Moka tenant', revision: 1, updatedAt: new Date().toISOString(), profile }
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
      const after = fixture.mokaPageSnapshot(document)
      const records = [...document.querySelectorAll('.apply-fields-fixture')].map(record => ({
        group: record.closest('section')?.getAttribute('data-nav-id') || '',
        values: [...record.querySelectorAll('.sd-Dropdown-container-fixture')].map(dropdown => (dropdown as HTMLElement).dataset.selected || dropdown.querySelector('.sd-Input-display-value-fixture')?.textContent || ''),
        text: [...record.querySelectorAll('input:not([type="checkbox"])')].map(input => (input as HTMLInputElement).value),
      }))
      return {
        before: {
          privacyCaptured: before.fields.some(field => field.label === '隐私声明'),
          required: before.fields.find(field => field.label === '就读时间')?.required,
          aliases: before.fields.filter(field => ['所属学院', '学习类型', '外语能力类型'].includes(field.label)).map(field => [field.label, field.ariaLabel]),
        },
        afterAliases: after.fields.filter(field => ['英语能力等级', '日语能力等级'].includes(field.label)).map(field => [field.label, field.ariaLabel]),
        status: state.status,
        summary: state.summary,
        failed: state.results.filter(result => result.status === 'failed').map(result => ({ label: result.label, reason: result.reason })),
        filled: state.results.filter(result => result.status === 'filled').map(result => result.label),
        languageTiers: state.results.filter(result => result.label === '外语能力类型').map(result => result.mappingTier),
        records,
        privacyChecked: (document.querySelector('.confirm_info-fixture input') as HTMLInputElement | null)?.checked,
      }
    })
    assert.equal(output.status, 'closed')
    assert.equal(output.summary.failed, 0)
    assert.deepEqual(output.failed, [])
    assert.equal(output.before.privacyCaptured, false)
    assert.equal(output.before.required, true)
    assert.deepEqual(Object.fromEntries(output.before.aliases), {
      所属学院: '学院',
      学习类型: '受教育类型',
      外语能力类型: '语言',
    })
    assert.ok(output.afterAliases.some(alias => alias[0] === '英语能力等级' && alias[1] === '考试名称'))
    assert.ok(output.afterAliases.some(alias => alias[0] === '日语能力等级' && alias[1] === '考试名称'))
    assert.equal(output.privacyChecked, false)
    assert.equal(output.filled.filter(label => label === '就读时间').length, 2)
    assert.equal(output.filled.filter(label => label === '起止时间').length, 1)
    assert.equal(output.filled.filter(label => label === '获奖时间').length, 2)
    assert.equal(output.filled.filter(label => label === '外语能力类型').length, 3)
    assert.equal(output.filled.filter(label => label === '英语能力等级').length, 1)
    assert.equal(output.filled.filter(label => label === '日语能力等级').length, 1)
    assert.deepEqual(output.languageTiers, ['exact', 'exact', 'fallback_other'])
    const education = output.records.filter(record => record.group === 'block-educationInfo')
    assert.equal(education.length, 2)
    assert.deepEqual(education.map(record => record.values.join('|')), ['全日制|2015|9|2019|6', '全日制|2019|9|2022|6'])
    const internships = output.records.filter(record => record.group === 'block-practiceInfo')
    assert.deepEqual(internships.map(record => record.values.join('|')), ['2017|7|2017|9'])
    const awards = output.records.filter(record => record.group === 'block-awardInfo')
    assert.deepEqual(awards.map(record => record.values.join('|')), ['2021|10', '2022|6'])
    const languages = output.records.filter(record => record.group === 'block-languageInfo')
    assert.deepEqual(languages.map(record => record.values.filter(Boolean)), [['英语', 'CET-6'], ['日语', 'JLPT-N2'], ['其他或无']])
  } finally {
    await browser.close()
  }
})
