/** 文件作用：网页端测试，使用测试占位值验证解析、存储、备份和连接。 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { extractResumeText, normalizeDate, parseResumeText, parseResumeTextWithEvidence } from '../src/lib/parser'

test('synthetic labelled resume preserves two educational records and the repeated collections', async () => {
  const text = '姓名：测试\n教育经历\n学校：TEST_SCHOOL_A\n学校：TEST_SCHOOL_B\n工作经历\n公司名称：TEST_COMPANY\n实习经历\n实习公司：TEST_ORGANIZATION\n项目经历\n项目名称：TEST_PROJECT\n语言能力\n语言：英语'
  const profile = parseResumeText(text)
  assert.equal(profile.basic.fullName, '测试')
  assert.equal(profile.education.length, 2)
  assert.equal(profile.education[1].school, 'TEST_SCHOOL_B')
  assert.equal(profile.work.length, 1)
  assert.equal(profile.internships.length, 1)
  assert.equal(profile.projects.length, 1)
  assert.equal(profile.languages[0].proficiency, '')
  assert.equal(profile.basic.idNumber, '')
})
test('dates retain year/month precision and do not invent days', () => {
  assert.equal(normalizeDate('2020'), '2020')
  assert.equal(normalizeDate('2020年6月'), '2020-06')
  assert.equal(normalizeDate('2020/6/3'), '2020-06-03')
  assert.equal(normalizeDate('至今'), '至今')
  assert.equal(normalizeDate('2020-13'), '2020-13')
})
test('paper import preserves supplied month or day precision', () => {
  const profile = parseResumeText('论文 / 期刊\n论文标题：TEST_PAPER\n发表时间：2025-6\n发表刊物：TEST_VENUE\n论文标题：TEST_DAY\n发表日期：2024年2月29日')
  assert.deepEqual(profile.papers.map(item => item.publishedAt), ['2025-06', '2024-02-29'])
})
test('missing facts and unknown authorization remain absent', () => {
  const profile = parseResumeText('邮箱：test@example.invalid\n语言能力\n英语 CET-6：500')
  assert.equal(profile.basic.fullName, '')
  assert.equal(profile.basic.phone, '')
  assert.equal(profile.basic.gender, '')
  assert.equal(profile.languages[0].proficiency, '')
})
test('text extraction is local and oversized or old files are rejected', async () => {
  assert.equal(await extractResumeText(new File(['姓名：TEST_NAME'], 'resume.txt')), '姓名：TEST_NAME')
  await assert.rejects(() => extractResumeText(new File(['test'], 'resume.doc')), /仅支持/)
  await assert.rejects(() => extractResumeText(new File([new Uint8Array(6 * 1024 * 1024)], 'large.txt')), /超过/)
  await assert.rejects(() => extractResumeText(new File([''], 'empty.txt')), /没有提取/)
})

test('import shares canonical aliases and separates qualification, degree and ranking', () => {
  const profile = parseResumeText('姓名：TEST_NAME\n意向岗位：产品经理\n教育经历\n学校名称：TEST_SCHOOL\n学历：本科\n学位：学士学位\n班级排名：前10%\n专业排名：前20%\n工作经历\n工作单位：TEST_COMPANY\n工作成果：TEST_RESULT')
  assert.equal(profile.basic.targetPosition, '产品经理')
  assert.equal(profile.education[0].school, 'TEST_SCHOOL')
  assert.equal(profile.education[0].level, '本科')
  assert.equal(profile.education[0].academicDegree, '学士学位')
  assert.equal(profile.education[0].classRanking, '前10%')
  assert.equal(profile.education[0].majorRanking, '前20%')
  assert.equal(profile.work[0].organization, 'TEST_COMPANY')
  assert.equal(profile.work[0].achievements, '')
  assert.match(profile.work[0].description, /TEST_RESULT/)
})

test('education import keeps laboratory level and name separate', () => {
  const profile = parseResumeText('教育经历\n学校名称：TEST_SCHOOL\n实验室等级：国家级\n实验室名称：TEST_LABORATORY')
  assert.equal(profile.education[0].labLevel, '国家级')
  assert.equal(profile.education[0].laboratory, 'TEST_LABORATORY')
})

test('patents, certificates and typed awards import as separate repeated records', () => {
  const profile = parseResumeText([
    '专利 / 发明成果',
    '成果类型：发明专利',
    '成果名称：TEST_PATENT',
    '登记号：CN2025TEST',
    '登记日期：2025-05-06',
    '发明人排名：第一发明人',
    '核心简介：TEST_PATENT_SUMMARY',
    '证书',
    '证书类型：职业资格',
    '证书名称：TEST_CERTIFICATE',
    '证书编号：TEST_CERTIFICATE_NUMBER',
    '发证机构：TEST_ISSUER',
    '获得日期：2025-04-03',
    '荣誉奖励',
    '奖项类型：竞赛奖项',
    '竞赛级别：国家级',
    '竞赛名称：TEST_COMPETITION',
    '获奖时间：2025-03-02',
    '获奖情况：TEST_AWARD_DESCRIPTION',
  ].join('\n'))
  assert.equal(profile.patents.length, 1)
  assert.equal(profile.patents[0].type, '发明专利')
  assert.equal(profile.patents[0].name, 'TEST_PATENT')
  assert.equal(profile.patents[0].registrationNumber, 'CN2025TEST')
  assert.equal(profile.patents[0].registrationDate, '2025-05-06')
  assert.equal(profile.patents[0].inventorOrder, '第一发明人')
  assert.equal(profile.certificates.length, 1)
  assert.equal(profile.certificates[0].type, '职业资格')
  assert.equal(profile.certificates[0].name, 'TEST_CERTIFICATE')
  assert.equal(profile.certificates[0].issuer, 'TEST_ISSUER')
  assert.equal(profile.certificates[0].issuedAt, '2025-04-03')
  assert.equal(profile.awards[0].type, '竞赛奖项')
  assert.equal(profile.awards[0].name, 'TEST_COMPETITION')
  assert.equal(profile.awards[0].description, 'TEST_AWARD_DESCRIPTION')
})

test('internship work outcomes are ignored and never enter the description', () => {
  const profile = parseResumeText('实习经历\nTEST_COMPANY\n产品实习生\n2025.01-2025.03\n工作职责：负责需求分析\n工作成果：TEST_SHOULD_NOT_IMPORT')
  assert.equal(profile.internships.length, 1)
  assert.equal(profile.internships[0].description, '负责需求分析')
  assert.equal(profile.internships[0].achievements, '')
})

test('region aliases import into structured leaves, never dotted string keys or unvalidated regions', () => {
  const profile = parseResumeText('现居城市：上海市\n籍贯：浙江省 / 杭州市\n教育经历\n学校：TEST_SCHOOL\n学校城市：南京市')
  assert.equal(profile.basic.currentLocation.city, '上海市')
  assert.equal(profile.basic.nativePlace.province, '浙江省')
  assert.equal(profile.basic.nativePlace.city, '杭州市')
  assert.equal(profile.education[0].schoolLocation.city, '南京市')
  assert.equal(parseResumeText('现居地：无法确定的整段文字').basic.currentLocation.city, '')
})

test('legacy basic resume facts are restored without inventing unknown values', () => {
  const profile = parseResumeText('姓名：测试用户\n性别：女\n手机：+86 13900000000\n身份证号：110101199001011234\n出生年月：1990年1月\n婚姻状况：未婚\n身高：168cm\n体重：55.5公斤\n民族：汉族\n政治面貌：群众\n籍贯：浙江省 / 杭州市\n现居地：上海市')
  assert.equal(profile.basic.fullName, '测试用户')
  assert.equal(profile.basic.gender, '女')
  assert.equal(profile.basic.phone, '13900000000')
  assert.equal(profile.basic.idNumber, '110101199001011234')
  assert.equal(profile.basic.birthDate, '1990-01')
  assert.equal(profile.basic.maritalStatus, '未婚')
  assert.equal(profile.basic.height, '168')
  assert.equal(profile.basic.weight, '55.5')
  assert.equal(profile.basic.ethnicity, '汉族')
  assert.equal(profile.basic.politicalStatus, '群众')
  assert.deepEqual(profile.basic.nativePlace, { province: '浙江省', city: '杭州市', district: '' })
  assert.deepEqual(profile.basic.currentLocation, { province: '上海市', city: '上海市', district: '' })
})

test('education and internship records split by repeated headers and dates', () => {
  const profile = parseResumeText('教育经历\n浙江大学 | 本科 | 2018.09 - 2022.06\n专业：计算机科学\n复旦大学 | 硕士 | 2022.09 - 2025.06\n专业：软件工程\n实习经历\n字节跳动 | 产品实习生 | 2024.06 - 2024.09\n负责需求分析\n腾讯 | 产品实习生 | 2025.01 - 2025.03\n负责用户研究')
  assert.deepEqual(profile.education.map(item => item.school), ['浙江大学', '复旦大学'])
  assert.deepEqual(profile.education.map(item => item.level), ['本科', '硕士'])
  assert.deepEqual(profile.internships.map(item => item.organization), ['字节跳动', '腾讯'])
  assert.deepEqual(profile.internships.map(item => item.role), ['产品实习生', '产品实习生'])
  assert.deepEqual(profile.internships.map(item => item.description), ['负责需求分析', '负责用户研究'])
})

test('records with company, role and dates on separate lines keep their own responsibilities', () => {
  const profile = parseResumeText('教育经历\n浙江大学\n本科\n2018.09 - 2022.06\n复旦大学\n硕士\n2022.09 - 2025.06\n实习经历\n字节跳动\n产品实习生\n2024.06 - 2024.09\n负责需求分析\n腾讯\n产品实习生\n2025.01 - 2025.03\n负责用户研究')
  assert.equal(profile.education.length, 2)
  assert.equal(profile.internships.length, 2)
  assert.deepEqual(profile.internships.map(item => item.organization), ['字节跳动', '腾讯'])
  assert.deepEqual(profile.internships.map(item => item.description), ['负责需求分析', '负责用户研究'])
})

test('college lines stay inside the dated education record and compact date ranges are parsed', () => {
  const profile = parseResumeText('姓名：测试用户\n教育经历\n浙江大学\n计算机学院\n本科 软件工程\n2018.09-2022.06\n复旦大学\n信息学院\n硕士 计算机技术\n2022.09-至今')
  assert.equal(profile.education.length, 2)
  assert.equal(profile.education[0].school, '浙江大学')
  assert.equal(profile.education[0].college, '计算机学院')
  assert.equal(profile.education[0].major, '软件工程')
  assert.equal(profile.education[0].start, '2018-09')
  assert.equal(profile.education[0].end, '2022-06')
  assert.equal(profile.education[1].school, '复旦大学')
  assert.equal(profile.education[1].college, '信息学院')
  assert.equal(profile.education[1].start, '2022-09')
  assert.equal(profile.education[1].end, '至今')
})

test('duty lines ending in role words do not create extra enterprise records', () => {
  const profile = parseResumeText('姓名：测试用户\n工作经历\n甲公司\n产品经理\n2020.09-2022.06\n负责商业化运营\n乙公司\n产品经理\n2022.07-2024.06\n负责用户运营')
  assert.deepEqual(profile.work.map(item => item.organization), ['甲公司', '乙公司'])
  assert.deepEqual(profile.work.map(item => item.description), ['负责商业化运营', '负责用户运营'])
  assert.deepEqual(profile.work.map(item => item.start), ['2020-09', '2022-07'])
})

test('project role and description exclude the date line', () => {
  const profile = parseResumeText('姓名：测试用户\n项目经历\n招聘填写助手\n产品负责人\n2023.01-2024.06\n负责表单识别和字段映射')
  assert.equal(profile.projects.length, 1)
  assert.equal(profile.projects[0].name, '招聘填写助手')
  assert.equal(profile.projects[0].role, '产品负责人')
  assert.equal(profile.projects[0].description, '负责表单识别和字段映射')
  assert.equal(profile.projects[0].start, '2023-01')
  assert.equal(profile.projects[0].end, '2024-06')
})

test('project name and role on the dated line are split correctly', () => {
  const profile = parseResumeText('姓名：测试用户\n项目经历\n2022.03-2022.10 校园调研项目 项目负责人\n负责问卷设计和结果汇报')
  assert.equal(profile.projects.length, 1)
  assert.equal(profile.projects[0].name, '校园调研项目')
  assert.equal(profile.projects[0].role, '项目负责人')
  assert.equal(profile.projects[0].start, '2022-03')
  assert.equal(profile.projects[0].end, '2022-10')
  assert.equal(profile.projects[0].description, '负责问卷设计和结果汇报')
})

test('compact experience lines map each fact to its own field', () => {
  const profile = parseResumeText('教育经历\n2020.09-2024.06北京大学经济学院经济学本科\n2022.09-2025.06复旦大学金融学硕士\n实习经历\n2023.06-2023.12测试互联网有限公司用户研究部产品实习生\n负责用户访谈\n2024.01-2024.06测试咨询有限公司研究部咨询实习生')
  assert.equal(profile.education.length, 2)
  assert.equal(profile.education[0].school, '北京大学')
  assert.equal(profile.education[0].college, '经济学院')
  assert.equal(profile.education[0].major, '经济学')
  assert.equal(profile.education[0].level, '本科')
  assert.equal(profile.education[0].academicDegree, '学士学位')
  assert.equal(profile.education[0].start, '2020-09')
  assert.equal(profile.education[0].end, '2024-06')
  assert.equal(profile.education[1].school, '复旦大学')
  assert.equal(profile.education[1].major, '金融学')
  assert.equal(profile.education[1].level, '硕士')
  assert.equal(profile.internships.length, 2)
  assert.equal(profile.internships[0].organization, '测试互联网有限公司')
  assert.equal(profile.internships[0].department, '用户研究部')
  assert.equal(profile.internships[0].role, '产品实习生')
  assert.equal(profile.internships[0].description, '负责用户访谈')
  assert.equal(profile.internships[1].organization, '测试咨询有限公司')
  assert.equal(profile.internships[1].department, '研究部')
  assert.equal(profile.internships[1].role, '咨询实习生')
})

test('company names, business headings and campus sections stay in their own fields', () => {
  const profile = parseResumeText([
    '姓名：测试用户',
    '教育背景',
    '测试大学 国际商务（985） 2025.09-2027.06',
    '示例大学 工商管理（211） 2021.09-2025.06',
    '示例大学优秀学生标兵、优秀学生干部、国家励志奖学金、科技创新奖学金、英语六级 593 分、剑桥商务英语中级',
    '实习经历',
    '测试科技 AI 产品经理实习生 2026.07-2026.11',
    'Agent 评测平台建设：负责评测功能设计',
    '销售与解决方案支持：负责项目交付支持',
    '示例数据 数据产品经理实习生 2025.11-2026.02',
    '数据资产监控体系建设：负责看板设计',
    '校园经历',
    '示例大学商学院学生会 学生会主席 2023.09-2024.09',
    '项目统筹与交付：负责校园活动落地',
    '项目经历',
    '《示例项目》 课程项目组长 2026.03-2026.05',
    '市场分析：负责市场机会评估',
    '个人优势',
    '工作经验丰富：具备业务实操经验',
    '综合素养突出：擅长跨部门协同',
  ].join('\n'))

  assert.equal(profile.education.length, 2)
  assert.equal(profile.education[0].school, '测试大学')
  assert.equal(profile.education[0].major, '国际商务')
  assert.equal(profile.education[0].schoolType, '985')
  assert.equal(profile.education[1].school, '示例大学')
  assert.equal(profile.education[1].major, '工商管理')
  assert.equal(profile.education[1].schoolType, '211')
  assert.doesNotMatch(profile.education[1].major, /奖学金|优秀学生/)

  assert.deepEqual(profile.internships.map(item => item.organization), ['测试科技', '示例数据'])
  assert.deepEqual(profile.internships.map(item => item.role), ['AI 产品经理实习生', '数据产品经理实习生'])
  assert.match(profile.internships[0].description, /Agent 评测平台建设/)
  assert.match(profile.internships[0].description, /销售与解决方案支持/)
  assert.match(profile.internships[1].description, /数据资产监控体系建设/)

  assert.deepEqual(profile.campusActivities.map(item => item.organization), ['示例大学商学院学生会'])
  assert.deepEqual(profile.campusActivities.map(item => item.role), ['学生会主席'])
  assert.deepEqual(profile.campusActivities.map(item => item.start), ['2023-09'])
  assert.match(profile.campusActivities[0].description, /项目统筹与交付/)

  assert.deepEqual(profile.projects.map(item => item.name), ['《示例项目》'])
  assert.deepEqual(profile.projects.map(item => item.role), ['课程项目组长'])
  assert.match(profile.projects[0].description, /市场分析/)

  assert.ok(profile.awards.some(item => item.name.includes('国家励志奖学金')))
  assert.ok(profile.languages.some(item => item.certificate === 'CET-6' && item.score === '593'))
  assert.match(profile.selfEvaluation, /工作经验丰富/)
  assert.match(profile.selfEvaluation, /综合素养突出/)
})

test('embedded private-use bullet markers produce numbered duty lines', () => {
  const bullet = '\uF06C'
  const profile = parseResumeText([
    '姓名：测试用户',
    '实习经历',
    '测试科技 AI 产品经理实习生 2026.03-2026.06',
    `${bullet}数分 Agent 设计：负责取数与归因能力${bullet}评测与效果：负责效果评估`,
  ].join('\n'))

  assert.equal(profile.internships[0].description, [
    '1. 数分 Agent 设计：负责取数与归因能力',
    '2. 评测与效果：负责效果评估',
  ].join('\n\n'))
})

test('October to December dates retain the full month', () => {
  const profile = parseResumeText('姓名：测试用户\n工作经历\n测试有限公司\n产品经理\n2023.06-2023.12\n负责年度规划')
  assert.equal(profile.work.length, 1)
  assert.equal(profile.work[0].start, '2023-06')
  assert.equal(profile.work[0].end, '2023-12')
  assert.equal(profile.work[0].organization, '测试有限公司')
})

test('unlabelled school cities do not become current location or native place', () => {
  const profile = parseResumeText('姓名：测试用户\n教育经历\n浙江大学\n本科\n2018.09-2022.06')
  assert.deepEqual(profile.basic.nativePlace, { province: '', city: '', district: '' })
  assert.deepEqual(profile.basic.currentLocation, { province: '', city: '', district: '' })
  assert.equal(profile.basic.fullName, '测试用户')
})

test('resume import canonicalizes non-exact dropdown values and records candidate evidence', () => {
  const parsed = parseResumeTextWithEvidence([
    '姓名：测试用户',
    '性别：女性',
    '政治面貌：中国共产党党员',
    '教育经历',
    '学校：TEST_SCHOOL',
    '学历：硕士研究生',
    '学位：硕士',
    '学习形式：全日制统分统招',
    '专业类别：计算机类专业',
  ].join('\n'))
  assert.equal(parsed.profile.basic.gender, '女')
  assert.equal(parsed.profile.basic.politicalStatus, '中共党员')
  assert.equal(parsed.profile.education[0].level, '硕士')
  assert.equal(parsed.profile.education[0].academicDegree, '硕士学位')
  assert.equal(parsed.profile.education[0].studyMode, '全日制统招')
  assert.equal(parsed.profile.education[0].majorCategory, '计算机类')

  const byPath = new Map(parsed.choiceEvidence.map(item => [item.path, item]))
  assert.equal(byPath.get('basic.gender')?.tier, 'normalized')
  assert.equal(byPath.get('education[].level')?.score, 0.98)
  assert.equal(byPath.get('education[].majorCategory')?.tier, 'fuzzy')
  assert.equal(byPath.get('education[].majorCategory')?.score, 0.825)
  assert.deepEqual(byPath.get('education[].majorCategory')?.candidates, [{ label: '计算机类', score: 0.825 }])
})

test('non-full-time is not misread as full-time and ambiguous study mode never gets invented', () => {
  const nonFullTime = parseResumeTextWithEvidence('教育经历\n学校：TEST_SCHOOL\n学历：本科\n学习形式：非全日制')
  assert.equal(nonFullTime.profile.education[0].studyMode, '非全日制')

  const ambiguous = parseResumeTextWithEvidence('教育经历\n学校：TEST_SCHOOL\n学历：本科\n学习形式：全日制')
  assert.equal(ambiguous.profile.education[0].studyMode, '全日制')
  const mode = ambiguous.choiceEvidence.find(item => item.path === 'education[].studyMode')
  assert.equal(mode?.tier, undefined)
  assert.equal(mode?.reason, 'option_not_found')
})
