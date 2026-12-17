/** Read-only DOM audit for Feishu ATSX/UD Formily pages; never prints or exports field values. */
import { chromium } from 'playwright'
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'

const args = process.argv.slice(2)
const option = (name, fallback) => {
  const index = args.indexOf(name)
  return index >= 0 && args[index + 1] ? args[index + 1] : fallback
}
const port = Number(option('--port', '9416'))
const urlFilter = option('--url', '/campushirecn/resume/')
const reportPath = path.resolve(option('--report', '.local/auto-verify-reports/ats-feishu-03-dom-audit.json'))

let browser
try {
  browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`, { timeout: 5000 })
} catch {
  console.error(`无法连接常驻浏览器端口 ${port}。请先启动 --serve 浏览器。`)
  process.exit(1)
}
const pages = browser.contexts().flatMap(context => context.pages())
let page
for (const candidate of pages.filter(item => item.url().includes(urlFilter))) {
  const fields = await candidate.locator('.ud-formily-item,.atsx-form-item').count().catch(() => 0)
  if (!page || fields > 0) page = candidate
  if (fields > 0) break
}
if (!page) {
  console.error(`没有找到匹配 ${urlFilter} 的飞书页面。`)
  process.exit(1)
}

const audit = await page.evaluate(() => {
  const clean = value => String(value ?? '').replace(/\s+/g, ' ').trim()
  const visible = element => {
    if (!element?.isConnected) return false
    const style = getComputedStyle(element)
    if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') return false
    const rect = element.getBoundingClientRect()
    return rect.width > 0 && rect.height > 0
  }
  const hasClassPattern = (element, pattern) => Array.from(element?.classList || []).some(name => pattern.test(name))
  const arrayCardOf = element => {
    for (let node = element.parentElement; node; node = node.parentElement) {
      if (hasClassPattern(node, /^apply-form-array-card__[a-z0-9]+$/)) return node
    }
    return null
  }
  const formilyModules = [...document.querySelectorAll('div')].filter(node =>
    hasClassPattern(node, /^applyFormModuleWrapper(?:__[a-z0-9]+)?$/) &&
    node.querySelector(':scope > .applyFormModuleWrapper-left') &&
    node.querySelector(':scope > .applyFormModuleWrapper-right'))
  const moduleOf = element => {
    for (let node = element; node; node = node.parentElement) if (hasClassPattern(node, /^applyFormModuleWrapper(?:__[a-z0-9]+)?$/)) return node
    return null
  }
  const moduleTitle = module => clean(module?.querySelector(':scope > .applyFormModuleWrapper-left .applyFormModuleWrapper-title')?.textContent)
  const formilyLabel = item => {
    const node = item.querySelector(':scope > .ud-formily-item-label .ud-formily-item-label-content label,:scope > .ud-formily-item-label .ud-formily-item-label-content')
    if (!node) return ''
    const clone = node.cloneNode(true)
    clone.querySelectorAll('.ud-formily-item-asterisk,[class*="tooltip"],[class*="desc"]').forEach(child => child.remove())
    return clean(clone.textContent).replace(/^[*＊]\s*/, '').replace(/[：:]\s*$/, '')
  }
  const atsxLabel = item => clean(item.querySelector(':scope > .atsx-form-item-label .customResumeForm-fieldName,:scope > .atsx-form-item-label label,:scope > .atsx-form-item-label')?.textContent)
  const formilyKind = item => {
    if (item.querySelector('input[type="file"]')) return 'file'
    if (item.querySelector('.throne-biz-date-range-picker-wrapper')) return 'month_range'
    if (item.querySelector('.ud__picker')) return 'year'
    if (item.querySelector('.ud__radio-group')) return 'radio'
    if (item.querySelector('.ud__checkbox-wrapper,.ud__checkbox')) return 'checkbox'
    if (item.querySelector('.ud__select')) return 'select'
    if (item.querySelector('textarea')) return 'textarea'
    if (item.querySelector('.ud__input input.ud__native-input')) return 'text'
    return 'readonly'
  }
  const formilyFilled = (item, kind) => {
    if (kind === 'file') {
      const input = item.querySelector('input[type="file"]')
      return !!input?.files?.length || [...item.querySelectorAll('[class*="upload-list-item"],[class*="uploadFile-item"],[class*="file-item"]')].some(visible)
    }
    if (kind === 'month_range') {
      const inputs = [...item.querySelectorAll('.throne-biz-date-range-picker-input input.ud__native-input')]
      return inputs.length === 2 && inputs.every(input => clean(input.value) !== '')
    }
    if (kind === 'year') return clean(item.querySelector('input.ud__picker-input')?.value) !== ''
    if (kind === 'select') {
      const school = item.querySelector('.ud__select .ud__input input.ud__native-input')
      if (school) return clean(school.value) !== ''
      return item.querySelector('.ud__select__selector-not-empty') !== null || clean(item.querySelector('.ud__select__selector__selectItem')?.textContent) !== ''
    }
    if (kind === 'radio') return item.querySelector('.ud__radio__wrapper--checked') !== null
    if (kind === 'checkbox') return !!item.querySelector('input[type="checkbox"]')?.checked
    if (kind === 'textarea') return clean(item.querySelector('textarea')?.value) !== ''
    if (kind === 'text') return clean(item.querySelector('input.ud__native-input')?.value) !== ''
    return clean(item.querySelector('.city-only-read__b989d9,.wrapper__5ac24b')?.textContent) !== ''
  }
  const formilyErrors = item => {
    const texts = [...item.querySelectorAll('.ud-formily-item-error-help,[class*="formily-item-error-help"]')]
      .filter(visible)
      .map(node => clean(node.textContent))
      .filter(Boolean)
    if (texts.length) return [...new Set(texts)].join('；')
    return item.classList.contains('ud-formily-item-error') ? '表单校验未通过' : null
  }
  const fields = []
  if (formilyModules.length && document.querySelector('.ud-formily-item')) {
    for (const item of [...document.querySelectorAll('.ud-formily-item')].filter(visible)) {
      const label = formilyLabel(item)
      if (!label) continue
      const module = moduleOf(item)
      const kind = formilyKind(item)
      const card = arrayCardOf(item)
      const cards = module && card ? [...module.querySelectorAll('[class*="apply-form-array-card"]')].filter(node => hasClassPattern(node, /^apply-form-array-card__[a-z0-9]+$/)) : []
      const controls = [...item.querySelectorAll('input,textarea,button,[role="combobox"]')].filter(node => node.getAttribute('type') !== 'hidden')
      const disabled = controls.length > 0 && controls.every(node => node.hasAttribute('disabled') || node.getAttribute('aria-disabled') === 'true' || node.matches('.ud__select--disabled,.ud__input--disabled,.ud__picker--disabled'))
      fields.push({
        section: moduleTitle(module),
        recordIndex: card ? cards.indexOf(card) : 0,
        fieldId: item.getAttribute('data-form-field-id') || item.id.replace(/^formily-item-/, ''),
        label,
        kind,
        required: item.querySelector(':scope > .ud-formily-item-label .ud-formily-item-asterisk') !== null,
        filled: formilyFilled(item, kind),
        disabled,
        error: formilyErrors(item),
      })
    }
    return {
      url: location.href,
      title: document.title,
      variant: 'ud-formily',
      moduleCount: formilyModules.length,
      fields,
    }
  }
  const atsxRoot = document.querySelector('form.atsx-form') || document
  for (const item of [...atsxRoot.querySelectorAll('.atsx-form-item')].filter(visible)) {
    const label = atsxLabel(item)
    if (!label) continue
    const group = item.closest('.createFormSection-container')?.querySelector('.createFormSection-title .createFormSection-text')
    const controls = [...item.querySelectorAll('input,textarea')].filter(node => !['hidden', 'file', 'radio', 'checkbox'].includes(node.getAttribute('type') || ''))
    const checked = item.querySelector('.atsx-radio-wrapper-checked,.atsx-checkbox-wrapper-checked')
    const selected = item.querySelector('.atsx-select-selection-selected-value')
    const periodText = clean(item.querySelector('.atsx-date-picker-period-month')?.textContent)
    const error = clean(item.querySelector('.atsx-form-explain')?.textContent) || (item.querySelector('.has-error') ? '表单校验未通过' : null)
    fields.push({
      section: clean(group?.textContent),
      recordIndex: 0,
      fieldId: item.getAttribute('data-cy') || '',
      label,
      kind: item.querySelector('input[type="file"]') ? 'file' : item.querySelector('.atsx-date-picker-period-month,.atsx-date-picker') ? 'date' : item.querySelector('.atsx-select') ? 'select' : item.querySelector('textarea') ? 'textarea' : 'text',
      required: item.querySelector('.atsx-form-item-required') !== null,
      filled: !!checked || !!selected || periodText !== '' && !/YYYY/.test(periodText) || controls.some(node => clean(node.value) !== ''),
      disabled: controls.length > 0 && controls.every(node => node.disabled || node.readOnly),
      error: error || null,
    })
  }
  return { url: location.href, title: document.title, variant: atsxRoot.querySelector('.atsx-form-item') ? 'atsx' : 'unknown', moduleCount: atsxRoot.querySelectorAll('.createFormSection-container').length, fields }
})

const requiredUnfilled = audit.fields.filter(field => field.required && !field.filled && !field.disabled)
const pageErrors = audit.fields.filter(field => field.error)
const report = {
  target: audit.url,
  title: audit.title,
  variant: audit.variant,
  moduleCount: audit.moduleCount,
  summary: {
    total: audit.fields.length,
    required: audit.fields.filter(field => field.required).length,
    filled: audit.fields.filter(field => field.filled).length,
    requiredFilled: audit.fields.filter(field => field.required && field.filled).length,
    unfilledRequired: requiredUnfilled.length,
    withPageError: pageErrors.length,
  },
  unfilledRequired: requiredUnfilled.map(({ section, recordIndex, label, kind }) => ({ section, recordIndex, label, kind })),
  pageErrors: pageErrors.map(({ section, recordIndex, label, error }) => ({ section, recordIndex, label, error })),
  fields: audit.fields,
}
await mkdir(path.dirname(reportPath), { recursive: true })
await writeFile(reportPath, JSON.stringify(report, null, 2))
console.log(`飞书 DOM 审计：${report.variant}｜字段 ${report.summary.total}｜必填 ${report.summary.required}｜必填未填 ${report.summary.unfilledRequired}｜页面报错 ${report.summary.withPageError}`)
for (const field of report.unfilledRequired) console.log(`  - 必填未填：${field.section} ${field.label}${field.recordIndex ? ` #${field.recordIndex + 1}` : ''}`)
for (const field of report.pageErrors) console.log(`  - 页面报错：${field.section} ${field.label}：${field.error}`)
console.log(`报告：${reportPath}`)
process.exit(0)
