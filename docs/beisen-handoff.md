# 北森自动填写交接

更新时间：2026-11-24

## 当前状态

1. 已完成万兴科技北森 Phoenix 真实页面取证。
2. 已建立 12 个区块、51 个字段元数据和主要控件弹层结构。
3. v0.1.15 已完成 PageSnapshot、离线规则计划、控件执行、文本重绘后回读和重复记录增栏状态机。
4. v0.1.14 真实页面合成资料烟测：28 filled、0 failed、23 manual；主要 manual 是未确认资料、招聘方选择和文件。
5. 没有保存、提交、上传文件或同意条款；测试字段已恢复为空。

完整证据与设计见 `docs/beisen-adapter-design.md`。
真实测试问题与下一轮待办见 `docs/beisen-next-issues.md`。

## 代码入口

- `extension/src/platforms/beisen/capture.ts`
- `extension/src/platforms/beisen/controls.ts`
- `extension/src/platforms/beisen/snapshot.ts`
- `extension/src/platforms/beisen/planner.ts`
- `extension/src/platforms/beisen/index.ts`
- `fixtures/beisen/application.html`
- `fixtures/beisen/state-machine.html`
- `extension/test/beisen.test.ts`
- `scripts/beisen-flow-smoke.mjs`

## 下一步

1. 用用户真实简历跑 v0.1.15 Session，验证证件号码、学习形式、记录增栏、残留弹层和失败字段保持原状。
2. 补服务端北森计划，减少离线规则路径与生产路径的差异。
3. 补北森多租户、地区深度和复合按钮。

## 未覆盖

1. 真实用户 Session 尚未执行；本地 Fixture 增栏通过不等于真实租户通过。
2. 文件上传、证件照、手机区号、证件类型保持人工。
3. 当前地区控件只确认省级单选；其他租户的省市区深度待取证。
4. 当前只验证一个北森租户，不代表所有北森版本。
5. 旧插件浮层 `#jobfill-ark-ui` 在右侧展开时会遮挡北森弹层按钮；运行时必须把遮挡标记为 blocked。
6. 不自动登录、验证码、上传、同意条款、保存或提交申请。
