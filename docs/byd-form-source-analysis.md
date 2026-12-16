# 比亚迪校招投递编辑页：源码契约与只读结构清单

日期：2026-12-08。页面：`https://job.byd.com/portal/pc/#/school/schoolPositionApplyEdit`。
证据：匿名抓取的站点 chunk（`.local/byd-src/`）+ 匿名可取的字典接口。未使用登录态，未提交任何表单。

## 2026-12-16 通用层 0.2.42 复测

用户反馈检索到地址、学校候选后字段仍为空。核对 [Element UI 2.15.14 级联源码](https://github.com/ElemeFE/element/blob/v2.15.14/packages/cascader/src/cascader.vue) 后确认，单选过滤框与展示框共用主输入，另设的搜索框属于多选。原脱敏页只模拟独立输入框，漏掉了该分支。现在覆盖了两种输入结构，真实组件测试使用单选。

本地按本页的 `itemName/id` 配置加载 Vue 2.6.14 和 Element UI 2.15.14，使用合成字典，确认级联建议项点击、输入框、菜单关闭和组件 `v-model` 中的 ID 路径。结果仅适用于这个样例，未登录比亚迪或操作用户简历。

| 字段 | 0.2.41 | 0.2.42 |
| --- | --- | --- |
| 国籍 | 未选中 | 亚洲 / 中国 |
| 籍贯 | 选中 | 吉林省 / 长春市 / 朝阳区，排除另一城市的同名区 |
| 毕业学校 | 未选中 | 中国 / 江苏省 / 示范测试大学，排除南校区 |
| 校区所在地址 | 连点两次第一列 | 北京市 / 北京市 / 海淀区，按列等待和点击 |
| 专业 | 未选中 | 管理学 / 工商管理类 / 工商管理 |

旧版 1/5、新版 5/5。点击候选即可让单选控件收起，不执行页面底部的「保存」。重复学校名称无法唯一定位、地址路径不一致或回读变空时保持失败。可复测脚本和隔离安装步骤见 [通用层验证说明](generic-fill-fallback.md)。

## 1. 结论

1. 上次实站采集的页面是 **投递编辑页（chunk-7e88）**，不是交接文档里的 chunk-0fe3。chunk-0fe3 是「新建投递页」，只渲染校园经历、工作经历、语言证书、证书、求职意向 5 个表单，**没有基本信息与教育经历**，不能作为本次表单契约来源。
2. 6 个 `popup_unavailable` 失败字段全部由**通用层 Element UI 覆盖缺口**导致，不是比亚迪私有控件问题：单日期编辑器被识别成 `search_select`、执行器弹层与选项选择器比采集器窄、禁用态没有从内部 input 识别。
3. 比亚迪**没有记录级保存**。增栏是纯前端 `push({ __key: Date.now() })`，页脚唯一写动作是「保存」→ `POST /portal-api/resumeSend/saveResume`；投递 `deliverResume` 不在本页。
4. 起止时间是**同一个 `el-form-item` 内两个独立 `el-date-picker type="date"`**（`value-format="yyyy-MM-dd"`，中间一个 `<span>-</span>`），没有「至今」复选框；保存时拆成 `startTime` / `endTime`。
5. 字典接口**匿名可取**：`GET /portal/api/portal-api/common/queryCodeTree?ids=<code>`，24 个字典已全部落盘，值域、层级和重复标签可直接作为映射与验收依据。
6. 修复顺序建议：**先补通用层 Element UI 覆盖**（一次修复覆盖所有 Element UI 站点），再写 `byd-element-v1` 适配器处理记录容器、区块、增栏与派生字段。

## 2. 对上次复盘的更正

| 上次结论 | 更正 |
| --- | --- |
| 缺少意向职位一/二/三、是否服从调剂、是否服从工作地点安排 | 本页**不存在**这些字段。`intentionJobTypeOne/Two/Three` 只在父组件里做过滤；`isObeyRegulation`、`isObeyWorkPlace` 只存在于 `formData` 与 `rules`，`IntentionForm` 只渲染 3 个字段 |
| 日期范围被拆成两个同名 `search_select`，需合并为 `date_range` | 源码本身就是两个独立 date picker。方向对，但正确语义是「2 成员 + `yyyy-MM-dd` 全日期」，不是通用层现有的年月拆分 |
| 采集数随增栏增长，说明不是一次性建模 | 主因是记录容器未识别：`recordSelector` 没有 `.list-form-container`，整块 `.resume-section` 被当成一条记录 |
| 应优先建立 `byd-element-v1` 专用适配器 | 6 个失败字段全部是通用层缺口。专用适配器只解决记录/区块/增栏/派生字段 |

## 3. 取证方法与证据位置

| 证据 | 位置 | 用途 |
| --- | --- | --- |
| 站点入口与 chunk 清单 | `.local/byd-src/index.html` | 65 个 chunk 的 JS hash |
| 路由与 chunk 绑定 | `.local/byd-src/app.js` | `/school/schoolPositionApplyEdit` → `chunk-commons` + `LvDl` + `chunk-7e88`，模块 `QhVG` |
| 页面组件源码 | `.local/byd-src/byd-chunk-7e88.js`（prettier 展开） | 18 个组件、字段、条件、写动作 |
| 新建投递页（对照） | `.local/byd-src/byd-chunk-0fe3.js` | 证明其不含基本信息与教育经历 |
| 私有包装组件 | `.local/byd-src/byd-chunk-commons.js` | `CodeSelector`（`name: "CodeSelector"`） |
| 控件库 DOM 契约 | `.local/byd-src/chunk-elementUI.js`（Element UI 2.15.14） | select / cascader / date-picker 的类名与事件 |
| 值域 | `.local/byd-src/dicts/*.json` | 24 个字典的完整树 |
| 字段抽取脚本 | `.local/byd-src/extract.cjs` → `byd-fields.json` | 92 个控件的 prop、控件、条件 |

## 4. 页面结构

### 4.1 区块清单（14 个 `.resume-section`）

| # | 区块 | 组件 | 记录 | 增栏按钮文案 | 上限 |
| --- | --- | --- | --- | --- | --- |
| 1 | 基本信息 | BasicForm | 单条 | — | — |
| 2 | 教育经历 | EducationForm | 列表 | `personInfo.addEdu` | 20 |
| 3 | 项目经历 | ProjectForm | 列表 | `personInfo.addProExp` | 20 |
| 4 | 校园经历 | CommunityForm | 列表 | `personInfo.addCampusExp` | 5 |
| 5 | 工作经历 | WorkForm | 列表 | `personInfo.addWorkExp` | 20 |
| 6 | 语言能力 | LanguageSkillForm | 列表 | `personInfo.addLanguage` | 3 |
| 7 | 证书 | CertificateForm | 列表 | `personInfo.addCertificate` | 5 |
| 8 | 求职意向 | IntentionForm | 单条 | — | — |
| 9 | 附加信息 | AddInfoForm | 单条 | — | — |
| 10 | 学术专著 | MonographForm | 列表 | 添加学术专著 | 8 |
| 11 | 奖学金 | ScholarshipForm | 列表 | 添加奖学金 | — |
| 12 | 科研/竞赛获奖 | RcAwardForm | 列表 | 添加科研/竞赛获奖 | 8 |
| 13 | 专利成果 | PatentAchieveForm | 列表 | 添加专利成果 | 8 |
| 14 | 附件 | AttachmentForm | 单条 | — | — |

### 4.2 记录、增栏与删除

- 区块容器 `div.resume-section`，标题 `div.section-title > span.title`，提示 `p.section-tip`。
- 记录容器 `div.list-form-container`，标题 `div.form-header-title`（如「教育经历-1」），删除按钮 `button.delete-button`。
- 每条记录内是独立 `form.resume-form`（`el-form`，`model=formData`，`rules`）。
- 增栏按钮 `button.section-add-button`（`icon="el-icon-circle-plus-outline"`），handler 为 `xxxData.push({ __key: Date.now() })`：**无接口调用、无前置校验、无保存**。
- 删除为 `splice(index, 1)`，禁止点击。
- 结论：多记录必须按「填写 → 增栏 → 重采集 → 重规划」实现，**不实现 `save_record`**。

### 4.3 写动作与安全边界

| 动作 | 触发 | 接口 | 处置 |
| --- | --- | --- | --- |
| 保存 | 页脚 `button.submit-button`，文案「保存」 | `submit()` → `verify()` → `submitOrSave(1)` → `POST /portal-api/resumeSend/saveResume` | 整页写库，建议**人工点击**，不自动 |
| 暂存 | `submitOrSave(0)` | `POST /portal-api/resumeSend/temSaveResume` | 本页无按钮，不涉及 |
| 投递 | — | `POST /portal-api/resumeSend/deliverResume` | 不在本页，禁止 |
| 取消 | 页脚 `button.cancel-button` | — | 禁止 |
| 记录删除 | `button.delete-button` | `resumeSend/<段>/delete` | 禁止 |
| 附件 / 头像上传 | AttachmentForm、AvatarUploader（`el-upload`） | `attachment/uploadFile`、`modify-head-new` | 禁止 |

## 5. 控件契约

### 5.1 CodeSelector（比亚迪私有包装，chunk-commons）

```
name: "CodeSelector"
props: value / code / componentTag(默认 "select") / pickOptionsId / removeOptionsId / joint(默认 true) / noMatchText
options: codeRecord[code]（vuex，节点 { id, itemName, children }），为空时 mounted 调 $getGlobCodeList([code])
componentTag === "cascader" → <el-cascader :props="{ label:'itemName', value:'id' }" :options v-bind="$attrs">
                              + <template slot="empty"><li class="el-cascader__empty-text">
否则                          → <el-select :value v-bind="$attrs"> + <el-option v-for :value="o.id" :label="o.itemName">
cascaderValue: isMultiCode(value) ? value.split("-") : value；isMultiCode = /^\d{4,}(-\d{4,})*-\d{4,}$/
```

关键影响：**模型值是字典 id，不是标签**；`filterable`、`clearable`、`placeholder` 通过 `$attrs` 透传给 Element UI。

### 5.2 Element UI 2.15.14 DOM 契约

| 控件 | 触发 | 弹层 | 选项节点 | 读回节点 |
| --- | --- | --- | --- | --- |
| `el-select` | 点击 shell | `div.el-select-dropdown`（挂 body） | `li.el-select-dropdown__item` | 内部 `input.el-input__inner`（`readonly`，值为选中标签） |
| `el-cascader`（filterable） | 点击 shell，单选检索用可写的 `input.el-input__inner`，多选另设 `input.el-cascader__search-input` | `div.el-popper.el-cascader__dropdown`（挂 body） | 面板态 `div.el-cascader-node` + `span.el-cascader-node__label`；过滤态 `li.el-cascader__suggestion-item` | 内部 `input.el-input__inner`（`presentText`，`showAllLevels` 全路径） |
| `el-date-picker type="date"` | 点击或直接输入 | `div.el-picker-panel`（挂 body） | `td.el-date-table__cell` | 内部 `input.el-input__inner` |

补充事实：
- 过滤态建议项文本为 `pathLabels.join(separator)`，默认分隔符 ` / `，默认 `filterMethod` 为 `node.text.includes(inputValue)`。
- 过滤有 300ms `debounce`（`debounce` 默认 300），执行器等待窗口必须大于该值；建议项容器为 `.el-cascader__suggestion-panel > ul.el-cascader__suggestion-list`。
- date-picker 的 `editable` 默认 `true`，`type="date"` 不在 readonly 列表内 → **input 可直接写入文本**，无需操作面板。
- 通用层 `selectedValueSelector` 里的 `.el-select__selected-item` 是 Element Plus 类名，Element UI 2.15.14 不存在；当前靠 `controlText` 的 `input[readonly]` 兜底才能读到值。

### 5.3 日期范围

- 4 处 `rangeTime`（教育 / 项目 / 校园 / 工作）结构一致：一个 `el-form-item`（label `personInfo.timeRange`）+ 两个 `el-date-picker type="date"`（placeholder `common.start` / `common.end`）+ 中间 `<span>-</span>`。
- 保存时 `parseRangTime` 把 `rangeTime[0]/[1]` 映射为 `startTime` / `endTime`。
- 单日期字段：`birthDay`（身份证有效且已有值时 disabled）、`certificateTime`、两处 `awardDate`。
- 建议：新增「2 成员 + `yyyy-MM-dd`」的 `date_range` 语义，走「写文本 + `input`/`change`/`blur`」，不要按年月拆分。

## 6. 字段清单（按区块）

派生字段保护：`sex`、`birthDay` 的 `disabled = isVaildIDCard && !!formData.<字段>`（`isVaildIDCard = idCardType === 00225 && idCard 非空 && 校验通过`）；`age` 恒为 disabled。三者应按 readonly 处理，不得覆写。

#### 基本信息（BasicForm，单条）

| 字段 prop | 控件 | 候选来源 | 渲染条件 |
| --- | --- | --- | --- |
| `name` | el-input | el-input | 常显 |
| `sex` | code-selector | code-selector code=`0004`（disabled=动态表达式） | 常显 |
| `nationality` | code-selector | code-selector code=`0005`（cascader、filterable） | 常显 |
| `region` | code-selector | code-selector code=`0006` | e.isChina |
| `nativePlace` | code-selector | code-selector code=`0009`（cascader、filterable、clearable） | 常显 |
| `national` | code-selector | code-selector code=`0007`（filterable） | 常显 |
| `politicalStatus` | code-selector | code-selector code=`0008`（clearable） | 常显 |
| `idCardType` | code-selector | code-selector code=`0022` | 常显 |
| `idCard` | el-input | el-input | 常显 |
| `birthDay` | el-date-picker | el-date-picker type=`date` fmt=`yyyy-MM-dd`（disabled=动态表达式） | 常显 |
| `age` | el-input-number | el-input-number（disabled=动态表达式） | 常显 |
| `telephoneType` | code-selector | code-selector code=`0037`（clearable） | 常显 |
| `mobilePhone` | el-input | el-input | 常显 |
| `email` | el-input | el-input（maxlength=50） | 常显 |
| `wxCode` | el-input | el-input（maxlength=50） | 常显 |
| `address` | el-input | el-input（type=textarea、maxlength=200） | 常显 |

#### 教育经历（EducationForm，≤20 条）

| 字段 prop | 控件 | 候选来源 | 渲染条件 |
| --- | --- | --- | --- |
| `recordOfSchool` | code-selector | code-selector code=`0010` | 常显 |
| `isDirectPhD` | code-selector | code-selector code=`0011` | e.isDoctoralDegree |
| `fullTimeOrNot` | code-selector | code-selector code=`0011` | e.formData.recordOfSchool && !e.LOW_PRIMARY_CODES.includes( e.formData.recordOfSchool, ) |
| `fullTimeOrNot` | code-selector | code-selector code=`0011`（disabled=动态表达式） | !(e.formData.recordOfSchool && !e.LOW_PRIMARY_CODES.includes( e.formData.recordOfSchool, )) |
| `schoolOfGradu` | el-input | el-input（clearable、type=text、maxlength=99） | e.isLowRecord |
| `schoolId` | code-selector | code-selector code=`0056`（cascader、filterable、clearable） | !(e.isLowRecord) |
| `schoolOfGradu` | el-input | el-input（clearable、type=text） | !(e.isLowRecord || e.formData.schoolId !== e.OTHER_SCHOOL) |
| `branchCampus` | el-input | el-input（clearable、type=text、maxlength=100） | 常显 |
| `campusAddress` | code-selector | code-selector code=`0009`（cascader） | e.isBachelorDegree |
| `isOverseas` | code-selector | code-selector code=`0011`（disabled=动态表达式） | 常显 |
| `rangeTime` | el-date-picker | el-date-picker type=`date` fmt=`yyyy-MM-dd` | **起** 常显 |
| `rangeTime` | el-date-picker | el-date-picker type=`date` fmt=`yyyy-MM-dd` | **止** 常显 |
| `isRecruitment` | code-selector | code-selector code=`0011` | e.formData.recordOfSchool && !e.MIDDLE_PRIMARY_CODES.includes( e.formData.recordOfSchool, ) |
| `isRecruitment` | code-selector | code-selector code=`0011`（disabled=动态表达式） | !(e.formData.recordOfSchool && !e.MIDDLE_PRIMARY_CODES.includes( e.formData.recordOfSchool, )) |
| `majorId` | code-selector | code-selector code=`0036`（cascader、filterable、clearable） | e.formData.recordOfSchool && !e.MIDDLE_PRIMARY_CODES.includes( e.formData.recordOfSchool, ) |
| `actualMajorName` | el-input | el-input（clearable、type=text） | e.formData.recordOfSchool && !e.MIDDLE_PRIMARY_CODES.includes( e.formData.recordOfSchool, ) && "00361136" == e.formData.majorId |
| `majorCategory` | el-input | el-input（clearable、type=text） | e.formData.recordOfSchool && !e.MIDDLE_PRIMARY_CODES.includes( e.formData.recordOfSchool, ) |
| `researchDirection` | el-input | el-input（clearable、type=text） | e.formData.recordOfSchool && e.HIGH_RECORD_CODES.includes( e.formData.recordOfSchool, ) |
| `standardSchoolSystem` | code-selector | code-selector code=`0118` | e.formData.recordOfSchool && e.UP_JUNIOR_CODES.includes(e.formData.recordOfSchool) |
| `specialCaseDescription` | el-input | el-input（clearable、type=text） | 常显 |

#### 项目经历（ProjectForm，≤20 条）

| 字段 prop | 控件 | 候选来源 | 渲染条件 |
| --- | --- | --- | --- |
| `proName` | el-input | el-input（clearable、type=text、maxlength=50） | 常显 |
| `rangeTime` | el-date-picker | el-date-picker type=`date` fmt=`yyyy-MM-dd` | **起** 常显 |
| `rangeTime` | el-date-picker | el-date-picker type=`date` fmt=`yyyy-MM-dd` | **止** 常显 |
| `proContent` | el-input | el-input（type=textarea、maxlength=500） | 常显 |

#### 校园经历（CommunityForm，≤5 条）

| 字段 prop | 控件 | 候选来源 | 渲染条件 |
| --- | --- | --- | --- |
| `communityName` | el-input | el-input（clearable、maxlength=50） | 常显 |
| `rangeTime` | el-date-picker | el-date-picker type=`date` fmt=`yyyy-MM-dd` | **起** 常显 |
| `rangeTime` | el-date-picker | el-date-picker type=`date` fmt=`yyyy-MM-dd` | **止** 常显 |
| `communityContent` | el-input | el-input（type=textarea、maxlength=500） | 常显 |

#### 工作经历（WorkForm，≤20 条）

| 字段 prop | 控件 | 候选来源 | 渲染条件 |
| --- | --- | --- | --- |
| `companyName` | el-input | el-input（clearable、maxlength=50） | 常显 |
| `rangeTime` | el-date-picker | el-date-picker type=`date` fmt=`yyyy-MM-dd` | **起** 常显 |
| `rangeTime` | el-date-picker | el-date-picker type=`date` fmt=`yyyy-MM-dd` | **止** 常显 |
| `isOverseasWork` | code-selector | code-selector code=`0011`（clearable） | 常显 |
| `overseasWorkPlace` | el-cascader | el-cascader `:options=codeSet.overseaPlaceList`（filterable、clearable） | e.formData.isOverseasWork === e.YES_CODE |
| `workPlace` | code-selector | code-selector code=`0009`（cascader、filterable、clearable） | !(e.formData.isOverseasWork === e.YES_CODE) |
| `dep` | el-input | el-input（clearable、maxlength=50） | 常显 |
| `position` | el-input | el-input（clearable、type=text、maxlength=50） | 常显 |
| `workDesc` | el-input | el-input（type=textarea、maxlength=500） | 常显 |

#### 语言能力（LanguageSkillForm，≤3 条）

| 字段 prop | 控件 | 候选来源 | 渲染条件 |
| --- | --- | --- | --- |
| `languageName` | code-selector | code-selector code=`0035`（filterable、disabled=动态表达式） | 常显 |
| `languageLevel` | el-select | el-select（本地/接口选项） | e.formData.languageName !== e.ENGLISH_CODE |
| `certificate` | el-select | el-select（本地/接口选项） | e.certificateList && e.certificateList.length |
| `certificateName` | el-input | el-input（maxlength=50） | !(e.certificateList && e.certificateList.length) |
| `score` | el-input-number | el-input-number | e.formData.certificate !== e.NOT_JOIN_CERTIFICATE；e.formData.languageName === e.ENGLISH_CODE |
| `score` | el-input | el-input（maxlength=50） | e.formData.certificate !== e.NOT_JOIN_CERTIFICATE；!(e.formData.languageName === e.ENGLISH_CODE) |
| `certificateTime` | el-date-picker | el-date-picker type=`date` fmt=`yyyy-MM-dd` | e.formData.certificate !== e.NOT_JOIN_CERTIFICATE |

#### 证书（CertificateForm，≤5 条）

| 字段 prop | 控件 | 候选来源 | 渲染条件 |
| --- | --- | --- | --- |
| `certificateType` | code-selector | code-selector code=`0019`（filterable） | 常显 |
| `certificateName` | el-input | el-input（maxlength=50） | 常显 |

#### 求职意向（IntentionForm，单条）

| 字段 prop | 控件 | 候选来源 | 渲染条件 |
| --- | --- | --- | --- |
| `preachCity` | code-selector | code-selector code=`0021`（cascader、filterable） | 常显 |
| `intentionWorkPlaceOne` | code-selector | code-selector code=`0024`（cascader、filterable） | 常显 |
| `intentionWorkPlaceTwo` | code-selector | code-selector code=`0024`（cascader、filterable） | 常显 |

#### 附加信息（AddInfoForm，单条）

| 字段 prop | 控件 | 候选来源 | 渲染条件 |
| --- | --- | --- | --- |
| `isWorkedForBYD` | code-selector | code-selector code=`0011` | 常显 |
| `anyRelaWorkInBYD` | code-selector | code-selector code=`0011` | 常显 |
| `accessWay` | code-selector | code-selector code=`0013`（filterable） | 常显 |
| `jobNumberOfRec` | el-input | el-input（type=text） | e.formData.accessWay === e.INTERNAL_RECOMMENDED_CODE |
| `otherAccessWay` | el-input | el-input（clearable、type=text） | e.formData.accessWay === e.OTHER_ACCESS_CODE |
| `pushCode` | el-select | el-select（本地/接口选项）（filterable、clearable） | 常显 |
| `lowExpectedAnnualSalary` | el-input-number | el-input-number | 常显 |
| `highExpectedAnnualSalary` | el-input-number | el-input-number | 常显 |
| `graduateSector` | el-input-number | el-input-number | 常显 |
| `score` | el-input | el-input（clearable、type=text） | 常显 |
| `rank` | code-selector | code-selector code=`0020` | 常显 |
| `failedCoursesNum` | el-input-number | el-input-number | 常显 |
| `isDiscipline` | code-selector | code-selector code=`0011` | 常显 |
| `failedCourses` | el-input | el-input（type=textarea、maxlength=100） | e.formData.failedCoursesNum > 0 |
| `disciplineReason` | el-input | el-input（type=textarea、maxlength=200） | e.formData.isDiscipline === e.YES_CODE |
| `hobby` | el-input | el-input（type=textarea、maxlength=100） | 常显 |

#### 学术专著（MonographForm，≤8 条）

| 字段 prop | 控件 | 候选来源 | 渲染条件 |
| --- | --- | --- | --- |
| `monograph` | code-selector | code-selector code=`0351` | 常显 |
| `monographName` | el-input | el-input（maxlength=100） | 常显 |

#### 奖学金（ScholarshipForm）

| 字段 prop | 控件 | 候选来源 | 渲染条件 |
| --- | --- | --- | --- |
| `scholarship` | code-selector | code-selector code=`0352` | 常显 |
| `scholarshipName` | el-input | el-input（maxlength=100） | 常显 |
| `scholarshipLevel` | code-selector | code-selector code=`0353` | 常显 |
| `awardDate` | el-date-picker | el-date-picker type=`date` fmt=`yyyy-MM-dd` | 常显 |

#### 科研/竞赛获奖（RcAwardForm，≤8 条）

| 字段 prop | 控件 | 候选来源 | 渲染条件 |
| --- | --- | --- | --- |
| `rcAward` | code-selector | code-selector code=`0354` | 常显 |
| `awardInfo` | el-input | el-input | 常显 |
| `awardDate` | el-date-picker | el-date-picker type=`date` fmt=`yyyy-MM-dd` | 常显 |

#### 专利成果（PatentAchieveForm，≤8 条）

| 字段 prop | 控件 | 候选来源 | 渲染条件 |
| --- | --- | --- | --- |
| `patentAchieve` | code-selector | code-selector code=`0355` | 常显 |
| `patentAchieveName` | el-input | el-input（maxlength=100） | 常显 |

## 7. 值域证据（字典）

| code | 用途 | 根数 | 节点数 | 层级 | 重复标签 | 备注 |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| 0004 | 性别 | 2 | 2 | 1 | 0 | 男 `00041` / 女 `00042` |
| 0005 | 国籍 | 6 | 185 | 2 | 0 | 亚洲 `00051` → 中国 `00052`；其他 `0005185` |
| 0006 | 地区 | 4 | 4 | 1 | 0 | 大陆 / 台湾 / 香港 / 澳门 |
| 0007 | 民族 | 59 | 59 | 1 | 0 | — |
| 0008 | 政治面貌 | 14 | 14 | 1 | 0 | — |
| 0009 | 籍贯 / 工作地点 / 校区地址 | 34 | 3673 | 3 | 67 | 重复标签如「朝阳区」×2、「经济技术开发区」×12，**必须按路径匹配** |
| 0010 | 学历 | 8 | 8 | 1 | 0 | 小学 `00102` / 初中 `00104` / 高中 `00105` / 中专 `00106` / 大专 `00103` / 本科 `00107` / 硕士 `00108` / 博士 `00109` |
| 0011 | 是否 | 2 | 2 | 1 | 0 | 是 `00111` / 否 `00112` |
| 0013 | 获知渠道 | 9 | 13 | 2 | 0 | — |
| 0019 | 证书类型 | 214 | 214 | 1 | 0 | — |
| 0020 | 成绩排名 | 7 | 7 | 1 | 0 | 前5% … 其他 |
| 0021 | 宣讲城市 | 31 | 104 | 2 | 0 | 省 → 市 |
| 0022 | 证件类型 | 5 | 5 | 1 | 0 | **身份证 `00225`**（无「居民身份证」写法） |
| 0024 | 意向工作地点 | 24 | 114 | 2 | 0 | 省 → 市 |
| 0035 | 语种 | 62 | 62 | 1 | 0 | — |
| 0036 | 专业 | 13 | 1351 | 3 | 8 | 其他专业 `00361136` 触发「实际专业」输入 |
| 0037 | 电话区域 | 2 | 2 | 1 | 0 | 国内 `003701` / 海外 `003702` |
| 0056 | 学校 | 91 | 5526 | 5 | 21 | 中国 `00561` → 省 → 学校；其他学校 `00564220` 触发「其他学校名称」 |
| 0118 | 标准学制 | 5 | 5 | 1 | 0 | — |
| 0351–0355 | 专著 / 奖学金 / 竞赛 / 专利 | 4–7 | 4–7 | 1 | 0 | — |

匿名接口：`GET https://job.byd.com/portal/api/portal-api/common/queryCodeTree?ids=0005,0009`（返回 `{ code, data }`，`data[code]` 为树）。

## 8. 六个失败字段的根因

| 字段 | 实际控件 | 采集类型 | 失败原因 | 修复层 |
| --- | --- | --- | --- | --- |
| 国籍 | `code-selector` 0005，cascader + filterable | `search_select` | 执行器 `popupSelector` 无 `.el-cascader__dropdown`；`optionSelector` 无 `.el-cascader-node` / `.el-cascader__suggestion-item`；需 2 级路径 | 通用层 |
| 籍贯 | `code-selector` 0009，cascader + filterable + clearable | `cascade` | 同上；且 67 个重复标签，`regionOption` 的唯一性判断会直接拒绝 | 通用层 |
| 出生日期 | `el-date-picker type="date"`，身份证有效且已有值时 disabled | `search_select` | 单日期编辑器未识别为 date；shell 上没有 `disabled` 属性，禁用态未从内部 input 识别 | 通用层 |
| 毕业学校 | `code-selector` 0056，cascader + filterable（prop 为 `schoolId`）；低学历时是 `el-input` | `search_select` | 同国籍；3 级路径 + 21 个重复校名 | 通用层 |
| 工作地点 | `code-selector` 0009，cascader + filterable + clearable | `search_select` | 同籍贯 | 通用层 |
| 获得时间 | `el-date-picker`，`value-format="yyyy-MM-dd"` | `search_select` | 单日期编辑器未识别为 date | 通用层 |
| 记录增栏 `record_count_unchanged` | `recordSelector` 无 `.list-form-container` | — | 增栏后记录数不变 | 比亚迪适配器 |

## 9. 修复划分

### 9.1 通用层（已实现，覆盖所有 Element UI / antd 站点）

实现位置：`extension/src/dom.ts`、`extension/src/capture.ts`、`extension/src/popups.ts`、`extension/src/executor.ts`；回归见 `extension/test/element-ui-controls.test.ts` 与 `fixtures/element-ui/application.html`。

1. 单日期识别为 `date`：`.el-date-editor` / `.ant-picker`（非 range）不再落到 `search_select`。
2. 禁用态从内部 input 判定：新增 `controlDisabled()`，命中 `input[disabled]`、`.is-disabled`、`aria-disabled` 即 `readonly`；执行器同源判断后返回 `not_editable`。
3. 选择器对齐：`popups.ts` 的 `popupSelector` / `optionSelector` 补齐 `.el-picker-panel`、`.el-cascader__dropdown`、`.ant-picker-dropdown`、`.ant-cascader-dropdown`、`.el-cascader-node`、`.el-cascader__suggestion-item`、`.el-date-table td`。
4. 级联建议项按完整标签路径选择。旧版只查找 `input.el-cascader__search-input`，遗漏了单选主输入框，见下文 0.2.42 复测。
5. 日期写入走内部 input：`innerTextInput()` + `nativeWrite`（`input`/`change`/`blur`），不操作日期面板；`date_range` 新增「2 成员 + 全日期」语义（`compoundDateType(label, 2, true)`）。
6. 弹层归属：搜索路径允许复用已打开的弹层（几何唯一命中），避免二次点击把下拉关掉。
7. 读回保持不变：select / cascader 都从内部 input 取值，不依赖 Element Plus 的 `.el-select__selected-item`。

已知限制：cascader 若关闭 `showAllLevels`，回读只含叶子，与写入的整路径不一致，会按 `readback_mismatch` 失败并回滚；当前按失败处理，不放宽校验。

### 9.2 比亚迪专用适配器 `byd-element-v1`（建议 P1）

- `recordSelector` 增加 `.list-form-container`；区块沿用 `.resume-section`，标题取 `.section-title .title`。
- 增栏按钮 `button.section-add-button`，按区块标题匹配；增栏后重采集重规划。
- 不实现 `save_record`；禁止保存、取消、删除、附件与头像上传。
- 派生字段保护：`sex`、`birthDay`、`age`。
- 条件字段：`region`、`isDirectPhD`、`fullTimeOrNot`、`isRecruitment`、`schoolOfGradu` / `schoolId`、`actualMajorName`、`campusAddress`、`jobNumberOfRec`、`otherAccessWay`、`failedCourses`、`disciplineReason`。
- 字典驱动的路径解析：0005、0009、0021、0024、0036、0056。

## 10. 仍需运行时取证（源码无法回答）

1. 弹层归属与关闭条件：cascader / select / date 面板在 body 下的实际层级、是否复用同一 popper、并发打开时的归属判定。
2. `disabled-now` 属性是否有全局指令生效（源码中未见注册）。
3. 字典加载时序：`$getGlobCodeList` 异步，选项未到位时执行器的等待窗口。
4. `verify()` 的报错文案与失败字段定位方式，用于失败作用域划分。
5. 页脚「保存」的可见性、禁用态与 `submiting` 行为。
6. 增栏后 DOM 顺序与 `__key` 稳定性，确认重采集的 `recordIndex` 稳定。
7. 全状态 DOM：初始 / 已有值 / 增栏 / 校验失败 / 禁用，用于脱敏 Fixture。

## 11. 验收顺序（建议）

1. 通用层修复后，用脱敏 Fixture 覆盖 6 类控件：select、2 级 cascader、3 级 cascader、单日期、日期范围、禁用态。
2. 接入 `byd-element-v1`，用同一份脱敏简历跑「基本信息 + 1 条教育 + 1 条项目 + 1 条工作 + 1 条语言」，逐字段回读。
3. 增栏单计；失败字段保持原状并记录原因。
4. 复验映射前后计数与模型诊断（本轮实站 `modelMode=mock`，需先确认真实模型路由）。

## 12. 0.2.5 实站复盘与通用层修正

会话 `2467096c-37d3-491d-aeee-e9eb83521bf3`（扩展 0.2.5，16:10）：`12 filled / 2 failed / 26 manual / 13 skipped`，采集 42 字段。

| 现象 | 根因 | 修正 |
| --- | --- | --- |
| 毕业学校 `popup_not_closed` 之后整轮停止，13 个动作被标 `page_popup_blocked` | 执行器把 `blocked` 置真后，运行时循环直接 `break`，剩余字段全部跳过 | 弹层收不起来不再整轮停止：改为 `residualPopup`，每次动作前先尝试收起；收不起来时只跳过需要点击的动作，纯写入继续 |
| 国籍 `option_not_found` | 上一个字段的残留弹层被几何兜底当成当前字段弹层 | 每次控件操作前先收残留弹层再记录基线；cascader 弹层优先于其他弹层 |
| 是否全日制、是否统招、语种被判 `user_only_control` | 采集时前置字段为空，这些条件字段渲染的是 disabled 分支 | 写入成功后重采集，发现新增可写字段就再规划一次（每轮最多 2 次） |

仍需实站验证：弹层收起策略在真实 Element UI 动画下的成功率，以及条件字段重规划的触发次数。

## 13. 0.2.6 追加：记录识别、一次性增栏与分析可见反馈

本节仍然只用通用层，不引入任何站点专用适配器。

| 问题 | 通用层做法 |
| --- | --- |
| 记录容器不在 `recordSelector` 里，记录归属和增栏失败 | `recordContainers` 增加平台无关兜底：同一父节点下结构相同、且都承载多个控件的重复兄弟节点视为记录（`.list-form-container` 这类结构无需专用选择器） |
| 每次增栏都重新分析，页面分阶段 | `expandRecordsWithoutSave()`：没有门控动作时先把记录按目标条数全部增出来，再只分析一次；每条增栏仍进入本轮结果；一旦新增记录里出现记录级保存按钮就回到逐条流程 |
| 点击后看不出在分析 | `sweepPage()` 采集前完整滚动一遍（同时触发懒加载），`startAnalysisSweep()` 在服务端分析期间持续滚动；不可滚动或非浏览器环境直接跳过 |

回归：`extension/test/element-ui-controls.test.ts` 新增「重复兄弟节点识别记录与增栏」用例，扩展测试 123 项全绿。

## 14. 0.2.7 实站复盘与结果确认修复

会话 `1570ca9d-3d91-496a-b360-9faa9ec48abc`（扩展 0.2.7，17:32）：采集从 34 字段涨到 98–103，回读 `35 filled / 3 failed / 62 manual / 14 skipped`，11 次增栏成功，没有再出现 `page_popup_blocked`。但会话停在 `client_filling`，面板看不到结果。

| 问题 | 根因 | 修正 |
| --- | --- | --- |
| 结果没被服务端确认（`filled_event_pending`） | 一次性增栏用了自造 `expand:...` actionId，服务端 `client-event` 校验要求每个结果都能追溯到已登记动作，报 `unknown_result_action` | 增栏只执行计划里已登记的 `add_record` 动作 |
| 4 轮分析、每轮等模型超时（timeout / exception） | 每次重新规划都走 `analyze-page` + `build-plan` 的模型补充 | 只有首次分析走模型，结构变化后的重新规划加 `skipModel=1`，只用规则 |
| 会话卡在填写中 | 结果确认失败后没有收尾 | 确认失败时补发关闭事件，插件本地仍保留本轮结果 |

## 15. 0.2.8 回归与修复

会话 `02a27a63-863a-4c9d-a2e6-fb171bfcd045`（扩展 0.2.8，17:50）：采集 34 字段、分析成功，但 `transport` 报 `runtime_failed: unknown_property`，一个字段都没填。

| 问题 | 根因 | 修正 |
| --- | --- | --- |
| 整轮在 `build-plan` 就失败 | 0.2.8 把 `skipModel` 放进了 `build-plan` 请求体，服务端严格 schema 校验直接 400 | 后台只转发服务端 schema 认识的字段（显式构造 body），`skipModel` 只走查询参数 |
| 页面一直上下滚动 | 采集前 sweep 与分析期间持续 sweep | 两个滚动都移除，进度只由侧栏状态和诊断体现 |
