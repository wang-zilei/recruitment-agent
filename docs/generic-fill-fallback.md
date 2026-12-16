# 通用招聘表单的 AI 路由与填写

更新于 2026-12-17。通用招聘页使用 `PageSnapshot -> PageModel -> FillPlan -> FormExecutor -> Readback`。插件从 0.2.34 起在内容脚本内按页面实际变化重新规划，0.2.42 加入弹层确认、字段级规则复用和渲染等待，0.2.44 统一跨平台排名档位、可自定义回读、日期面板和失败边界。

## 路由顺序

| 优先级 | 路由 | 命中条件 | 失败边界 |
| --- | --- | --- | --- |
| 1 | 标准 ATS | Moka、北森、Feishu ATSX、大易结构指纹命中 | 多平台冲突时停止，不进入通用层 |
| 2 | 自研站点适配器 | 精确 URL 和页面结构探针同时命中 | 专用结构失效时停止，不降级到通用层 |
| 3 | 通用 AI 路由 | 非登录招聘页，至少 3 个可见字段，或有明确招聘编辑语义且存在可安全新增的空模块 | 只执行填写计划内的操作，新增与业务字段分开统计 |

通用路由使用 `ark-server-v1`。服务端只接收清洗后的 PageSnapshot，不接收 selector、HTML 或任意执行脚本。

## 填写链路

1. `routeForm()` 选择单表单、同容器分模块表单或字段最完整的表单面。
2. `PageCapture + genericCaptureAdapter` 采集区块、重复记录、标签、ARIA、控件类型和原生选项。
3. `FieldSnapshot.occupied` 只记录字段是否有值，不导出页面原值；计划对已占用字段返回 `existing_value_preserved`。
4. 本地 `planOffline()` 先执行精确字段映射、日期投影和个人事实读取。
5. 服务端 `analyze-page` 对剩余未知字段做受限目录映射；模型只能返回字段 ID 和标准资料路径。
6. 服务端 `build-plan` 从已确认 Web 简历取值；精确选项未命中时，模型只能从页面已采集的 option ID 中选择。
7. `FormExecutor` 执行文本、单选、复选、原生下拉、搜索下拉、级联、日期范围、重复记录增栏和逐字段回读。
8. 可搜索下拉先匹配当前菜单，未找到时保持焦点并输入一次关键词，等待本控件的异步候选。点选唯一候选后，等待自动收起，或在同一个选择器中点击唯一的非提交型确认按钮。收起、稳定回读和最终回读均通过才计入成功。只有明确标注允许自定义，或空候选时页面能稳定保留确认值的输入框才可使用自由输入；纯候选控件清空或改值即转人工。
9. 待执行字段的结构、选项、占用状态发生变化时，停止旧批次，重新采集并生成计划。联动最多触发 6 次重规划，门控和增栏另按简历条数及实际记录数量控制。结束前再检查本轮写入的业务字段，已清空、丢失或变为无效的字段撤销成功标记。

## 空模块、动态分析与值域（0.2.43）

先扫描表单和相邻模块，按标题、分组标记或「添加教育经历」等完整文案确认记录归属。按钮要唯一、可见、可用，且不能有提交或跳转语义。简历无记录或为空白记录时不点。遇到已保存卡片、冲突的经历声明和多个入口时不盲目增栏。

一次新增只点击一次。通用采集器等待对应记录出现可编辑字段或门控，最长约 4.1 秒。若打开编辑弹窗，仅关联本次新开的单个同组弹窗，校验标题和按钮声明的归属。未保存的编辑框保留给用户操作，不点击记录保存或最终投递。

在线模式会比较同组字段模板，将控件类型、选项、同一记录相邻标签和日期精度纳入分析。重采集遇到新模板时可额外请求最多四轮分析，已验证的模型路径优先复用。模型未配置、超时或结果不合规时仍可按确定性规则执行。模型不能提供点击脚本，也不能生成个人事实。

- 「学历类型」按当前记录的选项判定学历层次或学习形式。选项同时含两类含义时不猜，不从全日制推断统招。
- 只需要年份时，先验证简历中的完整日期，再投影为四位年份。年份面板按可见年代翻页并回读。要求精确到日的字段不会用缺日日期补造。
- 地址按省市区逐级等待。支持分列、同一列表原地更新、直辖市合并层级，以及行标题与各级提示明确的分离控件。不把求职意向城市当成居住地。

### 本地对照

在 `fixtures/generic-fill/empty-sections.html` 中把尚未点开的字段也计入分母。相同合成资料下，0.2.42 只发现 4 个字段，实际值正确 2 项。毕业年份写入年月但被误判成功，地址未映射。0.2.43 新增两段教育和一段项目后，14 项都与预期一致，第二轮没有重复新增。使用本地测试 API 的两轮会话均关闭。以上结果仅适用于此样例。

`node scripts/verify-generic-cascaders.mjs` 还会核对 Element UI 年份面板从 2030 年代翻到 2019 年后，显示值和绑定值都为 2019。组件和合成数据只在测试环境加载。

## 诊断漏填

在插件侧栏选择「日志」，展开本次「选项与漏填诊断」，或在导出的 JSON 中筛选 `platform=generic`、`phase=readback`。查看 `details` 中的 `section`、`field`、`recordIndex`、`controlType`、`sourcePath`、`profileFact` 和 `reason`。后续分享时仅截取相关项，去掉姓名、公司标识和页面信息。完整导出含主机、标题、会话标识和历史记录。

| 诊断信息 | 含义 |
| --- | --- |
| `profileFact=confirmed` 和 `option_not_found` | 已找到简历值，候选中缺少可用映射 |
| `profileFact=missing` 或 `unknown_field` | 当前确认简历缺值，或页面标签没有匹配到资料路径 |
| `search`、`search_in_popup`、`optionCount` | 在触发器或弹窗内检索，以及最近一次观察到的候选数 |
| `option_clicked` 后的 `auto_closed` | 已点击候选，菜单自动收起 |
| `waiting_for_confirm`、`confirm_clicked`、`confirmed_closed` | 等待按钮可用、单次确认、观察弹层关闭 |
| `confirm_unsafe`、`confirm_ambiguous`、`confirm_disabled` | 不确定是否为选项确认、存在多个按钮或按钮一直不可用 |
| `stable_readback`、`elapsed_ms` | 控件稳定回读和单次动作耗时，最终状态以字段结果为准 |
| `section_discovery`、`no_unique_safe_add` | 分组内可见记录数、简历记录数与可用的新增入口 |
| `add_clicked`、`editor_detected`、`editor_timeout` | 已点击新增、已发现可编辑字段，或等待超时 |
| `new_field_analysis` | 插件发现了新字段或值域，模型实际调用结果以服务端分析日志为准 |
| `region_column_1`、`education_level_options`、`study_mode_options` | 地址当前级别、学历层次选项、学习形式选项 |

通用层按当前记录复用已复核的跨站同义标签。在线计划、离线执行和弹层共用 `packages/profile/src/genericOptions.ts`。学校和专业按本条学历区分同名候选。排名只允许落到不夸大成绩的最小覆盖分档，不能回退到“其他”。不自动导入租户私有规则，不从全日制推断统招。更新插件和共享代码后重启 API。

分析前使用表单相关 DOM 变动和加载状态判断就绪。普通文本和选择动作分别留出 120 和 420 毫秒安静期，动态渲染时适当延长并限制总时长。搜索后最多等候 3.2 秒，候选稳定至少 160 毫秒才点击，确认阶段最多 2.4 秒。超时记录失败，禁止重复点击确认。

## 重规划和失败处理

| 情况 | 插件或服务端行为 | 诊断 |
| --- | --- | --- |
| 新增第二段教育经历 | 先确认记录数只增加 1。沿用同一会话中可验证的字段路径，按新行下标重新取值 | `record_count_increased`、`session_record_mapping` |
| 同一个字段在重绘后仍能唯一定位 | 当前规则优先。字段和页面身份一致才复用模型路径，跳过重复模型调用 | `session_field_mapping`、`model_supplement_skipped` |
| 模型映射跨组、涉及敏感信息或意向，或置信度低于 0.8 | 在页面模型保留线索，不生成填写动作 | `mapping_conflict`、`low_confidence` |
| 记录边界不明确或出现需保存的记录 | 保留人工处理，不点击保存或继续增栏 | `record_owner_ambiguous`、`record_save_required` |
| 保护已有值时，已填学校、单位或项目名与同一行的简历事实冲突 | 保留当前记录，避免把另一段经历的细节混入该行 | `existing_record_preserved` |
| 普通字段未填成功 | 继续独立字段和现有记录。增栏前每条已存在记录都需要有回读成功的字段或与简历一致的原值 | `record_dependency_unresolved` |
| 搜索候选重名或点击未生效 | 尝试恢复输入前状态，区分已恢复和无法确认恢复 | `ambiguous_option`、`option_not_committed` |
| 后续联动清空或替换先前已填内容 | 修正本轮字段统计，不反复改写 | `readback_changed_after_write` |

记录、门控及增栏动作与业务字段分开统计。诊断中的 `mapped_before` 是规则命中数，`mapped_after` 包含模型映射和复用的路径，`reused` 单独记录复用数。是否真正写入由 `fieldSummary` 和字段回读结果判定。

## 通用控件覆盖

1. 原生：`input`、`textarea`、`select`、radio、checkbox、date、month。
2. 组件库：Ant Design、Element、Next、iView、Layui、Angular Material、PrimeNG、NG-ZORRO、Vuetify 常见 select、cascader、date picker 外壳。
3. 自定义弹层先从本地匹配可见候选，合适的未命中字段可由服务端返回候选 ID。候选变动后旧 ID 作废。
4. 重复记录：识别区块标题、记录边界和新增按钮，按确认简历记录数生成 `recordTasks`。
5. 失败分级：单字段失败不默认阻断整页；残留弹层、作用域变化或回滚无法确认时停止后续写入。

## AI 边界

1. AI 只在本地规则未映射时作为补充，不参与 DOM 操作。
2. AI 输出必须符合 Schema：字段 ID、已确认资料路径或候选选项 ID。
3. AI 不得生成个人事实、任意 JS、selector、URL 或浏览器动作。
4. 保留手填值。普通只读控件、附件、验证码、隐私同意、记录及整页保存和提交均不进入通用自动填写。声明了下拉语义的只读触发器仅允许点击选择。
5. 不接入求职方舟的用户输入学习链路。

## 复测学校和地址

`fixtures/generic-fill/picker-commit.html` 一共 12 项。在相同合成资料下，对照 0.2.41 和 0.2.42，实际值一致的字段从 4 项变成 12 项。测试同时核对所有原生选项的值、弹层确认次数以及再次运行时已有值的保护。该场景专门覆盖已知失败，不代表全站准确率。

`scripts/verify-generic-cascaders.mjs` 使用本地 Vue 和 Element UI 组件，分别检查候选点击、界面值和组件数据中的选项 ID。两项旧版本依赖只用于隔离复测，不打包进插件。项目依赖和 Playwright Chromium 就绪后，在仓库根目录运行以下命令。

```sh
mkdir -p .local/element
npm install --prefix .local/element --ignore-scripts --no-save --no-audit --no-fund vue@2.6.14 element-ui@2.15.14
node scripts/verify-generic-cascaders.mjs
```

`cascade_search` 表示过滤后等待建议项，`cascade_column_1` 等表示按列选择。学校或地址只看到文字但无 ID 时，重点核对 `option_clicked`、`auto_closed`、`stable_readback` 和最后的 `status`。插件运行时不访问 Vue 私有实例。组件 ID 仅由测试在自建页面读取。比亚迪页脚保存不属于选项确认。

## 验证边界

1. `npm run test:generic` 覆盖分模块表单中 10 个原生字段写入回读，包含带有“请选择日期”提示的可编辑生日输入框。
2. `npm run test:generic:custom` 覆盖 Ant 风格自定义下拉、政治面貌别名、标签回读、弹层关闭和已有手机号保护。
3. `npm run test:generic:repeatable` 覆盖教育记录增栏和两条不同记录写入：首条 4/4、增栏成功、第二条 4/4，0 failed。
4. 安装依赖和 Playwright Chromium 后，运行 `node --import tsx --test extension/test/generic-loop.test.ts extension/test/element-ui-controls.test.ts server/test/model.test.ts`。在线用例连接本地测试服务端，模型响应采用固定样本，覆盖两条教育记录、10 个业务字段、1 次增栏及结果回传。
5. 新增回归覆盖远程候选、延迟启用的弹层保存、独立检索框、同名专业按本条学历消歧、空选中标记、重复按钮与整条记录保护。脱敏页面用于验证通用链路。真实招聘页仍需按平台或站点完成字段级授权验收。
