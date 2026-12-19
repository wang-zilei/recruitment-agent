# 飞书招聘租户单点修复：蔚来地区树字段

更新时间：2026-12-19
状态：**定向修复已完成，待用户使用本地主分支插件人工验收**

## 问题与结论

蔚来校招申请表的所在地点、家乡、期望工作地点在旧版 `0.2.49` 插件中保持空白。真实页取证确认三者不是普通下拉，而是飞书 UD Formily 地区树选择器。`0.2.50` 已补充单选、多选、Planner 字段映射和无障碍只读审计；最小 Web 确认资料在真实 Chromium 页三字段均回读通过。

本记录只覆盖蔚来当前校招岗位和当前页面版本，不代表飞书全租户或平台全量支持。结论来自 Agent 的定向 Chromium 验证，最终能力状态仍以用户使用本地主分支真实插件的人工验收为准。

## 真实页面证据

1. 页面使用 105 个 `.ud-formily-item`，三个目标字段的数据键分别为 `current_city`（所在地点，单选）、`hometown_city`（家乡，单选）、`preferred_city_list`（期望工作地点，多选，`.ud__select__selector-multiple`）。
2. 打开下拉后出现 `.ud__select__dropdown` 与 `.ud__treeSelect__overlay`，候选项为 `.ud__tree__node`，不是普通 `.ud__select__list__item`。搜索“上海”会同时出现“中国大陆 / 上海 / 上海”三级节点。
3. 单选需点击最深层精确城市节点的 `.ud__tree__node__label`；多选需点击最深层节点的复选框，已选值显示为 `.ud__tag__content`，顺序不稳定。目标“上海、杭州、北京”实际回读顺序为“北京、上海、杭州”，三者集合一致。
4. Web 确认字段到页面的映射为：`basic.currentLocation.city → 所在地点`、`basic.nativePlace.city → 家乡`、`basic.targetLocations → 期望工作地点`。旧 Feishu 页面中仅标签同为“期望工作地点”的申请题继续保留人工，只有数据键为 `preferred_city_list` 的字段自动映射。

## 改动范围

1. 飞书适配器仅修改 `extension/src/platforms/feishu/`：采集识别 UD 多选；Planner 增加家乡和期望工作地点映射；Formily 控件增加地区树搜索、最深层精确节点选择、多选逐城市勾选和集合回读。
2. 新增脱敏 Fixture `fixtures/feishu/location-tree.html` 与 `location-tree-fixture.js`，复现单/多选地区树和标签回读。
3. 只读审计 `scripts/feishu-dom-audit.mjs` 支持 `.ud__tag__content`；自动验收报告的检测结果改用完成后的运行时检测，避免记录启动阶段的瞬态 generic 结果。
4. 扩展版本统一递增为 `0.2.50`，未修改共享 Profile、服务端或其他平台。

## 回归与定向验证

1. `npm run check` 全部通过：类型检查、Guidance 检查、424/424 项测试、三端构建和 44 个 JSON 文件校验；新增用例覆盖 Web 字段规划、单选树、多选树、顺序无关回读、缺城市回滚和安全动作 0 次。
2. 真实 Chromium 定向验证使用最小 Web 确认资料，只提供 `currentLocation.city=上海市`、`nativePlace.city=南京市`、`targetLocations=上海、杭州、北京`；其余个人事实留空，避免整表填写。
3. 报告 `.local/nio-evidence/nio-targeted-report-2.json`：`platform_feishu`、`closed`、`filled 3 / failed 0 / manual 19 / skipped 0`；所在地点 `tree_select_readback_matched`（normalized）、家乡 `tree_select_readback_matched`（normalized）、期望工作地点 `tree_multiselect_readback_matched`（exact）。
4. 定向字段在只读 DOM 审计中 0 个未填；页面错误 0；上传、保存、最终提交、表单 submit、同意条款的本地安全审计计数均为 0。其余 19 个 manual 来自最小资料未提供相应事实或属于文件/申请题人工边界。
5. 本轮 `auto-verify` 走本地规则/确认资料计划，未生成在线服务端 Session；因此不把本记录当作正式人工验收证据。

## 待人工验收

1. 当前验收构建已就绪：项目根目录 `/Users/admin/Documents/ChatGPT/recruitment-agent/extension/dist`，本地 `main` 提交 `102f1d1`，扩展 `0.2.51`；本次修复提交 `fee5975` 已包含。请在 `chrome://extensions` 重新加载该目录并核对路径和版本。
2. 使用真实确认简历执行蔚来当前申请表，确认所在地点、家乡、期望工作地点均填入且可见。
3. 人工验收前不得点击保存、上传、同意条款或最终提交。
