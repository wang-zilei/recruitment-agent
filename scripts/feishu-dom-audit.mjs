/** Read-only Feishu ATSX audit: report required/value/error state without exporting personal values. */
export function auditFeishuDom() {
  const clean = value => String(value ?? '').replace(/\s+/g, ' ').trim()
  const className = element => element && typeof element.className === 'string' ? element.className : ''
  const visible = element => {
    if (!element || !element.isConnected) return false
    const rect = element.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) return false
    for (let node = element; node; node = node.parentElement) {
      const style = getComputedStyle(node)
      if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') return false
    }
    return true
  }
  const form = document.querySelector('form.atsx-form')
  if (!form) return []
  const attachmentRequired = (() => {
    try {
      const encoded = document.getElementById('js-websiteInfo')?.textContent
      if (!encoded) return undefined
      const info = JSON.parse(encoded)
      const group = info?.website_info?.resume_form_schema?.object_list?.find(item => item?.attributes?.field_type?.name === 'attachment_resume_list')
      return typeof group?.attributes?.required === 'boolean' ? group.attributes.required : undefined
    } catch { return undefined }
  })()

  const rows = []
  const sectionMeta = element => {
    const container = element.closest('.createFormSection-container')
    const section = container?.firstElementChild
    const title = clean(section?.querySelector('.createFormSection-title .createFormSection-text')?.textContent)
    const record = element.closest('.resumeEditForm-item')
    const list = record?.parentElement
    const recordIndex = record && list
      ? [...list.children].filter(child => child.classList.contains('resumeEditForm-item')).indexOf(record)
      : 0
    return { section: title || '', recordIndex: Math.max(0, recordIndex) }
  }
  const uploadSections = [...form.querySelectorAll(':scope > .createFormSection-container > .uploadResume-section')]
  for (const section of uploadSections) {
    if (section.querySelector('.atsx-form-item')) continue
    const title = clean(section.querySelector('.createFormSection-title .createFormSection-text')?.textContent) || '附件简历'
    const hint = clean(section.textContent)
    const fileInput = section.querySelector('input[type="file"]')
    const uploaded = [...section.querySelectorAll('.resumeUploaded-main,.resumeUploaded-content,[class*="uploaded"]')]
      .some(element => visible(element) && clean(element.textContent).length > 0)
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

  for (const item of [...form.querySelectorAll('.atsx-form-item')].filter(visible)) {
    const labelRoot = item.querySelector(':scope > .atsx-form-item-label')
    const label = clean(item.querySelector(':scope > .atsx-form-item-label .customResumeForm-fieldName')?.textContent || labelRoot?.textContent)
    if (!label) continue
    const { section, recordIndex } = sectionMeta(item)
    const required = !!item.querySelector(':scope > .atsx-form-item-label .atsx-form-item-required,[aria-required="true"]')
    const errorNode = [...item.querySelectorAll('.atsx-form-explain,.atsx-form-item-explain,.ud-formily-item-error-help,[role="alert"]')]
      .find(element => visible(element) && clean(element.textContent))
    const hasError = item.classList.contains('form-item-has-error')
      || item.classList.contains('atsx-form-item-has-error')
      || !!item.querySelector('.has-error,.atsx-form-item-has-error,.ud-formily-item-error-help')
    const error = hasError ? (clean(errorNode?.textContent) || '表单校验未通过') : null

    let kind = 'field'
    let value = ''
    let disabled = false
    let control = null
    const fileInput = item.querySelector('input[type="file"]')
    const period = item.querySelector('.atsx-date-picker-period-month')
    const datePicker = item.querySelector('.atsx-date-picker')
    const select = item.querySelector('.atsx-select')
    const radioGroup = item.querySelector('.atsx-radio-group')
    const textControls = [...item.querySelectorAll('input:not([type="radio"]):not([type="checkbox"]):not([type="file"]),textarea')]
      .filter(element => visible(element) || element.closest('.atsx-date-picker'))

    if (fileInput) {
      kind = 'file'
      control = 'input:file'
      const uploaded = [...item.querySelectorAll('.resumeUploaded-main,.resumeUploaded-content,[class*="uploaded"]')]
        .some(element => visible(element) && clean(element.textContent).length > 0)
      value = (fileInput.files?.length || 0) > 0 || uploaded ? 'present' : ''
      disabled = !!fileInput.disabled && !uploaded
    } else if (period) {
      control = 'period:month'
      const directions = [...period.querySelectorAll(':scope > .atsx-date-picker-period-month-label')]
      const complete = directions.length >= 2 && directions.every(labelNode => {
        if (labelNode.querySelector('.atsx-date-picker-period-month-label-toToday')) return true
        const year = clean(labelNode.querySelector('[data-cy="year"]')?.textContent)
        const month = clean(labelNode.querySelector('[data-cy="month"]')?.textContent)
        return /^\d{4}$/.test(year) && /^\d{1,2}$/.test(month)
      })
      value = complete ? 'present' : ''
      disabled = period.classList.contains('atsx-date-picker-disabled')
    } else if (datePicker) {
      control = clean(datePicker.querySelector('input')?.getAttribute('placeholder')) === 'YYYY' ? 'date:year' : 'date:month'
      value = clean(datePicker.querySelector('input')?.value) ? 'present' : ''
      disabled = datePicker.classList.contains('atsx-date-picker-disabled') || !!datePicker.querySelector('input')?.disabled
    } else if (select) {
      kind = 'select'
      control = select.matches('.atsx-select-combobox') ? 'select:search' : 'select'
      const selected = clean(select.querySelector('.atsx-select-selection-selected-value')?.textContent)
      const rendered = clean(select.querySelector('[data-cy="contentRender"]')?.textContent)
      const input = select.querySelector('input.atsx-select-search__field')
      value = selected || rendered || (!select.classList.contains('atsx-select-open') && clean(input?.value)) ? 'present' : ''
      disabled = select.classList.contains('atsx-select-disabled')
        || select.getAttribute('aria-disabled') === 'true'
        || !!select.querySelector('input[disabled]')
    } else if (radioGroup) {
      kind = 'radio'
      control = 'radio:group'
      value = radioGroup.querySelector('.atsx-radio-wrapper-checked,input[type="radio"]:checked') ? 'present' : ''
      const inputs = [...item.querySelectorAll('input[type="radio"]')]
      disabled = inputs.length > 0 && inputs.every(input => input.disabled)
    } else if (item.querySelector('.atsx-checkbox-wrapper,input[type="checkbox"]')) {
      kind = 'checkbox'
      control = 'checkbox'
      const checkbox = item.querySelector('input[type="checkbox"]')
      value = checkbox?.checked ? 'present' : ''
      disabled = !!checkbox?.disabled
    } else if (textControls.length) {
      control = textControls.some(element => element.tagName === 'TEXTAREA') ? 'textarea' : 'input:text'
      value = textControls.every(element => clean(element.value).length > 0) ? 'present' : ''
      disabled = textControls.every(element => element.disabled || element.readOnly)
    } else {
      kind = 'readonly'
      control = 'readonly'
      const display = clean(item.querySelector('.atsx-form-item-children')?.textContent)
      value = display ? 'present' : ''
      disabled = true
    }

    rows.push({ label, section, recordIndex, kind, required, value, error, disabled, control })
  }
  return rows
}
