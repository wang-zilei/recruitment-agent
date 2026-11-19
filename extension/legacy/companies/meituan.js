/** 文件作用：注册美团站点的审计占位配置；输入为当前 URL，输出为人工复核状态，不执行未验证写入。 */
(function (root) { root.JobfillAuditedAdapters.register({ id: "meituan", name: "美团", hosts: ["zhaopin.meituan.com"], routes: [], evidenceLevel: "pending_live_verification", rootSelector: null, fields: [], groups: [], manual: [{ field: "all", reason: "no_verified_dom_evidence" }] }); })(globalThis);
