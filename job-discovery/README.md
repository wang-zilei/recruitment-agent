# 岗位发现与招聘源采集

## 纯 HTTP 采集器（2026-11-24）

已实现独立的 Node.js/TypeScript CLI，不调用浏览器、Playwright、Ego、模型或浏览器登录态。所有入口由来源注册表限制，结果每完成一家公司就原子写入本地 checkpoint。

```bash
cd job-discovery
npm ci --ignore-scripts
npm run collect -- --out data/pilot.json --transport curl --max-jobs 2 --max-pages 1
npm run typecheck
npm test
npm run export -- data/pilot.json outputs/<thread-id>/公司与岗位底表_HTTP.xlsx
```

1. `fetch` 是默认传输，`curl` 是可显式选择的无状态 HTTP 传输；两者均不读取 Cookie、浏览器资料或动态签名。`curl --disable` 禁止加载用户 `.curlrc`。
2. Excel 导出需要 Codex bundled `@oai/artifact-tool`，不属于采集运行时依赖。可用 `CODEX_WORKSPACE_NODE_MODULES` 指定 bundled 模块目录；普通终端仍能采集和输出 JSON。
3. `--companies pdd,baidu` 限定来源；`--max-jobs`、`--max-pages`、`--max-requests`、`--per-source-requests`、`--interval-ms`、`--timeout-ms`、`--deadline-ms` 限制请求与耗时。
4. 同配置下添加 `--resume` 可跳过已经处理的公司，包括受限记录。复测失败来源应使用新的输出文件，不自动绕过或反复重试。
5. 403、429、登录重定向、HTTP 200 `NotLogin`、非预期 HTML 均不算成功。输出只保留标准化公开岗位、请求状态和响应 SHA256，不保存原始响应、Cookie 或凭证。
6. 岗位稳定 ID 为 `company_id + source_job_id` 的哈希；内容哈希用于比较变化。本版去重仅限同来源 ID，跨站归并和失效检测尚未实现。

### 10 家来源实测

最终无浏览器运行：14 次 HTTP 请求，13 条岗位。默认每公司最多 2 条、1 页，仅验证连通和字段提取，不代表全量采集。证据见 `docs/http-pilot-verification.md`。

| 来源 | 已验证范围 | 尚未完成 |
|---|---|---|
| 百度 | HTML 内嵌 SSR 数据，首屏 2 条岗位 | 列表翻页 |
| 蚂蚁集团 | 匿名列表 JSON，2 条岗位 | 多页实测、招聘批次过滤 |
| 拼多多 | 匿名列表及详情 JSON，2 条岗位 | 列表页参数尚未验证，当前只取首屏 |
| 美团 | 匿名列表及详情 JSON，2 条岗位 | 校招筛选参数与多页实测 |
| 快手 | 匿名列表 JSON，2 条岗位 | 多页实测、类别字典 |
| Shopee | `curl` 获取全球列表 JSON，2 条岗位 | Node fetch 超时；地点/部门字典、地区过滤未核实 |
| 腾讯 | 匿名详情 JSON，1 条岗位 | 只有已知岗位 ID 刷新，列表发现未打通 |
| 字节跳动 | 返回猎头平台 HTML，停止 | 未完成无浏览器公开接口 |
| 阿里巴巴 | 详情接口 403，停止 | 未完成无浏览器公开接口 |
| 京东 | 返回 `NotLogin`，停止 | 当前无登录态不能采集 |

### 数据口径

1. 描述和要求保存官方原文，不用旧 Excel 内容填充本轮 HTTP 成功结果。
2. 专业和学历保存明确的原文证据；没有写出的字段为空，不能把“未明确”当成“不限”。
3. 发布、更新日期分别读取原始字段。百度 `publishDate/updateDate`、快手 `releaseTime/updateTime`、美团 `firstPostTime/refreshTime` 不互相替代。
4. 公司性质和行业当前只是旧种子分类，统一标为 `seed_unverified`；本轮没有重新完成工商主体核验。
5. `observed` 只表示本轮收到岗位数据，不证明持续在招。列表分页、跨源去重、下架检测、计划刷新和标准 ATS 通用适配器仍需后续实现。

## 目标

本子项目负责为公司官网、聚合招聘平台和竞品线索建立可追溯的岗位数据链路，向 Web 产品提供准确的招聘页面、岗位事实和有效期。

核心要求：

1. 公司官网是主要信息源，覆盖校招、社招、春招、暑期实习及日常实习。
2. 每个岗位必须关联正确的公司官方招聘页面或公开招聘系统页面。
3. BOSS、猎聘等聚合平台作为补充发现源，覆盖官网时效滞后或未同步发布的岗位。
4. 岗位发现与简历自动填写解耦；用户选择岗位后才创建填写任务。
5. 所有岗位数据保留来源、采集时间、有效状态和验证证据。

## 信息源定位

| 信息源 | 定位 | 用途 | 当前优先级 |
|---|---|---|---|
| 公司官网 | 事实源 | 获取准确岗位、招聘批次、截止时间和公司投递入口 | P0 |
| Moka、北森、大易 | 官网承载系统 | 按平台复用列表、详情和分页提取能力 | P0 |
| 竞品招聘表 | 一次性种子源 | 发现公司和候选招聘页面，不持续复制其岗位库 | P0 |
| BOSS直聘 | 补充发现源 | 发现官网未发布或更新更快的岗位 | P1 |
| 猎聘 | 补充发现源 | 补充社招和中高端岗位 | P1 |
| 牛客等校招平台 | 补充发现源 | 发现校招、实习、内推和招聘日程 | P1 |
| 微信公众号 | 公告线索源 | 后续接入，当前不做 | P2 |

## 主链路

```text
竞品表 / BOSS / 猎聘 / 牛客
→ 发现公司和岗位线索
→ 解析可能的公司招聘页面
→ 识别官网、ATS 或公告页
→ 提取岗位和投递入口
→ 规范化、去重、验证
→ 写入岗位库
→ 用户选择岗位
→ 创建填写任务
```

竞品数据只用于启动来源库。运行时岗位事实必须来自公司官网、ATS 公开招聘页或经过验证的聚合平台记录。

## 来源台账

来源台账至少保存以下字段：

| 字段 | 说明 |
|---|---|
| `source_id` | 内部来源 ID |
| `company_name_raw` | 竞品或聚合平台中的公司原始名称 |
| `competitor_campus_id` | 竞品记录 ID，仅用于追溯 |
| `competitor_target_url` | 从竞品公开入口捕获的目标地址 |
| `resolved_url` | 跟随跳转后的最终 URL |
| `official_domain` | 公司主域或可识别的 ATS 域名 |
| `official_company_name` | 官方页面确认的公司名称 |
| `page_type` | `job_list`、`announcement`、`detail`、`landing` 或 `invalid` |
| `ats_platform` | Moka、北森、大易或自研站 |
| `list_url` | 可用于后续增量采集的岗位列表地址 |
| `apply_url` | 用户实际进入申请流程的地址 |
| `resolution_status` | `verified`、`needs_review` 或 `invalid` |
| `verification_reason` | 官方性、页面类型和失败原因 |
| `evidence_url` | 判定所依据的页面地址 |
| `first_verified_at` | 首次确认时间 |
| `last_verified_at` | 最近确认时间 |

竞品链接、跳转后地址和官网规范地址必须分开保存，不能用一个字段混用。

## 岗位记录

统一岗位记录至少包含：

```text
company
title
employment_type
recruiting_type
locations
department
job_family
responsibilities
requirements
posted_at
updated_at
deadline
apply_url
source_url
source_type
source_platform
first_seen_at
last_seen_at
status
fingerprint
```

招聘类型区分：

- `campus`：校招
- `social`：社招
- `spring`：春招
- `summer_internship`：暑期实习
- `daily_internship`：日常实习
- `unknown`：待确认

有效期判断不能只依赖截止时间。岗位应结合官方页面最后出现时间、详情可访问性和连续缺失次数标记为 `active`、`stale` 或 `expired`。

## 采集策略

### 公司官网与 ATS

1. 先用竞品数据建立公司种子列表。
2. 捕获竞品“招聘公告/投递官网”跳转后的真实地址。
3. 识别最终页面属于 Moka、北森、大易、公司自研站或普通公告页。
4. 找到稳定的岗位列表入口；公告页继续提取正文中的网申入口。
5. 按平台提取器复用 Moka、北森、大易的列表、详情和分页逻辑。
6. 自研站优先使用 JSON-LD、结构化接口、Sitemap 和 HTML；最后才进入浏览器 Agent。

首轮允许竞品记录中的公司或页面不准确，但必须标记为 `needs_review`，第二轮统一修正，不得用猜测覆盖原始证据。

### 聚合平台

1. BOSS、猎聘是闭环招聘平台，岗位通常只有平台内“投递/沟通”入口，不等于公司官网申请地址。
2. 聚合平台记录适用于岗位发现、公司发现和时效补充，不能直接作为官网来源。
3. 页面内部 JSON 接口属于非官方接口，可能依赖登录 Cookie、动态 token、`securityId`、签名和风控状态。
4. 不自动登录、不处理验证码、不绕过访问控制。登录态测试只能使用独立测试账号并由用户手动登录。
5. 所有采集必须有固定请求预算、冷却、停止条件和异常快照。

已观察到的内部页面接口：

| 平台 | 接口用途 | 接口示例 | 限制 |
|---|---|---|---|
| BOSS直聘 | 职位列表 | `/wapi/zpgeek/search/joblist.json` | 登录、风控、动态 token |
| BOSS直聘 | 职位详情 | `/wapi/zpgeek/job/detail.json` | 需要 `securityId` 等上下文 |
| 猎聘 | 职位搜索 | `/api/com.liepin.searchfront4c.pc-search-job` | 登录、内部签名、频控 |
| 猎聘 | 条件初始化 | `/api/com.liepin.searchfront4c.pc-search-job-cond-init` | 页面内部接口 |

这些接口不是正式开放 API，不能作为稳定契约。

### boss-agent-cli

`https://github.com/can4hou6joeng4/boss-agent-cli` 可作为 BOSS 连接器参考实现：

- 已实现职位搜索、详情、可恢复采集和结构化输出。
- 使用 BOSS 页面内部接口、登录态和浏览器通道，不提供官方 API 授权。
- 自身文档记录 15 秒间隔连续搜索容易触发风控，默认节奏为 30 至 60 秒。
- 适合单账号、小规模岗位发现，不适合平台级高频全量采集。

如接入，只允许使用 `search`、`detail`、`crawl`、`results` 等只读能力；禁止沟通、投递、招聘者和简历下载能力。

## Agent 工作流

| Agent 职责 | 输出 |
|---|---|
| 来源发现 | 候选公司、招聘页面和公告地址 |
| 来源解析 | 最终 URL、域名、页面类型和 ATS 类型 |
| 页面提取 | 岗位列表、详情、投递入口和原始证据 |
| 数据验证 | 公司匹配、页面可用性、字段完整性和有效期 |
| 去重归并 | 跨来源岗位合并和来源关系 |
| 故障修复 | 页面变化后的重采集、降级和人工待办 |

Agent 可以辅助发现和修复，但写入岗位库的数据必须通过结构校验；无法确认的字段留空并标记待确认。

## 当前约束

1. 不把竞品聚合表作为持续运行的岗位库。
2. 不把 BOSS、猎聘的平台职位直接标记为公司官网岗位。
3. 不自动登录、破解验证码、伪造设备指纹或绕过风控。
4. 不在仓库、日志、任务结果和测试样本中保存账号、Cookie、Token 或真实候选人资料。
5. 公众号暂不进入当前开发范围。
6. 所有测试优先使用公开信息、脱敏样本和有限请求。

## 待办

### P0：来源台账与官网提取

- [ ] 定义 `OfficialSource`、`JobPosting` 和来源证据的数据契约。
- [ ] 从竞品表随机抽取 200 条记录，捕获跳转后的真实页面地址。
- [ ] 统计最终域名、页面类型和 ATS 平台分布。
- [ ] 为 Moka、北森、大易和自研站建立来源分类规则。
- [ ] 实现 Moka、北森、大易的首版列表与详情提取器。
- [ ] 验证公司名称、招聘内容、岗位列表和投递入口四项证据。
- [ ] 建立第二轮错误竞品记录修正队列。

### P1：聚合平台与岗位库

- [ ] 在未登录状态验证 BOSS、猎聘、牛客的首屏职位数据。
- [ ] 使用独立测试账号、用户手动登录，比较登录态新增字段和分页上限。
- [ ] 验证各平台是否能提供公司官网投递入口；不能提供时只作为发现源。
- [ ] 在隔离环境中验证 `boss-agent-cli` 的 300 至 500 条 BOSS 岗位采集。
- [ ] 建立岗位去重、失效检测、最后出现时间和来源刷新机制。
- [ ] 设计用户岗位推荐与“进入官网投递”入口。

### P2：后续扩展

- [ ] 评估猎聘只读适配器。
- [ ] 评估牛客校招日程、内推和岗位接口。
- [ ] 评估公众号文章授权采集和用户链接导入。

## 验收指标

| 指标 | 首版要求 |
|---|---|
| 官网来源解析率 | 抽样记录可产出最终 URL 和页面类型 |
| 官网确认准确率 | 页面公司、招聘内容和入口与目标公司一致 |
| 字段完整率 | 公司、岗位、地点、投递入口和来源证据齐全 |
| 岗位重复率 | 跨来源重复岗位可识别并归并 |
| 失效识别 | 连续缺失或官方下架后可标记过期 |
| 风控稳定性 | 采集过程有固定预算、冷却和可恢复状态 |
| 来源可追溯性 | 每个岗位可回到原始页面和采集时间 |

## 工作空间

本子项目唯一工作目录：

```text
/Users/admin/Documents/ChatGPT/recruitment-agent/job-discovery
```

计划目录：

```text
job-discovery/
├── README.md
├── src/           # 来源解析、平台适配、规范化和任务编排
├── fixtures/      # 脱敏招聘页面与接口响应样本
└── data/          # 本地运行数据，禁止提交
```

实施前先读取仓库根目录 `AGENTS.md` 和本文件。岗位发现数据不得替代 Web 已确认简历中的个人事实。
