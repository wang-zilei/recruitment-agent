# 已知招聘 URL 的 ATS 家族识别

日期：2026-12-08（Asia/Shanghai）

> 2026-12-17 更新：Moka 已补通匿名公开列表与详情契约，见 [Moka 公开岗位接口](moka-public-job-api-2026-12-17.md)；以下内容保留为 2026-12-08 当时的探测记录。

## 结论

从已知 10,425 条招聘 URL 中可识别出多个可复用的 ATS 家族。Feishu、Hotjob/大易、北森和 Tupu360 已达到实际抓取岗位的状态；Moka 已识别但未取得可用列表契约；Ajinga、Duomian、Workday、Xinrenxinshi、Hire66、iCIMS、BambooHR 作为下一批候选。

## 已识别家族

| 家族 | 已知入口数 | 识别依据 | 当前状态 |
| --- | ---: | --- | --- |
| 北森/zhiye | 842 | `*.zhiye.com`、`BSGlobal` 公开壳页 | 已接入，4 个租户完成两次刷新并启用 |
| Moka | 346 | `app.mokahr.com` 租户路径 | 匿名入口 302，未到终态 |
| Hotjob/大易 | 257 | `*.hotjob.cn`、`SU...` suite key | 已接入并抓取 |
| Feishu | 135 | `*.jobs.feishu.cn` 和 Feishu 表单 | 已接入并抓取 |
| Tupu360 | 22 | `*.tupu360.com`、`careersite.tupu360.com` | 已接入，3 个租户完成两次刷新，归属待核验 |
| Ajinga | 8 | `www.ajinga.com` 招聘路径 | 壳页可访问，列表 API 未定位 |
| Workday | 7 | `*.myworkdayjobs.com`、`*.myworkdaysite.com` | 公共 API 本次返回 429 |
| Duomian | 7 | `www.duomian.com/project/...` | 页面有岗位信号，未验证接口 |
| Xinrenxinshi | 3 | `*.xinrenxinshi.com/recruitGate...` | 壳页可访问，未验证接口 |
| Hire66 | 3 | `mh.hire66.com/position` | 识别到共享岗位入口，未做采集 |
| iCIMS | 1 | `*.icims.com/jobs/...` | 详情页返回 200，未验证列表 |
| BambooHR | 1 | `*.bamboohr.com/careers/...` | 当前入口 302 |

## 代表性探测

| 平台 | HTTP | 响应判断 | 下一步 |
| --- | ---: | --- | --- |
| Tupu360 | 200 | PC 入口 HTML 含 `positionCount`；公开 `nextPageList` 返回 HTML | 扩租户并核验详情标题差异 |
| Ajinga | 200 | 约 3.5KB 壳页 | 找公开列表接口 |
| Duomian | 200 | 约 7KB，含岗位相关标记 | 检查页面结构与接口 |
| Xinrenxinshi | 200 | 约 3.5KB 壳页 | 找公开列表接口 |
| iCIMS | 200 | 约 127KB 详情页，含岗位标记 | 先验证单岗详情，再找列表 |
| Workday | 429 | 公共列表 API 被限制 | 不绕过，换来源或等冷却 |
| BambooHR | 302 | 需要确认跳转是否稳定 | 不跟随登录或会话 |

## 域名式识别规则

1. 同一 ATS 可由多个租户 Host 或子域承载，不能只按公司域名判断。
2. 平台识别必须同时观察 Host、路径、页面脚本和公开响应结构。
3. 同一 Host 下不同租户仍需分别验证列表入口、稳定岗位 ID、分页和详情关联。
4. 只有 Feishu 和 Hotjob/大易已经通过匿名 HTTP 的列表与详情验证；其他家族不能宣称已支持。

## 推荐顺序

1. **Tupu360**：优先补 3 个样本的官网归属，再继续扩租户。
2. **北森**：继续扩官网可追溯租户，保持启用前先验证归属。
3. **Ajinga**：多个公司共用清晰的 `/recruiting/company/{id}/job-list` 路径。
4. **Duomian**：路径简单，适合先验证项目和岗位详情关联。
5. **Workday**：请求受限保持观察，不绕过 429。
6. **Xinrenxinshi、iCIMS、BambooHR**：作为后续补充。

## 边界

竞品快照里的 URL 只是候选线索。北森、Tupu360 等入口的存在不代表公司归属已核验，也不代表岗位接口可匿名采集。
