/** 文件作用：注册字节跳动站点的审计占位配置；输入为当前 URL，输出为人工复核状态，不执行未验证写入。 */
(function (root) { root.JobfillAuditedAdapters.register({ id: "bytedance", name: "字节跳动", hosts: ["jobs.bytedance.com"], routes: [], evidenceLevel: "pending_live_verification", rootSelector: null, fields: [], groups: [], manual: [{ field: "all", reason: "no_verified_dom_evidence" }] }); })(globalThis);
