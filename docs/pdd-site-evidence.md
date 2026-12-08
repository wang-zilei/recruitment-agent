# 拼多多简历页真实 DOM 取证（2026-12-09）

## 一句话结论

已在用户登录态的真实 Chrome 中完成初始 / 编辑 / 新增 / 校验失败 / 已保存 / 门控 / 删除七种状态的 DOM 取证；除一条受控的「教育记录新增后立即删除」外没有产生任何服务端写入，页面已还原。

## 1. 取证环境

| 项 | 值 |
| --- | --- |
| 页面 | `https://careers.pddglobalhr.com/campus/personal-center/resume-detail` |
| 账号状态 | 已登录，手机号 `198****9075`，邮箱未设置 |
| 初始简历 | 全空：基本信息只有手机号，无教育/语言/证书/社交/自我评价记录 |
| 原始证据 | `.local/pdd/`（bundle、`dom/*.json`），不入库 |
| 写入记录 | 仅 `education/add` + `education/delete` 各一次，已验证列表回到空 |

## 2. 控件体系判定

| 区块 | 控件体系 | 值节点 | 回读方式 |
| --- | --- | --- | --- |
| 基本信息 | antd v4（`ant-form-item` / `ant-select` / `ant-calendar-picker`）+ rocket-select | `.ant-select-selection-selected-value[title]`、input.value | 见下表 |
| 教育经历 | antd v4 + rocket-select | 同上 | 同上 |
| 语言能力 | rocket 组件（`rocket-form-field-item`）+ rocket-select | `.rocket-select-selection-item` | title 或首个内层 div |
| 个人证书 | rocket 组件 + `rocket-input` | input.value | |
| 社交账号 | antd v4 | input.value | |
| 自我评价 | antd v4 | textarea.value | |

**关键结论：同一页面混用两套表单骨架**。`#certificate` 与 `#language` 用 `.rocket-form-field-item`，其余用 `.ant-form-item`。定位字段必须同时支持两种行结构。

## 3. 稳定锚点

| 锚点 | 形式 | 说明 |
| --- | --- | --- |
| 区块 | `#basic` `#certificate` `#education` `#language` `#selfAssessment` `#account` `#resume` `#workFile` | 页面写死，不随构建变化 |
| 记录根 | 列表容器内含 `[class*="wrapper-education-experience_title"]` 的直接子节点 | 六个区块共用同一 CSS 模块类名前缀，**不能按区块类名区分** |
| 记录标题 | `教育经历1` / `语言能力1` / `证书1` / `社交账号1` | 序号从 1 开始 |
| 记录 guid | `span#<list>_<index>_guid[value]`（展示态） | 已保存记录的稳定身份 |
| 文本字段 | `#<list>_<index>_<field>` | 如 `#resumeEducationInfoList_0_speciality` |
| 选择字段 | 无 id，按行内 label 文案定位 | label 去「：」后精确匹配 |

`wrapper-education-experience_*` 的 hash 后缀会随构建变化，**只能做前缀匹配**。

## 4. 各状态 DOM

### 4.1 初始展示态

- 基本信息：标题行右侧 `[class*="index_edit"]`（编辑）；字段行渲染为 label + `.ant-form-item-children` 文本。
- 教育/证书/社交/语言：只有标题与 `[class*="addBtn"]` 按钮（`ant-btn` 或 `rocket-btn`）。
- 自我评价：表单 `display:none`，只显示「添加自我评价」按钮。**隐藏表单里的标题会被误判为已有记录，必须按可见性过滤。**

### 4.2 基本信息编辑态

标题行按钮切换为 `[class*="index_cancel"]`（取消）+ `[class*="index_save"]`（保存）。17 个字段行实测：

| label | 控件 | disabled |
| --- | --- | --- |
| 姓名 | `input#name.ant-input` | 否 |
| 性别 | `div#gender.ant-radio-group`（男/女） | 否 |
| 民族 | `.ant-select` | 否 |
| 出生年月 | `span#birth.ant-calendar-picker` + `input.ant-calendar-picker-input` | 否 |
| 手机号码 | `input#areaCode`（rocket-select）+ `input#phone` | **是（两者都 disabled）** |
| 证件类型 | `.ant-select` | 否 |
| 证件号码 | `input#cardNo` | 否 |
| 毕业学校 | `input#graduateSchool.rocket-select-selection-search-input` | 否 |
| 毕业学院 / 毕业学校专业 | `input#graduateCollege` / `input#speciality` | 否 |
| 最高学历 | `.ant-select` | 否 |
| 奖学金类型 | `.ant-select`（可搜索） | 否 |
| 邮箱 | `input#email` | 否（本账号 `canEditEmail=true`） |
| 微信号 | `input#webChat` | 否 |
| 现家庭住址 | `span.index_cascader > .ant-select` | 否 |
| 评奖评优 / 发表论文 | `textarea#awards` / `textarea#theoryPublish` | 否，**本页面非必填** |

### 4.3 教育记录新增态

- 结构：`list > form.ant-form > div` = 记录根 → `[class*="_title__"]` + `[class*="_context__"]`（`context-form` + `saveBtn`）。
- 按钮：`span` 文本「取消」「保存」，保存带 `[class*="wrapper-education-experience_save"]`。
- 字段 id 实测：`resumeEducationInfoList_0_{startDate,endDate,school,speciality,rank,college,laboratory,degreeType,education}`；`education`/`rank`/`degreeType` 是无 id 的 `.ant-select`。

### 4.4 条件字段联动（实测）

| 操作 | 新增字段 |
| --- | --- |
| `degreeType=海外及港澳台` | 留学期间是否有出境记录 |
| `education=本科` | 是否专转本/专升本/自考本科/持有前置专科学历 |
| `education=硕士` + `degreeType=统招全日制` | 是否保研 |
| `education=大专` | 无 |

联动字段全部是 `.ant-select`，选项为「是」「否」。

### 4.5 校验失败态

空记录点「保存」后出现 7 条 `div.ant-form-explain`：

```
请选择开始年月 / 请选择毕业年月 / 请输入学校名称 / 请输入专业名称
请选择成绩排名 / 请输入学院 / 请选择是否保研
```

- 记录保持编辑态，**没有任何接口调用**。
- 已有值的 `education`、`degreeType` 不报错，说明校验按记录逐字段生效。

### 4.6 已保存展示态

受控实验：新增一条教育记录 → 填 10 个字段 → 保存（`education/add` 200）→ 页面 `resume/query` 重新拉取。

- 记录根内出现 `span#resumeEducationInfoList_0_guid[value="2c9cf15f-…"]`。
- 每个字段行带 `displaycontent` 属性（原始值）+ `.ant-form-item-children` 文本（展示值）。
- 按钮组变为「删除」+「编辑」。
- 无 input / select 节点，**回读必须走展示态文本，不能找控件**。

### 4.7 删除态

点「删除」→ `.ant-popover` 弹出「确定删除这段经历？」，按钮文本是 `取 消` / `确 定`（**中文之间有空格**），确认按钮 class 为 `.ant-btn-primary`。确认后 `education/delete` 200，记录消失。

### 4.8 取消语义（重要差异）

| 区块 | 未保存新记录点「取消」 |
| --- | --- |
| 教育经历 | 记录被移除（`resetFields` 恢复服务端列表） |
| 个人证书 | 记录被移除 |
| 社交账号 | 记录被移除 |
| 语言能力 | 记录被移除 |
| 自我评价 | 回到「添加自我评价」按钮 |

结论：**取消不会留下脏记录**，适配器放弃某条记录时可以安全取消。

### 4.9 语言门控与记录

- 门控是 `label.rocket-radio-wrapper` + `input.rocket-radio-input[value=true|false]`，本账号当前为「是」。
- 记录根不在 `form` 内：`list > div` 直接是记录根。
- 字段行是 `.rocket-form-field-item`，控件 id 为 `languageSkillInfoDTOList_0_{type,selfAssessmentLevel,relatedCertificates,translationExperience,interpretationExperience,studyOverseaLivingExperience,certificateFiles}`。
- 新增记录时 `type` 预设为「英语」，其余下拉在选语种前 disabled。
- 选项节点带 `label` 属性（纯净标签），文本里还拼了说明文案，**匹配必须用 `label` 属性**。

### 4.10 选项与回读实测

| 控件 | 选项节点 | 回读节点 |
| --- | --- | --- |
| antd select | `.ant-select-dropdown-menu-item`（v4 类名，不是 `ant-select-item`） | `.ant-select-selection-selected-value[title]` |
| rocket-select 单选 | `.rocket-select-item-option[label]`，虚拟列表 `.rc-virtual-list-holder-inner` | `.rocket-select-selection-item`（有 `title` 用 title，否则取首个内层 div 文本） |
| rocket-select 多选 | 同上 | `.rocket-select-selection-overflow .rocket-select-selection-item[title]` |
| cascader | `.ant-cascader-menu-item[title]`，容器 `.ant-cascader-menus` | `.ant-select-selection-selected-value[title="北京市/东城区"]` |
| month picker | 年份 `.ant-calendar-year-panel-cell[title]`，月份 `.ant-calendar-month-panel-cell[title="九月"]` | `input.ant-calendar-picker-input.value = "2020-09"` |

值域实测：

- 民族 57 项；证件类型 8 项；最高学历 8 项（博士/硕士/本科/大专/中专/高中/初中/小学）；奖学金类型 17 项（末项「无」）。
- 教育记录学历 8 项，**顺序与基本信息不同**（选中北京大学后为 博士/硕士/本科/大专/高中/中专/初中/小学），说明来自学校 `dictList`。
- 成绩排名 4 项；学历类型 5 项；是/否 2 项。
- 语言：语种 10+ 项（排除已用）；等级自评 6 项；相关证书按语种过滤；笔译/口译各 4 项；留学/生活 5 项。

### 4.11 两个反直觉行为

1. **学校自由输入不落值**：输入「测试大学」→ 下拉为 `rocket-select-dropdown-empty` → 回车或失焦后 `input.value` 变空、没有任何选中项。页面 tooltip 写「如列表中无相关学校名称，可直接输入」，但自动化路径下不成立，**必须点选候选**。
2. **隐藏表单会被当成记录**：自我评价在无值时表单 `display:none` 但标题仍在 DOM 里，必须用可见性判断记录是否存在。
