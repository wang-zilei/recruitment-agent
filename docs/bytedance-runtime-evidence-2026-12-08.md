# 字节校招简历：登录态运行时取证与实站结果

取证时间：2026-12-08　页面：`https://jobs.bytedance.com/campus/resume/edit?spread=5YNTDRM`（用户已登录的 ego 浏览器空间 73）

## 结论

实站跑通：33 个动作，32 个写入并回读通过，0 失败，0 残留弹层，0 保存/提交/上传。全程只有读接口，没有草稿或简历写入请求。

## 1. 页面结构

| 层级 | 事实 |
| --- | --- |
| 表单 | `.resumeEditForm-wrapper .ud-formily-layout > form`，当前页唯一 |
| 模块 | 12 个可见模块：简历、基本信息、教育经历、实习经历、工作经历、项目经历、作品、竞赛、证书、语言能力、自我评价、社交账号 |
| 记录卡 | `[class*="apply-form-array-card__"]`，CSS Module hash 会变 |
| 字段行 | `.ud-formily-item[data-form-field-id]` |
| 字段属性 | `data-form-field-id`、`data-form-field-name`、`data-form-field-i18n-name` |
| 自定义字段 | `data-form-field-id` 是 19 位 object id，`data-form-field-name` 才是字段名（例：自我评价 id `6833736367550826759`，name `self_evaluation`） |
| 必填标记 | `.ud-formily-item-asterisk`，标签文本带 `*` |

## 2. 控件与写入方式（全部实站验证）

| 控件 | 定位 | 写入 | 回读 |
| --- | --- | --- | --- |
| 文本 | `input.ud__native-input` | 原生 setter + `input`/`change` | `input.value` |
| 长文本 | `textarea` | 同上 | `textarea.value` |
| UD 下拉 | `.ud__select__selector` | click 打开 → 滚动虚拟列表 → click 精确项 | `.ud__select__selector__selectItem` 文本 |
| 学校 | `ud__select` 内 `input.ud__native-input`（无搜索框） | click 输入 → 原生 setter + `InputEvent('input')` → click 精确候选 | `input.value` |
| 建议框 | `.ud__select__selector`（`-hide-arrow`）+ 非只读 `search__input` | click 选择器 → 原生 setter + `input` → click 精确候选 | `search__input.value` |
| 日期范围 | 两个 `.throne-biz-date-range-picker-input input` | 逐端 click → 年面板 → 月面板 → click 月格 | 两个 input 的 `YYYY-MM` |
| 复合控件 | `.ud__input-group` = `ud__select` + 文本输入 | 号码走文本写入；类型走下拉 | 号码 `input.value`，类型 `selectItem` 文本 |

关键细节：

1. 下拉弹层 `.ud__select__dropdown` 挂在 `.resumeEditForm-wrapper` 内、`<form>` 外；选项是 `.ud__select__list__item`，子节点 `__content`、`__check`。
2. 下拉是虚拟列表 `.rc-virtual-list-holder`：语言 29 项只渲染 9 项，必须滚动查找。
3. 关闭弹层**只能再次 click 触发器**；`Escape` 事件和点击行标签都无效。
4. 学历、学历类型、证件类型、社交平台的搜索输入是 `readonly`，不能输入过滤。
5. 选中后触发器出现 `ud__select__selector-not-empty` 与 `ud__select__selector__selectItem`；学校和自由文本不会加 `not-empty`。
6. 日期面板 `.throne-biz-date-range-picker-panel` 在 `.ud__dropdown` 内；月面板 12 格（`MM月`），年面板 20 格；`.ud__picker-panel-header-collapse` 切换月/年，另外两个 `.ud__picker-panel-header-icon` 分别是上十年和下十年。
7. 日期直接键入无效：值会被回退。必须走面板。
8. **没有"至今"入口**：教育、工作、实习、项目的时间范围都没有该选项；只填一端报"请填写完整时间"，开始晚于结束报"开始时间不能晚于结束时间"。
9. 学校与建议框**必须命中候选**：程序写入的自由文本在失焦后会被清空或回退，`Escape` 也会清空建议框。
10. 手机号区号默认 `+86`，证件类型默认 `中国 - 居民身份证`；区号搜索框可输入，证件类型只读。

## 3. 结构动作

| 动作 | 事实 |
| --- | --- |
| 空模块增栏 | `[class*="apply-form-array-card-add"]`，文案"添加"，点击后卡数 +1 |
| 非空模块增栏 | 最后一张卡的 `[class*="apply-form-array-card-operate"]` 内，与 delete 并列 |
| 新增卡 | 自带 `[class*="apply-form-array-card-delete"]`，不自动点击 |
| 门控 | `.applyFormModuleWrapper-no-experience` 复选框；实习经历已勾选时该模块无增栏按钮，class 含 `applyFormModuleWrapper-placeholder` |
| 自我评价 | 首卡之后不再提供增栏按钮 |
| 保存 | `[data-test="saveResumeBtn"]`，整页保存并跳转 `/resume/view`，本次未点击 |

## 4. 网络

全程 22 个 API 请求，均为读或轮询（`user/profile`、`user/latest/resume`、`login_status`、`ip/location`、`website/agent/config`、`user/recommend/code`）。没有 `/user/resume/draft`、`/user/resumes/`、`/user/applications`。

## 5. 实站结果

使用合成资料（不落盘、不提交）在真实页面执行 `capture → plan → execute → verify`，增栏后重新采集并重新规划：

| 指标 | 结果 |
| --- | --- |
| 动作总数 | 33 |
| 写入并回读通过 | 32 |
| 失败 | 0 |
| 残留弹层 | 0 |
| 保存 / 提交 / 上传 | 0 |
| 声明复选框改动 | 0 |

唯一未通过 verify 的是自我评价的增栏动作：该模块首卡之后不再提供增栏按钮，卡片已创建且自我评价已写入。

覆盖到的模块：基本信息（姓名、手机号、邮箱、证件号、证件类型）、教育经历（起止时间、学历类型、学校、学历、学院、专业、领域方向、导师）、项目经历、竞赛、证书、语言能力、自我评价、社交账号。

验收后已 `reload()` 还原页面：教育经历 1 张空卡，其余模块无卡，只剩默认的 `+86` 与 `中国 - 居民身份证`。

## 6. 补充行为（2026-12-08 实测后新增）

| 场景 | 行为 |
| --- | --- |
| 「没有实习经历」已勾选，但已确认简历有实习经历 | 取消该门控；页面会立刻生成首张空白卡，随后按普通增栏流程填写。门控是结构前置动作，不计入字段成功数 |
| 竞赛名称、证书名称没有精确候选 | 先清空查询恢复完整候选，再选「其他」，并把原始名称追加到同记录的描述字段（不覆盖已有描述） |
| 描述写入顺序 | 文本与长文本先于下拉与搜索执行，保证兜底时描述已存在再追加 |

实测依据：取消门控后实习经历模块卡数 0 → 1 且出现添加按钮，重新勾选后回到 0；竞赛名称输入无匹配值时候选被过滤为空，清空查询后恢复 `ICPC / CCPC / CodeForces / CSP / TopCoder / 全国大学生信息安全竞赛 / 其他`，点击「其他」后输入框值为「其他」。

## 7. 已知限制

1. 学校、证书名称、竞赛名称必须命中候选，否则交人工。
2. 起止时间不支持"至今"，资料缺结束时间时交人工。
3. 社交平台固定写微信，因为 Web 简历只有微信号。
4. 实验室、期望工作地点、作品描述在 Web 简历无对应字段，保持人工。
5. 成绩排名在 schema 中 `visible=false`，页面不渲染。
6. 实习经历门控已勾选时不会自动取消，该模块整体交人工。
