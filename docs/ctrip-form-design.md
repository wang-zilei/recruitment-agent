# 携程校招简历编辑页适配设计

## 结论

携程校招页做独立专用适配器 `ctrip-ant4-v1`，不为通用层无法可靠处理的 Ant Design 4 弹层、学校自定义搜索、手机号/邮箱验证码门控和校园页多记录编排让路。公共能力复用现有 `nativeWrite`、`visible`、`ownerWindow`、`normalizeOptionText`、`projectCalendarDate`、`resolveProfileFact` 与 PageSnapshot/FillPlan 契约；携程差异只在字段目录、控件写入器、记录保护和增栏编排中实现。适配器不生成整页保存动作，不点击上传、取消、删除、条款、验证码或最终提交。

## 页面边界与接入前提

1. 路由固定匹配 `https://job.ctrip.com/#/campus/personal-homepage/editCV`，并要求页面同时存在 `.editCVContainer`、`form#basicInfo`、`.uploadArea`、`.editBar .btnSubmit` 和至少一个 `.moduleBlock`。
2. 结构不匹配时视为站点结构失败，不降级通用层；其他携程路由（如社招简历页、投递确认页）不由本适配器接管。
3. 目标页无自动保存、无记录级保存；整页保存接口是 `updateReInfo`，是用户复核后的动作，不是适配器动作。
4. 已按确认在共享契约 `platformIds` 增加 `ctrip`，并在扩展站点注册表登记 `job.ctrip.com`；不修改 Web、服务端、通用字段目录和其他平台。不命中目标结构的其他携程路由不进入本适配器。

## 字段映射

表中的“存在值保护”指单记录字段已有非空值时不覆盖；重复记录先按整条记录保护，再进行字段映射。

| 页面区块 | 页面字段 | Web 简历路径 | 变换或匹配 | 写入策略 |
| --- | --- | --- | --- | --- |
| 基本信息 | 姓名 | `basic.fullName` | 原值 | 非空且未占用时写；已有值保护 |
| 基本信息 | 证件类型 | `basic.idType` | 显式别名到 `CampusIDType` 标签 | 仅精确/别名命中；身份类不兜底“其他” |
| 基本信息 | 证件号码 | `basic.idNumber` | 原值 | 敏感字段；已有值保护；空值人工 |
| 基本信息 | 手机号 | `basic.phone` | 不自动写 | 已有值保护；空值因保存会触发短信验证码而人工 |
| 基本信息 | 邮箱 | `basic.email` | 不自动写 | 已有值保护；空值因保存会触发短信验证码而人工 |
| 教育背景 | 学校 | `education[].school` | 学校字典精确筛选；无结果时使用页面自有“添加学校全称”面板 | 仅用 Web 已确认学校；已有记录保护 |
| 教育背景 | 学院名称 | `education[].college` | 原值 | 空值人工 |
| 教育背景 | 入学日期 | `education[].start` | `YYYY-MM-DD`，日期面板选择 | 已有值保护；日期不合法人工 |
| 教育背景 | 毕业日期 | `education[].end` | `YYYY-MM-DD`，日期面板选择 | 已有值保护；缺失或“至今”人工 |
| 教育背景 | 专业 | `education[].major` | 原值 | 空值人工 |
| 教育背景 | 学历 | `education[].level`，回退 `education[].degree` | 显式别名到页面学历标签 | 学历类不兜底“其他”；未命中人工 |
| 教育背景 | 绩点 | `education[].gpa` | 原样文本 | 页面是自由文本，不拆满分制；空值人工 |
| 教育背景 | 成绩排名 | `education[].classRanking`，回退 `ranking`、`majorRanking` | 显式别名到 `ScoreRanking` 标签 | 未命中且页面有“其他”时回退“其他”，记录 `mappingTier=fallback_other` |
| 教育背景 | 实验室 | `education[].laboratory` | 原值 | 可选；无值跳过 |
| 教育背景 | 领域方向 | `education[].researchDirection` | 原值 | 可选；无值跳过 |
| 教育背景 | 导师 | `education[].tutorName` | 原值 | 可选；无值跳过 |
| 实习经历 | 公司 | `internships[].organization` | 原值 | 已有记录保护；空值人工 |
| 实习经历 | 职位 | `internships[].role` | 原值 | 写 `positionName`，不写社招字段 `jobTitle` |
| 实习经历 | 开始日期 | `internships[].start` | `YYYY-MM-DD` | 日期面板选择 |
| 实习经历 | 结束时间 | `internships[].end` | `YYYY-MM-DD` | 页面没有“至今”入口；缺失或“至今”人工 |
| 实习经历 | 工作职责 | `internships[].description` | 原值文本 | 可选；保留换行 |
| 项目经验 | 项目名称 | `projects[].name` | 原值 | 空值人工 |
| 项目经验 | 项目职责 | `projects[].responsibilities` | 原值文本 | 不用 `role` 冒充职责；空值人工 |
| 项目经验 | 开始日期 | `projects[].start` | `YYYY-MM-DD` | 日期面板选择 |
| 项目经验 | 结束时间 | `projects[].end` | `YYYY-MM-DD` | 无“至今”入口；缺失人工 |
| 项目经验 | 项目描述 | `projects[].description` | 原值文本 | 可选；保留换行 |
| 论文 | 论文名称 | `papers[].title` | 原值 | 空值人工 |
| 论文 | 发表渠道 | `papers[].submissionChannel` | 显式别名到 `PublicationChannel` 标签 | 未命中且页面有“其他”时回退“其他”，记录 `mappingTier=fallback_other` |
| 论文 | 作者顺序 | `papers[].authorOrder` | 第一/第二/第三作者映射到一作/二作/三作 | 页面无“其他”；未命中人工 |
| 论文 | 影响因子 | `papers[].influenceFactor` | 原值文本 | 可选 |
| 论文 | 论文链接 | Web 无对应字段 | 不进入采集字段和计划 | 不写人工原因，避免运行时把跳过字段补成人工项 |
| 英语能力 | 考试类型 | `languages[]` 中英语条目的 `certificate`，必要时识别 `name` | 显式映射到 `CareersExamType` 根项 | 无英语考试事实时人工 |
| 英语能力 | 成绩 | 同一英语条目的 `score` | 先匹配页面区间文本；纯数字只允许唯一落入一个区间时按区间降精度 | 未唯一命中人工；无子项的考试类型不生成成绩动作 |
| 其他语言能力 | 语言 | `languages[].name` | 原值文本 | 空值人工 |
| 其他语言能力 | 掌握程度 | `languages[].proficiency` | 显式别名到入门/基础/进阶/精通 | 明确同义收敛；无匹配人工；不兜底 |
| 获奖经历 | 获奖时间 | `awards[].date` | `YYYY-MM-DD` | 日期面板选择 |
| 获奖经历 | 获奖名称 | `awards[].name` | 原值文本 | 可选 |
| 自我描述 | 自我描述 | `selfEvaluation` | 原值文本 | 单字段已有值保护；空值跳过 |
| 作品集或附件 | 附件 | Web 文件不上传 | 不写 | `file_metadata_local_only`，永不点击上传 |

### 显式别名表

1. 证件类型：`居民身份证`/`身份证`/`中国居民身份证` → 身份证；`护照` → 护照；`港澳居民来往内地通行证`/`港澳通行证` → 港澳居民来往内地通行证；`台湾居民来往内地通行证`/`台湾通行证` → 台湾居民来往内地通行证；`外国人工作许可证` → 外国人工作许可证；`外国人居留许可证` → 外国人居留许可证；`其他证件`/`其他` → 其他证件。
2. 学历：`高中` → 高中；`大专`/`专科` → 大专；`本科`/`大学本科`/`学士` → 本科；`硕士`/`硕士研究生`/`研究生` → 硕士；`博士`/`博士研究生` → 博士；`其他` → 其他。
3. 成绩排名：`前10%` → 前10%，`前20%` → 前20%，`前30%` → 前30%，`前40%` → 前40%，`前50%` → 前50%；其余非空值在页面有“其他”时记为 `fallback_other`。
4. 语言掌握程度：`入门`/`初学` → 入门；`基础`/`一般` → 基础；`进阶`/`良好`/`熟练`/`熟悉` → 进阶；`精通`/`专家` → 精通。无法归入时保持人工，不使用模糊猜测。
5. 论文作者顺序：`第一作者`/`一作`/`共一`/`共同第一作者` → 一作；`第二作者`/`二作` → 二作；`第三作者`/`三作` → 三作；其他值（如通讯作者）保持人工。
6. 英语考试：`CET-4`/`大学英语四级` → 大学英语四级（CET-4）；`CET-6`/`大学英语六级` → 大学英语六级（CET-6）；`IELTS`/`雅思` → 雅思（IELTS）；`TOEFL`/`托福` → 托福（TOEFL）；`TOEIC`/`托业` → 托业（TOEIC）；`TEM-4`/`专四` → 英语专业四级考试（TEM-4）；`TEM-8`/`专八` → 英语专业八级考试（TEM-8）；页面明确提供且资料明确写出时映射到长期海外/无英语考试项。

## 平台专用边界

1. 共用能力复用 `nativeWrite`、`visible`、`ownerWindow`、`normalizeOptionText`、`projectCalendarDate`、`resolveProfileFact` 与运行时回读/重试机制；不复制其他公司的字段选择器或流程。
2. 携程专用部分仅包括：学校自定义 Select 的远程学校字典筛选与添加学校全称面板、Ant Design 4 `rc-picker` 年份/月份/日期面板、手机号与邮箱保存短信门控、英语考试类型和成绩条件字段、校园页单页多记录增栏与已有记录保护。
3. 所有弹层都是 `body` 下挂载的 Ant Design 4 portal；不能用字段容器内查询判断下拉是否存在，也不能用 `input.value` 判断 Select 占用。
4. 页面存在两个上传区域和一个整页保存按钮；适配器只采集和回读表单字段，不触发上传、取消、删除、保存、验证码或提交。
5. 英语考试类型与成绩是同一联动对：初始已有任一值时整对保留；本轮从空开始时先选考试类型，重采集后再按页面实际显示的成绩字段填写。

## 动作状态机

1. **检测**：URL 命中校招编辑路由，且 `.editCVContainer`、`#basicInfo`、`.uploadArea`、`.btnSubmit`、`.moduleBlock` 同时存在，才返回 `site_ctrip` 路由；否则结构失败，不降级。
2. **采集**：遍历 `form#basicInfo` 的基础字段和 `.moduleBlock`；每个重复区块按 `.blockContainer` 顺序生成记录索引；从控件实际值位置读取 `occupied`，记录当前值仅用于占用判断，不写入诊断。
3. **已有内容保护**：单记录字段已有非空值时生成 `existing_value_preserved`；重复记录任一字段有值时整条记录标记 `existing_record_preserved`；英语联动对已有任一值时整对保留；页面记录数多于 Web 简历记录数时只保留，不删除。
4. **本轮可写记录**：只有采集时全空、或本轮 `add_record` 新增的重复记录进入本轮可写集合；写入第一个字段后重采集仍保持可写，刷新后因为根文档变化恢复普通已有记录保护。
5. **增栏**：对每个重复组计算 `targetCount = Web 对应数组长度`；仅当页面记录数小于目标数且有增栏按钮时生成 `add_record`。点击后以 `.blockContainer` 数量增长为成功条件，随后重新采集和重新规划，再填新记录字段。无记录级保存，不需要 `save_record`。
6. **字段写入**：文本用 `nativeWrite`；Ant Design Select 通过真实鼠标序列打开 portal，按选项内容/标题唯一匹配后点击，回读 `.ant-select-selection-item`；学校无匹配时进入“添加学校全称”面板；日期必须走年/月/日面板并回读 `YYYY-MM-DD`；每次写入后关闭弹层并验证值。
7. **逐字段回读**：执行器对每个动作再次调用 `verify`；文本比对实际 `value`，Select 比对 `.ant-select-selection-item`，日期同时要求输入值正确且没有可见日期面板；任一不一致记为失败。
8. **收尾**：所有动作结束后不点击整页保存，页面保留在可复核编辑态；用户人工核对后再自行点击“保存”。本轮不调用 `updateReInfo`、不触发短信验证码、不上传附件。
9. **多步续跑**：本页没有步骤条，也没有步骤切换，适配器不提供 `stepKey`；`--watch` 不用于本页。

## 失败作用域矩阵

| 层级 | 触发条件 | 影响范围 | 处理与结果 |
| --- | --- | --- | --- |
| 字段/数据缺口 | Web 字段已有路径但值为空，或必填日期缺失 | 当前字段 | `manual`，原因 `missing_confirmed_fact` / `date_range_incomplete` / `ongoing_not_supported`；继续其他字段 |
| 字段/值域 | 选项无唯一候选、别名未命中、成绩区间不唯一 | 当前字段 | 关闭弹层；`manual page_option_not_found` 或 `ambiguous_option`；继续其他字段 |
| 字段/控件 | 写入后回读不一致、日期面板未关闭、文本过长 | 当前字段 | 清理弹层；`failed readback_mismatch` / `popup_not_closed` / `value_too_long`；不伪造成功 |
| 字段/控件 | Web 单行字段含换行（项目职责为多条要点，页面是单行 Input） | 当前字段 | 不擅自压平或丢弃要点；`manual unsupported_control`，由用户补填 |
| 记录新增 | 增栏按钮缺失、点击后记录数未增长 | 当前记录组 | `failed record_add_unavailable` / `record_not_added`；运行时不进入该组后续新增，其他组继续 |
| 记录组 | 新增记录缺少必填来源或记录字段失败 | 该记录组 | 该组剩余依赖动作标记人工或跳过；不阻断其他独立组，不保存整页 |
| 整页/路由 | URL 变化、适配器身份变化、表单结构消失 | 整轮 | 运行时停止后续写入并记录页面级阻断；不尝试猜测新页面 |
| 策略/上传 | 简历导入、作品集附件 | 当前文件控件 | `manual file_metadata_local_only`；上传点击次数保持 0 |
| 策略/短信 | 手机号或邮箱为空，或已有值需要变更 | 当前联系方式字段 | 已有值 `existing_value_preserved`；空值 `manual phone_verification_required`；不触发验证码弹窗 |
| 策略/删除与整页操作 | 记录删除、取消、整页保存 | 页面操作 | 不生成 `FillAction`，不点击；整页保存留给用户复核后执行 |

## 脱敏 Fixture 场景清单

所有 Fixture 数据使用 `TEST_*` 占位值和 `example.invalid`，不包含真实候选人资料。

1. **已有值/已有记录保护**：初始表单预置测试姓名、教育和实习记录；计划和执行必须标记 `existing_value_preserved` / `existing_record_preserved`，不覆盖已有值。
2. **空表新增与全字段回读**：从空白基础字段和空记录开始，按 Web 测试资料增栏并填写基础字段、教育、实习、项目、论文、英语、语言、获奖、自我描述；逐字段断言 `filled/verified`。
3. **多记录增栏**：每个重复组从 0 或 1 条开始，目标数大于当前数；验证连续点击增栏、重采集、重规划和逐条回读，最终记录数达到目标。
4. **已有记录多于 Web**：页面预置多于 Web 的实习/获奖记录；验证不删除、不覆盖，仅处理目标范围内的空记录或新增记录。
5. **值域别名与回退**：覆盖证件别名、学历别名、成绩排名“其他”回退、语言掌握程度收敛、论文发表渠道“其他”回退、作者顺序无“其他”时保持人工。
6. **英语条件字段**：选择有子项考试类型显示成绩下拉；选择无子项类型隐藏成绩字段；切换类型清空旧成绩。
7. **学校自定义控件**：学校字典有精确候选时直接选；无匹配时打开“添加学校全称”面板并确认；取消面板后不留弹层。
8. **日期面板**：覆盖跨年（如 2020-03-01）、月份切换、同日多格、面板关闭后回读；失败注入覆盖面板打不开和残留弹层。
9. **校验失败态**：新增空白记录后清空必填字段触发 `.ant-form-item-has-error`；断言不提交、不点保存、页面错误类可读取且错误文本为空时仍能判断。
10. **安全边界审计**：断言保存、取消、删除、上传、条款、短信验证码点击均为 0；`updateReInfo` 请求数为 0；刷新后未保存记录全部消失。

## 验收门槛

1. A 级：`extension/test/ctrip.test.ts` 在脱敏 Fixture 上完成采集、映射、增栏、控件写入、回读、失败隔离和安全计数回归。
2. B 级：构建扩展后，必须使用固定的 `.local/auto-verify-profiles/ctrip`、`--port 9343` 和 `.local/auto-verify-reports/ctrip.json` 在真实授权页运行 `scripts/auto-verify.mjs`，输出 `filled/manual/failed`、必填未填、页面错误和逐字段 `status/reason`。Fixture 通过不替代真实页验收。
3. 真实验收不点击保存；若产生未保存的新增记录，验收后刷新并确认页面恢复服务端回显；真实页报告中不得出现候选人真实资料值。
