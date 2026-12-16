# 当前架构 — Recruitment Agent（简历小填填）

## 文件层级
```
recruitment-agent/
├── web/                 # 公开产品入口、简历管理与任务状态
├── server/              # 鉴权、状态机、PageModel、FillPlan 与诊断
├── extension/           # MV3 入口、采集、执行与回读；src/platforms 按 ATS 隔离
├── packages/contracts/  # 跨端 Schema 与 TypeScript 类型
├── packages/profile/    # Profile 模型、字段目录与映射规则
├── job-discovery/       # 招聘来源实验、候选 URL 与纯 HTTP 采集器
├── job-search-engine/   # 来源台账、岗位索引、自动刷新、匹配与查询
├── prototype/jobright-clone/  # 前端交互原型子项目（独立演示，不替代正式 Web）
├── assets/company-logos/  # by-company 主目录、来源 SVG、别名索引和招聘信号
├── fixtures/            # 脱敏招聘表单样本
└── Guidance/            # 项目状态与架构档案
```
## 技术栈
| 层级 | 技术 | 为什么选它 |
|------|------|-----------|
| Web | React 19、Vite | 支持复杂资料编辑和任务工作台 |
| API | Fastify、Zod | 显式接口、Schema 校验和本地可运行 |
| 插件 | Chrome MV3、TypeScript | 在招聘页本地识别、执行和回读 |
| 简历解析 | PDF.js、Mammoth、规则 parser | 本地提取并生成待确认 Profile |
| AI | OpenAI-compatible 可选适配 | 只生成受限字段值或候选 ID |
| 持久层 | Demo JSON | 当前本地验证；生产数据库待建设 |
## 系统架构图
```
┌────────────┐  确认资料  ┌────────────┐  结构化计划  ┌────────────┐
│ Web 资料端 │ ─────────→ │ 服务端底座 │ ───────────→ │ Chrome 插件 │
└────────────┘            └────────────┘               └────────────┘
       ↑                         ↑                             │
       │ 任务状态                 │ PageSnapshot/FillPlan       │ 本地执行/回读
       └─────────────────────────┴─────────────────────────────┘
```
## 数据流
```
用户登录 Web 并创建多版本简历
→ 上传 PDF/Word 后识别、核对和补充；空列表保持未确认，Web 不再提供新的缺席声明入口
→ Web 确认简历成为唯一填写基准并自动设为当前简历；插件同步最小资料上下文（既有缺席声明仅作底层兼容）
→ 侧栏读取 Web 匿名工作区，或后台打开 Web 后自动连接
→ 用户点击浏览器侧栏“自动填写当前页”
→ 平台适配器识别 ATS、区块、记录和控件
→ 插件只读采集记录门控、详情依赖和复合控件
→ 服务端生成含门控/增栏前置条件的 PageModel/FillPlan
→ 门控展开或增栏后再采集、再规划；回读后按唯一字段统计缺资料、需本人操作、失败和跳过
→ 弹层不能收起则 blocked；未解决字段使用复制兜底
→ 用户核对和补填；本轮结束后只保留结果和覆盖率，不生成学习候选
```
## ATS 平台路由
1. 平台识别使用多信号；ATS 冲突停止，已登记公司结构失效不得落入通用层。
2. Moka、北森、Feishu、大易各自适配器目录，不互相 import；Moka 已迁入 `platforms/moka/`。
3. 通用采集/计划/执行/回读只依赖 `CaptureAdapter` / `ControlAdapter`，不写 `platform === 'moka'` 分支。
4. 服务端只接收标准化 `PageSnapshot`，不接收平台选择器或 DOM。
5. 北森从零取证，不复制 Moka 的类名、事件节点或弹层逻辑。
6. 详细契约和迁移顺序见 `docs/ats-platform-routing.md`。
7. Moka、北森、Feishu 基础能力已验证；Moka 采用基础适配器 + 租户覆盖，已支持平铺语言字段的受限跨区块规则和派生门控（基线 v0.1.33）。
8. Dayee 已接入 Hotjob 专用路径；京东通过统一 `SiteAdapter` 注册表命中 `campus.jd.com`，仅接受 `#/resume...`，执行桥接 `JdPocAdapter` 并按记录重定位日期、在弹层关闭后回读。
9. 携程校招是自研 React + Ant Design 4 单页，精确路由匹配 `job.ctrip.com/#/campus/personal-homepage/editCV`；`ctrip-ant4-v1`（v0.2.29）已完成真实页收口：项目职责按产品语义写 `projects[].role`，手机号/邮箱只写空输入框不保存，跨年代日期兼容年→月→日面板；整页保存、上传、删除或验证码不点击。

## 目标态与现状
- 长期目标允许登录、多版本简历、PDF/Word 导入、字段复制和用户明确启动填写；当前固定右侧栏入口且可本地运行。
- 四个 ATS 保持独立；`sites/` 已注册 13 个适配器、15 条路由（覆盖 13 家公司：阿里、蚂蚁集团、百度、字节、携程、京东、快手、美团、网易、拼多多简历维护、平安、腾讯、小红书）。京东路由已统一，整页写入继续桥接 `JdPocAdapter`；拼多多投递页不注册路由，其维护页覆盖 6 个可编辑区块，语言先过门控，学校空态可新增全称，上传区块只登记文件人工；平安支持 `add_record` 与受限 `save_record`，多记录按保存后新增状态机执行。
- Hotjob Dayee 已通过专用运行时 Fixture；真实页面写入前必须确认 60 秒自动保存。
- 前端原型子项目位于 `prototype/jobright-clone/`，使用原生 HTML/CSS/JS，独立于正式 `web/`；简历工作台已完成 116 个字段与 Web 源码对齐及布局收口，计划与边界见 `Guidance/knowledge/frontend-prototype-plan.md`。正式登录、`.doc`、OCR、全部租户兼容和整表字段级验收仍未完成。

## 表单覆盖与 AI 边界
1. 标准 ATS：先 Moka，再北森，后大易；优先打磨通用准确率。
2. 大厂清单：`sites/` 登记已取证自研站点，按 origin+pathname 匹配，结构由适配器最终裁决。
3. 三层路由：标准 ATS 优先；未命中后匹配大厂清单；仍未命中才启用通用 AI 路由。专用路径失败不得降级。见 `docs/generic-fill-fallback.md`。
4. 通用层使用 `PageSnapshot -> PageModel -> FillPlan -> FormExecutor -> Readback`。内容脚本根据联动结果有界重规划，服务端在同会话复用已核对的路径，插件最终复查本轮写入。
5. AI 只在本地规则、字段目录和适配器覆盖不足时启用，只返回字段 ID、标准资料路径或候选 ID，不生成个人事实、不执行 DOM。

## 关键边界
- 插件负责 DOM 操作，模型不直接操作浏览器。
- 服务端只接收清洗后的页面结构和最小必要资料。
- 执行成功必须有回读证据；字段覆盖率只统计唯一页面字段，结构按钮成功不计入字段成功数。
- 宿主自动保存的站点每次运行都需明确确认；平安仅允许当前记录表单的 `save_record`，最终提交、上传和条款仍禁止。
- 大厂表单先读源码数据契约与全状态 DOM，再补诊断和 Fixture；失败作用域区分字段、记录、记录组和整页。
- 岗位检索引擎已实现 `OfficialSource -> JobPosting -> JobVersion -> SourceObservation -> SearchDocument`、66 个候选来源和 Feishu/Hotjob/北森/Tupu360 采集器；5 个启用来源两次刷新稳定，下一步优先补 Tupu360 归属并继续扩北森租户。
