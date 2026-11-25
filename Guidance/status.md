# 项目状态 — Recruitment Agent（简历小填填）

## 1. 当前阶段
Hotjob v0.1.31 修复 Moka 空白门控记录计数回归 / 页面运行时握手已修复 / 奖励级别与日期修复待真实页面复验
## 2. 进行中
- 用 v0.1.30 复验“学历类型”应填“全日制统招”，并复验奖励荣誉 4 条全部新增
- 在 Web 补齐教育、实习和项目的具体日期后，复验 Hotjob 起始时间
- 处理 Hotjob 剩余失败字段：毕业学校、学位、专业、一级学科、语言等级、奖励级别
- 按真实 Session 与 OuterHTML 补字段映射、选项文案和控件候选
- Feishu 等待失败字段脱敏 OuterHTML；Logo 国内清单 19/24，岗位采集暂停

## 3. 待解决
- [P0] Hotjob 经历日期只有年月，页面固定 `YYYY-MM-DD`：需用户在 Web 补日后复验，不得补造
- [P0] Hotjob 学历类型模糊匹配和奖励级别双选项映射待真实页面复验；剩余失败字段按字段级 reason 收敛，不放宽匹配
- [P1] Hotjob 54 个 manual 字段按缺事实、未知字段、招聘方选择和日期精度不足分类处理
- [P1] Feishu 失败字段：等待用户提供脱敏 OuterHTML
- [P1] 自研招聘站点：大厂、央国企和银行表单取证与适配
- [P1] Web 新字段在真实 ATS 上验证婚姻、身高体重、专利、证书和奖项映射
- [P1] 北森、Feishu、Dayee 的专用运行时循环收口到共享编排器；Moka 已完成平级迁移

## 4. 当前约束
- Web 已确认简历是唯一事实来源；不得补造事实
- 成功必须重新解析当前 DOM 回读；点击和即时 value 不是证据
- 侧栏版本、页面 runtime 版本和 Session 版本必须一致才可验收
- Dayee 本地计划登记只传 actionId、fieldId、type 和 manualFieldIds，不传答案值
- Dayee 日期弹层关闭必须等待异步状态；已写入且随后关闭的日期不得误判为 blocked
- Hotjob 日期固定 `YYYY-MM-DD`；年月资料保持人工并提示补日期，不写月初或月末
- Dayee TreeSelect 缺少 `[role="combobox"]` 时回退 `.ant-select-selection` 触发
- Hotjob 奖励级别只有“国家级及以上/其他”；非国家级及以上映射“其他”，空级别保持人工
- Hotjob“学历类型”等同 Web“学习形式”；按页面“全日制统招/自考/成教/其他”模糊匹配，空值保持人工
- Dayee 普通字段选择后必须重新采集条件字段；籍贯等 TreeSelect 只写城市值
- Dayee 标签归一化必须清理英文句点；学历等选项按页面文案映射；学校搜索先输入再等候选
- Hotjob 每 60 秒自动保存；取消确认时不得修改页面
- 自动填写不包含登录、验证码、上传、条款同意、保存或提交
- 日志不记录答案值、凭证或带 query/hash 的 URL
- ATS 代码按适配器隔离；Moka、北森、Feishu、Dayee 不互相 import
- Moka 采集和 Sugar Design 控件只存在于 `platforms/moka/`；通用 `capture.ts` / `executor.ts` 不得重新吸收

## 5. 最近完成
- 2026-11-25: Moka 迁入 `platforms/moka/`，移除通用 `capture.ts` / `executor.ts` 的 Moka 分支，`npm run check` 193/193
- 2026-11-25: v0.1.30 修复旧 content runtime 占用消息监听导致的 `page_runtime_outdated`，激活等待放宽到 5 秒
- 2026-11-25: v0.1.31 修复 Moka 空白门控记录被过滤，恢复实习、项目和获奖记录的增栏计数
- 2026-11-25: v0.1.28 奖励级别映射解除增栏阻断；全量 `npm run check` 191/191、Dayee 单测 13/13
- 2026-11-24: v0.1.27 修复日期精度、经历可选日、籍贯 TreeSelect 触发器回退和年月无损降精度

## 6. 本次重要记录
- 无

## 7. 下次建议调用的 Skill
- `ego-browser`：处理剩余失败字段后，在用户授权页面做字段级复验
