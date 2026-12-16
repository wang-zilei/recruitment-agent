# ATS 平台路由与适配器边界

本文定义标准 ATS、自研招聘站点和通用表单三层路由，目标是只让一个路由分析并写入当前页面。

## 目标

1. 一次采集只确定一个路由；标准 ATS 冲突时停止，不猜测。
2. 每个 ATS 拥有独立适配器目录，平台之间不互相 import。
3. 通用采集、计划、执行、回读只依赖 `CaptureAdapter` / `ControlAdapter`，不出现 `platform === 'moka'` 这类分支扩散。
4. 服务端只接收标准化 `PageSnapshot`，不接收平台选择器或 DOM。
5. Moka 已迁入独立适配器；四个平台共享编排、结果和诊断，不共享平台 DOM 细节。
6. 自研站点必须先登记精确 URL 和结构探针；URL 命中但结构不符时停止，不落入通用层。
7. 通用层只在前两层均未命中、页面具备招聘语义且至少采集到 3 个可见字段时启用；未知标签由服务端受限模型补充映射。

## 当前边界（2026-12-08）

| 文件 | 当前职责 | 边界 |
| --- | --- | --- |
| `extension/src/platforms.ts` | 平台注册表和 `detectPlatform` | 只做识别，不执行平台 DOM 操作 |
| `extension/src/platforms/moka/` | Moka 识别、采集、Sugar Design 控件 | 与北森、Feishu、Dayee 平级 |
| `extension/src/capture.ts` | 通用结构采集和 `CaptureAdapter` 注入点 | 不包含 Moka 函数或 `platform === 'moka'` |
| `extension/src/executor.ts` | 通用字段事务、弹层和回读 | Sugar Design 事件节点由 `mokaControlAdapter` 提供 |
| `extension/src/form-router.ts` | 三层路由裁决 | ATS 优先，自研站点次之，通用表单最后；京东只走精确 hash 路由 |
| `extension/src/sites/` | 已取证自研站点适配器 | 精确 URL、结构探针、本地计划、执行和回读 |
| `extension/src/form-router.ts` + `capture.ts` | 未知招聘表单发现、PageCapture 采集和通用执行入口 | 通用层只在前两层未命中时启用；不接管 ATS 或已登记站点 |
| `extension/src/runtime.ts` | 共享编排、Session、结果汇总 | 路由只选一次，专用路径失败不得降级 |
| `extension/src/content.ts` | 页面根选择 | Moka 检测来自 `detectMokaPage` |
| `extension/src/popups.ts` | 通用弹层归属和候选消歧 | 默认选择器不含 Sugar Design |
| `packages/profile/src/index.ts` | 字段映射和值投影 | 平台映射按平台维护，不共享站点选择器 |

## 当前目录

```
extension/src/platforms/
├── moka/
│   ├── index.ts
│   ├── capture.ts        # 识别、区块/记录/字段、Sugar 日期组
│   └── controls.ts       # Sugar Design 点击、弹层、关闭
├── beisen/
│   ├── index.ts
│   ├── capture.ts
│   ├── snapshot.ts
│   ├── planner.ts
│   └── controls.ts
├── feishu/
│   ├── index.ts
│   ├── capture.ts
│   ├── snapshot.ts
│   ├── planner.ts
│   └── controls.ts
├── dayee/
│   ├── index.ts
│   ├── capture.ts
│   ├── snapshot.ts
│   ├── planner.ts
│   └── controls.ts
└── ...

extension/src/sites/         # 精确 URL + 结构探针的已取证公司适配器
extension/src/form-router.ts  # 前两层未命中后的通用 AI 路由探测
extension/src/capture.ts      # 通用 PageSnapshot 与自定义控件采集
```

## 适配器契约

```ts
export type PlatformId = 'moka' | 'beisen' | 'feishu' | 'dayee' | 'generic'

export type CaptureAdapter = {
  platform: PlatformId
  controlSelector: string
  sectionSelector: string
  recordSelector: string
  selectShellSelector: string
  optionSelector: string
  popupSelector: string
  dateGroup?(element: HTMLElement): { members: HTMLElement[]; ongoing?: HTMLInputElement } | null
  controlType?(element: HTMLElement, label: string): FieldSnapshot['controlType'] | null
}

export type ControlAdapter = {
  optionClickTarget(option: HTMLElement): HTMLElement
  addButtonContentTarget?(button: HTMLElement): HTMLElement | undefined
  isSugarDropdown?(element: HTMLElement): boolean
  clickTrigger?(binding: FieldBinding): HTMLElement
  closeTrigger?(binding: FieldBinding): HTMLElement | null
  popupSelector: string
  optionSelector: string
}
```

当前 Moka 已按该契约接入；北森、Feishu、Dayee 仍保留各自的专用运行时循环，后续迁移到同一编排器。平台 DOM 细节只能留在各自目录，共享层不得出现已知平台的选择器或分支。

共享执行器把残留的选择器/日期弹层作为动作级隔离：先尝试收起，收不起时只跳过后续点击和增栏，纯文本写入继续。真正的模态弹窗或适配器明确返回 `blocked` 时才停止整轮；因此不再需要 `blocksOnResidualPopup` 这种整页布尔开关。

## 路由规则

1. 每次填写先匹配标准 ATS；多个 ATS 同时命中时返回 `ats_route_ambiguous`。
2. 标准 ATS 未命中时匹配自研站点精确 URL；URL 命中但结构失效时返回 `site_structure_unavailable`。
3. 前两层都未命中后再尝试通用层；专用路由一旦命中，执行失败不会改跑通用层。
4. `PageSnapshot.page.platform` 只用于服务端平台规则和诊断，不用于通用执行分支。
5. 平台适配器不得 import 另一个平台的代码；共享只走 `PlatformAdapter`、`dom.ts` 和 `popups.ts` 的通用原语。
6. 平台 Fixture 分目录：`fixtures/moka/`、`fixtures/beisen/`、`fixtures/feishu/`、`fixtures/dayee/`；测试分目录：`extension/test/platforms/`。
7. 新增平台必须先有真实页面证据和脱敏 Fixture，再写适配器。
8. 京东校招已注册到统一 `SiteAdapter` 表，只接受 `campus.jd.com` 的 `#/resume...` hash；结构不可用时按已知站点失效停止，不降级到通用层。
9. 京东当前仅桥接已验证的 `JdPocAdapter` 完成整页字段执行，路由已不再使用独立 `legacy` 类型；其他页面上的 `JobfillFormEngine` 等 legacy 全局不能解锁整页直填。

## 通用层启用条件

1. 页面选择一个逻辑表单面：单表单直接扫描；多个分模块表单优先在共同容器内合并，否则扫描字段最完整的表单。
2. 标题、区块标题或路径包含招聘、应聘、简历、career、resume 或 application 语义。
3. 表单不是登录表单，不超过 200 个候选控件。
4. 至少采集到 3 个可见字段；本地规则先映射，未知标签再由服务端受限模型映射到资料目录。
5. 通用执行统一使用 `PageSnapshot -> PageModel -> FillPlan -> FormExecutor -> Readback`，不再维护第二套本地填写引擎。多个 ATS 或多个自研站点同时命中时始终停止，不能选择“最像”的一个。

## Dayee / Hotjob 当前状态

1. `wecruit.hotjob.cn` 当前租户已从真实页面确认为 Ant Design 3 表单，平台标识使用 `dayee`。
2. 独立代码入口为 `extension/src/platforms/dayee/`，包含采集、快照、计划和控件执行。
3. 文本、普通下拉、学校搜索、专业字典、日期、单选和增栏已通过脱敏 Fixture。
4. 页面自身每 60 秒自动保存，因此每次执行前必须由用户确认；取消时不修改页面。
5. 证据、日期精度和自动保存边界见 `docs/hotjob-dayee-adapter-design.md`。

## 迁移状态

1. 2026-11-25 已新增 `platforms/moka/`，Moka 采集和 Sugar Design 控件不再位于通用 `capture.ts` / `executor.ts`。
2. 运行时通过 `CaptureAdapter` / `ControlAdapter` 注入 Moka 能力；`platform === 'moka'` 分支已移除。
3. 2026-12-04 v0.1.34 增加统一三层路由；通用层只在 ATS 和自研站点均未命中时启用。
4. 类型检查、三端构建和 231 项非浏览器测试通过；真实招聘站点写入验收尚未执行。
5. 北森、Feishu、Dayee 的专用运行时循环仍待收口到共享编排器；这是后续工作，不影响现有验证边界。
6. 2026-12-05 v0.1.35 恢复京东校招显式路由，新增 `jd` 平台标识、写入前确认和取消不写入回归；真实字段写入尚未验收。
7. 2026-12-07 v0.1.36 修复京东字段行返回整张卡片的问题，并校正 Profile 字段来源、区域、Ant Select 和已有值保护；新版真实 Session 待复验。

## 北森交接

1. 目标页：`https://wondersharecampus.zhiye.com/form`。完整 query、`jobAdId`、`userId` 不写入仓库。
2. 状态：2026-11-24 用户确认 v0.1.15 已知问题修复；北森阶段暂停，恢复条件见 `docs/beisen-closeout.md`。
3. 证据与设计：`docs/beisen-adapter-design.md`；脱敏 Fixture：`fixtures/beisen/application.html`。
4. 复用方法见 `docs/ats-beisen-lessons.md`；服务端北森计划作为后续独立任务。
5. 边界：不登录、不处理验证码、不上传、不同意条款、不保存、不提交；普通控件遮挡只记该字段 failed，可见弹层残留或回滚无法确认时才标 blocked。

## 北森已确认与待确认

1. 目标页需要登录；本轮在已登录会话中验证，登录前后的结构差异未单独比较。
2. 使用 Phoenix 标准控件和 `.form-item--phoenix` 字段行。
3. 教育、实习、项目、获奖、证书、附加信息有增栏按钮；实习和项目有“至今”，未发现条件式门控。
4. 已确认普通/搜索下拉、多选、民族字典、省级地区、日期、年月和学校自动完成。
5. 弹层根为 `.common-unmodeled-layer__layerContent`；Escape 不关闭日期弹层，外部点击可关闭，残留弹层必须阻断。
6. 已确认必填标记、文件字段、保存和提交按钮位置；文件、条款、保存和提交均不自动操作。
7. 待确认：其他北森租户的地区深度、自研控件和自定义字段。

## 护栏

1. 不复制 Moka 选择器、类名或事件逻辑到北森。
2. 不在北森代码中 import `platforms/moka`。
3. 不在通用文件中新增 `platform === 'beisen'` 分支。
4. 不用合成 Fixture 代替真实页面证据。
5. 不自动登录、验证码、上传、条款、保存或提交。
