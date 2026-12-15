# 快手校招表单填写设计（Ant Design 4.17.21）

## 结论

1. 本轮范围是「识别 → 采集 → 计划 → 写入 → 逐字段回读 → 失败标记」。不保存、不投递、不上传、不登录、不勾选条款。
2. 快手与平安、阿里最大的差异有三点：没有记录级保存，全部记录一次性提交；学校是「字典选择 / 自由输入」双模控件；证件号码会派生出生日期和性别。
3. 适配器已按本设计实现：`extension/src/sites/kuaishou/index.ts`，脱敏 Fixture 回归通过（`extension/test/kuaishou.test.ts` 4 项）。
4. 日期控件已在真实登录页字段级验证：单日期与范围日期均 `filled/verified`。其余字段仍只有 Fixture 回归，不能宣称整站已支持。

证据来源见 `docs/kuaishou-site-evidence.md`。

## 一、覆盖范围与路由

| 项 | 设计 |
| --- | --- |
| 命中 URL | `https://campus.kuaishou.cn/recruit/campus/e/#/campus/job-info/:id/apply` 与 `#/campus/edit-resume` |
| 页面身份 | host 为 `campus.kuaishou.cn`，hash 前缀匹配，且存在 `.edit-resume-page`、`.edit-resume-form-item` 与 `candidateBase` 区块 |
| 适配器 | `extension/src/sites/kuaishou/index.ts`，`platform: 'kuaishou'` |
| 路由策略 | 命中后失败即停，不降级通用层 |
| 展示态 | `#/campus/resume` 只读，不生成任何写动作 |
| 明确不做 | 附件简历上传、解析覆盖、其他附件上传、保存、投递、取消、删除记录、登录、验证码、条款 |

## 二、字段映射表

「无来源」按 playbook 规则直接跳过，不写 manual 原因；必填但无来源的字段由用户补填。

### 基本信息

| 页面字段 | 标准路径 | 变换 | 备注 |
| --- | --- | --- | --- |
| 姓名 | `basic.fullName` | 原样 | 超 25 字符不写 |
| 区号 | `derived.phoneCountryCode` | 原样 | 无法解析时不写，保留页面默认 `+86` |
| 手机 | `basic.phone` | 去掉区号前缀 | 与区号联动校验 |
| 邮箱 | `basic.email` | 原样 | — |
| 国家地区 | `basic.nationality` | 别名表：`中国大陆→中国` | 控件禁用时保留原值 |
| 证件类型 | `basic.idType` | 别名表：`居民身份证→身份证`、`中国居民身份证→身份证` | 禁用时保留原值 |
| 证件号码 | `basic.idNumber` | 原样 | 已有值即 `disabled`，只保留不覆盖 |
| 性别 | `basic.gender` | `男/女` 精确匹配单选 | 与身份证派生冲突时保留站点值 |
| 出生日期 | `basic.birthDate` | `YYYY-MM-DD` | 与身份证派生冲突时保留站点值 |
| 现居地 | `basic.currentLocation.city`，缺失时用 `province` | 文本，最长 25 | 两者都缺则跳过 |
| 招聘信息来源 | 无来源 | 跳过 | 必填，由用户补填 |
| 具体招聘信息来源 | 无来源 | 跳过 | 仅 `otherSource` 时出现 |
| 最高学历 | `derived.highestLevel` | 别名表：`硕士→硕士研究生`、`博士→博士研究生`、`MBA/EMBA→MBA/EMBA` | 派生失败（多条最高标记或无法排序）时跳过 |
| 最高学历学校 | `derived.highestSchool` | 下拉候选精确匹配；无候选时切自由输入 | 双模，见第三节 |
| 最高学历专业 | `derived.highestMajor` | 下拉候选精确匹配 | 967 个候选，必须先过滤 |
| 最高学历毕业日期 | `derived.highestGraduation` | `YYYY-MM-DD` | 与教育经历最大结束日期不一致时按第七节预检处理 |
| 紧急联系人 | `basic.emergencyContact` | 原样 | — |
| 紧急联系人电话 | `basic.emergencyPhone` | 原样 | — |

### 多记录分组

| 分组 | 页面字段 → 标准路径 |
| --- | --- |
| 教育经历 | 学历 → `education[].level`（别名表同上）；起止时间 → `education[].start` + `education[].end`；学校 → `education[].school`；学院 → `education[].college`；专业 → `education[].major`；导师姓名 → `education[].tutorName`；成绩排名 → `education[].majorRanking`（待确认）；实验室 → 无来源，跳过 |
| 实习经历 | 起止时间 → `internships[].start` + `internships[].end`；公司名称 → `internships[].organization`；职位名称 → `internships[].role`；职责描述 → `internships[].description`；工作业绩 → 无来源，跳过（资料目录明确不提供实习成果） |
| 项目经历 | 起止时间 → `projects[].start` + `projects[].end`；项目名称 → `projects[].name`；职务 → `projects[].role`；项目职责 → `projects[].responsibilities`；项目描述 → `projects[].description` |
| 论文 | 论文名称 → `papers[].title`；发布渠道 → `papers[].venue`；作者顺序 → `papers[].authorOrder`（别名表：`一作/第一作者→一作`）；论文链接 → 无来源，跳过 |
| 语言能力 | 语种 → `languages[].name`；听说能力 → `languages[].listeningSpeaking`；读写能力 → `languages[].readingWriting`；能力值别名表：`一般/良好/熟悉/精通` |
| IT 技能 | 技能类别、掌握程度 → 无来源，跳过 |
| 技能证书 | 技能证书 → `certificates[].name` |
| 竞赛获奖 | 竞赛名称 → `awards[].name`；获奖等级 → `awards[].level`；获奖时间 → `awards[].date`；仅消费 `awards[].type` 为竞赛的记录 |
| 其他荣誉 | 荣誉名称 → `awards[].name`；仅消费 `awards[].type` 为荣誉的记录 |
| 作品信息 | 作品名称 → `portfolio[].name`；作品链接 → `portfolio[].url` |

### 投递信息与条件区块

| 页面字段 | 处理 |
| --- | --- |
| 推荐码 | 跳过。属于用户专属内推信息，不补造 |
| 意向地点 | 跳过。本职位仅「北京」一个选项，但资料目录没有目标城市字段（待确认） |
| 留用自评 | 跳过。仅留用实习出现，且无来源 |
| 附件简历 / 其他附件 | 禁止操作 |

## 三、控件适配器设计

| 控件 | 定位 | 写入 | 等待与关闭 | 回读 |
| --- | --- | --- | --- | --- |
| Input / TextArea | `Form.Item` 的 `id`（如 `candidateBase_name`）或 label + 容器 | 原生 setter 写值并派发 `input` / `change` | 无弹层 | 重新读取 `value` 并与计划值比对 |
| Select（showSearch） | `.ant-select-selector`；搜索框 `.ant-select-selection-search-input` | 打开后输入过滤词，读取 `.ant-select-item-option`，唯一精确匹配才点击 | 等待下拉关闭；未关闭按失败处理 | `.ant-select-selection-item` 文本 |
| 学校双模 | label「学校」/「最高学历学校」+ 容器，**无 id** | 先按选择模式过滤匹配；无候选时点击「这里添加」切自由输入再写文本 | 切换后重新采集控件类型 | 选择模式读 `.ant-select-selection-item`；自由模式读 `input.value` |
| Radio.Group | `.ant-radio-group`（id `candidateBase_genderCode`）+ 选项文本 | 点击匹配的 `.ant-radio-wrapper` | 无弹层 | `.ant-radio-checked` 的值或文本 |
| DatePicker | id `candidateBase_birthdate` 等 | 打开面板，导航到目标年月，点击日期单元格 | 等待面板关闭 | 输入框 `value` |
| RangePicker | id 归属待实站确认 | 两端分别写入；结束留空表示「至今」（待实站验证） | 每端写完重查，整组写完确认面板关闭 | 两个输入框 `value` |
| 多选 Select | id `workLocationCodes` | 本轮不写 | — | — |
| 增栏 | 最后一条记录的「添加」按钮（`.action-button`） | 点击 | 以记录数增长为成功判据，随后重新采集 | 记录项数量 |

通用约束：

1. 写入前必须确认控件未 `disabled`；禁用一律保留原值并记录原因。
2. 写入前必须确认字段为空（占用信号来自控件真实值，不看 `placeholder`）。
3. 所有弹层用 `try/finally` 关闭，失败也要关。
4. 选项匹配只用精确匹配，别名表收敛同义词，不做通用模糊。
5. 学校、专业、国家、意向地点候选量大且是虚拟列表，必须先输入过滤词再匹配，禁止滚动查找。

## 四、动作与计划契约

| 项 | 设计 |
| --- | --- |
| 使用动作 | `set_text`、`select_option`、`set_date`、`set_date_range`、`choose_radio`、`add_record`、`read_field` |
| 不使用动作 | `save_record`、`open_popup`、`select_popup_option`、`choose_checkbox` |
| 记录任务 | 用 `recordTasks` 声明每组目标条数，`add_record` 带 `waitFor: record_count` |
| 写入顺序 | 国家地区 → 证件类型 → 证件号码 → 出生日期 → 性别 → 其余基本信息 → 教育经历 → 其他分组 |
| 顺序理由 | 国家地区决定证件类型；证件号码会派生出生日期与性别，写完必须重新采集这两项；最高学历三件套会联动写入唯一空教育记录 |
| 运行时待确认 | `select_option` 是否支持「输入过滤词后再点选」。若不支持，需要扩展 schema（例如 `selectionContext.filterText`）或新增动作类型，编码前必须先确认 |

## 五、状态机

```
路由命中 → 页面身份校验 → 采集 → 计划 → 逐字段写入 + 回读
   → 按分组增栏 → 重新采集 → 重新计划 → 继续写入
   → 全部完成 → 本地一致性预检 → 结束（不保存、不投递）
```

与平安、阿里的差异：

| 维度 | 平安 / 阿里 | 快手 |
| --- | --- | --- |
| 记录保存 | 记录级保存后进入展示态 | 无记录级保存，整表一次提交 |
| 增栏后 | 保存后再新增 | 直接新增，无保存前置 |
| 保存动作 | `save_record` | 不声明；保存会写库并永久锁定证件号码 |
| 展示态回读 | 保存后回读展示态 | 无；本轮只做编辑态逐字段回读 |
| 派生字段 | 少量 | 身份证派生出生日期与性别，国家联动证件类型，最高学历联动空教育记录 |

## 六、失败作用域矩阵

| 失败类型 | 作用域 | 后续 |
| --- | --- | --- |
| 写入失败或回读不一致 | 字段 | 保持原状，标记失败，继续其他字段 |
| 候选缺失或歧义 | 字段 | 不写，标记未覆盖，继续 |
| 控件 `disabled` | 字段 | 保留原值，标记保留或阻断，继续 |
| 学校双模切换失败 | 字段 | 字段失败，继续 |
| 弹层未关闭 | 字段；无法关闭时升级整页 | 先关闭；仍不关闭则整页阻断 |
| 增栏失败 | 记录组 | 该组剩余记录不写，其他分组继续 |
| 页面身份或路由变化 | 整页 | 停止，不写后续字段 |
| 本地预检不一致 | 提示 | 不改写已写入字段，只报告 |

单组失败不得升级为整页失败；只有路由变化、页面身份变化或弹层无法关闭才整页阻断。

## 七、本地一致性预检

写入全部完成后执行，只提示不改写：

1. `graduateDate` 与教育经历最大结束日期是否同日。
2. 最高学历为本科、硕士、MBA 或博士时，教育经历是否含大专或本科记录。
3. 手机号格式与区号是否匹配。
4. 证件号码格式与证件类型是否匹配。
5. 各字段长度是否超限（25 / 50 / 255 / 3000）。
6. 毕业日期是否落在子项目范围（2025-01-01 ~ 2027-10-31），仅提示。

## 八、脱敏 Fixture 场景清单

| # | 场景 | 期望 |
| --- | --- | --- |
| 1 | 空简历首次进入 | 18 个基本信息控件 + 1 条空教育记录可写 |
| 2 | 已有完整简历 | 全部字段保留原值，0 次写入 |
| 3 | 证件号码已有值 | 输入框 `disabled`，保留原值 |
| 4 | 国家为 `CHN` 且已有投递记录 | 证件类型与国家地区 `disabled` |
| 5 | 教育经历 2 条需补第 3 条 | 增栏成功，记录数 2 → 3 |
| 6 | 学校在字典内 / 不在字典内 | 分别走选择模式与自由输入模式 |
| 7 | 专业搜索唯一命中 / 同名多候选 | 唯一命中才写，多候选不写 |
| 8 | 起止时间跨年、结束留空 | 两端分别写入，结束留空按「至今」处理 |
| 9 | 身份证推导值与简历不一致 | 保留站点派生值并标记复核 |
| 10 | 毕业日期与教育经历结束日期不一致 | 预检告警，不改写 |
| 11 | 选择后下拉残留 | 关闭失败按字段失败处理，不影响后续字段 |
| 12 | 实习组增栏失败 | 教育与项目继续填写 |
| 13 | 必填但无来源字段 | 招聘信息来源、意向地点、推荐码保持空白 |
| 14 | 长度超限 | 现居地超 25、职责描述超 3000 均不写 |

## 九、实站取证清单

已完成的日期取证（2026-12-15，ego 浏览器接管已登录页面，只读检查）：

1. 三个日期输入框全部 `readonly`：`candidateBase_birthdate`、`candidateBase_graduateDate`、`educations_0_date` 与结束框。
2. 面板流程是「日期视图 → 点年份按钮 → 十年面板 → 点年份 → 直接回日期视图」，没有月份面板。
3. 十年面板头部只有 `super-prev-btn`、`decade-btn`、`super-next-btn`，单元格是 4 位年份，年代内单元格带 `ant-picker-cell-in-view`。
4. 日期视图头部是 `super-prev-btn`、`prev-btn`、`year-btn`、`month-btn`、`next-btn`、`super-next-btn`；范围选择器渲染两个面板，面板没有 `ant-picker-panel-focused`。
5. 关闭动画期间面板节点仍在 DOM，点击它会把新面板整个关掉。

仍需手动覆盖的交互：

用户执行：

```bash
npm run capture:site-source -- --url "https://campus.kuaishou.cn/recruit/campus/e/#/campus/job-info/12686/apply" --name kuaishou
```

需要手动覆盖的交互：

1. 打开并关闭国家地区、证件类型、区号、性别、招聘信息来源控件。
2. 学校：输入关键词过滤，选择一项；再点「这里添加」切自由输入并返回。
3. 专业：输入关键词过滤并选择。
4. 每组点一次「添加」，并观察增栏后的 DOM 变化（删除不执行）。
5. 输入非法值触发错误态：邮箱 `abc`、手机 `123`、证件号码 `123456`、现居地超 25 字符。
6. 观察已有值、禁用控件与派生字段的实际表现。

## 十、编码门禁与验收

编码前必须同时具备：

1. 本设计与 `docs/kuaishou-site-evidence.md` 的字段、值域、校验契约。
2. 第九节实站 DOM 证据，覆盖全部控件类型与状态。
3. 第三节控件适配器的实测结论（值位置、事件节点、弹层归属、关闭条件、回读方式）。
4. 第五节状态机与第六节失败矩阵。
5. 第八节 Fixture 场景。

验收标准：

1. Fixture 通过只算结构回归，不宣称站点可用。
2. 真实 Chrome 字段级验收必须给出 `filled / 保留 / 失败 / 未覆盖` 数字。
3. 必须覆盖已有值保留、多记录增栏、派生冲突、弹层关闭、无来源必填字段。
4. 最终提交、上传、保存、条款的点击次数必须为 0。

## 十一、已执行决策

| # | 决策 | 结果 |
| --- | --- | --- |
| 1 | 是否执行「保存」 | 不执行。保存会写库并永久锁定证件号码，且失败无字段级反馈 |
| 2 | 意向地点资料字段 | 已新增 `basic.targetLocations`（文本，多个地点用顿号或逗号分隔），适配器按多选写入 |
| 3 | 成绩排名 | 仅当资料值本身是「前 5%」等百分比桶时映射到 `scoreCode`，其他值不写 |
| 4 | `select_option` 过滤输入 | 不需要扩 schema。站点适配器在自己的 `execute` 内完成「输入过滤 → 精确点选」 |
| 5 | 竞赛与荣誉共用 `awards[]` | 按 `awards[].type` 拆分消费；缺 `type` 的记录不写入任何分组 |
| 6 | 派生冲突取值 | 身份证推导的出生日期、性别与资料不一致时保留站点派生值 |
| 7 | 无来源字段 | 招聘信息来源、具体来源、实验室、实习工作业绩、论文链接、IT 技能不生成动作，也不写人工原因 |

## 十二、实现位置

| 项 | 位置 |
| --- | --- |
| 适配器 | `extension/src/sites/kuaishou/index.ts` |
| 路由注册 | `extension/src/sites/index.ts` |
| 平台标识 | `packages/contracts/src/index.ts` 的 `platformIds` |
| 脱敏 Fixture | `fixtures/kuaishou/application.html`、`fixtures/kuaishou/kuaishou-fixture.js` |
| 回归测试 | `extension/test/kuaishou.test.ts` |

实现要点：

1. 字段优先按 antd 生成的 `id` 定位，学校控件无 `id`，按 label 与表单项定位。
2. 区块按标题文本定位，避开重复的 `deliveryInfo` 与分组 id。
3. 下拉先输入过滤词再精确点选，候选必须唯一。
4. 日期通过输入框键入加回车提交，回读输入框值。
5. 已有值、禁用控件、已占用记录一律保留并记录原因。
