/** Build a deterministic, desensitized profile that populates every Web resume field. */
import type { Profile, RepeatableKey, Resume } from '@recruitment/contracts'
import { emptyProfile, emptyRecord } from '@recruitment/profile'

function seededRecord<T>(group: RepeatableKey, id: string, values: Record<string, unknown>): T {
  return { ...emptyRecord(group), id, ...values } as T
}

export function fullCoverageProfile(): Profile {
  const profile = emptyProfile()
  profile.basic = {
    ...profile.basic,
    fullName: '全字段测试候选人',
    gender: '女',
    phone: '13800000000',
    email: 'full-profile@example.invalid',
    idNumber: '110101199805120009',
    birthDate: '1998-05-12',
    maritalStatus: '未婚',
    height: '168',
    weight: '55.5',
    healthStatus: '无病史',
    nativePlace: { province: '江苏省', city: '南京市', district: '鼓楼区' },
    currentLocation: { province: '上海市', city: '上海市', district: '浦东新区' },
    ethnicity: '汉族',
    politicalStatus: '共青团员',
    targetPosition: 'AI 产品经理',
    targetLocations: '上海市、杭州市',
    currentAddress: '上海市浦东新区测试路 1 号',
    idType: '居民身份证',
    nationality: '中国',
    wechat: 'full_profile_mock',
    skills: '需求分析、用户研究、竞品分析、数据分析、SQL、Figma、Dify',
    hobbies: '跑步、摄影',
    emergencyContact: '测试联系人',
    emergencyPhone: '13900000000',
    emergencyRelationship: '母亲',
  }
  profile.education = [
    {
      start: '2015-09-01', end: '2019-06-30', school: '南京大学', college: '计算机科学与技术系',
      schoolLocation: { province: '江苏省', city: '南京市', district: '鼓楼区' }, level: '本科',
      academicDegree: '学士学位', degree: '本科', major: '计算机科学与技术', tutorName: '测试导师 A',
      isHighestDegree: '否', studyLength: '4年', schoolType: '985', courses: '数据结构、数据库系统、机器学习',
      researchDirection: '信息检索与用户行为分析',
    },
    {
      start: '2019-09-01', end: '2022-06-30', school: '复旦大学', college: '计算机科学技术学院',
      schoolLocation: { province: '上海市', city: '上海市', district: '杨浦区' }, level: '硕士',
      academicDegree: '硕士学位', degree: '硕士', major: '计算机应用技术', tutorName: '测试导师 B',
      isHighestDegree: '否', studyLength: '3年', schoolType: '985', courses: '自然语言处理、软件工程、数据分析',
      researchDirection: '招聘文本理解与信息抽取',
    },
    {
      start: '2022-09-01', end: '2025-06-30', school: '上海交通大学', college: '人工智能学院',
      schoolLocation: { province: '上海市', city: '上海市', district: '闵行区' }, level: '博士',
      academicDegree: '博士学位', degree: '博士', major: '人工智能', tutorName: '测试导师 C',
      isHighestDegree: '是', studyLength: '3年', schoolType: '985', courses: '智能体系统、人机交互、模型评测',
      researchDirection: '多模态信息检索与智能体评测',
    },
  ].map((variant, index) => seededRecord<Profile['education'][number]>('education', `fixture-education-${index + 1}`, {
    majorCategory: '计算机类', studyMode: '全日制统招', gpa: `${3.8 - index * 0.1}/4.0`,
    labLevel: ['国家级', '省部级', '校级'][index], laboratory: ['人工智能与数据科学实验室', '自然语言处理实验室', '智能体系统实验室'][index],
    ranking: ['前10%', '前15%', '前20%'][index], classRanking: ['前10%', '前15%', '前20%'][index],
    majorRanking: ['前20%', '前20%', '前30%'][index], ...variant,
  }))
  profile.work = [
    {
      start: '2018-07-01', end: '2019-08-31', organization: '示例数据科技有限公司', department: '产品部',
      industry: '互联网', location: '南京市', role: '产品助理', description: '1. 整理用户需求\n2. 维护产品文档\n完成需求台账和版本验收清单。',
    },
    {
      start: '2022-07-01', end: '2023-12-31', organization: '示例企业服务有限公司', department: '招聘产品部',
      industry: '企业服务', location: '杭州市', role: '产品经理', description: '1. 设计招聘流程\n2. 推动表单体验优化\n上线候选人资料结构化功能。',
    },
    {
      start: '2024-01-01', end: '2025-12-31', organization: '示例智能科技有限公司', department: '智能体产品部',
      industry: '人工智能', location: '上海市', role: 'AI 产品经理', description: '1. 负责招聘 Agent 产品规划\n2. 建立字段回读验收流程\n完成核心填写链路验证，并建立字段级验收指标。',
    },
  ].map((variant, index) => seededRecord<Profile['work'][number]>('work', `fixture-work-${index + 1}`, variant))
  profile.internships = [
    {
      start: '2017-07-01', end: '2017-09-30', organization: '示例消费科技有限公司', department: '用户研究部',
      industry: '消费互联网', location: '北京市', role: '用户研究实习生', description: '1. 执行访谈\n2. 整理用户画像',
    },
    {
      start: '2019-07-01', end: '2019-12-31', organization: '示例招聘科技有限公司', department: '产品部',
      industry: '招聘服务', location: '南京市', role: '产品实习生', description: '1. 梳理招聘表单字段\n2. 编写验收清单',
    },
    {
      start: '2021-03-01', end: '2021-08-31', organization: '示例云计算有限公司', department: 'AI 平台部',
      industry: '云计算', location: '上海市', role: 'AI 产品实习生', description: '1. 设计模型评测流程\n2. 输出产品需求文档',
    },
  ].map((variant, index) => seededRecord<Profile['internships'][number]>('internships', `fixture-internship-${index + 1}`, variant))
  profile.projects = [
    {
      start: '2020-03-01', end: '2020-08-31', name: '招聘信息聚合原型', role: '产品经理',
      description: '聚合招聘官网与 ATS 岗位信息的原型。\n完成 10 家企业来源验证。', responsibilities: '1. 设计来源台账\n2. 定义岗位去重规则',
      url: 'https://example.invalid/projects/job-discovery',
    },
    {
      start: '2022-02-01', end: '2022-09-30', name: '候选人资料解析工具', role: '产品负责人',
      description: '将 PDF 和 Word 简历解析为结构化资料的内部工具。\n覆盖教育、工作和项目等核心记录。', responsibilities: '1. 设计字段目录\n2. 建立解析准确率测试',
      url: 'https://example.invalid/projects/resume-parser',
    },
    {
      start: '2024-03-01', end: '2025-09-30', name: '智能简历填写助手', role: '产品负责人',
      description: '面向招聘申请表单的自动填写与字段回读工具。\n完成 Web、服务端和浏览器插件三端 Demo。', responsibilities: '1. 设计 PageSnapshot 到 FillPlan 流程\n2. 建立字段覆盖率口径',
      url: 'https://example.invalid/projects/recruitment-agent',
    },
  ].map((variant, index) => seededRecord<Profile['projects'][number]>('projects', `fixture-project-${index + 1}`, variant))
  profile.campusActivities = [
    {
      start: '2016-09-01', end: '2017-06-30', name: '校园产品兴趣小组', organization: '南京大学学生会',
      role: '组织者', description: '组织产品拆解和用户体验分享。\n完成 4 场校园分享。',
    },
    {
      start: '2019-09-01', end: '2020-08-31', name: '人工智能产品实践社', organization: '复旦大学计算机科学技术学院',
      role: '项目负责人', description: '组织 AI 产品案例分析和原型工作坊。\n完成 5 场工作坊。',
    },
    {
      start: '2022-09-01', end: '2023-06-30', name: '人机交互研究小组', organization: '上海交通大学人工智能学院',
      role: '研究助理', description: '协助开展智能体交互实验和用户访谈。\n形成 2 份实验报告。',
    },
  ].map((variant, index) => seededRecord<Profile['campusActivities'][number]>('campusActivities', `fixture-campus-${index + 1}`, variant))
  profile.papers = [
    {
      title: '招聘表单字段分类方法研究（测试论文一）', authorOrder: '第一作者', publishedAt: '2023-11-15',
      venue: '测试信息管理会议', submissionChannel: 'ACL', influenceFactor: '3.512', isCoreJournal: '否', details: '研究招聘表单字段分类和映射规则。',
    },
    {
      title: '候选人资料结构化评测（测试论文二）', authorOrder: '第二作者', publishedAt: '2024-12-20',
      venue: '测试数据工程期刊', submissionChannel: '测试数据工程期刊', influenceFactor: '1.208', isCoreJournal: '是', details: '研究简历解析质量和字段回读指标。',
    },
    {
      title: '面向招聘表单的字段映射评测方法（测试论文三）', authorOrder: '通讯作者', publishedAt: '2025-06-18',
      venue: '测试人工智能会议', submissionChannel: 'CVPR', influenceFactor: '2.4', isCoreJournal: '是', details: '用于验证论文发表日期、字段映射和自动化填写回读。',
    },
  ].map((variant, index) => seededRecord<Profile['papers'][number]>('papers', `fixture-paper-${index + 1}`, variant))
  profile.patents = [
    {
      type: '实用新型专利', name: '一种招聘页面字段采集装置（测试）', registrationNumber: 'CN2023TEST0001',
      registrationDate: '2023-08-15', inventorOrder: '第二发明人', summary: '采集招聘页面字段结构和控件类型。',
    },
    {
      type: '软件著作权（软著）', name: '智能简历解析软件（测试）', registrationNumber: '2024SRTEST001',
      registrationDate: '2024-09-20', inventorOrder: '第一发明人', summary: '将简历文本解析为结构化候选人资料。',
    },
    {
      type: '发明专利', name: '一种招聘表单字段回读方法（测试）', registrationNumber: 'CN2025TEST0001',
      registrationDate: '2025-05-06', inventorOrder: '第一发明人', summary: '通过结构化页面快照、填写计划和逐字段回读校验表单结果。',
    },
  ].map((variant, index) => seededRecord<Profile['patents'][number]>('patents', `fixture-patent-${index + 1}`, variant))
  profile.certificates = [
    {
      type: '计算机与信息技术', name: '全国计算机等级考试二级（测试）', number: 'NCRE-TEST-001',
      issuer: '测试考试机构', issuedAt: '2018-03-20', validUntil: '2028-03-19', description: '验证证书编号、机构、日期和有效期。',
    },
    {
      type: '职业资格', name: '产品经理能力认证（测试）', number: 'CERT-TEST-002',
      issuer: '测试认证机构', issuedAt: '2022-04-03', validUntil: '2027-04-02', description: '验证职业资格类证书字段。',
    },
    {
      type: '行业认证', name: 'AI 产品经理认证（测试）', number: 'AI-PM-TEST-003',
      issuer: '测试行业协会', issuedAt: '2025-04-03', validUntil: '2028-04-02', description: '验证行业认证类证书字段。',
    },
  ].map((variant, index) => seededRecord<Profile['certificates'][number]>('certificates', `fixture-certificate-${index + 1}`, variant))
  profile.languages = [
    {
      name: '英语', proficiency: '熟练', listeningSpeaking: '良好', readingWriting: '熟练',
      certificate: 'CET-6', certificateDate: '2021-12', score: '580',
    },
    {
      name: '日语', proficiency: '良好', listeningSpeaking: '良好', readingWriting: '熟练',
      certificate: 'JLPT N2', certificateDate: '2023-07', score: '145',
    },
    {
      name: '法语', proficiency: '一般', listeningSpeaking: '一般', readingWriting: '良好',
      certificate: 'DELF B1', certificateDate: '2024-12', score: '72',
    },
  ].map((variant, index) => seededRecord<Profile['languages'][number]>('languages', `fixture-language-${index + 1}`, variant))
  profile.portfolio = [
    {
      name: '招聘产品需求案例集（测试）', url: 'https://example.invalid/portfolio/recruiting-product',
      fileName: 'recruiting-product-portfolio.pdf', fileType: 'application/pdf', fileSize: 524288,
    },
    {
      name: '简历解析评测案例（测试）', url: 'https://example.invalid/portfolio/resume-parser',
      fileName: 'resume-parser-case.pdf', fileType: 'application/pdf', fileSize: 786432,
    },
    {
      name: 'AI 产品案例集（测试）', url: 'https://example.invalid/portfolio/ai-product',
      fileName: 'ai-product-portfolio.pdf', fileType: 'application/pdf', fileSize: 1048576,
    },
  ].map((variant, index) => seededRecord<Profile['portfolio'][number]>('portfolio', `fixture-portfolio-${index + 1}`, variant))
  profile.awards = [
    {
      type: '奖学金', name: '校级优秀学生奖学金（测试）', date: '2017-10-15', level: '校级',
      description: '用于验证奖学金类型和级别字段。',
    },
    {
      type: '荣誉称号', name: '省级优秀毕业生（测试）', date: '2022-06-20', level: '省级',
      description: '用于验证荣誉称号类型和级别字段。',
    },
    {
      type: '竞赛奖项', name: '全国大学生产品创新大赛一等奖（测试）', date: '2024-11-15', level: '国家级',
      description: '以招聘表单自动填写 Agent 项目参赛。',
    },
  ].map((variant, index) => seededRecord<Profile['awards'][number]>('awards', `fixture-award-${index + 1}`, variant))
  profile.selfEvaluation = '具备 AI 产品设计、招聘场景研究和 Agent 评测经验，能够将复杂流程拆解为可验证的产品方案。'
  return profile
}

export function fullCoverageResume(): Resume {
  return {
    id: 'fixture-full-profile',
    name: '全字段自动化验收 · 脱敏 Mock',
    profile: fullCoverageProfile(),
    revision: 1,
    updatedAt: '2026-12-03T00:00:00.000Z',
  }
}

export function fullCoverageBackup() {
  return {
    schemaVersion: 1 as const,
    exportedAt: '2026-12-03T00:00:00.000Z',
    resumes: [fullCoverageResume()],
    activeResumeId: 'fixture-full-profile',
  }
}
