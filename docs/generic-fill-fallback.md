# 通用招聘表单的 AI 路由与填写

更新于 2026-12-16。通用招聘页使用 `PageSnapshot -> PageModel -> FillPlan -> FormExecutor -> Readback`。插件从 0.2.34 起在内容脚本内按页面实际变化重新规划。

## 路由顺序

| 优先级 | 路由 | 命中条件 | 失败边界 |
| --- | --- | --- | --- |
| 1 | 标准 ATS | Moka、北森、Feishu ATSX、大易结构指纹命中 | 多平台冲突时停止，不进入通用层 |
| 2 | 自研站点适配器 | 精确 URL 和页面结构探针同时命中 | 专用结构失效时停止，不降级到通用层 |
| 3 | 通用 AI 路由 | 招聘语义、至少 3 个可见字段、非登录页 | 只写入服务端 FillPlan 中的字段；失败字段保持原状 |

通用路由使用 `ark-server-v1`。服务端只接收清洗后的 PageSnapshot，不接收 selector、HTML 或任意执行脚本。

## 填写链路

1. `routeForm()` 选择单表单、同容器分模块表单或字段最完整的表单面。
2. `PageCapture + genericCaptureAdapter` 采集区块、重复记录、标签、ARIA、控件类型和原生选项。
3. `FieldSnapshot.occupied` 只记录字段是否有值，不导出页面原值；计划对已占用字段返回 `existing_value_preserved`。
4. 本地 `planOffline()` 先执行精确字段映射、日期投影和个人事实读取。
5. 服务端 `analyze-page` 对剩余未知字段做受限目录映射；模型只能返回字段 ID 和标准资料路径。
6. 服务端 `build-plan` 从已确认 Web 简历取值；精确选项未命中时，模型只能从页面已采集的 option ID 中选择。
7. `FormExecutor` 执行文本、单选、复选、原生下拉、搜索下拉、级联、日期范围、重复记录增栏和逐字段回读。
8. 可搜索下拉先匹配当前菜单，未找到时保持输入框焦点，输入一次关键词，等待当前控件的异步候选。必须唯一命中、点击后菜单收起且回读正确。仅当界面明确提示可以自定义时，允许失焦后两次回读一致的自由文本。
9. 待执行字段的结构、选项、占用状态发生变化时，停止旧批次，重新采集并生成计划。联动最多触发 6 次重规划，门控和增栏另按简历条数及实际记录数量控制。结束前再检查本轮写入的业务字段，已清空、丢失或变为无效的字段撤销成功标记。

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
3. 自定义弹层：打开控件后采集真实选项，再由服务端返回候选 ID；不接受任意 selector。
4. 重复记录：识别区块标题、记录边界和新增按钮，按确认简历记录数生成 `recordTasks`。
5. 失败分级：单字段失败不默认阻断整页；残留弹层、作用域变化或回滚无法确认时停止后续写入。

## AI 边界

1. AI 只在本地规则未映射时作为补充，不参与 DOM 操作。
2. AI 输出必须符合 Schema：字段 ID、已确认资料路径或候选选项 ID。
3. AI 不得生成个人事实、任意 JS、selector、URL 或浏览器动作。
4. 用户手填值、只读控件、附件、验证码、隐私同意、保存和提交不进入自动填写。
5. 不接入求职方舟的用户输入学习链路。

## 验证边界

1. `npm run test:generic` 覆盖分模块表单中 10 个原生字段写入回读，包含带有“请选择日期”提示的可编辑生日输入框。
2. `npm run test:generic:custom` 覆盖 Ant 风格自定义下拉、模型候选 ID 决定、标签回读、弹层关闭和已有手机号保护，2 个字段写入回读，已有值未覆盖。
3. `npm run test:generic:repeatable` 覆盖教育记录增栏和两条不同记录写入：首条 4/4、增栏成功、第二条 4/4，0 failed。
4. 安装依赖和 Playwright Chromium 后，运行 `node --import tsx --test extension/test/generic-loop.test.ts extension/test/element-ui-controls.test.ts server/test/model.test.ts`。在线用例连接本地测试服务端，模型响应采用固定样本，覆盖两条教育记录、10 个业务字段、1 次增栏及结果回传。
5. 脱敏页面用于验证通用链路。真实招聘页仍需按平台或站点完成字段级授权验收。
