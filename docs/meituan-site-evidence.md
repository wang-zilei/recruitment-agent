# 美团校招简历页取证与适配设计

取证日期：2026-12-08

目标页面：`https://zhaopin.meituan.com/web/personal-center/resume-detail?type=campus&mode=edit`

当前结论：`meituan-mtd-v1` 已实现；简历编辑页与投递确认页均注册专用路由。Fixture、隔离世界桥接和真实 Chrome 控件级回读通过。仍未使用真实确认简历完成最终字段验收，因此不把本轮写成完整实站支持。

## 结论

1. 美团校招简历页应作为独立公司站点接入，不能交给通用层。页面是 React + MobX + MTD React，地址匹配后若结构不符必须停止。
2. 当前只支持 `type=campus&mode=edit`。`mode=view` 是只读预览；社招简历字段和状态不同，不在本轮范围。
3. 页面没有“保存当前记录”。新增、删除和字段修改只更新 MobX 内存状态；页尾“保存”才校验全部表单并调用一次 `POST /api/official/resume/save`。适配器只允许 `add_record`，禁止生成 `save_record`，也不点击页尾保存、隐私勾选、上传或最终提交。
4. 后台值域大量使用代码值，且学校、学院、专业、公司都是远程精确搜索。不能把资料原文直接写入，也不能用模糊匹配制造目标。
5. 教育经历有页面必填但 Web 无来源的“实验室等级/实验室”，工作与语言水平也各有无法无损转换的枚举。此类字段保持人工，不能阻断其他字段和其他记录组。

## 取证边界

| 级别 | 已确认证据 | 可据此做什么 | 不能据此宣称什么 |
| --- | --- | --- | --- |
| 实站只读 | 登录态页面、编辑态与预览态、11 个模块、现有重复记录的字段/控件/占用状态 | 路由、DOM 归属、字段缺口、记录结构 | 全字段写入已兼容 |
| 源码 | `entry-main-9361c032.js`、`bundle-app_src_bootstrap_tsx-47c28d03.js` 及其 sourcemap 含原始 `sourcesContent` | 提交字段、值域、必填、长度、联动、保存接口 | sourcemap 可替代真实页面验收 |
| 控件实测 | 远程下拉同值选择、月份面板同值选择、临时竞赛二级级联选择及回读；操作后 reload 还原 | 控件触发、弹层归属、回读位置、关闭信号 | 真实确认简历的多记录全量写入已通过 |
| 适配器实测 | 授权编辑页使用脱敏合成资料新增 9 条记录并完成 41/41 字段写入与回读；保存 0、隐私勾选 0、残留弹层 0；reload 后还原 | 证明 MTD 写入和联动链路可运行 | 不替代真实确认简历最终验收 |
| 待实测 | 真实确认简历全字段、校验失败态、社招页、文件上传 | 后续验收 | 当前不得写成全部场景已支持 |

## 投递页日志复盘

真实运行日志显示用户实际进入的是 `/web/delivery-confirm`，不是简历编辑页。

| 项 | 修复前 | 根因 | 修复后 |
| --- | --- | --- | --- |
| 路由 | `generic / ark-server-v1` | 专用路由只注册 `/web/personal-center/resume-detail` | 新增 `/web/delivery-confirm` 专用路由 |
| 结果 | 27 个字段中 0–2 个写入 | 通用层无法可靠识别 MTD 字段和依赖 | 复用美团适配器采集简历模块 |
| 新记录下拉 | 可能无法打开或提交 | 内容脚本隔离世界看不到页面 React 属性 | 后台用 `scripting.executeScript(world=MAIN)` 执行白名单组件动作 |
| 结构联动 | 学院、专业、英语考试可能缺失 | 字段写入后没有立即重采集 | `refreshAfterWrite` 每字段重采集和重规划 |

修复前日志中的主要人工原因是 14 个 `unknown_field`、7 个 `user_only_control`、3 个 `missing_confirmed_fact`；这些不是资料缺失，而是路由和控件能力没有命中。

## 四字段复验与修复

用户第二轮实站反馈学院、导师、成绩排名和职位名称未填写。根因与修复如下。

| 字段 | 根因 | 修复 |
| --- | --- | --- |
| 学院名称 | 适配器读取了不存在的 `education[].collegeName`，真实资料字段为 `education[].college` | 改用 `college`；页面候选允许字段级受控模糊匹配，并记录 `mappingTier/score/margin` |
| 导师 | 读取了不存在的 `education[].mentor` | 改用 `education[].tutorName` |
| 成绩排名 | 页面只提供 5/10/20/30/40/50% 七档；Web 还可能保存前 1/3/15% | 按数值向上归并到包含该排名的页面档位，不反向猜测；记录为 `normalized` |
| 职位名称 | 读取了不存在的 `work[].position` / `internships[].position` | 改用对应记录的 `role` |

学院模糊匹配只在候选唯一、得分不低于 0.8、冠亚差不低于 0.08 时启用。精确命中和模糊命中分别记录，不能合并统计。

2026-12-09 真实投递页复验：使用当前脱敏确认资料裁剪为 1 条教育、1 条工作、1 条实习，共 35 个动作全部写入并回读；学院、导师、成绩排名和两条职位名称均通过，保存点击 0，残留弹层 0，结束后 reload 还原。

取证时未把姓名、手机号、邮箱、证件号、学校、公司或经历正文写入仓库；结论只记录结构和布尔占用状态。

## 页面与路由

### 精确范围

| 项 | 值 |
| --- | --- |
| Origin | `https://zhaopin.meituan.com` |
| Path | `/web/personal-center/resume-detail` |
| 初始参数 | `type=campus&mode=edit` |
| 编辑根节点 | `.page_resume_detail_mode_edit .resume_detail_edit` |
| 结构探针 | `.base_info_edit` 与至少 4 个 `.model_edit` 同时存在 |
| 专用路径失败 | `site_structure_unavailable`，不得降级通用层 |

路由注册应按 origin + pathname 匹配，`detect()` 再校验 campus/edit 参数、编辑根节点和模块结构。`mode=view`、`type=social` 以及结构缺失均返回未就绪。

### 模块

| 模块 | 容器 | 记录模型 | 当前实站记录数 |
| --- | --- | --- | ---: |
| 简历附件 | `.upload_resume_edit.model_edit` | 非填写字段 | 1 |
| 基础信息 | `.base_info_edit` | 单记录 | 1 |
| 教育经历 | `.edu_experience_edit.model_edit` | `.model_list` 重复记录 | 2 |
| 语言水平 | `.language_standard_edit.model_edit` | `.model_list` 重复记录 | 1 |
| 工作/实习经历 | `.work_experience_edit.model_edit` | `.model_list` 重复记录 | 4 |
| 项目经历 | `.project_experience_edit.model_edit` | `.model_list` 重复记录 | 0 |
| 校园经历 | `.campus_experience_edit.model_edit` | `.model_list` 重复记录 | 1 |
| 荣誉 | `.honor_edit.model_edit` | `.model_list` 重复记录 | 8 |
| 证书 | `.certificate_edit.model_edit` | `.model_list` 重复记录 | 2 |
| 论文 | `.paper_edit.model_edit` | `.model_list` 重复记录 | 0 |
| 竞赛 | `.competition_edit.model_edit` | `.model_list` 重复记录 | 0 |
| 作品集 | `.upload_sample_reel_edit.model_edit` | 文件上传，不填写 | 0 |

模块标题为 `.model_title` 的首个文本节点；提示文案在子 `span` 中，不能把提示一并当作字段标签。记录顺序只使用 `.model_list` 在模块内的 DOM 顺序；`renderId` 是随机 React key，不是提交 ID，也不是记录身份。

### 页面状态目录

| 状态 | 关键 DOM | 已确认行为 | 证据 |
| --- | --- | --- | --- |
| 无简历/首次进入 | `resume/getCommonField` 返回空教育或语言时，页面自动补一条空白 `.model_list` | 教育、语言至少保留一条；其他经历组可为 0 条并显示 `.list_add` | 源码 |
| 已保存预览 | `?type=campus&mode=view`，模块为 `.model_view` | 无编辑输入；页面提供“编辑简历”按钮 | 实站只读 |
| 已保存后编辑 | `?type=campus&mode=edit`，根节点 `.resume_detail_edit` | 已有值按记录渲染；修改只进入 MobX store，不自动请求保存 | 实站 + 源码 |
| 新增空白记录 | 点击模块 `.list_add` 后新增 `.model_list` | 记录数立即增长；无分记录保存按钮；可继续填写下一条 | 实站临时新增 |
| 学校/学院/专业门控 | 未选学校时学院禁用；未选学院时专业禁用；选学校会清空学院和专业 | 必须按依赖重新定位，不能并行写三个下拉 | 源码 + DOM |
| 英语门控 | 语言代码为 `English` 时显示考试和分数 | 非英语不生成考试/分数动作 | 源码 + DOM |
| “至今”门控 | 勾选 `.mtd-checkbox` 后结束日期输入禁用 | 回读必须同时检查 `checked` 和结束输入禁用态 | 源码 + DOM |
| 校验失败 | 页尾保存触发全局校验，字段增加 `has-error`，文案在 `.mtd-form-item-explain` | 首版不自动触发页尾保存，因此该状态只作实现约束，尚未实站触发 | 源码 |
| 未保存刷新 | 页面没有自动保存 | 未点击页尾保存时 reload 会丢弃本轮改动；验收结束可用 reload 还原 | 源码 + 实测 |

## 源码数据契约

页面读取顺序为 `resume/isExist -> resume/get 或 resume/getCommonField`；编辑保存一次提交完整 `resumeVo`。核心字段如下。

| 区块 | 提交字段 | 说明 |
| --- | --- | --- |
| 基础信息 | `name`、`gender`、`genderName`、`phone`、`interCode`、`email`、`identificationType`、`identificationTypeCode`、`identificationNo`、`cityName`、`cityId` | 手机区号和号码在简历页禁用，由账号设置维护 |
| 教育 | `school`、`schoolCode`、`collegeName`、`collegeCode`、`major`、`majorCode`、`degreeName`、`degree`、`startDate`、`endDate`、`scoreRankingName`、`scoreRanking`、`fullTimeStatus`、`labLevelName`、`labLevel`、`laboratory`、`mentor`、`researchDirection` | 日期提交时间戳，前端显示 `YYYY/MM` |
| 语言 | `languageName`、`language`、`levelName`、`level`、`examinationName`、`examinationId`、`score` | 校招英语记录才显示考试和分数 |
| 工作/实习 | `companyName`、`companyId`、`department`、`position`、`workTypeName`、`workType`、`startDate`、`endDate`、`workDescription` | 结束时间“至今”提交固定时间戳 `253370736000000` |
| 项目 | `projectName`、`projectPosition`、`startDate`、`endDate`、`projectUrl`、`projectDescription` | 无独立公司字段 |
| 校园经历 | `experienceName`、`role`、`startDate`、`endDate`、`experienceDescription` | 无独立组织字段 |
| 荣誉 | `honorName`、`honorDesc` | 纯文本 |
| 证书 | `name` | 只保存名称 |
| 论文 | `thesisName`、`thesisLevelName`、`thesisLevelCode`、`authorOrderName`、`authorOrderCode`、`influenceFactor`、`thesisUrl` | 无发表日期字段 |
| 竞赛 | `competitionName`、`competitionCode`、`awardName`、`awardCode` | 二级级联，提交父级比赛和子级奖项代码 |

保存接口：

- `POST /api/official/resume/save`
- payload 包含完整 `resumeVo`、`resumeUnionId`、`formatResumeKey`、`updateTime`、`source=campus`
- 保存前执行所有 Form 的 `validateFields()`、隐私勾选检查和校招第一学历检查
- 任一校验失败时错误字段带 `has-error`，错误文案在 `.mtd-form-item-explain`

## 控件协议

| 控件 | 触发节点 | 弹层/候选项 | 写入与回读 |
| --- | --- | --- | --- |
| 文本 | `.mtd-form-item-wrapper .mtd-input input` | 无 | 原生 setter 写值，派发 `input` 和 `change`，按同一输入节点 `value` 回读 |
| 多行文本 | `.mtd-input-textarea textarea` | 无 | 同上，写入后检查长度上限；禁止超长截断 |
| 下拉/远程搜索 | `.mtd-select` 内 `.mtd-select-filter` | 挂到 `body` 的 `.mtd-select-popup-wrapper > .mtd-select-popup`；候选为 `li.mtd-select-item[role=tab]` | 选中值在 `.mtd-select-filter-label[title]`；搜索输入 `input.value` 只代表查询词，不能当作已选值 |
| 年月 | `.mtd-date-picker input` | 挂到 `body` 的 `.mtd-datepicker-pop-wrapper` | 年按钮 `.mtd-month-calendar-year-btn`；月份 `.mtd-month-panel-list-data`；年份 `.mtd-year-panel-list-data`；月份点击后自动关闭；按输入框 `YYYY/MM` 回读 |
| 复选框 | `label.mtd-checkbox > input.mtd-checkbox-input` | 无 | 检查 `input.checked` 与 `.mtd-checkbox-checked`；“至今”勾选后结束日期输入禁用 |
| 二级级联 | `.mtd-cascader` 内 `.mtd-select-filter` | `.mtd-cascader-popup-wrapper`；菜单 `.mtd-cascader-menu`；项 `.mtd-cascader-menu-item` | 先 hover 父项展开下一菜单，再点叶子；回读 `.mtd-select-filter-label` 的 `title` |
| 增栏 | 模块内 `.list_add` | 无 | 点击后等待 `.model_list` 数量增加；成功不计入字段成功数，必须重新采集和重规划 |
| 删除 | `.delete-list` | 无 | 不自动执行删除 |
| 页尾保存 | `.resume_detail-footer .save_btn` | 无 | 禁止自动执行 |
| 隐私勾选 | 页尾 `.mtd-checkbox` | 无 | 禁止自动执行 |

所有弹层使用 `try/finally` 清理。候选缺失、搜索失败或被取消时也必须关闭当前弹层；关闭后再次检查可见弹层数量为 0。

## 字段映射

### 基础信息

| 页面字段 | Web 来源 | 规则 |
| --- | --- | --- |
| 姓名 | `basic.fullName` | 必填，最多 50；已有值保留 |
| 性别 | `basic.gender` | `男/女` 精确映射；其他值保持人工 |
| 手机号码/区号 | 账号字段 | 页面禁用，不读取、不写入 |
| 邮箱 | `basic.email` | 必填，最多 200，通过页面邮箱正则；已有值保留 |
| 证件类型 | `basic.idType` | 字段级别名映射；先写类型并回读，再决定能否写号码 |
| 证件号码 | `basic.idNumber` | 仅在证件类型已成功匹配且页面未禁用时填写；`以上都不是/NOTA` 不写号码 |
| 当前居住城市 | `basic.currentLocation.city` | 远程城市搜索，名称精确或既定行政区后缀归一后唯一命中；否则人工 |
| 个人照片 | 无 | 上传控件，保持原状 |

### 教育经历

| 页面字段 | Web 来源 | 规则 |
| --- | --- | --- |
| 学校名称 | `education[].school` | 必填；远程搜索，先输入再等待候选，按学校名称唯一精确命中 |
| 学院名称 | `education[].college` | 必填；依赖学校 code；选择学校后重新查找当前记录，再精确搜索 |
| 专业名称 | `education[].major` | 必填；依赖学校/学院 code；选择学院后重新查找当前记录，再精确搜索 |
| 学历 | `education[].level` | 必填；显式别名：博士→博士研究生、硕士→硕士研究生、本科→大学本科、专科→大学专科、高中/中专→高中/中专 |
| 在校时间 | `education[].start`、`education[].end` | 必填，年月精度；只有年份时人工；完整日期可截到年月；`至今` 在页面无对应控件，保持人工 |
| 成绩排名 | `education[].classRanking`；旧资料可使用已确认的 `education[].ranking` | 字段级别名映射到页面七档；前 1%/前 3%/前 15% 无页面同义项时保持人工 |
| 是否全日制 | `education[].studyMode` | 仅 `全日制统招/全日制非统招 → 是`，`非全日制 → 否`；`海外留学生/其他` 不推断 |
| 实验室 | 无 | 页面必填；Web 无来源，保持人工，不得填写“无” |
| 导师 | `education[].tutorName` | 直接填写；缺失时人工，不自动补“无” |
| 研究方向 | `education[].researchDirection` | 可选，直接填写 |

### 语言水平

| 页面字段 | Web 来源 | 规则 |
| --- | --- | --- |
| 语言类型 | `languages[].name` | 页面代码值，如 `English`、`Japanese`；按已确认名称精确映射并允许既定中文别名 |
| 语言水平 | `languages[].proficiency` | 只启用语义明确的字段级别名；无法确定 Web 档位与页面五档的对应时保持人工 |
| 语言考试 | `languages[].certificate` | 仅英语显示且必填；`CET-4/CET-6/TEM-4/TEM-8/TOEFL/IELTS/GRE/其他` 精确映射 |
| 考试分数 | `languages[].score` | 仅英语显示且必填；页面要求数字，格式不符时人工 |

建议首版仅自动映射 `母语 → 母语／双语`。`精通/熟练/良好/一般` 与页面 `无障碍商务沟通/商务会话/日常会话/入门` 的对应关系需要产品确认后再启用，不能按排序猜测。

### 工作/实习经历

平台只有一个混合经历组，适配器在本地合并 `internships` 和 `work`，但页面 `canonicalGroup` 仍登记为 `work`。

| 页面字段 | Web 来源 | 规则 |
| --- | --- | --- |
| 公司名称 | `internships[].organization` 或 `work[].organization` | 必填；远程公司搜索，必须唯一精确命中标准公司；未命中保持人工 |
| 部门名称 | 对应记录的 `department` | 可选，最多 100 |
| 职位名称 | 对应记录的 `role` | 必填，最多 20；源值超长时人工，禁止截断 |
| 工作类型 | 记录所属组 | `internships → 实习`，`work → 正式`；页面代码分别为 `2/1` |
| 在职时间 | 对应记录的 `start/end` | 年月精度；`end=至今` 时勾选“至今”；空结束值不等同“至今”，保持人工 |
| 工作描述 | `description` 与 `achievements` | 非空内容按固定标题拼接，总长不得超过 2000；不得改写事实 |

合并顺序固定为开始时间倒序、同日期再按类型和记录 ID 排序。该顺序只用于生成计划；已有记录仍按“身份匹配优先、空记录顺序兜底”处理。

### 项目与校园经历

| 页面区块 | 页面字段与 Web 来源 | 规则 |
| --- | --- | --- |
| 项目经历 | `projectName ← projects[].name`；`projectPosition ← projects[].role`；日期 ← `start/end`；`projectUrl ← url`；`projectDescription ← description/responsibilities/achievements` | 名称、角色和日期必填；空结束值不等同“至今”；描述拼接不超过 2000；链接不超过 1000 |
| 校园经历 | `experienceName ← campusActivities[].name`；`role ← role`；日期 ← `start/end`；`experienceDescription ← description/achievements` | `name` 缺失时才使用 `organization`；不把两者机械拼接；描述拼接不超过 2000；`至今` 可勾选 |

### 荣誉、证书、论文、竞赛

| 页面区块 | Web 来源 | 规则 |
| --- | --- | --- |
| 荣誉 | `awards[]` 中非竞赛奖项 | `honorName ← name`，`honorDesc ← description`；奖项类型不作页面字段 |
| 证书 | `certificates[]` | 只映射 `name`；编号、机构、日期等没有页面字段 |
| 论文 | `papers[]` | 标题、发表渠道、作者顺序精确映射；渠道必须命中 346 项值域；影响因子和论文链接没有 Web 来源时人工 |
| 竞赛 | `awards[]` 中 `type=竞赛奖项` | 仅当能从确认名称中唯一拆出比赛父项和奖项子项时选择；否则记录 `option_not_found` 并保持人工 |

论文作者顺序只映射：第一作者→一作、第二作者→二作、第三作者→三作。通讯作者、共同第一作者和其他名次保持人工。

竞赛不得使用通用模糊匹配。允许的候选缩小方式是：比赛父项名称唯一精确命中，奖项后缀唯一命中；任一条件不满足即人工。

## 记录对齐与状态机

### 多记录原则

页面没有分记录保存，状态链为：

`采集当前记录 -> 识别已有记录身份 -> 填写空白记录 -> 点击当前模块 .list_add -> 等待记录数增长 -> 重新采集 -> 下一条`

不得把平安的 `save_record` 状态机复制到美团。美团新增后立即出现空白 `.model_list`，记录只有在用户手动点击页尾保存后才持久化。

### 记录身份

已有记录默认保护。适配器只在本地计算记录指纹，指纹不进入 `PageSnapshot`、模型或日志。

| 区块 | 指纹字段 |
| --- | --- |
| 教育 | 学校 + 学历 |
| 工作/实习 | 公司 + 职位 |
| 项目 | 项目名称 |
| 校园经历 | 经历名称 + 角色 |
| 荣誉 | 荣誉名称 |
| 证书 | 证书名称 |
| 论文 | 论文名称 |
| 竞赛 | 比赛名称 + 奖项名称 |

判定规则：

1. 已有记录指纹与唯一 Web 记录精确一致时，视为已存在并保留。
2. 已有记录指纹不唯一或无法匹配时，整条记录保护并记 `record_identity_unresolved`。
3. 空白记录按 Web 未匹配记录顺序填充。
4. 当 Web 记录数大于已存在和空白记录总数时，才生成 `add_record`。
5. 增栏后旧节点失效，必须重新采集；任何失败动作不得被重新排入队列。

### 组依赖

1. 学校成功后，等待学院选择启用；学院成功后，等待专业选择启用。
2. 工作/实习先选公司，再选工作类型。
3. 语言先选英语，再显示考试和分数。
4. 竞赛先展开父菜单，再选择子项。
5. 实验室等级选择“无”后，实验室文本禁用；但 Web 无实验室等级来源，首版仍保持人工。

## 失败作用域

| 作用域 | 示例 | 处理 |
| --- | --- | --- |
| 字段 | 远程候选无唯一精确命中、日期精度不足、源值超过长度、枚举无语义同义项 | 该字段 manual，页面原值保持；继续其他字段 |
| 记录 | 已有记录身份无法唯一匹配、学校/学院/专业依赖断裂 | 仅保护当前记录；其他记录继续 |
| 记录组 | `.list_add` 缺失、点击后记录数不增长、重复身份冲突 | 仅阻断当前 `groupId`；其他独立模块继续 |
| 整页 | 路由变化、编辑根节点消失、弹层无法关闭且无法回滚 | `site_write_failed` 或 `site_write_blocked`，停止本轮 |

“实验室等级缺失”属于字段缺口，不得升级为整页失败；“某一条工作经历公司未命中”不得阻断教育、项目、荣誉和证书。

## 实现落点

已新增或修改：

| 文件 | 变更 |
| --- | --- |
| `packages/contracts/src/index.ts` | `platformIds` 增加 `meituan`；增加 `mtd` 控件适配器标识并重生成 JSON Schema |
| `extension/src/sites/site-adapter.ts` | `SiteAdapter.platform` 增加 `meituan` |
| `extension/src/sites/index.ts` | 注册 `https://zhaopin.meituan.com/web/personal-center/resume-detail` |
| `extension/src/sites/meituan/index.ts` | 已实现 `detect/capture/plan/execute/verify/dispose`，parser 为 `meituan-mtd-v1` |
| `fixtures/meituan/application.html` | 脱敏复现基础信息、教育、语言、工作、项目、荣誉、证书、论文、竞赛和增栏 |
| `fixtures/meituan/smoke.mjs` | 浏览器级字段写入、弹层关闭、增栏和回读 |
| `extension/test/meituan.test.ts` | 映射、重复记录、失败隔离和禁止操作单测 |
| `docs/verification-results.md` | 实现后追加 Fixture 与真实 Chrome 两级证据 |

运行时新增站点能力 `refreshAfterWrite`：美团每完成一个字段写入就重新采集和规划，用于展开学院、专业、英语考试和“至今”等依赖控件。该能力不改变其他站点原有的增栏后重采集逻辑。

适配器内部建议拆分：

1. `sections`：字段、来源、控件类型、必填、长度和别名。
2. `capture`：只输出结构化字段、`occupied` 和候选，不输出已有值。
3. `localRecords`：保存本地记录指纹，只在适配器内做记录对齐。
4. `plan`：按组生成字段动作和 `add_record`，生成 manual 列表。
5. `execute`：文本、远程下拉、年月、复选框、级联五类写入器，统一 `try/finally` 清理弹层。
6. `verify`：按当前 DOM 重新定位字段后回读，不复用旧节点。

## Fixture 与验收

### Fixture 场景

1. 基础信息含禁用手机号、已有邮箱、证件类型联动和远程城市。
2. 教育两条记录：一条已有、一条空白；学校→学院→专业联动；实验室等级“无”时禁用文本。
3. 英语语言自动显示考试和分数；非英语不显示。
4. 工作与实习混合，含正式、实习和“至今”。
5. 项目从 0 条开始连续新增两条。
6. 荣誉多条、证书、论文值域和竞赛二级级联。
7. 已有记录指纹唯一、重复、无法匹配三种状态。
8. 某工作记录公司无候选，但教育和项目继续。
9. 增栏按钮点击后计数不变、候选缺失后弹层残留、字段回读不一致。
10. 页尾保存、隐私勾选、上传和最终提交点击次数必须为 0。

### 两级验收

| 级别 | 通过标准 | 能否宣称实站可用 |
| --- | --- | --- |
| Fixture | 控件行为、弹层关闭、增栏重采集、失败隔离和逐字段回读通过 | 否 |
| 真实 Chrome 控件级 | 脱敏合成资料新增 9 条记录，41/41 字段写入并回读通过；保存 0、隐私勾选 0；结束后 reload 还原 | 控件级证据，不等于最终支持 |
| 真实 Chrome 完整验收 | 使用真实确认简历，在字段级验收中输出 `filled/manual/failed`；已有值保留；多记录增栏；页尾保存点击 0；结束后 reload 还原 | 是 |

首轮真实验收顺序：

1. 基础信息中的姓名、邮箱、证件类型和城市。
2. 一张教育卡：学校、学历、起止年月、导师；学院和专业作为联动子步骤。
3. 一条工作经历：公司、职位、工作类型、日期和描述。
4. 项目增栏两条，确认重采集和第二条绑定。
5. 语言、荣誉、证书、论文、竞赛逐组扩展。
6. 统计不得把 `add_record` 计入字段成功数；模糊命中不得计入精确成功率。

## 当前不做

1. 不自动勾选隐私政策、不点击页尾保存、不上传简历/照片/作品集、不点击投递或最终提交。
2. 不填写 Web 无事实来源的实验室等级、实验室、影响因子等必填项。
3. 不把社招简历、预览态或未知美团租户宣称为已支持。
4. 不从参考资料猜公司、学校、学院、专业或竞赛代码；候选不唯一时保持人工。
