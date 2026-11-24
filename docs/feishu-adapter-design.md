# Feishu ATSX 表单填写适配器设计

更新时间：2026-11-24

## 结论

Feishu 招聘页可以按独立 ATS 适配器接入。已验证范围包括文本、ATSX 普通下拉、学校搜索下拉、年月范围、仅年份日期、“至今”、失败回滚、重复记录增栏和逐字段回读；文件、推荐方式、意向城市、社交账号、保存和提交保持人工。

本轮交付对应插件 `0.1.21`、字段目录 `2026-11-24.6`。

本结论只覆盖影石创新当前 Feishu 校招租户，不代表其他 Feishu 租户或自定义字段已覆盖。

## 真实页面证据

1. 目标页为 `https://arashivision.jobs.feishu.cn/campus/resume/7709359434350725418/apply`，页面标题为“投递简历 - 加入影石创新科技股份有限公司”。
2. 当前表单由 ATSX 组件实现，根结构为 `form.atsx-form`、`.createFormSection-container`、`.atsx-form-item`，页面外层包含 `.resumeEditForm-wrapper` 和 `body.saas-career`。
3. 真实页面采集到 12 个区块：申请信息、附件简历、基本信息、教育经历、工作经历、实习经历、项目经历、作品、获奖、语言能力、自我评价、社交账号。
4. 当前页面采集到 15 个可见字段；空区块通过临时增栏采集控件结构，结束后已逐条删除并恢复到原记录数。
5. 字段行优先使用 `data-cy` 和业务 ID，例如 `education[0].school`、`career[0].company`；不依赖带哈希的 `createFormSection__*` 样式类。
6. 用户提供的失败态 DOM 显示，教育起止时间只提交开始月份时页面进入“请填写完整时间”错误；年份面板实际包含 1900 至 2134 的滚动列表，目标项不保证当前可见。
7. 2026-11-24 真实运行日志显示教育起止时间的字段级原因是 `control_obstructed:span`，不是弹层残留；旧汇总错误地把结果升级为 `page_popup_blocked`，导致后续独立字段全部跳过。
8. 同一轮真实日志中，实习第 1 条的公司、职位、描述均回读成功，但开始年份 `2027` 不在候选中，返回 `period_option_not_found:2027`；旧规则因这一字段失败停止实习增栏，而项目年份可用，所以连续新增了两条。
9. 用户反馈和截图确认获奖时间是 `placeholder="YYYY"` 的年份选择器，弹层按年份网格展示；Web 获奖日期保留完整年月日，Feishu 只能保存到年份。

## 控件事实

| 控件 | 已确认结构 | 执行方式 | 回读信号 |
| --- | --- | --- | --- |
| 文本/多行文本 | `input.atsx-input`、`textarea.atsx-input` | 原生 value setter + input/change + blur | 重新定位后读取 value |
| 普通下拉 | `.atsx-select`、内层 `[role="combobox"]`、portal `.atsx-select-dropdown` | 点击 trigger，选择唯一精确 `[role="option"]` | 选中项显示文本和弹层关闭 |
| 学校搜索下拉 | `.atsx-select-combobox`、`.atsx-select-search__field` | 聚焦搜索框，逐字输入，选择唯一完整校名 | 输入框提交后的显示值 |
| 年月范围 | `.atsx-date-picker-period-month`；Begin/End 各含年份、月份两个可滚动列表 | 目标年月滚入对应列表；多采样点击命中，同一日期结构内的 `span` 不视为页面遮挡；再选开始、结束或“至今” | Begin/End 标签文本 |
| 仅年份 | `.atsx-date-picker` + `placeholder="YYYY"`、`.atsx-calendar-year-panel` | 从确认日期提取四位年份，点击输入框打开年份面板，必要时切换年代并选择精确年份 | 输入框 value 精确等于 `YYYY` |
| 重复记录增栏 | `.createFormSection-addBtn` 或 `.formOperate-addBtn` | 点击后等待记录数精确 +1 | 区块记录数 |
| 文件、静态值、提交 | `input[type="file"]`、只读展示、footer button | 不执行 | 保持人工 |

## 状态与安全边界

1. 平台识别要求 ATSX 表单、Feishu career 容器和字段结构同时存在，不按公司域名单独判断。
2. 下拉只接受唯一精确文本；列表中的 active/aria-selected 候选不能替代用户选择。
3. 年月选择必须等开始月份提交后重新定位结束面板，不能复用已卸载的 panel 节点。
4. “至今”是结束标签中的专用状态，隐藏 input value 不作为成功依据。
5. 文本、下拉和年月均重新解析当前 DOM 回读；同一日期根或日期面板内的装饰/文本 `span` 允许点击目标本身，不升级为页面阻塞。
6. 增栏完成后重新采集、重新规划，再填写新记录。
7. 不读取、记录或提交姓名、手机号、邮箱等真实答案值到日志；原始页面材料只写 `.local/`。
8. 年月目标项必须先在对应年份或月份列表内滚入可视区，再按精确 `data-cy` 点击；不能依赖整页滚动或模糊项。
9. 年月失败后先悬停有值标签唤出真实 `clear` 图标，再逐端清除或恢复原值；未确认回滚时返回 blocked，不把半截日期留作 failed。
10. 控件被外部元素遮挡且回滚成功后只返回字段 `failed`，继续填写其他独立字段；只有可见弹层仍未关闭或回滚无法确认时才进入页面级 `blocked`。
11. Feishu 重复记录只要当前记录已有至少一个字段回读成功，就允许继续增栏；单字段失败或人工值不阻断其他记录，避免一条日期不可用导致整组实习缺失。
12. `placeholder="YYYY"` 的控件按年份处理，从已确认完整日期只截取年份；不把年份补造成月日，也不把 `YYYY` 控件按普通文本写入完整日期。

## 字段映射

| Feishu 标签 | 标准路径 |
| --- | --- |
| 国籍（地区） | `basic.nationality` |
| 学校名称 / 学历 / 专业 | `education[].school` / `level` / `major` |
| 公司名称 / 职位名称 / 描述 | `work[]` 或 `internships[]` 对应字段 |
| 起止时间 | 当前重复组的 `start` / `end`；无结束时间为“至今” |
| 项目名称 / 项目角色 / 项目链接 / 描述 | `projects[]` 对应字段 |
| 作品链接 | `portfolio[].url` |
| 获奖名称 / 获奖时间 | `awards[].name` / `date` |
| 语言 / 精通程度 | `languages[].name` / `proficiency` |
| 自我评价 | `selfEvaluation` |

推荐方式、意向城市、手机号只读展示、社交平台和文件没有足够标准资料事实，保持人工。

## 代码入口

1. `extension/src/platforms/feishu/capture.ts`：识别、区块/记录/字段采集和字段重新定位。
2. `extension/src/platforms/feishu/snapshot.ts`：转换为共享 `PageSnapshot`。
3. `extension/src/platforms/feishu/planner.ts`：年月“至今”与增栏计划。
4. `extension/src/platforms/feishu/controls.ts`：ATSX 写入、弹层关闭、增栏和回读。
5. `fixtures/feishu/application.html`：只复现已确认结构的脱敏 Fixture。
6. `extension/test/feishu.test.ts`：识别、分类、映射和计划单测。
7. `scripts/feishu-flow-smoke.mjs`：浏览器 Fixture 全链路回归。

## 验收记录

1. `npm test` 包含 Feishu 识别、控件分类、字段映射和年月计划用例。
2. `npm run test:feishu` 在脱敏 Fixture 中完成 36 filled、0 failed、7 次增栏，最终弹层 0 个，文件/保存/提交计数均为 0。
3. 真实页面只读采集通过：`detectFeishuPage(document) = true`，12 个区块、15 个可见字段，正文个人值未进入证据文件。
4. 真实页面合成资料烟测通过：临时实习记录完成公司、职位、描述和 `2024-09 / 至今` 回读；临时教育记录完成学校搜索、学历、专业和 `2020-09 / 2024-06` 回读；结束后临时记录已删除。
5. 脱敏 Fixture 新增 1900 至 2134 长年份列表和结束月失败注入；`npm run test:feishu` 除完整链外，确认失败后 Begin/End 均恢复为空白、可见弹层为 0，结果返回 failed 而不是 blocked。
6. 真实运行日志确认一次教育日期失败为 `control_obstructed:span`，字段前序已完成姓名、邮箱、国籍、自我评价、学校、学历和专业。
7. 脱敏 Fixture 新增日期面板内部 `span` 和外部 `span` 两种遮挡：内部遮挡完成日期填写；外部遮挡只返回字段 failed，Runtime 保持 closed 并继续新增和填写后续记录。
8. 新增 3 条 `2027-07 / 2027-11` 实习回归：开始年份不可用时，每条日期保持 failed，但 3 条实习均完成新增，公司、职位和描述均继续填写。
9. 年份 Fixture 将 `2025-06-15` 转换为 `2025`，通过可见年份面板完成选择和回读，弹层残留为 0。

## 未覆盖

1. 其他 Feishu 租户、自定义字段、页面版本和租户级选项字典。
2. 文件上传、推荐方式、意向城市、社交账号和提交后的页面状态。
3. 真实 Chrome 扩展侧栏完整 Session、服务端 Feishu 计划和多类真实简历回归。
4. “没有工作经历”等招聘方业务门控的自动选择和跨租户差异。
