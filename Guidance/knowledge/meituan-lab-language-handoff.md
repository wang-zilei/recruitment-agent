# 美团实验室与语言考试接续（已收口）

> 2026-12-16 战略口径：大厂专用适配暂停继续扩展，本记录保留为历史验收获证和通用层案例（枚举回退、字段语义、单描述框规则）；除非用户明确恢复，不继续扩展美团专用适配。

更新时间：2026-12-15

## 当前结论

美团第三轮改动已在真实 Chrome 完成字段级验证，用户确认通过。改动已包含在提交 `6190cf8` 中，并已随 `main` 推送。

## 本轮验证通过的范围

1. 教育经历「实验室」等级下拉与实验室名称；等级为「无」时不写名称。
2. 语言考试字段级受控匹配。
3. 论文「发表渠道」：候选无匹配时改选页面「其他」，记录 `mappingTier: fallback_other`。
4. 论文「影响因子」：按页面正则校验后写入，非法值保持人工。
5. 工作、项目、校园经历三个描述框：只写简历描述，不再出现「工作描述：」「主要成果：」这类标签。

## 过程中定位的两个根因

1. Web 保存简历与 `auto-verify` seed 都返回 `400`。根因是 API 进程在 `packages/contracts` 改动前启动，`validate()` 对契约里不存在的属性抛 `unknown_property`。重启 API 后恢复。
2. 描述框出现字段标签。根因是美团适配器把描述、职责、成果带标签拼进一个框。已改为只写描述。

## 字段口径变更

1. Web 新增 `papers[].influenceFactor`（影响因子）和 `papers[].submissionChannel`（投递渠道，优先于 `venue`，对应页面「发表渠道」）。
2. 字段目录移除工作、校园经历、项目的 `achievements`；解析时成果内容并入描述；服务端读写简历时自动迁移旧值。
3. 保留 `projects[].responsibilities`（百度、快手、平安在用）。美团项目描述框不写职责内容。

## 遗留

1. 目录不再映射「成果」标签，遇到有独立成果字段的页面会变成未识别字段，需要单独加映射。
2. `scripts/auto-verify.mjs` 的目标标签页定位问题未修，本轮改用人工验证。
3. 本任务已随 `6190cf8` 合并 `runtime.ts`、`pdd/shared.ts`、`auto-verify.mjs` 等改动；后续不要回滚或重复提交这些内容。

## 主要文件

- `packages/contracts/src/index.ts`
- `packages/profile/src/index.ts`
- `server/src/app.ts`、`server/src/store.ts`
- `web/src/components/ProfileEditor.tsx`、`web/src/lib/legacyResumeParser.ts`、`web/src/lib/storage.ts`
- `tests/support/fullProfile.ts`、`fixtures/full-profile.acceptance.backup.json`
- `extension/src/sites/meituan/index.ts`、`extension/test/meituan.test.ts`
