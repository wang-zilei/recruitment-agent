/** 文件作用：驱动中文前端原型的页面切换、筛选、弹窗和本地交互状态。 */

const icon = (name, className = "") =>
  `<svg class="${className}" aria-hidden="true"><use href="#i-${name}"></use></svg>`;

const jobs = [
  {
    id: "sany-ai-evaluator",
    title: "AI评测分析师—人工智能研究院",
    company: "三一集团",
    companyType: "民营",
    industry: "工程机械",
    companyDesc: "工程机械与智能制造",
    logo: "../../assets/company-logos/by-company/sany.svg",
    logoClass: "sany",
    posted: "2026-12-01 发布",
    postedHours: 168,
    freshLabel: "7 天内",
    location: "北京",
    workMode: "官网直招",
    type: "全职",
    experience: "本科及以上",
    salary: "薪资待确认",
    recruitment: "实习生招聘",
    credit: 96,
    skills: ["模型评估", "Agent", "Vibe Coding"],
    families: ["ai", "agent", "intern"],
    score: 94,
    scoreLabel: "高度匹配",
    stage: "技能吻合",
    applicants: "三一集团官网 · JD 完整",
    source: "官网来源",
    detailUrl: "https://sanycampus.zhiye.com/campus/detail?jobAdId=711d92e6-9902-415b-a218-336db93e3663",
    summary: "围绕模型评估、策略分析和行业研究，参与三一集团人工智能研究院的评估体系建设。",
    responsibilities: [
      "基于真实业务场景和数据定义评估集、评估标准，参与自动化评估工具建设。",
      "分析评估结果、用户反馈和业务数据，支持模型选型与效果优化。",
      "跟踪 AI 在通用办公和工业领域的最新实践与新业务机会。",
    ],
    requirements: [
      "本科及以上学历，具备智能体或模型评估相关实习经验。",
      "动手能力强，拥有 Vibe Coding 项目经验。",
      "具备复杂问题结构化能力和跨团队协作能力。",
    ],
  },
  {
    id: "sany-agent-engineer",
    title: "Agent 开发工程师—人工智能研究院",
    company: "三一集团",
    companyType: "民营",
    industry: "工程机械",
    companyDesc: "工程机械与智能制造",
    logo: "../../assets/company-logos/by-company/sany.svg",
    logoClass: "sany",
    posted: "2026-12-01 发布",
    postedHours: 168,
    freshLabel: "7 天内",
    location: "北京",
    workMode: "官网直招",
    type: "全职",
    experience: "本科及以上",
    salary: "薪资待确认",
    recruitment: "实习生招聘",
    credit: 96,
    skills: ["Agent Runtime", "RAG", "评测体系"],
    families: ["ai", "agent", "intern"],
    score: 91,
    scoreLabel: "高度匹配",
    stage: "经历吻合",
    applicants: "三一集团官网 · JD 完整",
    source: "官网来源",
    detailUrl: "https://sanycampus.zhiye.com/campus/detail?jobAdId=1d877a9b-a1ab-4043-9803-7032ec731857",
    summary: "研发 Agent 核心能力并推动工业与办公场景落地，覆盖任务规划、工具调用、知识检索和效果评估。",
    responsibilities: [
      "参与 Agent 核心链路、运行时、上下文和记忆管理建设。",
      "参与企业知识库、文档解析与检索链路优化。",
      "设计任务级评测集和量化指标，定位失效案例。",
    ],
    requirements: [
      "本科及以上应届毕业生，计算机、软件工程、人工智能等相关专业。",
      "掌握 Python、TypeScript、Go、Java 中至少一门语言。",
      "具备 Agent、RAG、Function Calling 或评测相关实践经验。",
    ],
  },
  {
    id: "arcvideo-agent-engineer",
    title: "Agent开发工程师(J10768)",
    company: "当虹科技",
    companyType: "上市企业",
    industry: "视频 AI",
    companyDesc: "视频 AI 与智能视觉",
    logo: "当虹",
    logoClass: "arcvideo",
    posted: "2026-12-01 发布",
    postedHours: 168,
    freshLabel: "7 天内",
    location: "上海 / 广州",
    workMode: "官网直招",
    type: "全职",
    experience: "3-5 年",
    salary: "薪资待确认",
    recruitment: "社会招聘",
    credit: 89,
    skills: ["LLM 应用", "Agent", "RAG"],
    families: ["ai", "agent"],
    score: 88,
    scoreLabel: "强匹配",
    stage: "技能吻合",
    applicants: "当虹科技官网 · JD 完整",
    source: "官网来源",
    detailUrl: "https://arcvideo.zhiye.com/campus/detail?jobAdId=2ba09193-bc99-472d-8425-8d9f94c71cc7",
    summary: "负责基于大语言模型的 AI 应用开发，包括 RAG 知识库问答、Agent 智能体和业务系统集成。",
    responsibilities: [
      "负责 LLM 应用方案设计、功能开发、接口集成和上线维护。",
      "对接业务系统、数据库和外部工具。",
      "优化回答效果、响应性能和系统稳定性。",
    ],
    requirements: [
      "3-5 年开发经验，具备独立后端开发能力。",
      "有 Agent、RAG、Function Calling 或多轮对话落地经验。",
      "熟悉至少一门后端语言和主流 Agent 框架。",
    ],
  },
  {
    id: "mengniu-ai-star",
    title: "数智化未来星（AI方向）",
    company: "蒙牛",
    companyType: "国资控股",
    industry: "乳制品",
    companyDesc: "乳制品与营养健康",
    logo: "蒙",
    logoClass: "mengniu",
    posted: "2026-08-27 发布",
    postedHours: 2472,
    freshLabel: "校招",
    location: "北京",
    workMode: "官网直招",
    type: "全职",
    experience: "本科及以上",
    salary: "薪资待确认",
    recruitment: "校园招聘",
    credit: 93,
    skills: ["AI Agent", "业务落地", "PoC"],
    families: ["ai", "agent"],
    score: 86,
    scoreLabel: "较高匹配",
    stage: "方向吻合",
    applicants: "蒙牛招聘官网 · JD 完整",
    source: "官网来源",
    detailUrl: "https://mengniu.zhiye.com/campus/detail?jobAdId=6d903d32-d040-4e4a-889a-f1008101ded8",
    summary: "参与蒙牛数智化转型中的 AI 场景设计、PoC 验证与集团 AI 底座建设。",
    responsibilities: [
      "探索核心业务场景中的 AI 应用，推动 Agent 规模化落地。",
      "参与场景方案、PoC 验证和价值评估。",
      "协助建设和运营集团统一 AI 底座。",
    ],
    requirements: [
      "本科及以上学历，计算机、人工智能、软件工程等相关专业优先。",
      "具备编程基础，了解机器学习和深度学习基础概念。",
      "有 LLM、Agent、向量数据库或算法竞赛经验者优先。",
    ],
  },
  {
    id: "svolt-big-data-algorithm",
    title: "大数据算法开发岗",
    company: "蜂巢能源",
    companyType: "民营",
    industry: "动力电池",
    companyDesc: "动力电池与新能源",
    logo: "蜂",
    logoClass: "svolt",
    posted: "2026-09-16 发布",
    postedHours: 1992,
    freshLabel: "校招",
    location: "保定",
    workMode: "官网直招",
    type: "全职",
    experience: "硕士",
    salary: "面议",
    recruitment: "应届生招聘",
    credit: 87,
    skills: ["电池大数据", "故障诊断", "寿命预测"],
    families: ["ai", "data"],
    score: 79,
    scoreLabel: "可投递",
    stage: "技能部分吻合",
    applicants: "蜂巢能源官网 · JD 完整",
    source: "官网来源",
    detailUrl: "https://svolt.zhiye.com/campus/detail?jobAdId=e91c8c63-e5ca-4e9b-aef0-ddc81ab3ab38",
    summary: "通过电池大数据分析开发安全预警、故障诊断、残值评估和寿命预测算法。",
    responsibilities: [
      "分析电池运行数据并识别风险车辆。",
      "开发电池安全预警、故障诊断、残值评估和寿命预测算法。",
      "提升电池产品安全性和可靠性。",
    ],
    requirements: [
      "硕士研究生学历。",
      "英语 CET-6。",
      "算法、人工智能、计算机软件等相关专业优先。",
    ],
  },
];

const filterOptions = {
  city: [
    ["all", "不限"],
    ["上海", "上海"],
    ["北京", "北京"],
    ["杭州", "杭州"],
  ],
  role: [
    ["ai", "AI 产品"],
    ["agent", "Agent"],
    ["data", "数据"],
    ["intern", "实习"],
  ],
  type: [
    ["all", "全部"],
    ["全职", "全职"],
    ["实习", "实习"],
  ],
  date: [
    ["8760", "一年内"],
    ["168", "7 天内"],
    ["24", "24 小时"],
    ["72", "3 天内"],
  ],
};

const state = {
  view: location.hash.replace("#", "") || "jobs",
  tab: "recommended",
  search: "",
  sort: "match",
  openFilter: null,
  selectedJobId: "sany-ai-evaluator",
  connected: true,
  hiddenIds: new Set(),
  savedIds: new Set(["sany-ai-evaluator"]),
  filters: { city: "all", role: "ai", type: "all", date: "8760" },
  resumes: [
    {
      id: "resume-cn-pm",
      name: "AI 产品经理 · 中文版",
      target: "AI 产品经理",
      modified: "刚刚",
      created: "18 天前",
      status: "解析完成",
      primary: true,
    },
  ],
};

const labels = {
  jobs: "推荐岗位",
  resume: "简历管理",
  plugin: "秒投插件",
  settings: "设置",
};

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

function escapeHTML(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
}

function pill(text, tone = "gray", iconName = "") {
  return `<span class="status-pill ${tone}">${iconName ? icon(iconName) : ""}${escapeHTML(text)}</span>`;
}

function renderTopbar() {
  const topbar = $("#topbar");
  const heading = `<div class="topbar-heading">
    <h1 class="topbar-title">${labels[state.view] || "推荐岗位"}</h1>
    <span class="topbar-subtitle">${state.view === "jobs" ? "基于当前简历的岗位匹配" : state.view === "resume" ? "管理已确认的简历版本" : state.view === "plugin" ? "在招聘页完成结构化填写" : "账号、隐私与填写偏好"}</span>
  </div>`;

  if (state.view === "jobs") {
    topbar.innerHTML = `${heading}
      <div class="topbar-spacer"></div>
      <div class="top-actions">
        <button class="profile-chip" type="button" data-action="profile" aria-label="打开个人资料">
          <span class="profile-avatar">林</span><span>林知夏</span>
        </button>
      </div>`;
    return;
  }

  topbar.innerHTML = `${heading}
    <div class="topbar-spacer"></div>
    <div class="top-actions">
      <button class="upgrade-button" type="button" data-action="upgrade">${icon("gift")}<span>升级 Pro</span></button>
      <button class="top-icon-button desktop-only" type="button" data-action="notifications" aria-label="通知">${icon("bell")}</button>
      <button class="profile-chip" type="button" data-action="profile" aria-label="打开个人资料">
        <span class="profile-avatar">林</span><span>林知夏</span>
      </button>
    </div>`;
}

function filterValueLabel(key) {
  const option = filterOptions[key].find(([value]) => value === state.filters[key]);
  return option ? option[1] : "";
}

const filterLabels = {
  city: "城市",
  role: "类别",
  type: "类型",
  date: "发布",
};

function renderFilterChip(key) {
  const isOpen = state.openFilter === key;
  return `<span class="filter-popover-anchor">
    <button class="filter-chip browser-filter-chip ${isOpen ? "active" : ""}" type="button" data-filter="${key}" aria-expanded="${isOpen}">
      <span>${escapeHTML(filterLabels[key])}</span><strong>${escapeHTML(filterValueLabel(key))}</strong>${icon("chevron-down")}
    </button>
    ${isOpen ? `<div class="filter-menu" role="menu">
      ${filterOptions[key].map(([value, label]) => `<button class="${state.filters[key] === value ? "selected" : ""}" type="button" data-filter-option="${key}" data-value="${escapeHTML(value)}">${escapeHTML(label)}${state.filters[key] === value ? icon("check") : ""}</button>`).join("")}
    </div>` : ""}
  </span>`;
}

function currentJobs() {
  let list = jobs.filter((job) => !state.hiddenIds.has(job.id));

  if (state.tab === "saved") list = list.filter((job) => state.savedIds.has(job.id));

  const query = state.search.trim().toLowerCase();
  if (query) {
    list = list.filter((job) => `${job.title} ${job.company} ${job.skills.join(" ")}`.toLowerCase().includes(query));
  }

  if (state.filters.city !== "all") list = list.filter((job) => job.location.includes(state.filters.city));
  if (state.filters.role !== "all") list = list.filter((job) => job.families.includes(state.filters.role));
  if (state.filters.type !== "all") list = list.filter((job) => job.type === state.filters.type);
  list = list.filter((job) => job.postedHours <= Number(state.filters.date));

  if (state.sort === "match") list.sort((a, b) => b.score - a.score);
  if (state.sort === "newest") list.sort((a, b) => a.postedHours - b.postedHours);
  return list;
}

function renderCompanyLogo(job) {
  const logo = job.logo.endsWith(".svg")
    ? `<img src="${escapeHTML(job.logo)}" alt="" />`
    : `<span>${escapeHTML(job.logo)}</span>`;
  return `<div class="company-logo ${job.logoClass}" aria-hidden="true">${logo}</div>`;
}

function shortPosted(value) {
  const match = String(value).match(/^\d{4}-(\d{2})-(\d{2})/);
  return match ? `${Number(match[1])}月${Number(match[2])}日发布` : value;
}

function renderJobListCard(job) {
  const selected = state.selectedJobId === job.id;
  const saved = state.savedIds.has(job.id);
  return `<article class="job-list-card ${selected ? "selected" : ""}" data-job="${job.id}" tabindex="0" role="button" aria-labelledby="title-${job.id}">
    ${renderCompanyLogo(job)}
    <div class="job-list-copy">
      <h2 class="job-list-title" id="title-${job.id}">${escapeHTML(job.title)}</h2>
      <div class="job-list-company">
        ${icon("building")}<span>${escapeHTML(job.company)}</span>
        <i></i><span>${escapeHTML(job.companyType || "")}</span>
        <i></i><span>${escapeHTML(job.industry || "")}</span>
        <span class="job-list-location">${icon("map-pin")}${escapeHTML(job.location || "")}</span>
      </div>
    </div>
    <button class="job-list-bookmark ${saved ? "saved" : ""}" type="button" data-bookmark="${job.id}" aria-pressed="${saved}" aria-label="${saved ? "取消收藏" : "收藏岗位"}">${icon("bookmark")}</button>
  </article>`;
}

function renderJobPreview(job) {
  if (!job) {
    return `<div class="job-preview-empty">${icon("search")}<strong>选择一个岗位</strong><span>从左侧列表打开岗位和公司信息。</span></div>`;
  }

  const saved = state.savedIds.has(job.id);
  return `<article class="embedded-job-dialog" aria-label="${escapeHTML(job.company)} · ${escapeHTML(job.title)}">
    <nav class="detail-jumpbar" aria-label="岗位详情导航">
      <button class="active" type="button" data-detail-jump="detail-overview">岗位信息</button>
      <button type="button" data-detail-jump="detail-jd">岗位 JD</button>
      <button type="button" data-detail-jump="detail-company">公司介绍</button>
    </nav>
    <div class="embedded-job-dialog-body">
      <div class="job-detail-stack">
        <section class="job-detail-card job-overview-card" id="detail-overview">
          <h3 class="detail-card-title">岗位信息</h3>
          <div class="job-overview-head">
            <div class="job-preview-company">
              ${renderCompanyLogo(job)}
              <div><strong>${escapeHTML(job.company)}</strong><span>${escapeHTML(job.companyDesc || job.industry || "")}</span></div>
            </div>
            <span class="embedded-posted">${escapeHTML(shortPosted(job.posted))}</span>
          </div>
          <h2 class="job-detail-title embedded-job-title">${escapeHTML(job.title)}</h2>
          <div class="job-detail-company">${escapeHTML(job.company)} · ${escapeHTML(job.companyType || "")} · ${escapeHTML(job.industry || "")} · ${escapeHTML(job.location || "")}</div>
          <div class="detail-tags">${job.skills.map((skill) => `<span>${escapeHTML(skill)}</span>`).join("")}</div>
          <div class="match-summary" style="--score:${job.score}" aria-label="岗位匹配度 ${job.score}%，公司信用分 ${job.credit}">
            <div class="match-score-block"><strong>${job.score}<small>%</small></strong><span>${escapeHTML(job.scoreLabel)}</span></div>
            <div class="match-summary-copy"><strong>${escapeHTML(job.stage)}</strong><p>综合当前简历的技能、经验和教育背景。</p></div>
            <div class="company-credit-chip"><span>公司信用分</span><strong>${job.credit}</strong></div>
          </div>
          <div class="detail-meta-grid">
            <div>${icon("map-pin")} ${escapeHTML(job.location || "")}</div>
            <div>${icon("clock")} ${escapeHTML(job.recruitment || "")} · ${escapeHTML(job.type || "")}</div>
            <div>${icon("wallet")} ${escapeHTML(job.salary || "")}</div>
            <div>${icon("building")} ${escapeHTML(job.experience || "")}</div>
          </div>
        </section>

        <section class="job-detail-card job-jd-card" id="detail-jd">
          <h3 class="detail-card-title">岗位 JD</h3>
          <div class="detail-section"><h4>岗位简介</h4><p>${escapeHTML(job.summary)}</p></div>
          <div class="detail-section"><h4>你会负责</h4><ul>${job.responsibilities.map((item) => `<li>${escapeHTML(item)}</li>`).join("")}</ul></div>
          <div class="detail-section"><h4>岗位要求</h4><ul>${job.requirements.map((item) => `<li>${escapeHTML(item)}</li>`).join("")}</ul></div>
        </section>

        <section class="job-detail-card company-intro-card" id="detail-company">
          <h3 class="detail-card-title">公司介绍</h3>
          <div class="company-intro-head">
            ${renderCompanyLogo(job)}
            <div><strong>${escapeHTML(job.company)}</strong><span>${escapeHTML(job.companyDesc || job.industry || "")}</span></div>
          </div>
          <p class="company-intro-copy">${escapeHTML(job.companyDesc || job.industry || "")}企业，当前岗位来自${escapeHTML(job.source)}。</p>
          <div class="company-facts">
            <div><span>公司性质</span><strong>${escapeHTML(job.companyType || "")}</strong></div>
            <div><span>所属行业</span><strong>${escapeHTML(job.industry || "")}</strong></div>
            <div><span>工作城市</span><strong>${escapeHTML(job.location || "")}</strong></div>
            <div><span>信息来源</span><strong>${escapeHTML(job.source)}</strong></div>
          </div>
        </section>

        <div class="job-preview-disclaimer">${icon("info")} 公司信用分与匹配度当前为原型示意值，正式口径待定义。</div>
      </div>
    </div>

    <footer class="embedded-job-dialog-footer">
      <button class="secondary-button embedded-bookmark ${saved ? "saved" : ""}" type="button" data-bookmark="${job.id}" aria-pressed="${saved}">${icon("bookmark")} ${saved ? "已收藏" : "收藏"}</button>
      <a class="primary-button" href="${escapeHTML(job.detailUrl)}" target="_blank" rel="noreferrer">${icon("external-link")} 打开官网职位</a>
    </footer>
  </article>`;
}

function renderRightRail() {
  return `<aside class="right-rail" aria-label="求职概览">
    <section class="rail-card profile-card">
      <span class="profile-avatar">林</span>
      <strong>林知夏</strong>
      <span class="plan-pill">免费版</span>
    </section>
    <section class="rail-card">
      <div class="rail-title-row">
        <h2 class="rail-title">当前简历</h2>
        <button class="rail-link" type="button" data-nav="resume">管理${icon("arrow-right")}</button>
      </div>
      <div class="resume-mini-card">
        <div class="resume-mini-icon">${icon("file")}</div>
        <div class="resume-mini-body">
          <strong>AI 产品经理 · 中文版</strong>
          <span>主简历 · 目标岗位：AI 产品经理</span>
          <div class="progress-track"><i style="--progress:86%"></i></div>
          <div class="progress-caption"><span>资料完整度</span><strong>86%</strong></div>
        </div>
      </div>
    </section>
    <section class="rail-card">
      <div class="rail-title-row">
        <h2 class="rail-title">匹配偏好</h2>
        <button class="rail-link" type="button" data-action="edit-filters">调整</button>
      </div>
      <div class="filter-tags">
        <span>上海 / 北京</span><span>AI 产品经理</span><span>全职 / 实习</span><span>7 天内</span>
      </div>
    </section>
    <section class="rail-card plugin-mini">
      <div class="plugin-status">
        <span class="plugin-status-icon">${icon("plug")}</span>
        <div><strong>秒投插件已连接</strong><span>Chrome · 2 分钟前同步</span></div>
      </div>
      <button class="secondary-button" type="button" data-nav="plugin">查看插件状态</button>
    </section>
  </aside>`;
}

function renderJobs() {
  const list = currentJobs();
  if (!list.some((job) => job.id === state.selectedJobId)) {
    state.selectedJobId = list[0]?.id || null;
  }
  const selected = jobById(state.selectedJobId);

  $("#app").innerHTML = `<div class="jobs-browser-page">
    <section class="job-filterbar" aria-label="岗位筛选">
      <div class="job-filter-actions">
        ${renderFilterChip("city")}
        ${renderFilterChip("type")}
        ${renderFilterChip("role")}
        ${renderFilterChip("date")}
        <button class="browser-tool-button" type="button" data-action="all-filters" aria-label="全部筛选" title="全部筛选">${icon("sliders")}</button>
        <button class="browser-tool-button ${state.tab === "saved" ? "active" : ""}" type="button" data-action="toggle-saved-view" aria-label="${state.tab === "saved" ? "显示全部岗位" : "只看已收藏"}" aria-pressed="${state.tab === "saved"}" title="${state.tab === "saved" ? "显示全部岗位" : "只看已收藏"}">${icon("bookmark")}<span>${state.savedIds.size}</span></button>
        <button class="browser-tool-button" type="button" data-action="reset-filters" aria-label="清除筛选" title="清除筛选">${icon("x")}</button>
      </div>
      <label class="job-searchbox">
        ${icon("search")}
        <span class="sr-only">搜索岗位、公司或技能</span>
        <input id="job-search" type="search" value="${escapeHTML(state.search)}" placeholder="搜索岗位、公司或技能" autocomplete="off" />
      </label>
    </section>

    <section class="job-browser" aria-label="岗位浏览">
      <aside class="job-list-pane">
        <header class="job-list-header">
          <span><strong id="job-result-count">${list.length}</strong> 个岗位</span>
          <button class="job-sort-button" type="button" data-sort>${state.sort === "match" ? "匹配优先" : "最新发布"}${icon("chevron-down")}</button>
        </header>
        <div class="job-list-scroll" id="job-list-scroll">
          ${list.length ? list.map(renderJobListCard).join("") : `<div class="job-list-empty">${icon("search")}<strong>没有符合条件的岗位</strong><span>调整筛选条件后再试。</span></div>`}
        </div>
      </aside>
      <section class="job-preview" id="job-preview" aria-live="polite">${renderJobPreview(selected)}</section>
    </section>
  </div>`;
}

function refreshJobResults() {
  if (state.view !== "jobs" || !$("#job-list-scroll")) return;
  const list = currentJobs();
  if (!list.some((job) => job.id === state.selectedJobId)) {
    state.selectedJobId = list[0]?.id || null;
  }
  $("#job-result-count").textContent = String(list.length);
  $("#job-list-scroll").innerHTML = list.length
    ? list.map(renderJobListCard).join("")
    : `<div class="job-list-empty">${icon("search")}<strong>没有符合条件的岗位</strong><span>调整筛选条件后再试。</span></div>`;
  $("#job-preview").innerHTML = renderJobPreview(jobById(state.selectedJobId));
}

function revealJobPreviewOnSmallScreen() {
  if (!window.matchMedia("(max-width: 760px)").matches) return;
  requestAnimationFrame(() => $("#job-preview")?.scrollIntoView({ behavior: "smooth", block: "start" }));
}

function renderResume() {
  const resumeCount = state.resumes.length;
  $("#app").innerHTML = `<div class="page-pad">
    <div class="resume-toolbar">
      <div class="resume-count-line">${icon("check-circle")}<span>已保存 <strong>${resumeCount}</strong> / 5 份简历，当前简历会用于岗位匹配和自动填写。</span></div>
      <button class="primary-button" type="button" data-action="add-resume">${icon("plus")} 添加简历</button>
    </div>
    <section class="resume-table-card" aria-label="简历列表">
      <table class="resume-table">
        <thead><tr><th>简历</th><th>目标岗位</th><th>最近修改</th><th>创建时间</th><th><span class="sr-only">操作</span></th></tr></thead>
        <tbody>
          ${state.resumes.map((resume) => `<tr>
            <td>
              <div class="resume-name-cell">
                <span class="resume-letter">${resume.name.startsWith("AI") ? "AI" : "CV"}</span>
                <div class="resume-name-copy">
                  <strong>${escapeHTML(resume.name)}</strong>
                  <div class="resume-badges">
                    ${resume.primary ? `<span class="soft-pill green">${icon("star")} 主简历</span>` : ""}
                    ${pill(resume.status, resume.status === "解析完成" ? "green" : "yellow")}
                  </div>
                </div>
              </div>
            </td>
            <td>${escapeHTML(resume.target)}</td>
            <td>${escapeHTML(resume.modified)}</td>
            <td>${escapeHTML(resume.created)}</td>
            <td><button class="resume-more" type="button" data-resume-more="${resume.id}" aria-label="管理 ${escapeHTML(resume.name)}">${icon("more")}</button></td>
          </tr>`).join("")}
        </tbody>
      </table>
    </section>
    <div class="resume-footnote">${icon("shield")}<span>只有状态为“解析完成”的简历会成为匹配和填写依据。草稿与模型生成内容不会补造个人事实。</span></div>
  </div>`;
}

function renderPlugin() {
  const status = state.connected ? "已连接" : "未连接";
  $("#app").innerHTML = `<div class="plugin-page">
    <section class="plugin-hero">
      <div class="plugin-hero-copy">
        <span class="eyebrow">${icon("puzzle")} 浏览器执行端 · ${status}</span>
        <h2>看到合适的岗位，直接在当前页面完成填写。</h2>
        <p>插件读取招聘页的字段结构，从已确认简历中匹配答案，写入后逐字段回读。遇到无法处理的字段会保持原样，交由你确认。</p>
        <div class="plugin-hero-actions">
          <button class="primary-button" type="button" data-action="open-autofill">${icon("zap")} 打开填写预览</button>
          <button class="secondary-button" type="button" data-action="recheck-plugin">${icon("refresh")} ${state.connected ? "重新检测" : "检测插件"}</button>
        </div>
        <div class="connection-strip">
          <span>Chrome 插件 v0.1.45</span><span>当前简历已同步</span><span>最近检测：刚刚</span>
        </div>
      </div>
      <div class="extension-visual" aria-label="插件侧栏预览">
        <div class="browser-shell">
          <div class="browser-top"><i></i><i></i><i></i><span class="browser-url"></span></div>
          <div class="browser-body">
            <div class="mock-form">
              <h4>校园招聘申请</h4>
              <p>AI 产品经理 · 北京</p>
              <div class="mock-field filled"><label>姓名</label><div></div></div>
              <div class="mock-field filled"><label>手机号</label><div></div></div>
              <div class="mock-field filled"><label>电子邮箱</label><div></div></div>
              <div class="mock-field"><label>到岗时间</label><div></div></div>
            </div>
            <aside class="extension-panel">
              <div class="extension-brand"><span class="mini-logo">填</span>简历小填填</div>
              <div class="extension-card"><span>当前简历</span><strong>AI 产品经理 · 中文版</strong></div>
              <div class="extension-card"><span>已识别字段</span><strong>18 个字段 · 15 个可填写</strong></div>
              <div class="extension-ready">已完成只读分析</div>
              <div class="extension-action">开始填写</div>
            </aside>
          </div>
        </div>
      </div>
    </section>

    <section class="plugin-features" aria-label="插件能力">
      <article class="feature-card"><span class="feature-icon">${icon("target")}</span><h3>先识别，再填写</h3><p>把页面结构转换为字段清单，识别不足 3 个有效字段时不会启动自动填写。</p></article>
      <article class="feature-card"><span class="feature-icon">${icon("magic")}</span><h3>只使用已确认资料</h3><p>简历中的事实是唯一答案来源；页面选项只做受限匹配，不生成不存在的经历。</p></article>
      <article class="feature-card"><span class="feature-icon">${icon("check-circle")}</span><h3>逐字段回读</h3><p>写入后检查页面实际值。失败字段保持原状，并记录原因供你继续补填。</p></article>
    </section>

    <div class="plugin-bottom-grid">
      <section class="plugin-card">
        <h3>最近一次填写</h3>
        <div class="recent-run">
          <strong>字节跳动 · AI 产品经理（智能体方向）</strong><span>今天 16:42</span>
          <div class="run-stats"><span>识别 23 项</span><span>回读成功 19 项</span><span>需本人处理 4 项</span><span>未提交</span></div>
        </div>
      </section>
      <section class="plugin-card">
        <h3>安全边界</h3>
        <div class="safety-list">
          <div>${icon("shield")} 不自动提交申请，不勾选条款，不上传文件。</div>
          <div>${icon("shield")} 不处理登录、验证码或任何访问控制。</div>
          <div>${icon("shield")} 仅同步填写所需的最小简历资料。</div>
        </div>
      </section>
    </div>
  </div>`;
}

function renderSettings() {
  $("#app").innerHTML = `<div class="settings-page">
    <section class="settings-intro">
      <span class="brand-mark"><svg class="brand-spark" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-sparkles"></use></svg><span>填</span></span>
      <div><h2>简历小填填</h2><p>林知夏 · 个人工作区 · 免费版</p></div>
    </section>
    <div class="settings-grid">
      <section class="settings-card">
        <h3>账号与简历</h3>
        <div class="setting-row"><div class="setting-label"><strong>自动同步当前简历</strong><span>插件连接后同步最近一次确认的简历</span></div><button class="switch" type="button" role="switch" aria-checked="true" aria-label="自动同步当前简历" data-setting="sync"></button></div>
        <div class="setting-row"><div class="setting-label"><strong>新岗位提醒</strong><span>每周发送一次高匹配岗位摘要</span></div><button class="switch" type="button" role="switch" aria-checked="false" aria-label="新岗位提醒" data-setting="alerts"></button></div>
      </section>
      <section class="settings-card">
        <h3>填写偏好</h3>
        <div class="setting-row"><div class="setting-label"><strong>逐字段回读</strong><span>写入后核对页面实际值，始终建议开启</span></div><button class="switch" type="button" role="switch" aria-checked="true" aria-label="逐字段回读" data-setting="readback"></button></div>
        <div class="setting-row"><div class="setting-label"><strong>模糊选项需本人确认</strong><span>候选不唯一或置信度不足时不自动选择</span></div><button class="switch" type="button" role="switch" aria-checked="true" aria-label="模糊选项需本人确认" data-setting="fuzzy"></button></div>
      </section>
      <section class="settings-card">
        <h3>插件与权限</h3>
        <div class="setting-row"><div class="setting-label"><strong>允许读取招聘页</strong><span>仅在用户主动打开插件并点击填写时执行</span></div><button class="switch" type="button" role="switch" aria-checked="true" aria-label="允许读取招聘页" data-setting="page-access"></button></div>
        <div class="setting-row"><div class="setting-label"><strong>当前插件版本</strong><span>Chrome 插件 v0.1.45</span></div><button class="secondary-button" type="button" data-action="recheck-plugin">检测连接</button></div>
      </section>
      <section class="settings-card">
        <h3>数据与隐私</h3>
        <div class="setting-row"><div class="setting-label"><strong>保存填写诊断</strong><span>只保存字段标签、状态和原因，不保存答案值</span></div><button class="switch" type="button" role="switch" aria-checked="true" aria-label="保存填写诊断" data-setting="diagnostics"></button></div>
        <div class="setting-row"><div class="setting-label"><strong>匿名体验数据</strong><span>默认关闭，不影响核心填写能力</span></div><button class="switch" type="button" role="switch" aria-checked="false" aria-label="匿名体验数据" data-setting="analytics"></button></div>
        <div class="settings-note">${icon("shield")} 简历原文、账号凭据、Cookie 和 Token 不会进入诊断日志。</div>
      </section>
    </div>
  </div>`;
}

function render() {
  renderTopbar();
  if (state.view === "jobs") renderJobs();
  else if (state.view === "resume") renderResume();
  else if (state.view === "plugin") renderPlugin();
  else renderSettings();

  $$(".side-item").forEach((button) => button.classList.toggle("active", button.dataset.nav === state.view));
  updateSidebarIndicator();
}

function updateSidebarIndicator() {
  const pill = $("#side-active-pill");
  const activeItem = $(".side-nav > .side-item.active");
  if (!pill) return;
  if (!activeItem) {
    pill.style.opacity = "0";
    return;
  }
  pill.style.opacity = "1";
  pill.style.height = `${activeItem.offsetHeight}px`;
  pill.style.transform = `translateY(${activeItem.offsetTop}px)`;
}

function renderAppOnly() {
  if (state.view === "jobs") renderJobs();
}

function navigate(view) {
  if (!labels[view]) view = "jobs";
  if (state.view === view) return;
  state.view = view;
  state.openFilter = null;
  history.replaceState(null, "", `#${view}`);
  window.scrollTo({ top: 0, behavior: "instant" });
  render();
  const app = $("#app");
  app.classList.remove("page-enter");
  void app.offsetWidth;
  app.classList.add("page-enter");
}

function showToast(message) {
  const toast = $("#toast");
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => toast.classList.remove("show"), 2600);
}

function showOverlay(content, drawer = false) {
  $("#overlay-root").innerHTML = `<div class="overlay ${drawer ? "drawer-overlay" : ""}" data-overlay>${content}</div>`;
  document.body.style.overflow = "hidden";
  const focusTarget = $(".modal input, .drawer button, .modal button", $("#overlay-root"));
  focusTarget?.focus({ preventScroll: true });
}

function closeOverlay() {
  $("#overlay-root").innerHTML = "";
  document.body.style.overflow = "";
}

function modalHeader(title) {
  return `<header class="modal-header"><h2>${escapeHTML(title)}</h2><button class="close-button" type="button" data-close-overlay aria-label="关闭">${icon("x")}</button></header>`;
}

function jobById(id) {
  return jobs.find((job) => job.id === id);
}

function openJobDrawer(id) {
  const job = jobById(id);
  if (!job) return;
  const saved = state.savedIds.has(job.id);
  const logo = job.logo.endsWith(".svg")
    ? `<img src="${escapeHTML(job.logo)}" alt="" />`
    : `<span>${escapeHTML(job.logo)}</span>`;
  showOverlay(`<aside class="drawer" role="dialog" aria-modal="true" aria-labelledby="job-drawer-title">
    <header class="modal-header"><h2 id="job-drawer-title">岗位详情</h2><button class="close-button" type="button" data-close-overlay aria-label="关闭">${icon("x")}</button></header>
    <div class="drawer-content">
      <div class="job-detail-header">
        <div class="company-logo ${job.logoClass}">${logo}</div>
        <div><h3 class="job-detail-title">${escapeHTML(job.title)}</h3><div class="job-detail-company">${escapeHTML(job.company)} · ${escapeHTML(job.companyType)} · ${escapeHTML(job.industry)} · ${escapeHTML(job.location)}</div><div class="detail-tags">${job.skills.map((skill) => `<span>${escapeHTML(skill)}</span>`).join("")}</div></div>
      </div>
      <div class="match-summary" style="--score:${job.score}"><div class="mini-score-ring"><span>${job.score}</span></div><div><strong>${job.scoreLabel} · ${job.stage}</strong><p>匹配分综合当前简历的技能、经验、教育背景和岗位要求。</p></div></div>
      <div class="detail-meta-grid">
        <div>${icon("map-pin")} ${escapeHTML(job.location)}</div><div>${icon("clock")} ${escapeHTML(job.type)} · ${escapeHTML(job.experience)}</div>
        <div>${icon("wallet")} ${escapeHTML(job.salary)}</div><div>${icon("building")} ${escapeHTML(job.workMode)}</div>
      </div>
      <section class="detail-section"><h3>岗位简介</h3><p>${escapeHTML(job.summary)}</p></section>
      <section class="detail-section"><h3>你会负责</h3><ul>${job.responsibilities.map((item) => `<li>${escapeHTML(item)}</li>`).join("")}</ul></section>
      <section class="detail-section"><h3>岗位要求</h3><ul>${job.requirements.map((item) => `<li>${escapeHTML(item)}</li>`).join("")}</ul></section>
    </div>
    <footer class="drawer-footer"><button class="secondary-button" type="button" data-bookmark="${job.id}">${icon("bookmark")} ${saved ? "已收藏" : "收藏"}</button><a class="primary-button" href="${escapeHTML(job.detailUrl)}" target="_blank" rel="noreferrer">${icon("external-link")} 打开官网职位</a></footer>
  </aside>`, true);
}

function openAutofillModal(jobId = null) {
  const job = jobId ? jobById(jobId) : null;
  const target = job ? `${job.company} · ${job.title}` : "当前招聘页";
  showOverlay(`<section class="modal wide" role="dialog" aria-modal="true" aria-labelledby="autofill-title">
    ${modalHeader("秒投预览")}
    <div class="modal-body">
      <div class="autofill-header"><span class="autofill-icon">${icon("zap")}</span><div><strong id="autofill-title">页面已完成只读分析</strong><span>识别到 18 个字段，其中 15 个可由当前简历自动填写。</span></div></div>
      <div class="autofill-summary">
        <div class="summary-box"><span>当前简历</span><strong>AI 产品经理 · 中文版</strong></div>
        <div class="summary-box"><span>目标岗位</span><strong>${escapeHTML(target)}</strong></div>
      </div>
      <div class="field-preview" aria-label="字段预览">
        <div class="field-preview-row"><strong>姓名</strong><span>林知夏</span><span class="field-status">已准备</span></div>
        <div class="field-preview-row"><strong>手机号</strong><span>138 **** 0921</span><span class="field-status">已准备</span></div>
        <div class="field-preview-row"><strong>电子邮箱</strong><span>linzhixia@example.com</span><span class="field-status">已准备</span></div>
        <div class="field-preview-row"><strong>工作经历</strong><span>AI 产品经理 · 3 年经验</span><span class="field-status">已准备</span></div>
        <div class="field-preview-row"><strong>教育经历</strong><span>硕士 · 信息管理</span><span class="field-status">已准备</span></div>
        <div class="field-preview-row"><strong>到岗时间</strong><span>页面选项需本人确认</span><span class="field-status" style="color:#a26700">需人工</span></div>
      </div>
      <div class="safety-banner">${icon("shield")} 原型仅展示交互，不连接真实招聘页、不写入字段，也不会提交申请。</div>
      <div class="modal-actions"><button class="secondary-button" type="button" data-close-overlay>取消</button><button class="primary-button" type="button" data-action="start-fill">${icon("zap")} 开始填写（原型）</button></div>
    </div>
  </section>`);
}

function openAddResumeModal() {
  showOverlay(`<section class="modal" role="dialog" aria-modal="true" aria-labelledby="add-resume-title">
    ${modalHeader("添加简历")}
    <div class="modal-body">
      <form id="add-resume-form">
        <label class="upload-zone" for="resume-file">
          <span class="upload-icon">${icon("upload")}</span>
          <strong id="add-resume-title">上传 PDF 或 Word 简历</strong>
          <p>文件名只会用于原型展示，不会上传到服务器。</p>
          <input class="sr-only" id="resume-file" name="file" type="file" accept=".pdf,.doc,.docx" />
          <button class="secondary-button" type="button" data-action="trigger-upload">选择文件</button>
        </label>
        <div class="field-stack">
          <div class="input-group"><label for="resume-name">简历名称</label><input id="resume-name" name="name" value="AI 产品经理 · 中文版" maxlength="40" required /></div>
          <div class="input-group"><label for="resume-target">目标岗位</label><select id="resume-target" name="target"><option>AI 产品经理</option><option>大模型产品经理</option><option>数据产品经理</option><option>产品实习生</option></select></div>
        </div>
        <div class="modal-actions"><button class="secondary-button" type="button" data-close-overlay>取消</button><button class="primary-button" type="submit">${icon("plus")} 创建并解析</button></div>
      </form>
    </div>
  </section>`);
}

function openResumeMenu(id) {
  const resume = state.resumes.find((item) => item.id === id);
  if (!resume) return;
  showOverlay(`<section class="modal" role="dialog" aria-modal="true" aria-labelledby="resume-menu-title">
    ${modalHeader(resume.name)}
    <div class="modal-body">
      <div class="resume-actions">
        ${resume.primary ? "" : `<button class="resume-action" type="button" data-action="set-primary" data-resume-id="${resume.id}">${icon("star")} 设为主简历</button>`}
        <button class="resume-action" type="button" data-action="rename-resume" data-resume-id="${resume.id}">${icon("edit")} 重命名</button>
        <button class="resume-action danger" type="button" data-action="delete-resume" data-resume-id="${resume.id}">${icon("trash")} 删除简历</button>
      </div>
    </div>
  </section>`);
}

function openRenameResumeModal(id) {
  const resume = state.resumes.find((item) => item.id === id);
  if (!resume) return;
  showOverlay(`<section class="modal" role="dialog" aria-modal="true" aria-labelledby="rename-title">
    ${modalHeader("重命名简历")}
    <div class="modal-body"><form id="rename-resume-form" data-resume-id="${id}"><div class="input-group"><label id="rename-title" for="rename-input">简历名称</label><input id="rename-input" name="name" value="${escapeHTML(resume.name)}" maxlength="40" required /></div><div class="modal-actions"><button class="secondary-button" type="button" data-close-overlay>取消</button><button class="primary-button" type="submit">保存名称</button></div></form></div>
  </section>`);
}

function openDeleteResumeModal(id) {
  const resume = state.resumes.find((item) => item.id === id);
  if (!resume) return;
  showOverlay(`<section class="modal" role="dialog" aria-modal="true" aria-labelledby="delete-title">
    ${modalHeader("删除简历")}
    <div class="modal-body"><p id="delete-title" style="margin:0;color:#5f6873;font-size:11px;line-height:1.7">确认删除「${escapeHTML(resume.name)}」？该操作仅影响当前原型状态。</p><div class="modal-actions"><button class="secondary-button" type="button" data-close-overlay>取消</button><button class="primary-button" type="button" data-action="confirm-delete" data-resume-id="${id}">删除</button></div></div>
  </section>`);
}

function resetFilters() {
  state.filters = { city: "all", role: "ai", type: "all", date: "8760" };
  state.search = "";
  state.openFilter = null;
  state.tab = "recommended";
  state.selectedJobId = "sany-ai-evaluator";
  render();
}

document.addEventListener("click", (event) => {
  const nav = event.target.closest("[data-nav]");
  if (nav) {
    event.preventDefault();
    navigate(nav.dataset.nav);
    return;
  }

  const tab = event.target.closest("[data-tab]");
  if (tab) {
    state.tab = tab.dataset.tab;
    state.openFilter = null;
    render();
    return;
  }

  const filter = event.target.closest("[data-filter]");
  if (filter) {
    state.openFilter = state.openFilter === filter.dataset.filter ? null : filter.dataset.filter;
    renderAppOnly();
    return;
  }

  const filterOption = event.target.closest("[data-filter-option]");
  if (filterOption) {
    state.filters[filterOption.dataset.filterOption] = filterOption.dataset.value;
    state.openFilter = null;
    renderAppOnly();
    return;
  }

  const sort = event.target.closest("[data-sort]");
  if (sort) {
    state.sort = state.sort === "match" ? "newest" : "match";
    renderAppOnly();
    return;
  }

  const detailJump = event.target.closest("[data-detail-jump]");
  if (detailJump) {
    const target = document.getElementById(detailJump.dataset.detailJump);
    const body = $(".embedded-job-dialog-body");
    if (target && body) {
      $$(".detail-jumpbar button").forEach((button) => button.classList.toggle("active", button === detailJump));
      body.scrollTo({ top: target.getBoundingClientRect().top - body.getBoundingClientRect().top + body.scrollTop - 8, behavior: "smooth" });
    }
    return;
  }

  const bookmark = event.target.closest("[data-bookmark]");
  if (bookmark) {
    const id = bookmark.dataset.bookmark;
    if (state.savedIds.has(id)) {
      state.savedIds.delete(id);
      showToast("已取消收藏");
    } else {
      state.savedIds.add(id);
      showToast("已收藏岗位");
    }
    renderAppOnly();
    return;
  }

  const job = event.target.closest("[data-job]");
  if (job) {
    state.selectedJobId = job.dataset.job;
    refreshJobResults();
    revealJobPreviewOnSmallScreen();
    return;
  }

  const hide = event.target.closest("[data-hide]");
  if (hide) {
    state.hiddenIds.add(hide.dataset.hide);
    render();
    showToast("已隐藏该岗位，可在“隐藏岗位”中恢复");
    return;
  }

  const autofill = event.target.closest("[data-autofill]");
  if (autofill) {
    closeOverlay();
    openAutofillModal(autofill.dataset.autofill);
    return;
  }

  const resumeMore = event.target.closest("[data-resume-more]");
  if (resumeMore) {
    openResumeMenu(resumeMore.dataset.resumeMore);
    return;
  }

  const close = event.target.closest("[data-close-overlay]");
  if (close) {
    closeOverlay();
    return;
  }

  if (event.target.matches("[data-overlay]")) {
    closeOverlay();
    return;
  }

  const setting = event.target.closest("[data-setting]");
  if (setting) {
    const next = setting.getAttribute("aria-checked") !== "true";
    setting.setAttribute("aria-checked", String(next));
    showToast(next ? "设置已开启" : "设置已关闭");
    return;
  }

  const action = event.target.closest("[data-action]");
  if (!action) {
    if (state.openFilter) {
      state.openFilter = null;
      renderAppOnly();
    }
    return;
  }

  switch (action.dataset.action) {
    case "upgrade":
      showToast("升级入口为原型占位，不触发真实付费");
      break;
    case "notifications":
      showToast("暂无新通知");
      break;
    case "profile":
      showToast("账号资料入口将在正式版接入");
      break;
    case "ask":
      showToast("AI 问答面板为原型占位");
      break;
    case "hidden-jobs":
      if (state.hiddenIds.size) {
        state.hiddenIds.clear();
        render();
        showToast("已恢复全部隐藏岗位");
      } else {
        showToast("暂无隐藏岗位");
      }
      break;
    case "all-filters":
      showToast("高级筛选面板为原型占位");
      break;
    case "toggle-saved-view":
      state.tab = state.tab === "saved" ? "recommended" : "saved";
      state.openFilter = null;
      renderAppOnly();
      break;
    case "edit-filters":
      showToast("可在上方筛选栏调整岗位偏好");
      break;
    case "reset-filters":
      resetFilters();
      break;
    case "add-resume":
      openAddResumeModal();
      break;
    case "trigger-upload":
      $("#resume-file")?.click();
      break;
    case "recheck-plugin":
      showToast("正在检测 Chrome 插件…");
      setTimeout(() => showToast("插件已连接 · v0.1.45"), 900);
      break;
    case "open-autofill":
      openAutofillModal();
      break;
    case "start-fill":
      action.disabled = true;
      action.textContent = "正在准备填写计划…";
      setTimeout(() => {
        closeOverlay();
        showToast("原型演示结束：不写入页面，也不会提交申请");
      }, 900);
      break;
    case "set-primary":
      state.resumes = state.resumes.map((resume) => ({ ...resume, primary: resume.id === action.dataset.resumeId }));
      closeOverlay();
      render();
      showToast("已设为主简历");
      break;
    case "rename-resume":
      openRenameResumeModal(action.dataset.resumeId);
      break;
    case "delete-resume":
      openDeleteResumeModal(action.dataset.resumeId);
      break;
    case "confirm-delete":
      if (state.resumes.length === 1) {
        showToast("至少保留一份简历");
        break;
      }
      state.resumes = state.resumes.filter((resume) => resume.id !== action.dataset.resumeId);
      if (!state.resumes.some((resume) => resume.primary)) state.resumes[0].primary = true;
      closeOverlay();
      render();
      showToast("简历已删除");
      break;
    default:
      break;
  }
});

document.addEventListener("input", (event) => {
  if (event.target.id === "job-search") {
    state.search = event.target.value;
    refreshJobResults();
  }

  if (event.target.id === "resume-file" && event.target.files?.[0]) {
    const nameInput = $("#resume-name");
    if (nameInput) nameInput.value = event.target.files[0].name.replace(/\.(pdf|docx?|PDF|DOCX?)$/, "");
  }
});

document.addEventListener("submit", (event) => {
  if (event.target.id === "add-resume-form") {
    event.preventDefault();
    const data = new FormData(event.target);
    const name = String(data.get("name") || "未命名简历").trim();
    state.resumes.push({
      id: `resume-${Date.now()}`,
      name,
      target: String(data.get("target") || "AI 产品经理"),
      modified: "刚刚",
      created: "刚刚",
      status: "解析中",
      primary: state.resumes.length === 0,
    });
    closeOverlay();
    render();
    showToast("已创建简历，原型中显示为“解析中”");
    return;
  }

  if (event.target.id === "rename-resume-form") {
    event.preventDefault();
    const id = event.target.dataset.resumeId;
    const name = String(new FormData(event.target).get("name") || "").trim();
    state.resumes = state.resumes.map((resume) => (resume.id === id ? { ...resume, name, modified: "刚刚" } : resume));
    closeOverlay();
    render();
    showToast("简历名称已更新");
  }
});

document.addEventListener("keydown", (event) => {
  const jobCard = event.target.closest(".job-list-card[data-job]");
  if (jobCard && (event.key === "Enter" || event.key === " ")) {
    event.preventDefault();
    state.selectedJobId = jobCard.dataset.job;
    refreshJobResults();
    revealJobPreviewOnSmallScreen();
    return;
  }

  if (event.key === "Escape") {
    if ($("#overlay-root").children.length) closeOverlay();
    else if (state.openFilter) {
      state.openFilter = null;
      renderAppOnly();
    }
  }
});

window.addEventListener("hashchange", () => {
  const next = location.hash.replace("#", "") || "jobs";
  if (labels[next] && next !== state.view) {
    state.view = next;
    render();
    window.scrollTo({ top: 0, behavior: "instant" });
  }
});

window.addEventListener("resize", updateSidebarIndicator);

if (!labels[state.view]) state.view = "jobs";
render();
