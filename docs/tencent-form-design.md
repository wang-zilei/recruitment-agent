# 腾讯校招简历页：适配器设计（映射 / 状态机 / 失败边界 / Fixture）

设计日期：2026-12-08
依据：`docs/tencent-form-source-analysis.md`（源码契约）、`docs/tencent-site-evidence.md`（真实 DOM 证据）
目标实现：`extension/src/sites/tencent/index.ts`（尚未创建）

## 结论

1. 设计已定稿并**已实现**：适配器、路由注册、脱敏 Fixture、测试与实站字段级验收全部完成。
2. **编码门禁已通过**（2026-12-08 用户授权一次性写入后补齐）：校验失败态、学历=高中字段移除、竞赛获奖名称下拉三项证据均已实站取得，见 `docs/tencent-site-evidence.md` §四之二。
3. 与平安最大的不同：**本页没有区块保存**，多记录是单长表单数组。因此适配器**不实现 `save_record`**，`add_record` 之后直接填下一条；整页只有「提交简历」一个写动作，永不点击。
4. 需要一条**新的结构动作**「展开更多」：硕士/博士会自动展开且导师必填，只有本科/大专的折叠记录要写「研究方向」时才需要。建议作为共享能力加入 `actionTypes`，而不是藏在适配器内部。
5. 三类字段**硬禁止写入**：手机号（触发短信验证码）、已绑定邮箱（触发邮箱验证码）、条款与提交按钮。

## 一、路由与识别

| 项 | 规则 |
| --- | --- |
| URL | `https://join.qq.com/resumeedit.html`（允许 query/hash） |
| detect | 存在 `li#page-resume-sections2` 且其 `.send_title` 文本为「基础信息」；存在 `div.send_bottom` 且含「提交简历」按钮 |
| 不降级 | 命中路由但结构不符时返回 `site_structure_mismatch`，**不降级通用层** |
| platform | `platformIds` 需新增 `'tencent'`（当前为 beisen/feishu/moka/dayee/alibaba/bytedance/pingan/jd/generic） |
| parser | `tencent-element-v1` |
| 注册 | `extension/src/sites/index.ts` 追加 `{ url: 'https://join.qq.com/resumeedit.html', adapter: tencentSiteAdapter }` |
| 交叉验证 | 旧引擎 `extension/legacy/companies/tencent.js`（`authenticated_dom_observed_20260913`）的 placeholder 选择器与本次证据一致，可作为回归对照，但其 manual 清单（日期/多记录/级联）本次已被新证据推翻 |

## 二、采集（capture）设计

| 快照内容 | 规则 |
| --- | --- |
| 区块 | `li#page-resume-sections{N}` → `sectionId`，标题取 `.send_title`；`hide_box` 区块标记 `hidden` |
| 记录 | 按区块选择器取记录列表（教育 `.experience_box`；实习/项目/获奖 `.experience_box > .info_list`；作品链接 `.info_list > .box-continer`），`recordIndex` 为 DOM 顺序 |
| 字段 | `.info_box` → `fieldId = {sectionId}:{recordIndex}:{labelKey}`；`label` 取 `.subtitle`（去掉 `*`）；`required` = `.subtitle.must` |
| 控件类型 | `input` / `textarea` / `select` / `multi_select` / `date` / `date_year` / `cascader` / `radio` / `checkbox` / `dropdown` / `name_search` / `upload` / `button` |
| 占用 | 只传 `occupied: boolean`；多选按 `.el-select__tags .el-tag` 是否存在判断，**不读 `input.value`** |
| 结构元数据 | `addButtonId`（`button#add_btn`，教育取**最后一条记录内**的那个）、`deleteButtonId`（`button#delete_btn`）、`expandButtonId`（文案「更多」）、`gateFieldId`（`.no_experience` 复选框）、`moreContainer`（`.education_more` 是否隐藏） |
| 禁止入快照 | 任何输入值、placeholder 文本、下拉选项全集、用户可编辑文本 |

## 三、映射设计

`路径` 为 `packages/profile` 的标准路径；`变换` 只做同义收敛与降精度，不补造事实。

### 基础信息（s2）

| 页面字段 | Profile 路径 | 变换 | 不可写时的原因 |
| --- | --- | --- | --- |
| 姓名 | `basic.fullName` | 直写 | — |
| 性别 | `basic.gender` | `男`/`女` 直写；`其他`/`不愿透露` → 跳过 | 页面只有两个选项 |
| 国家/地区 | `basic.nationality` | 名称 → 页面候选（中国）；**所在盒子标题是「证件信息」**，需用 `matchLabel` 命中 | 已有简历时 `disabled` → `existing_value_preserved` |
| 证件类型 | `basic.idType` | 别名表（见下）→ `Idcardtype` 名称 | `disabled` → 跳过 |
| 证件号码 | `basic.idNumber` | 直写，**必须先写证件类型**（`idCardValid` 依赖类型） | `disabled` → 跳过 |
| 手机号码 | `basic.phone` | — | **硬禁止**：改动即 `phoneCodeShow` 短信验证码 |
| 邮箱 | `basic.email` | 直写 | **条件禁止**：写入后若出现 `.verify-tip`（邮箱重复）或邮箱验证码弹窗 → 该字段 blocked，不点击「绑定历史简历」 |
| 当前所处地 | `basic.currentLocation` | 级联：区域 → 省 → 城市｜区县；直辖市第三级可能是区县，最后一级按「城市｜区县」顺序尝试 | 无法唯一确定 → 跳过 |
| 微信号 | `basic.wechat` | 直写 | — |
| QQ号 | — | — | `no_profile_source` |
| 紧急联系人 | `basic.emergencyContact` | 直写 | — |
| 紧急联系人电话 | `basic.emergencyPhone` | 直写 | — |
| 个人照片 | — | — | 上传禁止 |

### 意向信息（s3）

全部字段（期望工作城市、是否服从分配、事业群、部门、面试城市、最早可入职时间、实习时长、每周出勤天数、技术方向、课题意愿 1/2/3、科研意愿）**统一跳过**，原因 `user_application_answer_required`：它们是投递专属问题，且随岗位/`applicantType`/`bigTypeId` 变化。

### 教育经历（s4，每条记录）

| 页面字段 | Profile 路径 | 变换 | 备注 |
| --- | --- | --- | --- |
| 学历 | `education[].level` | 别名表 → `Education` 名称（本科/硕士研究生/博士研究生/大专/高中） | 决定后续字段可见性与必填 |
| 学校名称 | `education[].school` | 直写（`NameSearch` 自由文本） | 可选点候选，不强制 |
| 目前就读地 | `education[].schoolLocation` | 级联（区域/省/市） | **仅 `recordIndex=0` 存在** |
| 起止时间 | `education[].start` / `.end` | `yyyy-MM-dd`；仅年月 → `date_precision_insufficient` | 页面 `value-format=yyyy-MM-dd`，不补造日 |
| 院系 | `education[].college` | 直写 | 学历=高中时隐藏 |
| 专业 | `education[].major` | 直写（`NameSearch`） | 学历=高中时隐藏 |
| 成绩排名 | `education[].classRanking` / `.majorRanking` | 归一化后匹配 `前5%/前10%/前20%/其他`；匹配不到且页面有「其他」→ 写「其他」 | — |
| GPA-GPA | `education[].gpa` | 页面输入框会重写取值（只留数字和点、最多两位小数、0 清空、整数最多三位）。`3.8/4.0` 拆成 `3.8`；多位小数按页面精度降精度；无法解析为数值时保持人工 `gpa_value_not_page_safe`，**不写入被页面改写的值** |
| GPA-BASE | `education[].gpa` | 仅当值形如 `X/Y` 时取 `Y`；否则 `no_profile_source` |
| 导师 | `education[].tutorName` | 直写 | 硕士/博士必填；位于 `.education_more`，折叠时先展开 |
| 实验室 | — | — | `no_profile_source` |
| 研究方向 | `education[].researchDirection` | 直写 | 位于 `.education_more` |
| 论文 | — | — | `no_unique_source`（`papers[]` 与单格文本无唯一映射） |

### 实习经历（s5）/ 项目经历（s6）

| 页面字段 | 实习 | 项目 | 变换 |
| --- | --- | --- | --- |
| 公司 / 项目名称 | `internships[].organization` | `projects[].name` | 直写（公司为 `NameSearch`） |
| 职位 / 角色 | `internships[].role` | `projects[].role` | 直写 |
| 起止时间 | `internships[].start` / `.end` | `projects[].start` / `.end` | `yyyy-MM-dd`；`end` 为空 → 勾「至今」并确认结束端 `disabled` |
| 描述 | `internships[].description` | `projects[].description` | 只映射 `description`，不拼接 `responsibilities`/`achievements` |

门控：Profile 无该组记录时**不勾选**「无实习经历 / 无项目经历」，保持用户决定。

### 获奖信息（s8）

| 页面字段 | Profile 路径 | 变换 |
| --- | --- | --- |
| 获奖类型 | `awards[].type` | 别名表 → `奖学金/竞赛获奖/其他`；匹配不到且页面有「其他」→ 写「其他」 | 决定奖项名称控件类型 |
| 奖项名称 | `awards[].name` | 获奖类型=竞赛获奖 → 必须在 23 个固定候选中精确匹配（`el-option.value` 为 code，末项「其他」=23，**无 allow-create**），无匹配则跳过；其他类型 → 直写 |
| 获奖时间 | `awards[].date` | 降精度到 `yyyy`（页面 `type=year`） |
| 奖项说明 | `awards[].description` | 直写 |

### 其他区块

| 区块 | 决策 |
| --- | --- |
| 内推串码 s0 | `no_profile_source` |
| 简历附件 s1 | 上传禁止 |
| AI 应用技能 s9 | `no_profile_source`（AI 工具&模型 / AI 协作任务 / 相关链接） |
| 语言能力 s10 | 外语考试/等级 + 分数：仅当 `languages[]` 能唯一匹配 `ForeignLevel` 名称时写；开发语言 `no_profile_source`；英语等级/其他语言等级本次未渲染，待渲染后补 |
| 作品或个人主页 s11 | 作品链接 ← `portfolio[].name` + `portfolio[].url`（两者都有才写，最多 5 条）；个人主页链接 `no_profile_source`；作品集与三张图片上传禁止 |
| 资料证明人 s12 | `no_profile_source`（3 个字段） |
| 其他关键信息 s13 | 补充信息 ← `selfEvaluation`（`maxlength=500`）；子公司推送开关、条款、提交/取消**不触碰** |

## 四、别名表（字段级，精确收敛，不做模糊）

| 页面字段 | 页面候选 | Profile 侧可接受写法 |
| --- | --- | --- |
| 证件类型 | 中国-居民身份证 / 护照 / 其他 / 中国-港澳永久身份证 / 中国-台胞证 / 中国-港澳非永久身份证 | 居民身份证、中国居民身份证、身份证 → 中国-居民身份证；护照 → 护照；港澳永久/港澳非永久/台胞证按名称精确；其他 → 其他 |
| 学历 | 本科 / 硕士研究生 / 博士研究生 / 大专 / 高中 | 本科、学士 → 本科；硕士、硕士研究生 → 硕士研究生；博士、博士研究生 → 博士研究生；大专、专科 → 大专；高中 → 高中 |
| 成绩排名 | 前5% / 前10% / 前20% / 其他 | 前 5%、前5%、前10%、前 10%、前20%、前 20%、其他（去空格后比较） |
| 获奖类型 | 奖学金 / 竞赛获奖 / 其他 | 奖学金 → 奖学金；竞赛、竞赛获奖、竞赛类 → 竞赛获奖；其他、荣誉 → 其他（仅当唯一） |
| 竞赛获奖名称 | 23 个固定名称（code 1–23） | 只做全等匹配（去空格、忽略大小写）；英文缩写与别名一律不猜；无法匹配时**不要**退化为「其他」，直接跳过该记录。「其他」=code 23 仅在 Profile 明确写「其他」时使用 |
| 外语等级 | CET-4 / CET-6 / TOEFL / GRE / GMAT / IELTS / TEM / SAT / ACT / CERF | 大小写与连字符归一化后精确匹配 |
| 性别 | 男 / 女 | 男、女（其他/不愿透露不映射） |

## 五、动作状态机

整页：`detect → capture → plan → 逐组执行 → 逐字段回读 → 结束（不保存、不提交）`

单组循环（教育 / 实习 / 项目 / 获奖 / 作品链接）：

1. `locate`：按区块选择器取记录列表，读取每条记录的占用信号与 `.education_more` 折叠态。
2. `expand_record`（仅教育、仅当目标字段在 `.education_more` 且折叠）：点「更多」→ 判据 = 容器由隐藏变可见 → **重新采集该组**。
   触发条件已收窄：学历=硕士/博士时页面**自动展开**且导师必填，无需该动作；只有本科/大专的折叠记录需要写「研究方向」时才需要。
3. `fill`：逐字段「占用检查 → 写入 → 等待重绘 → 回读 → 记录结果」。
4. 日期双端：先写开始端；结束端为空则勾「至今」，判据 = 结束端 `input.disabled === true`；结束端有值则写日期并回读。
5. `add_record`：仅当 Profile 记录数 > 页面记录数时发出；判据 = 记录选择器数量**精确 +1** 且新记录全空；成功后**重新采集整页并重新规划**。
6. 组内任一结构动作失败 → 该组 `blocked`，不再重试（避免重复点击产生空记录）。

不实现 `save_record`。整页不存在「保存当前记录」这一步。

## 六、失败作用域矩阵

| 失败 | 作用域 | 后续动作 |
| --- | --- | --- |
| 候选缺失 / 精度不足 / 无来源 / 无唯一映射 | 字段 | 记 `manual` 或 `failed`，同记录其他字段继续 |
| 字段被 `disabled` 或已有值 | 字段 | `existing_value_preserved`，不覆盖 |
| 字段写入后回读不一致 | 字段 | `failed`，不重试，不回滚用户值 |
| 单条记录日期非法（开始 ≥ 结束） | 记录 | 该记录不再新增下一条，避免写入脏记录 |
| 组门控隐藏（`hide_box`）、组内弹层无法关闭 | 记录组 | 该 `groupId` blocked，**其他组继续** |
| `add_record` 后记录数未 +1 | 记录组 | 该组 blocked，不重试 |
| 出现验证码弹窗（手机 / 邮箱） | 整页 | 立即停止全部写入，`page_verification_required` |
| 出现提交确认弹窗 / 路由离开 `resumeedit.html` | 整页 | 立即停止，`page_blocked` |
| 页面级弹层无法关闭 | 整页 | 立即停止，`page_popup_blocked` |

禁止把单组失败升级为整页 `site_write_failed`。

## 七、运行时能力核对（已按实现回写）

| 问题 | 结论 |
| --- | --- |
| 能否发出结构动作？ | `add_record` 已用。**「展开更多」最终没有新增 action type**：它在 `execute()` 里作为写字段前的前置步骤（点「更多」→ 等 `.education_more` 可见 → 再写），失败返回 `education_more_not_expanded`。理由是新增共享 action type 需要同时改契约、Schema、服务端校验和执行器，而该动作只在本科/大专折叠记录写「研究方向」时需要 |
| 增栏后能否重新采集、重新规划？ | 可以：`runtime.ts` 在 `add_record` 成功后 `capture()` + `buildPlan()` |
| 服务端模型分析 | 站点路由登记任务时传 `skipModel: true`，避免 30 秒模型补充拖慢开始填写 |
| 是否需要 `refreshAfterWrite`？ | **不需要，保持 false**。逐次重采集会把本轮已写入的记录判成「已有值」，导致同一记录剩余字段全部变成 `existing_record_preserved`。控件形态变化改由执行时按真实控件自适应（见下） |
| 失败动作会不会重排造成死循环？ | 结构动作失败即 `blockedGroups.add(groupId)`，不重试；字段失败记 `attempted`，不重排 |
| 单字段失败 vs 整轮 fail-closed？ | 四级作用域（字段/记录/记录组/整页）；`existing_value_preserved` / `existing_record_preserved` / `page_option_not_found` 归为「交由本人处理」，其余失败 fail-closed |
| 无 `save_record` 能否推进记录？ | 可以：`pendingRecordSaveGroup` 只在缺少增栏按钮时阻断，腾讯始终有 `button#add_btn` |

### 执行期关键实现（实站验证得出）

| 问题 | 实现 |
| --- | --- |
| 控件形态在执行前变化 | `execute()` 用 `resolveKind()` 重新解析真实控件，`set_text`↔`select_option` 自动互转（获奖类型写入后奖项名称变下拉） |
| 残留弹层串台 | 打开前先 `closePopups()`，并记录打开前的可见弹层集合，只认**本次新出现**的弹层（`popupAfter`） |
| 后台标签页无文档焦点 | 日期面板由输入框 `focus` 事件打开，`input.focus()` 在未聚焦标签页不触发事件，必须显式派发 `FocusEvent('focus')` |
| 弹层选项延迟渲染 | 选中前用 `untilNode()` 等目标候选真正出现（select / dropdown / cascader / 月表 / 日表），不再直接取当前帧 |
| 级联层级 | 按 `index` 取菜单，不取「最后一个有节点的菜单」，避免克隆或历史状态下误取更深层 |
| 关闭弹层 | body 指针事件 + 失焦；`Escape` 在日期面板深层状态无效 |

## 七之二、真实运行故障与修复（2026-12-08）

| 项 | 内容 |
| --- | --- |
| 现象 | 插件在腾讯页报「页面结构或字段回读失败，已停止后续填写。」 |
| 日志 | Session `f5a7f48f`，`platform=tencent`、`parser=tencent-element-v1`、`ext=0.2.9`；`filled 16 / failed 1 / manual 20 / skipped 24` |
| 直接原因 | `tencent:education:0:gpa`（GPA-GPA）`readback_mismatch` |
| 根因 | Web 简历 `education[].gpa` 是 `"3.8/4.0"`；页面输入框 `@input=limitInput` 会把取值重写成 `3.84`，与计划值不一致 → 回读失败 → 不属于「交由本人处理」→ 整轮 fail-closed，24 个后续动作（含 5 个增栏）全部 `skipped` |
| 修复 | ① GPA 拆成页面两个数值字段（GPA / 满绩绩点），按页面精度降精度；② 无法解析为数值时保持人工，不写入被页面改写的值；③ 回读接受页面规范化结果；④ 级联最后一级增加「城市｜区县」候选，修复同一次运行里 `当前所处地` 的 `page_option_not_found` |
| 验证 | 实站新增学历记录：GPA-GPA=3.8、GPA-BASE=4，10 个动作全部 `filled` 且回读通过；`extension/test/tencent.test.ts` 9 项通过；插件版本 0.2.11 |

## 八、安全边界

| 禁止项 | 原因 |
| --- | --- |
| 点击「提交简历」「取消」 | 提交即投递；取消会离开页面 |
| 勾选/取消条款、子公司推送开关 | 用户决定 |
| 上传简历附件、作品集、精选图片、个人照片 | 文件操作禁止 |
| 写入手机号 | 触发短信验证码 |
| 写入会命中已绑定邮箱的邮箱 | 触发邮箱验证码 |
| 点击「绑定历史简历」 | 账号级操作 |
| 点击删除按钮 | 会删除用户真实记录 |
| 触发 `resumeParser` / `getTxWdResume` | 会改写整张表单 |
| 记录任何答案值到快照、日志、Fixture | 隐私边界 |

## 九、Fixture 场景清单（A 级，脱敏）

| 场景 | 覆盖点 |
| --- | --- |
| F1 空表单初始态 | 13 区块、记录数 1/1/1/1、教育首条展开 |
| F2 已有值保护 | 全部字段占用 → 全部 `existing_value_preserved` |
| F3 教育多记录 + 增栏 | 2 条 → 目标 3 条；`add_btn` 作用域（最后一条记录内）；新增记录全空 |
| F4 实习/项目/获奖多记录 + 增栏 | 区块级 `add_btn`；记录选择器 `.experience_box > .info_list` |
| F5 教育折叠态 | `.education_more` 隐藏 → `expand_record` → 导师/研究方向可写 → 回读 |
| F6 至今 | 结束端为空 → 勾 `sofar_check` → 结束端 `disabled` |
| F7 日期精度 | 仅年月 → `date_precision_insufficient`；获奖时间降精度到年 |
| F8 多选下拉 | 期望工作城市/开发语言按 `.el-select__tags` 回读，`input.value` 为空不误判 |
| F9 奖项名称双形态 | 获奖类型=竞赛获奖 → filterable select（值 code）；其他 → input |
| F10 门控 | 勾选「无实习经历」→ 区块 `hide_box` → 整组跳过且不写入 |
| F11 校验失败态 | `.red_border` + `.verify-tip-no-data` + `studyTimeErr` 文案（复现源码渲染） |
| F12 验证码/提交弹窗 | 出现即整页 blocked，不点击任何按钮 |
| F13 弹层归属 | select/date/cascader/dropdown 挂 `body`；`NameSearch` 列表在字段容器内 |
| F14 锁定态 | 国家地区/证件类型/证件号 `disabled` → 跳过 |
| F15 学历=高中 | 院系/专业 `.info_box` 被 `v-if` 移除 → 不写；`.education_more` 仍折叠 |
| F16 学历=硕士/博士 | `.education_more` 自动展开、导师 `must` → 导师缺失时该记录标 manual |

Fixture 通过只算结构回归，**不能宣称实站可用**。

## 十、B 级实站验收清单

| 项 | 要求 |
| --- | --- |
| 样本 | 用户真实确认简历 + 页面已有值 + 多记录 |
| 覆盖 | 已有值保留、多记录增栏、缺候选、日期跨年、折叠展开、至今、派生隐藏、弹层关闭 |
| 数字 | 必须给出 `filled / failed / manual / skipped` 与结构动作次数 |
| 禁止 | 提交 0 次、上传 0 次、条款改动 0 次、删除 0 次、验证码 0 次 |
| 收尾 | `page.reload()` 后复核值、记录数、弹层数 |

## 十一、实施结果（2026-12-08 已完成）

| 步骤 | 状态 | 产物 |
| --- | --- | --- |
| 契约增加 `platformIds: 'tencent'` | ✅ | `packages/contracts/src/index.ts` + 重新导出 6 份 JSON Schema |
| 站点适配器 | ✅ | `extension/src/sites/tencent/index.ts`（`parser: 'tencent-element-v1'`） |
| 路由注册 | ✅ | `extension/src/sites/index.ts` 追加 `https://join.qq.com/resumeedit.html` |
| 脱敏 Fixture + 测试 | ✅ | `fixtures/tencent/application.html`、`extension/test/tencent.test.ts`（6 项全通过，含 Chromium DOM 回归） |
| B 级实站验收 | ✅ | 真实登录态页面 24 个计划动作全部 `filled` 并回读通过，残留弹层 0，提交 0 次，reload 后页面复原 |

实站验收覆盖：新增学历记录（学历/学校/起止日期/院系/专业/成绩排名/GPA/研究方向）、新增实习记录（公司/职位/起止日期/至今/描述）、新增获奖记录（获奖类型→竞赛获奖→奖项名称下拉 23 项 code 命中→获奖年份→说明）、新增作品链接记录（名称/链接）；已有值记录全部 `existing_record_preserved`，未写入手机号、邮箱、证件与任何意向字段。
