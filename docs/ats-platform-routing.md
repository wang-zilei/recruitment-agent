# ATS 平台路由与适配器边界

本文定义 Moka、北森、大易和未知表单的路由方式，目标是让第二个 ATS（北森）开始前就把平台代码隔开，避免把 Moka 的选择器和事件逻辑带进北森。

## 目标

1. 一次采集只确定一个平台；冲突时回 `generic`，不猜测。
2. 每个 ATS 拥有独立适配器目录，平台之间不互相 import。
3. 通用采集、计划、执行、回读只依赖 `PlatformAdapter` 接口，不出现 `platform === 'moka'` 这类分支扩散。
4. 服务端只接收标准化 `PageSnapshot`，不接收平台选择器或 DOM。
5. Moka 先冻结行为，北森从零取证，不复制 Moka 代码。

## 当前耦合点

| 文件 | 当前平台相关代码 | 处理方向 |
| --- | --- | --- |
| `extension/src/platforms.ts` | 三平台指纹、区块/记录选择器、合并后的 `selectShellSelector` | 拆成平台注册表和各平台 `detect`/选择器 |
| `extension/src/capture.ts` | `mokaDateGroup`、`mokaControlType`、`mokaLabel`、`platform === 'moka'` | 移入 `platforms/moka/`，通用采集调用适配器 |
| `extension/src/executor.ts` | `sd-*` 点击节点、`sd-date`、Sugar Design 关闭逻辑 | 移入 `platforms/moka/controls.ts`，执行器调用适配器 |
| `extension/src/runtime.ts` | `snapshot.page.platform === 'moka'` 弹层检查 | 改为适配器能力 `blocksOnResidualPopup` |
| `extension/src/content.ts` | Moka 页面根 `#moka-version`、`apply-form-*` | 改为适配器 `formRoot` |
| `extension/src/dom.ts` | `apply-field-*` 行选择器 | 移入 Moka 适配器 |
| `extension/src/popups.ts` | 三平台混合的弹层/选项选择器 | 通用原语 + 各平台选择器 |
| `packages/profile/src/index.ts` | `platformFieldMappings` 的 beisen/moka 规则 | 保留，北森规则单独新增 |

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
├── dayee/
│   └── index.ts
└── generic/
    └── index.ts
```

## 适配器契约（设计）

```ts
export type PlatformId = 'moka' | 'beisen' | 'dayee' | 'generic'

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
2. 状态：未访问、未取证、未写代码。
3. 第一步：用户授权页面 -> 源码/DOM/交互轨迹 -> 脱敏 Fixture -> `beisen` 适配器。
4. 现有 `platforms.ts` 里的北森指纹来自旧研究，未在当前目标页验证，不能直接当作结论。
5. 边界：不登录、不处理验证码、不上传、不同意条款、不保存、不提交；不猜选择器。

## 北森待确认问题

1. 目标页是否要求登录，登录后表单结构是否变化。
2. 是否使用 Phoenix/北森标准控件，还是租户自定义控件。
3. 是否有条件式重复组、增栏按钮和门控字段。
4. 日期、地区、学校/专业字典的控件形态。
5. 弹层根、关闭条件和残留处理。
6. 必填字段、文件上传、条款和提交按钮的位置。

## 护栏

1. 不复制 Moka 选择器、类名或事件逻辑到北森。
2. 不在北森代码中 import `platforms/moka`。
3. 不在通用文件中新增 `platform === 'beisen'` 分支。
4. 不用合成 Fixture 代替真实页面证据。
5. 不自动登录、验证码、上传、条款、保存或提交。
