/** 验证平安 Element UI 按序覆盖、回读、增栏与保存边界。 */
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { build } from 'esbuild'
import { chromium } from 'playwright'
import { certificateSchema, pageSnapshotSchema, type Profile } from '@recruitment/contracts'
import { emptyProfile, emptyRecord } from '@recruitment/profile'
import { groupLocalSaveFailure, pendingRecordSaveGroup } from '../src/runtime'
import { pinganSiteAdapter } from '../src/sites/pingan'

const url = 'https://talent.pingan.com/recruit/personalcenter.html#/resume?resumeId='

function profile() {
  const result = emptyProfile()
  Object.assign(result.basic, {
    fullName: 'TEST_NAME', gender: '男', phone: '13800000000', email: 'test@example.invalid',
    birthDate: '2000-01-02', height: '175', nativePlace: { province: '河北省', city: '石家庄市', district: '' },
    currentLocation: { province: '北京市', city: '北京市', district: '' }, ethnicity: '汉族',
    politicalStatus: '中共党员', idType: '居民身份证', nationality: '中国', targetPosition: '产品经理',
  })
  result.education = [{
    ...(emptyRecord('education') as Profile['education'][number]),
    id: 'TEST_EDU', school: 'TEST_SCHOOL', college: '', schoolLocation: { province: '', city: '', district: '' },
    level: '本科', academicDegree: '学士学位', degree: '', major: '计算机科学与技术', majorCategory: '电气信息类',
    tutorName: '', labLevel: '', laboratory: '', studyMode: '全日制统招', isHighestDegree: '', gpa: '', ranking: '', classRanking: '',
    majorRanking: '', studyLength: '', schoolType: '', courses: '', researchDirection: '', start: '2018-09-01', end: '2022-06-30',
  }]
  result.work = [{
    id: 'TEST_WORK', organization: 'TEST_COMPANY', department: 'TEST_DEPARTMENT', industry: '', location: '',
    role: 'TEST_ROLE', description: 'TEST_WORK_DESCRIPTION', achievements: '', start: '2022-07-01', end: '2024-08-31',
  }]
  result.projects = [{
    id: 'TEST_PROJECT', name: 'TEST_PROJECT_NAME', role: '', description: 'TEST_PROJECT_DESCRIPTION',
    responsibilities: 'TEST_PROJECT_RESPONSIBILITY', achievements: '', url: '', start: '2023-01-01', end: '2023-06-30',
  }, {
    id: 'TEST_PROJECT_2', name: 'TEST_PROJECT_NAME_2', role: '', description: 'TEST_PROJECT_DESCRIPTION_2',
    responsibilities: 'TEST_PROJECT_RESPONSIBILITY_2', achievements: '', url: '', start: '2024-01-01', end: '2024-06-30',
  }]
  result.certificates = [
    certificateSchema.parse({ id: 'TEST_CERT_1', type: '职业资格', name: 'TEST_CERT_NAME_1', issuedAt: '2023-05-01' }),
    certificateSchema.parse({ id: 'TEST_CERT_2', type: '职业资格', name: 'TEST_CERT_NAME_2', issuedAt: '2024-05-01' }),
  ]
  result.selfEvaluation = 'TEST_SELF_EVALUATION'
  return result
}

test('平安只认精确简历路由，已有值按确认资料覆盖，缺资料不写', () => {
  for (const candidate of ['https://example.invalid/recruit/personalcenter.html#/resume', 'https://talent.pingan.com/recruit/personalcenter.html#/jobs']) {
    const document = { nodeType: 9, URL: candidate, querySelector: () => null, querySelectorAll: () => [] } as unknown as Document
    assert.equal(pinganSiteAdapter.detect(document), false)
  }
  const snapshot = pageSnapshotSchema.parse({
    snapshotVersion: 1, capturedAt: '2026-12-07', page: { platform: 'pingan', url, hostname: 'talent.pingan.com', title: '' },
    sections: [{ sectionId: 'basic', label: '基本信息', canonicalGroup: null }], repeatableGroups: [], fields: [{
      fieldId: 'pingan:basic:0:name', sectionId: 'basic', name: 'name', label: '姓名', controlType: 'text',
      evidence: { labelSource: 'adapter', controlSignals: ['pingan:existing_value'], confidence: 1 },
    }],
  })
  const plan = pinganSiteAdapter.plan(snapshot, profile())
  assert.equal(plan.actions[0]?.value, 'TEST_NAME')
  assert.equal(pinganSiteAdapter.plan(snapshot, emptyProfile()).manualFields[0]?.reason, 'missing_confirmed_fact')
})

test('平安把 Web 学历词表收敛到页面学位、学历和学习形式', () => {
  const snapshot = pageSnapshotSchema.parse({
    snapshotVersion: 1, capturedAt: '2026-12-08', page: { platform: 'pingan', url, hostname: 'talent.pingan.com', title: '' },
    sections: [
      { sectionId: 'basic', label: '基本信息', canonicalGroup: null },
      { sectionId: 'education', label: '教育经历', canonicalGroup: 'education' },
    ],
    repeatableGroups: [{ groupId: 'pingan:education', sectionId: 'education', label: '教育经历', canonicalGroup: 'education', recordCount: 1, addButtonId: null }],
    fields: [
      { fieldId: 'pingan:basic:0:highestDegree', sectionId: 'basic', name: 'highestDegree', label: '最高学历', controlType: 'select', options: [{ id: 'a', label: '本科', value: '本科' }] },
      { fieldId: 'pingan:education:0:degree', sectionId: 'education', recordIndex: 0, name: 'degree', label: '学位', controlType: 'select', options: [{ id: 'b', label: '学士', value: '学士' }] },
      { fieldId: 'pingan:education:0:diploma', sectionId: 'education', recordIndex: 0, name: 'diploma', label: '学历', controlType: 'select', options: [{ id: 'c', label: '本科', value: '本科' }] },
      { fieldId: 'pingan:education:0:unifiedRecruit', sectionId: 'education', recordIndex: 0, name: 'unifiedRecruit', label: '学习形式', controlType: 'select', options: [{ id: 'd', label: '全国统招', value: '全国统招' }] },
    ],
  })
  const plan = pinganSiteAdapter.plan(snapshot, profile())
  assert.deepEqual(plan.actions.map(action => [action.fieldId, action.value]), [
    ['pingan:basic:0:highestDegree', '本科'],
    ['pingan:education:0:degree', '学士'],
    ['pingan:education:0:diploma', '本科'],
    ['pingan:education:0:unifiedRecruit', '全国统招'],
  ])
})

test('平安把政治面貌同义值收敛到页面选项并记录 normalized', () => {
  const snapshot = pageSnapshotSchema.parse({
    snapshotVersion: 1, capturedAt: '2026-12-17', page: { platform: 'pingan', url, hostname: 'talent.pingan.com', title: '' },
    sections: [{ sectionId: 'basic', label: '基本信息', canonicalGroup: null }], repeatableGroups: [], fields: [{
      fieldId: 'pingan:basic:0:politicalStatus', sectionId: 'basic', name: 'politicalStatus', label: '政治面貌', controlType: 'select',
      options: [{ id: 'cpc', label: '中国共产党党员', value: '中国共产党党员' }],
    }],
  })
  const action = pinganSiteAdapter.plan(snapshot, profile()).actions.find(item => item.fieldId === 'pingan:basic:0:politicalStatus')
  assert.equal(action?.value, '中国共产党党员')
  assert.equal(action?.mappingTier, 'normalized')
})

test('平安从多条教育记录选已知最高学历，不依赖是否最高学历标记', () => {
  const facts = profile()
  facts.education.unshift({
    ...facts.education[0], id: 'TEST_HIGH_SCHOOL', level: '高中', academicDegree: '无学位', degree: '',
    school: 'TEST_HIGH_SCHOOL', start: '2012-09-01', end: '2015-06-30', isHighestDegree: '',
  })
  const snapshot = pageSnapshotSchema.parse({
    snapshotVersion: 1, capturedAt: '2026-12-08', page: { platform: 'pingan', url, hostname: 'talent.pingan.com', title: '' },
    sections: [{ sectionId: 'basic', label: '基本信息', canonicalGroup: null }], repeatableGroups: [],
    fields: [{ fieldId: 'pingan:basic:0:highestDegree', sectionId: 'basic', name: 'highestDegree', label: '最高学历', controlType: 'select', options: [{ id: 'a', label: '本科', value: '本科' }] }],
  })
  const plan = pinganSiteAdapter.plan(snapshot, facts)
  assert.equal(plan.actions[0]?.value, '本科')
  assert.equal(plan.actions[0]?.source.path, 'derived.highestLevel')
})

test('平安多记录在保存前停住，不把隐藏的新增按钮当成可用入口', () => {
  const facts = profile()
  facts.education.push({ ...facts.education[0], id: 'TEST_EDU_2', school: 'TEST_SCHOOL_2' })
  const snapshot = pageSnapshotSchema.parse({
    snapshotVersion: 1, capturedAt: '2026-12-08', page: { platform: 'pingan', url, hostname: 'talent.pingan.com', title: '' },
    sections: [{ sectionId: 'education', label: '教育经历', canonicalGroup: 'education' }],
    repeatableGroups: [{ groupId: 'pingan:education', sectionId: 'education', label: '教育经历', canonicalGroup: 'education', recordCount: 1, addButtonId: null }],
    fields: [],
  })
  const plan = pinganSiteAdapter.plan(snapshot, facts)
  assert.equal(pendingRecordSaveGroup(snapshot, plan), 'pingan:education')
  assert.equal(pendingRecordSaveGroup({ ...snapshot, repeatableGroups: [{ ...snapshot.repeatableGroups[0], addButtonId: 'pingan:add:education' }] }, plan), undefined)
})

test('平安单组保存失败只阻断当前经历，不中断其他组', () => {
  assert.equal(groupLocalSaveFailure('save_record', 'record_required_fields_unresolved'), true)
  assert.equal(groupLocalSaveFailure('save_record', 'record_not_saved'), true)
  assert.equal(groupLocalSaveFailure('add_record', 'record_required_fields_unresolved'), false)
  assert.equal(groupLocalSaveFailure('save_record', 'readback_mismatch'), false)
})

test('平安工作保存失败后仍继续新增教育和项目', {
  skip: existsSync(chromium.executablePath()) ? false : '需要本机 Playwright Chromium 执行 DOM 回归',
}, async () => {
  const html = await readFile(new URL('../../fixtures/pingan/application.html', import.meta.url), 'utf8')
  const runtimeBundle = await build({
    entryPoints: [new URL('../src/runtime.ts', import.meta.url).pathname],
    bundle: true, write: false, format: 'iife', globalName: 'runtimeFixture', platform: 'browser',
  })
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage({ serviceWorkers: 'block' })
    await page.route('**/*', route => route.request().isNavigationRequest()
      ? route.fulfill({ contentType: 'text/html; charset=utf-8', body: html })
      : route.abort())
    page.on('dialog', dialog => void dialog.accept())
    await page.goto(url)
    await page.addScriptTag({ content: `${runtimeBundle.outputFiles[0].text}\nglobalThis.__name = fn => fn;` })
    const output = await page.evaluate(async facts => {
      const { RecruitmentRuntime } = (window as unknown as { runtimeFixture: { RecruitmentRuntime: typeof import('../src/runtime').RecruitmentRuntime } }).runtimeFixture
      const field = (fieldId: string, sectionId: string, label: string, semanticRole: 'save_record' | 'add_record') => ({
        fieldId, sectionId, recordIndex: 0, label, controlType: 'text', placeholder: '', name: fieldId, ariaLabel: '',
        required: false, currentValue: '', occupied: false, options: [], editable: true, framePath: [], sensitive: false, semanticRole,
      })
      const workSave = field('pingan:work:0:saveRecord', 'work', '保存工作经历记录', 'save_record')
      const educationAdd = field('pingan:add:education', 'education', '添加教育经历', 'add_record')
      const projectAdd = field('pingan:add:projects', 'projects', '添加项目经历', 'add_record')
      const snapshot = {
        snapshotVersion: 1, capturedAt: new Date().toISOString(),
        page: { platform: 'pingan', url: location.href, hostname: location.hostname, title: document.title },
        sections: [
          { sectionId: 'work', label: '工作经历', canonicalGroup: 'work' },
          { sectionId: 'education', label: '教育经历', canonicalGroup: 'education' },
          { sectionId: 'projects', label: '项目经历', canonicalGroup: 'projects' },
        ],
        fields: [workSave, educationAdd, projectAdd],
        repeatableGroups: [
          { groupId: 'pingan:work', sectionId: 'work', label: '工作经历', canonicalGroup: 'work', recordCount: 1, addButtonId: null },
          { groupId: 'pingan:education', sectionId: 'education', label: '教育经历', canonicalGroup: 'education', recordCount: 1, addButtonId: educationAdd.fieldId },
          { groupId: 'pingan:projects', sectionId: 'projects', label: '项目经历', canonicalGroup: 'projects', recordCount: 1, addButtonId: projectAdd.fieldId },
        ],
        iframes: [],
      }
      const adapter = {
        platform: 'pingan', parser: 'pingan-isolation-test', detect: () => true,
        capture: () => snapshot,
        plan: () => ({ status: 'values_ready', modelMode: 'rules', manualFields: [], actions: [
          { actionId: 'save-work', fieldId: workSave.fieldId, type: 'save_record', value: '', source: { type: 'rule' }, confidence: 1, groupId: 'pingan:work', recordIndex: 0 },
          { actionId: 'add-education', fieldId: educationAdd.fieldId, type: 'add_record', value: '', source: { type: 'rule' }, confidence: 1, groupId: 'pingan:education', recordIndex: 0 },
          { actionId: 'add-projects', fieldId: projectAdd.fieldId, type: 'add_record', value: '', source: { type: 'rule' }, confidence: 1, groupId: 'pingan:projects', recordIndex: 0 },
        ] }),
        execute: async (_root: Document, action: { type: string }) => action.type === 'save_record'
          ? { status: 'failed', verified: false, reason: 'record_required_fields_unresolved' }
          : { status: 'filled', verified: true, reason: 'verified' },
        verify: (_root: Document, action: { type: string }) => action.type !== 'save_record',
      }
      const resume = { id: 'resume-1', name: 'Synthetic', revision: 1, updatedAt: new Date().toISOString(), profile: facts }
      const transport = {
        loadWorkspace: async () => ({ resumes: [resume], activeResumeId: resume.id, installId: 'install-1', connected: false, offline: true }),
        selectResume: async () => {}, createSession: async () => '', analyze: async () => ({}), plan: async () => ({}),
        clientPlan: async () => {}, event: async () => {}, popup: async () => ({ optionId: null }), saveLog: async () => {},
      }
      const runtime = new RecruitmentRuntime(document, transport as never, [{ url: location.origin + location.pathname, adapter: adapter as never }])
      const state = await runtime.startFill()
      return state.results.map(result => ({ fieldId: result.fieldId, status: result.status, reason: result.reason }))
    }, profile())
    assert.deepEqual(output, [
      { fieldId: 'pingan:work:0:saveRecord', status: 'manual', reason: 'record_required_fields_unresolved' },
      { fieldId: 'pingan:add:education', status: 'filled', reason: 'verified' },
      { fieldId: 'pingan:add:projects', status: 'filled', reason: 'verified' },
    ])
  } finally {
    await browser.close()
  }
})

test('平安脱敏 Element UI：写入六个模块并新增项目记录', {
  skip: existsSync(chromium.executablePath()) ? false : '需要本机 Playwright Chromium 执行 DOM 回归',
}, async () => {
  const html = await readFile(new URL('../../fixtures/pingan/application.html', import.meta.url), 'utf8')
  const bundle = await build({
    entryPoints: [new URL('../src/sites/pingan/index.ts', import.meta.url).pathname],
    bundle: true, write: false, format: 'iife', globalName: 'pinganFixture', platform: 'browser',
  })
  const browser = await chromium.launch()
  try {
    const target = await browser.newPage({ serviceWorkers: 'block' })
    await target.route('**/*', route => route.request().isNavigationRequest()
      ? route.fulfill({ contentType: 'text/html; charset=utf-8', body: html })
      : route.abort())
    await target.goto(url)
    await target.addScriptTag({ content: `${bundle.outputFiles[0].text}\nglobalThis.__name = fn => fn;` })
    const output = await target.evaluate(async facts => {
      const site = (window as unknown as { pinganFixture: { pinganSiteAdapter: typeof pinganSiteAdapter } }).pinganFixture.pinganSiteAdapter
      const signal = new AbortController().signal
      const first = site.capture(document)
      let plan = site.plan(first, facts)
      const planned = plan.actions.map(action => ({ type: action.type, field: first.fields.find(field => field.fieldId === action.fieldId)?.label, path: action.source.path }))
      const outcomes: { type: string; label?: string; path?: string; status: string; reason: string; verified: boolean }[] = []
      const attempted = new Set<string>()
      for (let index = 0; index < plan.actions.length && outcomes.length < 100; index++) {
        const action = plan.actions[index]
        if (attempted.has(action.actionId)) continue
        attempted.add(action.actionId)
        const outcome = await site.execute(document, action, signal)
        outcomes.push({ type: action.type, label: first.fields.find(field => field.fieldId === action.fieldId)?.label, path: action.source.path, ...outcome })
        if (outcome.status === 'filled' && (action.type === 'add_record' || action.type === 'save_record')) {
          plan = site.plan(site.capture(document), facts)
          index = -1
        }
      }
      const final = site.capture(document)
      const project = final.repeatableGroups.find(group => group.canonicalGroup === 'projects')
      const certificates = final.repeatableGroups.find(group => group.canonicalGroup === 'certificates')
      return {
        platform: first.page.platform,
        sections: first.sections.map(section => section.sectionId),
        fields: first.fields.length,
        planned,
        outcomes,
        projectCount: project?.recordCount || 0,
        certificateCount: certificates?.recordCount || 0,
        workYear: Array.from(document.querySelectorAll<HTMLElement>('.basic-module .el-form-item'))
          .find(item => item.querySelector('.el-form-item__label')?.textContent?.trim() === '工作年限')
          ?.querySelector<HTMLInputElement>('input')?.value,
        basicRequired: ['证件类型', '民族', '政治面貌'].map(label => ({
          label,
          value: Array.from(document.querySelectorAll<HTMLElement>('.basic-module .el-form-item'))
            .find(item => item.querySelector('.el-form-item__label')?.textContent?.trim() === label)
            ?.querySelector<HTMLInputElement>('input')?.value,
        })),
        projectFilled: final.fields.filter(field => field.sectionId === 'projects' && field.evidence?.controlSignals.includes('pingan:existing_value')).map(field => field.label),
        certificateFilled: final.fields.filter(field => field.sectionId === 'certificates' && field.evidence?.controlSignals.includes('pingan:existing_value')).map(field => field.label),
        fixture: (window as unknown as { __fixture: { saveClicks: number; addClicks: number } }).__fixture,
      }
    }, profile())
    assert.equal(output.platform, 'pingan')
    assert.deepEqual(output.sections, ['basic', 'contact', 'apply', 'salary', 'work', 'education', 'projects', 'certificates'])
    assert.ok(output.planned.some(action => action.type === 'set_date'))
    assert.ok(output.planned.some(action => action.type === 'select_option'))
    assert.ok(output.planned.some(action => action.path === 'derived.workYears'))
    assert.ok(output.outcomes.every(outcome => outcome.status === 'filled' && outcome.verified), JSON.stringify(output.outcomes))
    assert.equal(output.projectCount, 2)
    assert.equal(output.certificateCount, 2)
    assert.equal(output.workYear, '2')
    assert.deepEqual(output.basicRequired, [
      { label: '证件类型', value: '身份证' },
      { label: '民族', value: '汉族' },
      { label: '政治面貌', value: '中国共产党党员' },
    ])
    assert.equal(output.outcomes.filter(outcome => outcome.type === 'save_record').length, 5, JSON.stringify(output.outcomes))
    assert.equal(output.outcomes.filter(outcome => outcome.type === 'add_record').length, 3)
    assert.equal(output.fixture.saveClicks, 5)
    assert.equal(output.fixture.addClicks, 3)
  } finally {
    await browser.close()
  }
})

test('平安按序覆盖两条已有工作，不保存、不重写、不动多余卡和只读字段', {
  skip: existsSync(chromium.executablePath()) ? false : '需要本机 Playwright Chromium 执行 DOM 回归',
}, async () => {
  const html = await readFile(new URL('../../fixtures/pingan/application.html', import.meta.url), 'utf8')
  const bundle = await build({
    entryPoints: [new URL('../src/sites/pingan/index.ts', import.meta.url).pathname],
    bundle: true, write: false, format: 'iife', globalName: 'pinganFixture', platform: 'browser',
  })
  const browser = await chromium.launch()
  try {
    const target = await browser.newPage({ serviceWorkers: 'block' })
    await target.route('**/*', route => route.request().isNavigationRequest()
      ? route.fulfill({ contentType: 'text/html; charset=utf-8', body: html })
      : route.abort())
    await target.goto(url)
    await target.addScriptTag({ content: `${bundle.outputFiles[0].text}\nglobalThis.__name = fn => fn;` })
    const output = await target.evaluate(async facts => {
      const site = (window as unknown as { pinganFixture: { pinganSiteAdapter: typeof pinganSiteAdapter } }).pinganFixture.pinganSiteAdapter
      const record = document.querySelector<HTMLElement>('.work-record')!
      record.after(record.cloneNode(true), record.cloneNode(true))
      facts.work.push({ ...facts.work[0], id: 'SECOND', organization: 'SECOND_COMPANY' })
      const names = Array.from(document.querySelectorAll<HTMLElement>('.work-record'), row => row.querySelector('input')!)
      let changes = 0
      names.forEach(name => { name.value = 'OLD'; name.oninput = () => { changes++ } })
      const description = record.querySelector('textarea')!
      description.readOnly = true
      const work = () => site.plan(site.capture(document), facts).actions.filter(action => action.fieldId.startsWith('pingan:work:'))
      const plan = work()
      const signal = new AbortController().signal
      const outcomes = []
      for (const action of plan.filter(item => item.fieldId.endsWith(':organization'))) {
        outcomes.push((await site.execute(document, action, signal)).verified)
      }
      await site.execute(document, work().find(item => item.fieldId.endsWith(':organization'))!, signal)
      const department = record.querySelectorAll('input')[1]
      department.value = 'OLD_DEPT'
      department.addEventListener('input', () => { department.value = '' }, { once: true })
      const failed = await site.execute(document, plan.find(item => item.fieldId.endsWith(':department'))!, signal)
      return {
        names: names.map(name => name.value), changes, outcomes, restored: department.value, failure: failed.reason,
        unsafe: [...plan, ...work()].some(item => item.type === 'save_record' || item.recordIndex === 2 || item.fieldId.endsWith(':0:description')),
        clicks: (window as unknown as { __fixture: { saveClicks: number } }).__fixture.saveClicks,
      }
    }, profile())
    assert.deepEqual(output, { names: ['TEST_COMPANY', 'SECOND_COMPANY', 'OLD'], changes: 2, outcomes: [true, true], restored: 'OLD_DEPT', failure: 'readback_mismatch', unsafe: false, clicks: 0 })
  } finally {
    await browser.close()
  }
})

test('平安旧草稿标记不能单独授权保存已有记录', {
  skip: existsSync(chromium.executablePath()) ? false : '需要本机 Playwright Chromium 执行 DOM 回归',
}, async () => {
  const html = await readFile(new URL('../../fixtures/pingan/application.html', import.meta.url), 'utf8')
  const bundle = await build({
    entryPoints: [new URL('../src/sites/pingan/index.ts', import.meta.url).pathname],
    bundle: true, write: false, format: 'iife', globalName: 'pinganFixture', platform: 'browser',
  })
  const browser = await chromium.launch()
  try {
    const target = await browser.newPage({ serviceWorkers: 'block' })
    await target.route('**/*', route => route.request().isNavigationRequest()
      ? route.fulfill({ contentType: 'text/html; charset=utf-8', body: html })
      : route.abort())
    await target.goto(url)
    await target.addScriptTag({ content: `${bundle.outputFiles[0].text}\nglobalThis.__name = fn => fn;` })
    const output = await target.evaluate(facts => {
      const site = (window as unknown as { pinganFixture: { pinganSiteAdapter: typeof pinganSiteAdapter } }).pinganFixture.pinganSiteAdapter
      document.querySelector<HTMLElement>('.pro-modules .newAdd')!.click()
      const record = document.querySelector<HTMLElement>('.pro-modules .experience')!
      record.querySelector<HTMLInputElement>('.pro-module input')!.value = 'TEST_PROJECT_NAME'
      localStorage.setItem('pingan:adapter-draft:projects:0', '1')
      site.capture(document)
      const snapshot = site.capture(document)
      const plan = site.plan(snapshot, facts)
      const saveField = snapshot.fields.find(field => field.sectionId === 'projects' && field.semanticRole === 'save_record')
      return {
        marker: saveField?.evidence?.controlSignals.includes('pingan:adapter_draft') || false,
        save: !!plan.actions.find(action => action.type === 'save_record' && action.fieldId === saveField?.fieldId),
        recordProtected: saveField?.evidence?.controlSignals.includes('pingan:existing_record') || false,
      }
    }, profile())
    assert.deepEqual(output, { marker: true, save: false, recordProtected: true })
  } finally {
    await browser.close()
  }
})
