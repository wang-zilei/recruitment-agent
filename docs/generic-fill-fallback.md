# 通用招聘表单的 AI 路由与填写

更新于 2026-12-08。旧 `extension/src/generic-fill/` 第二套本地填写引擎已删除；未知招聘页统一进入 `PageSnapshot -> PageModel -> FillPlan -> FormExecutor -> Readback` 主链路。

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
8. 自定义弹层打开后采集真实选项；本地精确匹配失败时，服务端模型只返回已提供的 option ID。
9. 每一步写入后重新定位控件并回读；页面结构变化、弹层无法关闭或恢复无法确认时停止。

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

1. `npm run test:generic` 覆盖 6 个同构分模块表单、3 个区块、2 条重复记录和 9 个原生字段写入回读。
2. `npm run test:generic:custom` 覆盖 Ant 风格自定义下拉、模型候选 ID 决定、标签回读、弹层关闭和已有手机号保护，2 个字段写入回读，已有值未覆盖。
3. `npm run test:generic:repeatable` 覆盖教育记录增栏和两条不同记录写入：首条 4/4、增栏成功、第二条 4/4，0 failed。
4. 脱敏 Fixture 只证明采集、计划、执行和回读链路，不证明真实站点兼容。
5. 真实招聘页仍需按平台或站点完成字段级授权验收。
