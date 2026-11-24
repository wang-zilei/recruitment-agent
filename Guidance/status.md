# 项目状态 — Recruitment Agent（简历小填填）

## 1. 当前阶段
Web 简历字段补全完成 / Feishu 日期 span 遮挡分级本地通过 / 真实 Chrome 复验待做

## 2. 进行中
- Web 已补其他技能、学习形式、专利、证书和结构化荣誉奖励
- Feishu 已覆盖文本、下拉、学校搜索、年月、长列表滚动、失败回滚、span 遮挡分级、增栏和逐字段回读
- Hotjob 已覆盖采集、Snapshot、计划、Ant Design 控件、增栏和字段回读
- Hotjob 需先确认允许站点自动保存，或只开放识别、计划和复制
- Feishu 待做真实 Chrome 侧栏完整 Session、其他租户和自定义字段
- Moka、北森暂停；Logo 按季度维护，岗位采集暂停

## 3. 待解决
- [P0] Hotjob 自动保存边界：未确认前不得接入 `RecruitmentRuntime`
- [P1] Feishu v0.1.19 真实复验：教育日期、后续字段继续、多记录、summary 和字段明细
- [P1] Feishu 其他租户、工作经历门控和自定义字段
- [P1] Web 新字段在真实 ATS 上的字段映射与回读验证
- [P1] Moka v0.1.13 真实复验
- [P1] Logo 按季度复核未匹配、失败、更名和换标

## 4. 当前约束
- Web 已确认简历是唯一事实来源；不得补造事实
- 成功必须重新解析当前 DOM 回读；点击和即时 value 不是证据
- Feishu 同一日期根/面板内的 `span` 允许执行目标；外部遮挡回滚成功只算字段 failed，弹层残留才 blocked
- 竞赛、奖学金和荣誉称号统一存入 `awards[]`；专利和通用证书分别使用独立集合
- 实习经历不再展示或解析工作成果
- Hotjob 每 60 秒自动保存，执行模块保持隔离
- Hotjob 经历日期只有年月时不得补造日或“至今”
- 自动填写不包含登录、验证码、上传、条款、保存或提交
- 日志不记录答案值、凭证或带 query/hash 的 URL
- ATS 代码按适配器隔离；Moka/北森/Feishu/Dayee 不互相 import

## 5. 最近完成
- 2026-11-24: Web 新增专利、证书和结构化荣誉模块，补齐技能、学习形式与班级排名
- 2026-11-24: `npm run check` 通过 178/178、三端构建和 26 份 JSON；390px 字段页无溢出
- 2026-11-24: Feishu 日志定位 `control_obstructed:span`，修复日期内部 span 误判和页面级 blocked 升级
- 2026-11-24: Feishu 内部/外部 span Fixture 通过；内部完成填写，外部仅字段 failed
- 2026-11-24: 插件升至 v0.1.19；`npm run check` 178/178，后续等待真实 Chrome 复验

## 6. 本次重要记录
- 无

## 7. 下次建议调用的 Skill
- `ego-browser`：用户批准后用真实页面验证 Web 新字段，或跑 Feishu / Hotjob Session
