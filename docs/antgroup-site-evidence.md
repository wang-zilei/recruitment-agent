# 蚂蚁集团校招投递页：源码契约、运行时 DOM 与适配设计

取证日期：2026-12-16
目标页面：`https://talent.antgroup.com/campus-apply?cartIds=26121639139745&batchId=26070900089909`
本地原始证据：`.local/antgroup-evidence/2026-12-16/`（不进入仓库，不含账号凭据、Cookie、Token 或个人资料）

## 结论

1. 页面是 Umi/React + Ant Design 4 的三步投递流程：`意向确认 -> 简历确认 -> 投递成功`。简历表单只在第 2 步渲染。
2. 当前账号已登录但没有已保存简历（`/api/campus/resume/detail` 返回 `content: null`），所以真实空简历直接进入编辑态。
3. 已保存预览态和已有值编辑态通过浏览器本地拦截读取接口、注入 `TEST_*` 数据渲染同页真实组件取得；未向蚂蚁服务器写入，未点击保存、投递、上传或条款。
4. 简历页有 8 个业务区块和一个声明条款区，没有记录级保存。唯一保存动作是底部「保存简历」，随后才会出现「投递简历」和「确认投递」弹窗。
5. 本适配器不声明保存动作：不点击「保存简历」「投递简历」或「确认投递」，不上传，不勾选声明条款。
6. 意向确认步骤必须先为每个意向选择工作城市；本适配器只用已确认 Web 简历的 `basic.targetLocations` 匹配页面候选，保留页面已有选择；匹配不到时不选择、不继续。
7. 静态值域、派生门控和私有控件均在真实源码和运行时 DOM 中核对。未找到确认来源的字段保持人工，不补造事实。

## 一、源码资产与接口契约

### 1. 公开资源

| 资源 | 模块 | 作用 |
| --- | --- | --- |
| `render.alipay.com/.../p__CampusDeliverResume__index.d780090c.async.js` | 38496 | 三步流程、意向确认、工作城市门控、底部动作 |
| `gw.alipayobjects.com/.../umi.8c437f29.js` | 24580 | 简历表单组件、8 个区块、增删记录、字段标签与规则 |
| 同上 | 22446 | 保存 payload 与读取详情的数据变换 |
| 同上 | 31608 / 8502 | 字典、学校、地区、简历和投递接口 |
| 同上 | 44400 | 表单校验规则 |
| 同上 | 65315 | 学历、语言、语言等级、论文等级、信息来源选项 |
| `bailingual.marmot-cloud.com/.../hrcareersweb-front-new.js` | 无 | 中文文案与字段标签 |

构建产物带有 `sourceMappingURL`，公开 CDN 返回 404；本轮按模块拆解并转写为 `.local/antgroup-evidence/2026-12-16/resources/*.pretty.js`，未使用旧版 `extension/legacy/companies/antgroup.js` 作为实现依据。

### 2. 接口

| 接口 | 方法 | 用途 | 自动填写边界 |
| --- | --- | --- | --- |
| `/api/campus/resume/detail` | POST | 读取已保存简历；请求 `{channel, language}`，响应 `{success, errorMsg, errorCode, content, traceId}` | 只读；当前登录账号 `content: null` |
| `/api/dict/search` | POST | 读取字典 | 只读 |
| `/api/school/search` | POST | 学校远程搜索；请求 `{channel, searchKey}`，响应数组 `{normCode, name, enName}` | 只读 |
| `/api/region/search` | POST | 城市远程搜索；请求 `{channel, language, key}`，响应数组 `{name: "中国-省-市", code}` | 只读 |
| `/api/campus/position/detail`、`/api/willing/willingCart`、`/api/willing/availableWorkCities`、`/api/campus/positionGroup/queryBatchDetailById` | GET/POST | 意向确认页数据 | 只读 |
| `/api/campus/resume/save` | POST | 整页保存简历 | 禁止自动点击 |
| `/api/campus/resume/submit` | POST | 最终投递 | 永久禁止 |
| `/api/campus/file/upload`、`/api/resume/uploadResume` | POST | 简历/附件上传 | 永久禁止 |

2026-12-16 实测：在意向确认页选择工作城市并点击「确认意向并继续」只切换到第 2 步；该动作本身没有调用保存、投递或申请接口。进入第 2 步后页面只调用读取接口和字典接口。

### 3. 数据契约

第 2 步读取和保存使用的业务字段：

| 数据键 | 结构 | 关键字段 |
| --- | --- | --- |
| `baseInfo` | 对象 | `name`、`mobile`、`email`、`familyCity`、`schoolCity`、`nationality` |
| `educations` | 数组 | `topDegree`、`startTime`、`endTime`、`school`、`academy`、`major`、`professionalRanking`、`gpaTotalScore`、`gpaScore`、`tutor`、`laboratory`、`researchField`、`isRecommended`、`hasNationalScholarship` |
| `languages` | 数组 | `language`、`languageRank` |
| `experiences` | 数组 | `name`、`startTime`、`endTime`、`responsibility`、`description` |
| `projects` | 数组 | `name`、`startTime`、`endTime`、`role`、`description`、`projectURL` |
| `competitionsExp` / `competitionLevel` / `reward` | 文本 / 多选数组 / 文本 | 大赛经历、大赛等级、奖励与荣誉 |
| `paperPublications` | 数组 | `name`、`paperLevels`、`status`、`description` |
| `supplement` | 对象 | `personalHomepages[{platformName, homepageURL}]`、`proficientDevelopmentLanguages`、`otherInformation`、`informationSource` |
| `attachments` | 数组 | `resume`、`works`、`others` 文件对象；不自动处理 |

日期以 `YYYY-MM` 提交；「至今」保存为结束时间为空、界面显示「至今」。`familyCity`、`schoolCity` 是 `{label, value}`；`nationality` 提交字典 code；`topDegree`、`languageRank`、`competitionLevel`、`publish_status` 提交对应 code。

## 二、字段、值域与校验契约

### 1. 字段规则

| 区块 | 字段 | 控件 | 必填 | 值域 / 校验 |
| --- | --- | --- | --- | --- |
| 个人信息 | 姓名 | Ant Input | 是 | 最大 20；中文/英文姓名格式校验；首尾空白会被 normalize |
| 个人信息 | 国家/地区 | Ant Select | 否 | 前端按 `site=China` 过滤后仅 5 项：中国、中国香港、中国澳门、中国台湾、其他 |
| 个人信息 | 手机号 | 区号 Select + Input | 是 | 默认区号 `86`；区号 86 时校验 `^1[3-9]\d{9}$`，其他区号校验 `^\d{0,20}$`；本适配器不改区号 |
| 个人信息 | 邮箱 | Ant Input | 是 | email 格式；最大 100 |
| 个人信息 | 家庭所在城市 | Ant Select（远程搜索） | 否 | 选项来自 `/api/region/search`，显示 `中国-省-市`；必填值对象 `{label, value}` |
| 个人信息 | 学校所在城市 | Ant Select（远程搜索） | 否 | 同上 |
| 教育经历 | 学历 | Ant Select | 是 | 高中、中专、大专、本科、硕士、博士、其他；已有博士后时额外出现博士后 |
| 教育经历 | 时间 | 两个月份 Picker | 是 | `dateRange`：开始、结束都不能为空；支持结束「至今」；开始必须小于结束 |
| 教育经历 | 学校全称 | Ant AutoComplete | 是 | 最大 100；`/api/school/search` 远程候选；保存前会重新搜索学校名，不在候选中的值会被清空 |
| 教育经历 | 所在院系 | Ant Input | 是（非 MY） | 最大 50 |
| 教育经历 | 专业 | Ant Input | 是 | 最大 50；不可为纯空白 |
| 教育经历 | 专业排名 | Ant Select | 否 | 前5%、前10%、前20%、前30%、前50%、其他 |
| 教育经历 | GPA总分 / 个人GPA | Ant InputNumber | 否 | 0..9999.99；个人 GPA 不能大于总分 |
| 教育经历 | 导师 / 实验室 / 研究方向 | Ant Input | 否 | 最大 20 / 100 / 200 |
| 教育经历 | 该学历是否保送 / 是否获得国家奖学金 | Ant Select | 否 | 是 / 否（值 Y / N） |
| 语言类别 | 语言类别 + 熟练程度 | 两个 Ant Select | 行存在时都是必填 | 语种：英语、德语、法语、普通话、韩语、意大利语、西班牙语、俄语、葡萄牙语；等级：入门、日常会话、商务会话、母语（值 1..4，文案取自 i18n 字典，覆盖源码 fallback 文案）；同一语言不能重复选择 |
| 实习经历 | 公司名称 | Ant Input | 记录存在时必填 | 最大 100 |
| 实习经历 | 起止时间 | 两个月份 Picker | 否 | `dateRangeOptional`；只填一端不报错，开始晚于结束报错；支持至今 |
| 实习经历 | 职位 / 工作描述 | Input / Textarea | 否 | 最大 100 / 3000 |
| 项目经历 | 项目名称 | Ant Input | 记录存在时必填 | 最大 100 |
| 项目经历 | 起止时间 | 两个月份 Picker | 否 | 同实习经历 |
| 项目经历 | 项目角色 / 项目描述 / 项目链接 | Input / Textarea / Input | 否 | 最大 100 / 3000 / 500 |
| 大赛经历与荣誉 | 大赛经历 / 奖励与荣誉 | Textarea | 否 | 各最大 3000 |
| 大赛经历与荣誉 | 大赛等级 | Ant Select（多选） | 否 | 国际级、国家级、省市级、院校级、其他级别 |
| 论文发表 | 论文名称 | Ant Input | 记录存在时必填 | 最大 100；列表最多 10 条 |
| 论文发表 | 论文发表等级 | Ant Select（多选） | 否 | SCI、EI、CCF-A、CCF-B、CCF-C、其他等级 |
| 论文发表 | 论文发表状态 | Ant Select | 否 | 已发布（accepted）、投稿中（posting） |
| 论文发表 | 论文描述 | Textarea | 否 | 最大 3000 |
| 附件上传 | 简历附件 / 作品 / 其他 | 上传控件 | 否 | 简历文件 `.pdf/.doc/.docx`，10M 内；其他附件 `.rar/.zip/.doc/.docx/.pdf/.jpg`；禁止自动上传 |
| 其他 | 个人主页平台 + 链接 | Ant Select + Input | 行存在时两个都必填 | 平台 15 项：GitHub、CSDN、谷歌学术、力扣、知乎、小红书、牛客、脉脉、微博、Instagram、Twitter、Facebook、Reddit、个人网站、其他；链接无格式规则 |
| 其他 | 技术开发语言 | Ant Select（多选） | 否 | Java、JavaScript、C、C++、C#、Go、PHP、Python、Groovy、Ruby、Scala、Kotlin、Swift、其他 |
| 其他 | 其他信息 | Textarea | 否 | 最大 3000 |
| 其他 | 招聘信息来源 | Ant Select | 是（非 MY） | 内推、蚂蚁集团招聘官网、蚂蚁集团招聘公众号、学校就业网、高校教师渠道、校园大使、微信群、牛客、海外渠道、前程无忧、智联招聘、其他 |
| 声明条款 | 两项承诺/声明 | 两个 Checkbox | 最终投递前需勾选 | 禁止自动勾选；未处理 |

### 2. 字典接口返回值域

`/api/dict/search` 原始返回 198 条国家记录（去重后 193 条，包含重复的中国、中国香港、中国澳门、中国台湾、圣卢西亚）；前端把 `nation` 过滤为 `attributeMap.site === "China"`，因此运行时下拉实际只有 5 项。其他字典原样使用：`development_language` 14 项、`platform_name` 15 项、`competition_level` 5 项、`professional_ranking` 6 项、`publish_status` 2 项。

## 三、字段映射设计

| 页面字段 | 已确认 Web 来源 | 映射与边界 |
| --- | --- | --- |
| 意向工作城市 | `basic.targetLocations` | 按 `、，,;/` 拆分；仅匹配页面当前意向卡片的工作城市；已有勾选保留；无交集则人工，不继续 |
| 姓名 | `basic.fullName` | 直接写入；超 20 字人工 |
| 国家/地区 | `basic.nationality` | 中国大陆/中国 -> 中国；香港/澳门/台湾按页面文案；其他国家或「外籍」不自动选「其他」 |
| 手机号 | `basic.phone` | 只处理默认区号 86 且为 11 位大陆手机号；不改区号 |
| 邮箱 | `basic.email` | 直接写入 |
| 家庭所在城市 | 待确认 | Web 只有籍贯和现居地，不能确定等价于家庭所在城市；保持人工 |
| 学校所在城市 | `education[].schoolLocation` | 取最高学历且唯一的一条；把省/市与 `中国-省-市` 候选做结构化匹配；歧义则人工 |
| 学历 | `education[].level` | 学历别名表；找不到对应学历不兜底到「其他」 |
| 教育时间 | `education[].start/end` | 月份精度；结束为 `至今` 时点页面「至今」；缺失开始/结束不推断 |
| 学校全称 | `education[].school` | 只接受 `/api/school/search` 的精确同名校验候选 |
| 所在院系 / 专业 | `education[].college/major` | 文本；超过页面 maxLength 人工 |
| 专业排名 | `education[].majorRanking` | 前5%/10%/20%/30%/50% 精确；其余已确认排名落「其他」并记录 fallback_other |
| GPA总分 / 个人GPA | `education[].gpa` | 仅解析 `X/Y` 或单个数字；`X/Y` 拆成两个字段，单值只写个人 GPA；不猜满分制 |
| 导师 / 实验室 / 研究方向 | `education[].tutorName/laboratory/researchDirection` | 文本 |
| 该学历是否保送 | 无来源 | 人工，不猜测 |
| 是否获得国家奖学金 | `awards` 明确命中「国家奖学金」（排除「国家励志奖学金」）；或 `confirmedAbsences` 明确确认无奖项 | 命中写「是」；仅明确无奖项时写「否」；否则人工 |
| 语言类别 / 熟练程度 | `languages[].name/proficiency` | 语种和等级显式别名；等级：母语->母语，精通/熟练/无障碍沟通/商务会话->商务会话，良好/日常会话->日常会话，一般/入门->入门；页面没有的语种不新增空行 |
| 实习公司 / 时间 / 职位 / 描述 | `internships[].organization/start/end/role/description` | 公司名称必填；只写 description，不拼接 achievements |
| 项目名称 / 时间 / 角色 / 描述 / 链接 | `projects[].name/start/end/role/description/url` | 项目名称必填；只写 description，不拼接 responsibilities/achievements |
| 大赛经历 | `awards` 中类型含竞赛/大赛/比赛的记录 | 由已确认奖项拼成文本行；没有竞赛奖项则不写 |
| 大赛等级 | 竞赛奖项的 `level` | 国际级、国家级、省级/省市级、院校级/校级；有值但无法归类时落「其他级别」 |
| 奖励与荣誉 | `awards` 中非竞赛类记录 | 由奖学金、荣誉称号等已确认奖项拼成文本行 |
| 论文名称 / 描述 | `papers[].title/details` | 名称必填；最多 10 条；描述只写 details |
| 论文发表状态 | `papers[].publishedAt`；`submissionChannel` 明确含「投稿中」时 | 有发表日期 -> 已发布；明确投稿中 -> 投稿中；否则人工 |
| 论文发表等级 | `papers[].venue` 中的显式 SCI/EI/CCF-A/B/C 标记 | 不根据会议名外部知识猜测；无显式标记时保持人工 |
| 个人主页 | `portfolio[].url` | 有效 URL 生成一行；平台按域名映射，未知网站用「个人网站」；无 URL 的上传附件不处理 |
| 技术开发语言 | `basic.skills` 中与 14 个页面选项精确匹配的词 | 不把非开发语言技能兜底为「其他」 |
| 其他信息 | 待确认（`selfEvaluation` 是否可写） | 暂不自动写 |
| 招聘信息来源 | 无来源 | 必填人工项，交给用户选择 |
| 简历附件 / 作品 / 其他附件 | 本地文件 | 全部人工，禁止点击上传 |
| 声明条款 | 无来源且需本人操作 | 人工，禁止点击 |

## 四、运行时 DOM 与全状态证据

### 1. 全状态表

| 状态 | 取得方式 | 关键 DOM | 结论 / 操作边界 |
| --- | --- | --- | --- |
| 未登录 | 新 profile 打开目标页 | 跳转 `/login`，出现支付宝/微信登录 | 不登录；等待用户手动登录 |
| 初始-意向确认 | 登录后打开目标 URL | `.ant-steps-item-process` 文案「意向确认」；`li.positionCard___*#<cartId>`；工作城市复选框；`button`「确认意向并继续」 | 不选「调整意向」；只从 `targetLocations` 选城市后继续 |
| 空简历编辑态 | 真实账号详情 `content: null` | `#resumeWrapper`、`#schoolPersonalInfo`、`#schoolEducation`、`#schoolPractice`、`#schoolProject`、`#schoolReward`、`#schoolPaper`、`#schoolEnclosure`、`#schoolOther`、`#schoolClause`；27 个可见 `.ant-form-item`；1 个空教育卡；无语言/实习/项目/论文/主页记录 | 进入编辑态，不点保存 |
| 空简历过渡态（意向确认后） | 真实页点击「确认意向并继续」后逐 20ms 采样 | 约 80–166ms 内短暂出现第 2 步「简历确认」占位态：`#resumeWrapper` 可见、`#schoolPersonalInfo` 无 `.ant-form-item`、按钮为「上一步」「编辑简历」「投递简历」；随后自动重绘为编辑态（出现「保存简历」与 `.ant-form-item`） | 先等它落定；已进入编辑态时直接把「编辑简历」门控视为完成，不点击预览态按钮 |
| 已保存预览态 | 本地拦截 `/api/campus/resume/detail` 注入 `TEST_*` 数据 | 区块仍在，但字段是 `.viewBase` 只读展示；无 `.ant-form-item`；底部出现「上一步」「编辑简历」「投递简历」 | 点「编辑简历」进入编辑态；不点「投递简历」 |
| 已有值编辑态 | 本地预览态点击「编辑简历」 | 2 条教育、1 条语言、1 条实习、1 条项目、1 条论文、1 条主页；50 个字段被识别为已有值；按钮变为「取消编辑」「保存简历」 | 已有记录整组保护；不覆盖、不保存 |
| 记录新增态 | 真实空编辑态逐个点击「添加教育经历 / 添加语言类别 / 添加实习经历 / 添加项目经历 / 添加论文 / 添加个人主页」 | 教育卡 `formDynamicItem` 增到 2 条，语言出现 `languagesItem`，其余各出现 1 条；字段 id 追加 `_1` 等；无保存接口调用 | 增栏以记录数增长为准；不点删除 |
| 校验失败态 | 空姓名输入聚焦后 Tab 失焦 | `.ant-form-item-has-error.ant-form-item-with-help`；`.ant-form-item-explain-error` 文案「不能为空」 | 单字段报错不阻断其他字段；不触发保存 |
| 保存/投递成功态 | 不触发 | 源码底部按钮与确认弹窗文案可见 | 永不点击「保存简历」「投递简历」「确认投递」；不验证服务端写入 |

### 2. 区块与记录容器

| 区块 | 锚点 | 记录容器 | 新增入口 |
| --- | --- | --- | --- |
| 简历解析/上传 | `#resumeAnalysis` | 无 | `.ant-upload-drag` 文件输入（禁止点击） |
| 个人信息 | `#schoolPersonalInfo` | 单表单 | 无 |
| 教育经历 | `#schoolEducation` | `[class*="formDynamicItem"]` | 按钮文案「添加教育经历」 |
| 语言类别 | `#schoolEducation` 内 | `[class*="languagesItem"]` | 按钮文案「添加语言类别」 |
| 实习经历 | `#schoolPractice` | `[class*="formDynamicItem"]` | 按钮文案「添加实习经历」 |
| 项目经历 | `#schoolProject` | `[class*="formDynamicItem"]` | 按钮文案「添加项目经历」 |
| 大赛经历与荣誉 | `#schoolReward` | 单表单 | 无 |
| 论文发表 | `#schoolPaper` | `[class*="formDynamicItem"]` | 按钮文案「添加论文」；列表最多 10 条 |
| 附件上传 | `#schoolEnclosure` | 单表单 | 作品/其他两个上传按钮（禁止点击） |
| 个人主页 | `#schoolOther` 内 | `[class*="homepageItem"]` | 按钮文案「添加个人主页」 |
| 其他 | `#schoolOther` | 单表单 | 无 |
| 声明条款 | `#schoolClause` | 两个 Checkbox | 无（禁止勾选） |

### 3. 控件证据

| 控件 | 真实 DOM / 事件节点 | 真实值位置与回读 | 弹层归属与关闭 |
| --- | --- | --- | --- |
| Ant Select 单选 | `.ant-select-selector` 触发点击；输入是 `.ant-select-selection-search-input`，`role=combobox` | 值是 `.ant-select-selection-item[title]` 或文本，不是搜索 input 的 value | `.ant-select-dropdown` 挂在 `body > div`；点选项后自动关闭；Esc 可关闭 |
| Ant Select 多选 | `.ant-select-multiple`；`.ant-select-selection-overflow` | 阅读每个 `.ant-select-selection-item` 的 title/文本 | 同上；逐个选项选择后保持打开，最后 Esc 关闭 |
| 国家/地区 | 5 项单选；`showSearch=false`；搜索 input 只读 | 选项：中国、中国香港、中国澳门、中国台湾、其他 | 下拉虚拟列表实测只有 5 项；不把其他国家自动映射「其他」 |
| 地区远程搜索 | Select 显示 labelInValue；输入 `input.ant-select-selection-search-input` 可搜索 | 选中后 `.ant-select-selection-item[title]` 显示 `中国-上海-上海` 等完整路径；输入 value 清空 | `/api/region/search` 请求 `{key}`；搜索「上海」返回 1 项，搜索「上海市」返回空；须先去掉行政后缀 |
| 学校 AutoComplete | `.ant-select-auto-complete`；input id 形如 `editForm_educations_0_school` | 选中后 input.value 是学校全称，无 `.ant-select-selection-item` | 输入触发 `/api/school/search`；候选列表精确匹配后点击；Esc/失焦关闭 |
| 月份 Picker | 每个时间字段含 2 个 `.ant-picker`，input 只读；点击 input 打开 `.ant-picker-dropdown` | 输入框 value 为 `YYYY-MM`；结束「至今」时 value 为空且 placeholder 为「至今」 | 下拉挂在 `body > div`；先点 `.ant-picker-year-btn` 进入年份面板，点 `.ant-picker-cell[title="YYYY"]` 回月份面板，再点 `.ant-picker-cell[title="YYYY-MM"]`；结束面板底部 `.ant-picker-footer-extra a`「至今」；Esc 或选中后关闭 |
| Ant InputNumber | `input.ant-input-number-input[role=spinbutton]` | input.value | 无弹层 |
| 文本 / 多行文本 | `input.ant-input` / `textarea.ant-input` | input/textarea.value | 无弹层 |
| 手机号复合控件 | `.ant-input-group-wrapper` 内先有区号 `.ant-select`，再有 `input.ant-input` | 必须读手机号 input.value，不能把区号 86 当手机号 | 本适配器不改区号 Select |
| 文件上传 | `.ant-upload input[type=file]`；简历文件 accept `.pdf,.doc,.docx` | 只看是否有上传列表，不处理文件内容 | 禁止点击或触发 change |
| 声明条款 | `#schoolClause .ant-checkbox-group` 两个 Checkbox | 只记录未处理，不操作 | 禁止点击 |
| 底部操作 | `#bottomBarFixed` 内按钮 | 编辑态：「上一步」「保存简历」；预览态：「上一步」「编辑简历」「投递简历」 | 仅允许点「编辑简历」；不点保存/投递/取消编辑 |

### 4. 真实页面取证操作记录

1. 用指定 profile 打开目标 URL，首次跳转 `/login`，由用户手动登录后重新进入目标页。
2. 只读确认当前账号 `/api/campus/resume/detail` 返回 `content: null`；未读取或记录任何真实候选人字段值。
3. 意向确认页选择第一个可用工作城市进入第 2 步，只触发阅读型接口；未保存、未投递。
4. 教育时间、国家、学历、学校搜索、地区搜索、语言等级、大赛等级逐个打开并核验 DOM；所有值写入测试均在关闭浏览器后丢弃，没有点击保存或上传。
5. 空姓名失焦取得校验失败 DOM；没有点击「保存简历」。
6. 本地拦截 `/api/campus/resume/detail` 注入脱敏 `TEST_*` 数据，渲染真实组件的已保存预览态和已有值编辑态；未发出写请求。

## 五、动作状态机

```text
打开 /campus-apply
  ├─ 未登录 / 结构不匹配 -> 不识别，不降级到通用层
  ├─ 第 1 步「意向确认」
  │    ├─ 已有工作城市勾选 -> 保留
  │    ├─ 缺失且 targetLocations 有交集 -> 勾选第一个交集城市
  │    └─ 没有交集 -> 人工，不点击继续
  │    -> 点击「确认意向并继续」 -> 等待进入第 2 步（空简历会短暂出现占位预览再自动进编辑态） -> 重新采集
  └─ 第 2 步「简历确认」
       ├─ 已保存预览态 -> 点击「编辑简历」 -> 重新采集为编辑态
       ├─ 过渡态已自动进入编辑态 -> 不点击，直接视为编辑门控完成
       └─ 编辑态
            ├─ 单个字段已有值 -> 保留，不覆盖
            ├─ 重复记录组存在任何已有记录 -> 整组保护，不追加、不改写
            ├─ 缺少记录 -> 点击明确「添加…」按钮 -> 以计数增长确认 -> 重新采集
            ├─ 字段为空且有确认来源 -> 写入 -> 回读验证
            └─ 无来源 / 文件 / 条款 -> 记录人工原因，保持原状
```

执行顺序与规则：

1. 先执行页面门控（意向确认、编辑简历），门控成功后必须重新采集再规划。
2. 单记录区块按字段占用独立判断；重复记录区块只要出现任何已有值，整组保留，避免按 DOM 序号强配资料。
3. 增栏只点击按钮文案明确的入口，并以记录数增长作为成功依据；单个增栏失败只阻断当前记录组。
4. 每个字段写入后重新采集并逐字段回读；失败只影响当前字段，不阻断其他独立字段或记录组。
5. 不声明 `save_record`，不点击整页保存、最终投递、确认投递、上传、删除和条款。
6. 已尝试的动作按 `actionId` 去重，重采后不会无限循环。

## 六、失败作用域矩阵

| 作用域 | 触发 | 结果与恢复 |
| --- | --- | --- |
| 字段 | 选项缺失、选项歧义、日期精度不足、超长、回读不一致 | 保持原值，记录 `status=failed` 或 `manual` 与具体 reason；继续后续字段 |
| 单记录字段 | 已有值 | 记录 `existing_value_preserved`，不写入 |
| 重复记录 | 该组任意记录已有值 | 整组记录 `existing_record_preserved`，不追加、不改写 |
| 记录组 | 增栏后计数未增长 / 找不到增栏入口 | 记录 `record_add_unavailable`，当前组停止，其他组继续 |
| 字段门控 | 没有 `targetLocations` 交集或页面候选不匹配 | 记录 `no_target_city_match` / `target_city_required`，不点继续 |
| 页面门控 | 「确认意向并继续」未进入第 2 步 | 记录 `intention_step_not_advanced`，本轮停止 |
| 空简历过渡态 | 意向确认后先渲染「简历确认」占位态、随后自动进入编辑态 | 等待落定；若门控执行时已在编辑态则直接视为完成，不误报 `step_gate_unavailable` |
| 弹层 | 下拉或日期面板未打开 / 无法关闭 | 关闭残留弹层并记录 `popup_not_opened` / `popup_not_closed`；不扩散到无关字段 |
| 页面 | URL 不匹配、登录页、结构不符 | 返回结构不可用，不降级到通用层 |
| 策略 | 文件、声明条款、保存、最终投递 | 永不执行，记录 `file_metadata_local_only` / `user_consent_required` 等人工原因 |

## 七、脱敏 Fixture 场景清单

适配器编码前已确定以下测试场景，Fixture 只复现上述源码与真实 DOM 结论，不代表实站已通过：

1. 意向确认门控：已有工作城市保留；按 `targetLocations` 顺序选交集城市；无交集不点继续；确认后切换到第 2 步。
2. 空简历编辑态：识别 8 个业务区块、1 个空教育卡和所有增栏入口；不点保存/投递。
3. 个人信息：姓名/邮箱/手机号必填；手机号区号 86 独立保留；国家 5 项精确匹配；学校所在城市按最高学历和 `中国-省-市` 匹配。
4. 教育多记录：从 1 条空卡增加到 3 条；逐条写入学历、月份范围、支持至今、学校精确搜索、院系、专业、排名、GPA、导师、实验室、研究方向。
5. 教育保护：已有教育卡整组不被覆盖，不自动追加；已有字段值保护。
6. 语言记录：新增多行、语种/等级别名、未支持语种不新增空行、重复语言校验。
7. 实习与项目：新增多条记录，月份范围、至今、公司/项目名称、职位/角色、描述、项目链接；不拼接 achievements/responsibilities。
8. 大赛荣誉：竞赛与非竞赛分流；大赛等级多选与别名；国家奖学金仅明确命中才写是。
9. 论文：最多 10 条；标题、描述、明确出版状态；没有显式等级的论文保持人工。
10. 个人主页与附件：portfolio URL 生成主页行、平台域名推断；文件上传和条款点击计数始终为 0。
11. 预览态与编辑态：点击「编辑简历」后重新采集；已有值全部保留；保存/投递按钮 0 次点击。
12. 失败与回读：学校/地区无候选、歧义、日期面板不可用、增栏计数不变、读取回读不一致、校验错误 DOM。
13. 安全审计：登录、验证码、上传、保存、删除、条款、最终提交和确认投递点击均为 0。
14. 空简历过渡态：确认意向后的短暂「简历确认」占位态自动进入编辑态；门控等待落定，不误报 `step_gate_unavailable`，也不点击「编辑简历」「投递简历」。
15. 分步与增栏后的任务同步：运行时在快照结构变化后重新登记快照和新增动作，结束时 `filled` 结果通过服务端 `unknown_result_action`、`summary_mismatch`、`duplicate_field_result` 和覆盖率核对。

## 八、实现与验收边界说明

1. 扩展本地路由需要新增专用适配器。为避免修改共享契约 `packages/contracts` 中的平台枚举，适配器在扩展内部以 `platform: 'generic'` 承载，`parser` 固定为 `antgroup-antd-v1`，并仅在 `talent.antgroup.com/campus-apply` 结构匹配时启用；结构不匹配不降级通用层。Web 任务页会按解析器区分蚂蚁来源，但平台字段仍显示 `generic`。若后续需要独立平台统计，必须另行确认并修改共享契约。
2. 当前 `scripts/auto-verify.mjs` 的 DOM 审计选择器只覆盖 Ant Design 3 的 `.ant-row.ant-form-item`，蚂蚁页面是 Ant Design 4 的 `.ant-form-item`，直接运行会漏报必填未填和页面错误。为满足第 6 条字段级验收，需对该验收脚本做兼容 Ant Design 4 的最小通用修复：补 `.ant-form-item`、`.ant-form-item-explain-error`、`.ant-select-selection-item` 和 `.ant-picker-input input` 的只读审计；不修改 Web、服务端、共享契约、字段目录或其他平台适配器。
3. 当前登录账号没有已保存简历，真实 B 级验收可覆盖空简历编辑、多记录新增、字段写入与回读；已保存预览态和已有值保护由本地读取拦截和脱敏 Fixture 覆盖，不能把 Fixture 结果表述为真实账号已有值验收。
4. 适配器不声明保存动作；真实页面验收结束时停留在编辑态，不点击「保存简历」「投递简历」或任何上传、条款按钮。
5. 分步页面与增栏会改变快照字段集合。扩展运行时原先只在开始填写时登记一次服务端会话，结束时按最终快照计算覆盖率，会被服务端判为 `unknown_result_action`。本次只改扩展运行时（`extension/src/runtime.ts`）：结构变化后重新提交新快照并补登新增动作/人工字段，普通字段写入不重复登记；未改 Web、服务端、共享契约、字段目录和其他平台适配器。
6. 真实页复测暴露空简历意向确认后会短暂出现「简历确认」占位态再自动进入编辑态。适配器已增加等待落定和「已在编辑态则门控直接完成」处理，并在脱敏 Fixture 中用 `transient` 参数复现；真实页验收结果因此不再包含多余的门控动作。
7. 真实页最终验收（扩展 0.2.26，指定 profile/端口/报告）：状态 `closed`，`filled 107 / failed 0 / manual 14`，页面报错 0，必填未填仅「招聘信息来源」（`no_profile_source`）。当前账号依旧没有已保存简历，真实页未覆盖已有值编辑态与已有记录保护，这两项只有本地读取拦截 + Fixture 证据。
