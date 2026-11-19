/** 文件作用：注册拼多多站点的审计占位配置；输入为当前 URL，输出为人工复核状态，不执行未验证写入。 */
(function (root) { root.JobfillAuditedAdapters.register({ id: "pdd", name: "拼多多", hosts: ["careers.pddglobalhr.com"], routes: [], evidenceLevel: "pending_live_verification", rootSelector: null, fields: [], groups: [], manual: [{ field: "all", reason: "no_verified_dom_evidence" }] }); })(globalThis);
