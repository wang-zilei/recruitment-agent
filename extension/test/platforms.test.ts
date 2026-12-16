/** Test platform identity and dictionary selection without real company pages or user data. */
import test from 'node:test'
import assert from 'node:assert/strict'
import { educationSchema, pageSnapshotSchema } from '@recruitment/contracts'
import { emptyProfile } from '@recruitment/profile'
import { detectPlatform } from '../src/platforms'
import { dictionaryCandidate } from '../src/popups'
import { localOption, regionOption } from '../src/executor'
import { planOffline } from '../src/planner'
import { effectiveMappingTier } from '../src/runtime'
import type { ScanRoot } from '../src/dom'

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
  assert.equal(localOption(options, '前60%')?.label, '其他')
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

test('planned non-exact mapping tiers survive a later exact page-value readback', () => {
  assert.equal(effectiveMappingTier('normalized', 'exact'), 'normalized')
  assert.equal(effectiveMappingTier('exact', 'normalized'), 'normalized')
  assert.equal(effectiveMappingTier('fallback_other', 'exact'), 'fallback_other')
  assert.equal(effectiveMappingTier('model', 'exact'), 'model')
})
