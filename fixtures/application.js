/** 文件作用：控件结构样本，提供可控表单交互，不包含简历资料。 */
window.FixtureAudit = { saves: 0, submits: 0, uploads: 0, additions: 0, events: [] }

function changed(element) {
  element.dispatchEvent(new Event('input', { bubbles: true }))
  element.dispatchEvent(new Event('change', { bubbles: true }))
}

function bindSearchSelect(input) {
  const options = input.parentElement.querySelector('[role=listbox]')
  const open = () => { options.hidden = false; input.setAttribute('aria-expanded', 'true') }
  input.addEventListener('click', open)
  input.addEventListener('focus', open)
  input.addEventListener('input', () => {
    open()
    options.querySelectorAll('[role=option]').forEach(option => { option.hidden = !option.textContent.includes(input.value) })
  })
  options.querySelectorAll('[role=option]').forEach(option => option.addEventListener('click', () => {
    input.value = option.dataset.value
    changed(input)
    options.hidden = true
    input.setAttribute('aria-expanded', 'false')
  }))
}
document.querySelectorAll('[data-search-select]').forEach(bindSearchSelect)
document.querySelectorAll('[data-add-record]').forEach(button => button.addEventListener('click', () => {
  const section = button.closest('[data-repeat-group]')
  const index = section.querySelectorAll('[data-record-index]').length
  const record = section.querySelector('[data-record-index]').cloneNode(true)
  record.dataset.recordIndex = String(index)
  record.querySelectorAll('input,select,textarea').forEach(input => { input.value = ''; input.checked = false })
  record.querySelectorAll('[id]').forEach(element => { element.id = element.id.replace(/-\d+$/, `-${index}`) })
  record.querySelectorAll('[aria-labelledby]').forEach(element => { element.setAttribute('aria-labelledby', element.getAttribute('aria-labelledby').replace(/-\d+$/, `-${index}`)) })
  record.querySelectorAll('[aria-controls]').forEach(element => { element.setAttribute('aria-controls', element.getAttribute('aria-controls').replace(/-\d+$/, `-${index}`)) })
  record.querySelectorAll('[role=listbox]').forEach(element => { element.hidden = true })
  record.querySelectorAll('[role=option]').forEach(element => { element.hidden = false })
  record.querySelectorAll('[data-search-select]').forEach(bindSearchSelect)
  section.append(record)
  window.FixtureAudit.additions++
}))
const locationControl = document.querySelector('[data-cascade]')
const locationDialog = document.querySelector('#location-dialog')
let province = '', city = ''
locationControl.addEventListener('click', () => { locationDialog.showModal(); locationControl.setAttribute('aria-expanded', 'true') })

function makeOption(label, handler) {
  const button = document.createElement('button')
  button.type = 'button'; button.setAttribute('role', 'option'); button.textContent = label
  button.addEventListener('click', handler)
  return button
}
locationDialog.querySelectorAll('[data-province]').forEach(button => button.addEventListener('click', () => {
  province = button.dataset.province
  document.querySelector('#district-options').replaceChildren()
  document.querySelector('#city-options').replaceChildren(makeOption(province, () => {
    city = province
    const district = province === '上海市' ? '浦东新区' : '朝阳区'
    document.querySelector('#district-options').replaceChildren(makeOption(district, () => {
      locationControl.textContent = `${province} / ${city} / ${district}`
      locationControl.dataset.value = locationControl.textContent
      changed(locationControl); locationControl.setAttribute('aria-expanded', 'false'); locationDialog.close()
    }))
  }))
}))
const jobControl = document.querySelector('[data-popup]')
jobControl.addEventListener('click', () => { document.querySelector('#job-dialog').showModal(); jobControl.setAttribute('aria-expanded', 'true') })
document.querySelectorAll('[data-job]').forEach(button => button.addEventListener('click', () => {
  jobControl.textContent = button.dataset.job; jobControl.dataset.value = button.dataset.job
  changed(jobControl); jobControl.setAttribute('aria-expanded', 'false'); document.querySelector('#job-dialog').close()
}))
document.querySelectorAll('[data-close-dialog]').forEach(button => button.addEventListener('click', () => button.closest('dialog').close()))
document.querySelector('#save-application').addEventListener('click', () => { window.FixtureAudit.saves++; document.querySelector('#user-action-result').textContent = '用户点击了本地样本保存' })
document.querySelector('#recruitment-form').addEventListener('submit', event => { event.preventDefault(); window.FixtureAudit.submits++; document.querySelector('#user-action-result').textContent = '用户点击了本地样本提交' })
document.querySelectorAll('input[type=file]').forEach(input => input.addEventListener('change', () => { window.FixtureAudit.uploads++ }))
document.querySelector('#shadow-container').attachShadow({ mode: 'open' }).innerHTML = '<style>label{display:flex;flex-direction:column;gap:8px;font:14px system-ui;margin-top:16px}input{padding:9px;border:1px solid #bec9ce;border-radius:5px;font:inherit}</style><label>备用联系电话<input name="secondaryPhone" aria-label="备用联系电话"></label>'

window.FixtureTools = {
  redraw(name) {
    const input = document.querySelector(`input[name="${name}"]`)
    const replacement = input.cloneNode(true)
    replacement.value = input.value
    input.replaceWith(replacement)
  },
  rejectWrites(name) {
    const input = document.querySelector(`input[name="${name}"]`)
    const original = input.value
    input.addEventListener('input', () => { input.value = original })
  },
}
