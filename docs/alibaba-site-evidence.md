# Alibaba 校招简历页取证与验收

## 结论

2026-12-07 重写 `extension/src/sites/alibaba/index.ts`（parser `alibaba-atlantis-v2`），并在已授权的真实页面完成字段级验收：**39 个字段中 24 个自动填写并逐字段回读通过，15 个转人工，0 个弹层残留，未点击保存或提交**。旧版只填 3 个字段，且用 `input.value` 判断下拉占用与回读，对 Next.js Select 永远为假。

## 真实页面证据（TaskSpace 23，2026-12-07）

原始取证文件在 `.local/alibaba-live-evidence/2026-12-07/`：`resume-form.html`、`inventory.json`、`select-evidence.json`、`date-edu-panel-full.json`、`portal.js`。脱敏 Fixture 在 `fixtures/alibaba/`。

### 结构

- `.resume-form` 直接子级固定为 `#resumeUpload, #personalInfo, #educationInfo, #experienceInfo, #attachmentUpload, #otherInfo, .resume-footer`。
- 记录卡是嵌套的：外层 `.next-form-item.deep-table-form-field` → `.next-form-item-control` → 内层 `.deep-table-form-field` → `.table-field-items` → `.table-field-layout-tiled` → **每个记录一个 `.table-field-tiled-item`** → `.tiled-item-form` → `div.next-form[role=form]`。
- 字段 ID 前缀 `tfitem_N.` 是**全局计数器**，不是记录序号（教育=1、语言=2、经历=3、论文=4，新增教育卡=5）。记录序号必须按 `.table-field-tiled-item` 的 DOM 顺序计算。
- 增栏按钮在 `.table-field-buttons` 内，文案区分：`添加教育情况` / `添加论文发表信息` / `添加语言能力` / `添加更多项目经历`；新增卡片带 `删除这段经历`。

### 下拉与真实值位置

- 弹层是 `body > div.next-overlay-wrapper`，打开时 `style.display` 非 `none`；单选为 `.next-select-single-menu`，tag 为 `.next-select-tag-menu`，手机区号为 `.next-select-popup-wrap`；选项是 `li[role="option"][title]`。
- **真实值不在 `input.value`**：单选在 `.next-select-values em[title]`，tag 在 `.next-tag-body`，删除用 `.next-tag-close-btn`。`input.value` 选中后仍为 `""`，搜索型在键入期间等于搜索词。
- 单选菜单 class 为 `next-menu-selectable-single`，tag 菜单为 `next-menu-selectable-multiple` 且 `aria-multiselectable=true`；但 `school` 选中第二个候选会**替换**第一个，行为上是单值；`researchField` 会累积。
- 合成 `click()` 可以打开下拉（无需真实指针事件）；合成 `Escape` **不能**关闭，`document.body.click()` 可以可靠关闭所有弹层。
- 远程搜索型（`next-has-search`）：`school` / `major` / `laboratory` / `paper` / `familyCity` / `schoolCity` / `majorCategory`。键入后候选才出现；候选首项可能是**原样输入的回显**（如键入 `清华` 得到 `清华 / 清华大学 / 国立清华大学`）。
- 联动：`major` 依赖 `majorCategory`（未选类别时候选为 0）；`level` 在选中 `paper` 后由页面自动带入并置 `aria-disabled="true"`；`languageRank` 不依赖 `language`。

### 日期（Next Range Picker，YYYY-MM）

- 触发：点击 `.next-range-picker-trigger input[placeholder="起始日期"]`。
- 面板：`.next-range-picker-panel-body > div.next-calendar-panel:nth-child(1|2)`，左=起始、右=结束。
- 年份：点 `.next-calendar-panel-header-full button` 进入年份面板（`div.next-calendar-year[title=YYYY]`，表头显示 `2020-2029`，跨十年用 `.next-calendar-btn-prev-decade` / `.next-calendar-btn-next-decade`），选年后回到月面板。
- 月份：`td.next-calendar-cell[title="M月"]`，点击后对应 trigger 立即写入 `YYYY-MM`，**无需点「确定」**。
- `document.body.click()` 关闭后两端值保留。

### 已取证的静态候选

`nationality`(5)、`tfitem_1.topDegree`(8)、`hasNationalScholarship`(2)、`isExchangeStudent`(2)、`tfitem_4.level`(10)、`isMainAuthor`(4)、`isMainPaper`(2)、`tfitem_2.language`(16)、`tfitem_2.languageRank`(4)、`informationSource`(20)、`tfitem_1.majorCategory`(94)。

### 地区搜索

`familyCity` / `schoolCity` 按路径段匹配：键入 `北京` 得到 `中国-北京-北京`，键入 `北京市` 得到 0 项。因此适配器先按原值搜，无候选时去掉行政后缀再搜，并按路径段唯一命中。

## 适配器设计

| 主题 | 决定 |
| --- | --- |
| 字段 ID | `alibaba:<sectionId>:<DOM id 或 label[for]>`；手机号码输入无 id，固定为 `phone`；日期与复选框用 `label[for]`。 |
| 记录序号 | 按 `.table-field-tiled-item` 的 DOM 顺序，不使用 `tfitem_N`。 |
| 占用与回读 | 文本看 `value`；下拉看 `.next-select-values em` 与 `.next-tag-body`；日期看两个 trigger；复选框看 `checked`。已有值一律保留。 |
| 选项匹配 | 静态下拉在 `plan()` 用已取证候选做**精确或规范化**匹配；远程下拉在 `execute()` 只接受精确或规范化命中。**不使用模糊匹配**（见下）。 |
| 派生字段 | `tfitem_4.level` 标记为 `derived_from_venue`，永不写入。 |
| 用户专属 | 上传、页脚两项声明、禁用身份证号、手机区号一律人工。 |
| 增栏 | `fillCompany` 会用初始快照校验全部 action，`add_record` 也过不了 `actionAllowed`，因此**不自动增栏**；超出页面卡片数的简历记录保持人工。 |
| 弹层关闭 | 统一用 `document.body.click()`，最多 3 次，仍未关闭则 `popup_not_closed`；写入失败或被取消时由 `try/finally` 强制关闭，不跟随 signal。 |
| 候选缺失 | 远程下拉找不到候选时抛 `page_option_not_found`，发生在任何点击之前，字段保持原状；运行时记为 `manual` 并继续，不中止整轮。 |
| 失败回滚 | 文本写入监听 `beforeinput/input/change` 的真实用户编辑并优先保留；回读失败时写回空值并复核，无法确认时返回 `blocked`。下拉与复选框尽力撤销，无法撤销时停在 `blocked`。 |
| 重复 ID | 表单内同一 `id` 出现多次时该行降级为只读，`execute` 返回 `unsafe_or_unavailable_control`。 |
| 预览态 | 保留 `previewFields`：无控件的预览行只登记标签与控件类型，标记 `preview_readonly` 且不读取预览内容。 |

### 为什么不用模糊匹配

`fillActionSchema` 没有 `mappingTier` 字段，且 `fillCompany` 在成功时把原因统一写成 `verified`，模糊命中无法与精确命中分开统计。为满足「模糊命中不得并入精确成功率」，本站适配器直接拒绝模糊命中，原因记为 `fuzzy_match_rejected`。代价是 `大学本科 → 本科`、`第一作者 → 一作/共一` 这类同义写法转人工。

## 实站验收（2026-12-07）

用 esbuild 打包适配器后注入真实页面，`capture → plan → execute → verify` 全链路跑通：

- 识别：39 字段（另有 2 个上传占位与 2 个声明行），4 个重复组（education / papers / languages / internships，各 1 条）。
- 计划：24 个 action，15 个 manual。
- 执行：**24/24 `filled` 且 `verify()` 通过**，0 个弹层残留。
- 回读抽样：姓名 `TEST_NAME`、国家/地区 `中国大陆`、手机 `13800000000`、学校所在城市 `中国-北京-北京`、学历 `本科`、学校 `清华大学`、专业类别 `计算机类`、专业 `计算机科学与技术`、研究方向 `机器学习`、会议/期刊 `CVPR（IEEE/CVF…）`、等级 `CCF-A`（页面派生且 `aria-disabled=true`）、语言 `英语`、语言等级 `熟练`、教育时间 `2022-09 / 2026-06`、经历时间 `2025-07 / 空` + `至今` 勾选。
- 页脚两项声明保持未勾选；未上传、未保存、未提交。验收后 `page.reload()` 复核：全部值清空、标签清空、仅保留默认 `+86` 区号、4 张原始卡片、0 个弹层。

## 回归测试

`extension/test/alibaba.test.ts` 5 个用例全部通过，其中 DOM 用例基于 `fixtures/alibaba/`（由真实 outerHTML 结论生成的脱敏 Fixture，含弹层、tag、日期面板和派生字段的行为模拟）。另有手动回归脚本 `fixtures/alibaba/smoke.mjs`（ego-browser 隔离空间），断言 maxlength 保护、逐字段回读、占用保留、手填保护、失败回滚、取消回滚、重复 ID 拒绝、预览态不泄漏页面值，以及 0 次不安全点击与 0 次提交：

1. 计划只映射已确认资料，保留占用、派生与用户专属控件。
2. 拒绝错站点、缺资料、候选缺失与非法日期区间。
3. 静态下拉只接受精确与规范化命中，模糊命中不写入。
4. 脱敏 DOM：识别记录卡、24 个字段写入回读、二次执行返回 `existing_value_preserved`。
5. 只认精确 origin 与路径。

## 已知限制

1. 不自动增栏；页面只有 1 张教育卡时，第 2 条教育经历保持人工。
2. `家庭所在城市`、`实验室`、`是否获得国家奖学金`、`该学历是否为交换生`、`Github`、`大赛经历`、`奖励与荣誉`、`招聘信息来源`、`是否为主会论文` 在 Web 简历中没有对应事实，一律 `missing_confirmed_fact`。
3. 手机区号固定保留页面默认 `+86`；非 `+86` 号码整体转人工。
4. 「实习/项目经历」区块按标签（公司或组织名称 / 职位或职责 / 工作描述）映射到 `internships[]`；只有项目经历、没有实习经历时该区块保持人工。
5. 远程搜索型下拉会把「原样输入的回显」当作合法候选（它与资料值完全一致），写入的是用户自己的值，不是页面规范名。
