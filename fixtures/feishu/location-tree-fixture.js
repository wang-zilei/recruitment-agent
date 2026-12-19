/** 复现蔚来飞书 UD Formily 地区树：单选当前城市/家乡、多选期望工作地点。 */
(() => {
  const fields = {
    current_city: { label: '所在地点', multiple: false, required: false, selected: [] },
    hometown_city: { label: '家乡', multiple: false, required: true, selected: [] },
    preferred_city_list: { label: '期望工作地点', multiple: true, required: true, selected: [] },
  }
  const paths = [
    ['中国大陆', '上海', '上海'],
    ['中国大陆', '江苏', '南京'],
    ['中国大陆', '浙江', '杭州'],
    ['中国大陆', '北京', '北京'],
  ]
  const module = document.querySelector('#location-module')
  const dropdown = document.querySelector('.ud__select__dropdown')
  const overlay = document.querySelector('.ud__treeSelect__overlay')
  let activeField = ''

  const escapeHtml = value => String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char])

  function fieldHtml(id, field) {
    const required = field.required ? '<span class="ud-formily-item-asterisk">*</span>' : ''
    return `<div class="ud-formily-item" id="formily-item-${id}" data-form-field-id="${id}" data-form-field-i18n-name="${escapeHtml(field.label)}">
      <div class="ud-formily-item-label"><div class="ud-formily-item-label-content"><span><label>${escapeHtml(field.label)}</label>${required}</span></div></div>
      <div class="ud-formily-item-control"><div class="ud-formily-item-control-content"><div class="ud-formily-item-control-content-component">
        <div class="ud__select" data-field="${id}"><div class="ud__select__selector"></div></div>
      </div></div></div>
    </div>`
  }

  function renderSelector(id) {
    const field = fields[id]
    const selector = document.querySelector(`#formily-item-${id} .ud__select__selector`)
    if (!selector) return
    selector.className = `ud__select__selector${field.multiple ? ' ud__select__selector-multiple' : ''}${field.selected.length ? ' ud__select__selector-not-empty' : ''}`
    const tags = field.multiple
      ? field.selected.map(value => `<span class="ud__tag ud__select__selector__tag"><span class="ud__tag__content">${escapeHtml(value)}</span></span>`).join('')
      : field.selected[0]
        ? `<span class="ud__select__selector__selectItem">${escapeHtml(field.selected[0])}</span>`
        : ''
    const placeholder = field.selected.length ? '' : '<span class="ud__select__selector__placeholder">请选择</span>'
    const clear = field.selected.length ? '<div class="ud__select__selector__clear" role="button" aria-label="清空"></div>' : ''
    selector.innerHTML = `<div class="ud__select__selector__content">${tags}${placeholder}<div class="ud__select__selector__search"><input class="ud__select__selector__search__input ud__native-input" role="combobox" type="search" autocomplete="off"></div></div>${clear}`
  }

  function matchingPaths(query) {
    const needle = String(query || '').replace(/\s+/g, '').replace(/市$/, '')
    if (!needle) return paths
    return paths.filter(path => path.some(part => part.includes(needle) || needle.includes(part)))
  }

  function renderTree(query = '') {
    const field = fields[activeField]
    if (!field) return
    overlay.innerHTML = matchingPaths(query).map(path => path.map((label, level) => {
      const indent = '<span class="ud__tree__node__indent"></span>'.repeat(level)
      const checkbox = field.multiple
        ? `<label class="ud__checkbox__wrapper ud__tree__node__checkbox"><input type="checkbox" class="ud__checkbox__input" data-level="${level}" data-value="${escapeHtml(label)}"${field.selected.includes(label) ? ' checked' : ''}></label>`
        : ''
      return `<div class="ud__tree__node" data-level="${level}" data-value="${escapeHtml(label)}">${indent}${checkbox}<div class="ud__tree__node__label"><span><span>${escapeHtml(label)}</span></span></div></div>`
    }).join('')).join('')
  }

  function openDropdown(id) {
    activeField = id
    dropdown.style.display = 'block'
    const rect = document.querySelector(`#formily-item-${id} .ud__select__selector`).getBoundingClientRect()
    dropdown.style.left = `${rect.left}px`
    dropdown.style.top = `${rect.bottom + 4}px`
    const input = document.querySelector(`#formily-item-${id} input[role="combobox"]`)
    renderTree(input?.value || '')
  }

  function closeDropdown() {
    activeField = ''
    dropdown.style.display = 'none'
  }

  module.innerHTML = Object.entries(fields).map(([id, field]) => fieldHtml(id, field)).join('')
  for (const id of Object.keys(fields)) renderSelector(id)

  module.addEventListener('click', event => {
    const clear = event.target.closest('.ud__select__selector__clear')
    const clearId = clear?.closest('.ud__select')?.getAttribute('data-field') || ''
    if (clear && clearId) {
      fields[clearId].selected = []
      renderSelector(clearId)
      closeDropdown()
      return
    }
    const selector = event.target.closest('.ud__select__selector')
    if (!selector) return
    const id = selector.closest('.ud__select')?.getAttribute('data-field') || ''
    if (id) openDropdown(id)
  })

  module.addEventListener('input', event => {
    const input = event.target.closest('input[role="combobox"]')
    const id = input?.closest('.ud__select')?.getAttribute('data-field') || ''
    if (!id || id !== activeField) return
    renderTree(input.value)
  })

  overlay.addEventListener('click', event => {
    const node = event.target.closest('.ud__tree__node')
    const field = fields[activeField]
    if (!node || !field || field.multiple || !event.target.closest('.ud__tree__node__label')) return
    if (node.getAttribute('data-level') !== '2') return
    field.selected = [node.getAttribute('data-value') || '']
    renderSelector(activeField)
    closeDropdown()
  })

  overlay.addEventListener('change', event => {
    const input = event.target.closest('input[type="checkbox"]')
    const field = fields[activeField]
    if (!input || !field || !field.multiple) return
    const value = input.getAttribute('data-value') || ''
    field.selected = input.checked
      ? [...new Set([...field.selected, value])]
      : field.selected.filter(item => item !== value)
    renderSelector(activeField)
    renderTree('')
  })

  document.addEventListener('pointerdown', event => {
    if (event.target.closest('.ud__select') || event.target.closest('.ud__select__dropdown')) return
    closeDropdown()
  })
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') closeDropdown()
  })

  window.FeishuLocationFixtureAudit = { fileUploads: 0, saveClicks: 0, submitClicks: 0, consentToggles: 0, deleteClicks: 0 }
  window.FeishuLocationFixtureReady = true
})()
