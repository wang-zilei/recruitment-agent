# 网易互娱校招投递页：源码契约与运行时 DOM 取证

首次取证：2026-12-08；修复取证：2026-12-15
目标页面：`https://campus.game.163.com/app/sendFlow/1`
页面：网易互娱校招「完善简历」步骤

## 结论

1. 页面是 Umi/React + Ant Design 3 长表单，但业务状态由多个独立 `Form` 聚合，最后通过 `saveResumeInfo` 或 `saveResumeValidate` 一次性提交。
2. 页面只有整页「暂存 / 下一步 / 确认投递」，没有单条经历保存。自动填写不得点击「暂存」「下一步」或「确认投递」。
3. 日期精度必须按控件区分：出生日期和预计毕业时间为日；教育、工作、项目、实践为月；竞赛获奖为年。
4. 学校、公司、国籍、学历、排名、工作性质、公司类型、竞赛、语言、掌握程度和游戏字段均有独立值域或搜索协议，不能只按文本写入。
5. 当前岗位会渲染游戏经历和专业技能区块；非互娱岗位可能隐藏游戏经历，页面标题编号会变化。适配器按 DOM 区块标题识别，不按固定序号判断能力。
6. Ant Design 3 的月份和年份点击事件都挂在 `td[role=gridcell]`；跨十年的边缘年份单元格只翻页，不会选中该年份。

## 一、加载与数据契约

页面主业务代码：

| 文件 | 作用 |
| --- | --- |
| `router__dispatchers__SendFlow.async.js` | 投递步骤路由 |
| `4017.async.js` | 表单组件、字段定义、区块结构 |
| `4628.async.js` | 字段值转换、保存 payload、校验逻辑 |
| `1077.async.js` | 招聘接口定义 |

主流程数据键：

| 数据键 | 结构 | 说明 |
| --- | --- | --- |
| `resumeBase` | 对象 | 姓名、国籍、证件、出生日期、性别、邮箱、手机、微信、学校所在地、家庭所在地、预计毕业时间、照片 |
| `resumeEducationList` | 数组 | 教育经历，日期提交为 `YYYY-MM` |
| `resumeJobList` | 数组 | 工作/实习经历，日期提交为 `YYYY-MM` |
| `resumeProjectList` | 数组 | 项目/活动经历，日期提交为 `YYYY-MM` |
| `resumePractice` | 对象 | `contestList`、`cadreList`、`clubList` 三组实践经历 |
| `resumeGameExperienceList` | 数组 | 游戏品类、游戏名称、游戏时长、游玩程度 |
| `resumeSkill` | 对象 | `languageList`、`itList`、`otherSkillList` |
| `resumeAppendix` | 对象 | 简历、其他附件、在线作品链接 |

保存路径：

| 动作 | 接口 | 边界 |
| --- | --- | --- |
| 暂存 | `saveResumeInfo` | 会做整页校验并写服务端，自动填写禁用 |
| 下一步 | `saveResumeValidate` | 会做整页校验并进入下一阶段，自动填写禁用 |
| 最终投递 | `saveApplyInfo` / 互娱 apply 接口 | 永久禁止 |

## 二、页面区块

真实 DOM 的 8 个锚点：

| 锚点 | 区块 | Form id |
| --- | --- | --- |
| `#base` | 个人信息（必填） | 无 |
| `#education` | 教育背景（必填） | `resume_education_form` |
| `#work` | 工作/实习经历 | `resume_work_form` |
| `#project` | 项目/活动经历 | `resume_project_form` |
| `#practice` | 实践经历 | `resume_practice_form` |
| `#game` | 游戏经历 | `resume_game_form` |
| `#major` | 专业技能 | 无 |
| `#appendix` | 作品附件 | 无 |

所有记录通过 `.u-wraps` 表示。多记录区块的最后一个 `.u-wraps` 内显示新增图标；无记录时区块底部显示「添加…」入口。删除通过 `.anticon-close-circle` 打开 `ant-popover`，确认文案为「确认删除该段信息吗？」。

## 三、基础信息字段

运行时控件与回读位置：

| 字段 | DOM / 控件 | 值来源与回读 |
| --- | --- | --- |
| 姓名 | `input#name` | `input.value` |
| 国籍 | `div#nationality` 内 Ant Select，`showSearch` | `.ant-select-selection-selected-value[title]`；值是字典 id |
| 证件信息 | 证件类型 Select + `input#idCard`，当前登录态禁用 | 只读，禁止写入 |
| 出生日期 | `span#birthDate.ant-calendar-picker` | 日精度；picker input value |
| 性别 | Ant Radio，提交值 `0=男`、`1=女` | `.ant-radio-wrapper-checked` 文案 |
| 邮箱 | `input#email`，当前登录态禁用 | 只读；更换会同步登录信息 |
| 手机号码 | `input#mobile`，当前登录态禁用 | 只读；更换会进入验证码流程 |
| 微信号 | `input#wechat` | `input.value` |
| 学校所在地 | `#schoolCityCode` Ant Cascader | `.ant-cascader-picker-label` |
| 家庭所在地 | `#hometownCityCode` Ant Cascader | `.ant-cascader-picker-label` |
| 预计毕业时间 | `#graduateDate` Ant DatePicker | 日精度；校验会请求岗位毕业届次 |
| 照片 | `input#avatar[type=file]` | 文件上传，禁止自动处理 |

## 四、教育、工作、项目与日期

### 教育背景

| 字段 | DOM / 值域 | 精度或依赖 |
| --- | --- | --- |
| 学历 | `resume_education_form_degree[n]`；`EDUCATION` 字典：博士、MBA、硕士、本科、大专、其他 | 对象 `{degreeId,isMinor,fullTimeFlag}` |
| 时间 | `resume_education_form_time[n]` | 两个 MonthPicker；提交 `startDate`、`endDate` 为 `YYYY-MM` |
| 学校 | `resume_education_form_schoolId[n]`，远程搜索 | `GET /api/campuspc/dictionary/university?name=`；选中保存学校 id |
| 所在学院、专业 | `academyName[n]`、`majorName[n]` | 文本，100 字 |
| 实验室、导师 | `labName[n]`、`mentorName[n]` | 互娱技术/游戏类岗位会变为必填 |
| 班级排名 | `CLASS_RANK`：前5%、前10%、前20%、其他 | 单选项 |
| 荣誉奖项 | `honoraryAward[n]` | 文本，1000 字 |

### 工作/实习经历

| 字段 | DOM / 值域 | 精度或依赖 |
| --- | --- | --- |
| 工作时间 | `resume_work_form_time[n]` | 月精度；支持「至今」 |
| 工作性质 | `WORK_PROPERTY`：全职、兼职、实习、创业 | 单选项 |
| 公司名称 | `resume_work_form_companyName[n]`，可搜索、可自由输入 | `INTERNSHIP_COMPANY` 字典外会生成同名候选 |
| 公司类型 | `CAMPUS_RESUME_JOB_COMPANY_TYPE`：游戏、软件和信息技术、咨询、科研、金融、其他 | 单选项 |
| 所在部门、岗位名称、工作职责 | `departmentName[n]`、`positionName[n]`、`duty[n]` | 文本/文本域 |

### 项目/活动经历

字段为项目时间、项目名称、项目描述。时间为月精度，支持「至今」。

## 五、实践、技能与附件

### 大赛经历

`resume_practice_form_contest[n]` 是复合控件：

1. `COMPETITION` 字典选择大赛名称，共 20 项，含「其他」。
2. 非「其他」时显示「大赛成绩」下拉和「获奖时间」年份选择。
3. 选择「其他」时改为 1000 字文本域，填写具体竞赛经历。

### 学生干部与社团经历

两组都使用实践 Form，但字段不同：

| 组 | 字段 |
| --- | --- |
| 学生干部经历 | `time`、`positionName`、`duty` |
| 社团经历 | `schoolClubTime`、`clubName`、`clubPosition` |

### 专业技能

| 组 | 字段 |
| --- | --- |
| 语言能力 | `languageId`、`languageLevel`；语言字典 10 项，掌握程度为一般/良好/熟练/精通 |
| IT 技能 | `skillName`、`skillLevel` |
| 其他技能/证书 | `ohterSkillName` |

### 作品附件

| 字段 | 边界 |
| --- | --- |
| 简历 / 其他附件 | 文件上传，禁止自动处理 |
| 在线作品/博客名称、链接 | 可写，支持多条 |

## 六、运行时状态证据

2026-12-08 在用户已登录的真实页面完成只读或非持久化操作，未点击暂存、下一步或最终投递。

| 状态 | 取得方式 | 结论 |
| --- | --- | --- |
| 已保存/编辑态 | 直接加载当前页面 | 教育 2 条、工作 4 条、实践 1 组；控件值真实存在 |
| 空新增态 | 点击「添加项目/活动经历」 | 生成 1 条项目空记录，字段为项目时间、项目名称、项目描述 |
| 必填校验失败态 | 在空项目记录存在时点击「下一步」 | 页面停在当前步骤，`.ant-form-item-control.has-error` 渲染错误，未进入网络保存 |
| 删除确认态 | 点击空项目记录的删除图标 | `ant-popover-placement-top`，含取消/确定；取消后记录保留 |
| 国籍/学历/排名下拉 | 点击对应 Select | 下拉挂在页面浮层，Ant 3 `role=option` 项，选中状态在 `aria-selected` |
| 学校搜索 | 输入「大学」 | 触发远程搜索，返回 200 个候选；选中值回写在 `selection-selected-value[title]` |
| 公司搜索 | 输入字典外公司名 | 下拉生成同名候选，可提交自由公司名 |
| 月范围日期 | 打开教育开始与工作结束面板 | MonthPicker；工作结束面板 footer 有「至今」 |
| 出生日期 | 打开出生日期面板 | 日 DatePicker，年份面板与月/日面板可切换 |
| 所在地级联 | 打开学校所在地 | Ant Cascader，可展开省/市菜单 |

原始脚本和脱敏 DOM 片段保存在本地 `.local/netease-evidence/2026-12-08/` 与 `.local/netease-evidence/2026-12-15/`，不进入仓库。

## 七、2026-12-15 修复取证

真实页面首轮自动验收暴露日期、重规划和搜索候选问题。源码与运行时证据如下。

| 问题 | 真实证据 | 修复边界 |
| --- | --- | --- |
| 月份候选找不到 | 月份文案为「一月」至「十二月」，不是「1月」至「12月」 | 同时支持中文月份和数字月份 |
| 跨十年年份失败 | 年份单元格事件在 `td`；`last-decade-cell` / `next-decade-cell` 只翻页 | 只点击当前十年内单元格，边缘单元格用于导航 |
| 结束月份打不开 | 「至今」输入框的 `onClick` 在内部 `input`，外层 `.hitherto-input` 只是包装 | 始终点击内部 input |
| 学校候选误判歧义 | 同一学校可同时返回精确项和中英前缀项 | 精确项唯一时优先，不把前缀项算作歧义 |
| 首次写入后停止规划 | 每字段写入后重采，空白记录变成非空；计划阶段看不到 root 的可写记录集合 | 按快照时间保留本轮可写记录键 |
| 公司类型留空 | 页面固定 6 类并含「其他」，资料行业无法归类时没有动作 | 非空行业无法归类时选择「其他」 |

运行时新增字段的人工原因也会进入结果。原因是重采前快照里不存在这些字段，原逻辑只在首次计划时登记人工字段。

## 八、实现边界

1. 专用路由只匹配 `https://campus.game.163.com/app/sendFlow/1`；结构不匹配时返回站点结构错误，不降级到通用层。
2. `idCard`、`email`、`mobile`、附件上传和提交链路硬禁用。
3. 新增记录只点击 `.anticon-plus-circle` 或明确的「添加…」入口，禁止点击删除确认。
4. 已有非空记录默认整条保护；只填写空白记录或由适配器新增加的记录。
5. 不点击「暂存」「下一步」「确认投递」；字段写入后只做本地回读。
