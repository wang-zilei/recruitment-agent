# 项目简报 — Recruitment Agent（简历小填填）

## 这是什么
面向公开用户的自动表单填写产品，首期聚焦招聘申请表单。长期目标态是用户登录 Web，创建多份简历版本，上传 PDF/Word 并核对补充资料；已确认 Web 简历成为唯一填写基准。当前插件从浏览器右侧栏展示资料与复制兜底，并由用户点击“自动填写当前页”启动填写，不向招聘页挂载浮层。

## 现在能做什么
已具备本地跨端 Demo：多份简历与草稿、PDF/DOCX/TXT 导入、服务端 Session/FillPlan、插件页面采集与执行、逐字段回读、诊断日志、离线缓存、字段复制和插件连接。Moka 已完成真实多记录增栏和主要选择控件修复；北森 v0.1.15 已接入离线规则路径、重绘后回读和重复记录增栏状态机。

## 技术骨架
React/Vite Web、Fastify 服务端、TypeScript MV3 插件、共享 Zod Schema、规则/可选模型编排、PDF.js 文本提取和脱敏浏览器 Fixture。当前 JSON 持久层是 Demo 实现，生产数据库与账号体系待建设。

## 当前进展
Moka v0.1.13 本地检查通过，真实复验待用户；Moka 暂停。北森 v0.1.15 本地 Fixture 已验证教育、实习、项目各 1→2，延迟重绘清空会被判 failed；真实用户简历 Session 待执行。公司 Logo 资产库已形成 2026 快照，当前 365 / 517 家企业有可验证 SVG。

## 下一步
1. 读 `docs/beisen-adapter-design.md`、`docs/beisen-handoff.md`、`docs/ats-platform-routing.md`。
2. 加载 v0.1.15，确认真实 Session 和 `beisen:*` 字段 ID，复核证件号码、学习形式和多记录增栏。
3. 补服务端北森计划，再用真实简历做完整 Session；Moka 代码不混入。
4. Logo 资产按季度和年度榜单节奏持续复核，维护规则见 `assets/company-logos/README.md`。

## 关键决策
Web 为产品主入口、插件为执行端、服务端为能力底座；标准 ATS 先 Moka、再北森、后大易；ATS 适配器隔离；AI 只作为规则不足时的可选增强；不自动提交申请。
