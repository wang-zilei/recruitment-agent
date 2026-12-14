# 百度招聘简历页：运行时 DOM 取证

取证日期：2026-12-08 至 2026-12-09
页面：`https://talent.baidu.com/jobs/resume/create`（登录态，账号显示「你好，wwww**」）
证据目录：`.local/baidu-evidence/2026-12-08/`
取证方式：ego-browser 真实 Chrome + 页面内 `page.evaluate` 只读采集；仅做「开合弹层、写入本地未保存值、增删空记录」这类可回滚操作，**未点击保存、取消、申请须知与任何上传**。

## 结论

字段定位必须用「section id + 字段标签 + 控件实现」三层锚点。**字段根节点的 `field-<6位随机数>-<key>` 类名每次加载都变**（实测 `field-127728-*` 与 `field-19831.-*`），禁止作为选择器。可稳定复用的锚点是：`#resume-*` section id、`.brick-field-label` 文案、控件的 `name` 属性、控件实现类名。

## 一、页面骨架

```
div.resume-page__gedN6
 ├ div.resume-page-in__4Ygsu
 │   ├ div.resume-content__vhx-U
 │   │   ├ 简历类型 tab（社招/校招/实习，切换只改前端 state）
 │   │   ├ div.resume-item__d8ts2 × N   ← 每个 section 一块
 │   │   │   ├ div.resume-label__fEoV- > div.common-title__CPGfm > span（section 标题）
 │   │   │   └ div.resume-item-content__zm15G > div#resume-xxx-info
 │   └ div.resume-page-footer__vBtjx
 │       ├ div.brick-field.sign-private-field__MzFrN（申请须知复选框，必填）
 │       └ div.brick-form-actions（申请须知链接 + 保存 + 取消）
 └ div.resume-nav__eNnn5 > div.nav-item__eVEKU[.required__BQXoU]（右侧锚点导航）
```

三类简历的 section 集合（`tabs-probe.json`）：

| 类型 | section id |
| --- | --- |
| 社招 | upload、base、edu、work、project、portfolio |
| 校招 | upload、base、apply、edu、academic、work、project、award、portfolio |
| 实习 | upload、base、apply、edu、work、project、portfolio |

导航 `required` 标记：附件简历/基础信息/教育经历/工作经历/项目经验（+校招的应聘信息/学术成果/获奖信息）标为必填；作品集不标。附件简历虽标必填，但源码无对应校验，保存不阻塞。

## 二、字段行结构

```html
<div class="brick-field brick-field-control-type-select field-127728-targetCity">
  <div class="brick-field-label-wrap">
    <div class="brick-field-label">
      <span class="brick-field-label-required-mark"></span>
      <span>目标工作城市</span>
    </div>
  </div>
  <div class="brick-field-control-wrap">
    <div class="brick-field-control">…控件…</div>
  </div>
</div>
```

- 必填标记：`.brick-field-label-required-mark` 存在即必填。
- 错误态：字段根加 `brick-field-has-error`，控件加 `brick-input-status-error`，并追加 `div.brick-field-hint[title]`（实测移动电话填 `12345` 后失焦，出现「请输入正确格式的手机号」）。
- 标签文案可能带提示：`电子邮箱` 的 label 内还有 `span.email-tips__Fnp7s`，取标签时必须跳过 `required-mark` 与 `*tip*` 节点。
- 部分字段没有 `brick-field-control-type-*`（起止时间、专业、证件号码），只能靠标签定位。

## 三、控件实现与真实值位置

### 1. brick-select（国籍、目标城市、目标职位类别、可面试方式、学历、行业、职位年薪、工作地点、GPA类型、成绩排名、作者排序、获奖类型/名称、招聘信息来源、可线下面试城市、是否接受调剂、实习时长）

```html
<div class="brick-select brick-select-mode-single">
  <div class="brick-select-selection brick-select-selection-size-lg …" tabindex="0">
    <div class="brick-select-selection-selected-wrap">
      <div class="brick-select-selection-placeholder">请选择</div>
      <div class="brick-select-selection-selected" title="北京">北京</div>
    </div>
    <div class="brick-select-selection-suffix">…arrow… <button class="brick-button brick-select-selection-clear-button">…</button></div>
  </div>
</div>
```

- 真实值：`.brick-select-selection-selected` 的 `title` 与文本；未选时该节点 `title=""` 且 placeholder 存在。
- 弹层：`body > div.brick-popup.brick-select-options-popper`，内含 `ul.brick-menu > li.brick-menu-item.brick-select-option > div.brick-menu-item-content[title]`。
- 选项无 key，只有文案；242 项国籍全部渲染在 `ul.brick-menu`（`overflow-y:auto`，`clientHeight=300`，`scrollHeight=8724`）。
- 打开：对该 selection 派发 `mousedown/mouseup/click` 即可；关闭：点击 `document.body` 或选中后自动关闭（实测选中后 popup 从 DOM 移除）。

### 2. ant-select（学校，带搜索）

```html
<div class="ant-select ant-select-lg ant-select-single ant-select-allow-clear ant-select-show-search" name="school0">
  <div class="ant-select-selector">
    <span class="ant-select-selection-search"><input type="search" class="ant-select-selection-search-input" id="rc_select_0"></span>
    <span class="ant-select-selection-placeholder">请选择</span>
    <span class="ant-select-selection-item" title="北京邮电大学">北京邮电大学</span>
  </div>
</div>
```

- 真实值：`.ant-select-selection-item[title]`。
- 弹层：`.ant-select-dropdown`（虚拟列表 `.rc-virtual-list`），选项 `.ant-select-item-option[title]`；同时存在隐藏 `div[role=option][aria-label=校名]`，其**文本内容是学校编码**（如 `北京邮电大学 → 10013`），可用于值域审计。
- 过滤是客户端子序列匹配，输入「北京邮电大学」得到 2 项（`北京邮电大学`、`北京邮电大学世纪学院`），必须精确匹配 title。
- 合成事件全链路可用：pointer 打开 → 原生 setter 写搜索框 → pointer 点选项 → 回读 `.ant-select-selection-item`；关闭后 dropdown 带 `ant-select-dropdown-hidden`。

### 3. ant-select AutoComplete（专业、会议/期刊名称）

```html
<div class="auto-complete__G0Iwi">
  <div class="ant-select ant-select-auto-complete …">
    <div class="ant-select-selector"><span class="ant-select-selection-search"><input type="search" …></span></div>
  </div>
</div>
```

- 值是自由文本：写入搜索 input 后 `onChange` 直接落库，回读 `input.value`。
- 写入后**必须主动收起建议弹层**，否则残留弹层会拦截后续点击（实测：未收起时点「添加教育经历」报 `<div> intercepts pointer events`）。

### 4. brick-date-picker（月 / 日）

```html
<div class="brick-date-picker">
  <div class="brick-input brick-input-size-md"><div class="brick-input-wrap">
    <input placeholder="请选择开始时间" value="2020-03">
    <div class="brick-input-suffix"><i class="brick-icon brick-calender-icon">…</i></div>
  </div></div>
</div>
```

- 真实值：`input.value`，月模式 `YYYY-MM`，日模式 `YYYY-MM-DD`。
- 面板：`body > .brick-popup > .brick-popper-wrap > .brick-popper-inner > .brick-date-picker-panel-wrapper`，`data-content-type="month"|"date"`。
- 月面板：标题 `.brick-date-picker-title`（如 `2026年`）、年份侧栏 `.brick-aside-item[data-key="2020"]`（2014–2038）、月份格 `.item-cell > .brick-content-item`（文本 `9月`）。
- **必须点内层 `.brick-content-item`**：点外层 `.item-cell` 无效（实测）。
- 打开方式：仅 `input.click()` 无效；`focus()` + 派发带坐标的 `mousedown/mouseup/click`、或直接 pointer 命中 `.brick-calender-icon`、或只派发 `mousedown` 均可打开。
- 写入后 input 变为 `2020-03`，面板与 popup 全部从 DOM 移除。
- 起止时间是两个独立 picker，包在 `div.range-picker__Kn7FU` 内，中间 `span.gap__Vjae-` 是 `~`。

### 5. 其余控件

| 控件 | 结构 | 真实值 |
| --- | --- | --- |
| brick-input | `.brick-input > .brick-input-wrap > input[name]` | `input.value` |
| textarea | `textarea[name]`（maxLength 2000） | `textarea.value` |
| brick-radio | `.brick-radio-group > label.brick-radio > .brick-radio-wrap > input` + `.brick-radio-label[title]` | 选中项 label 的 `title`；选中态 label 带 `brick-radio-checked` |
| brick-checkbox | `label.brick-checkbox > .brick-checkbox-wrap > input.brick-checkbox-input` + `.brick-checkbox-label[title]` | `input.checked`；选中态 label 带 `brick-checkbox-checked` |
| 派生文本 | `div.journalLevel__JLkmP` | 只读展示，禁止写入 |

## 四、记录组、增栏与门控

- 记录容器：`#resume-xxx-info` 的直接子 `div`，内含 `div.form-title__3jtv- > div.title__WEyUU`（如「教育经历-1」）与 `div.ant-row`；记录之间有 `div.divide-line__ovh0D`。
- 增栏按钮：`div.add-one__afqKP`（文案「添加教育经历/添加工作经历/添加项目经验/添加学术成果/添加获奖信息」），上限 5 条（学术成果无上限）。
- 删除按钮：`div.icon__bOGGL`，仅出现在第 2 条及之后；适配器不使用。
- 增栏后字段 `name` 重新编号（实测 `school0/school1/school2`），标题同步为「教育经历-1/2/3」，**已有记录的值在重渲染后保持**。
- 门控复选框：工作「无工作经历」、学术「无学术成果」、获奖「无获奖信息」。勾选后该 section 记录数归零且增栏按钮消失（实测）；取消勾选后记录重新渲染。门控类名是 CSS module 哈希（`no-work-experience__LvU9V` 等），定位必须用文案。
- 记录增栏是纯前端 state 变化，不触发任何接口。

## 五、写入与回读实测结论

| 动作 | 结果 |
| --- | --- |
| 文本写入（原生 setter + `input` 事件） | 写入 `专业` 后再点「添加教育经历」触发重渲染，值仍为「计算机科学与技术」→ React state 已更新 |
| 校验态 | `移动电话` 写 `12345` 并真实失焦后出现 `brick-field-has-error` + `.brick-field-hint` |
| brick-select | pointer 打开 → 点选项 → `.brick-select-selection-selected[title="北京"]`，popup 移除 |
| ant-select 学校 | pointer 打开 → 写搜索词 → 点选项 → `.ant-select-selection-item[title="北京邮电大学"]`，dropdown 变 hidden |
| 月范围 | 侧栏点 2020 → 点 `3月` → `2020-03`；结束侧同理得 `2024-06`；面板自动关闭 |
| 残留弹层 | 未收起的建议弹层会拦截增栏按钮点击，必须每步先收弹层 |

### 日期写入的关键限制（补充取证）

| 现象 | 结论 |
| --- | --- |
| 合成事件打开的面板 | 年份侧栏渲染成相对偏移（`data-key="-12"…12`，文案也是偏移），点击后标题变成 `-6年`，无法按绝对年份选年 |
| 真实点击打开的面板 | 侧栏渲染绝对年份（`data-key="2014"…2038`），点击 `2019` 后标题变为 `2019年` |
| 年份箭头 | `.brick-nav-back` / `.brick-nav-forward` 点击后标题不变，不可用 |
| 面板关闭 | body 的 `mousedown/mouseup/click`、document/body 的 Escape、blur、html 节点点击都关不掉日期面板 |
| 直接键入 | 原生 setter 写 `2019-09` + `input`/`change` + Enter 后值生效；点「添加教育经历」触发重渲染后值仍保留，说明已落到 React state，且不会打开面板 |

因此适配器把「键入 + 重解析回读」作为日期首选路径，月份面板只作为回退；这样也避免无法关闭的残留面板污染后续动作。

## 六、证据文件索引

| 文件 | 内容 |
| --- | --- |
| `create-page.html` / `dom-tree-social.json` | 整页 HTML 与结构树 |
| `fields-social.json` / `tabs-probe.json` | 三类简历的字段清单（标签、name、必填、控件类型、section） |
| `dom-*.html` | 各 section 与控件的原始 outerHTML |
| `brick-select-popup.json` / `brick-select-dropdown.json` | brick-select 弹层结构、选项、回读 |
| `select-evidence.json` | ant-select 学校搜索、虚拟列表、隐藏 key 列表 |
| `date-picker-panel*.json` / `date-picker-write*.json` | 月/日面板结构与写入回读 |
| `error-and-add.json` | 错误态 DOM 与增栏后结构 |
| `radio-school-gate.json` | radio 默认值、学校回读、门控勾选后结构 |
| `apply-info-evidence.json` | 校招/实习应聘信息字段与日面板 |
| `lookup-wk-list.json` | 22 个字典的完整值域 |
| `chunks/` `modules/` `resume.pretty.js` | 源码与反混淆后的表单定义 |
| `live-adapter-acceptance.json` | 真实页适配器验收：25 个动作全部 filled/verified，残留弹层 0 |
