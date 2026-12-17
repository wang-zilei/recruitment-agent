# 飞书招聘安克创新租户表单验收（0.2.46）

验收日期：2026-12-17
租户：安克创新科技股份有限公司
入口：`https://anker-in.jobs.feishu.cn/campushirecn`
用户手动进入的申请表：`https://anker-in.jobs.feishu.cn/campushirecn/resume/7592457961592097075/apply`
分支：`codex/ats-feishu-03`
当前状态：**已合入 main（统一版本 0.2.47）**

## 结论

本次 `0.2.46` 已把该租户的飞书 UD Formily 申请表纳入飞书平台适配，不再落入 generic。真实页验收结果为 `platform_feishu / closed / filled 74 / failed 0 / manual 16 / skipped 0`，全部已填字段回读一致；飞书专用只读 DOM 审计确认页面校验错误为 0，必填未填仅剩 4 个人工项。

本次只验证该租户当前公开校招岗位的申请表，不代表飞书招聘全租户、全部岗位或历史页面版本已支持。所有差异均落在 `extension/src/platforms/feishu/`、飞书测试与脱敏 Fixture 内，未修改共享契约、服务端、通用路由或公司 site 适配器。

| 时点 | 扩展版本 | 检测路由 | 结果 |
| --- | --- | --- | --- |
| 修复前基线 | 0.2.45 | `generic_ai_route` | 未识别飞书专用路径；因新 profile 未先建立插件连接、确认简历未同步，停在 `no_confirmed_resume`，填写 0/0/0 |
| 真实页首轮 | 0.2.46 | `platform_feishu` | `filled 62 / failed 12 / manual 16`；失败集中在日期/年份弹层遮挡 |
| 真实页首轮修正前复跑 | 0.2.46 | `platform_feishu` | 识别命中瞬时表单壳，采集 0 字段并结束 `closed`；已补叶子字段检测回归 |
| 最终验收 | 0.2.46 | `platform_feishu` | `closed`，`filled 74 / failed 0 / manual 16 / skipped 0`，必填未填 4，页面报错 0 |

## 取证结论

### 页面与控件体系

该租户实际使用飞书 `UD Formily` 变体，不是旧版 `form.atsx-form`。平台识别只依据结构信号，不写 hostname 或 pathname 特例。

| 维度 | 真实页事实 | 适配结论 |
| --- | --- | --- |
| 页面壳层 | `body.saas-career`、`.resumeEditForm-wrapper` | 与旧 ATSX 变体共享飞书壳层信号 |
| 区块容器 | `.applyFormModuleWrapper__*`，内部有 left/right 与标题 | 用结构前缀匹配，初始 9 个可见区块 |
| 字段行 | `.ud-formily-item`，标签在 `.ud-formily-item-label-content`，必填写在 `.ud-formily-item-asterisk` | 仅采集有直接标签的叶子字段，采集初始 16 个字段 |
| 普通下拉 | `.ud__select`、`.ud__select__selector`、portal `.ud__select__dropdown`，候选项为 `.ud__select__list__item` | 先点真实候选项再回读 `.ud__select__selector__selectItem`；默认 active 项不算选择 |
| 学校搜索 | `.ud__select` 内嵌 `.ud__input input.ud__native-input`，候选项仍为 `.ud__select__list__item` | 逐字输入后只点唯一完整校名，不提交裸搜索词 |
| 起止时间 | `.throne-biz-date-range-picker-wrapper`，两个输入框；portal `.ud__dropdown` + `.ud__picker-date-panel`，年份网格 20 年一页，月份 12 格 | 按年份/月面板逐端选择，回读两个 `YYYY-MM` 输入框；无“至今”入口 |
| 获奖时间 | `.ud__picker`，输入框 `placeholder="YYYY"`；portal `.ud__picker-dropdown` + `.ud__picker-year-panel-cell` | 按年份选择并回读 `YYYY` |
| 文件上传 | `input[type="file"]`、`.uploadResume`、`.ud-internal-upload` | 不点击“选择文件/上传”，保持人工 |
| 静态预填 | 推荐方式、意向城市、手机号码 | 只读占用检测后保留原值，不覆盖 |

### 源码与状态契约

1. `#js-websiteInfo` 的 `website_info.resume_form_schema` 版本为 12，共 17 个配置对象；本岗位可见 9 个区块：申请信息、简历、基本信息、教育经历、实习经历、项目经历、获奖、创业类经历、作品。
2. 可见字段类型来自 `field_type.name`：`basic_info`、`education_list`、`internship_list`、`project_list`、`award_list`、`works_list` 等；数组卡片初始由页面自动补一条必填教育经历，其余为空。
3. 下拉值域由 `/api/v1/common/setting` 提供：性别 3 项、学历 10 项、学历类型 5 项、成绩排名 6 项；招聘信息来源 20 项来自 `resume_form_schema`。
4. 表单选择、输入和增栏都只改客户端状态；未观察到自动保存请求。页面唯一的投递提交入口是页脚“提交简历”，对应 `POST /api/v1/user/applications`，本轮未触发。
5. 首轮源码与故障契约：选项默认 active 不能替代真实点击；日期面板刚出现时存在约 300ms 的 portal 命中过渡，未稳定前 `elementFromPoint` 会命中下层表单，必须等待命中目标稳定后再点击。
6. 校验错误 DOM 已通过真实页探针确认：字段行增加 `.ud-formily-item-error`，反馈为 `.ud-formily-item-error-help`；控件分别增加 `.ud__input--error`、`.ud__select__selector-error`、`.throne-biz-date-range-picker-error`。实测文案包括 `请输入正确的邮箱`、`邮箱为必填`、`性别为必填`、`请填写完整时间`。

### 全状态 DOM 表

| 状态 | 观察结果 | 处理 |
| --- | --- | --- |
| 初始/空表 | 9 个模块；推荐方式默认“无”、意向城市只读“深圳”、手机号静态展示；教育 1 条空卡；另 5 个可选重复模块只有“添加” | 保留预填；无资料字段保持人工；空组按确认资料条数增栏 |
| 已有值 | 真实页预填推荐方式、意向城市、手机号；Fixture 额外覆盖姓名/性别已有值 | `existing_value_preserved`，不改写，不触发增栏副作用 |
| 选择/编辑 | 下拉选中后显示 `.ud__select__selector__selectItem`；学校输入框在选中候选后回填完整校名 | 每次写入都重新定位字段并回读 |
| 新增记录 | 点“添加”后 `.apply-form-array-card__*` 数量精确 +1；教育 `1→3`、实习/项目/获奖/作品 `0→3` | 只统计记录卡数量；增栏本身不计字段成功数 |
| 校验失败 | 邮箱格式错误显示 `请输入正确的邮箱`；空必填显示“为必填”；日期只填一端显示 `请填写完整时间` | Fixture 与专用 DOM 审计均可识别 |
| 提交/上传边界 | 页脚“提交简历”、隐私勾选、文件上传控件均存在 | 适配器不生成也不执行这些动作 |

## 实现与回归

### 飞书适配改动

1. `capture.ts`：同时识别旧 ATSX 与 UD Formily；UD 识别要求至少一个带标签的叶子字段，避免把只有外层数组壳的瞬态识别成表单；按模块、记录卡和字段标签定位，重复字段使用卡片序号消歧。
2. `controls.ts`：补充 UD 文本、精确下拉、学校搜索、年份选择、年月范围、单选和增栏执行；弹层点击前等待命中目标稳定（最多 650ms），真正遮挡仍返回字段级 `control_obstructed`；失败时清理弹层并回滚已写入端。
3. `planner.ts`：只在飞书适配器内补充 `学历类型 → education[].studyMode`（例如 `全日制统招 → 统招全日制`，歧义值保持人工）、获奖描述映射、申请类问题人工原因，以及 UD 无“至今”入口时的 `ongoing_not_supported`；不扩展共享字段目录。
4. `snapshot.ts`：按 UD 控件读取占用与可编辑性；只读预填识别为占用，文件与只读控件保持不可写；字段证据标记 DOM 变体供规划使用。

### 脱敏 Fixture 与回归

新增 `fixtures/feishu/application-ud-formily.html` 和 `fixtures/feishu/ud-formily-fixture.js`，复现 9 个模块、16 个初始字段、5 个重复组、卡片增栏、下拉/学校/年份/年月弹层、校验错误 DOM 与被禁止动作计数；`?portalDelay=350` 复现真实页弹层命中过渡。

`extension/test/feishu.test.ts` 共 15 项通过：

1. 旧 ATSX 与新 UD Formily 的识别、控件分类、标签映射、年份截断与规划回归。
2. UD 全量 Fixture：`closed`、`filled 74 / failed 0 / manual 16`，5 个重复组各 3 条，14 次增栏，逐字段回读，上传/保存/提交/条款/删除计数均为 0。
3. UD 已有值保护：预填姓名、性别保持原值并进入 `existing_value_preserved`，其余字段继续填写。
4. UD 校验错误 DOM、瞬时表单壳识别与 `portalDelay=350ms` 弹层稳定等待回归。
5. 旧 ATSX Fixture 兼容回归：仍为 `closed`、0 failed、7 次增栏并保留“至今”。

## 真实页字段级验收

验收前已执行 `npm run build --workspace extension`，构建版本 `0.2.46`。使用同一 profile 的常驻浏览器（端口 9416）完成登录态复用；用户已从岗位列表手动进入上述岗位申请表，验收命令从 `/campushirecn` 岗位列表页启动，并由同应用 SPA 路由进入用户授权的申请表。

实际验收命令：

```bash
node scripts/auto-verify.mjs https://anker-in.jobs.feishu.cn/campushirecn \
  --profile .local/auto-verify-profiles/ats-feishu-03 \
  --port 9416 \
  --report .local/auto-verify-reports/ats-feishu-03.json \
  --seed fixtures/full-profile.acceptance.backup.json
```

结果来自 `.local/auto-verify-reports/ats-feishu-03.json`：

| 项目 | 结果 |
| --- | --- |
| `extensionVersion` | `0.2.46` |
| 检测 | `platform_feishu` |
| 状态 | `closed` |
| 字段结果 | `filled 74 / failed 0 / manual 16 / skipped 0` |
| 重复记录 | 教育、实习、项目、获奖、作品各 3 条 |
| 选择映射 | `exact 12`，`normalized 1`（教育成绩排名 `前15% → 前20%`） |
| 已填但未回读 | 0 |

说明：`auto-verify` 的通用 DOM 审计不识别 UD Formily，因此其 `fields` 统计为 0；本轮已补飞书专用只读审计 `.local/auto-verify-reports/ats-feishu-03-dom-audit.json`：

| 飞书 DOM 审计项 | 结果 |
| --- | --- |
| 页面变体 | `ud-formily` |
| 页面可见字段 / 必填 | 76 / 28 |
| 已填（含 3 个保留预填）/ 必填已填 | 63 / 24 |
| 必填未填 | 4 |
| 页面校验错误 | 0 |

必填未填 4 项均为明确人工边界：简历附件（文件上传）；招聘信息来源（招聘信息来源）、校招志愿是否服从调配、您是否接受全球范围的工作派遣？（申请类问题没有 Web 简历事实）。`manual 16` 的完整构成是：已有值保留 3、文件/只读用户控件 7、申请类问题 3、作品描述无标准资料字段 3。

安全边界：执行结果未生成文件上传、条款同意、保存、投递/提交或删除动作；验收结束后刷新页面丢弃未保存的本地填写值。`status: closed` 是插件运行态；飞书当前走本地规则计划，本轮未改动共享 Runtime/服务端，因此未建立服务端 Session 账本。

## 未覆盖边界

1. 只验证安克创新当前校招岗位及 `/campushirecn` 租户页面；其他飞书租户、岗位类型、租户自定义字段和选项字典未验证。
2. 页面未渲染的工作经历、成绩单、语言能力、自我评价、社交账号等隐藏模块未做真实页填写验收。
3. 文件上传、隐私条款、页脚提交和招聘方申请类问题保持人工，未尝试绕过。
4. 安克页面本身的 UD 年月面板没有“至今”入口；0.2.46 首轮因旧实现无该能力而保持 `ongoing_not_supported`。0.2.47 统一实现仅在页面真实提供“至今”时自动填写，安克的无入口场景仍不会被伪造。
5. 真实账号没有已保存的投递简历草稿，真实“已保存/编辑态”只通过 Fixture 已有值态回归；未执行保存或提交来制造该状态。
6. 飞书本地规则路径尚未登记服务端 Session；本轮仅确认插件运行态 `closed`，不改共享 Runtime 或服务端。

原始验收完成于 0.2.46，现已合入 `main`，统一版本为 `0.2.47`。

## 0.2.47 统一实现说明

安克的分支实现没有保留为第二套 Formily 脚本，而是并入小鹏已有的 `extension/src/platforms/feishu/formilyCapture.ts` / `formilyControls.ts`：

1. 模块识别按 `.applyFormModuleWrapper` 左右子容器选取叶子模块，覆盖 `form > div.ud-formily-layout > div > 模块` 结构；识别必须出现 `.ud-formily-item-label-content`，不再把瞬时外层空壳当成表单。
2. 标签清洗移除星号、tooltip 与描述节点；选择控件共享德赛西威分支的受控别名和回读函数；弹层被遮挡时最多等待 650ms，真正遮挡才返回字段级 `control_obstructed`。
3. 日期/年份面板兼容 `.ud__picker-year-panel-cell`、`.ud__picker-month-panel-cell` 和原 `.ud__picker__cell-interactive-area`；页面提供“至今”时保留填写能力。
4. `auto-verify` 现已通过统一 `auditFeishuDom` 识别 UD Formily；所有飞书会话通过共享 Runtime 登记服务端 Session 并以 `closed` 收口。原始 0.2.46 报告中的 DOM 采集和会话说明保留为当时证据。
