# Demo API 服务端

只提供 API，不托管网页。网页入口、插件执行和 5 秒观察由各自模块负责。本服务不是生产数据库或公开身份系统。

## 启动与验证

在项目根目录运行：

```sh
npm run dev --workspace server
npm run typecheck --workspace server
npm run test --workspace server
npm run build --workspace server
node server/dist/index.js
```

监听固定为 `127.0.0.1`，默认端口 `4318`；不会采纳 `HOST=0.0.0.0`。`server/src/app.ts` 和 `server/src/index.ts` 均导出 `buildApp(options)`，导入不会监听端口。

构建产物包含服务端和共享 TypeScript 模块，Fastify 使用现有根依赖，不把它的 CommonJS 插件强行改成 ESM。构建只写 `server/dist/`，无需再次 install。

| 配置 | 默认值与用途 |
| --- | --- |
| `PORT` | `4318` |
| `DATA_FILE` | 入口默认 `server/data/state.json` |
| `WEB_ORIGIN` | `http://127.0.0.1:5186`，精确匹配一个 origin |
| `EXTENSION_ORIGINS` | 默认 Demo 固定插件 `chrome-extension://bajnnjlmmlkddclpipnmjpempnkmible`；可设置逗号分隔的明确来源 |
| `MODEL_BASE_URL` | OpenAI compatible base URL，通常以 `/v1` 结束 |
| `MODEL_KEY` / `MODEL_API_KEY` | 只供服务端读取，前者优先；缺失则 Mock/规则模式 |
| `MODEL_NAME` | 模型名；URL、Key、Name 三者齐备才开启模型 |

根 `npm run dev` 会加载 `.env`；单独启动服务端时可从终端导出变量。当前 manifest 已固定 Demo 插件 ID 并在默认 CORS 白名单中，发布或变更公钥时才需重新配置来源：

```sh
EXTENSION_ORIGINS="chrome-extension://实际32位插件ID" npm run dev --workspace server
```

多个明确 ID 用逗号分隔。插件 origin 不是通配符。网页外的 CLI/后台请求可以不带 Origin，但仍必须提供对应 bearer token。带有未许可 Origin 的请求会被拒绝。没有设置插件 origin 不影响本地网页 Demo。

## 结果上报约定

`started` 只能在 `values_ready` 后发送。新增重复记录后先 capture/analyze/build，再发 started。服务端允许在 `page_analyzed` 或 `values_ready` 重分析，不允许在填写期间改变绑定。

`filled.results` 有两种合法结果：

1. 自动动作：`actionId` 和 `fieldId` 必须匹配本次计划；`status: filled` 必须 `verified: true`。
2. 手动字段：本次计划 `manualFields` 中且仍在分析快照中的 `fieldId` 可以使用 synthetic `actionId`，但必须 `status: manual`。历史会把该 ID 规范成 `manual_<fieldId>`，不保存任意 caller ID。

summary 的 filled/failed/skipped 必须等于逐动作结果计数。manual 可包含未逐条上报的计划手动字段，不能超过计划中的数量加执行中降为 manual 的动作数。仅 summary 的正 filled 数不被接受，避免缺少回读证据的成功声明。summary-only 的纯手动报告可以接受。重复事件不会重复推进状态，重报 filled 仍先校验结果安全性。

任意客户端 reason/label 不进入审计历史。历史标签从服务端分析元数据读取，reason 变成固定代码。不存计划答案值或原始 HTML；分析时清除 currentValue 和 domPath。页面 URL 不保留 query/hash 或用户凭证。

## 存储与学习

匿名 workspace token 长期保存在浏览器，服务端只存 SHA-256 摘要。session token 仅能访问所属任务，1 小时有效。workspace 凭证只能读取自己的历史；不能替代 session token 推进任务。

JSON 写入使用进程内队列、跨进程独占锁、临时文件 fsync、原子 rename 和目录 fsync。文件权限为 `0600`，目录为 `0700`。每个事务重新读取磁盘，避免两个实例覆盖。锁所属进程退出后可恢复；损坏数据库返回稳定错误，不静默清空。任务元数据保留 30 天；过期或结束会清除表单元数据。Profile 与学习候选本身包含用户资料，属于用户数据，不是脱敏审计日志；生产环境仍需真实账号、数据库、加密与权限治理。

插件同步使用 `GET /v1/extension-context`，以 workspace bearer token 鉴权，仅返回 `{workspaceId,resumes,activeResumeId}`。网页工作台仍使用 `/v1/workspace` 读取任务和候选。插件必须验证返回的 workspaceId 与已连接工作区相符，不把调用成功当作归属证明。

baseline 必须是填写完成后的基线，5 秒观察与节流均由客户端完成。服务端只比较结束时的 baseline/final。稳定资料候选绑定服务端分析的 canonicalPath 和原记录 ID；新的未知字段只能产生申请级候选。文件、验证码、密码、同意条款的非空值被拒绝。

confirm 不等于写资料；必须 `applyToProfile: true` 才应用稳定事实。申请/站点答案不能覆盖 Profile。reject 不写资料且不可复活；重复 apply 幂等。确认期间资料已被另行修改会返回 `409`，重复记录重排按 record ID 定位。候选目标超过任务 30 天保留期后不能自动应用，需用户在网页中手工编辑。

## 契约待确认

未修改根 contracts 或 integration。共享 `controlTypes` 没有 `password`，服务端用标签/name 保护并接受客户端的 `readonly` 表示。popup 的 value 实际需要 `string | string[]`，服务端兼容两者；地区 path 返回已确认的组件。`resumeId` 创建任务必填；现有 integration 与客户端一致。

ProfileContext 的共享 Schema 要求完整 Profile，不是最小投影。服务端不采用客户端 facts，以 session 选定的服务端简历为准；内部 `projectFacts` 做最小字段/记录投影。模型仅补充受限别名和原文拷贝型介绍答案；未知授权、薪资、证件、个人经历不生成。

本模块只完成服务端实现和服务端验证，不代表网页、真实 MV3、浏览器字段级执行或整个 Demo 已验收。
