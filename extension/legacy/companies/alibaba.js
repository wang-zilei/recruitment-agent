/** 文件作用：注册阿里巴巴站点的审计占位配置；输入为当前 URL，输出为人工复核状态，不执行未验证写入。 */
(function (root) { root.JobfillAuditedAdapters.register({ id: "alibaba", name: "阿里巴巴", hosts: ["campus-talent.alibaba.com"], routes: [], evidenceLevel: "pending_live_verification", rootSelector: null, fields: [], groups: [], manual: [{ field: "all", reason: "no_verified_dom_evidence" }] }); })(globalThis);
