# 项目状态

更新时间：2026-11-19

## 主基线

当前主项目是本目录 `recruitment-agent`，目标 GitHub 仓库为：

`https://github.com/wang-zilei/recruitment-agent`

原仓库 `https://github.com/wang-zilei/jobfill-extension` 不删除，作为历史插件与研究资产归档库。

## 两个目录的关系

| 目录 | 定位 | 当前处理 |
| --- | --- | --- |
| `/Users/admin/Documents/ChatGPT/recruitment-agent` | 网页端、服务端、共享契约、现代插件运行时和脱敏 Fixture | 主开发目录，后续所有功能在此推进 |
| `/Users/admin/Documents/ChatGPT/插件` | 最初成熟插件、历史适配器、竞品研究和旧资料工作台 | 只读归档，不删除，不作为日常开发基线 |

## 已迁入主项目

以下旧插件通用能力已经迁移到 `extension/legacy/`，文件内容与旧仓库对应版本一致：

1. `profile.js`：标准 Profile 展平和填写值读取。
2. `form-engine.js`：通用页面检测、字段规划、重复记录、结构化页面读取和旧版填写入口。
3. `form-executor.js`：受控控件写入、事件派发、弹层、日期和回读。
4. `antd.js`：Ant Design 控件驱动。

主项目还新增了 TypeScript 版 `PageCapture`、`FormExecutor`、`RecruitmentRuntime`、服务端 `PageModel/FillPlan` 和 `LearningObserver`。

## 旧仓库仍有价值的资产

旧仓库不能删除，原因不是它仍是主项目，而是它包含尚未迁入主项目的高价值资产：

1. `extension/lib/site-adapters.js`、`audited-adapters.js`、`jd-adapter.js` 和 `companies/*.js`：站点路由、京东专项逻辑、公司审查配置和人工处理边界。
2. `research/company-audit-20260913/`：百度、腾讯、蚂蚁、小红书等站点的脱敏盘点和证据。
3. `research/form-fill-plan-*.json/md`：站点字段、控件、登录边界和待确认项。
4. `schema/` 与 `field-catalog.json`：早期资料模型、PageCapture、字段目录和来源约束；主项目已有新版契约，但仍需逐项对照。
5. `design/profile-form/src/lib/parseResume.ts`：比主项目当前 parser 更完整的地区、身份证、奖项、论文、语言和 PDF/DOCX 解析逻辑。
6. `RECON/` 与架构可视化：早期竞品视觉复刻、页面截图和插件架构证据，适合作为研究记录，不应直接变成运行时依赖。

## 当前完整性

主项目已经具备可运行的本地跨端 Demo：

1. 网页端：多份简历、草稿、确认保存、文件/文本导入、备份、任务、候选审核、插件连接和本地填写体验。
2. 服务端：匿名工作区、Session 状态机、页面分析、FillPlan、复杂弹窗决策、学习候选、诊断日志和本地持久化。
3. 插件：页面检测、PageSnapshot、现代执行器、逐字段回读、离线缓存、被动学习和 MV3 构建。
4. 验证：类型检查通过，104 项测试通过，20 份 JSON 校验通过，三端构建通过。

这些结果只证明脱敏 Fixture 和本地 Demo 链路，不证明真实 Chrome 或任意招聘网站兼容。

## 当前关键缺口

1. 真实 MV3 入口仍优先检测 `legacyEngine`；存在旧引擎时会直接走 `legacy.detect -> legacy.capture -> legacy.fill -> closed`，绕过新 Session、FillPlan 和学习链路。
2. 新插件 manifest 的静态 Content Script 目前只覆盖本地网页，真实招聘网站需要用户主动授权和动态注册后才会注入。
3. 旧仓库的站点适配器、公司审查配置和真实页面研究尚未接入新 `PageCapture`/`PageModel` 协议。
4. 新旧简历解析逻辑尚未完成结果对照；主项目当前 parser 的能力弱于旧项目 parser 的部分场景。
5. 未完成真实 Chrome 加载、用户授权招聘页面和竞品同页面字段级对比。

## 下一步顺序

1. GitHub 主仓库已建立：`wang-zilei/recruitment-agent`，`main` 初始提交为 `642d808`，本地与远端已同步。
2. 修复真实 MV3 的 legacy 优先问题：新 Runtime 作为主链路，legacy 仅作为明确的兼容回退或迁移适配器。
3. 把旧仓库的站点适配器和审查证据转成新协议下的站点知识/Fixture，不直接复制旧运行时入口。
4. 对比并合并旧简历 parser 的有效规则，补充脱敏 parser 回归测试。
5. 在用户授权下完成真实 Chrome MV3 验收，再选择 2 至 3 个招聘页面做字段级验证。

## 持续同步

每次形成可保留进展后，必须更新本文件，运行相关检查，提交并当天 push 到主项目 GitHub `main`。旧仓库只允许在明确的归档修复或资产核对任务中读取。
