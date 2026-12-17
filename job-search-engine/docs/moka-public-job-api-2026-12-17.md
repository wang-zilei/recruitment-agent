# Moka 公开岗位接口与匿名采集契约

日期：2026-12-17（Asia/Shanghai）

## 结论

Moka 招聘门户提供匿名公开岗位列表和职位详情接口，不需要登录态、用户 Cookie、验证码或动态签名。本轮已把 Moka 接入 `job-search-engine` 的统一采集器和 `refresh` 命令，并在 10 家目标公司完成实际抓取，共取得 7,499 条岗位。

这里的“匿名”只表示不携带账号或个人会话。列表接口会返回加密信封时，采集器按 Moka 公开前端自身的客户端解密规则还原响应，不绕过访问控制。

## 公开接口

### 岗位列表

```text
POST https://app.mokahr.com/api/outer/ats-apply/website/jobs/v2
Content-Type: application/json
```

请求体使用招聘门户公开参数：

```json
{
  "orgId": "<租户 slug>",
  "siteId": 12345,
  "limit": 50,
  "offset": 0,
  "needStat": true,
  "site": "campus",
  "locale": "zh-CN"
}
```

1. `limit` 必须在 1-50 之间；超过 50 时接口返回参数错误。
2. `site` 取 `campus` 或 `social`；部分官网入口指向社招租户，必须以官网实际链接为准，不能把校招清单里的租户直接当作官网入口。
3. 正常响应包含 `data.jobStats.total` 和 `data.jobs[]`；需要按 `offset` 分页并让唯一岗位数与 `total` 对账。
4. 岗位记录提供 `id`、`title`、`jobDescription`、`locations`、`department`、`zhineng`、`commitment`、`hireMode`、`publishedAt`、`openedAt`、`createdAt` 等字段。

### 响应解密

部分租户返回如下信封，而不是明文 JSON：

```json
{
  "data": "<密文>",
  "necromancer": "<16 字节 ASCII 密钥>"
}
```

公开前端使用 AES-128-CBC、PKCS7 填充和固定 16 字节 IV `de7c21ed8d6f50fe`。采集器只对公开响应执行同样的客户端解码；如果密钥长度、密文或填充异常，直接记录 `response_decryption_failed`，不重试绕过。

### 岗位详情

```text
POST https://app.mokahr.com/api/outer/ats-apply/website/job
Content-Type: application/json
```

请求体为 `orgId`、`jobId`、`siteId`、`locale`。列表已经包含完整 `jobDescription` 时不发详情请求；只在 `--details` 开启且列表缺 JD 时逐条补齐。详情接口同样可能返回加密信封。

## 规范化口径

1. 岗位主键使用 Moka 的稳定 `id`，不按标题或公司重复合并。
2. 用户职位详情链接为 `<入口路径>#/job/<id>`，投递链接为 `<入口路径>#/job/<id>/apply`。
3. `locations[].cityName` 作为地点；`department` 和 `zhineng.name` 分别进入部门和岗位族。
4. `jobDescription` 先转成纯文本；存在明确的“岗位职责/任职资格”等标题时才拆成职责和要求，没有明确要求标题时只保留原文，避免凭空补写。
5. 列表缺 JD 但已完成总数对账时，扫描状态仍为 `complete`；岗位的 JD 状态独立标记为 `partial` 或 `missing`，不把列表命中写成 JD 完整。
6. 列表缺 JD 时可用 `npm run refresh -- --all --details` 补抓；详情失败会保留列表事实并把扫描标为 `partial`。

## 本轮实测

| 指标 | 结果 |
| --- | ---: |
| 目标公司 | 10 |
| 官网回链核验并启用 | 6 |
| 唯一岗位 | 7,499 |
| JD 完整 | 4,973 |
| JD 部分 | 849 |
| JD 缺失 | 1,677 |
| 完成来源总数对账 | 10/10 |

部分 Moka 列表不返回 `jobDescription`，主要缺失集中在未开启详情补抓的租户。本轮先确认 50 家整体岗位覆盖和来源对账，不将缺失 JD 当作完整数据。

## 验收与边界

1. `job-search-engine/test/moka.test.ts` 覆盖 JD 拆分、字段规范化、加密响应分页、详情补抓和 429 降级；全部 39 项测试通过。
2. 真实刷新通过 `sources.json` 中 Moka 租户 `舜宇光学科技（集团）有限公司` 验证，4/4 对账成功。
3. Moka 仍需逐租户配置 `orgId`、`siteId`、`siteType`；不能因为平台接口打通就宣称全平台租户已适配。
4. 不自动登录、不处理验证码、不使用浏览器 Cookie 或动态签名；详情请求有单源预算，失败保持原岗位事实并记录原因。
