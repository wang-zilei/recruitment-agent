# 求职方舟 v2026.10.6 通用表单填写机制拆解

## 0. 对象与边界

结论：v2026.10.6 是“服务端返回字段名、答案值、候选索引，客户端按文本顺序定位 DOM 并执行”的架构；服务端不返回 selector，客户端也不把 class、id、placeholder 写进 `cleanHtml`。

1. 主对象：`/Users/admin/Documents/ChatGPT/recruitment-agent/.local/competitor-audit/job-ark-2026.10.6`。
2. 冻结 CRX：`/Users/admin/Downloads/求职方舟-自动填简历插件-v2026.10.6/求职方舟插件-v2026.10.6.crx`，SHA256 `0efe84eca265de61891bd5868d621ef1ee57b2a9d904e668a41ba58dc8c9d9c8`，与任务给定值一致。
3. Manifest：MV3；content scripts 注入 `<all_urls>`、`all_frames: true`、`document_end`；核心文件为 `js/arkContent.js`、`js/background.js`、`js/config.js`、`js/apiCodec.js`、`js/zhPack.js`、`js/resumeInterface.js`；无 Source Map。
4. 范围：只读静态分析；未加载扩展、未访问线上接口、未读取真实用户资料；不涉及登录、验证码、付费、DRM、请求伪造或拦截。
5. 不可见：服务端映射、答案生成、弹层选择、段识别、美化、真实成功率。

原始文件 SHA256：

| 文件 | SHA256 |
| --- | --- |
| `js/arkContent.js` | `73f42b1a9fe52ec42b3c573f6e8f6d71aaa7685575b57c705d8c1c7f281c3de5` |
| `js/background.js` | `94a730b0c783e4717202b2e26a04155074675bf0f4269b97b45b25af7a5962fa` |
| `js/resumeInterface.js` | `82aa2eb132c00aaa57b79b77c2af01ad8db288e8fa90b7bbd02fa4c7bc67bc16` |
| `js/config.js` | `c0466a72761a6965188154c38de0d67dd794b2743b042483ed68e8cc85cf711a` |
| `js/apiCodec.js` | `7b5081a9a0465db2440c172fd6d9a6f741e46418176a031c355c41f8216dbf67` |
| `js/zhPack.js` | `79d37c3561b0c7d236b98a5c5ffecff86680ae584f43ba6b6f48303820666799` |
| `manifest.json` | `87974299ecae6278fec3ee9e3437f3d4fc5a653613ccfaa5ee9df7c6e5ad603b` |
| `html/resumeWindow.html` | `4c4a472e93dc9691750099e539ca0e74389f46b2e40d19b1f44dca5a194cee80` |

v9.9 对照：`arkContent.js` SHA256 `09578a61...4d7`；`background.js` `dae376b9...4a7c`；`config.js` `94be432b...bf8`；`resumeInterface.js` `e0197117...b70378`；`manifest.json` `23718905...cc6bd`；`arkContent_old.js` `60229c85...16d82`，不在 Manifest，未引用。

别名：`k` 页面/字段，`N` DOM 工具，`S` 平台适配，`B` 区块状态，`D` 弹层/补填。下文未注明文件的 `L` 行号均指 `js/arkContent.js` 格式化副本。

## 1. 端到端调用链

结论：入口在内容脚本自建的 Shadow DOM 面板，不在 popup；简历由内容脚本拉取，Web 主站只通过 `externally_connectable` 写登录态。

1. popup 只负责开关：`popup.js` 用 `chrome.tabs.sendMessage` 把三个 toggle 消息发给所有标签页，不触发填写（`popup.js` L73-93，代码已确认）。
2. 内容脚本建 UI：`resumeInterface.js` 创建 `#ark-ai` Shadow Root 并注入 `resumeWindow.html`；Logo 打开面板，`#start-button` 调 `g()`（L11-15、L108-120、L145-158，代码已确认）。
3. `g()` 查配额 `getQuota`、保存简历 Markdown，再调用 `window.runFillResume(company, position, resumeMd, resumeId, beautify, callback)`（L340-394，代码已确认）。
4. `runFillResume` 取模式后按 one-step、multistep、platform 执行；三条分支共用 `getNeedField -> 字段 DOM 映射 -> fillResumeValue -> k.L` 主链（`arkContent.js` L68-538，代码已确认）。
5. 内容脚本到后台：所有远端调用都走 `chrome.runtime.sendMessage({type:"fetchWithJwt"})`；后台加 `Authorization: Bearer`，用 `ApiCodec` 封装后统一请求 `https://api.qiuzhifangzhou.com/api/chrome/x`，返回后解密（`background.js` L119-181，`apiCodec.js` L6-55，代码已确认）。
6. 后台：注入配置、保存登录态、刷新 Token、消息路由、历史/学习/错误上报；不操作 DOM（`background.js` L28-42、L67-88，代码已确认）。
7. `externally_connectable` 只允许 `https://www.qiuzhifangzhou.com/*` 发 `login`、`logout`、`ping`；`login` 把 Token 写入 `chrome.storage.local.auth`，不传简历（`background.js` L43-53，`manifest.json` L77-81，代码已确认）。
8. 简历路径：`initResume` 返回 `{company, position, resumeList, resumeId}`；选版本时 `getResumeMd`；编辑后 `saveResumeMd` 回存（`resumeInterface.js` L285-289、L421-425、L599-603，代码已确认）。

## 2. 页面与表单识别

结论：模式判定是“主机名/路径 + 按钮文案启发式”；`cleanHtml` 只保留可见文本和标签骨架，空控件与所有属性都不进入服务端。

1. 平台路由：`S.h()` 只识别智联两个版本、51job 两个版本；其余返回 `onestep`（`arkContent.js` L4749-4761，代码已确认）。v10.6 通用模式名为 `onestep`，v9.9 初始为 `company`；分支条件同为 `mode !== "platform"`。v10.6 不再包含 `c.iguopin.com` 的国聘路由。
2. 多步判定：`k.u()` 统计可见的“保存”或“确定/完成 + 取消/关闭”按钮，达到 5 个判为 `multistep`；否则统计“编辑/修改”按钮，达到 2 个也判为 `multistep`；否则 `onestep`（L559-578，代码已确认）。
3. 新增探测：`k.m()` 在非多步时点击“添加/增加/新增”，若弹出带保存/取消的区块则判为 `multistep`，并调用 `k.fl()` 关闭（L579-659，代码已确认）。
4. 预清理：`k.T()` 会点击站内删除按钮，或把预览文案改成“编辑”，覆盖 zhaopin、chinatelecom、cabr、lenovo；这可能在填写前改变或删除已有记录（L543-558，代码已确认；实际影响运行时未验证）。
5. `cleanHtml` 保留：可见文本、标签层级、非空 input/textarea 的 value、select 当前 option 文本、同源 iframe 内联内容（L1405-1442，代码已确认）。
6. `cleanHtml` 删除：`#ark-ai`、不可见节点、注释、空文本、`noscript/script/link/style/img/canvas/svg`、空元素、全部属性（L1405-1442，代码已确认）。
7. 空控件、placeholder、class、id、ARIA 不进入服务端 HTML，服务端只看到标签和文本（静态推断）。
8. 控件采集不走 `cleanHtml`，而是 `k.k()` 直接扫 live DOM：`k.Wl()` 过滤可见 input/select/radio，排除搜索框，把 `ant-select` 当 input；`k.jl()` 补充带下边框的自定义输入块；`k.zl()` 去重叠（L1549-1741，代码已确认）。
9. iframe：`N.Ll()` 只读同源 `contentDocument`，跨域返回 `null`；`N.al()` 会递归遍历同源 iframe（L5217-5277，代码已确认；跨域行为运行时未验证）。
10. 弹层：`N.bl()` 用 MutationObserver 监听新增节点、class/style 变化、transition/animation；`k.N()` 逐个点击 input 采集弹层选项，`k.ao()` 等待弹层稳定（L1875-1999、L5752-5888，代码已确认）。
11. 区块：`B.V()` 用标题 DOM、下一标题 DOM、标签链描述区块；`B.Z()` 在两个标题之间找当前区块，并识别保存/取消按钮（L4431-4585，代码已确认）。
12. 条件字段：无预建依赖图；`k.ao` 在每次写入后观察新增 DOM，`D.Vo/Wo` 在区块填写后重采集并补填（L1932-1999、L3946-4229，代码已确认）。

## 3. 字段发现与语义理解

结论：服务端只返回字段名和答案值，不返回 DOM 或 selector；客户端用标签文本顺序把字段名映射到 DOM，再用空白指纹把空控件挂到字段。

1. `getNeedField` 请求：`{scene, sessionId, url, browser, version, html, skipCache}`；响应：`{fields:[{name, fields:[{name}]}], sessionId}`（`arkContent.js` L1502-1530，代码已确认）。
2. `getBlockNeedField`、`getRefillNeedField` 与 `getNeedField` 同构，只按 `scene` 切换接口；`refill` 带 `skipCache:true`（L1502-1530，代码已确认）。
3. `k.I()` 把响应转成 `{name, dom:null, fields:[{name, field:{dom:null}, blanks:[]}]}`；`k.M()` 再按字段名在 DOM 文本中顺序匹配，找不到时用相邻字段位置兜底（L2387-2490，代码已确认）。
4. 空白指纹：`k.B()` 为每个空控件生成 `{texts:[前文本,后文本], tagLink, index}`；`index` 只用于区分同指纹重复（L1788-1832，代码已确认）。
5. 候选采集：`k.S()` 把指纹发给 `getBlankItem`，服务端返回 `items` 或 `null`；`null` 时 `k._()` 把客户端观察到的选项回传 `saveBlankItem`（L1857-1873、L2370-2386，代码已确认）。
6. 字段与空白关联：`k.A()` 按 DOM 顺序把 input/select/radio/contenteditable 挂到最近字段；空白过多时只保留第一个（L2590-2698，代码已确认）。
7. `k.F()` 生成字段/空白名称，并特判日期、身份证、居住地、手机号、期望薪资等复合字段；候选 `items` 随字段一起进入填写请求（L2699-2774，代码已确认）。
8. `sessionId` 是服务端分析会话，不是 Chrome 会话；首次为空，响应后回填，后续请求复用（L1502-1530、L2813-2848，代码已确认）。
9. URL、浏览器、版本随每次请求发送；服务端如何用它们做缓存、分流或站点规则，服务端不可见。
10. 字段语义映射、答案生成、候选选择、简历美化均服务端不可见；客户端只能看到接口名和返回值。

## 4. 计划/状态机与多步骤编排

结论：one-step 是整页一次计划、一次执行；multistep 是按区块循环“打开 -> 分析 -> 填写 -> 保存/等待 -> 关闭”，重复组靠新增按钮和段匹配扩展。

1. one-step：`cleanHtml(document.body) -> getNeedField -> k.I -> k.M -> k.A/k.F -> fillResumeValue -> k.J/k.P -> k.L`（`arkContent.js` L82-151，代码已确认）。
2. multistep：`k.u()` 判定后，逐区块 `B.Z()` 打开，区块内重复 one-step 的分析/填写，最后 `B.q()` 自动保存或 `B.H()` 等用户保存（L152-263，代码已确认）。
3. 重复组：`k.L()` 在两个区块之间找“添加/增加/新增”按钮，点击后用 `k.hl()` 取新增 DOM，`k.xl()` 做段匹配，`D.il()` 登记新区块（L686-765、L2886-2913、L3922-3933，代码已确认）。
4. 段匹配：v10.6 的 `k.ml()` 把新增段指纹发给 `recognizeSegment`，返回索引后再映射回 DOM；索引数量不匹配直接抛“多段识别服务端失败”（L766-896，代码已确认）。
5. 模板匹配：`B.Y()` 用当前区块 DOM 建模板字段表，`S.tl()` 按平台打开下一段；`k.Ml()`/`k.Al()` 做单字段相似匹配兜底（L982-1072、L4183-4229、L5125-5136，代码已确认）。
6. 保存/取消：`B.q()` 对保存/确定/完成按钮派发 mousedown/focus/mouseup/click；`B.G()` 点取消；`B.H()` 只轮询区块关闭，不点击保存（L4685-4741，代码已确认）。
7. 区块关闭判定：`B.yi()` 检查标题 DOM 消失、保存/取消按钮消失、按钮不可见或文案变为“编辑/修改”；取消也会关闭，因此关闭不等于保存成功（L4718-4730，代码已确认；语义为静态推断）。
8. 自动动作边界：会自动保存区块、自动取消空区块、点击站内删除按钮或改编辑文案；未发现自动点击最终“提交/投递”按钮的代码路径（L246-251、L297-302、L348-351、L543-558，代码已确认；最终提交缺失为静态推断）。
9. 与本项目冲突：本项目要求不保存、不提交、失败保持原状；求职方舟会主动保存区块，预清理还可能删除已有记录，边界冲突。

## 5. 控件执行与事件链

结论：写入以 `value`/`textContent` + `input`/`change` 为主，点击统一走 mousedown/focus/mouseup/click；弹层选择由服务端返回 ref，客户端点击并检查。

| 控件 | 写入 | 事件 | 回读 |
| --- | --- | --- | --- |
| text/textarea | `value`；number 先 `parseFloat` | `input`、`change` | `k.Ao` 比 value/textContent |
| contenteditable | `textContent` | `input`、`change` | 同上 |
| select | `k.Po` 匹配 option，设 `value` | `change` | 同上 |
| radio | 找 label/span，再回溯前兄弟 radio input | mousedown/focus/mouseup/click | 同上 |
| 日期 | `k._o` 点年/月/日面板，`k.vo` 写字符串 | `input`、`change` | `k.Ao`/`k.jo` |
| 弹层 | `k.Co` 让服务端选 ref，客户端点击 | mousedown/focus/mouseup/click | `k.jo`/`k.Ao` |
| 提示框 | `k.Oo`/`Jo` 识别并点“确定” | click | 弹层消失 |

1. 文本写入后只派发 `input` 和 `change`，没有 `beforeinput`、`keypress`、`keyup`；依赖其他事件的框架可能不响应（L3002-3006，代码已确认；兼容性为静态推断）。
2. 点击链固定为 mousedown -> focus -> mouseup -> click，先 `elementFromPoint` 找真实命中节点，可递归进同源 iframe（`N.sl` L5292-5332，代码已确认）。
3. `chooseModalOption` 请求带弹层 HTML、字段名、空白名、区块名、当前字段、已点文案、简历片段；响应 `{click:"r12", resumeSnippet}`（L3535-3610、L3701-3731，代码已确认）。
4. `click` 不是 selector，而是客户端生成弹层 HTML 时写入的 `r="n"` 引用；`refMap` 把它映射回真实 DOM，服务端无法返回任意节点（L3627-3699，代码已确认）。
5. 日期面板靠选项文案识别年月日、年份区间、月份列表；`至今` 会取当天日期（L3218-3512，代码已确认）。
6. 失败后继续下一个空白；弹层未写入时点取消关闭，不恢复原值（L3535-3610、L3830-3844，代码已确认）。

## 6. 回读、失败与恢复

结论：只有单控件值、弹层关闭、区块关闭三类检查，没有全字段回读；异常多被吞，失败不回滚，最终 `success` 不能证明字段级成功。

1. `k.Ao()` 最多等 10 次、每次 100ms，`value` 或 `textContent` 等于目标即成功；否则只要没有可见弹层也返回成功（L3830-3844，代码已确认）。
2. `k.jo()` 同样把“没有可见弹层”视为成功；`B.yi()` 把“区块关闭”视为成功，取消也会关闭（L3732-3736、L4718-4730，代码已确认）。
3. `k.L()` 用空 `catch` 吞掉执行异常；外层 `runFillResume` 只有在异常冒泡时才置 `error`，否则统一回调 `success`（L3059-3060、L360-361，代码已确认）。
4. 没有逐字段结果、没有字段级 reason、没有最终 DOM 全量重解析；只统计 `websiteCount` 和 `fieldCount`（L362-369，代码已确认）。
5. 失败保持部分写入，不回滚；高亮类、未关闭弹层、未保存区块可能残留；预清理删除的记录无恢复代码（无恢复为静态推断）（L543-558、L3535-3610，代码已确认）。
6. 因此它的“填写完成”是流程结束，不是字段级验收；这一点与本项目“回读一致才算成功”直接冲突（静态推断）。

## 7. AI/服务端边界与安全边界

结论：客户端没有模型调用；字段发现、答案生成、弹层选择、重复段识别、简历美化都在服务端；客户端只负责 DOM 采集、定位、执行和弱回读。

下表接口名是信封内的 `act`，不是 URL 路径；v10.6 统一 POST 到 `/api/chrome/x`。

| 接口 | 方向 | 关键输入 | 返回 | 作用 |
| --- | --- | --- | --- | --- |
| `getNeedField`/`getBlockNeedField`/`getRefillNeedField` | 客户端 -> 服务端 | `sessionId`、URL、`cleanHtml`、`scene` | `fields`、`sessionId` | 字段发现 |
| `getBlankItem`/`saveBlankItem` | 客户端 -> 服务端 | 空白指纹、URL | `items` 或空 | 候选查询/学习 |
| `fillResumeValue`/`fillBlockResumeValue`/`fillRefillResumeValue` | 客户端 -> 服务端 | 字段、公司、职位、`resumeId`、`webType` | `values`、`sessionId` | 答案生成 |
| `chooseModalOption` | 客户端 -> 服务端 | 弹层 HTML、字段名、已点文案 | `click`、`resumeSnippet` | 弹层选择 |
| `recognizeSegment` | 客户端 -> 服务端 | 段指纹、目标 | 索引数组 | 重复段识别 |
| `beautifyResumeMd` | 客户端 -> 服务端 | URL、公司、职位、`resumeId` | `resumeMd`、`resumeId` | 专岗简历 |

1. 客户端独立完成：`cleanHtml`、控件采集、弹层选项提取、点击/事件链、观察器、区块开关、重复组新增、值归一化、弱回读。
2. 服务端依赖：字段发现、语义映射、答案生成、候选选择、重复段识别、简历美化、配额、简历存储。
3. 数据外发：页面文本骨架、弹层 HTML、空白指纹、`resumeId`、公司/职位、URL、浏览器/版本；`learnField` 还会在填写后回传清洗后的页面 HTML（L54、L388-391，代码已确认）。
4. 权限面：`tabs`、`storage`、`webNavigation`；host 权限仅 API 域名；content scripts 为 `<all_urls>` + 所有 frame；未见 `cookies`、`webRequest`、`debugger`、`scripting`（`manifest.json` L21-25、L42-65、L74-76，代码已确认）。
5. 登录态：`auth` 存 `chrome.storage.local`，后台注入 Bearer；`ApiCodec` 用客户端可见材料做 AES-GCM 信封封装，属于传输封装，不能当作服务端授权边界（`background.js` L101-181，`apiCodec.js` L6-55，代码已确认）。
6. 服务端如何校验信封、如何限流、如何隔离租户，服务端不可见。

## 8. 通用能力与专用能力边界

结论：通用能力的关键不是“支持所有网站”，而是把字段发现和答案生成放到服务端，把 DOM 定位和执行留在客户端；专用平台只是多了手写区块/字段选择器，仍共用同一套填写引擎。

关键机制：文本骨架 + 服务端字段发现（降低输入）；空白指纹 + 候选学习（标识空控件）；名称键控答案计划（答案与 DOM 解耦）；受控弹层选择（ref 限制权限）；变更观察 + 重采集/补填（处理动态字段）。

最大限制：服务端强依赖（映射/答案不可审计）；DOM 定位脆弱（文本顺序易错位）；成功判据弱且无回滚（关闭可能被当成功）。

1. 通用与专用边界：`S.h()` 按主机名/路径分流；专用路径用 `S.V/S.Z/S.nl/S.tl` 的手写选择器打开区块、取字段名，但仍调用同一个 `k.$` 和 `k.L`（L4749-4761、L4762-4774、L4916-4927、L4988-5000、L5125-5136，代码已确认）。
2. 国聘：v9.9 有 `c.iguopin.com -> guopin` 路由；v10.6 的 `S.h()` 不再包含该路由，`S.ki()` 等选择器仍在包内但无入口（不可达为静态推断）（v9.9 L3872-3887；v10.6 L4749-4801，代码已确认）。

### 8.1 v9.9 对照

结论：核心 `cleanHtml`、`fillBlankDoms` 循环、`chooseModalOption` 调用无实质变化；实质变化在重复段识别、补填和服务端契约（v9.9 L1348-1384、L2686-2760、L3434；v10.6 L1405-1442、L2886-3066、L3535-3610，代码已确认）。

1. 字段发现：v9.9 只有 `getNeedField`；v10.6 增加 `getBlockNeedField`、`getRefillNeedField` 和 `scene`/`skipCache`（v9.9 L1433-1451；v10.6 L1502-1530，代码已确认）。
2. 重复段：v9.9 用本地 `_findFieldDomByClampMatch` 评分；v10.6 改为 `recognizeSegment` 返回索引，`k.Ml` 只做单字段兜底（v9.9 L660-800；v10.6 L766-896、L982-1072，代码已确认）。
3. 补填：v9.9 无；v10.6 在多步区块后增加 `D.Vo/Wo` 和 `fillRefillResumeValue`（v10.6 L3946-3979、L4183-4229，代码已确认）。
4. 填写请求：v9.9 发送 `resumeMd`；v10.6 的填写请求不再带 `resumeMd`，只带 `resumeId`（v9.9 L2607-2630；v10.6 L2813-2848，代码已确认）。
5. 传输：v9.9 为普通 API；v10.6 增加 `zhPack.js` + `apiCodec.js` 信封（v9.9 `manifest.json` L57-61；v10.6 `manifest.json` L57-62、`apiCodec.js` L6-55，代码已确认）。

## 9. 可借鉴机制

结论：可映射的是“文本快照 -> 名称键控模型 -> 名称键控计划 -> 客户端执行器 -> 弱回读”五层，不是它的选择器或站点规则。

| 求职方舟 | 本项目概念 | 映射说明 |
| --- | --- | --- |
| `cleanHtml` + `getNeedField` | `PageSnapshot` | 只传脱敏文本骨架和 URL，不传 class/id/placeholder；缺稳定节点身份和控件类型 |
| `fields` 响应 + `k.M` DOM 映射 | `PageModel` | 名称键控的页面模型；缺控制类型、选项和稳定锚点 |
| `fillResumeValue` 的 `values` + `k.J/k.P` | `FillPlan` | 名称键控的答案计划；缺 action 序列、控件类型和选择器 |
| `k.L` + `N.sl` + `k.Po` + `k.Co` | `Executor` | 客户端执行器；负责写入、事件链、弹层、重复块 |
| `k.Ao`/`k.jo`/`B.yi` | `Readback` | 单控件/弹层/区块的弱回读；缺全字段重解析和逐字段结果 |

## 10. 未确认问题与下一步取证

结论：当前证据足以确认架构和调用链，不足以确认真实页面成功率、服务端映射逻辑和自动保存副作用。

1. 核心接口的真实失败码、超时和限流：服务端不可见；需授权测试环境日志或脱敏抓包。
2. 真实页面的字段发现、段识别、弹层选择准确率：运行时未验证；需脱敏 Fixture + 字段级回读。
3. 跨域 iframe、Shadow DOM、虚拟列表、canvas 表单：代码只覆盖同源 iframe；其余未验证。
4. 自动保存/取消/预清理删除的副作用：代码已确认会点击；需测试账号验证，避免真实投递。
5. v10.6 移除国聘路由的原因：静态不可见；需版本说明或配置。
6. `ApiCodec` 信封的服务端校验与密钥轮换：服务端不可见；客户端封装不是安全边界。

## 证据索引

除 `manifest.json` 外，行号均为格式化副本；`manifest.json` 为原始行号。原始 SHA256 见第 0 节。`arkContent.js` 原始 SHA256 `73f42b1a...c3de5`，`background.js` `94a730b0...5962fa`，`resumeInterface.js` `82aa2eb1...67bc16`，`config.js` `c0466a72...cf711a`，`apiCodec.js` `7b5081a9...bf67`，`zhPack.js` `79d37c35...66799`，`manifest.json` `87974299...d603b`。

| 结论 | 文件 | 函数/锚点 | 格式化副本行号 | 证据等级 |
| --- | --- | --- | --- | --- |
| 填写入口在内容脚本面板 | `js/resumeInterface.js` | `#start-button` -> `g()` | L155-158、L340-394 | 代码已确认 |
| 简历由 `initResume`/`getResumeMd` 拉取 | `js/resumeInterface.js` | `initResume`、`getResumeMd`、`saveResumeMd` | L285-289、L421-425、L599-603 | 代码已确认 |
| `runFillResume` 三分支主链 | `js/arkContent.js` | `runFillResume` | L68-538 | 代码已确认 |
| 消息路由与 JWT | `js/background.js` | `onMessage`、`fetchWithJwt` | L28-42、L119-181 | 代码已确认 |
| `externally_connectable` 只做登录态 | `js/background.js`、`manifest.json` | `onMessageExternal`、`externally_connectable` | L43-53；L77-81 | 代码已确认 |
| 配置与密文信封 | `js/config.js`、`js/apiCodec.js` | `API_BASE_URL`、`packRequest` | L13-27；L6-55 | 代码已确认 |
| 平台路由与 one/multi 判定 | `js/arkContent.js` | `S.h`、`k.u`、`k.m` | L4749-4761、L559-659 | 代码已确认 |
| 启动前预清理 | `js/arkContent.js` | `k.T` | L543-558 | 代码已确认 |
| `cleanHtml` 保留/删除 | `js/arkContent.js` | `k.i` | L1405-1442 | 代码已确认 |
| 同源 iframe 内联 | `js/arkContent.js` | `k.Ol`、`N.Ll`、`N.al` | L1443-1466、L5217-5277 | 代码已确认 |
| 控件采集与去重 | `js/arkContent.js` | `k.k`、`k.Wl`、`k.jl`、`k.zl` | L1549-1741 | 代码已确认 |
| 字段发现请求/响应 | `js/arkContent.js` | `k.p` | L1502-1530 | 代码已确认 |
| 字段 DOM 映射 | `js/arkContent.js` | `k.I`、`k.M` | L2387-2490 | 代码已确认 |
| 空白指纹与候选 | `js/arkContent.js` | `k.B`、`k.S`、`k._` | L1788-1832、L1857-1873、L2370-2386 | 代码已确认 |
| 弹层选项采集 | `js/arkContent.js` | `k.N`、`k.ao` | L1875-1999 | 代码已确认 |
| 字段/空白关联 | `js/arkContent.js` | `k.A`、`k.F` | L2590-2774 | 代码已确认 |
| 填写请求与值分组 | `js/arkContent.js` | `k.$`、`k.J`、`k.P` | L2813-2885 | 代码已确认 |
| 执行器 | `js/arkContent.js` | `k.L` | L2886-3066 | 代码已确认 |
| 弹层选择 | `js/arkContent.js` | `k.Co`、`k.Ho`、`k.Ko` | L3535-3610、L3627-3731 | 代码已确认 |
| 选项匹配 | `js/arkContent.js` | `k.Po` | L3782-3829 | 代码已确认 |
| 回读 | `js/arkContent.js` | `k.Ao`、`k.jo`、`B.yi` | L3830-3844、L3732-3736、L4718-4730 | 代码已确认 |
| 区块生命周期 | `js/arkContent.js` | `B.V`、`B.Z`、`B.q`、`B.G`、`B.H` | L4431-4585、L4685-4741 | 代码已确认 |
| 重复段识别 | `js/arkContent.js` | `k.xl`、`k.ml`、`k.Bl` | L686-896 | 代码已确认 |
| 补填 | `js/arkContent.js` | `D.Vo`、`D.Wo` | L3946-3979、L4183-4229 | 代码已确认 |
| 平台专用选择器 | `js/arkContent.js` | `S.V`、`S.Z`、`S.nl`、`S.tl` | L4762-4774、L4916-4927、L4988-5000、L5125-5136 | 代码已确认 |
| 观察器与点击链 | `js/arkContent.js` | `N.bl`、`N.sl` | L5752-5888、L5292-5332 | 代码已确认 |
| v9.9 核心循环与本地段匹配 | `v9.9/js/arkContent.js` | `runFillResume`、`cleanHtml`、`fillBlankDoms`、`_matchAddedSegmentFieldDoms` | L49-360、L1348-1384、L2686-2760、L660-800 | 代码已确认 |
| v9.9 国聘路由 | `v9.9/js/arkContent.js` | `chooseRuntime` | L3872-3887 | 代码已确认 |
| v9.9 填写请求带 `resumeMd` | `v9.9/js/arkContent.js` | `fillResumeByServer` | L2607-2630 | 代码已确认 |
| 服务端映射/答案/选择逻辑 | 服务端 | `getNeedField` 等 | 无 | 服务端不可见 |
| 真实页面成功率 | 运行时 | 无 | 无 | 运行时未验证 |
