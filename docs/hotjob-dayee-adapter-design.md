# Hotjob Dayee 招聘表单适配器设计

更新时间：2026-11-24

## 结论

Hotjob 当前页面可按独立 `dayee` 适配器接入，页面技术栈是 Ant Design 3，不是北森 Phoenix，也不是 Moka Sugar Design。

本轮已完成真实页面取证、只读采集、字段映射、日期精度策略、控件执行模块和脱敏 Fixture。文本、普通下拉、学校搜索、专业字典、日期、单选和动态增栏已通过 Fixture 字段级回读。

本轮交付对应插件 `0.1.29`、字段目录 `2026-11-24.10`。

最新日志确认首轮失败不是选择器缺失，而是 Dayee 页面误走通用采集：58 个字段只映射 10 个，单选选项被拆成独立字段，首个“毕业年份”下拉未关闭后整页 blocked。当前运行时已改为 Dayee 专用采集、计划和执行路径。

Hotjob 每 60 秒自动保存整张表单，真实取证中已观察到 `POST /resume/info/edit`。运行时在修改页面前必须显示确认；取消后不写入任何字段，确认后才继续。

Dayee 现在同时接入服务端 Session：用户确认自动保存后，插件创建任务、分析页面并登记本地计划动作元数据，填写结束回传逐字段结果。登记不包含答案值。

v0.1.23 修复日期弹层关闭误判：真实 Session 中出生日期已正确填写、弹层已经关闭，但旧逻辑在外部点击后立即判定失败。当前关闭流程会等待异步关闭，再回读日期值；未执行的普通字段也会补记为 skipped。

v0.1.25 补条件字段重采集：选择“国籍=中国”后出现的“民族/籍贯”会进入后续计划。“籍贯”是 Ant Design TreeSelect，页面只接受城市值“驻马店市”；计划层从 `basic.nativePlace.city` 取值，执行层搜索并点击树节点。

v0.1.26 修复最新真实 Session 的三个阻塞点：`籍贯.*` 的英文句点被纳入标签归一化；`学历` 将 `硕士/博士` 映射为页面的 `硕士研究生/博士研究生`；学校搜索改为先输入搜索词再等待候选，并在组合框点击未展开时尝试下拉箭头。

v0.1.26 真实 Session `beac92e8-d29f-439b-8b99-454117f70afc` 为 41 filled / 7 failed / 54 manual / 5 skipped，扩展、runtime、Session 版本一致，parser 为 `dayee-antd-v1`。主体字段已跑通；剩余失败为籍贯 `select_control_not_found`、毕业学校/学位 `select_readback_mismatch`、专业/一级学科/语言等级/奖励级别 `option_not_found`。

v0.1.27 处理日期精度和籍贯触发器：Hotjob 日期渲染器固定按 `YYYY-MM-DD` 解析和回传，确认简历中的经历日期只有年月，不能补造“日”；Web 经历日期改为可选日，补齐后 Dayee 才生成 `set_date`。籍贯 TreeSelect 在没有 `[role="combobox"]` 时回退到 `.ant-select-selection` 触发，不再误报 `select_control_not_found`。

v0.1.28 处理奖励荣誉：页面的“奖励级别”只有“国家级及以上”和“其他”两个选项；`planDayee()` 将已确认级别映射到这两个选项，`校级/省级/市级` 等非国家级及以上选“其他”，国家级、国际级、全球级、世界级选“国家级及以上”。v0.1.27 真实 Session 中 `add:dayee:awards:0` 成功、`add:dayee:awards:1/2/3` 被跳过，确认级别失败会让 `recordTaskCanAdvance` 判定记录未完成，从而阻断后续奖励增栏；映射后第一条奖励可完成回读，后续奖励继续新增。

v0.1.29 处理“学历类型”：页面字段实际对应 Web 的“学习形式”。新增 Dayee 精确映射 `学历类型 -> education[].studyMode`，并按页面四个选项“全日制统招/自考/成教/其他”做保守模糊匹配；`全日制/统招 -> 全日制统招`，`自考 -> 自考`，`成教/成人教育/成人高等教育 -> 成教`，其他非全日制或海外形式回退“其他”。空值保持人工。

## 真实页面证据

1. 页面为 `wecruit.hotjob.cn` 下的 `resumeOperation.html`；仓库只记录 hostname 和 pathname，不保存完整 query、`resumeId`、`tid`、`pid` 或 `qTid`。
2. 页面资源包含 `/pb/js/resumeOperation.js`，本次加载版本标记为 `454b8597bd6c12087284`。
3. 表单根为 `form.ant-form.ant-form-horizontal`，区块为 `.form-cell`，标题为 `.tit-wrap .tit`，单条记录为 `.form-cell-right > .form-cell-inner`。
4. 真实页面采集到 13 个表单区块、61 个 input、2 个 textarea、9 个 button，未发现 iframe。
5. 页面存在 3 个开放 Shadow Root，均来自外部工具；适配器只读取 Hotjob 主文档，不读取这些扩展 UI。
6. 初始结构包含 1 条教育经历和 1 条家庭关系；实习、项目、科研成果、工作、外语、奖励和附件为空。
7. 临时新增的空实习记录只用于确认动态记录结构，取证结束后已通过页面删除确认流程回滚，并核实记录数为 0。

区块顺序：

| 顺序 | 页面区块 | 标准资料分组 |
| --- | --- | --- |
| 1 | 应聘信息 | basic |
| 2 | 个人基本信息 | basic |
| 3 | 求职意向 | basic，招聘方选择保持人工 |
| 4 | 教育经历 | education |
| 5 | 实习经历 | internships |
| 6 | 项目经验 | projects |
| 7 | 科研成果 | papers |
| 8 | 工作经历 | work |
| 9 | 外语水平 | languages |
| 10 | 奖励荣誉 | awards |
| 11 | 家庭关系 | 无标准资料事实，保持人工 |
| 12 | 其他技能 | basic.skills |
| 13 | 附件 | 文件，保持人工 |

## 控件事实

| 控件 | 已确认结构 | 执行方式 | 回读 |
| --- | --- | --- | --- |
| 文本 | `input.ant-input` | 原生 value setter，派发 input/change，失焦 | 重新定位后读取 value |
| 多行文本 | `textarea.ant-input` | 同文本 | 重新定位后读取 value |
| 普通下拉 | `.ant-select`、内层 `[role="combobox"]` | 点击组合框，在 `.ant-select-dropdown` 中选择唯一精确项 | `.ant-select-selection-selected-value` |
| 树形下拉 | `.ant-select` + `.ant-select-tree-dropdown` | 先点 `[role="combobox"]`，缺失时点 `.ant-select-selection`；再搜索城市，必要时展开树节点，点击 `.ant-select-tree-node-content-wrapper` | `.ant-select-selection-selected-value` |
| 学校搜索 | 学校行 `.ant-select` + `input.ant-select-search__field` | 先逐字输入搜索词再等待候选，只接受完整校名或唯一“使用该名称”候选 | 选中后的显示值 |
| 专业字典 | 普通 input，placeholder 以“请选择专业”开头 | 点击后进入 `.ant-modal-wrap.school-wrap`，搜索并点击 `.subject-item`，再点“选择” | 原专业 input 的 value |
| 日期 | `.ant-calendar-picker` | 点击只读展示输入框，在 `.ant-calendar-input` 写入 `YYYY-MM-DD` 并按 Enter；等待异步关闭，外部点击和 Escape 兜底 | `.ant-calendar-picker-input` 的 value |
| 单选 | `.ant-radio-group`、`.ant-radio-wrapper` | 点击对应 label | `.ant-radio-wrapper-checked` 文本 |
| 文件 | `input[type="file"]`、`.ant-upload` | 不执行 | 保持人工 |
| 增栏 | `.add-more` 内的 `.add-more-btn` | 点击父级 `.add-more`，等待记录数精确 +1 | `.form-cell-inner` 数量 |
| 删除 | 非首条记录内的 `.del-btn` | 不进入填写计划 | 仅用于用户或开发清理 |
| 区块保存/清空 | `.form-list-save-btn`、`.reset-btn` | 不执行 | 无 |
| 页面保存/投递 | 底部 `button[type="submit"]`、“投递” | 不执行 | 无 |

关键细节：

1. 下拉 popup 挂在 body 级 portal，不能只在字段行内查找。
2. 学校组件输入文字本身不是已选值，必须完成候选点击和显示值回读。
3. 专业字典必须先选中候选，再点击弹层内唯一“选择”按钮。
4. 日期弹层提交后可能短暂保留，必须等待层关闭；残留时返回 blocked。
5. 隐藏的条件字段必须从采集结果排除，不能用隐藏重复行覆盖可见字段。
6. 同一 label 可能出现可见与隐藏两份，字段定位使用“可见行 + occurrence”。
7. 字段标签尾部的 `*`、`?`、中文句号和英文句点都必须清理；`籍贯.*` 必须归一为 `籍贯` 后再映射。
8. 学历选项按页面文案映射：`硕士 -> 硕士研究生`、`博士 -> 博士研究生`；学位等普通下拉同时尝试原文和去“学位”后缀。
9. 学校搜索必须先输入搜索词再等待候选；点击组合框未展开时再尝试下拉箭头。
10. 奖励级别只有“国家级及以上/其他”；按确认级别做无损桶映射，空级别保持人工，不猜“其他”。
11. “学历类型”不是学历层次，映射到 Web 的学习形式；页面四选项按学历类型桶规则匹配，空值保持人工。

## 记录状态机

推荐流程：

`检测平台 -> 采集区块与可见记录 -> 生成计划 -> 必要时增栏 -> 重新采集 -> 填写当前记录 -> 逐字段回读 -> 下一记录`

1. 空区块没有 `.form-cell-inner`，不能用表单总行数推断记录数。
2. 增栏只准点击当前区块 `.add-more`，成功条件是该区块记录数从 N 精确变为 N+1。
3. 增栏后必须重新采集，不能复用旧 DOM 绑定。
4. 页面记录多于简历记录时保持原状，不删除、不补写。
5. 单个字段失败不阻断同一页面的其他独立区块。

## 日期与人工字段

1. Hotjob 日期渲染器固定使用 `YYYY-MM-DD` 解析和回传，出生日期已验证；页面没有年月选择器，输入年月会被解析成月初并补造日期。
2. Web 字段目录 `2026-11-24.9` 把教育、工作、实习和项目起止时间改为可选日；资料只有年月时仍保持 `YYYY-MM`，不猜测缺失的日。
3. `planDayee()` 只为完整 `YYYY-MM-DD` 生成 `set_date`；年月精度字段标记 `date_precision_insufficient`，面板提示“请在 Web 简历补充日期后重试”。
4. 页面没有“至今”控件；结束时间为空时标记 `ongoing_not_supported`，不能把空值解释成其他日期。
5. 招聘信息来源、工作意向地、岗位调剂、潍坊工作、期望薪酬、身高、体重、家庭关系、学生干部、学习成绩分段、语言等级和离职原因保持人工，除非后续确认标准资料和唯一业务映射。

## 字段映射

本轮新增的 Dayee 精确规则：

| 页面标签 | 标准路径 |
| --- | --- |
| 微信ID | `basic.wechat` |
| 电话 | `basic.phone` |
| 是否最高学历 | `education[].isHighestDegree` |
| 一级学科 | `education[].majorCategory` |
| GPA/CGPA / 领域方向 | `education[].gpa` / `education[].researchDirection` |
| 企业名称 / 工作描述 | `work[]` 或 `internships[]` 对应字段 |
| 项目职务 / 个人工作 | `projects[].role` / `projects[].responsibilities` |
| 论文名称 / 论文补充说明 | `papers[].title` / `papers[].details` |
| 语言等级 / 等级考试得分 | `languages[].certificate` / `languages[].score` |
| 奖励名称 / 奖励级别 | `awards[].name` / `awards[].level` |

已有字段目录继续覆盖姓名、性别、国籍、出生日期、邮箱、电话、教育学校/院系/学历/学位/专业/GPA、公司/职位/描述、项目名称/描述、语言、其他技能等。

## 自动保存保护

页面 bundle 包含 `autoSaveResume = setInterval(saveAll(false), 60000)`。真实取证期间也观察到自动保存请求 `/resume/info/edit/...`。

影响：

1. 只要扩展修改了字段，页面可能在 60 秒内自行写入服务器。
2. 自动保存时机不受扩展控制，用户点击填写时页面可能恰好处于下一个保存周期。
3. 当前产品口径是“不保存、不提交”，因此无法把“用户已点击自动填写”视为允许自动保存。

当前实现：

1. Dayee 专用路径先完成采集、映射和计划，再显示“Hotjob 会在填写过程中自动保存，是否继续”的确认。
2. 取消确认时，计划动作全部记为 skipped，页面不发生任何写入。
3. 确认后才执行字段和增栏动作；该确认不沿用为长期授权。
4. 确认后创建服务端 Session；版本字段不一致时停止 Session 登记，页面执行仍按本地确认资料继续。

## Session 与版本追踪

1. Session 记录 `extensionVersion`、`runtimeVersion`、`platform=dayee` 和 `parser=dayee-antd-v1`。
2. `/v1/sessions/:id/client-plan` 只接收 actionId、fieldId、action type 和 manualFieldIds；请求出现答案 `value` 时校验失败。
3. 服务端校验动作字段必须存在于当前 Snapshot，或属于已识别的重复组增栏按钮；文件、验证码、条款等禁用控件不能登记为执行动作。
4. 扩展版本和页面运行时版本不一致时返回 `runtime_version_mismatch`，旧版本 Session 不进入 v0.1.27 验收。
5. 发生增栏后重新采集 Snapshot、刷新本地计划并登记新动作；最终通过原 `client-event` 回传 `filled/failed/manual/skipped` 和 summary。
6. RuntimeLog 同步记录扩展版本、运行时版本、平台和 parser，侧栏日志与任务详情可对账。

## 代码边界

已新增：

1. `extension/src/platforms/dayee/capture.ts`：平台识别、区块/记录/字段采集、字段重新定位和回读。
2. `extension/src/platforms/dayee/snapshot.ts`：转换为共享 `PageSnapshot`。
3. `extension/src/platforms/dayee/planner.ts`：日期精度和“至今”人工边界。
4. `extension/src/platforms/dayee/controls.ts`：Ant Design 控件动作、字典、日期、增栏和回读。
5. `fixtures/dayee/application.html`：只复现已确认 Ant Design 结构的脱敏 Fixture。
6. `extension/test/dayee.test.ts`：识别、分类、映射和日期规则单测。
7. `scripts/dayee-flow-smoke.mjs`：Fixture 浏览器全链路回归。

已接入 `RecruitmentRuntime` 的隔离 `fillDayee()` 路径。`fillDayeeField()` 和 `addDayeeRecord()` 只在用户确认自动保存后执行。

## 验证记录

1. `npm run typecheck` 通过。
2. `node --import tsx --test extension/test/dayee.test.ts`：10/10 通过。
3. `npm run test:dayee`：专用运行时 13 filled / 0 failed / 6 manual；1 条实习增栏，文本、单选、下拉、出生日期、学校、专业、学历和最高学历均完成回读。
4. 用户取消自动保存确认时状态为 `dayee_auto_save_not_confirmed`，姓名为空且增栏为 0。
5. Fixture 结束后残留弹层 0；文件、保存、提交和模拟自动保存计数均为 0。
6. 实际粘贴 OuterHTML 离线回放：13 个区块、46 个有效字段；通用路径的 58 字段和 Radio 选项拆分已消除。
7. 真实页面取证只记录结构和控件行为；临时空记录已删除并核实回滚。
8. Dayee Session 专项回归覆盖计划登记、版本不一致拒绝、答案值拒收、日志元数据和无值计划载荷。
9. 日期关闭回归模拟 Enter 后弹层仍显示、外部点击 50ms 后才关闭，关闭流程等待后返回成功。
10. `npm run check` 通过 191/191、三端构建和 26 份 JSON 校验。
11. 真实 Hotjob v0.1.26 Session：41 filled / 7 failed / 54 manual / 5 skipped；扩展、runtime、Session 均为 0.1.26，parser 为 `dayee-antd-v1`，无页面级 blocked。
12. v0.1.27 Fixture 回归：13 filled / 0 failed / 6 manual；完整日期写入成功，年月精度的教育起止时间保持 `date_precision_insufficient`；Feishu 36 filled / 0 failed、北森 10 filled / 0 failed 未回归。
13. v0.1.28 奖励级别回归：`校级 -> 其他`、`国家级/国际级 -> 国家级及以上`、`国家级以下 -> 其他`；Dayee 单测 12/12，全量 190/190。
14. v0.1.29 学历类型回归：`学历类型 -> education[].studyMode`；`全日制 -> 全日制统招`、`自考 -> 自考`、`成人高等教育 -> 成教`、`非全日制 -> 其他`；Dayee 单测 13/13，全量 191/191。

## 未覆盖

1. 其他 Hotjob 租户、模板配置和自定义字段。
2. 真实 Session 剩余 7 个失败字段：籍贯、毕业学校、学位、专业、一级学科、语言等级、奖励级别。
3. 文件上传、照片裁剪、多文件附件和条款同意。
4. 招聘方选择字段、家庭关系和页面专有业务枚举。
5. 真实 Web 确认简历到插件的完整 Session。
6. 多选、地区级联、虚拟列表和其他未出现的 Ant Design 变体。
