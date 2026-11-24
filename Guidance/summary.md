# 项目简报 — Recruitment Agent（简历小填填）

## 这是什么
面向公开用户的自动表单填写产品，首期聚焦招聘申请表单。长期目标态是用户登录 Web，创建多份简历版本，上传 PDF/Word 并核对补充资料；已确认 Web 简历成为唯一填写基准。当前插件从浏览器右侧栏展示资料与复制兜底，并由用户点击“自动填写当前页”启动填写，不向招聘页挂载浮层。

## 现在能做什么
已具备本地跨端 Demo：多份简历与草稿、PDF/DOCX/TXT 导入、服务端 Session/FillPlan、插件页面采集与执行、逐字段回读、诊断日志、离线缓存、字段复制和插件连接。Moka 已完成真实多记录增栏和主要选择控件修复；北森 v0.1.15 已暂停；Feishu v0.1.16 已完成当前租户适配器首版；Dayee/Hotjob 已形成隔离适配器但未接入运行时。

## 技术骨架
React/Vite Web、Fastify 服务端、TypeScript MV3 插件、共享 Zod Schema、规则/可选模型编排、PDF.js 文本提取和脱敏浏览器 Fixture。当前 JSON 持久层是 Demo 实现，生产数据库与账号体系待建设。

## 当前进展
Moka v0.1.13 本地检查通过，真实复验待用户；Moka 暂停。北森 v0.1.15 已由用户确认真实页面问题修复并暂停。Feishu ATSX 脱敏 Fixture 为 36 filled / 0 failed / 7 次增栏。Dayee/Ant Design Fixture 覆盖 13 个字段动作和 1 次增栏，但 Hotjob 真实页面 60 秒自动保存，执行模块不能直接上线。公司 Logo 资产库已形成 2026 快照，当前 365 / 517 家企业有可验证 SVG。

## 下一步
1. Hotjob 先决定允许站点自动保存或只提供识别/复制；先读 `docs/hotjob-dayee-adapter-design.md`。
2. Feishu 下一步跑真实 Chrome 侧栏完整 Session，并核对其他租户差异。
3. 北森默认暂停；出现新租户、页面变化或误填复发时再重启。
4. Moka 仅在需要真实复验时继续。
5. 公司 Logo 资产按季度和年度榜单节奏持续复核。
6. 新 ATS 先复用证据阶梯、状态机、回读和验收分层。

## 关键决策
Web 为产品主入口、插件为执行端、服务端为能力底座；标准 ATS 按平台隔离适配器；Feishu 使用独立 ATSX 路径；Dayee 使用独立 Ant Design 路径；宿主自动保存未授权时执行模块不接入运行时；不自动提交申请。
