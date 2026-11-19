/**
 * 文件作用：已审计站点的唯一根节点和字段适配器。
 * 输入输出：接收站点配置与本地资料，输出页面检测状态和字段级执行报告。
 * 副作用：在已确认的站点根节点内写入控件并回读；不会上传文件或提交申请。
 */
(function (root) {
  const adapters = [];
  const visible = (el) => {
    if (!el) return false;
    const style = window.getComputedStyle(el);
    const rect = el.getBoundingClientRect();
    return style.display !== "none" && style.visibility !== "hidden" && rect.width > 0 && rect.height > 0;
  };
  const valueAt = (object, path) => String(path || "").split(".").reduce((value, key) => {
    const indexed = key.match(/^([^\[\]]+)\[(\d+)\]$/);
    return indexed ? value?.[indexed[1]]?.[Number(indexed[2])] : value?.[key];
  }, object);
  const unwrap = (value) => {
    if (value && typeof value === "object" && "value" in value) {
      return value.verification === "confirmed" ? String(value.value || "") : "";
    }
    return value == null ? "" : String(value);
  };
  const nativeValue = (el, value) => {
    const proto = el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
    setter ? setter.call(el, value) : (el.value = value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
    el.dispatchEvent(new Event("blur", { bubbles: true }));
  };
  const control = (rootEl, selector) => {
    const matches = [...rootEl.querySelectorAll(selector)].filter(visible);
    return matches.length === 1 ? matches[0] : null;
  };
  function register(config) { adapters.push(config); return config; }
  function resolve(locationLike) {
    return adapters.find((item) => item.rootSelector && item.hosts.some((host) => locationLike.hostname === host) &&
      (!item.routes?.length || item.routes.some((route) => locationLike.pathname.startsWith(route)))) || null;
  }
  function detect(config) {
    const roots = config.rootSelector ? [...document.querySelectorAll(config.rootSelector)].filter(visible) : [];
    const rootEl = roots.length === 1 ? roots[0] : null;
    return { adapter: config.id, name: config.name, supported: Boolean(rootEl), fillable: Boolean(rootEl),
      evidenceLevel: config.evidenceLevel, rootCount: roots.length, controls: rootEl ? rootEl.querySelectorAll("input,textarea,select,[contenteditable=true]").length : 0,
      pageType: "authenticated_application_form", url: location.href, title: document.title,
      reason: rootEl ? "audited_root" : "audited_root_not_unique" };
  }
  /**
   * 输入：已审计站点配置、标准 Profile 和填写选项。
   * 输出：页面状态、字段级报告和汇总结果。
   * 副作用：只在唯一审计根节点内执行允许的字段写入并回读。
   */
  async function fill(config, profile, options) {
    const state = detect(config);
    if (!state.fillable) return { ok: false, reason: state.reason, page: state, report: [] };
    const rootEl = [...document.querySelectorAll(config.rootSelector)].find(visible);
    const report = [];
    for (const field of config.fields || []) {
      const el = field.kind === "manual" ? null : control(rootEl, field.selector);
      const value = unwrap(valueAt(profile, field.path));
      if (!el) { report.push({ field: field.path, status: "needs_review", reason: "control_not_unique" }); continue; }
      if (!value) { report.push({ field: field.path, status: "skipped", reason: "empty" }); continue; }
      const executor = root.JobfillFormExecutor;
      if (executor && ["text", "textarea", "native-select"].includes(field.kind)) {
        const result = await executor.execute({ element: el, kind: field.kind === "native-select" ? "select" : field.kind }, value);
        report.push({ field: field.path, status: result.status, reason: result.reason });
        continue;
      }
      if (field.kind === "native-select") {
        const option = [...el.options].find((item) => item.value === value || item.text.trim() === value);
        if (!option) { report.push({ field: field.path, status: "needs_review", reason: "option_not_found" }); continue; }
        el.value = option.value;
        el.dispatchEvent(new Event("change", { bubbles: true }));
      } else if (field.kind === "text" || field.kind === "textarea") {
        nativeValue(el, "");
        nativeValue(el, value);
      } else { report.push({ field: field.path, status: "needs_review", reason: "manual_control" }); continue; }
      const actual = "value" in el ? String(el.value) : String(el.textContent || "");
      report.push({ field: field.path, status: actual === value ? "filled" : "needs_review", reason: actual === value ? undefined : "readback_mismatch" });
    }
    for (const item of config.manual || []) report.push({ field: item.field, status: "skipped", reason: item.reason });
    const summary = { filled: report.filter((x) => x.status === "filled").length, skipped: report.filter((x) => x.status === "skipped").length,
      needsReview: report.filter((x) => x.status === "needs_review").length, failed: report.filter((x) => x.status === "failed").length };
    return {
      ok: summary.filled > 0 && summary.failed === 0 && summary.needsReview === 0,
      page: detect(config),
      summary,
      report
    };
  }
  root.JobfillAuditedAdapters = { register, resolve, detect, fill, list: () => adapters.map(({ id, name }) => ({ id, name })) };
})(globalThis);
