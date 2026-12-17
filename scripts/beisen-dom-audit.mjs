/** 文件作用：在北森 Phoenix 页面只读核对每个字段行的必填、已有值和页面报错，不返回个人值。 */
export function auditBeisenDom() {
  const root = document.querySelector('.form-root')
  if (!root || !root.querySelector('.form-item--phoenix')) return []
  const clean = value => String(value ?? '').replace(/\s+/g, ' ').trim()
  const visible = element => {
    if (!element) return false
    const rect = element.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) return false
    const style = getComputedStyle(element)
    return style.display !== 'none' && style.visibility !== 'hidden' && style.opacity !== '0'
  }

  return [...root.querySelectorAll('.form-item--phoenix')].filter(visible).map(item => {
    const label = clean(item.querySelector('.form-item__text')?.textContent) || '未命名字段'
    const file = item.querySelector('input[type="file"]')
    const radio = item.querySelector('.phoenix-radio-group')
    const textControl = item.querySelector('textarea, input.phoenix-input__input')
    let filled = false
    let control = 'unknown'
    if (file) {
      filled = !!(file.files && file.files.length)
      control = 'file'
    } else if (radio) {
      filled = !!clean(radio.querySelector('.phoenix-radio--checked .phoenix-radio__radio-text')?.textContent)
      control = 'radio'
    } else if (textControl) {
      filled = !!clean(textControl.value)
      control = textControl.tagName === 'TEXTAREA' ? 'textarea' : 'input'
    } else if (item.querySelector('.phoenix-select')) {
      const tags = [...item.querySelectorAll('.phoenix-select__tag')]
        .map(tag => clean(tag.getAttribute('label') || tag.getAttribute('title') || tag.textContent))
        .filter(Boolean)
      const content = item.querySelector('.phoenix-select__content')
      const contentText = clean(content?.getAttribute('label') || content?.getAttribute('title') || content?.textContent)
      const placeholder = item.querySelector('.phoenix-select__placeHolder')
      const placeholderText = placeholder && !placeholder.classList.contains('phoenix-select__placeHolder--show')
        ? clean(placeholder.textContent)
        : ''
      filled = tags.length > 0 || (!!contentText && contentText !== '请选择') || (!!placeholderText && placeholderText !== '请选择')
      control = item.querySelector('.phoenix-auto-complete-container') ? 'search_select' : 'select'
    }
    const required = !!item.querySelector('.form-item__required,[aria-required="true"]')
    const controls = [...item.querySelectorAll('input:not([type="hidden"]),textarea,select')]
    const disabled = item.matches('.is-disabled')
      || !!item.querySelector('.phoenix-select--disabled')
      || (controls.length > 0 && controls.every(control => control.disabled || control.getAttribute('aria-disabled') === 'true'))
    const explicitError = clean(item.querySelector('.form-item__error,[role="alert"]')?.textContent)
    const statusError = item.querySelector('.phoenix-input--statusError,.phoenix-select--statusError,.phoenix-textarea--statusError')
    return {
      label,
      required,
      value: filled ? '已填写' : '',
      error: explicitError || (statusError ? '校验未通过' : null),
      disabled,
      control,
    }
  })
}
