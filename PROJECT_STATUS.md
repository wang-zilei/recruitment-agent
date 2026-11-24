# 项目状态

更新时间：2026-11-24

## 当前阶段

北森 v0.1.15 已补齐文本重绘后回读、学习形式映射和重复记录增栏状态机，本地脱敏 Fixture 通过。真实用户 Session 尚未执行，证件号码、学习形式和多记录仍需真实 Chrome 字段级复核。

## Moka 当前基线

1. 当前插件 v0.1.15，字段目录 `2026-11-24.3`；Moka 基线仍为 v0.1.13。
2. v0.1.11 真实 Session：49 filled、1 failed、48 manual、2 skipped；93 个采集字段中 40 个形成映射。
3. v0.1.12 同一 Session 读旧简历，暴露“保存不切换当前简历”问题；v0.1.13 已修复。
4. v0.1.13 当时本地检查 149/149；当前全量 `npm run check` 166/166，真实复验待用户。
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

1. 目标页：`https://wondersharecampus.zhiye.com/form`。完整 query、`jobAdId`、`userId` 不写入仓库。
2. 状态：真实页面 12 个区块、51 个字段已采集；v0.1.15 离线规则路径已接入增栏状态机和重绘后回读。
3. 证据与设计：`docs/beisen-adapter-design.md`；Fixture：`fixtures/beisen/application.html`。
4. 已通过真实页面合成资料烟测：28 filled、0 failed、23 manual；主要控件均已逐字段回读。
5. 下一步：加载 v0.1.15，用用户真实简历跑完整 Session；服务端北森计划仍未接入。
6. 边界：不登录、不处理验证码、不上传、不同意条款、不保存、不提交；遮挡时标记 blocked，不猜选择器。

## 北森真实测试日志边界

1. 2026-11-24 最近两次万兴北森 Session 的扩展版本都是 `0.1.13`，字段 ID 为旧 `f_*`，不是 `beisen:*`。
2. 旧 Session 最近结果为 14 filled / 10 failed / 24 manual，不能作为当前北森适配器验收结果。
3. 下一轮先重载 `extension/dist`、刷新页面并确认 v0.1.15，再处理 `docs/beisen-next-issues.md` 中的真实会话 P0。

## 当前约束

- Web 已确认简历是唯一事实来源；不得用任务岗位、历史答案或模型补造事实。
- 填写成功必须有逐字段回读；失败字段保持原状，不伪造 filled。
- 自动填写不包含登录、验证码、文件上传、条款同意、保存或提交申请。
- 修改真实控件前必须使用源码、用户提供的运行态 DOM 或交互证据，不猜选择器。
- 日志只记录字段标签、状态、原因、结构元数据和计数，不记录答案值或凭证。
- 站点原始源码只放 `.local/`，不提交仓库，也不复制进产品实现。
- ATS 平台代码按适配器隔离；Moka/北森/大易不互相 import。
- 旧插件浮层 `#jobfill-ark-ui` 遮挡北森右侧按钮时必须 blocked，不能绕过遮挡。

## 最近完成

- 2026-11-24: 北森真实页面取证；12 个区块、51 个字段和控件类型分布已确认。
- 2026-11-24: 北森采集/控件模块、脱敏 Fixture、单元测试和设计文档落地。
- 2026-11-24: 北森运行时接入；真实页面合成资料烟测 28 filled / 0 failed / 23 manual。
- 2026-11-24: 北森 v0.1.15 补文本重绘后回读、学习形式唯一映射和增栏状态机；本地 Fixture 教育/实习/项目各 1→2。
- 2026-11-24: 复盘用户真实测试日志，确认最近 Session 仍为 v0.1.13；待办落 `docs/beisen-next-issues.md`。
- 2026-11-24: v0.1.13 修复当前简历、项目增栏、奖学金门控、同义词；当前全量 `npm run check` 166/166。
- 2026-11-24: 完成 Web ↔ Moka 字段对齐，新增 4 个 Web 字段，字段目录 `2026-11-24.2`。
- 2026-11-24: v0.1.11 真实 Session 确认 4 条实习和 1 条项目增栏。
- 2026-11-24: 岗位发现纯 HTTP 试点 10 家、14 次请求、13 条岗位，20/20 测试通过。
- 2026-11-24: 产出 `docs/ats-moka-lessons.md`、`docs/ats-platform-routing.md`、`docs/beisen-handoff.md`。
- 2026-11-24: 项目整理：收敛 Guidance/状态文档，删除已移除候选页的残留样式。

## 证据入口

- `docs/verification-results.md`：完整验收记录。
- `docs/moka-field-alignment-2026-11-24.md`：Moka 字段对齐。
- `docs/ats-moka-lessons.md`：Moka 可复用经验。
- `docs/ats-platform-routing.md`：ATS 路由与适配器边界。
- `docs/beisen-adapter-design.md`：北森证据、控件矩阵、字段映射和设计。
- `docs/beisen-handoff.md`：北森当前状态和下一步交接。
- 历史版本细节：`docs/moka-v014-log-review.md`、`docs/moka-v016-quality-review.md`、`docs/moka-v017-quality-review.md`（仅历史证据，不代表当前状态）。

## 下次

1. 读 `docs/beisen-next-issues.md`、`docs/beisen-adapter-design.md`、`docs/ats-platform-routing.md`。
2. 重载 v0.1.15，确认真实 Session 和 `beisen:*` 字段 ID；核对证件号码、学习形式和多记录增栏。
3. Moka 仅在用户要求复验时继续。
