# 项目状态 — Recruitment Agent（简历小填填）

## 1. 当前阶段
北森真实取证完成 / 独立适配器骨架落地 [进行中]

## 2. 进行中
- 北森：采集与控件模块已完成；PageSnapshot、FillPlan 和运行时未接入
- ATS 路由：北森独立目录，Moka 代码未改
- 岗位采集已暂停；三家 2027 届全量任务未执行，接续见 `job-discovery/PROJECT_STATUS.md`

## 3. 待解决
- [P0] 北森 PageSnapshot 映射：区块、记录索引、字段键
- [P0] 北森 add_record 与“至今”日期语义进入 FillPlan
- [P0] 北森完整真实 Session 与逐字段回读
- [P1] 北森多租户、地区深度、复合按钮和文件字段
- [P1] Moka v0.1.13 真实复验与已知缺口

## 4. 当前约束
- Web 已确认简历是唯一事实来源；不得用任务岗位、历史答案或模型补造事实
- 填写成功必须有逐字段回读；失败字段保持原状，不伪造 filled
- 自动填写不包含登录、验证码、文件上传、条款同意、保存或提交
- 修改真实控件前必须使用源码、用户提供的运行态 DOM 或交互证据，不猜选择器
- 日志只记录字段标签、状态、原因、结构元数据和计数，不记录答案值或凭证
- 站点原始源码只放 `.local/`，不提交仓库，也不复制进产品实现
- ATS 平台代码按适配器隔离；Moka/北森/大易不互相 import
- 右侧旧插件浮层 `#jobfill-ark-ui` 遮挡时标记 blocked，不强行点击

## 5. 最近完成
- 2026-11-24: 北森真实页面取证；12 区块、51 字段、控件类型与弹层已确认
- 2026-11-24: 北森采集/控件模块、脱敏 Fixture、单元测试和设计文档落地
- 2026-11-24: 北森真实控件烟测通过；测试字段已恢复为空
- 2026-11-24: `npm run check` 155/155；Moka v0.1.13 真实复验仍待用户

## 6. 本次重要记录
- 北森下拉/日期/学校建议共用 `.common-unmodeled-layer__layerContent`
- 民族、地区真实点击节点是单选 SVG；多选 footer 点在 `.phoenix-button__content`
- 日期 Enter 后值可能已写入但弹层短暂保留；残留弹层必须阻断
- 教育记录复用同一个 `.form` id；执行器只能按区块顺序和记录索引定位
- 实习/项目“至今”没有原生 checked；结束输入 disabled 是回读信号

## 7. 下次建议调用的 Skill
- 无固定 Skill；先读 `docs/beisen-adapter-design.md`、`docs/beisen-handoff.md`、`docs/ats-platform-routing.md`
