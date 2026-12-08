# 平安招聘简历页取证与适配设计

取证日期：2026-12-08  
授权页面：`https://talent.pingan.com/recruit/personalcenter.html#/resume?resumeId=`  
实现：`extension/src/sites/pingan/index.ts`  
脱敏回归：`fixtures/pingan/application.html`、`extension/test/pingan.test.ts`

## 结论

平安个人中心简历页应作为独立公司站点接入，不能继续依赖通用层。页面是 Vue 2 + Element UI，不是 Element Plus；一份简历被拆成多个 `form.el-form.resume`，控件值主要在 Element 包装组件和真实事件节点中，不在稳定 `name` 属性中。

当前首版适配覆盖 6 个可见模块和项目增栏，采用精确 URL、label 绑定、真实指针事件和逐字段回读。现有字段保持原状，保存、上传、登录、条款和提交均不执行。

## 真实结构

1. 页面根容器为 `.cv-module .cv-wrapper > div`，模块标题在 `.title-wrapper .title`。
2. 当前登录态只读采集到 9 个可见模块：基本信息、联系信息、平安亲属、求职意向、薪酬信息、工作经历、外部兼岗、教育经历、项目经历。
3. 当前可见表单 6 个，均使用 `form.el-form.resume`：基本信息、联系信息、求职意向、薪酬信息、工作经历、教育经历。
4. 重复记录容器为 `.content > .experience`；初始新增入口为 `.newAdd.center`，已有记录保存后切换为 `.add.right` 且文案为“添加”。
5. 页面共采集 41 个字段；联系方式已有区号、手机和邮箱占用，适配器没有读取或上传其当前值。
6. 当前页面项目经历无记录且“添加项目经历”可见；工作和教育各有一张初始空白记录，但新增入口在当前态不可用。

## 源码数据契约

页面运行资源包含：

- `/recruit/static/js/group-center.88234edd.js`
- `/recruit/static/js/personalcenter.05092570.js`
- `/recruit/static/js/166.004b05da.js`
- `/recruit/static/js/706.5efdef10.js`

源码配置确认了提交字段和控件类型，例如：

| 模块 | 提交字段 | 控件 |
| --- | --- | --- |
| 基本信息 | `name`、`gender`、`dateOfBirth`、`highestDegree`、`nationality`、`hometownArr`、`idType`、`nation`、`politicalStatus`、`tall` | input、radioGroup、datepicker、select、cascader |
| 联系信息 | `zoneCode`、`mobile`、`email` | select、input |
| 求职意向 | `residence`、`purposeCity`、`toworkDate` | cascader、select |
| 工作经历 | `companyName`、`department`、`title`、`startDate`、`endDate`、`description` | input、datepicker、textarea |
| 教育经历 | `schoolName`、`majorArr`、`degree`、`diploma`、`unifiedRecruit`、`startDate`、`endDate` | autocomplete、cascader、select、datepicker |
| 项目经历 | `name`、`startDate`、`endDate`、`description`、`projectRole` | input、datepicker、textarea |
| 证书 | `certTypeKind`、`certificateName`、`gainDate` | select、input、datepicker |
| 语言技能 | `languageType`、`languageLevel` | select |

所有日期配置均为 `yyyy-MM-dd`。Web 简历只有年月时必须保持人工，不补造日。

## 控件事件与回读

| 控件 | 触发节点 | 弹层与选择 | 回读 |
| --- | --- | --- | --- |
| 文本/textarea | 原生 `input`、`change` | 无 | 目标节点 `value` |
| Element 下拉 | `.el-select input` 的鼠标按下、抬起和点击 | 当前可见 `.el-select-dropdown.el-popper`，点击 `.el-select-dropdown__item` | `input.value` 与目标 label |
| 级联 | `.el-cascader input` | 可见 `.el-cascader__dropdown`，按菜单逐级点击 `.el-cascader-node` | `input.value` 包含目标路径 |
| 日期 | `.el-date-editor` 的真实指针事件 | 年表、月表、日表逐级点击；弹层挂到 `body` | `input.value` 等于 `yyyy-MM-dd` |
| 单选 | `.el-radio-button__inner` | 当前 radios | 被选中的 radio 所属按钮文本 |
| 至今 | `.el-checkbox` | 当前 checkbox | `checked` |

日期证据补充：仅调用 `input.click()` 不会打开日期面板；必须发送 `mousedown -> mouseup -> click`。关闭使用页面外部指针事件，不能假定 `Escape` 生效。

## 字段映射

1. 姓名、性别、出生日期、国籍/地区、籍贯、证件类型、民族、政治面貌、身高直接读取已确认 Web Profile。
2. 最高学历从全部已确认教育记录中选已知最高层级，不依赖可选的“是否最高学历”标记；手机号仅在区号为 `+86` 时去掉国家码写入。
3. 工作经历映射单位、部门、职位、起止日期和工作描述；工作年限由已确认工作区间去重后计算，若存在开放结束或无效日期则保持人工。岗位级别、境外经历、证明人和证明人联系方式没有 Web 来源，保持人工。
4. 教育经历映射学校、专业、学位、学历、学习形式和起止日期。专业需要 `majorCategory + major` 两级路径。页面词表转换固定为：`学士学位 → 学士`、`硕士学位 → 硕士`、`博士学位 → 博士`、`无学位 → 无`；`硕士 → 硕士研究生`、`博士 → 博士研究生`、`专科 → 大专`；`全日制统招 → 全国统招`。其他无法唯一对应的值保持人工。
5. 证件类型在国籍写入后异步加载选项，执行器打开下拉后等待目标候选出现，不立即判定为空。页面选项为“身份证、NRIC、FIN”时，Web 的 `居民身份证/中国居民身份证/身份证` 统一映射为页面 `身份证`，不使用宽泛相似度匹配。
6. 民族优先使用同值；省写如 `汉 → 汉族` 只在标准民族名唯一时补齐。政治面貌固定映射 `中共党员 → 中国共产党党员`、`民主党派 → 其它党派`，`共青团员` 和 `群众` 保持同值；预备党员和无明确对应项保持人工。
7. 项目经历映射名称、起止日期、项目描述和职责描述；项目链接等未映射项保持人工。
8. 证书和语言按共享 Profile 的重复记录映射；页面当前隐藏时，不点击展开。
9. 求职意向只映射现居地点；意向地点和到岗时间没有 Web 字段，保持人工。
10. 薪资、是否有平安亲属、外部兼岗、培训、技能和特长兴趣没有对应结构化事实，不由适配器补造。“是否有平安亲属”按投递专属问题记录为需本人处理。

## 结构与安全边界

1. 路由仅接受 `https://talent.pingan.com/recruit/personalcenter.html` 且 hash 为 `#/resume...`；结构校验失败不降级到通用层。
2. 记录只有在该记录初始为空时才自动填写；记录中已有任一值，整条记录保持人工，避免按 DOM 顺序错误关联经历。
3. 增栏同时识别 `.newAdd.center` 和 `.add.right`，并以 `.experience` 数量增长作为成功条件；结构按钮不计入字段成功数。保存后若页面已经自动显示一张新的空白编辑表单，则直接填写该表单，不重复点击“添加”。
4. 工作、教育、项目、实习等区块在平安页面需要先保存当前记录，新增入口才会出现。适配器在当前记录必填字段已回读、无校验错误时点击该表单自己的“保存”；页面进入展示态后重新采集，再点击新增并填写下一条。某组必填未完成时只阻断该组，其他独立经历组继续保存和新增。
5. 不读取或记录用户当前答案值；快照只保留占用信号、label、控件类型和结构元数据。
6. 只允许点击当前经历记录表单内的区块“保存”按钮，不点击最终提交、投递、上传或条款。该边界已获用户明确授权。

## 验收状态

| 项目 | 状态 |
| --- | --- |
| 真实页面只读识别 | 通过：`site / pingan / pingan-element-v1` |
| 真实页面字段采集 | 通过：9 个可见模块、41 个字段 |
| 真实页面写入 | 待用户确认后在授权页执行 |
| 脱敏 Element UI 回归 | 通过：文本、单选、日期、下拉、级联、工作、教育、项目增栏、已有记录保护 |
| 必填字段词表回归 | 通过：最高学历、学士学位、全日制统招、工作年限 |
| 关联下拉与记录循环 | 通过：国籍后异步证件类型、民族、政治面貌、记录保存、`.add.right` 新增 |
| 构建 | 通过：`npm run build --workspace extension` |
| 区块保存 | 脱敏回归通过；真实页面待复验 |
| 最终提交/上传/条款 | 未执行，也不允许执行 |

当前可宣称“平安个人中心简历页已接入专用适配器并通过脱敏回归”。不得宣称真实页面整页填写完成，直到在授权页完成字段级回读并记录版本、覆盖率和失败原因。
