# 公司 Logo 资产库

## 子项目定位

1. 目的：为公开网站、产品演示和公司信息展示提供可追溯的公司级 SVG Logo。
2. 非目标：不收集产品图标、功能图标、品牌矩阵、子品牌或同名组织 Logo。
3. 工作空间：`/Users/admin/Documents/ChatGPT/recruitment-agent/assets/company-logos`。
4. 企业范围：2026 Fortune Global 500 官方榜单，加人工维护的国内互联网企业清单。
5. 使用边界：Logo 和商标归各公司所有，不表示合作、赞助或授权。

## 当前快照

更新时间：2026-11-25

| 指标 | 当前结果 |
| --- | --- |
| 去重后企业 | 517 |
| 已下载公司 Logo | 369 |
| Fortune Global 500 | 357 / 500 |
| 国内互联网企业 | 19 / 24 |
| 未匹配 | 148 |
| 候选冲突 | 0 |
| 下载失败 | 0 |

当前 API 账户剩余 64 credits。结果以 `catalog.json` 和 `selection-report.md` 为准。

字节跳动已通过 `ByteDance` 命中。快手已尝试 `Kuaishou`、`Kuaishou Technology`、`Beijing Kuaishou Technology` 和精确 slug，均无公司级结果；不使用 Kwai 等国际产品品牌替代。

## 目录入口

| 路径 | 用途 |
| --- | --- |
| `sources/fortune-global-500-2026.json` | Fortune 官方榜单快照、排名、公司链接、抓取时间与内容哈希 |
| `domestic-internet-companies.json` | 人工维护的国内互联网企业补充清单和搜索别名 |
| `rules.json` | 产品词、装饰词、法律后缀、别名和已确认错误实体规则 |
| `fortune-global-500-2026/` | 按 Fortune 排名保存的公司级 SVG |
| `domestic-internet/` | 仅存在于国内补充清单的 SVG |
| `by-company/` | 公司级主目录，每个公司一个 `{company-name-slug}.svg`；包含 `manifest.json`、`company-index.csv` 和本地 Logo 墙 |
| `company-name-index.json` | 公司名、批准别名到主目录文件的匹配索引 |
| `catalog.json` | 完整企业、候选、下载、文件哈希和 API 用量记录 |
| `catalog.csv` | 便于表格筛选和人工复核的平面清单 |
| `selection-report.md` | 未匹配、待复核和失败企业列表 |
| `index.html` | 本地可浏览的 Logo 墙，包含 517 个企业条目 |

## 公司级主目录

2026-12-04 新增 `by-company/`，用于统一公司匹配。现有来源目录继续保留原始采集证据，不重复维护筛选逻辑。

1. 每个文件只对应一个公司实体，文件名为公司名称的 ASCII slug，例如 `apple.svg`、`alibaba-group.svg`。
2. 已有 Worldvectorlogo Logo 优先进入主目录；缺失公司使用 Logotyp.us 公开存档补入。
3. 产品、赛事、球队、大学和媒体频道不进入公司主目录，排除原因记录在 `company-library-report.md`。
4. `company-name-index.json` 和 `by-company/company-index.csv` 用于运行时匹配，不按文件名模糊猜测公司。
5. 当前主目录包含 435 个公司级 SVG。2026-12-04 中国校招快照匹配到 85 家招聘信号企业，其中 45 家有可用 Logo，40 家仍无通过实体校验的 Logotyp.us Logo。

重建命令：

```bash
npm run logos:build-company-library
```

重建依赖 `catalog.json`、`rules.json`、国内企业清单、`.local/logotypus/china/` 和岗位发现本地快照；招聘证据摘要会写入 `sources/china-hiring-evidence-2026-12-04.json`。

## 维护周期

| 触发条件 | 建议时间 | 必做动作 |
| --- | --- | --- |
| 新版 Fortune Global 500 发布 | 发布后 7 天内 | 同步新榜单，建立新 edition，复核前十和重大名次变化 |
| 常规季度维护 | 每季度一次 | 对未匹配企业每家最多新增 1 次搜索；处理更名、并购、换标和新增需求 |
| 新网站或演示需要 | 需求进入设计前 | 检查目标企业是否已有正确 Logo；没有则单独补查并记录来源 |
| 发现错误 Logo | 当日 | 加入 `rejectedSlugs` 或修正别名，重新生成目录并复核文件 |

“持续维护”不等于每次全量重刷。先使用 `.local/company-logo-search-cache/` 中的搜索缓存，再限制每家公司新增请求数。

## 标准维护流程

1. 确认维护范围。新榜单进入新 edition；日常维护只处理缺失、错误、更名和新增企业。
2. 在当前受控运行进程中设置 `WORLDVECTORLOGO_API_KEY`。不要把 Key 写入 `.env.example`、脚本、命令记录、缓存或文档。
3. 同步官方企业清单：

```bash
npm run logos:sync-universe
```

4. 检查 `sources/fortune-global-500-2026.json` 的公司数必须为 500，排名连续，首尾公司和内容哈希发生变化时说明官方页面已更新。
5. 维护国内企业清单，只增删有明确公司主体和品牌关系的条目。搜索词优先使用公司英文名、批准缩写和中文公司名。
6. 先跑小范围联调：

```bash
npm run logos:download -- --limit 8 --output-dir /tmp/company-logo-smoke --cache-dir /tmp/company-logo-smoke/cache
```

7. 执行增量补查：

```bash
npm run logos:download -- --concurrency 3 --interval-ms 300 --max-queries-per-company 10 --new-searches-per-company 1
```

国内互联网清单单独补查时增加 `--collection domestic-internet`，避免对其他榜单消耗额度。检索词优先使用英文名、拼音、曾用名或集团名，再使用中文名。

8. 审核 `selection-report.md`。无匹配项保持 `no_match`，不得选一个相似产品、同名组织或前身公司补数。
9. 审核候选冲突和人工发现的新错配。确认错误时把精确 slug 写入 `rules.json.rejectedSlugs`；只有获得充分实体证据后才使用 `forcedSelections`。
10. 重新生成目录并运行完整校验：

```bash
npm run logos:download -- --max-queries-per-company 10 --new-searches-per-company 0
npm run check
```

11. 更新本 README 的“当前快照”，提交源码、规则、目录、SVG 和报告，再 push 到主项目 `main`。

## API 与用量

依据 [Worldvectorlogo API 文档](https://worldvectorlogo.com/api/docs)，截至 2026-11-24：

1. 搜索接口为 `GET /api/v1/logos/search?q=...&per_page=50`，使用 `Authorization: Bearer <key>`。
2. 免费账户每月 1,000 credits，每次 API 调用消耗 1 credit；突发上限为每分钟 300 次。
3. 搜索结果直接提供 `svg_url`，SVG 从 `cdn.worldvectorlogo.com` 下载；CDN 请求不携带 API Key。
4. 搜索按下载量排序，产品 Logo 往往排在公司 Logo 前面，不能直接取第一条。
5. 查询余额使用免费的 `GET /api/v1/account/usage`。脚本会自动限制新增搜索次数，保留少量余额。

## 选择规则

1. 只接受公司名或人工批准别名的精确归一化匹配。
2. `Logo`、`SVG`、`Simple`、`Dark`、`Inc.`、`Group`、`Holdings` 等装饰或法律后缀不改变公司实体判断。
3. 中文公司名加英文公司名可视为双语公司 Logo；出现明确产品词时仍拒绝。
4. 公司名后额外出现 `AWS`、`Azure`、`Pay`、`Play`、`Teams`、`365`、`Watch`、`Netdisk` 等产品词时拒绝。
5. 候选名包含 `+` 等产品符号且公司名或别名不包含该符号时拒绝，例如 `Disney+`。
6. 没有精确公司实体、不同实体分数相同、SVG 校验失败或下载失败时不写入猜测结果。
7. 不通过降低阈值、模糊匹配或人工改状态来增加下载数量。

`rules.json` 中的配置含义：

| 字段 | 用途 |
| --- | --- |
| `decorativeTokens` | 可从公司名中忽略的 Logo 描述词 |
| `legalSuffixTokens` | `Inc.`、`Group`、`Holdings` 等公司法律后缀 |
| `productMarkerTokens` | 出现即拒绝的产品或服务词 |
| `rejectedSlugs` | 已通过人工视觉或实体证据确认错误的精确 slug |
| `fortuneOverrides` | Fortune slug 对应的搜索词和批准别名 |
| `forcedSelections` | 已确认正确、需要绕过自动打分时使用的精确 slug |

## 年度榜单升级

1. 新增 `sources/fortune-global-500-YYYY.json` 和独立的 `fortune-global-500-YYYY/` 目录，不覆盖上一年的资产。
2. 同步修改下载脚本的默认 source、Fortune collection ID 和输出目录。
3. 新 edition 完成同步、抽查和目录一致性校验前，不能替换当前产物。
4. 旧 edition 是否继续保留由实际网站引用决定；删除前先检查引用。

## 结果与验收

1. `catalog.json`、`catalog.csv`、`selection-report.md` 与实际 SVG 文件必须一致。
2. 每个已下载文件必须存在、非空、包含 SVG 根节点，并记录 SHA256 和来源页面。
3. 不允许存在目录中的孤立 SVG，也不允许目录引用缺失文件。
4. `npm run check` 必须通过类型检查、测试、构建和 JSON 校验。
5. 对高风险或语义接近的命中至少做一次视觉抽查，不能只根据文件名判定。
6. 未匹配表示当前 API 没有通过实体校验的候选，不代表公司或 Logo 不存在。

## 凭据与版权

1. API Key 只放在运行进程的环境变量中；发现泄漏立即轮换。
2. 搜索结果缓存只保存公开候选元数据，不保存 Authorization 头或 API Key。
3. 工作区、缓存目录和报告不得出现真实账号、Cookie、Token 或临时签名 URL。
4. 商标使用需遵守各公司的品牌规范。对外发布、商业宣传或批量展示前应单独完成授权或合规判断。
