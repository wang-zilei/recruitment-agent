/** 文件作用：驱动中文前端原型的页面切换、筛选、弹窗和本地交互状态。 */

const icon = (name, className = "") =>
  `<svg class="${className}" aria-hidden="true"><use href="#i-${name}"></use></svg>`;

const jobs = [
  {
    id: "bd-agent-pm",
    title: "AI 产品经理（智能体方向）",
    company: "字节跳动",
    companyDesc: "内容与 AI 产品平台",
    logo: "BD",
    logoClass: "byte",
    posted: "2 小时前发布",
    postedHours: 2,
    freshLabel: "优先投递",
    location: "北京 · 海淀区",
    workMode: "现场办公",
    type: "全职",
    experience: "3-5 年",
    salary: "30K-50K · 15 薪",
    skills: ["Agent 产品", "大模型应用", "B 端产品"],
    families: ["ai", "agent"],
    score: 92,
    scoreLabel: "高度匹配",
    stage: "优先考虑",
    applicants: "24 人近期申请",
    summary: "负责企业级智能体产品的需求定义与落地，协同算法、设计和研发完成从场景验证到规模化上线。",
    responsibilities: [
      "梳理企业知识问答、流程自动化等 Agent 场景，定义产品边界和成功指标。",
      "与算法团队共同完成模型能力评估、提示词策略和评测集设计。",
      "推动设计、研发和交付团队完成版本迭代，并跟踪真实使用效果。",
    ],
    requirements: [
      "3 年以上产品经验，至少 1 年 AI 产品或企业服务产品经验。",
      "理解大模型、RAG、Agent 的基本能力和限制。",
      "能把模糊业务问题拆成可验证的产品方案。",
    ],
  },
  {
    id: "ali-llm-pm",
    title: "大模型产品经理（企业服务）",
    company: "阿里巴巴",
    companyDesc: "企业智能与云服务",
    logo: "A",
    logoClass: "ali",
    posted: "8 小时前发布",
    postedHours: 8,
    freshLabel: "新发布",
    location: "杭州 · 余杭区",
    workMode: "混合办公",
    type: "全职",
    experience: "5-10 年",
    salary: "35K-55K · 16 薪",
    skills: ["大模型平台", "企业服务", "商业化"],
    families: ["ai", "agent"],
    score: 88,
    scoreLabel: "强匹配",
    stage: "经验匹配",
    applicants: "18 人近期申请",
    summary: "面向企业客户规划大模型应用平台，负责产品路线、行业方案和商业化验证。",
    responsibilities: [
      "定义企业大模型平台的能力地图和版本节奏。",
      "联合行业团队打磨可复制的客户方案。",
      "建立产品使用、留存和商业转化指标。",
    ],
    requirements: [
      "具备复杂 B 端产品的完整生命周期经验。",
      "熟悉企业软件采购、交付和客户成功流程。",
      "对大模型应用有持续实践。",
    ],
  },
  {
    id: "red-ai-intern",
    title: "AI 产品实习生（内容生成）",
    company: "小红书",
    companyDesc: "内容社区与创作工具",
    logo: "RED",
    logoClass: "red",
    posted: "20 小时前发布",
    postedHours: 20,
    freshLabel: "急招",
    location: "上海 · 黄浦区",
    workMode: "现场办公",
    type: "实习",
    experience: "在校生",
    salary: "250-350 元/天",
    skills: ["内容生成", "用户研究", "A/B 实验"],
    families: ["ai", "intern"],
    score: 84,
    scoreLabel: "较高匹配",
    stage: "成长阶段",
    applicants: "36 人近期申请",
    summary: "参与内容创作类 AI 功能的用户研究、需求拆解和效果评估，支持产品从概念验证到灰度发布。",
    responsibilities: [
      "访谈创作者，整理内容生成场景中的真实需求。",
      "协助设计评测标准和 A/B 实验。",
      "跟进模型效果、用户反馈和产品数据。",
    ],
    requirements: [
      "2027 届及以后本科或研究生在读。",
      "对内容产品和大模型应用有强烈兴趣。",
      "每周至少到岗 4 天，持续 3 个月以上。",
    ],
  },
  {
    id: "meituan-search-pm",
    title: "AI 产品经理（推荐与搜索）",
    company: "美团",
    companyDesc: "本地生活服务平台",
    logo: "M",
    logoClass: "meituan",
    posted: "3 天前发布",
    postedHours: 72,
    freshLabel: "",
    location: "北京 · 朝阳区",
    workMode: "现场办公",
    type: "全职",
    experience: "3-5 年",
    salary: "28K-45K · 15.5 薪",
    skills: ["推荐策略", "搜索体验", "数据分析"],
    families: ["ai", "data"],
    score: 79,
    scoreLabel: "可投递",
    stage: "继续完善",
    applicants: "40+ 人近期申请",
    summary: "负责本地生活场景中的搜索与推荐体验，围绕用户意图理解、结果排序和供给匹配推进产品优化。",
    responsibilities: [
      "分析搜索无结果、点击偏差和转化流失问题。",
      "设计意图识别、召回和排序相关的产品策略。",
      "与算法团队共同评估线上实验效果。",
    ],
    requirements: [
      "具备搜索、推荐或策略产品经验。",
      "熟练使用 SQL 和常见分析工具。",
      "能清晰表达策略假设和实验结论。",
    ],
  },
];

const filterOptions = {
  city: [
    ["all", "不限城市"],
    ["上海", "上海"],
    ["北京", "北京"],
    ["杭州", "杭州"],
  ],
  role: [
    ["ai", "AI 产品方向"],
    ["agent", "Agent / 大模型"],
    ["data", "数据与策略"],
    ["intern", "产品实习"],
  ],
  type: [
    ["all", "全职 / 实习"],
    ["全职", "全职"],
    ["实习", "实习"],
  ],
  date: [
    ["168", "7 天内发布"],
    ["24", "24 小时内"],
    ["72", "3 天内"],
  ],
};

const state = {
  view: location.hash.replace("#", "") || "jobs",
  tab: "recommended",
  search: "",
  sort: "match",
  openFilter: null,
  connected: true,
  hiddenIds: new Set(),
  savedIds: new Set(["ali-llm-pm"]),
  filters: { city: "all", role: "ai", type: "all", date: "168" },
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
    const tabItems = [
      ["recommended", "推荐", jobs.filter((job) => !state.hiddenIds.has(job.id)).length],
      ["saved", "已收藏", state.savedIds.size],
      ["applied", "已投递", 0],
      ["external", "外部岗位", 2],
    ];
    topbar.innerHTML = `${heading}
      <nav class="top-tabs" aria-label="岗位视图">
        ${tabItems.map(([id, text, count]) => `<button class="top-tab ${state.tab === id ? "active" : ""}" type="button" data-tab="${id}">${text}${count ? `<span class="tab-count">${count}</span>` : ""}</button>`).join("")}
      </nav>
      <div class="topbar-spacer"></div>
      <label class="search-box">
        ${icon("search")}
        <span class="sr-only">搜索岗位或公司</span>
        <input id="job-search" type="search" value="${escapeHTML(state.search)}" placeholder="搜索岗位或公司" autocomplete="off" />
      </label>
      <div class="top-actions">
        <button class="upgrade-button" type="button" data-action="upgrade">${icon("gift")}<span>升级 Pro</span></button>
        <button class="top-icon-button desktop-only" type="button" data-action="notifications" aria-label="通知">${icon("bell")}</button>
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

function renderFilterChip(key) {
  const isOpen = state.openFilter === key;
  return `<span class="filter-popover-anchor">
    <button class="filter-chip ${isOpen ? "active" : ""}" type="button" data-filter="${key}" aria-expanded="${isOpen}">
      ${escapeHTML(filterValueLabel(key))}${icon("chevron-down")}
    </button>
    ${isOpen ? `<div class="filter-menu" role="menu">
      ${filterOptions[key].map(([value, label]) => `<button class="${state.filters[key] === value ? "selected" : ""}" type="button" data-filter-option="${key}" data-value="${escapeHTML(value)}">${escapeHTML(label)}${state.filters[key] === value ? icon("check") : ""}</button>`).join("")}
    </div>` : ""}
  </span>`;
}

function currentJobs() {
  let list = jobs.filter((job) => !state.hiddenIds.has(job.id));

  if (state.tab === "saved") list = list.filter((job) => state.savedIds.has(job.id));
  if (state.tab === "applied") list = [];
  if (state.tab === "external") list = list.filter((job) => job.id === "red-ai-intern" || job.id === "meituan-search-pm");

  const query = state.search.trim().toLowerCase();
  if (query) {
    list = list.filter((job) => `${job.title} ${job.company} ${job.skills.join(" ")}`.toLowerCase().includes(query));
  }

  if (state.filters.city !== "all") list = list.filter((job) => job.location.includes(state.filters.city));
  if (state.filters.role !== "ai" || state.tab === "recommended") {
    if (!(state.filters.role === "ai" && state.tab === "recommended")) {
      list = list.filter((job) => job.families.includes(state.filters.role));
    }
  }
  if (state.filters.type !== "all") list = list.filter((job) => job.type === state.filters.type);
  list = list.filter((job) => job.postedHours <= Number(state.filters.date));

  if (state.sort === "match") list.sort((a, b) => b.score - a.score);
  if (state.sort === "newest") list.sort((a, b) => a.postedHours - b.postedHours);
  return list;
}

function renderScorePanel(job) {
  const factors = [
    ["经验", Math.min(99, job.score + 2)],
    ["技能", Math.max(58, job.score - 1)],
    ["学历", Math.max(55, job.score - 7)],
  ];
  return `<aside class="score-panel" style="--score:${job.score}" aria-label="岗位匹配度 ${job.score}%">
    <div class="score-ring"><div class="score-value">${job.score}<small>%</small></div></div>
    <div class="score-label">${job.scoreLabel}</div>
    <div class="score-stage">${job.stage}</div>
    <div class="score-breakdown">
      ${factors.map(([label, value]) => `<div class="score-factor"><span>${label}</span><div class="score-bar"><i style="width:${value}%"></i></div><strong>${value}%</strong></div>`).join("")}
    </div>
  </aside>`;
}

function renderJobCard(job) {
  const saved = state.savedIds.has(job.id);
  return `<article class="job-card" aria-labelledby="title-${job.id}">
    <div class="job-main">
      <div class="job-header">
        <div class="company-logo ${job.logoClass}" aria-hidden="true">${job.logo}</div>
        <div>
          <div class="job-status-line">
            <span class="job-time">${job.posted}</span>
            ${job.freshLabel ? pill(job.freshLabel, "green") : ""}
          </div>
          <h2 class="job-title" id="title-${job.id}"><button type="button" data-job="${job.id}">${escapeHTML(job.title)}</button></h2>
          <div class="company-line"><strong>${escapeHTML(job.company)}</strong><span>/ ${escapeHTML(job.companyDesc)}</span></div>
        </div>
        <button class="icon-button" type="button" data-job="${job.id}" aria-label="查看岗位详情">${icon("more")}</button>
      </div>
      <div class="job-meta">
        <div class="job-meta-item">${icon("map-pin")}<span>${escapeHTML(job.location)} · ${escapeHTML(job.workMode)}</span></div>
        <div class="job-meta-item">${icon("clock")}<span>${escapeHTML(job.type)} · ${escapeHTML(job.experience)}</span></div>
        <div class="job-meta-item">${icon("wallet")}<span>${escapeHTML(job.salary)}</span></div>
        <div class="job-meta-item">${icon("building")}<span>${escapeHTML(job.companyDesc)}</span></div>
      </div>
      <div class="job-skills">${job.skills.map((skill) => `<span>${escapeHTML(skill)}</span>`).join("")}</div>
      <div class="job-footer">
        <span class="applicant-note">${escapeHTML(job.applicants)}</span>
        <button class="card-action icon-only" type="button" data-hide="${job.id}" aria-label="隐藏岗位">${icon("eye-off")}</button>
        <button class="card-action icon-only" type="button" data-bookmark="${job.id}" aria-pressed="${saved}" aria-label="${saved ? "取消收藏" : "收藏岗位"}">${icon("bookmark")}</button>
        <button class="card-action ask" type="button" data-action="ask" data-job-id="${job.id}">${icon("sparkles")}<span>问 AI</span></button>
        <button class="card-action apply" type="button" data-autofill="${job.id}">${icon("zap")} 秒投此岗位</button>
      </div>
    </div>
    ${renderScorePanel(job)}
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

  $("#app").innerHTML = `<div class="jobs-layout">
    <section class="jobs-column" aria-label="推荐岗位列表">
      <div class="filter-card">
        ${renderFilterChip("city")}
        ${renderFilterChip("role")}
        ${renderFilterChip("type")}
        ${renderFilterChip("date")}
        <button class="filter-chip emphasis" type="button" data-action="hidden-jobs">${icon("eye-off")} 隐藏岗位</button>
        <span class="topbar-spacer"></span>
        <button class="filter-chip primary-filter" type="button" data-action="all-filters">${icon("sliders")} 全部筛选</button>
      </div>
      <div class="filter-result-head">
        <div class="result-count"><strong>${list.length}</strong><span>个岗位符合当前偏好</span></div>
        <button class="sort-button" type="button" data-sort>${state.sort === "match" ? "匹配优先" : "最新发布"}${icon("chevron-down")}</button>
      </div>
      <div class="minimal-list-placeholder" role="status">
        <span class="placeholder-badge">最小化复刻</span>
        <h2>岗位列表区域</h2>
        <p>本轮只保留页面骨架、筛选、导航和三端入口，岗位卡片与详情暂不复刻。</p>
        <div class="placeholder-skeleton" aria-hidden="true">
          <span></span><span></span><span></span>
        </div>
      </div>
    </section>
  </div>`;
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
  showOverlay(`<aside class="drawer" role="dialog" aria-modal="true" aria-labelledby="job-drawer-title">
    <header class="modal-header"><h2 id="job-drawer-title">岗位详情</h2><button class="close-button" type="button" data-close-overlay aria-label="关闭">${icon("x")}</button></header>
    <div class="drawer-content">
      <div class="job-detail-header">
        <div class="company-logo ${job.logoClass}">${job.logo}</div>
        <div><h3 class="job-detail-title">${escapeHTML(job.title)}</h3><div class="job-detail-company">${escapeHTML(job.company)} · ${escapeHTML(job.companyDesc)}</div><div class="detail-tags">${job.skills.map((skill) => `<span>${escapeHTML(skill)}</span>`).join("")}</div></div>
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
    <footer class="drawer-footer"><button class="secondary-button" type="button" data-bookmark="${job.id}">${icon("bookmark")} ${saved ? "已收藏" : "收藏"}</button><button class="primary-button" type="button" data-autofill="${job.id}">${icon("zap")} 秒投此岗位</button></footer>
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
  state.filters = { city: "all", role: "ai", type: "all", date: "168" };
  state.search = "";
  state.openFilter = null;
  state.tab = "recommended";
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

  const job = event.target.closest("[data-job]");
  if (job && !event.target.closest("[data-action]")) {
    openJobDrawer(job.dataset.job);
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
    closeOverlay();
    render();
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
    renderAppOnly();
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
