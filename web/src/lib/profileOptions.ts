/** 文件作用：资料表单的本地标准选项，覆盖证件、国籍、亲属关系、学制和专业分类。 */

export const idTypeOptions = [
  '居民身份证',
  '护照',
  '港澳居民来往内地通行证',
  '台湾居民来往大陆通行证',
  '香港居民身份证',
  '澳门居民身份证',
  '港澳居民居住证',
  '台湾居民居住证',
  '外国人永久居留身份证',
  '军官证',
  '士兵证',
  '其他',
]

export const emergencyRelationshipOptions = [
  '父亲',
  '母亲',
  '配偶',
  '子女',
  '兄弟姐妹',
  '祖父母',
  '外祖父母',
  '朋友',
  '同事',
  '其他',
]

export const maritalStatusOptions = [
  '未婚',
  '已婚',
  '离异',
  '丧偶',
  '其他',
  '不愿透露',
]

export const studyLengthOptions = [
  '1年',
  '1.5年',
  '2年',
  '2.5年',
  '3年',
  '3.5年',
  '4年',
  '5年',
  '6年',
  '7年',
  '8年',
  '其他',
]

export const rankingOptions = ['前1%', '前3%', '前5%', '前10%', '前15%', '前20%', '前30%', '前50%', '其他']

export const studyModeOptions = [
  '全日制统招',
  '全日制非统招',
  '非全日制',
  '海外留学生',
  '其他',
]

export const labLevelOptions = ['国家级', '省部级', '市级', '校级', '其他', '无']

export const patentTypeOptions = [
  '发明专利',
  '实用新型专利',
  '外观设计专利',
  '软件著作权（软著）',
]

export const inventorOrderOptions = [
  '第一发明人',
  '共同第一发明人',
  '第二发明人',
  '第三发明人',
  '第四发明人',
  '第五发明人',
  '其他',
]

export const certificateTypeOptions = [
  '职业资格',
  '执业资格',
  '专业技能',
  '语言能力',
  '计算机与信息技术',
  '行业认证',
  '其他',
]

export const awardTypeOptions = [
  '奖学金',
  '竞赛奖项',
  '荣誉称号',
  '科研奖励',
  '社会实践奖励',
  '其他',
]

export const skillOptions = [
  '需求分析', '用户研究', '竞品分析', '产品规划', '项目管理', '数据分析', '原型设计', '业务流程设计',
  'Axure', 'Figma', 'Sketch', 'Visio', 'XMind', 'Jira', 'Confluence', '飞书多维表格', 'Notion',
  'SQL', 'Python', 'Tableau', 'Power BI', 'Excel', 'Word', 'PowerPoint', 'WPS',
  'Photoshop', 'Illustrator', 'Premiere', 'After Effects', 'AIGC', 'Prompt Engineering', 'Coze', 'Dify',
]

// 沿用本科专业类目录，并保留“其他”避免把海外或非标准专业强制归类。
export const majorCategoryOptions = [
  '哲学类', '经济学类', '财政学类', '金融学类', '经济与贸易类', '法学类', '政治学类', '社会学类', '民族学类',
  '马克思主义理论类', '公安学类', '教育学类', '体育学类', '中国语言文学类', '外国语言文学类', '新闻传播学类',
  '历史学类', '数学类', '物理学类', '化学类', '天文学类', '地理科学类', '大气科学类', '海洋科学类',
  '地球物理学类', '地质学类', '生物科学类', '心理学类', '统计学类', '力学类', '机械类', '仪器类', '材料类',
  '能源动力类', '电气类', '电子信息类', '自动化类', '计算机类', '土木类', '水利类', '测绘类', '化工与制药类',
  '地质类', '矿业类', '纺织类', '轻工类', '交通运输类', '海洋工程类', '航空航天类', '兵器类', '核工程类',
  '农业工程类', '林业工程类', '环境科学与工程类', '生物医学工程类', '食品科学与工程类', '建筑类',
  '安全科学与工程类', '生物工程类', '公安技术类', '植物生产类', '自然保护与环境生态类', '动物生产类',
  '动物医学类', '林学类', '水产类', '草学类', '基础医学类', '临床医学类', '口腔医学类', '公共卫生与预防医学类',
  '中医学类', '中西医结合类', '药学类', '中药学类', '法医学类', '医学技术类', '护理学类', '管理科学与工程类',
  '工商管理类', '农业经济管理类', '公共管理类', '图书情报与档案管理类', '物流管理与工程类', '工业工程类',
  '电子商务类', '旅游管理类', '艺术学理论类', '音乐与舞蹈学类', '戏剧与影视学类', '美术学类', '设计学类',
  '交叉学科类', '其他',
]

const regionCodes = `
AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ
CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO
FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM
JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ
MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE
RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT
TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW
`.trim().split(/\s+/)

const regionNames = new Intl.DisplayNames(['zh-CN'], { type: 'region' })
const regionNameOverrides: Record<string, string> = {
  CN: '中国',
  HK: '中国香港',
  MO: '中国澳门',
  TW: '中国台湾',
  GB: '英国',
}

const nationalityNames = [...new Set(regionCodes
  .map(code => regionNameOverrides[code] || regionNames.of(code) || '')
  .filter(Boolean))]
  .sort(new Intl.Collator('zh-CN').compare)

export const nationalityOptions = [
  '中国',
  ...nationalityNames.filter(name => name !== '中国'),
  '其他',
]
