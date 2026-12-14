# 腾讯校招简历页：真实 DOM 取证与结构证据

取证日期：2026-12-08
授权页面：`https://join.qq.com/resumeedit.html`（用户已登录 Ego Lite，岗位上下文「行业解决方案-客户成功 / 市场 / 应届实习」）
证据目录：`.local/tencent-source-evidence/2026-12-08/`
结构快照：`live-structure.json`、`live-structure-2.json`（**只含 label、class、控件类型、占用布尔值，不含任何答案值**）

## 结论

1. 页面是 Vue 2 + Element UI 长表单，14 个 `li#page-resume-sections{N}` 区块，单选/多选/日期/级联/自研联想/自研下拉六类控件各有不同的值位置和弹层归属。
2. 记录容器**逐区块不同**：教育是 `.experience_box`，实习/项目/获奖是 `.experience_box > .info_list`，作品链接是 `.info_list > .box-continer`。增栏按钮 `button#add_btn` 在教育是**每条记录内各一个**，在其他区块是**区块级一个**；删除按钮统一 `button#delete_btn`。按钮 id 全页重复，必须按记录作用域定位。
3. 增栏是纯前端 `array.push`：点击后记录数立即 +1，新增记录全字段为空且带删除按钮；**不产生任何网络写请求**，刷新即复原（已验证）。
4. 弹层打开时统一挂 `body`（select / date / cascader / dropdown），只有自研联想 `ul.content_my` 留在字段容器内；`Escape` 可关闭全部弹层且不改变字段值（已验证）。
5. 多选下拉（期望工作城市、开发语言）真实值在 `.el-select__tags .el-tag`，`input.value` 恒空——按 `input.value` 判断会误判为空并覆盖用户值。
6. 本页**没有保存按钮**，底部只有「提交简历」「取消」；所有填写在提交前都不会落库。

## 一、取证方法与边界

| 项 | 做法 |
| --- | --- |
| 只读结构采集 | `page.evaluate` 遍历区块、`.info_box`、控件容器，输出 label / class / 控件类型 / `maxlength` / `disabled` / **占用布尔值**；不读取、不落盘任何输入值 |
| 弹层取证 | 打开 1 个 select、1 个 date、1 个 cascader、1 个 dropdown、1 个联想，采集弹层节点与父子关系后按 `Escape` 关闭，并复核字段占用状态未变 |
| 结构动作取证 | 点击 1 次「添加学历」、1 次「添加实习经历」、1 次「添加作品链接」，采集新增记录结构后 `page.reload()`，复核记录数回到 2/4/3/5/0 |
| 折叠态取证 | 在折叠的教育记录上点击「更多」→ 采集展开后字段 → 点击「收起」→ 复核恢复 |
| 授权一次性写入（2026-12-08，用户授权） | 新增 1 条学历记录并依次选择「高中」「硕士研究生」；新增 1 条获奖记录并选择「竞赛获奖」；全部观察后 `page.reload()` 复原 |
| 校验态渲染 | **不点击提交**：通过页面 Vue 根实例把 `isClickSave` 置真、并对新增学历记录强制 `studyTimeErr=true` + 反序日期，仅触发客户端渲染，不产生任何网络写请求 |
| 未做 | 未点击提交、未勾选/取消条款、未上传文件、未删除任何记录、未写入手机号/邮箱/证件、未触发验证码 |

## 二、全状态目录

| 状态 | 是否实站取证 | 证据 |
| --- | --- | --- |
| 初始（已有简历 + 已有值） | ✅ | 13 个可见区块；教育 2 / 实习 4 / 项目 3 / 获奖 5 / 作品链接 0 条记录；`add_btn` 6 个、`delete_btn` 13 个 |
| 已占用字段保护 | ✅ | 姓名、性别、证件、手机、邮箱、现居地、微信、QQ、意向各下拉、教育/实习/项目/获奖全部记录均已有值 |
| 锁定态 | ✅ | 国家/地区 select 与证件类型 dropdown、证件号 input 均 `disabled` |
| 新增记录后 | ✅ | 教育 2→3（`add_btn` 6→7、`delete_btn` 13→14）；实习 4→5；作品链接 0→1 |
| 折叠/展开（`.education_more`） | ✅ | 首条记录恒展开且无 toggle；`index≥1` 默认折叠，折叠时导师/实验室/研究方向/论文 `offsetParent===null`；「更多」展开、「收起」复原 |
| 门控（无 X 经历） | ✅ | `.el-checkbox.no_experience` 是 `li.send_box` 直接子节点；勾选后整块加 `hide_box`（源码） |
| 至今 | ✅ | `.el-checkbox.sofar_check` 勾选后结束日期 `input.disabled=true` |
| 条件区块缺失 | ✅ | 游戏经历（s7）未渲染；技术方向/课题意愿/科研意愿未渲染；部门单选 0 项 |
| 校验失败态 | ✅ | 客户端强制 `isClickSave=true` 后：7 个 `.verify-tip-no-data`（未填写 ×6 + 「结束时间需晚于开始时间」×1）、6 个 `.input_box.red_border`、1 个 `.input_box.redNew`；已有值记录不出现任何提示 |
| 学历=高中 | ✅ | 新增记录选「高中」后，院系/专业 `.info_box` **从 DOM 移除**（`v-if`，非隐藏）；`.education_more` 仍折叠且保留「更多」toggle |
| 学历=硕士/博士 | ✅ | 选「硕士研究生」后院系/专业恢复；`.education_more` **自动展开**且「更多」toggle 消失；导师 `.subtitle.must`（实验室/研究方向/论文非必填） |
| 获奖类型=竞赛获奖 | ✅ | 奖项名称由 `el-input` 变为 `el-select`（filterable，placeholder「请输入奖项名称」），候选 23 项且 `el-option.value` 为数字 code、`label` 为名称，末项为「其他」=23；无 allow-create |
| 提交后 | ❌ | 永久禁止 |

## 三、记录容器与序号规则

| 区块 | 记录选择器 | 记录标题 | 序号/滚动 class | 增栏按钮 | 删除按钮 |
| --- | --- | --- | --- | --- | --- |
| 教育 s4 | `.send_content > .experience_box` | `当前教育经历` / `先前教育经历-{N}` | `.experience_title.education{N}`（N 从 0 起） | 每条记录内各一个 `button#add_btn`（文案「添加学历」） | `index≥1` 才有 `button#delete_btn`（「删除学历」） |
| 实习 s5 | `.send_content > .experience_box > .info_list` | `实习经历-{N+1}` | `.experience_title.practice_scorll_{N}`（`index>0` 加 `mt-20`） | 区块级 1 个（「添加实习经历」） | 每条记录 1 个（「删除经历」） |
| 项目 s6 | 同上 | `项目经历-{N+1}` | `.project_scorll_{N}` | 区块级 1 个（「添加项目经历」） | 每条记录 1 个（「删除经历」） |
| 获奖 s8 | 同上 | `获奖信息-{N+1}` | `.competition_scorll_{N}` | 区块级 1 个（「添加获奖信息」） | 每条记录 1 个（「删除获奖」） |
| 作品链接 s11 | `.send_content > .experience_box > .info_list > .box-continer` | `作品链接-{N+1}` | `.info_box.accessory_link_{N}` | 区块级 1 个（「添加作品链接」，最多 5 条） | 每条记录 1 个（「删除作品」） |
| AI 链接 s9 | `aiProjectLinksArrary` 行 | 无标题 | 无 | `.urlAddIcon i.el-icon-circle-plus-outline` | `.urlAddIcon i.el-icon-remove-outline`（>1 条时） |
| 个人主页 s11 | `homePageArrary` 行 | 无标题 | 无 | 同上 | 同上 |

增栏判据（已实测）：点击后对应选择器数量 **精确 +1**，新增记录所有输入为空，且新增记录自带 `delete_btn`；教育新增记录的 `add_btn` 也会新增一个。

## 四、结构动作实测结果

| 动作 | 点击目标 | 结果 |
| --- | --- | --- |
| 添加学历 | 第 2 条记录的 `button#add_btn` | 教育 2→3；新记录 `experience_box`，标题「先前教育经历-2 删除学历」，class `experience_title education2`，13 个字段全空，含 `delete_btn` + `add_btn` |
| 添加实习经历 | 区块级 `button#add_btn` | 实习 4→5；新记录 `info_list`，标题「实习经历-5 删除经历」，class `experience_title mt-20 practice_scorll_4`，4 字段全空，仅 `delete_btn` |
| 添加作品链接 | `.info_list > .info_box button#add_btn` | 作品链接 0→1；新记录 `box-continer`，标题「作品链接-1 删除作品」，字段=作品名称/作品链接/密码或提取码 |
| 更多/收起 | 记录内 `button.el-button--text`（文案「更多」/「收起」） | `.education_more` 由隐藏变为可见，4 个字段可写；再点「收起」恢复隐藏 |
| 复原 | `page.reload()` | 记录数回到 2/4/3/5/0，`add_btn` 6、`delete_btn` 13（证明无自动保存、无写请求） |

## 四之二、条件字段与校验态实测（授权写入后）

| 场景 | 操作 | 实测结果 |
| --- | --- | --- |
| 学历=高中 | 新增学历记录 → 学历下拉选「高中」 | 记录字段从 13 个降为 8 个：院系、专业 `.info_box` 被移除；`.education_more`（导师/实验室/研究方向/论文）仍折叠，「更多」toggle 保留 |
| 学历=硕士 | 同一记录改选「硕士研究生」 | 院系/专业恢复且 `must`；`.education_more` 自动展开、toggle 消失；导师 `must=true`，实验室/研究方向/论文 `must=false`；学历回读 `input.el-input__inner.value`=「硕士研究生」 |
| 获奖类型选项 | 打开获奖类型下拉 | 3 项，`el-option` 的 `value/label`：1=奖学金、2=竞赛获奖、3=其他 |
| 竞赛获奖名称 | 获奖类型选「竞赛获奖」 | 奖项名称控件由 `el-input` 变为 `el-select`；候选 23 项，code 1–23，末项「其他」=23；选项 `value` 是 code、`label` 是名称 |
| 校验失败态 | 根实例 `isClickSave=true`（**未点击提交**） | 7 个 `.verify-tip-no-data`：教育 5（学校名称/院系/专业/导师=「未填写」，起止时间=「结束时间需晚于开始时间」）+ 获奖 2（奖项名称/获奖时间=「未填写」）；6 个 `.input_box.red_border`；时间错误框用 `.input_box.redNew`；已填记录零提示 |
| 复原 | `page.reload()` | 记录数回到 2/4/3/5/0，`add_btn` 6、`delete_btn` 13，可见提示 0，`isClickSave=false` |

## 五、弹层归属与关闭信号

| 控件 | 打开后弹层节点 | 挂载位置 | 选项节点 | 关闭信号 |
| --- | --- | --- | --- | --- |
| `el-select` | `.el-select-dropdown.el-popper` | `body` | `li.el-select-dropdown__item`，当前值带 `selected`（学历实测 5 项） | `Escape`，弹层消失且值不变 |
| `el-date-picker`（date） | `.el-picker-panel.el-date-picker.el-popper` | `body` | `table.el-date-table` / `el-year-table` / `el-month-table`；`.el-date-picker__header-label` 显示「2025 年」「9 月」；`.el-picker-panel__icon-btn.el-date-picker__prev-btn`（双箭头=年、单箭头=月）；存在 `td.today` | `Escape` |
| `el-date-picker`（year） | 同上（`type=year`） | `body` | `table.el-year-table`；`picker-options` 禁未来 | `Escape` |
| `el-cascader` | `.el-popper.el-cascader__dropdown.nationRelationCascader-poper` | `body` | 3 个 `.el-cascader-menu`；节点 `li.el-cascader-node`，当前路径带 `in-active-path`（首列=区域：中国大陆/亚太/美洲/欧洲/中东及非洲；实测 38 节点） | `Escape` |
| `el-dropdown` | `.el-dropdown-menu.el-popper` | `body` | `li.el-dropdown-menu__item`，首项为「请选择」（外语等级实测 11 项） | `Escape` |
| `NameSearch` | `ul.content_my` | **字段容器内**（`div.select.active`） | 无 class 的 `li`；点击容器即 focus 并按当前值触发联想（实测返回 3 条） | `blur`（`hideList`），选中用 `mousedown` |

补充：两个级联（`ref=nationRelationCascader` 就读地、`ref=nationRelationCascader2` 当前所处地）**共用同一 `popper-class`**，不能靠弹层 class 区分，必须用触发元素定位。

## 六、控件写入与回读规则

| 控件 | 写入方式 | 回读 | 占用判断 |
| --- | --- | --- | --- |
| `el-input` / `el-textarea` | 原生 setter 写 `value` + 派发 `input`（Vue 2 `v-model`） | `input.value` / `textarea.value` | 值非空 |
| `el-select` 单选 | 打开 → 在 `body` 可见弹层内点 `li.el-select-dropdown__item`（按文本精确匹配） | `input.el-input__inner.value`（显示选中 label） | 值非空 |
| `el-select` 多选 | 同上，可点多个；不要用 `input.value` 判断 | `.el-select__tags .el-tag` 文本集合 | 存在 tag |
| `el-date-picker` | 打开 → 年表/月表/日表逐级点击 → 关闭后回读 | `input.el-input__inner.value`（`yyyy-MM-dd` / `yyyy`） | 值非空 |
| `el-cascader` | 打开 → 逐级点击 `.el-cascader-node` | `input.el-input__inner.value`（路径文本） | 值非空 |
| `el-radio` | 点击目标 radio 的 `.el-radio__inner` / label | `.el-radio.is-checked` 文本 | 存在 checked |
| `el-checkbox` | 点击 `.el-checkbox__inner` | `.is-checked` | 存在 checked |
| `el-dropdown` | 点击 `.el-dropdown-link` → 在 `body` 弹层点 `li.el-dropdown-menu__item` | `.el-dropdown-link` 文本，且无 `.place-select` | 无 `.place-select` |
| `NameSearch` | 原生 setter 写 `input.inp` + `input` 事件；如需精确候选可 `mousedown` 点 `li` | `input.inp.value`（`v-model.trim`，前后空格被裁剪） | 值非空 |

## 七、字段级 DOM 证据

「本次占用」是取证时刻的布尔信号，不含具体值；同一区块多记录时字段结构一致，仅列一次。

### s0 内推串码
| 页面字段 | 必填 | 控件与关键属性 | 本次占用 | 回读方式 |
| --- | --- | --- | --- | --- |

### s1 简历附件
| 页面字段 | 必填 | 控件与关键属性 | 本次占用 | 回读方式 |
| --- | --- | --- | --- | --- |

### s2 基础信息
| 页面字段 | 必填 | 控件与关键属性 | 本次占用 | 回读方式 |
| --- | --- | --- | --- | --- |
| 个人照片 | 否 | upload accept=.jpg,.png | 否 | 不写 |
| 姓名 | 是 | input maxlength=25 | 是 | input.value |
| 性别 | 是 | 2 × el-radio（男/女），无 el-radio-group 包裹 | 是 | .el-radio.is-checked 文本 |
| 证件信息 | 否 | input disabled + select disabled | 是 | input.value / input.el-input__inner.value |
| 个人证件 | 是 | el-dropdown（证件类型）+ input(maxlength=20) | 是 | .el-dropdown-link 文本 + input.value |
| 手机号码 | 是 | 区号 el-select(.my-selent-phone) + input(maxlength=13) | 是 | 区号选中项 + input.value |
| 邮箱 | 是 | input maxlength=50 | 是 | input.value |
| 当前所处地 | 是 | el-cascader（3 级，popper-class=nationRelationCascader-poper） | 是 | input.el-input__inner.value（路径文本） |
| 微信号 | 否 | input maxlength=40 | 是 | input.value |
| QQ号 | 否 | input maxlength=15 | 是 | input.value |
| 紧急联系人 | 否 | input maxlength=15 | 否 | input.value |
| 紧急联系人电话 | 否 | input maxlength=13 | 否 | input.value |

### s3 意向信息
| 页面字段 | 必填 | 控件与关键属性 | 本次占用 | 回读方式 |
| --- | --- | --- | --- | --- |
| 期望工作城市 | 是 | el-select 多选（至多三个） | 是 | .el-select__tags .el-tag 文本（input.value 恒空） |
| 除上述选择外，是否还接受其他城市分配 | 是 | 2 × el-radio（是/否） | 是 | .el-radio.is-checked 文本 |
| 感兴趣的事业群 | 是 | input + select | 是 | input.value / input.el-input__inner.value |
| 感兴趣的部门 | 否 | el-radio 列表（选事业群后才有选项，本次 0 项） | 否 | .el-radio.is-checked 文本 |
| 参加面试城市 | 是 | input + select | 是 | input.value / input.el-input__inner.value |
| 最早可入职时间 | 是 | date(date) | 是 | input.el-input__inner.value |
| 实习时长 | 是 | input + select | 是 | input.value / input.el-input__inner.value |
| 每周可出勤天数 | 是 | input + select | 是 | input.value / input.el-input__inner.value |

### s4 教育经历
| 页面字段 | 必填 | 控件与关键属性 | 本次占用 | 回读方式 |
| --- | --- | --- | --- | --- |
| 学历 | 是 | input + select | 是 | input.value / input.el-input__inner.value |
| 学校名称 | 是 | NameSearch（div.select > input.inp, maxlength=100） | 是 | input.inp.value（自由文本，候选 ul.content_my > li 用 mousedown 选中） |
| 目前就读地 | 是 | el-cascader（3 级，popper-class=nationRelationCascader-poper） | 是 | input.el-input__inner.value（路径文本） |
| 起止时间 | 是 | 2 × el-date-picker(type=date, value-format=yyyy-MM-dd) + 至今 el-checkbox.sofar_check | 是 | input.el-input__inner.value（至今勾选后结束端 disabled） |
| 院系 | 是 | input maxlength=100 | 是 | input.value |
| 专业 | 是 | NameSearch（div.select > input.inp, maxlength=100） | 是 | input.inp.value |
| 成绩排名 | 否 | input + select | 是 | input.value / input.el-input__inner.value |
| GPA-GPA | 否 | input maxlength=50 | 是 | input.value |
| GPA-BASE | 否 | input maxlength=50 | 是 | input.value |
| 导师 | 是 | input maxlength=50 | 是 | input.value |
| 实验室 | 否 | input maxlength=50 | 否 | input.value |
| 研究方向 | 否 | input maxlength=50 | 否 | input.value |
| 论文 | 否 | — | 否 |  |
| 论文 | — | el-textarea maxlength=1000 | 否 | textarea.el-textarea__inner.value |

### s5 实习经历（门控 checkbox：无实习经历）
| 页面字段 | 必填 | 控件与关键属性 | 本次占用 | 回读方式 |
| --- | --- | --- | --- | --- |
| 公司 | 是 | NameSearch（div.select > input.inp, maxlength=100） | 是 | input.inp.value |
| 职位 | 是 | input maxlength=100 | 是 | input.value |
| 起止时间 | 是 | 2 × el-date-picker(type=date, value-format=yyyy-MM-dd) + 至今 el-checkbox.sofar_check | 是 | input.el-input__inner.value（至今勾选后结束端 disabled） |
| 描述 | 否 | — | 否 |  |
| 描述 | — | el-textarea maxlength=1000 | 是 | textarea.el-textarea__inner.value |

### s6 项目经历（门控 checkbox：无项目经历）
| 页面字段 | 必填 | 控件与关键属性 | 本次占用 | 回读方式 |
| --- | --- | --- | --- | --- |
| 项目名称 | 是 | input maxlength=100 | 是 | input.value |
| 在项目中担任的角色 | 是 | input maxlength=100 | 是 | input.value |
| 起止时间 | 是 | 2 × el-date-picker(type=date, value-format=yyyy-MM-dd) + 至今 el-checkbox.sofar_check | 是 | input.el-input__inner.value（至今勾选后结束端 disabled） |
| 描述 | 否 | — | 否 |  |
| 描述* | — | el-textarea maxlength=1000 | 是 | textarea.el-textarea__inner.value |

### s8 获奖信息（门控 checkbox：无获奖信息）
| 页面字段 | 必填 | 控件与关键属性 | 本次占用 | 回读方式 |
| --- | --- | --- | --- | --- |
| 获奖类型 | 是 | input + select | 是 | input.value / input.el-input__inner.value |
| 奖项名称 | 是 | 获奖类型=竞赛获奖 → el-select(filterable，值为 code)；否则 el-input(maxlength=100) | 是 | 下拉时读选中项文本；输入框时读 input.value |
| 获奖时间 | 是 | el-date-picker(type=year, value-format=yyyy, 禁未来) | 是 | input.el-input__inner.value |
| 奖项说明 | 否 | — | 否 |  |
| 奖项说明 | — | el-textarea maxlength=500 | 是 | textarea.el-textarea__inner.value |

### s9 AI应用技能
| 页面字段 | 必填 | 控件与关键属性 | 本次占用 | 回读方式 |
| --- | --- | --- | --- | --- |
| 请列出你常用的 AI 工具&模型 | 否 | — | 否 |  |
| 请描述一个或多个你与AI协作完成的项目或任务 | 否 | — | 否 |  |
| 相关项目或作品链接 | 否 | input maxlength=100 | 否 | input.value |
| 请列出你常用的 AI 工具&模型* / 请描述一个或多个你与AI协作完成的项目或 | — | el-textarea maxlength=1000 rows=4 | 是 | textarea.el-textarea__inner.value |

### s10 语言能力
| 页面字段 | 必填 | 控件与关键属性 | 本次占用 | 回读方式 |
| --- | --- | --- | --- | --- |
| 外语考试/等级 | 否 | el-dropdown + 分数 input(maxlength=20) | 是 | .el-dropdown-link 文本 + input.value |
| 开发语言 | 否 | el-select 多选 | 是 | .el-select__tags .el-tag 文本（input.value 恒空） |

### s11 作品或个人主页 可展示作品集或其他附件
| 页面字段 | 必填 | 控件与关键属性 | 本次占用 | 回读方式 |
| --- | --- | --- | --- | --- |
| 个人主页链接 | 否 | input maxlength=100 | 是 | input.value |

### s12 资料证明人
| 页面字段 | 必填 | 控件与关键属性 | 本次占用 | 回读方式 |
| --- | --- | --- | --- | --- |
| 以上资料证明人 | 否 | input maxlength=50 | 否 | input.value |
| 证明人身份 | 否 | input maxlength=50 | 否 | input.value |
| 联系电话 | 否 | input maxlength=13 | 否 | input.value |

### s13 其他关键信息 为了更好地了解您的背景与特长，增加…
| 页面字段 | 必填 | 控件与关键属性 | 本次占用 | 回读方式 |
| --- | --- | --- | --- | --- |
| 补充信息 | 否 | — | 否 |  |
| 补充信息* | — | el-textarea maxlength=500 | 是 | textarea.el-textarea__inner.value |
## 七之二、B 级实站字段级验收（2026-12-08）

方法：把适配器打包成 IIFE 注入真实登录态页面，按运行时同样的顺序执行「采集 → 计划 → 逐动作执行 → 回读 → 增栏后重采集重规划」，全程不点击提交，结束后 `page.reload()` 复原。

| 项 | 结果 |
| --- | --- |
| 计划动作 | 24 个，全部 `filled` 且 `adapter.verify()` 通过 |
| 新增学历记录 | 学历、学校名称、起止日期（双端）、院系、专业、成绩排名、GPA、研究方向（自动展开「更多」后写入） |
| 新增实习记录 | 公司、职位、开始日期、至今（勾选后结束端 `disabled`）、描述 |
| 新增获奖记录 | 获奖类型=竞赛获奖 → 奖项名称控件变下拉 → 命中 23 项候选中的「蓝桥杯大赛」→ 获奖年份 → 奖项说明 |
| 新增作品链接记录 | 作品名称、作品链接 |
| 保护 | 已有值记录全部 `existing_record_preserved`；手机号/邮箱/证件/意向字段未写入 |
| 残留弹层 | 0 |
| 提交/上传/删除/条款 | 0 次 |
| 复原 | reload 后记录数回到 2/4/5/0，`add_btn` 6、`delete_btn` 13 |

执行期修正（均已落到实现）：控件形态执行前变化需自适应动作类型；残留弹层必须按「本次新出现」隔离；日期面板需显式派发 `focus`；选项与月/日单元格需等待渲染；级联按层级取菜单。

## 八、缺口状态

2026-12-08 授权写入后，原 3 项编码门禁缺口全部补齐：

| 原缺口 | 状态 | 证据 |
| --- | --- | --- |
| 校验失败态 DOM | ✅ 已补 | §四之二（客户端强制渲染，未提交） |
| 学历=高中字段隐藏 | ✅ 已补 | §四之二（院系/专业被 `v-if` 移除） |
| 竞赛获奖名称下拉 | ✅ 已补 | §四之二（23 项 code 候选，无 allow-create） |

仍然**不取证、且设计层硬禁止**的项：

| 项 | 原因 |
| --- | --- |
| 手机号验证码弹窗、邮箱验证码弹窗 | 触发即进入验证码流程 |
| 证件类型下拉（当前 `disabled`） | 已有简历锁定，写入无意义 |
| 提交后行为（`succeed.html`） | 提交即投递，永久禁止 |
| 游戏经历区块、技术方向/课题意愿/科研意愿 | 当前岗位不渲染；换岗后按同一方法只读补采 |
