# 项目状态

更新时间：2026-11-24

## 当前阶段

Web 简历字段补全完成；Feishu 日期控件 `span` 遮挡分级修复本地通过，等待 v0.1.19 真实 Chrome 复验；Hotjob Dayee 生产运行时因站点自动保存暂停。

## Web 当前基线

1. 字段目录 `2026-11-24.6`；新增 `patents[]`、`certificates[]`，旧 Profile 缺失时自动补空数组。
2. 其他技能支持常用技能多选、搜索、删除和自定义；学习形式扩展为 6 个正式选项，班级排名与专业排名共用标准下拉。
3. 专利紧跟论文模块，包含成果类型、名称、登记号、登记日期、发明人排名和核心简介。
4. 证书包含类型、名称、编号、发证机构、获得日期、有效期和说明；Beisen 证书区块改映射到 `certificates[]`。
5. 竞赛、奖学金、荣誉称号统一为 `awards[]`，由奖项类型区分；实习经历不再展示或解析工作成果。
6. 隔离 Chromium 验收完成 12 个分区、保存回读和 390px 响应式检查；真实 ATS 映射尚未复验。

## Feishu 当前基线

1. 插件 v0.1.19，字段目录 `2026-11-24.6`；Feishu 日期内部 span 和页面级 blocked 分级已修复。
2. 当前支持文本、普通下拉、学校搜索、年月范围、“至今”、失败回滚、控件遮挡分级、重复记录增栏和逐字段回读。
3. `npm run test:feishu`：完整链 36 filled / 0 failed / 7 次增栏 / 0 残留弹层；结束月失败、内部 span 和外部 span 注入均通过。
4. 真实运行日志曾出现教育日期 `control_obstructed:span`，汇总被旧代码误写为 `page_popup_blocked`；字段级原因和后续停止链路已确认。
5. 未覆盖其他 Feishu 租户、自定义字段、工作经历业务门控、v0.1.19 真实完整 Session 和服务端计划。

## Dayee / Hotjob 当前基线

1. 真实页面为 Ant Design 3 简历操作表单，识别为 `dayee`；13 个区块、61 个 input、2 个 textarea、9 个 button、0 个 iframe。
2. 独立代码位于 `extension/src/platforms/dayee/`，覆盖采集、Snapshot、计划、文本、普通下拉、学校搜索、专业字典、日期、单选、增栏和逐字段回读。
3. `npm run test:dayee` 通过：Fixture 13 个初始字段，文本、单选、下拉、学校、专业、日期、学历和 1 次实习增栏全部回读一致；残留弹层 0，保存/提交/上传 0。
4. 真实页面源码包含 60 秒自动保存，会话已观察 `POST /resume/info/edit`。执行模块未接入 `RecruitmentRuntime`。
5. 未覆盖其他 Hotjob 租户、自动保存授权、可回滚事务、文件、多选、地区级联和完整侧栏 Session；证据见 `docs/hotjob-dayee-adapter-design.md`。

## Moka 当前基线

1. 插件整体版本 v0.1.19，字段目录 `2026-11-24.6`；Moka 基线仍为 v0.1.13。
2. v0.1.11 真实 Session：49 filled、1 failed、48 manual、2 skipped；93 个采集字段中 40 个形成映射。
3. v0.1.12 同一 Session 读旧简历，暴露“保存不切换当前简历”问题；v0.1.13 已修复。
4. v0.1.13 当时本地检查 149/149；当前全量 `npm run check` 178/178，真实复验待用户。
5. 字段对齐：20 个 Web 有字段但未填、26 个 Web 缺字段或招聘方选择、2 个用户专用控件、1 个选项不匹配。
6. 已补 Web 字段：微信号、其它技能、个人爱好、英语证书获得时间。
7. 仍缺：出生日期 `day_info` DatePicker；3 个无标签字段；虚拟列表/地区级联变体；真实 v0.1.13 复验。

## Moka 版本基线

| 版本 | 真实结果 | 关键修复 |
| --- | --- | --- |
| v0.1.6 | 5 filled / 4 failed / 36 manual / 14 skipped | 真实质量未达标，选择控件失败 |
| v0.1.7 | 25 / 2 / 62 / 4 | Sugar Design 内层点击、弹层根、籍贯级联 |
| v0.1.10 | 31 / 2 / 48 / 4 | `date_group_info` 四段日期 + “至今” |
| v0.1.11 | 49 / 1 / 48 / 2 | 空白门控记录计数、按钮刷新 |
| v0.1.12 | 49 / 1 / 48 / 2 | 字段对齐、Web 新字段；读旧简历 |
| v0.1.13 | 本地 149/149 | 当前简历自动切换、项目增栏、奖学金门控、同义词 |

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
- 填写成功必须有逐字段回读；失败字段保持原状，不伪造 filled。
- 自动填写不包含登录、验证码、文件上传、条款同意、保存或提交申请。
- 修改真实控件前必须使用源码、用户提供的运行态 DOM 或交互证据，不猜选择器。
- Feishu 搜索下拉必须先输入再取候选；查询文字不能当作已选值。
- Feishu 年月范围必须在开始月份后重新定位结束面板；残留弹层进入 blocked。
- Feishu 年份/月份目标项先滚入对应列表；失败回滚依赖悬停后出现的有值标签 `clear`，未确认恢复时 blocked。
- Feishu 同一日期根/面板内的 `span` 允许执行目标；外部遮挡回滚成功后只算字段 failed，不能中止其他独立字段。
- 日志只记录字段标签、状态、原因、结构元数据和计数，不记录答案值或凭证。
- 站点原始源码只放 `.local/`，不提交仓库，也不复制进产品实现。
- ATS 平台代码按适配器隔离；Moka/北森/Feishu/大易不互相 import。
- 旧插件浮层 `#jobfill-ark-ui` 遮挡北森右侧按钮时必须 blocked，不能绕过遮挡。
- Hotjob/Dayee 会在 60 秒后自动保存整张表单；自动保存边界未确认前不得接入生产填写运行时。
- Hotjob 日期只验证了完整 `YYYY-MM-DD`；经历日期只有年月时必须人工处理，不能补造日期或“至今”。

## 最近完成

- 2026-11-24: Web 新增专利、证书和结构化荣誉模块，补齐其他技能、学习形式与班级排名。
- 2026-11-24: Web 桌面/390px 隔离 Chromium 验收通过；服务端保存回读一致，控制台错误 0。
- 2026-11-24: `npm run check` 通过 178/178、三端构建和 26 份 JSON 校验。
- 2026-11-24: Feishu 日志定位教育日期 `control_obstructed:span`；旧汇总误报弹层残留，新增内部/外部 span 回归。
- 2026-11-24: Feishu 内部 span 可完成日期填写；外部 span 只返回字段 failed，页面不进入 blocked。
- 2026-11-24: Feishu 修复长年份列表选中和年月失败回滚；结束月故障注入后恢复空白，完整 Fixture 仍为 36 / 0 / 7。
- 2026-11-24: Feishu 增加非法日期顺序计划门禁；开始晚于结束时转人工，不执行部分写入。
- 2026-11-24: Hotjob Dayee 适配器隔离代码、脱敏 Fixture 和设计文档完成；`npm run test:dayee` 通过。
- 2026-11-24: Dayee 真实页面 13 个区块取证完成；临时空实习记录已删除，残留弹层 0。
- 2026-11-24: Feishu v0.1.16 当前租户适配器首版完成；真实页面合成资料烟测通过。
- 2026-11-24: Feishu 脱敏 Fixture 36 filled / 0 failed / 7 次增栏。
- 2026-11-24: `npm run check` 178/178、三端构建和 26 份 JSON 校验通过。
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

1. Web 新字段在真实 ATS 上验证映射和回读，尤其专利、证书和奖项类型；证据记录到 `docs/web-profile-fields-2026-11-24.md`。
2. 重新加载 v0.1.19，在真实 Chrome 侧栏复验教育日期、遮挡后后续字段继续、多记录、summary 和字段明细；先读 `docs/feishu-adapter-design.md`。
3. Hotjob 先决定“允许站点自动保存”或“仅复制/只读”；未确认前不接入运行时，先读 `docs/hotjob-dayee-adapter-design.md`。
4. 北森默认暂停；出现新租户、页面变化或误填复发时，先读 `docs/ats-beisen-lessons.md` 和 `docs/beisen-closeout.md`。
5. Moka 仅在用户要求复验时继续。
6. 公司 Logo 资产库按季度维护规则复核。
