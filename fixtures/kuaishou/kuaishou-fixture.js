/* Synthetic Ant Design 4 behaviour for the desensitised Kuaishou fixture; no site code is reused. */
(() => {
  const optionsOf = select => (select.dataset.options || '').split('|').filter(Boolean)
  const multiple = select => select.dataset.multiple === 'true'

  function dropdownFor(select) {
    return document.querySelector(`.ant-select-dropdown[data-owner="${select.dataset.owner}"]`)
  }

  function closeDropdowns() {
    for (const node of document.querySelectorAll('.ant-select-dropdown')) node.remove()
    for (const input of document.querySelectorAll('.ant-select-selection-search-input')) input.setAttribute('aria-expanded', 'false')
  }

  function openDropdown(select) {
    closeDropdowns()
    if (!select.dataset.owner) select.dataset.owner = `select-${Math.random().toString(36).slice(2)}`
    const dropdown = document.createElement('div')
    dropdown.className = 'ant-select-dropdown'
    dropdown.dataset.owner = select.dataset.owner
    for (const label of optionsOf(select)) {
      const option = document.createElement('div')
      option.className = 'ant-select-item-option'
      const content = document.createElement('div')
      content.className = 'ant-select-item-option-content'
      content.textContent = label
      option.append(content)
      dropdown.append(option)
    }
    document.body.append(dropdown)
    const search = select.querySelector('.ant-select-selection-search-input')
    if (search) search.setAttribute('aria-expanded', 'true')
  }

  function filterDropdown(select) {
    const dropdown = dropdownFor(select)
    const search = select.querySelector('.ant-select-selection-search-input')
    if (!dropdown || !search) return
    const wanted = search.value.trim()
    for (const option of dropdown.querySelectorAll('.ant-select-item-option')) {
      const text = option.textContent.trim()
      option.style.display = !wanted || text.includes(wanted) ? '' : 'none'
    }
  }

  function commitOption(select, option) {
    const label = option.textContent.trim()
    const selector = select.querySelector('.ant-select-selector')
    if (!multiple(select)) {
      for (const chip of selector.querySelectorAll('.ant-select-selection-item')) chip.remove()
      const chip = document.createElement('span')
      chip.className = 'ant-select-selection-item'
      chip.textContent = label
      selector.append(chip)
      const search = select.querySelector('.ant-select-selection-search-input')
      if (search) search.value = ''
      closeDropdowns()
      return
    }
    const existing = Array.from(selector.querySelectorAll('.ant-select-selection-item')).map(node => node.textContent.trim())
    if (existing.includes(label)) return
    const chip = document.createElement('span')
    chip.className = 'ant-select-selection-item'
    chip.textContent = label
    selector.append(chip)
    const search = select.querySelector('.ant-select-selection-search-input')
    if (search) search.value = ''
    filterDropdown(select)
  }

  document.addEventListener('mousedown', event => {
    const select = event.target.closest?.('.ant-select')
    if (select) { openDropdown(select); return }
    if (!event.target.closest?.('.ant-select-dropdown')) closeDropdowns()
  })

  document.addEventListener('click', event => {
    const option = event.target.closest?.('.ant-select-item-option')
    if (option) {
      const dropdown = option.closest('.ant-select-dropdown')
      const select = document.querySelector(`.ant-select[data-owner="${dropdown.dataset.owner}"]`)
      if (select) commitOption(select, option)
      return
    }
    const radio = event.target.closest?.('.ant-radio-wrapper')
    if (radio) {
      const group = radio.closest('.ant-radio-group')
      for (const node of group.querySelectorAll('.ant-radio-wrapper')) node.classList.remove('ant-radio-wrapper-checked')
      radio.classList.add('ant-radio-wrapper-checked')
      for (const input of group.querySelectorAll('input[type="radio"]')) input.checked = input === radio.querySelector('input[type="radio"]')
      return
    }
    const add = event.target.closest?.('.action-button button')
    if (add && add.textContent.trim() === '添加') addRecord(add)
    const toggle = event.target.closest?.('.ant-form-item-extra button')
    if (toggle && toggle.textContent.trim() === '这里添加') switchSchoolToInput(toggle)
  })

  function switchSchoolToInput(toggle) {
    const item = toggle.closest('.ant-form-item')
    const select = item.querySelector('.ant-select')
    if (!select) return
    const input = document.createElement('input')
    input.className = 'ant-input'
    input.placeholder = '请输入'
    select.replaceWith(input)
    toggle.textContent = '返回选择'
  }

  document.addEventListener('input', event => {
    const search = event.target.closest?.('.ant-select-selection-search-input')
    if (search) filterDropdown(search.closest('.ant-select'))
  })

  /* The picker only commits a typed value on Enter, and reverts an uncommitted value on blur. */
  document.addEventListener('keydown', event => {
    const input = event.target.closest?.('.ant-picker-input input')
    if (!input || (event.which !== 13 && event.keyCode !== 13 && event.key !== 'Enter')) return
    input.dataset.committed = input.value
    input.dispatchEvent(new Event('change', { bubbles: true }))
  })

  document.addEventListener('blur', event => {
    const input = event.target.closest?.('.ant-picker-input input')
    if (input && input.dataset.committed !== input.value) input.value = input.dataset.committed || ''
  }, true)

  function addRecord(button) {
    const module = button.closest('.edit-resume-form-item')
    const education = module.classList.contains('education-form-item')
    const host = education ? module.querySelector('.edit-resume-form-item-container') : module.querySelector('.edit-resume-content')
    const records = education
      ? Array.from(host.querySelectorAll(':scope > .eduction-container'))
      : Array.from(host.querySelectorAll(':scope > .edit-resume-form-item-container'))
    const index = records.length
    const template = records.at(-1) || buildTemplate(education)
    const clone = template.cloneNode(true)
    for (const node of clone.querySelectorAll('[id]')) {
      node.id = node.id.replace(/_(\d+)_/, `_${index}_`)
    }
    for (const node of clone.querySelectorAll('input,textarea')) {
      node.value = ''
      delete node.dataset.committed
    }
    for (const node of clone.querySelectorAll('.ant-select-selection-item')) node.remove()
    for (const node of clone.querySelectorAll('.ant-radio-wrapper-checked')) node.classList.remove('ant-radio-wrapper-checked')
    clone.dataset.record = String(index)
    for (const previous of records) {
      const add = Array.from(previous.querySelectorAll('.action-button button')).find(node => node.textContent.trim() === '添加')
      if (add) add.remove()
    }
    const emptyAction = host.querySelector(':scope > .action-button')
    if (emptyAction) emptyAction.remove()
    module.classList.remove('no-content')
    host.append(clone)
  }

  function buildTemplate(education) {
    const wrapper = document.createElement('div')
    wrapper.className = education ? 'eduction-container' : 'edit-resume-form-item-container'
    const group = document.createElement('div')
    group.className = 'ant-form-item'
    const label = document.createElement('div')
    label.className = 'ant-form-item-label'
    label.innerHTML = '<label>项目名称</label>'
    const control = document.createElement('div')
    control.className = 'ant-form-item-control-input'
    const input = document.createElement('input')
    input.className = 'ant-input'
    input.id = 'projects_0_projectName'
    control.append(input)
    group.append(label, control)
    const action = document.createElement('div')
    action.className = 'action-button'
    action.innerHTML = '<button type="button" class="ant-btn">添加</button><button type="button" class="ant-btn del-btn">删除</button>'
    wrapper.append(group, action)
    return wrapper
  }
})()
