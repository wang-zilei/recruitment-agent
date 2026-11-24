# 北森自动填写交接

更新时间：2026-11-24

## 当前状态

1. 已完成万兴科技北森 Phoenix 真实页面取证。
2. 已建立 12 个区块、51 个字段元数据和主要控件弹层结构。
3. 已完成独立采集与控件执行模块；尚未接入共享 `PageSnapshot`、FillPlan 或运行时。
4. 已用真实页面验证文本、下拉、多选、字典、地区、日期、年月、学校自动完成、单选和“至今”回读。
5. 没有保存、提交、上传文件或同意条款；测试字段已恢复为空。

完整证据与设计见 `docs/beisen-adapter-design.md`。

## 代码入口

- `extension/src/platforms/beisen/capture.ts`
- `extension/src/platforms/beisen/controls.ts`
- `extension/src/platforms/beisen/index.ts`
- `fixtures/beisen/application.html`
- `extension/test/beisen.test.ts`

## 下一步

1. 将北森采集结果映射到共享 `PageSnapshot`，保留区块、记录索引和稳定字段键。
2. 在 `PlatformAdapter` 迁移完成后再接入通用 `PageCapture` 和 `FormExecutor`。
3. 为教育、实习、项目、获奖、证书和附加信息补 `add_record` 状态机。
4. 把实习、项目的“至今”作为结束日期语义写入 FillPlan，不生成独立答案字段。
5. 补北森字段目录规则和最高学历、毕业届次、地区省份派生。
6. 做一次完整真实 Session，验证记录增栏、残留弹层、失败字段保持原状和逐字段回读。

## 未覆盖

1. 文件上传、证件照、手机区号、证件类型保持人工。
2. 当前地区控件只确认省级单选；其他租户的省市区深度待取证。
3. 当前只验证一个北森租户，不代表所有北森版本。
4. 旧插件浮层 `#jobfill-ark-ui` 在右侧展开时会遮挡北森弹层按钮；运行时必须把遮挡标记为 blocked。
5. 不自动登录、验证码、上传、同意条款、保存或提交申请。
