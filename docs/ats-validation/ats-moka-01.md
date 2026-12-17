# 温氏食品集团 Moka 单租户验证（ats-moka-01）

**结论：扩展 0.2.48 在温氏食品集团 Moka 校园招聘申请表上完成真实页字段级验收，会话进入 `closed`。** 本轮审计到 66 行字段、28 行必填，`filled 63 / failed 1 / manual 10 / skipped 0`，必填未填 4 行，页面报错 1 行。唯一失败是岗位专属的「意向工作城市」没有与已确认资料匹配的选项，未伪造答案。**该结论只覆盖这一个租户、一个岗位，不代表 Moka 平台全量支持；当前分支 `codex/ats-moka-01`，待合入 main。**

## 1. 验证结果

### 1.1 最终指标

| 项目 | 结果 |
| --- | --- |
| 扩展版本 | `0.2.48`（manifest、client、package、package-lock、dist 一致） |
| 页面识别 | `platform_moka` |
| 会话状态 | `closed` |
| 字段结果 | `filled 63`（55 个字段 `verified` + 8 次结构增栏） / `failed 1` / `manual 10` / `skipped 0` |
| 覆盖率 | `captured 66`，`verified 55`，`needsUser 8`，`unsupported 2`，`failed 1`，`unaccounted 0` |
| 只读 DOM 审计 | `moka-sugar-v2`，66 行字段、28 行必填、必填未填 4 行、页面报错 1 行 |
| 多记录 | 教育、实习、项目、获奖各 3 条；每条日期完整 |
| 安全边界 | 未上传、未同意条款、未保存、未投递、未点击「预览并提交」 |

### 1.2 必填未填与页面报错

| 位置 | 字段 | 现象 | 判断 |
| --- | --- | --- | --- |
| 申请信息 | 意向工作城市 | `failed / option_not_found:restored`；页面出现字段校验样式 | 岗位只提供「广东云浮市 / 云浮市」，确认简历的目标城市为「上海 / 杭州 / 北京」；没有可确认的匹配项，保持未填 |
| 上传 | 上传简历 | 必填、空 | 文件上传不在自动填写边界内 |
| 求职意向 | 是否接受工作地点调剂 | 人工、空 | 招聘方问题，没有已确认事实 |
| 求职意向 | 招聘信息获取渠道 | 人工、空 | 招聘方问题，没有已确认事实 |

页面报错只有上述「意向工作城市」一处，DOM 审计命中该字段的 Sugar Design 错误样式；最终没有触发整页提交校验。

### 1.3 逐字段结果

完整逐字段状态、原因和 `fieldId` 写入本地报告 `.local/auto-verify-reports/ats-moka-01.json` 的 `results` 数组。下表覆盖全部 74 条结果（重复标签为不同记录）。

| 状态 / 原因 | 数量 | 字段 |
| --- | ---: | --- |
| `filled / verified` | 55 | 性别、证件号码、民族、籍贯、最高学历、毕业时间、自我描述、就读时间×3、学校名称×3、专业名称×3、学历×3、学习形式×3、起止时间×6、公司名称×3、职位名称×3、工作职责×3、项目名称×3、职务×3、项目描述×3、项目中职责×3、获奖时间×3、奖项名称×3 |
| `filled / record_count_increased` | 8 | 重复记录×8（教育、实习、项目、获奖各新增 2 条；结构操作不计入字段成功） |
| `failed / option_not_found:restored` | 1 | 意向工作城市 |
| `manual / existing_value_preserved` | 5 | 姓名、手机区号、手机号码、邮箱、证件类型 |
| `manual / user_only_control` | 1 | 出生日期 (年龄) |
| `manual / user_application_answer_required` | 2 | 推荐码、是否接受工作地点调剂 |
| `manual / unknown_field` | 2 | 期望薪资、招聘信息获取渠道 |

### 1.4 基线对照

改动前先用原 `0.2.45` 在同一租户的另一个岗位申请表跑了一轮基线，避免跳过“先测试现有能力”。基线为 `filled 24 / failed 5 / manual 9 / skipped 7`；5 个失败全部是 `option_not_found:rollback_unverified` 的 Sugar Design 日期字段（毕业时间、就读时间、两处起止时间、第二条获奖时间），并连带阻断后续增栏。基线报告保存在 `.local/auto-verify-reports/ats-moka-01-baseline.json`。

## 2. 源码与运行态取证

### 2.1 页面契约

1. 取证入口为温氏校招租户 `https://app.mokahr.com/campus-recruitment/wens/92366`，当前岗位申请表路径包含 `#/job/.../apply`。页面使用 Moka `recruitment-web-client`（`recruitmentWeb-20261216-1927-b1cc8-release.js`）和 `micro-app-apply-form.release.85b3eb05715fc7515792.js`；加载资源未发现 source map。
2. 只读获取公开表单契约 `/api/get_apply_form/wens?device=pc&site_id=92366&applyMode=campus&hireMode=2&jobId=...`（35,644 字节，原始文件在 `.local/ats-moka-01-evidence/initial/apply-form-contract.json`）：`applyForm.id=116557`、`applyFormUse.id=104891`、`siteId=92366`、`hireMode=2`。
3. 契约定义的可见区块顺序为 `uploadInfo → basicInfo → jobIntention → educationInfo → practiceInfo → projectInfo → awardInfo → selfDescription → updateAccountResume`；`experienceInfo`、`languageInfo` 为 `show:false`，未渲染。
4. 教育背景必填 `startDate/endDate/school/speciality/academicDegree/239561`；上传简历必填 `resumeKey`；个人信息必填 `name/phone/email/gender/birthDate/ethnic/nativePlace/academicDegree/graduateDate`；求职意向必填 `236865/240927`。契约里部分字段（如 `lastSpeciality`、`forwardLocation`）标记必填但该校园岗位未渲染对应控件，不能凭空写入。
5. 租户自定义字段定义：`239561 学习形式` 为「全日制 / 非全日制」；`236865 是否接受工作地点调剂` 为布尔下拉；`240927 招聘信息获取渠道` 为 13 项枚举（温氏招聘官网/公众号、学校就业信息网/公众号、校园宣讲会/双选会、校招微信/QQ群、老师/同学推荐、前程无忧、国聘网、海投网、牛客网、国家大学生就业服务平台（24365）、智联、猎聘、其他渠道）；`249847 职务` 为文本。
6. 源码中的提交函数 `onSubmit` 先执行区块校验、字段校验和授权文本检查，再走显式提交；本轮未点击「预览并提交」。页面加载及字段操作期间观测到的 POST 请求均为读取型接口（岗位信息、个人中心读取、选项字典、埋点等），没有观察到自动保存接口；这不足以外推其他 Moka 租户。

### 2.2 Sugar Design 控件与 DOM 结论

| 组件 / 变体 | 实际 DOM 与值位置 | 执行结论 |
| --- | --- | --- |
| 普通下拉 `Select-`、`select_info`、`bool_info` | 外层 `.sd-Dropdown-container-*`，展示值在 `.sd-Input-display-value-*`；旧式选项为 `.sd-Select-common-item-* > .sd-Menu-container-*` | 先打开，再点击内部 `.sd-Menu-container-*`，关闭后回读展示值 |
| 远程搜索下拉（学校、专业） | `string_info` 行内可写 input；输入 500ms 后请求 `/api/schools/searchV2` 或 `/api/majors/search`；返回前显示「暂无选项」/「加载中」；结果上限 200 | 搜索期间菜单没有选项，不能把空菜单当成可选项；只有结果节点出现后才取候选 |
| 日期下拉 `date_info` | 年/月为直接 `.sd-Menu-container-*`（没有 `.sd-Select-common-item-*` 外壳）；年选项为 2126→1926 共 201 项，月选项为 1–12；选中后展示在 `.sd-Input-display-value-*` | 年、月都必须直接点选项。把 `06` 一类的月份写入搜索框会让 1–12 月全部被过滤为空，这是基线日期失败的根因 |
| 单个年月 `毕业时间` / `获奖时间` | 2 个下拉成员，点选年份后页面会补默认月份 1，再选择目标月 | 按 `month` 处理，不把它当范围 |
| 起止时间 `date_info` | 4 个下拉成员；首次无门控、默认 1 条记录；勾选「至今」后移除结束年和结束月，只剩开始两个下拉 | 四段范围按年月分别点选；「至今」勾选后只保留开始两段并用状态补齐回读 |
| 只读出生日期 `day_info` | `readonly` input，月份面板使用 `.sd-panal-menu-wrapper-*`、`.sd-basic-selector-*` 等结构 | 保持为 `user_only_control`，不猜日期、不改写只读值 |
| 籍贯 `location_info` | 标签页 + `.sd-Tag-container-*` 选项；省份选项可能省略「省」（如「江苏」），最终值写入只读 input（如「江苏 南京市 鼓楼区」） | 按三级标签点击，最终用只读值回读；不能把简称省份当作不匹配 |
| 多记录 | 无「是否有…」门控；每条为 `.apply-fields-* multi-*`，添加按钮为文本「添加」的 `sd-Button`；点击后记录数和字段数同步增加 | 先完成当前记录并回读，再按组增栏、重采集和重规划；不把删除按钮当作填写动作 |
| 必填与错误 | 必填标记是标题内 `.required-asterisk-*` 空 span；字段错误会给控件加 `.error-ssB9wMzEaC`，错误文本节点由 Sugar Input/BaseInput 渲染；保留原有必填和错误 DOM | 只读审计从标题标记和错误节点读取，不输出答案值 |
| 页面级设置 | `block-updateAccountResume` 内 `confirm_info-*` 复选框「同步更新在线简历」，默认已勾选；请求头搜索框位于 `.apply-fields-*` 之外 | 两者都不属于个人资料字段；保持原状，不点击 |

### 2.3 全状态 DOM 表

| 状态 | 已确认事实 | 处理 |
| --- | --- | --- |
| 初始状态 | 35 行字段、18 行必填；页面账号已有姓名/手机/邮箱/证件类型等占用值；无弹层；教育/实习/项目/获奖各 1 条空白记录 | 采集占用只传 Boolean，不读原值；页面级设置和页头搜索不采集 |
| 下拉展开 | 普通下拉弹层在所属 `.sd-Dropdown-container-*` 内可见；日期弹层使用直接 `.sd-Menu-container-*`；加载中的学校菜单没有选项节点 | 打开、点精确项、确认关闭、回读展示值；加载态不误判为已打开选项列表 |
| 日期范围展开 | 初始 4 个年月下拉；点年份会自动补月份 1；勾选「至今」后删除结束年月两个下拉 | 逐段点击；对「至今」使用已有展示节点补齐范围结构并核对开始年月 |
| 远程搜索 | 输入关键词后先出现「暂无选项」/「加载中」，随后替换为 `/api/schools/searchV2` 候选 | 等待有选项的弹层；只接受唯一精确候选；结果慢于 1 秒时不把旧空态当成功 |
| 新增记录 | 教育背景点击「添加」后记录从 1 条变 2 条、字段由 5 行变 10 行；每新增一条都重新采集 | 记录增长才算结构成功；新记录字段按记录序号重规划 |
| 已有值保护 | 姓名、手机区号、手机号码、邮箱、证件类型在页面上已有值 | 只记 `existing_value_preserved`，不覆盖 |
| 校验失败 | 页面显式提交才会执行整表校验；本轮未触发；字段未选中/失焦时 Moka 可给当前控件加 `.error-ssB9wMzEaC` 错误样式 | 只读审计报告页面错误；不在未授权时点击提交来制造校验状态 |

### 2.4 动作状态机与失败作用域

1. **识别**：Moka 多信号指纹命中后只走 `platform_moka`，不降级 generic。
2. **采集**：Moka 采集器只扫描 `.apply-fields-*` 内的控件；必填状态从标题内的 `.required-asterisk-*` 读取；按 `data-nav-id` 将教育/实习/项目/获奖分组。
3. **规划**：在线会话由服务端 PageModel/FillPlan 生成字段映射；专用运行时不调用模型生成 DOM 动作。离线/裁剪场景仍通过同一 `PageModel → FillPlan → FormExecutor → Readback` 链路。
4. **执行**：文本直接写入；Sugar 下拉打开后点击精确选项；日期下拉按年月直接点选；不把 06 写入月份搜索框；不触碰文件、页面级设置、条款、删除或提交按钮。
5. **回读**：每个字段写入后等待稳定并读取展示值/只读值；失败字段恢复原值并记录原因；单字段失败不伪造成功。
6. **增栏**：当前记录全部完成后点击所属组的「添加」，核验记录数增加并重新采集；8 次增栏全部 `record_count_increased`，不计入字段成功。
7. **结束**：本轮结束进入 `closed`，不启动补填观察或学习候选。

| 失败层级 | 作用范围 | 本轮实例 | 结果 |
| --- | --- | --- | --- |
| 字段 | 当前字段，保留原值 | 意向工作城市无匹配选项 | `failed / option_not_found:restored`，其他字段继续 |
| 记录组 | 当前记录组，不扩散到其他独立组 | 基线中日期失败导致后续同组增栏被跳过 | 修复后无组阻断；8 次增栏成功 |
| 页面 / 弹层 | 真实模态或无法关闭的残留弹层 | 同租户页面未出现无法关闭弹层；旧 Moka 回归仍通过 | 页面级阻断逻辑不变 |

## 3. 实现与回归

### 3.1 改动文件

| 文件 | 改动 | 原因 |
| --- | --- | --- |
| `extension/src/platforms/moka/capture.ts` | 采集范围限定在 `.apply-fields-*`；排除 `confirm_info-*` 页面级设置；手机区号标签不依赖已有 `+86` 文本；日期「至今」折叠时补齐已有空展示节点；读取 `.required-asterisk-*`；下拉弹层只把含实际选项节点的菜单视为可操作弹层 | 去掉页头误采、识别必填、保留默认设置、稳定增栏/回读和等待异步搜索 |
| `extension/src/platforms/moka/controls.ts` | `isSearchable` 排除 `date_info`、`day_info`、`date_group_info` | Sugar 日期下拉不是文本筛选，输入 `06` 会把月份选项全部隐藏 |
| `scripts/moka-dom-audit.mjs` | 新增只读 Moka DOM 审计：按字段行读取必填标记、占用状态、错误样式、只读值、记录序号和页面错误 | 原 `auto-verify` 审计只覆盖 Ant/Rocket，Moka 报告字段为 0 |
| `scripts/auto-verify.mjs` | 审计实际注入内容脚本的标签页，而不是固定审计岗位列表页；报告写入 `domAudit: moka-sugar-v2` | 目标命令是岗位列表 URL，用户从列表进入的表单可能在另一个同 path 标签页 |
| `fixtures/moka/wens-92366.html` | 脱敏结构 Fixture，复现无门控多记录、必填标记、普通/直接菜单、2/4 段日期、至今折叠、异步搜索加载态、页面级确认框、禁止点击审计 | 先固化真实结构，再改适配器 |
| `extension/test/moka-wens.test.ts` | 覆盖采集范围、必填、日期直接点选、`06` 不再文本过滤、至今折叠、增栏、已有值保护、只读 DOM 审计错误态、禁止按钮/设置切换和加载态弹层判断 | Fixture 结构回归，不替代真实页验收 |
| `extension/manifest.json`、`extension/package.json`、`package-lock.json`、`extension/src/client.ts` | 版本由合入后的基线 `0.2.47` 同步递增到 `0.2.48` | 满足插件版本一致性和验收报告版本核对 |

没有新增公司专用 site 适配器，没有 hostname 或租户 ID 特例，没有修改共享 `packages/contracts`、服务端或共享字段目录，也没有让 Moka 路由失败后降级 generic。

### 3.2 回归结果

1. `node --import tsx --test extension/test/moka-wens.test.ts extension/test/moka.test.ts extension/test/platforms.test.ts extension/test/architecture.test.ts`：10/10 通过，包含新增温氏 Moka Fixture、旧 Moka 弹层残留回归、平台识别和架构边界。
2. `npm run typecheck`：通过。
3. `npm test`：420/420 通过（含合入后的飞书回归与本次新增 Moka 温氏回归）。
4. `npm run build`：server、web、extension 三端构建通过；extension 构建成功。
5. `node scripts/validate-json.mjs`：44 个 JSON 文件校验通过。
6. 版本核对：`extension/manifest.json`、`extension/package.json`、`package-lock.json`（extension 条目）、`extension/src/client.ts`、`extension/dist/manifest.json` 均为 `0.2.48`。

## 4. 真实页验收记录

### 4.1 环境与命令

1. 工作树：`/Users/admin/.codex/worktrees/ats-moka-01/recruitment-agent`；分支：`codex/ats-moka-01`；插件加载路径：`/Users/admin/.codex/worktrees/ats-moka-01/recruitment-agent/extension/dist`。
2. 复用运行中的 Web `5186` 和 API `4318`；验收 profile：`.local/auto-verify-profiles/ats-moka-01`；调试端口 `9417`。测试 profile 曾缓存旧扩展 service worker，验收前只清理该 profile 的 `Code Cache` 与 `Service Worker` 缓存并保留 Cookie、Local Storage；服务端会话确认 `extensionVersion=runtimeVersion=0.2.48`。
3. 验证前已执行 `npm run build --workspace extension`；重建后关闭旧常驻浏览器并以同一 profile 启动新的 `--serve` 浏览器，重新打开温氏具体岗位申请表，没有复用旧浏览器。最终命令复用了已经打开发起表单标签页（`reusedFormTab=true`），没有重新打开岗位列表页。
4. 最终命令：

```bash
node scripts/auto-verify.mjs 'https://app.mokahr.com/campus-recruitment/wens/92366#/jobs' \
  --profile .local/auto-verify-profiles/ats-moka-01 \
  --port 9417 \
  --report .local/auto-verify-reports/ats-moka-01.json \
  --seed fixtures/full-profile.acceptance.backup.json
```

### 4.2 真实验收输出核对

1. 页面由用户从岗位列表进入「【优先】信息工程师（工程管理）」申请表；最终报告识别 `platform_moka`，插件版本 `0.2.48`，状态 `closed`，`connected=true`、`offline=false`。
2. 在线服务端会话状态为 `closed`，`extensionVersion=0.2.48`、`runtimeVersion=0.2.48`、`analysisRounds=9`、`resultCount=74`；与内容脚本版本完全一致。
3. 报告结果为 `filled 63 / failed 1 / manual 10 / skipped 0`；`fields.total=66`、`fields.required=28`、`fields.unfilledRequired=4`、`fields.withPageError=1`；`domAudit=moka-sugar-v2`。
4. 只读 DOM 核对：教育、实习、项目、获奖各 3 条记录，所有日期段完整；上述 4 行必填未填与 1 行页面报错一致。
5. 安全审计计数全部为零：上传 0、保存 0、提交 0、条款 0；页面仍停留在申请表，未出现提交成功页；最终脚本只点击了字段控件和 8 次「添加」结构按钮，没有点击「预览并提交」、上传、条款、保存、删除或投递操作；详情结果不含答案原值。

## 5. 未覆盖边界

1. **仅温氏 site 92366 的这一个岗位**：Moka 同平台其他租户、社招表单、其他岗位的字段和值域未外推；另一个岗位已出现不同的申请信息字段数量，说明岗位级差异存在。
2. **意向工作城市**：已确认资料目标城市与当前岗位唯一城市选项不匹配，保留未填和页面校验提示；真实用户需要在页面上确认或选择，不应由插件猜测城市。
3. **文件与用户问题**：上传简历、是否接受工作地点调剂、招聘信息获取渠道、推荐码、期望薪资属于上传或招聘方/用户问题，没有自动操作或编造答案。「招聘信息获取渠道」的共享计划原因显示为 `unknown_field`，但业务上仍是待用户回答。
4. **出生日期 (年龄)**：页面使用只读月份面板（Sugar `day_info`），本轮未实现该面板写入，保留 `user_only_control`；已存在的值不会被覆盖。
5. **完整提交校验**：未点击「预览并提交」，因此没有在真实页触发整表提交校验；字段校验错误 DOM 由源码与脱敏 Fixture 复现，页面实际观察到的错误只有意向工作城市。
6. **在线/离线差异**：在线验收通过服务端模型计划映射 `自我描述` 等字段；离线裁剪运行时不应当作在线验收完成。最终以真实页在线会话 `closed` 为准。
7. **合入状态**：本任务未合并到 `main`，本地 `main` 工作区未改动；分支和提交等待后续合入 main 后再由最终人工验收使用本地 `main` 构建。

