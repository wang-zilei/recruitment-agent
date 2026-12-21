# 完整 Demo 验收门槛

本地 Demo 的完成标准是网页资料、服务端任务和插件执行端连通，且能实际写入并逐字段回读。真实招聘网站兼容、公开部署和正式账号体系不以本地验收代替。

| 要求 | 当前证据来源 / 验证方式 |
|---|---|
| 独立新项目，旧仓库不动 | 新项目路径与旧仓库 git diff / status hash 比较 |
| 七个命名共享契约和十类重复资料 | packages/contracts/schemas、contracts/profile 单元测试 |
| 匿名公开入口、多份简历 CRUD / 选择 | 浏览器从空工作台建立测试资料、保存、复制、切换、删除 |
| 草稿恢复、取消、确认保存 | 刷新恢复草稿，取消恢复正式数据，服务端读取确认值 |
| 本地简历文本/PDF/DOCX 解析 | 解析到待确认草稿，禁止自动确认；不在项目内附带简历样本 |
| 备份导入导出、复制敏感隐藏 | Schema 版本检查、恢复确认、凭证不得入备份 |
| 短期任务凭证、鉴权、限流、持久化 | server inject 权限/状态测试、重建实例读取 |
| 分析、计划和弹窗 API | 完整 task lifecycle 测试，未配置 API 实际运行 |
| 页面入口仅本地检测 | detector exclude tests；不显示在公开资料编辑器 |
| 非阻断批量填写，未知字段原状 | 本地 fixture 全字段回读，未知保留预填 |
| 文本、枚举、日期、弹窗、级联、重复增栏 | 页面真实 DOM 值、additions 实际数量 |
| iframe、shadow、动态重绘、失败恢复 | 独立回读与 executor 回归 |
| 最终提交禁止；保存动作显式受控 | 最终提交审计全零；记录/页面保存按适配器声明校验并回读 |
| 填写结果提交后结束 Session | `filled` 结果和后直接进入 `closed` |
| 不生成学习数据 | 不存在 learning-snapshot、候选 API 或候选页面 |
| 真实 MV3 打包和桥接 / 缓存 | manifest JSON 校验、dist 文件、background/content 集成验证 |
| 响应式、异常与恢复 | 桌面/手机滚动宽度检查；不保留截图生成物；无插件/服务失败不伪造成功 |

## 静态竞品基线

交接方案已经核实的 CRX 事实只作为行为设计输入：本地入口、服务器语义和本地执行。未经同页面用户授权实测，不能声称与竞品效果一致或覆盖所有 ATS。Demo 只使用控件结构样本，不内置简历资料。

## 旧仓库基准

本轮创建新项目后只读记录：旧仓库 `git diff` SHA-256 为 `6d5a5f9d0e453b2cfb71ddd2870fb52a06ca1de74c64e9d070bf953d4a929b86`，`git status --short --branch` SHA-256 为 `ab0bdabcfd6dd4ec24ac2b179d8df701deaaabe402df7ae3fe226099796854a5`。验收时重新比较；不回退用户原有修改。

## 真实页面自动验收（默认工作流）

适配器或执行器改动后按此验证。「N 项测试通过」不作为交付结论。

### 步骤

1. `npm run build --workspace extension`。
2. `node scripts/auto-verify.mjs <目标网址>`。脚本会加载真实插件、打开 Web 端建连接、打开目标页、由 service worker 注入内容脚本、触发 `startFill`、轮询到结束，并输出报告。
3. 读报告：必填未填清单、页面校验错误、每个字段的 `status / reason / verified`。
4. 根因分析：按 reason code 归入映射、值域、控件、编排、数据缺口、策略六层，定位后修复。
5. 修复后重跑第 1 步，直到必填未填与页面错误清零，或全部有明确的人工原因。

### 证据分级

| 级别 | 内容 | 可否宣称实站可用 |
| --- | --- | --- |
| A | 脱敏 Fixture，验证结构、控件行为与回读 | 否 |
| B | `auto-verify.mjs` 在真实页跑通，给出字段级数字，且服务端会话到 `closed`（`offline_cached_plan` 只算本地填写验证） | 是 |

### 约束

- 脚本会启动实际填写并自动接受弹窗。仅在用户明确授权的页面运行，涉及站点自动保存须先确认。不得提交、投递、上传或删除；保存只允许适配器显式声明、校验并回读的动作。
- 首次使用需在弹出的浏览器里手动登录；登录态保存在 `.local/auto-verify-profile`，不进仓库。
- Google Chrome 新版已禁用 `--load-extension`，不可用于本流程；使用 Playwright 自带 Chromium 或 Microsoft Edge（`--channel msedge`）。
- DOM 审计优先识别飞书、Moka，再使用 Ant Design / Rocket 通用审计。北森、大易须核对审计行是否完整，未采到字段不代表没有漏填。
- 人工发现的每个问题，先补一条能复现它的 Fixture 测试，再改代码。
