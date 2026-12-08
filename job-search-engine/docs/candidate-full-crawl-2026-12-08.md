# 59 个候选来源岗位全量抓取

日期：2026-12-08（Asia/Shanghai）

## 结论

59 个 Feishu/Hotjob 候选来源已完成实际岗位抓取，形成独立候选索引。共得到 5,478 个唯一岗位，56 个来源有岗位，3 个来源为零。

该结果是候选来源实验数据，不代表 59 家公司均已通过官网归属核验。当前只有极兔 1 个来源具备官方归属证据；其余 58 个来源继续标记 `unverified`，不得冒充正式官网岗位库。

## 抓取结果

| 指标 | 结果 |
| --- | ---: |
| 候选来源 | 59 |
| 有岗位来源 | 56 |
| 零岗位来源 | 3 |
| 唯一岗位 | 5,478 |
| Feishu 岗位 | 3,154 |
| Hotjob 岗位 | 2,324 |
| JD 完整 | 4,780 |
| JD 部分 | 656 |
| JD 缺失 | 42 |
| 在招状态 | 5,294 |
| 已过期 | 184 |
| 最新一轮请求数 | 2,613 |

零岗位来源为 HelloTalk、北京发那科和西南证券。零岗位是源站公开接口的有效空结果，不是请求失败。

## 招聘类型

| 类型 | 岗位数 |
| --- | ---: |
| 社招 | 4,452 |
| 校招 | 650 |
| 实习 | 59 |
| 未知 | 317 |

Hotjob 同时抓取 `recruitType=1` 校招和 `recruitType=2` 社招，并按 `postId` 去重；列表缺少职责和要求时逐岗位补抓详情。

## 数据口径

1. 岗位主键为 `source_id + source_job_id`，当前 5,478 个岗位 ID 全部唯一。
2. 每次扫描保留页数、请求数、源站总数、唯一数、重复数、响应哈希和部分失败原因。
3. Hotjob 详情阶段遇到 429 会停止当前来源详情抓取并保留列表事实，不伪造 JD。
4. 候选索引与正式索引分开保存；未核验来源不能进入正式自动刷新。
5. 原始响应和完整 URL 清单只保留在 Git 忽略目录。

## 用户职位链接

1. 内部列表/详情 API 只用于采集，不写入 `detail_url` 或 `apply_url`。
2. Hotjob `pb` 入口生成 `/pb/posDetail.html?postId=...&postType=...`。
3. Hotjob `mc` 入口生成 `/mc/detail?postId=...&recruitType=...`。
4. 当前 2,324 条 Hotjob 链接中，内部 API 链接 0 条；PB 详情页 1,977 条，MC 详情页 347 条。
5. PB 校招、PB 社招和 MC 校招各抽 1 条验证，均返回 HTTP 200 职位页面。

## 本地产物

- `.local/job-index/candidate-index.json`
- `.local/job-index/candidate-jobs.csv`
- `.local/job-index/candidate-source-summary.csv`
- `.local/job-index/candidate-hotjob-details.json`

## 仍未完成

1. 58 个候选来源缺少公司官网归属证据。
2. Feishu 仍有 582 条部分 JD、42 条缺失 JD。
3. Hotjob 仍有 74 条部分 JD。
4. 跨来源去重、连续刷新和下架状态尚未验收。
