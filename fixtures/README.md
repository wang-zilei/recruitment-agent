# 脱敏验收样本

`application.html` 使用独立招聘页面 DOM。字段值均为 `TEST_*` 占位值，不包含任何个人简历资料。项目不保留简历文件样本。

`full-profile.acceptance.backup.json` 覆盖全部 Web 简历字段，所有可重复分组各 3 条。可在 Web“设置 / 备份”中点击“载入全字段 Mock”，确认导入为草稿后再核对保存；样本使用 `example.invalid` 和测试标识，不含真实候选人资料。

覆盖：预填清理、文本/邮箱/手机号、radio、原生下拉、搜索下拉、地区级联、日期/月、工作日期范围、动态教育增栏、项目和作品、弹窗、同源 iframe、open Shadow DOM。未知问题保留用户已有值，身份证无依据留空。

`window.FixtureAudit` 记录本地样本保存、提交、上传及增栏计数，用来验证执行器未触碰安全边界。它不是正式产品埋点。

这些样本证明本地 Demo 的能力，不证明任意真实 ATS 兼容，也不将静态竞品源码研究当成与竞品同页面效果比较。

平台专用样本：

1. `fixtures/beisen/`：北森 Phoenix 控件和重复记录状态机。
2. `fixtures/feishu/`：Feishu ATSX 下拉、年月范围和重复记录。
3. `fixtures/dayee/`：Hotjob Ant Design 下拉、学校、专业字典、日期和增栏。
