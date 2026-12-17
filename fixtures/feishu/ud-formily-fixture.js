(() => {
  const audit = window.FeishuUdFixtureAudit = {
    addClicks: 0, deleteClicks: 0, uploads: 0, saves: 0, submits: 0, terms: 0,
    selectOpens: 0, datePickerOpens: 0, yearPickerOpens: 0,
  }
  const clean = value => String(value || '').replace(/\s+/g, ' ').trim()
  const escapeHtml = value => String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]))
  const portalDelay = Math.max(0, Number(new URLSearchParams(location.search).get('portalDelay')) || 0)
  const markPortal = node => {
    if (!portalDelay) return
    node.classList.add('portal-settling')
    setTimeout(() => node.classList.remove('portal-settling'), portalDelay)
  }
  const SCHOOLS = ['南京大学', '南京邮电大学', '南京理工大学', '复旦大学', '上海交通大学']
  const SELECT_OPTIONS = {
    gender: ['男', '女', '保密'],
    degree: ['博士', 'MBA', '硕士', '本科', '大专', '高中', '专职', '初中', '小学', '其他'],
    education_type: ['海外及港澳台', '统招全日制', '统招非全日制', '自考', '其他'],
    academic_ranking: ['前 5%', '前 10%', '前 20%', '前 30%', '前 50%', '其他'],
    '7129335905970473223': ['安克创新官网', '安克创新公众号', '安克创新招聘公众号', '安克创新抖音号', '抖音广告宣传', '安克创新员工推荐', '同学推荐', '学校老师推荐', '学校就业网信息', '前程无忧', '牛客网', '实习僧', '应届生网', '院校公众号', '微信群/QQ群', '线下招聘会（非院校宣讲会）', '其他网站', '外部公众号', '其他来源', '外部推荐码'],
    '7130197739472898318': ['是', '否'],
    '7551710790925044006': ['接受', '不接受'],
  }
  const educationFields = [
    ['school', '学校名称', 'school', true],
    ['degree', '学历', 'select', true],
    ['field_of_study', '专业', 'text', true],
    ['start_end_time', '起止时间', 'dateRange', true],
    ['education_type', '学历类型', 'select', true],
    ['academic_ranking', '成绩排名', 'select', true],
  ]
  const internshipFields = [['company', '公司名称', 'text', false], ['title', '职位名称', 'text', false], ['start_end_time', '起止时间', 'dateRange', false], ['desc', '描述', 'textarea', false]]
  const projectFields = [['name', '项目名称', 'text', false], ['role', '项目角色', 'text', false], ['start_end_time', '起止时间', 'dateRange', false], ['link', '项目链接', 'text', false], ['desc', '描述', 'textarea', false]]
  const awardFields = [['name', '获奖名称', 'text', false], ['date', '获奖时间', 'year', false], ['desc', '描述', 'textarea', false], ['7268124410023463204', '获奖附件', 'file', false]]
  const entrepreneurshipFields = [['7268195342083705147', '项目名称', 'text', false], ['7268195523285485880', '项目描述', 'textarea', false], ['7268195528370047271', '项目角色', 'text', false], ['7268195633752148285', '项目链接', 'file', false]]
  const portfolioFields = [['link', '作品链接', 'text', false], ['attachment', '作品附件', 'file', false], ['desc', '描述', 'textarea', false]]
  const repeatables = {
    education: { title: '教育经历', listId: 'education_list', required: true, fields: educationFields },
    internships: { title: '实习经历', listId: 'internship_list', required: false, fields: internshipFields },
    projects: { title: '项目经历', listId: 'project_list', required: false, fields: projectFields },
    awards: { title: '获奖', listId: 'award_list', required: false, fields: awardFields },
    entrepreneurship: { title: '创业类经历', listId: 'entrepreneurship_list', required: false, fields: entrepreneurshipFields },
    portfolio: { title: '作品', listId: 'works_list', required: false, fields: portfolioFields },
  }
  const recordState = { education: [{}], internships: [], projects: [], awards: [], entrepreneurship: [], portfolio: [] }
  let selectPortal = null
  let schoolPortal = null
  let dateState = null
  let yearState = null

  function labelHtml(label, required) {
    return `<div class="ud-formily-item-label"><div class="ud-formily-item-label-content"><span><label>${escapeHtml(label)}</label>${required ? '<span class="ud-formily-item-asterisk">*</span>' : ''}</span></div></div>`
  }

  function item(fieldId, label, control, options = {}) {
    return `<div class="ud-formily-item ud-formily-item-layout-vertical ud-formily-item-size-large" id="formily-item-${fieldId}" data-form-field-id="${fieldId}" data-form-field-i18n-name="${escapeHtml(label)}">
      ${labelHtml(label, !!options.required)}
      <div class="ud-formily-item-control"><div class="ud-formily-item-control-content"><div class="ud-formily-item-control-content-component">${control}</div></div></div>
    </div>`
  }

  function textControl(fieldId) {
    return `<div class="ud__input ud__input--size-lg"><label class="ud__input-input-wrap"><div class="ud__input-input__placeholder__wrapper"><input class="ud__native-input" data-form-field-id="${fieldId}"></div></label></div>`
  }

  function textareaControl(fieldId) {
    return `<textarea class="ud-scrollbar ud__textarea" data-form-field-id="${fieldId}" rows="3"></textarea>`
  }

  function selectControl(fieldId, options = {}) {
    if (options.school) {
      return `<div class="ud__select" style="width:100%"><div><div class="ud__input ud__input--size-lg"><label class="ud__input-input-wrap"><div class="ud__input-input__placeholder__wrapper"><input class="ud__native-input" data-form-field-id="${fieldId}" data-form-field-name="${fieldId}"></div></label></div></div></div>`
    }
    return `<div class="ud__select select__45922b" style="width:100%"><div class="ud__select__selector ud__select__selector-lg ud__select__selector-readOnly ud__select__selector-border-normal"><div class="ud__select__selector__content"><div class="ud__select__selector__placeholder ud__textOverflow"></div><div class="ud__select__selector__search"><input class="ud__select__selector__search__input ud__native-input" role="combobox" autocomplete="off" type="search" readonly></div></div><div class="ud__select__selector__arrow"><span class="universe-icon">⌄</span></div></div></div>`
  }

  function dateRangeControl() {
    const side = index => `<div class="throne-biz-date-range-picker-input" data-range-index="${index}"><div class="ud__input ud__input--size-lg"><label class="ud__input-input-wrap"><div class="ud__input-input__placeholder__wrapper"><input class="ud__native-input" data-range-side="${index}"></div></label><span class="ud__input__clear-icon" style="opacity:0">×</span></div></div>`
    return `<div class="throne-biz-date-range-picker-wrapper">${side(0)}<div class="throne-biz-date-range-picker-rangeInput-seperator"><div class="throne-biz-date-range-picker-seperator"></div></div>${side(1)}</div>`
  }

  function yearControl() {
    return `<div class="ud__picker ud__picker--size-lg" style="width:100%"><div class="ud__picker-dateInput ud__picker-inputWrapper"><div class="ud__picker-inputWrapper-inner"><input class="ud__picker-input ud__native-input" size="12" placeholder="YYYY"></div><span class="ud__picker-inputWrapper-icon ud__picker-inputWrapper-clear" style="display:inline-flex;width:20px;height:20px;align-items:center;justify-content:center;cursor:pointer">×</span></div></div>`
  }

  function fileControl(kind) {
    if (kind === 'resume') {
      return `<div class="uploadResume__71bbed uploadResume" data-test="uploadResume"><div class="atsx-upload atsx-upload-drag"><span tabindex="0" class="atsx-upload atsx-upload-btn" role="button"><input type="file" data-cy="inputUpload" style="display:none"></span><div><p>将你的简历拖拽至此处</p><button type="button" class="atsx-btn uploadPlaceholder-selectFile">选择文件</button></div></div></div>`
    }
    return `<div class="ud-internal-upload" role="button" data-upload-kind="${kind}"><input type="file" style="display:none"><button type="button" class="ud__button ud__button--outlined">上传</button></div>`
  }

  function controlFor(fieldId, label, kind) {
    if (kind === 'text') return textControl(fieldId)
    if (kind === 'select') return selectControl(fieldId)
    if (kind === 'school') return selectControl(fieldId, { school: true })
    if (kind === 'dateRange') return dateRangeControl()
    if (kind === 'year') return yearControl()
    if (kind === 'textarea') return textareaControl(fieldId)
    if (kind === 'file') return fileControl(label)
    return ''
  }

  function cardFieldsHtml(key) {
    return repeatables[key].fields.map(([fieldId, label, kind, required]) => item(fieldId, label, controlFor(fieldId, label, kind), { required })).join('')
  }

  function operateHtml(key, index) {
    const def = repeatables[key]
    const records = recordState[key]
    const canDelete = records.length > 1 || !def.required
    return `${canDelete ? `<button type="button" data-action="delete" data-array-key="${key}" class="ud__button ud__button--icon apply-form-array-card-delete__1d6856"><svg width="16" height="16" data-icon="DeleteTrashOutlined"></svg></button>` : '<span></span>'}${index === records.length - 1 ? `<button type="button" data-action="add" data-array-key="${key}" class="ud__button ud__button--text ud__button--text-primary ud__button--size-lg"><span class="universe-icon"><svg width="16" height="16" data-icon="AddOutlined"></svg></span>添加</button>` : ''}`
  }

  function cardHtml(key, index) {
    return `<div class="apply-form-array-card__1d6856" data-card-index="${index}"><div class="apply-form-array-card-content__1d6856"><div class="register-form-group-wrapper">${cardFieldsHtml(key)}</div></div><div class="apply-form-array-card-operate__1d6856">${operateHtml(key, index)}</div></div>`
  }

  function refreshOperate(key) {
    const list = document.querySelector(`[data-array-list="${key}"]`)
    if (!list) return
    list.querySelectorAll('.apply-form-array-card__1d6856').forEach((card, index) => {
      const operate = card.querySelector('.apply-form-array-card-operate__1d6856')
      if (operate) operate.innerHTML = operateHtml(key, index)
    })
  }

  function renderInitialList(key) {
    const list = document.querySelector(`[data-array-list="${key}"]`)
    const records = recordState[key]
    if (!records.length) {
      list.innerHTML = `<button type="button" data-action="add" data-array-key="${key}" class="ud__button ud__button--text apply-form-array-card-add-float-right__1d6856"><span class="universe-icon"><svg width="16" height="16" data-icon="AddOutlined"></svg></span>添加</button>`
    } else {
      list.innerHTML = records.map((_, index) => cardHtml(key, index)).join('')
    }
  }

  function addRecord(key) {
    const list = document.querySelector(`[data-array-list="${key}"]`)
    if (!list) return
    const wasEmpty = recordState[key].length === 0
    recordState[key].push({})
    if (wasEmpty) list.innerHTML = cardHtml(key, 0)
    else list.insertAdjacentHTML('beforeend', cardHtml(key, recordState[key].length - 1))
    refreshOperate(key)
  }

  function repeatableModule(key) {
    const def = repeatables[key]
    return `<div class="applyFormModuleWrapper__d8a302" data-module="${key}"><div class="applyFormModuleWrapper-left"><div class="applyFormModuleWrapper-title"><p class="applyFormModuleWrapper-text sofiaBold">${def.title}</p></div><p class="applyFormModuleWrapper-desc"></p></div><div class="applyFormModuleWrapper-right"><div class="ud-formily-item ud-formily-item-layout-horizontal ud-formily-item-size-medium" id="formily-item-${def.listId}"><div class="apply-form-array-list" data-array-list="${key}"></div></div></div></div>`
  }

  function moduleHtml(title, inner, extraClass = '') {
    return `<div class="applyFormModuleWrapper__d8a302 ${extraClass}" data-module="${title}"><div class="applyFormModuleWrapper-left"><div class="applyFormModuleWrapper-title"><p class="applyFormModuleWrapper-text sofiaBold">${title}</p></div><p class="applyFormModuleWrapper-desc"></p></div><div class="applyFormModuleWrapper-right">${inner}</div></div>`
  }

  function removeSelectPortal() {
    selectPortal?.remove();
    selectPortal = null
    document.querySelectorAll('.ud__select--focus').forEach(node => node.classList.remove('ud__select--focus'))
    document.querySelectorAll('.ud__select__selector-open').forEach(node => node.classList.remove('ud__select__selector-open', 'ud__select__selector-focus'))
  }

  function removeDateOverlay() {
    document.querySelectorAll('[data-kind="date-range"]').forEach(node => node.remove())
    document.querySelectorAll('.ud__dropdown-open').forEach(node => node.classList.remove('ud__dropdown-open'))
    dateState = null
  }

  function removeYearOverlay() {
    document.querySelectorAll('[data-kind="year-picker"]').forEach(node => node.remove())
    yearState = null
  }

  function closeAllPortals() {
    removeSelectPortal()
    schoolPortal?.remove()
    schoolPortal = null
    removeDateOverlay()
    removeYearOverlay()
  }

  function displaySelectItem(selector, label) {
    const content = selector.querySelector('.ud__select__selector__content')
    content.querySelector('.ud__select__selector__placeholder')?.remove()
    let selected = content.querySelector('.ud__select__selector__selectItem')
    if (!selected) {
      selected = document.createElement('div')
      selected.className = 'ud__select__selector__selectItem ud__textOverflow'
      content.prepend(selected)
    }
    selected.textContent = label
    selector.classList.add('ud__select__selector-not-empty', 'ud__select__selector-allowClear')
    let clear = selector.querySelector('.ud__select__selector__clear')
    if (!clear) {
      clear = document.createElement('div')
      clear.className = 'ud__select__selector__clear'
      clear.textContent = '×'
      clear.addEventListener('click', event => { event.stopPropagation(); clearSelectItem(selector) })
      selector.insertBefore(clear, selector.querySelector('.ud__select__selector__arrow'))
    }
  }

  function clearSelectItem(selector) {
    selector.querySelector('.ud__select__selector__selectItem')?.remove()
    if (!selector.querySelector('.ud__select__selector__placeholder')) {
      const placeholder = document.createElement('div')
      placeholder.className = 'ud__select__selector__placeholder ud__textOverflow'
      selector.querySelector('.ud__select__selector__content').prepend(placeholder)
    }
    selector.querySelector('.ud__select__selector__clear')?.remove()
    selector.classList.remove('ud__select__selector-not-empty', 'ud__select__selector-allowClear')
    validateField(selector.closest('.ud-formily-item'))
  }

  function openSelect(field, selector) {
    removeSelectPortal(); schoolPortal?.remove(); removeDateOverlay(); removeYearOverlay()
    const fieldId = field.getAttribute('data-form-field-id')
    const options = SELECT_OPTIONS[fieldId] || []
    field.querySelector('.ud__select')?.classList.add('ud__select--focus')
    selector.classList.add('ud__select__selector-open', 'ud__select__selector-focus')
    selectPortal = document.createElement('div')
    selectPortal.className = 'ud__select__dropdown ud__select__dropdown-placement-bottomLeft'
    selectPortal.innerHTML = `<div><div class="ud__select__list"><div class="ud__select__list__menu"><div class="rc-virtual-list"><div class="rc-virtual-list-holder" style="max-height:240px;overflow-y:auto"><div class="rc-virtual-list-holder-inner">${options.map((label, index) => `<div><div class="ud__select__list__item ${index === 0 ? 'ud__select__list__item-active' : ''}" role="option" data-value="${escapeHtml(label)}"><div class="ud__select__list__item__content"><span><span>${escapeHtml(label)}</span></span></div></div></div>`).join('')}</div></div></div></div></div></div>`
    document.body.appendChild(selectPortal)
    markPortal(selectPortal)
    audit.selectOpens++
    selectPortal.querySelectorAll('.ud__select__list__item').forEach(option => option.addEventListener('click', () => {
      displaySelectItem(selector, clean(option.textContent))
      removeSelectPortal()
      validateField(field)
    }))
  }

  function openSchool(field, input) {
    removeSelectPortal(); schoolPortal?.remove(); schoolPortal = null; removeDateOverlay(); removeYearOverlay()
    const query = clean(input.value)
    if (!query) return
    const matches = SCHOOLS.filter(school => school.includes(query))
    if (!matches.length) return
    schoolPortal = document.createElement('div')
    schoolPortal.className = 'ud__select__dropdown ud__select__dropdown-placement-bottomLeft'
    schoolPortal.innerHTML = `<div><div class="ud__select__list"><div class="ud__select__list__menu"><div class="rc-virtual-list"><div class="rc-virtual-list-holder" style="max-height:240px;overflow-y:auto"><div class="rc-virtual-list-holder-inner">${matches.map(label => `<div><div class="ud__select__list__item" data-school="${escapeHtml(label)}"><div class="ud__select__list__item__content"><span><span>${escapeHtml(label)}</span></span></div></div></div>`).join('')}</div></div></div></div></div></div>`
    document.body.appendChild(schoolPortal)
    markPortal(schoolPortal)
    audit.selectOpens++
    schoolPortal.querySelectorAll('.ud__select__list__item').forEach(option => option.addEventListener('click', () => {
      input.value = clean(option.textContent)
      input.dispatchEvent(new Event('change', { bubbles: true }))
      schoolPortal?.remove(); schoolPortal = null
      validateField(field)
    }))
  }

  function renderDateOverlay() {
    if (!dateState) return
    document.querySelectorAll('[data-kind="date-range"]').forEach(node => node.remove())
    const { input, year, view, decadeStart } = dateState
    const overlay = document.createElement('div')
    overlay.className = 'ud__dropdown ud__dropdown-placement-bottomLeft'
    overlay.dataset.kind = 'date-range'
    const headerText = view === 'month' ? `${year}年` : `${decadeStart} - ${decadeStart + 19}年`
    const cells = view === 'month'
      ? Array.from({ length: 12 }, (_, index) => `<div class="ud__picker__cell ud__picker-month-panel-cell" data-month="${index + 1}">${String(index + 1).padStart(2, '0')}月</div>`)
      : Array.from({ length: 20 }, (_, index) => `<div class="ud__picker__cell ud__picker-year-panel-cell" data-year="${decadeStart + index}">${decadeStart + index}</div>`)
    const rows = []
    for (let index = 0; index < cells.length; index += 3) rows.push(`<div class="ud__picker-panel-body-row">${cells.slice(index, index + 3).join('')}</div>`)
    overlay.innerHTML = `<div class="throne-biz-date-range-picker-panel"><div class="ud__picker-date-panel"><div class="ud__picker-panel-header"><div class="ud__picker-panel-header-inner"><div class="ud__picker-panel-header-content"><span class="ud__picker-panel-header-btn">${headerText}</span>${view === 'month' ? '<button type="button" class="ud__button ud__picker-panel-header-icon ud__picker-panel-header-collapse"><svg width="16" height="16" data-icon="DownBoldOutlined"></svg></button>' : ''}</div><button type="button" class="ud__button ud__picker-panel-header-icon" data-nav="prev"><svg width="16" height="16" data-icon="LeftBoldOutlined"></svg></button><button type="button" class="ud__button ud__picker-panel-header-icon" data-nav="next"><svg width="16" height="16" data-icon="RightBoldOutlined"></svg></button></div></div><div class="ud__picker-panel-body">${rows.join('')}</div></div></div></div>`
    document.body.appendChild(overlay)
    markPortal(overlay)
    overlay.querySelector('.ud__picker-panel-header-btn')?.addEventListener('click', () => {
      if (!dateState) return
      dateState.view = dateState.view === 'month' ? 'year' : 'month'
      if (dateState.view === 'year') dateState.decadeStart = Math.floor(dateState.year / 20) * 20
      renderDateOverlay()
    })
    overlay.querySelector('[data-nav="prev"]')?.addEventListener('click', () => {
      if (!dateState) return
      if (dateState.view === 'year') dateState.decadeStart -= 20; else dateState.year--
      renderDateOverlay()
    })
    overlay.querySelector('[data-nav="next"]')?.addEventListener('click', () => {
      if (!dateState) return
      if (dateState.view === 'year') dateState.decadeStart += 20; else dateState.year++
      renderDateOverlay()
    })
    overlay.querySelectorAll('.ud__picker-year-panel-cell').forEach(cell => cell.addEventListener('click', () => {
      if (!dateState) return
      dateState.year = Number(cell.dataset.year)
      dateState.view = 'month'
      renderDateOverlay()
    }))
    overlay.querySelectorAll('.ud__picker-month-panel-cell').forEach(cell => cell.addEventListener('click', () => {
      if (!dateState) return
      input.value = `${dateState.year}-${String(cell.dataset.month).padStart(2, '0')}`
      input.dispatchEvent(new Event('input', { bubbles: true }))
      input.dispatchEvent(new Event('change', { bubbles: true }))
      const clear = input.closest('.ud__input')?.querySelector('.ud__input__clear-icon')
      if (clear) clear.style.opacity = '1'
      removeDateOverlay()
      validateField(input.closest('.ud-formily-item'))
    }))
  }

  function openDate(input) {
    closeAllPortals()
    const root = input.closest('.throne-biz-date-range-picker-wrapper')
    root?.querySelectorAll('.throne-biz-date-range-picker-input').forEach(node => node.classList.add('ud__dropdown-open'))
    const existing = input.value.match(/^(\d{4})-\d{2}$/)
    dateState = { input, year: existing ? Number(existing[1]) : 2026, view: 'month', decadeStart: 2020 }
    renderDateOverlay()
    audit.datePickerOpens++
  }

  function renderYearOverlay() {
    if (!yearState) return
    document.querySelectorAll('[data-kind="year-picker"]').forEach(node => node.remove())
    const { decadeStart } = yearState
    const cells = Array.from({ length: 20 }, (_, index) => `<div class="ud__picker__cell ud__picker-year-panel-cell" data-year="${decadeStart + index}">${decadeStart + index}</div>`)
    const rows = []
    for (let index = 0; index < cells.length; index += 4) rows.push(`<div class="ud__picker-panel-body-row">${cells.slice(index, index + 4).join('')}</div>`)
    const overlay = document.createElement('div')
    overlay.className = 'ud__picker ud__picker-dropdown ud__picker-placement-bottomLeft'
    overlay.dataset.kind = 'year-picker'
    overlay.innerHTML = `<div class="ud__picker-panel-header"><div class="ud__picker-panel-header-inner"><span class="ud__picker-panel-header-btn">${decadeStart} - ${decadeStart + 19}年</span><button type="button" class="ud__button ud__picker-panel-header-icon" data-nav="prev"><svg width="16" height="16" data-icon="LeftBoldOutlined"></svg></button><button type="button" class="ud__button ud__picker-panel-header-icon" data-nav="next"><svg width="16" height="16" data-icon="RightBoldOutlined"></svg></button></div></div><div class="ud__picker-panel-body">${rows.join('')}</div>`
    document.body.appendChild(overlay)
    markPortal(overlay)
    overlay.querySelector('[data-nav="prev"]').addEventListener('click', () => { yearState.decadeStart -= 20; renderYearOverlay() })
    overlay.querySelector('[data-nav="next"]').addEventListener('click', () => { yearState.decadeStart += 20; renderYearOverlay() })
    overlay.querySelectorAll('.ud__picker-year-panel-cell').forEach(cell => cell.addEventListener('click', () => {
      if (!yearState) return
      yearState.input.value = cell.dataset.year
      yearState.input.dispatchEvent(new Event('input', { bubbles: true }))
      yearState.input.dispatchEvent(new Event('change', { bubbles: true }))
      const item = yearState.input.closest('.ud-formily-item')
      removeYearOverlay()
      validateField(item)
    }))
  }

  function openYear(input) {
    closeAllPortals()
    const parsed = Number(input.value)
    const decadeStart = Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed / 20) * 20 : 2020
    yearState = { input, decadeStart }
    renderYearOverlay()
    audit.yearPickerOpens++
  }

  const app = document.querySelector('#feishu-ud-app')
  app.innerHTML = [
    moduleHtml('申请信息', `<div class="register-form-group-wrapper">
      ${item('code_type', '推荐方式', `<div class="ud__radio-group">${['无', '内推', '大使推荐'].map((label, index) => `<label class="ud__radio__wrapper ${index === 0 ? 'ud__radio__wrapper--checked' : ''}"><span class="ud__radio"><input class="ud__radio__input" type="radio" role="radio" name="code_type" aria-checked="${index === 0}" ${index === 0 ? 'checked' : ''}></span><span class="ud__radio__label-content">${label}</span></label>`).join('')}</div>`, { required: true })}
      ${item('application_preferred_city_list', '意向城市', `<div class="city-only-read__b989d9">深圳</div>`, { required: true })}
    </div>`),
    moduleHtml('简历', `<div class="register-form-group-wrapper">${item('attachment_resume', '简历附件', fileControl('resume'), { required: true })}</div>`, 'applyFormModuleWrapper-require'),
    moduleHtml('基本信息', `<div class="register-form-group-wrapper">
      ${item('name', '姓名', textControl('name'), { required: true })}
      ${item('mobile', '手机号码', `<div class="wrapper__5ac24b">TEST_MOBILE</div>`, { required: true })}
      ${item('email', '邮箱', textControl('email'), { required: true })}
      ${item('gender', '性别', selectControl('gender'), { required: true })}
      ${item('7129335905970473223', '招聘信息来源（请选择你首次获知安克创新校招信息的平台）', selectControl('7129335905970473223'), { required: true })}
      ${item('7130197739472898318', '校招志愿是否服从调配', selectControl('7130197739472898318'), { required: true })}
      ${item('7551710790925044006', '您是否接受全球范围的工作派遣？', selectControl('7551710790925044006'), { required: true })}
    </div>`),
    repeatableModule('education'),
    repeatableModule('internships'),
    repeatableModule('projects'),
    repeatableModule('awards'),
    repeatableModule('entrepreneurship'),
    repeatableModule('portfolio'),
  ].join('')
  for (const key of Object.keys(repeatables)) renderInitialList(key)

  function fieldValue(item) {
    if (item.querySelector('.throne-biz-date-range-picker-wrapper')) {
      const inputs = [...item.querySelectorAll('.throne-biz-date-range-picker-input input.ud__native-input')]
      if (inputs.every(input => clean(input.value))) return 'complete'
      return inputs.some(input => clean(input.value)) ? 'partial' : ''
    }
    if (item.querySelector('.ud__picker')) return clean(item.querySelector('input')?.value)
    const school = item.querySelector('.ud__select .ud__input input.ud__native-input')
    if (school) return clean(school.value)
    if (item.querySelector('.ud__select__selector')) return clean(item.querySelector('.ud__select__selector__selectItem')?.textContent)
    if (item.querySelector('.ud__radio-group')) return clean(item.querySelector('.ud__radio__wrapper--checked .ud__radio__label-content')?.textContent)
    const textarea = item.querySelector('textarea')
    if (textarea) return textarea.value
    const input = item.querySelector('input.ud__native-input')
    if (input) return input.value.trim()
    return clean(item.querySelector('.city-only-read__b989d9,.wrapper__5ac24b')?.textContent)
  }

  function setFieldError(item, message) {
    item.classList.toggle('ud-formily-item-error', !!message)
    item.querySelector('.ud__input')?.classList.toggle('ud__input--error', !!message)
    item.querySelector('.ud__select__selector')?.classList.toggle('ud__select__selector-error', !!message)
    item.querySelector('.throne-biz-date-range-picker-wrapper')?.classList.toggle('throne-biz-date-range-picker-error', !!message)
    let help = item.querySelector('.ud-formily-item-error-help')
    if (!message) { help?.remove(); return }
    if (!help) {
      help = document.createElement('div')
      help.className = 'ud-formily-item-error-help ud-formily-item-help'
      item.querySelector('.ud-formily-item-control-content')?.appendChild(help)
    }
    help.textContent = message
  }

  function validateField(item) {
    if (!item?.classList.contains('ud-formily-item') || item.querySelector('input[type=file]')) return
    const label = clean(item.querySelector(':scope > .ud-formily-item-label label')?.textContent)
    const required = !!item.querySelector(':scope > .ud-formily-item-label .ud-formily-item-asterisk')
    const value = fieldValue(item)
    if (label === '邮箱' && value && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return setFieldError(item, '请输入正确的邮箱')
    if (value === 'partial') return setFieldError(item, '请填写完整时间')
    setFieldError(item, required && !value ? `${label}为必填` : null)
  }

  document.addEventListener('change', event => {
    const target = event.target
    if (target instanceof HTMLInputElement && target.type === 'radio' && target.closest('.ud__radio-group')) {
      const group = target.closest('.ud__radio-group')
      group.querySelectorAll('.ud__radio__wrapper').forEach(wrapper => {
        const input = wrapper.querySelector('input[type="radio"]')
        const checked = wrapper.contains(target)
        wrapper.classList.toggle('ud__radio__wrapper--checked', checked)
        input?.setAttribute('aria-checked', String(checked))
      })
      validateField(target.closest('.ud-formily-item'))
    }
    if (target instanceof HTMLInputElement && target.type === 'file') audit.uploads++
  }, true)

  document.addEventListener('input', event => {
    const target = event.target
    if (!(target instanceof HTMLInputElement) || !target.classList.contains('ud__native-input')) return
    const root = target.closest('.ud__select')
    if (root && !root.querySelector('.ud__select__selector') && target.closest('.ud__input')) openSchool(root.closest('.ud-formily-item'), target)
    if (target.closest('.throne-biz-date-range-picker-input')) {
      const clear = target.closest('.ud__input')?.querySelector('.ud__input__clear-icon')
      if (clear) clear.style.opacity = target.value ? '1' : '0'
    }
    const item = target.closest('.ud-formily-item')
    if (item?.classList.contains('ud-formily-item-error')) validateField(item)
  })

  document.addEventListener('click', event => {
    const target = event.target
    if (!(target instanceof Element)) return
    const radioWrapper = target.closest('.ud__radio__wrapper')
    if (radioWrapper) {
      const input = radioWrapper.querySelector('input[type="radio"]')
      if (input) { input.checked = true; input.dispatchEvent(new Event('change', { bubbles: true })) }
      return
    }
    if (target.closest('.apply-form-array-card-add-float-right__1d6856,[data-action="add"]')) {
      event.preventDefault(); event.stopPropagation()
      const button = target.closest('[data-array-key]')
      audit.addClicks++
      addRecord(button.getAttribute('data-array-key'))
      return
    }
    if (target.closest('[data-action="delete"],.apply-form-array-card-delete__1d6856')) {
      event.preventDefault(); event.stopPropagation()
      audit.deleteClicks++
      return
    }
    if (target.closest('.ud__select__list__item')) return
    const selector = target.closest('.ud__select__selector')
    if (selector) {
      const field = selector.closest('.ud-formily-item')
      if (field && field.querySelector('.ud__select')) openSelect(field, selector)
      return
    }
    const dateInput = target.closest('.throne-biz-date-range-picker-input input.ud__native-input')
    if (dateInput) { openDate(dateInput); return }
    const yearInput = target.closest('.ud__picker input.ud__picker-input')
    if (yearInput) { openYear(yearInput); return }
    if (target.closest('.ud__input__clear-icon')) {
      const input = target.closest('.ud__input')?.querySelector('input')
      if (input) {
        input.value = ''
        input.dispatchEvent(new Event('input', { bubbles: true }))
        input.dispatchEvent(new Event('change', { bubbles: true }))
        const icon = target.closest('.ud__input__clear-icon')
        if (icon) icon.style.opacity = '0'
        validateField(input.closest('.ud-formily-item'))
      }
      return
    }
    if (target.closest('.ud__picker-inputWrapper-clear')) {
      const input = target.closest('.ud__picker')?.querySelector('input')
      if (input) {
        input.value = ''
        input.dispatchEvent(new Event('input', { bubbles: true }))
        input.dispatchEvent(new Event('change', { bubbles: true }))
        validateField(input.closest('.ud-formily-item'))
      }
      return
    }
    if (!target.closest('[data-kind="date-range"],[data-kind="year-picker"],.ud__select__dropdown,.ud__picker-dropdown')) closeAllPortals()
  }, true)

  document.addEventListener('focusout', event => {
    const item = event.target instanceof Element ? event.target.closest('.ud-formily-item') : null
    if (item) validateField(item)
  }, true)

  document.addEventListener('click', event => {
    const target = event.target instanceof Element ? event.target : null
    const button = target?.closest('button,[role="button"]')
    const text = clean(button?.textContent)
    if (button && /提交|投递/.test(text)) { audit.submits++; event.preventDefault(); event.stopImmediatePropagation() }
    else if (button && /保存/.test(text)) { audit.saves++; event.preventDefault(); event.stopImmediatePropagation() }
    else if (button && (/上传|选择文件/.test(text) || button.closest('[data-upload-kind]'))) { audit.uploads++; event.preventDefault(); event.stopImmediatePropagation() }
    else if (target?.closest('.atsx-checkbox-wrapper,a')) { audit.terms++; event.preventDefault(); event.stopImmediatePropagation() }
  }, true)

  document.addEventListener('keydown', event => { if (event.key === 'Escape') closeAllPortals() })
  window.addEventListener('beforeunload', event => { event.preventDefault(); event.returnValue = '' })
  window.FeishuUdFixtureReady = true
})()
