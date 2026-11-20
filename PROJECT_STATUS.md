# 项目状态

更新时间：2026-11-20

## 主基线

当前主项目是本目录 `recruitment-agent`，目标 GitHub 仓库为：

`https://github.com/wang-zilei/recruitment-agent`

原仓库 `https://github.com/wang-zilei/jobfill-extension` 不删除，作为历史插件与研究资产归档库。

## 两个目录的关系

| 目录 | 定位 | 当前处理 |
| --- | --- | --- |
| `/Users/admin/Documents/ChatGPT/recruitment-agent` | 网页端、服务端、共享契约、现代插件运行时和脱敏 Fixture | 主开发目录，后续所有功能在此推进 |
| `/Users/admin/Documents/ChatGPT/插件` | 最初成熟插件、历史适配器、竞品研究和旧资料工作台 | 只读归档，不删除，不作为日常开发基线 |

## 已迁入主项目

以下旧插件通用能力已经迁移到 `extension/legacy/`，文件内容与旧仓库对应版本一致：

1. `profile.js`：标准 Profile 展平和填写值读取。
2. `form-engine.js`：通用页面检测、字段规划、重复记录、结构化页面读取和旧版填写入口。
3. `form-executor.js`：受控控件写入、事件派发、弹层、日期和回读。
4. `antd.js`：Ant Design 控件驱动。

主项目还新增了 TypeScript 版 `PageCapture`、`FormExecutor`、`RecruitmentRuntime`、服务端 `PageModel/FillPlan` 和 `LearningObserver`。

本轮又迁入了旧插件的站点执行资产：

1. `mapping.js`、`jd-adapter.js`、`site-adapters.js` 和 `audited-adapters.js`。
2. `companies/*.js` 公司审查配置和 `company-adapter-contract.md`。
3. 旧表单 Fixture，并纳入 MV3 Content Script 的统一加载顺序。
4. 旧适配器资产继续保留；本轮已关闭它们绕过 FillPlan 自行决定答案的执行入口。原站点覆盖需逐个迁为平台/租户规则后重新验收。

## 2026-11-19 填写主链路重构

本轮在原项目上修改，没有新建项目。优先打磨已知平台和独立站点，未知表单模型兜底默认关闭。

1. `packages/profile` 统一 Web、导入、服务端及插件离线端的标准字段与多对一标签映射。学历、学位、班级排名和专业排名分别管理。只复用 OpenJobAutofill 已核实的首批字段，固定来源提交并保留 MIT 声明，未把上游全部模块搬入 Web。
2. 只从当前选择的已确认 Web 简历取值。任务上下文中的岗位、历史记忆和模型答案不再直接生成填写值。学习候选仍保留，确认应用到正式简历后才参与填写。
3. 最高学历/本科摘要在填写时计算，带 `inputPaths/recordIds`，冲突或依据不足时留空，不回写简历。旧 `degree/ranking` 保留为待核对值，不猜测迁移。
4. 新增版本化字段目录 API `/v1/field-catalog`、平台规则和按 hostname/pathname 匹配的租户覆盖接口。当前仅有少量平台字段规则，没有声称完成企业站点覆盖。
5. 在新 PageCapture/FormExecutor 内实现北森/Moka/大易指纹、控件壳去重、下拉层归属、精确候选及大易字典模态确认。Moka 当前只验证识别与防假成功，尚未完成主世界桥和完整填写。
6. 已验证：121 项自动测试、类型检查、三端构建、20 份 JSON 校验、HTTP、Web CRUD 和本地填写回归。平台合成样本验证北森旧弹层隔离、大易显式确认、Moka 查询文字不计成功。
7. 本地 56 字段样本为 48 项成功回读、8 项人工处理，保存/提交/上传均为 0。备用联系电话不再模糊复制手机号，因此比历史计数少 1 项，属于保守映射修正。

以上只证明本地合成页面，不证明真实北森/Moka/大易租户兼容。详见 `docs/field-mapping.md` 和 `docs/verification-results.md`。

## 旧仓库仍有价值的资产

旧仓库不能删除，原因不是它仍是主项目，而是它包含尚未迁入主项目的高价值资产：

1. `research/company-audit-20260913/`：百度、腾讯、蚂蚁、小红书等站点的脱敏盘点和证据。
2. `research/form-fill-plan-*.json/md`：站点字段、控件、登录边界和待确认项。
3. `schema/` 与 `field-catalog.json`：早期资料模型、PageCapture、字段目录和来源约束；主项目已有新版契约，但仍需逐项对照。
4. `design/profile-form/src/lib/parseResume.ts`：比主项目当前 parser 更完整的地区、身份证、奖项、论文、语言和 PDF/DOCX 解析逻辑。
5. `RECON/` 与架构可视化：早期竞品视觉复刻、页面截图和插件架构证据，适合作为研究记录，不应直接变成运行时依赖。

## 当前完整性

主项目已经具备可运行的本地跨端 Demo：

1. 网页端：多份简历、草稿、确认保存、文件/文本导入、备份、任务、候选审核、插件连接和本地填写体验。
2. 服务端：匿名工作区、Session 状态机、页面分析、FillPlan、复杂弹窗决策、学习候选、诊断日志和本地持久化。
3. 插件：页面检测、PageSnapshot、现代执行器、逐字段回读、离线缓存、被动学习和 MV3 构建。
4. 验证：类型检查通过，123 项测试通过，20 份 JSON 校验通过，三端构建通过；详细日期与范围见本轮重构记录。

这些结果只证明脱敏 Fixture 和本地 Demo 链路，不证明真实 Chrome 或任意招聘网站兼容。

## 当前关键缺口

1. Runtime 已统一到 PageSnapshot/FillPlan/FormExecutor；旧引擎直填入口关闭，旧资产未删除。迁移后的站点识别/控件规则仍需逐租户验收，不能继承旧引擎兼容声明。
2. 新插件 manifest 的静态 Content Script 目前只覆盖本地网页，真实招聘网站需要用户主动授权和动态注册后才会注入。
3. 旧仓库的站点适配器已迁入代码，但真实页面证据仍需转成新协议下的 Fixture 和字段级验证。
4. 新旧简历解析逻辑尚未完成完整结果对照；当前已恢复旧 parser 的关键基本字段和 DOCX 结构化提取，复杂无标签简历仍需样本回归。
5. 当前已完成 MV3 worker 级一键启动回归，但尚未完成真实 Chrome 加载、用户授权招聘页面和竞品同页面字段级对比。

## 2026-11-20 插件测试交付

本轮补齐了可供用户手动验收的插件入口和测试流程，仍不把本地 Demo 结果当作真实招聘站点兼容证明。

1. popup 打开时自动触发“识别并开始填写”：一次点击工具栏图标即可完成当前 `http/https` 页面授权、脚本注入、hostname/pathname 识别和 runtime 启动；popup 内保留按钮作为重试入口。
2. 插件新增“打开网页端”，直接跳转网页端插件连接页；网页端继续负责正式简历、确认保存和当前简历选择，插件只接收确认资料和本地缓存。
3. 运行诊断增加 `fill` 写入批次、远程计划降级、非招聘页/无确认简历失败、学习快照暂存等阶段记录；诊断 URL 使用清洗后的 pathname，不记录 query、hash 或字段答案值。
4. 简历本地解析恢复身份证号、性别、民族、政治面貌、出生日期、籍贯/现居地和 `+86` 手机归一化，并将 DOCX 转为结构化段落/列表/表格文本后再解析；结果仍只生成待确认草稿。
5. 新增 [`docs/manual-test-workflow.md`](docs/manual-test-workflow.md)，规定随机表单网址测试、字段级回读、人工补填、5 秒观察、学习候选审核和故障定位顺序。
6. 本轮验证：123/123 自动测试通过，类型检查通过，server/web/extension 构建通过，20 份 JSON 校验通过；本地网页端和脱敏 Fixture 已在浏览器任务空间打开核对。真实 Chrome MV3 加载、真实招聘网址和 Moka 主世界桥仍未验收。
7. 修复一键启动的后台消息互相等待：页面的 `REFRESH/START_FILL` 会再次请求 worker 的 `WORKSPACE`，因此激活流程不再占用状态写入队列。新增嵌套消息回归，不再用立即成功的页面消息替代这条链路。用户已明确授权加载插件；本轮 Chrome 被用户操作，工具中断了切换，尚未实际加载。

## 下一步顺序

1. GitHub 主仓库已建立：`wang-zilei/recruitment-agent`，`main` 初始提交为 `642d808`，本地与远端已同步。
2. 在当前平台层上打磨北森、Moka、大易，再按实际页面补租户覆盖和独立站点 Fixture，不直接复制旧运行时入口。
3. 对比并合并旧简历 parser 的有效规则，补充脱敏 parser 回归测试。
4. 在用户授权下完成真实 Chrome MV3 验收，再选择 2 至 3 个招聘页面做字段级验证。

## 持续同步

每次形成可保留进展后，必须更新本文件，运行相关检查，提交并当天 push 到主项目 GitHub `main`。旧仓库只允许在明确的归档修复或资产核对任务中读取。
