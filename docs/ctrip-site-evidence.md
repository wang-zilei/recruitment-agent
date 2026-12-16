# 携程校招简历编辑页真实 DOM 取证

## 结论

2026-12-16 在用户手动登录后的真实 `job.ctrip.com` 校招编辑页完成只读与可回滚 DOM 取证。页面确认为 React + Ant Design 4，字段行标签在 `Form.Item` 外，值位于各控件自身状态；下拉和日期面板挂到 `body`。全程未点击保存、取消、删除、上传，未读取或记录真实候选人资料值与账号凭据；每次可回滚探测后均刷新页面恢复。

## 取证范围与保护

1. 只使用用户授权登录态和独立验收 profile；不读取 Cookie、Token、账号密码或请求签名。
2. 运行证据只记录 DOM 标签、类名、ID、ARIA、占位符、选项结构、接口路径/状态和字典值域；不记录真实姓名、证件号、手机号、邮箱、学校、公司、经历内容或记录数量。
3. 可回滚操作只包括新增空白记录、打开下拉/日期面板、在新增空白记录里输入测试文本、关闭面板和刷新页面。没有调用任何保存接口。
4. 每次探测后刷新目标页，确认新增空白记录被清空且页面恢复服务端回显状态。

## 真实页面骨架

| 层级 | 选择器或结构 | 现场结论 |
| --- | --- | --- |
| 页面根 | `.editCVContainer` | 仅目标校招编辑路由命中；存在 `.uploadArea`、表单和 `.editBar` |
| 表单 | `form#basicInfo.ant-form.ant-form-horizontal` | 一个整页表单承载基本信息、所有重复区块和单记录区块 |
| 基础字段 | `form > .ant-row.cvRow > .ant-col` | 每列第一个子节点是“星号 + 标签”，第二个子节点是 `.ant-form-item` |
| 普通区块 | `.moduleBlock > .titles` | 标题依次为教育背景、实习经历、项目经验、论文、英语能力、其他语言能力、获奖经历、自我描述、作品集或附件 |
| 重复记录 | `.moduleBlock > .reSubBlock > .blockContainer` | 每个 `.blockContainer` 是一条记录；内部字段继续使用 `.ant-row > .ant-col` |
| 增栏按钮 | `.eduAddBtn` | 位于对应 `.moduleBlock` 内；教育、实习、项目、论文、语言、获奖各有自己的新增按钮 |
| 删除按钮 | `.delIcon` | 位于记录容器内，图标节点可点击；适配器永不点击 |
| 页脚操作 | `.editBar .btnCancel`、`.editBar .btnSubmit` | 整页取消与整页保存；适配器都不点击 |
| 简历导入 | `.uploadArea .ant-upload-drag` | 会覆盖整份简历；适配器不点击 |
| 作品集附件 | `.cv-manualupload .ant-upload` | 文件上传；适配器不点击 |

## 字段定位与真实值位置

### 行与标签

1. 标签在 `.ant-col` 的首个子 `div` 中，必填星号是该 `div` 内单独的 `span`；`.ant-form-item` 内没有 `.ant-form-item-label`。
2. 同一行不能通过 `.ant-form-item-label` 找标签，必须以 `.ant-col` 为行单位，读取首子 `div` 的直接文本和星号 `span`，再取其后的 `.ant-form-item`。
3. 重复记录使用 `.blockContainer` 作为记录边界；`recordIndex` 按 DOM 顺序从 0 开始。

### 输入框与文本域

| 控件 | 稳定特征 | 值位置 | 说明 |
| --- | --- | --- | --- |
| 姓名 | `#basicInfo_name` | `input.value` | 标签“姓名” |
| 证件号码 | `#basicInfo_idNumber` | `input.value` | 与证件类型共处 `.ant-input-group-wrapper` |
| 手机号 | `#phoneNumber`，外层 `.phone-editing`、`.region` | `input.value` | 自定义国家码组件；另有一个国家码搜索输入，不能用普通 `input` 全量匹配 |
| 邮箱 | `#basicInfo_email` | `input.value` | 输入阶段不触发保存；修改后仅在点击整页保存时进入短信验证 |
| 教育字段 | `#basicInfo_recruitEducationList_<index>_<field>` | `input.value` / `textarea.value` | 学校组件例外，见下节 |
| 实习字段 | `#basicInfo_recruitInternshipList_<index>_<field>` | `input.value` / `textarea.value` | 含 `companyName`、`positionName`、`startDate`、`endDate`、`jobDuties` |
| 项目字段 | `#basicInfo_recruitProjectList_<index>_<field>` | `input.value` / `textarea.value` | 含 `projectName`、`duty`、`startDate`、`endDate`、`projectDescription` |
| 论文字段 | `#basicInfo_recruitPaperList_<index>_<field>` | `input.value` | 含 `paperName`、`impactFactor`、`paperLink` |
| 英语字段 | `#basicInfo_englishAbility_languageType`、`#basicInfo_englishAbility_languageLevel` | `.ant-select-selection-item` | 两级联动，非文本输入 |
| 语言字段 | `#basicInfo_recruitLanguageList_<index>_languageType` | `input.value` | 语言名是普通文本 |
| 获奖字段 | `#basicInfo_recruitAwardList_<index>_awardName` | `input.value` | 日期另见日期控件 |
| 自我描述 | `#basicInfo_evaluation` | `textarea.value` | 单个 `evaluation` 文本域 |

输入框本身没有显式 `maxlength` 约束；证件号码的验证触发为 `onBlur`，其余表单规则按 Ant Design 默认触发。

### Ant Design 4 下拉

1. 下拉外壳为 `.ant-select.ant-select-single`，内部 `.ant-select-selection-search-input` 是 `role="combobox"`，带 `aria-haspopup="listbox"`、`aria-controls` 和 `aria-expanded`。
2. `input.value` 始终为空；真实选中值在 `.ant-select-selection-item[title]` 的 `title`/文本中。
3. 选项面板挂到 `body` 下的独立容器，打开时类名为 `.ant-select-dropdown`；选项节点为 `.ant-select-item-option`，文本在 `.ant-select-item-option-content`，同时有 `title`。
4. 虚拟列表结构为 `.rc-virtual-list > .rc-virtual-list-holder`；学校字典共有 10,671 项，不在一次渲染中全部出现，必须先输入筛选再按精确标签选择。
5. 选择后 `.ant-select-selection-item` 更新、下拉关闭；按 `Escape` 或点击外部可关闭面板。

### 学校自定义搜索下拉

1. 学校控件是页面自定义 `se` 组件外包 Ant Design `Select`：`showSearch`、`allowClear`、`options` 来自 `searchSchool`，不使用稳定字段 ID，组合框 ID 为自动生成的 `rc_select_<n>`。
2. 现场打开学校下拉时虚拟列表首屏渲染 10 项，首项为公开学校字典内容；该字典返回 10,671 个唯一姓名。
3. 输入无匹配查询后只剩 1 个选项，文本为“未找到院校，添加学校全称”，结构为 `.ant-select-item-option > .ant-select-item-option-content > div`。
4. 在该内层 `div` 上触发 `mousedown` 后，下拉内切换为 `.school-selector-custom-panel`，包含 `.school-selector-custom-input`、`.school-selector-custom-actions`、`.school-selector-btn-cancel`（取 消）和 `.school-selector-btn-confirm`（确 认）。
5. 取消面板后下关闭；刷新页面恢复原学校选择。

### 日期选择器

1. 日期控件外壳为 `.ant-picker`，内部 `.ant-picker-input input` 带 `readonly`、`placeholder` 如“请选择入学日期”“请选择开始日期”“请选择结束日期”“请选择”。
2. 点击 `.ant-picker` 后，`body` 下出现 `.ant-picker-dropdown.ant-picker-dropdown-placement-bottomLeft`，内含 `.ant-picker-panel` 与 `.ant-picker-date-panel`。
3. 日期视图头部有 `.ant-picker-year-btn`（如“2026年”）和 `.ant-picker-month-btn`（如“12月”）；当月有效日期为 `.ant-picker-cell-in-view .ant-picker-cell-inner`，今天有 `.ant-picker-cell-today`，页脚只有 `.ant-picker-today-btn`（“今天”）。
4. 点击 `.ant-picker-year-btn` 进入 `.ant-picker-year-panel`，头部为 `.ant-picker-decade-btn`（如“2020-2029”），前后翻页按钮为 `.ant-picker-header-super-prev-btn` / `.ant-picker-header-super-next-btn`；选中目标年份后回到日期视图。
5. 点击 `.ant-picker-month-btn` 进入 `.ant-picker-month-panel`，有效格文本为“1月”至“12月”；选择月份后回到日期视图。
6. 选择目标日后输入框显示 `YYYY-MM-DD` 并关闭下拉；按 `Escape` 也可关闭，关闭后面板节点从可见状态消失。
7. 现场在新增空白项目记录中实测通过年份面板、月份面板、日期格选择 `2020-03-01`，回读输入框值正确，面板残留数为 0；刷新后新记录消失。

### 英语能力联动

1. `englishAbility.languageType` 选择后按 `parentCode` 过滤 `CareersExamType` 子项，只有存在子项时才渲染 `englishAbility.languageLevel`。
2. 切换考试类型时源码会清空 `languageLevel`；`CareersExamType8`、`CareersExamType9` 没有子项，不显示成绩下拉。
3. 英语能力是单记录区块，不是可增栏重复组。

### 按钮与上传

| 元素 | 文案或类名 | 取证结果 | 适配器策略 |
| --- | --- | --- | --- |
| 新增教育 | `+ 添加教育背景` / `.eduAddBtn` | 点击后教育 `.blockContainer` 数量增加，新记录字段 ID 从 0 开始 | 允许结构动作 |
| 新增实习 | `+ 添加实习经历` / `.eduAddBtn` | 追加空白实习记录 | 允许结构动作 |
| 新增项目 | `+ 添加项目经历` / `.eduAddBtn` | 追加空白项目记录，字段 ID 为 `basicInfo_recruitProjectList_<i>_*` | 允许结构动作 |
| 新增论文 | `+ 添加论文` / `.eduAddBtn` | 追空白论文记录 | 允许结构动作 |
| 新增语言 | `+ 添加其他语言能力` / `.eduAddBtn` | 追加空白语言记录 | 允许结构动作 |
| 新增获奖 | `添加获奖经历` / `.eduAddBtn` | 追空白获奖记录 | 允许结构动作 |
| 删除记录 | `.delIcon` 图标 | 各记录容器内存在 | 永不点击 |
| 整页取消 | `取 消` / `.btnCancel` | 页脚操作 | 永不点击 |
| 整页保存 | `保 存` / `.btnSubmit` | 页脚操作；源码绑定整页提交 | 不生成保存动作，不点击 |
| 附件上传 | `.ant-upload-drag`、`.cv-manualupload .ant-upload` | 文件输入与拖拽区 | 永不点击 |

## 全状态 DOM 表

| 状态 | 进入方式 | DOM 变化与值位置 | 回读方式 | 弹层与关闭 | 动作边界 |
| --- | --- | --- | --- | --- | --- |
| 初始 / 服务端已保存回显 | 打开目标 URL，`getRecruitAccount` 与 `getRecruitInfo` 返回后 | `.editCVContainer` 渲染完整表单；已有记录位于 `.blockContainer`，已有值落在输入框值或 `.ant-select-selection-item` | 按字段控件读值；记录已有内容时整条记录保护 | 无弹层 | 仅采集与计划，不写已有记录 |
| 直接编辑态 | 页面加载完成即进入 | 所有字段原地可编辑，无单独“编辑”按钮；字段错误状态使用 `.ant-form-item-has-error` | 同上 | 无弹层 | 只写空字段或本轮新增空白记录 |
| 新增记录态 | 点击对应 `.eduAddBtn` | 对应 `.reSubBlock` 增加 `.blockContainer`；新记录为空，日期输入为空，选择器无 `.ant-select-selection-item` | 通过记录索引和字段 ID 重新采集；`add_record` 以记录数增长为成功 | 无弹层 | 只允许增栏，不允许删除既有记录 |
| 校验失败态 | 必填字段为空时触发校验，或在整页提交时统一校验 | `.ant-form-item` 追加 `ant-form-item-with-help ant-form-item-has-error`，出现空的 `.ant-form-item-explain-error`；页面级失败才弹“请将全部必填项填写完整。”并滚动 | 以错误类判断，不能依赖错误文本 | 错误提示由整页提交触发；适配器不触发 | 单字段失败继续其他字段，不伪造成功 |
| Ant Design 下拉展开态 | 点击 `.ant-select` | `body` 追加 `.ant-select-dropdown`，含 `.ant-select-item-option`；触发框 `aria-expanded=true` | 选择后读 `.ant-select-selection-item[title]` | `Escape` / 外部点击 / 选中后关闭 | 选项必须唯一匹配；失败时关闭面板 |
| 学校无匹配态 | 学校下拉输入不存在的查询 | 只剩“未找到院校，添加学校全称”选项；点击内层 `div` 进入 `.school-selector-custom-panel` | 确认后由受控 Select 回读学校名 | 取消按钮或点击外部关闭 | 仅用 Web 学校值；不编造 |
| 日期面板态 | 点击 `.ant-picker` | `body` 追加 `.ant-picker-dropdown`；当前年代内选年直接回日面板，跨年代翻页后选年会先停在月面板，再选月进入日面板 | 选中后读 `.ant-picker-input input.value`，同时确认没有可见面板 | `Escape`、点击外部或选中日期关闭 | 兼容选年后的日/月两种面板；过滤离开动画节点；异常时兜底关闭 |
| 英语成绩联动展开/收起 | 选择有子项的考试类型 | 追加 `englishAbility.languageLevel` 下拉；选择无子项类型时不渲染该字段 | 选择后读两个 `.ant-select-selection-item` | 同普通 Ant Design 下拉 | 先选考试类型，再选成绩；切换类型会清空旧成绩 |
| 上传区态 | 页面初始即存在 | `.uploadArea .ant-upload` 与 `.cv-manualupload .ant-upload` 可见 | 不读文件内容 | 不打开系统文件选择框 | 上传、替换简历、删除附件全部禁止 |
| 整页保存后态 | 源码确认：`updateReInfo` 返回 `201` 后返回上一页 | 现场未触发；保存失败时保留当前表单，验证码分支弹窗；成功后离开编辑页 | 真实页验收不保存，刷新回到服务端回显 | 短信验证码弹窗由保存触发 | 整页保存不由适配器执行 |

## 现场控件写入与回读证据

1. 在新增空白语言记录中打开掌握程度下拉，通过真实鼠标事件选择“进阶”，`.ant-select-selection-item` 回读为“进阶”，`.ant-select-dropdown` 可见数量为 0。
2. 在新增空白项目记录中打开开始日期，依次点击年份按钮、2020 年、月份按钮、3 月、1 日，`.ant-picker-input input.value` 回读为 `2020-03-01`，`.ant-picker-dropdown` 可见数量为 0。
3. 2026-12-16 续验确认：目标年份仍在当前年代（如 2022）时，选年直接回日面板；目标年份跨年代（如翻到 2010 年代选 2012）时，选年后先停在月面板，再选月份才出现日期格。旧实现只等待日面板，跨年代日期因此报 `date_day_cell_missing`。
4. 真实页对 31 个日期执行写入和逐字段回读，覆盖 1999–2026、跨年代、月底和闰日，结果 31/31 `filled/verified`，可见日期面板残留 0。
5. 上述操作没有产生 `updateReInfo` 请求；刷新后新增项目和语言记录均消失，页面回到初始服务端回显，证明页面无自动保存。
6. 现场读取字典确认学校接口为 10,671 个不重名学校；下拉采用局部筛选和虚拟列表，不能用固定前 10 项直接匹配。
7. 在未保存页面暂时清空手机号、邮箱并写入脱敏测试值，两项均回读成功；监听 `updateReInfo`、`addRecruitInfo`、`getAnalyseInfo` 请求均为 0，短信弹窗 0、页面错误 0，刷新后恢复账号原值。

## 未触发但源码已确认的状态

1. 未点击整页“保存”、未打开短信验证码弹窗，也未触发保存成功后的返回上一页。
2. 未点击删除、取消、简历导入、作品集上传或文件选择。
3. 手机号/邮箱发生变化时进入 6 位短信验证码弹窗的分支来自源码模块 `46096` 的提交校验与 `ve` 弹窗组件；适配器只写空输入框，不点击整页保存，因此不触发该分支。
