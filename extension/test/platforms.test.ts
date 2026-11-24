/** Test platform identity and dictionary selection without real company pages or user data. */
import test from 'node:test'
import assert from 'node:assert/strict'
import { detectPlatform } from '../src/platforms'
import { dictionaryCandidate } from '../src/popups'
import { regionOption } from '../src/executor'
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
