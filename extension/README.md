# 招聘插件执行端

本模块在 `extension/**` 实现 MV3 执行端。网页 fixture 和 content script 共用 capture、planner、executor、runtime、floating UI 与 LearningObserver；`legacy/` 保留旧版通用引擎、站点适配器和公司审查配置作为迁移资产，但不再直接整页填写。新链路通过统一 FillPlan 执行，避免旧引擎绕过标准资料来源。不会自动登录、处理验证码、上传文件、同意条款、保存申请或提交申请。

## 构建与加载

1. 在根工程安装依赖后运行 `npm run build --workspace extension`。
2. 在 Chrome 扩展管理页选择“加载已解压的扩展程序”，选择 `extension/dist`。
3. 打开 `http://127.0.0.1:5186`，通过网页端连接插件并同步确认简历。
4. 默认只自动注入本地网页。其他页面点击工具栏图标打开 popup 时会自动使用当前点击产生的 `activeTab` 授权，完成注入、网址识别和填写启动；popup 内仍保留“识别并开始填写”作为重试按钮，也可显式开启全页面权限，让后续页面自动识别。

服务端默认地址为 `http://127.0.0.1:4318`。manifest 中公开的开发公钥固定插件 ID 为 `bajnnjlmmlkddclpipnmjpempnkmible`，服务端默认只允许这个明确的扩展来源。公钥不是 API Key，也不能用于签署更新。变更公钥或发布到商店后，应同步配置 `EXTENSION_ORIGINS`。

## Demo 集成

```ts
import { mountDemo } from './extension/src/demo'
const demo = mountDemo({ serverUrl, token, workspaceId, root: fixtureIframe.contentDocument.body })
await demo.ready
demo.capture() // 结构元数据，currentValue 空
demo.runtime.getState() // 进度、结果、manual/failed、sessionId，无值和凭证
await demo.runtime.configure({ resumeId, company, position })
await demo.startFill()
await demo.stopLearning()
await demo.destroy()
```

测试入口同时挂在 `root.ownerDocument.defaultView.RecruitmentDemo`。不暴露 transport、工作区 token 或 session token。真实填写由浮层按钮启动，不需要先审批未知字段。

## 文件职责

| 文件 | 职责 |
| --- | --- |
| `src/detector.ts` | 本地招聘信号、BOSS 排除、每路由最多 15 次的 2 秒检查 |
| `src/capture.ts` / `dom.ts` | 元数据、真实重复记录、本地 ID registry、同源 iframe 与 open shadow DOM |
| `src/safety.ts` | 字段和动作安全门、禁止值脱敏、URL 清洗、增栏点击白名单 |
| `src/planner.ts` | 复用共享 catalog 的离线确认资料映射 |
| `src/platforms.ts` / `popups.ts` | 平台多信号检测、控件壳、唯一弹层归属和字典候选消歧 |
| `src/executor.ts` | native setter、事件、下拉/弹窗/级联、等待、回读、尽力回滚 |
| `src/runtime.ts` | 填写状态、增栏前置、批量执行、人工字段统计、学习编排 |
| `src/learning.ts` | 自动写后基线、5 秒观察、10 秒暂存节流、结束快照 |
| `src/client.ts` | Demo HTTP/IndexedDB 队列与 content 到 worker 的业务消息 |
| `src/background.ts` | trusted storage、凭证、tab-scoped session、popup 一键启动、学习持久队列、导航/关闭重试 |
| `src/content.ts` / `floating.tsx` | 限定 origin 的连接桥接与隔离浮层 |
| `src/panel.tsx` | popup/sidepanel 的确认缓存选择、草稿、脱敏日志、页面读取、剪贴板 |

## 数据和验证边界

1. 初轮捕获不上传网页预填值。未知字段不清空。仅计划中可控且已确认有答案的字段先清空再填写。
2. password、captcha、file、consent 只记录禁止控件元数据，既不读取值也不执行。
3. session token 不进入网页 DOM。MV3 凭证仅在 `chrome.storage.local`，content 通过 worker 请求。
4. 学习候选不覆盖 Profile。结束上传失败保留队列。过期 session 只有在有效 workspace 凭证下才可创建新的补传 session；补传动作记录为 skipped，不伪造 filled。
5. 日志只有标签、状态、原因代码和计数，没有答案值。草稿独立于确认资料，不参与填写。
6. `npm run typecheck`、`npm run test --workspace extension`、`npm run build --workspace extension` 可验证类型、单测和打包。主工程的 MV3 mock 与浏览器 fixture 验收属于补充验证。
7. 确认资料同步使用 `/v1/extension-context`，只含工作区标识、确认简历和当前选择。开始填写前刷新；断网使用确认缓存。网页连接状态必须与当前工作区一致。
8. 关闭浮层立即取消正在执行的批次，不继续下一字段或增栏。已触发的单字段尽力恢复，已经进入学习的最终快照仍保留并排队。

## 手动测试

完整的本地安装、随机招聘网址测试顺序、阶段日志字段和数据飞轮规则见 [`docs/manual-test-workflow.md`](../docs/manual-test-workflow.md)。popup 的“打开网页端”会直接打开 `http://127.0.0.1:5186/#connection`，网页端仍是确认简历和插件连接的正式入口。

Demo 验收不等于全部 ATS、所有招聘网站或竞品实测。跨域 iframe、closed shadow root 和无可靠标签/容器的控件仍需人工处理。站点专有日期面板或不提供标准选项语义的控件可能报告失败或 manual，不能只因页面打开或 API 返回成功就宣称支持。
