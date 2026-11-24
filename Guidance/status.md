# 项目状态 — Recruitment Agent（简历小填填）

## 1. 当前阶段
Feishu 年月失败回滚修复完成 / Hotjob 生产运行时因自动保存暂停 / Feishu 完整 Session 待验

## 2. 进行中
- Feishu 已覆盖文本、下拉、学校搜索、年月、长列表滚动、失败回滚、增栏和逐字段回读
- Hotjob 已覆盖采集、Snapshot、计划、Ant Design 控件、增栏和字段回读
- Hotjob 需先确认允许站点自动保存，或只开放识别、计划和复制
- Feishu 待做真实 Chrome 侧栏完整 Session、其他租户和自定义字段
- Moka、北森暂停；Logo 按季度维护，岗位采集暂停

## 3. 待解决
- [P0] Hotjob 自动保存边界：未确认前不得接入 `RecruitmentRuntime`
- [P1] Feishu 完整侧栏 Session：真实确认简历、多记录、summary 和字段明细
- [P1] Feishu 其他租户、工作经历门控和自定义字段
- [P1] Moka v0.1.13 真实复验
- [P1] Logo 按季度复核未匹配、失败、更名和换标

## 4. 当前约束
- Web 已确认简历是唯一事实来源；不得补造事实
- 成功必须重新解析当前 DOM 回读；点击和即时 value 不是证据
- Feishu 年月项先滚入对应列表；失败回滚未确认时标记 blocked
- Hotjob 每 60 秒自动保存，执行模块保持隔离
- Hotjob 经历日期只有年月时不得补造日或“至今”
- 自动填写不包含登录、验证码、上传、条款、保存或提交
- 日志不记录答案值、凭证或带 query/hash 的 URL
- ATS 代码按适配器隔离；Moka/北森/Feishu/Dayee 不互相 import

## 5. 最近完成
- 2026-11-24: Feishu 修复长年份列表选中和年月失败回滚，结束月失败会清回空白
- 2026-11-24: Feishu 故障注入回归通过；完整 Fixture 仍为 36 filled / 0 failed / 7 次增栏
- 2026-11-24: 插件升至 v0.1.18；`npm run check` 175/175、三端构建和 26 份 JSON 校验通过
- 2026-11-24: Dayee 真实页面 13 区块取证，临时空记录已删除
- 2026-11-24: `npm run test:dayee` 通过，13 个 Fixture 字段动作和 1 次增栏

## 6. 本次重要记录
- 无

## 7. 下次建议调用的 Skill
- `ego-browser`：用户批准后跑 Feishu 或 Hotjob 真实 Session；先读对应 adapter design
