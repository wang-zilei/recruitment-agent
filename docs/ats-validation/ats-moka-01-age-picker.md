# 温氏 Moka 出生日期月份选择器补验（0.2.51）

**结论：扩展 0.2.51 在温氏食品集团 Moka 校园招聘申请表上补齐了 `day_info` 只读月份选择器。真实 Chrome 会话 `closed`，页面识别为 `platform_moka`，`出生日期 (年龄)` 为 `filled / verified`，`failed 0`、页面报错 0。**

## 1. 真实验收结果

| 项目 | 结果 |
| --- | --- |
| 租户 / 岗位 | 温氏 `wens/92366`，`job/495adab0-2ac6-4c36-9232-e3f6db1e91a1/apply` |
| 扩展 / 会话 / 运行时版本 | 均为 `0.2.51`（独立工作树构建，非本地 `main` 人工验收） |
| 页面识别 / 会话 | `platform_moka` / `closed`，在线连接 `true`、离线 `false` |
| 字段汇总 | `filled 66 / failed 0 / manual 7 / skipped 0` |
| 只读 DOM 审计 | `moka-sugar-v2`，字段 65、必填 27、必填未填 3、页面报错 0 |
| 目标字段 | `出生日期 (年龄)`：`filled / verified / verified=true` |
| 安全审计 | 上传 0、保存 0、提交 0、条款 0 |

完整逐字段结果、必填未填清单和页面错误见 `.local/auto-verify-reports/ats-moka-01-v0251.json`。当前必填未填只剩上传简历、是否接受工作地点调剂、招聘信息获取渠道；均为文件或招聘方问题，不是候选资料缺失。

## 2. 源码与 DOM 证据

1. 温氏当轮 `micro-app-apply-form.release.85b3eb05715fc7515792.js` 中，`birthDate` 使用 Sugar `MonthPicker`。底层值是日期，`displayValue` 才拼成 `YYYY-MM (N岁)`；未选择时默认面板日期为 `1990-01-01`，未来日期禁用。
2. 真实关闭态 DOM 为 `.sd-Dropdown-container-*` 内嵌只读 input，标签为“出生日期 (年龄)”，值形如 `YYYY-MM (N岁)`。输入框本身不能键入，必须操作面板。
3. Sugar 面板由 `sd-basic-selector-year-*` 标题、`sd-basic-year-item-*` 年/月格、`sd-Icon-icondoubleLeft/Right-*` 十年翻页按钮和 `sd-basic-year-wrapper-*` 选中/禁用态组成；现有源码证据与脱敏 Fixture 已对齐。

## 3. 实现与边界

1. Moka 采集器只把出生日期/出生年月的 `day_info` 识别为 `month`，其他 `day_info` 仍保持只读边界，不扩大为未取证的全日历适配。
2. 执行器增加平台日期面板提交和只读回读归一钩子；Moka 控件在自己的适配器内进入年份格、跨十年翻页、选择目标年份和月份，并确认弹层关闭。
3. 回读只核对稳定年月（例如 `2000-06`），忽略页面随当天变化的 “（N岁）”；不以输入框显示年龄作为成功依据。
4. 已占用出生日期仍按 `existing_value_preserved` 保护，不覆盖。登录由用户手动完成，脚本未自动登录；未上传、保存、同意条款或最终提交。
5. 本轮只覆盖温氏该租户、该岗位和 Sugar MonthPicker 变体；其他 Moka 租户、非出生日期 `day_info`、完整日历变体和本地 `main` 人工加载验收仍需后续补证。
