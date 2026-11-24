# 项目记忆

更新时间：2026-11-24

本文只记录长期有效的项目事实、决策和禁止重复劳动。实时进度看 `PROJECT_STATUS.md`，完整验收证据看 `docs/verification-results.md`。

## 项目基线

1. 当前唯一开发基线是 `/Users/admin/Documents/ChatGPT/recruitment-agent`。
2. 旧 `/Users/admin/Documents/ChatGPT/插件` 与 GitHub `wang-zilei/jobfill-extension` 只作为只读归档和迁移来源，不继续开发。
3. 主仓库是 `https://github.com/wang-zilei/recruitment-agent`，默认分支 `main`。
4. 每次开工以 `git status`、`git log` 和 `Guidance/status.md` 为准。

## 产品边界

1. Web 是正式简历入口；插件是招聘页面执行端和离线缓存；服务端是能力底座。
2. 自动填写只读取当前选中的已确认 Web 简历。草稿、历史答案、任务岗位和模型输出不能补造事实。
3. 填写结束只保留逐字段结果和诊断；不生成学习快照、候选或自动更新资料。
4. 不自动登录、处理验证码、上传文件、同意条款、保存网页、投递或提交申请。
5. 失败字段保持原状；填写成功必须有逐字段回读证据。
6. 未知字段进入人工处理，不阻断首轮填写。
7. 日志只记录阶段、字段标签、状态、原因和计数，不记录答案值、原始简历、Token 或带 query/hash 的 URL。

## 稳定架构

核心链路：

`Web 维护已确认简历 -> 插件同步最小资料上下文 -> 插件识别当前招聘页 -> 服务端 PageModel/FillPlan -> 本地 FormExecutor 执行 -> 逐字段回读 -> 用户补填或复制兜底`

关键入口：

1. 标准字段与映射：`packages/profile/src/index.ts`。
2. 跨端契约：`packages/contracts/src/index.ts`。
3. 服务端分析、计划和结果：`server/src/planner.ts`、`server/src/app.ts`。
4. 插件运行时：`extension/src/runtime.ts`、`capture.ts`、`executor.ts`、`background.ts`。
5. Web 编辑器：`web/src/components/ProfileEditor.tsx`、`Fields.tsx`。
6. 简历解析：`web/src/lib/parser.ts` 负责文件提取，`web/src/lib/legacyResumeParser.ts` 负责结构化解析。
7. ATS 路由与适配器边界：`docs/ats-platform-routing.md`；Moka 复盘：`docs/ats-moka-lessons.md`；北森方法论：`docs/ats-beisen-lessons.md`。

## 已确认决策

1. 简历解析复用旧“简历小填填”的章节分桶、日期切块、经历标题识别、职责格式化和行政区划规则，不再维护另一套近似 parser。
2. 教育、工作、实习和项目按记录拆分；职责必须归属各自记录，不能串项。
3. Web 简历表单是连续长表单，十组资料同时渲染；左侧导航只滚动定位，不做分页切换。
4. 点击插件工具栏图标打开浏览器右侧栏；侧栏打开时从本地 Web 标签页自动读取匿名工作区并刷新已确认资料，不向招聘页挂载浮层。
5. 旧引擎不得绕过 FillPlan 恢复整页直填；旧站点覆盖必须迁入统一计划后逐项验收。
6. 填写准确性优先于视觉优化；填写能力未满意时，只做功能必需的结构调整。
7. 经历解析必须分离标题、日期和职责；机构名允许没有企业后缀，岗位不得从职责正文推断。
8. 现有资料模型没有独立校园经历分组，`校园经历` 暂映射项目经历，`个人优势` 映射自我评价。
9. 职责正文中的项目符号是分点边界，必须输出 `1. 2. 3.` 编号。
10. Web 资料表单的枚举、简历选择、复制筛选和任务筛选统一使用共享自绘下拉，不直接使用原生 `<select>`。
11. 日期按年/月/日部分维护，年月字段不显示日；地区使用省市区级联；语言证书随语种联动。
12. 门控与增栏统一纳入 FillPlan；先分析，再按记录展开/采集/回读，完成上一记录后才增栏；残留弹层必须阻断。
13. 插件不允许运行时申请站点权限；招聘网站访问范围在 Manifest 安装期声明。
14. 修改真实 ATS 控件前，必须先分析用户授权页面的源码、运行态 DOM、ARIA、事件节点和弹层关闭逻辑；严禁猜选择器。
15. Sugar Design 选项的真实点击节点是 `sd-Select-common-item` 内部的 `sd-Menu-container`，不能只点击外层包装。
16. 开发期使用 `npm run capture:site-source` 采集已加载源码、Source Map、运行态 DOM 和交互轨迹；原始材料只写 `.local/`。
17. ATS 平台适配器隔离：Moka、北森、Feishu、大易各自目录，不互相 import；共享只通过 `PlatformAdapter` 接口和通用 DOM 原语。
18. Web 确认保存后自动把这份简历设为当前简历，避免插件继续同步旧资料。
19. 北森 Phoenix 控件必须按真实弹层结构执行：下拉/多选/日期/学校建议共用 `.common-unmodeled-layer__layerContent`，不能按宿主尺寸判断弹层状态。
20. 北森民族和地区必须点击单选 SVG；多选 footer 必须点击 `.phoenix-button__content`；点击文字或外层包装不能稳定触发。
21. 北森实习/项目“至今”没有原生 checked；结束时间输入被禁用是当前可靠回读信号。
22. 北森 v0.1.15 已由用户确认真实页面问题修复并暂停；当前使用隔离的离线规则路径，服务端北森计划和非当前租户作为后续独立任务。
23. Feishu ATSX 使用独立 `extension/src/platforms/feishu` 适配器，不复用 Moka 或北森选择器。
24. Feishu 普通下拉只接受唯一精确选项；学校搜索必须先输入并等待 portal，查询文字不能当作已选值。
25. Feishu 年月范围必须在开始月份提交后重新定位结束面板；“至今”只认结束标签，不读隐藏 input。
26. Hotjob Dayee 页面每 60 秒自动保存整张表单，真实取证已观察到 `POST /resume/info/edit`；运行时每次写入前必须获得用户明确确认，取消时不修改页面。
27. Hotjob 日期控件只验证了 `YYYY-MM-DD`；确认资料中的经历起止时间只有年月，不得补造日期或“至今”状态。
28. Feishu 年月目标项必须先滚入对应年份/月份列表的可视区再点击；长列表完整存在不代表目标项可交互。
29. Feishu 有值日期标签的 `clear` 只在悬停时挂载；失败回滚必须先触发 hover，再逐端清除或恢复并回读；无法确认时 blocked。
30. Feishu 日期控件内的 `span` 必须按结构归属判断：同一日期根或日期面板内允许执行目标，组件外部遮挡才按遮挡处理。
31. Feishu 单字段 `control_obstructed` 在弹层关闭且原值恢复后只返回 failed，不能升级为页面级 blocked；汇总文案必须服从字段级 reason。
32. 专利、软件著作权和通用证书分别使用 `patents[]`、`certificates[]`；语言考试证书仍保留在 `languages[]`。
33. 竞赛、奖学金和荣誉称号统一存入 `awards[]`，由 `awards[].type` 区分，不拆成三套重复结构。
34. 实习经历不展示、不解析工作成果；`achievements` 仅用于正式工作经历。
35. Feishu 重复记录在当前记录已有至少一个字段回读成功后即可继续增栏；单字段 failed 不回滚已成功字段，也不阻断后续记录。
36. Feishu 日期年份不存在时必须保留该日期为 failed，不能补造日期、模糊选择年份或用项目区块的成功掩盖实习缺口。
37. Feishu `placeholder="YYYY"` 是独立年份选择器；从已确认完整日期只提取四位年份，通过 `.atsx-calendar-year-panel` 精确选择并回读。
38. 平台日期精度低于资料精度时只允许无损降精度；目标控件要求月日而资料只有年份时保持人工，不得反向补造。
39. 2026-11-24 用户确认 Moka、北森、Feishu 的基础填写能力均已验证；三个平台进入覆盖扩展阶段，租户/控件长尾与基础链路分开管理。
40. Dayee 页面必须走 `fillDayee()` 专用路径；通用采集会把 Radio 选项拆成独立字段，并可能在已选 Ant Select 上误判弹层残留。
41. Hotjob “毕业年份”只从已确认毕业月份提取四位年份；已选值先用显示文本回读，不能为验证重新打开菜单。
42. Hotjob 真实 OuterHTML 保存在 `.local/dayee-live-evidence/2026-11-24/user-outerhtml.html`；文件可能含真实值，禁止提交外传。
43. 侧栏显示版本不代表服务端任务版本；Dayee 专用路径必须补 Session ID、extensionVersion、runtimeVersion 和 parser 后，才能用任务页日志验收。
44. Dayee 使用 `/client-plan` 登记本地计划动作元数据，不接受答案值；扩展版本与 runtime 版本必须一致，禁用控件和未知字段不能登记。

## 当前能力

1. 本地支持 PDF、DOCX、TXT 简历提取和待确认草稿生成。
2. 支持多条教育、工作、实习、项目、论文、专利、证书、语言、作品和荣誉记录。
3. 支持文本、下拉、单选、多选、日期、日期范围、搜索下拉、地区级联和部分平台弹层。
4. 支持已确认简历缓存、服务端计划、离线规则计划、逐字段回读和诊断日志。
5. Moka 合成页覆盖门控重复组、精确下拉、四段年月范围、“至今”、弹层关闭、增栏和回读；真实 Moka 已验证 4 条实习和 1 条项目增栏。
6. Web 支持完整日期、年月、省市区级联、枚举、语言证书、常用技能多选和结构化荣誉。
7. 插件生产入口为 Chrome 右侧栏，具备 Web 工作区自动连接、确认资料同步、自动填写、逐字段回读和字段复制。
8. 字段目录 `2026-11-24.7` 支持前述字段以及 Feishu、Dayee 和 Beisen 的精确平台映射。
9. 北森 v0.1.15 已在离线规则路径接入增栏状态机；本地 Fixture 教育、实习、项目各 1→2，用户已确认真实页面问题修复。
10. Feishu 支持文本、普通下拉、学校搜索、年月范围、仅年份、“至今”、失败回滚、控件遮挡分级、按已验证进度增栏和逐字段回读。
11. Dayee/Hotjob Ant Design 适配器已接入专用 `fillDayee()` 运行时；确认自动保存后创建/刷新 Session、登记无答案值计划、回传逐字段结果；取消时不修改页面。
12. Web 已覆盖专利、证书、奖项类型、学习形式、班级排名和其他技能；隔离 Chromium 保存回读通过。
13. Moka、北森、Feishu 已由用户确认识别、标准字段、复合控件、重复记录和回读基础链路。

## 已验证基线

1. 2026-11-24 最近核对：`npm run check` 通过 184/184 自动测试、类型检查、三端构建和 26 份仓库 JSON 校验。
2. Web 浏览器验收：连续长表单十组同时存在，教育新增保存、草稿恢复、删除和响应式布局通过。
3. `test:platform`、`test:moka` 和 `test:panel` 通过；真正不可关闭菜单仍会 blocked。
4. 本地开发默认端口为 Web `5186`、API `4318`。
5. v0.1.11 真实 Moka Session：49 filled、1 failed、48 manual、2 skipped；4 条实习和 1 条项目增栏成功。
6. Moka v0.1.13 基础能力已由用户确认；北森 v0.1.15 已由用户确认修复并暂停。
7. 北森真实页面采集与脱敏 Fixture 一致：12 个区块、51 个字段、同一控件类型分布；主要控件烟测通过。
8. Feishu `test:feishu` 为 36 filled / 0 failed / 7 次增栏、0 残留弹层；真实页面采集 12 个区块、15 个当前可见字段。
9. Feishu 真实页面临时实习和教育记录完成文本、学校搜索、学历、年月及“至今”回读，测试记录已删除。
10. Feishu 脱敏 Fixture 覆盖 1900 至 2134 年份列表和结束月故障注入；失败后 Begin/End 均恢复空白、残留弹层 0，结果保持 failed。
11. Feishu 真实运行日志确认一次教育日期失败为 `control_obstructed:span`，不是弹层残留；旧汇总将其误报为 `page_popup_blocked`。
12. Feishu Fixture 内部 span 场景完成日期填写；外部 span 场景返回 `control_obstructed:span:period_begin_trigger` 且不进入页面 blocked。
13. Feishu 真实运行日志显示实习开始年份 `2027` 不在候选中，第 1 条日期失败后旧规则停止后两条；项目年份可用，连续新增 2 条。
14. Feishu Fixture 的 3 条 2027 年实习全部新增，日期保持 failed，公司、职位和描述继续填写。
15. Feishu 获奖日期 `2025-06-15` 在 Fixture 中写为 `2025`，年份面板选择、输入 value 回读和弹层关闭均通过。
16. Dayee/Hotjob 真实页面完成 13 个区块结构取证；粘贴 OuterHTML 离线回放为 46 个有效字段。`npm run test:dayee` 专用运行时为 13 filled / 0 failed / 6 manual，1 次增栏、残留弹层 0；取消自动保存时页面不变。
17. 用户确认侧栏为 v0.1.22 时，任务页仍只有 v0.1.21 Session；该历史 Session 不作为 v0.1.22 真实页面验收。
18. 2026-11-24 Dayee Session 专项回归通过：无值计划登记、版本不一致拒绝、禁用字段拒绝、最终结果回传和日志元数据均覆盖；真实 v0.1.22 Session 尚未执行。
17. Web 隔离 Chromium 验收确认 12 个资料分区、新增字段保存回读和 390px 无横向溢出；控制台错误 0。
18. 2026-11-24 用户确认三个通用 ATS 的自动填写基础能力均已验证；未提供统一 Session ID、summary 和逐字段指标。

完整范围和边界只看 `docs/verification-results.md`。

## 当前未完成

1. 自研招聘站点：大厂、央国企和银行表单尚未开始新的平台取证、适配器和字段级验收。
2. Moka 出生日期 `day_info` 日期选择器未实现；3 个无标签字段待新诊断确认；虚拟列表和地区级联变体未完成。
3. Feishu 其他租户、自定义字段、工作经历业务门控、完整 Session 指标和服务端计划未覆盖。
4. Web 专利、证书和结构化奖项尚未在真实 ATS 上逐字段复验。
5. 北森 v0.1.15 的服务端计划、其他租户、文件类控件和更深地区级联未覆盖；已知问题已由用户确认修复，当前暂停。
6. Hotjob v0.1.22 真实确认 Session、其他租户和更多 Ant Design 控件未覆盖；Session/版本日志追踪代码已完成。
7. 正式登录、`.doc`、OCR、生产数据库和整表最终流程验收未完成。
8. 复杂无标签简历样本不足；未做真实付费模型验收。

## 下次开始顺序

1. 读取 `AGENTS.md`、本文、`PROJECT_STATUS.md`、`docs/ats-platform-routing.md`；Feishu 任务先读 `docs/feishu-adapter-design.md`。
2. 核对 `git status`、最新提交、`127.0.0.1:5186` 和 `127.0.0.1:4318/health`。
3. 下一个开发任务优先选择自研招聘站点；先取证，再建隔离适配器和脱敏 Fixture。
4. 北森默认暂停；新租户、组件变化或真实误填复发时，先读 `docs/ats-beisen-lessons.md`、`docs/beisen-closeout.md`。
5. Moka、Feishu 只处理明确的长尾租户或控件；生日日期等缺口先取真实弹层 DOM。
6. 不要启动浏览器自动化，除非用户明确授权。
7. Hotjob 任务确认插件与 runtime 为 v0.1.22 后，读 `.local/dayee-live-evidence/2026-11-24/README.md` 和设计文档，在用户确认自动保存后跑真实 Session。

## 不要重复

1. 不要重新从零设计简历 parser。
2. 不要把 Web 资料表单改回按分组分页。
3. 不要恢复旧引擎整页直填作为默认路径。
4. 不要用构建成功、VM 测试或页面打开替代真实 Chrome 和字段级回读。
5. 不要为凑成功数量放宽字段匹配或伪造 `filled` 状态。
6. 不要在填写准确性未满意前先做纯视觉重构。
7. 不要在未检查真实表单源码/DOM 前直接新增 Moka/北森/Feishu/Dayee 选择器或事件补丁。
8. 不要把 Moka 选择器、类名或事件逻辑复制到北森；只复用范式、接口和诊断方法。
9. 不要根据北森 `.sc-*` 哈希类名或 `.form` id 区分记录；记录用区块顺序和索引。
10. 不要复用 Feishu 当前租户的哈希类名或把查询输入值当成已选值。
11. 不要让 Dayee 回退到通用采集或绕过自动保存确认；Hotjob 会在 60 秒后自行保存。
12. 不要用月初、月末或“至今”补造只有年月精度的经历日期。
13. 不要只看选项是否存在于 DOM 就直接点击；长列表目标必须先滚入可视区。
14. 不要在 Feishu 日期失败后假设 `clear` 常驻；先悬停有值标签，再确认回滚结果。
15. 不要把日期控件内部或同面板的 `span` 当作页面遮挡，也不要把单字段遮挡无条件升级为 `page_popup_blocked`。
16. 不要要求 Feishu 当前重复记录的所有字段全部成功后才点“添加”；这会因一个不可用日期漏掉整组后续记录。
17. 不要把完整获奖日期直接写进 Feishu `placeholder="YYYY"` 控件，也不要在只有年份时反向补造月日。
18. 不要把“基础能力已验证”扩写成所有租户、全部字段、文件上传或最终申请流程已支持。
19. 不要把 v0.1.21 的 Hotjob 日志当成 v0.1.22 专用运行结果；先看 Session 的 extensionVersion 和 parser。
20. 不要把侧栏显示的扩展版本当作 Page Runtime 或 Session 已更新；三处版本需同时核对。
