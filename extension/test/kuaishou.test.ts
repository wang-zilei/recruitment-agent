/** 验证快手 antd 表单的计划、控件写入器与脱敏 DOM 的逐字段回读边界。 */
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { build } from 'esbuild'
import { chromium } from 'playwright'
import { educationSchema, experienceSchema, projectSchema } from '@recruitment/contracts'
import { emptyProfile } from '@recruitment/profile'
import { kuaishouSiteAdapter } from '../src/sites/kuaishou'

const url = 'https://campus.kuaishou.cn/recruit/campus/e/#/campus/job-info/12686/apply'

function profile() {
  const facts = emptyProfile()
  Object.assign(facts.basic, {
    fullName: 'TEST_NAME', email: 'test@example.invalid', phone: '+86 13800000000', nationality: '中国大陆',
    idNumber: '110101199001011234', idType: '居民身份证', gender: '男', birthDate: '1990-01-01',
    currentLocation: { province: '北京市', city: '北京市', district: '' },
    emergencyContact: 'TEST_CONTACT', emergencyPhone: '13900000000', targetLocations: '北京',
  })
  facts.education = [educationSchema.parse({
    id: 'TEST_EDU', school: '清华大学', college: 'TEST_COLLEGE', level: '本科', major: '计算机科学与技术',
    majorRanking: '前5%', tutorName: 'TEST_TUTOR', start: '2022-09-01', end: '2026-06-30',
    schoolLocation: { province: '北京', city: '北京市', district: '' },
  })]
  facts.internships = [experienceSchema.parse({ id: 'TEST_INTERN', organization: 'TEST_COMPANY', role: 'TEST_ROLE', description: 'TEST_DESCRIPTION', start: '2025-07-01', end: '' })]
  facts.projects = [projectSchema.parse({ id: 'TEST_PROJECT', name: 'TEST_PROJECT_NAME', role: 'TEST_ROLE', description: 'TEST_PROJECT_DESCRIPTION', responsibilities: 'TEST_RESPONSIBILITY', start: '2024-01-01', end: '2024-06-30' })]
  return facts
}

async function withFixture(run: (page: import('playwright').Page, adapterBundle: string) => Promise<void>) {
  const html = await readFile(new URL('../../fixtures/kuaishou/application.html', import.meta.url), 'utf8')
  const script = await readFile(new URL('../../fixtures/kuaishou/kuaishou-fixture.js', import.meta.url), 'utf8')
  const bundle = await build({ entryPoints: [new URL('../src/sites/kuaishou/index.ts', import.meta.url).pathname], bundle: true, write: false, format: 'iife', globalName: 'kuaishouFixture', platform: 'browser' })
  const browser = await chromium.launch()
  try {
    const target = await browser.newPage({ serviceWorkers: 'block' })
    await target.route('**/*', route => {
      if (route.request().isNavigationRequest()) return route.fulfill({ contentType: 'text/html; charset=utf-8', body: html })
      return route.request().url().endsWith('kuaishou-fixture.js') ? route.fulfill({ contentType: 'text/javascript; charset=utf-8', body: script }) : route.abort()
    })
    await target.goto(url)
    await target.addScriptTag({ content: `${bundle.outputFiles[0].text}\nglobalThis.__name = fn => fn;` })
    await run(target, bundle.outputFiles[0].text)
  } finally {
    await browser.close()
  }
}

const skip = existsSync(chromium.executablePath()) ? false : '需要本机 Playwright Chromium 执行 DOM 回归'

test('快手覆盖有来源的旧值，无来源和只读字段转人工，按记录增栏', { skip }, async () => {
  await withFixture(async target => {
    const output = await target.evaluate(facts => {
      const { kuaishouSiteAdapter: site } = (window as unknown as { kuaishouFixture: { kuaishouSiteAdapter: typeof kuaishouSiteAdapter } }).kuaishouFixture
      document.querySelector<HTMLInputElement>('#candidateBase_name')!.value = 'EXISTING_NAME'
      document.querySelector<HTMLInputElement>('#candidateBase_email')!.readOnly = true
      const snapshot = site.capture(document)
      const plan = site.plan(snapshot, facts)
      return {
        detected: site.detect(document),
        fieldNames: snapshot.fields.map(field => `${field.sectionId}:${field.name}`),
        planned: plan.actions.map(action => `${action.type}:${action.fieldId}`),
        manual: plan.manualFields.map(field => `${field.fieldId}=${field.reason}`),
        recordTasks: plan.recordTasks ?? [],
        groups: snapshot.repeatableGroups.map(group => `${group.canonicalGroup}:${group.recordCount}`),
      }
    }, profile())
    assert.equal(output.detected, true)
    assert.ok(output.fieldNames.includes('basic:recruitSourceCode'))
    assert.ok(!output.planned.some(item => item.includes('recruitSourceCode')), '无来源字段不得生成动作')
    assert.ok(output.manual.includes('kuaishou:basic:0:recruitSourceCode=no_profile_source'))
    assert.ok(output.manual.includes('kuaishou:basic:0:email=not_editable'))
    assert.ok(output.planned.includes('set_text:kuaishou:basic:0:name'))
    assert.ok(output.planned.includes('select_option:kuaishou:basic:0:stateCode'))
    assert.ok(output.planned.includes('select_option:kuaishou:delivery:0:workLocationCodes'))
    assert.ok(output.planned.includes('add_record:kuaishou:add:projects'))
    assert.deepEqual(output.groups, ['education:1', 'internships:1', 'projects:0'])
    assert.deepEqual(output.recordTasks.map(task => `${task.canonicalGroup}:${task.targetCount}`), ['education:1', 'internships:1', 'projects:1'])
  })
})

test('快手同序覆盖，重采不重复写；页面拒绝写入时恢复旧值', { skip }, async () => {
  await withFixture(async target => {
    const output = await target.evaluate(async facts => {
      const { kuaishouSiteAdapter: site } = (window as unknown as { kuaishouFixture: { kuaishouSiteAdapter: typeof kuaishouSiteAdapter } }).kuaishouFixture
      const signal = new AbortController().signal
      const faculty = document.querySelector<HTMLInputElement>('#educations_0_faculty')!
      const name = document.querySelector<HTMLInputElement>('#candidateBase_name')!
      faculty.value = 'OLD_COLLEGE'
      name.value = 'OLD_NAME'
      let writes = 0
      faculty.addEventListener('input', () => writes++)
      name.addEventListener('input', () => { if (name.value === facts.basic.fullName) name.value = '' })
      const run = (id: string) => site.execute(document, site.plan(site.capture(document), facts).actions.find(a => a.fieldId === id)!, signal)
      await run('kuaishou:educations:0:faculty')
      const repeat = await run('kuaishou:educations:0:faculty')
      const failed = await run('kuaishou:basic:0:name')
      return { writes, faculty: faculty.value, name: name.value, verified: repeat.verified, failure: failed.reason }
    }, profile())
    assert.deepEqual(output, { writes: 1, faculty: 'TEST_COLLEGE', name: 'OLD_NAME', verified: true, failure: 'readback_mismatch' })
  })
})

test('快手连续成绩排名按实际候选保守归并并透传 mappingTier', { skip }, async () => {
  await withFixture(async target => {
    const output = await target.evaluate(async facts => {
      const { kuaishouSiteAdapter: site } = (window as unknown as { kuaishouFixture: { kuaishouSiteAdapter: typeof kuaishouSiteAdapter } }).kuaishouFixture
      facts.education[0].majorRanking = '前15%'
      const plan = site.plan(site.capture(document), facts)
      const action = plan.actions.find(item => item.fieldId === 'kuaishou:educations:0:scoreCode')!
      const outcome = await site.execute(document, action, new AbortController().signal)
      return { actionValue: action.value, outcome }
    }, profile())
    assert.equal(output.actionValue, '前15%')
    assert.equal(output.outcome.status, 'filled')
    assert.equal(output.outcome.mappingTier, 'normalized')
    assert.equal(output.outcome.verifiedValue, '前20%')
  })
})

test('快手在回车不提交日期时改用面板点选，并保持回读一致', { skip }, async () => {
  await withFixture(async target => {
    const output = await target.evaluate(async facts => {
      const { kuaishouSiteAdapter: site } = (window as unknown as { kuaishouFixture: { kuaishouSiteAdapter: typeof kuaishouSiteAdapter } }).kuaishouFixture
      const signal = new AbortController().signal
      for (const input of document.querySelectorAll<HTMLInputElement>('.ant-picker-input input')) input.dataset.noEnter = 'true'
      const snapshot = site.capture(document)
      const plan = site.plan(snapshot, facts)
      const results: Record<string, string> = {}
      for (const action of plan.actions) {
        const outcome = await site.execute(document, action, signal)
        results[`${action.type}:${action.fieldId}`] = `${outcome.status}/${outcome.reason}`
      }
      const value = (id: string) => document.querySelector<HTMLInputElement>(`#${id}`)?.value || ''
      return {
        results,
        birthdate: value('candidateBase_birthdate'),
        graduateDate: value('candidateBase_graduateDate'),
        educationStart: value('educations_0_date'),
        educationEnd: value('educations_0_date_end'),
        openPanels: document.querySelectorAll('.ant-picker-dropdown').length,
      }
    }, profile())
    for (const [key, outcome] of Object.entries(output.results)) {
      assert.equal(outcome, 'filled/verified', `${key} 应通过面板兜底写入并回读成功`)
    }
    assert.equal(output.birthdate, '1990-01-01')
    assert.equal(output.graduateDate, '2026-06-30')
    assert.equal(output.educationStart, '2022-09-01')
    assert.equal(output.educationEnd, '2026-06-30')
    assert.equal(output.openPanels, 0, '写入结束后不得残留日期面板')
  })
})

test('快手执行写入、逐字段回读并按记录增栏后继续填写', { skip }, async () => {
  await withFixture(async target => {
    const output = await target.evaluate(async facts => {
      const { kuaishouSiteAdapter: site } = (window as unknown as { kuaishouFixture: { kuaishouSiteAdapter: typeof kuaishouSiteAdapter } }).kuaishouFixture
      const signal = new AbortController().signal
      const first = site.capture(document)
      const firstPlan = site.plan(first, facts)
      const results: Record<string, string> = {}
      for (const action of firstPlan.actions) {
        const outcome = await site.execute(document, action, signal)
        results[`${action.type}:${action.fieldId}`] = `${outcome.status}/${outcome.reason}`
      }
      const second = site.capture(document)
      const secondPlan = site.plan(second, facts)
      for (const action of secondPlan.actions) {
        const outcome = await site.execute(document, action, signal)
        results[`second:${action.type}:${action.fieldId}`] = `${outcome.status}/${outcome.reason}`
      }
      const value = (id: string) => document.querySelector<HTMLInputElement>(`#${id}`)?.value || ''
      const chip = (id: string) => document.querySelector(`#${id}`)?.closest('.ant-select')?.querySelector('.ant-select-selection-item')?.textContent || ''
      const labelled = (label: string) => Array.from(document.querySelectorAll('.base-info .ant-form-item'))
        .find(item => item.querySelector('.ant-form-item-label')?.textContent?.trim() === label)
      return {
        results,
        name: value('candidateBase_name'),
        phone: value('candidateBase_phone'),
        birthdate: value('candidateBase_birthdate'),
        graduateDate: value('candidateBase_graduateDate'),
        country: chip('candidateBase_stateCode'),
        gender: document.querySelector('.ant-radio-wrapper-checked')?.textContent || '',
        locations: document.querySelector('.intended-location .ant-select-selection-item')?.textContent || '',
        school: labelled('最高学历学校')?.querySelector('.ant-select-selection-item')?.textContent || '',
        idType: chip('candidateBase_identityTypeCode'),
        phoneCode: chip('candidateBase_phoneInternationalCode'),
        educationStart: value('educations_0_date'),
        educationEnd: value('educations_0_date_end'),
        internEnd: value('interShips_0_date_end'),
        projectName: value('projects_0_projectName'),
        projectCount: document.querySelectorAll('#projects .edit-resume-form-item-container').length,
      }
    }, profile())
    for (const [key, outcome] of Object.entries(output.results)) {
      assert.equal(outcome, 'filled/verified', `${key} 应写入并回读成功`)
    }
    assert.equal(output.name, 'TEST_NAME')
    assert.equal(output.phone, '13800000000')
    assert.equal(output.birthdate, '1990-01-01')
    assert.equal(output.graduateDate, '2026-06-30')
    assert.equal(output.country, '中国')
    assert.equal(output.gender, '男')
    assert.equal(output.locations, '北京')
    assert.equal(output.school, '清华大学')
    assert.equal(output.idType, '身份证')
    assert.equal(output.phoneCode, '+86')
    assert.equal(output.educationStart, '2022-09-01')
    assert.equal(output.educationEnd, '2026-06-30')
    assert.equal(output.internEnd, '', '实习结束留空代表至今')
    assert.equal(output.projectName, 'TEST_PROJECT_NAME')
    assert.equal(output.projectCount, 1)
  })
})

test('快手对字典外学校切自由输入，并对歧义候选拒绝写入', { skip }, async () => {
  await withFixture(async target => {
    const output = await target.evaluate(async facts => {
      const { kuaishouSiteAdapter: site } = (window as unknown as { kuaishouFixture: { kuaishouSiteAdapter: typeof kuaishouSiteAdapter } }).kuaishouFixture
      const signal = new AbortController().signal
      facts.education[0].school = 'TEST_UNKNOWN_SCHOOL'
      const snapshot = site.capture(document)
      const plan = site.plan(snapshot, facts)
      const school = plan.actions.find(action => action.fieldId === 'kuaishou:educations:0:school')!
      const schoolOutcome = await site.execute(document, school, signal)
      const schoolInput = document.querySelector('.education-form-item .eduction-container .ant-form-item:nth-child(3) input.ant-input') as HTMLInputElement | null
      const ambiguous = document.querySelector('#candidateBase_educationProfessionCode')!.closest('.ant-select') as HTMLElement
      ambiguous.dataset.options = '计算机科学与技术|计算机科学与技术'
      const major = plan.actions.find(action => action.fieldId === 'kuaishou:basic:0:educationProfessionCode')!
      const majorOutcome = await site.execute(document, major, signal)
      return {
        schoolOutcome,
        schoolInputValue: schoolInput?.value || '',
        majorOutcome,
        majorChip: document.querySelector('#candidateBase_educationProfessionCode')?.closest('.ant-select')?.querySelector('.ant-select-selection-item')?.textContent || '',
      }
    }, profile())
    assert.deepEqual(output.schoolOutcome, { status: 'filled', verified: true, reason: 'verified' })
    assert.equal(output.schoolInputValue, 'TEST_UNKNOWN_SCHOOL')
    assert.equal(output.majorOutcome.status, 'failed')
    assert.equal(output.majorOutcome.reason, 'ambiguous_option')
    assert.equal(output.majorChip, '', '歧义候选不得写入')
  })
})
