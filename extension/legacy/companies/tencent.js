/**
 * 文件作用：注册腾讯的已审计招聘页面字段配置。
 * 输入输出：接收当前扩展全局注册器，输出站点适配器配置和人工复核字段。
 * 副作用：注册配置，不直接操作页面。
 */
(function (root) {
  root.JobfillAuditedAdapters.register({
    id: "tencent",
    name: "腾讯",
    hosts: ["join.qq.com"],
    routes: ["/resumeedit.html"],
    evidenceLevel: "authenticated_dom_observed_20260913",
    rootSelector: "#app",
    fields: [
      { path: "basic.fullName", selector: "#page-resume-sections2 input[placeholder='请输入姓名']", kind: "text" },
      { path: "basic.email", selector: "#page-resume-sections2 input[placeholder='请输入邮箱地址']", kind: "text" },
      { path: "basic.phone", selector: "#page-resume-sections2 input[placeholder='请填写您的手机号码']", kind: "text" },
      { path: "selfEvaluation", selector: "#page-resume-sections13 textarea", kind: "textarea" },
      { path: "education[0].school", selector: "#page-resume-sections4 .info_list input[placeholder='请输入学校名称']", kind: "text" },
      { path: "education[0].college", selector: "#page-resume-sections4 .info_list input[placeholder='请输入院系']", kind: "text" },
      { path: "education[0].major", selector: "#page-resume-sections4 .info_list input[placeholder='请输入专业']", kind: "text" },
      { path: "education[0].gpa", selector: "#page-resume-sections4 .info_list input[placeholder='请输入你的绩点']", kind: "text" },
      { path: "internships[0].organization", selector: "#page-resume-sections5 .info_list input[placeholder='请输入实习公司']", kind: "text" },
      { path: "internships[0].role", selector: "#page-resume-sections5 .info_list input[placeholder='请输入职位']", kind: "text" },
      { path: "internships[0].description", selector: "#page-resume-sections5 .info_list textarea[placeholder='请输入描述内容']", kind: "textarea" },
      { path: "projects[0].name", selector: "#page-resume-sections6 .info_list input[placeholder^='请输入项目名称']", kind: "text" },
      { path: "projects[0].role", selector: "#page-resume-sections6 .info_list input[placeholder='请输入在项目中担任的角色']", kind: "text" },
      { path: "projects[0].description", selector: "#page-resume-sections6 .info_list textarea[placeholder='请输入描述内容']", kind: "textarea" },
      { path: "awards[0].name", selector: "#page-resume-sections8 .info_list input[placeholder='请输入奖项名称']", kind: "text" },
      { path: "awards[0].description", selector: "#page-resume-sections8 .info_list textarea[placeholder='请输入奖项说明']", kind: "textarea" }
    ],
    manual: [
      { field: "basic.gender", reason: "custom_radio" },
      { field: "basic.idNumber", reason: "sensitive_user_controlled" },
      { field: "basic.countryRegion", reason: "cascader_control" },
      { field: "basic.currentLocation", reason: "custom_location_picker" },
      { field: "basic.careerGroup", reason: "custom_select" },
      { field: "education[].period", reason: "date_control" },
      { field: "education[1+]", reason: "repeated_controls_require_review" },
      { field: "internships[].period", reason: "date_control" },
      { field: "internships[1+]", reason: "repeated_controls_require_review" },
      { field: "projects[].period", reason: "date_control" },
      { field: "projects[1+]", reason: "repeated_controls_require_review" },
      { field: "awards[].type", reason: "custom_select" },
      { field: "awards[].date", reason: "date_control" },
      { field: "awards[1+]", reason: "repeated_controls_require_review" },
      { field: "files", reason: "user_upload_only" },
      { field: "consent", reason: "agreement_user_controlled" },
      { field: "save", reason: "user_controlled" },
      { field: "submit", reason: "never_automate_submission" }
    ]
  });
})(globalThis);
