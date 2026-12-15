# 网易互娱校招简历页：适配器设计

设计日期：2026-12-08；收口日期：2026-12-15
依据：[源码契约与运行时取证](netease-form-source-analysis.md)
目标实现：`extension/src/sites/netease/index.ts`

## 结论

`netease-ant3-v1` 已在真实 Chrome 完成字段级验收：106 个动作写入并回读，0 失败，0 页面错误。剩余 13 个必填项均有明确人工原因，来自既有记录保护、资料无来源或文件上传。附件、证件、手机、邮箱和游戏经历仍不自动处理。

## 一、路由与识别

| 项 | 规则 |
| --- | --- |
| URL | `https://campus.game.163.com/app/sendFlow/1` |
| detect | 同时存在 `#base`、`#education`、`#work`、`#project`、`#practice`、`#major`、`#appendix`，且存在 `input#name` 与 `form#resume_education_form` |
| 不降级 | 命中路由但结构不符时返回 `site_structure_mismatch` |
| platform | 新增 `netease` |
| parser | `netease-ant3-v1` |
| 控件体系 | Umi + React + Ant Design 3 + 自研生日/学校/公司/竞赛控件 |

## 二、采集

| 对象 | 规则 |
| --- | --- |
| 区块 | 按锚点 `#base/#education/#work/#project/#practice/#game/#major/#appendix` 采集 |
| 记录 | 直接记录取 `form > .u-wraps`；实践和技能按 `.u-subtitle` 后续的 `.u-wraps` 分组 |
| 字段 | `fieldId=netease:{groupId}:{recordIndex}:{key}`；标签取 `.ant-form-item-label` 或适配器字段表 |
| 值 | 快照不保存用户值，只记录 `occupied` 和 `evidence.controlSignals` |
| 选择控件 | Ant 3 选中值从 `.ant-select-selection-selected-value[title]` 或 `.ant-select-selection__choice` 读取，不读搜索 input |
| 日期 | 日控件读 `.ant-calendar-picker-input`；月范围读开始 input 与 `.hitherto-input` |
| 级联 | 读 `.ant-cascader-picker-label` |
| 结构 | 每个可新增分组声明 `addButtonId`；新增字段 `semanticRole=add_record` |
| 保护 | 非空记录写入 `netease:existing_record`；已占用字段写入 `netease:existing_value` |

## 三、分组映射

| 页面分组 | Profile 来源 | 目标规则 |
| --- | --- | --- |
| 基础信息 | `basic`、最高教育学校所在地、最高教育毕业时间 | 禁用身份/邮箱/手机/证件字段不写 |
| 教育背景 | `education` | 学历、月份范围、学校搜索、学院、专业、实验室、导师、排名 |
| 工作/实习 | `work + internships` | 按开始时间降序合并；工作性质由来源类型决定；行业无法归类时选「其他」 |
| 项目/活动 | `projects` | 时间、名称、描述 |
| 大赛经历 | `awards` 中竞赛类 | 已知竞赛名写字典；未知竞赛写「其他 + 具体名称」 |
| 学生干部 | `campusActivities` 中干部类 | 学生会/团委/班委/学生干部关键词 |
| 社团经历 | `campusActivities` 中社团类 | 社团/协会/俱乐部关键词 |
| 语言能力 | `languages` | 语种、掌握程度别名收敛 |
| IT 技能 | `certificates` 中 IT/技能类 | 技能名可写，掌握程度无来源则人工 |
| 其他证书 | `certificates` 其余记录 | 证书名可写 |
| 在线作品 | `portfolio` | 名称、链接 |
| 游戏经历 | 无对应 Profile 字段 | 人工补填，不生成事实 |
| 附件 | 本地文件 | 人工上传，不处理 |

## 四、动作状态机

```text
识别页面 -> 采集快照
  -> 保护非空记录与已占用字段
  -> 对缺失记录生成 add_record
  -> 重新采集新增记录
  -> 按记录写入文本 / 单选 / 复选 / 下拉 / 搜索下拉 / 日期 / 月份范围 / 级联
  -> 每个字段写入后重新采集并回读
  -> 失败保持原状并记录 reason
```

关键顺序：

1. 先处理新增记录，再写当前空白记录。
2. 学历先于全日制复选；竞赛名称先于成绩、年份和说明。
3. 每个已确认写入后刷新快照；条件字段出现后由下一次采集或人工补填处理。
4. 不生成 `save_record` 动作，也不点击页面级暂存/提交按钮。
5. 重采后新增但无动作的字段进入人工结果，保留明确 reason，不留为未统计字段。

## 五、写入规则

| 控件 | 写入方式 | 回读 |
| --- | --- | --- |
| 文本/文本域 | 原生 setter + `input/change` | `input.value` |
| Ant Select | 点击选择器，搜索时输入目标文本；精确候选唯一时优先，否则才比较中英前缀候选 | selected title/text |
| 学校搜索 | 输入学校全名，等待远程候选；精确项唯一时不把双语前缀项算作歧义 | selected title |
| 公司搜索 | 输入公司名，优先字典候选；字典外接受页面生成的同名候选 | selected title |
| Radio | 点击唯一文案匹配项 | checked 文案 |
| Checkbox | 仅在解析出明确事实时切换 | `input.checked` |
| 日精度 | 打开日期面板，在面板输入 `YYYY-MM-DD` 并回车 | picker input |
| 月精度 | 点击 `td[role=gridcell]`；月份支持「一月」文案；跨十年先点边缘单元格翻页 | `YYYY-MM` |
| 至今 | 点击 `.hitherto-input` 内部 input 打开面板，再点 footer「至今」 | `.hitherto-input` 显示「至今」 |
| 级联 | 逐级点击唯一区域文案 | cascader label |
| 竞赛 | 字典候选；未知竞赛写「其他」并在同动作附带用户原始奖项名称 | 大赛名称回读 |

## 六、失败作用域

| 作用域 | 失败 | 处理 |
| --- | --- | --- |
| 字段 | 候选缺失、歧义、回读不一致 | 保持原值，记录 `failed` |
| 记录 | 当前记录已有内容 | 整条保护，后续字段 `existing_record_preserved` |
| 记录组 | 单条必填缺失 | 不阻断其他独立记录组 |
| 结构 | 新增后计数未增长 | `record_count_unchanged`，停止该组 |
| 页面 | 路由命中但结构不符 | `site_structure_mismatch`，不降级 |
| 弹层 | 打开失败或关闭失败 | `popup_not_opened` / `popup_not_closed` |

硬禁止：证件号、邮箱、手机号、照片、简历附件、其他附件、暂存、下一步、确认投递。

## 七、Fixture 场景

1. Ant 3 基础字段：文本、字典下拉、单选、日日期、级联。
2. 教育新增：空组新增后出现月份范围、学校搜索和排名。
3. 工作新增：月范围、至今、公司自由输入、工作性质。
4. 项目新增：月份范围与文本回读。
5. 竞赛：字典命中、未知竞赛「其他」回退。
6. 技能：语言双下拉、IT 技能文本、证书文本。
7. 既有值：非空记录保护、已占用字段不覆盖。
8. 日期：中文月份、跨十年边缘年份、结束月份内部 input。
9. 失败：无候选、歧义候选、只读手机号、附件和结构计数未增长。
10. 重采：新增记录的人工字段进入结果且不重复。

## 八、验收结果

1. `extension/test/netease.test.ts` 5 项通过，覆盖上述 Fixture 场景。
2. 真实页面使用扩展 `0.2.24`：106 个动作 `filled/verified`，0 failed，0 页面错误。
3. 页面共识别 119 个 DOM 字段、101 个必填项；13 个必填未填，均有既有记录保护、资料无来源或文件上传原因。
4. 运行时结果 38 个 manual，未统计字段为 0；暂存、下一步、最终投递、上传和删除点击均为 0。
5. 验收使用自动验收工作区的脱敏确认简历，不代表用户其他简历或所有网易岗位均已覆盖。
