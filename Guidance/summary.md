# 项目简报 — Recruitment Agent（简历小填填）

## 这是什么
面向公开用户的自动表单填写产品，首期聚焦招聘申请表单。长期目标态是用户登录 Web，创建多份简历版本，上传 PDF/Word 并核对补充资料；已确认 Web 简历成为唯一填写基准。当前插件从浏览器右侧栏展示资料与复制兜底，并由用户点击“自动填写当前页”启动填写，不向招聘页挂载浮层。

## 现在能做什么
已具备本地跨端 Demo：多份简历与草稿、PDF/DOCX/TXT 导入、服务端 Session/FillPlan、插件页面采集与执行、逐字段回读、诊断日志、离线缓存、字段复制和插件连接。Moka 已完成真实多记录增栏和主要选择控件修复；北森 v0.1.14 已接入离线规则路径并完成真实页面合成资料烟测。

## 技术骨架
React/Vite Web、Fastify 服务端、TypeScript MV3 插件、共享 Zod Schema、规则/可选模型编排、PDF.js 文本提取和脱敏浏览器 Fixture。当前 JSON 持久层是 Demo 实现，生产数据库与账号体系待建设。

## 当前进展
Moka v0.1.13 本地检查通过，真实复验待用户；Moka 暂停。北森 v0.1.14 已接入运行时离线规则路径，真实页面合成资料 28 filled / 0 failed / 23 manual。公司 Logo 资产库已形成 2026 快照，当前 365 / 517 家企业有可验证 SVG。

## 下一步
1. 读 `docs/beisen-adapter-design.md`、`docs/beisen-handoff.md`、`docs/ats-platform-routing.md`。
2. 确认 v0.1.14 真实 Session，修证件号码回读和学习形式映射。
3. 补北森 add_record 和服务端计划，再用真实简历做完整 Session；Moka 代码不混入。
4. Logo 资产按季度和年度榜单节奏持续复核，维护规则见 `assets/company-logos/README.md`。

## 关键决策
Web 为产品主入口、插件为执行端、服务端为能力底座；标准 ATS 先 Moka、再北森、后大易；ATS 适配器隔离；AI 只作为规则不足时的可选增强；不自动提交申请。
