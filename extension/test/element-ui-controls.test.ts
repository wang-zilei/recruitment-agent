/** 验证通用层对 Element UI 2.15.14 控件的采集类型、写入路径和逐字段回读。 */
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { build } from 'esbuild'
import { chromium } from 'playwright'

const url = 'https://fixture.invalid/element-ui'

async function runFixture() {
  const html = await readFile(new URL('../../fixtures/element-ui/application.html', import.meta.url), 'utf8')
  const bundle = await build({
    stdin: {
      contents: "export { PageCapture, genericCaptureAdapter } from './extension/src/capture'\nexport { FormExecutor, genericControlAdapter } from './extension/src/executor'",
      resolveDir: new URL('../../', import.meta.url).pathname,
      loader: 'ts',
    },
    bundle: true, write: false, format: 'iife', globalName: 'genericFixture', platform: 'browser',
  })
  const browser = await chromium.launch()
  const target = await browser.newPage({ serviceWorkers: 'block' })
  await target.route('**/*', route => route.request().isNavigationRequest()
    ? route.fulfill({ contentType: 'text/html; charset=utf-8', body: html })
    : route.abort())
  await target.goto(url)
  await target.addScriptTag({ content: `${bundle.outputFiles[0].text}\nglobalThis.__name = fn => fn;` })
  return { browser, target }
}

test('通用层按 Element UI 契约识别下拉、级联、单日期、日期范围和禁用控件', async () => {
  const { browser, target } = await runFixture()
  try {
    const output = await target.evaluate(() => {
      const fixture = (window as unknown as { genericFixture: { PageCapture: new (root: Document, adapter: unknown) => { capture: () => { fields: Array<{ label: string; controlType: string; editable: boolean }> } }; genericCaptureAdapter: unknown } }).genericFixture
      const capture = new fixture.PageCapture(document, fixture.genericCaptureAdapter)
      const snapshot = capture.capture()
      return {
        fields: snapshot.fields.map(field => ({ label: field.label, controlType: field.controlType, editable: field.editable })),
        rangeMembers: snapshot.fields.filter(field => field.label === '起止时间').length,
      }
    })
    const typeOf = (label: string) => output.fields.find(field => field.label === label)?.controlType
    assert.equal(typeOf('姓名'), 'text')
    assert.equal(typeOf('学历'), 'search_select')
    assert.equal(typeOf('国籍'), 'search_select')
    assert.equal(typeOf('籍贯'), 'cascade')
    assert.equal(typeOf('出生日期'), 'date')
    assert.equal(typeOf('起止时间'), 'date_range')
    assert.equal(output.rangeMembers, 1)
    assert.equal(typeOf('年龄'), 'readonly')
  } finally {
    await browser.close()
  }
})

test('通用层写入 Element UI 控件并逐字段回读，重复叶子节点必须靠路径消歧', async () => {
  const { browser, target } = await runFixture()
  try {
    const output = await target.evaluate(async () => {
      const fixture = (window as unknown as { genericFixture: { PageCapture: new (root: Document, adapter: unknown) => { capture: () => { fields: Array<{ fieldId: string; label: string }> }; resolve: (id: string) => unknown }; genericCaptureAdapter: unknown; FormExecutor: new (capture: unknown, decision?: unknown, adapter?: unknown) => { executeAction: (action: unknown, signal?: AbortSignal) => Promise<{ status: string; reason: string; verified: boolean }> }; genericControlAdapter: unknown } }).genericFixture
      const capture = new fixture.PageCapture(document, fixture.genericCaptureAdapter)
      const snapshot = capture.capture()
      const executor = new fixture.FormExecutor(capture, undefined, fixture.genericControlAdapter)
      const fieldId = (label: string) => snapshot.fields.find(field => field.label === label)!.fieldId
      const run = async (label: string, type: string, value: string | string[]) => {
        const result = await executor.executeAction({ actionId: `t_${label}_${type}_${String(value)}`, fieldId: fieldId(label), type, value, source: { type: 'rule' }, confidence: 1 })
        return { status: result.status, reason: result.reason, verified: result.verified }
      }
      const results = {
        degree: await run('学历', 'select_option', '本科'),
        nationality: await run('国籍', 'select_option', '中国'),
        school: await run('学校全称', 'select_option', '示范测试大学'),
        nativePlace: await run('籍贯', 'select_option', '江苏省/南京市/鼓楼区'),
        birth: await run('出生日期', 'set_date', '1998-05-12'),
        range: await run('起止时间', 'set_date_range', ['2015-09-01', '2019-06-30']),
        disabled: await run('年龄', 'set_date', '2000-01-01'),
        ambiguous: await run('籍贯', 'select_option', '鼓楼区'),
      }
      const rowOf = (label: string) => Array.from(document.querySelectorAll('.el-form-item')).find(item => item.querySelector('.el-form-item__label')?.textContent?.trim() === label)
      const value = (label: string) => (rowOf(label)?.querySelector('input.el-input__inner') as HTMLInputElement | null)?.value || ''
      const rangeValues = Array.from(rowOf('起止时间')?.querySelectorAll('input.el-input__inner') || []).map(input => (input as HTMLInputElement).value)
      return {
        results,
        values: {
          degree: value('学历'),
          nationality: value('国籍'),
          school: value('学校全称'),
          selected: document.querySelector<HTMLElement>('[data-cascader="school"]')!.dataset.selection,
          nativePlace: value('籍贯'),
          birth: value('出生日期'),
          range: rangeValues,
          disabled: value('年龄'),
        },
        popupsOpen: Array.from(document.querySelectorAll('.el-popper')).filter(node => (node as HTMLElement).style.display === 'block').length,
      }
    })
    assert.deepEqual(output.results.degree, { status: 'filled', reason: 'verified', verified: true })
    assert.deepEqual(output.results.nationality, { status: 'filled', reason: 'verified', verified: true })
    assert.deepEqual(output.results.school, { status: 'filled', reason: 'verified', verified: true })
    assert.deepEqual(output.results.nativePlace, { status: 'filled', reason: 'verified', verified: true })
    assert.deepEqual(output.results.birth, { status: 'filled', reason: 'verified', verified: true })
    assert.deepEqual(output.results.range, { status: 'filled', reason: 'verified', verified: true })
    assert.equal(output.results.disabled.status, 'manual')
    assert.equal(output.results.ambiguous.status, 'failed')
    assert.match(output.results.ambiguous.reason, /^option_not_found/)
    assert.equal(output.values.degree, '本科')
    assert.equal(output.values.nationality, '亚洲 / 中国')
    assert.equal(output.values.school, '中国 / 江苏省 / 示范测试大学')
    assert.equal(output.values.selected, output.values.school)
    assert.equal(output.values.nativePlace, '江苏省 / 南京市 / 鼓楼区')
    assert.equal(output.values.birth, '1998-05-12')
    assert.deepEqual(output.values.range, ['2015-09-01', '2019-06-30'])
    assert.equal(output.values.disabled, '')
    assert.equal(output.popupsOpen, 0)
  } finally {
    await browser.close()
  }
})

test('通用层只读日期只走真实面板并支持跨年代选择', async () => {
  const { browser, target } = await runFixture()
  try {
    const output = await target.evaluate(async () => {
      const fixture = (window as unknown as { genericFixture: { PageCapture: new (root: Document, adapter: unknown) => { capture: () => { fields: Array<{ fieldId: string; label: string; controlType: string; editable: boolean }> } }; genericCaptureAdapter: unknown; FormExecutor: new (capture: unknown, decision?: unknown, adapter?: unknown) => { executeAction: (action: unknown, signal?: AbortSignal) => Promise<{ status: string; reason: string; verified: boolean }> }; genericControlAdapter: unknown } }).genericFixture
      const capture = new fixture.PageCapture(document, fixture.genericCaptureAdapter)
      const snapshot = capture.capture()
      const field = snapshot.fields.find(item => item.label === '只读出生日期')!
      const executor = new fixture.FormExecutor(capture, undefined, fixture.genericControlAdapter)
      const result = await executor.executeAction({ actionId: 'readonly-date', fieldId: field.fieldId, type: 'set_date', value: '1999-09-21', source: { type: 'rule' }, confidence: 1 })
      const input = document.querySelector<HTMLInputElement>('[data-readonly-date] input')!
      return {
        field: { controlType: field.controlType, editable: field.editable },
        result: { status: result.status, reason: result.reason, verified: result.verified },
        value: input.value,
        popupsOpen: Array.from(document.querySelectorAll('.el-popper')).filter(node => (node as HTMLElement).style.display === 'block').length,
      }
    })
    assert.deepEqual(output.field, { controlType: 'date', editable: true })
    assert.deepEqual(output.result, { status: 'filled', reason: 'verified', verified: true })
    assert.equal(output.value, '1999-09-21')
    assert.equal(output.popupsOpen, 0)
  } finally {
    await browser.close()
  }
})

test('通用层对可自定义下拉先写后回读，强制候选控件清空后保持人工', async () => {
  const { browser, target } = await runFixture()
  try {
    const output = await target.evaluate(async () => {
      const fixture = (window as unknown as { genericFixture: { PageCapture: new (root: Document, adapter: unknown) => { capture: () => { fields: Array<{ fieldId: string; label: string }> } }; genericCaptureAdapter: unknown; FormExecutor: new (capture: unknown, decision?: unknown, adapter?: unknown) => { executeAction: (action: unknown, signal?: AbortSignal) => Promise<{ status: string; reason: string; verified: boolean }> }; genericControlAdapter: unknown } }).genericFixture
      const capture = new fixture.PageCapture(document, fixture.genericCaptureAdapter)
      const snapshot = capture.capture()
      const executor = new fixture.FormExecutor(capture, undefined, fixture.genericControlAdapter)
      const fieldId = (label: string) => snapshot.fields.find(field => field.label === label)!.fieldId
      const run = async (label: string, value: string) => {
        const result = await executor.executeAction({ actionId: `custom_${label}`, fieldId: fieldId(label), type: 'select_option', value, source: { type: 'rule' }, confidence: 1 })
        return { status: result.status, reason: result.reason, verified: result.verified }
      }
      const custom = await run('自定义标签', '自定义值')
      const strict = await run('仅限候选', '自定义值')
      const candidate = await run('仅限候选', '选项A')
      const rowOf = (label: string) => Array.from(document.querySelectorAll('.el-form-item')).find(item => item.querySelector('.el-form-item__label')?.textContent?.trim() === label)
      const value = (label: string) => (rowOf(label)?.querySelector('input.el-input__inner') as HTMLInputElement | null)?.value || ''
      return {
        custom, strict, candidate,
        customValue: value('自定义标签'), strictValue: value('仅限候选'),
        popupsOpen: Array.from(document.querySelectorAll('.el-popper')).filter(node => (node as HTMLElement).style.display === 'block').length,
      }
    })
    assert.deepEqual(output.custom, { status: 'filled', reason: 'verified', verified: true })
    assert.equal(output.strict.status, 'failed')
    assert.match(output.strict.reason, /^option_not_found/)
    assert.deepEqual(output.candidate, { status: 'filled', reason: 'verified', verified: true })
    assert.equal(output.customValue, '自定义值')
    assert.equal(output.strictValue, '选项A')
    assert.equal(output.popupsOpen, 0)
  } finally {
    await browser.close()
  }
})

test('通用层单文本框按行回读全部条目，页面折叠换行时不记成功', async () => {
  const { browser, target } = await runFixture()
  try {
    const output = await target.evaluate(async () => {
      const fixture = (window as unknown as { genericFixture: { PageCapture: new (root: Document, adapter: unknown) => { capture: () => { fields: Array<{ fieldId: string; label: string }> } }; genericCaptureAdapter: unknown; FormExecutor: new (capture: unknown, decision?: unknown, adapter?: unknown) => { executeAction: (action: unknown, signal?: AbortSignal) => Promise<{ status: string; reason: string; verified: boolean }> }; genericControlAdapter: unknown } }).genericFixture
      const capture = new fixture.PageCapture(document, fixture.genericCaptureAdapter)
      const snapshot = capture.capture()
      const executor = new fixture.FormExecutor(capture, undefined, fixture.genericControlAdapter)
      const fieldId = (label: string) => snapshot.fields.find(field => field.label === label)!.fieldId
      const run = async (label: string, value: string) => {
        const result = await executor.executeAction({ actionId: `text_${label}`, fieldId: fieldId(label), type: 'set_text', value, source: { type: 'rule' }, confidence: 1 })
        return { status: result.status, reason: result.reason, verified: result.verified }
      }
      const multiline = await run('多条说明', '第一行\n第二行')
      const collapsed = await run('折叠换行说明', '第一行\n第二行')
      return {
        multiline, collapsed,
        normalValue: (document.querySelector('textarea[name="notes"]') as HTMLTextAreaElement).value,
        collapsedValue: (document.querySelector('textarea[name="collapsedNotes"]') as HTMLTextAreaElement).value,
      }
    })
    assert.deepEqual(output.multiline, { status: 'filled', reason: 'verified', verified: true })
    assert.equal(output.collapsed.status, 'failed')
    assert.match(output.collapsed.reason, /^readback_mismatch/)
    assert.equal(output.normalValue, '第一行\n第二行')
    assert.equal(output.collapsedValue, '')
  } finally {
    await browser.close()
  }
})

test('残留弹层只拦截点击动作，纯写入继续，且级联不被上一个弹层污染', async () => {
  const { browser, target } = await runFixture()
  try {
    const output = await target.evaluate(async () => {
      const fixture = (window as unknown as { genericFixture: { PageCapture: new (root: Document, adapter: unknown) => { capture: () => { fields: Array<{ fieldId: string; label: string }> }; resolve: (id: string) => unknown }; genericCaptureAdapter: unknown; FormExecutor: new (capture: unknown, decision?: unknown, adapter?: unknown) => { executeAction: (action: unknown, signal?: AbortSignal) => Promise<{ status: string; reason: string; verified: boolean }> }; genericControlAdapter: unknown } }).genericFixture
      const capture = new fixture.PageCapture(document, fixture.genericCaptureAdapter)
      const snapshot = capture.capture()
      const executor = new fixture.FormExecutor(capture, undefined, fixture.genericControlAdapter)
      const fieldId = (label: string) => snapshot.fields.find(field => field.label === label)!.fieldId
      const run = async (label: string, type: string, value: string | string[]) => {
        const result = await executor.executeAction({ actionId: `t_${label}_${type}_${String(value)}`, fieldId: fieldId(label), type, value, source: { type: 'rule' }, confidence: 1 })
        return { status: result.status, reason: result.reason }
      }
      // 上一个字段的弹层没收起时，级联仍然要命中自己的弹层。
      ;(document.querySelector('[data-select]') as HTMLElement).click()
      const staleOpen = Array.from(document.querySelectorAll('.el-popper')).filter(node => (node as HTMLElement).style.display === 'block').length
      const nationality = await run('国籍', 'select_option', '中国')
      // 黏性弹层收不起来：字段失败，但后续纯写入继续、点击动作跳过。
      const sticky = await run('黏性下拉', 'select_option', '选项A')
      const name = await run('姓名', 'set_text', '测试姓名')
      const degree = await run('学历', 'select_option', '本科')
      return {
        staleOpen,
        nationality,
        sticky,
        name,
        degree,
        nameValue: (document.querySelector('.el-form-item input[name="fullName"]') as HTMLInputElement).value,
        nationalityValue: (Array.from(document.querySelectorAll('.el-form-item')).find(item => item.querySelector('.el-form-item__label')?.textContent?.trim() === '国籍')?.querySelector('input.el-input__inner') as HTMLInputElement).value,
      }
    })
    assert.equal(output.staleOpen, 1)
    assert.deepEqual(output.nationality, { status: 'filled', reason: 'verified' })
    assert.equal(output.sticky.status, 'failed')
    assert.match(output.sticky.reason, /^popup_not_closed/)
    assert.deepEqual(output.name, { status: 'filled', reason: 'verified' })
    assert.deepEqual(output.degree, { status: 'skipped', reason: 'residual_popup' })
    assert.equal(output.nameValue, '测试姓名')
    assert.equal(output.nationalityValue, '亚洲 / 中国')
  } finally {
    await browser.close()
  }
})

test('通用层按重复兄弟节点识别记录与增栏，不依赖平台专用选择器', async () => {
  const { browser, target } = await runFixture()
  try {
    const output = await target.evaluate(async () => {
      const fixture = (window as unknown as { genericFixture: { PageCapture: new (root: Document, adapter: unknown) => { capture: () => { fields: Array<{ fieldId: string; label: string }>; repeatableGroups: Array<{ groupId: string; canonicalGroup: string | null; recordCount: number; addButtonId: string | null }> } }; genericCaptureAdapter: unknown; FormExecutor: new (capture: unknown, decision?: unknown, adapter?: unknown) => { executeAction: (action: unknown, signal?: AbortSignal) => Promise<{ status: string; reason: string; verified: boolean }> }; genericControlAdapter: unknown } }).genericFixture
      const capture = new fixture.PageCapture(document, fixture.genericCaptureAdapter)
      const snapshot = capture.capture()
      const group = snapshot.repeatableGroups.find(item => item.canonicalGroup === 'education')
      const executor = new fixture.FormExecutor(capture, undefined, fixture.genericControlAdapter)
      const added = group ? await executor.executeAction({ actionId: 'expand', fieldId: group.addButtonId, type: 'add_record', value: '', source: { type: 'rule' }, confidence: 1, groupId: group.groupId, recordIndex: group.recordCount, waitFor: 'record_count', afterRecordIndex: -1 }) : null
      const after = capture.capture()
      return {
        group: group ? { recordCount: group.recordCount, hasAdd: !!group.addButtonId } : null,
        added,
        afterCount: after.repeatableGroups.find(item => item.canonicalGroup === 'education')?.recordCount ?? 0,
        recordFields: after.fields.filter(field => field.label === '毕业学校').length,
      }
    })
    assert.deepEqual(output.group, { recordCount: 2, hasAdd: true })
    assert.equal(output.added?.status, 'filled')
    assert.equal(output.afterCount, 3)
    assert.equal(output.recordFields, 3)
  } finally {
    await browser.close()
  }
})
