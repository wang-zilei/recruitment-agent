/** Moka Sugar Design 只读 DOM 审计：核对必填、是否已有值、字段报错和页面错误，不读取或输出答案值。 */
export function mokaDomAudit() {
  const clean = value => (value || '').replace(/\s+/g, ' ').trim()
  const visible = element => !!element && !!element.getClientRects().length && !element.closest('[hidden],[aria-hidden="true"]')
  const rowNodes = [...document.querySelectorAll('[class*="apply-field-"]')].filter(row => row.closest('[class*="apply-fields-"]'))
  if (!rowNodes.length) return null

  const blockLabelOf = block => {
    if (!block) return ''
    const title = block.querySelector('[class*="blockTitle-"]')
    if (!title) return clean(block.getAttribute('data-nav-id')).replace(/^block-/, '')
    const copy = title.cloneNode(true)
    copy.querySelectorAll('button,[role="button"]').forEach(node => node.remove())
    return clean(copy.textContent)
  }

  const dropdownValue = container => {
    const display = container.querySelector('[class*="sd-Input-display-value-"], [class*="sd-Input-tag-container-"]')
    const text = clean(display?.textContent)
    if (text && !/^(?:请选择|请输入|年|月)$/.test(text)) return true
    const readonly = container.querySelector('input[readonly]')
    const readonlyValue = clean(readonly?.value)
    return !!readonlyValue && !/^(?:请选择|请输入|年|月)$/.test(readonlyValue)
  }

  const rows = []
  for (const row of rowNodes) {
    const title = row.querySelector('[class*="title-"]')
    const label = clean(title?.textContent)
    if (!label) continue
    const block = row.closest('[data-nav-id^="block-"]')
    const records = block ? [...block.querySelectorAll('[class*="apply-fields-"][class*="multi-"]')] : []
    const record = records.findIndex(item => item === row || item.contains(row))
    const blockLabel = blockLabelOf(block)
    const context = record >= 0 && records.length > 1 ? `${blockLabel} · 第${record + 1}条` : blockLabel

    const dropdowns = [...row.querySelectorAll('[class*="sd-Dropdown-container-"]')].filter(visible)
    const fileInput = row.querySelector('input[type="file"]')
    const standaloneInputs = [...row.querySelectorAll('input,textarea')].filter(input => {
      if (!visible(input) || input.type === 'file' || input.type === 'checkbox' || input.type === 'radio' || input.type === 'hidden') return false
      return !input.closest('[class*="sd-Dropdown-container-"]')
    })
    const ongoing = row.querySelector('input[type="checkbox"][data-ongoing], input[type="checkbox"]')
    const ongoingChecked = !!ongoing?.checked

    let filled = false
    if (fileInput) {
      filled = !!(fileInput.files && fileInput.files.length > 0)
    } else if (dropdowns.length) {
      const values = dropdowns.map(dropdownValue)
      const partsFilled = dropdowns.length === 4 && ongoingChecked
        ? values[0] && values[1]
        : values.every(Boolean)
      filled = !!partsFilled && standaloneInputs.every(input => !!clean(input.value))
    } else if (standaloneInputs.length) {
      filled = standaloneInputs.every(input => !!clean(input.value))
    }

    const errorNode = [...row.querySelectorAll('[class*="sd-BaseInput-error-message"], [class*="error-message"], [class*="errorMessage"], [class*="sd-InputLayout-error-"]')]
      .find(node => visible(node) && !/error-line/.test(String(node.className)) && clean(node.textContent))
    let error = clean(errorNode?.textContent) || null
    if (!error && row.querySelector('[class*="error-ssB9wMzEaC"]')) error = '字段校验未通过'

    const controls = [...dropdowns, ...standaloneInputs]
    const disabled = controls.length > 0 && controls.every(control => control.matches('input,textarea')
      ? control.disabled
      : control.getAttribute('aria-disabled') === 'true')
    const control = fileInput
      ? 'file'
      : [dropdowns.length ? `dropdown×${dropdowns.length}` : '', standaloneInputs.length ? `${standaloneInputs[0].tagName.toLowerCase()}×${standaloneInputs.length}` : ''].filter(Boolean).join('+') || null

    rows.push({
      label,
      required: !!row.querySelector('[class*="required-asterisk"]'),
      value: filled ? 'present' : '',
      error,
      disabled,
      control,
      section: blockLabel || null,
      ...(record >= 0 && records.length > 1 ? { record: record + 1, recordIndex: record } : {}),
      ...(context ? { context } : {}),
    })
  }

  const pageErrors = [...document.querySelectorAll('[class*="errorMessage-"], [class*="perr-"], [class*="error-message-"]')]
    .filter(node => visible(node) && !node.closest('[class*="apply-field-"]'))
    .map(node => clean(node.textContent))
    .filter(Boolean)
  return { rows, pageErrors }
}
