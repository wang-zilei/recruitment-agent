# Web 全字段 Mock 与论文月份修复

更新时间：2026-12-03

## 结论

Web“设置 / 备份”新增“载入全字段 Mock”。导入后生成一份独立本地草稿，覆盖当前 `fieldCatalog` 的全部字段，供自动化填写前逐字段验收。论文发表时间支持单位数月和中文年月输入，并统一保存为 `YYYY-MM`。

## 使用方式

1. 打开 `http://127.0.0.1:5186/#settings`。
2. 点击“载入全字段 Mock”，确认导入。
3. 在简历资料页核对字段后点击“确认保存”，该简历会成为当前简历。
4. 后续插件填写和任务覆盖率验收都读取这份已确认 Mock，不使用真实候选人资料。

样本文件：`fixtures/full-profile.acceptance.backup.json`。需要重新生成时运行 `npm run fixtures:full-profile`。

## 覆盖范围

1. 基本信息 24 个字段，以及教育、工作、实习、项目、校内活动、论文、专利、证书、语言、作品集、荣誉奖励和自我评价全部重复记录组。
2. 论文 `publishedAt` 为 `2025-06`，语言 `certificateDate` 为 `2024-12`，用于验证年月控件。
3. 每个字段均有脱敏值；测试断言会遍历 `fieldCatalog`，新增字段未补 Mock 时测试失败。
4. 文件字段只包含元数据，导入样本不代表支持自动上传。

## 验收

1. `npm run test --workspace web`：40/40 通过，其中全字段 Mock 校验覆盖全部字段目录路径。
2. `npm run check`：208/208 自动测试、类型检查、三端构建和 28 份 JSON 校验通过。
3. Web 构建产物包含 `fixtures/full-profile.acceptance.backup.json`，本地 HTTP 返回 200。
4. `scripts/web-smoke.mjs` 已增加论文发表月份的浏览器回归步骤，但本轮未运行；按钮点击、草稿确认和保存回读由用户手动验收。
5. 未在真实 ATS 页面执行这份 Mock，因此不代表任何 ATS 的全部字段已支持自动填写。
