/** Build a deterministic, realistic profile that populates every Web resume field. */
import type { Profile, RepeatableKey, Resume } from '@recruitment/contracts'
import { emptyProfile, emptyRecord } from '@recruitment/profile'

function seededRecord<T>(group: RepeatableKey, id: string, values: Record<string, unknown>): T {
  return { ...emptyRecord(group), id, ...values } as T
}

export function fullCoverageProfile(): Profile {
  const profile = emptyProfile()
  profile.basic = {
    ...profile.basic,
    fullName: '林知夏',
    gender: '女',
    phone: '13800138000',
    email: 'lin.zhixia@example.com',
    idNumber: '110101199805120623',
    birthDate: '1998-05-12',
    maritalStatus: '未婚',
    height: '168',
    weight: '55.5',
    healthStatus: '健康',
    nativePlace: { province: '江苏省', city: '南京市', district: '鼓楼区' },
    currentLocation: { province: '上海市', city: '上海市', district: '杨浦区' },
    ethnicity: '汉族',
    politicalStatus: '共青团员',
    targetPosition: 'AI 产品经理',
    targetLocations: '上海、杭州、北京',
    currentAddress: '上海市杨浦区国定路 335 号 2 号楼',
    idType: '居民身份证',
    nationality: '中国',
    wechat: 'zhixia_lin2026',
    skills: '需求分析、用户研究、竞品分析、数据分析、SQL、Figma、Axure、Dify、Coze、Prompt Engineering、A/B 实验',
    hobbies: '长跑、城市摄影、产品拆解、开源社区分享',
    emergencyContact: '林建国',
    emergencyPhone: '13900139000',
    emergencyRelationship: '父亲',
  }
  profile.education = [
    {
      start: '2015-09-01', end: '2019-06-30', school: '南京大学', college: '计算机科学与技术系',
      schoolLocation: { province: '江苏省', city: '南京市', district: '鼓楼区' }, level: '本科',
      academicDegree: '学士学位', degree: '本科', major: '计算机科学与技术', tutorName: '周启明',
      isHighestDegree: '否', studyLength: '4年', schoolType: '985',
      courses: '数据结构、数据库系统、操作系统、计算机网络、机器学习、软件工程',
      researchDirection: '信息检索、用户行为分析与智能推荐',
    },
    {
      start: '2019-09-01', end: '2022-06-30', school: '复旦大学', college: '计算机科学技术学院',
      schoolLocation: { province: '上海市', city: '上海市', district: '杨浦区' }, level: '硕士',
      academicDegree: '硕士学位', degree: '硕士', major: '计算机应用技术', tutorName: '顾文清',
      isHighestDegree: '否', studyLength: '3年', schoolType: '985',
      courses: '自然语言处理、信息抽取、数据挖掘、人机交互、软件工程',
      researchDirection: '招聘文本理解与结构化信息抽取',
    },
    {
      start: '2022-09-01', end: '2025-06-30', school: '上海交通大学', college: '人工智能学院',
      schoolLocation: { province: '上海市', city: '上海市', district: '闵行区' }, level: '博士',
      academicDegree: '博士学位', degree: '博士', major: '人工智能', tutorName: '沈知远',
      isHighestDegree: '是', studyLength: '3年', schoolType: '985',
      courses: '智能体系统、多模态学习、人机交互、模型评估、产品创新管理',
      researchDirection: '多模态信息检索与智能体任务规划',
    },
  ].map((variant, index) => seededRecord<Profile['education'][number]>('education', `education-${index + 1}`, {
    majorCategory: '计算机类', studyMode: '全日制统招',
    gpa: ['3.82/4.0', '3.76/4.0', '3.88/4.0'][index],
    labLevel: ['国家级', '省部级', '国家级'][index],
    laboratory: ['计算机软件新技术国家重点实验室', '上海市智能信息处理重点实验室', '人工智能与多模态交互实验室'][index],
    ranking: ['前10%', '前15%', '前5%'][index],
    classRanking: ['前10%', '前15%', '前5%'][index],
    majorRanking: ['前15%', '前20%', '前10%'][index],
    postgraduateRecommendation: ['否', '是', '否'][index],
    priorAssociateDegree: '否',
    overseasDeparture: '是',
    offlineStudy: '是',
    offlineStudyDuration: ['1-6个月', '7-12个月', '一年以上'][index],
    ...variant,
  }))
  profile.work = [
    {
      start: '2018-07-01', end: '2019-06-30', organization: '南京云枢数据科技有限公司', department: '产品部',
      industry: '互联网', location: '南京市', role: '产品助理',
      description: '1. 负责运营后台的需求调研，访谈 18 位运营与客服人员，梳理工单分配、进度追踪和数据看板共 32 项需求。\n2. 使用 Axure 和 Figma 输出交互原型与 PRD，组织产品、研发和运营评审，推动 3 个版本按期上线。\n3. 维护需求池和版本上线清单，建立缺陷分级、验收口径与回读流程，跟进 46 个问题直至关闭。',
      achievements: '上线后工单平均处理时长由 26 分钟降至 14 分钟，运营周报整理时间减少约 60%；沉淀 1 套后台需求模板和上线检查清单。',
    },
    {
      start: '2022-07-01', end: '2023-12-31', organization: '杭州青禾企业服务有限公司', department: '招聘产品部',
      industry: '企业服务', location: '杭州市', role: '产品经理',
      description: '1. 负责企业招聘管理系统的候选人档案与面试协同模块，覆盖简历解析、字段映射、候选人筛选和面试反馈全流程。\n2. 访谈 12 家企业 HR 与 30 位校招候选人，重构 48 个高频表单字段的填写顺序、校验提示和异常反馈。\n3. 与算法团队统一结构化字段准确率口径，搭建 600 份脱敏简历的评估集，并推动每周 Badcase 复盘。',
      achievements: '候选人资料完整率由 72% 提升到 91%，单份简历补录时长下降 38%；面试日程自动聚合功能覆盖 80% 活跃客户。',
    },
    {
      start: '2024-01-01', end: '2025-12-31', organization: '上海星澜智能科技有限公司', department: '智能体产品部',
      industry: '人工智能', location: '上海市', role: 'AI 产品经理',
      description: '1. 负责招聘场景 AI 助手的产品规划，拆解岗位发现、页面理解、答案生成、控件执行和逐字段回读链路。\n2. 设计页面快照、字段计划和回读机制，定义字段识别率、映射准确率、写入成功率和人工未解决率等核心指标。\n3. 协同算法与工程团队建立脱敏数据集、灰度发布和问题分级流程，按周复盘失败类型并推动通用能力迭代。',
      achievements: '完成 6 家招聘平台的端到端流程落地，核心字段写入与回读准确率提升至 96%；人工补填率下降 35%，形成统一的表单适配规范和上线检查清单。',
    },
  ].map((variant, index) => seededRecord<Profile['work'][number]>('work', `work-${index + 1}`, variant))
  profile.internships = [
    {
      start: '2017-07-01', end: '2017-09-30', organization: '北京微光消费科技有限公司', department: '用户研究部',
      industry: '消费互联网', location: '北京市', role: '用户研究实习生',
      description: '1. 参与校园消费产品的用户研究项目，完成 16 场一对一访谈和 2 场焦点小组，整理 120 余条用户反馈。\n2. 使用 Excel 和 SPSS 对问卷数据进行交叉分析，输出用户分群、使用路径和流失原因报告。\n3. 将研究结论转成 18 项产品改进建议，配合产品经理完成原型评审和后续回访。',
      achievements: '访谈洞察被纳入新版本需求池，其中 7 项进入当季迭代；用户分层模型帮助运营团队将召回活动转化率提升 12%。',
    },
    {
      start: '2019-07-01', end: '2019-12-31', organization: '南京简程招聘服务有限公司', department: '产品部',
      industry: '招聘服务', location: '南京市', role: '产品实习生',
      description: '1. 梳理校招网申表单的 86 个字段和 14 类控件，整理必填规则、值域、联动条件和常见校验错误。\n2. 协助设计候选人资料库的字段目录与去重规则，输出字段映射表和后台管理原型。\n3. 跟进 3 家客户的上线反馈，整理问题清单并推动研发修复 27 个高频体验问题。',
      achievements: '整理出 1 套可复用的网申字段字典，将新客户表单配置周期从 5 天缩短到 2 天；客户侧表单退单率下降 18%。',
    },
    {
      start: '2021-03-01', end: '2021-08-31', organization: '上海云帆智能科技有限公司', department: 'AI 平台部',
      industry: '云计算', location: '上海市', role: 'AI 产品实习生',
      description: '1. 参与大模型问答产品的需求分析，设计 30 个高频业务场景的提示词模板和结果评估标准。\n2. 搭建包含 240 条问题的业务评估集，组织产品、算法和交付团队进行盲评与错误归因。\n3. 使用 SQL 和 Python 分析线上调用日志，定位长文本截断、引用不准确和多轮上下文丢失等问题。',
      achievements: '推动 4 类核心错误下降 31%，形成首版提示词规范和模型效果周报；优秀实习项目转为正式合作项目。',
    },
  ].map((variant, index) => seededRecord<Profile['internships'][number]>('internships', `internship-${index + 1}`, variant))
  profile.projects = [
    {
      start: '2020-03-01', end: '2020-08-31', name: '招聘信息聚合与岗位发现平台', role: '产品经理',
      description: '面向校招求职者的岗位发现工具，聚合企业官网、校园招聘页和主流 ATS 的公开招聘信息。项目重点解决岗位来源分散、重复发布、截止时间难判断和原始链接缺失等问题，并为后续字段标准化与岗位推荐预留统一结构。',
      responsibilities: '1. 设计来源台账、岗位标准化字段和去重规则，覆盖公司、岗位、地点、批次、截止时间和原始链接。\n2. 定义采集、清洗、校验和刷新流程，使用 SQL 与轻量脚本完成首批 10 家企业来源的可用性分析。\n3. 设计岗位搜索、筛选和来源可信度提示，输出高保真原型与完整 PRD。',
      achievements: '完成 10 家企业、3 类招聘来源的字段差异分析；原型在课程项目评审中获得优秀，岗位信息整理效率提升约 70%。',
      url: 'https://linzhixia.example.com/projects/job-discovery',
    },
    {
      start: '2022-02-01', end: '2022-09-30', name: '候选人资料解析与字段映射工具', role: '产品负责人',
      description: '将 PDF、Word 等格式的候选人简历解析为结构化资料，并映射到统一字段目录，服务于招聘表单自动填充和人工核对。项目覆盖多格式文本提取、重复记录拆分、字段冲突处理和来源定位，帮助用户快速建立可复用的正式简历资料。',
      responsibilities: '1. 设计教育、工作、实习、项目、论文、证书等 11 类记录的统一数据结构和字段目录。\n2. 定义解析准确率、字段召回率、冲突处理和人工修订口径，搭建 300 份脱敏简历样本集。\n3. 设计逐字段高亮、来源定位和批量确认流程，减少用户反复比对原文的时间。',
      achievements: '核心字段召回率达到 92%，字段映射错误率下降 28%；人工核对一份简历的平均时间从 9 分钟缩短到 4 分钟。',
      url: 'https://linzhixia.example.com/projects/resume-parser',
    },
    {
      start: '2024-03-01', end: '2025-09-30', name: '智能简历填写助手', role: '产品负责人',
      description: '面向招聘申请表单的智能填写工具，通过浏览器插件读取页面结构、生成填写计划、执行控件写入并逐字段回读确认。项目覆盖信息识别、资料映射、控件适配、失败恢复和人工兜底，目标是降低重复录入成本并保证填写结果可核对。',
      responsibilities: '1. 设计页面快照、页面模型、填写计划和逐字段结果的完整流程，明确插件与服务端的职责边界。\n2. 定义字段识别、资料映射、写入成功、回读一致和人工未解决率等指标，搭建脱敏页面样本库。\n3. 协调 Web、服务端和插件三端协作，建立通用控件适配规范、失败分层和版本发布流程。',
      achievements: '核心页面场景的字段回读一致率达到 96%，人工补填率下降 35%；形成覆盖原生表单和主流 ATS 的适配规范与检查清单。',
      url: 'https://linzhixia.example.com/projects/recruitment-agent',
    },
  ].map((variant, index) => seededRecord<Profile['projects'][number]>('projects', `project-${index + 1}`, variant))
  profile.campusActivities = [
    {
      start: '2016-09-01', end: '2017-06-30', name: '校园产品实践小组', organization: '南京大学学生会',
      role: '组织者',
      description: '1. 发起校园产品拆解与用户体验分享活动，制定学期主题和嘉宾邀请计划。\n2. 组织 4 场产品案例分享和 2 次原型工作坊，协调场地、物料、宣传和现场记录。\n3. 汇总参与者反馈并迭代活动形式，建立资料归档和新人交接流程。',
      achievements: '累计吸引 260 余人次参与，满意度达到 4.7/5；活动资料被学院创新实践项目作为参考模板。',
    },
    {
      start: '2019-09-01', end: '2020-08-31', name: '人工智能产品实践社', organization: '复旦大学计算机科学技术学院',
      role: '项目负责人',
      description: '1. 组织 AI 产品案例分析和原型工作坊，围绕搜索、推荐、问答和自动化工具设计实践课题。\n2. 带领 6 人小组完成需求调研、竞品分析、原型设计和用户访谈，形成完整项目报告。\n3. 建立跨专业组队机制和导师反馈流程，推动社团活动与课程项目结合。',
      achievements: '完成 5 场工作坊，覆盖 180 余名学生；2 个小组项目进入学院创新项目孵化名单。',
    },
    {
      start: '2022-09-01', end: '2023-06-30', name: '人机交互研究小组', organization: '上海交通大学人工智能学院',
      role: '研究助理',
      description: '1. 参与智能体交互实验设计，负责招募被试、设计任务脚本和执行实验流程。\n2. 整理用户访谈、操作日志和主观评价数据，使用 Python 与 SPSS 完成描述性统计和主题分析。\n3. 撰写实验报告和论文初稿，维护实验材料、知情同意和数据脱敏规范。',
      achievements: '完成 42 名被试的实验和数据清洗，整理 12 个高频交互问题；相关结论被 1 篇会议论文采用。',
    },
  ].map((variant, index) => seededRecord<Profile['campusActivities'][number]>('campusActivities', `campus-${index + 1}`, variant))
  profile.papers = [
    {
      title: 'Field-Aware Candidate Profile Extraction with Retrieval-Augmented Large Language Models', authorOrder: '第一作者', publishedAt: '2023-11-15',
      venue: 'Proceedings of ACL 2023', submissionChannel: 'ACL', influenceFactor: '3.512', isCoreJournal: '否',
      details: '围绕招聘简历与网申表单之间的字段差异，提出检索增强的字段抽取与映射方法，并在多行业脱敏样本上比较准确率与失败类型。',
    },
    {
      title: 'Evaluating Structured Resume Parsing under Realistic Recruitment Forms', authorOrder: '第二作者', publishedAt: '2024-12-20',
      venue: 'ACM Transactions on Information Systems', submissionChannel: 'ACM TOIS', influenceFactor: '5.400', isCoreJournal: '是',
      details: '构建覆盖教育、工作、项目和语言能力的结构化简历评估集，分析长文本、跨段落记录和值域冲突对解析质量的影响。',
    },
    {
      title: 'Human-in-the-Loop Verification for Web Form Autofill', authorOrder: '通讯作者', publishedAt: '2025-06-18',
      venue: 'Proceedings of The Web Conference 2025', submissionChannel: 'WWW', influenceFactor: '4.800', isCoreJournal: '否',
      details: '研究表单自动填充中的逐字段回读与人工确认流程，比较不同错误提示和恢复策略对填写准确率与用户负担的影响。',
    },
  ].map((variant, index) => seededRecord<Profile['papers'][number]>('papers', `paper-${index + 1}`, variant))
  profile.patents = [
    {
      type: '实用新型专利', name: '一种招聘页面字段结构采集装置', registrationNumber: 'CN202321486791.6',
      registrationDate: '2023-08-15', inventorOrder: '第二发明人',
      summary: '通过页面节点、标签语义和控件属性生成结构化字段快照，为后续字段映射和填写计划提供输入。',
    },
    {
      type: '软件著作权（软著）', name: '智能简历解析与字段映射软件', registrationNumber: '2024SR1264581',
      registrationDate: '2024-09-20', inventorOrder: '第一发明人',
      summary: '支持多格式简历解析、重复记录拆分、字段目录映射和人工核对，输出结构化候选人资料。',
    },
    {
      type: '发明专利', name: '一种表单字段回读校验方法及系统', registrationNumber: 'CN202510684213.7',
      registrationDate: '2025-05-06', inventorOrder: '第一发明人',
      summary: '基于结构化页面快照生成填写计划，在控件写入后重新读取页面值并比对目标值，记录失败原因和恢复结果。',
    },
  ].map((variant, index) => seededRecord<Profile['patents'][number]>('patents', `patent-${index + 1}`, variant))
  profile.certificates = [
    {
      type: '计算机与信息技术', name: '全国计算机等级考试二级（C++）', number: 'NCRE-3201022018030021',
      issuer: '教育部教育考试院', issuedAt: '2018-03-20', validUntil: '2028-03-19',
      description: '掌握 C++ 程序设计、数据结构、面向对象和基础算法，能够完成命令行程序设计与调试。',
    },
    {
      type: '职业资格', name: '信息系统项目管理师（高级）', number: '2022330101240087',
      issuer: '人力资源和社会保障部、工业和信息化部', issuedAt: '2022-04-03', validUntil: '2027-04-02',
      description: '覆盖项目立项、进度、成本、质量、风险和采购管理，具备大型信息系统项目全生命周期管理能力。',
    },
    {
      type: '行业认证', name: 'NPDP 产品经理国际资格认证', number: 'NPDP-CN-2025-04831',
      issuer: '中国国际人才交流基金会', issuedAt: '2025-04-03', validUntil: '2028-04-02',
      description: '系统学习新产品开发与管理方法，覆盖产品战略、组合管理、市场研究、创新流程和跨团队协作。',
    },
  ].map((variant, index) => seededRecord<Profile['certificates'][number]>('certificates', `certificate-${index + 1}`, variant))
  profile.languages = [
    {
      name: '英语', proficiency: '熟练', listeningSpeaking: '熟练', readingWriting: '熟练',
      certificate: 'CET-6', certificateDate: '2021-12', score: '586',
      translationExperience: '1-3年该语言相关的笔译经验', interpretationExperience: '1年以下该语言相关的口译经验',
      overseasExperience: '无该语言相关国家或地区的留学/生活经历',
    },
    {
      name: '日语', proficiency: '良好', listeningSpeaking: '良好', readingWriting: '熟练',
      certificate: 'JLPT N2', certificateDate: '2023-07', score: '148',
      translationExperience: '无该语言相关的笔译经验', interpretationExperience: '无该语言相关的口译经验',
      overseasExperience: '1年以下该语言相关国家或地区的留学/生活经历',
    },
    {
      name: '法语', proficiency: '一般', listeningSpeaking: '一般', readingWriting: '良好',
      certificate: 'DELF B1', certificateDate: '2024-12', score: '76',
      translationExperience: '无该语言相关的笔译经验', interpretationExperience: '无该语言相关的口译经验',
      overseasExperience: '无该语言相关国家或地区的留学/生活经历',
    },
  ].map((variant, index) => seededRecord<Profile['languages'][number]>('languages', `language-${index + 1}`, variant))
  profile.portfolio = [
    {
      name: '招聘产品需求与原型案例集', url: 'https://linzhixia.example.com/portfolio/recruiting-product',
      fileName: 'recruiting-product-portfolio.pdf', fileType: 'application/pdf', fileSize: 524288,
    },
    {
      name: '简历解析与字段映射案例', url: 'https://linzhixia.example.com/portfolio/resume-parser',
      fileName: 'resume-parser-case.pdf', fileType: 'application/pdf', fileSize: 786432,
    },
    {
      name: 'AI 产品与表单填写案例集', url: 'https://linzhixia.example.com/portfolio/ai-product',
      fileName: 'ai-product-portfolio.pdf', fileType: 'application/pdf', fileSize: 1048576,
    },
  ].map((variant, index) => seededRecord<Profile['portfolio'][number]>('portfolio', `portfolio-${index + 1}`, variant))
  profile.awards = [
    {
      type: '奖学金', name: '研究生国家奖学金', date: '2021-10-15', level: '国家级',
      description: '硕士阶段综合测评排名前 5%，在信息抽取与招聘产品研究方向完成 2 篇论文和 1 项软件著作权。',
    },
    {
      type: '荣誉称号', name: '上海市优秀毕业生', date: '2022-06-20', level: '省级',
      description: '硕士阶段学业成绩、科研产出与社会实践综合表现突出，获学院推荐并获评上海市优秀毕业生。',
    },
    {
      type: '竞赛奖项', name: '全国大学生产品创新大赛一等奖', date: '2024-11-15', level: '国家级',
      description: '负责 AI 招聘助手的需求分析、业务流程和原型设计，带领 4 人团队完成方案路演，从 120 支队伍中获全国一等奖。',
    },
  ].map((variant, index) => seededRecord<Profile['awards'][number]>('awards', `award-${index + 1}`, variant))
  profile.selfEvaluation = '具备计算机与人工智能复合背景，能够从用户研究、业务建模到原型设计和数据复盘完整推进产品。熟悉招聘、企业服务和 AI Agent 场景，擅长把复杂流程拆成清晰的状态机、字段规则和可衡量指标。有 Web、服务端与浏览器插件协作经验，重视边界设计、失败恢复和上线质量，能够快速与算法、研发、设计和业务团队达成一致。'
  return profile
}

export function fullCoverageResume(): Resume {
  return {
    id: 'resume-lin-zhixia-ai-pm',
    name: '林知夏｜AI 产品经理',
    profile: fullCoverageProfile(),
    revision: 1,
    updatedAt: '2026-12-16T00:00:00.000Z',
  }
}

export function fullCoverageBackup() {
  return {
    schemaVersion: 1 as const,
    exportedAt: '2026-12-16T00:00:00.000Z',
    resumes: [fullCoverageResume()],
    activeResumeId: 'resume-lin-zhixia-ai-pm',
  }
}
