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
      plan: (_id, pageModel, _company, _position, options) => request('build-plan' + (options?.skipModel ? '?skipModel=1' : ''), { pageModel, overwriteExisting: true }),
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

test('原生预填文本先清空，单选、下拉和日期不经历空值；重跑不触发重复变更', async t => {
  const page = await openForm(`<title>招聘申请</title><form>
    <label>姓名<input name="fullName" value="OLD_NAME"></label>
    <label>出生日期<input name="birthDate" type="date" value="1999-01-01"></label>
    <label>婚姻状况<select name="maritalStatus"><option value="m">已婚</option><option value="s">未婚</option></select></label>
    <fieldset><legend>性别</legend><label><input type="radio" name="gender" value="m" checked>男</label><label><input type="radio" name="gender" value="f">女</label></fieldset>
    <label>邮箱<input readonly name="email" value="KEEP_LOCKED"></label>
    <label>手机<input name="phone" value="KEEP_MISSING"></label>
    <label>附件<input type="file"></label><label>同意隐私条款<input type="checkbox"></label>
    <button type="button">删除</button><button type="button">保存</button><button type="submit">提交申请</button>
    </form><script>
      window.changes=[]; window.forbidden=0
      document.addEventListener('input', e => window.changes.push([e.target.name,e.target.value]))
      document.addEventListener('click', e => { if(e.target.matches('button,[type=file],[type=checkbox]')) { e.preventDefault(); window.forbidden++ } })
    </script>`)
  t.after(() => page.close())
  const profile = testProfile()
  profile.basic.phone = ''
  for (let run = 0; run < 2; run++) {
    const { state } = await fill(page, false, profile)
    assert.equal(state.status, 'closed', state.reason)
    assert.deepEqual(await page.evaluate(() => (window as any).changes), [
      ['fullName', ''], ['fullName', 'TEST_NAME'], ['birthDate', '2000-06-12'], ['maritalStatus', 's'], ['gender', 'f'],
    ])
    assert.equal(await page.locator('[name=gender]:checked').inputValue(), 'f')
    assert.equal(await page.locator('[name=email]').inputValue(), 'KEEP_LOCKED')
    assert.equal(await page.locator('[name=phone]').inputValue(), 'KEEP_MISSING')
    assert.equal(await page.evaluate(() => (window as any).forbidden), 0)
    assert.deepEqual(state.fieldSummary, { filled: 4, failed: 0, manual: 4, skipped: 0 })
  }
})

test('在线等待期间的真实手填即使重绘也优先，下一轮不再保护', async t => {
  const h = await harness(t)
  const session = await h.create()
  const page = await openForm(basic)
  t.after(() => page.close())
  await page.exposeFunction('request', async (path: string, body: unknown) => {
    if (path.startsWith('build-plan')) {
      await page.locator('[name=email]').fill('edited@example.invalid')
      await page.locator('[name=email]').evaluate(node => node.replaceWith(node.cloneNode(true)))
    }
    return h.request(`/v1/sessions/${session.sessionId}/${path}`, session.sessionToken, body)
  })
  const { state, values } = await fill(page, true)
  assert.equal(state.status, 'closed', state.reason)
  assert.deepEqual(values, ['TEST_NAME', '00000000000', 'edited@example.invalid'])
  const email = state.results.find(item => item.label === '邮箱')
  assert.deepEqual([email?.status, email?.reason, email?.verified], ['manual', 'trusted_user_edit_before_write', false])
  assert.equal((await fill(page)).values[2], 'test@example.invalid')
})

test('相同地址行内的省市区按各自语义和联动状态填写，不使用意向城市', async t => {
  const page = await openForm(`<title>简历</title><div class="form-item"><label>现居地址</label>
    <select id="province"><option value="">请选择省份</option><option value="p">江苏</option></select>
    <select id="city" disabled><option value="">请选择城市</option></select>
    <select id="district" disabled><option value="">请选择区县</option></select></div>
    <script>
      province.onchange=()=>{if(province.value)setTimeout(()=>{city.add(new Option('南京','c'));city.disabled=false},230)}
      city.onchange=()=>{if(city.value)setTimeout(()=>{district.add(new Option('鼓楼区','d'));district.disabled=false},230)}
    </script>`)
  t.after(() => page.close())
  const profile = testProfile()
  profile.basic.currentLocation = { province: '江苏省', city: '南京市', district: '鼓楼区' }
  const { state } = await fill(page, false, profile)
  assert.deepEqual(await page.locator('select').evaluateAll(nodes => nodes.map(node => (node as HTMLSelectElement).value)), ['p', 'c', 'd'])
  assert.equal(state.fieldSummary?.filled, 3)
})

test('只处理本次新增产生的同组编辑弹窗，不触发保存、关闭或后方增栏', async t => {
  const html = `<title>我的简历</title><form>
    <section><h3>教育经历</h3><button type="button" aria-haspopup="dialog" aria-controls="edu" id="open">新增</button></section>
    <section><h3>项目经历</h3><button type="button" id="other">添加</button></section></form>
    <dialog id="edu"><h3>新增教育经历</h3><label>毕业学校<input></label><label>专业<input></label><button>保存</button></dialog>
    <script>
      document.querySelector('#open').onclick = () => setTimeout(()=>document.querySelector('dialog').showModal(),200)
      document.querySelectorAll('dialog button,#other').forEach(b=>b.onclick=()=>document.body.dataset.bad='yes')
    </script>`
  const page = await openForm(html)
  t.after(() => page.close())
  const { state, values } = await fill(page)
  assert.deepEqual(values, ['TEST_SCHOOL_A','TEST_MAJOR'])
  assert.equal(state.fieldSummary?.filled, 2)
  assert.equal(await page.locator('dialog[open]').count(), 1)
  assert.equal(await page.locator('body').getAttribute('data-bad'), null)
})

test('无单独标题时从完整的新增文案识别模块，入口消失后保留记录归属', async t => {
  const page = await openForm(`<title>我的简历</title><div><button type="button" onclick="this.parentElement.innerHTML='<label>项目名称<input></label>'">+ 添加项目经历</button></div>`)
  t.after(() => page.close())
  const { values, state } = await fill(page)
  assert.deepEqual(values, ['TEST_PROJECT'])
  assert.equal(state.fieldSummary?.filled, 1)
})

test('表单外首次增栏、二级直辖市、学历和年份按真值验收，二次填写不新增', async t => {
  const page = await openForm(await readFile(new URL('../../fixtures/generic-fill/empty-sections.html', import.meta.url), 'utf8'))
  t.after(() => page.close())
  for (const repeat of [false, true]) {
    const { state } = await fill(page)
    assert.equal(state.status, 'closed', state.reason)
    assert.deepEqual(await page.evaluate(() => (window as any).counts), { schools: 2, projects: 1, forbidden: 0, region: ['上海', '浦东新区'] })
    assert.deepEqual(await page.locator('input,select').evaluateAll(nodes => nodes.map(node => (node as HTMLInputElement).value)),
      ['TEST_NAME', 'test@example.invalid', '2026', 'TEST_SCHOOL_A', 'B', '2019-09', '2023', 'TEST_SCHOOL_B', 'M', '2023-09', '2026', 'TEST_PROJECT', 'TEST_ROLE'])
    assert.equal(await page.locator('[role="combobox"]').getAttribute('data-selected-label'), '上海 - 浦东新区')
    assert.deepEqual(state.fieldSummary, { filled: 14, failed: 0, manual: 0, skipped: 0 })
    assert.equal(state.results.filter(item => item.reason === 'record_count_increased').length, repeat ? 0 : 3)
  }
})

test('地址同一弹层原地替换，等待三级菜单并确认，不能重选第一级', async t => {
  const page = await openForm(`${basic}<button type="button" role="combobox" aria-label="现居地" aria-controls="menu">请选择</button>
    <script>const trigger = document.querySelector('button')
    trigger.onclick = () => {
      const panel = document.createElement('div')
      panel.id='menu';panel.setAttribute('role','listbox')
      document.body.append(panel)
      const path=['上海市','市辖区','浦东新区']
      const render = index => {
        panel.innerHTML='<div role="option">'+path[index]+'</div>'
        panel.firstChild.onclick=()=>{
          if (index !== 2) return setTimeout(()=>render(index+1),360)
          panel.innerHTML='<button type="button">确定</button>'
          panel.firstChild.onclick=()=>{trigger.textContent=path.join('/');panel.remove()}
        }
      }
      render(0)
    }</script>`)
  t.after(() => page.close())
  const { state } = await fill(page)
  assert.equal(await page.locator('[role=combobox]').textContent(), '上海市/市辖区/浦东新区')
  assert.equal(state.fieldSummary?.filled, 4)
  assert.ok(JSON.stringify(state.log).includes('confirm_clicked'))
})

test('空简历仅有新增入口，按记录点开，模型只分析新增的陌生字段并复用同类映射', async t => {
  const requests: string[][] = []
  const h = await harness(t, { unknownFormFallback: true, model: {
    baseUrl: 'https://model.invalid', key: 'test', name: 'fixture',
    fetch: async (_url, init) => {
      const fields: Array<{ label: string; fieldId: string }> = JSON.parse(JSON.parse(String(init?.body)).messages[1].content).fields
      requests.push(fields.map(field => field.label))
      const content = JSON.stringify({ fields: fields.map(field => ({ fieldId: field.fieldId, confidence: 0.96,
        canonicalPath: field.label === '学府信息' ? 'education[].school' : field.label === '课题称谓' ? 'projects[].name' : null })) })
      return Response.json({ choices: [{ message: { content } }] })
    },
  } })
  const session = await h.create()
  const page = await openForm(`<title>我的简历</title>
    <div class="group"><div class="header"><h4>教育背景</h4><button aria-label="新增教育经历">＋</button></div><div id="schools"></div></div>
    <section><header><h3>项目经历</h3><span role="button">新增</span></header><div id="projects"></div></section>
    <script>
      document.querySelector('button').onclick = () => setTimeout(() => schools.insertAdjacentHTML('beforeend',
        '<div class="record"><label>学府信息<input value="OLD_SCHOOL"></label><label>专业<input></label></div>'), 340)
      document.querySelector('[role=button]').onclick = () => {
        projects.innerHTML = '<label>课题称谓<input></label>'
        document.querySelector('[role=button]').remove()
      }
    </script>`)
  t.after(() => page.close())
  await page.exposeFunction('request', (path: string, body: unknown) => h.request(`/v1/sessions/${session.sessionId}/${path}`, session.sessionToken, body))
  const { state, values } = await fill(page, true)
  assert.equal(state.status, 'closed', state.reason)
  assert.deepEqual(values, ['TEST_SCHOOL_A', 'TEST_MAJOR', 'TEST_SCHOOL_B', 'TEST_MAJOR', 'TEST_PROJECT'])
  assert.deepEqual(requests.flat().sort(), ['学府信息', '课题称谓'].sort())
  assert.equal(state.coverage?.verified, 5)
  assert.equal(state.results.filter(result => result.reason === 'record_count_increased').length, 3)
  assert.equal(state.fieldSummary?.filled, 5)
  assert.ok(JSON.stringify(state.log).includes('new_field_analysis'))
})

test('表单外空模块可识别，提交、歧义、已保存、缺少资料及跨组新增均不触发', async t => {
  const page = await openForm(`<form>${basic}</form>
    <section><h4>实习经历</h4><div class="add-btn">+ 新增</div><div id="intern"></div></section>
    <section><h3>工作经历</h3><button type="submit">新增</button></section>
    <section><h3>项目经历</h3><button>编辑</button><button>新增</button></section>
    <section><h3>教育经历</h3><button>新增教育经历</button><button>添加</button></section>
    <section><h3>证书信息</h3><button>新增</button></section>
    <section><h3>校园经历</h3><button>新增项目经历</button></section>
    <section><h3>奖项</h3><button title="保存并提交">新增</button></section>
    <script>document.querySelector('.add-btn').onclick=()=>intern.innerHTML='<label>实习公司<input></label>'
      document.querySelectorAll('button').forEach(b=>b.onclick=()=>document.body.dataset.unsafe='yes')</script>`)
  t.after(() => page.close())
  const profile = testProfile()
  profile.certificates = []
  const { state, values } = await fill(page, false, profile)
  assert.equal(state.status, 'closed', state.reason)
  assert.equal(values.at(-1), 'TEST_ORGANIZATION')
  assert.equal(await page.locator('body').getAttribute('data-unsafe'), null)
  assert.equal(state.results.filter(result => result.actionId.startsWith('add:')).length, 1)
})

test('唯一的同名末级地区也必须与简历中的上级地区相符', () => {
  const choice = { id: '1', label: '中国 / 长春市 / 朝阳区', value: '1' }
  assert.equal(cascaderSuggestion([choice], ['北京市', '朝阳区']), undefined)
  assert.equal(cascaderSuggestion([choice], ['长春市', '朝阳区']), choice)
  const municipality = { id: '2', label: '北京市 / 市辖区 / 朝阳区', value: '2' }
  assert.equal(cascaderSuggestion([choice, municipality], ['北京', '北京市', '朝阳区'], true), municipality)
  assert.equal(cascaderSuggestion([choice, municipality], ['朝阳区'], true), undefined)
})

test('年月、日、年份精度由各控件独立决定，年份选项和范围在线离线一致', async t => {
  const h = await harness(t)
  const session = await h.create()
  for (const connected of [false, true]) {
    const page = await openForm(`<title>招聘申请</title>
      <label>毕业年份<input maxlength="4"></label><label>出生日期<input type="date"></label>
      <section><h3>教育背景</h3><div class="record">
        <label>入学年份<select><option value="">选择年份</option><option value="y18">2018年</option><option value="y19">2019年</option></select></label>
        <label>毕业时间<input placeholder="YYYY"></label>
        <label>学历类型<select><option value="">请选择</option><option value="a">大学本科</option><option value="b">硕士研究生</option></select></label>
        <label>在校时间<div data-date-range><input placeholder="YYYY"><input placeholder="YYYY"></div></label>
      </div><div class="record"><label>入学时间<input type="month"></label>
        <label>毕业年份<input type="number"></label></div></section>`)
    t.after(() => page.close())
    if (connected) await page.exposeFunction('request', (path: string, body: unknown) => h.request(`/v1/sessions/${session.sessionId}/${path}`, session.sessionToken, body))
    const { state, values } = await fill(page, connected)
    assert.equal(state.status, 'closed', state.reason)
    assert.deepEqual(values, ['2026', '2000-06-12', '2023', '2019', '2023', '2023-09', '2026'])
    assert.deepEqual(await page.locator('select').evaluateAll(nodes => nodes.map(node => (node as HTMLSelectElement).value)), ['y19', 'a'])
    assert.equal(state.fieldSummary?.filled, 8)
  }
})

test('学历类型在展开后按实际值域选择，学习形式与学历层次不可混选', async t => {
  const page = await openForm(`${basic}<section><h2>教育经历</h2>
    <div class="record"><button type="button" aria-label="学历类型" role="combobox" aria-controls="listA">请选择</button></div>
    <div class="record"><button type="button" aria-label="学历类型" role="combobox" aria-controls="listB">请选择</button></div></section>
    <script>document.querySelectorAll('button').forEach((button,index)=>button.onclick=()=>{
      const list=document.createElement('div')
      list.id=button.getAttribute('aria-controls')
      list.setAttribute('role','listbox')
      document.body.append(list)
      setTimeout(()=> (index?['大学本科','硕士研究生']:['非全日制','全日制']).forEach(label=>{
        const option=document.createElement('div')
        option.setAttribute('role','option')
        option.textContent=label
        option.onclick=()=>{button.textContent=label;list.remove()}
        list.append(option)
      }),550)
    })</script>`)
  t.after(() => page.close())
  const profile = testProfile()
  profile.education.forEach(row => row.studyMode = '全日制统招')
  const { state } = await fill(page, false, profile)
  assert.deepEqual(await page.locator('button').allTextContents(), ['全日制', '硕士研究生'])
  assert.equal(state.fieldSummary?.filled, 5)
  assert.ok(JSON.stringify(state.log).includes('study_mode_options'))
  assert.ok(JSON.stringify(state.log).includes('education_level_options'))
})

test('十二字段固定回归页按 DOM 真值核对选项和确认次数，重跑不重复保存', async t => {
  const page = await openForm(await readFile(new URL('../../fixtures/generic-fill/picker-commit.html', import.meta.url), 'utf8'))
  t.after(() => page.close())
  const profile = testProfile()
  profile.education = [{ ...profile.education[0], college: 'TEST_COLLEGE', studyMode: '全日制统招', majorRanking: '前15%' }]
  for (const repeat of [false, true]) {
    const { state } = await fill(page, false, profile)
    assert.equal(state.status, 'closed')
    assert.deepEqual(state.fieldSummary, { filled: 12, failed: 0, manual: 0, skipped: 0 })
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
  await page.locator('[name=alias]').fill('OLD_SCHOOL')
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

test('后续联动清空先前字段会撤销成功，覆盖页面预填值并发现延迟解锁字段', async t => {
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
  assert.deepEqual(values, ['', '00000000000', 'test@example.invalid', '168'])
  assert.equal(state.results.find(item => item.label === '姓名')?.reason, 'readback_changed_after_write')
  assert.equal(state.results.find(item => item.label === '邮箱')?.verified, true)
  assert.deepEqual(state.fieldSummary, { filled: 3, failed: 1, manual: 0, skipped: 0 })
  assert.equal(state.coverage?.verified, 3)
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

test('学校与简历不符时按序替换并增栏，重跑不删除多余记录', async t => {
  const page = await openForm(await readFile(new URL('../../fixtures/generic-fill/repeatable-records.html', import.meta.url), 'utf8'))
  t.after(() => page.close())
  await page.locator('[name=school]').fill('USER_SCHOOL')
  const conflict = await fill(page)
  const records = ['TEST_SCHOOL_A', 'TEST_MAJOR', '2019-09', '2023-06', 'TEST_SCHOOL_B', 'TEST_MAJOR', '2023-09', '2026-06']
  assert.deepEqual(conflict.values.slice(2), records)
  assert.equal(conflict.state.results.filter(item => item.reason === 'record_count_increased').length, 1)
  await page.evaluate(() => {
    document.querySelector<HTMLButtonElement>('#addEducation')!.click()
    document.querySelectorAll<HTMLInputElement>('[name=school]').forEach((input, index) => { input.value = `OLD_${index}` })
  })
  const matching = await fill(page)
  assert.deepEqual(matching.values.slice(2), [...records, 'OLD_2', '', '', ''])
  assert.equal(matching.state.results.filter(item => item.reason === 'record_count_increased').length, 0)
  assert.equal(matching.state.fieldSummary?.filled, 10)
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
  assert.equal(genericOption(options('TOP10%', '其他'), '前15%', 'education[].majorRanking', '', { controlType: 'select' }).option?.label, '其他')
  assert.equal(genericOption(options('TOP10%', '其他'), '前15%', 'education[].majorRanking', '', { controlType: 'select' }).strategy, 'fallback_other')
  assert.equal(genericOption(options('TOP10%', '其他'), '前15%', 'education[].majorRanking', '', { controlType: 'radio' }).option, undefined)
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
