# 公司级 Logo 主目录交付记录

已将现有公司 Logo 与中国区历史存档合并到 `assets/company-logos/by-company/`，统一使用 `{company-name-slug}.svg` 命名。现有来源目录保留，作为原始采集证据。

## 当前结果

| 指标 | 数量 |
| --- | ---: |
| 公司级 SVG | 435 |
| 来自现有 Catalog | 369 |
| 来自 Logotyp.us 存档 | 66 |
| 中国校招快照匹配企业 | 85 |
| 有可用 Logo 的招聘信号企业 | 45 |
| 暂无 Logotyp.us 公司 Logo 的招聘信号企业 | 40 |
| 排除的中国分类条目 | 27 |

中国招聘信号来自 `job-discovery/data/gank-campus-latest-2026-12-04.json` 的 23,016 条第三方校招记录。它只用于发现“在中国市场有招聘需求”的公司，不代表官网当前仍在招聘，也不替代公司官网或 ATS 事实核验。

## 命名与匹配

1. 主文件为 `by-company/{company-name-slug}.svg`，例如 `apple.svg`、`alibaba-group.svg`、`industrial-commercial-bank-of-china.svg`。
2. 中文公司名优先使用清单内的英文名或批准别名生成 ASCII 文件名，例如 `希音 -> shein.svg`。
3. `company-name-index.json` 保存归一化公司名和别名到文件的映射。
4. `by-company/company-index.csv` 供表格筛选和后续业务配置使用。
5. 不按相似字符串自动选择 Logo；一实体多候选、产品 Logo 和未核实别名不会覆盖主文件。

## 新增覆盖

本轮通过 Logotyp.us 索引和招聘证据新增的有实体级 Logo 的公司包括 IQVIA、KLA、AppLovin、FormLabs、3M、MODEC、Sea，以及中国分类中可确认的公司 Logo。国家电网、宁德时代、中国中车、Apple、NVIDIA、SAP、Visa、百度、美团、小米、字节跳动等已有 Logo 复用 Catalog 文件。`Keep` 的 Logotyp.us 条目实际为 Google Keep，已排除。

40 家中国招聘企业仍无 Logotyp.us 命中的公司级 Logo，主要是中国央国企、银行和互联网平台。清单见 `assets/company-logos/company-library-report.md`，不使用缩写猜测、产品图标或近似品牌补数。

## 验收

1. `by-company/manifest.json` 中的 435 个条目与目录内 435 个 SVG 一一对应。
2. 每个文件通过 SVG 根节点、非联网 XML 解析和 SHA256 一致性检查。
3. 主目录不存在零字节文件、孤立文件和重复哈希。
4. `company-name-index.json` 无别名映射到不同文件。
5. 6 项离线测试通过；全量 `npm test` 235/235 和 `npm run typecheck` 通过。
6. 未执行浏览器自动化，未解决 Logotyp.us 当前 Cloudflare 挑战。
7. 公开或商业使用前仍需逐公司核对品牌规范、商标授权和 Logo 版本。
