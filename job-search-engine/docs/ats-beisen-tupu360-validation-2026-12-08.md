# 北森与 Tupu360 公开岗位契约验证

日期：2026-12-08（Asia/Shanghai）

## 结论

北森和 Tupu360 均已取得可复核的匿名 HTTP 列表、分页、稳定岗位 ID 与详情关联证据，并接入统一采集器。两个样本来源完成两次真实刷新：第二次均 `0` 新增、`0` 变化，岗位 ID 与内容指纹保持稳定。

本轮仍只证明两个租户的采集契约。三一集团和 SK 海力士大连都来自候选台账，尚未取得公司官网反链或官方公告归属证据，因此继续 `enabled=false`、`auto_refresh_eligible=false`。

| 平台 | 租户 | 源站总数 | 唯一岗位 | JD 完整 | 请求数 | 第二次刷新 |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| 北森 | 三一集团 | 166 | 166 | 166 | 2 | 166 条未变 |
| Tupu360 | SK 海力士大连 | 7 | 7 | 7 | 9 | 7 条未变 |

## 北森

1. 列表接口为 `POST /api/Jobad/GetJobAdPageList`，JSON 请求体使用 `PageIndex`、`PageSize`、`KeyWords`、`SpecialType`、`PortalId` 和 `DisplayFields`。
2. `PageSize=100` 被接受；`PageIndex=0/1` 分别返回 100/66 条，合计 166 个唯一岗位，跨页重叠 0。
3. 稳定岗位 ID 使用列表 `Id` 字段，即门户 GUID；`JobAdId` 是租户内数值 ID，不作为跨系统主键。
4. 详情接口为 `GET /api/JobAd/GetJobAdInfo`，参数 `jobAdId=<GUID>&category=2&portalId=<PortalId>&displayFields=[...]`；样本返回同标题、职责 `684` 字符和要求 `444` 字符。
5. 用户职位页为 `/campus/detail?jobAdId=<GUID>`；内部 API 不写入 `detail_url` 或 `apply_url`。
6. 列表已同时返回 `Duty` 和 `Require`，166 条均达到完整 JD，不需要逐岗详情请求。

## Tupu360

1. 列表入口为 `GET /<tenant>/position/index?recruitmentType=CAMPUSRECRUITMENT`，HTML 的 `positionCount` 给出源站总数。
2. 翻页接口为 `POST /<tenant>/position/nextPageList`，表单参数 `recruitmentType`、`offset`、`max`；`offset=0/3/6&max=3` 分别返回 3/3/1 条，跨页重叠 0。
3. 稳定岗位 ID 使用列表节点 `pid`，样本为 24 位十六进制字符串；详情 HTML 的隐藏字段 `positionId` 与列表一致。
4. 用户职位页为 `/<tenant>/position/detail?positionId=<pid>&recruitmentType=<type>&currentLang=zh_CN`。
5. 详情页公开返回职位名称、发布状态、职责和要求；7 条样本补抓后均为完整 JD。
6. Tupu360 页面会下发会话 Cookie，但采集器不保存也不回传 Cookie；列表和详情均以匿名无状态请求完成。

## 工程结果

新增 `src/collectors/beisen.ts` 和 `src/collectors/tupu360.ts`，并把 `beisen_zhiye`、`tupu360` 接入统一 `refresh` 命令。两来源写入独立候选索引：

- `.local/job-index/platform-validation-2026-12-08.json`
- `.local/job-index/platform-validation-2026-12-08.refresh.json`
- `.local/job-index/platform-validation-2026-12-08.second-refresh.json`

脱敏契约测试覆盖字段规范化、分页对账、429 保留部分结果、详情 ID 对齐和 JD 拆分，当前子项目 `33/33` 测试通过，类型检查通过。

## 边界与下一步

1. 本轮只验证一个北森租户和一个 Tupu360 租户，不能宣称两个平台全部租户可采。
2. 两个来源都缺少公司官网归属证据，不得进入正式自动刷新队列。
3. 下一轮先补官网反链或官方公告归属，再扩 2 至 3 个不同租户验证同一平台契约。
4. Tupu360 详情页的职责/要求标题存在租户差异；无法稳定拆分时只能保存为部分 JD，不推测缺失要求。
