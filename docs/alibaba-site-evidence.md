# Alibaba 校招简历页取证

## 证据与边界

2026-12-04 使用 `ego-browser` 在已授权的 [阿里巴巴校招简历页](https://campus-talent.alibaba.com/personal/resume) 只读核对运行态 DOM，并用用户粘贴的渲染 HTML 交叉核对结构。未登录、验证、输入、选择、上传、勾选、增删、保存或提交。未保存原始 HTML、答案、候选项文本、会话标识或截图。

1. 站点识别要求精确来源和路径、唯一 `.resume-form`，以及三个直属区块 `#personalInfo`、`#educationInfo`、`#experienceInfo`；每个区块须有 `form.next-form` 和字段控件。未验证其他路径或租户。
2. 既有运行态 DOM 处于预览态时，字段值由 `.next-form-preview` / `.next-input-textarea.next-form-preview` 展示，区块仍挂载；附件和其他信息使用 `#attachmentUpload`、`#otherInfo`。附件结构解析另确认两张教育卡（`tfitem_9`、`tfitem_16`）和四张经历卡（`tfitem_11` 至 `tfitem_14`），但这些卡片索引尚未与确认 Profile 的数组索引建立可审计关联。
3. 进入编辑态后的既有结构样本含 44 个 `input` / `textarea`。这不是字段总数：手机号有两个成员，两个年月组各有两个成员，附件有文件输入与显示代理；当前样本不代表所有条件分支和重复记录。

## 字段处理清单

首版只允许三个独立原生文本框使用已确认简历。其余控件即使存在可编辑的 `input`，也不代表可用文本写入。

| 区块 | 页面字段 | 处理 |
| --- | --- | --- |
| 个人信息 | 姓名、邮箱 | `#name`、`#email` → `basic.fullName`、`basic.email`。要求唯一 ID、原生标签匹配、Next 文本容器和空值。 |
| 其他 | 自我评价或其它补充信息 | `textarea#otherInformation` → `selfEvaluation`。原标签为“其它”并含提示链接，以标签、固定占位和控件类型共同核验。 |
| 个人信息 | 国家/地区、家庭所在城市、学校所在城市、手机、身份证号 | Next 下拉或搜索、手机复合控件和禁用身份证号均人工处理。 |
| 教育信息 | 学历、时间、学校全称、所在院系、专业类别、专业、实验室、导师、GPA成绩、奖学金、交换生、毕业时间、研究方向、Github、会议/期刊、等级、作者身份、是否为主会论文、语言能力及等级 | 人工处理。院系、导师等虽是原生文本，但页面记录与已确认简历记录的对应关系未核验。GPA 要求实际分数与满分，不补造分母。若某标签当前无可采集控件，仅作取证记录。 |
| 经历信息 | 公司或组织名称、时间、至今、职位或职责、工作描述、大赛经历、奖励与荣誉 | 人工处理。未核验工作、实习等记录的归属，也未核验结构化资料到叙述文本的无损转换。 |
| 其他 | 附件、声明/同意、招聘信息来源、页内结构按钮 | 附件和声明/同意由本人处理；来源不猜；增删、保存和提交按钮不进入填写计划。 |

## 逐字段证据矩阵

状态含义：`mounted` 表示在既有 DOM/附件中看到结构；`readonly` 表示当前证据是预览卡片或不可写控件；`handler observed` 只有看到 ARIA/事件节点或可重复的结构信号才标记，未把 React 内部属性当作处理器证据；`closed` 只表示既有证据中的初始关闭状态；`mapped` 只给当前适配器已证明的路径，其余均为 `manual`。

本轮无法复用原 Alibaba TaskSpace：查询结果中不存在原 id，也没有 Alibaba 生产标签处于 `agent` 控制；因此没有执行新的生产态点击、打开或关闭动作。矩阵中的 `closed` 来自既有只读观察，不是本轮新增开关验收。

| 区块 / 卡片 | 字段 | mounted | readonly | handler observed | closed | mapped / manual cause |
| --- | --- | --- | --- | --- | --- | --- |
| 个人信息 | 姓名 | edit + preview | preview | native label / input boundary | N/A | mapped → `basic.fullName`；编辑态需空值、唯一 `#name`、回读 |
| 个人信息 | 国家/地区 | edit + preview | preview / select | `role=combobox`, `aria-expanded` | yes | manual：Next 下拉候选与关闭路径未复核 |
| 个人信息 | 身份证号 | edit + preview | yes in edit sample | disabled state | N/A | manual：不可写，且敏感事实不主动处理 |
| 个人信息 | 手机 | edit + preview | preview / compound | combobox + number picker | yes | manual：区号选择器与号码输入是复合控件 |
| 个人信息 | 邮箱 | edit + preview | preview | native label / input boundary | N/A | mapped → `basic.email`；编辑态需空值、唯一 `#email`、回读 |
| 个人信息 | 家庭所在城市 | edit + preview | preview / search select | `role=combobox`, `aria-expanded` | yes | manual：搜索候选、城市选择和关闭未复核 |
| 个人信息 | 学校所在城市 | edit + preview | preview / search select | `role=combobox`, `aria-expanded` | yes | manual：搜索候选、城市选择和关闭未复核 |
| 教育卡 `tfitem_9` / `tfitem_16` | 学历 | mounted | preview / select | combobox | yes | manual：两张卡的 Profile index 未证明 |
| 教育卡 `tfitem_9` / `tfitem_16` | 时间 | mounted | preview / date range | range trigger `aria-expanded` | yes | manual：年月面板成员与卡片索引未复核 |
| 教育卡 `tfitem_9` / `tfitem_16` | 学校全称 | mounted | preview / search select | combobox | yes | manual：候选提交与两张卡索引未复核 |
| 教育卡 `tfitem_9` / `tfitem_16` | 所在院系 | mounted | preview / native text | label + text boundary | N/A | manual：不能证明 `tfitem_*` 与确认 Profile 教育数组索引对应 |
| 教育卡 `tfitem_9` / `tfitem_16` | 专业类别 | mounted | preview / select | combobox | yes | manual：选项和卡片索引未复核 |
| 教育卡 `tfitem_9` / `tfitem_16` | 专业 | mounted | preview / search select | combobox | yes | manual：候选提交和卡片索引未复核 |
| 教育卡 `tfitem_9` / `tfitem_16` | 实验室 | mounted | preview / search select | combobox | yes | manual：候选与卡片索引未复核 |
| 教育卡 `tfitem_9` / `tfitem_16` | 导师 | mounted | preview / native text | label + text boundary | N/A | manual：不能证明卡片与确认 Profile 教育数组索引对应 |
| 教育卡 `tfitem_9` / `tfitem_16` | GPA成绩 | mounted | preview / native text | label + text boundary | N/A | manual：页面要求实际绩点/满分，不能补造分母 |
| 教育卡 `tfitem_9` / `tfitem_16` | 是否获得国家奖学金 | mounted | preview / select | combobox | yes | manual：选项和卡片索引未复核 |
| 教育卡 `tfitem_9` / `tfitem_16` | 该学历是否为交换生 | mounted | preview / select | combobox | yes | manual：选项和卡片索引未复核 |
| 教育附加区 | 毕业时间 | mounted | preview / date | date control not proven | unknown | manual：未确认精度、节点和关闭路径 |
| 教育附加区 | 研究方向 | mounted | preview / search select | combobox | yes | manual：附加区到教育 Profile 的归属未复核 |
| 教育附加区 | Github | mounted | preview / native text | label + text boundary | N/A | manual：字段归属与安全 URL 校验未复核 |
| 论文记录 | 会议/期刊、等级、是否第一、二或通讯作者、是否为主会论文 | mounted | preview / mixed controls | combobox / label structure | yes | manual：论文记录索引和候选行为未复核 |
| 语言记录 | 语言能力、语言等级 | mounted | preview / select | combobox | yes | manual：语言记录索引和联动选项未复核 |
| 经历卡 `tfitem_11`–`tfitem_14` | 公司或组织名称 | mounted | preview / native text | label + text boundary | N/A | manual：四张卡与工作/实习 Profile 数组对应关系未证明 |
| 经历卡 `tfitem_11`–`tfitem_14` | 时间 | mounted | preview / date range | range trigger `aria-expanded` | yes | manual：卡片索引、年月精度和关闭路径未复核 |
| 经历卡 `tfitem_11`–`tfitem_14` | 至今 | mounted | preview / checkbox-like | checkbox structure | N/A | manual：状态回读和卡片索引未复核 |
| 经历卡 `tfitem_11`–`tfitem_14` | 职位或职责 | mounted | preview / native text | label + text boundary | N/A | manual：不能把职责文本无损映射到岗位记录 |
| 经历卡 `tfitem_11`–`tfitem_14` | 工作描述 | mounted | preview / textarea-like | label + textarea boundary | N/A | manual：不能把描述文本无损拆到确认 Profile |
| 经历信息 | 大赛经历、奖励与荣誉 | mounted | preview / textarea-like | label + textarea boundary | N/A | manual：结构化奖项/竞赛记录归属和拆分未证明 |
| 附件上传 | 简历附件 | mounted | readonly / file | file input and proxy | N/A | manual：禁止上传或读取文件值 |
| 其他信息 | 自我评价或其它补充信息 | edit + preview | preview | native label / textarea boundary | N/A | mapped → `selfEvaluation`；编辑态只允许空值文本写入 |
| 其他信息 | 招聘信息来源 | mounted | preview / select | combobox-like preview | yes | manual：不根据来源值猜答案 |
| 页面底部 | 真实性承诺、申请工作需知同意 | mounted | readonly / consent | checkbox structure | N/A | manual：必须由本人阅读和勾选 |

### 教育文本字段结论

`所在院系` 和 `导师` 的标签、文本容器和卡片身份都能从结构中观察到，但仍不能证明 `tfitem_9` / `tfitem_16` 分别对应确认 Profile 的第 0 / 第 1 条教育记录。没有这个关联，写入会有把事实放入另一条教育经历的风险，所以本轮不扩展映射。

## 控件定位与待确认项

已验证的是节点和关闭态，不是宿主事件、写入事务或关闭路径。首版不驱动复合控件。

| 控件 | 只读观察 | 未验证 |
| --- | --- | --- |
| 原生文本 | 编辑态为 `.next-form-item-label > label[for]` 与 `.next-form-item-control > .next-input > input/textarea`；预览态为 `.next-form-preview` 或 `.next-input-textarea.next-form-preview`。未观察到内联 `on*` 属性。 | 宿主受控状态、保存副作用、生产字段级回读。仅在脱敏 Fixture 验证本地写入。 |
| Next 选择/搜索 | `.next-select-trigger` 包裹内层 `input[role="combobox"]`；可见 `aria-label="select"`、关闭态 `aria-expanded="false"` 及 `.next-has-search` / `.next-no-search`。观察到 9 个隐藏 `.next-overlay-wrapper`，直属 `body`、不在 `.resume-form` 内；存在 `role="listbox"` 节点。 | 控件到弹层的唯一归属、真实点击节点、候选提交、关闭手势与重绘。 |
| 手机和年月 | 手机区号选择器与 `.next-number-picker` 同属一行。年月组为 `.next-range-picker` 下两端 `input[role="combobox"][readonly]`；经历还存在“至今”复选框。 | 号码格式与提交事件；日期切换、结束端重定位、“至今”状态、弹层关闭。 |

识别与字段清单属于生产只读证据。适配器输出结构化本地计划，已有值不写，写入后必须回读。实站事件、自动保存和生产 Chrome 写入验收均待明确授权后另行核实；不能把本地 Fixture 结果作为实站支持证明。

## 本地验收

脱敏 Chromium Fixture 共采集 13 个字段，3 项逐字段写入并回读一致，10 项保留人工，点击与提交计数为 0。覆盖手机号和双端年月去重、手填保护、重复 ID 拒绝、写入被拒及取消恢复；恢复状态无法确认时返回 `blocked`。

```bash
node --import tsx --test extension/test/alibaba.test.ts
(node -p "'const repo = ' + JSON.stringify(process.cwd())"; cat fixtures/alibaba/smoke.mjs) | ego-browser nodejs
```

烟测仅打开本地合成 `data:` 页面。执行完成后，按 `ego-browser` 规范用脚本输出的空间 ID 收尾，不操作已有生产页或用户标签。
