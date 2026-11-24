# 校招帮 2.1.3 通用表单填写机制拆解

## 0. 对象与边界

对象为校招帮 macOS Electron 客户端 2.1.3 的解包目录 `asar/`，自动填核心在 `autofill-plugin/`，Manifest 版本 0.1.319（`autofill-plugin/manifest.json`，代码已确认）。`package.json` 版本 2.1.3（代码已确认）。DMG SHA256 实测 `3d8ea505…`，与给定值一致；`app.asar` 哈希 `e90635c8…` 与主 Agent 从 DMG 和已安装应用复算结果一致（文件已确认）。

范围：注入、配置、匹配、引擎、写入、回读、LLM 兜底。`private/` 与 `special-site-workflow.js` 只确认通用/专用边界，未逐站拆解。不可见：服务端提示词、模型、`/api/autofill/*` 校验、站点配置库（服务端不可见）。未做真实页面运行，兼容性判断均为静态推断或运行时未验证。正文引用格式为 `文件:行号 函数`；逐条证据等级见文末索引，正文未重复标注者均为代码已确认。

## 1. 端到端调用链

结论：一次点击是“宿主鉴权 → 隔离世界注入 → 站点解析 → 引擎执行 → 结果回传”；Electron 只提供注入、隔离与可信事件，填表决策全在内容脚本。

1. `renderer.js:1`（单行压缩，按函数名定位）`executeFill`：`ensureMembership("autofill")`、简历完整性、`resolveEducationFillSettings`（教育经历顺序弹窗）、`resumeDataForAutofill` + `withEducationFillOrder` 生成填写副本。
2. `POST /api/autofill/authorize`，body 仅 hostname 与 `origin+pathname`；并行 `checkSpecialAutofillAccessForUrl`（服务端校验不可见）。
3. `ensureAutofillPluginInWebview` 按 manifest 拼接脚本，排除 5 个主世界文件，经 `executeAutofillInIsolatedWorld` → `main.js:5413` `executeJavaScriptInIsolatedWorld(1001,…)` 注入。
4. `AF.FillSession.start({resume, continuePaused})`（`fill-session.js:809`）建立所有权与断点；preload 以 donor 身份提前记录手填（`editor-webview-preload.js:27-28`）。
5. `ensureMainWorldAutofillBridges` 注入 `ant-main.js`、`sd-main.js`、`rocket-main.js`、`hc-main.js`、`vuepic-main.js`，用隐藏节点 + 自定义事件 + `data-response` 通信（`electron-env.js:20-114`）。
6. 特殊站点走 `SpecialSiteWorkflow.execute`；否则 `SiteLoader` 探针 → `ensureServerSiteConfig` → `setPrefetchedConfig` → 必要时 LLM 兜底 → `window.OfferAutofill.run(fillData, context)`。
7. `electron-adapter.js:296` `createEngine`：`loadConfig` → `new ElementMatcher` → `new FillEngine`；`electron-adapter.js:362` `run` 调 `engine.execute()`。
8. 返回 `{success, filledCount, totalFieldsFound, failedFields, code, stage, diagnostics}`；进度写 `window.__OFFER_AUTOFILL_PROGRESS__`，渲染进程轮询展示。

四端关系：主进程提供 IPC 与 webContents；preload 暴露 `readAutofillPluginFile`/`executeAutofillInIsolatedWorld`；渲染进程做鉴权、编排与结果展示；内容脚本在隔离世界执行；主世界桥只补框架内部状态。Electron 专属：webview、隔离世界 1001、主世界桥、可信点击会话、`execute-autofill-isolated-world-frame`（仅一个白名单域名，`main.js:5497`）。可移植：`content/` 下匹配、配置、引擎、写入、回读只依赖 DOM 与 `window.AF`。

## 2. 页面与站点识别

结论：识别是“平台指纹 → 内置模板 → 租户补丁 → 服务端配置 → DOM 特征 → 本地缓存 → AI 生成”的多层解析；兼容性检查区分“适配坏了”与“没适配”。

1. 特殊 workflow 壳只在 `loadConfig(url,{specialSite:true})` 参与，普通填写不认（`site-loader.js:208-221` `getSpecialSiteConfigForUrl`/`getConfigForUrl`）。
2. 平台指纹仅大易一条，要求资源级（简历页专属 bundle）与 DOM 级（区块容器+区块标题）两个独立来源同时命中，返回平台通配 host（`platform-fingerprint.js:40-57` `detect`）；调用点为 `renderer.js` `routeByPlatformFingerprint`，仅在 MISSING/ANALYZE_UNAVAILABLE 且无内置/优先模板时触发。
3. 内置模板 28 个域名键、22 个独立配置对象，`preferBuiltIn` 优先于服务端（`config/site-templates.js:795-830`、`site-loader.js:946-952`）。
4. 租户补丁按 hostname+routeKey 深合并，作用于除 `privateSpecialSite` 外所有来源，用 `_generalSiteConfigPatches.revision` 防旧覆新（`site-loader.js:102-134` `processEffectiveConfig`）。
5. 服务端 `GET /api/site-config/:hostname?url=origin+pathname`，只接受 `verified`（`site-loader.js:417-452` `fetchRemoteConfig`、`1003` `loadConfigLayers`）。
6. DOM 特征 8 组：51job、字节、Moka、滴滴、Kuma、51job 旧版、人保 Phoenix、字节兜底（`site-loader.js:254-326` `detectSiteType`）。
7. 本地缓存键为 `hostname|routeKey`，TTL 30 天（`site-loader.js:330-409` `getCachedConfig`/`setCachedConfig`）。
8. AI 生成只是挂载点；桌面端 `AUTO_SITE_ANALYZE_ENABLED=false`。

实际优先级（`site-loader.js:902-1113` `loadConfigLayers`）：手动 candidate → `preferBuiltIn` → 本地 candidate → 桌面预取 → 远程 verified → 硬编码 → DOM 检测 → 本地缓存 → AI 生成 → null。注释里的“第1级/第2级”是历史编号，与执行顺序不一致。

兼容性：`evaluateConfigCompatibility` 检查 `labels/container/title/experience.container`（critical）与 `experience.card/add`，命中率 ≥0.5 且无 critical 未命中才可用（`site-loader.js:593-622`）。被拒的正式配置记入 `rejectedAdaptedConfigs`，`classifyTitleMiss` 据此把 `TITLE_NOT_FOUND` 改判 `CONFIG_INCOMPATIBLE`（`fill-engine.js:327-348`）；有正式配置但标题未渲染时最多等 3 秒（`electron-adapter.js:325-336`）。

## 3. 字段发现与匹配

结论：发现是“配置选择器优先、结构证据兜底”；匹配是“站点精确 → 字典全等 → 包含+前缀 → 模糊 → 语义拒绝”。

字典为 `{类别:{labels:[…],fields:{字段键:[别名…]}}}`，`combinedExperience`/`otherLanguageSkills` 只有 `labels`（`field-dictionary.js:16-26`）。`DataMatcher` 把站点 `_aiSections.titles` 合并进本次副本，不改全局字典（`data-matcher.js:68-100`）。

标题：`findTitle` 依次配置 `selectors.title.class`、全局 `SELECTORS.titles`，都不中返回空（`element-matcher.js:1307-1326`）；字段归属用 `nearestPrecedingTitle` 取最近前置标题，不靠包含关系（`fill-engine.js:1614-1624`）。

标签：`findLabelsByCard` 依次配置 `selectors.labels.class`、全局 `SELECTORS.labels`、原生 `label`（`element-matcher.js:996-1019`）。`field-label.js` `adjacentCaption` 从控件向外最多 10 层找前置兄弟，`foreignControls` 阻止越界，`echoesValue` 排除占位/已选值，`componentShell` 识别组件外壳，`definitionCaption` 支持 `<dl><dt>`（`field-label.js:87-180`）；只产出标签证据，不扩大可写集合（`field-label.js:1-3`）。

重复组：`ExperienceHandler` 用 `experience.card.cardSelector` 找卡、`getExistingCardCount` 数卡、`addNewCard` 点新增；`singleCardMode`、`dataIndexByCardCount`、`prepareCardsBeforeFill` 是站点声明的形态开关（`experience-handler.js:573-720`、`446-455`）。

匹配顺序（`data-matcher.js:573-613`）：优先站点精确映射（仅 11 个地址类字段）→ `findFieldKeyByMapping`（先全等后包含）→ Levenshtein 模糊（阈值 0.55）→ 任意站点精确 → `_aiSections` → 自定义字段。打分 `min(别名长,标签长)`，标签前缀包含别名 +1000（`utils.js:1755-1792`）。

“最高学历”抢位三道保险：① `graduationDate` 逐字登记“最高学历毕业时间/毕业日期”，全等阶段直接返回；② `FieldDictionaryExactOnlyAliases={"英语":true}`，不参与包含匹配（`field-dictionary.js:660`）；③ `isUnsafeFieldMatch` 规定标签含“最高学历”但不是 `最高学历|最高学历水平|即将获得最高学历` 时禁止落到 `highestEducation/highestDegree/level/degree`，短身份键后接“是否/类别/类型/时间/日期/性质/方式/形式/至今”且非本键全等别名也拒绝（`data-matcher.js:183-207`）。同函数还拒绝 `neverFillLabels`、电话落非电话键、外派落加班、亲属落姓名、上司落职位、“描述”落自我评价（`data-matcher.js:118-209`）。

确定性部分：字典、站点映射、值别名、语义守卫、控件类型判定全部本地规则。模型部分：只对扫描中 `target:true` 且本地未命中的字段给“字段 id→路径”建议，不生成值、不选控件、不写 DOM（`llm-field-collector.js:904-923`、`llm-fallback-runner.js:165-336`）。

## 4. 数据准备与事实边界

结论：7 个派生函数 + 1 个投影函数依次执行，全部只补空键、返回浅拷贝、不改保存的简历；其中 3 处属推断。

顺序（`fill-engine.js:154-180`）：`CustomFields.projectForFill` → `deriveEducationSummary` → `deriveNameParts` → `deriveFormalWorkFlag` → `deriveSelfIntroToBasic` → `deriveEmergencyContact` → `deriveAwardCardFields` → `deriveOtherInfoFromBasic` → `projectResumeFields`。

确定性：教育摘要优先 `isHighestEducation=是`，否则按学历层级（博士7…小学1）再按 `endTime`；本科取含“本科/学士”且结束最晚；只复制 `school/department/level/degree/major/endTime/educationType/majorCategory/majorSubcategory/schoolType`（`utils.js:1925-1961`）。姓名按复姓表、中文首字、英文空白拆（`utils.js:1973-2006`）。自我评价与 otherInfo 只做同名搬移（`utils.js:2008-2020`、`2079-2095`）。

推断：`deriveFormalWorkFlag` 由 `workYears` 或非实习工作行推 `hasFormalWorkExperience` 是/否（`utils.js:2023-2045`）；`deriveEmergencyContact` 关系缺失时从同名家庭成员抄（`utils.js:2049-2075`）；`deriveAwardCardFields` 补 `awardYear`、`awardLevelAndName`，并默认 `hasAwardExperience="是"`、`awardKind="奖励"`（`utils.js:2099-2139`）。

投影：`projectResumeFields` 只读 `_resumeProjection.fields`，键名须匹配站点约定的大写驼峰前缀，支持 path/record/lines 与 `valueTransforms`，只写 `basicInfo` 临时键（`fill-engine.js:47-123`）。

空值补齐：`blankFillDefault` 支持站点 `blankFillDefaults` 按标签全等补占位（`utils.js:2274-2287`），`resolveSingletonFieldValue` 无映射时落 `__blankDefault`（`form-handler.js:1252-1258`）；但内置模板与补丁表未检索到任何 `blankFillDefaults`（静态推断），默认链路不用。

与本项目边界：整体一致（只补空、返回副本、不回写），但上述 3 处是“从已有事实推断新事实”，与“不得补造个人事实”不完全一致；迁移时应标为推导值。

## 5. 填表引擎与状态机

结论：`execute` 只按配置分三路；状态推进是“标题→类别→卡片→字段→保存/等待”的嵌套循环。

分发（`fill-engine.js:571-580`）：`config.name==="xyz51job"` → `executeXyz51JobFill`；`type==="simple"` → `executeSimpleFill`；其余 → `executeStructuredFill`。判据只看配置。

- `simple`：`findAllLabels` → `fillSimpleForm`，不点编辑/新增/保存；无标签报 `NO_VISIBLE_FIELDS`（`fill-engine.js:1433-1451`）。
- `structured`：先点安全“编辑”（`pickSafeAutofillClicks` 排除保存/提交/上传/取消）→ 可选 `installPersistBlock`/`prepareConfiguredDom` → `findTitle` → 逐标题 `getCategoryByTitle` → `fillExperience`（array）/`fillBasicInfo`（object）→ `fillRevealedFields` 最多 3 轮补新露出字段（`fill-engine.js:1662-1830`）。
- `xyz51job`：按带 `dlcolname` 属性的字段行取行，该属性优先作标签，只在 `basicInfo`/`jobIntention` 取值，写入仍走 `FormHandler`（`fill-engine.js:1879-1936`）。

卡片：`fillExperienceByNewScheme` 先 `ensureExperienceEnabled` 关掉“无经历”反向开关 → `ensureContainerEditMode` → 按 `existingCount` 决定 `addNewCard` → 逐卡 `fillSingleCard` → `saveCurrentCard`（`experience-handler.js:573-720`）。保存是站点能力：`requiresSaveBeforeNext` 为真才点，支持 `saveButtonSelector`/`saveButtonText`、`saveWaitForSelector`、`saveWaitUntilCollapsed` 与二次点击（`experience-handler.js:384-419`、`1582-1624`）。

停止：`isCancelled` 检查 `cancelRequested`、`shouldStop`、`FrameScope.validate`（`fill-engine.js:206-232`）；`FillSession.begin/finish` 以“类别|记录摘要|组|字段”为断点，暂停可续（`fill-session.js:891` 起）。

## 6. 控件写入与适配器

结论：`fillFormElement` 是唯一写入入口，先拦截再按类型分发；文本优先 `execCommand`，失败才走原生 setter + 事件链。

拦截（`form-handler.js:5228-5256`）：上传一律 manual、`outsideLockedFieldRoot` 拒绝、LLM 保护控件拒绝、`CapabilityPatch.transformValue` 可改值。

文本链（`form-handler.js:3684-3800`）：`focus()`+合成 `focus/focusin`（后台窗口无系统焦点，靠 onBlur 提交的框架收不到信号）→ 覆盖 `select()`/追加置末 → 默认 `execCommand("insertText")` → 未生效或 `inputMode:"nativeSetter"` 时原生 setter 清空→`deleteContentBackward`→`beforeinput`→写值→`insertText` → `change` → `blur()`+合成 `blur/focusout`（`blurAfterFill:false` 可关）→ 回读，值相等立即成功，否则 `waitUntil` 最多 120ms（`verifyAfterFill:false` 可跳过）。逐字符仅 `inputMode:"keyboardEvents"`：`keydown`→setter 累加→`input`→`keyup`，默认 25ms（`form-handler.js:3742-3758`）。

React tracker：搜索框先记旧值，setter 写新值，再把 `_valueTracker` 设回旧值，避免 React 认为值没变（`form-handler.js:4209-4238`）；隔离世界能否稳定读到 `_valueTracker` 未验证（运行时未验证）。

分发（`form-handler.js:5363-5409`）：`radio`、`checkbox`、`select`（`AF.SelectAdapter.create`）、`multiSelect`、`date`（`DatePicker` 多级回退）、`search`、`contentEditable`、其余 `handleText`。

适配器：Select 注册 22 个键（ant、ant-cascader、aui、bitable、bootstrap、brick、chakra、custom、element、element-cascader、iview、jquery、kuma、layui、material、native、phoenix、rocket、sd、semantic、ud、vuetify），`detectType` 按 tagName→brick→rocket→kuma→chakra→aui→ant→next→sd→ud→bitable→layui→element-cascader→element→phoenix→custom→全局配置→父两层 判定（`select-adapter/index.js:65-248`）。Date 按 ant/atsx/kuma/mtd/sd/el 前缀，另有 throneRange、vuepic、native-date（`date-picker/index.js:84-140`）。

平台/宿主专属适配器：ant、sd、rocket 依赖主世界桥提交受控值，phoenix、aui、ud、bitable、mtd、atsx 绑定特定 UI 体系，citics、dayee 绑定大易/中信业务控件。可抽象为通用控件能力：native、element、iview、layui、material、vuetify、jquery、bootstrap、semantic、chakra、brick，以及日期面板导航、地址级联、经历卡片增删保存、字段级能力声明与回读状态分类。

字段级能力：`_capabilityPatch.fields[]` 按 `category/fieldKey/labels/types` 命中，可声明 `fillType`、`adapter`、`forceAdapter`、`inputMode`、`matchMode`、`fallback`、`waitForOptionsMs`、`verifyAfterSelect`、`valueAliases`、`valueTransforms`、`dateFormat`、`datePrecision`、`rangeMode`（`capability-patch.js:30-53`、`74-130`）；`forceAdapter` 与检测类型不一致时丢弃能力、回退旧适配器（`select-adapter/index.js:296-326`）。

降级：Select 全不中时 `fallbackSetValue` 设 `.value`+`input/change`，以值变化判定（`select-adapter/index.js:252-267`）；原生 select 走 `NativeSelectStrict`，只接受唯一文本全等，歧义/不在列表/已有值一律 `reject` 并 `blockStructuredFallback`（`native-select-strict.js:24-39`）。

## 7. 回读、失败与降级

结论：成功是“回读值等于计划值”，不是点击成功；状态分六类，用户已填内容受保护。

回读（`form-handler.js:485-515`）：写前 `before`、写后 `after`，`matches(plannedValue, after)` 为真才算 `verified`（before==after 记 `already_correct`）；`ok=false` 且值未变是 `fill_failed`；值变了读不回是 `changed_unverified`；只读/禁用是 `readonly_skipped`；写前写后都是旧值是 `unchanged_old_value`。

保持原状：`FillSession.beforeWrite` 在用户手填控件上抛 `AUTOFILL_USER_OWNED`，写入直接 false；`protect/protectFilled` 保护本轮已写控件；重渲染后按标签+序号重定位，找不到就跳过并记 `label detached`（`fill-session.js:954-960` `beforeWrite`、`491-560` `protect`/`protectFilled`、`317-443` 所有权记录；`form-handler.js:1363-1372`）。`FrameScope.validate` 每次写入前复查，弹窗关闭/iframe 换页即 `SCOPE_STALE` 终止（`fill-engine.js:215-232`、`llm-fallback-runner.js:202-217`）。归一化后仍空不写，避免清掉用户内容（`form-handler.js:1319-1324`）。异常只记失败、关浮层、返回 false（`form-handler.js:5436-5446`）。

人工兜底：失败进 `failedFields`，未识别进 `unrecognizedLabels`，提示用“简历标签”逐项粘贴（`llm-fallback-contract.js:83-118`）；`fillFocused` 支持“点哪填哪”，追加失败返回 `unverified` 而非重复追加（`electron-adapter.js:591-633`）。

## 8. LLM 兜底与安全边界

结论：LLM 只做“字段 id→简历路径”，值永远本地取；载荷不含值，写入前四道闸，写后必须回读。

触发：非特殊站点、无内置/优先模板、非 DOM 已识别、且配置 `MISSING/ANALYZE_UNAVAILABLE/INCOMPATIBLE`；事后兜底只放行 `CONFIG_INCOMPATIBLE` 且 `preflight`、0 写入、0 副作用（`llm-fallback-contract.js:49-67`）。

扫描（`llm-field-collector.js`）：只读不点击；候选为 input/textarea/select/contenteditable/combobox 与 Ant/Element/Kuma/AUI/大易外壳，只留最内层；上限 200 字段、40 分区；排除 hidden/password/file/button/submit/reset/image、验证码、站内搜索、上传、协议勾选、动作控件、disabled/readonly/不可见/已有值（`27-117`、`564-606`）；radio 同组只留第一个空选项（`629-645`）。

最小数据：`sections[].fields[]` 只有 `id/label/placeholder/type/groupIndex/order/rowContext/target/localStatus/localMatchedPath`；`paths` 只有 `{path,category,field}`（`llm-field-collector.js:904-923`、`llm-resume-paths.js:159-216`）。路径目录排除 `resumeName`、`customFields`、id/时间戳/排序、头像/附件/本地路径（`llm-resume-paths.js:28-44`）。

请求：`POST /api/autofill/map-fields`，body `{hostname,routeKey,taskId,fingerprint,mappingVersion,sections,paths,allPaths,usedPaths}`，超时 30s（`renderer.js` `runLlmFallbackFillSteps`）。服务端提示词与模型不可见（服务端不可见）。

校验：客户端只取 `response.mappings`，强制点在 `LlmFallbackRunner.apply`：token 必须等于本次扫描、路径必须在 `scan.paths`、一条路径只用一次、`FieldSemanticGuard.isPathSafe` 必须通过、危险控件/协议勾选/上传拒绝（`llm-fallback-runner.js:165-336`）。

写入回读：按 DOM `order` 排序而非模型顺序；原生 select 走 `NativeSelectStrict`；写后 `hasExistingValue` 或 `strictResult.verified` 才计 `filled`，否则 `unverified`；已写路径记入 `sessionStorage` 的 consumed segments，避免下一轮重复填同一段（`238-247`、`373-432`、`434-447`）。

## 9. 通用能力与专用能力边界

5 个关键机制：① 分层配置 + 兼容性判定，把“没配置”与“配置失效”分开（`site-loader.js:593-661`、`fill-engine.js:327-348`）；② 确定性优先匹配，全等→包含+前缀→模糊→语义拒绝（`utils.js:1755-1792`、`data-matcher.js:118-209`）；③ 声明式站点能力，选择器角色、卡片形态、字段级能力、投影、`neverFillLabels`、`valueAliases` 都在配置里（`capability-patch.js:30-53`）；④ 适配器注册表 + 严格失败，Select 22 个、Date 多框架，原生 select 宁可拒绝（`select-adapter/index.js:65-248`、`native-select-strict.js:24-39`）；⑤ 只读扫描 + 本地取值的 LLM 映射（`llm-field-collector.js:756-930`、`llm-fallback-runner.js:165-336`）。

3 个最大限制：① 强依赖分区标题，`structured` 无 `findTitle` 即 `TITLE_NOT_FOUND`，`simple` 又不处理卡片与重复组（`fill-engine.js:1686-1706`）；② 覆盖靠人工调参，28 个域名键、22 个配置对象、22 个 Select 适配器、22843 行 `special-site-workflow.js`、19349 行 `private-special-sites.js`，配置存在不等于真实兼容（静态推断）；③ 宿主耦合，隔离世界、主世界桥、可信点击、`/api/autofill/authorize`、webview 导航守卫都在 Electron 侧，浏览器扩展不能直接复用（代码已确认）；跨域 iframe 能否进入未验证（运行时未验证）。

Electron/私有专属：主世界桥、`execute-autofill-isolated-world-frame`（仅烟草）、preload donor、特殊 workflow 与 `private/` 分类树。可抽象为通用控件能力：Select/Date 检测与选项匹配、地址级联、经历卡片增删保存、字段级能力声明、回读状态分类。

## 10. 可借鉴机制

只做概念映射，不写改造方案。

| 本项目概念 | 校招帮对应物 | 可映射机制 |
| --- | --- | --- |
| `PageSnapshot` | `FrameScope.targetDocument/fieldRoot` + `collectPageInfo`（脱敏 HTML）+ `LlmFieldCollector.sections` | 先锁文档/弹窗范围，再产出“分区-字段-类型-顺序”快照，不含值 |
| `PageModel` | `SiteLoader` 的 `config`（selectors/experience/fieldSelectors/_aiSections）+ `DataMatcher.fieldMappings` | 配置只描述结构与能力，字段语义仍走统一字典 |
| `FillPlan` | `executeStructuredFill` 标题→类别计划、`ExperienceHandler` 卡片计划、`regionPlan.items` | 计划只绑定控件、字段键与取值入口，值在执行时临时读 |
| `Executor` | `FormHandler.fillFormElement` + Select/Date/Experience 适配器 + 事件链 | 单一写入入口、类型分发、适配器回退、逐字符仅作能力 |
| `Readback` | `FillTrace.completeField` 的 `before/after/status` + Runner 回读 + `NativeSelectStrict.verified` | 五类状态而非布尔；回读失败不计成功、不重复追加 |

## 11. 对既有分析的核对

已覆盖且复核成立：① 匹配“站点精确→全局全等→包含+前缀+1000”与独立长别名解决“最高学历”抢位；② 三模式分发只看 `config.name`/`config.type`；③ 七个 `derive*` 只补空键、返回副本；④ `handleText` 的 focus→execCommand→setter→beforeinput/input→change→blur 顺序；⑤ LLM 兜底“扫描不带值、路径白名单、本地取值、写后回读”。

需修正或补充：① 加载顺序写错，实际 9 级且特殊站点壳默认不参与（`site-loader.js:902-1113`）；② `FieldDictionaryExactOnlyAliases` 已找到赋值点，当前仅 `{"英语":true}`（`field-dictionary.js:660`）；③ `platform-fingerprint` 有调用点 `routeByPlatformFingerprint`，不是“未发现调用”；④ 缺 `FillSession` 用户所有权保护（`beforeWrite/protect/ownership`），这是“失败保持原状”的核心；⑤ 缺 `FrameScope` 范围选择、`FillTrace` 五类回读状态与 `region` 框选链路；⑥ 事件链需补 `inputMode:"keyboardEvents"`/`"nativeSetter"` 两档与后台窗口合成 focus/blur 的原因。

## 12. 未确认问题与下一步取证

1. 服务端提示词、模型、温度、`map-fields` 校验逻辑不可见（服务端不可见）。
2. 真实页面字段级成功率未验证；配置与适配器数量只证明“有配置/有注册”（运行时未验证）。
3. 隔离世界能否稳定读 React `_valueTracker`、主世界桥在严格 CSP 下的可用性未验证（运行时未验证）。
4. 平台指纹仅大易一条，其他平台是否有服务端通配配置未知（服务端不可见）。
5. `private/` 与 `special-site-workflow.js` 只确认边界，未逐站核对（边界代码已确认；逐站兼容运行时未验证）。
6. `app.asar` SHA256 已由主 Agent 从 DMG 与已安装应用复算一致；本 Agent 未在解包目录重复计算。

下一步：用脱敏 Fixture 覆盖“有标题/无标题/卡片重复组”三类页面，记录 `TITLE_NOT_FOUND/CONFIG_INCOMPATIBLE` 分流；在真实 Chrome 验证 `handleText` 对 React 16/17、Vue 2/3、Element/Ant 的 model 同步；导出 `FillTrace` 建立字段级基线；对 region 框选做一次端到端记录。

## 证据索引

| 结论 | 文件 | 函数 | 行号 | 等级 |
| --- | --- | --- | --- | --- |
| Manifest 版本/顺序 | `autofill-plugin/manifest.json` | - | 1-80 | 代码已确认 |
| 隔离世界注入 | `main.js` | `execute-autofill-isolated-world` | 5413-5495 | 代码已确认 |
| 主世界桥 | `content/electron-env.js` | `chrome.runtime.sendMessage` | 20-114 | 代码已确认 |
| 触发与回传 | `renderer.js` | `executeFill` | 1（单行压缩） | 代码已确认 |
| 引擎创建 | `content/electron-adapter.js` | `createEngine`/`run` | 296-373 | 代码已确认 |
| 配置分层 | `content/site-loader.js` | `loadConfigLayers` | 902-1113 | 代码已确认 |
| 兼容性 | `content/site-loader.js` | `evaluateConfigCompatibility` | 593-622 | 代码已确认 |
| 适配坏了/没适配 | `content/fill-engine.js` | `classifyTitleMiss` | 327-348 | 代码已确认 |
| 平台指纹 | `content/platform-fingerprint.js` | `detect` | 40-84 | 代码已确认 |
| 字典 | `content/field-dictionary.js` | `AF.FieldDictionary` | 16-26 | 代码已确认 |
| 标签证据 | `content/field-label.js` | `adjacentCaption` | 87-180 | 代码已确认 |
| 标签/标题回退 | `content/element-matcher.js` | `findLabelsByCard`/`findTitle` | 996-1019/1307-1326 | 代码已确认 |
| 匹配打分 | `content/utils.js` | `findFieldKeyByMapping` | 1755-1792 | 代码已确认 |
| 危险回落 | `content/data-matcher.js` | `isUnsafeFieldMatch` | 118-209 | 代码已确认 |
| 候选顺序 | `content/data-matcher.js` | `findFieldCandidatesByCategory` | 573-613 | 代码已确认 |
| 教育摘要 | `content/utils.js` | `deriveEducationSummary` | 1925-1961 | 代码已确认 |
| 姓名拆分 | `content/utils.js` | `deriveNameParts` | 1973-2006 | 代码已确认 |
| 正式工作 | `content/utils.js` | `deriveFormalWorkFlag` | 2023-2045 | 代码已确认 |
| 奖项默认值 | `content/utils.js` | `deriveAwardCardFields` | 2099-2139 | 代码已确认 |
| 空值补齐 | `content/utils.js` | `blankFillDefault` | 2274-2287 | 代码已确认 |
| 三模式 | `content/fill-engine.js` | `execute` | 571-602 | 代码已确认 |
| structured | `content/fill-engine.js` | `executeStructuredFill` | 1662-1830 | 代码已确认 |
| 二次扫描 | `content/fill-engine.js` | `fillRevealedFields` | 1835-1876 | 代码已确认 |
| 51job | `content/fill-engine.js` | `executeXyz51JobFill` | 1879-1936 | 代码已确认 |
| 文本链 | `content/form-handler.js` | `handleText` | 3684-3800 | 代码已确认 |
| 写入分发 | `content/form-handler.js` | `fillFormElement` | 5228-5447 | 代码已确认 |
| 回读 | `content/form-handler.js` | `completeField` | 485-515 | 代码已确认 |
| React tracker | `content/form-handler.js` | `setSearchInputValue` | 4209-4238 | 代码已确认 |
| 卡片/保存 | `content/experience-handler.js` | `fillExperienceByNewScheme`/`saveCurrentCard` | 573-720/1582-1624 | 代码已确认 |
| 保存声明 | `content/experience-handler.js` | `requiresSaveBeforeNext` | 384-419 | 代码已确认 |
| Select | `content/select-adapter/index.js` | `detectType`/`create` | 65-248/276-330 | 代码已确认 |
| Date | `content/date-picker/index.js` | `detectType` | 84-140 | 代码已确认 |
| 字段能力 | `content/capability-patch.js` | `resolve`/`transformValue` | 30-53/74-130 | 代码已确认 |
| 严格 select | `content/native-select-strict.js` | `prepare`/`commit` | 24-68 | 代码已确认 |
| LLM 扫描 | `content/llm-field-collector.js` | `collect`/`exclusionReason` | 756-930/564-606 | 代码已确认 |
| 路径目录 | `content/llm-resume-paths.js` | `buildValuePaths` | 159-216 | 代码已确认 |
| LLM 写入 | `content/llm-fallback-runner.js` | `apply` | 165-432 | 代码已确认 |
| 失败契约 | `content/llm-fallback-contract.js` | `isSafePostFailureFallback` | 49-67 | 代码已确认 |
| 用户所有权 | `content/fill-session.js` | `beforeWrite`/`protect`/`start` | 954-960/491-560/809-890 | 代码已确认 |
| 范围 | `content/frame-scope.js` | `ensureDecision`/`validate` | 1-24 | 代码已确认 |
