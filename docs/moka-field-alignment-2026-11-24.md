# Moka 字段对齐复盘（2026-11-24）

本轮对齐 v0.1.11 真实 Session 的字段结果、当前 Web 简历填充状态和 Moka `apply-form` 表单结构。只记录字段标签、路径和状态，不记录答案值。

## 结论

1. v0.1.11 真实 Session 为 49 filled、1 failed、48 manual、2 skipped；93 个采集字段中 40 个形成映射。
2. 49 个成功项包含 4 条实习、1 条项目、2 条教育、2 条语言和基本信息，说明多记录增栏和主选择控件已稳定。
3. 48 个 manual 分为 20 个 Web 有字段但未填、26 个 Web 缺字段或招聘方选择、2 个用户专用控件。
4. 唯一“Web 有数据但自动填写未实现”的字段是出生日期，Moka 使用 `day_info` 只读日期选择器。
5. 本轮新增 4 个 Web 字段，Moka 的微信号、其它技能、个人爱好、英语证书获得时间可进入计划。

## 已自动填写

| 区块 | Moka 字段 | Web 路径 | 状态 |
| --- | --- | --- | --- |
| 基本信息 | 姓名、性别、手机区号、手机号码、邮箱、紧急人联系电话、证件号码、民族、籍贯 | `basic.*`、`derived.phoneCountryCode` | 回读通过 |
| 教育经历 | 学校名称、就读时间、专业名称（2 条） | `education[].school/start/end/major` | 回读通过 |
| 实习经历 | 是否有实习经历、公司名称、起止时间、职位名称、工作职责（4 条） | `internships[].*` | 回读通过 |
| 项目经历 | 是否有项目经验、项目名称、起止时间、职务、项目描述 | `projects[].*` | 回读通过 |
| 语言能力 | 英语等级、英语分数、语言能力（2 条） | `languages[].certificate/score/name` | 首条通过，第二等级选项不匹配 |

## Web 有字段但未填

这些字段已在 Web 存在，补齐后会自动进入 Moka 计划。

| Moka 字段 | Web 路径 | 说明 |
| --- | --- | --- |
| 证件类型 | `basic.idType` | 与证件号码同行的前缀下拉 |
| 国籍/地区 | `basic.nationality` | 标准下拉 |
| 毕业时间（月） | `derived.highestGraduation` | 依赖教育 `level`；当前两条教育 `level` 为空 |
| 受教育类型 | `education[].studyMode` | 2 条记录 |
| 学历 | `education[].level` | 2 条记录；同时影响毕业时间派生 |
| 院系 | `education[].college` | 2 条记录 |
| 研究方向 | `education[].researchDirection` | 2 条记录 |
| GPA | `education[].gpa` | 2 条记录 |
| 项目成果 | `projects[].achievements` | 当前项目记录为空 |
| 项目中职责 | `projects[].responsibilities` | 当前项目记录为空 |
| 听说能力、读写能力 | `languages[].proficiency` | 两项共用同一熟练程度 |
| 第二语言英语分数 | `languages[].score` | 第二条语言记录为空 |

## Web 缺字段或招聘方选择

| 类别 | Moka 字段 | 处理 |
| --- | --- | --- |
| 本轮已补字段 | 微信号、其它技能、个人爱好、英语证书获得时间 | 新增 `basic.wechat`、`basic.skills`、`basic.hobbies`、`languages[].certificateDate` |
| 建议后续补字段 | 意向工作地点 | Moka 为多选标签，需单独适配后再映射 |
| 建议后续补字段 | 是否有校内活动、专利、竞赛、奖学金 | 需要“有/无”的明确资料语义，不能由空记录推断“否” |
| 招聘方问题 | 输入职位关键字、推荐码、获取招聘信息渠道、是否内推 | 每次投递不同，保持人工 |
| 用户选择 | 健康状况、是否有亲友受雇、岗位/地点调剂、面试地点 | 保持人工 |
| 用户专用控件 | 出生日期（年龄）、背景调查同意 | 出生日期需日期选择器适配；背景调查不自动勾选 |
| 无标签字段 | 3 个 `未识别字段` | 已补 `placeholder/name` 诊断，下一次运行确认 |
| 选项不匹配 | 第二条英语等级（剑桥商务英语中级） | 不在 Moka 选项内，保持人工 |

## 控件未实现

出生日期是 `day_info` 只读 `DatePicker`。源码快照确认弹层使用 Sugar Design `sd-Calendar-*`，真实 DOM 为 `div.sd-Dropdown-container` 加只读 input。当前缺少真实弹层 DOM，按项目规则不猜选择器，暂不写适配器。

## 本轮改动

1. `packages/contracts`：`basic` 新增 `wechat/skills/hobbies`，`languages` 新增 `certificateDate`。
2. `packages/profile`：字段目录升至 `2026-11-24.1`，补齐 4 个字段的标签和别名。
3. `web`：资料表单增加 4 个字段，教育提示补充“学历为空时毕业时间无法派生”。
4. `extension`：诊断明细增加 `placeholder/name`；版本升至 v0.1.12。
5. 检查：`npm run check` 通过 146/146 自动测试、类型检查、三端构建、47 份 JSON 校验。

## 下一步

1. 用户补齐“Web 有字段但未填”的 20 个字段，尤其是学历/学位、院系、GPA、研究方向、项目成果/职责、语言熟练度。
2. 手动加载 v0.1.12 复跑真实 Moka，确认新增 4 个字段和毕业时间进入计划并回读。
3. 用新诊断确认 3 个无标签字段的 `placeholder/name`。
4. 出生日期需先采集真实日期弹层 DOM，再按 `sd-Calendar-*` 源码证据实现。
