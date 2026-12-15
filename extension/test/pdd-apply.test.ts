/** 验证拼多多投递流程页的分步采集、只填当前步骤、不自动保存与步骤切换锁。 */
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { build } from 'esbuild'
import { chromium } from 'playwright'
import { profileSchema, type Profile } from '@recruitment/contracts'
import { pddApplySiteAdapter } from '../src/sites/pdd-apply'

const url = 'https://careers.pddglobalhr.com/campus/resume-apply'

function profile(): Profile {
  return profileSchema.parse({
    basic: {
      fullName: 'TEST_NAME', gender: '女', phone: '13800000000', email: 'test@example.invalid', idType: '居民身份证',
      idNumber: 'TEST_ID_NUMBER', birthDate: '1999-01-01', ethnicity: '回', wechat: 'TEST_WECHAT',
      nativePlace: { province: '', city: '', district: '' },
      currentLocation: { province: '上海市', city: '上海市', district: '浦东新区' },
    },
    education: [{
      id: 'EDU_1', school: 'FIXTURE_SCHOOL', college: 'FIXTURE_COLLEGE', major: 'FIXTURE_MAJOR', level: '大专',
      studyMode: '全日制统招', classRanking: '前30%', start: '2020-09-01', end: '2024-06-30',
      schoolLocation: { province: '北京市', city: '北京市', district: '' }, isHighestDegree: '是',
    }],
    work: [], internships: [], projects: [], campusActivities: [], papers: [], patents: [], certificates: [],
    languages: [], portfolio: [], awards: [], selfEvaluation: '', confirmedAbsences: [],
  })
}

async function fixtureBundle() {
  return build({
    entryPoints: [new URL('../src/sites/pdd-apply/index.ts', import.meta.url).pathname],
    bundle: true, write: false, format: 'iife', globalName: 'pddApplyFixture', platform: 'browser',
  })
}

async function runFixture(query = '') {
  const html = await readFile(new URL('../../fixtures/pdd/apply.html', import.meta.url), 'utf8')
  const bundle = await fixtureBundle()
  const browser = await chromium.launch()
  const target = await browser.newPage({ serviceWorkers: 'block' })
  await target.route('**/*', route => route.request().isNavigationRequest()
    ? route.fulfill({ contentType: 'text/html; charset=utf-8', body: html })
    : route.abort())
  await target.goto(`${url}${query}`)
  await target.addScriptTag({ content: `${bundle.outputFiles[0].text}\nglobalThis.__name = fn => fn;` })
  return { browser, target }
}

test('拼多多投递页只采集当前步骤，并把投递专属字段标成人工', async () => {
  const { browser, target } = await runFixture('?step=0')
  try {
    await target.evaluate(facts => { (window as unknown as { __PROFILE__: unknown }).__PROFILE__ = facts }, profile())
    const output = await target.evaluate(() => {
      const site = (window as unknown as { pddApplyFixture: { pddApplySiteAdapter: typeof pddApplySiteAdapter } }).pddApplyFixture.pddApplySiteAdapter
      const snapshot = site.capture(document)
      const plan = site.plan(snapshot, (window as unknown as { __PROFILE__: Profile }).__PROFILE__)
      return {
        detected: site.detect(document),
        sections: snapshot.sections.map(section => section.sectionId),
        fieldIds: snapshot.fields.map(field => field.fieldId),
        actionFields: plan.actions.map(action => `${action.type}:${action.fieldId}`),
        manualFields: plan.manualFields,
        stepKey: site.stepKey?.(document) ?? null,
      }
    })
    assert.equal(output.detected, true)
    // 只有当前步骤的区块进入采集，职位信息与渠道内推码始终存在。
    assert.deepEqual(output.sections, ['position', 'basic'])
    assert.ok(output.fieldIds.includes('pdd-apply:position:0'))
    assert.ok(output.fieldIds.includes('pdd-apply:source'))
    assert.ok(output.fieldIds.includes('pdd-apply:code'))
    // 展示态只暴露进入编辑态的结构入口。
    assert.deepEqual(output.actionFields, ['add_record:pdd-apply:add:basic'])
    assert.ok(output.manualFields.some(field => field.fieldId === 'pdd-apply:position:0' && field.reason === 'no_profile_source'))
    assert.ok(output.manualFields.some(field => field.fieldId === 'pdd-apply:source' && field.reason === 'no_profile_source'))
    assert.equal(output.stepKey, 'basic|0|-1')
  } finally {
    await browser.close()
  }
})

test('拼多多投递页填写基本信息但不生成保存动作', async () => {
  const { browser, target } = await runFixture('?step=0')
  try {
    await target.evaluate(facts => { (window as unknown as { __PROFILE__: unknown }).__PROFILE__ = facts }, profile())
    const output = await target.evaluate(async () => {
      const site = (window as unknown as { pddApplyFixture: { pddApplySiteAdapter: typeof pddApplySiteAdapter } }).pddApplyFixture.pddApplySiteAdapter
      const facts = (window as unknown as { __PROFILE__: Profile }).__PROFILE__
      const signal = new AbortController().signal
      const results: Record<string, string> = {}
      const attempted = new Set<string>()
      for (let guard = 0; guard < 40; guard++) {
        const plan = site.plan(site.capture(document), facts)
        const action = plan.actions.find(item => !attempted.has(item.actionId))
        if (!action) break
        attempted.add(action.actionId)
        const outcome = await site.execute(document, action, signal)
        results[`${action.type}:${action.fieldId}`] = `${outcome.status}/${outcome.reason}`
      }
      // 插件不点保存，区块仍停在编辑态，回读必须读编辑控件。
      const value = (selector: string) => document.querySelector<HTMLInputElement>(selector)?.value || ''
      const title = (selector: string) => document.querySelector<HTMLElement>(selector)?.getAttribute('title') || ''
      return {
        results,
        saveActions: site.plan(site.capture(document), facts).actions.filter(action => action.type === 'save_record').length,
        editing: !!document.querySelector('[class*="wrapper-base-info"] [class*="index_save"]'),
        values: {
          name: value('#name'), cardNo: value('#cardNo'), birth: value('#birth input'),
          gender: document.querySelector('#gender .ant-radio-wrapper-checked')?.textContent?.trim() || '',
          nation: title('[data-ant-select="nation"] .ant-select-selection-selected-value'),
          school: title('[data-rocket-select="graduateSchool"] .rocket-select-selection-item'),
          address: title('[data-cascader="currentAddress"] .ant-select-selection-selected-value'),
        },
      }
    })
    for (const [action, result] of Object.entries(output.results)) assert.equal(result, 'filled/verified', `${action} -> ${result}`)
    assert.equal(output.saveActions, 0, '投递页不得生成保存动作')
    // 插件不点保存，区块仍停在编辑态，等待用户点击。
    assert.equal(output.editing, true)
    assert.equal(output.values.name, 'TEST_NAME')
    assert.equal(output.values.gender, '女')
    assert.equal(output.values.nation, '回族')
    assert.equal(output.values.birth, '1999-01')
    assert.equal(output.values.cardNo, 'TEST_ID_NUMBER')
    assert.equal(output.values.school, 'FIXTURE_SCHOOL')
    assert.equal(output.values.address, '上海市/浦东新区')
  } finally {
    await browser.close()
  }
})

test('拼多多投递页在用户保存记录后步骤标识变化，可继续下一条', async () => {
  const { browser, target } = await runFixture('?step=2')
  try {
    await target.evaluate(facts => { (window as unknown as { __PROFILE__: unknown }).__PROFILE__ = facts }, profile())
    const output = await target.evaluate(async () => {
      const site = (window as unknown as { pddApplyFixture: { pddApplySiteAdapter: typeof pddApplySiteAdapter } }).pddApplyFixture.pddApplySiteAdapter
      const facts = (window as unknown as { __PROFILE__: Profile }).__PROFILE__
      const signal = new AbortController().signal
      const results: Record<string, string> = {}
      const before = site.stepKey?.(document) ?? null
      const attempted = new Set<string>()
      for (let guard = 0; guard < 40; guard++) {
        const plan = site.plan(site.capture(document), facts)
        const action = plan.actions.find(item => !attempted.has(item.actionId) && (item.fieldId === 'pdd-apply:add:education' || item.fieldId.startsWith('pdd-apply:education:')))
        if (!action) break
        attempted.add(action.actionId)
        const outcome = await site.execute(document, action, signal)
        results[`${action.type}:${action.fieldId}`] = `${outcome.status}/${outcome.reason}`
      }
      const editingKey = site.stepKey?.(document) ?? null
      // 模拟用户点击记录保存
      const save = document.querySelector('[class*="wrapper-education-experience_saveBtn"] span:last-child')
      save?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
      await new Promise(resolve => setTimeout(resolve, 400))
      const savedKey = site.stepKey?.(document) ?? null
      // 记录保存后编辑态解除，步骤条可以切换
      const step = document.querySelectorAll('[class*="index_step__"]')[3]
      step?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
      await new Promise(resolve => setTimeout(resolve, 400))
      return { before, editingKey, savedKey, results, nextStepKey: site.stepKey?.(document) ?? null, recordCount: document.querySelectorAll('[class*="wrapper-education-experience_title"]').length }
    })
    for (const [action, result] of Object.entries(output.results)) assert.equal(result, 'filled/verified', `${action} -> ${result}`)
    assert.equal(output.before, 'education|0|-1')
    assert.equal(output.editingKey, 'education|1|0')
    assert.equal(output.savedKey, 'education|1|-1')
    // 用户保存后可以切到语言能力步骤，标识随之变化。
    assert.equal(output.nextStepKey, 'language|1|0')
  } finally {
    await browser.close()
  }
})

test('拼多多投递页在当前步骤有编辑态记录时拒绝切换', async () => {
  const { browser, target } = await runFixture('?step=3')
  try {
    const output = await target.evaluate(async () => {
      const site = (window as unknown as { pddApplyFixture: { pddApplySiteAdapter: typeof pddApplySiteAdapter } }).pddApplyFixture.pddApplySiteAdapter
      const before = site.stepKey?.(document) ?? null
      const step = document.querySelectorAll('[class*="index_step__"]')[5]
      step?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
      await new Promise(resolve => setTimeout(resolve, 400))
      return { before, after: site.stepKey?.(document) ?? null }
    })
    // 语言步骤自动插入的记录处于编辑态，切换被拒绝。
    assert.equal(output.before, 'language|1|0')
    assert.equal(output.after, 'language|1|0')
  } finally {
    await browser.close()
  }
})

test('拼多多投递页上传步骤没有可填内容', async () => {
  const { browser, target } = await runFixture('?step=6')
  try {
    await target.evaluate(facts => { (window as unknown as { __PROFILE__: unknown }).__PROFILE__ = facts }, profile())
    const output = await target.evaluate(() => {
      const site = (window as unknown as { pddApplyFixture: { pddApplySiteAdapter: typeof pddApplySiteAdapter } }).pddApplyFixture.pddApplySiteAdapter
      const snapshot = site.capture(document)
      const plan = site.plan(snapshot, (window as unknown as { __PROFILE__: Profile }).__PROFILE__)
      return { stepKey: site.stepKey?.(document) ?? null, actions: plan.actions.length, fields: snapshot.fields.map(field => field.fieldId) }
    })
    assert.equal(output.stepKey, null)
    assert.equal(output.actions, 0)
    assert.ok(output.fields.includes('pdd-apply:source'))
  } finally {
    await browser.close()
  }
})

test('拼多多投递页在多条记录时只写编辑态那一条，并按记录序号取简历行', async () => {
  const { browser, target } = await runFixture('?step=2&edu=2')
  try {
    const facts = profile()
    await target.evaluate(value => { (window as unknown as { __PROFILE__: unknown }).__PROFILE__ = value }, {
      ...facts,
      education: [
        { ...facts.education[0], id: 'EDU_1', school: 'FIRST_SCHOOL', major: 'FIRST_MAJOR' },
        { ...facts.education[0], id: 'EDU_2', school: 'SECOND_SCHOOL', major: 'SECOND_MAJOR' },
        { ...facts.education[0], id: 'EDU_3', school: 'THIRD_SCHOOL', major: 'THIRD_MAJOR' },
      ],
    })
    const output = await target.evaluate(async () => {
      const site = (window as unknown as { pddApplyFixture: { pddApplySiteAdapter: typeof pddApplySiteAdapter } }).pddApplyFixture.pddApplySiteAdapter
      const profileFacts = (window as unknown as { __PROFILE__: Profile }).__PROFILE__
      const signal = new AbortController().signal
      const before = site.capture(document)
      const beforeEditing = before.fields.filter(field => field.sectionId === 'education' && field.editable && !field.semanticRole).map(field => field.fieldId)
      const attempted = new Set<string>()
      for (let guard = 0; guard < 40; guard++) {
        const plan = site.plan(site.capture(document), profileFacts)
        const action = plan.actions.find(item => !attempted.has(item.actionId) && (item.fieldId === 'pdd-apply:add:education' || item.fieldId.startsWith('pdd-apply:education:')))
        if (!action) break
        attempted.add(action.actionId)
        await site.execute(document, action, signal)
      }
      const records = [...document.querySelectorAll('[class*="wrapper-education-experience_list"] form > div')].filter(node => node.querySelector('[class*="wrapper-education-experience_title"]'))
      // 展示态记录没有控件，值在 displaycontent 上；编辑态才读控件。
      const rowOf = (node: Element, label: string) => [...node.querySelectorAll('.ant-row.ant-form-item')].find(item => (item.querySelector('.ant-form-item-label')?.textContent || '').includes(label))
      const readSchool = (node: Element) => {
        const row = rowOf(node, '学校名称')
        if (!node.querySelector('[class*="wrapper-education-experience_saveBtn"]')) return row?.getAttribute('displaycontent') || ''
        return row?.querySelector('.rocket-select .rocket-select-selection-item')?.getAttribute('title') || ''
      }
      const readMajor = (node: Element) => {
        const row = rowOf(node, '专业名称')
        if (!node.querySelector('[class*="wrapper-education-experience_saveBtn"]')) return row?.getAttribute('displaycontent') || ''
        return node.querySelector<HTMLInputElement>('input[id$="_speciality"]')?.value || ''
      }
      return {
        beforeEditing,
        recordCount: records.length,
        schools: records.map(readSchool),
        majors: records.map(readMajor),
      }
    })
    // 采集时只有编辑态记录可写，已保存的两条必须是只读保护
    assert.deepEqual(output.beforeEditing, [])
    assert.equal(output.recordCount, 3)
    // 前两条保持预置值不被覆盖，第三条按记录序号取简历第三行
    assert.equal(output.schools[0], 'SEED_SCHOOL_0')
    assert.equal(output.schools[1], 'SEED_SCHOOL_1')
    assert.equal(output.schools[2], 'THIRD_SCHOOL')
    assert.equal(output.majors[0], 'SEED_MAJOR_0')
    assert.equal(output.majors[2], 'THIRD_MAJOR')
  } finally {
    await browser.close()
  }
})
