// 简历工作台原型：字段定义、简历数据与交互逻辑。
// 抽屉、折叠、Toast 与滚动入场按 Motion Prompt #050 / #050 / #056 / #074 的节奏改写：
// Motion Prompt · MIT License (c) 2026 Shohei Ohtaki · https://showheyohtaki.github.io/motion-prompt/

const icon = (name, size = 18) =>
  `<svg width="${size}" height="${size}" aria-hidden="true"><use href="#${name}"></use></svg>`;

const escapeHTML = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
}[char]));

const PROFILE_DATA = window.RESUME_PROFILE_DATA || {};

const field = (key, label, type = "text", extra = {}) => ({ key, label, type, ...extra });

const OPTIONS = {
  gender: ["男", "女", "其他", "不愿透露"],
  maritalStatus: ["未婚", "已婚", "离异", "丧偶", "其他", "不愿透露"],
  healthStatus: ["无病史", "有病史", "其他"],
  ethnicity: ["汉族", "蒙古族", "回族", "藏族", "维吾尔族", "苗族", "彝族", "壮族", "满族", "其他"],
  nationality: PROFILE_DATA.nationalityOptions || ["中国", "其他"],
  idType: ["居民身份证", "护照", "港澳居民来往内地通行证", "台湾居民来往大陆通行证", "香港居民身份证", "澳门居民身份证", "港澳居民居住证", "台湾居民居住证", "外国人永久居留身份证", "军官证", "士兵证", "其他"],
  politicalStatus: ["中共党员", "中共预备党员", "共青团员", "民主党派", "群众", "不愿透露"],
  emergencyRelationship: ["父亲", "母亲", "配偶", "子女", "兄弟姐妹", "祖父母", "外祖父母", "朋友", "同事", "其他"],
  educationLevel: ["小学", "初中", "高中", "中专", "专科", "本科", "硕士", "博士", "其他"],
  academicDegree: ["学士学位", "硕士学位", "博士学位", "无学位", "其他"],
  studyMode: ["全日制统招", "全日制非统招", "非全日制", "海外留学生", "其他"],
  studyLength: ["1年", "1.5年", "2年", "2.5年", "3年", "3.5年", "4年", "5年", "6年", "7年", "8年", "其他"],
  schoolType: ["985", "211", "双一流", "普通本科", "海外院校", "其他"],
  ranking: ["前1%", "前3%", "前5%", "前10%", "前15%", "前20%", "前30%", "前50%", "其他"],
  majorCategory: PROFILE_DATA.majorCategoryOptions || ["哲学类", "计算机类", "其他"],
  labLevel: ["国家级", "省部级", "市级", "校级", "其他", "无"],
  isHighestDegree: ["是", "否"],
  isCoreJournal: ["是", "否"],
  authorOrder: ["第一作者", "共同第一作者", "通讯作者", "第二作者", "其他"],
  patentType: ["发明专利", "实用新型专利", "外观设计专利", "软件著作权（软著）"],
  inventorOrder: ["第一发明人", "共同第一发明人", "第二发明人", "第三发明人", "第四发明人", "第五发明人", "其他"],
  certificateType: ["职业资格", "执业资格", "专业技能", "语言能力", "计算机与信息技术", "行业认证", "其他"],
  languageName: ["英语", "日语", "韩语", "法语", "德语", "西班牙语", "俄语", "中文", "其他"],
  proficiency: ["母语", "精通", "熟练", "良好", "一般"],
  awardType: ["奖学金", "竞赛奖项", "荣誉称号", "科研奖励", "社会实践奖励", "其他"],
  awardLevel: ["国际级", "国家级", "省级", "市级", "校级", "其他"],
};

const LANGUAGE_CERTIFICATES = PROFILE_DATA.languageCertificates || { 其他: ["其他"] };

const REGION_TREE = PROFILE_DATA.regionTree || {};
const regionProvinces = () => Object.keys(REGION_TREE);
const regionCities = (province) => Object.keys(REGION_TREE[province] || {});
const regionSkipCity = (province) => {
  const cities = regionCities(province);
  return cities.length === 1 && (cities[0] === "市辖区" || cities[0] === "县");
};
const regionDistricts = (province, city) => {
  if (!province) return [];
  const targetCity = regionSkipCity(province) ? regionCities(province)[0] || "" : city;
  return REGION_TREE[province]?.[targetCity] || [];
};
const normalizeRegion = (value) => ({
  province: String(value?.province || ""),
  city: String(value?.city || ""),
  district: String(value?.district || ""),
});

const GROUPS = [
  { id: "basic", label: "基本信息", icon: "i-user-round", repeatable: false },
  { id: "education", label: "教育经历", icon: "i-graduation-cap", repeatable: true },
  { id: "work", label: "工作经历", icon: "i-briefcase-business", repeatable: true },
  { id: "internships", label: "实习经历", icon: "i-briefcase-business", repeatable: true },
  { id: "projects", label: "项目经历", icon: "i-folder-kanban", repeatable: true },
  { id: "campusActivities", label: "校内活动", icon: "i-users-round", repeatable: true },
  { id: "papers", label: "论文 / 期刊", icon: "i-book-open", repeatable: true },
  { id: "patents", label: "专利 / 发明成果", icon: "i-lightbulb", repeatable: true },
  { id: "certificates", label: "证书", icon: "i-badge-check", repeatable: true },
  { id: "languages", label: "语言能力", icon: "i-languages", repeatable: true },
  { id: "portfolio", label: "作品集", icon: "i-link", repeatable: true },
  { id: "awards", label: "荣誉奖励", icon: "i-award", repeatable: true },
  { id: "selfEvaluation", label: "自我评价", icon: "i-file-text", repeatable: false },
];

const FIELDS = {
  basic: [
    field("fullName", "姓名"),
    field("gender", "性别", "select", { options: OPTIONS.gender }),
    field("birthDate", "出生日期", "date"),
    field("maritalStatus", "婚姻状况", "select", { options: OPTIONS.maritalStatus }),
    field("height", "身高（cm）", "number"),
    field("weight", "体重（kg）", "number"),
    field("healthStatus", "健康状况", "select", { options: OPTIONS.healthStatus }),
    field("ethnicity", "民族", "select", { options: OPTIONS.ethnicity }),
    field("nationality", "国籍", "select", { options: OPTIONS.nationality }),
    field("phone", "手机号", "tel"),
    field("email", "邮箱", "email"),
    field("idType", "证件类型", "select", { options: OPTIONS.idType }),
    field("idNumber", "身份证号", "password"),
    field("politicalStatus", "政治面貌", "select", { options: OPTIONS.politicalStatus }),
    field("nativePlace", "籍贯", "region"),
    field("currentLocation", "现居地", "region"),
    field("currentAddress", "现居住详细地址", "text", { wide: true }),
    field("targetPosition", "意向岗位"),
    field("wechat", "微信号"),
    field("skills", "其他技能", "skills", { wide: true }),
    field("hobbies", "个人爱好", "textarea", { wide: true }),
    field("emergencyContact", "紧急联系人"),
    field("emergencyPhone", "紧急联系人电话"),
    field("emergencyRelationship", "与紧急联系人关系", "select", { options: OPTIONS.emergencyRelationship }),
    field("targetLocations", "意向地点"),
  ],
  education: [
    field("start", "入学时间", "date"),
    field("end", "毕业时间", "date", { allowPresent: true }),
    field("school", "学校", "text", { wide: true }),
    field("major", "专业"),
    field("studyLength", "学制", "select", { options: OPTIONS.studyLength }),
    field("schoolLocation", "学校所在地", "region"),
    field("academicDegree", "学位", "select", { options: OPTIONS.academicDegree }),
    field("level", "学历", "select", { options: OPTIONS.educationLevel }),
    field("studyMode", "学习形式", "select", { options: OPTIONS.studyMode }),
    field("schoolType", "学校类别", "select", { options: OPTIONS.schoolType }),
    field("college", "学院", "text", { wide: true }),
    field("courses", "专业课程", "textarea", { wide: true }),
    field("researchDirection", "研究方向", "text", { wide: true }),
    field("gpa", "绩点"),
    field("classRanking", "班级排名", "select", { options: OPTIONS.ranking }),
    field("majorRanking", "专业排名", "select", { options: OPTIONS.ranking }),
    field("majorCategory", "专业类别", "select", { options: OPTIONS.majorCategory }),
    field("tutorName", "导师姓名"),
    field("labLevel", "实验室等级", "select", { options: OPTIONS.labLevel }),
    field("laboratory", "实验室名称"),
    field("isHighestDegree", "是否最高学历", "select", { options: OPTIONS.isHighestDegree }),
    field("degree", "原学历/学位（待核对）", "text", { legacy: true }),
    field("ranking", "原排名（待核对）", "text", { legacy: true }),
  ],
  work: [
    field("start", "开始时间", "date"),
    field("end", "结束时间", "date", { allowPresent: true }),
    field("organization", "公司名称", "text", { wide: true }),
    field("department", "部门"),
    field("industry", "行业"),
    field("location", "工作地点"),
    field("role", "职位"),
    field("description", "工作内容", "textarea", { wide: true }),
  ],
  internships: [
    field("start", "开始时间", "date"),
    field("end", "结束时间", "date", { allowPresent: true }),
    field("organization", "实习公司", "text", { wide: true }),
    field("department", "部门"),
    field("industry", "行业"),
    field("location", "工作地点"),
    field("role", "实习职位"),
    field("description", "实习内容", "textarea", { wide: true }),
  ],
  projects: [
    field("start", "开始时间", "date"),
    field("end", "结束时间", "date", { allowPresent: true }),
    field("role", "项目角色"),
    field("name", "项目名称"),
    field("description", "项目描述", "textarea", { wide: true }),
    field("responsibilities", "本人职责", "textarea", { wide: true }),
    field("url", "项目链接", "url", { wide: true }),
  ],
  campusActivities: [
    field("start", "开始时间", "date"),
    field("end", "结束时间", "date", { allowPresent: true }),
    field("name", "活动名称", "text", { wide: true }),
    field("organization", "组织 / 社团"),
    field("role", "担任角色"),
    field("description", "活动描述", "textarea", { wide: true }),
  ],
  papers: [
    field("publishedAt", "发表时间", "date"),
    field("venue", "发表刊物"),
    field("submissionChannel", "投递渠道"),
    field("influenceFactor", "影响因子"),
    field("isCoreJournal", "是否核心期刊", "select", { options: OPTIONS.isCoreJournal }),
    field("title", "论文标题"),
    field("details", "论文详情", "textarea", { wide: true }),
    field("authorOrder", "作者排序", "select", { options: OPTIONS.authorOrder, wide: true }),
  ],
  patents: [
    field("type", "成果类型", "select", { options: OPTIONS.patentType }),
    field("name", "成果名称"),
    field("registrationNumber", "登记号", "text", { wide: true }),
    field("registrationDate", "登记日期", "date"),
    field("inventorOrder", "发明人排名", "select", { options: OPTIONS.inventorOrder }),
    field("summary", "核心简介", "textarea", { wide: true }),
  ],
  certificates: [
    field("type", "证书类型", "select", { options: OPTIONS.certificateType }),
    field("name", "证书名称"),
    field("number", "证书编号"),
    field("issuer", "发证机构"),
    field("issuedAt", "获得日期", "date"),
    field("validUntil", "有效期至", "date"),
    field("description", "证书说明", "textarea", { wide: true }),
  ],
  languages: [
    field("name", "语言", "select", { options: OPTIONS.languageName }),
    field("certificate", "语言证书", "languageCertificate"),
    field("certificateDate", "证书获得时间", "date", { wide: true }),
    field("score", "语言成绩"),
    field("proficiency", "综合熟练程度", "select", { options: OPTIONS.proficiency }),
    field("listeningSpeaking", "听说能力"),
    field("readingWriting", "读写能力"),
  ],
  portfolio: [
    field("name", "作品名称"),
    field("url", "作品链接", "url"),
    field("fileName", "文件名称", "text", { wide: true }),
    field("fileType", "文件类型"),
    field("fileSize", "文件大小", "number"),
  ],
  awards: [
    field("type", "奖项类型", "select", { options: OPTIONS.awardType }),
    field("level", "奖项级别", "select", { options: OPTIONS.awardLevel }),
    field("name", "奖项名称"),
    field("date", "获奖日期", "date"),
    field("description", "获奖情况", "textarea", { wide: true }),
  ],
  selfEvaluation: [
    field("selfEvaluation", "自我评价", "textarea", { wide: true, rows: 7 }),
  ],
};

const STATUS_LABELS = { confirmed: "已确认", draft: "草稿", review: "待核对" };

const shortDate = (value) => {
  const match = String(value || "").match(/^(\d{4})(?:-(\d{2}))?(?:-(\d{2}))?/);
  if (!match) return String(value || "");
  return [match[1], match[2], match[3]].filter(Boolean).join(".");
};

const emptyRecord = (group) => {
  const record = { id: `record-${group}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}` };
  FIELDS[group].forEach((item) => {
    record[item.key] = item.type === "region" ? { province: "", city: "", district: "" } : item.type === "number" ? "" : "";
  });
  return record;
};

const emptyProfile = () => {
  const basic = {};
  FIELDS.basic.forEach((item) => { basic[item.key] = item.type === "region" ? { province: "", city: "", district: "" } : ""; });
  const profile = { basic, selfEvaluation: "" };
  GROUPS.filter((group) => group.repeatable).forEach((group) => { profile[group.id] = []; });
  return profile;
};

function sampleProfile() {
  const profile = emptyProfile();
  profile.basic = {
    fullName: "林知夏", gender: "女", birthDate: "1998-05-12", maritalStatus: "未婚", height: "168", weight: "55", healthStatus: "无病史",
    ethnicity: "汉族", nationality: "中国", phone: "13800000000", email: "linzhixia@example.invalid", idType: "居民身份证", idNumber: "310101199805120000",
    politicalStatus: "共青团员", nativePlace: { province: "江苏省", city: "南京市", district: "鼓楼区" },
    currentLocation: { province: "上海市", city: "市辖区", district: "浦东新区" }, currentAddress: "上海市浦东新区示例路 1 号",
    targetPosition: "AI 产品经理", targetLocations: "上海、杭州", wechat: "linzhixia_demo", skills: "需求分析、用户研究、数据分析、SQL、Figma、Dify",
    hobbies: "跑步、摄影", emergencyContact: "林示例", emergencyPhone: "13900000000", emergencyRelationship: "父亲",
  };
  profile.education = [
    {
      id: "education-fudan", start: "2022-09-01", end: "2025-06-30", school: "复旦大学", college: "计算机科学技术学院", major: "计算机应用技术",
      level: "硕士", academicDegree: "硕士学位", schoolLocation: { province: "上海市", city: "市辖区", district: "杨浦区" }, majorCategory: "计算机类",
      tutorName: "陈教授", labLevel: "省部级", laboratory: "自然语言处理实验室", studyMode: "全日制统招", isHighestDegree: "是", gpa: "3.7/4.0",
      classRanking: "前15%", majorRanking: "前20%", studyLength: "3年", schoolType: "985", courses: "自然语言处理、机器学习、软件工程", researchDirection: "招聘文本理解与信息抽取", degree: "", ranking: "",
    },
    {
      id: "education-nju", start: "2018-09-01", end: "2022-06-30", school: "南京大学", college: "计算机科学与技术系", major: "计算机科学与技术",
      level: "本科", academicDegree: "学士学位", schoolLocation: { province: "江苏省", city: "南京市", district: "鼓楼区" }, majorCategory: "计算机类",
      tutorName: "周教授", labLevel: "校级", laboratory: "数据智能实验室", studyMode: "全日制统招", isHighestDegree: "否", gpa: "3.8/4.0",
      classRanking: "前10%", majorRanking: "前15%", studyLength: "4年", schoolType: "985", courses: "数据结构、数据库系统、机器学习", researchDirection: "信息检索与用户行为分析", degree: "", ranking: "",
    },
  ];
  profile.work = [];
  profile.internships = [
    { id: "intern-1", start: "2024-03-01", end: "2024-09-30", organization: "上海示例智能科技有限公司", department: "智能体产品部", industry: "人工智能", location: "上海", role: "AI 产品实习生", description: "1. 设计模型评测流程\n2. 输出产品需求文档" },
    { id: "intern-2", start: "2023-07-01", end: "2023-12-31", organization: "杭州示例云服务有限公司", department: "AI 平台部", industry: "云计算", location: "杭州", role: "产品实习生", description: "1. 梳理招聘表单字段\n2. 编写字段级验收清单" },
  ];
  profile.projects = [
    { id: "project-1", start: "2024-03-01", end: "2024-12-31", role: "产品负责人", name: "智能简历填写助手", description: "面向招聘申请表单的自动填写与字段回读工具。\n完成 Web、服务端和浏览器插件三端 Demo。", responsibilities: "1. 设计 PageSnapshot 到 FillPlan 流程\n2. 建立字段覆盖率口径", url: "https://example.invalid/projects/recruitment-agent" },
    { id: "project-2", start: "2023-02-01", end: "2023-09-30", role: "产品经理", name: "岗位来源台账", description: "聚合招聘官网与 ATS 岗位信息的来源管理原型。\n完成 10 家企业来源验证。", responsibilities: "1. 设计来源台账\n2. 定义岗位去重规则", url: "https://example.invalid/projects/job-discovery" },
  ];
  profile.campusActivities = [
    { id: "campus-1", start: "2019-09-01", end: "2020-08-31", name: "人工智能产品实践社", organization: "复旦大学计算机科学技术学院", role: "项目负责人", description: "组织 AI 产品案例分析和原型工作坊。\n完成 5 场工作坊。" },
  ];
  profile.papers = [
    { id: "paper-1", publishedAt: "2024-06-15", venue: "示例计算语言学会议", submissionChannel: "会议投稿", influenceFactor: "3.2", isCoreJournal: "是", title: "面向招聘表单的字段语义匹配方法", details: "围绕多来源表单字段建立语义映射与回读验证方法。", authorOrder: "第一作者" },
  ];
  profile.patents = [
    { id: "patent-1", type: "软件著作权（软著）", name: "招聘表单字段识别与回读系统", registrationNumber: "2024SR0000001", registrationDate: "2024-08-20", inventorOrder: "第一发明人", summary: "覆盖字段识别、填写计划生成与逐字段回读。", },
  ];
  profile.certificates = [
    { id: "cert-1", type: "语言能力", name: "大学英语六级（CET-6）", number: "DEMO-CET6-001", issuer: "教育部教育考试院", issuedAt: "2021-12-18", validUntil: "", description: "成绩 586 分。" },
    { id: "cert-2", type: "计算机与信息技术", name: "全国计算机等级考试二级", number: "DEMO-NCRE-002", issuer: "教育部教育考试院", issuedAt: "2020-03-28", validUntil: "", description: "Python 语言程序设计。" },
  ];
  profile.languages = [
    { id: "lang-1", name: "英语", certificate: "CET-6", certificateDate: "2021-12-18", score: "586", proficiency: "熟练", listeningSpeaking: "熟练", readingWriting: "熟练" },
    { id: "lang-2", name: "日语", certificate: "JLPT N2", certificateDate: "2022-07-03", score: "142", proficiency: "良好", listeningSpeaking: "良好", readingWriting: "良好" },
  ];
  profile.portfolio = [
    { id: "portfolio-1", name: "AI 产品项目作品集", url: "https://example.invalid/portfolio", fileName: "作品集_脱敏示例.pdf", fileType: "PDF", fileSize: 2400000 },
  ];
  profile.awards = [
    { id: "award-1", type: "奖学金", level: "国家级", name: "国家奖学金", date: "2023-10-20", description: "研究生阶段综合表现优秀。" },
    { id: "award-2", type: "竞赛奖项", level: "省级", name: "全国大学生数学建模竞赛二等奖", date: "2021-11-15", description: "负责问题拆解、数据分析和论文撰写。" },
  ];
  profile.selfEvaluation = "关注 AI 产品在真实工作场景中的可用性与准确性，具备需求分析、用户研究、数据分析和跨团队推进经验。习惯把复杂问题拆成可验证的方案，并持续跟进结果。";
  return profile;
}

function createSeedResumes() {
  const campus = sampleProfile();
  const social = sampleProfile();
  social.work = [
    { id: "work-1", start: "2024-01-01", end: "至今", organization: "上海示例智能科技有限公司", department: "智能体产品部", industry: "人工智能", location: "上海", role: "AI 产品经理", description: "1. 负责招聘智能体产品规划\n2. 建立字段级回读验收流程\n完成核心填写链路验证，并建立字段级验收指标。" },
    { id: "work-2", start: "2022-07-01", end: "2023-12-31", organization: "杭州示例企业服务有限公司", department: "招聘产品部", industry: "企业服务", location: "杭州", role: "产品经理", description: "1. 设计候选人资料结构化流程\n2. 推动表单体验优化\n上线候选人资料结构化功能。" },
  ];
  social.internships = [];
  social.projects = social.projects.slice(0, 1);
  social.campusActivities = [];
  social.papers = [];
  social.patents = [];
  social.awards = social.awards.slice(0, 1);
  social.selfEvaluation = "聚焦 AI 招聘产品的规划与落地，熟悉复杂表单中的字段建模、答案映射和结果回读。能够把模糊场景拆成可验证的产品方案。";

  const focused = emptyProfile();
  focused.basic = { ...campus.basic, targetPosition: "大模型产品经理", targetLocations: "北京、上海", skills: "大模型应用、Agent、竞品分析、数据分析、Figma" };
  focused.education = [campus.education[0]];
  focused.work = [social.work[0]];
  focused.projects = [campus.projects[0]];
  focused.certificates = [campus.certificates[0]];
  focused.languages = [campus.languages[0]];
  focused.awards = [campus.awards[0]];
  focused.selfEvaluation = "关注大模型产品从能力评估到业务落地的完整过程，具备场景拆解、评测设计和跨团队协作经验。";

  return [
    { id: "resume-campus", name: "AI 产品经理 · 校招版", status: "confirmed", updatedAt: "今天 14:20", source: "上传解析 · 脱敏示例", profile: campus, dirty: false },
    { id: "resume-social", name: "AI 产品经理 · 社招版", status: "draft", updatedAt: "昨天 19:45", source: "复制简历 · 脱敏示例", profile: social, dirty: false },
    { id: "resume-llm", name: "大模型产品经理 · 定向版", status: "review", updatedAt: "12-13 10:30", source: "上传解析 · 待核对", profile: focused, dirty: false },
  ];
}

const state = {
  resumes: createSeedResumes(),
  activeResumeId: "resume-campus",
  activeGroup: "basic",
  resumeMenuOpen: false,
  expanded: new Set(["education-fudan"]),
  modal: null,
  upload: { step: "select", file: null, error: "", stepIndex: 0, name: "", parsedProfile: null, seq: 0 },
  toastTimer: null,
};

let activeSelect = null;
let activeSelectFrame = 0;
let uiSelectSeq = 0;
let moduleObserver = null;
let revealObserver = null;
let activeNavLockUntil = 0;

const $ = (selector, root = document) => (root ? root.querySelector(selector) : null);
const $$ = (selector, root = document) => (root ? [...root.querySelectorAll(selector)] : []);

const activeResume = () => state.resumes.find((resume) => resume.id === state.activeResumeId) || state.resumes[0];
const defaultExpanded = (resume) => new Set(resume.profile.education?.[0]?.id ? [resume.profile.education[0].id] : []);

const getValue = (group, key, recordIndex = 0) => {
  const resume = activeResume();
  if (group === "basic") return resume.profile.basic[key] ?? "";
  if (group === "selfEvaluation") return resume.profile.selfEvaluation ?? "";
  return resume.profile[group]?.[recordIndex]?.[key] ?? "";
};

const setValue = (group, key, value, recordIndex = 0) => {
  const resume = activeResume();
  if (group === "basic") resume.profile.basic[key] = value;
  else if (group === "selfEvaluation") resume.profile.selfEvaluation = value;
  else if (resume.profile[group]?.[recordIndex]) resume.profile[group][recordIndex][key] = value;
  if (resume.status === "confirmed") resume.status = "draft";
  resume.dirty = true;
  resume.updatedAt = "刚刚";
};

const hasValue = (value) => {
  if (value && typeof value === "object") return Object.values(value).some((item) => String(item || "").trim());
  return Boolean(String(value ?? "").trim());
};

const visibleFields = (group, record) => FIELDS[group].filter((item) => !item.legacy || hasValue(record?.[item.key]));

function groupCompletion(groupId) {
  const profile = activeResume().profile;
  if (groupId === "basic") {
    const fields = FIELDS.basic;
    return { filled: fields.filter((item) => hasValue(profile.basic[item.key])).length, total: fields.length };
  }
  if (groupId === "selfEvaluation") return { filled: hasValue(profile.selfEvaluation) ? 1 : 0, total: 1 };
  const fields = FIELDS[groupId].filter((item) => !item.legacy);
  const records = profile[groupId] || [];
  if (!records.length) return { filled: 0, total: fields.length };
  const total = records.reduce((count, record) => count + visibleFields(groupId, record).length, 0);
  const filled = records.reduce((count, record) => count + visibleFields(groupId, record).filter((item) => hasValue(record[item.key])).length, 0);
  return { filled, total };
}

function resumeCompletion(resume) {
  const previous = [state.activeResumeId, state.activeGroup];
  state.activeResumeId = resume.id;
  const result = GROUPS.reduce((acc, group) => {
    const item = groupCompletion(group.id);
    acc.filled += item.filled;
    acc.total += item.total;
    return acc;
  }, { filled: 0, total: 0 });
  state.activeResumeId = previous[0];
  state.activeGroup = previous[1];
  return { ...result, percent: result.total ? Math.round((result.filled / result.total) * 100) : 0 };
}

function statusBadge(status) {
  return `<span class="status-badge ${status}">${STATUS_LABELS[status] || status}</span>`;
}

function recordCopy(group, record) {
  const range = record.start ? `${shortDate(record.start)} - ${record.end === "至今" ? "至今" : shortDate(record.end)}` : "";
  if (group === "education") return { title: record.school || "未填写学校", meta: [range, record.major, record.level].filter(Boolean).join(" · ") };
  if (group === "work" || group === "internships") return { title: record.organization || "未填写单位", meta: [record.role, range].filter(Boolean).join(" · ") };
  if (group === "projects") return { title: record.name || "未填写项目名称", meta: [record.role, range].filter(Boolean).join(" · ") };
  if (group === "campusActivities") return { title: record.name || "未填写活动名称", meta: [record.organization, record.role].filter(Boolean).join(" · ") };
  if (group === "papers") return { title: record.title || "未填写论文标题", meta: [record.venue, record.publishedAt].filter(Boolean).join(" · ") };
  if (group === "patents") return { title: record.name || "未填写成果名称", meta: [record.type, record.registrationDate].filter(Boolean).join(" · ") };
  if (group === "certificates") return { title: record.name || "未填写证书名称", meta: [record.issuer, record.issuedAt].filter(Boolean).join(" · ") };
  if (group === "languages") return { title: record.name || "未选择语言", meta: [record.certificate, record.score].filter(Boolean).join(" · ") };
  if (group === "portfolio") return { title: record.name || "未填写作品名称", meta: record.url || "" };
  if (group === "awards") return { title: record.name || "未填写奖项名称", meta: [record.type, record.level, record.date].filter(Boolean).join(" · ") };
  return { title: "未命名记录", meta: "" };
}

const SKILL_OPTIONS = PROFILE_DATA.skillOptions || [
  "需求分析", "用户研究", "竞品分析", "产品规划", "项目管理", "数据分析", "原型设计", "业务流程设计",
  "Axure", "Figma", "Sketch", "SQL", "Python", "Tableau", "Power BI", "Excel", "Notion", "AIGC", "Prompt Engineering", "Coze", "Dify",
];

function splitSkills(value) {
  return [...new Set(String(value || "").split(/\s*[、,，;；\n]\s*/).map((item) => item.trim()).filter(Boolean))];
}

function formatFileSize(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return "未知大小";
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function renderResumeSwitcher() {
  const resume = activeResume();
  const list = state.resumes.map((item) => `<button class="resume-pick ${item.id === resume.id ? "active" : ""}" type="button" data-action="pick-resume" data-resume-id="${item.id}" role="menuitem">
    <span class="resume-pick-icon">${icon("i-file-text", 16)}</span>
    <span class="resume-pick-copy"><strong>${escapeHTML(item.name)}</strong><small>${STATUS_LABELS[item.status]} · ${escapeHTML(item.updatedAt)}</small></span>
    ${item.id === resume.id ? `<span class="resume-pick-check">${icon("i-check", 14)}</span>` : ""}
  </button>`).join("");
  return `<div class="resume-switcher">
    <button class="resume-switch" type="button" data-action="toggle-resume-menu" aria-expanded="${state.resumeMenuOpen}" aria-controls="resume-menu">
      <span class="resume-switch-mark">${icon("i-file-text", 18)}</span>
      <span class="resume-switch-copy"><small>当前简历</small><strong>${escapeHTML(resume.name)}</strong></span>
      ${icon("i-chevron-down", 15)}
    </button>
    ${state.resumeMenuOpen ? `<div class="resume-popover" id="resume-menu" role="menu" aria-label="切换简历">
      <div class="resume-popover-label">我的简历 · ${state.resumes.length}</div>
      ${list}
      <button class="resume-popover-manage" type="button" data-action="open-manager">${icon("i-layers", 15)} 管理全部简历</button>
    </div>` : ""}
  </div>`;
}

function renderSidebar() {
  return `<aside class="field-rail" aria-label="简历模块导航">
    ${renderResumeSwitcher()}
    <nav class="field-nav" aria-label="简历字段模块">
      ${GROUPS.map((group) => `<button class="field-nav-item ${group.id === state.activeGroup ? "active" : ""}" type="button" data-group-id="${group.id}" aria-current="${group.id === state.activeGroup ? "page" : "false"}">
        <span class="field-nav-icon">${icon(group.icon, 18)}</span>
        <span class="field-nav-label">${group.label}</span>
      </button>`).join("")}
    </nav>
  </aside>`;
}

function renderWorkspaceHeader() {
  const resume = activeResume();
  const progress = resumeCompletion(resume);
  const records = GROUPS.filter((group) => group.repeatable).reduce((sum, group) => sum + (resume.profile[group.id]?.length || 0), 0);
  return `<header class="workspace-header" id="workspace-header">
    <div class="resume-heading">
      <span class="resume-doc-icon">${icon("i-file-text", 22)}</span>
      <div class="resume-heading-copy">
        <div class="resume-title-line">
          <h1>${escapeHTML(resume.name)}</h1>
          <span class="status-badge ${resume.status}">${STATUS_LABELS[resume.status]}</span>
          ${resume.id === state.activeResumeId ? `<span class="active-resume-tag">当前简历</span>` : ""}
        </div>
        <p>更新于 ${escapeHTML(resume.updatedAt)}</p>
      </div>
    </div>
    <div class="workspace-header-right">
      <div class="completion-meter" aria-label="资料完整度 ${progress.percent}%">
        <div class="completion-ring" id="completion-ring" style="--progress:${progress.percent}"><span id="completion-percent">${progress.percent}%</span></div>
        <div><small>资料完整度</small><strong id="completion-fraction">${progress.filled} / ${progress.total} 项</strong></div>
      </div>
      <button class="btn btn-secondary" type="button" data-action="open-manager">${icon("i-layers", 16)} 简历管理 <span class="btn-count">${state.resumes.length}</span></button>
      <button class="btn btn-primary" type="button" data-action="open-upload">${icon("i-upload", 16)} 上传简历</button>
    </div>
  </header>`;
}

function renderSaveBar() {
  const resume = activeResume();
  const isConfirmed = resume.status === "confirmed";
  const label = isConfirmed ? "当前简历已确认" : resume.status === "review" ? "解析完成，等待核对" : "当前为本地草稿";
  const detail = isConfirmed ? "内容已作为后续填写的资料基准" : "修改后保存草稿，确认后才会成为正式资料";
  return `<footer class="save-bar" id="save-bar">
    <div class="save-state ${resume.status}">
      <span class="save-state-icon">${icon(isConfirmed ? "i-check" : "i-info", 15)}</span>
      <div><strong>${label}</strong></div>
    </div>
    <div class="save-actions">
      <button class="btn btn-secondary" type="button" data-action="save-draft">保存草稿</button>
      <button class="btn btn-primary" type="button" data-action="confirm-resume">${icon("i-check", 16)} 确认简历</button>
    </div>
  </footer>`;
}

// 复用最早插件版的下拉交互：全局单开、固定定位菜单、点击外部或 Esc 关闭。
function renderUiSelect({
  id = "",
  kind = "field",
  group = "",
  key = "",
  recordIndex = 0,
  part = "",
  value = "",
  display = "",
  placeholder = "未填写",
  allowEmpty = true,
  disabled = false,
  compact = false,
  searchable = false,
  ariaLabel = "",
}) {
  const shown = display || value || placeholder;
  return `<div class="ui-select ${compact ? "compact" : ""} ${disabled ? "is-disabled" : ""}">
    <button type="button"${id ? ` id="${escapeHTML(id)}"` : ""} class="ui-select-trigger" data-ui-select data-select-kind="${escapeHTML(kind)}" data-select-group="${escapeHTML(group)}" data-select-key="${escapeHTML(key)}" data-select-record="${recordIndex}" data-select-part="${escapeHTML(part)}" data-select-value="${escapeHTML(value)}" data-select-placeholder="${escapeHTML(placeholder)}" data-select-empty="${allowEmpty}" data-select-searchable="${searchable}" aria-label="${escapeHTML(ariaLabel || placeholder)}" aria-haspopup="listbox" aria-expanded="false" ${disabled ? "disabled" : ""}>
      <span class="${shown ? "" : "placeholder"}">${escapeHTML(shown)}</span>
      ${icon("i-chevron-down", 14)}
    </button>
  </div>`;
}

function datePartOptions(trigger) {
  const part = trigger.dataset.selectPart;
  if (part === "year") {
    const currentYear = new Date().getFullYear();
    const years = Array.from({ length: currentYear + 6 - 1985 + 1 }, (_, index) => String(currentYear + 6 - index));
    const currentValue = trigger.dataset.selectValue || "";
    if (currentValue && !years.includes(String(currentValue))) years.unshift(String(currentValue));
    return years.map((value) => ({ value, label: value }));
  }
  if (part === "month") {
    return Array.from({ length: 12 }, (_, index) => {
      const value = String(index + 1).padStart(2, "0");
      return { value, label: `${index + 1}月` };
    });
  }
  const current = String(getValue(trigger.dataset.selectGroup, trigger.dataset.selectKey, Number(trigger.dataset.selectRecord || 0)) || "");
  const [year = "", month = ""] = current === "至今" ? [] : current.split("-");
  const yearNumber = Number(year);
  const monthNumber = Number(month);
  const days = yearNumber && monthNumber ? new Date(yearNumber, monthNumber, 0).getDate() : 31;
  return Array.from({ length: Number.isFinite(days) && days > 0 ? days : 31 }, (_, index) => {
    const value = String(index + 1).padStart(2, "0");
    return { value, label: `${index + 1}日` };
  });
}

function uiSelectOptions(trigger) {
  const kind = trigger.dataset.selectKind;
  const group = trigger.dataset.selectGroup;
  const key = trigger.dataset.selectKey;
  const recordIndex = Number(trigger.dataset.selectRecord || 0);
  if (kind === "date") return datePartOptions(trigger);
  if (kind === "region") {
    const part = trigger.dataset.selectPart;
    const region = normalizeRegion(getValue(group, key, recordIndex));
    const values = part === "province" ? regionProvinces() : part === "city" ? regionCities(region.province) : regionDistricts(region.province, region.city);
    return values.map((value) => ({ value, label: value }));
  }
  if (kind === "skills") {
    const selected = splitSkills(getValue("basic", "skills", recordIndex));
    return SKILL_OPTIONS.filter((skill) => !selected.includes(skill)).map((value) => ({ value, label: value }));
  }
  if (group === "languages" && key === "certificate") {
    const language = String(getValue("languages", "name", recordIndex) || "");
    const options = LANGUAGE_CERTIFICATES[language] || ["其他"];
    return options.map((value) => ({ value, label: value }));
  }
  const definition = FIELDS[group]?.find((item) => item.key === key);
  return (definition?.options || []).map((value) => ({ value, label: value }));
}

function closeUiSelect(restoreFocus = false) {
  if (!activeSelect) return;
  if (activeSelectFrame) cancelAnimationFrame(activeSelectFrame);
  activeSelectFrame = 0;
  const { trigger, menu } = activeSelect;
  trigger.setAttribute("aria-expanded", "false");
  trigger.removeAttribute("aria-controls");
  trigger.closest(".ui-select")?.classList.remove("open");
  menu.remove();
  document.removeEventListener("pointerdown", onUiSelectPointerDown, true);
  document.removeEventListener("scroll", onUiSelectReposition, true);
  document.removeEventListener("keydown", onUiSelectKeyDown, true);
  window.removeEventListener("resize", onUiSelectReposition);
  activeSelect = null;
  if (restoreFocus) trigger.focus({ preventScroll: true });
}

function positionUiSelect() {
  if (!activeSelect) return;
  const { trigger, menu } = activeSelect;
  const rect = trigger.getBoundingClientRect();
  const below = Math.max(0, window.innerHeight - rect.bottom - 12);
  const above = Math.max(0, rect.top - 12);
  const openUp = below < 190 && above > below;
  const available = Math.max(120, openUp ? above : below);
  const maxHeight = Math.min(270, available);
  menu.style.left = `${Math.max(8, Math.min(rect.left, window.innerWidth - rect.width - 8))}px`;
  menu.style.width = `${rect.width}px`;
  menu.style.maxHeight = `${maxHeight}px`;
  const menuHeight = menu.offsetHeight || maxHeight;
  menu.style.top = openUp ? `${Math.max(8, rect.top - menuHeight - 4)}px` : `${rect.bottom + 4}px`;
  menu.classList.toggle("open-up", openUp);
}

function onUiSelectPointerDown(event) {
  if (!activeSelect) return;
  if (activeSelect.trigger.contains(event.target) || activeSelect.menu.contains(event.target)) return;
  closeUiSelect();
}

function onUiSelectReposition() {
  if (activeSelect) positionUiSelect();
}

function trackUiSelectPosition() {
  if (!activeSelect) return;
  positionUiSelect();
  activeSelectFrame = requestAnimationFrame(trackUiSelectPosition);
}

function filterUiSelectOptions(options, query) {
  const normalized = String(query || "").trim().toLocaleLowerCase("zh-CN").replace(/\s+/g, "");
  if (!normalized) return options;
  return options.filter((option) => `${option.label}${option.value}`.toLocaleLowerCase("zh-CN").replace(/\s+/g, "").includes(normalized));
}

function uiSelectListHTML(state, query = "") {
  const hasQuery = Boolean(String(query || "").trim());
  const filtered = filterUiSelectOptions(state.options, query);
  const empty = state.allowEmpty && !hasQuery
    ? `<button type="button" class="ui-select-option ${state.value ? "" : "active"}" role="option" aria-selected="${!state.value}" data-select-option data-option-value="">${escapeHTML(state.placeholder)}</button>`
    : "";
  const items = filtered.map((option) => {
    const active = String(option.value) === state.value;
    return `<button type="button" class="ui-select-option ${active ? "active" : ""}" role="option" aria-selected="${active}" data-select-option data-option-value="${escapeHTML(option.value)}">${escapeHTML(option.label)}</button>`;
  }).join("");
  const emptyResult = !filtered.length && !(state.allowEmpty && !hasQuery) ? `<div class="ui-select-empty">没有匹配选项</div>` : "";
  return `${empty}${items}${emptyResult}`;
}

function onUiSelectKeyDown(event) {
  if (!activeSelect) return;
  if (event.key === "Escape") {
    event.preventDefault();
    event.stopPropagation();
    closeUiSelect(true);
    return;
  }
  if (event.key === "Tab") { closeUiSelect(); return; }
  const options = $$(".ui-select-option", activeSelect.list);
  const inSearch = Boolean(activeSelect.searchInput && document.activeElement === activeSelect.searchInput);
  if (inSearch) {
    if (event.key === "Enter") {
      event.preventDefault();
      if (!options.length) return;
      const hasQuery = Boolean(activeSelect.searchInput.value.trim());
      const chosen = hasQuery ? options[0] : ($(".ui-select-option.active", activeSelect.list) || options[0]);
      const trigger = activeSelect.trigger;
      const value = chosen.dataset.optionValue || "";
      closeUiSelect();
      applyUiSelect(trigger, value);
      return;
    }
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!options.length) return;
      const target = event.key === "ArrowDown" ? options[0] : options[options.length - 1];
      target.focus({ preventScroll: true });
      target.scrollIntoView({ block: "nearest" });
    }
    return;
  }
  if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
  event.preventDefault();
  if (!options.length) return;
  const current = options.indexOf(document.activeElement);
  const index = event.key === "Home" ? 0
    : event.key === "End" ? options.length - 1
    : event.key === "ArrowDown" ? (current + 1 + options.length) % options.length
    : (current - 1 + options.length) % options.length;
  options[index]?.focus({ preventScroll: true });
  options[index]?.scrollIntoView({ block: "nearest" });
}

function openUiSelect(trigger) {
  if (trigger.disabled) return;
  if (activeSelect?.trigger === trigger) { closeUiSelect(true); return; }
  closeUiSelect();
  const options = uiSelectOptions(trigger);
  const allowEmpty = trigger.dataset.selectEmpty !== "false";
  const value = String(trigger.dataset.selectValue || "");
  const placeholder = trigger.dataset.selectPlaceholder || "未填写";
  const searchable = trigger.dataset.selectSearchable === "true" || options.length > 12;
  const ariaLabel = trigger.getAttribute("aria-label") || placeholder;
  const listId = `ui-select-list-${++uiSelectSeq}`;
  const menu = document.createElement("div");
  menu.className = "ui-select-menu";
  menu.setAttribute("role", "dialog");
  menu.setAttribute("aria-label", ariaLabel);
  menu.dataset.uiSelectMenu = "true";
  menu.innerHTML = `${searchable ? `<div class="ui-select-search">${icon("i-search", 13)}<input type="search" aria-label="搜索${escapeHTML(ariaLabel)}" placeholder="搜索${escapeHTML(ariaLabel)}" autocomplete="off" /></div>` : ""}<div class="ui-select-list" id="${listId}" role="listbox"></div>`;
  const list = $(".ui-select-list", menu);
  const searchInput = $(".ui-select-search input", menu);
  const state = { trigger, menu, list, searchInput, options, allowEmpty, value, placeholder, searchable };
  list.innerHTML = uiSelectListHTML(state);
  document.body.appendChild(menu);
  activeSelect = state;
  trigger.setAttribute("aria-expanded", "true");
  trigger.setAttribute("aria-controls", listId);
  trigger.closest(".ui-select")?.classList.add("open");
  positionUiSelect();
  activeSelectFrame = requestAnimationFrame(trackUiSelectPosition);
  const selected = $(".ui-select-option.active", list) || $(".ui-select-option", list);
  if (searchInput) {
    searchInput.addEventListener("input", () => {
      activeSelect.list.innerHTML = uiSelectListHTML(activeSelect, searchInput.value);
      activeSelect.list.scrollTop = 0;
    });
    searchInput.focus({ preventScroll: true });
    if (selected) {
      activeSelect.list.scrollTop = Math.max(0, selected.offsetTop - activeSelect.list.clientHeight / 2 + selected.offsetHeight / 2);
    }
  } else {
    selected?.focus({ preventScroll: true });
    selected?.scrollIntoView({ block: "nearest" });
  }
  document.addEventListener("pointerdown", onUiSelectPointerDown, true);
  document.addEventListener("scroll", onUiSelectReposition, true);
  document.addEventListener("keydown", onUiSelectKeyDown, true);
  window.addEventListener("resize", onUiSelectReposition);
}

function updateUiSelectTrigger(trigger, value) {
  trigger.dataset.selectValue = value;
  const label = $( "span", trigger);
  const placeholder = trigger.dataset.selectPlaceholder || "未填写";
  if (label) {
    label.textContent = value || placeholder;
    label.classList.toggle("placeholder", !value);
  }
}

function applyUiSelect(trigger, value) {
  const kind = trigger.dataset.selectKind;
  const group = trigger.dataset.selectGroup;
  const key = trigger.dataset.selectKey;
  const recordIndex = Number(trigger.dataset.selectRecord || 0);
  if (kind === "region") {
    const part = trigger.dataset.selectPart;
    const current = normalizeRegion(getValue(group, key, recordIndex));
    let next = { ...current };
    if (part === "province") {
      const cities = regionCities(value);
      next = { province: value, city: regionSkipCity(value) ? (cities[0] || "") : "", district: "" };
    } else if (part === "city") {
      next = { province: current.province, city: value, district: "" };
    } else {
      const cities = regionCities(current.province);
      next = { province: current.province, city: regionSkipCity(current.province) ? (cities[0] || "") : current.city, district: value };
    }
    setValue(group, key, next, recordIndex);
    refreshModule(group, true);
    return;
  }
  if (kind === "date") {
    const part = trigger.dataset.selectPart;
    const current = String(getValue(group, key, recordIndex) || "");
    let [year = "", month = "", day = ""] = current === "至今" ? [] : current.split("-");
    if (part === "year") year = value;
    else if (part === "month") month = value;
    else day = value;
    const dayLimit = year && month ? new Date(Number(year), Number(month), 0).getDate() : 31;
    const validDay = day && Number(day) <= dayLimit ? String(day).padStart(2, "0") : "";
    const parts = [];
    if (year) {
      parts.push(year);
      if (month) {
        parts.push(String(month).padStart(2, "0"));
        if (validDay) parts.push(validDay);
      }
    }
    setValue(group, key, parts.join("-"), recordIndex);
    refreshModule(group, true);
    return;
  }
  if (kind === "skills") {
    const container = trigger.closest(".skills-field");
    if (!container || !value) return;
    const skills = splitSkills(getValue("basic", "skills", recordIndex));
    if (!skills.includes(value)) skills.push(value);
    const next = skills.join("、");
    setValue("basic", "skills", next, recordIndex);
    updateSkillsDom(container, next);
    updateChrome();
    return;
  }
  setValue(group, key, value, recordIndex);
  if (group === "languages" && key === "name") {
    setValue(group, "certificate", "", recordIndex);
    setValue(group, "score", "", recordIndex);
    refreshModule(group, true);
    return;
  }
  if (group === "languages" && key === "certificate") {
    refreshModule(group, true);
    return;
  }
  if (key === "type" && (group === "awards" || group === "patents")) {
    refreshModule(group, true);
    return;
  }
  updateUiSelectTrigger(trigger, value);
  updateChrome();
}

function renderSelect(item, value, group, recordIndex, label, id = "") {
  return renderUiSelect({ id, kind: "field", group, key: item.key, recordIndex, value: String(value || ""), placeholder: "未填写", ariaLabel: label });
}

function renderDateField(item, value, group, recordIndex, label) {
  const isPresent = value === "至今";
  const [year = "", month = "", day = ""] = isPresent ? [] : String(value || "").split("-");
  const monthValue = month ? month.padStart(2, "0") : "";
  const dayValue = day ? day.padStart(2, "0") : "";
  return `<div class="date-field ${isPresent ? "is-present" : ""}" data-date-group="${group}" data-date-key="${item.key}" data-record-index="${recordIndex}">
    ${renderUiSelect({ kind: "date", group, key: item.key, recordIndex, part: "year", value: year, display: year, placeholder: "年", disabled: isPresent, compact: true, searchable: true, ariaLabel: `${label}年份` })}
    ${renderUiSelect({ kind: "date", group, key: item.key, recordIndex, part: "month", value: monthValue, display: month ? `${Number(month)}月` : "", placeholder: "月", disabled: isPresent || !year, compact: true, ariaLabel: `${label}月份` })}
    ${renderUiSelect({ kind: "date", group, key: item.key, recordIndex, part: "day", value: dayValue, display: day ? `${Number(day)}日` : "", placeholder: "日", disabled: isPresent || !year || !month, compact: true, searchable: true, ariaLabel: `${label}日期` })}
    ${item.allowPresent ? `<button class="present-toggle ${isPresent ? "active" : ""}" type="button" data-present-toggle aria-pressed="${isPresent}">至今</button>` : ""}
  </div>`;
}

function renderRegionField(item, value, group, recordIndex, label) {
  const region = normalizeRegion(value);
  const skipCity = regionSkipCity(region.province);
  return `<div class="region-field ${skipCity ? "is-single-city" : ""}" role="group" aria-label="${escapeHTML(label)}">
    ${renderUiSelect({ kind: "region", group, key: item.key, recordIndex, part: "province", value: region.province, placeholder: "省 / 直辖市", searchable: true, ariaLabel: `${label}省份` })}
    ${skipCity ? "" : renderUiSelect({ kind: "region", group, key: item.key, recordIndex, part: "city", value: region.city, placeholder: "市", disabled: !region.province, searchable: true, ariaLabel: `${label}城市` })}
    ${renderUiSelect({ kind: "region", group, key: item.key, recordIndex, part: "district", value: region.district, placeholder: "区 / 县", disabled: !region.province || (!skipCity && !region.city), searchable: true, ariaLabel: `${label}区县` })}
  </div>`;
}

function renderSkillsField(item, value, group, recordIndex) {
  const skills = splitSkills(value);
  const chips = skills.length
    ? skills.map((skill) => `<span class="skill-chip">${escapeHTML(skill)}<button type="button" data-skill-remove="${escapeHTML(skill)}" aria-label="移除 ${escapeHTML(skill)}">${icon("i-x", 12)}</button></span>`).join("")
    : `<span class="skills-empty">还没有添加技能</span>`;
  const remaining = SKILL_OPTIONS.filter((skill) => !skills.includes(skill));
  return `<div class="skills-field" data-skills-group="${group}" data-skills-key="${item.key}" data-record-index="${recordIndex}">
    <div class="skill-chips">${chips}</div>
    <div class="skill-add-row">
      ${renderUiSelect({ kind: "skills", group, key: item.key, recordIndex, value: "", placeholder: remaining.length ? "添加常用技能" : "常用技能已添加", allowEmpty: false, disabled: !remaining.length, compact: true, ariaLabel: "添加常用技能" })}
      <input data-skill-custom aria-label="自定义技能" placeholder="自定义技能，按回车添加" />
      <button class="icon-btn" type="button" data-skill-add aria-label="添加技能">${icon("i-plus", 15)}</button>
    </div>
  </div>`;
}

function fieldLabel(group, item, record) {
  if (group === "patents" && item.key === "inventorOrder" && record?.type === "软件著作权（软著）") return "著作权人排名";
  if (group === "awards" && item.key === "name") return record?.type === "奖学金" ? "奖学金名称" : record?.type === "竞赛奖项" ? "竞赛名称" : record?.type === "荣誉称号" ? "荣誉称号名称" : "奖项名称";
  if (group === "awards" && item.key === "level") return record?.type === "奖学金" ? "奖学金级别" : record?.type === "竞赛奖项" ? "竞赛级别" : record?.type === "荣誉称号" ? "荣誉级别" : "奖项级别";
  return item.label;
}

function fieldPath(group, key) {
  if (group === "basic") return `basic.${key}`;
  if (group === "selfEvaluation") return "selfEvaluation";
  return `${group}[].${key}`;
}

function renderField(group, item, recordIndex = 0, record = null, forceWide = false) {
  const value = getValue(group, item.key, recordIndex);
  const label = fieldLabel(group, item, record);
  const id = `field-${group}-${item.key}-${recordIndex}`;
  const wide = forceWide || item.wide || item.type === "textarea" || item.type === "region" || item.type === "skills";
  let control = "";
  if (item.type === "select") {
    control = renderSelect(item, String(value), group, recordIndex, label, id);
  } else if (item.type === "languageCertificate") {
    const language = String(record?.name || "");
    const certOptions = LANGUAGE_CERTIFICATES[language] || ["其他"];
    const current = String(value || "");
    const isCustom = Boolean(current && !certOptions.includes(current));
    const selected = isCustom ? "其他" : current;
    control = `<div class="certificate-field">${renderUiSelect({ id, kind: "field", group, key: item.key, recordIndex, value: selected, placeholder: language ? "请选择证书" : "先选择语种", disabled: !language, ariaLabel: label })}${selected === "其他" ? `<input data-language-cert-custom data-group="${group}" data-record-index="${recordIndex}" value="${escapeHTML(isCustom ? current : "")}" placeholder="填写证书名称" aria-label="自定义语言证书" autocomplete="off" />` : ""}</div>`;
  } else if (item.type === "date") {
    control = renderDateField(item, String(value || ""), group, recordIndex, label);
  } else if (item.type === "region") {
    control = renderRegionField(item, value, group, recordIndex, label);
  } else if (item.type === "skills") {
    control = renderSkillsField(item, String(value || ""), group, recordIndex);
  } else if (item.type === "textarea") {
    control = `<textarea id="${id}" aria-label="${escapeHTML(label)}" rows="${item.rows || 3}" data-field-group="${group}" data-field-key="${item.key}" data-record-index="${recordIndex}" placeholder="请输入${escapeHTML(label)}">${escapeHTML(value)}</textarea>`;
  } else {
    const inputType = item.type === "password" ? "password" : item.type === "number" ? "number" : item.type === "tel" ? "tel" : item.type === "email" ? "email" : item.type === "url" ? "url" : "text";
    const step = item.key === "weight" ? "0.1" : item.key === "height" ? "1" : undefined;
    control = `<input id="${id}" type="${inputType}" ${step ? `step="${step}"` : ""} aria-label="${escapeHTML(label)}" data-field-group="${group}" data-field-key="${item.key}" data-record-index="${recordIndex}" value="${escapeHTML(value)}" placeholder="请输入${escapeHTML(label)}" autocomplete="off" />`;
  }
  const composite = item.type === "date" || item.type === "region" || item.type === "skills";
  const labelText = escapeHTML(label);
  const labelMarkup = composite ? `<span class="field-label">${labelText}</span>` : `<label for="${id}">${labelText}</label>`;
  return `<div class="form-field ${wide ? "is-wide" : ""} ${item.type === "textarea" ? "is-textarea" : ""} ${item.type === "skills" ? "is-skills" : ""}" data-field-path="${fieldPath(group, item.key)}">
    ${labelMarkup}
    ${control}
  </div>`;
}

function isFieldWide(item) {
  return Boolean(item.wide) || item.type === "textarea" || item.type === "region" || item.type === "skills";
}

function resolveFieldLayout(fields) {
  const entries = fields.map((item) => ({ item, wide: isFieldWide(item) }));
  let runLength = 0;
  for (let index = 0; index < entries.length; index++) {
    if (entries[index].wide) {
      if (runLength % 2 === 1) {
        for (let j = index - 1; j >= 0; j--) {
          if (!entries[j].wide) { entries[j].wide = true; break; }
        }
      }
      runLength = 0;
    } else {
      runLength += 1;
    }
  }
  if (runLength % 2 === 1) {
    for (let j = entries.length - 1; j >= 0; j--) {
      if (!entries[j].wide) { entries[j].wide = true; break; }
    }
  }
  return entries;
}

function renderFieldRows(fields, group, recordIndex = 0, record = null) {
  const entries = resolveFieldLayout(fields);
  return `<div class="field-rows">${entries.map(({ item, wide }) => renderField(group, item, recordIndex, record, wide)).join("")}</div>`;
}

function renderRecordCard(group, record, index) {
  const expanded = state.expanded.has(record.id);
  const copy = recordCopy(group, record);
  const fields = renderFieldRows(visibleFields(group, record), group, index, record);
  return `<article class="record-card ${expanded ? "expanded" : ""}" data-record-card="${record.id}">
    <header class="record-head">
      <span class="record-index">${String(index + 1).padStart(2, "0")}</span>
      <div class="record-summary"><h3>${escapeHTML(copy.title)}</h3>${copy.meta ? `<p>${escapeHTML(copy.meta)}</p>` : ""}</div>
      <div class="record-actions">
        <button class="record-toggle" type="button" data-action="toggle-record" data-record-id="${record.id}" aria-expanded="${expanded}">${expanded ? "收起" : "编辑"}${icon("i-chevron-down", 14)}</button>
        <button class="icon-btn danger-hover" type="button" data-action="delete-record" data-group="${group}" data-record-id="${record.id}" aria-label="删除第 ${index + 1} 条记录">${icon("i-trash2", 15)}</button>
      </div>
    </header>
    <div class="record-body" aria-hidden="${!expanded}" ${expanded ? "" : "inert"}>
      <div class="record-body-inner">${fields}</div>
    </div>
  </article>`;
}

function renderModule(group) {
  const resume = activeResume();
  const count = group.repeatable ? (resume.profile[group.id]?.length || 0) : 0;
  const addButton = group.repeatable && count > 0 ? `<button class="btn btn-secondary small" type="button" data-action="add-record" data-group="${group.id}">${icon("i-plus", 15)} 添加记录</button>` : "";
  let body = "";
  if (group.id === "basic") {
    body = renderFieldRows(FIELDS.basic, "basic", 0, resume.profile.basic);
  } else if (group.id === "selfEvaluation") {
    const value = resume.profile.selfEvaluation || "";
    body = `<div class="self-eval-card"><textarea id="field-selfEvaluation-selfEvaluation-0" aria-label="自我评价" data-field-group="selfEvaluation" data-field-key="selfEvaluation" data-record-index="0" placeholder="请输入自我评价">${escapeHTML(value)}</textarea></div>`;
  } else {
    const records = resume.profile[group.id] || [];
    body = records.length
      ? `<div class="record-list">${records.map((record, index) => renderRecordCard(group.id, record, index)).join("")}</div>`
      : `<div class="empty-module"><span class="empty-module-icon">${icon(group.icon, 24)}</span><h3>暂无${group.label}</h3><button class="btn btn-secondary" type="button" data-action="add-record" data-group="${group.id}">${icon("i-plus", 15)} 添加第一条记录</button></div>`;
  }
  return `<section class="module-panel module-section" id="module-${group.id}" data-module-section="${group.id}" aria-labelledby="module-heading-${group.id}">
    <header class="module-header">
      <div class="module-heading"><span class="module-icon">${icon(group.icon, 18)}</span><h2 id="module-heading-${group.id}">${group.label}</h2></div>
      ${addButton}
    </header>
    <div class="module-body">${body}</div>
  </section>`;
}

function regionLabel(region) {
  if (!region || typeof region !== "object") return String(region || "");
  return [region.province, region.city, region.district].filter((part) => part && part !== "市辖区" && part !== "县").join(" · ");
}

// 纸质简历抬头：只读汇总基本信息里已存在的字段，不新增字段。
function renderMasthead() {
  const resume = activeResume();
  const b = resume.profile.basic || {};
  const name = b.fullName || "未填写姓名";
  const initial = (b.fullName || "简").trim().slice(-2);
  const intent = [b.targetPosition, b.targetLocations].filter(Boolean).join("  ·  ");
  const contacts = [
    b.phone && { icon: "i-info", text: b.phone, label: "手机" },
    b.email && { text: b.email, label: "邮箱" },
    b.wechat && { text: b.wechat, label: "微信" },
    regionLabel(b.currentLocation) && { text: regionLabel(b.currentLocation), label: "现居" },
  ].filter(Boolean);
  const edu = (resume.profile.education || [])[0];
  const facts = [
    b.gender, b.birthDate ? `${String(b.birthDate).slice(0, 4)} 年生` : "", b.politicalStatus, edu ? [edu.school, edu.level].filter(Boolean).join(" ") : "",
  ].filter(Boolean);
  const progress = resumeCompletion(resume);
  return `<div class="resume-masthead" id="resume-masthead" data-status="${resume.status}">
    <div class="masthead-portrait" aria-hidden="true"><span>${escapeHTML(initial)}</span></div>
    <div class="masthead-main">
      <div class="masthead-eyebrow"><span>RÉSUMÉ</span><i></i><span>${escapeHTML(resume.name)}</span></div>
      <h2 class="masthead-name">${escapeHTML(name)}</h2>
      ${intent ? `<p class="masthead-intent">求职意向 <b>${escapeHTML(intent)}</b></p>` : ""}
      ${facts.length ? `<p class="masthead-facts">${facts.map((f) => `<span>${escapeHTML(f)}</span>`).join("")}</p>` : ""}
      ${contacts.length ? `<dl class="masthead-contacts">${contacts.map((c) => `<div><dt>${c.label}</dt><dd>${escapeHTML(c.text)}</dd></div>`).join("")}</dl>` : ""}
    </div>
    <div class="masthead-side">
      <span class="masthead-stamp ${resume.status}">${STATUS_LABELS[resume.status]}</span>
    </div>
  </div>`;
}

function renderAllModules() {
  return renderMasthead() + GROUPS.map((group) => renderModule(group)).join("");
}

function syncParentCount() {
  if (window.parent !== window) window.parent.postMessage({ type: "resume-demo-count", count: state.resumes.length }, "*");
}

function renderApp() {
  closeUiSelect();
  $("#app").innerHTML = `<div class="app-shell">
    ${renderSidebar()}
    <main class="resume-workspace">
      ${renderWorkspaceHeader()}
      <div class="module-scroll" id="module-scroll">
        <div class="module-list">${renderAllModules()}<div class="module-end" id="module-end" aria-hidden="true"></div></div>
      </div>
      ${renderSaveBar()}
    </main>
    <aside class="advisor" id="advisor" aria-label="简历优化">${renderAdvisor()}</aside>
  </div>`;
  initModuleObservers();
  applyNoteMarkers();
  syncParentCount();
}

function updateChrome() {
  const header = $("#workspace-header");
  const bar = $("#save-bar");
  if (header) header.outerHTML = renderWorkspaceHeader();
  if (bar) bar.outerHTML = renderSaveBar();
  const masthead = $("#resume-masthead");
  if (masthead) masthead.outerHTML = renderMasthead();
  const advisor = $("#advisor");
  if (advisor) {
    const top = advisor.querySelector(".advisor-scroll")?.scrollTop || 0;
    advisor.innerHTML = renderAdvisor();
    const next = advisor.querySelector(".advisor-scroll");
    if (next) next.scrollTop = top;
  }
  applyNoteMarkers();
}

/* ───────── 简历优化：完整度体检 · 本章建议 · 页边批注 ───────── */
const CHAPTER_TIPS = {
  basic: ["意向岗位和意向地点会参与岗位匹配，建议与投递方向保持一致。", "联系方式请确认可正常接通，邮箱避免使用临时地址。"],
  education: ["最高学历放在第一条，招聘方通常先看这一段。", "绩点和排名有优势时再填写，否则可以留空。"],
  work: ["按时间倒序排列，最近的经历放在最前。", "每段经历用「做了什么 + 怎么做 + 结果」来写，结果尽量带数据。"],
  internships: ["实习内容优先写与意向岗位相关的部分。", "用动词开头，例如「设计」「推动」「上线」，并补充可量化的结果。"],
  projects: ["项目描述交代背景和目标，本人职责只写你负责的部分。", "有可访问的链接或演示时附上，可信度更高。"],
  campusActivities: ["突出组织、协调和带团队的经历。", "写清规模，例如活动场次、参与人数。"],
  papers: ["按发表时间倒序，标注作者排序。", "与岗位方向相关的论文放在前面。"],
  patents: ["写清你在成果中的贡献和排名。", "核心简介控制在两三句，说明解决了什么问题。"],
  certificates: ["只保留与岗位相关或含金量高的证书。", "有效期内的证书写上到期时间。"],
  languages: ["有成绩的证书一并填写分数。", "听说读写能力分开写，更贴近招聘表单。"],
  portfolio: ["链接确认可以公开访问。", "文件名使用「姓名_作品集」便于识别。"],
  awards: ["按级别从高到低排列。", "获奖情况写清你的角色和贡献。"],
  selfEvaluation: ["三到四句即可，避免与经历段落重复。", "用一两个具体事实支撑你的特点。"],
};

const NOTE_TEXT_FIELDS = { work: ["description"], internships: ["description"], projects: ["description", "responsibilities"], campusActivities: ["description"] };

function computeNotes(resume) {
  const notes = [];
  const dismissed = state.dismissedNotes || new Set();
  const push = (note) => { if (!dismissed.has(note.id)) notes.push(note); };
  const b = resume.profile.basic || {};
  [["targetPosition", "意向岗位"], ["phone", "手机号"], ["email", "邮箱"]].forEach(([key, label]) => {
    if (!hasValue(b[key])) push({ id: `basic::${key}`, group: "basic", key, index: 0, where: label, text: `${label}未填写，投递时会被要求必填。` });
  });
  Object.entries(NOTE_TEXT_FIELDS).forEach(([group, keys]) => {
    (resume.profile[group] || []).forEach((record, index) => {
      keys.forEach((key) => {
        const raw = String(record[key] || "").trim();
        if (!raw) return;
        const plain = raw.replace(/^\s*\d+[.、)]\s*/gm, "");
        const label = FIELDS[group].find((f) => f.key === key)?.label || "";
        const where = `${recordCopy(group, record).title} · ${label}`;
        if (!/\d/.test(plain)) push({ id: `${group}:${record.id}:${key}`, group, key, index, recordId: record.id, where, text: "没有量化结果，可以补充数据，例如效率提升、覆盖用户数。" });
        else if (plain.length < 24) push({ id: `${group}:${record.id}:${key}`, group, key, index, recordId: record.id, where, text: "描述偏短，可按「做了什么 + 怎么做 + 结果」展开。" });
      });
    });
  });
  const self = String(resume.profile.selfEvaluation || "").trim();
  if (self && self.length < 50) push({ id: "selfEvaluation::selfEvaluation", group: "selfEvaluation", key: "selfEvaluation", index: 0, where: "自我评价", text: "内容偏短，可以补充一两个具体事实。" });
  return notes.map((note, i) => ({ ...note, n: i + 1 }));
}

function renderAdvisor() {
  const resume = activeResume();
  const progress = resumeCompletion(resume);
  const previousGroup = state.activeGroup;
  const gaps = GROUPS.map((group) => {
    const c = groupCompletion(group.id);
    const count = group.repeatable ? (resume.profile[group.id]?.length || 0) : 1;
    return { group, filled: c.filled, total: c.total, empty: group.repeatable ? count === 0 : c.filled === 0 };
  }).filter((g) => g.empty || g.filled < g.total);
  state.activeGroup = previousGroup;
  const notes = computeNotes(resume);
  const chapter = GROUPS.find((g) => g.id === state.activeGroup) || GROUPS[0];
  return `<header class="advisor-head"><span>简历优化</span></header>
  <div class="advisor-scroll">
    <section class="adv-block adv-score">
      <div class="adv-score-num"><b>${progress.percent}</b><small>%</small></div>
      <div class="adv-score-copy"><strong>资料完整度</strong><span>${progress.filled} / ${progress.total} 项</span></div>
      <i class="adv-score-bar"><em style="width:${progress.percent}%"></em></i>
    </section>
    ${gaps.length ? `<section class="adv-block">
      <h3>待补充</h3>
      <ul class="adv-gaps">${gaps.map((g) => `<li><button type="button" data-adv-jump="${g.group.id}"><span>${g.group.label}</span><em>${g.empty ? "未填写" : `差 ${g.total - g.filled} 项`}</em></button></li>`).join("")}</ul>
    </section>` : ""}
    <section class="adv-block" id="adv-tips">${renderAdvisorTips(chapter)}</section>
    <section class="adv-block">
      <h3>页边批注 <span class="adv-count">${notes.length}</span></h3>
      ${notes.length ? `<ol class="adv-notes">${notes.map((note) => `<li class="adv-note" data-note-id="${escapeHTML(note.id)}">
        <span class="adv-note-n">${note.n}</span>
        <div><strong>${escapeHTML(note.where)}</strong><p>${escapeHTML(note.text)}</p>
          <div class="adv-note-actions"><button type="button" data-note-go="${escapeHTML(note.id)}">定位</button><button type="button" data-note-dismiss="${escapeHTML(note.id)}">忽略</button></div>
        </div>
      </li>`).join("")}</ol>` : `<p class="adv-empty">暂无批注</p>`}
    </section>
  </div>`;
}

function renderAdvisorTips(chapter) {
  const tips = CHAPTER_TIPS[chapter.id] || [];
  return `<h3>本章建议 <span class="adv-chapter">${chapter.label}</span></h3>
    <ul class="adv-tips">${tips.map((tip) => `<li>${escapeHTML(tip)}</li>`).join("")}</ul>`;
}

function noteFieldEl(note) {
  const input = $(`[data-field-group="${note.group}"][data-field-key="${note.key}"][data-record-index="${note.index}"]`);
  return input?.closest(".form-field, .self-eval-card") || null;
}

function applyNoteMarkers() {
  $$(".note-pin").forEach((pin) => pin.remove());
  if (!$("#advisor")) return;
  computeNotes(activeResume()).forEach((note) => {
    const pin = () => { const el = document.createElement("button"); el.type = "button"; el.className = "note-pin"; el.dataset.notePin = note.id; el.textContent = note.n; el.setAttribute("aria-label", `批注 ${note.n}`); return el; };
    if (note.recordId) {
      const head = $(`[data-record-card="${note.recordId}"] .record-head`);
      if (head && !head.querySelector(".note-pin")) head.appendChild(pin());
      if (state.expanded.has(note.recordId)) noteFieldEl(note)?.appendChild(pin());
    } else {
      noteFieldEl(note)?.appendChild(pin());
    }
  });
}

function focusNote(id) {
  const note = computeNotes(activeResume()).find((n) => n.id === id);
  if (!note) return;
  jumpToModule(note.group);
  if (note.recordId && !state.expanded.has(note.recordId)) {
    state.expanded.add(note.recordId);
    refreshModule(note.group, true);
  }
  const scroll = $("#module-scroll");
  const field = noteFieldEl(note);
  if (scroll && field) {
    const delta = field.getBoundingClientRect().top - scroll.getBoundingClientRect().top - 120;
    scroll.scrollTop += delta;
    field.classList.remove("note-flash"); void field.offsetWidth; field.classList.add("note-flash");
  }
  highlightAdvisorNote(id);
}

function highlightAdvisorNote(id) {
  $$(".adv-note").forEach((el) => el.classList.toggle("active", el.dataset.noteId === id));
  const el = $(`.adv-note[data-note-id="${CSS.escape(id)}"]`);
  const box = $(".advisor-scroll");
  if (el && box) box.scrollTop = el.offsetTop - box.clientHeight / 3;
}

function refreshModule(groupId, preserveScroll = true) {
  closeUiSelect();
  const scroll = $("#module-scroll");
  const mobile = window.matchMedia("(max-width: 900px)").matches;
  const top = preserveScroll ? (mobile ? window.scrollY : scroll?.scrollTop || 0) : 0;
  const group = GROUPS.find((item) => item.id === groupId);
  const current = $(`[data-module-section="${groupId}"]`);
  if (!group || !current) return renderApp();
  const wrapper = document.createElement("div");
  wrapper.innerHTML = renderModule(group);
  current.replaceWith(wrapper.firstElementChild);
  const nextScroll = $("#module-scroll");
  if (mobile) window.scrollTo(0, top);
  else if (nextScroll) nextScroll.scrollTop = top;
  initModuleObservers();
  updateChrome();
}

function setActiveGroup(groupId, force = false) {
  if (!GROUPS.some((group) => group.id === groupId)) return;
  if (!force && Date.now() < activeNavLockUntil) return;
  const changed = state.activeGroup !== groupId;
  state.activeGroup = groupId;
  const tips = $("#adv-tips");
  if (tips && changed) {
    tips.innerHTML = renderAdvisorTips(GROUPS.find((g) => g.id === groupId));
    tips.classList.remove("is-swap"); void tips.offsetWidth; tips.classList.add("is-swap");
  }
  $$(".field-nav-item").forEach((button) => {
    const active = button.dataset.groupId === groupId;
    button.classList.toggle("active", active);
    button.setAttribute("aria-current", active ? "page" : "false");
  });
}

function jumpToModule(groupId) {
  closeUiSelect();
  const scroll = $("#module-scroll");
  const target = $(`[data-module-section="${groupId}"]`);
  if (!scroll || !target) return;
  const mobile = window.matchMedia("(max-width: 900px)").matches;
  target.style.transition = "none";
  target.classList.add("is-revealed");
  void target.offsetWidth;
  const targetTop = mobile
    ? target.getBoundingClientRect().top + window.scrollY
    : target.getBoundingClientRect().top - scroll.getBoundingClientRect().top + scroll.scrollTop;
  target.style.transition = "";
  activeNavLockUntil = Date.now() + 700;
  if (mobile) {
    const rail = $(".field-rail");
    const offset = (rail?.getBoundingClientRect().height || 0) + 10;
    window.scrollTo(0, targetTop - offset);
  } else {
    scroll.scrollTop = targetTop - 8;
  }
  setActiveGroup(groupId, true);
  target.classList.remove("is-switching");
  void target.offsetWidth;
  target.classList.add("is-switching");
  window.setTimeout(() => target.classList.remove("is-switching"), 480);
}

function initModuleObservers() {
  moduleObserver?.disconnect();
  revealObserver?.disconnect();
  if (window.__resumeEndObserver) window.__resumeEndObserver.disconnect();
  const scroll = $("#module-scroll");
  if (!scroll) return;
  const sections = $$("[data-module-section]", scroll);
  if (!("IntersectionObserver" in window)) {
    sections.forEach((section) => section.classList.add("is-revealed"));
    return;
  }

  const mobile = window.matchMedia("(max-width: 900px)").matches;
  const observerRoot = mobile ? null : scroll;
  const rootRect = mobile ? { top: 0, bottom: window.innerHeight, height: window.innerHeight } : scroll.getBoundingClientRect();
  const triggerLine = rootRect.top + rootRect.height * 0.85;
  sections.forEach((section) => {
    section.classList.add("reveal-ready");
    if (section.getBoundingClientRect().top < triggerLine) section.classList.add("is-revealed");
  });

  revealObserver = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      const section = entry.target;
      if (entry.isIntersecting) section.classList.add("is-revealed");
      else if (entry.boundingClientRect.top > (mobile ? window.innerHeight : scroll.getBoundingClientRect().bottom)) section.classList.remove("is-revealed");
    });
  }, { root: observerRoot, rootMargin: "0px 0px -15% 0px", threshold: 0.01 });
  sections.forEach((section) => revealObserver.observe(section));

  const visible = new Map();
  moduleObserver = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) visible.set(entry.target.dataset.moduleSection, entry);
      else visible.delete(entry.target.dataset.moduleSection);
    });
    const top = [...visible.values()].sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
    if (top) setActiveGroup(top.target.dataset.moduleSection);
  }, { root: observerRoot, rootMargin: "-10% 0px -72% 0px", threshold: 0 });
  sections.forEach((section) => moduleObserver.observe(section));

  const end = $("#module-end");
  if (end) {
    window.__resumeEndObserver = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) setActiveGroup(GROUPS[GROUPS.length - 1].id);
    }, { root: observerRoot, rootMargin: "0px 0px -2% 0px", threshold: 0 });
    window.__resumeEndObserver.observe(end);
  }
}

function getResumeById(id) {
  return state.resumes.find((resume) => resume.id === id);
}

function setActiveResume(id) {
  const resume = getResumeById(id);
  if (!resume) return;
  state.activeResumeId = id;
  state.activeGroup = "basic";
  state.resumeMenuOpen = false;
  state.expanded = defaultExpanded(resume);
  renderApp();
}

const PARSE_STEPS = ["读取简历文件", "提取版式与段落", "识别字段", "生成待核对草稿"];

function basicIdentifiedCount(profile) {
  return FIELDS.basic.filter((item) => hasValue(profile.basic?.[item.key])).length;
}

function uploadStats(profile) {
  return GROUPS.map((group) => {
    if (group.id === "basic") return { label: group.label, value: `${basicIdentifiedCount(profile)}/${FIELDS.basic.length}`, unit: "项" };
    if (group.id === "selfEvaluation") return { label: group.label, value: hasValue(profile.selfEvaluation) ? "1" : "0", unit: "项" };
    return { label: group.label, value: String(profile[group.id]?.length || 0), unit: "条" };
  });
}

function renderUploadFile() {
  const file = state.upload.file;
  if (!file) return "";
  return `<div class="upload-file-card">
    <span class="upload-file-icon">${icon("i-file-text", 20)}</span>
    <div><strong>${escapeHTML(file.name)}</strong><span>${formatFileSize(file.size)} · 本地文件</span></div>
    <span class="upload-file-state">${state.upload.step === "ready" ? "待解析" : state.upload.step === "parsing" ? "解析中" : "已解析"}</span>
  </div>`;
}

function renderUploadSteps() {
  return `<ol class="parse-steps">${PARSE_STEPS.map((step, index) => {
    const status = index < state.upload.stepIndex ? "done" : index === state.upload.stepIndex ? "active" : "";
    return `<li class="${status}"><span class="parse-step-mark">${index < state.upload.stepIndex ? icon("i-check", 13) : index + 1}</span><span>${step}</span></li>`;
  }).join("")}</ol>`;
}

function renderUploadBody() {
  const upload = state.upload;
  if (upload.step === "select") {
    return `<div class="upload-dropzone" id="upload-dropzone">
      <span class="upload-dropzone-icon">${icon("i-upload", 26)}</span>
      <h3>上传一份简历开始整理</h3>
      <p>支持 PDF、DOCX、TXT，单文件不超过 5 MB</p>
      <label class="btn btn-primary" for="resume-file-input">${icon("i-file-text", 16)} 选择简历文件</label>
      <input class="sr-only" id="resume-file-input" type="file" accept=".pdf,.docx,.txt" />
    </div>
    <button class="example-upload" type="button" data-action="use-example-upload">${icon("i-sparkles", 15)} 没有文件？使用脱敏示例简历</button>
    ${upload.error ? `<p class="form-error" role="alert">${escapeHTML(upload.error)}</p>` : ""}
    <div class="modal-note">${icon("i-shield-check", 15)} 文件只在浏览器本地演示，不会上传到服务器。</div>`;
  }
  if (upload.step === "ready") {
    return `${renderUploadFile()}
      <div class="upload-ready-copy"><strong>准备解析</strong><p>原型会使用脱敏示例结果演示后续字段核对流程，不读取你的真实简历内容。</p></div>
      <div class="modal-actions"><button class="btn btn-secondary" type="button" data-action="upload-reset">重新选择</button><button class="btn btn-primary" type="button" data-action="start-parse">${icon("i-sparkles", 16)} 开始解析</button></div>`;
  }
  if (upload.step === "parsing") {
    return `${renderUploadFile()}
      <div class="upload-progress"><span>正在识别简历结构</span><strong>${Math.round(((upload.stepIndex + 1) / PARSE_STEPS.length) * 100)}%</strong></div>
      <div class="upload-progress-track"><i style="width:${Math.round(((upload.stepIndex + 1) / PARSE_STEPS.length) * 100)}%"></i></div>
      ${renderUploadSteps()}
      <p class="upload-parse-note">正在将文本整理为 Web 端标准字段，完成后会生成待核对草稿。</p>`;
  }
  const profile = upload.parsedProfile || sampleProfile();
  const stats = uploadStats(profile);
  return `${renderUploadFile()}
    <div class="upload-name-field"><label for="upload-resume-name">简历名称</label><input id="upload-resume-name" data-upload-name value="${escapeHTML(upload.name || "导入的简历")}" maxlength="100" /></div>
    <div class="upload-review-head"><div><strong>解析完成</strong><span>已对齐 Web 端简历字段，生成草稿后仍可逐项补充。</span></div><span class="review-ok">${icon("i-check", 15)} 可核对</span></div>
    <div class="upload-stats">${stats.map((item) => `<div><span>${item.label}</span><strong>${item.value}</strong><small>${item.unit}</small></div>`).join("")}</div>
    <div class="modal-note">${icon("i-info", 15)} 解析只生成待核对草稿。缺失字段保持为空，不会根据常识补造信息。</div>
    <div class="modal-actions"><button class="btn btn-secondary" type="button" data-action="upload-reset">返回重选</button><button class="btn btn-primary" type="button" data-action="confirm-import">${icon("i-check", 16)} 生成待核对草稿</button></div>`;
}

function renderUploadModal() {
  const steps = { select: ["上传简历", "选择本地简历或以示例开始。"], ready: ["准备解析", "确认文件后开始识别。"], parsing: ["正在解析", "正在提取结构并识别字段。"], review: ["核对解析结果", "确认简历名称和识别范围。"] };
  const [title, subtitle] = steps[state.upload.step] || steps.select;
  return `<div class="modal-backdrop" data-modal-backdrop>
    <section class="modal-card upload-modal" role="dialog" aria-modal="true" aria-labelledby="upload-title">
      <header class="modal-head"><div><h2 id="upload-title">${title}</h2><p>${subtitle}</p></div><button class="icon-btn" type="button" data-action="close-modal" aria-label="关闭上传窗口">${icon("i-x", 18)}</button></header>
      <div class="modal-body">${renderUploadBody()}</div>
    </section>
  </div>`;
}

function resumeRecordCount(resume) {
  return GROUPS.filter((group) => group.repeatable).reduce((sum, group) => sum + (resume.profile[group.id]?.length || 0), 0);
}

function renderManagerDrawer() {
  const items = state.resumes.map((resume) => {
    const progress = resumeCompletion(resume);
    const active = resume.id === state.activeResumeId;
    return `<article class="manager-resume-card ${active ? "active" : ""}">
      <div class="manager-resume-main">
        <span class="manager-doc">${icon("i-file-text", 19)}</span>
        <div class="manager-resume-copy"><div class="manager-title-line"><h3>${escapeHTML(resume.name)}</h3>${statusBadge(resume.status)}${active ? `<span class="active-resume-tag">当前</span>` : ""}</div><p>${escapeHTML(resume.source)} · ${escapeHTML(resume.updatedAt)}</p></div>
      </div>
      <div class="manager-progress-row"><div class="mini-progress"><i style="width:${progress.percent}%"></i></div><span>${progress.percent}%</span><small>${resumeRecordCount(resume)} 条经历记录</small></div>
      <div class="manager-card-actions">
        ${active ? "" : `<button class="text-action" type="button" data-action="select-resume" data-resume-id="${resume.id}">${icon("i-check", 14)} 设为当前</button>`}
        <button class="text-action" type="button" data-action="rename-resume" data-resume-id="${resume.id}">${icon("i-pencil", 14)} 重命名</button>
        <button class="text-action" type="button" data-action="duplicate-resume" data-resume-id="${resume.id}">${icon("i-copy", 14)} 复制</button>
        <button class="text-action danger" type="button" data-action="delete-resume" data-resume-id="${resume.id}">${icon("i-trash2", 14)} 删除</button>
      </div>
    </article>`;
  }).join("");
  return `<div class="drawer-backdrop" data-modal-backdrop>
    <aside class="manager-drawer" role="dialog" aria-modal="true" aria-labelledby="manager-title">
      <header class="drawer-head"><div><h2 id="manager-title">简历管理</h2><p>${state.resumes.length} 份简历 · 分别维护不同投递方向</p></div><button class="icon-btn" type="button" data-action="close-modal" aria-label="关闭简历管理">${icon("i-x", 18)}</button></header>
      <div class="drawer-tools"><button class="btn btn-primary" type="button" data-action="open-upload">${icon("i-upload", 16)} 上传新简历</button><button class="btn btn-secondary" type="button" data-action="new-resume">${icon("i-plus", 16)} 新建空白简历</button></div>
      <div class="manager-list">${items}</div>
      <div class="drawer-footnote">${icon("i-info", 14)} 演示数据已脱敏，仅保存在当前浏览器会话。</div>
    </aside>
  </div>`;
}

function renderInputModal(type, resume = null) {
  const isRename = type === "rename";
  const title = isRename ? "重命名简历" : "新建空白简历";
  const value = isRename ? resume?.name || "" : "";
  const formId = isRename ? "rename-resume-form" : "new-resume-form";
  return `<div class="modal-backdrop" data-modal-backdrop>
    <section class="modal-card compact-modal" role="dialog" aria-modal="true" aria-labelledby="small-modal-title">
      <header class="modal-head"><div><h2 id="small-modal-title">${title}</h2><p>${isRename ? "修改当前简历名称。" : "创建一份空白草稿，再按模块补充资料。"}</p></div><button class="icon-btn" type="button" data-action="close-modal" aria-label="关闭">${icon("i-x", 18)}</button></header>
      <div class="modal-body"><form id="${formId}" ${isRename ? `data-resume-id="${resume?.id || ""}"` : ""}>
        <div class="form-field is-wide"><label for="resume-modal-name">简历名称</label><input id="resume-modal-name" name="name" value="${escapeHTML(value)}" maxlength="100" placeholder="例如：AI 产品经理 · 校招版" autofocus /></div>
        <div class="modal-actions"><button class="btn btn-secondary" type="button" data-action="close-modal">取消</button><button class="btn btn-primary" type="submit">${isRename ? "保存名称" : "创建草稿"}</button></div>
      </form></div>
    </section>
  </div>`;
}

function renderConfirmModal(type, payload) {
  const isResume = type === "delete-resume";
  const title = isResume ? "删除这份简历？" : "删除这条记录？";
  const copy = isResume
    ? `确认删除“${escapeHTML(payload.name)}”？这份简历中的全部模块内容都会移除。`
    : `确认删除这条${escapeHTML(GROUPS.find((group) => group.id === payload.group)?.label || "记录")}？删除后不能恢复。`;
  const confirmAction = isResume ? "confirm-delete-resume" : "confirm-delete-record";
  return `<div class="modal-backdrop" data-modal-backdrop>
    <section class="modal-card compact-modal" role="alertdialog" aria-modal="true" aria-labelledby="confirm-title">
      <header class="modal-head"><div><h2 id="confirm-title">${title}</h2></div><button class="icon-btn" type="button" data-action="close-modal" aria-label="关闭">${icon("i-x", 18)}</button></header>
      <div class="modal-body"><p class="confirm-copy">${copy}</p><div class="modal-actions"><button class="btn btn-secondary" type="button" data-action="close-modal">保留</button><button class="btn btn-danger" type="button" data-action="${confirmAction}" ${isResume ? `data-resume-id="${payload.id}"` : `data-group="${payload.group}" data-record-id="${payload.recordId}"`}>确认删除</button></div></div>
    </section>
  </div>`;
}

function renderModal() {
  const root = $("#modal-root");
  if (!state.modal) { root.innerHTML = ""; return; }
  let html = "";
  if (state.modal.type === "upload") html = renderUploadModal();
  else if (state.modal.type === "manager") html = renderManagerDrawer();
  else if (state.modal.type === "new") html = renderInputModal("new");
  else if (state.modal.type === "rename") html = renderInputModal("rename", getResumeById(state.modal.resumeId));
  else if (state.modal.type === "delete-resume") html = renderConfirmModal("delete-resume", getResumeById(state.modal.resumeId));
  else if (state.modal.type === "delete-record") html = renderConfirmModal("delete-record", state.modal);
  root.innerHTML = html;
  if (state.modal.type === "new" || state.modal.type === "rename") {
    window.requestAnimationFrame(() => $("#resume-modal-name")?.focus());
  }
}

function closeModal(immediate = false) {
  const root = $("#modal-root");
  const backdrop = root.firstElementChild;
  if (!backdrop || immediate) {
    root.innerHTML = "";
    state.modal = null;
    state.upload.seq += 1;
    return;
  }
  backdrop.classList.add("is-closing");
  state.upload.seq += 1;
  window.setTimeout(() => { root.innerHTML = ""; state.modal = null; }, 190);
}

function showToast(message) {
  const toast = $("#toast");
  toast.innerHTML = `<span class="toast-icon">${icon("i-check", 14)}</span><span>${escapeHTML(message)}</span><i></i>`;
  toast.classList.remove("show");
  void toast.offsetWidth;
  toast.classList.add("show");
  window.clearTimeout(state.toastTimer);
  state.toastTimer = window.setTimeout(() => toast.classList.remove("show"), 2800);
}

function resetUpload() {
  state.upload.seq += 1;
  state.upload = { step: "select", file: null, error: "", stepIndex: 0, name: "", parsedProfile: null, seq: state.upload.seq };
}

function prepareUpload(file) {
  if (!file) return;
  const valid = /\.(pdf|docx|txt)$/i.test(file.name);
  if (!valid) { state.upload.error = "仅支持 PDF、DOCX、TXT 文件。"; state.upload.step = "select"; renderModal(); return; }
  if (file.size > 5 * 1024 * 1024) { state.upload.error = "文件超过 5 MB，请压缩后重试。"; state.upload.step = "select"; renderModal(); return; }
  state.upload.file = { name: file.name, size: file.size };
  state.upload.error = "";
  state.upload.step = "ready";
  renderModal();
}

function beginParse() {
  if (!state.upload.file) return;
  const seq = ++state.upload.seq;
  state.upload.step = "parsing";
  state.upload.stepIndex = 0;
  renderModal();
  [450, 900, 1350].forEach((delay, index) => {
    window.setTimeout(() => {
      if (state.upload.seq !== seq || state.modal?.type !== "upload") return;
      state.upload.stepIndex = index + 1;
      renderModal();
    }, delay);
  });
  window.setTimeout(() => {
    if (state.upload.seq !== seq || state.modal?.type !== "upload") return;
    state.upload.stepIndex = PARSE_STEPS.length - 1;
    state.upload.parsedProfile = sampleProfile();
    state.upload.name = state.upload.file.name.replace(/\.[^.]+$/, "").slice(0, 80) || "导入的简历";
    state.upload.step = "review";
    renderModal();
  }, 1700);
}

function markResumeEdited() {
  const resume = activeResume();
  if (resume.status === "confirmed") resume.status = "draft";
  resume.dirty = true;
  resume.updatedAt = "刚刚";
}

function updateSkillsDom(container, value) {
  const next = renderSkillsField(
    FIELDS.basic.find((item) => item.key === "skills"),
    value,
    container.dataset.skillsGroup,
    Number(container.dataset.recordIndex || 0),
  );
  const wrapper = document.createElement("div");
  wrapper.innerHTML = next;
  container.replaceWith(wrapper.firstElementChild);
}

function addSkillFrom(container) {
  const input = $("[data-skill-custom]", container);
  const skill = input?.value.trim();
  if (!skill) return;
  const group = container.dataset.skillsGroup;
  const key = container.dataset.skillsKey;
  const index = Number(container.dataset.recordIndex || 0);
  const skills = splitSkills(getValue(group, key, index));
  if (!skills.includes(skill)) skills.push(skill);
  const value = skills.join("、");
  setValue(group, key, value, index);
  updateSkillsDom(container, value);
  updateChrome();
}

function refreshRail() {
  const rail = $(".field-rail");
  if (rail) rail.outerHTML = renderSidebar();
}

function createResumeFromProfile(profile, name, source, status = "review") {
  const resume = {
    id: `resume-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: name.trim() || "未命名简历",
    status,
    updatedAt: "刚刚",
    source,
    profile: structuredClone(profile),
    dirty: false,
  };
  state.resumes.unshift(resume);
  state.activeResumeId = resume.id;
  state.activeGroup = "basic";
  state.expanded = defaultExpanded(resume);
  return resume;
}

function duplicateResume(resume) {
  const copy = structuredClone(resume);
  copy.id = `resume-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  copy.name = `${resume.name} · 副本`.slice(0, 100);
  copy.status = "draft";
  copy.updatedAt = "刚刚";
  copy.source = `复制自 ${resume.name}`;
  copy.dirty = false;
  GROUPS.filter((group) => group.repeatable).forEach((group) => {
    copy.profile[group.id] = (copy.profile[group.id] || []).map((record, index) => ({ ...record, id: `${copy.id}-${group.id}-${index}` }));
  });
  const index = state.resumes.findIndex((item) => item.id === resume.id);
  state.resumes.splice(index + 1, 0, copy);
  state.activeResumeId = copy.id;
  state.activeGroup = "basic";
  state.expanded = defaultExpanded(copy);
  return copy;
}

document.addEventListener("click", (event) => {
  const target = event.target;
  const backdrop = target.closest("[data-modal-backdrop]");
  if (backdrop && target === backdrop) { closeModal(); return; }

  const selectTrigger = target.closest("[data-ui-select]");
  if (selectTrigger) {
    openUiSelect(selectTrigger);
    return;
  }

  const selectOption = target.closest("[data-select-option]");
  if (selectOption && activeSelect) {
    const trigger = activeSelect.trigger;
    const value = selectOption.dataset.optionValue || "";
    closeUiSelect();
    applyUiSelect(trigger, value);
    return;
  }

  if (state.resumeMenuOpen && !target.closest(".resume-switcher")) {
    state.resumeMenuOpen = false;
    refreshRail();
  }

  const advJump = target.closest("[data-adv-jump]");
  if (advJump) { jumpToModule(advJump.dataset.advJump); return; }
  const noteGo = target.closest("[data-note-go]");
  if (noteGo) { focusNote(noteGo.dataset.noteGo); return; }
  const notePin = target.closest("[data-note-pin]");
  if (notePin) { highlightAdvisorNote(notePin.dataset.notePin); return; }
  const noteDismiss = target.closest("[data-note-dismiss]");
  if (noteDismiss) {
    state.dismissedNotes = state.dismissedNotes || new Set();
    state.dismissedNotes.add(noteDismiss.dataset.noteDismiss);
    updateChrome();
    return;
  }

  const groupButton = target.closest("[data-group-id]");
  if (groupButton) {
    state.resumeMenuOpen = false;
    jumpToModule(groupButton.dataset.groupId);
    return;
  }

  const removeSkill = target.closest("[data-skill-remove]");
  if (removeSkill) {
    const container = removeSkill.closest(".skills-field");
    const group = container.dataset.skillsGroup;
    const key = container.dataset.skillsKey;
    const index = Number(container.dataset.recordIndex || 0);
    const next = splitSkills(getValue(group, key, index)).filter((skill) => skill !== removeSkill.dataset.skillRemove);
    const value = next.join("、");
    setValue(group, key, value, index);
    updateSkillsDom(container, value);
    updateChrome();
    return;
  }

  if (target.closest("[data-skill-add]")) {
    const container = target.closest(".skills-field");
    if (container) addSkillFrom(container);
    return;
  }

  const presentToggle = target.closest("[data-present-toggle]");
  if (presentToggle) {
    const dateField = presentToggle.closest(".date-field");
    const group = dateField.dataset.dateGroup;
    const key = dateField.dataset.dateKey;
    const index = Number(dateField.dataset.recordIndex || 0);
    const isPresent = getValue(group, key, index) === "至今";
    setValue(group, key, isPresent ? "" : "至今", index);
    refreshModule(group, true);
    return;
  }

  const actionEl = target.closest("[data-action]");
  if (!actionEl) return;
  const action = actionEl.dataset.action;

  if (action === "close-modal") { closeModal(); return; }
  if (action === "toggle-resume-menu") {
    state.resumeMenuOpen = !state.resumeMenuOpen;
    refreshRail();
    return;
  }
  if (action === "pick-resume") {
    setActiveResume(actionEl.dataset.resumeId);
    return;
  }
  if (action === "select-resume") {
    closeModal(true);
    setActiveResume(actionEl.dataset.resumeId);
    return;
  }
  if (action === "open-manager") {
    state.resumeMenuOpen = false;
    state.modal = { type: "manager" };
    renderModal();
    return;
  }
  if (action === "open-upload") {
    resetUpload();
    state.modal = { type: "upload" };
    renderModal();
    return;
  }
  if (action === "new-resume") {
    state.modal = { type: "new" };
    renderModal();
    return;
  }
  if (action === "rename-resume") {
    state.modal = { type: "rename", resumeId: actionEl.dataset.resumeId };
    renderModal();
    return;
  }
  if (action === "duplicate-resume") {
    const source = getResumeById(actionEl.dataset.resumeId);
    if (!source) return;
    const copy = duplicateResume(source);
    renderApp();
    state.modal = { type: "manager" };
    renderModal();
    showToast(`已复制为“${copy.name}”`);
    return;
  }
  if (action === "delete-resume") {
    state.modal = { type: "delete-resume", resumeId: actionEl.dataset.resumeId };
    renderModal();
    return;
  }
  if (action === "delete-record") {
    state.modal = { type: "delete-record", group: actionEl.dataset.group, recordId: actionEl.dataset.recordId };
    renderModal();
    return;
  }
  if (action === "toggle-record") {
    const id = actionEl.dataset.recordId;
    const card = actionEl.closest(".record-card");
    const next = !state.expanded.has(id);
    if (next) state.expanded.add(id); else state.expanded.delete(id);
    card.classList.toggle("expanded", next);
    actionEl.setAttribute("aria-expanded", String(next));
    actionEl.innerHTML = `${next ? "收起" : "编辑"}${icon("i-chevron-down", 14)}`;
    const body = $(".record-body", card);
    if (body) {
      body.setAttribute("aria-hidden", String(!next));
      body.inert = !next;
    }
    applyNoteMarkers();
    return;
  }
  if (action === "add-record") {
    const group = actionEl.dataset.group;
    const resume = activeResume();
    const record = emptyRecord(group);
    resume.profile[group].push(record);
    markResumeEdited();
    state.expanded.add(record.id);
    refreshModule(group, true);
    window.setTimeout(() => {
      const card = $(`[data-record-card="${record.id}"]`);
      card?.scrollIntoView({ block: "center" });
      $("[data-action='toggle-record']", card)?.focus({ preventScroll: true });
    }, 60);
    showToast(`已添加${GROUPS.find((item) => item.id === group)?.label || "记录"}记录`);
    return;
  }
  if (action === "confirm-delete-record") {
    const group = actionEl.dataset.group;
    const id = actionEl.dataset.recordId;
    const resume = activeResume();
    resume.profile[group] = (resume.profile[group] || []).filter((record) => record.id !== id);
    state.expanded.delete(id);
    markResumeEdited();
    closeModal(true);
    refreshModule(group, true);
    showToast("记录已删除");
    return;
  }
  if (action === "confirm-delete-resume") {
    if (state.resumes.length <= 1) { showToast("至少保留一份简历"); return; }
    const id = actionEl.dataset.resumeId;
    state.resumes = state.resumes.filter((resume) => resume.id !== id);
    if (state.activeResumeId === id) {
      state.activeResumeId = state.resumes[0].id;
      state.activeGroup = "basic";
    }
    state.modal = { type: "manager" };
    renderApp();
    renderModal();
    showToast("简历已删除");
    return;
  }
  if (action === "save-draft") {
    const resume = activeResume();
    resume.status = "draft";
    resume.dirty = false;
    resume.updatedAt = "刚刚";
    renderApp();
    showToast("已保存为草稿");
    return;
  }
  if (action === "confirm-resume") {
    const resume = activeResume();
    if (!String(resume.profile.basic.fullName || "").trim()) {
      state.activeGroup = "basic";
      renderApp();
      showToast("请先补充姓名并核对基本信息");
      return;
    }
    resume.status = "confirmed";
    resume.dirty = false;
    resume.updatedAt = "刚刚";
    state.activeResumeId = resume.id;
    renderApp();
    showToast("简历已确认，并设为当前简历");
    return;
  }
  if (action === "use-example-upload") {
    state.upload.file = { name: "林知夏_AI产品经理_校招简历.pdf", size: 486000 };
    state.upload.error = "";
    state.upload.step = "ready";
    renderModal();
    return;
  }
  if (action === "upload-reset") {
    resetUpload();
    renderModal();
    return;
  }
  if (action === "start-parse") {
    beginParse();
    return;
  }
  if (action === "confirm-import") {
    if (!state.upload.parsedProfile) return;
    const name = String($("#upload-resume-name")?.value || state.upload.name || "导入的简历").trim();
    const file = state.upload.file;
    const resume = createResumeFromProfile(state.upload.parsedProfile, name, `上传解析 · ${file?.name || "示例简历"}`);
    state.upload.seq += 1;
    state.modal = null;
    renderModal();
    renderApp();
    showToast("已生成待核对草稿，可逐项补充信息");
    return;
  }
});

document.addEventListener("input", (event) => {
  const target = event.target;
  if (target.matches("[data-field-key]") && target.tagName !== "SELECT") {
    const group = target.dataset.fieldGroup;
    const key = target.dataset.fieldKey;
    const index = Number(target.dataset.recordIndex || 0);
    setValue(group, key, target.value, index);
    updateChrome();
    return;
  }
  if (target.matches("[data-language-cert-custom]")) {
    const group = target.dataset.group || "languages";
    const index = Number(target.dataset.recordIndex || 0);
    setValue(group, "certificate", target.value, index);
    updateChrome();
    return;
  }
  if (target.matches("[data-upload-name]")) {
    state.upload.name = target.value;
  }
});

document.addEventListener("change", (event) => {
  const target = event.target;
  if (target.id === "resume-file-input") {
    prepareUpload(target.files?.[0]);
  }
});

document.addEventListener("submit", (event) => {
  if (event.target.id === "new-resume-form") {
    event.preventDefault();
    const name = String(new FormData(event.target).get("name") || "").trim();
    if (!name) return;
    const resume = createResumeFromProfile(emptyProfile(), name, "新建空白简历", "draft");
    state.modal = null;
    renderModal();
    renderApp();
    showToast(`已创建“${resume.name}”`);
    return;
  }
  if (event.target.id === "rename-resume-form") {
    event.preventDefault();
    const id = event.target.dataset.resumeId;
    const resume = getResumeById(id);
    const name = String(new FormData(event.target).get("name") || "").trim();
    if (!resume || !name) return;
    resume.name = name.slice(0, 100);
    resume.updatedAt = "刚刚";
    state.modal = { type: "manager" };
    renderApp();
    renderModal();
    showToast("简历名称已更新");
  }
});

document.addEventListener("keydown", (event) => {
  const selectTrigger = event.target.closest?.("[data-ui-select]");
  if (selectTrigger && event.key === "ArrowDown") {
    event.preventDefault();
    openUiSelect(selectTrigger);
    return;
  }
  if (event.key === "Escape") {
    if (state.modal) { closeModal(); return; }
    if (state.resumeMenuOpen) { state.resumeMenuOpen = false; refreshRail(); }
    return;
  }
  if (event.key === "Enter" && event.target.matches("[data-skill-custom]")) {
    event.preventDefault();
    const container = event.target.closest(".skills-field");
    if (container) addSkillFrom(container);
  }
});

document.addEventListener("dragover", (event) => {
  if (state.modal?.type !== "upload" || state.upload.step !== "select") return;
  const dropzone = event.target.closest("#upload-dropzone");
  if (!dropzone) return;
  event.preventDefault();
  dropzone.classList.add("is-dragging");
});

document.addEventListener("dragleave", (event) => {
  const dropzone = event.target.closest?.("#upload-dropzone");
  if (dropzone && !dropzone.contains(event.relatedTarget)) dropzone.classList.remove("is-dragging");
});

document.addEventListener("drop", (event) => {
  if (state.modal?.type !== "upload" || state.upload.step !== "select") return;
  const dropzone = event.target.closest("#upload-dropzone");
  if (!dropzone) return;
  event.preventDefault();
  dropzone.classList.remove("is-dragging");
  prepareUpload(event.dataTransfer?.files?.[0]);
});

renderApp();
