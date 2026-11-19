/**
 * 文件作用：注册蚂蚁集团的已审计招聘页面字段配置。
 * 输入输出：接收当前扩展全局注册器，输出站点适配器配置；未验证控件保持人工复核。
 * 副作用：注册配置，不直接操作页面。
 */
(function (root) {
  root.JobfillAuditedAdapters.register({
    id: "antgroup",
    name: "蚂蚁集团",
    hosts: ["talent.antgroup.com"],
    routes: [],
    evidenceLevel: "authenticated_dom_observed",
    // The requested live DOM session was unavailable, so writes stay disabled.
    rootSelector: null,
    fields: [],
    groups: [],
    manual: [
      { field: "all", reason: "no_live_dom_evidence" },
      { field: "records", reason: "do_not_add_or_remove_records" },
      { field: "files", reason: "user_upload_only" },
      { field: "submit", reason: "never_automate_submission" }
    ]
  });
})(globalThis);
