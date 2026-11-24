# ATS 平台路由与适配器边界

本文定义 Moka、北森、Feishu、大易和未知表单的路由方式，目标是让不同 ATS 的选择器和事件逻辑保持隔离。

## 目标

1. 一次采集只确定一个平台；冲突时回 `generic`，不猜测。
2. 每个 ATS 拥有独立适配器目录，平台之间不互相 import。
3. 通用采集、计划、执行、回读只依赖 `CaptureAdapter` / `ControlAdapter`，不出现 `platform === 'moka'` 这类分支扩散。
4. 服务端只接收标准化 `PageSnapshot`，不接收平台选择器或 DOM。
5. Moka 已迁入独立适配器；四个平台共享编排、结果和诊断，不共享平台 DOM 细节。

## 当前边界（2026-11-25）

| 文件 | 当前职责 | 边界 |
| --- | --- | --- |
| `extension/src/platforms.ts` | 平台注册表和 `detectPlatform` | 只做识别，不执行平台 DOM 操作 |
| `extension/src/platforms/moka/` | Moka 识别、采集、Sugar Design 控件 | 与北森、Feishu、Dayee 平级 |
| `extension/src/capture.ts` | 通用结构采集和 `CaptureAdapter` 注入点 | 不包含 Moka 函数或 `platform === 'moka'` |
| `extension/src/executor.ts` | 通用字段事务、弹层和回读 | Sugar Design 事件节点由 `mokaControlAdapter` 提供 |
| `extension/src/runtime.ts` | 共享编排、Session、结果汇总 | 通过 `captureAdapter` / `controlAdapter` 注入平台能力 |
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
  blocksOnResidualPopup: boolean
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

## 路由规则

1. 每次采集先 `detectPlatform`，再由注册表选择对应采集/控制适配器；适配器在采集周期内固定。
2. 平台识别失败或多个平台同时命中时返回 `generic`，不自动选择“最像”的平台。
3. `PageSnapshot.page.platform` 只用于服务端平台规则和诊断，不用于通用执行分支。
4. 平台适配器不得 import 另一个平台的代码；共享只走 `PlatformAdapter`、`dom.ts` 和 `popups.ts` 的通用原语。
5. 平台 Fixture 分目录：`fixtures/moka/`、`fixtures/beisen/`、`fixtures/feishu/`、`fixtures/dayee/`；测试分目录：`extension/test/platforms/`。
6. 新增平台必须先有真实页面证据和脱敏 Fixture，再写适配器。

## Dayee / Hotjob 当前状态

1. `wecruit.hotjob.cn` 当前租户已从真实页面确认为 Ant Design 3 表单，平台标识使用 `dayee`。
2. 独立代码入口为 `extension/src/platforms/dayee/`，包含采集、快照、计划和控件执行。
3. 文本、普通下拉、学校搜索、专业字典、日期、单选和增栏已通过脱敏 Fixture。
4. 页面自身每 60 秒自动保存，因此每次执行前必须由用户确认；取消时不修改页面。
5. 证据、日期精度和自动保存边界见 `docs/hotjob-dayee-adapter-design.md`。

## 迁移状态

1. 2026-11-25 已新增 `platforms/moka/`，Moka 采集和 Sugar Design 控件不再位于通用 `capture.ts` / `executor.ts`。
2. 运行时通过 `CaptureAdapter` / `ControlAdapter` 注入 Moka 能力；`platform === 'moka'` 分支已移除。
3. `npm run check` 通过 193/193、类型检查、三端构建和 26 份 JSON 校验。
4. 浏览器 `test:moka` 因当前验收空间由用户控制而未执行，不能把该结果写成浏览器验收通过。
5. 北森、Feishu、Dayee 的专用运行时循环仍待收口到共享编排器；这是后续工作，不影响 Moka 已成为平级适配器。

## 北森交接

1. 目标页：`https://wondersharecampus.zhiye.com/form`。完整 query、`jobAdId`、`userId` 不写入仓库。
2. 状态：2026-11-24 用户确认 v0.1.15 已知问题修复；北森阶段暂停，恢复条件见 `docs/beisen-closeout.md`。
3. 证据与设计：`docs/beisen-adapter-design.md`；脱敏 Fixture：`fixtures/beisen/application.html`。
4. 复用方法见 `docs/ats-beisen-lessons.md`；服务端北森计划作为后续独立任务。
5. 边界：不登录、不处理验证码、不上传、不同意条款、不保存、不提交；遮挡时标记 blocked，不猜选择器。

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
