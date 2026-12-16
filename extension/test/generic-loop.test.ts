/** 用脱敏页面验证插件通用路径的重新采集、执行、停止和最终回读。 */
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { build } from 'esbuild'
import { chromium, type Browser, type Page } from 'playwright'
import type { RuntimeTransport } from '../src/client'
import type { RecruitmentRuntime } from '../src/runtime'
import type { PageCapture } from '../src/capture'
import { cascaderSuggestion, type FormExecutor } from '../src/executor'
import { testProfile } from '../../tests/support/profile'
import { harness } from '../../server/test/helpers'

type Fixture = {
  RecruitmentRuntime: typeof RecruitmentRuntime
  PageCapture: typeof PageCapture
  FormExecutor: typeof FormExecutor
  testProfile: typeof testProfile
}

let browser: Browser
let bundle: string
before(async () => {
  const buildResult = await build({
    stdin: {
      contents: [
        "export { RecruitmentRuntime } from './extension/src/runtime'",
        "export { PageCapture } from './extension/src/capture'",
        "export { FormExecutor } from './extension/src/executor'",
        "export { testProfile } from './tests/support/profile'",
      ].join('\n'),
      resolveDir: new URL('../../', import.meta.url).pathname, loader: 'ts',
    },
    bundle: true, write: false, format: 'iife', globalName: 'fixture', platform: 'browser',
  })
  bundle = buildResult.outputFiles[0].text
  browser = await chromium.launch()
})
after(async () => { await browser?.close() })

async function openForm(html: string) {
  const page = await browser.newPage({ serviceWorkers: 'block' })
  await page.route('**/*', route => route.request().isNavigationRequest()
    ? route.fulfill({ contentType: 'text/html; charset=utf-8', body: html }) : route.abort())
  await page.goto('https://example.com/apply')
  await page.addScriptTag({ content: `${bundle}\nglobalThis.__name = fn => fn;` })
  return page
}

async function fill(page: Page, online = false) {
  return page.evaluate(async connected => {
    const { fixture, request } = window as unknown as { fixture: Fixture; request: <T>(path: string, body: unknown) => Promise<T> }
    const resume = { id: 'resume-1', name: '测试', profile: fixture.testProfile(), revision: 1, updatedAt: new Date().toISOString() }
    const calls: boolean[] = []
    const transport: RuntimeTransport = {
      loadWorkspace: async () => ({ resumes: [resume], activeResumeId: resume.id, installId: 'test', connected, offline: !connected }),
      createSession: async () => 'test-session',
      analyze: (_id, snapshot, options) => {
        calls.push(!!options?.skipModel)
        return request('analyze-page' + (options?.skipModel ? '?skipModel=1' : ''), snapshot)
      },
      plan: (_id, pageModel, _company, _position, options) => request('build-plan' + (options?.skipModel ? '?skipModel=1' : ''), { pageModel }),
      event: async (_id, body) => { await request('client-event', body) },
      saveLog: async () => {},
      selectResume: async () => { throw new Error('unexpected_resume_change') },
      clientPlan: async () => { throw new Error('unexpected_client_plan') },
      popup: async () => { throw new Error('unexpected_popup_decision') },
    }
    const runtime = new fixture.RecruitmentRuntime(document, transport)
    await runtime.refresh()
    const state = await runtime.startFill()
    return { calls, state, values: Array.from(document.querySelectorAll('input'), input => input.value) }
  }, online)
}

const basic = '<title>招聘申请</title><label>姓名<input name="fullName"></label><label>手机号<input name="phone"></label><label>邮箱<input name="email"></label>'

test('唯一的同名末级地区也必须与简历中的上级地区相符', () => {
  const choice = { id: '1', label: '中国 / 长春市 / 朝阳区', value: '1' }
  assert.equal(cascaderSuggestion([choice], ['北京市', '朝阳区']), undefined)
  assert.equal(cascaderSuggestion([choice], ['长春市', '朝阳区']), choice)
})

test('分模块表单中独立的可编辑日期框按日回读，无候选的地点和未确认薪资留给用户', async t => {
  const page = await openForm(await readFile(new URL('../../fixtures/generic-fill/sectioned-forms.html', import.meta.url), 'utf8'))
  t.after(() => page.close())
  const { state } = await fill(page)
  assert.equal(await page.locator('[name=birthDate]').inputValue(), '2000-06-12')
  assert.equal(await page.locator('[name=currentCity]').inputValue(), '')
  assert.equal(await page.locator('[name=expectedSalary]').inputValue(), '')
  assert.deepEqual(state.fieldSummary, { filled: 10, failed: 0, manual: 2, skipped: 0 })
})

test('在线填写新增教育经历后复用路径，按当前行取值，并由真实会话确认结果', async t => {
  let modelCalls = 0
  const h = await harness(t, { unknownFormFallback: true, model: {
    baseUrl: 'https://model.invalid', key: 'test', name: 'fixture',
    fetch: async (_url, init) => {
      modelCalls++
      const fields = JSON.parse(JSON.parse(String(init?.body)).messages[1].content).fields
      const alias = fields.find((field: { label: string }) => field.label === '学府信息')
      const content = JSON.stringify({ fields: [{ fieldId: alias.fieldId, canonicalPath: 'education[].school' }] })
      return Response.json({ choices: [{ message: { content } }] })
    },
  } })
  const session = await h.create()
  const html = await readFile(new URL('../../fixtures/generic-fill/repeatable-records.html', import.meta.url), 'utf8')
  const page = await openForm(html.replace('毕业院校', '学府信息').replace('name="school"', 'name="alias"'))
  t.after(() => page.close())
  await page.exposeFunction('request', (path: string, body: unknown) => h.request(`/v1/sessions/${session.sessionId}/${path}`, session.sessionToken, body))
  const { calls, state, values } = await fill(page, true)
  assert.equal(state.status, 'closed', state.reason)
  assert.deepEqual(calls, [false, true])
  assert.equal(modelCalls, 1)
  assert.deepEqual(values, ['TEST_NAME', '00000000000', 'TEST_SCHOOL_A', 'TEST_MAJOR', '2019-09', '2023-06', 'TEST_SCHOOL_B', 'TEST_MAJOR', '2023-09', '2026-06'])
  assert.deepEqual(state.fieldSummary, { filled: 10, manual: 0, failed: 0, skipped: 0 })
  assert.equal(state.coverage?.verified, 10)
  assert.equal(state.summary.filled, 11)
  assert.ok(!JSON.stringify(state.log).includes('TEST_SCHOOL'))
  const workspace = await h.request('/v1/workspace', h.auth.token)
  assert.equal(workspace.sessions[0].status, 'closed')
  const [first, second] = workspace.diagnostics
  assert.equal(first.code, 'model_supplement_applied')
  assert.match(first.details[0].field, /mapped_before=5;mapped_after=6/)
  assert.equal(second.code, 'model_supplement_skipped')
  assert.equal(second.details[0].status, 'replan')
  assert.match(second.details[0].field, /reused=2/)
})

test('后续联动清空先前字段会撤销成功，保留页面预填值并发现延迟解锁字段', async t => {
  const page = await openForm(basic + '<label>身高<input name="height" disabled></label>')
  t.after(() => page.close())
  await page.evaluate(() => {
    const [name, phone, email, height] = Array.from(document.querySelectorAll('input'))
    name.onchange = () => { if (name.value) email.value = 'USER_VALUE' }
    phone.onchange = () => {
      if (phone.value) setTimeout(() => { name.value = ''; height.disabled = false }, 80)
    }
  })
  const { state, values } = await fill(page)
  assert.deepEqual(values, ['', '00000000000', 'USER_VALUE', '168'])
  assert.equal(state.results.find(item => item.label === '姓名')?.reason, 'readback_changed_after_write')
  assert.equal(state.results.find(item => item.label === '邮箱')?.reason, 'existing_value_preserved')
  assert.deepEqual(state.fieldSummary, { filled: 2, failed: 1, manual: 1, skipped: 0 })
  assert.equal(state.coverage?.verified, 2)
})

test('多层容器中的双字段卡片逐条填写，隐藏模板不计数，游离字段不归给第一条', async t => {
  const page = await openForm(`${basic}<section data-repeat-group="education"><div><div><div>
    <article hidden><input aria-label="毕业院校"><input aria-label="专业"></article>
    <article class="active"><input aria-label="毕业院校"><input aria-label="专业"></article>
    <article><input aria-label="毕业院校"><input aria-label="专业"></article>
    </div></div></div></section>`)
  t.after(() => page.close())
  const { values, state } = await fill(page)
  assert.deepEqual(values.slice(3), ['', '', 'TEST_SCHOOL_A', 'TEST_MAJOR', 'TEST_SCHOOL_B', 'TEST_MAJOR'])
  assert.equal(state.fieldSummary?.filled, 7)
  await page.evaluate(() => {
    document.querySelectorAll('article').forEach(node => { node.className = 'record' })
    document.querySelector('section')!.insertAdjacentHTML('beforeend', '<input aria-label="学历"><button type="button">添加教育经历</button>')
  })
  const again = await fill(page)
  assert.equal(again.values.at(-1), '')
  assert.equal(again.state.results.find(item => item.label === '学历')?.reason, 'record_owner_ambiguous')
})

test('已填学校与简历不符时保护整条记录，一致且已填满时可以新增下一条', async t => {
  const page = await openForm(await readFile(new URL('../../fixtures/generic-fill/repeatable-records.html', import.meta.url), 'utf8'))
  t.after(() => page.close())
  await page.locator('[name=school]').fill('USER_SCHOOL')
  const conflict = await fill(page)
  assert.deepEqual(conflict.values.slice(2), ['USER_SCHOOL', '', '', ''])
  assert.equal(conflict.state.results.filter(result => result.reason === 'existing_record_preserved').length, 3)
  await page.evaluate(() => {
    const values = ['TEST_SCHOOL_A', 'TEST_MAJOR', '2019-09', '2023-06']
    document.querySelectorAll<HTMLInputElement>('.record input').forEach((input, index) => { input.value = values[index] })
  })
  const matching = await fill(page)
  assert.deepEqual(matching.values.slice(6), ['TEST_SCHOOL_B', 'TEST_MAJOR', '2023-09', '2026-06'])
  assert.equal(matching.state.results.filter(item => item.reason === 'record_count_increased').length, 1)
})

test('首条单字段失败不阻断下一条，手动保存依赖和增栏失败均不会重复点击', async t => {
  const html = await readFile(new URL('../../fixtures/generic-fill/repeatable-records.html', import.meta.url), 'utf8')
  const page = await openForm(html)
  t.after(() => page.close())
  await page.evaluate(() => {
    const major = document.querySelector<HTMLInputElement>('[name=major]')!
    major.onchange = () => { major.value = '' }
  })
  const partial = await fill(page)
  assert.equal(partial.state.fieldSummary?.failed, 1)
  assert.equal(partial.values[6], 'TEST_SCHOOL_B')
  await page.evaluate(() => {
    document.querySelectorAll('.record')[1].remove()
    document.querySelector('.record')!.insertAdjacentHTML('beforeend', '<button type="button">保存</button>')
    document.addEventListener('click', () => { document.body.dataset.clicked = 'yes' })
  })
  const saved = await fill(page)
  assert.equal(saved.state.results.find(item => item.actionId.startsWith('add:'))?.reason, 'record_save_required')
  assert.equal(await page.locator('body').getAttribute('data-clicked'), null)
  await page.evaluate(() => {
    document.querySelector('.record')!.remove()
    const add = document.querySelector<HTMLButtonElement>('#addEducation')!
    const blocked = add.cloneNode(true) as HTMLButtonElement
    add.replaceWith(blocked)
    blocked.onclick = () => { blocked.dataset.clicks = String(Number(blocked.dataset.clicks || 0) + 1) }
    document.querySelector('form')!.insertAdjacentHTML('afterbegin', '<label>邮箱<input name="email"></label>')
  })
  const blocked = await fill(page)
  assert.equal(await page.locator('#addEducation').getAttribute('data-clicks'), '1')
  assert.equal(blocked.state.results.filter(item => item.reason === 'record_count_unchanged').length, 1)
})

test('先有热门项再返回远程候选，查询文字和同名候选均不能替代有效选择', async t => {
  const page = await openForm(`${basic}<div class="ant-select" aria-label="毕业院校">
    <input role="combobox" aria-controls="schools" placeholder="请选择"></div>
    <div role="listbox" id="schools" hidden></div>`)
  t.after(() => page.close())
  const output = await page.evaluate(async () => {
    const { fixture } = window as unknown as { fixture: Fixture }
    const shell = document.querySelector<HTMLElement>('.ant-select')!
    const input = shell.querySelector('input')!
    const menu = document.getElementById('schools')!
    let clicks = 0
    shell.onclick = () => {
      menu.hidden = !menu.hidden
      menu.innerHTML = '<div role="option">热门院校</div>'
    }
    menu.onclick = () => { clicks++; menu.hidden = true }
    input.oninput = () => {
      const query = input.value
      if (!query || query === '未收录') return
      setTimeout(() => {
        menu.innerHTML = `<div role="option">${query}</div>`.repeat(query === '重名' ? 2 : 1)
      }, 130)
    }
    const capture = new fixture.PageCapture(document)
    const snapshot = capture.capture()
    const executor = new fixture.FormExecutor(capture)
    const run = async (value: string) => {
      const result = await executor.executeAction({ fieldId: snapshot.fields.at(-1)!.fieldId, actionId: value, type: 'select_option', value, confidence: 1, source: { type: 'rule' } })
      return { status: result.status, reason: result.reason, value: input.value, clicks }
    }
    return { count: snapshot.fields.length, absent: await run('未收录'), duplicate: await run('重名'), exact: await run('测试院校') }
  })
  assert.equal(output.count, 4)
  assert.deepEqual(output.absent, { status: 'failed', reason: 'option_not_found:restored', value: '', clicks: 0 })
  assert.deepEqual(output.duplicate, { status: 'failed', reason: 'ambiguous_option:restored', value: '', clicks: 0 })
  assert.deepEqual(output.exact, { status: 'filled', reason: 'verified', value: '测试院校', clicks: 1 })
})
