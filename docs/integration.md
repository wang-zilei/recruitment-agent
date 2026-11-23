# Demo 集成契约

本地网页 `http://127.0.0.1:5186`，服务 `http://127.0.0.1:4318`。默认 API 留空，规则与 Mock Gateway 可完整运行。不接真实招聘网站。

## 共享模块

`@recruitment/contracts` 导出 Zod Schema 与同名 TypeScript 类型；`@recruitment/profile` 导出 `emptyProfile`, `emptyRecord`, `fieldCatalog`, `groupLabels`, `getProfileValue`, `clipboardEntries`, `formatValue`。

## Workspace API

- `POST /v1/auth/anonymous` body `{}`，返回 `{workspaceId, token}`，浏览器持久保存匿名凭证。可带 `{token}` 恢复，仅服务端验证有效性后返回。
- 以下请求以 `Authorization: Bearer <workspace token>` 鉴权。
- `GET /v1/workspace` -> `{resumes, activeResumeId, candidates, sessions}`。
- `GET /v1/field-catalog` -> `{version,fields,derivedFields,mappings}`。需工作区鉴权，元数据不含用户资料。
- `GET /v1/extension-context` -> `{workspaceId, resumes, activeResumeId}`。仅同步确认资料，排除任务、候选和凭证；插件校验工作区标识与连接一致。
- `PUT /v1/profiles/:id` body Resume -> Resume。草稿仅网页本地保存，确认保存才上传。Profile 不含 raw resume text。
- `DELETE /v1/profiles/:id` -> `{ok:true}`。
- `PATCH /v1/workspace` body `{activeResumeId}` -> Workspace。
- `GET /v1/memories` -> `{candidates}`。
- `PATCH /v1/memories/:id` body `{status:'confirmed'|'rejected', applyToProfile?:boolean}` -> `{candidate, resume?}`。稳定事实只有显式 apply 才写正式资料；应用级记忆不得覆盖资料。
- `DELETE /v1/memories/:id` -> `{ok:true}`。
- `GET /v1/sessions` -> `{sessions}`，含脱敏结果，不返回答案值。
- `GET /v1/sessions/:id` workspace 凭证 -> AgentSession。
- `GET /health` -> `{ok:true, modelMode:'mock'|'configured', version}`。
- `GET /v1/config` -> `{modelMode, modelConfigured}`，禁止返回 Key。
- `GET /v1/diagnostics` -> `{diagnostics}`，返回当前工作区最近 500 条脱敏运行诊断。
- `POST /v1/diagnostics` -> 写入一条解析/填写/网络诊断；只允许阶段、错误码、计数和字段状态，不接收答案值、原始简历文本或 Token。

## Session API

- `POST /v1/sessions` workspace 鉴权，body `{installId, extensionVersion, hostname, pageUrl, company, position, resumeId}`，返回 `{sessionId,sessionToken,status:'created'}`。
- 以下请求以 `Authorization: Bearer <session token>`。session token 只能访问本 session，1 小时有效，不得读取任意用户资料。
- `POST /v1/sessions/:id/analyze-page` body PageSnapshot -> PageModel。允许 page_analyzed 再分析（新增记录后刷新绑定）。
- `POST /v1/sessions/:id/build-plan` body `{pageModel,profileContext?:ProfileContext,company?,position?}` -> FillPlan。服务端优先使用本 session 所选的已确认简历，不信任模型路径。只投影所需字段。
- `POST /v1/sessions/:id/client-event` body `{event:'started'|'filled'|'timeout'|'closed',summary?,results?}` -> AgentSession。
- `POST /v1/sessions/:id/popup-decision` body `{fieldId,value,options:PageOption[]}` -> `{optionId:string|null,path?:string[]}`。
- `POST /v1/sessions/:id/learning-snapshot` body LearningSnapshot -> `{candidates,status:'closed'}`。仅 learning 状态；重复请求幂等。候选不直接覆盖简历。
- Session lifecycle `created -> page_analyzed -> values_ready -> client_filling -> learning -> closed`，失败如共享状态枚举。
- 不允许上传 password/captcha/file/consent 的值；分析快照 currentValue 清空，学习阶段只允许普通字段。日志只记录 label/status/reason/计数，不含值。

## 手动测试排障

网页端“填写任务”页的“运行诊断”区域按时间倒序展示最近诊断。插件每轮测试至少记录以下阶段：

1. `detect`：页面是否被识别为招聘表单，使用哪个解析器。
2. `capture`：读取到多少控件、字段和重复记录，哪些字段未映射。
3. `analyze` / `plan`：服务端页面建模和填写计划是否成功。
4. `fill` / `readback`：逐字段执行、失败、人工处理和回读结果。
5. `transport` / `learning`：服务连接、Session、学习快照和离线队列问题。

旧插件资产保留在 `extension/legacy/`，但其整页直填入口已关闭，避免绕过新 FillPlan。当前统一使用 PageCapture/FillPlan/FormExecutor，平台结构与控件能力逐步迁入新链路。历史站点能力不等于已在新链路验收。

填写值只来自所选已确认简历及其确定性派生值。任务岗位和历史答案不再替代缺值；派生值带 `inputPaths/recordIds`，不回写简历。学历/学位与排名的旧值兼容和字段目录版本见 `docs/field-mapping.md`。未知表单模型补充默认关闭，构造 `buildApp` 时显式启用 `unknownFormFallback` 才调用旧模型映射层。

手动测试建议按“页面识别 -> 页面读取 -> 开始填写 -> 回读 -> 用户补填 -> 结束学习”的顺序执行。失败后先在网页端查看 `code`、`phase`、`parser` 和字段详情，再判断是页面兼容、字段映射、控件执行还是服务连接问题。日志不保存答案值，不能仅凭“页面打开”或“API 返回成功”判断填写成功。

## 插件桥接

网页发送 `window.postMessage({source:'recruitment-web',type:'CONNECT',requestId,payload:{serverUrl,token,workspaceId}}, location.origin)`，插件 content bridge 只接受自身 window 且来源为允许的本地 web origin。background 使用 `/v1/extension-context` 验证凭证与工作区归属后保存确认缓存。响应 `{source:'recruitment-extension',type:'CONNECTED',requestId,payload:{installId,workspaceId,version,connected,resumes,activeResumeId}}`。

网页发送 `SYNC` 同步，必须与当前连接的工作区和凭证一致；`PING` 只读本地连接，响应 `STATUS`。网页只接受 `connected:true` 且工作区相同的回包；无插件、错误工作区和超时都不伪造成功。开始填写前刷新确认资料，网络失败时使用旧确认缓存。

插件 background 的运行接口与本地 Demo 共用 runtime。插件 runtime 不直接读页面本地存储的凭证。Demo 页面使用显式 `window.RecruitmentDemo` 测试挂钩并标注本地模拟执行端，真实 MV3 仍有独立打包产物。

工具栏图标打开右侧栏；侧栏打开时通过 `AUTO_CONNECT` 读取已打开 Web 标签页中的匿名工作区凭证，并调用 `/v1/extension-context` 同步确认资料。没有 Web 标签页时，background 在后台打开 `http://127.0.0.1:5186/#connection` 并等待匿名工作区初始化。侧栏打开不会自动操作招聘页。侧栏“自动填写当前页”调用 background 的 `START_FILL`：background 查询当前 tab，在用户点击授权范围内注入统一 content runtime，校验当前页面 URL 后启动 `runtime.startFill()`。生产 Content Script 不挂载页面浮层。侧栏“打开网页端”调用 `OPEN_WEB`，打开 `http://127.0.0.1:5186/#connection`，用于查看或恢复工作区。所有操作都只允许扩展页面 sender，网页端不能伪造启动凭据。

## 重复记录与安全

Snapshot repeatableGroups 使用 groupId/addButtonId 指向本轮本地注册表。执行前按已确认记录数增栏，等待实际数量增加，重新 capture/analyze/build-plan，再填写。禁止点击任意保存/提交/删除按钮。未知字段原样保留。

## 模块写入边界

主 Agent：根工程、contracts/profile、fixtures、tests、scripts、验收文档。
服务端 Agent：server/**。
网页 Agent：web/**（不修改 fixtures 和 extension）。
插件 Agent：extension/**，含 runtime 模块。Web Demo 用 `extension/src/demo.ts` 集成，模块导出 `mountDemo({serverUrl,token,workspaceId,root?})`，runtime 只扫描 root 或 fixture DOM，不扫描网页端资料编辑器。
