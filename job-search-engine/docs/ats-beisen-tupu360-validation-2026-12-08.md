# 北森与 Tupu360 公开岗位契约验证

日期：2026-12-08（Asia/Shanghai）

## 结论

北森和 Tupu360 均已取得匿名 HTTP 列表、分页、稳定岗位 ID 和详情关联证据。本轮把北森扩到 4 个租户、Tupu360 扩到 3 个租户；北森 4 个来源已通过官网反链或官方招聘页核验归属并启用，Tupu360 3 个来源仍缺少合格归属证据，继续保持禁用。

统一 `refresh --all` 已覆盖启用的 5 个来源：极兔速递和 4 个北森租户。首次运行得到 1,062 个唯一岗位，第二次运行 `0` 新增、`0` 变化、`0` 缺失。

## 北森扩租户结果

| 租户 | 源站总数 | 唯一岗位 | JD 完整 | 请求数 | 第二次刷新 | 归属 |
| --- | ---: | ---: | ---: | ---: | --- | --- |
| 三一集团 | 166 | 166 | 166 | 2 | 166 条未变 | 已核验 |
| 蒙牛 | 147 | 147 | 147 | 2 | 147 条未变 | 已核验 |
| 当虹科技 | 47 | 47 | 47 | 1 | 47 条未变 | 已核验 |
| 蜂巢能源 | 278 | 278 | 278 | 3 | 278 条未变 | 已核验 |
| **合计** | **638** | **638** | **638** | **8** | **0 变化** | 4 个启用 |

官网归属证据：

1. 三一集团官网 `https://www.sanygroup.com/join/` 直接链接 `https://sanycampus.zhiye.com/`；该门户与采集入口的 `PortalId` 均为 `b9c08fd9-dae3-49f3-ab87-a6691c2f34fc`。
2. 蒙牛官网 `https://www.mengniu.com.cn/join.html` 直接链接 `https://mengniu.zhiye.com/custom/xiaoyuan`；该门户与采集入口的 `PortalId` 一致。
3. 当虹科技官网 `https://www.arcvideo.cn/` 直接链接 `https://arcvideo.zhiye.com/campus/jobs`。
4. 蜂巢能源官网 `https://www.svolt.cn/` 直接链接 `https://svolt.zhiye.com/`；该门户与采集入口的 `PortalId` 一致。

采集契约：

1. 列表接口为 `POST /api/Jobad/GetJobAdPageList`，使用 `PageIndex`、`PageSize`、`Keywords`、`SpecialType`、`PortalId` 和 `DisplayFields`。
2. `PageSize=100` 在 4 个租户均有效；按 `Count` 对账后全部达到源站总数，跨页 ID 无重复。
3. 稳定岗位 ID 使用列表 `Id` GUID；`JobAdId` 只作门户内数值 ID。
4. 详情接口为 `GET /api/JobAd/GetJobAdInfo`，使用同一 GUID 返回同标题和 JD；用户职位页为 `/campus/detail?jobAdId=<GUID>`。
5. 列表已返回 `Duty` 和 `Require`，因此 638 条不需要逐岗详情请求。

## Tupu360 扩租户结果

| 租户 | 源站总数 | 唯一岗位 | JD 完整 | JD 部分 | 请求数 | 稳定刷新 | 归属 |
| --- | ---: | ---: | ---: | ---: | ---: | --- | --- |
| SK 海力士大连 | 7 | 7 | 7 | 0 | 9 | 0 变化 | 未核验 |
| 舍弗勒 | 10 | 10 | 7 | 3 | 12 | 0 变化 | 未核验 |
| 西门子 | 22 | 22 | 21 | 1 | 26 | 0 变化 | 未核验 |
| **合计** | **39** | **39** | **35** | **4** | **47** | **0 变化** | 3 个禁用 |

采集契约与差异：

1. 列表入口为 `GET /<tenant>/position/index?recruitmentType=CAMPUSRECRUITMENT`，HTML 的 `positionCount` 给出源站总数。
2. 翻页接口为 `POST /<tenant>/position/nextPageList`，表单参数为 `recruitmentType`、`offset`、`max`；三个租户均按源站总数完成翻页和 ID 去重。
3. 稳定岗位 ID 使用列表节点 `pid`；详情 HTML 的 `positionId` 必须与列表 ID 一致，否则该岗位详情记为失败。
4. 详情标题存在明显租户差异：`Your Qualifications`、我如何才能胜任？、What do I need to qualify for this job?、Who are we looking for? 等都必须作为要求分段。
5. 舍弗勒 3 条详情只有任务描述、没有明确要求正文；西门子 1 条未找到可稳定识别的要求段。这 4 条保持 `partial`，不复制或推测要求。
6. Tupu360 会下发会话 Cookie，但采集器不保存、不回传 Cookie；列表和详情均为匿名无状态请求。

## 统一刷新与工程验收

1. `sources.json` 现有 66 条候选来源，其中 5 条启用：极兔速递、三一集团、蒙牛、当虹科技、蜂巢能源。
2. `refresh --all` 首次 5/5 成功：极兔 424 条，北森 638 条，合计 1,062 条；第二次 5/5 成功且全部未变。
3. Tupu360 详情解析已覆盖中英文职责/要求标题，并保留无法拆分时的 `partial` 状态。
4. 脱敏契约测试覆盖列表、分页、429、详情 ID 对齐和多租户 JD 标题差异，当前 `34/34` 通过，类型检查通过。

本地产物：

- `.local/job-index/beisen-expanded-2026-12-08.json`
- `.local/job-index/beisen-expanded-2026-12-08.second-refresh.json`
- `.local/job-index/tupu-expanded-2026-12-08.json`
- `.local/job-index/tupu-expanded-2026-12-08.stability.json`
- `.local/job-index/all-enabled-expanded-2026-12-08.json`
- `.local/job-index/all-enabled-expanded-2026-12-08.second-refresh.json`

## 边界与下一步

1. Tupu360 的 3 个样本尚未取得官网反链或官方公告直链；当前西门子官网主要指向 `jobs.siemens.com`，不能据此把 Tupu360 租户标为官方招募入口。
2. 北森已从 1 个租户扩到 4 个，但仍不能宣称全部北森租户可采；后续继续抽样租户差异。
3. 舍弗勒和西门子的 4 条部分 JD 保持人工待核验，缺要求原文时不得进入高匹推荐。
4. 下一轮优先补 Tupu360 归属证据，并继续扩大北森启用来源；之后再处理百度/拼多多统一入库和查询 API。
