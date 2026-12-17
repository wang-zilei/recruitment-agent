# 飞书招聘租户验收：小鹏集团（ATSX UD Formily）

更新时间：2026-12-17
状态：**已合入 main（统一版本 0.2.47）**
- 分支：`codex/ats-feishu-01`
- 扩展版本：`0.2.46`
- 入口：`https://xiaopeng.jobs.feishu.cn/campus`
- 实际验收页（用户从岗位列表进入）：`https://xiaopeng.jobs.feishu.cn/398875/resume/7707132913682286875/apply`
- 本地报告：`.local/auto-verify-reports/ats-feishu-01.json`

## 结论

小鹏集团当前校招 UD Formily 申请表已完成真实页字段级验收。插件识别为 `platform_feishu`，会话状态 `closed`；82 个表单字段中 `filled 69 / manual 10 / failed 3`，另有 20 次增栏动作全部回读通过，报告汇总 `filled 89 / failed 3 / manual 10 / skipped 0`。DOM 审计 82 行、38 个必填、4 个必填未填、0 个页面错误。4 个必填未填均有明确原因：意向城市按飞书现有设计留给候选人；3 条语言精通程度因页面 5 档词典与确认简历值无对应选项而保持原状。真实页上传、保存、提交、条款操作均为 0；Fixture 安全审计同时确认删除操作为 0。

本轮只证明小鹏集团当前校招岗位和当前页面版本，不代表飞书全租户。原始验收在 0.2.46 完成；0.2.47 已合入 `main`，并将小鹏、德赛西威、安克三家飞书租户收口为同一平台适配器。

## 现有 0.2.45 基线

| 场景 | 结果 | 判断 |
| --- | --- | --- |
| 未连接 Web 工作区 | 识别 `generic_ai_route`，`no_confirmed_resume`，未形成有效填写 | 新 profile 需先建立插件连接 |
| 连接工作区并写入确认简历后 | 识别 `generic_ai_route`；0 filled / 0 failed / 13 manual；旧 DOM 审计 0 行 | 旧飞书适配器无法识别 UD Formily 变体，落到通用层后也识别不到文本字段 |

根因：小鹏页使用 `.ud-formily-item[data-form-field-id]` 和 `applyFormModuleWrapper` 新结构，不再使用旧飞书适配器的 `form.atsx-form` / `.createFormSection-container`；通用层的现有标签选择器也不覆盖 UD Formily。

## 源码与全状态取证

结论：小鹏租户由飞书 ATSX 的 UD Formily 变体渲染，字段、值域和校验应以运行时 DOM 为准，公开 schema 只作数据契约参考。

1. 公开页 `js-websiteInfo` 中的 `resume_form_config` 列出 11 个模块，`resume_form_schema` 列出 12 个对象；schema 还包含年龄、性别、所在地点、婚姻状况、是否有驾驶证、学历类型等未在当前岗位渲染的字段。`self_evaluation` 与 `sns` 在 schema 中标记不可见，但实时页面仍渲染可展开模块。
2. 页面 `/api/v1/common/setting` 的字典：学历 10 项、语言 29 项、精通程度 5 项（入门/日常会话/商务会话/无障碍沟通/母语）、学历类型 5 项、性别 3 项、社交平台 11 项、成绩排名 6 项。意向城市通过弹层加载，本轮岗位观察到广州、深圳。
3. 实时 DOM 根为 `.resumeEditForm-wrapper` 下的普通 `<form>`，含 12 个 `.applyFormModuleWrapper-title` 模块和 `.ud-formily-item[data-form-field-id]` 字段行；字段稳定属性包括 `data-form-field-id` / `data-form-field-name`，控件包括 `.ud__native-input`、`.ud__select`、`.ud__picker`、`throne-biz-date-range-picker`、`.ud__radio-group`、`.atsx-select`。
4. 运行时 DOM 与 schema 的必填标记并不完全一致：schema 标记为必填的项目起止时间、项目描述、实习描述和获奖时间，在实时页面没有星号；实时页面以字段行中的 `.ud-formily-item-asterisk` 为准。

| 状态 | 证据 |
| --- | --- |
| 初始申请表 | 12 个模块；10 个可见字段行；9 个必填；7 个必填未填。推荐方式默认选中“无”，手机号码为只读已展示值；工作经历默认勾选“没有工作经历”。 |
| 多记录展开 | 教育/工作/实习/项目/作品/获奖/语言各 3 条、自我评价 1 条后：82 个字段行、38 个必填、4 个未填、0 个页面校验错误。 |
| 工作门控 | 取消勾选“没有工作经历”后出现第 1 条工作记录，再通过“添加”增加到 3 条；门控复选框不进入普通字段结果。 |
| 起止时间 | 教育结束月份无“至今”；工作/实习/项目结束面板提供“至今”。年月为 `YYYY-MM`；年份面板按 20 年区间前后翻页。 |
| 获奖时间 | 仅年份，输入框 `placeholder="YYYY"`；弹层为 20 年区间网格，支持前后翻页，回读值为四位年份。 |
| 校验错误 | 输入非法邮箱并失焦后出现 `.ud-formily-item-error`、`.ud__input--error` 和 `.ud-formily-item-error-help`（“请输入正确的邮箱”）；合法填写后消失。 |
| 已有值/选择 | 只读手机号、默认推荐方式、已填日期/下拉不会被覆盖；Fixture 的预填态覆盖已有值和已有记录保护。 |
| 弹层 | 普通下拉为 `.ud__select__dropdown` / `.ud__select__list__item`，选中态在 `.ud__select__selector__selectItem`；学校为带建议的可输入 `.ud__select`；弹层入场约 300ms（`ud-slide-up-appear*`），页面底部固定 `.atsx-affix` 的层级高于弹层。 |

## 控件与执行事实

| 控件 | 已确认结构 | 执行与回读 | 边界 |
| --- | --- | --- | --- |
| 文本/多行 | `input.ud__native-input`、`textarea.ud-textarea` | 原生 value setter + input/change + blur；重新采集回读 | 多行文本按确认换行比较；不拼接 |
| 普通下拉 | `.ud__select`；触发 `.ud__select__selector__content`；选项 `.ud__select__list__item`；显示 `.ud__select__selector__selectItem` | 只选唯一精确项；必要时使用共享排名档位受限归并；等待弹层动画结束后命中；否则关闭并失败 | active 首项不等于选中；已有值不覆盖 |
| 学校 | 带可输入 `.ud__native-input` 的 `.ud__select` | 输入完整校名，等待唯一精确候选后点击；无候选时只有输入值稳定保留才回读成功 | 清空或不稳定则回滚 |
| 年月范围 | `.throne-biz-date-range-picker-wrapper`；面板 `.throne-biz-date-range-picker-panel`；单元格 `.ud__picker__cell-interactive-area` | 先把锚点滚到滚动容器上方；打开年份面板，翻 20 年区间，点年份/月份；结束选“至今”；从两个输入框回读 | 教育不造“至今”；失败清空两端并确认弹层关闭，否则 blocked |
| 年份 | `.ud__picker-input[placeholder="YYYY"]`；弹层 `.ud__picker-dropdown` | 20 年区间翻页并选择四位年份 | 不补造月日 |
| 单选/复选 | `.ud__radio-group` / `.ud__checkbox__wrapper` | 读取 checked 包装态；工作门控由首次 `add_record` 解锁 | 不点隐私条款 |
| 文件/只读 | `input[type=file]` / 无输入展示文本 | 保持原状，人工处理 | 不上传、不覆盖 |
| 弹层关闭 | 所有下拉/日期/年份弹层 | Escape + 安全的外部指针事件，等待离场动画或节点移除 | 无法确认关闭才返回 blocked |

## 实现与改动范围

1. `extension/src/platforms/feishu/formilyCapture.ts` / `formilyControls.ts`：新增 UD Formily 变体识别、结构采集、字段解析、写入、回读、工作门控解锁、可展开自我评价和失败回滚；旧 `atsx-legacy` 路径保留。
2. `capture.ts` / `controls.ts` / `snapshot.ts` / `planner.ts`：只在飞书目录内按 DOM 变体分发；将飞书“描述（获奖）”按区块补映射，将推荐方式/意向城市保持人工，记录门控不进入普通字段结果。
3. `fixtures/feishu/formily-application.html` 与 `extension/test/feishu-formily.test.ts`：新增脱敏 UD Formily Fixture、固定底栏与弹层进入动画、增栏/门控/日期回滚/只读审计/旧变体回归。
4. `scripts/feishu-dom-audit.mjs`（及类型声明）和 `scripts/auto-verify.mjs`：新增飞书只读 DOM 审计、复用用户已打开的申请表标签页、seed 后自动连接工作区、安全点击/上传/提交审计。
5. 版本号四处同步为 `0.2.46`。未改 `packages/contracts`、`packages/profile`、服务端、其他平台、`Guidance/status.md`、`PROJECT_STATUS.md`、`docs/verification-results.md`。适配器中无公司域名、hostname 或 path 特例，失败不降级 generic。

## 真实页失败与修复证据

第一轮真实页中间构建在日期/年份弹层出现 `control_obstructed:button/div/label:date_year_toggle` 和 `control_obstructed:textarea:year_option`，状态 `blocked`。只读取证确认：

1. 飞书弹层挂载在 `.ud__dropdown`，打开后有约 300ms 的 `ud-slide-up-appear*` 入场动画；动画期间 `elementFromPoint` 命中下层“添加”按钮或文本域。
2. 页面底部 `.atsx-affix` 固定底栏 `z-index: 1060`，高于弹层 `z-index: 1050`；长表单滚到底部时弹层会与底栏重叠。
3. 在 Fixture 中补固定底栏（150px、`z-index: 1060`）、滚动容器和 `ud-slide-up-appear` 进入态，先复现失败，再加 `positionForPopover`（将字段滚到真实滚动容器上方）和 `popupAnimating` / 关闭等待后回归通过。未放宽遮挡校验。

## 回归验证

- `npm run typecheck`：通过。
- `npm test`：407 项通过（含新增 5 项飞书 UD Formily/旧 ATSX 浏览器回归）。
- `npm run build`：server、web、extension 三端构建通过。
- `node scripts/validate-json.mjs`：44 个 JSON 文件通过。
- `extension/dist/manifest.json`、`extension/manifest.json`、`extension/src/client.ts`、`extension/package.json`、`package-lock.json` 的扩展版本均为 `0.2.46`。

## 真实页验收

命令（用户先从小鹏校招岗位列表进入具体岗位 ATSX 申请表并提供授权 URL；每次重建后关闭旧常驻浏览器、用同一 profile 重启，再打开同一授权 URL，由脚本复用已打开的申请表标签页）：

```bash
node scripts/auto-verify.mjs https://xiaopeng.jobs.feishu.cn/campus \
  --profile .local/auto-verify-profiles/ats-feishu-01 \
  --port 9414 \
  --report .local/auto-verify-reports/ats-feishu-01.json \
  --seed fixtures/full-profile.acceptance.backup.json
```

| 项目 | 结果 |
| --- | --- |
| extensionVersion | `0.2.46` |
| detection / domAudit | `platform_feishu` / `feishu-formily` |
| status | `closed` |
| summary | filled 89（69 业务字段 + 20 增栏）/ failed 3 / manual 10 / skipped 0 |
| 逐字段 verified | 89 / 89 filled 通过 |
| DOM 审计 | 82 字段行、38 必填、4 必填未填、0 页面报错、0 可见弹层 |
| safetyAudit | fileUploads 0 / uploadTriggers 0 / saveClicks 0 / submitClicks 0 / formSubmits 0 / consentToggles 0 |

| 字段 | 数量 | 状态/原因 | 判断 |
| --- | --- | --- | --- |
| 意向城市 | 1 | manual: `user_application_answer_required` | 飞书现有设计将投递意向留给候选人；本轮岗位可选城市与确认简历意向城市也不匹配 |
| 精通程度 | 3 | failed: `option_not_found` | 页面 5 档词典与确认简历值无精确对应，不猜测归并，保持原状 |
| 推荐方式 | 1 | manual: `existing_value_preserved` | 页面默认已选“无”，保留 |
| 手机号码 | 1 | manual: `existing_value_preserved` | 页面只读展示掩码号码，保留 |
| 简历附件/作品附件 | 1+3 | manual: `user_only_control` | 文件上传禁止自动操作 |
| 作品描述 | 3 | manual: `unknown_field` | 标准确认资料没有作品描述事实 |

## 逐字段结果

以下为 `.local/auto-verify-reports/ats-feishu-01.json` 中 102 条运行结果的完整记录；20 条 `record_count_increased` 是增栏结构动作，其余 82 条对应页面字段行。

### 申请信息

| 字段 | status | reason | verified | mappingTier |
| --- | --- | --- | --- | --- |
| 申请信息 #1 · 推荐方式 | manual | `existing_value_preserved` | false | — |
| 申请信息 #1 · 意向城市 | manual | `user_application_answer_required` | false | — |

### 简历

| 字段 | status | reason | verified | mappingTier |
| --- | --- | --- | --- | --- |
| 简历 #1 · 简历附件 | manual | `user_only_control` | false | — |

### 基本信息

| 字段 | status | reason | verified | mappingTier |
| --- | --- | --- | --- | --- |
| 基本信息 #1 · 姓名 | filled | `value_readback_matched` | true | — |
| 基本信息 #1 · 邮箱 | filled | `value_readback_matched` | true | — |
| 基本信息 #1 · 手机号码 | manual | `existing_value_preserved` | false | — |

### 教育经历

| 字段 | status | reason | verified | mappingTier |
| --- | --- | --- | --- | --- |
| 教育经历 #1 · 学校名称 | filled | `select_readback_matched` | true | exact |
| 教育经历 #1 · 学历 | filled | `select_readback_matched` | true | exact |
| 教育经历 #1 · 专业 | filled | `value_readback_matched` | true | — |
| 教育经历 #1 · 起止时间 | filled | `date_range_readback_matched` | true | — |
| 教育经历 · 新增教育经历（第1次） | filled | `record_count_increased` | true | — |
| 教育经历 #2 · 学校名称 | filled | `select_readback_matched` | true | exact |
| 教育经历 #2 · 学历 | filled | `select_readback_matched` | true | exact |
| 教育经历 #2 · 专业 | filled | `value_readback_matched` | true | — |
| 教育经历 #2 · 起止时间 | filled | `date_range_readback_matched` | true | — |
| 教育经历 · 新增教育经历（第2次） | filled | `record_count_increased` | true | — |
| 教育经历 #3 · 学校名称 | filled | `select_readback_matched` | true | exact |
| 教育经历 #3 · 学历 | filled | `select_readback_matched` | true | exact |
| 教育经历 #3 · 专业 | filled | `value_readback_matched` | true | — |
| 教育经历 #3 · 起止时间 | filled | `date_range_readback_matched` | true | — |

### 工作经历

| 字段 | status | reason | verified | mappingTier |
| --- | --- | --- | --- | --- |
| 工作经历 · 新增工作经历（第1次） | filled | `record_count_increased` | true | — |
| 工作经历 #1 · 公司名称 | filled | `value_readback_matched` | true | — |
| 工作经历 #1 · 职位名称 | filled | `value_readback_matched` | true | — |
| 工作经历 #1 · 描述 | filled | `value_readback_matched` | true | — |
| 工作经历 #1 · 起止时间 | filled | `date_range_readback_matched` | true | — |
| 工作经历 · 新增工作经历（第2次） | filled | `record_count_increased` | true | — |
| 工作经历 #2 · 公司名称 | filled | `value_readback_matched` | true | — |
| 工作经历 #2 · 职位名称 | filled | `value_readback_matched` | true | — |
| 工作经历 #2 · 描述 | filled | `value_readback_matched` | true | — |
| 工作经历 #2 · 起止时间 | filled | `date_range_readback_matched` | true | — |
| 工作经历 · 新增工作经历（第3次） | filled | `record_count_increased` | true | — |
| 工作经历 #3 · 公司名称 | filled | `value_readback_matched` | true | — |
| 工作经历 #3 · 职位名称 | filled | `value_readback_matched` | true | — |
| 工作经历 #3 · 描述 | filled | `value_readback_matched` | true | — |
| 工作经历 #3 · 起止时间 | filled | `date_range_readback_matched` | true | — |

### 实习经历

| 字段 | status | reason | verified | mappingTier |
| --- | --- | --- | --- | --- |
| 实习经历 · 新增实习经历（第1次） | filled | `record_count_increased` | true | — |
| 实习经历 #1 · 公司名称 | filled | `value_readback_matched` | true | — |
| 实习经历 #1 · 职位名称 | filled | `value_readback_matched` | true | — |
| 实习经历 #1 · 描述 | filled | `value_readback_matched` | true | — |
| 实习经历 #1 · 起止时间 | filled | `date_range_readback_matched` | true | — |
| 实习经历 · 新增实习经历（第2次） | filled | `record_count_increased` | true | — |
| 实习经历 #2 · 公司名称 | filled | `value_readback_matched` | true | — |
| 实习经历 #2 · 职位名称 | filled | `value_readback_matched` | true | — |
| 实习经历 #2 · 描述 | filled | `value_readback_matched` | true | — |
| 实习经历 #2 · 起止时间 | filled | `date_range_readback_matched` | true | — |
| 实习经历 · 新增实习经历（第3次） | filled | `record_count_increased` | true | — |
| 实习经历 #3 · 公司名称 | filled | `value_readback_matched` | true | — |
| 实习经历 #3 · 职位名称 | filled | `value_readback_matched` | true | — |
| 实习经历 #3 · 描述 | filled | `value_readback_matched` | true | — |
| 实习经历 #3 · 起止时间 | filled | `date_range_readback_matched` | true | — |

### 项目经历

| 字段 | status | reason | verified | mappingTier |
| --- | --- | --- | --- | --- |
| 项目经历 · 新增项目经历（第1次） | filled | `record_count_increased` | true | — |
| 项目经历 #1 · 项目名称 | filled | `value_readback_matched` | true | — |
| 项目经历 #1 · 项目角色 | filled | `value_readback_matched` | true | — |
| 项目经历 #1 · 项目链接 | filled | `value_readback_matched` | true | — |
| 项目经历 #1 · 描述 | filled | `value_readback_matched` | true | — |
| 项目经历 #1 · 起止时间 | filled | `date_range_readback_matched` | true | — |
| 项目经历 · 新增项目经历（第2次） | filled | `record_count_increased` | true | — |
| 项目经历 #2 · 项目名称 | filled | `value_readback_matched` | true | — |
| 项目经历 #2 · 项目角色 | filled | `value_readback_matched` | true | — |
| 项目经历 #2 · 项目链接 | filled | `value_readback_matched` | true | — |
| 项目经历 #2 · 描述 | filled | `value_readback_matched` | true | — |
| 项目经历 #2 · 起止时间 | filled | `date_range_readback_matched` | true | — |
| 项目经历 · 新增项目经历（第3次） | filled | `record_count_increased` | true | — |
| 项目经历 #3 · 项目名称 | filled | `value_readback_matched` | true | — |
| 项目经历 #3 · 项目角色 | filled | `value_readback_matched` | true | — |
| 项目经历 #3 · 项目链接 | filled | `value_readback_matched` | true | — |
| 项目经历 #3 · 描述 | filled | `value_readback_matched` | true | — |
| 项目经历 #3 · 起止时间 | filled | `date_range_readback_matched` | true | — |

### 作品

| 字段 | status | reason | verified | mappingTier |
| --- | --- | --- | --- | --- |
| 作品 · 新增作品（第1次） | filled | `record_count_increased` | true | — |
| 作品 #1 · 作品链接 | filled | `value_readback_matched` | true | — |
| 作品 · 新增作品（第2次） | filled | `record_count_increased` | true | — |
| 作品 #2 · 作品链接 | filled | `value_readback_matched` | true | — |
| 作品 · 新增作品（第3次） | filled | `record_count_increased` | true | — |
| 作品 #3 · 作品链接 | filled | `value_readback_matched` | true | — |
| 作品 #1 · 作品附件 | manual | `user_only_control` | false | — |
| 作品 #1 · 描述 | manual | `unknown_field` | false | — |
| 作品 #2 · 作品附件 | manual | `user_only_control` | false | — |
| 作品 #2 · 描述 | manual | `unknown_field` | false | — |
| 作品 #3 · 作品附件 | manual | `user_only_control` | false | — |
| 作品 #3 · 描述 | manual | `unknown_field` | false | — |

### 获奖

| 字段 | status | reason | verified | mappingTier |
| --- | --- | --- | --- | --- |
| 获奖 · 新增获奖（第1次） | filled | `record_count_increased` | true | — |
| 获奖 #1 · 获奖名称 | filled | `value_readback_matched` | true | — |
| 获奖 #1 · 获奖时间 | filled | `year_readback_matched` | true | — |
| 获奖 #1 · 描述 | filled | `value_readback_matched` | true | — |
| 获奖 · 新增获奖（第2次） | filled | `record_count_increased` | true | — |
| 获奖 #2 · 获奖名称 | filled | `value_readback_matched` | true | — |
| 获奖 #2 · 获奖时间 | filled | `year_readback_matched` | true | — |
| 获奖 #2 · 描述 | filled | `value_readback_matched` | true | — |
| 获奖 · 新增获奖（第3次） | filled | `record_count_increased` | true | — |
| 获奖 #3 · 获奖名称 | filled | `value_readback_matched` | true | — |
| 获奖 #3 · 获奖时间 | filled | `year_readback_matched` | true | — |
| 获奖 #3 · 描述 | filled | `value_readback_matched` | true | — |

### 语言能力

| 字段 | status | reason | verified | mappingTier |
| --- | --- | --- | --- | --- |
| 语言能力 · 新增语言能力（第1次） | filled | `record_count_increased` | true | — |
| 语言能力 #1 · 语言 | filled | `select_readback_matched` | true | exact |
| 语言能力 #1 · 精通程度 | failed | `option_not_found` | false | — |
| 语言能力 · 新增语言能力（第2次） | filled | `record_count_increased` | true | — |
| 语言能力 #2 · 语言 | filled | `select_readback_matched` | true | exact |
| 语言能力 #2 · 精通程度 | failed | `option_not_found` | false | — |
| 语言能力 · 新增语言能力（第3次） | filled | `record_count_increased` | true | — |
| 语言能力 #3 · 语言 | filled | `select_readback_matched` | true | exact |
| 语言能力 #3 · 精通程度 | failed | `option_not_found` | false | — |

### 自我评价

| 字段 | status | reason | verified | mappingTier |
| --- | --- | --- | --- | --- |
| 自我评价 #1 · 自我评价 | filled | `value_readback_matched` | true | — |

## 未覆盖边界

1. 只验证小鹏集团当前校招岗位与当前 UD Formily 页面版本；其他岗位配置、其他飞书租户、自定义字段、英文界面和其他页面版本未验证。
2. 公开 schema 中年龄、性别、所在地点、婚姻状况、是否有驾驶证、学历类型等字段在本岗位未渲染，未做真实页验证；后续租户如果渲染，需要重新取证其控件和选项。
3. 意向城市按飞书现有设计保持人工；本轮岗位可选城市为广州、深圳，确认简历的意向城市为上海、杭州、北京，也无法匹配。
4. 语言精通程度页面词典为“入门 / 日常会话 / 商务会话 / 无障碍沟通 / 母语”，与确认简历的“熟练 / 良好 / 一般”没有精确对应；未猜测归并，保留失败和未填。
5. 简历附件、作品附件上传保持人工；作品描述在标准确认资料中没有对应字段，保持人工；社交账号为空，未新增记录。
6. 真实账号已有已保存值/已保存记录的编辑态未在本次真实页制造；未点击保存或提交。已有值保护由 Fixture 预填态和 `planFeishu` 单测覆盖。
7. 飞书专用循环沿用既有本地计划路径，没有登记服务端 Session；这里的 `closed` 是插件运行会话结束状态，不表示候选人的最终投递或服务端投递记录。
8. 本实现原在独立分支验收；0.2.47 已合入 `main`，人工最终验收前仍需在本地 `main` 重建扩展并复验。

## 收口

- 分支：`codex/ats-feishu-01`
- 状态：**已合入 main（统一版本 0.2.47）**
- 0.2.47 合入说明：三家飞书分支已合并为同一适配器；原先 3 条语言精通程度失败已由受控别名（熟练→商务会话、良好→日常会话、一般→入门）覆盖并由回归验证；服务端 Session 同步已覆盖整个飞书路径。原始 0.2.46 验收数字保留作为历史证据。
