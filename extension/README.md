# 招聘插件执行端

本模块在 `extension/**` 实现 MV3 执行端。网页 fixture 和 content script 共用 capture、planner、executor 与 runtime；`legacy/` 保留旧版通用引擎、站点适配器和公司审查配置作为迁移资产，默认不直接整页填写。京东校招是当前唯一显式迁移例外，只能由精确 host/hash、`JdPocAdapter` 和写入前确认触发。不会自动登录、处理验证码、上传文件、同意条款、保存申请或提交申请。

## 构建与加载

1. 在根工程安装依赖后运行 `npm run build --workspace extension`。
2. 在 Chrome 扩展管理页选择“加载已解压的扩展程序”，选择 `extension/dist`。
3. 打开 `http://127.0.0.1:5186`，通过网页端连接插件并同步确认简历。
4. 点击浏览器工具栏图标会打开右侧栏，并从已打开的 Web 标签页读取当前匿名工作区，自动同步 Web 已确认资料；没有 Web 标签页时会在后台打开一次。网站访问范围在安装期声明，侧栏点击“自动填写当前页”会直接注入 runtime 并启动填写，不再运行时申请权限。也可开启“页面加载后自动识别”注册后续页面脚本。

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
await demo.destroy()
```

测试入口同时挂在 `root.ownerDocument.defaultView.RecruitmentDemo`。不暴露 transport、工作区 token 或 session token。本地 Fixture 可保留测试用浮层；安装到 Chrome 的生产入口只使用右侧栏。

## 文件职责

| 文件 | 职责 |
| --- | --- |
| `src/detector.ts` | 本地招聘信号、BOSS 排除、每路由最多 15 次的 2 秒检查 |
| `src/capture.ts` / `dom.ts` | 元数据、真实重复记录、本地 ID registry、同源 iframe 与 open shadow DOM |
| `src/safety.ts` | 字段和动作安全门、禁止值脱敏、URL 清洗、增栏点击白名单 |
| `src/planner.ts` | 复用共享 catalog 的离线确认资料映射 |
| `src/platforms.ts` / `popups.ts` | 平台多信号检测、控件壳、唯一弹层归属和字典候选消歧 |
| `src/platforms/moka/` | Moka 识别、Sugar Design 采集、点击、弹层和日期组 |
| `src/executor.ts` | native setter、事件、下拉/弹窗/级联、等待、回读、尽力回滚 |
| `src/runtime.ts` | 填写状态、增栏前置、批量执行、人工字段统计和结束收口 |
| `src/client.ts` | Demo HTTP/IndexedDB 缓存与 content 到 worker 的业务消息 |
| `src/background.ts` | trusted storage、凭证、tab-scoped session、侧栏入口和自动填写启动 |
| `src/content.ts` | 限定 origin 的连接桥接、页面采集、自动填写执行；生产入口不挂载浮层 |
| `src/floating.tsx` | 仅供本地 Fixture Demo 使用，不进入生产 Content Script |
| `src/panel.tsx` | 侧栏的确认缓存选择、草稿、脱敏日志、页面读取、剪贴板 |

## 数据和验证边界

1. 初轮捕获不上传网页预填值。未知字段不清空。仅计划中可控且已确认有答案的字段先清空再填写。
2. password、captcha、file、consent 只记录禁止控件元数据，既不读取值也不执行。
3. session token 不进入网页 DOM。MV3 凭证仅在 `chrome.storage.local`，content 通过 worker 请求。
4. 填写结果直接结束 Session，不生成学习快照、候选或离线学习队列。
5. 日志只有标签、状态、原因代码和计数，没有答案值。草稿独立于确认资料，不参与填写。
6. `npm run typecheck`、`npm run test --workspace extension`、`npm run build --workspace extension` 可验证类型、单测和打包。主工程的 MV3 mock 与浏览器 fixture 验收属于补充验证。
7. 确认资料同步使用 `/v1/extension-context`，只含工作区标识、确认简历和当前选择。开始填写前刷新；断网使用确认缓存。网页连接状态必须与当前工作区一致。
8. 关闭侧栏或离开页面后，正在执行的批次按取消规则停止，不继续下一字段或增栏；已触发的单字段尽力恢复。
9. Moka 产线页面会收窄到 `apply-form-*` 根节点，支持普通文本、Sugar Design 单选弹层、条件式经历门控、`date_info`/`date_group_info` 四段年月范围、复选框“至今”、多记录增栏和逐字段回读；每次增栏前重新解析当前按钮，避免字段重绘后复用旧节点。
10. v0.1.5 先只读分析，再执行包含门控与增栏前置条件的 FillPlan；当前记录回读后才增下一条。菜单无法关闭时停止后续操作，侧栏显示阻断与真实执行阶段。
11. 自动填写复用同版本页面脚本；新注入脚本通过版本握手。Manifest 常驻 `http/https` 访问范围，运行期间不再申请或检查站点权限。
12. 京东校招只有在 `campus.jd.com` 的 `#/resume...` 页面且 `JdPocAdapter.fillable` 为真时启用；取消确认时不写入，结构失效不降级到通用层。
13. 京东字段优先定位 `fieldItem` 单字段行；整张 `formGroupItem` 只用于记录范围，不作为文件、日期或文本执行目标。

## 手动测试

完整的本地安装、随机招聘网址测试顺序、阶段日志字段和数据飞轮规则见 [`docs/manual-test-workflow.md`](../docs/manual-test-workflow.md)。侧栏的“打开网页端”会直接打开 `http://127.0.0.1:5186/#connection`，网页端仍是确认简历和插件连接的正式入口。

Demo 验收不等于全部 ATS、所有招聘网站或竞品实测。跨域 iframe、closed shadow root 和无可靠标签/容器的控件仍需人工处理。站点专有日期面板或不提供标准选项语义的控件可能报告失败或 manual，不能只因页面打开或 API 返回成功就宣称支持。
