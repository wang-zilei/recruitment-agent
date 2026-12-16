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
import { diagnosticLogSchema } from '@recruitment/contracts'
import { genericChoiceValue, genericOption, resolveFormMapping } from '@recruitment/profile'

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

async function fill(page: Page, online = false, profile = testProfile()) {
  return page.evaluate(async ({ connected, profile }) => {
    const { fixture, request } = window as unknown as { fixture: Fixture; request: <T>(path: string, body: unknown) => Promise<T> }
    const resume = { id: 'resume-1', name: '测试', profile, revision: 1, updatedAt: new Date().toISOString() }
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
  }, { connected: online, profile })
}

const basic = '<title>招聘申请</title><label>姓名<input name="fullName"></label><label>手机号<input name="phone"></label><label>邮箱<input name="email"></label>'

test('唯一的同名末级地区也必须与简历中的上级地区相符', () => {
  const choice = { id: '1', label: '中国 / 长春市 / 朝阳区', value: '1' }
  assert.equal(cascaderSuggestion([choice], ['北京市', '朝阳区']), undefined)
  assert.equal(cascaderSuggestion([choice], ['长春市', '朝阳区']), choice)
  const municipality = { id: '2', label: '北京市 / 市辖区 / 朝阳区', value: '2' }
  assert.equal(cascaderSuggestion([choice, municipality], ['北京', '北京市', '朝阳区'], true), municipality)
  assert.equal(cascaderSuggestion([choice, municipality], ['朝阳区'], true), undefined)
})

test('十二字段固定回归页按 DOM 真值核对选项和确认次数，重跑不重复保存', async t => {
  const page = await openForm(await readFile(new URL('../../fixtures/generic-fill/picker-commit.html', import.meta.url), 'utf8'))
  t.after(() => page.close())
  const profile = testProfile()
  profile.education = [{ ...profile.education[0], college: 'TEST_COLLEGE', studyMode: '全日制统招', majorRanking: '前15%' }]
  for (const repeat of [false, true]) {
    const { state } = await fill(page, false, profile)
    assert.equal(state.status, 'closed')
    assert.deepEqual(state.fieldSummary, { filled: repeat ? 0 : 12, failed: 0, manual: repeat ? 12 : 0, skipped: 0 })
    assert.deepEqual(await page.evaluate(() => {
      const { choice, saved, forbidden } = window as unknown as { choice: number; saved: number; forbidden: number }
      return { choice, saved, forbidden, label: document.querySelector('[data-selected-label]')?.getAttribute('data-selected-label'),
        values: Array.from(document.querySelectorAll<HTMLInputElement | HTMLSelectElement>('form [name]'), item => item.value) }
    }), { choice: 1, saved: 1, forbidden: 0, label: '女',
      values: ['TEST_NAME', '00000000000', 'test@example.invalid', 'TEST_SCHOOL_A', 'TEST_COLLEGE', 'a', 'u', 'full', 'y', '20', '学士学位'] })
    assert.equal(await page.locator('input:invalid, select:invalid, [aria-invalid="true"]').count(), 0)
  }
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

test('远程列表加载后点选，等待同一弹层的保存按钮启用，回读确认并输出不含值的路径', async t => {
  const page = await openForm(`${basic}
    <div class="ant-select" aria-label="性别"><input role="combobox" aria-controls="items"><span data-selected-label="">请选择</span></div>
    <section role="dialog" hidden id="picker"><div id="items" role="listbox">搜索中</div>
      <button id="choose" disabled type="button">保 存</button></section>
    <button type="button" id="outside">保存</button><button type="submit">提交申请</button>
    <script>
      const shell = document.querySelector('.ant-select'), input = shell.querySelector('input')
      const picker = document.querySelector('#picker'), choices = document.querySelector('#items'), save = document.querySelector('#choose')
      document.body.dataset.clicks = ''
      shell.onclick = () => { picker.hidden = false }
      input.oninput = () => {
        if (input.value) setTimeout(() => { choices.innerHTML = '<div role="option">女性</div>' }, 1800)
      }
      choices.onclick = () => {
        document.body.dataset.clicks += 'point'
        choices.hidden = true
        setTimeout(() => { save.disabled = false }, 420)
      }
      save.onclick = () => {
        document.body.dataset.clicks += 'save'
        input.value = ''
        picker.hidden = true
        setTimeout(() => shell.querySelector('span').dataset.selectedLabel = '女性', 220)
      }
      document.querySelectorAll('body > button').forEach(button => button.onclick = () => document.body.dataset.clicks += 'wrong')
    </script>`)
  t.after(() => page.close())
  const { state } = await fill(page)
  assert.equal(await page.locator('body').getAttribute('data-clicks'), 'pointsave')
  assert.equal(state.results.find(field => field.label === '性别')?.verified, true)
  const logs = state.log.at(-1)!.diagnostics!.map(log => diagnosticLogSchema.parse(log))
  const detail = logs.find(log => log.phase === 'readback')!.details.find(item => item.field === '性别')!
  assert.equal(detail.profileFact, 'confirmed')
  assert.equal(detail.optionCount, 1)
  assert.equal(detail.sourcePath, 'basic.gender')
  for (const step of ['search', 'alias', 'option_clicked', 'waiting_for_confirm', 'confirm_clicked', 'confirmed_closed', 'stable_readback']) assert.ok(detail.attemptedStrategies?.includes(step), step)
  assert.doesNotMatch(JSON.stringify(logs), /女性|TEST_NAME|test@example|00000000000/)
})

test('明确的只读下拉可选，普通只读字段不可写，多按钮、提交、整条记录及禁用确认都不点击', async t => {
  const page = await openForm(`${basic}<input readonly aria-label="身高">
    <input readonly role="combobox" aria-label="性别" aria-controls="items">
    <div id="items" role="listbox" hidden><div role="option">女</div><footer></footer></div>`)
  t.after(() => page.close())
  const output = await page.evaluate(async () => {
    const { fixture } = window as unknown as { fixture: Fixture }
    const input = document.querySelector<HTMLInputElement>('[role=combobox]')!
    const menu = document.querySelector<HTMLElement>('#items')!
    const footer = menu.querySelector('footer')!
    let clicks = 0
    input.onclick = () => { menu.hidden = !menu.hidden }
    footer.onclick = () => { clicks++; input.value = '女'; menu.hidden = true }
    const capture = new fixture.PageCapture(document)
    const snapshot = capture.capture()
    const executor = new fixture.FormExecutor(capture)
    const run = async (html: string) => {
      footer.innerHTML = html
      const result = await executor.executeAction({ actionId: 'choice', type: 'select_option', fieldId: snapshot.fields.at(-1)!.fieldId,
        source: { type: 'profile', path: 'basic.gender' }, value: '女', confidence: 1 })
      return result.reason
    }
    return {
      readonly: snapshot.fields.find(item => item.label === '身高')?.editable,
      ambiguous: await run('<button type="button">确认</button><button type="button">完成</button>'),
      submit: await run('<button type="submit">确定</button>'),
      record: await run('<textarea></textarea><button type="button">保存</button>'),
      disabled: await run('<button type="button" disabled>保存</button>'),
      valid: await run('<span role="button">确定</span>'), clicks, value: input.value,
    }
  })
  assert.deepEqual(output, { readonly: false, ambiguous: 'confirm_ambiguous:restored', submit: 'confirm_unsafe:restored',
    record: 'confirm_unsafe:restored', disabled: 'confirm_disabled:restored', valid: 'verified', clicks: 1, value: '女' })
})

test('在线和离线都采用同组映射与本条学历后缀，表单加载时先等延迟字段和下拉值域就绪', async t => {
  const h = await harness(t, { unknownFormFallback: true })
  const session = await h.create()
  for (const online of [false, true]) {
    const page = await openForm(`${basic}
      <section data-repeat-group="education"><h2>教育经历</h2><div class="record">
      <label>学校全称<input name="alias"></label>
      <label>专业<select name="study"><option value="">请选择</option></select></label>
      <label>学历<select name="level"><option value="">请选择</option></select></label>
      </div></section>`)
    t.after(() => page.close())
    if (online) await page.exposeFunction('request', (path: string, body: unknown) => h.request(`/v1/sessions/${session.sessionId}/${path}`, session.sessionToken, body))
    await page.evaluate(() => {
      const record = document.querySelector('.record')!
      setTimeout(() => record.insertAdjacentHTML('beforeend', '<label>学位<input name="academicDegree"></label>'), 240)
      setTimeout(() => {
        document.querySelector('select[name=study]')!.insertAdjacentHTML('beforeend', '<option value="a">TEST_MAJOR（本科）</option><option value="b">TEST_MAJOR（硕士）</option>')
        document.querySelector('select[name=level]')!.insertAdjacentHTML('beforeend', '<option value="c">本科生</option>')
      }, 580)
    })
    const { state, calls } = await fill(page, online)
    assert.equal(state.status, 'closed', state.reason)
    assert.deepEqual(calls, online ? [false] : [])
    assert.deepEqual(await page.locator('.record input,.record select').evaluateAll(controls => controls.map(item => (item as HTMLInputElement).value)), ['TEST_SCHOOL_A', 'a', 'c', '学士学位'])
    assert.equal(state.fieldSummary?.failed, 0)
    assert.equal(state.fieldSummary?.filled, 7)
    assert.doesNotMatch(JSON.stringify(state.log), /TEST_MAJOR|TEST_SCHOOL/)
  }
})

test('通用检索不跨组，不把学习形式扩展成统招，不提升排名，也不忽略重名或分校', () => {
  const options = (...labels: string[]) => labels.map((label, index) => ({ id: String(index), label, value: label }))
  const page = { platform: 'generic' as const, url: 'https://example.com/apply', hostname: 'example.com', title: '' }
  const field = { label: '院校', controlType: 'search_select' as const, ariaLabel: '', name: '' }
  assert.equal(resolveFormMapping(page, field, 'education').path, 'education[].school')
  assert.equal(resolveFormMapping(page, field, 'work').path, null)
  assert.equal(genericChoiceValue({ ...field, label: '是否全日制' }, 'education[].studyMode', '非全日制'), '否')
  assert.equal(genericChoiceValue({ ...field, label: '是否全日制' }, 'education[].studyMode', '全日制统招'), '是')
  assert.equal(genericChoiceValue({ ...field, label: '是否统招' }, 'education[].studyMode', '全日制'), '')
  assert.equal(genericChoiceValue({ ...field, label: '是否统招' }, 'education[].studyMode', '全日制非统招'), '否')
  assert.equal(genericOption(options('四年', '3年'), '3', 'education[].studyLength').option?.label, '3年')
  assert.equal(genericOption(options('统招全日制'), '全日制', 'education[].studyMode').option, undefined)
  assert.equal(genericOption(options('统招全日制'), '全日制统招', 'education[].studyMode').strategy, 'alias')
  assert.equal(genericOption(options('TOP10%', 'TOP20%', '其他'), '前15%', 'education[].majorRanking').option?.label, 'TOP20%')
  assert.equal(genericOption(options('TOP10%', '其他'), '前15%', 'education[].majorRanking').option, undefined)
  assert.equal(genericOption(options('院校（分校）'), '院校', 'education[].school', '本科').option, undefined)
  assert.equal(genericOption(options('法学(硕士)', '法学(硕士研究生)'), '法学', 'education[].major', '硕士').strategy, 'ambiguous')
  assert.equal(genericOption(options('学士学位'), '本科', 'education[].level').option, undefined)
})

test('只读触发器可以在所属弹窗搜索，只有查询词而选中标记为空时撤销成功', async t => {
  const page = await openForm(`${basic}
    <input readonly aria-label="性别" aria-haspopup="dialog" aria-controls="picker">
    <div role="dialog" id="picker" hidden>
      <input type="search"><div role="listbox"></div><button type="button" disabled>完成</button>
    </div>
    <div role="combobox" aria-label="婚姻状况" aria-controls="other">
      <input placeholder="请选择"><span data-selected-label=""></span>
    </div>
    <div role="listbox" id="other" hidden>候选</div>
    <script>
      const trigger = document.querySelector('input[readonly]'), picker = document.querySelector('#picker')
      const list = picker.querySelector('[role=listbox]'), done = picker.querySelector('button')
      trigger.onclick = () => { picker.hidden = !picker.hidden }
      picker.querySelector('input').oninput = () => { list.innerHTML = '<div role="option">女</div>' }
      list.onclick = () => { done.disabled = false }
      done.onclick = () => { trigger.value = '女'; picker.hidden = true }
      const other = document.querySelector('#other'), shell = document.querySelector('[role=combobox]')
      shell.onclick = () => { other.hidden = !other.hidden }
      shell.querySelector('input').oninput = () => { other.innerHTML = '<div role="option">未婚</div>' }
      other.onclick = () => { other.hidden = true }
    </script>`)
  t.after(() => page.close())
  const { state } = await fill(page)
  assert.equal(state.results.find(item => item.label === '性别')?.verified, true)
  assert.equal(state.results.find(item => item.label === '婚姻状况')?.reason, 'readback_mismatch:restored')
  assert.equal(await page.locator('[role=combobox] input').inputValue(), '')
  assert.equal(await page.locator('#other').isVisible(), false)
})
