# 项目状态 — Recruitment Agent（简历小填填）

## 1. 当前阶段
Hotjob v0.1.22 专用路径待真实复验 / 用户反馈大量字段仍未匹配 / 三个通用 ATS 基础链路已验证

## 2. 进行中
- 保存真实 OuterHTML，按字段标签和控件类型继续补齐 Hotjob 映射
- 真实复验前必须核对 `extensionVersion=0.1.22` 和 parser `dayee-antd-v1`
- Feishu 等待失败字段脱敏 OuterHTML
- Logo 按季度维护，岗位采集暂停

## 3. 待解决
- [P0] Hotjob v0.1.22 真实 Session：记录 filled/manual、未匹配标签和字段级原因
- [P1] 根据 `.local/dayee-live-evidence/2026-11-24/user-outerhtml.html` 补映射
- [P1] Feishu 失败字段：等待用户提供脱敏 OuterHTML
- [P1] 自研招聘站点：大厂、央国企和银行表单取证与适配
- [P1] Web 新字段在真实 ATS 上验证专利、证书和结构化奖项映射
- [P2] Moka、Feishu、北森只处理明确长尾租户或控件

## 4. 当前约束
- Web 已确认简历是唯一事实来源；不得补造事实
- 成功必须重新解析当前 DOM 回读；点击和即时 value 不是证据
- 0.1.21 的 Hotjob Session 不能作为 v0.1.22 结果
- Hotjob 每 60 秒自动保存；取消确认时不得修改页面
- 自动填写不包含登录、验证码、上传、条款同意、保存或提交
- 日志不记录答案值、凭证或带 query/hash 的 URL
- ATS 代码按适配器隔离；Moka、北森、Feishu、Dayee 不互相 import

## 5. 最近完成
- 2026-11-24: 已保存 Hotjob OuterHTML（84,969 bytes，SHA256 已记录）到 `.local/dayee-live-evidence/2026-11-24/`
- 2026-11-24: 最新两条日志确认仍为 v0.1.21，Dayee 误走通用路径且 0 filled
- 2026-11-24: Dayee v0.1.22 接入专用运行时、自动保存确认和取消不写入
- 2026-11-24: Fixture 13 filled / 0 failed / 6 manual；OuterHTML 回放 46 个有效字段
- 2026-11-24: `npm run check` 181/181、三端构建和 26 份 JSON 校验通过

## 6. 本次重要记录
- 无

## 7. 下次建议调用的 Skill
- `ego-browser`：用户在真实 Chrome 确认 Hotjob 自动保存后跑完整字段级 Session
