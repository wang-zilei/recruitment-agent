# Moka 舜宇光学科技（集团）有限公司租户验收（2026-12-17）

状态：**已合入 main（统一版本 0.2.49）**

## 结论

原始验收在用户确认的舜宇光学科技（集团）有限公司校园招聘岗位申请表完成，实现分支为 `codex/ats-moka-03`，扩展版本为 `0.2.46`，在线会话到达 `closed`。合入 `main` 时保留了主分支的温氏 Sugar Design 采集与直接点选日期能力，并合并本任务的字段别名、选项匹配和“其他或无”兜底；统一版本递增为 `0.2.49`。

| 指标 | 结果 |
| --- | ---: |
| 字段级 filled / failed / manual / skipped | 53 / 0 / 25 / 0 |
| 结构增栏成功（另计，不计入字段成功数） | 8 |
| 必填未填（只读 DOM 审计） | 15 |
| 页面报错（只读 DOM 审计） | 0 |
| 服务端会话状态 | `closed` |

全部日期范围、月份控件和联动语言字段已经通过真实页填写并回读。仍有 15 个必填项需要页面用户补充或确认；本轮不把人工项计为失败，也不将其宣传为全量支持。

## 验收对象与边界

1. 验收页为 `https://app.mokahr.com/campus-recruitment/sunnyoptical/45602#/job/75e9a8f6-b2cb-46fc-a1f7-e95dcb3aad93/apply`，对应岗位为“图像处理算法-博士”。地址已移除查询参数，未记录任何跟踪参数值。
2. 登录在首次 `--login` 中由用户完成；登录态保存在 `.local/auto-verify-profiles/ats-moka-03`。验收前重新构建扩展并启动新浏览器进程，没有复用旧浏览器。
3. 验收种子为 `fixtures/full-profile.acceptance.backup.json`。报告不记录姓名、手机号、邮箱、身份证号等填写值。
4. 未点击上传、保存、投递、最终提交、条款同意或隐私声明复选框；未修改共享契约、服务端、其他平台适配器或 Guidance 实时状态文件。

## 取证与根因

### 源码、接口与 DOM

1. 公开页面加载了 `recruitmentWeb-20261216-1927-b1cc8-release.js` 和 `micro-app-apply-form.release.85b3eb05715fc7515792.js`。申请表单由 micro-app 渲染，使用 Sugar Design `Select`/`MonthRangeSelectField` 组件。
2. 公开接口 `/api/get_apply_form/sunnyoptical` 返回申请表配置：默认校园招聘表单 `61815`、114 个自定义字段、11 个自定义区块；字段类型包含 `select_info`、`text_info`、`bool_info`、`date_info`、`confirm_info` 等。
3. 真实页面字段结构：外层 `apply-field-*`，标题 `.title-*`；必填星号不是 `required` 属性，而是 `.required-asterisk-*::after`；Sugar 下拉壳为 `.sd-Dropdown-container-*`、`.sd-Select-container-*`；弹层为 `.sd-Dropdown-dropdown-*` / `.sd-Select-menu-*`；选项节点为 `.sd-Menu-container-*`（内部嵌套 `.sd-Menu-content-item-*`）。
4. `date_info` 年份选项为整数文本，月份选项为 `1` 到 `12`。真实交互中，选中一个年份后，Moka 会把尚未选择的月份自动填成 `1`，并移除该输入框的 placeholder。
5. `confirm_info` 行中的复选框是声明或授权项。0.2.46 分支当时将其标记为 `consent`；合入 `main` 后沿用 Moka 采集器的 `mokaSkipControl`，直接跳过该行，既不采集也不自动勾选。

### 修复前失败与根因

1. v0.2.45 的真实旧版运行有 3 个日期字段失败：`就读时间`、`起止时间`、第二条 `获奖时间`；第一条 `获奖时间` 的月份为 `10`，没有失败。失败集中于 `06`、`07`、`09` 这类带前导零的月份。
2. `projectCalendarDate` 输出零填充月份（如 `2015-09`），但 Moka 月份候选是 `1` 到 `12`。旧逻辑把 `09` 直接输入 Sugar 搜索框，过滤后没有任何候选。
3. 选中第一位年份后 Moka 自动填入月份 `1`，月份输入框不再有 placeholder；旧适配器依赖 placeholder 判断“这是月份”，因此误以为月份无需归一化，仍搜索 `09`。当修复前的 v0.2.46 首轮尚未补上序号识别时，真实页面出现 `就读时间：20151-必填项未填写`，只读审计记录到 `withPageError=1`。
4. 本轮在真实页面上直接验证了修复后的 `set_date_range` / `set_date`：`就读时间`、`起止时间`、`获奖时间` 三类控件均达到 `filled / verified`，随后完整验收页面报错为 0。

### 状态覆盖

| 状态 | 取证结果 |
| --- | --- |
| 未登录初始态 | 登录弹窗存在，表单不在未登录态写入；仅做公开结构和源码核对 |
| 已登录初始编辑态 | 页面干净加载；表单控件和必填星号可读，无登录弹窗 |
| 新增记录态 | 教育、实习、语言、获奖各扩展为 3 条记录；共 8 次增栏均成功 |
| 字段填写态 | 53 个字段逐项回读通过；文本、下拉、联动语言、日期范围和月份字段均覆盖 |
| 校验失败态 | 修复前真实页面捕获 `就读时间：20151-必填项未填写`；修复后页面报错 0 |
| 保存/提交态 | 按约束未进入；没有点击保存、上传、条款、隐私同意或最终提交 |

## 代码改动

| 文件 | 改动 |
| --- | --- |
| `extension/src/platforms/moka/capture.ts` | 保留主分支的申请表限定采集、弹层过滤、必填星号、`confirm_info` 跳过与“至今”回读；合入租户同义标签（学习类型→受教育类型、所属学院→学院、外语能力类型→语言、能力等级→考试名称）和 `required` 钩子 |
| `extension/src/platforms/moka/controls.ts` | 保留主分支 Sugar 日期直接点选、不做文本筛选；合入 Moka 选项匹配器，支持共享别名、标点等价、`fallback_other` 与显式“其他”兜底；不依赖租户 ID 或 hostname |
| `extension/src/executor.ts` | 增加通用适配器钩子：搜索值归一化、选项匹配器、fallback-other 证据判定；Moka 行为实现仍留在 Moka 目录 |
| `extension/src/capture.ts` | 增加可选的适配器 `required` / `labelAlias` 钩子；`consent` 控件占用判断按复选框处理 |
| `scripts/auto-verify.mjs`、`scripts/moka-dom-audit.mjs` | 合入后沿用主分支已有只读 Moka DOM 审计与飞书审计能力，没有回退主分支脚本 |
| `fixtures/moka/sugar-tenant-form.html` | 新增脱敏 Fixture，复现 Sugar 下拉默认选项 DOM、年份后自动填月份、增栏、联动语言、必填星号和 `confirm_info` |
| `extension/test/moka.test.ts`、`extension/test/moka-wens.test.ts` | 同时保留舜宇与温氏回归：日期 `06/07/09`、日期直选、必填标记、别名字段、联动语言、`JLPT N2` 归一化、法语落到显式 `其他或无`、隐私声明不勾选 |
| `extension/package.json`、`extension/manifest.json`、`extension/src/client.ts`、`package-lock.json` | 原始分支为 `0.2.46`；合并 `main` 的 `0.2.48` 后统一递增到 `0.2.49` |

## 回归与构建（合并后 0.2.49）

1. `npm run typecheck`：通过。
2. `node --import tsx --test extension/test/moka.test.ts extension/test/moka-wens.test.ts`：3/3 通过（舜宇与温氏两套 Moka 回归同时通过）。
3. `npm test`：421/421 通过，包含“共享 capture/executor 不含 Moka 专属行为”的架构检查。
4. `npm run build --workspace extension`：通过；四个版本源与 `extension/dist/manifest.json` 均为 `0.2.49`。
5. `node scripts/validate-json.mjs`：41 个 JSON 文件校验通过。

## 原始真实页验收（0.2.46）

执行命令如下（验收页地址已移除跟踪参数；用户已在同一 profile 完成登录）：

```bash
node scripts/auto-verify.mjs 'https://app.mokahr.com/campus-recruitment/sunnyoptical/45602#/job/75e9a8f6-b2cb-46fc-a1f7-e95dcb3aad93/apply' \
  --profile .local/auto-verify-profiles/ats-moka-03 \
  --port 9419 \
  --report .local/auto-verify-reports/ats-moka-03.json \
  --seed fixtures/full-profile.acceptance.backup.json
```

报告结果：`extensionVersion=0.2.46`，识别 `platform_moka`，状态 `closed`，`sessionClosed=true`，`domAudit=moka-sugar`。字段级 results 为 53 filled / 0 failed / 25 manual / 0 skipped；另 8 个 `重复记录` 结构增栏成功，已从字段成功数中单列。服务端会话同样为 `closed`，`coverage.verified=53`、`failed=0`、`requiredUnresolved=15`。

### 必填未填（15 项）

| 字段 | 数量 | 原因/边界 |
| --- | ---: | --- |
| 上传简历、上传照片 | 2 | 上传被禁止，保持原状 |
| 出生日期 (年龄) | 1 | `day_info` 只读 Sugar `MonthPicker`，本轮未实现 |
| 学习成绩排名 | 1 | 页面位于基本信息区，现有资料目录没有可直接投影的单值路径 |
| 挂科门数 | 1 | 已确认简历没有对应事实，不推断为 0 |
| 最高学历院校所在地 | 1 | 现有资料目录无“最高学历院校所在地”派生路径 |
| 所在校区 | 3 | 已确认简历无校区事实，不为三条教育记录补造 |
| 工作地点是否服从调剂、岗位是否服从调剂 | 2 | 每次投递需要本人选择 |
| 是否接受外语面试 | 3 | 每次投递需要本人选择 |
| 隐私声明 | 1 | 声明复选框禁止自动勾选 |

页面错误：0；页面错误消息：0。修复前真实页面曾出现 1 条 `就读时间：20151-必填项未填写`，修复后消失。

### 逐字段结果

下表来自 `.local/auto-verify-reports/ats-moka-03.json` 的 `results`；“重复记录”是结构增栏动作，单独计数，不计入字段成功数。“—”表示文本/日期类没有选项匹配层，并非未映射。

| # | 字段 | 状态 | reason | mappingTier |
| ---: | --- | --- | --- | --- |
| 1 | 姓名 | filled | verified | — |
| 2 | 性别 | filled | verified | exact |
| 3 | 最高学历 | filled | verified | exact |
| 4 | 邮箱 | filled | verified | — |
| 5 | 民族 | filled | verified | exact |
| 6 | 籍贯 | filled | verified | normalized |
| 7 | 政治面貌 | filled | verified | normalized |
| 8 | 身高（CM） | filled | verified | — |
| 9 | 体重（KG） | filled | verified | — |
| 10 | 学校名称 | filled | verified | exact |
| 11 | 所属学院 | filled | verified | — |
| 12 | 学历 | filled | verified | exact |
| 13 | 专业名称 | filled | verified | exact |
| 14 | 学习类型 | filled | verified | normalized |
| 15 | 就读时间 | filled | verified | — |
| 16 | 重复记录 | filled | record_count_increased | — |
| 17 | 学校名称 | filled | verified | exact |
| 18 | 所属学院 | filled | verified | — |
| 19 | 学历 | filled | verified | exact |
| 20 | 专业名称 | filled | verified | exact |
| 21 | 学习类型 | filled | verified | normalized |
| 22 | 就读时间 | filled | verified | — |
| 23 | 重复记录 | filled | record_count_increased | — |
| 24 | 学校名称 | filled | verified | exact |
| 25 | 所属学院 | filled | verified | — |
| 26 | 学历 | filled | verified | exact |
| 27 | 专业名称 | filled | verified | exact |
| 28 | 学习类型 | filled | verified | normalized |
| 29 | 就读时间 | filled | verified | — |
| 30 | 起止时间 | filled | verified | — |
| 31 | 公司名称 | filled | verified | — |
| 32 | 职位名称 | filled | verified | — |
| 33 | 工作地点 | filled | verified | — |
| 34 | 工作职责 | filled | verified | — |
| 35 | 重复记录 | filled | record_count_increased | — |
| 36 | 起止时间 | filled | verified | — |
| 37 | 公司名称 | filled | verified | — |
| 38 | 职位名称 | filled | verified | — |
| 39 | 工作地点 | filled | verified | — |
| 40 | 工作职责 | filled | verified | — |
| 41 | 重复记录 | filled | record_count_increased | — |
| 42 | 起止时间 | filled | verified | — |
| 43 | 公司名称 | filled | verified | — |
| 44 | 职位名称 | filled | verified | — |
| 45 | 工作地点 | filled | verified | — |
| 46 | 工作职责 | filled | verified | — |
| 47 | 外语能力类型 | filled | verified | exact |
| 48 | 英语能力等级 | filled | verified | exact |
| 49 | 重复记录 | filled | record_count_increased | — |
| 50 | 外语能力类型 | filled | verified | exact |
| 51 | 日语能力等级 | filled | verified | normalized |
| 52 | 重复记录 | filled | record_count_increased | — |
| 53 | 外语能力类型 | filled | verified | fallback_other |
| 54 | 获奖时间 | filled | verified | — |
| 55 | 奖项名称 | filled | verified | — |
| 56 | 重复记录 | filled | record_count_increased | — |
| 57 | 获奖时间 | filled | verified | — |
| 58 | 奖项名称 | filled | verified | — |
| 59 | 重复记录 | filled | record_count_increased | — |
| 60 | 获奖时间 | filled | verified | — |
| 61 | 奖项名称 | filled | verified | — |
| 62 | 未识别字段 | manual | unknown_field | — |
| 63 | 输入职位关键字 | manual | unknown_field | — |
| 64 | 推荐码 | manual | user_application_answer_required | — |
| 65 | 出生日期 (年龄) | manual | user_only_control | — |
| 66 | 手机区号 | manual | existing_value_preserved | — |
| 67 | 手机号码 | manual | existing_value_preserved | — |
| 68 | 技能证书描述 | manual | unknown_field | — |
| 69 | 学习成绩排名 | manual | unknown_field | — |
| 70 | 挂科门数 | manual | unknown_field | — |
| 71 | 获奖经历 | manual | unknown_field | — |
| 72 | 最高学历院校所在地 | manual | unknown_field | — |
| 73 | 所在校区 | manual | unknown_field | — |
| 74 | 所在校区 | manual | unknown_field | — |
| 75 | 所在校区 | manual | unknown_field | — |
| 76 | 工作地点是否服从调剂 | manual | unknown_field | — |
| 77 | 岗位是否服从调剂 | manual | unknown_field | — |
| 78 | 其他诉求 | manual | unknown_field | — |
| 79 | 是否接受外语面试 | manual | unknown_field | — |
| 80 | 是否接受外语面试 | manual | unknown_field | — |
| 81 | 是否接受外语面试 | manual | unknown_field | — |
| 82 | 研究方向 | manual | unknown_field | — |
| 83 | 隐私声明 | manual | user_only_control | — |
| 84 | 同步更新在线简历 | manual | user_only_control | — |
| 85 | 未识别字段 | manual | unknown_field | — |
| 86 | 未识别字段 | manual | unknown_field | — |

补充说明：第三条语言的已确认值为“法语”，页面没有法语候选并提供显式“其他或无”，本轮按下拉兜底写入“其他或无”，并记录 `mappingTier=fallback_other`；没有补造语种。手机区号、手机号码在页面加载时已有值，按默认策略保留。`隐私声明`、`同步更新在线简历` 和授权类复选框未被自动点击。

## 合入 main 后的真实页复核（0.2.49）

1. 在已完成主分支合并和 `0.2.49` 构建后，使用同一登录 profile 对同名舜宇岗位申请表执行一次真实页复核。报告为 `.local/auto-verify-reports/ats-moka-03-merge-0.2.49.json`。
2. 报告顶层 `extensionVersion=0.2.49`，识别 `platform_moka`，`domAudit=moka-sugar-v2`，运行状态 `closed`；内容脚本结果为字段 `filled 61 / failed 0 / manual 19 / skipped 0`，8 次结构增栏另计，只读 DOM 审计 74 行、45 行必填、必填未填 15 行、页面错误 0 行。上传、保存、提交、条款操作计数均为 0。
3. 该登录 profile 保留了旧的 Chrome 后台 service worker 缓存，服务端会话记录的 `extensionVersion` 仍为 `0.2.46`，而本次内容脚本与运行时均为 `0.2.49`。因此本次复核只作为合并后内容脚本的真实页回归证据，不作为同版后台 service worker 的最终会话证据；用户已明确停止继续检验，未清理缓存重跑。

## 未覆盖边界

1. 本轮只确认舜宇光学科技（集团）有限公司 `45602` 租户的“图像处理算法-博士”申请表，不代表 Moka 平台全量支持。
2. `day_info` 的 Sugar `MonthPicker` 尚未实现。源码确认它由只读 `MonthPicker` 渲染，但本轮未接入真实日历弹层执行，因此出生日期保持人工。
3. 学习成绩排名、挂科门数、最高学历院校所在地、所在校区、研究方向、技能证书描述、获奖经历没有可直接读取的已确认资料路径；在禁止修改共享契约/服务端/资料目录的边界下保持人工，不猜测、不从空记录推断否定值。
4. 上传、条款/隐私声明、保存和最终提交均未触碰；不能由本轮报告推断这些流程的可用性。
5. `auto-verify` 的页面校验错误只读审计在修复前捕获到真实 Moka 校验错误，修复后为 0；本轮没有触发最终提交或整页保存后的错误态。

## 收口

- 分支：`codex/ats-moka-03`
- 合入状态：**已合入 main（统一版本 0.2.49）**
- 原始验收版本：`0.2.46`
- 本地验收报告：`.local/auto-verify-reports/ats-moka-03.json`
- 合并后复核报告：`.local/auto-verify-reports/ats-moka-03-merge-0.2.49.json`
- 在线会话：原始 0.2.46 验收为 `closed`；合并后复核的服务端会话也为 `closed`，但后台缓存版本为 0.2.46（见上节说明）
