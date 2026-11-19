/**
 * 文件作用：注册小红书的已审计招聘页面字段配置。
 * 输入输出：接收当前扩展全局注册器，输出站点适配器配置和人工复核字段。
 * 副作用：注册配置，不直接操作页面。
 */
(function (root) {
  root.JobfillAuditedAdapters.register({
    id: "xiaohongshu",
    name: "小红书",
    hosts: ["job.xiaohongshu.com"],
    routes: ["/campus/record", "/social/record"],
    evidenceLevel: "authenticated_dom_observed",
    // Live DOM inspection was unavailable, so writes remain disabled.
    rootSelector: null,
    fields: [],
    groups: [],
    manual: [
      { field: "resume", reason: "dom_evidence_unavailable" },
      { field: "records", reason: "do_not_add_or_remove_records" },
      { field: "files", reason: "user_upload_only" }
    ]
  });
})(globalThis);
