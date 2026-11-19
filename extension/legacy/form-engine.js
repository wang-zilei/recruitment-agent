/**
 * 文件作用：招聘页面扫描、字段语义规划、重复记录识别和采集编排。
 * 输入输出：接收当前页面 DOM 与确认资料，输出 PageState、FillPlan、PageCapture 或字段级填写结果。
 * 副作用：读取并操作当前页面；实际控件写入委托给 JobfillFormExecutor，不处理侧栏 Store 和最终提交。
 */
(function (root) {
  const CONTROL_SELECTOR = [
    "input:not([type=hidden]):not([type=file]):not([type=submit]):not([type=button]):not([type=image]):not([type=reset])",
    "textarea",
    "select",
    "[contenteditable='true']",
    "[role='combobox']",
    ".ant-select",
    ".el-select",
    ".semi-select",
    ".arco-select",
    ".mtd-select"
  ].join(", ");

  const CONTAINER_SELECTOR = [
    "label",
    ".ant-form-item",
    ".el-form-item",
    ".next-form-item",
    "[role='group']",
    "[class~='form-item']",
    ".mtd-form-item",
    "[class*='fieldItem']",
    "[class*='field-item']",
    "[class*='formItem']",
    "[class*='mtd-form-item']"
  ].join(", ");

  const RADIO_GROUP_SELECTOR = "[role='radiogroup'], .ant-radio-group, [class*='radio-group']";
  const EXCLUSION_SELECTOR = "nav, header, footer, [role='search'], [aria-label*='搜索'], [class*='site-search']";

  const JOB_URL_HINTS = [
    "job", "jobs", "career", "careers", "recruit", "recruitment", "talent",
    "campus", "apply", "application", "resume", "zhaopin", "hire", "hr",
    "candidate", "position", "vacancy", "mokahr", "ats"
  ];

  const JOB_TEXT_HINTS = [
    "校园招聘", "社会招聘", "招聘", "应聘", "投递", "申请职位", "职位申请",
    "工作经历", "教育经历", "实习经历", "项目经历", "求职意向", "简历"
  ];

  const LOGIN_WALL_HINTS = ["请先登录", "登录后申请", "登录/注册"];

  const GROUPS = [
    {
      key: "experienceCombined",
      sourceKeys: ["work", "internships"],
      headingAliases: ["工作/实习经历", "工作及实习经历", "工作实习经历", "工作与实习经历"],
      sectionIds: ["workAndInternshipExperience", "experienceCombined"],
      sectionSelectors: ["[class*='work_experience']", "[class*='work-experience']"],
      fields: [
        { canonical: "experience.organization", valueKey: "organization", kinds: ["text"], aliases: ["公司名称", "公司", "单位", "employer", "company"] },
        { canonical: "experience.role", valueKey: "role", kinds: ["text"], aliases: ["公司职位", "职位名称", "职位", "岗位", "实习职位", "position", "role"] },
        { canonical: "experience.start", valueKey: "start", kinds: ["date", "text"], aliases: ["开始日期", "开始时间", "start date", "start time"] },
        { canonical: "experience.end", valueKey: "end", kinds: ["date", "text"], aliases: ["结束日期", "结束时间", "end date", "end time"] },
        { canonical: "experience.description", valueKey: "description", kinds: ["textarea", "text"], aliases: ["工作描述", "实习内容", "工作内容", "job description", "description"] }
      ]
    },
    {
      key: "work",
      headingAliases: ["工作经历", "工作经验", "work experience"],
      sectionIds: ["workExperience"],
      sectionSelectors: ["[class*='work_experience']", "[class*='work-experience']"],
      fields: [
        { canonical: "work.organization", valueKey: "organization", kinds: ["text"], aliases: ["公司名称", "公司", "单位", "employer", "company"] },
        { canonical: "work.role", valueKey: "role", kinds: ["text"], aliases: ["公司职位", "职位名称", "职位", "岗位", "position", "role"] },
        { canonical: "work.start", valueKey: "start", kinds: ["date", "text"], aliases: ["开始日期", "开始时间", "在开始时间", "start date", "start time", "start_date"] },
        { canonical: "work.end", valueKey: "end", kinds: ["date", "text"], aliases: ["结束日期", "结束时间", "end date", "end time", "end_date"] },
        { canonical: "work.description", valueKey: "description", kinds: ["textarea", "text"], aliases: ["工作描述", "工作内容", "job description", "description"] }
      ]
    },
    {
      key: "internships",
      headingAliases: ["实习经历", "实习经验", "internship experience"],
      sectionIds: ["internshipExperience", "internships", "internship"],
      sectionSelectors: ["[class*='internship']", "[class*='intern_experience']"],
      fields: [
        { canonical: "internships.organization", valueKey: "organization", kinds: ["text"], aliases: ["公司名称", "公司", "单位", "employer", "company"] },
        { canonical: "internships.role", valueKey: "role", kinds: ["text"], aliases: ["职位名称", "职位", "实习职位", "岗位", "position", "role"] },
        { canonical: "internships.start", valueKey: "start", kinds: ["date", "text"], aliases: ["开始日期", "开始时间", "在开始时间", "start date", "start time", "start_date"] },
        { canonical: "internships.end", valueKey: "end", kinds: ["date", "text"], aliases: ["结束日期", "结束时间", "end date", "end time", "end_date"] },
        { canonical: "internships.description", valueKey: "description", kinds: ["textarea", "text"], aliases: ["工作描述", "实习内容", "工作内容", "job description", "description"] }
      ]
    },
    {
      key: "education",
      headingAliases: ["教育经历", "教育信息", "education"],
      sectionIds: ["educationalExperience", "educationExperience", "education"],
      sectionSelectors: ["[class*='edu_experience']", "[class*='education']"],
      fields: [
        { canonical: "education.school", valueKey: "school", kinds: ["text", "select", "dropdown"], aliases: ["毕业院校", "学校名称", "学校", "school", "university"] },
        { canonical: "education.schoolLocation", valueKey: "schoolLocation", kinds: ["text", "select", "dropdown"], aliases: ["学校所在地", "院校所在地", "school location"] },
        { canonical: "education.college", valueKey: "college", kinds: ["text"], aliases: ["学院", "院系", "college", "faculty"] },
        { canonical: "education.major", valueKey: "major", kinds: ["text"], aliases: ["专业名称", "专业", "major"] },
        { canonical: "education.majorCategory", valueKey: "majorCategory", kinds: ["select", "dropdown", "text"], aliases: ["专业类别", "学科类别", "major category"] },
        { canonical: "education.tutorName", valueKey: "tutorName", kinds: ["text"], aliases: ["导师姓名", "导师", "advisor", "tutor"] },
        { canonical: "education.degreeType", valueKey: "studyMode", kinds: ["select", "dropdown"], aliases: ["学历类型", "degree type", "education type"] },
        { canonical: "education.highestDegree", valueKey: "degree", kinds: ["select", "dropdown"], aliases: ["最高学历", "学历", "degree"] },
        { canonical: "education.start", valueKey: "start", kinds: ["date", "text"], aliases: ["开始日期", "入学时间", "开始时间", "start date", "start time", "start_date"] },
        { canonical: "education.end", valueKey: "end", kinds: ["date", "text"], aliases: ["结束日期", "毕业时间", "结束时间", "end date", "end time", "end_date"] }
      ]
    },
    {
      key: "projects",
      headingAliases: ["项目经历", "项目经验", "project experience"],
      sectionIds: ["projectExperience", "projects", "project"],
      sectionSelectors: ["[class*='project']", "[class*='program']", "[class*='campus_experience']"],
      fields: [
        { canonical: "projects.name", valueKey: "name", kinds: ["text"], aliases: ["项目名称", "项目", "project name", "project"] },
        { canonical: "projects.role", valueKey: "role", kinds: ["text"], aliases: ["项目角色", "担任角色", "角色", "project role"] },
        { canonical: "projects.start", valueKey: "start", kinds: ["date", "text"], aliases: ["开始日期", "开始时间", "start date", "start time"] },
        { canonical: "projects.end", valueKey: "end", kinds: ["date", "text"], aliases: ["结束日期", "结束时间", "end date", "end time"] },
        { canonical: "projects.description", valueKey: "description", kinds: ["textarea", "text"], aliases: ["项目描述", "项目内容", "project description"] }
      ]
    },
    {
      key: "awards",
      headingAliases: ["荣誉奖励", "获奖情况", "奖项", "awards"],
      sectionIds: ["awards", "honors", "honor"],
      sectionSelectors: ["[class*='honor']", "[class*='award']"],
      fields: [
        { canonical: "awards.name", valueKey: "name", kinds: ["text"], aliases: ["奖项名称", "荣誉名称", "award name"] },
        { canonical: "awards.date", valueKey: "date", kinds: ["date", "text"], aliases: ["获得时间", "获奖时间", "获奖日期", "award date"] },
        { canonical: "awards.level", valueKey: "level", kinds: ["select", "dropdown", "text"], aliases: ["奖项级别", "奖项等级", "获奖级别", "award level"] }
      ]
    },
    {
      key: "languages",
      headingAliases: ["语言能力", "语言水平", "languages"],
      sectionIds: ["languageAbility", "languages", "language"],
      sectionSelectors: ["[class*='language']", "[class*='skill']"],
      fields: [
        { canonical: "languages.name", valueKey: "name", kinds: ["text", "select", "dropdown"], aliases: ["语种", "语言", "language"] },
        { canonical: "languages.proficiency", valueKey: "proficiency", kinds: ["select", "dropdown", "text"], aliases: ["熟练程度", "语言水平", "proficiency"] },
        { canonical: "languages.certificate", valueKey: "certificate", kinds: ["select", "dropdown", "text"], aliases: ["语言证书", "英语证书", "证书", "certificate"] },
        { canonical: "languages.score", valueKey: "score", kinds: ["text", "number"], aliases: ["证书成绩", "考试成绩", "分数", "score"] }
      ]
    },
    {
      key: "portfolio",
      headingAliases: ["作品集", "portfolio"],
      sectionIds: ["portfolio", "workSamples", "workSample"],
      sectionSelectors: ["[class*='portfolio']", "[class*='work_sample']"],
      fields: [
        { canonical: "portfolio.name", valueKey: "name", kinds: ["text"], aliases: ["作品名称", "作品", "portfolio name"] },
        { canonical: "portfolio.url", valueKey: "url", kinds: ["text"], aliases: ["作品链接", "作品集链接", "portfolio url"] }
      ]
    }
  ];

  const SPECS = [
    {
      key: "basic.fullName",
      valueKey: "fullName",
      kinds: ["text", "textarea"],
      aliases: ["姓名", "真实姓名", "name", "full name", "full_name", "fullname", "applicant name", "candidate name"],
      negatives: ["紧急", "联系人", "亲属", "emergency", "username", "account", "账号", "用户名"]
    },
    {
      key: "basic.phone",
      valueKey: "phone",
      kinds: ["text"],
      aliases: ["手机", "手机号", "手机号码", "联系电话", "电话", "phone", "mobile", "telephone", "tel"],
      negatives: ["备用", "紧急", "传真", "backup", "fax"]
    },
    {
      key: "basic.email",
      valueKey: "email",
      kinds: ["text"],
      aliases: ["邮箱", "电子邮箱", "电子邮件", "email", "e-mail"],
      negatives: ["确认", "confirm"]
    },
    {
      key: "basic.idNumber",
      valueKey: "idNumber",
      kinds: ["text"],
      aliases: ["身份证", "身份证号", "身份证号码", "证件号码", "证件号", "id card", "id number", "idcard", "idno"],
      negatives: ["照片", "photo", "扫描件"]
    },
    {
      key: "basic.birthDate",
      valueKey: "birthDate",
      kinds: ["date", "text", "select", "dropdown"],
      aliases: ["出生日期", "出生年月", "生日", "date of birth", "birthday", "birth date", "bday"],
      negatives: ["年龄", "age"]
    },
    {
      key: "basic.gender",
      valueKey: "gender",
      kinds: ["select", "dropdown", "radio", "text"],
      aliases: ["性别", "gender", "sex"],
      negatives: []
    },
    {
      key: "basic.ethnicity",
      valueKey: "ethnicity",
      kinds: ["select", "dropdown", "text"],
      aliases: ["民族", "ethnicity", "ethnic group"],
      negatives: ["国籍", "nationality"]
    },
    {
      key: "basic.school",
      valueKey: "school",
      kinds: ["text", "select", "dropdown"],
      aliases: ["毕业院校", "学校名称", "学校", "school", "university"],
      negatives: []
    },
    {
      key: "basic.graduationDate",
      valueKey: "graduationDate",
      kinds: ["date", "text", "select", "dropdown"],
      aliases: ["毕业时间", "毕业日期", "毕业年月", "graduation date", "graduation month"],
      negatives: ["开始", "入学", "start"]
    },
    {
      key: "basic.degreeType",
      valueKey: "degreeType",
      kinds: ["select", "dropdown", "text"],
      aliases: ["学历类型", "degree type", "education type"],
      negatives: []
    },
    {
      key: "basic.highestDegree",
      valueKey: "highestDegree",
      kinds: ["select", "dropdown", "text"],
      aliases: ["最高学历", "学历", "highest degree", "degree"],
      negatives: []
    },
    {
      key: "basic.politicalStatus",
      valueKey: "politicalStatus",
      kinds: ["select", "dropdown", "text"],
      aliases: ["政治面貌", "政治状态", "political status"],
      negatives: []
    },
    {
      key: "basic.nativePlace",
      valueKey: "nativePlace",
      kinds: ["select", "dropdown", "text"],
      aliases: ["籍贯", "户籍", "户口所在地", "native place", "hometown"],
      negatives: ["现居", "居住地", "current"]
    },
    {
      key: "basic.currentLocation",
      valueKey: "currentLocation",
      kinds: ["select", "dropdown", "text"],
      aliases: ["现居地", "居住地", "居住城市", "所在地", "所在城市", "当前居住城市", "当前城市", "城市", "city", "location", "current city"],
      negatives: ["籍贯", "户籍", "户口", "意向", "期望"]
    },
    {
      key: "selfEvaluation",
      valueKey: "selfEvaluation",
      kinds: ["textarea", "text"],
      aliases: ["自我评价", "个人评价", "自我介绍", "self evaluation", "self introduction", "summary", "about me"],
      negatives: ["岗位", "职位", "job"]
    }
  ];

  function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  function waitFor(fn, timeout = 2000, interval = 80) {
    const start = Date.now();
    return new Promise((resolve) => {
      function poll() {
        let result = null;
        try {
          result = fn();
        } catch (error) {
          void error;
        }
        if (result) {
          resolve(result);
          return;
        }
        if (Date.now() - start >= timeout) {
          resolve(null);
          return;
        }
        setTimeout(poll, interval);
      }
      poll();
    });
  }

  function visible(el) {
    if (!el) return false;
    const style = window.getComputedStyle(el);
    const rect = el.getBoundingClientRect();
    return style.display !== "none"
      && style.visibility !== "hidden"
      && style.opacity !== "0"
      && rect.width > 0
      && rect.height > 0;
  }

  function visiblePopupNode(el) {
    if (visible(el)) return true;
    let node = el;
    while (node && node !== document.body) {
      const className = String(node.className || "");
      if (className.includes("el-popper") || className.includes("el-select-dropdown")) {
        const style = window.getComputedStyle(node);
        return style.display !== "none"
          && style.visibility !== "hidden"
          && node.getAttribute("aria-hidden") !== "true"
          && !className.includes("el-select-dropdown--hidden");
      }
      node = node.parentElement;
    }
    return false;
  }

  function textOf(el) {
    return String((el && (el.innerText || el.textContent)) || "").replace(/\s+/g, " ").trim();
  }

  function collectRoots(base, depth = 0) {
    if (!base || depth > 6) return [];
    const roots = [base];
    for (const el of base.querySelectorAll("*")) {
      if (el.shadowRoot) roots.push(...collectRoots(el.shadowRoot, depth + 1));
      if (el.tagName === "IFRAME") {
        try {
          if (el.contentDocument) roots.push(...collectRoots(el.contentDocument, depth + 1));
        } catch (error) {
          void error;
        }
      }
    }
    return roots;
  }

  function normalize(value) {
    return String(value || "")
      .toLowerCase()
      .replace(/[_-]+/g, " ")
      .replace(/[:：*（）()【】\[\]{}]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function compact(value) {
    return normalize(value).replace(/\s+/g, "");
  }

  function slug(value) {
    return compact(value).replace(/^(get|set)/, "");
  }

  function fieldKind(control) {
    if (control.tagName === "SELECT") return "select";
    if (control.tagName === "TEXTAREA") return "textarea";
    if (control.isContentEditable) return "text";
    if (control.closest(".el-date-editor, .el-range-input, .mtd-date-picker")) return "date";
    if (control.closest(".mtd-date-picker")) return "date";
    if (control.tagName === "INPUT") {
      const type = String(control.getAttribute("type") || "text").toLowerCase();
      if (type === "radio") return "radio";
      if (type === "checkbox") return "checkbox";
      if (type === "date" || type === "month") return "date";
      return "text";
    }
    if (control.closest(".ant-select, .el-select, .semi-select, .arco-select, .mtd-select") || control.getAttribute("role") === "combobox") return "dropdown";
    if (control.closest(".mtd-date-picker")) return "date";
    return "text";
  }

  function labelForControl(control) {
    if (control.id) {
      const scope = control.getRootNode();
      const label = scope.querySelector
        ? scope.querySelector(`label[for='${CSS.escape(control.id)}']`)
        : null;
      if (label) return textOf(label);
    }
    const wrappingLabel = control.closest("label");
    if (wrappingLabel) return textOf(wrappingLabel);
    const labelledBy = control.getAttribute("aria-labelledby");
    if (labelledBy) {
      const text = labelledBy.split(/\s+/).map((id) => document.getElementById(id))
        .filter(Boolean).map(textOf).join(" ");
      if (text) return text;
    }
    return control.getAttribute("aria-label") || "";
  }

  function containerForControl(control) {
    if (fieldKind(control) === "radio") {
      return control.closest(RADIO_GROUP_SELECTOR)
        || control.closest(CONTAINER_SELECTOR)
        || control.parentElement;
    }
    const knownContainer = control.closest(CONTAINER_SELECTOR) || control.closest("label");
    if (knownContainer) return knownContainer;
    let node = control.parentElement;
    for (let depth = 0; node && depth < 4; node = node.parentElement, depth += 1) {
      const text = textOf(node);
      if (text && text.length <= 160) return node;
    }
    return control.parentElement;
  }

  function extractSignals(control) {
    const container = containerForControl(control);
    const componentItem = control.closest(".mtd-form-item, .mtd-form-item-body, .ant-form-item, .el-form-item");
    const label = labelForControl(control);
    const placeholder = control.getAttribute("placeholder") || "";
    const aria = control.getAttribute("aria-label") || "";
    const name = control.getAttribute("name") || "";
    const id = control.id || "";
    const className = String(control.className || "");
    const autocomplete = control.getAttribute("autocomplete") || "";
    const previous = control.previousElementSibling;
    const next = control.nextElementSibling;
    const legend = control.closest("fieldset")?.querySelector("legend");
    const componentText = textOf(componentItem);
    const selectedText = textOf(control);
    const componentLabel = componentText && selectedText
      ? componentText.replace(selectedText, "").trim()
      : componentText;
    return {
      direct: [label, componentLabel, placeholder, aria, textOf(previous), textOf(next), textOf(legend)]
        .filter(Boolean).join(" "),
      attribute: [name, id, autocomplete, className].join(" "),
      context: textOf(container).slice(0, 180)
    };
  }

  function optionList(control) {
    if (control.tagName !== "SELECT") return [];
    return [...control.options].map((option) => ({
      value: option.value,
      text: textOf(option) || option.value
    }));
  }

  function isFillableControl(control) {
    return visible(control)
      && !control.disabled
      && control.getAttribute("aria-disabled") !== "true"
      && !control.closest(EXCLUSION_SELECTOR);
  }

  function scanDocument() {
    const raw = collectRoots(document).flatMap((root) => [...root.querySelectorAll(CONTROL_SELECTOR)])
      .filter(isFillableControl);
    const fields = [];
    const seen = new Set();
    for (const control of raw) {
      const container = containerForControl(control);
      const wrapper = control.closest(".ant-select, .el-select, .semi-select, .arco-select, .mtd-select, .mtd-date-picker");
      if (wrapper && wrapper !== control && fieldKind(control) === "text") continue;
      if (seen.has(control)) continue;
      seen.add(control);
      const kind = fieldKind(control);
      fields.push({
        element: control,
        kind,
        group: kind === "radio" ? container : null,
        required: control.required || control.getAttribute("aria-required") === "true",
        options: optionList(control),
        signals: extractSignals(control)
      });
      if (fields.length >= 300) break;
    }
    return fields;
  }

  function scanStaticFields(existingFields) {
    const candidates = [];
    const seen = new Set();
    const containers = collectRoots(document).flatMap((rootEl) => [...rootEl.querySelectorAll(
      "dl, li, tr, [class*='field-item'], [class*='field_item'], [class*='info-item'], [class*='info_item'], [class*='resume-item'], [class*='resume_item'], [class*='form-item'], [class*='form_item']"
    )]).filter(visible);
    for (const container of containers) {
      const labels = [...container.querySelectorAll("dt, th, label, [class*='label'], [class*='title']")]
        .filter(visible)
        .filter((node) => textOf(node).length > 0 && textOf(node).length <= 80);
      for (const labelNode of labels) {
        const label = textOf(labelNode);
        let valueNode = labelNode.nextElementSibling;
        if (!valueNode || !visible(valueNode)) {
          const siblings = [...container.children];
          const index = siblings.indexOf(labelNode);
          valueNode = index >= 0 ? siblings.slice(index + 1).find((node) => visible(node)) : null;
        }
        if (!valueNode || valueNode === labelNode || valueNode.querySelector("input, textarea, select")) continue;
        const value = textOf(valueNode);
        if (!value || value === label || value.length > 3000) continue;
        const key = `${label}|${value}|${String(valueNode.className || "")}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const ancestors = [];
        for (let node = valueNode.parentElement, depth = 0; node && depth < 6; node = node.parentElement, depth += 1) {
          const ancestorText = normalize(textOf(node));
          if (ancestorText.length > 0 && ancestorText.length < 3000) ancestors.push({ node, text: ancestorText });
        }
        const groupMatch = ancestors
          .flatMap((ancestor) => GROUPS
            .filter((group) => group.headingAliases.some((alias) => ancestor.text.includes(normalize(alias))))
            .map((group) => ({ group, ancestor })))
          .find((item) => item.ancestor);
        let staticRecordContainer = valueNode.parentElement || container;
        const groupSection = groupMatch?.ancestor?.node || null;
        if (groupSection) {
          for (let node = valueNode.parentElement; node && node !== groupSection; node = node.parentElement) {
            const labelCount = [...node.querySelectorAll("dt, th, label, [class*='label'], [class*='title']")]
              .filter(visible)
              .filter((labelNode) => textOf(labelNode).length > 0)
              .length;
            if (labelCount >= 2 && labelCount <= 15) {
              staticRecordContainer = node;
              break;
            }
          }
        }
        candidates.push({
          element: valueNode,
          kind: "text",
          group: null,
          required: false,
          options: [],
          staticLabel: label,
          staticValue: value,
          staticGroup: groupMatch?.group.key || "",
          staticSection: groupMatch?.ancestor?.node || null,
          staticContainer: staticRecordContainer,
          signals: {
            direct: label,
            attribute: [valueNode.getAttribute("name") || "", valueNode.id || "", String(valueNode.className || "")].join(" "),
            context: textOf(container).slice(0, 180)
          }
        });
      }
    }
    const controlElements = new Set(existingFields.map((field) => field.element));
    return candidates.filter((field) => !controlElements.has(field.element));
  }

  function scoreCandidate(field, spec) {
    if (!spec.kinds.includes(field.kind)) return 0;
    const direct = normalize(field.signals.direct);
    const compactDirect = compact(field.signals.direct);
    const attribute = normalize(field.signals.attribute);
    const compactAttribute = slug(field.signals.attribute);
    const context = normalize(field.signals.context);
    let best = 0;

    for (const alias of spec.aliases) {
      const normalizedAlias = normalize(alias);
      const compactAlias = compact(alias);
      if (compactDirect && compactDirect === compactAlias) best = Math.max(best, 100);
      else if (compactDirect && compactDirect.startsWith(compactAlias)) best = Math.max(best, 88);
      else if (direct && direct.includes(normalizedAlias)) best = Math.max(best, 78);

      if (compactAttribute && compactAttribute === compactAlias) best = Math.max(best, 95);
      else if (compactAttribute && compactAttribute.includes(compactAlias)) best = Math.max(best, 72);

      if (context && context.includes(normalizedAlias)) best = Math.max(best, 66);
    }

    const negatives = spec.negatives || [];
    if (best && negatives.some((item) => normalize(field.signals.direct).includes(normalize(item)))) best = Math.min(best, 35);
    if (best && negatives.some((item) => normalize(field.signals.attribute).includes(normalize(item)))) best = Math.min(best, 40);
    if (best >= 66 && negatives.some((item) => normalize(field.signals.context).includes(normalize(item)))) best -= 18;

    return best;
  }

  function dateRangeRoot(control) {
    return control?.closest?.(
      ".el-date-editor--daterange, .el-date-editor--monthrange, .el-date-editor--date-range, .el-range-editor, [class*='range-editor'], [class*='date-range']"
    ) || null;
  }

  function dateRangeForRecord(fields, container, group) {
    const dateFields = fields.filter((field) => field.kind === "date" && container.contains(field.element));
    if (!dateFields.length) return null;

    const combinedRoots = new Map();
    for (const field of dateFields) {
      const rootEl = dateRangeRoot(field.element);
      if (!rootEl) continue;
      if (!combinedRoots.has(rootEl)) combinedRoots.set(rootEl, []);
      combinedRoots.get(rootEl).push(field);
    }
    const combined = [...combinedRoots.entries()]
      .find(([, items]) => items.length >= 2);
    if (combined) {
      const items = combined[1].sort((a, b) => a.element.compareDocumentPosition(b.element) & 4 ? -1 : 1);
      return { mode: "combined", root: combined[0], start: items[0], end: items[1] };
    }

    const startSpec = group.fields.find((spec) => spec.canonical.endsWith(".start"));
    const endSpec = group.fields.find((spec) => spec.canonical.endsWith(".end"));
    const scored = (spec) => dateFields
      .map((field) => ({ field, score: scoreCandidate(field, spec) }))
      .filter((item) => item.score >= 65)
      .sort((a, b) => b.score - a.score || (a.field.element.compareDocumentPosition(b.field.element) & 4 ? -1 : 1));
    const start = startSpec ? scored(startSpec)[0]?.field : null;
    const end = endSpec ? scored(endSpec).find((item) => item.field !== start)?.field : null;
    if (start && end) return { mode: "separate", start, end };

    const rangeTitle = normalize(textOf(container)).includes("起止日期");
    if (rangeTitle && dateFields.length === 2) {
      const items = [...dateFields].sort((a, b) => a.element.compareDocumentPosition(b.element) & 4 ? -1 : 1);
      return { mode: "separate", start: items[0], end: items[1], positional: true };
    }
    if (dateFields.length === 1 && rangeTitle) return { mode: "single", field: dateFields[0] };
    return null;
  }

  function isInsideRepeatableSection(field) {
    if (typeof document === "undefined") return false;
    return GROUPS.some((group) => {
      const section = findGroupSection(group);
      return section && section.contains(field.element);
    });
  }

  function fieldsForSpec(fields, spec) {
    if (!spec.key.startsWith("basic.")) return fields;
    return fields.filter((field) => !isInsideRepeatableSection(field));
  }

  function planMatches(fields, values) {
    const following = typeof Node !== "undefined" ? Node.DOCUMENT_POSITION_FOLLOWING : 4;
    return SPECS.map((spec) => {
      const value = String(values[spec.valueKey] || "").trim();
      if (!value) return { canonical: spec.key, status: "skipped_empty" };

      const scored = fieldsForSpec(fields, spec)
        .map((field) => ({ field, score: scoreCandidate(field, spec) }))
        .filter((item) => item.score >= 65)
        .sort((a, b) => b.score - a.score || (a.field.element.compareDocumentPosition(b.field.element) & following ? -1 : 1));

      if (!scored.length) return { canonical: spec.key, status: "unmatched" };

      const deduped = [];
      const seenGroups = new Set();
      for (const item of scored) {
        const groupKey = item.field.kind === "radio" ? "radio|" + (item.field.group || item.field.element) : null;
        if (groupKey && seenGroups.has(groupKey)) continue;
        if (groupKey) seenGroups.add(groupKey);
        deduped.push(item);
      }

      const top = deduped[0];
      const competing = deduped.find((item) => item !== top && item.score >= top.score - 8);
      if (competing && top.field.kind !== "radio") {
        return { canonical: spec.key, status: "ambiguous", score: top.score };
      }
      return { canonical: spec.key, status: "ready", score: top.score, field: top.field, value };
    });
  }

  function findGroupSection(group) {
    const explicitSections = (group.sectionIds || [])
      .map((id) => document.getElementById(id))
      .filter((node) => visible(node));
    if (explicitSections[0]) return explicitSections[0];

    const sectionCandidates = (group.sectionSelectors || [])
      .flatMap((selector) => [...document.querySelectorAll(selector)])
      .filter((node) => visible(node))
      .filter((node) => node.querySelectorAll("input, textarea, select, [role='combobox'], .ant-select, .el-select, .mtd-select, .mtd-date-picker").length > 0)
      .sort((a, b) => a.querySelectorAll("input, textarea, select, [role='combobox'], .ant-select, .el-select, .mtd-select, .mtd-date-picker").length - b.querySelectorAll("input, textarea, select, [role='combobox'], .ant-select, .el-select, .mtd-select, .mtd-date-picker").length);
    if (sectionCandidates[0]) return sectionCandidates[0];

    const aliases = group.headingAliases.map(normalize);
    const headings = [...document.querySelectorAll("h1,h2,h3,h4,h5,h6,p,span,div,label,strong,b")]
      .filter(visible)
      .map((node) => ({ node, text: normalize(textOf(node)) }))
      .filter((item) => item.text && item.text.length <= 30)
      .filter((item) => aliases.some((alias) => item.text === alias || item.text.startsWith(alias)))
      .sort((a, b) => a.text.length - b.text.length);

    for (const heading of headings) {
      let scope = heading.node.parentElement;
      for (let depth = 0; scope && depth < 5; scope = scope.parentElement, depth += 1) {
        const controls = scope.querySelectorAll("input, textarea, select, [role='combobox'], .ant-select, .el-select, .semi-select, .arco-select");
        if (controls.length >= 2 && scope !== document.body && textOf(scope).length < 10000) return scope;
      }
    }
    return null;
  }

  function recordContainers(section) {
    if (!section) return [];
    const sectionControls = section.querySelectorAll(CONTROL_SELECTOR).length;
    const directSections = [...section.children]
      .flatMap((node) => node.tagName === "SECTION"
        ? [node]
        : node.tagName === "FORM"
          ? [...node.children].filter((child) => child.tagName === "SECTION")
          : [])
      .filter((node) => visible(node))
      .filter((node) => node.querySelectorAll(CONTROL_SELECTOR).length > 0);
    if (directSections.length) return directSections;
    if (!sectionControls) return [];
    const candidates = [...section.querySelectorAll(
      ".model_list, [class*='record-item'], [class*='record_item'], [class*='experience-item'], [class*='experience_item'], [class*='info_list'], [class*='list-item'], [class*='list_item'], [class*='record-card'], [class*='record_card']"
    )]
      .filter(visible)
      .filter((node) => node.querySelectorAll(CONTROL_SELECTOR).length > 0);
    const leaves = candidates.filter((node) => !candidates.some((other) => other !== node && node.contains(other)));
    return leaves.length ? leaves : [section];
  }

  function addButtonForSection(section) {
    const candidates = [...section.querySelectorAll("button, a, [role='button'], span, div")]
      .filter(visible)
      .filter((node) => /(^|\s)(\+\s*)?(添加|新增)([^\s]|\s|$)/.test(textOf(node)));
    return candidates.sort((a, b) => textOf(a).length - textOf(b).length)[0] || null;
  }

  async function prepareGroups(data) {
    const prepared = [];
    const combined = GROUPS.find((group) => group.key === "experienceCombined");
    let combinedSection = combined ? findGroupSection(combined) : null;
    const workGroup = GROUPS.find((group) => group.key === "work");
    const internshipGroup = GROUPS.find((group) => group.key === "internships");
    const workSection = workGroup ? findGroupSection(workGroup) : null;
    const internshipSection = internshipGroup ? findGroupSection(internshipGroup) : null;
    if (!combinedSection && workSection && data.internships?.length && !internshipSection) combinedSection = workSection;
    for (const group of GROUPS) {
      if (combinedSection && (group.key === "work" || group.key === "internships")) continue;
      if (group.key === "experienceCombined" && !combinedSection) continue;
      const records = group.sourceKeys
        ? group.sourceKeys.flatMap((key) => Array.isArray(data[key]) ? data[key] : [])
        : Array.isArray(data[group.key]) ? data[group.key] : [];
      if (!records.length) continue;
      const section = group.key === "experienceCombined" ? combinedSection : findGroupSection(group);
      if (!section) {
        prepared.push({ key: group.key, requested: records.length, achieved: 0, section: null });
        continue;
      }
      // Repeatable records stay user-controlled. The engine only fills rows
      // already present on the page and reports any missing rows for review.
      const containers = recordContainers(section);
      prepared.push({ key: group.key, requested: records.length, achieved: containers.length, section });
    }
    return prepared;
  }

  function analyzePage() {
    const fields = scanDocument();
    const modules = GROUPS.map((group) => {
      const section = findGroupSection(group);
      const containers = recordContainers(section);
      const scopedFields = section
        ? fields.filter((field) => section.contains(field.element))
        : [];
      const recordCount = section ? containers.length : 0;
      const controlCount = scopedFields.length;
      return {
        key: group.key,
        label: group.headingAliases[0],
        found: Boolean(section && (recordCount || controlCount)),
        recordCount,
        controlCount,
        matchedFieldCount: group.fields.filter((spec) => scopedFields.some((field) => scoreCandidate(field, spec) >= 65)).length
      };
    });
    const recognizedFields = [
      ...SPECS.filter((spec) => fieldsForSpec(fields, spec).some((field) => scoreCandidate(field, spec) >= 65)),
      ...GROUPS
        .filter((group) => modules.find((module) => module.key === group.key)?.found)
        .flatMap((group) => group.fields.filter((spec) => {
          const section = findGroupSection(group);
          return section && fields
            .filter((field) => section.contains(field.element))
            .some((field) => scoreCandidate(field, spec) >= 65);
        }))
    ].map((spec) => spec.canonical || spec.key);
    return { fields, recognizedFields, modules };
  }

  async function planGroups(fields, data, prepared) {
    const plan = [];
    const preparedByKey = new Map((prepared || []).map((item) => [item.key, item]));
    const combinedSection = preparedByKey.get("experienceCombined")?.section || null;
    for (const group of GROUPS) {
      if (combinedSection && (group.key === "work" || group.key === "internships")) continue;
      if (group.key === "experienceCombined" && !combinedSection) continue;
      const records = group.sourceKeys
        ? group.sourceKeys.flatMap((key) => Array.isArray(data[key]) ? data[key] : [])
        : Array.isArray(data[group.key]) ? data[group.key] : [];
      if (!records.length) continue;
      const preparedGroup = preparedByKey.get(group.key);
      const section = preparedGroup?.section || (group.key === "experienceCombined" ? combinedSection : findGroupSection(group));
      if (!section) {
        plan.push({ canonical: `${group.key}[]`, status: "unmatched", reason: "section_not_found" });
        continue;
      }
      const containers = recordContainers(section);
      const dateSpecs = group.fields.filter((spec) => spec.canonical.endsWith(".start") || spec.canonical.endsWith(".end"));
      const hasDateRange = containers.some((container) => dateRangeForRecord(fields, container, group));
      const startSpec = dateSpecs.find((spec) => spec.canonical.endsWith(".start"));
      const endSpec = dateSpecs.find((spec) => spec.canonical.endsWith(".end"));
      for (const spec of group.fields) {
        if (dateSpecs.includes(spec)) continue;
        const scored = fields
          .filter((field) => section.contains(field.element))
          .map((field) => ({ field, score: scoreCandidate(field, spec) }))
          .filter((item) => item.score >= 65)
          .filter((item) => containers.some((container) => container.contains(item.field.element)))
          .sort((a, b) => b.score - a.score || (a.field.element.compareDocumentPosition(b.field.element) & 4 ? -1 : 1));
        const recordFields = containers.map((container) => scored.find((item) => container.contains(item.field.element)) || null);
        const count = Math.min(records.length, containers.length);
        if (!count) {
          plan.push({ canonical: spec.canonical, status: "unmatched", reason: "field_not_found" });
          continue;
        }
        for (let index = 0; index < count; index += 1) {
          const value = String(records[index][spec.valueKey] || "").trim();
          if (!value) {
            plan.push({ canonical: spec.canonical, status: "skipped_empty", recordIndex: index });
            continue;
          }
          const matchedField = recordFields[index];
          if (!matchedField) {
            plan.push({ canonical: spec.canonical, status: "unmatched", reason: "field_not_found", recordIndex: index });
            continue;
          }
          plan.push({
            canonical: spec.canonical,
            status: "ready",
            score: matchedField.score,
            field: matchedField.field,
            value,
            recordIndex: index
          });
        }
      }
      if (hasDateRange && startSpec && endSpec) {
        for (let index = 0; index < Math.min(records.length, containers.length); index += 1) {
          const startValue = String(records[index][startSpec.valueKey] || "").trim();
          const endValue = String(records[index][endSpec.valueKey] || "").trim();
          if (!startValue && !endValue) {
            plan.push({ canonical: `${group.key}.period`, status: "skipped_empty", recordIndex: index });
            continue;
          }
          const recordRange = dateRangeForRecord(fields, containers[index], group);
          if (!recordRange) {
            plan.push({ canonical: `${group.key}.period`, status: "needs_review", reason: "date_range_not_resolved", recordIndex: index });
            continue;
          }
          plan.push({
            canonical: `${group.key}.period`,
            status: "ready",
            kind: "date-range",
            groupKey: group.key,
            sectionId: section.id || "",
            field: recordRange,
            value: { start: startValue, end: endValue },
            recordIndex: index
          });
        }
      } else if (dateSpecs.length) {
        for (let index = 0; index < Math.min(records.length, containers.length); index += 1) {
          for (const spec of dateSpecs) {
            const value = String(records[index][spec.valueKey] || "").trim();
            plan.push({
              canonical: spec.canonical,
              status: value ? "unmatched" : "skipped_empty",
              reason: value ? "date_range_not_resolved" : "empty",
              recordIndex: index
            });
          }
        }
      }
      const requested = preparedGroup?.requested || records.length;
      const achieved = preparedGroup?.achieved || containers.length;
      if (achieved < requested) {
        plan.push({ canonical: `${group.key}[]`, status: "needs_review", reason: "record_count_not_reached", requested, achieved });
      }
    }
    return plan;
  }

  function readText(el) {
    if (!el) return "";
    if (el.isContentEditable) return el.textContent || "";
    return "value" in el ? String(el.value || "") : "";
  }

  async function fillText(field, value) {
    const antd = root.JdPocAntd;
    if (antd) return await antd.setInput(field.element, value, { timeout: 2200 });
    field.element.focus();
    field.element.value = value;
    field.element.dispatchEvent(new Event("input", { bubbles: true }));
    field.element.dispatchEvent(new Event("change", { bubbles: true }));
    field.element.dispatchEvent(new Event("blur", { bubbles: true }));
    return compact(readText(field.element)) === compact(value) ? "filled" : "failed";
  }

  function fillNativeDate(field, value) {
    const el = field.element;
    el.focus();
    if (el._valueTracker) el._valueTracker.setValue(readText(el));
    el.value = value;
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
    el.dispatchEvent(new Event("blur", { bubbles: true }));
    return compact(readText(el)) === compact(value) ? "filled" : "failed";
  }

  async function fillDate(field, value) {
    const el = field.element;
    const antd = root.JdPocAntd;
    if (el.getAttribute("type") === "date" || el.getAttribute("type") === "month") return fillNativeDate(field, value);
    if (antd && el.closest(".ant-calendar-picker, .ant-picker")) return await antd.setDate(el.closest("span") || el, value);
    const normalized = String(value || "").trim();
    const formatted = el.closest(".el-date-editor--month, .el-date-editor--monthrange, .mtd-date-picker")
      ? normalized.replace(/^(\d{4}-\d{2})-\d{2}$/, "$1")
      : normalized;
    return await fillText(field, formatted);
  }

  function dateValueForControl(control, value) {
    const normalized = String(value || "").trim();
    if (control?.closest?.(".el-date-editor--month, .el-date-editor--monthrange")) {
      return normalized.replace(/^(\d{4}-\d{2})-\d{2}$/, "$1");
    }
    return normalized;
  }

  function currentDateRangeForItem(item) {
    if (!item?.groupKey) return null;
    const group = GROUPS.find((candidate) => candidate.key === item.groupKey);
    const section = (item.sectionId && document.getElementById(item.sectionId))
      || (group && findGroupSection(group));
    const containers = section ? recordContainers(section) : [];
    const container = containers[item.recordIndex];
    if (!container || !group) return null;
    return dateRangeForRecord(scanDocument(), container, group);
  }

  function setDateControlValue(control, value, options = {}) {
    if (!control) return;
    const antd = root.JdPocAntd;
    if (antd?.setNativeValue) {
      antd.setNativeValue(control, value, options);
      return;
    }
    const descriptor = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value");
    if (descriptor?.set) descriptor.set.call(control, value);
    else control.value = value;
    control.dispatchEvent(new Event("input", { bubbles: true }));
    control.dispatchEvent(new Event("change", { bubbles: true }));
    if (options.blur !== false) control.dispatchEvent(new Event("blur", { bubbles: true }));
  }

  /**
   * 输入：包含栏目、记录索引和起止日期的日期范围计划。
   * 输出：日期范围字段的执行状态。
   * 副作用：重新扫描可能被框架重绘的当前记录，委托执行器写入并逐项回读。
   */
  async function fillDateRange(item) {
    let range = currentDateRangeForItem(item) || item.field;
    const values = item.value || {};
    if (!range || !values.start || !values.end) return "needs_review";

    // Element Plus may replace controls after an earlier field update. Resolve
    // the range again from the current record before writing to it.
    range = currentDateRangeForItem(item) || range;
    if (range.mode === "single") return "needs_review";

    if (range.mode === "combined") {
      const expected = [values.start, values.end];
      for (let index = 0; index < expected.length; index += 1) {
        range = currentDateRangeForItem(item) || range;
        const control = index === 0 ? range.start?.element : range.end?.element;
        if (!control) return "needs_review";
        const formatted = dateValueForControl(control, expected[index]);
        const executor = root.JobfillFormExecutor;
        if (executor) {
          const result = await executor.execute({ element: control, kind: "date" }, formatted);
          if (result.status !== "filled") return result.status;
        } else {
          setDateControlValue(control, formatted, { blur: index === expected.length - 1 });
        }
        const stable = await waitFor(() => {
          const current = currentDateRangeForItem(item);
          const currentControl = current && (index === 0 ? current.start?.element : current.end?.element);
          return currentControl && compact(readText(currentControl)) === compact(formatted) ? current : null;
        }, 1800);
        if (!stable) return "failed";
        range = stable;
      }
      const verified = await waitFor(() => {
        const current = currentDateRangeForItem(item);
        const controls = current && [current.start?.element, current.end?.element];
        return controls?.length === 2 && controls.every((control, index) => {
          return compact(readText(control)) === compact(dateValueForControl(control, expected[index]));
        }) ? current : null;
      }, 1800);
      return verified ? "filled" : "failed";
    }

    for (const [key, value] of [["start", values.start], ["end", values.end]]) {
      range = currentDateRangeForItem(item) || range;
      const field = range[key];
      if (!field) return "needs_review";
      const status = await fillDate(field, value);
      if (status !== "filled") return status;
    }
    return "filled";
  }

  function nativeOptionFor(select, value) {
    const wanted = compact(value);
    return [...select.options].find((option) => compact(option.text) === wanted)
      || [...select.options].find((option) => option.value && compact(option.value) === wanted)
      || [...select.options].find((option) => compact(option.text) && compact(option.text).includes(wanted))
      || [...select.options].find((option) => wanted && wanted.includes(compact(option.text)));
  }

  async function fillNativeSelect(field, value) {
    const option = nativeOptionFor(field.element, value);
    if (!option) return "needs_review";
    field.element.focus();
    field.element.value = option.value;
    field.element.dispatchEvent(new Event("input", { bubbles: true }));
    field.element.dispatchEvent(new Event("change", { bubbles: true }));
    field.element.dispatchEvent(new Event("blur", { bubbles: true }));
    await sleep(80);
    const selected = field.element.selectedOptions[0];
    return selected && compact(textOf(selected)) === compact(option.text) ? "filled" : "failed";
  }

  async function fillAntSelect(field, value) {
    const antd = root.JdPocAntd;
    if (!antd) return "needs_review";
    return await antd.setAntSelect(field.element, value, { type: true });
  }

  async function fillElementSelect(field, value) {
    if (!field?.element) return "needs_review";
    const wrapper = field.element.closest(".el-select");
    const trigger = wrapper.querySelector(".el-select__wrapper, input, button") || wrapper;
    trigger.click();
    await sleep(260);
    const controlsId = trigger.querySelector("[aria-controls]")?.getAttribute("aria-controls")
      || trigger.getAttribute("aria-controls");
    const controlled = controlsId && document.getElementById(controlsId);
    const popup = controlled?.closest(".el-popper, .el-select-dropdown")
      || [...document.querySelectorAll(".el-popper, .el-select-dropdown")]
        .find((node) => {
          const style = window.getComputedStyle(node);
          return style.display !== "none"
            && style.visibility !== "hidden"
            && node.getAttribute("aria-hidden") !== "true"
            && node.querySelector(".el-select-dropdown__item");
        });
    const nodes = (popup ? [popup] : collectRoots(document))
      .flatMap((root) => [...root.querySelectorAll(".el-select-dropdown__item")])
      .filter((item) => visiblePopupNode(item) && !item.closest(".el-select-dropdown--hidden"));
    const wanted = compact(value);
    const exact = nodes.filter((item) => compact(textOf(item)) === wanted);
    const match = exact[0]
      || nodes.find((item) => compact(textOf(item)).includes(wanted))
      || nodes.find((item) => wanted.includes(compact(textOf(item))));
    if (!match) {
      document.body.click();
      return "needs_review";
    }
    match.click();
    const verified = await waitFor(() => {
      const selected = wrapper.querySelector(".el-select__selected-item:not(.is-hidden):not(.is-transparent)")
        || wrapper.querySelector(".el-select__selected-item:not(.is-hidden)")
        || wrapper.querySelector(".el-select__placeholder:not(.is-transparent)")
        || wrapper.querySelector("input");
      const actual = compact(textOf(selected) || readText(selected) || textOf(wrapper));
      return actual && (actual.includes(wanted) || wanted.includes(actual)) ? "filled" : null;
    }, 1600);
    return verified || "needs_review";
  }

  async function fillMtdSelect(field, value) {
    const wrapper = field.element.closest(".mtd-select");
    if (!wrapper || wrapper.className.includes("disabled")) return "skipped_disabled";
    const trigger = wrapper.querySelector("[role='button']") || wrapper;
    trigger.click();
    await sleep(260);
    const popupRoots = [...document.querySelectorAll(
      ".popover_position, [role='listbox'], [role='menu'], [class*='popover'], [class*='dropdown'], [class*='popup']"
    )].filter(visible);
    const optionNodes = popupRoots.flatMap((popup) => [...popup.querySelectorAll(
      "[role='option'], [role='menuitem'], li, [class*='option'], [class*='menu-item'], [class*='list-item']"
    )]).filter(visible);
    const wanted = compact(value);
    const exact = optionNodes.filter((item) => compact(textOf(item)) === wanted);
    const match = exact.length === 1
      ? exact[0]
      : optionNodes.find((item) => compact(textOf(item)).includes(wanted));
    if (!match) {
      document.body.click();
      return "needs_review";
    }
    match.click();
    await sleep(220);
    const selected = wrapper.querySelector(".mtd-select-filter-label, [title]") || wrapper;
    const actual = compact(textOf(selected));
    return actual && (actual.includes(wanted) || wanted.includes(actual)) ? "filled" : "needs_review";
  }

  async function fillCustomDropdown(field, value) {
    const el = field.element;
    const selector = el.getAttribute("role") === "combobox" ? el : el.querySelector("[role='combobox'], input, button") || el;
    selector.click();
    await sleep(220);
    const controlsId = selector.getAttribute("aria-controls");
    const roots = controlsId ? [document.getElementById(controlsId)] : [];
    const nodes = [
      ...roots.flatMap((rootEl) => rootEl ? [...rootEl.querySelectorAll("[role='option'], li")] : []),
      ...collectRoots(document).flatMap((rootEl) => [...rootEl.querySelectorAll("[role='option'], li[role='option']")])
    ].filter(visible);
    const wanted = compact(value);
    const match = nodes.find((item) => compact(textOf(item)) === wanted)
      || nodes.find((item) => compact(textOf(item)).includes(wanted))
      || nodes.find((item) => wanted && wanted.includes(compact(textOf(item))));
    if (!match) {
      document.body.click();
      return "needs_review";
    }
    match.click();
    await sleep(160);
    const actual = compact(textOf(el) || readText(el.querySelector("input") || el));
    return actual && (actual.includes(wanted) || wanted.includes(actual)) ? "filled" : "needs_review";
  }

  async function fillDropdown(field, value) {
    if (field.element.tagName === "SELECT") return await fillNativeSelect(field, value);
    if (field.element.closest(".ant-select")) return await fillAntSelect(field, value);
    if (field.element.closest(".el-select")) return await fillElementSelect(field, value);
    if (field.element.closest(".mtd-select")) return await fillMtdSelect(field, value);
    return await fillCustomDropdown(field, value);
  }

  function radioOptions(group) {
    const rootEl = group || document;
    return [...rootEl.querySelectorAll("input[type='radio']")].map((input) => {
      const label = input.closest("label") || document.querySelector(`label[for='${CSS.escape(input.id || "")}']`);
      return { input, text: [textOf(label), input.value, input.getAttribute("aria-label")].filter(Boolean).join(" ") };
    });
  }

  async function fillRadio(field, value) {
    const options = radioOptions(field.group);
    const wanted = compact(value);
    const option = options.find((item) => compact(item.text) === wanted)
      || options.find((item) => compact(item.text).includes(wanted))
      || options.find((item) => wanted.includes(compact(item.text)));
    if (!option) return "needs_review";
    option.input.click();
    await sleep(120);
    return option.input.checked ? "filled" : "failed";
  }

  /**
   * 输入：一个已通过字段规划的 FillPlan 项。
   * 输出：filled/skipped/needs_review/failed 状态字符串。
   * 副作用：调用统一执行器操作当前页面控件，不保存或提交页面。
   */
  async function fillPlanItem(item) {
    const executor = root.JobfillFormExecutor;
    if (executor && item.kind !== "date-range") {
      return await executor.execute(item.field, item.value, { kind: item.field.kind });
    }
    if (item.kind === "date-range") return await fillDateRange(item);
    switch (item.field.kind) {
      case "select":
      case "dropdown":
        return await fillDropdown(item.field, item.value);
      case "radio":
        return await fillRadio(item.field, item.value);
      case "date":
        return await fillDate(item.field, item.value);
      case "textarea":
      case "text":
        return await fillText(item.field, item.value);
      default:
        return "needs_review";
    }
  }

  function summarize(report) {
    return {
      filled: report.filter((item) => item.status === "filled").length,
      skipped: report.filter((item) => item.status === "skipped").length,
      needsReview: report.filter((item) => item.status === "needs_review" || item.status === "ambiguous" || item.status === "unmatched").length,
      failed: report.filter((item) => item.status === "failed").length
    };
  }

  function captureId(prefix) {
    const random = typeof crypto !== "undefined" && crypto.randomUUID
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
    return `${prefix || "capture"}-${random}`;
  }

  function readControlValue(field) {
    const control = field && field.element;
    if (!control) return "";
    if (field.staticValue) return String(field.staticValue).trim();
    if (field.kind === "radio" && !control.checked) return "";
    if (field.kind === "checkbox") return control.checked ? "是" : "否";
    if (control.tagName === "SELECT") {
      const selected = control.selectedOptions && control.selectedOptions[0];
      return String(textOf(selected) || control.value || "").trim();
    }
    if (field.kind === "dropdown") {
      const wrapper = control.closest(".el-select, .ant-select, .semi-select, .arco-select, .mtd-select");
      const selected = wrapper && wrapper.querySelector(
        ".el-select__selected-item:not(.is-hidden), .ant-select-selection-item, .semi-select-selection-text, [class*='selected'], [class*='filter-label']"
      );
      const input = control.matches("input") ? control : control.querySelector("input");
      return String(textOf(selected) || readText(input || control) || textOf(control)).trim();
    }
    if (control.isContentEditable) return String(control.textContent || "").trim();
    return readText(control).trim();
  }

  function captureSourceLabel(field) {
    const control = field && field.element;
    if (!control) return "未命名字段";
    if (field.staticLabel) return field.staticLabel;
    const label = labelForControl(control);
    if (label) return label.replace(/\s+/g, " ").trim();
    const placeholder = control.getAttribute("placeholder");
    const aria = control.getAttribute("aria-label");
    const name = control.getAttribute("name") || control.id;
    return String(placeholder || aria || name || "未命名字段").replace(/\s+/g, " ").trim();
  }

  function isMaskedCaptureValue(value) {
    const text = String(value || "").trim();
    return !text
      ? false
      : /^\*+$/.test(text)
        || /\*{2,}/.test(text)
        || /[•●]{2,}/.test(text)
        || /x{3,}/i.test(text)
        || /已隐藏|已脱敏|masked/i.test(text);
  }

  function normalizeCaptureValue(value, valueType) {
    const text = String(value || "").replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
    if (!text) return "";
    if (valueType === "date") {
      const full = text.match(/(19|20)\d{2}[年./-](\d{1,2})[月./-](\d{1,2})/);
      if (full) return `${full[0].slice(0, 4)}-${String(full[2]).padStart(2, "0")}-${String(full[3]).padStart(2, "0")}`;
      const month = text.match(/(19|20)\d{2}[年./-](\d{1,2})/);
      if (month) return `${month[0].slice(0, 4)}-${String(month[2]).padStart(2, "0")}`;
    }
    if (valueType === "phone") return text.replace(/[\s-]/g, "");
    if (valueType === "email") return text.toLowerCase();
    return text;
  }

  function captureValueType(canonical, field) {
    const key = String(canonical || "").toLowerCase();
    if (field && field.kind === "date" || /(?:date|start|end|publishedat)$/.test(key)) return "date";
    if (key.includes("location") || key.includes("nativeplace") || key.includes("schoollocation")) return "location";
    if (key.includes("phone")) return "phone";
    if (key.includes("email")) return "email";
    if (key.includes("idnumber")) return "id_number";
    if (field && (field.kind === "select" || field.kind === "dropdown" || field.kind === "radio" || field.kind === "checkbox")) return field.kind === "checkbox" ? "boolean" : "enum";
    return "text";
  }

  function captureScope(label, known) {
    const text = normalize(label);
    if (/同意|授权|隐私|协议|验证码|招聘渠道|推荐码|来源渠道|是否愿意/.test(text)) return "application";
    if (/期望|意向|薪资|到岗|职位|岗位|工作地点|求职/.test(text)
      || (/城市/.test(text) && /期望|意向|工作/.test(text))) return "preference";
    return known ? "profile" : "site";
  }

  function collectionForGroup(group, field, container) {
    if (!group) return "";
    if (group.key !== "experienceCombined") return group.key;
    const context = normalize(`${captureSourceLabel(field)} ${textOf(container)} ${textOf(field.staticSection)}`);
    return /实习|intern/.test(context) ? "internships" : "work";
  }

  function targetPathFor(group, spec, field, container) {
    if (!group) {
      const derived = {
        "basic.school": "education[].school",
        "basic.graduationDate": "education[].end",
        "basic.degreeType": "education[].studyMode",
        "basic.highestDegree": "education[].degree"
      }[spec.key];
      return derived || spec.key;
    }
    const collection = collectionForGroup(group, field, container);
    const key = spec.canonical.split(".").slice(1).join(".");
    const aliases = {
      degreeType: "studyMode",
      highestDegree: "degree"
    };
    return `${collection}[].${aliases[key] || key}`;
  }

  function groupCandidatesForField(field, fields) {
    return GROUPS.flatMap((group) => {
      if (field.staticGroup && field.staticGroup !== group.key) return [];
      const section = field.staticGroup === group.key
        ? field.staticSection
        : findGroupSection(group);
      if (!section || !section.contains(field.element)) return [];
      const containers = field.staticGroup === group.key
        ? [field.staticContainer || section]
        : recordContainers(section);
      const container = containers.find((item) => item.contains(field.element)) || section;
      return group.fields
        .map((spec) => ({ group, section, container, spec, score: scoreCandidate(field, spec) }))
        .filter((item) => item.score >= 65);
    });
  }

  function basicCandidatesForField(field, fields) {
    return SPECS
      .filter((spec) => spec.key.startsWith("basic.") || spec.key === "selfEvaluation")
      .filter((spec) => fieldsForSpec(fields, spec).includes(field))
      .map((spec) => ({ spec, score: scoreCandidate(field, spec), group: null, section: null, container: null }))
      .filter((item) => item.score >= 65);
  }

  function identityPartsForRecord(group, container, fields) {
    if (!group || !container) return {};
    const preferred = {
      education: ["school", "degree", "major", "start", "end"],
      work: ["organization", "role", "start", "end"],
      internships: ["organization", "role", "start", "end"],
      experienceCombined: ["organization", "role", "start", "end"],
      projects: ["name", "start", "end"],
      languages: ["name", "certificate"],
      portfolio: ["name", "url"],
      awards: ["name", "date"]
    }[group.key] || [];
    const parts = {};
    for (const valueKey of preferred) {
      const spec = group.fields.find((item) => item.valueKey === valueKey || item.canonical.endsWith(`.${valueKey}`));
      if (!spec) continue;
      const candidate = fields
        .filter((item) => container.contains(item.element))
        .map((field) => ({ field, score: scoreCandidate(field, spec) }))
        .filter((item) => item.score >= 65)
        .sort((a, b) => b.score - a.score)[0];
      const value = readControlValue(candidate?.field);
      if (value) parts[valueKey] = normalizeCaptureValue(value, captureValueType(spec.canonical, candidate?.field));
    }
    return parts;
  }

  function recordIdentity(collection, parts, index) {
    const values = Object.entries(parts || {}).filter(([, value]) => value).map(([key, value]) => `${key}=${value}`);
    return `${collection}|${values.length ? values.join("|") : `record-${index == null ? 0 : index}`}`;
  }

  function captureFiles() {
    return collectRoots(document).flatMap((rootEl) => [...rootEl.querySelectorAll("input[type='file']")])
      .filter(visible)
      .flatMap((input) => {
        const files = [...(input.files || [])];
        return files.length
          ? files.map((file) => ({ input, file: { name: file.name, type: file.type || "application/octet-stream", size: file.size } }))
          : [{ input, file: { name: "未选择文件", type: "", size: 0 } }];
      });
  }

  function scalarStructuredValue(value) {
    if (value === undefined || value === null || value === "") return "";
    if (["string", "number", "boolean"].includes(typeof value)) return String(value).trim();
    if (typeof value !== "object") return "";
    for (const key of ["value", "text", "label", "name", "title", "displayName"]) {
      if (value[key] !== undefined && value[key] !== null && value[key] !== "") {
        const scalar = scalarStructuredValue(value[key]);
        if (scalar) return scalar;
      }
    }
    return "";
  }

  function structuredKey(value) {
    return normalize(value).replace(/\s+/g, "");
  }

  function structuredValue(object, aliases) {
    if (!object || typeof object !== "object" || Array.isArray(object)) return "";
    const keys = Object.keys(object);
    for (const alias of aliases) {
      const wanted = structuredKey(alias);
      const key = keys.find((candidate) => structuredKey(candidate) === wanted);
      const value = scalarStructuredValue(key ? object[key] : undefined);
      if (value) return value;
    }
    return "";
  }

  function structuredNode(object, aliases) {
    if (!object || typeof object !== "object" || Array.isArray(object)) return null;
    const keys = Object.keys(object);
    for (const alias of aliases) {
      const wanted = structuredKey(alias);
      const key = keys.find((candidate) => structuredKey(candidate) === wanted);
      if (key && object[key] !== undefined && object[key] !== null) return object[key];
    }
    return null;
  }

  function structuredRoot(value, depth = 0) {
    if (depth > 6 || value === null || value === undefined) return null;
    if (Array.isArray(value)) {
      for (const item of value) {
        const found = structuredRoot(item, depth + 1);
        if (found) return found;
      }
      return null;
    }
    if (typeof value !== "object") return null;
    const keys = Object.keys(value).map(structuredKey);
    const markers = ["basicinfo", "basic_info", "educationlist", "education_list", "careerlist", "career_list", "internshiplist", "internship_list", "projectlist", "project_list", "selfevaluation", "self_evaluation"];
    if (markers.filter((marker) => keys.includes(structuredKey(marker))).length >= 2) return value;
    for (const key of Object.keys(value)) {
      const normalized = structuredKey(key);
      if (["resumedetail", "resume_detail", "resumedata", "resume_data"].includes(normalized)) {
        const nested = structuredRoot(value[key], depth + 1);
        if (nested) return nested;
      }
    }
    for (const key of Object.keys(value)) {
      const found = structuredRoot(value[key], depth + 1);
      if (found) return found;
    }
    return null;
  }

  function structuredJsonRoots() {
    const roots = [];
    if (typeof window !== "undefined") {
      for (const key of ["__INITIAL_STATE__", "__NEXT_DATA__", "__NUXT__", "resume_detail", "resumeDetail"]) {
        try {
          const value = structuredRoot(window[key]);
          if (value) roots.push(value);
        } catch {
          // A page-owned getter must not interrupt read-only capture.
        }
      }
    }
    if (typeof document === "undefined") return roots;
    return roots.concat([...document.querySelectorAll("script")]
      .filter((script) => {
        const type = String(script.getAttribute("type") || "").toLowerCase();
        const id = String(script.id || "").toLowerCase();
        return type === "application/json" || /resume|initial|state|data/.test(id);
      })
      .map((script) => String(script.textContent || "").trim())
      .filter((text) => text.length > 1 && text.length <= 1000000)
      .flatMap((text) => {
        try {
          const rootValue = structuredRoot(JSON.parse(text));
          return rootValue ? [rootValue] : [];
        } catch {
          return [];
        }
      }));
  }

  function structuredField(sourceLabel, value, target, type, collection, index, parts) {
    const normalizedValue = normalizeCaptureValue(value, type);
    return {
      id: captureId("runtime"),
      sourceLabel,
      rawValue: value,
      normalizedValue,
      valueType: type,
      candidateProfilePath: target,
      recordCollection: collection,
      recordIndex: index,
      recordIdentity: collection ? recordIdentity(collection, parts, index) : undefined,
      recordIdentityParts: parts,
      scope: "profile",
      confidence: 1,
      evidence: { extractionMethod: "runtime", controlKind: "structured_json", label: sourceLabel },
      status: "mapped",
      verification: "needs_review"
    };
  }

  function structuredCaptureRecords(input) {
    const rootValue = input || structuredJsonRoots()[0];
    if (!rootValue) return [];
    const records = [];
    const basicFields = [
      { label: "姓名", keys: ["name", "full_name", "real_name"], path: "basic.fullName", type: "text" },
      { label: "手机号", keys: ["phone", "mobile", "mobile_phone", "telephone"], path: "basic.phone", type: "phone" },
      { label: "邮箱", keys: ["email", "mail"], path: "basic.email", type: "email" },
      { label: "身份证号", keys: ["id_number", "idno", "identity_number", "id_card"], path: "basic.idNumber", type: "id_number" },
      { label: "出生日期", keys: ["birth_date", "birthday", "date_of_birth"], path: "basic.birthDate", type: "date" },
      { label: "性别", keys: ["gender", "sex"], path: "basic.gender", type: "enum" },
      { label: "民族", keys: ["ethnicity", "nation", "nation_name"], path: "basic.ethnicity", type: "enum" },
      { label: "籍贯", keys: ["native_place", "hometown", "ancestral_home"], path: "basic.nativePlace", type: "location" },
      { label: "现居地", keys: ["current_location", "current_city", "residence", "living_city"], path: "basic.currentLocation", type: "location" },
      { label: "自我评价", keys: ["self_evaluation", "self_introduction", "personal_summary"], path: "selfEvaluation", type: "text" }
    ];
    const basicObject = structuredNode(rootValue, ["basic_info", "basicInfo", "basic"]);
    for (const field of basicFields) {
      const value = structuredValue(basicObject, field.keys) || structuredValue(rootValue, field.keys);
      if (value && !isMaskedCaptureValue(value)) records.push(structuredField(field.label, value, field.path, field.type));
    }
    const groups = [
      { keys: ["education_list", "educationList", "educations"], collection: "education", fields: [{ label: "学校", keys: ["school", "school_name", "university"], key: "school", type: "text" }, { label: "学院", keys: ["college", "faculty"], key: "college", type: "text" }, { label: "专业", keys: ["major", "major_name"], key: "major", type: "text" }, { label: "学历", keys: ["degree", "education_level"], key: "degree", type: "enum" }, { label: "入学时间", keys: ["start", "start_date", "start_time", "enroll_date"], key: "start", type: "date" }, { label: "毕业时间", keys: ["end", "end_date", "end_time", "graduation_date"], key: "end", type: "date" }] },
      { keys: ["career_list", "careerList", "work_list", "workList"], collection: "work", fields: [{ label: "公司", keys: ["company", "company_name", "organization", "employer"], key: "organization", type: "text" }, { label: "职位", keys: ["role", "position", "job_title"], key: "role", type: "text" }, { label: "开始时间", keys: ["start", "start_date", "start_time"], key: "start", type: "date" }, { label: "结束时间", keys: ["end", "end_date", "end_time"], key: "end", type: "date" }, { label: "工作内容", keys: ["description", "content", "duty"], key: "description", type: "text" }] },
      { keys: ["internship_list", "internshipList", "internships"], collection: "internships", fields: [{ label: "公司", keys: ["company", "company_name", "organization", "employer"], key: "organization", type: "text" }, { label: "职位", keys: ["role", "position", "job_title"], key: "role", type: "text" }, { label: "开始时间", keys: ["start", "start_date", "start_time"], key: "start", type: "date" }, { label: "结束时间", keys: ["end", "end_date", "end_time"], key: "end", type: "date" }, { label: "实习内容", keys: ["description", "content", "duty"], key: "description", type: "text" }] },
      { keys: ["project_list", "projectList", "projects"], collection: "projects", fields: [{ label: "项目名称", keys: ["name", "project_name", "title"], key: "name", type: "text" }, { label: "项目角色", keys: ["role", "project_role"], key: "role", type: "text" }, { label: "开始时间", keys: ["start", "start_date", "start_time"], key: "start", type: "date" }, { label: "结束时间", keys: ["end", "end_date", "end_time"], key: "end", type: "date" }, { label: "项目描述", keys: ["description", "content"], key: "description", type: "text" }] },
      { keys: ["award_list", "awardList", "awards", "honors"], collection: "awards", fields: [{ label: "奖项名称", keys: ["name", "award_name", "title"], key: "name", type: "text" }, { label: "获奖时间", keys: ["date", "award_date", "received_at"], key: "date", type: "date" }, { label: "奖项级别", keys: ["level", "award_level"], key: "level", type: "enum" }] },
      { keys: ["language_skill_list", "languageSkillList", "languages"], collection: "languages", fields: [{ label: "语种", keys: ["name", "language"], key: "name", type: "enum" }, { label: "熟练程度", keys: ["proficiency", "level"], key: "proficiency", type: "enum" }, { label: "语言证书", keys: ["certificate", "certificate_name"], key: "certificate", type: "text" }, { label: "证书成绩", keys: ["score", "certificate_score"], key: "score", type: "text" }] }
    ];
    for (const group of groups) {
      const rawList = structuredNode(rootValue, group.keys);
      if (!Array.isArray(rawList)) continue;
      rawList.forEach((item, index) => {
        if (!item || typeof item !== "object") return;
        const parts = {};
        const values = group.fields.map((field) => ({ field, value: structuredValue(item, field.keys) })).filter((item) => item.value);
        for (const entry of values) parts[entry.field.key] = normalizeCaptureValue(entry.value, entry.field.type);
        for (const entry of values) records.push(structuredField(entry.field.label, entry.value, `${group.collection}[].${entry.field.key}`, entry.field.type, group.collection, index, parts));
      });
    }
    return records;
  }

  function capture(options = {}) {
    const state = options.page || detect();
    if (state.loginWall) return { ok: false, reason: "login_wall", page: state, records: [] };
    const controls = scanDocument();
    const fields = [...controls, ...scanStaticFields(controls)];
    const readableFields = fields.filter((field) => Boolean(readControlValue(field)));
    const runtimeRecords = structuredCaptureRecords();
    if (!state.jobSurface && !state.resumePage && !(options.allowResumePage && hasResumeSurface() && (readableFields.length >= 3 || runtimeRecords.length))) {
      return { ok: false, reason: state.reason || "not_job_form", page: state, records: [] };
    }
    const records = [];
    for (const field of fields) {
      const rawValue = readControlValue(field);
      if (!rawValue) continue;
      const sourceLabel = captureSourceLabel(field);
      const masked = isMaskedCaptureValue(rawValue);
      const candidates = [
        ...groupCandidatesForField(field, fields),
        ...basicCandidatesForField(field, fields)
      ].sort((a, b) => b.score - a.score);
      const top = candidates[0];
      const competing = candidates.find((item) => item !== top && item.score >= top.score - 8 && item.spec.key !== top.spec.key);
      const known = Boolean(top && !competing);
      const canonical = known ? top.spec.key : null;
      const valueType = captureValueType(canonical || "", field);
      const container = top?.container || null;
      const collection = top?.group ? collectionForGroup(top.group, field, container) : "";
      const index = top?.group && top.section
        ? recordContainers(top.section).findIndex((item) => item.contains(field.element))
        : -1;
      const parts = top?.group ? identityPartsForRecord(top.group, container, fields) : {};
      const target = known ? targetPathFor(top.group, top.spec, field, container) : null;
      const derivedCollection = !collection && target && target.includes("[]") ? target.split("[]")[0] : "";
      const identity = collection
        ? recordIdentity(collection, parts, index)
        : derivedCollection
          ? `${derivedCollection}|highest`
          : "";
      records.push({
        id: captureId("field"),
        sourceLabel,
        rawValue,
        normalizedValue: masked ? "" : normalizeCaptureValue(rawValue, valueType),
        valueType,
        candidateProfilePath: target,
        recordCollection: collection || derivedCollection || undefined,
        recordIndex: index >= 0 ? index : undefined,
        recordIdentity: identity || undefined,
        recordIdentityParts: Object.keys(parts).length ? parts : undefined,
        scope: captureScope(sourceLabel, known),
        confidence: known ? (competing ? 0.55 : Math.min(1, top.score / 100)) : 0.2,
        evidence: {
          extractionMethod: "dom",
          controlKind: field.kind,
          label: sourceLabel,
          attribute: field.signals.attribute
        },
        status: masked ? "ignored" : known ? (competing ? "unmapped" : "mapped") : "unmapped",
        verification: masked || !known || competing ? "needs_review" : "needs_review"
      });
    }
    for (const { input, file } of captureFiles()) {
      records.push({
        id: captureId("file"),
        sourceLabel: captureSourceLabel({ element: input }),
        rawValue: file.name,
        normalizedValue: file.name,
        valueType: "file_metadata",
        scope: "site",
        confidence: 1,
        evidence: { extractionMethod: "dom", controlKind: "file", fileType: file.type, fileSize: file.size },
        status: "ignored",
        verification: "needs_review"
      });
    }
    const runtimeKeys = new Set(runtimeRecords.map((item) => `${item.candidateProfilePath || item.sourceLabel}|${item.normalizedValue}`));
    const mergedRecords = [
      ...runtimeRecords,
      ...records.filter((item) => !runtimeKeys.has(`${item.candidateProfilePath || item.sourceLabel}|${item.normalizedValue}`))
    ];
    const extractionMethod = runtimeRecords.length ? "runtime" : "dom";
    return {
      ok: mergedRecords.length > 0,
      reason: mergedRecords.length ? "captured" : "no_visible_values",
      page: state,
      capture: {
        id: captureId("page"),
        sourceSite: location.hostname,
        sourceUrl: location.href,
        capturedAt: new Date().toISOString(),
        extractionMethod,
        pageTitle: document.title,
        records: mergedRecords
      },
      summary: {
        fields: mergedRecords.length,
        mapped: mergedRecords.filter((item) => item.status === "mapped").length,
        ignored: mergedRecords.filter((item) => item.status === "ignored").length,
        unmapped: mergedRecords.filter((item) => item.status === "unmapped").length
      }
    };
  }

  function hasJobSurface() {
    const href = String(location.href || "").toLowerCase();
    if (JOB_URL_HINTS.some((hint) => href.includes(hint))) return true;
    const body = textOf(document.body).slice(0, 12000);
    return JOB_TEXT_HINTS.some((hint) => body.includes(hint));
  }

  function hasResumeSurface() {
    const text = `${document.title} ${textOf(document.body).slice(0, 14000)}`;
    const hints = ["我的简历", "简历信息", "个人信息", "基本信息", "教育经历", "工作经历", "实习经历", "项目经历", "自我评价"];
    const matched = hints.filter((hint) => text.includes(hint)).length;
    return matched >= 2 || (/简历/.test(document.title) && matched >= 1);
  }

  function hasLoginWall() {
    const visibleNodes = [...document.querySelectorAll(
      "body, [role='dialog'], .ant-modal, .el-dialog, [class*='modal'], [class*='dialog'], [class*='login']"
    )]
      .filter(visible);
    const visibleText = visibleNodes.map((node) => textOf(node)).join(" ").slice(0, 16000);
    const loginControls = visibleNodes.some((node) => node.querySelector(
      "input[placeholder*='请输入邮箱'], input[placeholder*='验证码'], input[placeholder*='手机号']"
    )) && visibleNodes.some((node) => /登录/.test(textOf(node)));
    return loginControls || LOGIN_WALL_HINTS.some((hint) => visibleText.includes(hint));
  }

  function isMokaJobSurface() {
    if (!/^(?:www\.)?app\.mokahr\.com$/i.test(location.hostname)) return false;
    return /#\/(?:jobs?|recommendation)(?:[/?]|$)/i.test(String(location.hash || ""));
  }

  function detect() {
    const analysis = analyzePage();
    const fields = analysis.fields;
    const jobSurface = hasJobSurface();
    const resumeSurface = hasResumeSurface();
    const loginWall = hasLoginWall();
    const mokaJobSurface = isMokaJobSurface();
    const supported = !loginWall && !mokaJobSurface && jobSurface && analysis.recognizedFields.length >= 3 && fields.length >= 3;
    return {
      adapter: "universal",
      name: "通用表单引擎",
      evidenceLevel: "generic_rules_v1",
      pageType: "generic_form",
      supported,
      fillable: supported,
      resumePage: supported,
      resumeSurface,
      jobSurface,
      loginWall,
      recognizedFields: analysis.recognizedFields,
      modules: analysis.modules,
      controls: fields.length,
      reason: loginWall ? "login_wall" : mokaJobSurface ? "job_detail_not_application" : supported ? "universal_form" : jobSurface ? "insufficient_field_confidence" : "not_job_form",
      url: location.href,
      title: document.title
    };
  }

  /**
   * 输入：本地确认 Profile。
   * 输出：页面状态、字段级执行报告和填写汇总。
   * 副作用：扫描当前招聘页面并通过 JobfillFormExecutor 写入可确认控件；不上传、不保存、不提交。
   */
  async function fill(profile) {
    const state = detect();
    if (!state.fillable) return { ok: false, reason: state.reason, page: state, report: [] };
    const data = root.JdPocProfile.flattenProfile(profile || {});
    const prepared = await prepareGroups(data);
    const fields = scanDocument();
    const plan = [...planMatches(fields, data), ...(await planGroups(fields, data, prepared))];
    const report = [];
    const orderedPlan = [...plan].sort((a, b) => Number(a.kind === "date-range") - Number(b.kind === "date-range"));
    for (const item of orderedPlan) {
      if (item.status === "skipped_empty") {
        report.push({ field: item.canonical, status: "skipped", reason: "empty" });
        continue;
      }
      if (item.status === "unmatched" || item.status === "ambiguous" || item.status === "needs_review") {
        report.push({ field: item.canonical, status: item.status, reason: item.reason, recordIndex: item.recordIndex });
        continue;
      }
      let status = "failed";
      let reason = "";
      try {
        const result = await fillPlanItem(item);
        status = typeof result === "string" ? result : result.status;
        reason = typeof result === "string" ? "" : result.reason || "";
      } catch (error) {
        status = "failed";
        reason = String(error && error.message || error);
      }
      report.push({ field: item.canonical, status, reason, recordIndex: item.recordIndex });
    }
    report.push({ field: "files", status: "skipped", reason: "prompt_only" });
    report.push({ field: "save", status: "skipped", reason: "user_click_only" });
    report.push({ field: "submit", status: "skipped", reason: "never_automated" });
    const summary = summarize(report);
    return {
      ok: summary.filled > 0 && summary.failed === 0 && summary.needsReview === 0,
      page: state,
      summary,
      report
    };
  }

  root.JobfillFormEngine = {
    detect,
    scan: scanDocument,
    capture,
    plan: planMatches,
    fill,
    _internal: {
      SPECS,
      GROUPS,
      planGroups,
      analyzePage,
      dateRangeForRecord,
      dateRangeRoot,
      waitFor,
      hasLoginWall,
      isMokaJobSurface,
      hasResumeSurface,
      compact,
      normalize,
      scoreCandidate,
      readControlValue,
      isMaskedCaptureValue,
      normalizeCaptureValue,
      captureValueType,
      recordIdentity,
      structuredRoot,
      structuredCaptureRecords
    }
  };
})(typeof globalThis !== "undefined" ? globalThis : window);
