/** 飞书 ATSX/UD Formily 表单的只读 DOM 审计：只输出标签、必填、是否已填和页面报错，不导出真实值。 */
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright'

export function auditFeishuDom() {
  const clean = value => String(value || '').replace(/\s+/g, ' ').trim()
  const visible = element => {
    if (!element || !element.isConnected) return false
    const style = getComputedStyle(element)
    const rect = element.getBoundingClientRect()
    return style.display !== 'none' && style.visibility !== 'hidden' && style.opacity !== '0' && rect.width > 0 && rect.height > 0
  }
  const labelText = element => {
    if (!element) return ''
    const clone = element.cloneNode(true)
    clone.querySelectorAll('.ud-formily-item-asterisk, .ud-formily-item-tooltip, [role="img"], [class*="desc"]').forEach(node => node.remove())
    return clean(clone.textContent).replace(/[*＊：:]\s*$/, '').trim()
  }
  const present = value => clean(value) ? 'present' : ''
  const hasClassPattern = (element, pattern) => Array.from(element?.classList || []).some(name => pattern.test(name))
  const arrayCardOf = element => {
    for (let node = element?.parentElement; node; node = node.parentElement) {
      if (hasClassPattern(node, /^apply-form-array-card__[a-z0-9]+$/)) return node
    }
    return null
  }
  const errorOf = item => {
    const node = [...item.querySelectorAll('.ud-formily-item-error-help, .ud-formily-item-help')].find(visible)
    if (node) return clean(node.textContent) || '表单校验未通过'
    if (item.classList.contains('ud-formily-item-error') || item.querySelector('.ud__input--error, .ud__picker--error, .ud__select--error')) return '表单校验未通过'
    return null
  }

  const formilyRoot = document.querySelector('.resumeEditForm-wrapper') || document
  const formilyItems = [...formilyRoot.querySelectorAll('.ud-formily-item[data-form-field-id]')].filter(visible)
  if (formilyItems.length) {
    const modules = [...formilyRoot.querySelectorAll('div')].filter(module =>
      hasClassPattern(module, /^applyFormModuleWrapper(?:__[a-z0-9]+)?$/) && !!module.querySelector(':scope > .applyFormModuleWrapper-left') && !!module.querySelector(':scope > .applyFormModuleWrapper-right'))
    const rows = []
    for (const module of modules) {
      const section = clean(module.querySelector(':scope > .applyFormModuleWrapper-left .applyFormModuleWrapper-title, .applyFormModuleWrapper-title')?.textContent)
      const cards = [...module.querySelectorAll('[class*="apply-form-array-card"]')].filter(node => hasClassPattern(node, /^apply-form-array-card__[a-z0-9]+$/))
      const items = [...module.querySelectorAll('.ud-formily-item[data-form-field-id]')].filter(visible)
      for (const item of items) {
        const label = labelText(item.querySelector(':scope > .ud-formily-item-label .ud-formily-item-label-content, :scope > .ud-formily-item-label'))
        if (!label) continue
        const required = !!item.querySelector(':scope > .ud-formily-item-label .ud-formily-item-asterisk')
        const card = arrayCardOf(item)
        const recordIndex = card ? cards.indexOf(card) : 0
        let kind = 'readonly'
        let value = ''
        let control = 'readonly'
        let disabled = true
        const periodInputs = [...item.querySelectorAll('.throne-biz-date-range-picker-input input')]
        const atsxSelect = item.querySelector('.atsx-select')
        const udSelect = item.querySelector('.ud__select')
        const pickerInput = item.querySelector('input.ud__picker-input')
        const radioGroup = item.querySelector('.ud__radio-group')
        const fileInput = item.querySelector('input[type="file"]')
        const textarea = item.querySelector('textarea')
        const textInput = [...item.querySelectorAll('input')].find(input => input.type !== 'file' && input.type !== 'radio' && input.type !== 'checkbox' && input.type !== 'hidden' && input.type !== 'search')
        if (periodInputs.length >= 2) {
          kind = 'date_range'
          value = periodInputs.slice(0, 2).every(input => clean(input.value)) ? 'present' : ''
          control = 'date_range'
          disabled = periodInputs.slice(0, 2).every(input => input.disabled || input.readOnly)
        } else if (atsxSelect) {
          kind = 'select'
          const selected = [...atsxSelect.querySelectorAll('.atsx-select-selection__choice__content, .atsx-select-selection-selected-value, .atsx-select-selection-item')].map(node => clean(node.textContent)).filter(Boolean)
          const placeholder = atsxSelect.querySelector('.atsx-select-selection__placeholder')
          const placeholderVisible = !!placeholder && getComputedStyle(placeholder).display !== 'none'
          value = selected.length ? 'present' : (!placeholderVisible && clean(atsxSelect.querySelector('.atsx-select-selection')?.textContent) ? 'present' : '')
          control = 'atsx-select'
          disabled = atsxSelect.classList.contains('atsx-select-disabled') || atsxSelect.querySelector('[aria-disabled="true"]') !== null
        } else if (udSelect) {
          kind = 'select'
          const selected = [...udSelect.querySelectorAll('.ud__select__selector__tag .ud__tag__content, .ud__select__selector__selectItem')]
            .map(node => clean(node.textContent)).filter(Boolean).join(' ')
          const editable = udSelect.querySelector('input.ud__native-input:not([readonly]):not([type="file"]):not([type="search"])')
          const typed = editable ? clean(editable.value) : ''
          value = present(selected || typed)
          control = 'ud-select'
          disabled = udSelect.classList.contains('ud__select--disabled') || udSelect.querySelector('.ud__select__selector-disabled') !== null || (!!editable && (editable.disabled || editable.readOnly))
        } else if (pickerInput) {
          kind = clean(pickerInput.getAttribute('placeholder')) === 'YYYY' ? 'year' : 'month'
          value = present(pickerInput.value)
          control = 'ud-picker'
          disabled = pickerInput.disabled || pickerInput.readOnly || !!pickerInput.closest('.ud__picker--disabled')
        } else if (radioGroup) {
          kind = 'radio'
          const checked = radioGroup.querySelector('.ud__radio__wrapper--checked .ud__radio__label-content, .ud__radio__wrapper--checked')
          value = present(checked?.textContent)
          control = 'radio'
          const wrappers = [...radioGroup.querySelectorAll('.ud__radio__wrapper')]
          disabled = wrappers.length === 0 || wrappers.every(wrapper => wrapper.classList.contains('ud__radio__wrapper-disabled') || wrapper.querySelector('input')?.disabled)
        } else if (fileInput) {
          kind = 'file'
          value = (fileInput.files?.length || 0) > 0 ? 'present' : ''
          control = 'file'
          disabled = fileInput.disabled
        } else if (textarea) {
          kind = 'textarea'
          value = present(textarea.value)
          control = 'textarea'
          disabled = textarea.disabled || textarea.readOnly
        } else if (textInput) {
          kind = 'text'
          value = present(textInput.value)
          control = 'text'
          disabled = textInput.disabled || textInput.readOnly
        } else {
          kind = 'readonly'
          const shown = clean(item.querySelector('.ud-formily-item-control-content-component')?.textContent)
          value = present(shown)
          control = 'readonly'
          disabled = true
        }
        rows.push({ label, required, value, error: errorOf(item), disabled, control, kind, section: section || undefined, recordIndex })
      }
    }
    if (rows.length) return { mode: 'feishu-formily', rows }
  }

  const legacyForm = document.querySelector('form.atsx-form')
  if (legacyForm && legacyForm.querySelector('.createFormSection-container')) {
    const rows = []
    const attachmentRequired = (() => {
      try {
        const encoded = document.getElementById('js-websiteInfo')?.textContent
        if (!encoded) return undefined
        const info = JSON.parse(encoded)
        const group = info?.website_info?.resume_form_schema?.object_list?.find(item => item?.attributes?.field_type?.name === 'attachment_resume_list')
        return typeof group?.attributes?.required === 'boolean' ? group.attributes.required : undefined
      } catch { return undefined }
    })()
    for (const section of [...legacyForm.querySelectorAll(':scope > .createFormSection-container > .uploadResume-section')]) {
      if (section.querySelector('.atsx-form-item')) continue
      const title = clean(section.querySelector('.createFormSection-title .createFormSection-text')?.textContent) || '附件简历'
      const hint = clean(section.textContent)
      const fileInput = section.querySelector('input[type="file"]')
      const uploaded = [...section.querySelectorAll('.resumeUploaded-main,.resumeUploaded-content,[class*="uploaded"]')].some(element => visible(element) && clean(element.textContent).length > 0)
      rows.push({
        label: title,
        section: title,
        recordIndex: 0,
        kind: 'upload',
        required: attachmentRequired ?? (/必填|required/i.test(hint) || !!section.querySelector('.atsx-form-item-required')),
        value: uploaded || (fileInput?.files?.length || 0) > 0 ? 'present' : '',
        error: null,
        disabled: !fileInput && !uploaded,
        control: 'input:file',
      })
    }
    for (const container of [...legacyForm.querySelectorAll('.createFormSection-container')]) {
      const section = clean(container.querySelector('.createFormSection-title .createFormSection-text')?.textContent)
      const records = [...container.querySelectorAll('.createFormSection-formList > .resumeEditForm-item')]
      const scopes = records.length ? records : [container]
      for (const [recordIndex, scope] of scopes.entries()) {
        for (const item of [...scope.querySelectorAll('.atsx-form-item')].filter(visible)) {
          const label = labelText(item.querySelector(':scope > .atsx-form-item-label .customResumeForm-fieldName, :scope > .atsx-form-item-label label, :scope > .atsx-form-item-label'))
          if (!label) continue
          const required = !!item.querySelector(':scope > .atsx-form-item-label .atsx-form-item-required')
          let kind = 'readonly'
          let value = ''
          let control = 'readonly'
          let disabled = true
          const period = item.querySelector('.atsx-date-picker-period-month')
          const datePicker = item.querySelector('.atsx-date-picker')
          const radioGroup = item.querySelector('.atsx-radio-group')
          const fileInput = item.querySelector('input[type="file"]')
          const textarea = item.querySelector('textarea')
          const select = item.querySelector('.atsx-select')
          const textInput = [...item.querySelectorAll('input')].find(input => input.type !== 'file' && input.type !== 'radio' && input.type !== 'checkbox' && input.type !== 'hidden' && input.type !== 'search')
          if (period) {
            kind = 'date_range'
            const branch = direction => {
              const node = period.querySelector(`[data-cy$="${direction}"]`)
              if (!node) return false
              const text = clean(node.textContent)
              return /至今|present|\d{4}/i.test(text) && !/YYYY|MM/.test(text)
            }
            value = branch('Begin') && branch('End') ? 'present' : ''
            control = 'date_range'
            disabled = !!period.querySelector('input:disabled')
          } else if (datePicker) {
            kind = 'date'
            const input = datePicker.querySelector('input')
            value = present(input?.value)
            control = input?.getAttribute('placeholder') === 'YYYY' ? 'ud-picker' : 'text'
            disabled = !input || input.disabled || input.readOnly
          } else if (select) {
            kind = 'select'
            const selected = clean(select.querySelector('.atsx-select-selection-selected-value')?.textContent)
            const rendered = clean(select.querySelector('[data-cy="contentRender"]')?.textContent)
            const search = select.querySelector('input.atsx-select-search__field')
            value = selected || rendered || (!select.classList.contains('atsx-select-open') && clean(search?.value)) ? 'present' : ''
            control = select.classList.contains('atsx-select-combobox') ? 'ud-select' : 'atsx-select'
            disabled = select.classList.contains('atsx-select-disabled') || !!select.querySelector('[aria-disabled="true"]')
          } else if (radioGroup) {
            kind = 'radio'
            value = present(radioGroup.querySelector('.atsx-radio-wrapper-checked')?.textContent)
            control = 'radio'
            disabled = !radioGroup.querySelector('.atsx-radio-wrapper:not(.atsx-radio-disabled)')
          } else if (fileInput) {
            kind = 'file'
            const uploaded = [...item.querySelectorAll('.resumeUploaded-main,.resumeUploaded-content,[class*="uploaded"]')].some(element => visible(element) && clean(element.textContent).length > 0)
            value = (fileInput.files?.length || 0) > 0 || uploaded ? 'present' : ''
            control = 'file'
            disabled = fileInput.disabled && !uploaded
          } else if (textarea) {
            kind = 'textarea'
            value = present(textarea.value)
            control = 'textarea'
            disabled = textarea.disabled || textarea.readOnly
          } else if (textInput) {
            kind = 'text'
            value = present(textInput.value)
            control = 'text'
            disabled = textInput.disabled || textInput.readOnly
          } else {
            kind = 'readonly'
            value = present(item.querySelector('.atsx-form-item-children')?.textContent)
            control = 'readonly'
            disabled = true
          }
          const errorNode = [...item.querySelectorAll('.atsx-form-explain,.atsx-form-item-explain,.ud-formily-item-error-help,[role="alert"]')].find(element => visible(element) && clean(element.textContent))
          const error = errorNode ? clean(errorNode.textContent) || '表单校验未通过' : (item.classList.contains('form-item-has-error') || item.classList.contains('atsx-form-item-has-error') || item.querySelector('.has-error,.atsx-form-item-has-error') ? '表单校验未通过' : null)
          rows.push({ label, required, value, error, disabled, control, kind, section: section || undefined, recordIndex })
        }
      }
    }
    return { mode: 'feishu-legacy', rows }
  }

  return { mode: null, rows: [] }
}

/** CLI helper: attach to a running --serve browser and audit the matching Feishu page read-only. */
async function runCli() {
  const args = process.argv.slice(2)
  const option = (name, fallback) => {
    const index = args.indexOf(name)
    return index >= 0 && args[index + 1] ? args[index + 1] : fallback
  }
  const port = Number(option('--port', '9416'))
  const urlFilter = option('--url', '/')
  const reportPath = path.resolve(option('--report', '.local/auto-verify-reports/feishu-dom-audit.json'))
  const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`, { timeout: 5000 })
  const pages = browser.contexts().flatMap(context => context.pages())
  let page
  for (const candidate of pages.filter(item => item.url().includes(urlFilter))) {
    const count = await candidate.locator('.ud-formily-item,.atsx-form-item').count().catch(() => 0)
    if (!page || count > 0) page = candidate
    if (count > 0) break
  }
  if (!page) throw new Error(`没有找到匹配 ${urlFilter} 的飞书页面`)
  const audit = await page.evaluate(auditFeishuDom)
  const requiredUnfilled = audit.rows.filter(row => row.required && !row.value && !row.disabled)
  const pageErrors = audit.rows.filter(row => row.error)
  const report = {
    target: page.url(),
    variant: audit.mode,
    summary: {
      total: audit.rows.length,
      required: audit.rows.filter(row => row.required).length,
      filled: audit.rows.filter(row => row.value === 'present').length,
      requiredFilled: audit.rows.filter(row => row.required && row.value === 'present').length,
      unfilledRequired: requiredUnfilled.length,
      withPageError: pageErrors.length,
    },
    unfilledRequired,
    pageErrors,
    fields: audit.rows,
  }
  await mkdir(path.dirname(reportPath), { recursive: true })
  await writeFile(reportPath, JSON.stringify(report, null, 2))
  console.log(`飞书 DOM 审计：${report.variant}｜字段 ${report.summary.total}｜必填 ${report.summary.required}｜必填未填 ${report.summary.unfilledRequired}｜页面报错 ${report.summary.withPageError}`)
  for (const field of requiredUnfilled) console.log(`  - 必填未填：${field.section || ''} ${field.label}${field.recordIndex ? ` #${field.recordIndex + 1}` : ''}`)
  for (const field of pageErrors) console.log(`  - 页面报错：${field.section || ''} ${field.label}：${field.error}`)
  console.log(`报告：${reportPath}`)
  process.exit(0)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await runCli().catch(error => { console.error(error instanceof Error ? error.message : String(error)); process.exit(1) })
}
