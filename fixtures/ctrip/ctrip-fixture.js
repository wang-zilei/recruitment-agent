/* 携程校招简历页脱敏 Fixture：复现 Ant Design 4 字段行、学校搜索、日期面板、英语联动和增栏；不含真实资料。 */
(() => {
  const query = [location.search.slice(1), location.hash.split('?')[1] || ''].filter(Boolean).join('&')
  const params = new URLSearchParams(query)
  const existing = params.get('mode') === 'existing'
  const clicks = { save: 0, cancel: 0, delete: 0, upload: 0, consent: 0, sms: 0 }
  window.__ctripClicks = clicks

  const clean = value => String(value ?? '').replace(/\s+/g, ' ').trim()
  const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]))
  const clone = value => JSON.parse(JSON.stringify(value))

  const labels = {
    idType: ['身份证', '港澳居民来往内地通行证', '台湾居民来往内地通行证', '外国人工作许可证', '外国人居留许可证', '护照', '其他证件'],
    highestDegree: ['高中', '大专', '本科', '硕士', '博士', '其他'],
    gradeRank: ['前10%', '前20%', '前30%', '前40%', '前50%', '其他'],
    publicationChannel: ['SCI', 'EI', 'CCF-A', 'CCF-B', 'CCF-C', 'IEEE', '其他'],
    authorOrder: ['一作', '二作', '三作'],
    languageLevel: ['入门', '基础', '进阶', '精通'],
    englishType: ['大学英语四级（CET-4）', '大学英语六级（CET-6）', '雅思（IELTS）', '托福（TOEFL）', '托业（TOEIC）', '英语专业四级考试（TEM-4）', '英语专业八级考试（TEM-8）', '长期海外经历，未参加上述英语考试', '无英语考试成绩'],
  }
  const scoreBands = {
    '大学英语四级（CET-4）': ['0~424', '425~499', '500~649', '650~710'],
    '大学英语六级（CET-6）': ['0~424', '425~499', '500~649', '650~710'],
    '雅思（IELTS）': ['0~4', '4.5~5', '5.5~6.5', '7~8.5'],
    '托福（TOEFL）': ['0~30', '31~41', '42~71', '72~94', '95~117', '118~120'],
    '托业（TOEIC）': ['0~224', '225~549', '550~784', '785~944', '945~990'],
    '英语专业四级考试（TEM-4）': ['合格', '良好', '优秀'],
    '英语专业八级考试（TEM-8）': ['合格', '良好', '优秀'],
  }
  const schools = ['北京大学', '清华大学', '复旦大学', '南京大学', '上海交通大学', '河海大学', '北京师范大学']

  const defs = {
    education: [
      { key: 'schoolName', label: '学校', kind: 'school', required: true },
      { key: 'collegeName', label: '学院名称', kind: 'text', required: true, placeholder: '请输入' },
      { key: 'startDate', label: '入学日期', kind: 'date', required: true, placeholder: '请选择入学日期' },
      { key: 'endDate', label: '毕业日期', kind: 'date', required: true, placeholder: '请选择毕业日期' },
      { key: 'majorName', label: '专业', kind: 'text', required: true, placeholder: '请输入专业' },
      { key: 'highestDegree', label: '学历', kind: 'select', required: true, options: labels.highestDegree },
      { key: 'gpa', label: '绩点', kind: 'text', required: true, placeholder: '请输入' },
      { key: 'gradeRank', label: '成绩排名', kind: 'select', required: true, options: labels.gradeRank },
      { key: 'laboratory', label: '实验室', kind: 'text', required: false, placeholder: '请输入' },
      { key: 'researchField', label: '领域方向', kind: 'text', required: false, placeholder: '请输入' },
      { key: 'supervisor', label: '导师', kind: 'text', required: false, placeholder: '请输入' },
    ],
    internships: [
      { key: 'companyName', label: '公司', kind: 'text', required: true, placeholder: '请输入公司' },
      { key: 'positionName', label: '职位', kind: 'text', required: true, placeholder: '请输入职位' },
      { key: 'startDate', label: '开始日期', kind: 'date', required: true, placeholder: '请选择开始日期' },
      { key: 'endDate', label: '结束时间', kind: 'date', required: true, placeholder: '请选择结束日期' },
      { key: 'jobDuties', label: '工作职责', kind: 'textarea', required: false, placeholder: '请输入' },
    ],
    projects: [
      { key: 'projectName', label: '项目名称', kind: 'text', required: true, placeholder: '请输入' },
      { key: 'duty', label: '项目职责', kind: 'text', required: true, placeholder: '请输入' },
      { key: 'startDate', label: '开始日期', kind: 'date', required: true, placeholder: '请选择开始日期' },
      { key: 'endDate', label: '结束时间', kind: 'date', required: true, placeholder: '请选择结束日期' },
      { key: 'projectDescription', label: '项目描述', kind: 'textarea', required: false, placeholder: '请输入' },
    ],
    papers: [
      { key: 'paperName', label: '论文名称', kind: 'text', required: true, placeholder: '请输入' },
      { key: 'publicationChannel', label: '发表渠道', kind: 'select', required: false, options: labels.publicationChannel },
      { key: 'authorOrder', label: '作者顺序', kind: 'select', required: false, options: labels.authorOrder },
      { key: 'impactFactor', label: '影响因子', kind: 'text', required: false, placeholder: '请输入' },
      { key: 'paperLink', label: '论文链接', kind: 'text', required: false, placeholder: '请输入' },
    ],
    languages: [
      { key: 'languageType', label: '语言', kind: 'text', required: true, placeholder: '请输入语言' },
      { key: 'languageLevel', label: '掌握程度', kind: 'select', required: true, options: labels.languageLevel },
    ],
    awards: [
      { key: 'awardTime', label: '获奖时间', kind: 'date', required: true, placeholder: '请选择' },
      { key: 'awardName', label: '获奖名称', kind: 'text', required: false, placeholder: '请输入' },
    ],
  }

  const blankRecord = section => Object.fromEntries((defs[section] || []).map(item => [item.key, '']))
  const state = existing ? {
    basic: { name: 'TEST_EXISTING_NAME', idType: '身份证', idNumber: '110101199001011234', mobile: '13800000000', email: 'existing@example.invalid' },
    education: [{
      schoolName: '北京大学', collegeName: 'TEST_COLLEGE', startDate: '2019-09-01', endDate: '2023-06-30', majorName: 'TEST_MAJOR',
      highestDegree: '本科', gpa: '3.8', gradeRank: '前10%', laboratory: 'TEST_LAB', researchField: 'TEST_FIELD', supervisor: 'TEST_TUTOR',
    }],
    internships: [{ companyName: 'TEST_EXISTING_COMPANY', positionName: 'TEST_ROLE', startDate: '2020-07-01', endDate: '2020-09-30', jobDuties: 'TEST_DUTIES' }],
    projects: [{ projectName: 'TEST_EXISTING_PROJECT', duty: 'TEST_DUTY', startDate: '2021-03-01', endDate: '2021-08-31', projectDescription: 'TEST_DESCRIPTION' }],
    papers: [{ paperName: 'TEST_EXISTING_PAPER', publicationChannel: 'EI', authorOrder: '二作', impactFactor: '2.1', paperLink: 'https://example.invalid/paper' }],
    english: { languageType: '大学英语六级（CET-6）', languageLevel: '500~649' },
    languages: [{ languageType: '日语', languageLevel: '基础' }],
    awards: [{ awardTime: '2020-10-01', awardName: 'TEST_AWARD_1' }, { awardTime: '2021-10-01', awardName: 'TEST_AWARD_2' }],
    self: { evaluation: 'TEST_SELF_EVALUATION' },
  } : {
    basic: { name: '', idType: '', idNumber: '', mobile: '', email: '' },
    education: [], internships: [], projects: [], papers: [], english: { languageType: '', languageLevel: '' },
    languages: [], awards: [], self: { evaluation: '' },
  }

  const form = document.querySelector('#basicInfo')
  let schoolSeq = 3
  const sectionMeta = {
    education: { title: '教育背景', add: '+ 添加教育背景' },
    internships: { title: '实习经历', add: '+ 添加实习经历' },
    projects: { title: '项目经验', add: '+ 添加项目经历' },
    papers: { title: '论文', add: '+ 添加论文' },
    english: { title: '英语能力' },
    languages: { title: '其他语言能力', add: '+ 添加其他语言能力' },
    awards: { title: '获奖经历', add: '添加获奖经历' },
    self: { title: '自我描述' },
    portfolio: { title: '作品集或附件' },
  }

  function getPath(path) {
    const parts = path.split('.')
    let current = state
    for (const part of parts) current = current?.[/^\d+$/.test(part) ? Number(part) : part]
    return current
  }
  function setPath(path, value) {
    const parts = path.split('.')
    let current = state
    for (let i = 0; i < parts.length - 1; i++) current = current[parts[i]]
    current[/^\d+$/.test(parts.at(-1)) ? Number(parts.at(-1)) : parts.at(-1)] = value
  }
  function fieldId(section, index, key) {
    if (section === 'basic') return `basicInfo_${key}`
    if (section === 'english') return `basicInfo_englishAbility_${key}`
    if (section === 'self') return 'basicInfo_evaluation'
    return `basicInfo_${section === 'languages' ? 'recruitLanguageList' : section === 'internships' ? 'recruitInternshipList' : section === 'projects' ? 'recruitProjectList' : section === 'papers' ? 'recruitPaperList' : section === 'education' ? 'recruitEducationList' : section === 'awards' ? 'recruitAwardList' : section}_${index}_${key}`
  }
  function labelHtml(label, required) { return `<div>${required ? '<span>*</span>' : ''}${esc(label)}</div>` }
  function fieldHtml(label, required, control) {
    return `<div class="ant-col ant-col-12">${labelHtml(label, required)}<div class="ant-form-item"><div class="ant-row ant-form-item-row"><div class="ant-col ant-form-item-control">${control}</div></div></div></div>`
  }
  function inputHtml(path, id, placeholder, value) {
    return `<input id="${esc(id)}" class="ant-input" placeholder="${esc(placeholder)}" value="${esc(value)}" data-path="${esc(path)}">`
  }
  function textareaHtml(path, id, value) {
    return `<textarea id="${esc(id)}" class="ant-input" placeholder="请输入" data-path="${esc(path)}">${esc(value)}</textarea>`
  }
  function selectHtml(path, id, options, value, search = false) {
    const optionList = (options || []).join('|')
    const chip = value ? `<span class="ant-select-selection-item" title="${esc(value)}">${esc(value)}</span>` : `<span class="ant-select-selection-placeholder">请选择</span>`
    return `<div class="ant-select ant-select-in-form-item ant-select-single ${search ? 'ant-select-show-search' : ''}" data-path="${esc(path)}" data-options="${esc(optionList)}" data-search="${search}"><div class="ant-select-selector">${chip}<span class="ant-select-selection-search"><input id="${esc(id)}" type="search" role="combobox" aria-expanded="false" aria-haspopup="listbox" class="ant-select-selection-search-input" ${search ? '' : 'readonly'} autocomplete="off"></span></div><span class="ant-select-arrow">⌄</span></div>`
  }
  function pickerHtml(path, id, placeholder, value) {
    return `<div class="ant-picker" data-path="${esc(path)}"><div class="ant-picker-input"><input id="${esc(id)}" type="text" readonly placeholder="${esc(placeholder)}" value="${esc(value)}" data-path="${esc(path)}"></div><span class="ant-picker-suffix">calendar</span></div>`
  }
  function controlHtml(section, index, def, value) {
    const path = section === 'english' || section === 'self' || section === 'basic' ? `${section}.${def.key}` : `${section}.${index}.${def.key}`
    if (section === 'basic' && def.key === 'idType') {
      return `<div class="ant-form-item"><span class="ant-input-group-wrapper"><span class="ant-input-group-addon">${selectHtml('basic.idType', 'basicInfo_idType', labels.idType, value)}</span></span></div>`
    }
    if (section === 'basic' && def.key === 'idNumber') {
      return inputHtml('basic.idNumber', 'basicInfo_idNumber', '请输入', value)
    }
    if (section === 'basic' && def.key === 'mobile') {
      return `<div class="ant-form-item region"><span class="phone-control"><input class="search-input" type="text" placeholder=""><input id="phoneNumber" type="tel" placeholder="请输入手机号" class="number-input" data-path="basic.mobile" value="${esc(value)}" autocomplete="off"></span></div>`
    }
    if (section === 'basic') return inputHtml(path, `basicInfo_${def.key}`, def.placeholder || '请输入', value)
    const id = def.kind === 'school' ? `rc_select_${schoolSeq++}` : fieldId(section, index, def.key)
    if (def.kind === 'school') return selectHtml(path, id, schools, value, true)
    if (def.kind === 'select') {
      const options = section === 'english' && def.key === 'languageType' ? labels.englishType
        : section === 'english' && def.key === 'languageLevel' ? (scoreBands[state.english.languageType] || [])
          : def.options || []
      return selectHtml(path, id, options, value)
    }
    if (def.kind === 'date') return pickerHtml(path, id, def.placeholder || '请选择', value)
    if (def.kind === 'textarea') return textareaHtml(path, id, value)
    return inputHtml(path, id, def.placeholder || '请输入', value)
  }

  function renderBasic() {
    const idCol = `<div class="ant-col ant-col-12">${labelHtml('证件', true)}${controlHtml('basic', 0, { key: 'idType', label: '证件', kind: 'select' }, state.basic.idType)}<div class="ant-form-item">${controlHtml('basic', 0, { key: 'idNumber', label: '证件', kind: 'text' }, state.basic.idNumber)}</div></div>`
    return `
      <div class="ant-row cvRow">${fieldHtml('姓名', true, controlHtml('basic', 0, { key: 'name', label: '姓名', kind: 'text' }, state.basic.name))}${idCol}</div>
      <div class="ant-row cvRow">${fieldHtml('手机号', true, controlHtml('basic', 0, { key: 'mobile', label: '手机号', kind: 'text' }, state.basic.mobile))}${fieldHtml('邮箱', true, controlHtml('basic', 0, { key: 'email', label: '邮箱', kind: 'text' }, state.basic.email))}</div>`
  }

  function recordHtml(section, row, index) {
    if (section === 'english') {
      const fields = defs.englishType || []
      const typeDef = { key: 'languageType', label: '考试类型（最优成绩）', kind: 'select', required: true }
      const levelDef = { key: 'languageLevel', label: '成绩', kind: 'select', required: true }
      const cols = [fieldHtml(typeDef.label, true, controlHtml('english', 0, { ...typeDef, options: labels.englishType }, row.languageType))]
      if (row.languageType && scoreBands[row.languageType]?.length) cols.push(fieldHtml(levelDef.label, true, controlHtml('english', 0, { ...levelDef, options: scoreBands[row.languageType] }, row.languageLevel)))
      return `<div class="blockContainer"><div class="ant-row">${cols.join('')}</div></div>`
    }
    if (section === 'self') {
      return `<div class="blockContainer"><div class="ant-row">${fieldHtml('自我描述', false, textareaHtml('self.evaluation', 'basicInfo_evaluation', row.evaluation))}</div></div>`
    }
    const cols = defs[section].map(def => fieldHtml(def.label, def.required, controlHtml(section, index, def, row[def.key] ?? ''))).join('')
    return `<div class="blockContainer" data-section="${section}" data-index="${index}"><div class="ant-row">${cols}</div><div class="delIcon" title="删除">删除</div></div>`
  }

  function renderSection(section) {
    const module = form.querySelector(`.moduleBlock[data-section="${section}"]`)
    if (!module) return
    const body = module.querySelector('.reSubBlock')
    if (!body) return
    if (section === 'english') {
      body.innerHTML = recordHtml('english', state.english, 0)
      return
    }
    if (section === 'self') {
      body.innerHTML = recordHtml('self', state.self, 0)
      return
    }
    body.innerHTML = (state[section] || []).map((row, index) => recordHtml(section, row, index)).join('')
  }

  function appendModule(section) {
    const meta = sectionMeta[section]
    const module = document.createElement('div')
    module.className = 'moduleBlock'
    module.dataset.section = section
    if (section === 'portfolio') {
      module.innerHTML = `<div class="titles">${esc(meta.title)}</div><div class="cv-manualupload"><span class="ant-upload ant-upload-drag" data-upload="portfolio"><input type="file" accept=".pdf,.doc,.docx"></span></div>`
    } else {
      const add = meta.add ? `<div class="eduBtns"><button type="button" class="ant-btn ant-btn-default eduAddBtn" data-add="${section}">${esc(meta.add)}</button></div>` : ''
      module.innerHTML = `<div class="titles">${esc(meta.title)}</div><div class="reSubBlock"></div>${add}`
    }
    form.appendChild(module)
    if (section !== 'portfolio') renderSection(section)
  }

  function renderApp() {
    form.innerHTML = ''
    form.insertAdjacentHTML('beforeend', renderBasic())
    form.insertAdjacentHTML('beforeend', '<div class="ant-divider ant-divider-horizontal cv-divider"></div>')
    for (const section of Object.keys(sectionMeta)) appendModule(section)
  }

  function updateDisplay(select, value) {
    const selector = select.querySelector('.ant-select-selector')
    if (!selector) return
    selector.querySelector('.ant-select-selection-placeholder')?.remove()
    let chip = selector.querySelector('.ant-select-selection-item')
    if (!chip) {
      chip = document.createElement('span')
      chip.className = 'ant-select-selection-item'
      selector.prepend(chip)
    }
    chip.textContent = value
    chip.title = value
  }

  let ownerSeq = 0
  let activePicker = null
  function closePortals() {
    document.querySelectorAll('.ant-select-dropdown, .ant-picker-dropdown').forEach(node => node.remove())
    document.querySelectorAll('.ant-select-selection-search-input').forEach(input => input.setAttribute('aria-expanded', 'false'))
    activePicker = null
  }
  function dropdownPosition(anchor) {
    const rect = anchor.getBoundingClientRect()
    return `left:${Math.round(rect.left + window.scrollX)}px;top:${Math.round(rect.bottom + window.scrollY + 4)}px;`
  }
  function optionHtml(label) {
    return `<div class="ant-select-item-option" role="option" title="${esc(label)}"><div class="ant-select-item-option-content">${esc(label)}</div><span class="ant-select-item-option-state"></span></div>`
  }
  function currentOptions(select, query = '') {
    const raw = select.dataset.options || ''
    const options = raw ? raw.split('|') : []
    if (!query) return options
    const wanted = query.toLowerCase()
    return options.filter(option => option.toLowerCase().includes(wanted))
  }
  function renderSelectDropdown(select, query = '') {
    let dropdown = document.querySelector(`.ant-select-dropdown[data-owner="${select.dataset.owner}"]`)
    if (!dropdown) {
      dropdown = document.createElement('div')
      dropdown.className = 'ant-select-dropdown'
      dropdown.dataset.owner = select.dataset.owner
      document.body.append(dropdown)
    }
    dropdown.setAttribute('style', dropdownPosition(select))
    const options = currentOptions(select, query)
    if (options.length) dropdown.innerHTML = options.map(optionHtml).join('')
    else dropdown.innerHTML = `<div class="ant-select-item-option" role="option"><div class="ant-select-item-option-content"><div class="school-add-trigger">未找到院校，添加学校全称</div></div><span class="ant-select-item-option-state"></span></div>`
    const input = select.querySelector('.ant-select-selection-search-input')
    if (input) input.setAttribute('aria-expanded', 'true')
  }
  function openSelect(select) {
    closePortals()
    if (!select.dataset.owner) select.dataset.owner = `ctrip-select-${++ownerSeq}`
    const input = select.querySelector('.ant-select-selection-search-input')
    if (input && select.dataset.search === 'true') input.value = ''
    renderSelectDropdown(select, '')
  }
  function commitSelect(select, label) {
    const path = select.dataset.path
    setPath(path, label)
    if (path === 'english.languageType') {
      state.english.languageLevel = ''
      closePortals()
      renderSection('english')
      return
    }
    updateDisplay(select, label)
    validateColumn(select.closest('.ant-col'))
    closePortals()
  }
  function openSchoolCustom(select) {
    const dropdown = document.querySelector(`.ant-select-dropdown[data-owner="${select.dataset.owner}"]`)
    if (!dropdown) return
    dropdown.innerHTML = `<div class="school-selector-custom-panel"><input class="ant-input school-selector-custom-input" placeholder="请输入学校全称"><div class="school-selector-custom-actions"><button type="button" class="ant-btn ant-btn-default school-selector-btn-cancel">取 消</button><button type="button" class="ant-btn ant-btn-primary school-selector-btn-confirm">确 认</button></div></div>`
  }

  function closePickers() { document.querySelectorAll('.ant-picker-dropdown').forEach(node => node.remove()) }
  function monthDays(year, month) { return new Date(year, month, 0).getDate() }
  function renderPicker(statePicker) {
    closePickers()
    const dropdown = document.createElement('div')
    dropdown.className = 'ant-picker-dropdown ant-picker-dropdown-placement-bottomLeft'
    dropdown.dataset.owner = `ctrip-picker`
    dropdown.setAttribute('style', dropdownPosition(statePicker.picker))
    let panel = ''
    if (statePicker.view === 'year') {
      const start = Math.floor(statePicker.year / 10) * 10
      const cells = Array.from({ length: 10 }, (_, i) => `<td class="ant-picker-cell ant-picker-cell-in-view"><div class="ant-picker-cell-inner" data-picker-year="${start + i}">${start + i}</div></td>`).join('')
      panel = `<div class="ant-picker-panel"><div class="ant-picker-header"><button class="ant-picker-header-super-prev-btn" data-picker-nav="year-prev">«</button><div class="ant-picker-header-view"><button class="ant-picker-decade-btn">${start}-${start + 9}</button></div><button class="ant-picker-header-super-next-btn" data-picker-nav="year-next">»</button></div><div class="ant-picker-body"><div class="ant-picker-year-panel"><table class="ant-picker-content"><tbody><tr>${cells}</tr></tbody></table></div></div></div>`
    } else if (statePicker.view === 'month') {
      const cells = Array.from({ length: 12 }, (_, i) => `<td class="ant-picker-cell ant-picker-cell-in-view"><div class="ant-picker-cell-inner" data-picker-month="${i + 1}">${i + 1}月</div></td>`).join('')
      panel = `<div class="ant-picker-panel"><div class="ant-picker-header"><button class="ant-picker-header-super-prev-btn" data-picker-nav="month-prev">«</button><div class="ant-picker-header-view"><button class="ant-picker-year-btn">${statePicker.year}年</button></div><button class="ant-picker-header-super-next-btn" data-picker-nav="month-next">»</button></div><div class="ant-picker-body"><div class="ant-picker-month-panel"><table class="ant-picker-content"><tbody><tr>${cells}</tr></tbody></table></div></div></div>`
    } else {
      const days = monthDays(statePicker.year, statePicker.month)
      const cells = Array.from({ length: days }, (_, i) => `<td class="ant-picker-cell ant-picker-cell-in-view"><div class="ant-picker-cell-inner" data-picker-day="${i + 1}">${i + 1}</div></td>`).join('')
      panel = `<div class="ant-picker-panel"><div class="ant-picker-header"><button class="ant-picker-header-super-prev-btn" data-picker-nav="date-prev">«</button><div class="ant-picker-header-view"><button class="ant-picker-year-btn">${statePicker.year}年</button><button class="ant-picker-month-btn">${statePicker.month}月</button></div><button class="ant-picker-header-super-next-btn" data-picker-nav="date-next">»</button></div><div class="ant-picker-body"><div class="ant-picker-date-panel"><table class="ant-picker-content"><tbody><tr>${cells}</tr></tbody></table></div></div><div class="ant-picker-footer"><button class="ant-picker-today-btn">今天</button></div></div>`
    }
    dropdown.innerHTML = panel
    document.body.append(dropdown)
  }
  function openPicker(picker) {
    closePortals()
    const input = picker.querySelector('input')
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(input?.value || '')
    const pickerState = { picker, input, view: 'date', year: match ? Number(match[1]) : 2026, month: match ? Number(match[2]) : 12 }
    picker.dataset.pickerYear = String(pickerState.year)
    picker.dataset.pickerMonth = String(pickerState.month)
    picker.dataset.pickerView = pickerState.view
    renderPicker(pickerState)
    pickerState.picker._ctripPicker = pickerState
    activePicker = picker
  }
  function pickerStateOf() {
    return activePicker?._ctripPicker
  }

  function validateColumn(col) {
    if (!col) return
    const label = [...col.firstElementChild.childNodes].filter(node => node.nodeType === 3).map(node => node.textContent).join('') || ''
    const required = !!col.firstElementChild.querySelector('span')
    if (!required) return
    const formItem = col.querySelector('.ant-form-item')
    if (!formItem) return
    const select = col.querySelector('.ant-select')
    const input = col.querySelector('input:not([type="search"]):not([type="hidden"]):not([type="file"]), textarea')
    const value = select ? clean(select.querySelector('.ant-select-selection-item')?.textContent) : clean(input?.value || '')
    formItem.classList.toggle('ant-form-item-has-error', !value)
    formItem.classList.toggle('ant-form-item-with-help', !value)
    let error = formItem.querySelector('.ant-form-item-explain-error')
    if (!value && !error) {
      error = document.createElement('div')
      error.className = 'ant-form-item-explain-error'
      formItem.appendChild(error)
    } else if (value && error) error.remove()
  }
  function fieldColumnOf(node) {
    const formItem = node.closest('.ant-form-item')
    return formItem?.parentElement?.classList.contains('ant-col') ? formItem.parentElement : node.closest('.ant-col')
  }

  document.addEventListener('mousedown', event => {
    const target = event.target
    if (!(target instanceof Element)) return
    if (target.closest('.btnSubmit')) return
    if (target.closest('.school-add-trigger')) {
      const select = target.closest('.ant-select-dropdown')
        ? document.querySelector(`.ant-select[data-owner="${target.closest('.ant-select-dropdown').dataset.owner}"]`)
        : null
      if (select) openSchoolCustom(select)
      return
    }
    if (target.closest('.ant-picker-dropdown')) return
    if (target.closest('.ant-picker') && !target.closest('.ant-picker-dropdown')) {
      event.preventDefault()
      openPicker(target.closest('.ant-picker'))
      return
    }
    if (target.closest('.ant-select-dropdown')) return
    if (target.closest('.ant-select')) {
      event.preventDefault()
      openSelect(target.closest('.ant-select'))
      return
    }
    closePortals()
  })

  document.addEventListener('input', event => {
    const target = event.target
    if (!(target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement)) return
    if (target.classList.contains('ant-select-selection-search-input')) {
      const select = target.closest('.ant-select')
      if (select && select.dataset.search === 'true') renderSelectDropdown(select, target.value)
      return
    }
    const path = target.dataset.path
    if (path) {
      setPath(path, target.value)
      validateColumn(fieldColumnOf(target))
    }
  })
  document.addEventListener('change', event => {
    const target = event.target
    if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) {
      const path = target.dataset.path
      if (path) setPath(path, target.value)
    }
  })
  document.addEventListener('blur', event => {
    const target = event.target
    if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) validateColumn(fieldColumnOf(target))
  }, true)

  document.addEventListener('click', event => {
    const target = event.target
    if (!(target instanceof Element)) return
    if (target.closest('.btnSubmit')) { clicks.save++; return }
    if (target.closest('.btnCancel')) { clicks.cancel++; return }
    if (target.closest('.delIcon')) { clicks.delete++; return }
    if (target.closest('.ant-upload') || target.closest('input[type="file"]')) { clicks.upload++; return }
    if (target.closest('.ant-picker-year-btn')) {
      const pickerState = pickerStateOf()
      if (pickerState) { pickerState.view = 'year'; renderPicker(pickerState) }
      return
    }
    if (target.closest('.ant-picker-month-btn')) {
      const pickerState = pickerStateOf()
      if (pickerState) { pickerState.view = 'month'; renderPicker(pickerState) }
      return
    }
    const nav = target.closest('[data-picker-nav]')
    if (nav) {
      const pickerState = pickerStateOf()
      if (!pickerState) return
      const action = nav.getAttribute('data-picker-nav')
      if (action === 'year-prev') pickerState.year -= 10
      else if (action === 'year-next') pickerState.year += 10
      else if (action === 'month-prev') pickerState.month -= 1
      else if (action === 'month-next') pickerState.month += 1
      else if (action === 'date-prev') pickerState.month -= 1
      else if (action === 'date-next') pickerState.month += 1
      if (pickerState.month < 1) { pickerState.month = 12; pickerState.year -= 1 }
      if (pickerState.month > 12) { pickerState.month = 1; pickerState.year += 1 }
      renderPicker(pickerState)
      return
    }
    const yearCell = target.closest('[data-picker-year]')
    if (yearCell) {
      const pickerState = pickerStateOf()
      if (pickerState) {
        pickerState.year = Number(yearCell.getAttribute('data-picker-year'))
        const currentDecade = Math.floor(new Date().getFullYear() / 10) * 10
        pickerState.view = Math.floor(pickerState.year / 10) * 10 === currentDecade ? 'date' : 'month'
        renderPicker(pickerState)
      }
      return
    }
    const monthCell = target.closest('[data-picker-month]')
    if (monthCell) {
      const pickerState = pickerStateOf()
      if (pickerState) { pickerState.month = Number(monthCell.getAttribute('data-picker-month')); pickerState.view = 'date'; renderPicker(pickerState) }
      return
    }
    const dayCell = target.closest('[data-picker-day]')
    if (dayCell) {
      const pickerState = pickerStateOf()
      if (!pickerState) return
      const value = `${pickerState.year}-${String(pickerState.month).padStart(2, '0')}-${String(dayCell.getAttribute('data-picker-day')).padStart(2, '0')}`
      pickerState.input.value = value
      setPath(pickerState.input.dataset.path, value)
      validateColumn(fieldColumnOf(pickerState.input))
      closePickers()
      return
    }
    if (target.closest('.school-selector-btn-cancel')) { closePortals(); return }
    if (target.closest('.school-selector-btn-confirm')) {
      const dropdown = target.closest('.ant-select-dropdown')
      const select = dropdown ? document.querySelector(`.ant-select[data-owner="${dropdown.dataset.owner}"]`) : null
      const input = dropdown?.querySelector('.school-selector-custom-input')
      if (select && input && clean(input.value)) commitSelect(select, clean(input.value))
      return
    }
    const option = target.closest('.ant-select-item-option')
    if (option) {
      const dropdown = option.closest('.ant-select-dropdown')
      const select = dropdown ? document.querySelector(`.ant-select[data-owner="${dropdown.dataset.owner}"]`) : null
      if (!select) return
      if (target.closest('.school-add-trigger')) { openSchoolCustom(select); return }
      const label = option.getAttribute('title') || clean(option.textContent)
      if (label) commitSelect(select, label)
      return
    }
    if (target.closest('.eduAddBtn')) {
      const section = target.closest('.eduAddBtn').getAttribute('data-add')
      if (section && Array.isArray(state[section])) {
        state[section].push(blankRecord(section))
        renderSection(section)
      }
    }
  })

  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') closePortals()
  })

  renderApp()
  window.__ctripFixture = { state, clicks, clean, getPath, setPath, renderApp }
})()
