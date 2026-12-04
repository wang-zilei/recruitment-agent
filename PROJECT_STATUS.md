# 项目状态

更新时间：2026-12-04

## 当前阶段

正式插件保持 `v0.1.33`；Web 字段目录为 `2026-11-27.1`，全字段 Mock 已扩为 11 个重复分组各 3 条。独立通用填写实验版已提交 `eaa1c15`。当前工作树有未提交的站点证据契约迁移，`typecheck` 未通过。

## 当前工作树

1. 未提交 `extension/src/dom.ts` 的标签证据采集、`packages/contracts/src/index.ts` 的 `FieldEvidence`/映射层级契约，以及未跟踪的 `extension/src/sites/site-adapter.ts`。
2. `npm run typecheck` 当前失败 3 处：extension planner、server planner 和 MV3 测试未补齐 `mappingTier` / `mappingEvidence`。
3. 上述改动属于进行中的大厂站点适配基础，不覆盖、不回退，也不计入已验证基线。

## 标准 ATS 基础能力

1. 用户确认 Moka、北森、Feishu 已具备页面识别、标准字段填写、复合控件、重复记录和逐字段回读的基础能力。
2. 该结论覆盖三个平台已完成验证的租户和控件路径，不等于所有租户、全部字段、文件上传或最终申请流程已支持。
3. Moka、Feishu、北森剩余问题统一按“租户/控件长尾”管理，不再作为基础链路 P1 阻塞。

## Web 当前基线

1. 字段目录 `2026-11-27.1`；新增 `basic.healthStatus`、`campusActivities[]`、`papers[].isCoreJournal`、语言综合/听说/读写字段和 `confirmedAbsences[]`。
2. 空记录仍表示未确认；Web 不再提供新的缺席声明入口，`confirmedAbsences` 仅兼容已有数据。已有父级“没有奖项/论文”声明可推导奖学金、竞赛和核心期刊子门控。
3. 校内活动已从项目经历拆出，导入 parser、编辑器、字段目录、剪贴板和 PlanRecord 均独立处理。
4. 任务页按唯一采集字段显示已回读、补资料、需本人、页面不支持、失败和跳过；结构按钮不计入字段成功数。
5. 学习形式改为“全日制统招/全日制非统招/非全日制/海外留学生/其他”；旧“全日制”保持人工提示，不自动猜测统招属性。
6. 用户手动浏览器验收确认 13 个资料分组、无“经历声明”导航和区块、专利成果类型可选、保存和刷新回读正常。
7. “设置 / 备份”支持载入 `fixtures/full-profile.acceptance.backup.json`；11 个重复分组各 3 条，测试逐记录遍历 `fieldCatalog`，导入仍先生成待确认草稿。
8. 论文日期接受 `YYYY-M`、`YYYY.MM`、`YYYY年M月` 等旧格式并统一保存为 `YYYY-MM`；12 个月下拉不再强制搜索。

## Feishu 当前基线

1. 当前插件 v0.1.33，字段目录 `2026-11-27.1`；Feishu 基线 v0.1.21 保持。
2. 当前支持文本、普通下拉、学校搜索、年月范围、仅年份、“至今”、失败回滚、控件遮挡分级、按已验证进度增栏和逐字段回读。
3. `npm run test:feishu`：完整链 36 filled / 0 failed / 7 次增栏 / 0 残留弹层；获奖年份、结束月失败、span 遮挡和 3 条未来年份实习场景通过。
4. 获奖日期 `2025-06-15` 在 Feishu 写为 `2025`；页面使用年份面板，输入 value 精确回读。
5. 真实运行日志中实习第 1 条文本已成功，日期因 `2027` 不在开始年份候选失败；旧规则停止后续实习增栏，项目因年份可用连续新增 2 条。
6. 用户已确认 Feishu 基础填写能力；其他租户、自定义字段、工作经历业务门控、完整 Session 指标和服务端计划仍属长尾。

## Dayee / Hotjob 当前基线

1. 真实页面为 Ant Design 3 简历操作表单，识别为 `dayee`；13 个区块、61 个 input、2 个 textarea、9 个 button、0 个 iframe。
2. 自定义 `fillDayee()` 已接入 `RecruitmentRuntime`；采集、Snapshot、计划、文本、普通下拉、学校搜索、专业字典、日期、单选、增栏和回读均走专用路径。
3. `npm run test:dayee` 通过：专用运行时 13 filled / 0 failed / 6 manual，1 次实习增栏，残留弹层 0，保存/提交/上传 0。
4. 用户粘贴 OuterHTML 离线回放为 13 个区块、46 个有效字段；旧通用路径的 58 字段和 Radio 选项拆分已消除。
5. 真实页面源码包含 60 秒自动保存，会话已观察 `POST /resume/info/edit`；每次写入前必须确认，取消时页面不变。
6. Dayee 专用路径现会在确认自动保存后创建/刷新服务端 Session，登记无答案值的本地计划元数据，并回传逐字段结果。
7. OuterHTML 已保存到 `.local/dayee-live-evidence/2026-11-24/user-outerhtml.html`，SHA256 `33ae780e...d6c56c45`。
8. v0.1.26 真实 Session 为 41 filled / 7 failed / 54 manual / 5 skipped；扩展、runtime、Session 均为 0.1.26，parser 为 `dayee-antd-v1`。
9. v0.1.25 真实 Session 为 10 filled / 2 failed / 31 manual / 19 skipped；`籍贯.` 因英文句点被记为 unknown_field，`学历` 因 `硕士` 未映射到 `硕士研究生` 失败并触发 `page_popup_blocked`，`毕业学校` 为 `popup_not_opened`。
10. v0.1.26 剩余 7 个失败字段：籍贯 `select_control_not_found`、毕业学校/学位 `select_readback_mismatch`、专业/一级学科/语言等级/奖励级别 `option_not_found`；其他租户、可回滚事务、文件、多选和地区级联仍未覆盖。
11. v0.1.27：日期渲染器固定 `YYYY-MM-DD`，年月资料保持 `date_precision_insufficient`；Web 经历日期支持可选日；籍贯 TreeSelect 缺少 `[role="combobox"]` 时回退 `.ant-select-selection`。
12. v0.1.28：奖励级别只有“国家级及以上/其他”；`校级/省级/市级` 等非国家级及以上映射“其他”，国家级、国际级、全球级、世界级映射“国家级及以上”；级别失败不再阻断后续奖励增栏。
13. v0.1.27 真实 Session `d5061d4a-7248-4034-9b54-7d2f741de7e8`：44 filled / 7 failed / 39 manual / 7 skipped；奖励名称已填写，奖励级别失败阻断后续奖励增栏。
14. v0.1.29：“学历类型”映射到 `education[].studyMode`，页面四选项按 `全日制统招/自考/成教/其他` 模糊匹配；当前两条教育记录“全日制”将填“全日制统招”。

## Moka 当前基线

1. 插件 v0.1.33；Moka 采集、Sugar Design、日期组和回读位于独立 `extension/src/platforms/moka/`。
2. v0.1.33 增加平铺语言字段的受限跨区块规则、校内活动/论文/专利派生门控、`study_mode_ambiguous` 和 `gpa_category_required` 提示。
3. 修复 Sugar 日期组成员是内层 label、执行时未回到所属 dropdown，导致教育/实习/项目日期 `popup_unavailable` 的回归。
4. Session 创建时直接记录 platform/runtime/parser；在线 Fixture 已确认 `moka + 0.1.33 + moka-sugar-v1`。
5. `npm run test:moka` 通过普通、外部关闭、门控卡住、不可关闭门控和在线五场景；成功场景 20 filled / 0 failed / 1 manual。
6. v0.1.32 真实 Session `4c215be3-2407-4193-8715-2463b7dead50` 为 46 filled / 3 failed / 34 manual / 6 skipped；英语字段和派生门控当时仍为 unknown，获奖增栏仍为 `record_count_unchanged`。
7. 当前确认简历学习形式仍是“全日制”，页面候选要求明确统分统招属性；需要用户在 Web 改为“全日制统招”后才能无损映射。
8. 页面 GPA 是百分比分段选项，数值 GPA 不能直接映射，继续保持人工。
9. CATL 与 AfterShokz 继续采用“基础适配器 + 租户页面 Profile”；不能用单一 Moka Schema 处理。
10. 下一轮必须用真实 CATL 页面复验英语字段、派生门控、覆盖率、学习形式提示和获奖增栏。

## Moka 版本基线

| 版本 | 真实结果 | 关键修复 |
| --- | --- | --- |
| v0.1.6 | 5 filled / 4 failed / 36 manual / 14 skipped | 真实质量未达标，选择控件失败 |
| v0.1.7 | 25 / 2 / 62 / 4 | Sugar Design 内层点击、弹层根、籍贯级联 |
| v0.1.10 | 31 / 2 / 48 / 4 | `date_group_info` 四段日期 + “至今” |
| v0.1.11 | 49 / 1 / 48 / 2 | 空白门控记录计数、按钮刷新 |
| v0.1.12 | 49 / 1 / 48 / 2 | 字段对齐、Web 新字段；读旧简历 |
| v0.1.13 | 本地 149/149 | 当前简历自动切换、项目增栏、奖学金门控、同义词 |
| v0.1.31 | 用户确认增栏修复 | 空白 Moka 门控记录改用平台 label 识别 |
| v0.1.32 | 46 / 3 / 34 / 6 | 英语/派生门控仍 unknown；获奖增栏失败 |
| v0.1.33 | Fixture 20 / 0 / 1 | 字段声明、覆盖率、跨区块语言、日期组归属修复 |

## Moka 复盘

完整可复用经验见 `docs/ats-moka-lessons.md`。核心结论：

1. 真实源码/DOM/交互证据优先，合成 Fixture 只能复现已确认结论。
2. 选择控件要点在真实事件节点，不在可见包装。
3. 重复组必须按门控展开、再采集、回读、增栏的状态化流程处理。
4. 必填人工字段不应阻断结构增栏；Moka `createBlock()` 不校验当前记录。
5. 保存简历必须自动设为当前简历，否则插件会读旧资料。
6. 诊断必须带 section、controlType、recordIndex、mapped/manual/ignored、placeholder/name。

## 北森交接

1. 状态：2026-11-24 用户确认真实页面已知问题修复；v0.1.15 暂停，不再继续改北森适配器。
2. 证据：真实页面 12 个区块、51 个字段；设计见 `docs/beisen-adapter-design.md`。
3. 方法论：`docs/ats-beisen-lessons.md`；收尾边界与重启条件：`docs/beisen-closeout.md`。
4. 已通过真实页面合成资料烟测：28 filled、0 failed、23 manual；该数据不代表用户本次最终 Session。
5. 未覆盖：服务端北森计划、其他租户、文件类控件和更深地区级联。
6. 边界：不登录、不处理验证码、不上传、不同意条款、不保存、不提交；遮挡时标记 blocked，不猜选择器。

## 北森真实测试结论边界

1. 用户已确认 v0.1.15 真实页面已知问题修复。
2. 用户未提供 Session ID、summary 和字段明细，不扩写本次真实成功指标。
3. 该确认不接受为全部北森租户、服务端计划或文件类控件已完成。
4. 重新开发条件：新租户/组件变化、真实误填复发、服务端计划或文件类需求。

## 当前约束

- Web 已确认简历是唯一事实来源；不得用任务岗位、历史答案或模型补造事实。
- 空记录不等于“没有”；只有 `confirmedAbsences` 明确声明后才允许生成否定答案。
- 父级“没有奖项/论文”可推导子级为否；存在记录与声明冲突时保持人工。
- 填写成功必须有逐字段回读；失败字段保持原状，不伪造 filled。
- 任务完成度按唯一页面字段统计；结构按钮成功不能算作字段成功。
- “基础能力已验证”不代表所有租户、所有字段、文件上传或最终申请流程已支持。
- 自动填写不包含登录、验证码、文件上传、条款同意、保存或提交申请。
- 修改真实控件前必须使用源码、用户提供的运行态 DOM 或交互证据，不猜选择器。
- Feishu 搜索下拉必须先输入再取候选；查询文字不能当作已选值。
- Feishu 年月范围必须在开始月份后重新定位结束面板；残留弹层进入 blocked。
- Feishu 年份/月份目标项先滚入对应列表；失败回滚依赖悬停后出现的有值标签 `clear`，未确认恢复时 blocked。
- Feishu 同一日期根/面板内的 `span` 允许执行目标；外部遮挡回滚成功后只算字段 failed，不能中止其他独立字段。
- Feishu 当前记录已有至少一个字段回读成功即可继续增栏；失败字段保留原状，不阻止后续记录。
- Feishu `placeholder=YYYY` 只写确认日期的四位年份，不写完整月日。
- 日志只记录字段标签、状态、原因、结构元数据和计数，不记录答案值或凭证。
- 站点原始源码只放 `.local/`，不提交仓库，也不复制进产品实现。
- ATS 平台代码按适配器隔离；Moka/北森/Feishu/大易不互相 import。
- 旧插件浮层 `#jobfill-ark-ui` 遮挡北森右侧按钮时必须 blocked，不能绕过遮挡。
- Hotjob/Dayee 会在 60 秒后自动保存整张表单；每次写入前必须获得用户确认，取消时不修改页面。
- Hotjob 日期只验证了完整 `YYYY-MM-DD`；经历日期只有年月时必须人工处理，不能补造日期或“至今”。
- 侧栏版本、页面 runtime 版本和 Session 版本必须一致；当前复验必须显示 v0.1.26。
- Dayee 的 `client-plan` 只登记动作标识和 manualFieldIds，不接收答案值；禁用控件不能登记为执行动作。
- Dayee 日期弹层关闭必须等待异步状态；出生日期已写入且弹层随后关闭时不得判为 blocked。
- Dayee 普通字段选择后必须检查新出现的条件字段；籍贯等 TreeSelect 只写城市值，不写完整省市区。
- Dayee 标签归一化必须清理英文句点；学历等选项按页面文案映射；学校搜索先输入再等候选。

## 最近完成

- 2026-12-04: 通用填写实验版提交 `eaa1c15`；10 项实验回归、218/218 全量测试和 29 份 JSON 校验通过，未执行 Chrome 手测。
- 2026-12-04: 全字段 Mock 扩为 11 个重复分组各 3 条，共 33 条；字段完整性与多记录数量测试通过。
- 2026-12-03: 新增 Web 全字段 Mock 导入、论文月份修复与字段目录完整性测试。
- 2026-12-03: 移除 Web 独立“经历声明”导航、区块、样式和旧提示；`npm run check` 204/204，用户手动浏览器验收通过。
- 2026-12-03: v0.1.33 补齐 Web 字段、底层缺席声明兼容、任务唯一字段覆盖率和 Moka 平铺语言映射。
- 2026-12-03: Moka 五种浏览器场景通过；在线 Fixture 为 20 filled / 0 failed / 1 manual，Session 元数据与覆盖率一致。
- 2026-12-03: 修复 Sugar 日期组成员从内层 label 执行导致 `popup_unavailable` 的回归，以及 Web 缺日保存为 `YYYY-MM-00`。
- 2026-11-25: 记录 Moka 两租户字段/规则差异，确定基础适配器 + 租户覆盖设计；本轮不改代码。
- 2026-11-25: Moka 迁入 `platforms/moka/`，移除通用采集/执行器中的 Moka 分支，新增架构回归；`npm run check` 193/193。
- 2026-11-25: v0.1.29 “学历类型”映射到 Web“学习形式”，按页面四选项模糊匹配。
- 2026-11-25: `npm run check` 通过 191/191、三端构建和 26 份 JSON 校验。
- 2026-11-25: v0.1.28 奖励级别映射“国家级及以上/其他”，解除级别失败对奖励荣誉增栏的阻断。
- 2026-11-25: `npm run check` 通过 190/190、三端构建和 26 份 JSON 校验。
- 2026-11-24: v0.1.27 确认 Hotjob 日期固定 `YYYY-MM-DD`；Web 经历日期支持可选日，年月精度保持人工并提示补日期。
- 2026-11-24: v0.1.27 修复籍贯 TreeSelect 缺少 `[role="combobox"]` 时的触发器回退。
- 2026-11-24: 年月控件统一接受完整日期并无损降精度；Feishu 36/0、北森 10/0、Dayee 13/0 未回归。
- 2026-11-24: `npm run check` 通过 189/189、三端构建和 26 份 JSON 校验。
- 2026-11-24: Hotjob v0.1.26 真实 Session 主体填写跑通：41 filled / 7 failed / 54 manual / 5 skipped。
- 2026-11-24: v0.1.26 修复 `籍贯.` 英文句点、学历选项文案和学校搜索顺序。
- 2026-11-24: `npm run check` 通过 188/188、三端构建和 26 份 JSON 校验。
- 2026-11-24: v0.1.25 补条件字段重采集，选择国籍后出现的民族/籍贯会进入后续计划。
- 2026-11-24: 籍贯改为城市值并支持 Ant Design TreeSelect 节点搜索/选择。
- 2026-11-24: Web 补齐婚姻状况、身高、体重字段并完成保存、刷新和 390px 回读。
- 2026-11-24: v0.1.23 修复 Hotjob 出生日期弹层关闭误判；外部点击后等待异步关闭，回读一致即继续后续字段。
- 2026-11-24: 未执行普通字段补记为 skipped，侧栏“已处理动作”改为“已记录结果”。
- 2026-11-24: 补齐 Dayee Session/版本追踪；任务页与 RuntimeLog 可核对扩展、运行时、平台和 parser，计划载荷不包含答案值。
- 2026-11-24: 保存用户提供的 Hotjob OuterHTML 和日志结论到 `.local/dayee-live-evidence/2026-11-24/`。
- 2026-11-24: 用户确认侧栏为 v0.1.22；任务页仍显示 v0.1.21，定位专用路径 Session/版本日志缺口。
- 2026-11-24: Hotjob 日志定位：Dayee 误走通用路径，毕业年份下拉残留导致整页 blocked。
- 2026-11-24: Dayee v0.1.22 接入专用 `RecruitmentRuntime`，增加自动保存确认和取消不写入测试。
- 2026-11-24: 粘贴 OuterHTML 离线回放为 13 区块、46 字段；Fixture 为 13 filled / 0 failed / 6 manual。
- 2026-11-24: 用户确认 Moka、北森、Feishu 三个通用招聘系统的自动填写基础能力均已验证。
- 2026-11-24: Web 新增专利、证书和结构化荣誉模块，补齐其他技能、学习形式与班级排名。
- 2026-11-24: Web 桌面/390px 隔离 Chromium 验收通过；服务端保存回读一致，控制台错误 0。
- 2026-11-24: Feishu 获奖时间识别为 year 控件，`2025-06-15` 只写 `2025` 并通过年份面板回读。
- 2026-11-24: Feishu 定位实习 `2027` 年候选缺失阻断增栏，改为有已验证字段即可推进后续记录。
- 2026-11-24: Feishu 3 条 2027 年实习 Fixture 均新增，公司、职位和描述继续填写，日期保持 failed。
- 2026-11-24: Feishu 日志定位教育日期 `control_obstructed:span`；旧汇总误报弹层残留，新增内部/外部 span 回归。
- 2026-11-24: Feishu 内部 span 可完成日期填写；外部 span 只返回字段 failed，页面不进入 blocked。
- 2026-11-24: Feishu 修复长年份列表选中和年月失败回滚；结束月故障注入后恢复空白，完整 Fixture 仍为 36 / 0 / 7。
- 2026-11-24: Feishu 增加非法日期顺序计划门禁；开始晚于结束时转人工，不执行部分写入。
- 2026-11-24: Hotjob Dayee 适配器隔离代码、脱敏 Fixture 和设计文档完成；`npm run test:dayee` 通过。
- 2026-11-24: Dayee 真实页面 13 个区块取证完成；临时空实习记录已删除，残留弹层 0。
- 2026-11-24: Feishu v0.1.16 当前租户适配器首版完成；真实页面合成资料烟测通过。
- 2026-11-24: Feishu 脱敏 Fixture 36 filled / 0 failed / 7 次增栏。
- 2026-11-24: 前一轮 `npm run check` 178/178、三端构建和 26 份 JSON 校验通过。
- 2026-11-24: 产出 `docs/feishu-adapter-design.md`，字段目录升至 `2026-11-24.4`。
- 2026-11-24: 用户确认北森 v0.1.15 真实页面问题修复；北森阶段暂停并完成方法论沉淀。
- 2026-11-24: 北森真实页面取证；12 个区块、51 个字段和控件类型分布已确认。
- 2026-11-24: 北森采集/控件模块、脱敏 Fixture、单元测试和设计文档落地。
- 2026-11-24: 北森运行时接入；真实页面合成资料烟测 28 filled / 0 failed / 23 manual。
- 2026-11-24: 北森 v0.1.15 补文本重绘后回读、学习形式唯一映射和增栏状态机；本地 Fixture 教育/实习/项目各 1→2。
- 2026-11-24: 复盘用户真实测试日志，确认最近 Session 仍为 v0.1.13；问题边界后收敛到 `docs/beisen-closeout.md`。
- 2026-11-24: v0.1.13 修复当前简历、项目增栏、奖学金门控、同义词；当时全量检查 166/166。
- 2026-11-24: 完成 Web ↔ Moka 字段对齐，新增 4 个 Web 字段，字段目录 `2026-11-24.2`。
- 2026-11-24: v0.1.11 真实 Session 确认 4 条实习和 1 条项目增栏。
- 2026-11-24: 岗位发现纯 HTTP 试点 10 家、14 次请求、13 条岗位，20/20 测试通过。
- 2026-11-24: 产出 `docs/ats-moka-lessons.md`、`docs/ats-platform-routing.md`、`docs/beisen-handoff.md`。
- 2026-11-24: 项目整理：收敛 Guidance/状态文档，删除已移除候选页的残留样式。

## 证据入口

- `docs/generic-fill-lab.md`：通用填写实验版安装、手测步骤、已验证能力和边界。
- `docs/web-full-profile-mock-2026-12-03.md`：全字段 Mock 使用方式、覆盖范围和论文月份修复。
- `docs/web-profile-completeness-2026-12-03.md`：Web 字段、底层缺席兼容、任务覆盖率和 v0.1.33 验收。
- `docs/web-profile-fields-2026-11-24.md`：Web 新字段、桌面/移动端和保存回读证据。
- `docs/verification-results.md`：完整验收记录。
- `docs/feishu-adapter-design.md`：Feishu 真实页面证据、控件矩阵、映射和边界。
- `docs/hotjob-dayee-adapter-design.md`：Hotjob 真实页面证据、Ant Design 控件、日期精度和自动保存阻断。
- `docs/moka-field-alignment-2026-11-24.md`：Moka 字段对齐。
- `docs/ats-moka-lessons.md`：Moka 可复用经验。
- `docs/ats-beisen-lessons.md`：北森 Phoenix 方法论、关键经验和新 ATS 清单。
- `docs/ats-platform-routing.md`：ATS 路由与适配器边界。
- `docs/beisen-adapter-design.md`：北森证据、控件矩阵、字段映射和设计。
- `docs/beisen-handoff.md`：北森暂停后的交接入口。
- `docs/beisen-closeout.md`：v0.1.15 用户确认、覆盖边界和重启条件。
- 历史版本细节：`docs/moka-v014-log-review.md`、`docs/moka-v016-quality-review.md`、`docs/moka-v017-quality-review.md`（仅历史证据，不代表当前状态）。

## 下次

1. 先补齐当前未提交的字段证据契约和 planner 默认值，恢复全仓 `typecheck`，再决定是否提交。
2. 用户在 Web 手动导入“全字段 Mock”，确认 33 条多记录、论文月份和保存回读。
3. 按 `docs/generic-fill-lab.md` 手测 Chrome 实验版；未获授权不使用浏览器自动化。
4. 在真实 CATL Moka 页面复验 v0.1.33 的英语字段、派生门控、学习形式提示和唯一字段覆盖率。
5. 单独复验获奖增栏；`record_count_unchanged` 未定位前不放宽计数。
6. 处理 Hotjob、Feishu、北森长尾字段，并为自研站点先取得真实页面证据。
