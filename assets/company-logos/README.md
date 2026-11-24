# Company Logo Catalog

该目录收录公司级 SVG Logo，来源为 Worldvectorlogo，企业范围由 2026 Fortune Global 500 官方榜单和国内互联网企业补充清单组成。脚本不使用浏览器自动化，不读取浏览器登录态。

## 生成

```bash
export WORLDVECTORLOGO_API_KEY="..."
npm run logos:sync-universe
npm run logos:download -- --concurrency 3 --interval-ms 300
```

凭据只从当前进程环境读取，不写入仓库、缓存或日志。搜索结果缓存位于 `.local/company-logo-search-cache/`，不在 Git 中。

增量补查可限制每家公司新增请求数：

```bash
npm run logos:download -- --new-searches-per-company 1 --max-queries-per-company 10
```

`--limit 8` 只处理前 8 家，适合联调；`--refresh-search` 忽略搜索缓存并重新消耗 credits。

## API 口径

依据 [Worldvectorlogo API 文档](https://worldvectorlogo.com/api/docs)，截至 2026-11-24：

1. 搜索接口为 `GET /api/v1/logos/search?q=...&per_page=50`，使用 `Authorization: Bearer <key>`。
2. 免费账户每月 1,000 credits，每次 API 调用消耗 1 credit；突发上限为每分钟 300 次。
3. 搜索结果直接提供 `svg_url`，SVG 文件从 `cdn.worldvectorlogo.com` 下载，不向 CDN 发送 API Key。
4. 搜索按下载量排序，产品 Logo 往往排在公司的公司 Logo 前面，因此不能直接取第一条。

## 选择规则

1. 只接受公司名或人工批准别名的大小写、标点和法律后缀归一化精确匹配。
2. `Logo`、`SVG`、`Simple`、`Dark`、`Inc.`、`Holdings` 等装饰或法律后缀不改变实体判断。
3. 公司名后额外出现 `AWS`、`Azure`、`Pay`、`Play`、`Teams`、`365`、`Watch` 等产品词时拒绝该候选。
4. 没有精确公司实体、多个不同实体分数接近、SVG 校验失败或下载失败时不写入猜测结果。
5. `rules.json` 只用于搜索别名、实体别名和人工复核后的精确 slug 选择，不用于放宽模糊匹配。

## 结果

1. `catalog.json`：完整来源、命中、候选、文件路径、SHA256 和请求统计。
2. `catalog.csv`：便于筛选和复核的表格。
3. `index.html`：可本地浏览的 Logo 墙。
4. `selection-report.md`：无匹配、待复核和失败企业列表。
5. `svg/`：按 Fortune 排名和国内补充清单保存的 SVG 文件。

当前执行结果以 `selection-report.md` 为准。未匹配表示该 API 的搜索结果中没有通过公司实体校验的候选，不代表公司或 Logo 不存在，也不能用相近产品 Logo 代替。

## 使用边界

Logo 及相关商标归各公司所有。这里的文件只用于识别公司身份，不表示合作、赞助、背书或授权。公开发布、商业宣传或批量展示前，应核对目标公司的品牌规范和商标使用要求；榜单中的公司 Logo 与某个产品、子品牌 Logo 不是同一概念。
