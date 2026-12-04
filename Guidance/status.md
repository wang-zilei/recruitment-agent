# 项目状态 — Recruitment Agent（简历小填填）

更新时间：2026-12-04

## 1. 当前阶段
正式插件保持 v0.1.33；Web 全字段 Mock 已扩为 11 个重复分组各 3 条；独立通用填写实验版已提交。Logo 中国区已完成本地存档快照，正式资产库未改动。当前工作树正在迁移大厂站点证据契约，`typecheck` 尚未通过。

## 2. 进行中
- 收敛未提交的 `FieldEvidence`、`PageModel` 映射层级和 `SiteAdapter` 契约，并修复三端类型检查
- 用户手动导入全字段 Mock，核对 33 条多记录、论文月份和保存回读
- 通用填写实验版按 `docs/generic-fill-lab.md` 安装到 Chrome 并手测
- 复核 `.local/logotypus/china/` 的 118 个历史存档 Logo，确认哪些可进入正式公司级目录

## 3. 待解决
- [P0] 当前 `npm run typecheck` 有 3 处错误：`extension/src/planner.ts`、`server/src/planner.ts`、`tests/mv3.test.ts` 未补 `mappingTier` / `mappingEvidence`
- [P0] 真实 Moka v0.1.33 Session：获奖增栏仍可能出现 `record_count_unchanged`，Fixture 未覆盖该区块
- [P0] 当前确认简历的学习形式仍是“全日制”；需用户明确改为统招/非统招后再复验
- [P1] GPA 数值无法无损映射页面的百分比分段，保持人工
- [P1] Hotjob、Feishu、北森长尾字段与自研招聘站点仍需真实页面证据
- [P1] 通用填写只有本机合成页实验版，尚未接正式入口；复杂控件、条件字段和重复经历未覆盖
- [P1] Logotyp.us 中国页当前声明 120 个，但命令行被 Cloudflare 拦截；历史存档并集为 118 个，当前完整性和品牌实体均未核实

## 4. 当前约束
- Web 已确认简历是唯一事实来源；空记录不等于没有经历，不得补造事实
- `confirmedAbsences` 仅兼容已有数据；Web 不提供新的声明编辑入口
- 通用填写实验版只访问本机合成表单，不读取 Web 工作区、不调用服务端
- 当前未提交的 contracts、`dom.ts` 和 `sites/` 变更尚非稳定基线，后续工作必须保留
- 真实页面问题先取得用户授权的源码或运行时 DOM，再修改适配器
- 执行成功必须有逐字段回读；失败字段保持原状
- 自动填写不包含登录、验证码、上传、条款同意、保存或提交
- 不启动浏览器自动化，除非用户明确授权
- Logo 快照只放 `.local/`；不得把第三方 Logo 或商标当成已获授权的正式资产

## 5. 最近完成
- 2026-12-04: 通用填写实验版提交 `eaa1c15`；10 项实验回归通过，Chromium 手测未执行
- 2026-12-04: Logotyp.us 中国区历史快照下载 118 个 SVG；逐文件 XML/SVG 校验、SHA256 和 4 项离线测试通过，结果见 `docs/logotypus-china-snapshot-2026-12-04.md`
- 2026-12-04: 全字段 Mock 扩为 11 个重复分组各 3 条，共 33 条；干净提交基线 208/208
- 2026-12-03: Web 增加“载入全字段 Mock”，覆盖全部字段目录
- 2026-12-03: 修复论文单位数月、中文年月无法正常编辑的问题
- 2026-12-03: 移除 Web 独立“经历声明”入口，并完成用户手动浏览器验收

## 6. 本次重要记录
- 无

## 7. 下次建议调用的 Skill
- `project-context-guidance`：契约迁移完成后盘点一次；Chrome 手测须先获得用户明确授权
