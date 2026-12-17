# 赛轮集团北森校招申请表验收

更新时间：2026-12-17

## 结论与边界

本轮在独立分支 `codex/ats-beisen-01` 完成赛轮集团北森校招表单适配，扩展版本 `0.2.46`，真实 Chrome 字段级验收结果为 `filled 39 / failed 0 / manual 11 / skipped 0`，运行时 `status=closed`，必填未填 9 项、页面报错 0 项。当前状态：**待合入 main**。

1. 入口 `https://sailuntire.zhiye.com/campus/jobs` 是包含 89 个岗位的职位列表，没有申请表；直接对该 URL 运行自动验收会返回 `not_recruitment_form`。
2. 本轮使用登录后从该入口进入的具体校招申请表直达地址完成字段验收；命令仍在同一 profile、端口、seed 和 report 参数下执行。直达地址中的个人与会话参数不写入仓库。
3. 登录与验证码由用户在 `--login` 窗口手动完成，未自动登录或绕过验证码。
4. 本轮未点击暂存、取消、预览并提交或上传文件，未上传证件照/简历附件，未勾选条款，也未产生投递记录。验收后重新打开表单，仅手机号码保持原值，其余字段为空，确认未保存。

## 取证与平台差异

真实页面、前端源码和 `FormWithFillData` 返回结构先完成取证，再修改适配器。北森 Phoenix 控件统一通过 `PageSnapshot -> FillPlan` 执行，未新增公司 site 适配器、hostname 特例或 generic 降级。

| 证据 | 已确认事实 | 对适配的影响 |
| --- | --- | --- |
| 表单结构 | 初始 1 个 `.form-root`、4 个区块、32 个 `.form-item--phoenix`；0 iframe、0 开放 Shadow DOM | 补采“附加问题”区块；3 条教育记录后共 48 个字段 |
| 个人信息 | 22 个字段；手机号码内嵌“.mobile-type-button（中国大陆）”，原值为账号预填 | 保留已有手机号；不把内嵌“手机号类型”误当独立字段 |
| 教育经历 | 1 条记录即渲染 8 个字段；点击“添加教育经历”后记录数 1→2，复刻字段且复用同一 `.form` id，增栏按钮 id 不变 | 按区块顺序 + `recordIndex` 定位；记录回读通过后再增栏，要求记录数精确 +1 |
| 日期控件 | 外壳同构；`出生日期/毕业时间` 打开 `.phoenix-calendar-date-panel`（YYYY-MM-DD），`开始时间/结束时间` 打开 `.phoenix-calendar-month-calendar`（YYYY-MM） | 优先读取已渲染日期组件的运行时精度配置，执行时再按真实日历面板分流，并清理残留弹层 |
| 地区控件 | `籍贯` 为单条上限 1 的 `BC_PopArea`，DOM 支持省→市→区三级下钻；选择末级后显示叶子名称 | 按每级是否有子级箭头下钻；无子级时停在当前已确认层级，回读接受已确认路径中的实际单节点 |
| 下拉与字典 | 下拉为搜索列表；民族为常量单选弹层；最高学历/学习形式/专业排名均有真实值域 | 仅接受精确、显式同义或受控排名档位；记录 `mappingTier` |
| 弹层关闭 | 所有 portal 挂在 body 下的 `.common-unmodeled-layer__layerContent`；Escape 不关闭，外部点击关闭 | 失败时统一清理所有可见层；遗留层返回 blocked，不继续后续点击 |
| 校验错误 | 空必填文本框失焦后出现 `.form-item__error`（必填）和 `.phoenix-input--statusError` | 新增北森专用只读 DOM 审计，统计必填、页面错误和已有值，不返回真实字段值 |

## 改动范围

1. `extension/src/platforms/beisen/capture.ts`：识别“附加问题”区块；按已渲染日期组件的运行时精度分类日/月日期，标签仅作兜底。
2. `extension/src/platforms/beisen/controls.ts`：地区按 DOM 子级逐级下钻；日期执行先打开真实面板再分流日/月写入；统一清理失败弹层，避免单字段失败连带阻塞。
3. `extension/src/platforms/beisen/planner.ts`：从已确认 Web 简历派生学习形式、外语语种、外语等级水平和英语等级成绩；申请偏好、缺资料字段和开放问答明确保留人工，禁止通用模糊匹配误填。
4. `fixtures/beisen/campus-education-variant.html` 与 `scripts/beisen-campus-smoke.mjs`：新增脱敏校招教育变体 Fixture 和浏览器回归，覆盖三次记录、地区下钻、日期、字典、下拉、自动完成、文件边界和错误态。
5. `scripts/beisen-dom-audit.mjs` 与 `scripts/auto-verify.mjs`：补充北森专用只读 DOM 审计；非北森页面继续使用原审计逻辑。
6. `extension/test/beisen.test.ts`：补日期能力识别、地区回读和校招派生/人工边界单元测试。
7. 扩展版本同步升至 `0.2.46`（manifest、client、package、lock），并重新构建 `extension/dist`。

## 自动化与 Fixture 回归

以下校验均在独立工作树执行，未改动 `Guidance/status.md`、`PROJECT_STATUS.md` 和 `docs/verification-results.md`。

| 校验 | 结果 |
| --- | --- |
| `npm run typecheck` | 通过 |
| `npm test` | 404/404 通过 |
| `node scripts/beisen-campus-smoke.mjs` | `status=closed`；`filled 39 / failed 0 / manual 11 / skipped 0`；48 行 / 44 必填 / 9 必填未填 / 0 报错；错误态探针识别“外语语种：必填” |
| `npm run build` | 服务端、Web、扩展三端构建通过；扩展 `0.2.46` |
| `node scripts/validate-json.mjs` | 44 个 JSON 文件通过 |

## 真实 Chrome 字段级验收

验收使用最终构建的扩展 `0.2.46`、指定 profile 和确认简历 seed；真实页报告写入 `.local/auto-verify-reports/ats-beisen-01.json`，报告含会话私有参数，不入库。本次运行摘要：

| 指标 | 结果 |
| --- | --- |
| 扩展版本 | `0.2.46` |
| 检测平台 | `platform_beisen` |
| 运行时状态 | `closed` |
| 结果汇总 | `filled 39 / failed 0 / manual 11 / skipped 0` |
| DOM 审计 | 48 字段 / 44 必填 / 9 必填未填 / 0 页面报错 |
| 与 `0.2.45` 真实页基线对比 | `0.2.45`：13 filled / 4 failed / 14 manual / 2 skipped；`0.2.46`：39 / 0 / 11 / 0 |

### 必填未填与人工处理

9 项必填未填均为没有已确认资料、文件上传或必须由用户回答的申请问题，没有用模型补造：

| 字段 | 状态 / 原因 | 说明 |
| --- | --- | --- |
| 海外留学经历 | manual / `missing_confirmed_fact` | Web 简历没有明确的“是否有海外留学经历”确认值 |
| 通讯地址 | manual / `missing_confirmed_fact` | 不把现居住地址推断为通讯地址 |
| 证件照 | manual / `user_only_control` | 文件上传禁用 |
| 是否接受调剂 | manual / `user_application_answer_required` | 申请偏好 |
| 意向工作地点（精确到省） | manual / `user_application_answer_required` | 申请偏好，不能把城市列表推断成省份 |
| 是否接受海外调派 | manual / `user_application_answer_required` | 申请偏好 |
| 是否挂科，并说明 | manual / `missing_confirmed_fact` | 无成绩单/挂科确认信息 |
| 简历附件（重要：请上传简历附件） | manual / `user_only_control` | 文件上传禁用 |
| 请仔细阅读岗位介绍……其中一项即可（字数不限） | manual / `user_application_answer_required` | 开放式申请问答，不自动生成 |

另有 2 项非必填人工边界：手机号码 `existing_value_preserved`（保留账号原值，不覆盖）；籍贯（户口所在地）`missing_confirmed_fact`（没有户口所在地确认值）。

### 逐字段结果

下表中的 `filled` 均经过真实页面回读；`mappingTier` 仅标注实际发生规范化的字段。新增教育经历是结构操作，单独计入 `filled`，不计入字段总数。

| 区块 / 记录 | 字段 | status / reason | 备注 |
| --- | --- | --- | --- |
| 个人信息 | 姓名 | filled / `value_readback_matched` |  |
| 个人信息 | 性别 | filled / `radio_readback_matched` | `exact` |
| 个人信息 | 出生日期 | filled / `day_readback_matched` | 日日期面板 |
| 个人信息 | 籍贯 | filled / `area_readback_matched` | 省→市→区下钻 |
| 个人信息 | 民族 | filled / `dictionary_readback_matched` |  |
| 个人信息 | 最高学历 | filled / `select_readback_matched` | `normalized` |
| 个人信息 | 政治面貌 | filled / `select_readback_matched` | `exact` |
| 个人信息 | 邮箱 | filled / `value_readback_matched` |  |
| 个人信息 | 毕业时间 | filled / `day_readback_matched` | 按真实日面板写入 |
| 个人信息 | 外语语种 | filled / `value_readback_matched` | 由已确认语种记录汇总 |
| 个人信息 | 外语等级水平 | filled / `value_readback_matched` | 由已确认语言证书汇总 |
| 个人信息 | 英语等级成绩 | filled / `value_readback_matched` | 仅唯一英语记录 |
| 个人信息 | 学习形式 | filled / `select_readback_matched` | `normalized`；由最高学历确认值派生 |
| 个人信息 | 海外留学经历 | manual / `missing_confirmed_fact` | 无明确事实 |
| 个人信息 | 手机号码 | manual / `existing_value_preserved` | 保留账号预填值 |
| 个人信息 | 通讯地址 | manual / `missing_confirmed_fact` | 不推断 |
| 个人信息 | 证件照 | manual / `user_only_control` | 不上传 |
| 个人信息 | 是否接受调剂 | manual / `user_application_answer_required` | 不推断 |
| 个人信息 | 意向工作地点（精确到省） | manual / `user_application_answer_required` | 不推断 |
| 个人信息 | 是否接受海外调派 | manual / `user_application_answer_required` | 不推断 |
| 个人信息 | 是否挂科，并说明 | manual / `missing_confirmed_fact` | 无确认事实 |
| 个人信息 | 籍贯（户口所在地） | manual / `missing_confirmed_fact` | 可选，不推断 |
| 教育经历 1 | 学历 | filled / `select_readback_matched` | `exact` |
| 教育经历 1 | 开始时间 | filled / `month_readback_matched` | 年月面板 |
| 教育经历 1 | 结束时间 | filled / `month_readback_matched` | 年月面板 |
| 教育经历 1 | 学校名称 | filled / `autocomplete_readback_matched` | `exact` |
| 教育经历 1 | 专业名称 | filled / `value_readback_matched` |  |
| 教育经历 1 | 成绩(GPA) | filled / `value_readback_matched` |  |
| 教育经历 1 | 专业排名 | filled / `select_readback_matched` | `normalized`；前15%→前20% |
| 教育经历 1 | 专业课程 | filled / `value_readback_matched` | 多行文本 |
| 结构操作 | 新增教育经历（第 2 条） | filled / `record_count_increased` | 记录数 1→2 |
| 教育经历 2 | 学历 | filled / `select_readback_matched` | `normalized` |
| 教育经历 2 | 开始时间 | filled / `month_readback_matched` | 年月面板 |
| 教育经历 2 | 结束时间 | filled / `month_readback_matched` | 年月面板 |
| 教育经历 2 | 学校名称 | filled / `autocomplete_readback_matched` | `exact` |
| 教育经历 2 | 专业名称 | filled / `value_readback_matched` |  |
| 教育经历 2 | 成绩(GPA) | filled / `value_readback_matched` |  |
| 教育经历 2 | 专业排名 | filled / `select_readback_matched` | `exact` |
| 教育经历 2 | 专业课程 | filled / `value_readback_matched` | 多行文本 |
| 结构操作 | 新增教育经历（第 3 条） | filled / `record_count_increased` | 记录数 2→3 |
| 教育经历 3 | 学历 | filled / `select_readback_matched` | `normalized` |
| 教育经历 3 | 开始时间 | filled / `month_readback_matched` | 年月面板 |
| 教育经历 3 | 结束时间 | filled / `month_readback_matched` | 年月面板 |
| 教育经历 3 | 学校名称 | filled / `autocomplete_readback_matched` | `exact` |
| 教育经历 3 | 专业名称 | filled / `value_readback_matched` |  |
| 教育经历 3 | 成绩(GPA) | filled / `value_readback_matched` |  |
| 教育经历 3 | 专业排名 | filled / `select_readback_matched` | `exact` |
| 教育经历 3 | 专业课程 | filled / `value_readback_matched` | 多行文本 |
| 简历附件 | 简历附件（重要：请上传简历附件） | manual / `user_only_control` | 不上传 |
| 附加问题 | 请仔细阅读岗位介绍……其中一项即可（字数不限） | manual / `user_application_answer_required` | 开放式申请问答 |

## 未覆盖边界

1. 本次只验证赛轮集团一个已授权校招岗位申请表；同一租户的其他岗位或社招模板可能暴露不同字段和联动，不能据此宣称赛轮全量或北森全量支持。
2. 未验证多选下拉、实习/项目“至今”、直辖市/海外地区树、复杂联动和更深地区级联；这些仍未在赛轮租户取证。
3. 未执行保存、暂存、预览并提交、最终投递、文件上传、同意条款或登录验证码自动化；北森当前仍走隔离运行时规则路径，不创建服务端 Session。
4. 外语等级水平按已确认语言证书合并展示；若用户希望只填主修语种，需要调整确认资料或后续产品口径。
5. `.local/auto-verify-reports/ats-beisen-01.json` 是本地验收证据，包含会话私有 URL 参数和逐字段结果，不进入仓库。
