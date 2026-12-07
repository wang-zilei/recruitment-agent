# Feishu 极兔岗位索引刷新验收

日期：2026-12-07（Asia/Shanghai）

## 结论

岗位检索引擎已具备首个可运行的数据链路：`OfficialSource -> JobPosting -> JobVersion -> SourceObservation -> SearchDocument`。Feishu 极兔通过一次匿名列表请求完成 424/424 对账，并连续两次完整刷新验证内容幂等。

该来源当前只覆盖公开社招/全职及少量实习岗位，未验证校招批次；继续 `auto_refresh_eligible=false`，本轮是手工刷新验收，不是定时任务上线。

## 数据模型

1. 来源保存 `source_id`、公司、平台、租户、入口、招聘范围、归因状态和刷新资格。
2. 岗位主键由 `source_id + source_job_id` 哈希生成；业务字段指纹变化才创建新版本。
3. 每次扫描保存列表总数、唯一数、重复数、无效数、页数、请求数、响应哈希和失败原因。
4. 搜索文档从当前版本派生，包含公司、标题、地点、招聘类型、岗位族、JD 完整性、生命周期和检索文本。
5. JSON 岗位索引原子写入，默认位于 Git 忽略的 `.local/job-index/`。

## 真实刷新结果

| 检查项 | 第一次 | 第二次 |
| --- | ---: | ---: |
| 扫描状态 | complete | complete |
| 源站总数 / 唯一岗位 | 424 / 424 | 424 / 424 |
| 请求数 / 页数 | 1 / 1 | 1 / 1 |
| 新增 | 424 | 0 |
| 变化 | 0 | 0 |
| 未变 | 0 | 424 |
| 未出现 | 0 | 0 |
| 版本总数 | 424 | 424 |

当前 424 条岗位均为 `active`。招聘类型为 423 条社招/全职和 1 条实习；JD 为 418 条完整、1 条部分、5 条缺失。缺失正文保持为空，不从标题推断。

## 生命周期规则

1. 只有与源站总数对账成功且无失败、无无效记录的扫描才算 `complete`。
2. `partial` 或 `blocked` 扫描不推进缺失计数，也不触发下架。
3. 完整扫描中首次未出现保持 `active`；连续两次未出现标为 `pending_review`。
4. 有可靠截止时间且已过期时标为 `expired`；仅凭未出现不自动标 `removed`。
5. 未过期岗位重新出现时恢复 `active` 并清零连续缺失计数；已过截止时间仍保持 `expired`。

## 运行方式

```bash
cd job-search-engine
npm test
npm run typecheck
npm run refresh -- --source feishu-jt
```

默认写入 `.local/job-index/job-index.json` 和 `.local/job-index/last-refresh.json`。原始响应、Cookie、Token 和完整岗位 URL 清单不进入 Git。

## 未完成边界

1. 尚未完成连续 7 天定时刷新和真实变化/下架状态验收。
2. 尚未实现查询 API、Web 展示和简历匹配；当前只生成可检索文档。
3. 百度、拼多多、Hotjob 等来源尚未接入统一索引。
4. Feishu 详情补抓、429 退避和按变化项拉详情尚未实现。
