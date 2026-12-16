# 携程校招适配器收口记录

> 2026-12-16 战略口径：大厂专用脚本暂停继续扩展，本记录保留为历史验收获证和通用层案例（敏感字段只写不保存、页面语义映射、跨年代日期面板）；除非用户明确恢复，不继续扩展 `ctrip-ant4-v1`。

更新时间：2026-12-16
当轮版本（历史）：扩展 `v0.2.29`，携程校招 `ctrip-ant4-v1` 已完成真实授权页字段级收口。

## 结论

1. 连续两轮真实页验收结果一致：`50 filled / 0 failed / 68 manual / 0 skipped`；页面审计 110 个字段、74 个必填，必填未填 0，页面报错 0。
2. 手机号/邮箱、项目职责语义和跨年代日期三项反馈均已修复并验证。适配器仍不点击整页保存、取消、删除、上传、条款或验证码。
3. 当前剩余人工项只有已有记录保护、已有单值保护、论文「通讯作者」无页面选项和作品集附件，均有明确 reason。

## 已关闭问题

### 1. 手机号、邮箱没有填上

1. **实现**：只在输入框为空时写入已确认简历值；已有值继续按 `existing_value_preserved` 保留。手机号识别 `+86`/`0086` 前缀后只写 11 位号码，邮箱要求包含 `@`。
2. **边界**：携程整页保存仍会在手机号或邮箱变化时弹出 6 位短信验证码。适配器只写输入框，不点击保存，也不处理验证码。
3. **证据**：真实编辑页暂时清空两项并写入脱敏测试值，两项均 `filled/verified`；`updateReInfo`、`addRecruitInfo`、`getAnalyseInfo` 请求 0，短信弹窗 0、表单错误 0、残留面板 0；刷新后恢复账号原值。

### 2. 项目职责没有填上

1. **页面语义**：携程 `recruitProjectList[].duty` 标签是「项目职责」，控件是单行 `Input`。按产品确认，该字段应填项目角色，不再拿多行 `projects[].responsibilities` 去填。
2. **Web 匹配词**：`projects[].role` 当前全局标签/别名是「项目角色 / 承担角色 / 职务」；「项目职责 / 本人职责 / 项目中职责 / 项目中的职责」仍属于 `projects[].responsibilities`。
3. **为什么不能只补模糊匹配**：通用匹配器精确别名优先，会把「项目职责」先命中 `responsibilities`；携程专用适配器又不走通用匹配。若把「项目职责」全局加进 `role`，会影响其他站点真实职责字段。
4. **修复**：只在携程适配器内把该页 `duty` 显式映射到 `projects[].role`，未修改共享字段目录和其他平台。
5. **证据**：多记录、已有值和空角色 Fixture 通过；真实页 3 条项目职责全部 `filled/verified`，无 `unsupported_control`。

### 3. 日期控件填写不稳定

1. **根因**：Ant Design 4 在当前年代内选年直接回日面板；翻页到其他年代选年后先停在月面板。旧实现只等待日面板，随后在月面板里找不到日期格，报 `date_day_cell_missing`。首轮资料的新日期都在 2020 年代，所以单轮没有暴露。
2. **修复**：选年后兼容日面板与月面板，必要时继续选月份；过滤带 `-leave` 或 `pointer-events: none` 的离开动画节点；结束前等待所有可见日期面板关闭。
3. **证据**：真实授权页对 31 个日期执行写入和回读，覆盖 1999–2026、跨年代、月底和闰日，31/31 `filled/verified`，可见面板残留 0；随后完整验收连续两轮通过。

## 连续验收参数

1. 目标页：`https://job.ctrip.com/#/campus/personal-homepage/editCV?tabindex=2`。
2. 固定参数：`--profile .local/auto-verify-profiles/ctrip --port 9343 --report .local/auto-verify-reports/ctrip.json`。
3. 报告副本：`.local/auto-verify-reports/ctrip-v029-run1.json`、`ctrip-v029-run2.json`；报告不含真实姓名、手机号、邮箱、证件号或项目文本。

## 安全边界

1. 整页保存未声明，最终投递、上传、删除、取消、条款和验证码始终不点击。
2. 手机号/邮箱写入不触发保存接口；若用户后续自行点击保存并遇到短信验证，由用户完成。
3. 新增记录均停留在未保存编辑态；验收后刷新恢复服务端回显。

## 证据入口

1. 源码契约：`docs/ctrip-form-source-analysis.md`。
2. 真实 DOM：`docs/ctrip-site-evidence.md`。
3. 设计与失败作用域：`docs/ctrip-form-design.md`。
4. 最终验收：`docs/ctrip-verification.md`。
5. 适配器与测试：`extension/src/sites/ctrip/index.ts`、`extension/test/ctrip.test.ts`、`fixtures/ctrip/`。
