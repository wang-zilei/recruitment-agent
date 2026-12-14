/* 脱敏 Fixture 行为模拟：只复现真实页面已取证的结构与交互结论，不含任何真实候选人资料。 */
(function () {
  var STATIC_OPTIONS = {
    nationality: ['中国大陆', '中国香港', '中国澳门', '中国台湾', '外籍'],
    'topDegree': ['本科', '硕士', '博士', '博士后', '其他', '大专', '中专', '高中'],
    'hasNationalScholarship': ['是', '否'],
    'isExchangeStudent': ['是', '否'],
    'level': ['CCF-A', 'CCF-B', 'CCF-C', 'SCI-一区', 'SCI-二区', 'SCI-三区', 'SCI-四区', 'EI', '其他', '无'],
    'isMainAuthor': ['一作/共一', '二作', '通讯作者', '其他'],
    'isMainPaper': ['是', '否'],
    'language': ['英语', '德语', '法语', '普通话', '韩语', '意大利语', '西班牙语', '俄语', '葡萄牙语', '日语', '越南语', '阿拉伯语', '印地语', '马来语', '土耳其语', '波斯语'],
    'languageRank': ['入门', '一般', '熟练', '精通'],
    informationSource: ['招聘官网', '内部推荐', '集团招聘微信公众号', '学校就业微信公众号', '学校就业网/BBS', '学校线上/线下招聘会', '线下活动', '海外中国学生学者联盟', '牛客网', '领英', '小红书', '脉脉', '知乎', 'B站', '抖音', 'Sinojobs', 'LockinU', 'Offershow', '力扣', '超级简历'],
    mobile: ['+86', '+852', '+853', '+886', '+1'],
    'majorCategory': ['哲学类', '经济学类', '财政学类', '金融学类', '经济与贸易类', '法学类', '政治学类', '社会学类', '民族学类', '马克思主义理论类', '公安学类', '教育学类', '体育学类', '中国语言文学类', '外国语言文学类', '新闻传播学类', '历史学类', '数学类', '物理学类', '化学类', '天文学类', '地理科学类', '大气科学类', '海洋科学类', '地球物理学类', '地质学类', '生物科学类', '心理学类', '统计学类', '力学类', '机械类', '仪器类', '材料类', '能源动力类', '电气类', '电子信息类', '自动化类', '计算机类', '土木类', '水利类', '测绘类', '化工与制药类', '地质类', '矿业类', '纺织类', '轻工类', '交通运输类', '海洋工程类', '航空航天类', '兵器类', '核工程类', '农业工程类', '林业工程类', '环境科学与工程类', '生物医学工程类', '食品科学与工程类', '建筑类', '安全科学与工程类', '生物工程类', '公安技术类', '交叉工程类', '植物生产类', '自然保护与环境生态类', '动物生产类', '动物医学类', '林学类', '水产类', '草学类', '基础医学类', '临床医学类', '口腔医学类', '公共卫生与预防医学类', '中医学类', '中西医结合类', '药学类', '中药学类', '法医学类', '医学技术类', '护理学类', '管理科学与工程类', '工商管理类', '农业经济管理类', '公共管理类', '图书情报与档案管理类', '物流管理与工程类', '工业工程类', '电子商务类', '旅游管理类', '艺术学理论类', '音乐与舞蹈学类', '戏剧与影视学类', '美术学类', '设计学类', '其他']
  };
  var REMOTE_OPTIONS = {
    school: ['清华大学', '国立清华大学', '北京大学', '浙江大学', '上海交通大学'],
    laboratory: ['智能技术与系统国家重点实验室', '人工智能研究院', '机器感知与智能教育部重点实验室'],
    paper: ['CVPR（IEEE/CVF Computer Vision and Pattern Recognition Conference）', 'NeurIPS', 'ICML'],
    researchField: ['视频编解码', '三维重建', 'C++', 'CV', '机器学习', 'NLP', '多模态', '3D', '视频增强与处理', '音视频', 'AI', 'AIGC', '大模型'],
    familyCity: ['中国-浙江-杭州', '中国-北京-北京', '中国-上海-上海', '中国-江苏-南京'],
    schoolCity: ['中国-北京-北京', '中国-浙江-杭州', '中国-上海-上海']
  };
  /* 专业候选由专业类别派生；类别未选时远程接口返回空列表。 */
  var MAJOR_BY_CATEGORY = {
    '计算机类': ['计算机科学与技术', '软件工程', '网络工程', '信息安全', '物联网工程', '数字媒体技术', '智能科学与技术', '数据科学与大数据技术', '网络空间安全', '计算机系统结构', '计算机软件与理论', '计算机应用技术'],
    '电子信息类': ['电子信息工程', '电子科学与技术', '通信工程', '微电子科学与工程'],
    '数学类': ['数学与应用数学', '信息与计算科学']
  };
  var MULTI_TAG = { researchField: true };
  var DERIVED_LEVEL = { paper: 'CCF-A' };
  /* 记录卡增栏后 tfitem_N 会变，取值一律按去掉前缀的字段键。 */
  function keyOf(id) { return String(id || '').replace(/^tfitem_\d+\./, '') }
  /* 地区搜索按路径段匹配，且不返回「原样输入」的兜底项（已在真实页面取证）。 */
  var REGION_FIELDS = { familyCity: true, schoolCity: true };
  /* 研究方向是固定主题列表，远程搜索不返回兜底项：无匹配时候选为 0（已在真实页面取证）。 */
  var NO_ECHO_FIELDS = { researchField: true };

  var overlay = null;

  function byId(id) { return document.getElementById(id); }

  function closeAll() {
    if (!overlay) return;
    overlay.style.display = 'none';
    overlay = null;
  }

  function selectedLabel(id) {
    var input = byId(id);
    if (!input) return '';
    var select = input.closest('.next-select');
    if (!select) return '';
    var tag = select.querySelector('.next-tag-body');
    if (tag) return tag.textContent.trim();
    var em = select.querySelector('.next-select-values em');
    return em ? (em.getAttribute('title') || em.textContent.trim()) : '';
  }

  function optionsFor(id, query) {
    id = keyOf(id)
    var base;
    if (id === 'tfitem_1.major') base = MAJOR_BY_CATEGORY[selectedLabel('tfitem_1.majorCategory')] || [];
    else base = REMOTE_OPTIONS[id] || STATIC_OPTIONS[id] || [];
    var trimmed = (query || '').trim();
    if (!trimmed) return base.slice();
    if (REGION_FIELDS[id]) {
      return base.filter(function (label) {
        return label.split('-').some(function (segment) { return segment.indexOf(trimmed) >= 0 });
      });
    }
    if (NO_ECHO_FIELDS[id]) return base.filter(function (label) { return label.indexOf(trimmed) >= 0 });
    var filtered = base.filter(function (label) { return label.indexOf(trimmed) >= 0; });
    if (filtered.indexOf(trimmed) < 0) filtered.unshift(trimmed);
    return filtered;
  }

  function renderOptions(ul, labels) {
    ul.textContent = '';
    labels.forEach(function (label) {
      var li = document.createElement('li');
      li.setAttribute('role', 'option');
      li.setAttribute('title', label);
      li.className = 'next-menu-item';
      li.textContent = label;
      ul.appendChild(li);
    });
  }

  function applyValue(select, input, label, isTag) {
    var values = select.querySelector('.next-select-values');
    var anchor = values.querySelector('.next-select-trigger-search');
    if (isTag) {
      if (!MULTI_TAG[keyOf(input.id)]) Array.prototype.forEach.call(values.querySelectorAll('.next-tag'), function (node) { node.remove() });
      var tag = document.createElement('div');
      tag.className = 'next-tag next-tag-closable next-tag-small next-tag-level-primary next-tag-closable';
      tag.setAttribute('tabindex', '0');
      tag.setAttribute('role', 'button');
      tag.setAttribute('aria-disabled', 'false');
      var body = document.createElement('span');
      body.className = 'next-tag-body';
      body.textContent = label;
      var close = document.createElement('span');
      close.className = 'next-tag-close-btn';
      close.setAttribute('role', 'button');
      close.setAttribute('aria-label', '删除');
      tag.appendChild(body);
      tag.appendChild(close);
      values.insertBefore(tag, anchor);
    } else {
      Array.prototype.forEach.call(values.querySelectorAll('em'), function (node) { node.remove() });
      var em = document.createElement('em');
      em.setAttribute('title', label);
      em.textContent = label;
      values.insertBefore(em, anchor);
    }
    input.value = '';
  }

  function applyDerived(id) {
    var derived = DERIVED_LEVEL[keyOf(id)];
    if (!derived) return;
    var levelInput = byId('tfitem_4.level');
    if (!levelInput) return;
    var levelSelect = levelInput.closest('.next-select');
    applyValue(levelSelect, levelInput, derived, false);
    levelInput.setAttribute('aria-disabled', 'true');
    levelSelect.setAttribute('aria-disabled', 'true');
  }

  function openSelect(select, input) {
    closeAll();
    var isTag = select.classList.contains('next-select-tag');
    overlay = document.createElement('div');
    overlay.className = 'next-overlay-wrapper opened';
    var inner = document.createElement('div');
    inner.className = 'next-overlay-inner next-select-spacing-tb ' + (isTag ? 'next-select-tag-menu' : 'next-select-single-menu');
    var ul = document.createElement('ul');
    ul.setAttribute('role', 'listbox');
    ul.className = 'next-menu next-ver ' + (isTag ? 'next-menu-selectable-multiple' : 'next-menu-selectable-single') + ' next-select-menu';
    if (isTag) ul.setAttribute('aria-multiselectable', 'true');
    ul.style.width = '100%';
    renderOptions(ul, optionsFor(input.id, ''));
    inner.appendChild(ul);
    overlay.appendChild(inner);
    document.body.appendChild(overlay);
    select.classList.add('next-active');
    select.setAttribute('aria-expanded', 'true');
    input.setAttribute('aria-expanded', 'true');
    ul.addEventListener('click', function (event) {
      var li = event.target.closest('li[role="option"]');
      if (!li) return;
      var label = li.getAttribute('title');
      applyValue(select, input, label, isTag);
      applyDerived(input.id);
      if (!isTag) {
        closeAll();
        select.classList.remove('next-active');
        select.setAttribute('aria-expanded', 'false');
        input.setAttribute('aria-expanded', 'false');
      }
    });
    input.addEventListener('input', function () { renderOptions(ul, optionsFor(input.id, input.value)) });
  }

  /* ---------- 日期范围面板 ---------- */
  var panels = [{ year: 2026, mode: 'month' }, { year: 2026, mode: 'month' }];
  var rangeTriggers = null;
  var rangeConfirm = null;

  function renderPanel(node, index) {
    var state = panels[index];
    node.textContent = '';
    var header = document.createElement('div');
    header.className = 'next-calendar-panel-header';
    var prev = document.createElement('button');
    prev.type = 'button';
    var full = document.createElement('div');
    full.className = 'next-calendar-panel-header-full';
    var fullButton = document.createElement('button');
    fullButton.type = 'button';
    fullButton.className = 'next-calendar-btn';
    var next = document.createElement('button');
    next.type = 'button';
    if (state.mode === 'month') {
      prev.className = 'next-calendar-btn next-calendar-btn-prev-year';
      prev.setAttribute('title', '上一年');
      next.className = 'next-calendar-btn next-calendar-btn-next-year';
      next.setAttribute('title', '下一年');
      fullButton.textContent = String(state.year);
      fullButton.setAttribute('title', String(state.year));
    } else {
      var from = Math.floor(state.year / 10) * 10;
      prev.className = 'next-calendar-btn next-calendar-btn-prev-decade';
      prev.setAttribute('title', '上十年');
      next.className = 'next-calendar-btn next-calendar-btn-next-decade';
      next.setAttribute('title', '后十年');
      fullButton.textContent = from + '-' + (from + 9);
      fullButton.setAttribute('title', from + '-' + (from + 9));
    }
    full.appendChild(fullButton);
    header.appendChild(prev);
    header.appendChild(full);
    header.appendChild(next);
    node.appendChild(header);

    var table = document.createElement('table');
    table.className = 'next-calendar-table';
    table.setAttribute('role', 'grid');
    var tbody = document.createElement('tbody');
    var cells = [];
    if (state.mode === 'month') {
      for (var month = 1; month <= 12; month++) cells.push({ title: month + '月', month: month });
    } else {
      var decade = Math.floor(state.year / 10) * 10;
      cells.push({ title: '上十年', arrow: -10 });
      for (var year = decade; year <= decade + 9; year++) cells.push({ title: String(year), year: year });
      cells.push({ title: '后十年', arrow: 10 });
    }
    for (var row = 0; row < cells.length; row += 4) {
      var tr = document.createElement('tr');
      cells.slice(row, row + 4).forEach(function (cell) {
        var td = document.createElement('td');
        td.className = 'next-calendar-cell';
        if (state.mode === 'month') {
          td.setAttribute('role', 'gridcell');
          td.setAttribute('title', cell.title);
          td.setAttribute('aria-disabled', 'false');
          td.setAttribute('aria-selected', 'false');
          var monthNode = document.createElement('div');
          monthNode.className = 'next-calendar-month';
          monthNode.textContent = cell.title;
          td.appendChild(monthNode);
        } else {
          td.setAttribute('role', 'cell');
          var yearNode = document.createElement('div');
          yearNode.className = 'next-calendar-year';
          yearNode.setAttribute('title', cell.title);
          yearNode.setAttribute('aria-disabled', 'false');
          yearNode.setAttribute('aria-selected', 'false');
          yearNode.textContent = cell.arrow ? '' : cell.title;
          td.appendChild(yearNode);
        }
        tr.appendChild(td);
      });
      tbody.appendChild(tr);
    }
    table.appendChild(tbody);
    node.appendChild(table);

    fullButton.addEventListener('click', function () { state.mode = state.mode === 'month' ? 'year' : 'month'; renderPanel(node, index) });
    prev.addEventListener('click', function () { state.year += state.mode === 'month' ? -1 : -10; renderPanel(node, index) });
    next.addEventListener('click', function () { state.year += state.mode === 'month' ? 1 : 10; renderPanel(node, index) });
    tbody.addEventListener('click', function (event) {
      var monthCell = event.target.closest('td[title]');
      if (monthCell && state.mode === 'month') {
        var value = state.year + '-' + String(monthCell.getAttribute('title').replace('月', '')).padStart(2, '0');
        rangeTriggers[index].value = value;
        Array.prototype.forEach.call(monthCell.parentElement.parentElement.querySelectorAll('td[title]'), function (cell) { cell.setAttribute('aria-selected', cell === monthCell ? 'true' : 'false') });
        if (rangeConfirm) rangeConfirm.disabled = !(rangeTriggers[0].value && rangeTriggers[1].value);
        return;
      }
      var yearCell = event.target.closest('div.next-calendar-year');
      if (!yearCell) return;
      var title = yearCell.getAttribute('title');
      if (title === '上十年') { state.year -= 10; renderPanel(node, index); return }
      if (title === '后十年') { state.year += 10; renderPanel(node, index); return }
      state.year = Number(title);
      state.mode = 'month';
      renderPanel(node, index);
    });
  }

  function openRange(triggers) {
    closeAll();
    rangeTriggers = triggers;
    overlay = document.createElement('div');
    overlay.className = 'next-overlay-wrapper opened';
    var inner = document.createElement('div');
    inner.className = 'next-overlay-inner next-range-picker-body deep-range-picker-popup  is-desktop';
    var inputWrap = document.createElement('div');
    inputWrap.className = 'next-range-picker-panel-input';
    var body = document.createElement('div');
    body.className = 'next-range-picker-panel-body';
    for (var index = 0; index < 2; index++) {
      var panel = document.createElement('div');
      panel.className = 'next-calendar next-calendar-panel';
      renderPanel(panel, index);
      body.appendChild(panel);
    }
    var footer = document.createElement('div');
    footer.className = 'next-date-picker-panel-footer';
    rangeConfirm = document.createElement('button');
    rangeConfirm.type = 'button';
    rangeConfirm.className = 'next-btn next-small next-btn-primary';
    rangeConfirm.textContent = '确定';
    rangeConfirm.disabled = true;
    footer.appendChild(rangeConfirm);
    inner.appendChild(inputWrap);
    inner.appendChild(body);
    inner.appendChild(footer);
    overlay.appendChild(inner);
    document.body.appendChild(overlay);
  }

  document.addEventListener('click', function (event) {
    var target = event.target;
    if (overlay && !overlay.contains(target) && !(target.closest && target.closest('.next-select, .next-range-picker-trigger'))) closeAll();
  });

  document.addEventListener('change', function (event) {
    var input = event.target;
    if (input && input.type === 'checkbox') input.setAttribute('aria-checked', input.checked ? 'true' : 'false');
  });

  var addSeq = 100;
  /* 增栏：复制最后一张记录卡并重置取值与 tfitem 编号，等价于页面的 addItem。 */
  function addRecord(button) {
    var container = button.closest('.deep-table-form-field');
    var list = container && container.querySelector('.table-field-layout-tiled');
    var last = list && list.lastElementChild;
    if (!last) return;
    var clone = last.cloneNode(true);
    var ids = new Map();
    Array.prototype.forEach.call(clone.querySelectorAll('[id]'), function (node) {
      var old = node.id;
      var next = old.replace(/tfitem_\d+/, 'tfitem_' + (++addSeq));
      ids.set(old, next);
      node.id = next;
      if (node.getAttribute('name') === old) node.setAttribute('name', next);
    });
    Array.prototype.forEach.call(clone.querySelectorAll('label[for]'), function (label) {
      var next = ids.get(label.getAttribute('for'));
      if (next) label.setAttribute('for', next);
    });
    Array.prototype.forEach.call(clone.querySelectorAll('input,textarea'), function (node) {
      if (node.type === 'checkbox') { node.checked = false; node.setAttribute('aria-checked', 'false'); return }
      node.value = '';
    });
    Array.prototype.forEach.call(clone.querySelectorAll('.next-select-values'), function (values) {
      Array.prototype.forEach.call(values.querySelectorAll('em,.next-tag'), function (node) { node.remove() });
    });
    Array.prototype.forEach.call(clone.querySelectorAll('.next-select'), function (select) {
      select.classList.remove('next-active');
      select.setAttribute('aria-expanded', 'false');
      var input = select.querySelector('input');
      if (input) input.setAttribute('aria-expanded', 'false');
    });
    list.appendChild(clone);
  }

  /* 事件委托：新增出来的卡片同样可用。 */
  document.addEventListener('click', function (event) {
    var button = event.target.closest && event.target.closest('.table-field-buttons button');
    if (button) { addRecord(button); return }
    var close = event.target.closest && event.target.closest('.next-tag-close-btn');
    if (close) { close.closest('.next-tag').remove(); return }
    var input = event.target.closest && event.target.closest('.next-select input');
    if (input) { openSelect(input.closest('.next-select'), input); return }
    var trigger = event.target.closest && event.target.closest('.next-range-picker-trigger input');
    if (trigger) {
      var picker = trigger.closest('.next-range-picker');
      var triggers = Array.prototype.slice.call(picker.querySelectorAll('.next-range-picker-trigger input'));
      if (triggers.length === 2) openRange(triggers);
    }
  });
})();
