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
    idNumber: '11010119980512000X',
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
  profile.education = [seededRecord<Profile['education'][number]>('education', 'fixture-education-1', {
    start: '2019-09-01',
    end: '2023-06-30',
    school: '南京大学',
    college: '计算机科学与技术系',
    schoolLocation: { province: '江苏省', city: '南京市', district: '鼓楼区' },
    level: '本科',
    academicDegree: '学士学位',
    degree: '本科',
    major: '计算机科学与技术',
    majorCategory: '计算机类',
    tutorName: '测试导师',
    studyMode: '全日制统招',
    isHighestDegree: '是',
    gpa: '3.8/4.0',
    ranking: '前10%',
    classRanking: '前10%',
    majorRanking: '前20%',
    studyLength: '4年',
    schoolType: '985',
    courses: '数据结构、数据库系统、机器学习',
    researchDirection: '多模态信息检索与智能体评测',
  })]
  profile.work = [seededRecord<Profile['work'][number]>('work', 'fixture-work-1', {
    start: '2023-07-01',
    end: '2025-12-31',
    organization: '示例智能科技有限公司',
    department: '智能体产品部',
    industry: '互联网',
    location: '上海市',
    role: 'AI 产品经理',
    description: '1. 负责招聘 Agent 的需求分析与产品规划\n2. 设计字段映射、填写计划和逐字段回读流程',
    achievements: '完成核心填写链路验证，并建立字段级验收指标。',
  })]
  profile.internships = [seededRecord<Profile['internships'][number]>('internships', 'fixture-internship-1', {
    start: '2022-07-01',
    end: '2022-10-31',
    organization: '示例招聘科技有限公司',
    department: '产品部',
    industry: '企业服务',
    location: '南京市',
    role: '产品实习生',
    description: '1. 梳理招聘表单字段\n2. 编写用户流程和验收清单',
  })]
  profile.projects = [seededRecord<Profile['projects'][number]>('projects', 'fixture-project-1', {
    start: '2024-03-01',
    end: '2024-10-31',
    name: '智能简历填写助手',
    role: '产品负责人',
    description: '面向招聘申请表单的自动填写与字段回读工具。',
    responsibilities: '1. 设计 PageSnapshot 到 FillPlan 的产品流程\n2. 建立字段覆盖率和失败原因口径',
    achievements: '完成 Web、服务端和浏览器插件三端 Demo。',
    url: 'https://example.invalid/projects/recruitment-agent',
  })]
  profile.campusActivities = [seededRecord<Profile['campusActivities'][number]>('campusActivities', 'fixture-campus-1', {
    start: '2020-09-01',
    end: '2021-06-30',
    name: '人工智能产品实践社',
    organization: '南京大学计算机科学与技术系',
    role: '社长',
    description: '组织 AI 产品案例分析、原型工作坊和校园分享活动。',
    achievements: '完成 6 场工作坊，形成 3 份公开案例。',
  })]
  profile.papers = [seededRecord<Profile['papers'][number]>('papers', 'fixture-paper-1', {
    title: '面向招聘表单的字段映射评测方法（测试论文）',
    authorOrder: '第一作者',
    publishedAt: '2025-06',
    venue: '测试学术会议',
    isCoreJournal: '是',
    details: '用于验证 Web 月份字段、论文字段映射和自动化填写回读。',
  })]
  profile.patents = [seededRecord<Profile['patents'][number]>('patents', 'fixture-patent-1', {
    type: '发明专利',
    name: '一种招聘表单字段回读方法（测试专利）',
    registrationNumber: 'CN2025TEST0001',
    registrationDate: '2025-05-06',
    inventorOrder: '第一发明人',
    summary: '通过结构化页面快照、填写计划和逐字段回读校验表单结果。',
  })]
  profile.certificates = [seededRecord<Profile['certificates'][number]>('certificates', 'fixture-certificate-1', {
    type: '职业资格',
    name: '产品经理能力认证（测试）',
    number: 'CERT-TEST-001',
    issuer: '测试认证机构',
    issuedAt: '2025-04-03',
    validUntil: '2028-04-02',
    description: '用于验收证书类型、编号、机构、日期和有效期字段。',
  })]
  profile.languages = [seededRecord<Profile['languages'][number]>('languages', 'fixture-language-1', {
    name: '英语',
    proficiency: '熟练',
    listeningSpeaking: '良好',
    readingWriting: '熟练',
    certificate: 'CET-6',
    certificateDate: '2024-12',
    score: '580',
  })]
  profile.portfolio = [seededRecord<Profile['portfolio'][number]>('portfolio', 'fixture-portfolio-1', {
    name: 'AI 产品案例集（测试）',
    url: 'https://example.invalid/portfolio/ai-product',
    fileName: 'ai-product-portfolio.pdf',
    fileType: 'application/pdf',
    fileSize: 1048576,
  })]
  profile.awards = [seededRecord<Profile['awards'][number]>('awards', 'fixture-award-1', {
    type: '竞赛奖项',
    name: '全国大学生产品创新大赛一等奖（测试）',
    date: '2024-11-15',
    level: '国家级',
    description: '以招聘表单自动填写 Agent 项目参赛。',
  })]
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
