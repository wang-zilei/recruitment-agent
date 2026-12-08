# 比亚迪填写修复交接

> 2026-12-08 更新：源码契约与只读结构清单已完成，见 [比亚迪校招投递编辑页：源码契约与只读结构清单](../../docs/byd-form-source-analysis.md)。本文保留实站复盘原始记录，修复范围以新文档为准。
>
> 关键更正：
> 1. 实站页面是投递编辑页 `/school/schoolPositionApplyEdit`（chunk-7e88）。`.local/byd-chunk-0fe3.js` 是新建投递页，不渲染基本信息与教育经历，不能作为表单契约来源。
> 2. 6 个 `popup_unavailable` 全部由通用层 Element UI 缺口导致（单日期编辑器被识别为 `search_select`、执行器弹层与选项选择器比采集器窄、禁用态未从内部 input 识别），先修通用层再写专用适配器。
> 3. 本页无记录级保存：增栏是纯前端 `push`，页脚「保存」= `saveResume`，适配器不实现 `save_record`。
> 4. 「缺少意向职位一/二/三、是否服从调剂、是否服从工作地点安排」是比对错 chunk 造成的误报，本页不存在这些字段。
> 5. 字典接口匿名可取：`GET /portal/api/portal-api/common/queryCodeTree?ids=<code>`，24 个字典已落盘到 `.local/byd-src/dicts/`。
> 6. 通用层缺口已修复（单日期、禁用态、cascader 搜索与路径消歧、弹层选择器、2 成员全日期范围），回归见 `extension/test/element-ui-controls.test.ts`；剩余工作是 `byd-element-v1` 的记录容器、区块、增栏与实站字段级验收。

2026-12-08。下个对话先核对比亚迪授权页面的区块、记录和控件，再决定适配方式。当前模型可以给已采集的字段补资料路径。日期范围、记录归属和弹层定位需要浏览器端的结构证据。

## 实站结果

北京时间 13:07 结束的 v0.2.4 会话使用 `ark-server-v1`。最终采集 59 个字段，12 个字段写入并回读通过，另有 3 次增栏成功。10 个字段报 `popup_unavailable`，涉及国籍、籍贯、出生日期、学校、起止时间、工作地点和获得时间。

1. 教育、项目和实习的起止时间被拆成两个同名 `search_select`。需核实日期范围容器和起止端归属。
2. 采集数随增栏和重绘从 34 增至 59。需核对重复卡片归属，以及源码定义但快照未见的字段是否在该批次可见。
3. 约 119 秒的运行中，四轮从采集到计划合计约 99 秒。现有日志只能给出各阶段总耗时。脱敏回放的 21 → 37 是资料路径映射数，实站效果按字段回读统计。

## 模型介入位置与求职方舟的区别

小填填先生成 `PageSnapshot`，模型再给已有字段补 `canonicalPath`。选项裁决要等执行器采到候选 ID。求职方舟在字段识别阶段就向服务端提供页面骨架，并由插件探测弹层候选。服务端内部逻辑仍待验证。参见 [竞品静态拆解](../../docs/competitor-analysis/qiuzhifangzhou-generic-fill.md)。

## 修复与验收顺序

1. 读 `.local/byd-src/byd-chunk-7e88.js`（页面组件）、`.local/byd-src/byd-chunk-commons.js`（`CodeSelector`）、`.local/byd-src/chunk-elementUI.js`（Element UI 2.15.14 DOM 契约）和 `.local/byd-src/dicts/`（值域），再对照授权页的运行时 DOM。记录触发节点、ARIA 关联、弹层归属、关闭条件、回读位置和新增前后的记录边界。参照 [大厂表单适配工作流](../../docs/company-form-adaptation-playbook.md)。
2. 先交付可人工核对的只读结构清单，列出区块、记录、字段、日期范围、条件及候选来源。根据证据划分共享控件修复和比亚迪专用适配范围。
3. 用同一份脱敏确认简历验证复杂控件、两条经历和已有值保护。按唯一字段比较实站回读，增栏单计。复验模型诊断的应用、无新增映射和降级状态，并核对映射前后计数。
