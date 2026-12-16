# 携程校招简历编辑页源码契约

## 结论

携程校招简历编辑页是携程自研 React SPA，使用 Ant Design 4 与 `rc-picker`，不是 Moka。目标路由为 `/#/campus/personal-homepage/editCV?tabindex=2`，页面只有整页级“保存”，没有自动保存和记录级保存；整页保存最终调用 `POST /api/hrrecruit/updateReInfo`。适配器只负责把空字段和空记录填到可复核状态，不调用该保存接口。

## 源码定位

1. 页面 HTML 为 `https://job.ctrip.com/`，主脚本是 `https://bd-s.tripcdn.cn/modules/hrteam/careers-trip-new-ares/static/js/main.7d0179b8.js`，主脚本无 sourcemap。
2. 简历编辑页由 `400.70df7b32.chunk.js` 的模块 `46096` 渲染；路由注册在 `main.7d0179b8.js` 的 `/campus/personal-homepage/editCV`，懒加载上述模块。
3. 公共请求类在 `main.7d0179b8.js` 模块 `94305`；简历 API 方法在 `138.ad8670c7.chunk.js` 模块 `86500`；日期控件来自 `861.2e1974d5.chunk.js` 的 `rc-picker`。
4. 中文文案在首页内联的 `i18n_base_language` 对象中；`recruit.campus.resume*` 与 `recruit.overseasCareers.homgpageResume.*` 共同定义页面标题、标签、选项和提示。

## 请求与保存契约

页面加载时并发读取账号、简历、分类字典和学校字典；提交时只调用整页更新接口。所有接口均为同源 `POST`，JSON 接口带 `head.language=zh_CN`、`head.version=1`，并由 `c-sign` 写入 `w-payload-source` 请求头；多部分表单接口直接上传 `FormData`。

| 接口 | 请求形状 | 用途 | 关键返回 |
| --- | --- | --- | --- |
| `/api/hrrecruit/getLoginInfo` | JSON `{ head }` | 登录态检查 | 登录状态 |
| `/api/hrrecruit/getIsRecruit` | JSON `{ head }` | 判断是否已有候选人记录 | 顶层 `isRecruit` 字符串 |
| `/api/hrrecruit/getRecruitAccount` | JSON `{ ynMask: false, head }` | 读取账号侧姓名、手机号、邮箱 | `retValue.applicant*` |
| `/api/hrrecruit/getRecruitInfo` | JSON `{ recruitmentType: 'campusRecruitment', head }` | 编辑页回显 | `recruitInfo[]`、附件文件名与日期 |
| `/api/oversea/getCategory` | JSON `{ type, head }` | 读取下拉值域 | `retValue[]`，每项含 `categoryCode`、`categoryName`、`parentCode` |
| `/api/hrrecruit/searchSchool` | multipart `head`、`content` | 学校筛选下拉 | `retValue[]`，每项含 `id`、`name`；现场返回 10,671 所且无重名 |
| `/api/hrrecruit/updateReInfo` | multipart `head`、`info` | 整页保存 | `retCode=201` 后返回上一页 |
| `/api/hrrecruit/addRecruitInfo` | multipart `head`、`info`、可选 `file` | 新增简历页保存 | 非本目标路由，不执行 |
| `/api/hrrecruit/getAnalyseInfo` | 上传文件 | 导入简历并覆盖表单 | 上传专用，硬禁止 |

`updateReInfo` 的 `info` 是 JSON 字符串，主要结构如下：

1. 顶层字段：`recruitPersonInfo`、九个 `recruit*List`、`deleteItem`、`deleteAll`、`applicantName`、`applicantPhone`、`applicantPhoneIntCode`、`applicantEmail`、`idType`、`idNumber`、`englishAbility`、`deleteFile`，以及按需出现的 `verificationCode`。
2. `recruitPersonInfo[0]`：`name`、`gender`、`birthday`、`areacode`、`mobile`、`email`、`residenceState`、`address`、`evaluation`、`iD`。
3. 校园页实际展示并提交的列表为教育、实习、项目、论文、语言、获奖；工作、技能、证书列表虽存在于通用提交结构，但校园路由不渲染。
4. 现有记录携带 `iD` 或 `id`；新增记录为空字符串，提交前转成 `undefined`。删除操作通过 `deleteItem` 的九个记录 ID 列表表达。
5. `deleteFile` 按当前附件列表是否为空写 `"0"` 或 `"1"`；适配器不点击整页保存，因此不会改写附件状态。

## 校园页字段与校验

字段行统一由“红色星号 + 标签”与同一个容器内的 `Form.Item` 组成，标签不是原生 `label[for]`。除特别标注外，标签带星号即必填；必填规则的消息为空字符串。

| 区块 | 字段键 | 中文标签 | 控件 | 必填 | 校验与联动 |
| --- | --- | --- | --- | --- | --- |
| 基本信息 | `name` | 姓名 | `Input` | 是 | 仅非空；无显式长度上限 |
| 基本信息 | `idType` | 证件类型 | `Select` | 是 | 选项来自 `CampusIDType` |
| 基本信息 | `idNumber` | 证件号码 | `Input` | 是 | 源码仅在 `idType === "01"` 时启用身份证正则；当前字典实际返回 `IDType1`，现场源码与值域不一致 |
| 基本信息 | `mobile` | 手机号 | 自定义国家码手机控件 | 是 | 去空格后必须为数字；区号 86 时长度必须为 11 |
| 基本信息 | `email` | 邮箱 | `Input` | 是 | 去空格后必须包含 `@` |
| 教育背景 | `recruitEducationList[].schoolName` | 学校 | 自定义搜索 `Select` | 是 | 选项来自学校字典，支持无结果时添加学校全称 |
| 教育背景 | `recruitEducationList[].collegeName` | 学院名称 | `Input` | 是 | 仅非空 |
| 教育背景 | `recruitEducationList[].startDate` | 入学日期 | `DatePicker` | 是 | `YYYY-MM-DD`，时刻对象提交前格式化 |
| 教育背景 | `recruitEducationList[].endDate` | 毕业日期 | `DatePicker` | 是 | `YYYY-MM-DD`，无客户端起止顺序校验 |
| 教育背景 | `recruitEducationList[].majorName` | 专业 | `Input` | 是 | 仅非空 |
| 教育背景 | `recruitEducationList[].highestDegree` | 学历 | `Select` | 是 | 页面硬编码值域 |
| 教育背景 | `recruitEducationList[].gpa` | 绩点 | `Input` | 是 | 自由文本；页面不拆分满分制 |
| 教育背景 | `recruitEducationList[].gradeRank` | 成绩排名 | `Select` | 是 | 选项来自 `ScoreRanking` |
| 教育背景 | `recruitEducationList[].laboratory` | 实验室 | `Input` | 否 | 无来源时跳过 |
| 教育背景 | `recruitEducationList[].researchField` | 领域方向 | `Input` | 否 | 无来源时跳过 |
| 教育背景 | `recruitEducationList[].supervisor` | 导师 | `Input` | 否 | 无来源时跳过 |
| 教育背景 | `recruitEducationList[].description` | 经历描述 | `TextArea` | 否 | 校园页不渲染该文本框，保留通用提交字段 |
| 实习经历 | `recruitInternshipList[].companyName` | 公司 | `Input` | 是 | 仅非空 |
| 实习经历 | `recruitInternshipList[].positionName` | 职位 | `Input` | 是 | 仅非空；不使用社招字段 `jobTitle` |
| 实习经历 | `recruitInternshipList[].startDate` | 开始日期 | `DatePicker` | 是 | `YYYY-MM-DD` |
| 实习经历 | `recruitInternshipList[].endDate` | 结束时间 | `DatePicker` | 是 | 校园页没有“至今”勾选项；无客户端起止顺序校验 |
| 实习经历 | `recruitInternshipList[].jobDuties` | 工作职责 | `TextArea` | 否 | 仅非空时写 |
| 项目经验 | `recruitProjectList[].projectName` | 项目名称 | `Input` | 是 | 仅非空 |
| 项目经验 | `recruitProjectList[].duty` | 项目职责 | `Input` | 是 | 单行输入，不接受换行；产品语义确认为项目角色，映射 `projects[].role` |
| 项目经验 | `recruitProjectList[].startDate` | 开始日期 | `DatePicker` | 是 | `YYYY-MM-DD` |
| 项目经验 | `recruitProjectList[].endDate` | 结束时间 | `DatePicker` | 是 | `YYYY-MM-DD`；无“至今”入口 |
| 项目经验 | `recruitProjectList[].projectDescription` | 项目描述 | `TextArea` | 否 | 保留换行 |
| 论文 | `recruitPaperList[].paperName` | 论文名称 | `Input` | 是 | 仅非空 |
| 论文 | `recruitPaperList[].publicationChannel` | 发表渠道 | `Select` | 否 | 选项来自 `PublicationChannel`，含“其他” |
| 论文 | `recruitPaperList[].authorOrder` | 作者顺序 | `Select` | 否 | 选项来自 `AuthorOrder`，只有一作、二作、三作 |
| 论文 | `recruitPaperList[].impactFactor` | 影响因子 | `Input` | 否 | 自由文本 |
| 论文 | `recruitPaperList[].paperLink` | 论文链接 | `Input` | 否 | Web 简历无对应链接字段，跳过且不写人工原因 |
| 英语能力 | `englishAbility.languageType` | 考试类型（最优成绩） | `Select` | 是 | 根节点来自 `CareersExamType` |
| 英语能力 | `englishAbility.languageLevel` | 成绩 | `Select` | 条件必填 | 仅当所选考试类型有子节点时渲染；切换类型会清空成绩 |
| 其他语言能力 | `recruitLanguageList[].languageType` | 语言 | `Input` | 是 | 自由文本 |
| 其他语言能力 | `recruitLanguageList[].languageLevel` | 掌握程度 | `Select` | 是 | 四档：入门、基础、进阶、精通 |
| 获奖经历 | `recruitAwardList[].awardTime` | 获奖时间 | `DatePicker` | 是 | `YYYY-MM-DD` |
| 获奖经历 | `recruitAwardList[].awardName` | 获奖名称 | `Input` | 否 | 仅非空时写 |
| 自我描述 | `evaluation` | 自我描述 | `TextArea` | 否 | 单记录字段；已有值时保留 |
| 作品集或附件 | 无表单字段 | 作品集或附件 | `Upload.Dragger` | 否 | 文件上传硬禁止 |

## 选择类控件值域

下列编码来自页面运行时 `api/oversea/getCategory` 返回，下拉选项由 `{ label: categoryName, value: categoryCode }` 生成。

### 证件类型（CampusIDType）

| 编码 | 标签 |
| --- | --- |
| `IDType1` | 身份证 |
| `IDType5` | 港澳居民来往内地通行证 |
| `IDType6` | 台湾居民来往内地通行证 |
| `IDType7` | 外国人工作许可证 |
| `IDType8` | 外国人居留许可证 |
| `IDType9` | 护照 |
| `IDType10` | 其他证件 |

### 学历（页面硬编码）

| 编码 | 标签 |
| --- | --- |
| `highSchool` | 高中 |
| `college` | 大专 |
| `bachelor` | 本科 |
| `master` | 硕士 |
| `doctor` | 博士 |
| `other` | 其他 |

### 成绩排名（ScoreRanking）

| 编码 | 标签 |
| --- | --- |
| `ScoreRanking1` | 前10% |
| `ScoreRanking2` | 前20% |
| `ScoreRanking3` | 前30% |
| `ScoreRanking4` | 前40% |
| `ScoreRanking5` | 前50% |
| `ScoreRanking6` | 其他 |

### 发表渠道与作者顺序

| 值域 | 编码与标签 |
| --- | --- |
| PublicationChannel | `publicationChannel1` SCI、`publicationChannel2` EI、`publicationChannel3` CCF-A、`publicationChannel4` CCF-B、`publicationChannel5` CCF-C、`publicationChannel6` IEEE、`publicationChannel7` 其他 |
| AuthorOrder | `authorOrder1` 一作、`authorOrder2` 二作、`authorOrder3` 三作 |

### 英语考试与成绩（CareersExamType）

| 父项编码 | 父项标签 | 子项标签 |
| --- | --- | --- |
| `CareersExamType1` | 大学英语四级（CET-4） | `examScore1` 0~424、`examScore2` 425~499、`examScore3` 500~649、`examScore4` 650~710 |
| `CareersExamType2` | 大学英语六级（CET-6） | `examScore5` 0~424、`examScore6` 425~499、`examScore7` 500~649、`examScore8` 650~710 |
| `CareersExamType3` | 雅思（IELTS） | `examScore9` 0~4、`examScore10` 4.5~5、`examScore11` 5.5~6.5、`examScore12` 7~8.5 |
| `CareersExamType4` | 托福（TOEFL） | `examScore13` 0~30、`examScore14` 31~41、`examScore15` 42~71、`examScore16` 72~94、`examScore17` 95~117、`examScore18` 118~120 |
| `CareersExamType5` | 托业（TOEIC） | `examScore19` 0~224、`examScore20` 225~549、`examScore21` 550~784、`examScore22` 785~944、`examScore23` 945~990 |
| `CareersExamType6` | 英语专业四级考试（TEM-4） | `examScore24` 合格、`examScore25` 良好、`examScore26` 优秀 |
| `CareersExamType7` | 英语专业八级考试（TEM-8） | `examScore27` 合格、`examScore28` 良好、`examScore29` 优秀 |
| `CareersExamType8` | 长期海外经历，未参加上述英语考试 | 无子项，不显示成绩字段 |
| `CareersExamType9` | 无英语考试成绩 | 无子项，不显示成绩字段 |

### 语言掌握程度（页面硬编码）

| 编码 | 标签 |
| --- | --- |
| `Proficiency.01` | 入门 |
| `Proficiency.02` | 基础 |
| `Proficiency.03` | 进阶 |
| `Proficiency.04` | 精通 |

## 保存前校验与短信门控

1. 点击“保存”会触发 Ant Design 表单整体校验；失败时显示“请将全部必填项填写完整。”并滚动到第一个错误项，不调用 `updateReInfo`。
2. 提交前再次校验手机号与邮箱格式；手机号必须为数字，区号 86 必须 11 位，邮箱必须包含 `@`。
3. 提交处理会比较当前手机号、邮箱与账号侧初始值：已有候选人且两者未变化时直接调用 `updateReInfo`；否则弹出 6 位手机验证码弹窗，验证码通过后才继续保存。
4. 手机号或邮箱只在点击整页保存后比较并可能触发短信验证码；适配器只把已确认值写入空输入框，已有值保护，不点击保存，因此不触发短信分支。
5. 页面无自动保存；现场增栏、选择下拉、选择日期并逐项回读后，没有产生 `updateReInfo` 请求；刷新后未保存的本地修改全部消失。
