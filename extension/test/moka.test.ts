/** 验证 Moka 无法关闭的弹层只隔离点击动作，不再让整个共享填写流程停摆。 */
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { build } from 'esbuild'
import { chromium } from 'playwright'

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
