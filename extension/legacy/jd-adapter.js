/**
 * 文件作用：京东校招简历中心的专项适配器。
 * 输入输出：接收标准 Profile 和填写选项，输出京东页面状态、记录数量和字段级执行报告。
 * 副作用：操作京东简历表单的已知控件；不自动上传、保存或提交申请。
 */
(function (root) {
  const mapping = () => root.JdPocMapping;
  const antd = () => root.JdPocAntd;
  const profileLib = () => root.JdPocProfile;
  const dateTrigger = "input.ant-calendar-picker-input";
  const selectedValue = ".ant-select-selection-selected-value";
  const stopFill = Symbol("stop JD fill");

  function log(report, item) {
    report.push(item);
    if (item.status === "blocked") throw stopFill;
    return item.status;
  }

  function isResumePage() {
    return location.hostname === "campus.jd.com" && /^#\/resume(?:[/?]|$)/.test(location.hash);
  }

  function sectionRoot(id) {
    return document.querySelector("." + id) || document.getElementById(id);
  }

  function compact(text) {
    return String(text || "").replace(/\s+/g, "");
  }

  function findRow(root, label) {
    const rows = rowsByLabel(root || document, label);
    return rows.length === 1 ? rows[0] : null;
  }

  function countLabels(root, label) {
    return rowsByLabel(root || document, label).length;
  }

  function rowsByLabel(root, label) {
    if (!root) return [];
    const wanted = new Set(["*" + label + ":", label + ":"]);
    return [...root.querySelectorAll("[class*='fieldItem']")]
      .filter((row) => !row.querySelector("[class*='fieldItem']")
        && [...row.querySelectorAll("div, label, span")].some((node) => wanted.has(compact(node.textContent)))
        && row.querySelector("input, textarea, select, .ant-select, .ant-radio-group, .ant-calendar-picker, .ant-picker")
        && antd().visible(row));
  }

  function nthRow(root, label, index) {
    return rowsByLabel(root || document, label)[index] || null;
  }

  function rowById(root, id, label) {
    const control = root && root.querySelector("#" + id);
    if (!control) return findRow(root, label);
    return control.closest("[class*='fieldItem']") || control.parentElement || control;
  }

  function recordRow(section, anchor, index, label) {
    if (!section?.isConnected) return null;
    const card = nthRow(section, anchor, index)?.closest("[class*='formGroupItem']");
    return card && section.contains(card) ? findRow(card, label) : null;
  }

  function uniqueDateInput(row, selector = dateTrigger) {
    const inputs = [...(row?.querySelectorAll(selector) || [])].filter(antd().visible);
    return inputs.length === 1 ? inputs[0] : null;
  }

  async function restoreDates(changes) {
    for (const [resolve, expected] of changes.reverse()) {
      const input = resolve();
      if (!input || (input.value && input.value !== expected)) return false;
      if (input.value && await antd().setDate(input, "", { resolveInput: resolve, clearValue: expected }) !== "filled") return false;
    }
    return changes.every(([resolve]) => resolve()?.value === "");
  }

  async function dateFailure(report, field, status, changes, reason, originalsMatch = () => true) {
    if (status === "blocked") return log(report, { field, status, reason: "page_popup_blocked" });
    if (!await restoreDates(changes) || !originalsMatch()) return log(report, { field, status: "blocked", reason: "jd_date_rollback_unverified" });
    return log(report, { field, status: "failed", reason });
  }

  /**
   * 输入：报告数组、标准字段名、字段所在行、控件类型、目标值和控件选项。
   * 输出：字段执行状态，并向报告写入回读结果。
   * 副作用：在京东专项字段行内调用统一执行器或旧版 Ant 驱动器。
   */
  async function fillRow(report, field, row, kind, value, extra) {
    if (!value) return log(report, { field, status: "skipped", reason: "empty" });
    const resolveRow = typeof row === "function" ? row : () => row;
    row = resolveRow();
    if (!row) return log(report, { field, status: "failed", reason: "row_not_found" });
    if (row.querySelector("input[type=file], .ant-upload")) {
      return log(report, { field, status: "skipped", reason: "file_control" });
    }
    if (kind === "date") {
      const resolveInput = () => uniqueDateInput(resolveRow());
      const input = resolveInput();
      if (!input || input.disabled) return log(report, { field, status: "needs_review", reason: "date_trigger_not_found" });
      if (input.value.trim()) return log(report, { field, status: "needs_review", reason: "existing_value_preserved" });
      const date = mapping().normalizeDate(value);
      if (date.status !== "mapped") return log(report, { field, status: "needs_review", reason: date.reason || "date_precision_or_format" });
      const status = await antd().setDate(input, date.value, { resolveInput });
      return status === "filled" ? log(report, { field, status })
        : dateFailure(report, field, status, [[resolveInput, date.value]], "date_picker_not_confirmed");
    }
    if (kind === "select" && row.querySelector(".ant-select")) {
      const resolveSelect = () => resolveRow()?.querySelector(".ant-select");
      if (row.querySelector(selectedValue)?.textContent?.trim()) {
        return log(report, { field, status: "needs_review", reason: "existing_value_preserved" });
      }
      const status = await antd().setAntSelect(resolveSelect(), value, { ...extra, resolveSelect });
      return log(report, { field, status, reason: status === "blocked" ? "page_popup_blocked" : status === "filled" ? undefined : "antd_option_not_confirmed" });
    }
    const executor = root.JobfillFormExecutor;
    if (executor) {
      const element = kind === "radio"
        ? row.querySelector("input[type=radio], [role=radio]") || row
        : kind === "select"
          ? row.querySelector("select, .ant-select, [role=combobox]") || row
          : row.querySelector("textarea, input:not([type=radio]):not([type=checkbox]):not([type=file])") || row;
      const existing = kind === "text"
        ? String(element.value || "").trim()
        : kind === "radio"
          ? Boolean(row.querySelector("input[type=radio]:checked, [role=radio][aria-checked='true']"))
          : "";
      if (existing) return log(report, { field, status: "needs_review", reason: "existing_value_preserved" });
      if (kind === "select" && element.tagName !== "SELECT") return log(report, { field, status: "needs_review", reason: "select_control_not_found" });
      const result = await executor.execute({ element, group: row, kind }, value, extra || {});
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
    }
    return log(report, { field, status });
  }

  async function fillCascader(report, field, row, parts) {
    if (!parts.length) return log(report, { field, status: "needs_review", reason: "category_path_not_mapped" });
    if (!row) return log(report, { field, status: "failed", reason: "row_not_found" });
    const existing = String(row.querySelector("input")?.value || "").trim();
    const status = existing ? "needs_review" : await antd().setCascader(row, parts);
    return log(report, { field, status, reason: existing ? "existing_value_preserved" : status === "blocked" ? "page_popup_blocked" : undefined });
  }

  /**
   * 输入：报告数组、日期范围字段名、记录行和起止日期。
   * 输出：日期范围的汇总状态。
   * 副作用：依次写入并回读行内的两个日期控件。
   */
  async function fillDateRange(report, field, resolveRow, start, end) {
    if (!start && !end) return log(report, { field, status: "skipped", reason: "empty" });
    if (!start || !end) return log(report, { field, status: "needs_review", reason: "date_range_incomplete" });
    const startDate = mapping().normalizeDate(start);
    const endDate = mapping().normalizeDate(end);
    if (startDate.status !== "mapped") return log(report, { field, status: "needs_review", reason: startDate.reason || "date_precision_or_format" });
    if (endDate.status !== "mapped") return log(report, { field, status: "needs_review", reason: endDate.reason || "date_precision_or_format" });
    if (startDate.value > endDate.value) return log(report, { field, status: "needs_review", reason: "invalid_date_range" });
    const startInput = () => uniqueDateInput(resolveRow(), `.dateRangeStartPicker___39xpV ${dateTrigger}`);
    const endInput = () => uniqueDateInput(resolveRow(), `.dateRangeEndPicker___fhag9 ${dateTrigger}`);
    const first = startInput();
    const last = endInput();
    if (!first || !last || first === last) return log(report, { field, status: "needs_review", reason: "date_trigger_not_found" });
    const startExisting = first.value.trim();
    const endExisting = last.value.trim();
    if ((startExisting && endExisting) || (startExisting && startExisting !== startDate.value) || (endExisting && endExisting !== endDate.value)) {
      return log(report, { field, status: "needs_review", reason: "existing_value_preserved" });
    }
    const changes = [];
    const originalsMatch = () => startInput()?.value === startExisting && endInput()?.value === endExisting;
    for (const [resolve, expected, original, reason] of [
      [startInput, startDate.value, startExisting, "jd_date_start_not_confirmed"],
      [endInput, endDate.value, endExisting, "jd_date_end_not_confirmed"],
    ]) {
      if (original) continue;
      const current = resolve();
      if (!current || current.disabled || current.value) return dateFailure(report, field, "failed", changes, reason, originalsMatch);
      changes.push([resolve, expected]);
      const status = await antd().setDate(current, expected, { resolveInput: resolve });
      if (status !== "filled") return dateFailure(report, field, status, changes, reason, originalsMatch);
    }
    if (startInput()?.value !== startDate.value || endInput()?.value !== endDate.value) {
      return dateFailure(report, field, "failed", changes, "jd_date_range_readback_mismatch", originalsMatch);
    }
    return log(report, { field, status: "filled" });
  }

  async function ensureCount(section, label, target) {
    if (!section || target <= 0) return 0;
    let count = countLabels(section, label);
    while (count < target) {
      const add = antd().findAddButton(section);
      if (!add) break;
      add.click();
      const next = await antd().waitFor(() => {
        const current = countLabels(section, label);
        return current > count ? current : null;
      }, 5000);
      if (next !== count + 1) break;
      count = next;
    }
    return count;
  }

  async function fillBasic(report, data, options) {
    const root = sectionRoot("info") || document;
    await fillRow(report, "basic.fullName", rowById(root, "name", "姓名"), "text", data.fullName);
    await fillRow(report, "basic.gender", findRow(root, "性别"), "radio", data.gender);
    await fillRow(report, "basic.phone", rowById(root, "mobile", "手机号码"), "text", data.phone);
    await fillRow(report, "basic.email", rowById(root, "email", "电子邮箱"), "text", data.email);
    await fillRow(report, "basic.ethnicity", findRow(root, "民族"), "select", data.ethnicity, { type: true });
    await fillRow(report, "basic.currentLocation", rowById(root, "city", "所在城市"), "select", mapping().cityToken(data.currentLocation), { type: true });
    await fillRow(report, "basic.birthDate", () => findRow(sectionRoot("info"), "出生日期"), "date", data.birthDate);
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
      await fillDateRange(report, "education.period", () => recordRow(sectionRoot("edu"), "学校名称", i, "起止时间"), item.start, item.end);
      await fillRow(report, "education.school", nthRow(root, "学校名称", i), "select", item.school, { type: true });
      await fillRow(report, "education.college", nthRow(root, "学院名称", i), "text", item.college);
      const categoryPath = mapping().majorCategoryPath(item.majorCategory);
      await fillCascader(report, "education.majorCategory", nthRow(root, "专业类别", i), categoryPath);
      await fillRow(report, "education.major", nthRow(root, "专业名称", i), "text", item.major);
      await fillRow(report, "education.tutorName", nthRow(root, "导师", i), "text", item.tutorName);
      const laboratoryRow = nthRow(root, "实验室", i);
      if (laboratoryRow && item.laboratory) await fillRow(report, "education.laboratory", laboratoryRow, "text", item.laboratory);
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
      await fillDateRange(report, "internships.period", () => recordRow(sectionRoot("experience"), "公司名称", i, "起止时间"), item.start, item.end);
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
      await fillDateRange(report, "work.period", () => recordRow(sectionRoot("work"), "公司名称", i, "起止时间"), item.start, item.end);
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
      await fillDateRange(report, "projects.period", () => recordRow(sectionRoot("program"), "项目名称", i, "起止时间"), item.start, item.end);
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
      await fillDateRange(report, "campusActivities.period", () => recordRow(sectionRoot("campus"), "活动名称", i, "起止时间"), item.start, item.end);
      await fillRow(report, "campusActivities.name", nthRow(root, "活动名称", i), "text", item.name);
      await fillRow(report, "campusActivities.role", nthRow(root, "担任职务", i), "text", item.role);
      await fillRow(report, "campusActivities.description", nthRow(root, "经历描述", i), "text", item.description);
    }
  }

  async function fillAwards(report, records) {
    const section = () => sectionRoot("honor");
    const root = section();
    if (!root) return log(report, { field: "awards[]", status: "failed", reason: "section_not_found" });
    const achieved = await ensureCount(root, "奖项类型", records.length);
    if (achieved < records.length) {
      log(report, { field: "awards[]", status: "needs_review", reason: "record_count_not_reached", requested: records.length, achieved });
    }
    for (let i = 0; i < Math.min(achieved, records.length); i += 1) {
      const item = records[i];
      const type = mapping().awardType(item.type, item.name, item.level);
      const level = mapping().mapOption(mapping().AWARD_LEVEL_MAP, item.level);
      const row = (label) => () => recordRow(section(), "奖项类型", i, label);
      const typeRow = row("奖项类型");
      const selected = typeRow()?.querySelector(selectedValue);
      if (selected) {
        const current = compact(selected.getAttribute("title") || selected.textContent);
        log(report, { field: "awards.type", status: "needs_review", reason: current === type ? "existing_value_preserved" : "existing_record_preserved" });
        // JD clears level and name on a type change, so never reselect a populated type.
        if (current !== type) continue;
      } else if (await fillRow(report, "awards.type", typeRow, "select", type, { preserveExisting: true }) !== "filled") {
        continue;
      }
      const levelRow = row(`${type}级别`);
      const nameRow = row(`${type}名称`);
      if (level.value || item.name) await antd().waitFor(() => (!level.value || levelRow()) && (!item.name || nameRow()), 800);
      const existingName = nameRow()?.querySelector("input")?.value.trim();
      if (existingName && existingName !== item.name) {
        log(report, { field: "awards.name", status: "needs_review", reason: "existing_record_preserved" });
        continue;
      }
      await fillRow(report, "awards.level", levelRow, "select", level.value, { preserveExisting: true });
      await fillRow(report, "awards.name", nameRow, "text", item.name);
      await fillRow(report, "awards.date", row("获奖时间"), "date", item.date);
      await fillRow(report, "awards.description", row("获奖情况"), "text", item.description);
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
      const publicationRow = () => recordRow(sectionRoot("thesis"), "论文名称", i, "发表时间");
      const currentTitle = recordRow(sectionRoot("thesis"), "论文名称", i, "论文名称")?.querySelector("input")?.value.trim();
      if (item.publishedAt && (!item.title || currentTitle !== item.title)) {
        log(report, { field: "papers.publishedAt", status: "needs_review", reason: item.title ? "existing_record_preserved" : "missing_confirmed_fact" });
      } else {
        await fillRow(report, "papers.publishedAt", publicationRow, "date", item.publishedAt);
      }
      if (item.venue && /Level|其他/.test(item.venue)) {
        await fillRow(report, "papers.venue", nthRow(root, "刊物/机构", i), "select", item.venue);
      } else {
        log(report, { field: "papers.venue", status: "needs_review", reason: "level_enum_not_journal_name" });
      }
      await fillRow(report, "papers.details", nthRow(root, "论文详情", i), "text", item.details);
    }
  }

  /** Fill each observed patent card using only facts from its matching Web record. */
  async function fillPatents(report, records) {
    const items = records.filter((item) => item.name);
    if (records.some((item) => !item.name && Object.values(item).some(Boolean))) {
      log(report, { field: "patents.name", status: "needs_review", reason: "missing_confirmed_fact" });
    }
    if (!items.length) return;
    const section = () => document.getElementById("patent");
    const root = section();
    if (!root) return log(report, { field: "patents[]", status: "needs_review", reason: "section_not_found" });
    const achieved = await ensureCount(root, "成果名称", items.length);
    if (achieved < items.length) log(report, { field: "patents[]", status: "needs_review", reason: "record_count_not_reached" });
    for (let i = 0; i < Math.min(achieved, items.length); i += 1) {
      const item = items[i];
      const row = (label) => () => recordRow(section(), "成果名称", i, label);
      const nameRow = row("成果名称");
      const nameInput = nameRow()?.querySelector("input");
      const card = nameInput?.closest("[class*='formGroupItem']");
      if (!card) {
        log(report, { field: "patents.name", status: "needs_review", reason: "row_not_found" });
        continue;
      }
      const type = item.type === "软件著作权" ? "软件著作权（软著）" : item.type;
      const name = nameInput.value.trim();
      const number = row("登记号")()?.querySelector("input")?.value.trim();
      const typeDisplay = row("成果类型")()?.querySelector(selectedValue);
      const existingType = (typeDisplay?.getAttribute("title") || typeDisplay?.textContent || "").trim();
      const occupied = card.querySelector(selectedValue) || [...card.querySelectorAll("input, textarea")].some((input) => input.value.trim());
      if (occupied && (name !== item.name || (number && number !== item.registrationNumber) || (existingType && existingType !== type))) {
        log(report, { field: "patents[]", status: "needs_review", reason: "existing_record_preserved" });
        continue;
      }
      const select = { preserveExisting: true };
      if (["发明专利", "实用新型专利", "外观设计专利", "软件著作权（软著）"].includes(type)) {
        await fillRow(report, "patents.type", row("成果类型"), "select", type, select);
      } else if (type) log(report, { field: "patents.type", status: "needs_review", reason: "option_not_found" });
      await fillRow(report, "patents.name", nameRow, "text", item.name);
      if (nameRow()?.querySelector("input")?.value.trim() !== item.name) continue;
      await fillRow(report, "patents.registrationNumber", row("登记号"), "text", item.registrationNumber);
      await fillRow(report, "patents.registrationDate", row("登记日期"), "date", item.registrationDate);
      const rank = mapping().PATENT_RANK_MAP[item.inventorOrder];
      if (typeof rank === "string") {
        await fillRow(report, "patents.inventorOrder", row("发明人排名"), "select", rank, select);
      } else if (item.inventorOrder) log(report, { field: "patents.inventorOrder", status: "needs_review", reason: "option_not_found" });
      await fillRow(report, "patents.summary", row("核心简介"), "text", item.summary);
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
      const status = await fillRow(report, "languages.type", () => nthRow(sectionRoot("skill"), "技能类型", i), "select", "外语语种");
      if (status !== "filled") continue;
      const row = () => recordRow(sectionRoot("skill"), "技能类型", i, "外语语种");
      await antd().waitFor(row, 800);
      await fillRow(report, "languages.name", row, "select", lang.value);
    }
  }

  function pageState() {
    return {
      url: location.href,
      title: document.title,
      resumePage: isResumePage(),
      loginWall: !!document.querySelector("iframe[src*='passport']"),
      sections: ["info", "edu", "experience", "program", "honor", "thesis", "patent", "skill"].filter((id) => !!sectionRoot(id))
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
    let reason;
    try {
      await fillBasic(report, data, options || {});
      await fillEducation(report, data.education);
      await fillWork(report, data.work);
      await fillInternships(report, data.internships);
      await fillProjects(report, data.projects);
      await fillCampusActivities(report, data.campusActivities);
      await fillAwards(report, data.awards);
      await fillPapers(report, data.papers);
      await fillPatents(report, data.patents);
      await fillLanguages(report, data.languages);
    } catch (error) {
      if (error !== stopFill) throw error;
      reason = report.at(-1)?.reason;
    }
    log(report, { field: "files", status: "skipped", reason: "prompt_only" });
    log(report, { field: "save", status: "skipped", reason: "user_click_only" });
    const summary = {
      filled: report.filter((item) => item.status === "filled").length,
      skipped: report.filter((item) => item.status === "skipped").length,
      needsReview: report.filter((item) => item.status === "needs_review").length,
      failed: report.filter((item) => item.status === "failed" || item.status === "blocked").length
    };
    return {
      ok: summary.filled > 0 && summary.failed === 0 && summary.needsReview === 0,
      page: pageState(),
      ...(reason ? { reason } : {}),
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
