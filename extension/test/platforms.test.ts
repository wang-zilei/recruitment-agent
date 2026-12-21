/** Test platform identity and dictionary selection without real company pages or user data. */
import test from 'node:test'
import assert from 'node:assert/strict'
import { educationSchema, pageSnapshotSchema } from '@recruitment/contracts'
import { emptyProfile, emptyRecord } from '@recruitment/profile'
import { detectPlatform } from '../src/platforms'
import { dictionaryCandidate } from '../src/popups'
import { localOption, regionOption } from '../src/executor'
import { planOffline } from '../src/planner'
import { effectiveMappingTier } from '../src/runtime'
import type { ScanRoot } from '../src/dom'
import { readFile } from 'node:fs/promises'
import { build } from 'esbuild'
import { chromium } from 'playwright'
import { testProfile } from '../../tests/support/profile'
import type { RecruitmentRuntime } from '../src/runtime'

/** 用同一运行时入口核对北森/大易预填字段，不请求任何外站。 */
test('北森和大易按确认简历覆盖预填字段；大易取消自动保存提示时不动原值', async t => {
  const bundle = await build({ entryPoints: [new URL('../src/runtime.ts', import.meta.url).pathname], bundle: true, write: false, format: 'iife', globalName: 'fixture' })
  const browser = await chromium.launch()
  t.after(() => browser.close())
  for (const file of ['beisen/state-machine', 'dayee/application']) {
    const html = await readFile(new URL(`../../fixtures/${file}.html`, import.meta.url), 'utf8')
    const page = await browser.newPage({ serviceWorkers: 'block' })
    await page.route('**/*', route => route.request().isNavigationRequest() ? route.fulfill({ contentType: 'text/html; charset=utf-8', body: html }) : route.abort())
    await page.goto('https://fixture.invalid/apply')
    await page.addScriptTag({ content: `${bundle.outputFiles[0].text}\nglobalThis.__name = fn => fn;` })
    const dayee = file.startsWith('dayee')
    const profile = testProfile()
    profile.basic.nationality = '中国'
    // 样本仅提供 2025–2027，且只有实习区的增栏按钮绑定了事件。
    if (dayee) profile.education = [{ ...profile.education[0], end: '2026-06-01', start: '2022-09-01' }]
    const result = await page.evaluate(async ({ profile, dayee }) => {
      const { fixture } = window as unknown as { fixture: { RecruitmentRuntime: typeof RecruitmentRuntime } }
      const unexpected = async (): Promise<never> => { throw new Error('unexpected_offline_call') }
      const runtime = new fixture.RecruitmentRuntime(document.body, {
        loadWorkspace: async () => ({ resumes: [{ id: 'test', name: 'TEST', profile, revision: 1, updatedAt: '' }], activeResumeId: 'test', installId: 'test', connected: false, offline: true }),
        saveLog: async () => {},
        createSession: unexpected, selectResume: unexpected, analyze: unexpected, plan: unexpected,
        clientPlan: unexpected, popup: unexpected, event: unexpected,
      })
      const selectors = dayee ? ['#fixture-basic input.ant-input', '#fixture-basic input.ant-calendar-picker-input'] : ['#fixture_education_form input', '#fixture_projects_form input']
      const inputs = selectors.map(selector => document.querySelector<HTMLInputElement>(selector)!)
      inputs[0].value = 'OLD_NAME'
      inputs[1].value = dayee ? '1999-01-01' : 'OLD_PROJECT'
      if (dayee) document.querySelector<HTMLElement>('#fixture-basic .ant-radio-wrapper')!.click()
      await runtime.init()
      const read = () => inputs.map(input => input.value)
      let cancelled
      if (dayee) {
        window.confirm = () => false
        cancelled = [(await runtime.startFill()).status, ...read()]
        window.confirm = message => String(message).includes('Hotjob')
      }
      const state = await runtime.startFill()
      await runtime.destroy()
      return { cancelled, values: read(), gender: document.querySelector('.ant-radio-wrapper-checked')?.textContent?.trim(),
        platform: state.detection?.reason, status: state.status, failed: state.results.filter(item => item.status === 'failed'),
        verified: state.results.filter(item => item.status === 'filled' && item.verified).map(item => item.label),
        audit: (window as any).DayeeFixtureAudit }
    }, { profile, dayee })
    assert.equal(result.platform, dayee ? 'platform_dayee' : 'platform_beisen')
    assert.equal(result.status, 'closed')
    assert.deepEqual(result.failed, [])
    for (const label of dayee ? ['姓名', '出生日期', '性别'] : ['学校名称', '项目名称']) assert.ok(result.verified.includes(label), label)
    if (dayee) {
      assert.deepEqual(result.cancelled, ['blocked', 'OLD_NAME', '1999-01-01'])
      assert.deepEqual(result.values, [profile.basic.fullName, profile.basic.birthDate])
      assert.equal(result.gender, profile.basic.gender)
      assert.equal(result.audit.saves + result.audit.autoSaves + result.audit.submits + result.audit.uploads, 0)
    } else assert.deepEqual(result.values, [profile.education[0].school, profile.projects[0].name])
    await page.close()
  }
})

test('platform fingerprints require structural signals, never just a tenant hostname', () => {
  const root = (selectors: string[]) => {
    const document: Record<string, unknown> = { nodeType: 9 }
    const element = () => ({
      nodeType: 1,
      ownerDocument: document,
      matches: (selector: string) => selectors.includes(selector),
      querySelector: (selector: string) => selectors.includes(selector) ? element() : null,
      querySelectorAll: (selector: string) => selectors.includes(selector) ? [element()] : [],
    })
    Object.assign(document, element(), { nodeType: 9 })
    document.ownerDocument = document
    return document as unknown as ScanRoot
  }
  assert.equal(detectPlatform(root(['.phoenix-select'])), 'generic')
  assert.equal(detectPlatform(root(['.form-root', '.phoenix-select,.phoenix-input,.phoenix-textarea,.phoenix-radio-group', '.form-item--phoenix .form-item__text', '.ux-standard-form > .form'])), 'beisen')
  assert.equal(detectPlatform(root(['.form-cell', '.tit-wrap .tit'])), 'generic')
  assert.equal(detectPlatform(root(['script[src*="/pb/js/resumeOperation.js"],link[href*="resumeOperation.css"]', '.resume-operation-wrap,.resume-content-wrap', 'form.ant-form', ':scope > .form-cell .tit-wrap .tit', '.ant-form-item .ant-form-item-control-wrapper'])), 'dayee')
  assert.equal(detectPlatform(root(['[data-nav-id^="block-"]', '[class*="apply-fields-"]', '[class*="ctrl-"]', '[class*="sd-Dropdown-"]'])), 'moka')
})

test('dictionary candidates use exact names and level hints, rejecting duplicates and wrong levels', () => {
  const options = [{ label: '软件工程(普通本科)' }, { label: '软件工程(研究生)' }]
  assert.equal(dictionaryCandidate(options, '软件工程', '本科'), options[0])
  assert.equal(dictionaryCandidate(options, '软件工程', '硕士'), options[1])
  assert.equal(dictionaryCandidate(options, '软件工程'), undefined)
  assert.equal(dictionaryCandidate([...options, options[0]], '软件工程', '本科'), undefined)
  assert.equal(dictionaryCandidate([{ label: '金融工程' }], '软件工程'), undefined)
})

test('region candidates accept omitted administrative suffixes without collapsing distinct options', () => {
  const provinces = [
    { id: 'fj', label: '福建', value: '福建' },
    { id: 'gd', label: '广东', value: '广东' },
  ]
  assert.equal(regionOption(provinces, '福建省'), provinces[0])
  assert.equal(regionOption([...provinces, { id: 'fj-hot', label: '福建', value: '福建' }], '福建省')?.value, '福建')
  assert.equal(regionOption([{ id: 'a', label: '福建', value: 'a' }, { id: 'b', label: '福建', value: 'b' }], '福建省'), undefined)
  assert.equal(regionOption([{ id: 'a', label: '宁德市', value: 'a' }, { id: 'b', label: '宁德地区', value: 'b' }], '宁德'), undefined)
  assert.equal(regionOption([{ id: 'c', label: '蕉城区', value: 'c' }], '蕉城区')?.id, 'c')
})

test('shared executor and offline planner keep conservative ranking tiers for ATS pages', () => {
  const options = [
    { id: '1', label: 'TOP10%', value: 'TOP10%' },
    { id: '2', label: 'TOP20%', value: 'TOP20%' },
    { id: '3', label: '其他', value: '其他' },
  ]
  assert.equal(localOption(options, '前15%')?.label, 'TOP20%')
  assert.equal(localOption(options, '前60%', 'select')?.label, '其他')
  assert.equal(localOption(options, '前60%', 'radio'), undefined)
  assert.equal(localOption(options, '前10名'), undefined)

  const profile = emptyProfile()
  profile.education = [educationSchema.parse({ id: 'E1', classRanking: '前15%', schoolLocation: {} })]
  const snapshot = pageSnapshotSchema.parse({
    snapshotVersion: 1, capturedAt: '2026-12-17', page: { platform: 'feishu', url: 'https://example.invalid/apply', hostname: 'example.invalid', title: '' },
    sections: [{ sectionId: 'feishu:education', label: '教育经历', canonicalGroup: 'education' }],
    repeatableGroups: [],
    fields: [{
      fieldId: 'feishu:education:0:rank', sectionId: 'feishu:education', recordIndex: 0, label: '班级排名', controlType: 'search_select',
      placeholder: '', name: '', ariaLabel: '', required: false, currentValue: '', occupied: false, options, editable: true, framePath: [], sensitive: false,
      evidence: { labelSource: 'adapter', labelCandidates: [{ source: 'adapter', text: '班级排名' }], controlSignals: [], confidence: 1 },
    }],
  })
  const action = planOffline(snapshot, profile).actions.find(item => item.fieldId === 'feishu:education:0:rank')
  assert.equal(action?.value, '前15%')
  assert.equal(action?.mappingTier, 'normalized')
})

test('offline planner keeps fuzzy match evidence and restricts 其他 fallback to dropdown controls', () => {
  const profile = emptyProfile()
  profile.work = [{ ...emptyRecord('work'), id: 'W1', industry: '软件工程学' }] as typeof profile.work
  profile.education = [educationSchema.parse({ id: 'E1', majorRanking: '前60%', schoolLocation: {} })]
  const snapshot = pageSnapshotSchema.parse({
    snapshotVersion: 1, capturedAt: '2026-12-17', page: { platform: 'moka', url: 'https://example.invalid/apply', hostname: 'example.invalid', title: '' },
    sections: [
      { sectionId: 'work', label: '工作经历', canonicalGroup: 'work' },
      { sectionId: 'education', label: '教育经历', canonicalGroup: 'education' },
    ],
    repeatableGroups: [],
    fields: [
      {
        fieldId: 'moka:work:0:industry', sectionId: 'work', recordIndex: 0, label: '行业', controlType: 'select',
        placeholder: '', name: '', ariaLabel: '', required: false, currentValue: '', occupied: false,
        options: [{ id: 'swe', label: '软件工程', value: 'swe' }, { id: 'net', label: '网络工程', value: 'net' }],
        editable: true, framePath: [], sensitive: false,
        evidence: { labelSource: 'adapter', labelCandidates: [{ source: 'adapter', text: '行业' }], controlSignals: [], confidence: 1 },
      },
      {
        fieldId: 'moka:education:0:rank', sectionId: 'education', recordIndex: 0, label: '专业成绩排名', controlType: 'radio',
        placeholder: '', name: '', ariaLabel: '', required: false, currentValue: '', occupied: false,
        options: [{ id: 'top10', label: 'TOP10%', value: 'TOP10%' }, { id: 'other', label: '其他', value: '其他' }],
        editable: true, framePath: [], sensitive: false,
        evidence: { labelSource: 'adapter', labelCandidates: [{ source: 'adapter', text: '专业成绩排名' }], controlSignals: [], confidence: 1 },
      },
    ],
  })
  const result = planOffline(snapshot, profile)
  const industry = result.actions.find(item => item.fieldId === 'moka:work:0:industry')
  assert.equal(industry?.mappingTier, 'fuzzy')
  assert.equal(industry?.matchScore, 0.9)
  assert.equal(industry?.matchMargin, 0.9)
  assert.equal(result.actions.some(item => item.fieldId === 'moka:education:0:rank'), false)
  assert.equal(result.manualFields.find(item => item.fieldId === 'moka:education:0:rank')?.reason, 'option_not_found')
})

test('planned non-exact mapping tiers survive a later exact page-value readback', () => {
  assert.equal(effectiveMappingTier('normalized', 'exact'), 'normalized')
  assert.equal(effectiveMappingTier('exact', 'normalized'), 'normalized')
  assert.equal(effectiveMappingTier('fallback_other', 'exact'), 'fallback_other')
  assert.equal(effectiveMappingTier('model', 'exact'), 'model')
})
