# 项目状态 — Recruitment Agent（简历小填填）

## 1. 当前阶段
Hotjob v0.1.23 日期关闭误判已修复 / 真实字段 Session 待用户确认 / 三个通用 ATS 基础链路已验证

## 2. 进行中
- 重载插件后跑 Hotjob v0.1.23 真实 Session，记录字段结果与未匹配标签
- 按真实 OuterHTML 和 Session 补 Hotjob 字段映射
- Feishu 等待失败字段脱敏 OuterHTML
- Logo 按季度维护，岗位采集暂停

## 3. 待解决
- [P0] Hotjob v0.1.23 真实 Session：核对扩展、运行时和 Session 均为 0.1.23，parser 为 `dayee-antd-v1`
- [P1] 根据 `.local/dayee-live-evidence/2026-11-24/user-outerhtml.html` 和真实 Session 补映射
- [P1] Feishu 失败字段：等待用户提供脱敏 OuterHTML
- [P1] 自研招聘站点：大厂、央国企和银行表单取证与适配
- [P1] Web 新字段在真实 ATS 上验证专利、证书和结构化奖项映射
- [P2] Moka、Feishu、北森只处理明确长尾租户或控件

## 4. 当前约束
- Web 已确认简历是唯一事实来源；不得补造事实
- 成功必须重新解析当前 DOM 回读；点击和即时 value 不是证据
- 侧栏版本、页面 runtime 版本和 Session 版本必须一致才可验收
- Dayee 本地计划登记只传 actionId、fieldId、type 和 manualFieldIds，不传答案值
- Dayee 日期弹层关闭必须等待异步状态；已写入且随后关闭的日期不得误判为 blocked
- Hotjob 每 60 秒自动保存；取消确认时不得修改页面
- 自动填写不包含登录、验证码、上传、条款同意、保存或提交
- 日志不记录答案值、凭证或带 query/hash 的 URL
- ATS 代码按适配器隔离；Moka、北森、Feishu、Dayee 不互相 import

## 5. 最近完成
- 2026-11-24: v0.1.23 修复 Hotjob 出生日期弹层关闭误判；外部点击后等待异步关闭，回读一致即继续后续字段
- 2026-11-24: 未执行普通字段补记为 skipped，侧栏“已处理动作”改为“已记录结果”
- 2026-11-24: `npm run check` 185/185、三端构建和 26 份 JSON 校验通过
- 2026-11-24: Dayee 专用路径创建/刷新 Session 并登记本地计划元数据，已发送 `started/filled`
- 2026-11-24: Session 与 RuntimeLog 记录扩展版本、运行时版本、平台和 parser；任务详情与侧栏可核对

## 6. 本次重要记录
- 无

## 7. 下次建议调用的 Skill
- `ego-browser`：用户明确授权并确认自动保存后，跑 Hotjob v0.1.23 真实字段级 Session
