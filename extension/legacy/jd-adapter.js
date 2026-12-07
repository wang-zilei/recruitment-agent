/**
 * 文件作用：京东校招简历中心的专项适配器。
 * 输入输出：接收标准 Profile 和填写选项，输出京东页面状态、记录数量和字段级执行报告。
 * 副作用：操作京东简历表单的已知控件；不自动上传、保存或提交申请。
 */
(function (root) {
  const mapping = () => root.JdPocMapping;
  const antd = () => root.JdPocAntd;
  const profileLib = () => root.JdPocProfile;

  function log(report, item) {
    report.push(item);
    return item.status;
  }

  function isResumePage() {
    return /campus\.jd\.com/i.test(location.host) && /#\/resume/.test(location.hash || "");
  }

  function sectionRoot(id) {
    return document.querySelector("." + id) || document.getElementById(id);
  }

  function compact(text) {
    return String(text || "").replace(/\s+/g, "");
  }

  function findRow(root, label) {
    const scope = root || document;
    return rowsByLabel(scope, label)[0] || null;
  }

  function countLabels(root, label) {
    return rowsByLabel(root || document, label).length;
  }

  function rowsByLabel(root, label) {
    const scope = root || document;
    const wanted = new Set(["*" + label + ":", label + ":"]);
    const rows = [];
    const seen = new Set();
    const explicitRows = [...scope.querySelectorAll("[class*='formGroupItem'], [class*='fieldItem'], [class*='recordItem'], [class*='record-item'], [class*='listItem']")]
      .filter((row) => antd().visible(row))
      .filter((row) => [...row.querySelectorAll("div, label, span")].some((node) => wanted.has(compact(antd().textOf(node)))))
      .filter((row) => row.querySelector("input, textarea, select, .ant-select, .ant-radio-group, .ant-calendar-picker, .ant-picker"));
    const explicitLeaves = explicitRows.filter((row) => !explicitRows.some((other) => other !== row && row.contains(other)));
    if (explicitLeaves.length) return explicitLeaves;
    for (const node of scope.querySelectorAll("div, label, span")) {
      if (!wanted.has(compact(antd().textOf(node)))) continue;
      let row = node;
      for (let i = 0; i < 8 && row; i += 1) {
        if (row.querySelector("input, textarea, select, .ant-select, .ant-radio-group, .ant-calendar-picker, .ant-picker")) break;
        row = row.parentElement;
      }
      if (row && !seen.has(row)) {
        seen.add(row);
        rows.push(row);
      }
    }
    return rows;
  }

  function nthRow(root, label, index) {
    return rowsByLabel(root || document, label)[index] || null;
  }

  function rowById(root, id, label) {
    const control = root && root.querySelector("#" + id);
    if (!control) return findRow(root, label);
    return control.closest("[class*='fieldItem']") || control.parentElement || control;
  }

  /**
   * 输入：报告数组、标准字段名、字段所在行、控件类型、目标值和控件选项。
   * 输出：字段执行状态，并向报告写入回读结果。
   * 副作用：在京东专项字段行内调用统一执行器或旧版 Ant 驱动器。
   */
  async function fillRow(report, field, row, kind, value, extra) {
    if (!value) return log(report, { field, status: "skipped", reason: "empty" });
    if (!row) return log(report, { field, status: "failed", reason: "row_not_found" });
    if (row.querySelector("input[type=file], .ant-upload")) {
      return log(report, { field, status: "skipped", reason: "file_control" });
    }
    const executor = root.JobfillFormExecutor;
    if (executor) {
      const element = kind === "radio"
        ? row.querySelector("input[type=radio], [role=radio]") || row
        : kind === "select"
          ? row.querySelector("select, .ant-select, [role=combobox]") || row
          : kind === "date"
            ? row.querySelector("input") || row
            : row.querySelector("textarea, input:not([type=radio]):not([type=checkbox]):not([type=file])") || row;
      const existing = kind === "text"
        ? String(element.value || "").trim()
        : kind === "date"
          ? String(element.value || "").trim()
          : kind === "radio"
            ? Boolean(row.querySelector("input[type=radio]:checked, [role=radio][aria-checked='true']"))
            : "";
      if (existing) return log(report, { field, status: "needs_review", reason: "existing_value_preserved" });
      const executorKind = kind === "select" && element.tagName !== "SELECT" ? "dropdown" : kind;
      const result = await executor.execute({ element, group: row, kind: executorKind }, value, extra || {});
      return log(report, { field, status: result.status, reason: result.reason });
    }
    let status = "failed";
    if (kind === "text") {
      const input = row.querySelector("textarea") || row.querySelector("input:not([type=radio]):not([type=checkbox]):not([type=file])");
      status = await antd().setInput(input, value, { timeout: 2200 });
    } else if (kind === "radio") {
      status = await antd().clickRadio(row, value);
    } else if (kind === "select") {
      const select = row.querySelector(".ant-select") || row;
      status = await antd().setAntSelect(select, value, extra);
    } else if (kind === "date") {
      status = await antd().setDate(row, value);
    }
    return log(report, { field, status });
  }

  async function fillCascader(report, field, row, parts) {
    if (!parts.length) return log(report, { field, status: "needs_review", reason: "category_path_not_mapped" });
    if (!row) return log(report, { field, status: "failed", reason: "row_not_found" });
    const existing = String(row.querySelector("input")?.value || "").trim();
    const status = existing ? "needs_review" : await antd().setCascader(row, parts);
    return log(report, { field, status, reason: existing ? "existing_value_preserved" : undefined });
  }

  /**
   * 输入：报告数组、日期范围字段名、记录行和起止日期。
   * 输出：日期范围的汇总状态。
   * 副作用：依次写入并回读行内的两个日期控件。
   */
  async function fillDateRange(report, field, row, start, end) {
    if (!row) return log(report, { field, status: "failed", reason: "row_not_found" });
    const dateInputs = () => [...row.querySelectorAll("input")].filter((el) => el.type !== "file" && el.type !== "radio" && el.type !== "checkbox");
    const startInput = () => row.querySelector(".dateRangeStartPicker___39xpV input") || dateInputs()[0];
    const endInput = () => row.querySelector(".dateRangeEndPicker___fhag9 input") || dateInputs()[1];
    const startExisting = String(startInput()?.value || "").trim();
    const endExisting = String(endInput()?.value || "").trim();
    if (startExisting && endExisting) {
      return log(report, { field, status: "needs_review", reason: "existing_value_preserved" });
    }
    const statuses = [];
    const executor = root.JobfillFormExecutor;
    if (executor) {
      if (start && !startExisting) statuses.push((await executor.execute({ element: startInput(), kind: "date" }, start)).status);
      const currentEnd = endInput();
      if (end && currentEnd && !String(currentEnd.value || "").trim()) statuses.push((await executor.execute({ element: currentEnd, kind: "date" }, end)).status);
    } else {
      if (start && !startExisting) statuses.push(startInput() ? await antd().setDate(startInput().closest("span") || row, start) : "failed");
      const currentEnd = endInput();
      if (end && currentEnd && !String(currentEnd.value || "").trim()) statuses.push(await antd().setDate(currentEnd.closest("span") || row, end));
    }
    const status = !statuses.length
      ? "skipped"
      : statuses.includes("failed")
        ? "failed"
        : statuses.includes("needs_review")
          ? "needs_review"
          : "filled";
    return log(report, { field, status });
  }

  async function ensureCount(section, label, target) {
    if (!section || target <= 0) return 0;
    let guard = 0;
    while (countLabels(section, label) < target && guard < target + 2) {
      const add = antd().findAddButton(section);
      if (!add) break;
      const before = countLabels(section, label);
      add.click();
      const startedAt = Date.now();
      while (countLabels(section, label) <= before && Date.now() - startedAt < 5000) {
        await antd().sleep(100);
      }
      guard += 1;
    }
    await antd().sleep(180);
    return countLabels(section, label);
  }

  async function fillBasic(report, data, options) {
    const root = sectionRoot("info") || document;
    await fillRow(report, "basic.fullName", rowById(root, "name", "姓名"), "text", data.fullName);
    await fillRow(report, "basic.gender", findRow(root, "性别"), "radio", data.gender);
    await fillRow(report, "basic.phone", rowById(root, "mobile", "手机号码"), "text", data.phone);
    await fillRow(report, "basic.email", rowById(root, "email", "电子邮箱"), "text", data.email);
    await fillRow(report, "basic.ethnicity", findRow(root, "民族"), "select", data.ethnicity, { type: true });
    await fillRow(report, "basic.currentLocation", rowById(root, "city", "所在城市"), "select", mapping().cityToken(data.currentLocation), { type: true });
    await fillRow(report, "basic.birthDate", findRow(root, "出生日期"), "date", data.birthDate);
    const nativeRow = findRow(root, "籍贯");
    if (data.nativePlace) {
      const parts = data.nativePlace.split(/\s*\/\s*/).map((part) => part.trim()).filter(Boolean);
      await fillCascader(report, "basic.nativePlace", nativeRow, parts.slice(0, 2));
    }
    if (!options || options.fillIdNumber !== false) {
      await fillRow(report, "basic.idNumber", rowById(root, "idNo", "证件号码"), "text", data.idNumber);
    } else {
      log(report, { field: "basic.idNumber", status: "skipped", reason: "id_fill_disabled_by_options" });
    }
  }

  async function fillEducation(report, records) {
    const root = sectionRoot("edu");
    if (!root) return log(report, { field: "education[]", status: "failed", reason: "section_not_found" });
    const achieved = await ensureCount(root, "学校名称", records.length);
    if (achieved < records.length) {
      log(report, { field: "education[]", status: "needs_review", reason: "record_count_not_reached", requested: records.length, achieved });
    }
    for (let i = 0; i < records.length; i += 1) {
      const item = records[i];
      const degree = mapping().mapOption(mapping().DEGREE_MAP, item.degree);
      const mode = mapping().mapOption(mapping().STUDY_MODE_MAP, item.studyMode);
      const rank = mapping().mapOption(mapping().RANKING_MAP, item.ranking);
      await fillDateRange(report, "education.period", nthRow(root, "起止时间", i), item.start, item.end);
      await fillRow(report, "education.school", nthRow(root, "学校名称", i), "select", item.school, { type: true });
      await fillRow(report, "education.college", nthRow(root, "学院名称", i), "text", item.college);
      const categoryPath = mapping().majorCategoryPath(item.majorCategory);
      await fillCascader(report, "education.majorCategory", nthRow(root, "专业类别", i), categoryPath);
      await fillRow(report, "education.major", nthRow(root, "专业名称", i), "text", item.major);
      await fillRow(report, "education.tutorName", nthRow(root, "导师", i), "text", item.tutorName);
      await fillRow(report, "education.researchDirection", nthRow(root, "研究方向", i), "text", item.researchDirection);
      await fillRow(report, "education.degree", nthRow(root, "学历层次", i), "select", degree.value);
      await fillRow(report, "education.studyMode", nthRow(root, "学习形式", i), "select", mode.value);
      await fillRow(report, "education.isHighestDegree", nthRow(root, "是否最高学历", i), "radio", mapping().booleanLabel(item.isHighestDegree));
      await fillRow(report, "education.ranking", nthRow(root, "专业成绩排名", i), "select", rank.value);
      if (degree.status === "needs_review") log(report, { field: "education.degree", status: "needs_review", record: i });
      if (rank.status === "needs_review") log(report, { field: "education.ranking", status: "needs_review", record: i });
    }
  }

  async function fillInternships(report, records) {
    const root = sectionRoot("experience");
    if (!root) return log(report, { field: "internships[]", status: "failed", reason: "section_not_found" });
    const achieved = await ensureCount(root, "公司名称", records.length);
    if (achieved < records.length) {
      log(report, { field: "internships[]", status: "needs_review", reason: "record_count_not_reached", requested: records.length, achieved });
    }
    for (let i = 0; i < records.length; i += 1) {
      const item = records[i];
      await fillDateRange(report, "internships.period", nthRow(root, "起止时间", i), item.start, item.end);
      await fillRow(report, "internships.organization", nthRow(root, "公司名称", i), "text", item.organization);
      await fillRow(report, "internships.role", nthRow(root, "职位名称", i), "text", item.role);
      await fillRow(report, "internships.description", nthRow(root, "工作描述", i), "text", item.description);
    }
  }

  async function fillWork(report, records) {
    const root = sectionRoot("work");
    if (!root) {
      log(report, { field: "work[]", status: "skipped", reason: "section_not_observed" });
      return;
    }
    const achieved = await ensureCount(root, "公司名称", records.length);
    if (achieved < records.length) {
      log(report, { field: "work[]", status: "needs_review", reason: "record_count_not_reached", requested: records.length, achieved });
    }
    for (let i = 0; i < records.length; i += 1) {
      const item = records[i];
      await fillDateRange(report, "work.period", nthRow(root, "起止时间", i), item.start, item.end);
      await fillRow(report, "work.organization", nthRow(root, "公司名称", i), "text", item.organization);
      await fillRow(report, "work.role", nthRow(root, "职位名称", i), "text", item.role);
      await fillRow(report, "work.description", nthRow(root, "工作描述", i), "text", item.description);
    }
  }

  async function fillProjects(report, records) {
    const root = sectionRoot("program");
    if (!root) return log(report, { field: "projects[]", status: "failed", reason: "section_not_found" });
    const achieved = await ensureCount(root, "项目名称", records.length);
    if (achieved < records.length) {
      log(report, { field: "projects[]", status: "needs_review", reason: "record_count_not_reached", requested: records.length, achieved });
    }
    for (let i = 0; i < records.length; i += 1) {
      const item = records[i];
      await fillDateRange(report, "projects.period", nthRow(root, "起止时间", i), item.start, item.end);
      await fillRow(report, "projects.name", nthRow(root, "项目名称", i), "text", item.name);
      await fillRow(report, "projects.role", nthRow(root, "担任角色", i), "text", item.role);
      await fillRow(report, "projects.description", nthRow(root, "项目描述", i), "text", item.description);
    }
  }

  async function fillCampusActivities(report, records) {
    const items = records.filter((item) => item.name || item.role || item.description);
    if (!items.length) return log(report, { field: "campusActivities[]", status: "skipped", reason: "empty" });
    const root = sectionRoot("campus");
    if (!root) return log(report, { field: "campusActivities[]", status: "failed", reason: "section_not_found" });
    const achieved = await ensureCount(root, "活动名称", items.length);
    if (achieved < items.length) {
      log(report, { field: "campusActivities[]", status: "needs_review", reason: "record_count_not_reached", requested: items.length, achieved });
    }
    for (let i = 0; i < items.length; i += 1) {
      const item = items[i];
      await fillDateRange(report, "campusActivities.period", nthRow(root, "起止时间", i), item.start, item.end);
      await fillRow(report, "campusActivities.name", nthRow(root, "活动名称", i), "text", item.name);
      await fillRow(report, "campusActivities.role", nthRow(root, "担任职务", i), "text", item.role);
      await fillRow(report, "campusActivities.description", nthRow(root, "经历描述", i), "text", item.description);
    }
  }

  async function fillAwards(report, records) {
    const root = sectionRoot("honor");
    if (!root) return log(report, { field: "awards[]", status: "failed", reason: "section_not_found" });
    const achieved = await ensureCount(root, "奖项类型", records.length);
    if (achieved < records.length) {
      log(report, { field: "awards[]", status: "needs_review", reason: "record_count_not_reached", requested: records.length, achieved });
    }
    for (let i = 0; i < records.length; i += 1) {
      const item = records[i];
      const type = mapping().awardType(item.type, item.name, item.level);
      const level = mapping().mapOption(mapping().AWARD_LEVEL_MAP, item.level);
      await fillRow(report, "awards.type", nthRow(root, "奖项类型", i), "select", type);
      await antd().sleep(120);
      const levelLabel = type === "奖学金" ? "奖学金级别" : type === "评优表彰" ? "评优表彰级别" : "奖项级别";
      await fillRow(report, "awards.level", nthRow(root, levelLabel, i) || nthRow(root, "奖学金级别", i) || nthRow(root, "评优表彰级别", i), "select", level.value);
      const nameLabel = type === "奖学金" ? "奖学金名称" : type === "评优表彰" ? "评优表彰名称" : "奖项名称";
      await fillRow(report, "awards.name", nthRow(root, nameLabel, i) || nthRow(root, "奖学金名称", i) || nthRow(root, "评优表彰名称", i), "text", item.name);
      await fillRow(report, "awards.date", nthRow(root, "获奖时间", i), "date", item.date);
      await fillRow(report, "awards.description", nthRow(root, "获奖情况", i), "text", item.description);
    }
  }

  async function fillPapers(report, records) {
    records = records.filter((item) => ["title", "authorOrder", "publishedAt", "venue", "details"].some((key) => String(item[key] || "").trim()));
    if (!records.length) return log(report, { field: "papers[]", status: "skipped", reason: "empty" });
    const root = sectionRoot("thesis");
    if (!root) return log(report, { field: "papers[]", status: "failed", reason: "section_not_found" });
    const achieved = await ensureCount(root, "论文名称", records.length);
    if (achieved < records.length) {
      log(report, { field: "papers[]", status: "needs_review", reason: "record_count_not_reached", requested: records.length, achieved });
    }
    for (let i = 0; i < records.length; i += 1) {
      const item = records[i];
      const order = mapping().mapOption(mapping().AUTHOR_ORDER_MAP, item.authorOrder);
      await fillRow(report, "papers.title", nthRow(root, "论文名称", i), "text", item.title);
      await fillRow(report, "papers.authorOrder", nthRow(root, "作者顺序", i), "select", order.value);
      if (/^\d{4}-\d{2}$/.test(item.publishedAt)) {
        log(report, { field: "papers.publishedAt", status: "needs_review", reason: "date_precision_insufficient" });
      } else {
        await fillRow(report, "papers.publishedAt", nthRow(root, "发表时间", i), "date", item.publishedAt);
      }
      if (item.venue && /Level|其他/.test(item.venue)) {
        await fillRow(report, "papers.venue", nthRow(root, "刊物/机构", i), "select", item.venue);
      } else {
        log(report, { field: "papers.venue", status: "needs_review", reason: "level_enum_not_journal_name" });
      }
      await fillRow(report, "papers.details", nthRow(root, "论文详情", i), "text", item.details);
    }
  }

  async function fillLanguages(report, records) {
    const root = sectionRoot("skill");
    if (!root) return log(report, { field: "languages[]", status: "failed", reason: "section_not_found" });
    const langRecords = records.filter((item) => item.name);
    const achieved = await ensureCount(root, "技能类型", langRecords.length);
    if (achieved < langRecords.length) {
      log(report, { field: "languages[]", status: "needs_review", reason: "record_count_not_reached", requested: langRecords.length, achieved });
    }
    for (let i = 0; i < langRecords.length; i += 1) {
      const item = langRecords[i];
      const lang = mapping().mapOption(mapping().LANGUAGE_MAP, item.name);
      await fillRow(report, "languages.type", nthRow(root, "技能类型", i), "select", "外语语种");
      await antd().sleep(120);
      await fillRow(report, "languages.name", nthRow(root, "外语语种", i), "select", lang.value);
    }
  }

  function pageState() {
    return {
      url: location.href,
      title: document.title,
      resumePage: isResumePage(),
      loginWall: !!document.querySelector("iframe[src*='passport']"),
      sections: ["info", "edu", "experience", "program", "honor", "thesis", "skill"].filter((id) => !!sectionRoot(id))
    };
  }

  /**
   * 输入：本地确认 Profile 和京东专项填写选项。
   * 输出：京东页面状态、字段级报告和填写汇总。
   * 副作用：操作京东简历控件；不上传、不保存、不提交申请。
   */
  async function fill(profile, options) {
    const report = [];
    if (!isResumePage()) {
      return { ok: false, reason: "not_resume_page", page: pageState(), report };
    }
    if (document.querySelector("iframe[src*='passport']")) {
      return { ok: false, reason: "login_wall", page: pageState(), report };
    }
    const data = profileLib().flattenProfile(profile || {});
    await fillBasic(report, data, options || {});
    await fillEducation(report, data.education);
    await fillWork(report, data.work);
    await fillInternships(report, data.internships);
    await fillProjects(report, data.projects);
    await fillCampusActivities(report, data.campusActivities);
    await fillAwards(report, data.awards);
    await fillPapers(report, data.papers);
    await fillLanguages(report, data.languages);
    log(report, { field: "files", status: "skipped", reason: "prompt_only" });
    log(report, { field: "save", status: "skipped", reason: "user_click_only" });
    const summary = {
      filled: report.filter((item) => item.status === "filled").length,
      skipped: report.filter((item) => item.status === "skipped").length,
      needsReview: report.filter((item) => item.status === "needs_review").length,
      failed: report.filter((item) => item.status === "failed").length
    };
    return {
      ok: summary.filled > 0 && summary.failed === 0 && summary.needsReview === 0,
      page: pageState(),
      summary,
      report
    };
  }

  root.JdPocAdapter = {
    isResumePage,
    pageState,
    findRow,
    countLabels,
    fill
  };
})(typeof globalThis !== "undefined" ? globalThis : window);
