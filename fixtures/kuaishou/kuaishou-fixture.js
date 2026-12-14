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
    if (input.dataset.noEnter === 'true') return
    input.dataset.committed = input.value
    input.dispatchEvent(new Event('change', { bubbles: true }))
    closePicker()
  })

  document.addEventListener('blur', event => {
    const input = event.target.closest?.('.ant-picker-input input')
    if (input && input.dataset.committed !== input.value) input.value = input.dataset.committed || ''
  }, true)

  /* A real picker keeps its panel open until a cell is clicked, so the panel path must be exercised. */
  const pickerState = new Map()

  function pickerInputsOf(input) {
    const picker = input.closest('.ant-picker')
    return Array.from(picker.querySelectorAll('.ant-picker-input input'))
  }

  function openPicker(input) {
    const inputs = pickerInputsOf(input)
    const existing = [...pickerState.values()][0]
    // A real picker keeps its panel state when another end of the same range is focused.
    if (existing && existing.inputs.length === inputs.length && existing.inputs.every((node, index) => node === inputs[index])) {
      existing.input = input
      markActive(input)
      renderPicker(existing)
      return
    }
    closePicker()
    const state = { input, inputs, view: 'date', year: 2026, month: 6 }
    pickerState.set(input, state)
    markActive(input)
    renderPicker(state)
  }

  function markActive(input) {
    const picker = input.closest('.ant-picker')
    for (const wrapper of picker.querySelectorAll('.ant-picker-input')) wrapper.classList.remove('ant-picker-input-active')
    input.closest('.ant-picker-input')?.classList.add('ant-picker-input-active')
  }

  function closePicker() {
    for (const node of document.querySelectorAll('.ant-picker-dropdown')) node.remove()
    pickerState.clear()
  }

  function renderPicker(state) {
    for (const node of document.querySelectorAll('.ant-picker-dropdown')) node.remove()
    const dropdown = document.createElement('div')
    dropdown.className = 'ant-picker-dropdown'
    const panel = document.createElement('div')
    panel.className = 'ant-picker-panel ant-picker-panel-focused'
    const header = document.createElement('div')
    header.className = 'ant-picker-header'
    header.innerHTML = `<button type="button" class="ant-picker-header-super-prev-btn">«</button><div class="ant-picker-header-view"><button type="button" class="ant-picker-year-btn">${state.year}年</button><button type="button" class="ant-picker-month-btn">${state.month}月</button></div><button type="button" class="ant-picker-header-super-next-btn">»</button>`
    const body = document.createElement('div')
    body.className = 'ant-picker-body'
    const table = document.createElement('table')
    table.className = 'ant-picker-content'
    const tbody = document.createElement('tbody')
    const decade = Math.floor(state.year / 10) * 10
    const cells = state.view === 'year'
      ? Array.from({ length: 10 }, (_, index) => String(decade + index))
      : state.view === 'month'
        ? Array.from({ length: 12 }, (_, index) => `${index + 1}月`)
        : Array.from({ length: new Date(state.year, state.month, 0).getDate() }, (_, index) => String(index + 1))
    for (const text of cells) {
      const row = document.createElement('tr')
      const cell = document.createElement('td')
      cell.className = 'ant-picker-cell ant-picker-cell-in-view'
      const inner = document.createElement('div')
      inner.className = 'ant-picker-cell-inner'
      inner.textContent = text
      cell.append(inner)
      row.append(cell)
      tbody.append(row)
    }
    table.append(tbody)
    body.append(table)
    panel.append(header, body)
    dropdown.append(panel)
    document.body.append(dropdown)
  }

  function pickCell(state, text) {
    if (state.view === 'year') {
      state.year = Number(text)
      state.view = 'month'
      renderPicker(state)
      return
    }
    if (state.view === 'month') {
      state.month = Number(text.replace(/月$/, ''))
      state.view = 'date'
      renderPicker(state)
      return
    }
    const value = `${state.year}-${String(state.month).padStart(2, '0')}-${String(Number(text)).padStart(2, '0')}`
    const range = state.inputs.length > 1
    const target = range && state.inputs[0].value ? state.inputs[1] : state.inputs[0]
    target.value = value
    target.dataset.committed = value
    if (range && target === state.inputs[0]) {
      state.input = state.inputs[1]
      renderPicker(state)
      return
    }
    closePicker()
  }

  document.addEventListener('mousedown', event => {
    const input = event.target.closest?.('.ant-picker-input input')
    if (input) { openPicker(input); return }
    const cell = event.target.closest?.('.ant-picker-cell-inner')
    if (cell) {
      const state = [...pickerState.values()][0]
      if (state) pickCell(state, cell.textContent.trim())
      return
    }
    const yearButton = event.target.closest?.('.ant-picker-year-btn')
    if (yearButton) {
      const state = [...pickerState.values()][0]
      if (state) { state.view = 'year'; renderPicker(state) }
      return
    }
    const superButton = event.target.closest?.('.ant-picker-header-super-prev-btn,.ant-picker-header-super-next-btn')
    if (superButton) {
      const state = [...pickerState.values()][0]
      if (state) {
        state.year += superButton.classList.contains('ant-picker-header-super-prev-btn') ? -10 : 10
        renderPicker(state)
      }
      return
    }
    if (!event.target.closest?.('.ant-picker-dropdown')) closePicker()
  })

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
