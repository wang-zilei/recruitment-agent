# 标准资料与表单映射

本轮修改沿用 recruitment-agent 三端。用户只维护已确认 Web 简历，工程侧维护表单标签到标准字段的多对一关系。未知表单的模型映射留在后续阶段，当前服务入口默认不调用。

## 数据来源

1. `packages/profile/src/index.ts` 的 `fieldCatalog` 是标准字段目录，稳定 path 同时用于 Web 编辑、导入、服务端与离线匹配。`GET /v1/field-catalog` 需工作区认证，返回目录版本、派生字段和平台映射。
2. 目录首批条目和别名来自 MIT 项目 OpenJobAutofill，固定提交 `005eda98841b3671ead615ebfde5922f0dfd7c36`。来源和完整许可见根目录 `THIRD_PARTY_NOTICES.md`，三端构建均携带该文件。
3. 填写只读取 Session 所选简历；草稿、任务中的岗位和已确认历史答案均不能替代缺失简历字段。
4. 学历用 `education[].level`，学位用 `academicDegree`，班级/专业排名分别存储。旧 `degree/ranking` 原值保留为待核对项；只有“本科”“学士学位”等含义明确的值可作为有来源的临时兼容取值，“硕士”等歧义旧值不填入新字段。
5. 专利和软件著作权统一存入 `patents[]`，证书存入 `certificates[]`，不把通用证书继续塞进语言能力。两条新集合对旧 Profile 默认补空数组。
6. 竞赛、奖学金和荣誉称号统一存入 `awards[]`，由 `awards[].type` 区分；语言考试证书仍保留在 `languages[].certificate`。
7. 实习经历不再提供或解析 `achievements`；正式工作成果仍使用 `work[].achievements`。
8. 婚姻状况、身高和体重分别使用 `basic.maritalStatus/height/weight`；身高和体重以数字字符串保存，缺失时保持空值。

## 匹配顺序

先取 hostname/pathname 精确命中的租户覆盖，再取平台精确规则，最后查全局字段别名。同层冲突留空，不用第一条规则获胜。映射只改变标准路径，不提供值、JS 或 selector。

1. `resolveFormMapping` 接受工程可信的版本化规则。平台规则当前只有少量可核实的别名；租户结构已具备，但未预置未经回归的企业配置。
2. `matchProfileField` 只使用完整清洗后别名、明确的地区分量和日期范围规则，不用任意前缀包含。教育里的学校不能串入家庭或工作模块。
3. `derivedFields/resolveProfileFact` 为最高学历和本科摘要提供临时路径。多条最高标记、未知层级或冲突记录不推导；结果带输入字段和记录 ID，不回写原简历。

## 执行与平台层

插件生成只含结构的 PageSnapshot，由服务端产生 FillPlan，再由本地 FormExecutor 执行。断网仍只使用已确认缓存。旧引擎直接选择值并整页填写的入口已关闭，旧文件保留作迁移来源，不再宣称旧站点能力已自动继承。

1. `extension/src/platforms.ts` 以多信号识别北森 Phoenix、Feishu ATSX、Moka 和大易，缺失或同时命中多个平台回到 generic。大易只检查资源 URL 标记和 DOM，不读取 bundle 内容。平台适配器分目录和迁移顺序见 `docs/ats-platform-routing.md`。
2. `capture.ts` 识别控件壳并排除其内层 input 的重复采集。搜索输入的查询文字不当成已选值，最终以已提交选中值回读。
3. `popups.ts` 提取校招帮研究中有价值的弹层归属与候选消歧行为，以 TypeScript 独立实现：显式 aria/data 绑定优先，再接受触发器内的唯一展开层或靠近触发器的唯一新弹层；旧弹层不得成为新字段候选。选中后必须等待弹层关闭，仍未关闭则按失败处理。
4. 大易学校/专业使用专用字典模态步骤，按简历学历区分带层级后缀的候选，精确唯一时才选择，并点击模态中的“选择”。Hotjob 当前租户使用独立 `platforms/dayee` 适配器；因站点每 60 秒自动保存，运行时必须在写入前获得用户确认。
5. v0.1.5 将门控、等待详情和增栏前置记录纳入 FillPlan，先分析再操作；当前记录回读后才增下一条。菜单关闭失败导致 blocked，单日期和四段范围按语义区分。以上已通过脱敏回归，真实租户效果待用户手动验收。
6. 北森 v0.1.15 继续走隔离的运行时离线规则路径；PageSnapshot、planBeisen、控件执行、重绘后回读和增栏状态机已接入，服务端北森计划属于后续独立任务。
7. Feishu v0.1.16 使用独立 ATSX 适配器：字段路径、普通下拉、学校搜索、年月范围、“至今”和重复记录增栏均通过真实页面合成资料烟测；其他租户和服务端计划仍未覆盖。

## 验收边界

`npm test` 验证字段/映射/资料来源；`npm run test:e2e` 验证本地 56 字段链路；`npm run test:platform` 验证平台控件；`npm run test:feishu` 验证 Feishu ATSX Fixture；`npm run test:dayee` 验证 Hotjob Ant Design Fixture；`npm run test:moka` 验证按记录重规划及菜单阻断；`npm run test:panel` 验证侧栏阶段；`npm run test:web` 验证资料管理。浏览器脚本共用一个 TaskSpace，必须串行执行。

Moka 已完成 v0.1.13 本地检查，真实复验待用户；北森 v0.1.15 已由用户确认真实页面已知问题修复并暂停；Feishu v0.1.16 已完成当前影石租户的适配器级真实页面烟测和脱敏 Fixture，但未完成其他租户或完整侧栏 Session。北森方法与经验见 `docs/ats-beisen-lessons.md`，边界见 `docs/beisen-closeout.md`；Feishu 证据见 `docs/feishu-adapter-design.md`。历史失败证据见 `docs/moka-v014-log-review.md`、`docs/moka-v016-quality-review.md`、`docs/moka-v017-quality-review.md`，可复用经验见 `docs/ats-moka-lessons.md`。不能将文件名、平台指纹或合成回归当作平台已支持。未支持控件留空或返回失败；不会自动登录、上传、同意条款、保存或提交申请。
