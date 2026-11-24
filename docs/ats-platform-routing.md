# ATS 平台路由与适配器边界

本文定义 Moka、北森、Feishu、大易和未知表单的路由方式，目标是让不同 ATS 的选择器和事件逻辑保持隔离。

## 目标

1. 一次采集只确定一个平台；冲突时回 `generic`，不猜测。
2. 每个 ATS 拥有独立适配器目录，平台之间不互相 import。
3. 通用采集、计划、执行、回读只依赖 `PlatformAdapter` 接口，不出现 `platform === 'moka'` 这类分支扩散。
4. 服务端只接收标准化 `PageSnapshot`，不接收平台选择器或 DOM。
5. Moka 先冻结行为，北森从零取证，不复制 Moka 代码。

## 当前耦合点

| 文件 | 当前平台相关代码 | 处理方向 |
| --- | --- | --- |
| `extension/src/platforms.ts` | 四平台指纹、区块/记录选择器、合并后的 `selectShellSelector` | 拆成平台注册表和各平台 `detect`/选择器 |
| `extension/src/capture.ts` | `mokaDateGroup`、`mokaControlType`、`mokaLabel`、`platform === 'moka'` | 移入 `platforms/moka/`，通用采集调用适配器 |
| `extension/src/executor.ts` | `sd-*` 点击节点、`sd-date`、Sugar Design 关闭逻辑 | 移入 `platforms/moka/controls.ts`，执行器调用适配器 |
| `extension/src/runtime.ts` | `snapshot.page.platform === 'moka'` 弹层检查 | 改为适配器能力 `blocksOnResidualPopup` |
| `extension/src/content.ts` | Moka 页面根 `#moka-version`、`apply-form-*` | 改为适配器 `formRoot` |
| `extension/src/dom.ts` | `apply-field-*` 行选择器 | 移入 Moka 适配器 |
| `extension/src/popups.ts` | 三平台混合的弹层/选项选择器 | 通用原语 + 各平台选择器 |
| `packages/profile/src/index.ts` | `platformFieldMappings` 的 beisen/feishu/moka/dayee 规则 | 按平台分别维护，不共享站点选择器 |

## 目标目录

```
extension/src/platforms/
├── index.ts              # detectPlatform、getAdapter、平台注册表
├── types.ts              # PlatformAdapter、ControlCapture、DateGroup 等类型
├── moka/
│   ├── index.ts          # detect、区块/记录选择器、能力声明
│   ├── capture.ts        # 日期组、控件类型、标签、回读
│   └── controls.ts       # Sugar Design 点击、弹层、关闭、日期写入
├── beisen/
│   ├── index.ts
│   ├── capture.ts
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
└── generic/
    └── index.ts
```

## 适配器契约（设计）

```ts
export type PlatformId = 'moka' | 'beisen' | 'feishu' | 'dayee' | 'generic'

export type PlatformAdapter = {
  id: PlatformId
  detect(root: ScanRoot): boolean
  sections: string
  records: string
  heading: string
  captureControl(element: HTMLElement, label: string): ControlCapture | null
  dateGroup(element: HTMLElement): DateGroup | null
  label(element: HTMLElement, label: string): string
  optionClickTarget(option: HTMLElement): HTMLElement
  addButtonTarget(button: HTMLElement): HTMLElement | undefined
  popupRoot(trigger: HTMLElement): HTMLElement | null
  closePopup(trigger: HTMLElement): Promise<void>
  readBinding(binding: FieldBinding): string | null
  setDate(binding: FieldBinding, value: string, signal?: AbortSignal): Promise<void>
  blocksOnResidualPopup: boolean
}
```

接口只暴露平台能力，不暴露平台 DOM 细节。通用执行器只调用方法，不判断平台 ID。

## 路由规则

1. 每次采集先 `detectPlatform`，再 `getAdapter(platform)`；适配器在采集周期内固定。
2. 平台识别失败或多个平台同时命中时返回 `generic`，不自动选择“最像”的平台。
3. `PageSnapshot.page.platform` 只用于服务端平台规则和诊断，不用于通用执行分支。
4. 平台适配器不得 import 另一个平台的代码；共享只走 `PlatformAdapter`、`dom.ts` 和 `popups.ts` 的通用原语。
5. 平台 Fixture 分目录：`fixtures/moka/`、`fixtures/beisen/`；测试分目录：`extension/test/platforms/`。
6. 新增平台必须先有真实页面证据和脱敏 Fixture，再写适配器。

## Dayee / Hotjob 当前状态

1. `wecruit.hotjob.cn` 当前租户已从真实页面确认为 Ant Design 3 表单，平台标识使用 `dayee`。
2. 独立代码入口为 `extension/src/platforms/dayee/`，包含采集、快照、计划和控件执行。
3. 文本、普通下拉、学校搜索、专业字典、日期、单选和增栏已通过脱敏 Fixture。
4. 页面自身每 60 秒自动保存，因此每次执行前必须由用户确认；取消时不修改页面。
5. 证据、日期精度和自动保存边界见 `docs/hotjob-dayee-adapter-design.md`。

## 迁移顺序

1. 冻结 Moka 行为：保留现有合成 Fixture、`test:moka` 和真实 Session 基线。
2. 引入 `PlatformAdapter` 和注册表，先用薄包装调用现有 Moka 函数，不改行为。
3. 把 `capture.ts` 的 Moka 函数移到 `platforms/moka/capture.ts`，通用采集改为调用适配器。
4. 把 `executor.ts` 的 Sugar Design 点击/弹层/日期逻辑移到 `platforms/moka/controls.ts`。
5. 用适配器能力替换 `runtime.ts`、`content.ts`、`dom.ts` 中的 `platform === 'moka'` 分支。
6. 增加边界测试：北森目录不得 import Moka，Moka 目录不得 import 北森。
7. 北森从独立目录开始，先取证，再实现。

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
