# 百度招聘简历页：专用适配器设计

设计日期：2026-12-09
依据：[源码契约](baidu-form-source-analysis.md)、[运行时取证](baidu-site-evidence.md)
目标实现：`extension/src/sites/baidu/index.ts`，parser `baidu-brick-v1`

## 结论

编码门禁已满足：源码字段/值域表、三类简历全状态 DOM、动作状态机、失败作用域矩阵和 Fixture 场景清单均已定义。首版覆盖社招/校招/实习三类的**可自动字段**，学术成果整组、全部上传、申请须知、保存/取消保持人工或硬禁止。**本设计不含任何页面级保存动作**。

## 一、路由与识别

| 项 | 规则 |
| --- | --- |
| URL | `talent.baidu.com/jobs/resume/create` 与 `talent.baidu.com/jobs/resume/edit` |
| 结构探针 | 同时存在 `#resume-base-info`、`#resume-edu-info`、`#resume-work-info`、`#resume-project-info`、`#resume-portfolio-info`，`.brick-field` ≥ 10，且存在文案为「保存」的页脚按钮 |
| 不降级 | 命中 URL 但结构不符 → `site_structure_unavailable`，不进入通用层 |
| platform | 新增 `baidu` |
| 模式 | `create`：默认值可覆盖；`edit`：任何已有值一律保留 |
| 控件体系 | brick（表单/选择/日期/单选/复选）+ antd（学校搜索、专业与期刊 AutoComplete） |

## 二、采集

| 对象 | 规则 |
| --- | --- |
| 区块 | 按 `#resume-base-info` / `#resume-apply-info` / `#resume-edu-info` / `#resume-academic-info` / `#resume-work-info` / `#resume-project-info` / `#resume-award-info` / `#resume-portfolio-info` 采集 |
| 记录 | 记录组取 section 直接子 `div`（含 `.form-title__3jtv-`）；单值区块整块视为一条记录 |
| 字段 | `fieldId=baidu:{section}:{recordIndex}:{key}`；标签取 `.brick-field-label` 内第一个非必填标记、非提示的 `span` |
| 定位 | 优先控件 `name`（`school{i}`、`companyName{i}` 等），否则用标签文案在记录内唯一匹配 |
| 值 | 快照不保存用户值，只记录 `occupied` 与 `evidence.controlSignals` |
| 选项 | 采集期**不打开任何弹层**，`options: []`；值域在执行期按真实弹层匹配 |
| 结构 | 每个记录组声明 `addButtonId=baidu:add:{section}`，新增字段 `semanticRole=add_record` |
| 门控 | 「无工作经历/无学术成果/无获奖信息」按文案定位，作为 `semanticRole=record_gate` 字段采集 |
| 保护 | 非空记录写 `baidu:existing_record`；已占用字段写 `baidu:existing_value` |

`create` 模式例外：`性别=男`、`国籍/地区=中国`、`证件类型=身份证` 是挂载默认值（源码 `useEffect` 写入），采集时标记为未占用、允许覆盖；`edit` 模式无此例外。

## 三、映射设计

### 基础信息

| 页面字段 | Web 路径 | 变换 | 失败 |
| --- | --- | --- | --- |
| 姓名 | `basic.fullName` | 直出，maxLength 100 | 超长 → `value_too_long` |
| 性别 | `basic.gender` | 别名：男/女，其他→保密 | 无值 → `missing_confirmed_fact` |
| 国籍/地区 | `basic.nationality` | 别名：中国大陆/中华人民共和国/中国内地→中国 | 字典无候选 → `option_not_found` |
| 移动电话 | `basic.phone` | 需 `^1[3-9]\d{9}$` | 非大陆号 → `unsupported_control` |
| 电子邮箱 | `basic.email` | 直出 | — |
| 目标工作城市 | `basic.targetLocations` | 去「市/省」后与 7 个候选精确匹配 | 无唯一候选 → `option_not_found` |
| 目标职位类别 | `basic.targetPosition` | 字段级别名表（产品/技术/政企/销售/综合） | 未命中 → `no_profile_source` |
| 可面试方式 | 无 | — | `no_profile_source` |
| 预计毕业时间 | `derived.highestGraduation` | 月精度 | 精度不足 → `date_precision_insufficient` |
| 个人照片 | 无 | — | `file_metadata_local_only` |

### 应聘信息（校招 / 实习）

| 页面字段 | Web 路径 | 说明 |
| --- | --- | --- |
| 证件类型 | `basic.idType` | 别名：居民身份证/中国居民身份证→身份证 |
| 证件号码 | `basic.idNumber` | 直出 |
| 招聘信息来源 / 可线下面试城市 / 是否接受调剂 / 可以实习入职时间 / 可以实习的时长 | 无 | `no_profile_source` |

### 教育经历（记录组）

| 页面字段 | Web 路径 | 变换 |
| --- | --- | --- |
| 学校 | `education[].school` | ant-select 搜索后**精确命中**；未命中 → `option_not_found` |
| 起止时间 | `education[].start` / `.end` | 月精度区间；缺一端 → `date_range_incomplete` |
| 学历 | `education[].level` | 别名：硕士→硕士研究生、博士→博士研究生、学士/大学本科→本科、专科→大专、中专/技校/职高→中技（中专/技校/职高） |
| 专业 | `education[].major` | AutoComplete 自由文本 |
| GPA类型 | `education[].gpa` | 仅当资料显式写出满分（`3.8/4.0`）时映射 4分制/5分制，否则 `gpa_category_required` |
| GPA成绩 | `education[].gpa` | 写数值部分；非数值 → `gpa_value_not_page_safe` |
| 成绩排名 | `education[].classRanking`（回退 `majorRanking`） | 别名：前5/前5%→前5% 等 |

页面跨记录校验：存在博士/硕士/MBA 且无本科/大专时整页保存会报错。适配器不补造记录，缺本科时该字段照写，错误在用户保存时暴露。

### 工作经历（记录组，含门控）

| 页面字段 | Web 路径 | 变换 |
| --- | --- | --- |
| 无工作经历（门控） | `work` + `internships` 均为空 | 勾选；结构动作，不计字段成功 |
| 企业名称 | `organization` | work+internships 按开始时间降序合并 |
| 行业类别 | `industry` | 字段级别名表（互联网/软件/通信/电子/金融/教育/咨询等），未命中 → `option_not_found` |
| 起止时间 | `start` / `end` | 月精度 |
| 所在部门 | `department` | 直出 |
| 职位名称 | `role` | 直出 |
| 职位年薪 | 无 | `no_profile_source` |
| 工作地点 | `location.province` | 归一到 36 项省级字典 |
| 工作描述 | `description` | ≤2000，超长 → `value_too_long` |

### 项目经验（记录组，无门控）

| 页面字段 | Web 路径 |
| --- | --- |
| 项目名称 | `projects[].name` |
| 项目职务 | `projects[].role` |
| 起止时间 | `projects[].start` / `.end` |
| 项目描述 | `projects[].description` |
| 项目职责 | `projects[].responsibilities` |

`projects` 为空时该组没有门控可勾选，记录保持空白并标 `missing_confirmed_fact`，需用户补填。

### 学术成果（校招，记录组）

`papers` 为空 → 勾选「无学术成果」。`papers` 非空 → **整组人工**（`上传论文` 为必填，自动化禁止上传），字段标 `file_metadata_local_only`。

### 获奖信息（校招，记录组，含门控）

`awards` 为空 → 勾选「无获奖信息」。非空时：

| 页面字段 | 规则 |
| --- | --- |
| 获奖类型 | 关键词分类：奖学金 / 竞赛·比赛·大赛 / 荣誉·称号·优秀 / 其他 |
| 奖项名称 | 该类型 childList 精确命中则选；未命中则保留分类并选该类型下的「其他」；只有无法归类时才用顶层「其他」+ 自由文本保留原名 |
| 奖项说明 | `awards[].description` |

获奖解析规则：名称命中任一类型候选时以候选所属类型为准（优先于关键词分类）；否则按关键词分类，名称落到该类型的「其他」；分类也无法判断时才用顶层「其他」并把名称写成自由文本。这样不会因为名称不在候选里就把整条奖项降级成「其他」。

### 作品集

`portfolioDesc ← portfolio[0].name`、`portfolioAddress ← portfolio[0].url`；无作品时 `missing_confirmed_fact`。作品集上传 → `file_metadata_local_only`。

## 四、动作状态机

```text
识别页面（create / edit）
  -> 采集快照（不打开任何弹层）
  -> 保护：非空记录整条保护；已占用字段保护（create 模式放行三个默认值）
  -> 门控：工作/学术/获奖为空时勾选对应「无…」复选框
  -> 对缺失记录生成 add_record（上限 5）
  -> 重新采集新增记录
  -> 按记录写入：文本 -> 单选 -> 下拉 -> 搜索下拉 -> 自动完成 -> 月区间
  -> 每个动作前先收弹层，写入后逐字段回读
  -> 失败保持原状并记录 reason
```

顺序约束：

1. 门控先于记录写入；勾选门控后该组记录消失，不再规划该组字段。
2. `add_record` 必须以记录数增长为成功判据；增栏后重新采集再规划。
3. 学校必须先搜索再精确点选；学历、获奖类型等下拉点选后需等待弹层关闭。
4. 自动完成（专业、期刊名）写入后必须主动收弹层，否则会拦截后续点击。
5. 月区间先写开始端，再写结束端；两端都写入后才算该字段成功。
6. 不生成 `save_record`，不点击页脚任何按钮。

日期写入顺序：先直接键入输入框并回读（真实页面合成事件下年份侧栏不可用、面板也无法关闭）；键入无效时才回退到「打开面板 → 侧栏选年 → 点内层月份格」。

## 五、失败作用域矩阵

| 作用域 | 触发 | 处理 |
| --- | --- | --- |
| 字段 | 候选缺失 `option_not_found`、歧义 `ambiguous_option`、回读不一致 `readback_mismatch`、弹层打不开 `popup_not_opened`、弹层关不掉 `popup_not_closed`、超长 `value_too_long` | 保持原值，记录 `failed` |
| 记录 | 记录已有内容（edit 或用户已填） | 整条保护，后续字段 `existing_record_preserved` |
| 记录组 | 增栏后计数未增长 | `record_count_unchanged`，停止该组，不影响其他组 |
| 记录组 | 学术成果需上传论文 | 整组 `file_metadata_local_only` |
| 页面 | URL 命中但结构探针失败 | `site_structure_unavailable`，不降级通用层 |
| 页面 | 存在无法关闭的残留弹层 | 先收弹层重试一次，仍失败则当前动作 `page_popup_blocked` |

硬禁止：`保存`、`取消`、申请须知勾选、附件简历/个人照片/论文/作品集上传、「解析填充并覆盖」。

## 六、Fixture 场景清单

Fixture 必须复现真实结构与行为，不能用静态 HTML 假装成功。

1. 社招骨架：基础信息（文本、单选、brick-select、文件）、教育/工作/项目各一条空记录、作品集、页脚保存与取消、申请须知。
2. brick-select：点击打开 `body > .brick-popup.brick-select-options-popper`，选项 `li.brick-menu-item`，选中后写 `.brick-select-selection-selected[title]` 并关闭弹层；长列表可滚动。
3. ant-select 学校：搜索过滤、虚拟列表、隐藏 `[role=option]` 携带编码、精确命中回读。
4. AutoComplete 专业：自由文本写入并保留重渲染后的值。
5. 月区间：侧栏选年、点 `.brick-content-item` 选月、写入 `YYYY-MM`、面板关闭；点外层 `.item-cell` 必须无效。
6. 增栏：点 `.add-one__afqKP` 后记录数 +1、`name` 重新编号、已有值保留、上限 5。
7. 门控：勾选「无工作经历」后记录与增栏按钮消失，取消后恢复。
8. 错误态：非法手机号失焦后出现 `brick-field-has-error` 与 `.brick-field-hint`。
9. 保护：非空记录整条保护、已占用字段不覆盖。
10. 失败：无候选、歧义候选、增栏计数未增长、弹层打不开。
11. 硬禁止断言：全程 `保存`/`取消`/申请须知/上传点击次数为 0。

## 七、验收顺序

1. Fixture 通过类型检查、采集、映射、写入与逐字段回读。
2. 用户授权真实 Chrome 后，先只写 3 个非敏感字段：姓名、目标工作城市、专业。
3. 三字段通过后扩到教育月区间、学历、学校搜索、工作记录与项目记录。
4. 真实写入验收必须核对扩展版本、运行时版本、简历版本、字段结果与回读值；Fixture 通过不得写成实站已支持。
5. 收尾 `page.reload()` 还原页面，确认未产生任何服务端写入。
