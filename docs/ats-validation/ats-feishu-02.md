# 飞书招聘租户验收记录：惠州市德赛西威汽车电子股份有限公司

**结论：真实页字段级验收通过，状态为“已合入 main（统一版本 0.2.47）”。**

| 项目 | 结果 |
| --- | --- |
| 分支 | `codex/ats-feishu-02` |
| 代码提交 | `e473d82`（本验收文档随后单独提交） |
| 扩展版本 | `0.2.46` |
| 真实入口 | https://yesv-desaysv.jobs.feishu.cn/campus |
| 实际申请表 | https://yesv-desaysv.jobs.feishu.cn/campus/resume/7719360143289518374/apply |
| 验收报告 | `.local/auto-verify-reports/ats-feishu-02.json` |
| 只读 DOM 审计 | `.local/ats-feishu-02/inspection/post-fill-dom-audit.json` |
| 在线会话 | `c18b5dc8-7c9e-46b2-99a4-9d56c88181c4`，服务端状态 `closed` |
| 填写结果 | `97 filled / 0 failed / 11 manual / 0 skipped` |
| 必填未填 | 2 项：`附件简历`、`要求待遇（年）` |
| 页面报错 | 0 项 |

本结论只覆盖该租户本次校招岗位的 ATSX 申请表，不代表飞书招聘全平台或该租户其他岗位。附件上传、条款、保存、投递和最终提交均未操作。

## 1. 源码与全状态取证

改码前从真实入口和申请表源码/DOM 取证，未依据截图猜测选择器或值域。

### 1.1 源码契约

入口页内嵌 `#js-websiteInfo`：

| 证据 | 结论 |
| --- | --- |
| 租户 | 惠州市德赛西威汽车电子股份有限公司 |
| 官网 ID / 路径 | `7272686383500003642` / `campus` |
| 前端发布号 | `48dfe6d112bd07c57d99405e9daaea5cd76748c2` |
| 表单 Schema | `resume_form_schema` v5；可见组包含简历、基本信息、教育、工作、实习、项目、作品、获奖、语言、自我评价 |
| 必填契约 | 简历附件组必填；基本信息 10 项中 10 项必填；教育 4 项必填；实习公司/职位/起止必填；项目名称必填；获奖名称必填；语言和精通程度必填 |
| 日期精度 | 出生日期 `date_precision=2`（年月）；经历起止 `date_precision=2`（年月）；获奖时间 `date_precision=1`（仅年份） |
| 提交边界 | 页面没有编辑态保存按钮；仅页尾“提交简历”会调用校验与投递接口。编辑期间不会自动保存 |

申请表页面源码确认：文本/下拉/年月选择器由表单 Schema 动态渲染，动态增栏通过 ATSX 表单内联状态完成；文件上传、提交按钮和第三方校验由页面自身处理，不在插件自动操作范围内。

### 1.2 全状态 DOM 结论

| 状态 | 实际 DOM 证据 | 对适配的影响 |
| --- | --- | --- |
| 初始态 | 11 个 ATSX 区块；推荐方式已选、意向城市和手机号码为只读展示值；其余基本信息为空 | 只读展示值必须判为已有值并保留 |
| 空记录组 | 教育/工作已有空白记录；其他 5 个可重复组只有“添加”按钮 | 需要按真实计数增栏并重新采集 |
| 新增记录 | `.resumeEditForm-item` 下渲染字段；教育 `education[0].*`、工作 `career[0].*`、实习 `internship[0].*`、项目 `project[0].*`、作品 `works[0].*`、获奖 `award[0].*`、语言 `language[0].*` | 字段定位优先使用业务 `data-cy`，不依赖哈希类名 |
| 普通下拉 | 真实`精通程度`弹层打开时存在可见搜索框；输入未命中的原词“熟练”会得到“未找到” | 先读取已显示候选并做受限别名归一化，未命中才输入搜索 |
| 所在地点 | 打开后为空下拉；输入城市后显示 `.atsx-select-tree-wrapper` / `[role=tree]`：中国大陆 → 上海 → 上海 → 区县 | 必须是树选择器；选最深非叶城市节点，不能按普通 option 处理 |
| 出生日期 | `.atsx-date-picker-panel-body-month` 12 个月格；点击标题进入十年年份网格 | 新增年月面板路径，使用已确认日期的年月精度 |
| 获奖时间 | 新版 `.atsx-date-picker-panel-body-year` + `data-cy="YYYY"` 年格，而不是旧 `.atsx-calendar-year-panel` | 兼容新旧年份面板 DOM |
| 日期范围 | `.atsx-date-picker-period-month-panel`，年份/月份列表带 PerfectScrollbar 类 | 复用已有范围面板与回滚路径 |
| 附件简历 | 真实页不是 `.atsx-form-item`，而是 `.uploadResume-section` 自定义上传区域；必填位来自内嵌 Schema | 合成只读上传字段进入人工清单，不能上传 |
| 校验失败 | `.atsx-form-item-with-help.form-item-has-error`、`.has-error`、`.atsx-form-explain` | 只读 DOM 审计按这些节点核对必填与报错 |

## 2. 改动范围与边界

所有租户差异均收敛在飞书平台代码和飞书测试/Fixture 中；没有公司站点适配器、hostname/path 特例，没有修改共享契约、服务端、字段目录，也没有失败降级到通用层。

| 文件 | 改动 |
| --- | --- |
| `extension/src/platforms/feishu/capture.ts` | 捕获无 `.atsx-form-item` 的真实上传区域；读取内嵌 Schema 的附件必填位；补齐敏感标签标记 |
| `extension/src/platforms/feishu/planner.ts` | 处理“籍贯/目前所在地（填写格式…）”提示后缀、所在地点城市值、获奖描述与作品描述边界、薪资类申请问题保持人工 |
| `extension/src/platforms/feishu/options.ts` | 受限语言熟练度别名、城市名称归一化、重新回读比较 |
| `extension/src/platforms/feishu/controls.ts` | 真实城市 TreeSelect、普通下拉先候选后搜索、年月面板、兼容新旧年份面板、只读与文件占用回读 |
| `extension/src/runtime.ts` | 飞书任务纳入在线会话；每次增栏/结构变化同步快照与新增动作，结束时以 `finishLocalRun` 发送结果并收口 `closed` |
| `extension/src/platforms/feishu/index.ts`、`client.ts`、`manifest.json`、`package.json`、`package-lock.json` | 导出新能力；版本统一递增到 `0.2.46` |
| `extension/test/feishu.test.ts` | 新增分类、标签提示映射、奖项描述、语言别名、城市树归一化回归 |
| `fixtures/feishu/application.html`、`scripts/feishu-flow-smoke.mjs` | Fixture 复现真实下拉搜索、城市树、年月/年份面板、上传区、必填/错误态；补齐在线会话闭环回归 |
| `scripts/auto-verify.mjs`、`scripts/feishu-dom-audit.mjs` | 复用已进入的申请表标签页、连接 Web 工作区、只读飞书必填/报错审计、报告记录服务端会话状态 |

明确未改：`Guidance/status.md`、`PROJECT_STATUS.md`、`docs/verification-results.md`，以及 `packages/contracts`、`server/` 和共享资料包。

## 3. 脱敏 Fixture 与回归

Fixture 复现真实 ATSX 页面形态，包括：推荐方式已有值、只读意向城市/手机号码、自定义附件上传区、所在地点树、出生日期年月面板、获奖年份面板、带搜索框的普通下拉、语言五档、可增栏记录和校验错误节点。

| 回归项 | 结果 |
| --- | --- |
| `npx tsx --test extension/test/feishu.test.ts` | 7/7 通过 |
| `npm test` | 404/404 通过 |
| `npm run typecheck` | 通过 |
| `npm run build` | 服务端、Web、扩展三端构建通过；`extension/dist/manifest.json` 为 `0.2.46` |
| `node scripts/validate-json.mjs` | 44 个 JSON 文件通过 |
| Fixture 浏览器全链路 | 42 filled / 0 failed / 8 manual；7 次增栏；城市路径 `中国大陆/上海/上海`；年月 `2000-06`；年份 `2000`；语言 `英语 / 商务会话`；上传/保存/提交点击均为 0 |
| Fixture 在线会话 | 服务端会话 `closed`；8 轮 `page_analyzed` 同步；结果数 50；扩展与运行时版本均为 `0.2.46` |
| Fixture 必填/错误审计 | 上传区、只读值、必填未填与 `.atsx-form-explain` 错误态均被只读审计识别 |
| 失败与增栏回归 | 日期回滚、内部/外部遮挡、未来年份导致单字段失败但仍继续增栏，全部通过 |

检查说明：`npm run check` 的 `guidance:check` 会要求同步更新 `Guidance/status.md`，与本次任务“不得修改 Guidance/status.md”冲突，因此未执行该子项；其余检查已逐项执行并通过。

## 4. 真实页字段级验收

### 4.1 执行方式

首次在持久化资料目录 `.local/auto-verify-profiles/ats-feishu-02` 用 `--login` 由用户手动完成登录/验证码，并从岗位列表进入具体岗位申请表。构建设置为 `0.2.46` 后关闭旧常驻浏览器并重新启动，复用同一资料目录；确认扩展后台、内容脚本和运行时版本均为 `0.2.46` 后执行：

```bash
node scripts/auto-verify.mjs https://yesv-desaysv.jobs.feishu.cn/campus \
  --profile .local/auto-verify-profiles/ats-feishu-02 \
  --port 9415 \
  --report .local/auto-verify-reports/ats-feishu-02.json \
  --seed fixtures/full-profile.acceptance.backup.json
```

验收复用用户已打开的申请表标签页，没有按公司域名创建专用路由，也没有打开新的岗位列表页替代申请表。

| 指标 | 结果 |
| --- | --- |
| 插件版本 | `0.2.46` |
| 识别 | `platform_feishu`（`feishu-atsx-v1`） |
| 运行时状态 | `closed` |
| 服务端会话 | `closed`；`extensionVersion=0.2.46`、`runtimeVersion=0.2.46`；20 轮 `page_analyzed` 同步 |
| 汇总 | `97 filled / 0 failed / 11 manual / 0 skipped`；共 108 条结果 |
| DOM 字段 | 89 行；46 个必填；必填未填 2；页面报错 0 |
| 结果构成 | 19 个 `add_record` 成功；78 个字段回读成功；11 个人工边界 |
| 覆盖统计 | `verified=78`、`needsUser=8`、`missingProfile=3`、`requiredUnresolved=5` |

### 4.2 结构增栏结果

19 次增栏全部由真实“添加”按钮触发，等待记录数精确 +1 后重新采集、规划和同步会话，全部返回 `filled / record_count_increased`：

| 区块 | 新增次数 | 最终记录数 |
| --- | ---: | ---: |
| 教育经历 | 2 | 3 |
| 工作经历 | 2 | 3 |
| 实习经历 | 3 | 3 |
| 项目经历 | 3 | 3 |
| 作品 | 3 | 3 |
| 获奖 | 3 | 3 |
| 语言能力 | 3 | 3 |

### 4.3 必填未填与人工边界

最终页面仍有 2 个必填项未填，均为明确保留给用户的操作，不是失败：

| 字段 | 状态 / 原因 | 说明 |
| --- | --- | --- |
| 附件简历 | `manual / user_only_control` | 文件上传始终禁止自动操作；真实页 4 个文件输入均未选择文件 |
| 要求待遇（年） | `manual / user_application_answer_required` | Web 简历没有已确认的薪资期望，不能用模型或猜测补齐 |
| 作品附件（3 条） | `manual / user_only_control` | 与真实页文件输入边界一致 |
| 作品描述（3 条） | `manual / missing_confirmed_fact` | Web 作品资料没有描述字段，不补造 |
| 推荐方式 / 意向城市 / 手机号码 | `manual / existing_value_preserved` | 页面已有值，全部保留且未被覆盖 |

最终只读 DOM 审计：可见下拉/日期弹层 0 个，页面错误节点 0 个，上传文件数 0，已上传标记 0，页尾“提交简历”按钮仍停留在申请表页面（未点击）。

### 4.4 逐字段结果

以下为真实页 89 个字段结果（不含 19 次结构性增栏）。`filled` 均为重新定位 DOM 后回读匹配成功。


#### 申请信息

| 记录 | 字段 | 结果 | 原因 | 选项匹配 |
| --- | --- | --- | --- | --- |
| 1 | 推荐方式 | `manual` | `existing_value_preserved` | — |
| 1 | 意向城市 | `manual` | `existing_value_preserved` | — |

#### 附件简历

| 记录 | 字段 | 结果 | 原因 | 选项匹配 |
| --- | --- | --- | --- | --- |
| 1 | 附件简历 | `manual` | `user_only_control` | — |

#### 基本信息

| 记录 | 字段 | 结果 | 原因 | 选项匹配 |
| --- | --- | --- | --- | --- |
| 1 | 姓名 | `filled` | `value_readback_matched` | — |
| 1 | 邮箱 | `filled` | `value_readback_matched` | — |
| 1 | 性别 | `filled` | `select_readback_matched` | `exact` |
| 1 | 出生日期 | `filled` | `month_readback_matched` | — |
| 1 | 民族 | `filled` | `select_readback_matched` | `exact` |
| 1 | 所在地点 | `filled` | `select_readback_matched` | `normalized` |
| 1 | 籍贯（填写格式：xx省xx市） | `filled` | `value_readback_matched` | — |
| 1 | 目前所在地（填写格式：XX省XX市） | `filled` | `value_readback_matched` | — |
| 1 | 手机号码 | `manual` | `existing_value_preserved` | — |
| 1 | 要求待遇（年） | `manual` | `user_application_answer_required` | — |

#### 教育经历

| 记录 | 字段 | 结果 | 原因 | 选项匹配 |
| --- | --- | --- | --- | --- |
| 1 | 学校名称 | `filled` | `select_readback_matched` | `exact` |
| 1 | 学历 | `filled` | `select_readback_matched` | `exact` |
| 1 | 专业 | `filled` | `value_readback_matched` | — |
| 1 | 起止时间 | `filled` | `date_range_readback_matched` | — |
| 2 | 学校名称 | `filled` | `select_readback_matched` | `exact` |
| 2 | 学历 | `filled` | `select_readback_matched` | `exact` |
| 2 | 专业 | `filled` | `value_readback_matched` | — |
| 2 | 起止时间 | `filled` | `date_range_readback_matched` | — |
| 3 | 学校名称 | `filled` | `select_readback_matched` | `exact` |
| 3 | 学历 | `filled` | `select_readback_matched` | `exact` |
| 3 | 专业 | `filled` | `value_readback_matched` | — |
| 3 | 起止时间 | `filled` | `date_range_readback_matched` | — |

#### 工作经历

| 记录 | 字段 | 结果 | 原因 | 选项匹配 |
| --- | --- | --- | --- | --- |
| 1 | 公司名称 | `filled` | `value_readback_matched` | — |
| 1 | 职位名称 | `filled` | `value_readback_matched` | — |
| 1 | 描述 | `filled` | `value_readback_matched` | — |
| 1 | 起止时间 | `filled` | `date_range_readback_matched` | — |
| 2 | 公司名称 | `filled` | `value_readback_matched` | — |
| 2 | 职位名称 | `filled` | `value_readback_matched` | — |
| 2 | 描述 | `filled` | `value_readback_matched` | — |
| 2 | 起止时间 | `filled` | `date_range_readback_matched` | — |
| 3 | 公司名称 | `filled` | `value_readback_matched` | — |
| 3 | 职位名称 | `filled` | `value_readback_matched` | — |
| 3 | 描述 | `filled` | `value_readback_matched` | — |
| 3 | 起止时间 | `filled` | `date_range_readback_matched` | — |

#### 实习经历

| 记录 | 字段 | 结果 | 原因 | 选项匹配 |
| --- | --- | --- | --- | --- |
| 1 | 公司名称 | `filled` | `value_readback_matched` | — |
| 1 | 职位名称 | `filled` | `value_readback_matched` | — |
| 1 | 描述 | `filled` | `value_readback_matched` | — |
| 1 | 起止时间 | `filled` | `date_range_readback_matched` | — |
| 2 | 公司名称 | `filled` | `value_readback_matched` | — |
| 2 | 职位名称 | `filled` | `value_readback_matched` | — |
| 2 | 描述 | `filled` | `value_readback_matched` | — |
| 2 | 起止时间 | `filled` | `date_range_readback_matched` | — |
| 3 | 公司名称 | `filled` | `value_readback_matched` | — |
| 3 | 职位名称 | `filled` | `value_readback_matched` | — |
| 3 | 描述 | `filled` | `value_readback_matched` | — |
| 3 | 起止时间 | `filled` | `date_range_readback_matched` | — |

#### 项目经历

| 记录 | 字段 | 结果 | 原因 | 选项匹配 |
| --- | --- | --- | --- | --- |
| 1 | 项目名称 | `filled` | `value_readback_matched` | — |
| 1 | 项目角色 | `filled` | `value_readback_matched` | — |
| 1 | 项目链接 | `filled` | `value_readback_matched` | — |
| 1 | 描述 | `filled` | `value_readback_matched` | — |
| 1 | 起止时间 | `filled` | `date_range_readback_matched` | — |
| 2 | 项目名称 | `filled` | `value_readback_matched` | — |
| 2 | 项目角色 | `filled` | `value_readback_matched` | — |
| 2 | 项目链接 | `filled` | `value_readback_matched` | — |
| 2 | 描述 | `filled` | `value_readback_matched` | — |
| 2 | 起止时间 | `filled` | `date_range_readback_matched` | — |
| 3 | 项目名称 | `filled` | `value_readback_matched` | — |
| 3 | 项目角色 | `filled` | `value_readback_matched` | — |
| 3 | 项目链接 | `filled` | `value_readback_matched` | — |
| 3 | 描述 | `filled` | `value_readback_matched` | — |
| 3 | 起止时间 | `filled` | `date_range_readback_matched` | — |

#### 作品

| 记录 | 字段 | 结果 | 原因 | 选项匹配 |
| --- | --- | --- | --- | --- |
| 1 | 作品链接 | `filled` | `value_readback_matched` | — |
| 2 | 作品链接 | `filled` | `value_readback_matched` | — |
| 3 | 作品链接 | `filled` | `value_readback_matched` | — |
| 1 | 作品附件 | `manual` | `user_only_control` | — |
| 2 | 作品附件 | `manual` | `user_only_control` | — |
| 3 | 作品附件 | `manual` | `user_only_control` | — |
| 1 | 描述 | `manual` | `missing_confirmed_fact` | — |
| 2 | 描述 | `manual` | `missing_confirmed_fact` | — |
| 3 | 描述 | `manual` | `missing_confirmed_fact` | — |

#### 获奖

| 记录 | 字段 | 结果 | 原因 | 选项匹配 |
| --- | --- | --- | --- | --- |
| 1 | 获奖名称 | `filled` | `value_readback_matched` | — |
| 1 | 获奖时间 | `filled` | `year_readback_matched` | — |
| 1 | 描述 | `filled` | `value_readback_matched` | — |
| 2 | 获奖名称 | `filled` | `value_readback_matched` | — |
| 2 | 获奖时间 | `filled` | `year_readback_matched` | — |
| 2 | 描述 | `filled` | `value_readback_matched` | — |
| 3 | 获奖名称 | `filled` | `value_readback_matched` | — |
| 3 | 获奖时间 | `filled` | `year_readback_matched` | — |
| 3 | 描述 | `filled` | `value_readback_matched` | — |

#### 语言能力

| 记录 | 字段 | 结果 | 原因 | 选项匹配 |
| --- | --- | --- | --- | --- |
| 1 | 语言 | `filled` | `select_readback_matched` | `exact` |
| 1 | 精通程度 | `filled` | `select_readback_matched` | `normalized` |
| 2 | 语言 | `filled` | `select_readback_matched` | `exact` |
| 2 | 精通程度 | `filled` | `select_readback_matched` | `normalized` |
| 3 | 语言 | `filled` | `select_readback_matched` | `exact` |
| 3 | 精通程度 | `filled` | `select_readback_matched` | `normalized` |

#### 自我评价

| 记录 | 字段 | 结果 | 原因 | 选项匹配 |
| --- | --- | --- | --- | --- |
| 1 | 自我评价 | `filled` | `value_readback_matched` | — |

## 5. 安全与操作边界

1. 未上传任何文件，未勾选条款，未点击保存、投递或“提交简历”；最终页面没有进入投递成功页。
2. 仅点击字段控件、下拉候选、日期面板、树节点和 19 次结构增栏按钮；未点击任何记录级或页级保存按钮。
3. 页面已有值（推荐方式、意向城市、手机号码）保持原状；手机号与城市只读展示只做占用识别，不写入。
4. 真实页运行未记录个人答案值到报告；报告只保存字段标签、状态、原因、数量及匹配层级。
5. 服务端会话在初始登记、每次增栏后同步，最终由 `filled` 事件收口为 `closed`；最终报告中的 `session.status` 为 `closed`，不是 `offline_cached_plan`。

## 6. 未覆盖边界

1. 只验证了该租户本次校招岗位 `7719360143289518374` 的 ATSX 申请表；未外推到该租户其他岗位、其他飞书租户、社招/实习入口或平台全量覆盖。
2. 文件上传、同意条款、最终提交、提交后的成功页和浏览器返回态未验证，按安全边界禁止自动操作。
3. 要求待遇（年）没有 Web 已确认事实，保持人工；不同岗位出现薪资区间、数字格式或联动字段时需要另行取证。
4. 本租户没有出现完整 `YYYY-MM-DD` 日面板；当前只验证了观察到的年月面板、年份面板和年月范围面板。
5. 其他租户可能的自定义多选、级联、记录级保存、动态门控和租户选项字典仍需逐个取证，不能复用本次结论。
6. 原始分支验收未修改 `Guidance/status.md`、`PROJECT_STATUS.md` 和 `docs/verification-results.md`；合入 main 时已由主分支流程同步 Guidance 与版本状态。

**当前状态：已合入 main（统一版本 0.2.47）。**

## 7. 合入 0.2.47 的统一说明

德赛西威的 ATSX legacy 实现已与小鹏、安克的 UD Formily 实现合并到同一 `extension/src/platforms/feishu/` 适配器；选项别名、城市树、服务端 Session `closed` 回读由所有飞书 DOM 变体共享。原始 0.2.46 真实页验收数字保持不变，合并后的回归与构建结果见本轮交付记录。
