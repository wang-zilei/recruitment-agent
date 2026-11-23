# 北森自动填写交接

## 目标

在 Moka 暂停后，开始设计第二个 ATS：北森（Beisen）。本轮只完成项目整理和上下文交接，不访问页面、不写代码、不执行浏览器自动化。

## 目标页

- 站点：`wondersharecampus.zhiye.com`
- 路径：`/form`
- 完整 query、`jobAdId`、`userId` 不写入仓库；由用户下次对话提供。
- 页面类型：北森招聘申请表，具体租户和版本待取证。

## 当前状态

1. 未访问目标页，未采集源码/DOM，未确认控件结构。
2. 现有 `extension/src/platforms.ts` 中的北森指纹来自旧研究，未在当前目标页验证。
3. 北森自动填写代码未开始；不要从 Moka 复制选择器或事件逻辑。

## 下一次对话顺序

1. 用户确认已登录并授权当前页面；确认可以只读取结构和执行填写，不提交申请。
2. 采集已加载源码、运行态 DOM、开放 Shadow DOM、iframe 和交互轨迹；原始材料只放 `.local/`。
3. 记录表单根、区块标题、记录容器、门控、增栏按钮、控件类型、弹层根和关闭条件。
4. 建立 `fixtures/beisen/` 脱敏 Fixture，只复现真实证据。
5. 按 `docs/ats-platform-routing.md` 创建 `extension/src/platforms/beisen/`，不 import Moka。
6. 补北森字段目录规则和平台映射。
7. 补结构化诊断、字段级回读和失败恢复。
8. 在用户授权的真实页面做字段级验收；不自动登录、验证码、上传、条款、保存或提交。

## 必须先回答的问题

1. 页面是否要求登录，登录前后结构是否不同。
2. 是否使用北森 Phoenix 标准控件，还是租户自定义组件。
3. 是否有条件式重复组、增栏按钮和“是否有经历”门控。
4. 日期、地区、学校/专业字典分别是什么控件。
5. 弹层根节点、归属和关闭条件是什么。
6. 哪些字段是必填、哪些是用户选择、哪些是文件/条款/提交。

## 代码边界

1. 北森代码只放在 `extension/src/platforms/beisen/`、`fixtures/beisen/` 和对应测试目录。
2. 不修改 `platforms/moka/` 来兼容北森。
3. 通用文件只增加适配器接口调用，不新增 `platform === 'beisen'` 分支。
4. 字段映射规则在 `packages/profile/src/index.ts` 中按平台隔离新增。
5. 诊断复用现有结构字段，不记录答案值、Token 或带 query/hash 的 URL。

## 参考

- 路由与适配器契约：`docs/ats-platform-routing.md`
- Moka 可复用经验：`docs/ats-moka-lessons.md`
- Moka 字段对齐：`docs/moka-field-alignment-2026-11-24.md`
- 验收记录：`docs/verification-results.md`
