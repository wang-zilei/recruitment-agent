# FastApply（简历小填填）Demo

这是当前主项目。网页端管理已确认简历，服务端分析字段并生成批量计划，Chrome 插件在招聘表单本地执行并逐字段回读。

旧仓库 `/Users/admin/Documents/ChatGPT/插件` 保留为历史插件与研究资产归档库。成熟通用引擎已迁入本项目的 `extension/legacy/`，旧仓库中的站点适配器、公司审查配置、竞品研究、字段 Schema 和早期简历解析实现仍作为后续选择性迁移参考，不再作为主开发基线。

项目当前状态和迁移边界见 [PROJECT_STATUS.md](./PROJECT_STATUS.md)。

## 本地启动

要求 Node.js 24+。API 配置默认留空，不需要模型 Key。

```bash
cd /Users/admin/Documents/ChatGPT/recruitment-agent
npm install
npm run dev
```

网页工作台：<http://127.0.0.1:5186>。API：<http://127.0.0.1:4318/health>。

1. 从网页创建简历或导入你提供的资料。编辑只写本地草稿，“确认保存”后才成为插件可使用的正式资料。
2. 进入“本地体验”，在招聘表单控件样本中选择简历并验证同一个执行器。真实插件入口是浏览器右侧栏，不向招聘页面插入浮层。
3. 未知问题和文件控件由用户补填或通过复制兜底处理；本轮结果不会自动生成记忆或改写资料。
4. 在“填写任务”检查字段回读、失败与手动项。“部分字段已填写”不代表整张申请表完成。

## Chrome 插件

```bash
npm run build
```

在 Chrome 的 `chrome://extensions` 开启开发者模式，加载本项目 `extension/dist` 目录。点击工具栏图标打开右侧栏，插件会从本地 Web 工作区自动同步已确认简历；确认填写后，按当前简历覆盖可编辑的对应字段，经历按顺序填写，附件和多余记录不动，或在“剪贴板”页逐项复制资料。插件保留最近确认资料，即使服务不可用也能人工复制。

真实招聘网站需要用户主动授予页面访问权限。本轮仅验证脱敏页面，不能由本地测试推断所有招聘网站兼容。未安装插件时，网页连接状态保持“未连接”；本地体验属于模拟桥接环境，不冒充已连接真实扩展。

## 模型配置

服务端可保留 `MODEL_BASE_URL`、`MODEL_API_KEY`、`MODEL_NAME` 配置，Key 不进入网页、插件、日志或备份。未知招聘页先使用本地规则映射，剩余字段再由受限模型补充；设置 `UNKNOWN_FORM_FALLBACK=false` 可关闭模型补充。已确认 Web 简历仍是填写值的唯一来源。字段管理和平台范围见 `docs/field-mapping.md`。

## 验证

```bash
npm run check
npm run schemas
npm run test:e2e
npm run test:web
npm run test:platform
npm run test:feishu
```

`test:e2e`、`test:web`、`test:platform` 和 `test:feishu` 使用本机已安装的 ego-browser，需先启动服务并串行执行。共享契约的 JSON Schema 位于 `packages/contracts/schemas/`。验收门槛见 `docs/verification-plan.md`，实测证据记录于 `docs/verification-results.md`。

浏览器验收空间已交给用户时，三个脚本都会停止，等待明确授权继续使用同一空间，不会另开同名空间绕过用户控制。`npm run check` 不需要浏览器授权，可重复运行。

## 数据与边界

- 网页端是正式资料入口，编辑草稿与确认资料分离；多份简历隔离。
- 本地 Demo 使用匿名工作区和 JSON 数据文件，不是正式账号与生产 PostgreSQL 实现。运行时数据位于忽略的 `server/data/`，交付目录不附带运行数据。
- 填写结束后只保存逐字段结果、诊断和失败原因，不启动补填观察、学习快照或候选生成。
- 未核实的身份证、经历和工作授权保持空值或原状。
- 不自动登录、处理验证码、上传文件、勾选条款、保存网页或提交申请。
- 公开上线前仍需正式账号、生产数据库、部署审查与真实网站授权回归，本 Demo 不宣称已经上线。

## 目录

`web/` 网页产品；`server/` 显式状态机与 API；`extension/` MV3 与执行器；`packages/contracts/` 跨端 Schema；`packages/profile/` 标准资料和字段目录；`fixtures/` 脱敏招聘页面；`prototype/fastapply/` 前端交互原型；`landing/` 对外 Landing Page 子项目；`scripts/` 启动、Schema 导出与浏览器验收。

## Landing Page 子项目

`landing/` 先从“全国合作高校名单”Logo 墙开始，已完成 13 所高校的原色/反白素材库、可复用组件和 Chromium 桌面/手机验收。本地启动用 `npm run dev:landing`，完整验收入口为 `npm run verify:landing`。素材来自各校官网或官方视觉识别页面，只作视觉演示，不代表合作、赞助或授权；正式上线前须确认合作名单与品牌规范，详见 `landing/README.md`。
