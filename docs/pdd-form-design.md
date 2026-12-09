# 拼多多简历页专用适配器设计（pdd-rocket-v1）

## 一句话结论

拼多多必须实现「记录级保存」，且教育/语言记录存在 Web 简历无法提供的必填字段；因此适配器按「能填尽填、必填全解才保存、保存失败即停该组」执行，绝不为了凑成功率伪造事实或强行保存。

## 1. 设计门禁核对

| 门禁项 | 状态 | 依据 |
| --- | --- | --- |
| 源码字段/值域/校验契约 | 完成 | `docs/pdd-form-source-analysis.md` |
| 全状态 DOM 表 | 完成 | `docs/pdd-site-evidence.md`（初始/编辑/新增/校验失败/已保存/门控/删除） |
| 字段映射表 | 见 §3 | |
| 动作状态机 | 见 §4 | |
| 失败作用域矩阵 | 见 §5 | |
| Fixture 场景清单 | 见 §7 | |

## 2. 范围与硬禁止

**做**：识别、采集、映射、写入、逐字段回读、记录级保存、增栏。

**不做（硬禁止）**：

| 动作 | 原因 |
| --- | --- |
| 任何文件上传（照片/简历/作品/证书附件/语言证书） | 项目规则禁止上传 |
| 语言门控 `hasOtherLanguageSkill` 切换 | 会写库并可能清空已填语言，属于记录外副作用 |
| 删除已有记录 | 只允许用户操作 |
| 记录「取消」以外的回滚 | 取消已验证不会留脏数据，但仅用于放弃本轮新增 |
| 个人信息中的手机号 | 页面 disabled，写不进去 |
| 任何投递/提交 | 页面不存在该动作 |

## 3. 字段映射表

### 3.1 基本信息（`#basic`，单记录）

| 页面字段 | Web 路径 | 变换 | 缺失时 |
| --- | --- | --- | --- |
| 姓名 | `basic.fullName` | — | manual `missing_confirmed_fact` |
| 性别 | `basic.gender` | 男/女精确 | manual |
| 民族 | `basic.ethnicity` | 补「族」后缀精确匹配 | manual |
| 出生年月 | `basic.birthDate` | 降到月 `YYYY-MM` | 日期精度不足 → manual |
| 手机号码 | — | 页面 disabled | manual `not_editable` |
| 证件类型 | `basic.idType` | 别名表 | manual |
| 证件号码 | `basic.idNumber` | — | manual |
| 毕业学校 | 最高学历记录的 `education.school` | 远程候选精确点选 | manual `page_option_not_found` |
| 毕业学院 | 最高学历记录的 `education.college` | — | manual |
| 毕业学校专业 | 最高学历记录的 `education.major` | — | manual |
| 最高学历 | 最高学历记录的 `education.level` | 学历别名 | manual |
| 奖学金类型 | — | Web 无来源 | manual `no_profile_source` |
| 邮箱 | `basic.email` | — | manual |
| 微信号 | `basic.wechat` | — | manual |
| 现家庭住址 | `basic.currentLocation` | 省 + 区/县两级精确 | manual |
| 评奖评优/竞赛获奖 | `awards[]` | 派生：名称拼接 | 无奖项 → manual |
| 发表论文情况 | `papers[]` | 派生：标题拼接 |无论文 → manual |
| 照片 | — | 上传 | manual `file_metadata_local_only` |

「最高学历记录」= `education` 中 `isHighestDegree` 为是的那条；没有标记时取时间最晚的一条。

### 3.2 教育经历（`#education`，记录组）

| 页面字段 | Web 字段 | 变换 | 备注 |
| --- | --- | --- | --- |
| 开始年月 | `education.start` | 降到月 | |
| 毕业年月 | `education.end` | 降到月 | 必须 ≥ 开始 |
| 学校名称 | `education.school` | 远程候选精确点选 | 候选缺失 → manual |
| 学历 | `education.level` | 读页面实时选项后精确匹配 | 值域随学校变化 |
| 专业名称 | `education.major` | — | |
| 成绩排名 | `education.classRanking` / `majorRanking` | `前10%→top10%` 等别名 | |
| 学院 | `education.college` | — | |
| 实验室 | — | Web 无独立事实 | manual `no_profile_source` |
| 学历类型 | `education.studyMode` | 全日制统招→统招全日制 等别名 | |
| 是否保研 | — | Web 无来源 | manual，**阻断保存** |
| 是否专转本等 | — | Web 无来源 | manual，**阻断保存** |
| 是否有出境记录 | — | Web 无来源 | manual，**阻断保存** |
| 是否线下授课 | — | Web 无来源 | manual，**阻断保存** |
| 线下授课累计时长 | — | Web 无来源 | manual，**阻断保存** |

### 3.3 语言能力（`#language`，记录组）

| 页面字段 | Web 字段 | 变换 | 备注 |
| --- | --- | --- | --- |
| 语种 | `languages.name` | 页面实时选项精确匹配 | 排除已用语种 |
| 等级自评 | `languages.proficiency` | 6 档别名 | |
| 相关证书 | `languages.certificate` | 多选，按 label 精确 | |
| 笔译经验 | — | Web 无来源 | manual，**阻断保存** |
| 口译经验 | — | Web 无来源 | manual，**阻断保存** |
| 留学/生活经验 | — | Web 无来源 | manual，**阻断保存** |
| 证书附件 | — | 上传 | manual `file_metadata_local_only` |

### 3.4 其他区块

| 区块 | 处理 |
| --- | --- |
| 个人证书 | 附件必填且禁止上传 → **不新增记录**，已有记录整条保护 |
| 社交账号 | Web 无平台/账号事实 → **不新增记录**，已有记录整条保护 |
| 自我评价 | `selfEvaluation` → `selfAssessment`；为空则不新增 |
| 简历 / 作品上传 | 上传，禁止 |

## 4. 动作状态机

```
capture ──> plan ──> [基本信息: 填写 → 全部必填已解 → save_record(basic)]
                │
                └─> [教育: add_record → 填写 → 必填全解? ─是→ save_record → 下一条
                                              └─否→ 不保存、不再新增，字段标 manual]
                └─> [语言: 门控为「是」→ add_record → 填写 → 必填全解? 同上]
                └─> [自我评价: 无值 → add_record → 填写 → save_record]
```

执行规则：

1. `add_record` 成功判据是记录数增长，不是点击成功。
2. `save_record` 只点当前记录自己的「保存」，点击前校验本记录必填与错误态，点击后等待记录回到展示态（出现 `guid` 且编辑控件消失）。
3. 任何记录停在编辑态时，不再对该组发 `add_record`。
4. 单条记录放弃时点「取消」，取消会移除未保存记录。
5. 保存前若存在 `.ant-form-explain` / `.ant-form-item-has-error`，直接判 `record_required_fields_unresolved`，不点击保存。

## 5. 失败作用域矩阵

| 失败类型 | 作用域 | 行为 |
| --- | --- | --- |
| 单字段候选缺失 | 字段 | 该字段 manual，其余字段继续 |
| 单字段写入/回读失败 | 字段 | 失败字段保持原状，其他字段继续 |
| 必填字段无来源 | 记录 | 记录不保存，**同组不再新增** |
| `save_record` 校验失败 | 记录组 | 阻断当前组，其他区块继续 |
| `add_record` 失败 | 记录组 | 阻断当前组 |
| 残留弹层无法关闭 | 字段 | 先收弹层；仍失败则该字段 failed |
| 路由变化 / 结构丢失 | 整页 | 整轮停止 |

与平安的差异：平安允许「工作保存失败但教育继续」，拼多多**同组内必须串行**，因为页面在有编辑态记录时拒绝新增。

## 6. 回读契约

| 状态 | 回读方式 |
| --- | --- |
| 编辑态文本 | `input.value` / `textarea.value` |
| 编辑态 antd select | `.ant-select-selection-selected-value` 的 `title` 或文本 |
| 编辑态 rocket-select 单选 | `.rocket-select-selection-item` 的 `title`，否则首个内层 div 文本 |
| 编辑态 rocket-select 多选 | `.rocket-select-selection-overflow .rocket-select-selection-item[title]` 集合 |
| 编辑态 cascader | `.ant-select-selection-selected-value[title]`（`省/区` 全路径） |
| 编辑态 month picker | `input.ant-calendar-picker-input.value` |
| 展示态 | 字段行 `displaycontent` 属性优先，其次 `.ant-form-item-children` 文本 |

回读一律重新解析 DOM，不复用写入前的节点。

## 7. 脱敏 Fixture 场景

`fixtures/pdd/application.html` 是可交互 Fixture：复现真实结构，并实现下拉/级联/月历/单选的真实打开与选中行为，以及增栏、保存、取消的状态机。覆盖：

1. 初始态：基本信息展示 + 四个空记录组 + 自我评价添加按钮 + 隐藏表单。
2. 基本信息编辑态：17 个字段行，手机号 disabled，两套行结构（antd / rocket）。
3. 教育记录编辑态：月历、远程学校下拉、动态学历、三个条件字段。
4. 校验失败态：`.ant-form-explain` 与错误行。
5. 已保存展示态：`guid` span + `displaycontent` + 删除/编辑按钮。
6. 增栏按钮与删除 Popconfirm。
7. 隐藏的自我评价表单（用于验证不会被误判为记录）。

Fixture 只验证结构与控件行为，**不能替代真实页面验收**。

执行级回归覆盖：进入编辑态 → 文本/单选/antd 下拉/远程搜索下拉/级联/月历逐控件写入 → 保存 → 展示态 `displaycontent` 回读；教育记录覆盖新增 → 写入 → 保存 → 展示态与 guid。

## 8. 验收口径

| 级别 | 要求 | 可否宣称实站可用 |
| --- | --- | --- |
| A 脱敏 Fixture | 结构 + 控件行为 + 回读 | 否 |
| B 真实页面 | 用户真实确认简历 + 已有值 + 多记录 + 保存 | 是 |

B 级必须给出 `filled / manual / failed` 数字，并覆盖：已有值保留、必填无来源时的不保存行为、保存后新增、弹层关闭、上传与门控零触碰。
