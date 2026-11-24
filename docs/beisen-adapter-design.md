# 北森 Phoenix 适配器设计与真实页面证据

更新时间：2026-11-24

## 当前结论

北森目标页已完成真实页面取证，并建立了独立的采集与控件执行模块。当前证据覆盖页面识别、12 个区块、51 个字段元数据、主要控件弹层、逐字段回读和重复记录结构。v0.1.15 已在运行时离线规则路径接入增栏状态机、文本重绘后回读和学习形式唯一映射；2026-11-24 用户确认真实页面问题修复，阶段暂停。

本轮没有保存、提交、上传文件或同意条款。页面中的个人值、完整 query、`jobAdId` 和 `userId` 未写入仓库。

## 页面基线

| 项目 | 已确认事实 |
| --- | --- |
| 租户 | `wondersharecampus.zhiye.com` 万兴科技校招 |
| 页面类型 | 北森 Phoenix 标准申请表 |
| 表单根 | `.form-root` |
| 标准记录 | `.ux-standard-form > .form` |
| 字段行 | `.form-item.form-item--phoenix` |
| 字段标签 | `.form-item__text` |
| 必填标记 | `.form-item__required` |
| 区块数 | 12 |
| 普通字段行 | 49 |
| “至今”控件 | 2 个，分别属于实习和项目 |
| 采集字段总数 | 51 |
| iframe | 0 |
| 开放 Shadow DOM | 0 |

区块顺序：

1. 上传简历
2. 投递意向
3. 个人信息
4. 求职意向
5. 教育经历
6. 实习经历
7. 项目经历
8. 获奖情况
9. 证书
10. 附加信息
11. 简历附件
12. 附件

## 控件与交互证据

| 控件 | 稳定结构 | 执行动作 | 回读 |
| --- | --- | --- | --- |
| 文本 | `.phoenix-input__input` | 原生 setter，派发 input/change | `input.value` |
| 多行文本 | `.phoenix-textarea__realTextarea` | 原生 setter，派发 input/change | `textarea.value` |
| 单选 | `.phoenix-radio-group__radioItem` | 点击内部 `.phoenix-radio` | `.phoenix-radio--checked .phoenix-radio__radio-text` |
| 普通下拉 | 触发点 `input.phoenix-select__input` | 点击触发点，点击 portal 内 `.phoenix-selectList__listItem` | `.phoenix-select__content` |
| 搜索下拉 | `.phoenix-selectList--search` | 先填写搜索框 `placeholder="搜索"`，再点击精确选项 | 同上 |
| 多选下拉 | `.phoenix-select--multi` | 点击 `.phoenix-checkbox__realInput`，再点击 footer 确定 | `.phoenix-select__tag` |
| 民族字典 | `.constant-main-selector-container` | 点击 `.list-item-container` 内的单选 SVG，再确定 | 选择器展示区 |
| 地区 | `.area-selector-container` | 搜索目标省份，点击 `.area-item-container` 内单选 SVG，再确定 | 选择器展示区 |
| 日期 | 日历图标 + `.phoenix-date-picker` | 填写 `.phoenix-calendar-input` 的 `YYYY-MM-DD`，按 Enter | `.phoenix-select__content` |
| 年月 | `.phoenix-calendar-month-calendar` | 年面板选年，月面板选 `N月` | `.phoenix-select__content` 的 `YYYY-MM` |
| 学校 | `.phoenix-auto-complete-container` | 逐字输入至少 2 个字符，等待 `.phoenix-selectList__listItem`，点击完整同名项 | `input.value` |
| 至今 | 同记录内 `.phoenix-checkbox` 文本“至今” | 点击复选框包装节点 | 结束时间输入是否 `disabled` |
| 文件 | `input[type="file"]` | 不在自动填写范围 | 只记录人工处理 |
| 增栏 | `[id$="_addButton"]` 且文本以“添加”开头 | 点击后记录数增加 | 重新采集 `.ux-standard-form > .form` |

关键结构细节：

1. 日期控件复用 `phoenix-select` 外壳，日历图标中的 `date_time_picker` 标识是日期分支的稳定信号。
2. 下拉、日期、学校建议都挂在 `.common-unmodeled-layer__layerContent`；portal 宿主可能尺寸为 0，不能据此判断未打开。
3. 民族和地区必须点击单选 SVG，点击文字不会选中。
4. 多选 footer 的点击处理器在 `.phoenix-button__content`，点击外层 `.phoenix-selectList__footerButton` 不一定生效。
5. 日期按 Enter 后值可能已写入但弹层短暂保留；执行器需要在提交后等待弹层关闭，残留弹层必须阻断后续动作。
6. Escape 未关闭日期弹层；外部点击可关闭。运行时已实现固定的 body 外部指针序列作为提交后的兜底。
7. 旧插件浮层 `#jobfill-ark-ui` 在右侧展开时会拦截北森弹层右侧按钮。适配器必须把这种情况标记为 blocked，不能绕过遮挡强行点击。

## 重复记录证据

1. 教育、实习、项目、获奖、证书、附加信息均有增栏按钮。
2. 点击“添加教育经历”后记录数从 1 变为 2，新增记录包含完整空字段。
3. 两条记录复用同一个 `.form` id；执行器不能按 id 区分记录，只能按区块内顺序和记录索引定位。
4. 记录数大于 1 时出现“删除”按钮；本轮只用于回滚取证状态，不进入自动填写计划。
5. 实习和项目结束时间同一记录内有“至今”复选框；该控件没有原生 `checked` 状态，结束时间输入被禁用是当前唯一可靠回读信号。
6. 教育、实习、项目、获奖、证书的增栏 ID 进入 PageSnapshot；运行时完成当前记录回读后增栏，等待记录数精确增加 1，再重新采集和计划。

## 字段映射建议

| 区块 | 字段 | 资料路径或处理 |
| --- | --- | --- |
| 投递意向 | 意向工作地点 | 招聘方选择，保持人工 |
| 投递意向 | 推荐码 | 保持人工 |
| 个人信息 | 姓名 | `basic.fullName` |
| 个人信息 | 性别 | `basic.gender` |
| 个人信息 | 出生日期 | `basic.birthDate` |
| 个人信息 | 邮箱 | `basic.email` |
| 个人信息 | 手机号码 | `basic.phone` |
| 个人信息 | 证件号码 | `basic.idNumber` |
| 个人信息 | 最高学历 | 最高教育的 `level` 派生 |
| 个人信息 | 家庭常驻地址 | `basic.currentLocation.province` |
| 个人信息 | 民族 | `basic.ethnicity` |
| 个人信息 | 籍贯 | `basic.nativePlace.province` |
| 个人信息 | 证件照 | 文件，保持人工 |
| 个人信息 | 毕业届次 | 最高教育结束年份派生，无法确认时不填 |
| 求职意向 | 意向工作城市 | 招聘方选择，保持人工 |
| 求职意向 | 意向城市选择原因 | 保持人工 |
| 求职意向 | 招聘信息获取渠道 | 保持人工 |
| 求职意向 | 期望月薪 | 保持人工 |
| 求职意向 | 预计报到时间 | 未确认字段，保持人工 |
| 教育经历 | 学校名称 | `education[].school` |
| 教育经历 | 开始、结束时间 | `education[].start/end` |
| 教育经历 | 学院、专业、学历 | `education[].college/major/level` |
| 教育经历 | 研究方向、学习形式 | `education[].researchDirection/studyMode` |
| 教育经历 | 成绩、班级排名、专业排名 | `education[].gpa/classRanking/majorRanking` |
| 实习经历 | 单位、部门、职位、内容 | `internships[].organization/department/role/description` |
| 实习经历 | 开始、结束、至今 | `internships[].start/end`，结束为空表示至今 |
| 项目经历 | 项目名称、职务、描述 | `projects[].name/role/description` |
| 项目经历 | 开始、结束、至今 | `projects[].start/end` |
| 获奖情况 | 获奖项、时间、级别 | `awards[].name/date/level` |
| 证书 | 证书名称 | `languages[].certificate`，只接受唯一匹配 |
| 附加信息 | 兴趣爱好、特长 | `basic.hobbies/skills` |
| 简历附件、附件 | 文件 | 保持人工 |

## 代码边界

本轮新增：

1. `extension/src/platforms/beisen/capture.ts`：识别、区块/记录/字段采集、字段回读。
2. `extension/src/platforms/beisen/controls.ts`：文本、单选、下拉、多选、字典、地区、日期、年月、学校、至今动作。
3. `extension/src/platforms/beisen/index.ts`：北森适配器公开入口。
4. `extension/src/platforms/beisen/snapshot.ts`：转换为共享 PageSnapshot。
5. `extension/src/platforms/beisen/planner.ts`：规则计划与“至今”语义。
6. `fixtures/beisen/application.html`：只复现已确认结构的脱敏 Fixture。
7. `extension/test/beisen.test.ts`：识别、分类、回读、计划和采集边界测试。
8. `fixtures/beisen/state-machine.html` 与 `scripts/beisen-flow-smoke.mjs`：验证重复记录增栏、记录数不变失败和延迟重绘回读。

没有修改 Moka 适配代码。北森在 `RecruitmentRuntime` 中走隔离的适配器路径，不修改通用 `PageCapture` 或 `FormExecutor`；等 `PlatformAdapter` 迁移完成后再收口。

## 验证记录

1. 真实页面采集：`detectBeisenPage(document) === true`，12 个区块、51 个字段。
2. 真实页面控件类型分布：`select 9`、`text 17`、`radio 1`、`day 3`、`area 2`、`dictionary 1`、`file 3`、`multi_select 1`、`textarea 5`、`autocomplete 1`、`month 6`、`checkbox 2`。
3. 脱敏 Fixture 采集结果与真实页面一致：12 个区块、51 个字段、同一类型分布。
4. 真实页面控件烟测通过：文本填写与清空、搜索下拉、多选、民族字典、地区、日期、年月、跨年代年月、学校自动完成、单选、至今开关。
5. 所有烟测值均使用合成值；结束后重新打开同一表单，确认测试字段恢复为空，没有保存或提交。
6. 地区控件在本租户是省级单选；输入 `广东省/深圳市` 时只提交并回读 `广东省`。
7. 旧插件浮层展开时，地区/多选右侧确认按钮可能被 `#jobfill-ark-ui` 拦截；隐藏该测试环境浮层后动作通过。适配器将实际遮挡返回 `blocked`。
8. v0.1.14 运行时烟测：使用合成确认资料在同一真实页面执行，结果为 28 filled、0 failed、23 manual；manual 主要为 Web 未填写资料、招聘方选择、文件字段和增栏限制。
9. `npm run check` 通过 166/166 自动测试、类型检查、三端构建和 26 份仓库 JSON 校验。
10. v0.1.15 本地 `test:beisen` 通过：教育、实习、项目各从 1 条增为 2 条，10 filled / 0 failed；延迟清空证件号码被最终回读判 failed；增栏记录数不变时该区块停止继续增加。
11. 2026-11-24 用户确认真实页面已知问题修复；未提供 Session ID、summary 或字段明细，因此不扩写真实成功指标。

## 暂停后未覆盖

1. 服务端北森计划尚未执行；当前继续使用隔离的运行时离线规则路径。
2. 文件上传、证件照、手机区号和证件类型复合按钮保持人工。
3. 当前只验证一个北森租户；其他北森版本、租户级地区深度和自定义控件仍需脱敏 Fixture。
4. 后续重启条件和整体方法见 `docs/beisen-closeout.md`、`docs/ats-beisen-lessons.md`。
