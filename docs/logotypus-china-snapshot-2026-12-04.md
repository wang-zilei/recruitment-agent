# 中国区 Logo 存档抓取

本轮从 Logotyp.us 中国分类的公开历史存档中发现 118 个唯一条目，已下载 118 个 SVG。当前站点中国分类是否完整覆盖尚未核实，不能将结果称为当前全量。

## 来源与范围

1. 2026-12-04 通过命令行 HTTP 重试中国区首页、分页和 Sitemap，均返回 `403` 与 `cf-mitigated: challenge`。未使用浏览器、登录凭据或绕过人机验证。
2. 使用 Wayback Machine 已公开的 2022 至 2026 年中国区 HTML 和 RSS 快照。逐条记录分类页、请求存档地址、文件大小和 SHA256。
3. 2026-10-08 的中国区首页声明 120 个条目，但第 5 页没有可用存档。118 是跨年份并集，可能包括更名、移除或分类变化，不能用 `120 - 118` 推导当前缺失数量。
4. 上海航空的 SVG 在 2026-10-13 存档中补齐。其他首次下载未记录重定向的文件只保留请求地址，不伪造真实资产抓取时间。
5. 原始分类包含公司、产品、媒体、体育队伍和活动标识。本轮没有把它们全部认定为公司级 Logo，也没有合并进正式 `assets/company-logos`。

## 本地产物

文件保存在被 Git 忽略的 `.local/logotypus/china/`。素材不随源码提交或 push。

| 文件 | 内容 |
| --- | --- |
| `svgs/` | 118 个 SVG |
| `manifest.json` | 条目、来源、状态、大小、SHA256 与覆盖边界 |
| `catalog.csv` | 可筛选的平面清单 |
| `README.md` | 快照和使用边界 |
| `../china.zip` | 素材与清单压缩包 |

## 重跑与验收

脚本仅访问公开存档，不调用 Logo API。默认每秒启动一次请求、并发为 2；重跑先验证已有文件，网络恢复后复用成功项。

```bash
npm run logos:logotypus:china
node --import tsx --test tests/logotypus-china.test.ts
npx tsc --noEmit --target ES2022 --module ESNext --moduleResolution Bundler --strict --skipLibCheck --esModuleInterop --types node scripts/fetch-logotypus-china.ts tests/logotypus-china.test.ts
```

1. 4 项离线测试覆盖名称清理、合法 XML 前缀、错误 XML、外域/路径/参数拒绝以及 RSS 标题归属。
2. 118 个已下载文件通过 SVG 根节点、非联网 XML 解析和 SHA256 一致性检查。没有零字节、缺失或孤立 SVG。
3. 本脚本和测试的独立类型检查通过。项目全量类型检查曾被并行开发中的映射契约错误阻断，不能据此声称整个项目验收通过。
4. 未执行浏览器自动化，也未做所有标识的人工品牌实体、现行版本和授权审查。SVG 原始内容未作为网页代码执行。
5. 公开或商业使用前仍需核对各品牌规范；可下载不代表获得商标使用或再分发授权。

## 未完成

当前中国区完整名单与 2026-10-08 单一版本的逐条对账仍未完成。需要站点可直接公开读取的完整分类或站方导出，不能以历史并集替代。
