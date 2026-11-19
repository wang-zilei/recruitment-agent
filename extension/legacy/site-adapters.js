/**
 * 文件作用：配置化站点适配器注册、页面检测和记录型字段编排。
 * 输入输出：接收站点配置与本地资料，输出支持状态、字段清单和字段级填写报告。
 * 副作用：在当前页面执行适配器允许的控件写入；不处理登录、上传和最终提交。
 */
(function (root) {
  const adapters = [];
  const CONTROL_SELECTOR = "input:not([type=hidden]):not([type=file]), textarea, select, [role=combobox], [contenteditable=true]";

  function normalize(value) {
    return String(value || "")
      .replace(/\s+/g, "")
      .replace(/[：:*（）()]/g, "")
      .toLowerCase();
  }

  function visible(element) {
    if (!element) return false;
    const style = window.getComputedStyle(element);
    const rect = element.getBoundingClientRect();
    return style.display !== "none" && style.visibility !== "hidden" && rect.width + rect.height > 0;
  }

  function textOf(element) {
    return (element && (element.innerText || element.textContent) || "").replace(/\s+/g, " ").trim();
  }

  function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  function setNativeValue(element, value) {
    if (!element) return false;
    if (element.isContentEditable) {
      element.textContent = value;
    } else {
      const proto = element.tagName === "TEXTAREA" ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
      const descriptor = Object.getOwnPropertyDescriptor(proto, "value");
      if (descriptor && descriptor.set) descriptor.set.call(element, value);
      else element.value = value;
    }
    element.dispatchEvent(new Event("input", { bubbles: true }));
    element.dispatchEvent(new Event("change", { bubbles: true }));
    element.dispatchEvent(new Event("blur", { bubbles: true }));
    return true;
  }

  function matchesPattern(pattern, value) {
    if (pattern instanceof RegExp) return pattern.test(value);
    return String(value || "").includes(String(pattern || ""));
  }

  function matchesLocation(adapter, locationLike) {
    if (!locationLike) return false;
    if (!adapter.hosts.some((pattern) => matchesPattern(pattern, locationLike.hostname || ""))) return false;
    if (adapter.urlIncludes.length && !adapter.urlIncludes.some((part) => matchesPattern(part, locationLike.href || ""))) return false;
    return true;
  }

  function resolve(locationLike) {
    return adapters.find((adapter) => matchesLocation(adapter, locationLike)) || null;
  }

  function pageText() {
    return textOf(document.body);
  }

  function hasFormSurface() {
    return Boolean(document.querySelector(CONTROL_SELECTOR));
  }

  function hasPageSignals(config) {
    if (!config.pageLabels.length) return true;
    const body = normalize(pageText());
    return config.pageLabels.some((label) => body.includes(normalize(label)));
  }

  function detect(config) {
    const hostMatched = config.hosts.some((pattern) => matchesPattern(pattern, location.hostname));
    const urlMatched = !config.urlIncludes.length || config.urlIncludes.some((part) => matchesPattern(part, location.href));
    const signalMatched = hasPageSignals(config);
    const formSurface = hasFormSurface();
    const fillable = Boolean(config.fillEnabled && formSurface && signalMatched);
    return {
      adapter: config.id,
      name: config.name,
      supported: Boolean(hostMatched && urlMatched && signalMatched),
      fillable,
      evidenceLevel: config.evidenceLevel,
      url: location.href,
      title: document.title,
      pageType: config.pageType,
      formSurface,
      controls: document.querySelectorAll(CONTROL_SELECTOR).length,
      fields: inventory(),
      reason: fillable ? "fillable_form" : "pending_field_verification",
    };
  }

  function candidateContainers() {
    return [...document.querySelectorAll("label, .ant-form-item, .el-form-item, .next-form-item, [role=group], [class*='form-item'], [class*='field'], [class*='formItem']")]
      .filter(visible);
  }

  function isLabelMatch(containerText, label) {
    const text = normalize(containerText);
    const wanted = normalize(label);
    if (!text || !wanted) return false;
    return text === wanted || text.startsWith(wanted) || text.includes(wanted);
  }

  function containersByLabels(labels) {
    const found = [];
    const seen = new Set();
    for (const container of candidateContainers()) {
      if (!container.querySelector(CONTROL_SELECTOR)) continue;
      const text = textOf(container);
      if (!labels.some((label) => isLabelMatch(text, label))) continue;
      if (seen.has(container)) continue;
      seen.add(container);
      found.push(container);
    }
    return found.sort((a, b) => {
      if (a === b) return 0;
      return a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1;
    });
  }

  function controlOf(container) {
    return container && container.querySelector(CONTROL_SELECTOR);
  }

  function clearOnly(control) {
    if (!control || control.getAttribute("type") === "file") return;
    if (control.tagName === "SELECT") {
      control.selectedIndex = 0;
      control.dispatchEvent(new Event("change", { bubbles: true }));
      return;
    }
    if (control.tagName === "INPUT" && /checkbox|radio/i.test(control.type || "")) return;
    if (control.isContentEditable) control.textContent = "";
    else if ("value" in control) setNativeValue(control, "");
  }

  async function setSelect(container, value) {
    const control = controlOf(container);
    if (!control) return "failed";
    if (control.tagName === "SELECT") {
      const option = [...control.options].find((item) => item.text.trim() === value)
        || [...control.options].find((item) => item.text.includes(value));
      if (!option) return "needs_review";
      control.value = option.value;
      control.dispatchEvent(new Event("change", { bubbles: true }));
      return "filled";
    }
    control.click();
    await sleep(120);
    const options = [...document.querySelectorAll("[role=option], .ant-select-item-option, .el-select-dropdown__item, .next-menu-item, li")]
      .filter(visible);
    const match = options.find((item) => textOf(item) === value)
      || options.find((item) => textOf(item).includes(value));
    if (!match) {
      document.body.click();
      return "needs_review";
    }
    match.click();
    await sleep(80);
    return "filled";
  }

  async function setRadio(container, value) {
    const candidates = [...container.querySelectorAll("label, button, [role=radio], span, div")].filter(visible);
    const match = candidates.find((item) => textOf(item) === value)
      || candidates.find((item) => textOf(item).includes(value));
    if (!match) return "needs_review";
    (match.querySelector("input[type=radio]") || match).click();
    return "filled";
  }

  async function setTextField(container, value) {
    const control = controlOf(container);
    if (!control) return "failed";
    if (control.getAttribute("type") === "file") return "skipped";
    clearOnly(control);
    setNativeValue(control, value);
    return "filled";
  }

  /**
   * 输入：报告数组、标准字段名、页面标签别名、控件类型、目标值和可选记录索引。
   * 输出：字段执行状态字符串，并向报告追加一条结果。
   * 副作用：在唯一候选容器内调用统一执行器或兼容旧驱动写入并回读。
   */
  async function fillField(report, field, aliases, kind, value, recordIndex) {
    if (!value) {
      report.push({ field, status: "skipped", reason: "empty", recordIndex });
      return "skipped";
    }
    const containers = containersByLabels(aliases);
    const container = containers[recordIndex === undefined ? 0 : recordIndex];
    if (!container) {
      report.push({ field, status: "needs_review", reason: "field_not_found", recordIndex });
      return "needs_review";
    }
    const control = controlOf(container);
    const executor = root.JobfillFormExecutor;
    if (executor && control) {
      const executorKind = kind === "radio"
        ? "radio"
        : kind === "select" && control.tagName !== "SELECT"
          ? "dropdown"
          : kind;
      const result = await executor.execute({ element: control, group: container, kind: executorKind }, value);
      report.push({ field, status: result.status, reason: result.reason, recordIndex });
      return result.status;
    }
    let status = "failed";
    if (kind === "select") status = await setSelect(container, value);
    else if (kind === "radio") status = await setRadio(container, value);
    else status = await setTextField(container, value);
    report.push({ field, status, recordIndex });
    return status;
  }

  function inventory() {
    return [...document.querySelectorAll(CONTROL_SELECTOR)]
      .filter(visible)
      .slice(0, 200)
      .map((control) => {
        const container = control.closest("label, .ant-form-item, .el-form-item, .next-form-item, [role=group], [class*='form-item'], [class*='field']");
        return {
          tag: control.tagName.toLowerCase(),
          type: control.getAttribute("type") || "",
          name: control.getAttribute("name") || "",
          id: control.getAttribute("id") || "",
          placeholder: control.getAttribute("placeholder") || "",
          ariaLabel: control.getAttribute("aria-label") || "",
          label: container ? textOf(container).slice(0, 120) : "",
          required: control.required || control.getAttribute("aria-required") === "true",
        };
      });
  }

  function profileArray(profile, key) {
    return profile && Array.isArray(profile[key]) ? profile[key] : [];
  }

  function shouldFillIdNumber(options) {
    return !options || options.fillIdNumber !== false;
  }

  async function fillBasic(report, data, options, config) {
    for (const field of config.basicFields) {
      if (field.key === "idNumber" && !shouldFillIdNumber(options)) {
        report.push({ field: field.path, status: "skipped", reason: "user_controlled_id_number" });
        continue;
      }
      await fillField(report, field.path, field.labels, field.kind || "text", data[field.key]);
    }
  }

  async function ensureRecordCount(group, count) {
    if (!group.addLabelKeywords || count <= 0) return;
    let current = containersByLabels(group.fields.flatMap((field) => field.labels)).length;
    let guard = 0;
    while (current < count && guard < count + 2) {
      const button = [...document.querySelectorAll("button, a, span")]
        .filter(visible)
        .find((item) => group.addLabelKeywords.some((keyword) => textOf(item).includes(keyword)));
      if (!button) break;
      button.click();
      await sleep(180);
      current = containersByLabels(group.fields.flatMap((field) => field.labels)).length;
      guard += 1;
    }
  }

  async function fillRecords(report, data, config) {
    for (const group of config.recordGroups) {
      const records = profileArray(data, group.key);
      await ensureRecordCount(group, records.length);
      for (let index = 0; index < records.length; index += 1) {
        const record = records[index];
        for (const field of group.fields) {
          const value = typeof field.value === "function" ? field.value(record) : record[field.key];
          await fillField(report, `${group.path}.${field.key}`, field.labels, field.kind || "text", value, index);
        }
      }
    }
  }

  function summarize(report) {
    return {
      filled: report.filter((item) => item.status === "filled").length,
      skipped: report.filter((item) => item.status === "skipped").length,
      needsReview: report.filter((item) => item.status === "needs_review").length,
      failed: report.filter((item) => item.status === "failed").length,
    };
  }

  function createAdapter(config) {
    return {
      id: config.id,
      name: config.name,
      hosts: config.hosts,
      urlIncludes: config.urlIncludes || [],
      evidenceLevel: config.evidenceLevel,
      pageType: config.pageType,
      fillEnabled: Boolean(config.fillEnabled),
      detect: () => detect(config),
      inventory,
      async fill(profile, options) {
        const state = detect(config);
        if (!state.supported) {
          return { ok: false, reason: "not_supported_page", page: state, report: [] };
        }
        if (!state.fillable) {
          return { ok: false, reason: "pending_field_verification", page: state, report: [] };
        }
        const report = [];
        const data = root.JdPocProfile.flattenProfile(profile || {});
        await fillBasic(report, data, options || {}, config);
        await fillRecords(report, data, config);
        report.push({ field: "files", status: "skipped", reason: "prompt_only" });
        report.push({ field: "save", status: "skipped", reason: "user_click_only" });
        report.push({ field: "submit", status: "skipped", reason: "user_click_only" });
        const summary = summarize(report);
        return {
          ok: summary.filled > 0 && summary.failed === 0 && summary.needsReview === 0,
          page: detect(config),
          summary,
          report
        };
      },
    };
  }

  const configs = [
    {
      id: "tencent",
      name: "腾讯校招",
      hosts: [/^join\.qq\.com$/i],
      urlIncludes: [],
      pageLabels: ["岗位投递", "立即投递", "校园招聘"],
      evidenceLevel: "entry_observed",
      pageType: "recruitment_entry",
      fillEnabled: false,
    },
    {
      id: "baidu",
      name: "百度校招",
      hosts: [/^talent\.baidu\.com$/i],
      urlIncludes: ["/jobs/"],
      pageLabels: ["个人中心", "我的简历", "职位"],
      evidenceLevel: "authenticated_surface_observed",
      pageType: "recruitment_entry",
      fillEnabled: false,
    },
    {
      id: "shopee",
      name: "Shopee 校招",
      hosts: [/^app\.mokahr\.com$/i],
      urlIncludes: ["/campus-recruitment/shopee/"],
      pageLabels: ["职位列表", "Shopee"],
      evidenceLevel: "public_job_list_observed",
      pageType: "job_list",
      fillEnabled: false,
    },
    {
      id: "bytedance",
      name: "字节跳动校招",
      hosts: [/^jobs\.bytedance\.com$/i],
      urlIncludes: ["/campus/"],
      pageLabels: ["校园招聘", "投递简历"],
      evidenceLevel: "pending_live_verification",
      pageType: "campus_application",
      fillEnabled: false,
    },
    {
      id: "alibaba",
      name: "阿里巴巴校招",
      hosts: [/^campus-talent\.alibaba\.com$/i],
      urlIncludes: ["/campus/"],
      pageLabels: ["校园招聘", "职位"],
      evidenceLevel: "entry_observed",
      pageType: "recruitment_entry",
      fillEnabled: false,
    },
    {
      id: "antgroup",
      name: "蚂蚁集团校招",
      hosts: [/^talent\.antgroup\.com$/i],
      urlIncludes: ["/campus"],
      pageLabels: ["校园招聘", "加入意向"],
      evidenceLevel: "entry_observed",
      pageType: "recruitment_entry",
      fillEnabled: false,
    },
    {
      id: "pdd",
      name: "拼多多校招",
      hosts: [/^careers\.pddglobalhr\.com$/i],
      urlIncludes: ["/campus"],
      pageLabels: ["校园招聘", "招聘公告"],
      evidenceLevel: "public_announcement_observed",
      pageType: "announcement_list",
      fillEnabled: false,
    },
    {
      id: "kuaishou",
      name: "快手校招",
      hosts: [/^campus\.kuaishou\.cn$/i],
      urlIncludes: ["/campus/jobs"],
      pageLabels: ["招聘类型", "职位类别", "工作地点"],
      evidenceLevel: "public_job_list_observed",
      pageType: "job_list",
      fillEnabled: false,
    },
    {
      id: "iguopin",
      name: "国聘聚合",
      hosts: [/^cujiuye\.iguopin\.com$/i],
      urlIncludes: ["/job"],
      pageLabels: ["在招职位", "职位类别"],
      evidenceLevel: "public_job_list_observed",
      pageType: "aggregate_job_list",
      fillEnabled: false,
    },
    {
      id: "meituan",
      name: "美团校招",
      hosts: [/^zhaopin\.meituan\.com$/i],
      urlIncludes: ["/web/delivery-confirm"],
      pageLabels: ["教育经历", "工作/实习经历", "投递"],
      evidenceLevel: "delivery_form_observed",
      pageType: "delivery_form",
      fillEnabled: false,
      basicFields: [
        { key: "fullName", path: "basic.fullName", labels: ["真实姓名", "姓名"] },
        { key: "phone", path: "basic.phone", labels: ["手机号码", "手机号"] },
        { key: "email", path: "basic.email", labels: ["邮箱", "电子邮箱", "QQ邮箱"] },
        { key: "idNumber", path: "basic.idNumber", labels: ["证件号码", "身份证号"] },
        { key: "nativePlace", path: "basic.nativePlace", labels: ["籍贯"] },
        { key: "currentLocation", path: "basic.currentLocation", labels: ["现居地", "当前城市", "意向城市"] },
        { key: "selfEvaluation", path: "selfEvaluation", labels: ["自我评价", "个人评价"] },
      ],
      recordGroups: [
        {
          key: "education",
          path: "education",
          addLabelKeywords: ["添加教育", "添加教育经历"],
          fields: [
            { key: "school", labels: ["学校", "毕业院校", "学校名称"] },
            { key: "college", labels: ["学院", "院系"] },
            { key: "major", labels: ["专业"] },
            { key: "degree", labels: ["学历"], kind: "select" },
            { key: "start", labels: ["入学时间", "在校时间", "开始时间"] },
            { key: "end", labels: ["毕业时间", "在校时间", "结束时间"] },
            { key: "ranking", labels: ["成绩排名"] },
            { key: "studyMode", labels: ["是否全日制", "学习形式"], kind: "select" },
          ],
        },
        {
          key: "internships",
          path: "internships",
          addLabelKeywords: ["添加工作", "添加实习", "添加经历"],
          fields: [
            { key: "organization", labels: ["公司", "公司名称", "实习公司"] },
            { key: "role", labels: ["职位", "职位名称", "实习职位"] },
            { key: "start", labels: ["开始时间", "在职时间"] },
            { key: "end", labels: ["结束时间", "在职时间"] },
            { key: "description", labels: ["工作描述", "实习内容", "工作内容"] },
          ],
        },
        {
          key: "work",
          path: "work",
          addLabelKeywords: ["添加工作", "添加工作经历"],
          fields: [
            { key: "organization", labels: ["公司", "公司名称"] },
            { key: "role", labels: ["职位", "职位名称"] },
            { key: "start", labels: ["开始时间", "在职时间"] },
            { key: "end", labels: ["结束时间", "在职时间"] },
            { key: "description", labels: ["工作描述", "工作内容"] },
          ],
        },
        {
          key: "projects",
          path: "projects",
          addLabelKeywords: ["添加项目", "添加项目经历"],
          fields: [
            { key: "name", labels: ["项目名称", "项目"] },
            { key: "role", labels: ["项目角色", "担任角色"] },
            { key: "start", labels: ["开始时间"] },
            { key: "end", labels: ["结束时间"] },
            { key: "description", labels: ["项目描述"] },
          ],
        },
        {
          key: "awards",
          path: "awards",
          addLabelKeywords: ["添加荣誉", "添加荣誉奖励"],
          fields: [
            { key: "name", labels: ["荣誉名称", "奖项名称"] },
            { key: "description", labels: ["荣誉描述"] },
          ],
        },
        {
          key: "papers",
          path: "papers",
          addLabelKeywords: ["添加论文", "添加论文/期刊"],
          fields: [
            { key: "title", labels: ["论文名称", "论文"] },
            { key: "authorOrder", labels: ["作者顺序"], kind: "select" },
            { key: "publishedAt", labels: ["发表时间"] },
            { key: "venue", labels: ["刊物/机构", "期刊"] },
            { key: "details", labels: ["论文详情"] },
          ],
        },
        {
          key: "languages",
          path: "languages",
          addLabelKeywords: ["添加语言", "添加语言水平"],
          fields: [
            { key: "name", labels: ["语种", "语言"] },
            { key: "proficiency", labels: ["熟练程度", "语言水平"], kind: "select" },
          ],
        },
        {
          key: "portfolio",
          path: "portfolio",
          addLabelKeywords: ["添加作品", "添加作品集"],
          fields: [
            { key: "name", labels: ["作品名称"] },
            { key: "url", labels: ["作品链接", "作品集链接"] },
          ],
        },
      ],
    },
  ];

  configs.forEach((config) => adapters.push(createAdapter(config)));

  root.JobfillAdapterRegistry = {
    register(adapter) {
      const index = adapters.findIndex((item) => item.id === adapter.id);
      if (index >= 0) adapters[index] = adapter;
      else adapters.push(adapter);
      return adapter;
    },
    resolve,
    list: () => adapters.map((adapter) => ({
      id: adapter.id,
      name: adapter.name,
      fillEnabled: adapter.fillEnabled,
      hosts: adapter.hosts.map(String),
    })),
  };

  root.JobfillSiteAdapters = {
    createAdapter,
    inventory,
    normalize,
    shouldFillIdNumber,
  };
})(typeof globalThis !== "undefined" ? globalThis : window);
