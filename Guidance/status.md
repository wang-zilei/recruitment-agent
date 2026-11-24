# 项目状态 — Recruitment Agent（简历小填填）

## 1. 当前阶段
Hotjob v0.1.28 修复奖励级别映射与奖励增栏阻断 / 等待真实页面复验 / v0.1.27 真实 Session 44 filled、7 failed、39 manual、7 skipped

## 2. 进行中
- 用 v0.1.28 复验奖励荣誉：4 条奖励应全部新增，第一条级别为“其他”
- 在 Web 补齐教育、实习和项目的具体日期后，复验 Hotjob 起始时间
- 处理 Hotjob 剩余失败字段：毕业学校、学位、专业、一级学科、语言等级、奖励级别
- 按真实 Session 与 OuterHTML 补字段映射、选项文案和控件候选
- Feishu 等待失败字段脱敏 OuterHTML
- Logo 按季度维护，岗位采集暂停

## 3. 待解决
- [P0] Hotjob 经历日期只有年月，页面固定 `YYYY-MM-DD`：需用户在 Web 补日后复验，不得补造
- [P0] Hotjob 奖励级别双选项映射待真实页面复验；剩余失败字段按字段级 reason 收敛，不放宽匹配
- [P1] Hotjob 54 个 manual 字段按缺事实、未知字段、招聘方选择和日期精度不足分类处理
- [P1] Feishu 失败字段：等待用户提供脱敏 OuterHTML
- [P1] 自研招聘站点：大厂、央国企和银行表单取证与适配
- [P1] Web 新字段在真实 ATS 上验证婚姻、身高体重、专利、证书和奖项映射
- [P2] Moka、Feishu、北森只处理明确长尾租户或控件

## 4. 当前约束
- Web 已确认简历是唯一事实来源；不得补造事实
- 成功必须重新解析当前 DOM 回读；点击和即时 value 不是证据
- 侧栏版本、页面 runtime 版本和 Session 版本必须一致才可验收
- Dayee 本地计划登记只传 actionId、fieldId、type 和 manualFieldIds，不传答案值
- Dayee 日期弹层关闭必须等待异步状态；已写入且随后关闭的日期不得误判为 blocked
- Hotjob 日期固定 `YYYY-MM-DD`；年月资料保持人工并提示补日期，不写月初或月末
- Dayee TreeSelect 缺少 `[role="combobox"]` 时回退 `.ant-select-selection` 触发
- Hotjob 奖励级别只有“国家级及以上/其他”；非国家级及以上映射“其他”，空级别保持人工
- Dayee 普通字段选择后必须重新采集条件字段；籍贯等 TreeSelect 只写城市值
- Dayee 标签归一化必须清理英文句点；学历等选项按页面文案映射；学校搜索先输入再等候选
- Hotjob 每 60 秒自动保存；取消确认时不得修改页面
- 自动填写不包含登录、验证码、上传、条款同意、保存或提交
- 日志不记录答案值、凭证或带 query/hash 的 URL
- ATS 代码按适配器隔离；Moka、北森、Feishu、Dayee 不互相 import
- Hotjob 41 filled 只代表主体字段已跑通，不代表 7 个失败字段和全部 manual 字段已支持

## 5. 最近完成
- 2026-11-25: v0.1.28 奖励级别映射“国家级及以上/其他”，解除级别失败对奖励增栏的阻断
- 2026-11-25: 全量 `npm run check` 190/190、Dayee 单测 12/12
- 2026-11-24: v0.1.27 修复日期精度、经历可选日、籍贯 TreeSelect 触发器回退和年月无损降精度
- 2026-11-24: Hotjob v0.1.26 真实 Session：41 filled / 7 failed / 54 manual / 5 skipped；扩展、runtime、Session 均为 0.1.26，parser 为 `dayee-antd-v1`

## 6. 本次重要记录
- 无

## 7. 下次建议调用的 Skill
- `ego-browser`：处理剩余失败字段后，在用户授权页面做字段级复验
