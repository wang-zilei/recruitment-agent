# 使用北森、Moka、飞书 ATSX、大易的公司目录

更新时间：2026-12-15

## 结论

这是一份“哪些公司出现了这些 ATS 招聘入口”的完整候选目录，共 4315 个公司—平台组合，涉及 4249 个去重公司名。其中 4305 条来自历史招聘记录，10 条来自 2026-12-15 的公开搜索补充。

它不是北森、Moka、飞书或大易官方给出的全量客户名单；公开渠道没有这样的完整名录。这里的“全部”指现有两份历史招聘快照加上本轮公开搜索能识别到的全部候选。

如果要随机挑公司验证插件，请用 [抽样验证清单](company-ats-inventory.md)，不要直接把本目录里的公司当成已支持填写。

## 平台分布

| 平台 | 历史记录 | 公开搜索补充 | 合计 |
| --- | ---: | ---: | ---: |
| 北森 | 2191 | 5 | 2196 |
| Moka | 1145 | 0 | 1145 |
| 飞书 ATSX | 326 | 0 | 326 |
| 大易 Hotjob | 643 | 5 | 648 |
| **合计** | **4305** | **10** | **4315** |

同一家公司可能在不同批次或不同子公司使用多个平台。当前有 66 家公司同时出现在两个平台；抽样清单中有 77 家标准 ATS 公司已在完整目录里标记为“抽样清单=是”。

## 公开搜索补充

本轮公开搜索补录 10 条，其中 9 条在 2026-12-15 返回可访问页面，其余为待复核线索。石药集团曾检索到北森地址，但 2026-12-15 访问返回 404，未计入目录。

| 公司 | 平台 | 入口 | 复核 |
| --- | --- | --- | --- |
| 国新证券 | 北森 | [打开入口](https://crsec.zhiye.com/social) | HTTP 200；标题为“国新证券股份有限公司招聘系统--社会招聘”（2026-12-15） |
| 康希诺生物 | 北森 | [打开入口](https://cansinotech.zhiye.com/) | HTTP 200；标题为“康希诺生物招聘系统”（2026-12-15） |
| 申港证券 | 北森 | [打开入口](https://shgsec.zhiye.com/social) | HTTP 200；标题为“申港证劵股份有限公司招聘系统--社会招聘”（2026-12-15） |
| 时时同云 | 北森 | [打开入口](https://keruyun.zhiye.com/) | HTTP 200；标题为“时时同云招聘系统”（2026-12-15） |
| 兆芯 | 北森 | [打开入口](https://zhaoxin.zhiye.com/) | HTTP 200；标题为“兆芯招聘系统”（2026-12-15） |
| 鸿坤地产 | 大易 Hotjob | [打开入口](https://www.hotjob.cn/wt/HK/web/index/campus) | HTTP 200；页面可访问（2026-12-15） |
| 联合汽车电子 | 大易 Hotjob | [打开入口](https://www.hotjob.cn/wt/UAES/web/index/campus) | HTTP 200；校园招聘职位列表可访问（2026-12-15） |
| 罗思 | 大易 Hotjob | [打开入口](https://www.hotjob.cn/wt/Rouse/web/index/campus) | HTTP 200；标题为“罗思招聘”（2026-12-15） |
| 南天信息 | 大易 Hotjob | [打开入口](https://www.hotjob.cn/wt/Nantian/web/index/campus) | HTTP 200；校园招聘职位列表可访问（2026-12-15） |
| 远东股份 | 大易 Hotjob | [打开入口](https://wecruit.hotjob.cn/SU63fda86c2f9d240675de36ef/mc/position/campus) | 搜索线索；公开岗位接口返回 HTTP 405（2026-12-15） |

## 数据口径

1. 历史记录来自 `job-search-engine/.local/m1/source-clusters.csv` 的 41,749 条公司/URL 聚类记录，合并了 2026-12-04 Gank Interview 与 2026-12-05 求职方舟两份校园招聘快照。
2. 只统计四个平台：`*.zhiye.com` 记为北森，`*.mokahr.com` / `*.mokahr.vip` 记为 Moka，`*.jobs.feishu.cn` 记为飞书 ATSX，`*.hotjob.cn` 记为大易 Hotjob。
3. 飞书只算 `*.jobs.feishu.cn` 的 ATSX 租户；`feishu.cn/share/base` 等飞书表单、文档和短链不计入 ATSX。
4. 同一公司在同一平台只保留一行，优先选择岗位列表页；备选入口保留最多 3 条。链接中的登录态、分享码和跟踪参数已清理。
5. 历史记录里的公司名可能包含简称、集团、子公司或项目名，目前保留原始名称簇，没有合并所有关联实体。
6. 公开搜索补充的 10 条记录放在 `docs/company-ats-web-supplements.csv`，其中远东股份的公开岗位接口返回 HTTP 405，仅作待复核线索。

## 怎么使用

1. 在 `company-ats-directory.csv` 里按“平台”和“入口复核”筛选。
2. 需要看插件验证状态时，优先筛“抽样清单=是”，再跳到 `company-ats-inventory.csv` 查看支持状态、证据等级和复核结果。
3. “入口链接”是公司招聘门户，不等于简历填写页；验证插件仍需从岗位详情进入投递/申请页，并手动登录。
4. 入口复核为“历史记录，未逐家复核”的公司只是候选线索，不能当作当前仍在招聘，也不能当作公司官网已确认归属。

## 维护方式

1. 新增公开搜索发现时，只改 `docs/company-ats-web-supplements.csv`，不要手改 4,000 多行目录。
2. 运行 `node scripts/build-company-ats-directory.mjs --write` 重建 `company-ats-directory.csv` 和本文件。
3. 运行 `node scripts/build-company-ats-directory.mjs --check` 检查目录、抽样标记和 Markdown 是否一致。
4. 修改抽样公司状态时，改 `docs/company-ats-inventory.csv` 后重新运行两个构建脚本。

## 限制

1. 平台没有公开的全量客户名录，无法证明市场份额式的“全量”。
2. 历史快照存在重复名称、子公司、项目名、失效入口和跨平台复用。
3. 当前目录只做了入口与平台归属汇总，没有对 4,315 条逐家核验官网反链或当前岗位有效性。
