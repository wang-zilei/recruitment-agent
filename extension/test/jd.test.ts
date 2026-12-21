/** Exercises the shipped JD adapter on its recorded DOM shapes in an isolated browser. */
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { build } from 'esbuild'
import { chromium } from 'playwright'
import { companySiteAdapters } from '../src/sites'
import { jdSiteAdapter } from '../src/sites/jd'

const chrome = process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : ''
const executablePath = existsSync(chrome) ? chrome : undefined
const projects = [
  { name: '示例项目一', start: '2020年2月29日', end: '2020-09-30' },
  { name: '示例项目二', start: '2021-04-06', end: '2021-10-09' },
]

test('京东进入统一 SiteAdapter 注册表，不再使用独立 legacy 路由', () => {
  const entries = companySiteAdapters.filter(entry => entry.adapter === jdSiteAdapter)
  assert.deepEqual(entries.map(entry => entry.url), ['https://campus.jd.com/'])
  assert.equal(jdSiteAdapter.platform, 'jd')
  assert.equal(jdSiteAdapter.parser, 'jd-dom-v1')
  assert.equal(typeof jdSiteAdapter.fillProfile, 'function')
})

test('JD browser: date rebind, precision, rollback, records and scoped selects', {
  skip: !executablePath && !existsSync(chromium.executablePath()) && '需要本机 Chrome 或 Playwright Chromium',
}, async () => {
  const html = await readFile(new URL('../../fixtures/jd/application.html', import.meta.url), 'utf8')
  const { resumes: [{ profile: { awards, papers } }] } = JSON.parse(await readFile(new URL('../../fixtures/full-profile.acceptance.backup.json', import.meta.url), 'utf8'))
  const scripts = await Promise.all(['profile', 'mapping', 'antd', 'form-executor', 'jd-adapter'].map(name => (
    readFile(new URL(`../legacy/${name}.js`, import.meta.url), 'utf8')
  )))
  const adapterBundle = await build({
    entryPoints: [new URL('../src/sites/jd/index.ts', import.meta.url).pathname],
    bundle: true, write: false, format: 'iife', globalName: 'jdSiteFixture', platform: 'browser',
  })
  const browser = await chromium.launch({ executablePath })
  try {
    const page = await browser.newPage({ serviceWorkers: 'block', offline: true })
    // Intercept everything; the URL only exercises the adapter's exact route guard.
    await page.route('**/*', route => route.request().isNavigationRequest()
      ? route.fulfill({ contentType: 'text/html; charset=utf-8', body: html }) : route.abort())
    const run = async (input: { data: object; reject?: string; rejectClear?: boolean; stick?: string; preset?: string; presetEnd?: string; existingRecords?: boolean; rerunAwards?: object }) => {
      await page.goto('https://campus.jd.com/#/resume?type=present')
      await page.reload()
      // tsx's function naming helper is not serialized with page.evaluate().
      await page.addScriptTag({ content: `${scripts.join('\n')}\n${adapterBundle.outputFiles[0].text}\nglobalThis.__name = fn => fn;` })
      return page.evaluate(async ({ data, reject, rejectClear, stick, preset, presetEnd, existingRecords, rerunAwards }) => {
        const fixture = window as unknown as {
          jdFixtureAudit: { dateOpens: string[]; commits: string[][]; searches: string[]; adds: number }; jdFixtureReject?: string; jdFixtureRejectClear?: boolean; jdFixtureStick?: string;
          JdPocAdapter: { fill(profile: object): Promise<{ reason?: string; report: { field: string; status: string; reason?: string }[] }> };
          jdSiteFixture: { jdSiteAdapter: { detect(root: Document): boolean; capture(root: Document): { fields: unknown[] }; fillProfile(profile: object): Promise<{ reason?: string; report: { field: string; status: string; reason?: string }[] }> } };
        }
        Object.assign(fixture, { jdFixtureReject: reject, jdFixtureRejectClear: rejectClear, jdFixtureStick: stick })
        if (preset) document.querySelector<HTMLInputElement>('[data-key="0-start"]')!.value = preset
        if (presetEnd) document.querySelector<HTMLInputElement>('[data-key="0-end"]')!.value = presetEnd
        if (existingRecords) {
          document.querySelector<HTMLButtonElement>('#patent button')!.click()
          document.querySelector<HTMLInputElement>('#patent input')!.value = '已有其他专利'
          document.querySelector<HTMLButtonElement>('#thesis button')!.click()
          document.querySelector<HTMLInputElement>('#thesis input')!.value = '已有其他论文'
          document.querySelector<HTMLInputElement>('[data-key="paper-0"]')!.value = '2022-03-04'
          document.querySelector<HTMLButtonElement>('#thesis button')!.click()
          document.querySelectorAll<HTMLInputElement>('#thesis .formGroupItem')[1].querySelector('input')!.value = '保留多余论文'
          // 只有多余卡有详情框，不能把第一篇的详情写到第二篇。
          document.querySelectorAll('#thesis .formGroupItem')[1].insertAdjacentHTML('beforeend', '<div class="fieldItem"><span>论文详情:</span><textarea>保留详情</textarea></div>')
        }
        const start = performance.now()
        const site = fixture.jdSiteFixture.jdSiteAdapter
        const siteDetected = site.detect(document)
        const siteCapture = site.capture(document)
        const result = await site.fillProfile(data)
        const readCards = (section: string) => Array.from(document.querySelectorAll(`${section} .formGroupItem`), card =>
          Array.from(card.querySelectorAll('input, textarea, .ant-select-selection'),
            node => node instanceof HTMLInputElement || node instanceof HTMLTextAreaElement
              ? node.value : node.querySelector('.ant-select-selection-selected-value')?.textContent ?? ''))
        const awardValues = readCards('#honor')
        const commits = [...fixture.jdFixtureAudit.commits]
        let rerunReport
        if (rerunAwards) {
          const name = document.querySelectorAll<HTMLInputElement>('#honor [data-award-dependent] input')[2]
          if (name) name.value = ''
          rerunReport = (await fixture.JdPocAdapter.fill(rerunAwards)).report
        }
        return { ...result, siteDetected, siteCapturedFields: siteCapture.fields.length, audit: fixture.jdFixtureAudit, timeMs: Math.round(performance.now() - start),
          dates: Array.from(document.querySelectorAll<HTMLInputElement>('.ant-calendar-picker-input'), input => input.value),
          popupCount: document.querySelectorAll('.ant-calendar-picker-container, .ant-select-dropdown').length,
          projectNames: Array.from(document.querySelectorAll<HTMLInputElement>('.program input:not([readonly])'), input => input.value),
          patents: readCards('#patent'), papers: readCards('#thesis'), awardValues, commits, rerunReport, rerunAwardValues: readCards('#honor'),
        }
      }, input)
    }
    const success = await run({ data: { basic: { birthDate: '2000-04-12' }, education: [{ school: '示例大学', level: '本科' }], projects } })
    assert.equal(success.siteDetected, true)
    assert.ok(success.siteCapturedFields > 0)
    assert.equal(success.popupCount, 0)
    assert.deepEqual(success.dates, ['2000-04-12', '2020-02-29', '2020-09-30', '2021-04-06', '2021-10-09'])
    assert.deepEqual(success.projectNames, projects.map(record => record.name))
    assert.deepEqual(success.audit.searches, ['示例大学'])
    assert.equal(success.audit.adds, 1)
    assert.equal(success.report.filter(item => item.field === 'projects.period' && item.status === 'filled').length, 2)
    assert.equal(success.report.find(item => item.field === 'education.degree')?.status, 'filled')
    assert.equal(success.report.find(item => item.field === 'education.school')?.status, 'filled')

    const mixed = await run({ data: { awards, papers }, rerunAwards: { awards: [
      { ...awards[0], type: '竞赛奖项', name: '新版竞赛奖项' },
      { ...awards[1], name: '同类型的另一条荣誉' },
      { ...awards[2], level: '校级' },
    ] } })
    const expectedAwards = [
      ['奖学金', '国家级', awards[0].name, awards[0].date, awards[0].description],
      ['评优表彰', '省市级', awards[1].name, awards[1].date, awards[1].description],
      ['竞赛奖项', '国家级', awards[2].name, awards[2].date, awards[2].description],
    ]
    assert.deepEqual(mixed.awardValues, expectedAwards)
    assert.deepEqual(mixed.rerunAwardValues, [
      ['竞赛奖项', '国家级', '新版竞赛奖项', awards[0].date, awards[0].description],
      ['评优表彰', '省市级', '同类型的另一条荣誉', awards[1].date, awards[1].description],
      ['竞赛奖项', '校级', awards[2].name, awards[2].date, awards[2].description],
    ])
    assert.deepEqual(mixed.commits.filter(([key]) => key.startsWith('paper-')), papers.map((paper: { publishedAt: string }, i: number) => [`paper-${i}`, paper.publishedAt]))
    assert.equal(mixed.report.filter(item => item.field === 'papers.publishedAt' && item.status === 'filled').length, 3)
    assert.equal(mixed.rerunReport?.filter(item => item.field === 'awards.name' && item.status === 'filled').length, 3)
    assert.deepEqual(mixed.audit.commits, mixed.commits)
    assert.equal(mixed.popupCount, 0)

    const patent = { type: '发明专利', name: '测试成果甲', registrationNumber: 'TEST-A', registrationDate: '2024-02-29', inventorOrder: '第二发明人', summary: '示例简介甲' }
    const copyright = { type: '软件著作权（软著）', name: '测试成果乙', registrationNumber: 'TEST-B', registrationDate: '2025-06-12', inventorOrder: '共同第一发明人', summary: '示例简介乙' }
    const publications = await run({ data: { patents: [patent, copyright, { type: '外观设计专利' }, {}], papers: [
      { title: '测试论文甲', publishedAt: '2025-06-18' }, { title: '测试论文乙', publishedAt: '2025-07' },
    ] } })
    assert.deepEqual(publications.patents, [
      ['发明专利', '测试成果甲', 'TEST-A', '2024-02-29', '第二发明人/第二著作人', '示例简介甲'],
      ['软件著作权（软著）', '测试成果乙', 'TEST-B', '2025-06-12', '', '示例简介乙'],
    ])
    assert.deepEqual(publications.audit.commits, [['paper-0', '2025-06-18'], ['patent-0', '2024-02-29'], ['patent-1', '2025-06-12']])
    assert.deepEqual(publications.report.filter(item => item.field === 'papers.publishedAt').map(item => [item.status, item.reason]),
      [['filled', undefined], ['needs_review', 'date_precision_insufficient']])
    assert.equal(publications.popupCount, 0)

    const existing = await run({ data: { patents: [patent], papers: [{ title: '测试论文甲', publishedAt: '2025-06-18', details: '第一篇详情' }] }, existingRecords: true })
    assert.deepEqual(existing.patents, publications.patents.slice(0, 1))
    assert.deepEqual(existing.papers, [['测试论文甲', '2025-06-18'], ['保留多余论文', '', '保留详情']])
    assert.equal(existing.report.find(item => item.field === 'papers.details')?.reason, 'row_not_found')
    assert.equal(existing.report.find(item => item.field === 'papers.publishedAt')?.status, 'filled')
    assert.deepEqual(existing.audit.dateOpens, ['paper-0', 'patent-0'])

    const guarded = await run({ data: { basic: { birthDate: '2000-04-00' }, projects: [
      { ...projects[0], start: '2020-02' }, { ...projects[1], end: '2021-01-01' },
    ] } })
    assert.deepEqual(guarded.audit.dateOpens, [])
    assert.equal(guarded.report.find(item => item.field === 'basic.birthDate')?.reason, 'date_precision_or_format')
    assert.deepEqual(guarded.report.filter(item => item.field === 'projects.period').map(item => item.reason), ['date_precision_insufficient', 'invalid_date_range'])

    const replaced = await run({ data: { projects: projects.slice(0, 1) }, preset: '2019-02-28', presetEnd: '2019-09-30' })
    assert.deepEqual(replaced.audit.dateOpens, ['0-end', '0-start'])
    assert.deepEqual(replaced.dates, ['', '2020-02-29', '2020-09-30'])
    assert.equal(replaced.report.find(item => item.field === 'projects.period')?.status, 'filled')

    const restored = await run({ data: { projects: projects.slice(0, 1) }, preset: '2020-02-28', presetEnd: '2020-10-01', reject: '0-end' })
    assert.deepEqual(restored.dates, ['', '2020-02-28', '2020-10-01'])
    assert.deepEqual(restored.audit.commits, [['0-start', '2020-02-29'], ['0-start', '2020-02-28']])
    assert.equal(restored.report.find(item => item.field === 'projects.period')?.reason, 'jd_date_end_not_confirmed')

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
