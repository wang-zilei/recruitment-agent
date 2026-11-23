# 项目记忆

更新时间：2026-11-23

本文只记录长期有效的项目事实、决策和禁止重复劳动。实时进度与完整验收证据分别查看 `PROJECT_STATUS.md` 和 `docs/verification-results.md`。

## 项目基线

1. 当前唯一开发基线是 `/Users/admin/Documents/ChatGPT/recruitment-agent`。
2. 旧 `/Users/admin/Documents/ChatGPT/插件` 与 GitHub `wang-zilei/jobfill-extension` 只作为历史归档和迁移来源，不继续开发。
3. 主仓库是 `https://github.com/wang-zilei/recruitment-agent`，默认分支 `main`。
4. 2026-11-23 已核对主项目 `main`；实际提交、分支和工作区状态每次开工都以 `git status`、`git log` 为准。

## 产品边界

1. Web 是公开用户的正式简历入口；插件是招聘页面执行端和离线缓存。
2. 自动填写只读取当前选择的已确认 Web 简历。草稿、历史答案和任务岗位不能替代缺失的简历事实。
3. 学习候选必须由用户确认后才能应用到正式简历。
4. 不自动登录、处理验证码、上传文件、同意条款、保存、投递或提交申请。
5. 失败字段保持原状；填写成功必须有逐字段回读证据。
6. 未知字段不能阻断首轮填写，应进入人工处理。
7. 日志只记录阶段、字段标签、状态、原因和计数，不记录答案值、原始简历、Token 或带 query/hash 的 URL。

## 稳定架构

核心链路：

`Web 维护已确认简历 -> 插件同步最小资料上下文 -> 插件识别当前招聘页 -> 服务端 PageModel/FillPlan -> 本地 FormExecutor 执行 -> 逐字段回读 -> 被动学习快照 -> Web 审核候选`

关键入口：

1. 标准字段与映射：`packages/profile/src/index.ts`。
2. 跨端契约：`packages/contracts/src/index.ts`。
3. 服务端分析、计划和学习：`server/src/planner.ts`、`server/src/app.ts`、`server/src/learning.ts`。
4. 插件运行时：`extension/src/runtime.ts`、`capture.ts`、`executor.ts`、`background.ts`。
5. Web 编辑器：`web/src/components/ProfileEditor.tsx`、`Fields.tsx`。
6. 简历解析：`web/src/lib/parser.ts` 负责文件提取，`web/src/lib/legacyResumeParser.ts` 负责结构化解析。

## 已确认决策

1. 简历解析直接复用旧“简历小填填”的章节分桶、日期切块、经历标题识别、职责格式化和行政区划规则，不再维护另一套近似 parser。
2. 教育、工作、实习和项目按记录拆分；职责必须归属各自记录，不能串项。
3. Web 简历表单是连续长表单，十组资料同时渲染；左侧导航只滚动定位，不做分页切换。
4. 插件 Popup 打开时自动触发当前页识别和填写；Popup 内“识别并开始填写”只作为重试入口。
5. Popup 的“打开网页端”调用 `OPEN_WEB`，跳转 `http://127.0.0.1:5186/#connection`。
6. 旧引擎不得绕过 FillPlan 恢复整页直填；旧站点覆盖必须迁入统一计划后逐项验收。
7. 前端视觉优化排在填写准确性验收之后。填写能力未满意时，只做功能必需的结构调整。
8. 经历解析必须分离标题、日期和职责：机构名允许没有“有限公司/集团”等后缀，岗位不得从职责正文推断。
9. 现有统一资料模型没有独立校园经历分组，`校园经历` 暂映射项目经历，`个人优势` 映射自我评价。
10. 职责正文中的 ``、`•` 等项目符号是分点边界，必须输出 `1. 2. 3.` 编号，不能合并成一段。
11. Web 资料表单的枚举、简历选择、复制筛选和任务筛选统一使用共享自绘下拉，不直接使用浏览器原生 `<select>`。
12. 日期按年/月/日部分维护，年月字段不显示日；地区使用本地省市区级联，语言证书随语种联动。

## 当前能力

1. 本地支持 PDF、DOCX、TXT 简历提取和待确认草稿生成。
2. 支持多条教育、工作、实习、项目、论文、语言、作品和荣誉记录。
3. 支持文本、下拉、单选、多选、日期、日期范围、搜索下拉、地区级联和部分平台弹层。
4. 支持已确认简历缓存、服务端计划、离线规则计划、逐字段回读、诊断日志、学习候选和离线学习队列。
5. 支持北森、大易、Moka 的合成结构回归；这不等于真实租户已兼容。
6. Web 支持完整日期、年月、省市区级联、枚举和语言证书自绘下拉，键盘与移动端交互已验收。

## 已验证基线

1. 2026-11-23 最近核对：`npm run check` 通过，140/140 自动测试、类型检查、三端构建和 20 份 JSON 校验通过。
2. Web 浏览器验收：连续长表单十组同时存在，教育新增保存、草稿恢复、删除和响应式布局通过。
3. 类型检查、三端构建和 20 份 JSON 校验通过。
4. 本地开发默认端口为 Web `5186`、API `4318`；开工前重新检查占用和健康状态。

完整范围和边界只看 `docs/verification-results.md`，不在本文复制。

## 当前未完成

1. 真实 Chrome 尚未加载 `extension/dist`；因此真实 MV3 安装、权限授权、Popup 自动启动和真实招聘网页字段级填写不能标记为已验收。
2. 用户已明确授权加载插件，但上次 Chrome 被用户操作，Computer Use 中断了标签页切换。
3. 北森、Moka、大易真实租户仍需逐站点回归；Moka 主世界桥未完成。
4. 复杂无标签简历仍需要更多脱敏样本验证解析效果。
5. 未做真实付费模型验收，当前主要是规则和 Mock 模式。

## 下次开始顺序

1. 读取 `AGENTS.md`、本文、`PROJECT_STATUS.md` 和最新验收记录。
2. 核对 `git status`、最新提交、`127.0.0.1:5186` 和 `127.0.0.1:4318/health`。
3. 如果 Chrome 可由代理操作，加载 `/Users/admin/Documents/ChatGPT/recruitment-agent/extension/dist`。
4. 按 `docs/manual-test-workflow.md` 只使用脱敏本地表单完成真实 Chrome 验收。
5. 真实页面失败先按 `detect / capture / analyze / plan / fill / readback / learning / transport` 定位，再补脱敏 Fixture 和回归。

## 不要重复

1. 不要重新从零设计简历 parser。
2. 不要把 Web 资料表单改回按分组分页。
3. 不要恢复旧引擎整页直填作为默认路径。
4. 不要用构建成功、VM 测试或页面打开替代真实 Chrome 和字段级回读。
5. 不要为凑成功数量放宽字段匹配或伪造 `filled` 状态。
6. 不要在用户确认填写效果前先做纯视觉重构。
