/**
 * 文件作用：注册百度的已审计招聘页面字段配置。
 * 输入输出：接收当前扩展全局注册器，输出站点适配器配置和允许填写的字段。
 * 副作用：注册配置，不直接操作页面。
 */
(function (root) {
  root.JobfillAuditedAdapters.register({
    id: "baidu",
    name: "百度",
    hosts: ["talent.baidu.com"],
    routes: ["/jobs/resume/edit"],
    evidenceLevel: "authenticated_dom_observed_20260913",
    rootSelector: "#app",
    fields: [
      { path: "basic.fullName", selector: '#resume-base-info input[name="name"]', kind: "text" },
      { path: "basic.phone", selector: '#resume-base-info input[name="mobile"]', kind: "text" },
      { path: "basic.email", selector: '#resume-base-info input[name="email"]', kind: "text" },
      { path: "work[0].organization", selector: '#resume-work-info input[name="companyName0"]', kind: "text" },
      { path: "work[0].department", selector: '#resume-work-info input[name="department0"]', kind: "text" },
      { path: "work[0].role", selector: '#resume-work-info input[name="positionName0"]', kind: "text" },
      { path: "work[0].description", selector: '#resume-work-info textarea[name="workDesc0"]', kind: "textarea" },
      { path: "projects[0].name", selector: '#resume-project-info input[name="subjectName0"]', kind: "text" },
      { path: "projects[0].role", selector: '#resume-project-info input[name="position0"]', kind: "text" },
      { path: "projects[0].description", selector: '#resume-project-info textarea[name="subjectDesc0"]', kind: "textarea" },
      { path: "projects[0].responsibility", selector: '#resume-project-info textarea[name="positionDesc0"]', kind: "textarea" },
      { path: "portfolio[0].url", selector: '#resume-portfolio-info input[name="portfolioAddress"]', kind: "text" },
      { path: "portfolio[0].description", selector: '#resume-portfolio-info input[name="portfolioDesc"]', kind: "text" }
    ],
    manual: [
      { field: "basic.gender", reason: "radio_control" },
      { field: "basic.idNumber", reason: "sensitive_user_controlled" },
      { field: "basic.photo", reason: "user_upload_only" },
      { field: "education[].school", reason: "ant_select" },
      { field: "education[].period", reason: "date_control" },
      { field: "education[].degree", reason: "ant_select" },
      { field: "work[].period", reason: "date_control" },
      { field: "work[1+]", reason: "no_verified_record_selector" },
      { field: "projects[].period", reason: "date_control" },
      { field: "projects[1+]", reason: "no_verified_record_selector" },
      { field: "portfolio[0].file", reason: "user_upload_only" },
      { field: "portfolio[1+]", reason: "no_verified_record_selector" },
      { field: "consent", reason: "agreement_user_controlled" },
      { field: "save", reason: "user_controlled" },
      { field: "submit", reason: "never_automate_submission" }
    ]
  });
})(globalThis);
