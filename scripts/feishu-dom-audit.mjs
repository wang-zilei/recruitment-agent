/** 飞书 ATSX 表单的只读 DOM 审计：只输出字段标签、必填、是否已填和页面报错，不导出真实值。 */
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
    clone.querySelectorAll('.ud-formily-item-asterisk, .ud-formily-item-tooltip, [role="img"]').forEach(node => node.remove())
    return clean(clone.textContent).replace(/[*＊：:]\s*$/, '').trim()
  }
  const present = value => clean(value) ? 'present' : ''
  const errorOf = item => {
    const node = [...item.querySelectorAll('.ud-formily-item-error-help, .ud-formily-item-help')].find(visible)
    if (node) return clean(node.textContent) || '表单校验未通过'
    if (item.classList.contains('ud-formily-item-error') || item.querySelector('.ud__input--error, .ud__picker--error, .ud__select--error')) return '表单校验未通过'
    return null
  }

  const formilyRoot = document.querySelector('.resumeEditForm-wrapper')
  const formilyItems = formilyRoot ? [...formilyRoot.querySelectorAll('.ud-formily-item[data-form-field-id]')].filter(visible) : []
  if (formilyItems.length) {
    const modules = [...formilyRoot.querySelectorAll('form > div')].filter(module => module.querySelector('.applyFormModuleWrapper-title'))
    const rows = []
    for (const module of modules) {
      const section = clean(module.querySelector('.applyFormModuleWrapper-title')?.textContent)
      const cards = [...module.querySelectorAll('[class*="apply-form-array-card__"]')]
      const items = [...module.querySelectorAll('.ud-formily-item[data-form-field-id]')].filter(visible)
      for (const item of items) {
        const label = labelText(item.querySelector(':scope > .ud-formily-item-label .ud-formily-item-label-content, :scope > .ud-formily-item-label'))
        if (!label) continue
        const required = !!item.querySelector(':scope > .ud-formily-item-label .ud-formily-item-asterisk')
        const card = item.closest('[class*="apply-form-array-card__"]')
        const recordIndex = card ? cards.indexOf(card) : 0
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
          value = periodInputs.slice(0, 2).every(input => clean(input.value)) ? 'present' : ''
          control = 'date_range'
          disabled = periodInputs.slice(0, 2).every(input => input.disabled || input.readOnly)
        } else if (atsxSelect) {
          const selected = [...atsxSelect.querySelectorAll('.atsx-select-selection__choice__content, .atsx-select-selection-selected-value, .atsx-select-selection-item')].map(node => clean(node.textContent)).filter(Boolean)
          const placeholder = atsxSelect.querySelector('.atsx-select-selection__placeholder')
          const placeholderVisible = !!placeholder && getComputedStyle(placeholder).display !== 'none'
          value = selected.length ? 'present' : (!placeholderVisible && clean(atsxSelect.querySelector('.atsx-select-selection')?.textContent) ? 'present' : '')
          control = 'atsx-select'
          disabled = atsxSelect.classList.contains('atsx-select-disabled') || atsxSelect.querySelector('[aria-disabled="true"]') !== null
        } else if (udSelect) {
          const selected = clean(udSelect.querySelector('.ud__select__selector__selectItem')?.textContent)
          const editable = udSelect.querySelector('input.ud__native-input:not([readonly]):not([type="file"]):not([type="search"])')
          const typed = editable ? clean(editable.value) : ''
          value = present(selected || typed)
          control = 'ud-select'
          disabled = udSelect.classList.contains('ud__select--disabled') || udSelect.querySelector('.ud__select__selector-disabled') !== null || (!!editable && (editable.disabled || editable.readOnly))
        } else if (pickerInput) {
          value = present(pickerInput.value)
          control = 'ud-picker'
          disabled = pickerInput.disabled || pickerInput.readOnly || !!pickerInput.closest('.ud__picker--disabled')
        } else if (radioGroup) {
          const checked = radioGroup.querySelector('.ud__radio__wrapper--checked .ud__radio__label-content, .ud__radio__wrapper--checked')
          value = present(checked?.textContent)
          control = 'radio'
          const wrappers = [...radioGroup.querySelectorAll('.ud__radio__wrapper')]
          disabled = wrappers.length === 0 || wrappers.every(wrapper => wrapper.classList.contains('ud__radio__wrapper-disabled') || wrapper.querySelector('input')?.disabled)
        } else if (fileInput) {
          value = (fileInput.files?.length || 0) > 0 ? 'present' : ''
          control = 'file'
          disabled = fileInput.disabled
        } else if (textarea) {
          value = present(textarea.value)
          control = 'textarea'
          disabled = textarea.disabled || textarea.readOnly
        } else if (textInput) {
          value = present(textInput.value)
          control = 'text'
          disabled = textInput.disabled || textInput.readOnly
        } else {
          const shown = clean(item.querySelector('.ud-formily-item-control-content-component')?.textContent)
          value = present(shown)
          control = 'readonly'
          disabled = true
        }
        rows.push({ label, required, value, error: errorOf(item), disabled, control, section: section || undefined, recordIndex })
      }
    }
    if (rows.length) return { mode: 'feishu-formily', rows }
  }

  const legacyForm = document.querySelector('form.atsx-form')
  if (legacyForm && legacyForm.querySelector('.createFormSection-container')) {
    const rows = []
    for (const container of [...legacyForm.querySelectorAll('.createFormSection-container')]) {
      const section = clean(container.querySelector('.createFormSection-title .createFormSection-text')?.textContent)
      const records = [...container.querySelectorAll('.createFormSection-formList > .resumeEditForm-item')]
      const scopes = records.length ? records : [container]
      for (const [recordIndex, scope] of scopes.entries()) {
        for (const item of [...scope.querySelectorAll('.atsx-form-item')].filter(visible)) {
          const label = labelText(item.querySelector(':scope > .atsx-form-item-label .customResumeForm-fieldName, :scope > .atsx-form-item-label label, :scope > .atsx-form-item-label'))
          if (!label) continue
          const required = !!item.querySelector(':scope > .atsx-form-item-label .atsx-form-item-required')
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
            const input = datePicker.querySelector('input')
            value = present(input?.value)
            control = input?.getAttribute('placeholder') === 'YYYY' ? 'ud-picker' : 'text'
            disabled = !input || input.disabled || input.readOnly
          } else if (select) {
            const selected = clean(select.querySelector('.atsx-select-selection-selected-value')?.textContent)
            const search = select.querySelector('input.atsx-select-search__field')
            value = present(selected || search?.value)
            control = select.classList.contains('atsx-select-combobox') ? 'ud-select' : 'atsx-select'
            disabled = select.classList.contains('atsx-select-disabled') || !!select.querySelector('[aria-disabled="true"]')
          } else if (radioGroup) {
            value = present(radioGroup.querySelector('.atsx-radio-wrapper-checked')?.textContent)
            control = 'radio'
            disabled = !radioGroup.querySelector('.atsx-radio-wrapper:not(.atsx-radio-disabled)')
          } else if (fileInput) {
            value = (fileInput.files?.length || 0) > 0 ? 'present' : ''
            control = 'file'
            disabled = fileInput.disabled
          } else if (textarea) {
            value = present(textarea.value)
            control = 'textarea'
            disabled = textarea.disabled || textarea.readOnly
          } else if (textInput) {
            value = present(textInput.value)
            control = 'text'
            disabled = textInput.disabled || textInput.readOnly
          } else {
            value = present(item.querySelector('.atsx-form-item-children')?.textContent)
            control = 'readonly'
            disabled = true
          }
          const errorNode = [...item.querySelectorAll('.atsx-form-explain, .atsx-form-item-explain-error')].find(visible)
          const error = errorNode ? clean(errorNode.textContent) || '表单校验未通过' : (item.querySelector('.atsx-form-item-has-error') ? '表单校验未通过' : null)
          rows.push({ label, required, value, error, disabled, control, section: section || undefined, recordIndex })
        }
      }
    }
    return { mode: 'feishu-legacy', rows }
  }

  return { mode: null, rows: [] }
}
