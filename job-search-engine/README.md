# 岗位检索引擎子项目

## 定位

本子项目把岗位发现升级为可持续的产品能力：维护公司招聘来源，用纯脚本定时采集岗位和 JD，计算岗位状态，并向 Web 提供全量检索和基于已确认简历的高匹岗位。

`job-discovery/` 是上游来源实验和 HTTP 采集器底座；本目录负责来源台账、调度、岗位索引、匹配和查询。当前已完成 M1 来源验证、M2 首个数据链路，以及 Feishu、Hotjob、北森、Moka 和 Tupu360 的公开采集契约。详细依据见 [策略与可行性](docs/strategy-2026-12-07.md)、[第二批 HTTP 验证](docs/m1-http-batch2-2026-12-07.md)、[岗位索引刷新验收](docs/job-index-feishu-refresh-2026-12-07.md)、[北森/Tupu360 验证](docs/ats-beisen-tupu360-validation-2026-12-08.md)、[Moka 公开岗位接口](docs/moka-public-job-api-2026-12-17.md) 与 [50 家目标采集](docs/target-50-collection-2026-12-17.md)。

## 目标与非目标

1. 在已核验来源、招聘类型和批次内，按源站口径采集全部岗位。
2. 保存岗位列表、JD、公告、投递入口、生命周期和字段证据。
3. 定时发现新增、变化和缺失；增量未出现不得直接判为下架。
4. 用确定性规则完成粗粒度人岗匹配，不调用模型，不消耗 token。
5. 常规采集不使用 Chromium、Playwright、Ego 或 Agent 浏览器。
6. 不自动登录、不处理验证码、不绕过 WAF/频控；不承诺覆盖整个招聘市场。
7. 不把聚合平台或竞品表直接标成公司官网岗位，首期不做自动投递。

## 已验证基础

| 证据 | 结果 | 能证明什么 |
| --- | --- | --- |
| 百度招聘 | 匿名 HTTP，两轮各 2 条岗位，职责和要求齐全 | 公开 HTML 内嵌数据可生成完整 JD |
| 拼多多校招 | 匿名 HTTP，两轮各 2 条岗位，职责和要求齐全 | 公开列表和详情接口可生成完整 JD |
| 两轮对账 | 4 条唯一岗位，新增/变化/未见均为 0 | 当前样本 ID 和内容指纹稳定 |
| 匹配烟测 | 两组模拟简历各命中 1 条高匹岗位 | 规则方向可用，不代表推荐准确率 |
| 竞品快照 | 求职方舟 7,098 条；Gank 仅作历史对照 | 有效候选源只采用求职方舟，不能直接作岗位事实库 |

## 核心架构

```text
候选招聘 URL
→ 纯 HTTP 页面/JS/API 探测
→ OfficialSource 来源台账
→ 平台或自研站 Adapter
→ 列表采集与全量对账
→ JD 详情采集
→ JobPosting 岗位索引
→ 定时刷新与生命周期
→ 规则匹配
→ Web 检索与高匹展示
```

| 组件 | 职责 |
| --- | --- |
| `SourceCatalog` | 公司、入口、平台族、租户、允许域名、批次、核验证据和调度状态 |
| `SourceClassifier` | 识别 landing、list、detail、form、announcement 和平台类型 |
| `Collector` | 仅用 HTTP 读取公开 HTML、JSON-LD、内嵌 JSON 或公开接口 |
| `Adapter` | 解析分页、稳定岗位 ID、列表字段和详情字段 |
| `RefreshRunner` | 预算、退避、checkpoint、幂等重跑和来源级恢复 |
| `JobIndex` | 岗位版本、JD 状态、有效状态、内容指纹和字段证据 |
| `Matcher` | 硬条件、岗位方向、技能/经历、城市排序和理由 |
| `SearchApi` | 面向前端的筛选、全文检索、高匹排序和详情 |

已实现首版 `JobIndex`、Feishu/Hotjob/北森/Moka/Tupu360 采集器和来源清单：

```bash
cd job-search-engine
npm test
npm run typecheck
npm run refresh -- --all
```

`--all` 串行处理 `sources.json` 中 `enabled=true` 的来源。单个来源失败会记录来源级失败并继续后续来源。结果默认写入 Git 忽略的 `.local/job-index/`。

当前清单有 107 条来源，包含 51 个 Feishu、20 个北森、23 个 Hotjob、10 个 Moka 和 3 个 Tupu360 租户。其中 33 条已完成官网归属核验并启用：Feishu 6、北森 13、Hotjob 8、Moka 6；其余 74 条继续保持禁用或候选状态。

候选来源实验抓取命令：

```bash
npm run refresh -- --all --include-disabled --details \
  --store .local/job-index/candidate-index.json \
  --summary .local/job-index/candidate-refresh.json
```

该命令会抓取未核验候选，只能写入候选索引，不能替代正式岗位库。2026-12-17 的 50 家目标池完成 50/50 来源总数对账，共 29,507 条唯一岗位、29,391 条非过期，JD 完整 22,610、部分 1,177、缺失 5,720；大易和部分 Moka 列表不含 JD，需后续按需加 `--details` 补抓。

岗位的 `detail_url` 和 `apply_url` 只保存用户可打开的职位页。Hotjob 内部列表/详情 API 只用于采集，不会写入 CSV 或前端跳转链接。

## 来源与岗位契约

来源至少保存 `source_id`、公司、平台、租户、入口、允许域名、采集范围、访问模式、适配器版本、核验证据、调度和最后成功时间。

采集模式首期只允许 `http_html`、`http_json`、`http_embedded_state`。需要登录、动态签名或浏览器运行时的来源标记 `http_unavailable`，不进入自动调度。

岗位至少保存稳定岗位 ID、源岗位 ID、公司、标题、地点、类型、批次、岗位族、职责、要求、学历/专业证据、源站时间、截止时间、公告/详情/投递地址、内容指纹、首末出现时间和来源证据。

三个状态不能混用：

| 字段 | 可选值 |
| --- | --- |
| `jd_status` | `complete`、`partial`、`summary_only`、`blocked` |
| `lifecycle_status` | `active`、`pending_review`、`expired`、`removed`、`unknown` |
| `verification_status` | `verified`、`needs_review`、`invalid` |

只有职责和任职要求都有对应原文时，才能标 `jd_status=complete`。

## 来源接入

1. 从竞品快照或人工输入取得候选 URL。
2. 纯脚本请求 HTML、内嵌数据和公开 JS bundle，识别页面与平台。
3. 找到稳定列表入口、分页、岗位 ID 和详情关联。
4. 用脱敏 Fixture 固化响应结构，编写 Adapter 和契约测试。
5. 验证至少 20 条岗位的标题、地点、职责、要求、投递地址和来源归属。
6. 通过后登记来源并加入调度；未通过只保留候选或实验状态。

已有表单填写适配器不能证明岗位采集能力。

## 更新与状态

1. 首次接入和周期核对必须完整扫描登记范围，校验重复页、唯一 ID 和源站总数。
2. 有可靠更新时间时做增量，并保留重叠窗口；否则重新扫描列表。
3. 仅新岗位、明确变化和待复核岗位拉取详情。
4. 增量未出现不触发下架；同口径完整扫描连续缺失才进入 `pending_review`。
5. 官方关闭、确认下架或可靠截止时间已过，才移出在招推荐。
6. 网络失败、挑战页、结构变化和限流不计岗位缺失。
7. 指纹覆盖标题、职责、要求、地点、批次和截止时间，不包含本方采集时间。

## 匹配

1. 只读取当前已确认简历，并叠加用户明确选择的方向和城市。
2. 先检查明确硬条件；明确冲突才排除，资料不足标“待确认”。
3. 相关度使用岗位方向词典、技能/工具别名、经历文本和城市。
4. 使用本地规则、BM25 或 n-gram，不调用模型。
5. JD 完整、方向相关、技能或经历有证据、硬条件无冲突或待确认，才可标高匹。
6. 展示 2-3 条依据，不把规则分展示成录取概率。
7. 缺 JD 或硬条件待确认的岗位仍进入全量列表，但不得标高匹。

## 里程碑

| 阶段 | 交付 |
| --- | --- |
| M0 | 策略、官网 JD 烟测、两轮对账和匹配规则；2026-12-07 完成 |
| M1 | 招聘 URL 聚类、来源候选台账和纯 HTTP 可采性报告；2026-12-07 完成 |
| M2 | Feishu、Hotjob、北森、Moka、Tupu360 列表契约已验证；50 家目标完成对账，33 个来源正式启用；JD 详情补抓、百度/拼多多统一入库、查询 API 和连续 7 天刷新待完成 |
| M3 | checkpoint、调度、增量、失败恢复、岗位版本和查询 API |
| M4 | 简历接入、规则排序、高匹理由、全量筛选和详情页 |
| M5 | 每次接入一个有明确 HTTP 证据的 ATS 租户 |

## 验收指标

| 指标 | 首版要求 |
| --- | --- |
| 来源核验率 | 每个调度来源都有官方归属和入口证据 |
| 列表完整率 | 已声明范围内唯一 ID 与源站总数可对账 |
| JD 完整率 | 标为完整 JD 的职责和要求都有原文 |
| 更新准确率 | 失败和增量未出现不触发下架 |
| 错标率 | 验收中硬冲突和 JD 不足误标高匹为 0 |
| 可追溯性 | 每条岗位可回到来源和字段证据 |
| 运行成本 | 定时采集和匹配全程不使用浏览器或模型 |

## 目录与后续入口

```text
job-search-engine/
├── README.md
├── PROJECT_STATUS.md
├── docs/
├── src/{sources,collectors,model,store,adapters,index,matching,api}/
├── fixtures/
└── test/
```

`data/`、`.local/`、原始响应和 checkpoint 只留本地或受控存储，不提交。

后续会话先读 `PROJECT_STATUS.md` 和策略文档，从 M2 的统一索引、查询 API 和连续刷新开始，不跳过来源核验直接写通用爬虫。
