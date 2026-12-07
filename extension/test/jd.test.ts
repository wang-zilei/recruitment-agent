/** Exercises the shipped JD adapter on its recorded DOM shapes in an isolated browser. */
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { chromium } from 'playwright'

const chrome = process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : ''
const executablePath = existsSync(chrome) ? chrome : undefined
const projects = [
  { name: '示例项目一', start: '2020年2月29日', end: '2020-09-30' },
  { name: '示例项目二', start: '2021-04-06', end: '2021-10-09' },
]

test('JD browser: date rebind, precision, rollback, records and scoped selects', {
  skip: !executablePath && !existsSync(chromium.executablePath()) && '需要本机 Chrome 或 Playwright Chromium',
}, async () => {
  const html = await readFile(new URL('../../fixtures/jd/application.html', import.meta.url), 'utf8')
  const scripts = await Promise.all(['profile', 'mapping', 'antd', 'form-executor', 'jd-adapter'].map(name => (
    readFile(new URL(`../legacy/${name}.js`, import.meta.url), 'utf8')
  )))
  const browser = await chromium.launch({ executablePath })
  try {
    const page = await browser.newPage({ serviceWorkers: 'block', offline: true })
    // Intercept everything; the URL only exercises the adapter's exact route guard.
    await page.route('**/*', route => route.request().isNavigationRequest()
      ? route.fulfill({ contentType: 'text/html; charset=utf-8', body: html }) : route.abort())
    const run = async (input: { data: object; reject?: string; rejectClear?: boolean; stick?: string; preset?: string }) => {
      await page.goto('https://campus.jd.com/#/resume?type=present')
      await page.reload()
      await page.addScriptTag({ content: scripts.join('\n') })
      return page.evaluate(async ({ data, reject, rejectClear, stick, preset }) => {
        const fixture = window as unknown as {
          jdFixtureAudit: { dateOpens: string[]; commits: string[][]; searches: string[]; adds: number }; jdFixtureReject?: string; jdFixtureRejectClear?: boolean; jdFixtureStick?: string;
          JdPocAdapter: { fill(profile: object): Promise<{ reason?: string; report: { field: string; status: string; reason?: string }[] }> };
        }
        Object.assign(fixture, { jdFixtureReject: reject, jdFixtureRejectClear: rejectClear, jdFixtureStick: stick })
        if (preset) document.querySelector<HTMLInputElement>('[data-key="0-start"]')!.value = preset
        const start = performance.now()
        const result = await fixture.JdPocAdapter.fill(data)
        return { ...result, audit: fixture.jdFixtureAudit, timeMs: Math.round(performance.now() - start),
          dates: Array.from(document.querySelectorAll<HTMLInputElement>('.ant-calendar-picker-input'), input => input.value),
          popupCount: document.querySelectorAll('.ant-calendar-picker-container, .ant-select-dropdown').length,
          projectNames: Array.from(document.querySelectorAll<HTMLInputElement>('.program input:not([readonly])'), input => input.value),
        }
      }, input)
    }
    const success = await run({ data: { basic: { birthDate: '2000-04-12' }, education: [{ school: '示例大学', level: '本科' }], projects } })
    assert.equal(success.popupCount, 0)
    assert.deepEqual(success.dates, ['2000-04-12', '2020-02-29', '2020-09-30', '2021-04-06', '2021-10-09'])
    assert.deepEqual(success.projectNames, projects.map(record => record.name))
    assert.deepEqual(success.audit.searches, ['示例大学'])
    assert.equal(success.audit.adds, 1)
    assert.equal(success.report.filter(item => item.field === 'projects.period' && item.status === 'filled').length, 2)
    assert.equal(success.report.find(item => item.field === 'education.degree')?.status, 'filled')
    assert.equal(success.report.find(item => item.field === 'education.school')?.status, 'filled')

    const guarded = await run({ data: { basic: { birthDate: '2000-04-00' }, projects: [
      { ...projects[0], start: '2020-02' }, { ...projects[1], end: '2021-01-01' },
    ] } })
    assert.deepEqual(guarded.audit.dateOpens, [])
    assert.equal(guarded.report.find(item => item.field === 'basic.birthDate')?.reason, 'date_precision_or_format')
    assert.deepEqual(guarded.report.filter(item => item.field === 'projects.period').map(item => item.reason), ['date_precision_insufficient', 'invalid_date_range'])

    const preserved = await run({ data: { projects: projects.slice(0, 1) }, preset: '2020-02-28' })
    assert.deepEqual(preserved.audit.dateOpens, [])
    assert.deepEqual(preserved.dates, ['', '2020-02-28', ''])
    assert.equal(preserved.report.find(item => item.field === 'projects.period')?.reason, 'existing_value_preserved')

    const complementary = await run({ data: { projects: projects.slice(0, 1) }, preset: '2020-02-29' })
    assert.deepEqual(complementary.audit.dateOpens, ['0-end'])
    assert.deepEqual(complementary.dates, ['', '2020-02-29', '2020-09-30'])
    assert.equal(complementary.report.find(item => item.field === 'projects.period')?.status, 'filled')

    const rollback = await run({ data: { projects: projects.slice(0, 1) }, reject: '0-end' })
    assert.deepEqual(rollback.dates, ['', '', ''])
    assert.deepEqual(rollback.audit.commits, [['0-start', '2020-02-29'], ['0-start', '']])
    assert.equal(rollback.popupCount, 0)
    assert.deepEqual(rollback.projectNames, ['示例项目一'])
    assert.equal(rollback.report.find(item => item.field === 'projects.period')?.reason, 'jd_date_end_not_confirmed')

    const blocked = await run({ data: { projects: projects.slice(0, 1) }, reject: '0-end', rejectClear: true })
    assert.equal(blocked.reason, 'jd_date_rollback_unverified')
    assert.deepEqual(blocked.projectNames, [''])

    const stuck = await run({ data: { projects: projects.slice(0, 1) }, stick: '0-start' })
    assert.equal(stuck.reason, 'page_popup_blocked')
    assert.deepEqual(stuck.audit.dateOpens, ['0-start'])
    assert.deepEqual(stuck.projectNames, [''])
    console.log(`JD fixture successful run: ${success.timeMs} ms (fixture only)`)
  } finally { await browser.close() }
})
