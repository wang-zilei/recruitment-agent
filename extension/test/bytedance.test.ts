/** 验证字节字段计划和脱敏 Formily DOM 的逐字段执行边界。 */
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { build } from 'esbuild'
import { chromium } from 'playwright'
import { educationSchema, experienceSchema, fieldSnapshotSchema, fillPlanSchema, pageSnapshotSchema } from '@recruitment/contracts'
import { emptyProfile } from '@recruitment/profile'
import { bytedanceSiteAdapter } from '../src/sites/bytedance'

const url = 'https://jobs.bytedance.com/campus/resume/edit'

function profile() {
  const result = emptyProfile()
  Object.assign(result.basic, { fullName: 'TEST_NAME', email: 'test@example.invalid', phone: 'TEST_PHONE' })
  result.education = [educationSchema.parse({ id: 'TEST_EDU', college: 'TEST_COLLEGE', school: 'TEST_SCHOOL', schoolLocation: {} })]
  result.internships = ['A', 'B'].map(id => experienceSchema.parse({ id, organization: `TEST_COMPANY_${id}`, description: `TEST_DESCRIPTION_${id}` }))
  result.selfEvaluation = 'TEST_LINE_ONE\nTEST_LINE_TWO'
  return result
}

test('字节计划拒绝缺资料、已有值和非白名单控件', () => {
  const field = (name: string, label: string, controlType: string, signals: string[] = []) => fieldSnapshotSchema.parse({
    fieldId: `bytedance:basic:0:1:${name}`, sectionId: 'basic', name, label, controlType,
    evidence: { labelSource: 'adapter', controlSignals: ['bytedance:exact_native_binding', ...signals] },
  })
  const snapshot = pageSnapshotSchema.parse({
    snapshotVersion: 1, capturedAt: '2026-12-04', page: { platform: 'bytedance', url, hostname: 'jobs.bytedance.com', title: '' },
    sections: [], repeatableGroups: [], fields: [field('name', '姓名', 'text'),
      field('email', '邮箱', 'text', ['bytedance:existing_value']), field('mobile', '手机号码', 'popup'), field('password', '密码', 'text')],
  })
  const plan = fillPlanSchema.parse(bytedanceSiteAdapter.plan(snapshot, profile()))
  assert.deepEqual(plan.actions.map(action => [action.type, action.source.type, action.source.path]), [['set_text', 'profile', 'basic.fullName']])
  assert.deepEqual(plan.manualFields.map(field => field.reason), ['existing_value_preserved', 'unsupported_control', 'unsupported_control'])
  assert.equal(bytedanceSiteAdapter.plan(snapshot, emptyProfile()).manualFields[0].reason, 'missing_confirmed_fact')
  assert.equal(bytedanceSiteAdapter.plan({ ...snapshot, page: { ...snapshot.page, url: 'https://example.invalid/campus/resume/edit' } }, profile()).actions.length, 0)
})

test('字节脱敏 DOM：采集去重、重复卡隔离、只写空值并回读', {
  skip: existsSync(chromium.executablePath()) ? false : '需要本机 Playwright Chromium 执行 DOM 回归',
}, async () => {
  const html = await readFile(new URL('../../fixtures/bytedance/application.html', import.meta.url), 'utf8')
  const adapter = await build({ entryPoints: [new URL('../src/sites/bytedance/index.ts', import.meta.url).pathname],
    bundle: true, write: false, format: 'iife', globalName: 'byteDanceFixture', platform: 'browser' })
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage({ serviceWorkers: 'block' })
    // 所有请求在本机拦截，生产 URL 仅用于检验路由守卫，不访问真实站点。
    await page.route('**/*', route => route.request().isNavigationRequest()
      ? route.fulfill({ contentType: 'text/html; charset=utf-8', body: html }) : route.abort())
    await page.goto(url)
    // tsx 注入的函数命名助手不会随 evaluate 的回调一起序列化。
    await page.addScriptTag({ content: `${adapter.outputFiles[0].text}\nglobalThis.__name = fn => fn;` })
    const output = await page.evaluate(async facts => {
      const { bytedanceSiteAdapter: site } = (window as unknown as { byteDanceFixture: { bytedanceSiteAdapter: typeof bytedanceSiteAdapter } }).byteDanceFixture
      const read = (name: string, index = 0) => document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(
        `:is(input,textarea)[data-form-field-id="${name}"]`)[index]
      let clicks = 0
      let events = 0
      document.addEventListener('click', () => { clicks++ })
      document.addEventListener('input', () => { events++ })
      document.addEventListener('change', () => { events++ })
      const snapshot = site.capture(document)
      const plan = site.plan(snapshot, facts)
      const beforeWrite = events
      const find = (path: string, index = 0) => plan.actions.find(action => action.source.path === path && action.recordIndex === index)!
      const execute = (action: ReturnType<typeof find>, signal = new AbortController().signal) => site.execute(document, action, signal)
      const name = find('basic.fullName')
      const ctrl = new AbortController()
      ctrl.abort()
      const cancelled = await execute(name, ctrl.signal)
      const success = await execute(name)
      const finalCheck = site.verify(document, name)
      const noOverwrite = await execute(name)
      const wrongSource = await execute({ ...name, source: { type: 'model', path: 'basic.fullName' } })
      const forgedControl = await execute({ ...name, fieldId: snapshot.fields.find(field => field.name === 'mobile')!.fieldId })
      const first = await execute(find('internships[].organization'))
      const description = await execute(find('internships[].description'))
      const cards = [...document.querySelectorAll('[class*="apply-form-array-card__"]')].filter(card => card.querySelector('input[data-form-field-id="company"]'))
      cards[0].before(cards[1])
      const reordered = await execute(find('internships[].organization', 1))
      cards[1].before(cards[0])
      read('desc', 1).value = 'TEST_USER_EDITED_CARD'
      const populated = await execute(find('internships[].organization', 1))
      const laterPlan = site.plan(site.capture(document), facts)
      const college = read('0000000000000000001')
      college.addEventListener('change', () => { college.value = '' }, { once: true })
      const restored = await execute(find('education[].college'))
      return {
        snapshot, plan, beforeWrite, clicks, results: { cancelled, success, noOverwrite, wrongSource, forgedControl, first, description, reordered, populated, restored },
        finalCheck, safe: [read('email').value === 'TEST_EXISTING_VALUE', read('company', 1).value === '', read('0000000000000000002').value === ''],
        populatedManual: laterPlan.manualFields.some(field => field.reason === 'existing_record_preserved'),
      }
    }, profile())
    const snapshot = pageSnapshotSchema.parse(output.snapshot)
    const plan = fillPlanSchema.parse(output.plan)
    assert.equal(snapshot.fields.length, 14)
    assert.equal(new Set(snapshot.fields.map(field => field.fieldId)).size, 14)
    assert.ok(snapshot.fields.every(field => field.currentValue === '' && !field.options.length))
    assert.doesNotMatch(JSON.stringify(snapshot), /TEST_|000000000000000000/)
    assert.deepEqual(snapshot.fields.filter(field => field.name === 'company').map(field => field.recordIndex), [0, 1])
    assert.ok(snapshot.fields.find(field => field.name === 'name')?.required)
    assert.deepEqual(snapshot.fields.filter(field => ['mobile', 'school', 'start_end_time'].includes(field.name)).map(field => field.controlType), ['popup', 'date_range', 'search_select'])
    assert.equal(snapshot.fields.find(field => field.label === '没有实习经历')?.editable, false)
    assert.equal(snapshot.repeatableGroups.find(group => group.canonicalGroup === 'internships')?.recordCount, 2)
    assert.ok(snapshot.repeatableGroups.every(group => group.addButtonId === null))
    assert.ok(plan.actions.every(action => action.type === 'set_text'))
    assert.equal(plan.actions.length, 7)
    assert.equal(output.beforeWrite, 0)
    assert.equal(output.clicks, 0)
    assert.equal(output.finalCheck, true)
    assert.equal(output.populatedManual, true)
    assert.ok(output.safe.every(Boolean))
    assert.deepEqual(Object.values(output.results).map(result => result.reason), [
      'operation_cancelled', 'verified', 'existing_value_preserved', 'unsafe_or_unavailable_control', 'unsafe_or_unavailable_control',
      'verified', 'verified', 'unsafe_or_unavailable_control', 'existing_record_preserved', 'readback_mismatch:restored',
    ])
    const trustedBeforeWrite = plan.actions.find(action => action.source.path === 'selfEvaluation')!
    await page.fill('textarea[data-form-field-id="0000000000000000002"]', trustedBeforeWrite.value as string)
    const trustedBeforeResult = await page.evaluate(async action => {
      const site = (window as unknown as { byteDanceFixture: { bytedanceSiteAdapter: typeof bytedanceSiteAdapter } }).byteDanceFixture.bytedanceSiteAdapter
      return site.execute(document, action, new AbortController().signal)
    }, trustedBeforeWrite)
    assert.deepEqual([trustedBeforeResult.status, trustedBeforeResult.reason], ['failed', 'trusted_user_edit_before_write'])

    await page.goto(url)
    await page.addScriptTag({ content: adapter.outputFiles[0].text })
    const trustedAfterReplacement = await page.evaluate(facts => {
      const site = (window as unknown as { byteDanceFixture: { bytedanceSiteAdapter: typeof bytedanceSiteAdapter } }).byteDanceFixture.bytedanceSiteAdapter
      const next = site.plan(site.capture(document), facts).actions.find(action => action.source.path === 'selfEvaluation')!
      return next
    }, profile())
    const replacementExecution = page.evaluate(async action => {
      const site = (window as unknown as { byteDanceFixture: { bytedanceSiteAdapter: typeof bytedanceSiteAdapter } }).byteDanceFixture.bytedanceSiteAdapter
      return site.execute(document, action, new AbortController().signal)
    }, trustedAfterReplacement)
    await page.waitForTimeout(20)
    await page.evaluate(() => {
      const node = document.querySelector<HTMLTextAreaElement>('textarea[data-form-field-id="0000000000000000002"]')!
      const replacement = node.cloneNode(true) as HTMLTextAreaElement
      node.replaceWith(replacement)
    })
    await page.fill('textarea[data-form-field-id="0000000000000000002"]', trustedAfterReplacement.value as string)
    const trustedAfterResult = await replacementExecution
    assert.deepEqual([trustedAfterResult.status, trustedAfterResult.reason], ['blocked', 'trusted_user_edit_after_write'])
    assert.equal(await page.inputValue('textarea[data-form-field-id="0000000000000000002"]'), trustedAfterReplacement.value)

    const lifecycle = await page.evaluate(async facts => {
      const site = (window as unknown as { byteDanceFixture: { bytedanceSiteAdapter: typeof bytedanceSiteAdapter } }).byteDanceFixture.bytedanceSiteAdapter
      const form = document.forms[0]
      const parent = form.parentElement!
      const added: string[] = []
      const removed: string[] = []
      const { addEventListener, removeEventListener } = form
      Object.defineProperties(form, {
        addEventListener: { value(type: string, listener: EventListener, capture: boolean) {
          if (capture) added.push(type)
          addEventListener.call(form, type, listener, capture)
        } },
        removeEventListener: { value(type: string, listener: EventListener, capture: boolean) {
          if (capture) removed.push(type)
          removeEventListener.call(form, type, listener, capture)
        } },
      })
      form.remove()
      site.dispose!(document)
      site.dispose!(document)
      const removedWhileDetached = [...removed]
      parent.append(form)
      form.querySelector<HTMLTextAreaElement>('textarea[data-form-field-id="0000000000000000002"]')!.value = ''
      site.capture(document)
      const next = site.plan(site.capture(document), facts).actions.find(action => action.source.path === 'selfEvaluation')!
      const result = await site.execute(document, next, new AbortController().signal)
      site.dispose!(document)
      return { removedWhileDetached, added, removed, result }
    }, profile())
    assert.deepEqual(lifecycle.removedWhileDetached, ['input', 'change'])
    assert.deepEqual(lifecycle.added, ['input', 'change'])
    assert.deepEqual(lifecycle.removed, ['input', 'change', 'input', 'change'])
    assert.deepEqual([lifecycle.result.status, lifecycle.result.verified], ['filled', true])
    await page.goto('https://jobs.bytedance.com/campus/login')
    await page.addScriptTag({ content: adapter.outputFiles[0].text })
    assert.equal(await page.evaluate(() => (window as unknown as { byteDanceFixture: { bytedanceSiteAdapter: typeof bytedanceSiteAdapter } }).byteDanceFixture.bytedanceSiteAdapter.detect(document)), false)
  } finally { await browser.close() }
})
