/** 验证阿里巴巴字段计划、控件写入器和脱敏 Next.js DOM 的逐字段回读边界。 */
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { build } from 'esbuild'
import { chromium } from 'playwright'
import { educationSchema, experienceSchema, fieldSnapshotSchema, fillPlanSchema, languageSchema, pageSnapshotSchema, paperSchema } from '@recruitment/contracts'
import { emptyProfile } from '@recruitment/profile'
import { alibabaSiteAdapter } from '../src/sites/alibaba'

const url = 'https://campus-talent.alibaba.com/personal/resume'
const page = { platform: 'alibaba' as const, hostname: 'campus-talent.alibaba.com', title: '阿里巴巴校园招聘', url }

function profile() {
  const facts = emptyProfile()
  Object.assign(facts.basic, { fullName: 'TEST_NAME', email: 'test@example.invalid', phone: '+86 13800000000', nationality: '中国大陆', nativePlace: { province: '江苏省', city: '南京市', district: '' } })
  facts.education = [educationSchema.parse({
    id: 'TEST_EDU', school: '清华大学', college: 'TEST_COLLEGE', level: '本科', major: '计算机科学与技术', majorCategory: '计算机类',
    tutorName: 'TEST_TUTOR', gpa: '3.9', start: '2022-09-01', end: '2026-06-30',
    schoolLocation: { province: '北京', city: '北京市', district: '' }, researchDirection: '机器学习',
  })]
  facts.internships = [experienceSchema.parse({ id: 'TEST_INTERN', organization: 'TEST_COMPANY', role: 'TEST_ROLE', description: 'TEST_DESCRIPTION', start: '2025-07-01', end: '' })]
  facts.papers = [paperSchema.parse({ id: 'TEST_PAPER', venue: 'CVPR（IEEE/CVF Computer Vision and Pattern Recognition Conference）', authorOrder: '一作/共一' })]
  facts.languages = [languageSchema.parse({ id: 'TEST_LANGUAGE', name: '英语', proficiency: '熟练' })]
  facts.selfEvaluation = 'TEST_LINE_ONE\nTEST_LINE_TWO'
  return facts
}

function field(sectionId: string, name: string, label: string, controlType: string, recordIndex = 0, signals: string[] = [], options: string[] = []) {
  return fieldSnapshotSchema.parse({
    fieldId: `alibaba:${sectionId}:${name}`, sectionId, name, label, controlType, recordIndex,
    options: options.map(option => ({ id: option, label: option, value: option })),
    evidence: { labelSource: 'adapter', labelCandidates: [{ source: 'adapter', text: label }], controlSignals: signals, confidence: 1 },
  })
}

function snapshot(fields: unknown[], pageUrl = url) {
  return pageSnapshotSchema.parse({ snapshotVersion: 1, capturedAt: '2026-12-07', page: { ...page, url: pageUrl }, fields, sections: [], repeatableGroups: [] })
}

test('阿里巴巴按确认资料覆盖旧值，保留派生和用户专属控件', () => {
  const facts = profile()
  const plan = fillPlanSchema.parse(alibabaSiteAdapter.plan(snapshot([
    field('personalInfo', 'name', '姓名', 'text'),
    field('personalInfo', 'email', '邮箱', 'text', 0, ['alibaba:existing_value']),
    field('personalInfo', 'nationality', '国家/地区', 'select', 0, [], ['中国大陆', '中国香港']),
    field('personalInfo', 'phone', '手机', 'text'),
    field('personalInfo', 'mobile', '手机区号', 'search_select'),
    field('personalInfo', 'idCard', '身份证号', 'readonly'),
    field('personalInfo', 'familyCity', '家庭所在城市', 'search_select'),
    field('educationInfo', 'topDegree', '学历', 'select', 0, [], ['本科', '硕士', '博士']),
    field('educationInfo', 'timeRange', '时间', 'date_range'),
    field('educationInfo', 'school', '学校全称', 'search_select'),
    field('educationInfo', 'major', '专业', 'search_select'),
    field('educationInfo', 'laboratory', '实验室', 'search_select'),
    field('educationInfo', 'researchField', '研究方向', 'search_select'),
    field('educationInfo', 'level', '等级', 'readonly'),
    field('experienceInfo', 'timeRange', '时间', 'date_range'),
    field('experienceInfo', 'timeRangeToPresent', '至今', 'checkbox'),
    field('otherInfo', 'otherInformation', '自我评价或其它补充信息', 'textarea'),
    field('otherInfo', 'informationSource', '招聘信息来源', 'select'),
    field('otherInfo', 'file:0', '简历附件', 'file'),
    field('otherInfo', 'realResume', '声明或同意（需本人处理）', 'consent'),
  ]), facts))
  assert.deepEqual(plan.actions.map(action => [action.type, action.fieldId, action.value]), [
    ['set_text', 'alibaba:personalInfo:name', 'TEST_NAME'],
    ['set_text', 'alibaba:personalInfo:email', 'test@example.invalid'],
    ['select_option', 'alibaba:personalInfo:nationality', '中国大陆'],
    ['set_text', 'alibaba:personalInfo:phone', '13800000000'],
    ['select_option', 'alibaba:personalInfo:familyCity', '南京市'],
    ['select_option', 'alibaba:educationInfo:topDegree', '本科'],
    ['set_date_range', 'alibaba:educationInfo:timeRange', ['2022-09', '2026-06']],
    ['select_option', 'alibaba:educationInfo:school', '清华大学'],
    ['select_option', 'alibaba:educationInfo:major', '计算机科学与技术'],
    ['select_option', 'alibaba:educationInfo:researchField', ['机器学习']],
    ['set_date_range', 'alibaba:experienceInfo:timeRange', ['2025-07', '至今']],
    ['choose_checkbox', 'alibaba:experienceInfo:timeRangeToPresent', 'true'],
    ['set_text', 'alibaba:otherInfo:otherInformation', 'TEST_LINE_ONE\nTEST_LINE_TWO'],
  ])
  // 页面没有对应 Web 字段时直接跳过，不再写人工原因。
  assert.deepEqual(plan.manualFields, [])
  assert.equal(plan.recordTasks, undefined)
})

test('阿里巴巴跳过缺资料与非法区间，并把同义写法收敛到页面词表', () => {
  const facts = profile()
  facts.basic.email = ''
  facts.basic.nationality = '中国台湾'
  facts.papers[0].authorOrder = '第一作者'
  facts.education[0].start = '2026-06-01'
  facts.education[0].end = '2022-09-01'
  const plan = alibabaSiteAdapter.plan(snapshot([
    field('personalInfo', 'email', '邮箱', 'text'),
    field('personalInfo', 'nationality', '国家/地区', 'select', 0, [], ['中国大陆', '中国香港', '中国澳门']),
    field('educationInfo', 'timeRange', '时间', 'date_range'),
    field('educationInfo', 'isMainAuthor', '是否第一、二或通讯作者', 'select', 0, [], ['一作/共一', '二作', '通讯作者', '其他']),
  ]), facts)
  // 缺邮箱、国籍无候选、日期倒序都不生成动作；第一作者按同义词收敛为一作/共一。
  assert.deepEqual(plan.actions.map(action => [action.fieldId, action.value]), [['alibaba:educationInfo:isMainAuthor', '一作/共一']])
  assert.deepEqual(plan.manualFields, [])
  const wrongPage = alibabaSiteAdapter.plan(snapshot([field('personalInfo', 'name', '姓名', 'text')], 'https://example.invalid/personal/resume'), profile())
  assert.equal(wrongPage.actions.length, 0)
  assert.deepEqual(wrongPage.manualFields, [])
})

test('阿里巴巴静态下拉只接受精确与规范化命中，模糊命中不写入', () => {
  const facts = profile()
  facts.basic.nationality = '中国香港地区'
  const plan = alibabaSiteAdapter.plan(snapshot([
    field('personalInfo', 'nationality', '国家/地区', 'select', 0, [], ['中国大陆', '中国香港', '中国澳门']),
    field('educationInfo', 'topDegree', '学历', 'select', 0, [], ['本科', '硕士', '博士', '博士后', '其他', '大专', '中专', '高中']),
  ]), facts)
  assert.deepEqual(plan.actions.map(action => [action.value, action.confidence, action.expected?.text]), [['本科', 1, '本科']])
  assert.deepEqual(plan.manualFields, [])
})

test('阿里巴巴脱敏 DOM：覆盖已有记录，页面拒收文本时恢复原值', {
  skip: existsSync(chromium.executablePath()) ? false : '需要本机 Playwright Chromium 执行 DOM 回归',
}, async () => {
  const html = await readFile(new URL('../../fixtures/alibaba/application.html', import.meta.url), 'utf8')
  const script = await readFile(new URL('../../fixtures/alibaba/alibaba-fixture.js', import.meta.url), 'utf8')
  const bundle = await build({ entryPoints: [new URL('../src/sites/alibaba/index.ts', import.meta.url).pathname], bundle: true, write: false, format: 'iife', globalName: 'alibabaFixture', platform: 'browser' })
  const browser = await chromium.launch()
  try {
    const target = await browser.newPage({ serviceWorkers: 'block' })
    // 所有请求在本机拦截：真实站点 URL 只用于检验路由守卫，不访问生产环境。
    await target.route('**/*', route => {
      if (route.request().isNavigationRequest()) return route.fulfill({ contentType: 'text/html; charset=utf-8', body: html })
      return route.request().url().endsWith('alibaba-fixture.js') ? route.fulfill({ contentType: 'text/javascript; charset=utf-8', body: script }) : route.abort()
    })
    await target.goto(url)
    await target.addScriptTag({ content: `${bundle.outputFiles[0].text}\nglobalThis.__name = fn => fn;` })
    const output = await target.evaluate(async facts => {
      const { alibabaSiteAdapter: site } = (window as unknown as { alibabaFixture: { alibabaSiteAdapter: typeof alibabaSiteAdapter } }).alibabaFixture
      const signal = new AbortController().signal
      const name = document.getElementById('name') as HTMLInputElement
      name.value = 'TEST_OLD'
      ;(document.getElementById('tfitem_1.academy') as HTMLInputElement).value = 'TEST_OLD_COLLEGE'
      const snapshot = site.capture(document)
      const plan = site.plan(snapshot, facts)
      name.addEventListener('input', () => { name.value = '' }, { once: true })
      const rejected = await site.execute(document, plan.actions[0], signal)
      const restored = name.value
      const research = plan.actions.find(item => item.fieldId === 'alibaba:educationInfo:researchField')!
      const priorTags = await site.execute(document, { ...research, value: ['NLP'] }, signal)
      const results: { fieldId: string; status: string; reason: string; verified: boolean }[] = []
      for (const action of plan.actions) {
        const outcome = await site.execute(document, action, signal)
        results.push({ fieldId: action.fieldId, status: outcome.status, reason: outcome.reason, verified: outcome.verified && site.verify(document, action) })
      }
      const second = await site.execute(document, plan.actions[0], signal)
      const value = (id: string) => {
        const input = document.getElementById(id) as HTMLInputElement | HTMLTextAreaElement | null
        if (!input) return null
        const select = input.closest('.next-select')
        if (select) return [...select.querySelectorAll('.next-tag-body, .next-select-values em')].map(node => node.textContent?.trim() || '')
        return input.value
      }
      return {
        detected: site.detect(document),
        rejected, restored, priorTags,
        groups: snapshot.repeatableGroups.map(group => [group.canonicalGroup, group.recordCount]),
        fieldCount: snapshot.fields.length,
        planned: plan.actions.length,
        manual: plan.manualFields.length,
        results,
        second: { status: second.status, reason: second.reason },
        readback: {
          name: value('name'), nationality: value('nationality'), phone: (document.querySelector('.next-number-picker input') as HTMLInputElement | null)?.value,
          topDegree: value('tfitem_1.topDegree'), school: value('tfitem_1.school'), major: value('tfitem_1.major'),
          majorCategory: value('tfitem_1.majorCategory'), researchField: value('researchField'), paper: value('tfitem_4.paper'),
          level: value('tfitem_4.level'), language: value('tfitem_2.language'), languageRank: value('tfitem_2.languageRank'),
          academy: value('tfitem_1.academy'), gpa: value('tfitem_1.gpaScore'), description: value('tfitem_3.description'),
          otherInformation: value('otherInformation'), schoolCity: value('schoolCity'), familyCity: value('familyCity'),
          eduRange: [...document.querySelectorAll<HTMLInputElement>('#educationInfo .next-range-picker-trigger input')].map(input => input.value),
          expRange: [...document.querySelectorAll<HTMLInputElement>('#experienceInfo .next-range-picker-trigger input')].map(input => input.value),
          present: (document.querySelector('#experienceInfo input[type="checkbox"]') as HTMLInputElement | null)?.checked,
          overlays: [...document.querySelectorAll<HTMLElement>('body > div.next-overlay-wrapper')].filter(layer => layer.style.display !== 'none').length,
        },
      }
    }, profile())
    assert.equal(output.detected, true)
    assert.deepEqual(output.groups, [['education', 1], ['papers', 1], ['languages', 1], ['internships', 1]])
    assert.equal(output.fieldCount, 44)
    assert.equal(output.planned, 25)
    assert.equal(output.manual, 0)
    assert.deepEqual(output.results.filter(item => item.status !== 'filled' || !item.verified), [])
    assert.equal(output.rejected.reason, 'readback_mismatch:restored')
    assert.equal(output.restored, 'TEST_OLD')
    assert.equal(output.priorTags.verified, true)
    assert.deepEqual(output.second, { status: 'filled', reason: 'verified' })
    assert.deepEqual(output.readback.name, 'TEST_NAME')
    assert.deepEqual(output.readback.nationality, ['中国大陆'])
    assert.equal(output.readback.phone, '13800000000')
    assert.deepEqual(output.readback.topDegree, ['本科'])
    assert.deepEqual(output.readback.school, ['清华大学'])
    assert.deepEqual(output.readback.majorCategory, ['计算机类'])
    assert.deepEqual(output.readback.major, ['计算机科学与技术'])
    assert.deepEqual(output.readback.researchField, ['机器学习'])
    assert.deepEqual(output.readback.paper, ['CVPR（IEEE/CVF Computer Vision and Pattern Recognition Conference）'])
    // 等级由页面根据会议/期刊自动带入，适配器不得写入。
    assert.deepEqual(output.readback.level, ['CCF-A'])
    assert.deepEqual(output.readback.language, ['英语'])
    assert.deepEqual(output.readback.languageRank, ['熟练'])
    assert.equal(output.readback.academy, 'TEST_COLLEGE')
    assert.equal(output.readback.gpa, '3.9')
    assert.equal(output.readback.description, 'TEST_DESCRIPTION')
    assert.equal(output.readback.otherInformation, 'TEST_LINE_ONE\nTEST_LINE_TWO')
    assert.deepEqual(output.readback.schoolCity, ['中国-北京-北京'])
    assert.deepEqual(output.readback.familyCity, ['中国-江苏-南京'])
    assert.deepEqual(output.readback.eduRange, ['2022-09', '2026-06'])
    assert.deepEqual(output.readback.expRange, ['2025-07', ''])
    assert.equal(output.readback.present, true)
    assert.equal(output.readback.overlays, 0)
  } finally {
    await browser.close()
  }
})

test('阿里巴巴候选缺失时必须关闭弹层，且不影响后续字段', {
  skip: existsSync(chromium.executablePath()) ? false : '需要本机 Playwright Chromium 执行 DOM 回归',
}, async () => {
  const html = await readFile(new URL('../../fixtures/alibaba/application.html', import.meta.url), 'utf8')
  const script = await readFile(new URL('../../fixtures/alibaba/alibaba-fixture.js', import.meta.url), 'utf8')
  const bundle = await build({ entryPoints: [new URL('../src/sites/alibaba/index.ts', import.meta.url).pathname], bundle: true, write: false, format: 'iife', globalName: 'alibabaFixture', platform: 'browser' })
  const browser = await chromium.launch()
  try {
    const target = await browser.newPage({ serviceWorkers: 'block' })
    await target.route('**/*', route => {
      if (route.request().isNavigationRequest()) return route.fulfill({ contentType: 'text/html; charset=utf-8', body: html })
      return route.request().url().endsWith('alibaba-fixture.js') ? route.fulfill({ contentType: 'text/javascript; charset=utf-8', body: script }) : route.abort()
    })
    await target.goto(url)
    await target.addScriptTag({ content: `${bundle.outputFiles[0].text}\nglobalThis.__name = fn => fn;` })
    const output = await target.evaluate(async facts => {
      const { alibabaSiteAdapter: site } = (window as unknown as { alibabaFixture: { alibabaSiteAdapter: typeof alibabaSiteAdapter } }).alibabaFixture
      const signal = new AbortController().signal
      const open = () => [...document.querySelectorAll<HTMLElement>('body > div.next-overlay-wrapper')].filter(layer => layer.style.display !== 'none').length
      const plan = site.plan(site.capture(document), facts)
      const missing = plan.actions.find(action => action.fieldId === 'alibaba:educationInfo:researchField')!
      const missingOutcome = await site.execute(document, missing, signal)
      const afterMissing = open()
      const next = plan.actions.find(action => action.fieldId === 'alibaba:educationInfo:tfitem_4.paper')!
      const nextOutcome = await site.execute(document, next, signal)
      return { missingOutcome, afterMissing, nextOutcome, afterNext: open() }
    }, { ...profile(), education: [{ ...profile().education[0], researchDirection: '信息检索与用户行为分析' }] })
    assert.deepEqual(output.missingOutcome, { status: 'failed', verified: false, reason: 'page_option_not_found' })
    assert.equal(output.afterMissing, 0)
    assert.equal(output.nextOutcome.status, 'filled')
    assert.equal(output.nextOutcome.verified, true)
    assert.equal(output.afterNext, 0)
  } finally {
    await browser.close()
  }
})

test('阿里巴巴只认精确 origin 与路径，登录页和相似站点不进入专用路径', () => {
  for (const candidate of ['https://example.invalid/personal/resume', 'https://campus-talent.alibaba.com/login', url]) {
    const document = { nodeType: 9, URL: candidate, querySelectorAll: () => [] } as unknown as Document
    assert.equal(alibabaSiteAdapter.detect(document), false)
    assert.equal(alibabaSiteAdapter.capture(document).fields.length, 0)
  }
})

test('阿里巴巴能点击增栏并把第二条教育、语言写入新卡', {
  skip: existsSync(chromium.executablePath()) ? false : '需要本机 Playwright Chromium 执行 DOM 回归',
}, async () => {
  const html = await readFile(new URL('../../fixtures/alibaba/application.html', import.meta.url), 'utf8')
  const script = await readFile(new URL('../../fixtures/alibaba/alibaba-fixture.js', import.meta.url), 'utf8')
  const bundle = await build({ entryPoints: [new URL('../src/sites/alibaba/index.ts', import.meta.url).pathname], bundle: true, write: false, format: 'iife', globalName: 'alibabaFixture', platform: 'browser' })
  const facts = profile()
  facts.education.push(educationSchema.parse({ id: 'TEST_EDU_2', school: '复旦大学', college: 'TEST_COLLEGE_2', level: '硕士', major: '人工智能', majorCategory: '计算机类', tutorName: 'TEST_TUTOR_2', gpa: '3.7', start: '2022-09-01', end: '2025-06-30', schoolLocation: { province: '上海', city: '上海市', district: '' } }))
  facts.languages.push(languageSchema.parse({ id: 'TEST_LANGUAGE_2', name: '日语', proficiency: '一般' }))
  const browser = await chromium.launch()
  try {
    const target = await browser.newPage({ serviceWorkers: 'block' })
    await target.route('**/*', route => {
      if (route.request().isNavigationRequest()) return route.fulfill({ contentType: 'text/html; charset=utf-8', body: html })
      return route.request().url().endsWith('alibaba-fixture.js') ? route.fulfill({ contentType: 'text/javascript; charset=utf-8', body: script }) : route.abort()
    })
    await target.goto(url)
    await target.addScriptTag({ content: `${bundle.outputFiles[0].text}\nglobalThis.__name = fn => fn;` })
    const output = await target.evaluate(async facts => {
      const { alibabaSiteAdapter: site } = (window as unknown as { alibabaFixture: { alibabaSiteAdapter: typeof alibabaSiteAdapter } }).alibabaFixture
      const signal = new AbortController().signal
      const first = site.capture(document)
      const firstPlan = site.plan(first, facts)
      const addIds = firstPlan.actions.filter(action => action.type === 'add_record').map(action => action.fieldId)
      const educationAdd = firstPlan.actions.find(action => action.type === 'add_record' && action.fieldId.endsWith(':education'))!
      const educationAddOutcome = await site.execute(document, educationAdd, signal)
      const languageAdd = firstPlan.actions.find(action => action.type === 'add_record' && action.fieldId.endsWith(':languages'))!
      const languageAddOutcome = await site.execute(document, languageAdd, signal)
      const second = site.capture(document)
      const secondPlan = site.plan(second, facts)
      const pick = (key: string) => secondPlan.actions.find(action => {
        const field = second.fields.find(item => item.fieldId === action.fieldId)
        return field?.name === key && field.recordIndex === 1
      })
      const school = pick('school')
      const language = pick('language')
      const schoolOutcome = school ? await site.execute(document, school, signal) : null
      const languageOutcome = language ? await site.execute(document, language, signal) : null
      const secondAgain = site.capture(document)
      const secondAgainPlan = site.plan(secondAgain, facts)
      return {
        addIds: addIds.sort(),
        educationAddOutcome,
        languageAddOutcome,
        educationCount: second.repeatableGroups.find(group => group.canonicalGroup === 'education')?.recordCount,
        languageCount: second.repeatableGroups.find(group => group.canonicalGroup === 'languages')?.recordCount,
        secondPlanned: secondPlan.actions.length,
        schoolValue: school?.value,
        languageValue: language?.value,
        schoolOutcome,
        languageOutcome,
        remainingAdds: secondAgainPlan.actions.filter(action => action.type === 'add_record').map(action => action.fieldId),
      }
    }, facts)
    assert.deepEqual(output.addIds, ['alibaba:educationInfo:add:education', 'alibaba:educationInfo:add:languages'])
    assert.deepEqual(output.educationAddOutcome, { status: 'filled', verified: true, reason: 'verified' })
    assert.deepEqual(output.languageAddOutcome, { status: 'filled', verified: true, reason: 'verified' })
    assert.equal(output.educationCount, 2)
    assert.equal(output.languageCount, 2)
    assert.ok(output.secondPlanned > 0)
    assert.equal(output.schoolValue, '复旦大学')
    assert.equal(output.languageValue, '日语')
    assert.deepEqual(output.schoolOutcome, { status: 'filled', verified: true, reason: 'verified' })
    assert.deepEqual(output.languageOutcome, { status: 'filled', verified: true, reason: 'verified' })
    assert.deepEqual(output.remainingAdds, [])
  } finally {
    await browser.close()
  }
})
