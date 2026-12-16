# 小红书校招投递页专用适配取证（2026-12-16）

目标页：`https://job.xiaohongshu.com/campus/position/22065/apply`

本文记录真实登录态页面的源码、运行时 DOM、动作状态机和失败边界。原始公开 bundle 与脱敏 DOM 摘要只保存在 `.local/xiaohongshu-evidence/`，不提交仓库，也不保存真实候选人输入值。

## 1. 源码字段、值域与校验契约

结论：目标页是 Vue + Ant Design Vue 4 的投递表单，路由组件为 `7263.bd1f416.chunk.js` 的模块 `27263`。页面没有记录级保存或自动保存；唯一持久化写动作是最终提交 `POST /websiterecruit/apply/apply`，因此适配器只能填写字段和点击增栏，不能保存或提交。

### 1.1 路由与数据流

| 项目 | 证据 | 约束 |
| --- | --- | --- |
| 路由 | `main.78840e4.js` 路由表：`/campus/position/:id/apply` 加载模块 `27263`（本地格式化索引 33225–33241） | 当前适配范围只注册目标路由；其它岗位路径不冒充已支持 |
| 页面数据 | 模块 `27263` `fetchApplyInfo`：`POST /websiterecruit/apply/getApplyHistory` | 首次投递返回空对象；已有投递时 `delivered=true` |
| 表单模型 | 模块 `27263` `Ae()`：`resumeVo` 包含 `resumeEducationInfo`、`resumeEmploymentInfo`、`resumePaperInfo`、`resumeAwardInfo`、`resumePatentInfo`、`certificates` | `resumePaperInfo` 不是竞赛奖项；奖项组件的 DOM id 误用了 `resumePaperInfo`，只能按真实 DOM/分区定位 |
| 预填锁 | 模块 `27263` `v()`：`candidateItems` 的姓名、性别、手机、邮箱、证件类型、证件号可写入并加入 `lockedFields` | 锁定/禁用字段保持原值，不覆盖 |
| 枚举 | 运行时 `POST /websiterecruit/common/findEnumList` 返回 16 组枚举；`POST /websiterecruit/common/getWorkplaceIntentionEnum` 返回目标岗位工作城市 `{1100:"北京市",3100:"上海市"}` | 选项以页面运行时 DOM/接口为准，不能把其它岗位候选写死 |
| 唯一写动作 | 模块 `27263` `ya` 的 `submit()` 调用 `POST /websiterecruit/apply/apply`（本地格式化索引 14401–14695）；`uploadResumeV2` 仅为附件上传 | 两者均禁止执行 |
| 自动保存 | 只改表单字段并等待 1.2 秒，没有 `/websiterecruit/` 请求；点击增栏也没有网络请求 | 填写值只存在页面内存，刷新即恢复 |

### 1.2 目标页字段契约

以下字段均为 `school_recruit` + `non_tech` 目标页实际渲染值；`*` 为页面 `ant-form-item-required`。

| 分区 | 页面字段 | DOM 控件与真实值位置 | 必填/校验 | 值域或格式 | 源码定位 |
| --- | --- | --- | --- | --- | --- |
| 申请信息 | 职位 | 只读圆角展示框，无输入 | 非输入项 | 当前岗位名称 | `Wr` / `qn`，7263#7291、10490 |
| 申请信息 | 意向工作城市 | `.ant-select-multiple`；已选值在 `.ant-select-selection-item` 的 `title`/文本 | 必填 | 目标岗位 2 个候选：北京市、上海市 | `zt`，7263#4439；`getWorkplaceIntentionEnum` |
| 申请信息 | 推荐码 | `input#form_item_referralCode` | 选填；非空校验 | 为空跳过；非空调用推荐码校验，失败文案“此推荐码无效，请核对是否正确” | `Bt`，7263#4281–4420 |
| 基础信息 | 姓名 | `input#form_item_name` | 必填 | `maxLength=100` | `dr`，7263#4984–5370 |
| 基础信息 | 证件号码（用于实名认证） | 左侧 `.ant-select`（证件类型）+ 右侧 `input#form_item_certificateNo` | 必填 | 身份证：`^\d{17}[\dX]$`（忽略大小写）；其它类型：`^[a-z0-9]+$`；错误文案见源码 | `dr`，7263#5106–5260 |
| 基础信息 | 性别 | `.ant-select`，文本 `男`/`女` | 必填 | `男`、`女` | `dr`，7263#5230–5270 |
| 基础信息 | 出生年月 | `.ant-picker`，内部只读输入；月份面板 `YYYY-MM` | 必填 | `YYYY-MM` | `dr`，7263#5064–5080 |
| 基础信息 | 手机号 | 区号 `.ant-select` + 号码 `input`；实测账号预填且 `disabled=true` | 必填；页面禁用 | 不写；保留原值并列为人工字段 | `cr`，7263#4893–4980 |
| 基础信息 | 邮箱 | `input#form_item_email` | 必填 | 文本 | `dr`，7263#5348–5370 |
| 教育经历 | 起止时间 | 两个 `.ant-picker`，placeholder `入学时间`/`毕业时间`，共用 `form_item_resumeVo_resumeEducationInfo_{i}_startDate` | 必填；需同时有起止且结束晚于开始（同月也拒绝） | `YYYY-MM` × 2 | `hr`，7263#5844–6200 |
| 教育经历 | 学历 | `.ant-select` | 必填 | `ResumeDegreeEnum`：高中、中专、大专、本科、硕士研究生、博士研究生 | `hr`，7263#6010–6035 |
| 教育经历 | 学校 | `input`，placeholder `请输入学校全称` | 必填 | `maxLength=100` | `hr`，7263#6036–6060 |
| 教育经历 | 学校所在城市 | `input`，placeholder `请输入` | 必填 | `maxLength=100` | `hr`，7263#6061–6085 |
| 教育经历 | 院系 | `input` | 必填 | `maxLength=100` | `hr`，7263#6086–6110 |
| 教育经历 | 专业 | `input` | 必填 | `maxLength=100` | `hr`，7263#6111–6135 |
| 教育经历 | 成绩排名 | `.ant-select` | 选填 | `ScoreRankEnum`：TOP5%、TOP10%、TOP20%、TOP25%、TOP50%、其他 | `hr`，7263#6136–6165 |
| 教育经历 | 导师/实验室/研究方向 | 三个 `input` | 选填 | 均 `maxLength=100` | `hr`，7263#6166–6250 |
| 工作/实习经历 | 起止时间 | 两个 `.ant-picker` + `input[type=checkbox]`（文案“至今”） | 必填；结束晚于开始；勾选“至今”后结束输入禁用；全页至多一条记录可“至今” | `YYYY-MM` 或 `至今` | `xr`，7263#6690–7070 |
| 工作/实习经历 | 公司/部门/职位 | 三个 `input` | 必填 | 均 `maxLength=100` | `xr`，7263#6919–6993 |
| 工作/实习经历 | 工作性质 | 枚举下拉 `.ant-select` | 必填 | `ResumeNatureEnum`：全职、实习、其他 | `xr`，7263#6994–7019 |
| 工作/实习经历 | 工作描述 | `textarea` | 必填 | `maxLength=1500` | `xr`，7263#7020–7060 |
| 竞赛/奖项 | 竞赛/奖项名称 | `.ant-select-auto-complete`；真实文本在 `input.value` | 选填 | `AwardNameEnum` 23 项，无“其他”；可输入过滤后点候选 | `ur`，7263#4708–4880 |
| 竞赛/奖项 | 获奖名次 | `.ant-select-auto-complete`；真实文本在 `input.value` | 选填 | 依赖奖项：仅 ICPC/CCPC 有金/银/铜；KDD 有最佳论文奖/新星奖/创新奖；CCSP、全国大学生信息安全竞赛有一/二/三等奖；其余候选为空 | `ur`，7263#4708–4880 |
| 竞赛/奖项 | 获奖时间 | `.ant-picker` | 选填 | `YYYY-MM` | `ur`，7263#4822–4854 |
| 竞赛/奖项 | 获奖情况描述/链接 | `textarea` | 选填 | `maxLength=1500` | `ur`，7263#4855–4890 |
| 作品/其他附件 | Github 链接 | `textarea#form_item_workLink` | 选填 | `maxLength=1500`，多链接换行输入 | `Wn`，7263#10366–10490 |
| 作品/其他附件 | Github 星级 | `.ant-input-number` 内 `input.ant-input-number-input` | 选填 | 数值输入；无简历字段来源 | `Wn`，7263#10366–10490 |
| 作品/其他附件 | 上传附件 | 隐藏 `input[type=file]` + 虚线拖拽区 | 选填；禁止自动上传 | 支持 zip/rar/pdf/doc/docx/ppt/png/jpg/jpeg，最大 200M | `Ln`，7263#9325–9450 |
| 是否服从调剂 | 是否服从调剂 | `.ant-radio-group#form_item_allowAdjustment`，标签在分区标题，表单标签为空 | 选填；用户本人选择 | `是，服从调剂` / `否，不调剂`；初始默认 `true` | `Ft`，7263#3339–3420；`Ae()` 默认 `allowAdjustment ?? true` |
| 简历区 | 上传简历 | 左侧拖拽区，隐藏 `input[type=file]` | 提交前置条件，页面不标星；禁止上传 | 文件类型/大小由页面提示；不读不写文件 | `An`/`Ln`，7263#12977–14000 |

补充：`direction === non_tech` 时，源码隐藏论文、证书、专利三个分区（`qn`，7263#10690–10930）；目标页运行时也确认未渲染。`SelfVideoPositionEnum` 只包含“【2027校招】商业培训生 RED Business Trainee”，目标岗位不渲染自我介绍视频；如未来出现 `selfVideoInfo`，按文件上传禁止处理。

### 1.3 枚举快照（运行时接口）

| 枚举 | 运行时值域 |
| --- | --- |
| `ResumeDegreeEnum` | 高中、中专、大专、本科、硕士研究生、博士研究生 |
| `ScoreRankEnum` | TOP5%、TOP10%、TOP20%、TOP25%、TOP50%、其他 |
| `ResumeNatureEnum` | 全职、实习、其他 |
| `CertificateTypeEnum` | 身份证、港澳台通行证、护照 |
| `AwardNameEnum` | 23 项具体竞赛/奖学金，无“其他”；只有 ICPC/CCPC、KDD、CCSP、全国大学生信息安全竞赛配置了名次候选 |
| `AreaCodeEnum` | 手机号区号；目标页手机号区号禁用，不写 |
| `getWorkplaceIntentionEnum`（目标岗位） | `1100=北京市`、`3100=上海市` |

### 1.4 Web 确认简历到页面字段的映射设计

| 页面字段 | 唯一资料来源 | 变换/拒绝规则 |
| --- | --- | --- |
| 意向工作城市 | `basic.targetLocations` | 按分隔符拆分，与页面候选做精确/城市后缀归一匹配；至少一个命中才写，未命中的意向不编造；全部未命中列出人工 |
| 姓名、邮箱、证件号 | `basic.fullName`、`basic.email`、`basic.idNumber` | 原值写入；身份证号先过页面格式规则，格式不符不写 |
| 证件类型 | `basic.idType` | 字段级别名：居民身份证/身份证→身份证，港澳台通行证→港澳台通行证，护照→护照；不模糊猜测 |
| 性别 | `basic.gender` | 只接受男/女及“男性/女性”同义收敛 |
| 出生年月 | `basic.birthDate` | 投影到 `YYYY-MM`；不足月精度时人工 |
| 手机号 | 页面账号预填 | 禁止覆盖；`disabled` 保持原值并人工提示 |
| 教育起止 | `education[].start`/`end` | 投影到 `YYYY-MM`；结束为空/至今/早于或等于开始均不写；`ongoing_not_supported` / `invalid_date_range` |
| 学历 | `education[].level`（兼容旧 `degree`） | 字段级别名映射到 `ResumeDegreeEnum`；未知值人工 |
| 学校/城市/院系/专业 | `education[].school`、`schoolLocation.city`、`college`、`major` | 只取确认值；城市不使用省份替代 |
| 成绩排名 | `education[].classRanking`，缺省时 `majorRanking`/`ranking` | 只做显式档位别名（如“前10%”→TOP10%）；未知或模糊档位不向上猜测 |
| 导师/实验室/研究方向 | `education[].tutorName`/`laboratory`/`researchDirection` | 仅确认值；缺值为人工 |
| 工作/实习起止 | `work[]`/`internships[]` 的 `start`/`end` | 投影到 `YYYY-MM`；`至今/现在/目前/present/current` 才勾选“至今”；空值不推断 |
| 公司/部门/职位/描述 | 对应 `organization`/`department`/`role`/`description` | 逐字段映射，不拼标签、不补造 |
| 工作性质 | 来源数组 | 规则：`work[]`→全职，`internships[]`→实习；仅作为来源数组的确定分类，记录 `source.type=rule` |
| 奖项名称 | `awards[].name` | 只接受 `AwardNameEnum` 精确/字段级别名命中；未知奖项不写自动完成输入框 |
| 获奖名次 | `awards[].level` | 先由已选奖项取得页面候选，再精确匹配；无候选或未命中则留空/人工，不编造 |
| 获奖时间/描述 | `awards[].date`/`description` | 日期投影到 `YYYY-MM`；描述原值，`maxLength=1500` |
| Github 链接 | 明确的 `portfolio[].url`、`projects[].url` 全部链接；其他文本字段中的 `github.com` 链接 | 多个换行拼接；显式链接字段不按域名过滤，其余文本只提取 GitHub 链接 |
| Github 星级/推荐码/附件/调剂 | 无确认 Web 来源 | 不写；分别标记人工；调剂默认值不替用户确认 |

## 2. 全状态 DOM 表

结论：真实登录态目标页实测到初始编辑、新增和校验失败三种运行态；页面已提交后的只读预览态只能由最终提交产生，按安全边界不制造，只记录源码结构并在验收中声明为“源码确认、实站未触发”。

| 状态 | 实测入口 | DOM 结构与信号 | 读写结论 |
| --- | --- | --- | --- |
| 登录缺失 | 未登录访问目标 URL | 跳转 `/login?redirectUrl=...`；页面是手机号/邮箱登录表单，无 `form.ant-form` | 适配器 `detect=false`，不登录、不降级通用层 |
| 初始（未投递编辑态） | 登录后进入目标页，未改字段 | `form.ant-form` 下 8 个直接分区：申请信息、推荐人信息、基础信息、教育经历、工作/实习经历、竞赛/奖项、作品/其他附件、是否服从调剂；共 27 个 `.ant-form-item`。教育 1 条、工作 0 条、奖项 1 条空记录 | 只读采集；手机号为禁用预填；证件类型默认身份证；调剂默认勾选“是，服从调剂” |
| 初始记录结构 | 同上 | 记录组由 `.flex.flex-col.gap-4` 的直接子 `div` 构成，记录块内含 `.ant-form-item`；教育 1 条有 10 项，工作 0 条，奖项 1 条有 4 项 | 记录块按 DOM 顺序编号；不能把整组作为字段 |
| 新增教育经历 | 点击“添加教育经历”一次，等待 0.3s，无网络写请求 | 教育记录块 1→2；新增 id 为 `form_item_resumeVo_resumeEducationInfo_1_{startDate,degree,schoolName,city,collegeName,major,scoreRank,mentor,laboratory,researchDirection}`；记录数 > `min=1` 后出现 2 个无文案删除图标按钮 | 只执行 `add_record`；新增后重新采集、重新规划；绝不点击删除 |
| 新增工作/实习经历 | 点击“添加实习经历”一次，无网络写请求 | 记录块 0→1；6 个 `.ant-form-item`：起止时间（含“至今”复选框）、公司、部门、职位、工作性质、工作描述；id 前缀 `form_item_resumeVo_resumeEmploymentInfo_0_` | 先在页面内存新增，再按新节点填写；不保存 |
| 新增竞赛/奖项 | 点击“添加竞赛/奖项”一次，无网络写请求 | 记录块 1→2；新增 id 为 `form_item_resumeVo_resumePaperInfo_1_{name,rank,time,remark}`。注意 DOM id 名称是 `resumePaperInfo`，不是 `resumeAwardInfo` | 用分区 + 记录块 + 标签定位，不依赖 `resumeAwardInfo` id |
| 校验失败 | 将必填输入/下拉失焦，未点击提交 | 列表项获得 `.ant-form-item-has-error.ant-form-item-with-help`；错误节点 `div[role="alert"].ant-form-item-explain-error`；实测文案如“请输入证件号码”“请输入性别”“请输入学历”；有效输入失焦可出现 `.ant-form-item-has-success` | 任何字段写入前/后检查错误节点；写入失败保持原值 |
| 已保存/投递成功只读预览 | 不允许通过真实提交制造；源码 `delivered=true` 且不可编辑时进入 `pageMode=preview` | 源码 `Bn`（7263#9694）渲染“投递成功”、只读简历区块和底部“完善投递信息”按钮；不渲染可填写 `form.ant-form` | 适配器不写；真实页未提交，故不宣称该态运行实测 |
| 已保存后再编辑（条件态） | 已有记录且 `adaptable=true` 且带 `pageMode=editing` 时，源码进入编辑分支 | 与初始编辑使用同一套 `dr/hr/xr/ur/Wn/qn` 组件；已有记录按记录保护 | 当前账号目标岗位无已投递记录，未实测；实现按已有记录保护处理 |

### 2.1 控件与弹层归属（运行时实测）

| 控件 | 真实值位置/交互 | 弹层归属与关闭信号 |
| --- | --- | --- |
| 普通 Ant Select（性别、学历、成绩排名、证件类型、工作性质） | `.ant-select-selection-item` 的 `title`/文本；无选中时是 `.ant-select-selection-placeholder` | `getSelectLikeProps` 把下拉挂到当前 `.ant-select` 内（实测祖先链到 `.ant-form-item`）；点击选项后自动关闭；合成 `Escape` 实测不稳定，统一用点击非交互页标题区关闭 |
| 意向工作城市（多选 TreeSelect） | 已选值是多个 `.ant-select-selection-item` 的 `title`；`input` 的 `aria-controls` / `aria-owns` 指向 listbox id | 下拉挂在 `body`；点选一个选项后仍保持打开，必须逐项点击后点外部关闭；不能只看最近 `.ant-select` 内弹层 |
| 竞赛/奖项名称、获奖名次（AutoComplete） | 真实显示值在 `input[type=search]` 的 `value`，不是 `.ant-select-selection-item`；输入可过滤候选 | 奖项名称下拉在 `body`，可用 `input[aria-controls]` 找到对应 listbox；获奖名次下拉在字段 `.ant-select` 内；点选后输入框显示完整候选文本并自动关闭 |
| 日期/月选择器（出生年月、教育/工作日期、获奖时间） | `.ant-picker` 内部输入框显示 `YYYY-MM`；初始 `input.readOnly=true` 只是面板交互壳，不是禁用 | 下拉 `.ant-picker-dropdown` 在当前 `.ant-form-item-control-input-content` 内；打开后先点 `.ant-picker-year-btn` 进入十年面板，再用 `.ant-picker-header-super-prev-btn` 翻十年，点年份后点 `.ant-picker-cell[title="YYYY-MM"]`；选中后自动关闭 |
| 文本/文本域 | `input.ant-input` / `textarea.ant-input` 的 `value` | 原生 setter + `input`/`change` 事件可被 Vue 接收；失焦后检查值回读 |
| 输入框数字（Github 星级） | `.ant-input-number` 内 `input.ant-input-number-input` | 无简历来源，适配器不写 |
| 单选（是否服从调剂） | `.ant-radio-group#form_item_allowAdjustment`；选中项为 `.ant-radio-wrapper-checked` | 页面初始“是”已选中；无 Web 事实，不自动确认 |
| 文件上传（简历区与附件区） | 隐藏 `input[type=file]`；点击拖拽区会触发浏览器文件选择 | 禁止点击、禁止填入、禁止上传；只记录人工字段 |

## 3. 动作状态机

结论：本页没有记录级保存，流程是“识别 -> 只读采集 -> 计划 -> 单字段写入/增栏 -> 逐字段回读 -> 结束”，任何路径都不进入提交。

```text
检测页
  ├─ 登录重定向 / 无 form.ant-form / 关键分区缺失 -> 结构不匹配，停止且不降级通用层
  └─ 目标编辑页
       -> 只读 capture（字段、选项、记录块、禁用/占用、增栏入口）
       -> plan（字段动作 + 缺记录增栏动作 + 人工字段）
       -> 用户确认专用填写
       -> 逐字段 execute：
            ├─ 有已有值/禁用字段 -> 不覆盖，记录人工
            ├─ 文本/文本域 -> 校验长度/格式 -> native setter/input/change -> 失焦 -> 回读
            ├─ 普通下拉 -> 打开本字段弹层 -> 匹配选项 -> 点击 -> 关闭/等待 -> 回读
            ├─ 多选城市 -> 逐项点击匹配候选 -> 外部点击关闭 -> 回读全部已选项
            ├─ 日期/月 -> 开面板 -> 翻十年 -> 点年份/月 -> 等待关闭 -> 回读输入值
            ├─ 奖项名次 -> 先选奖项名称 -> 重新打开名次候选 -> 匹配 -> 回读
            ├─ add_record -> 点击当前分区增栏按钮 -> 记录块数必须 +1 -> 重新采集/重规划
            └─ 字段失败 -> 关闭弹层 -> 保留原值 -> 继续其他独立字段
       -> 每轮结束只发布结果与诊断；记录组内缺栏不阻断其他组
       -> 永不点击：保存、提交、上传、附件、删除、条款/同意、页脚“取消/提交”
```

### 3.1 增栏与记录顺序

1. 教育、工作/实习、竞赛/奖项分别作为 `repeatableGroups` 采集；`education` 与 `awards` 有 `min=1`，`work` 的 `min=0`。
2. 计划按 `recordIndex` 顺序给出当前已有记录的字段动作；若目标记录数大于页面当前记录块数，只排一个 `add_record`。增栏验证以记录块数增加为准，不以点击成功为准。
3. 增栏成功后运行时重新采集、重新规划，下一条记录才进入队列；不在适配器内部偷偷循环。
4. 已有非空记录整组保护，字段记为 `existing_record_preserved`；本轮已写入过的记录保留可写标记，避免重采后把尚未填完的同一记录误判为已有记录。
5. 没有 `save_record` 动作；不存在可声明的记录级保存按钮。

### 3.2 写入与回读规则

- 写入前必须重新查找当前字段节点，不能复用上次重绘前的元素引用；弹层只能按当前字段/`aria-controls`/当前可见弹层归属定位。
- 文本写入使用原生值 setter + `input`/`change`，并触发失焦；回读以 `input.value` / `textarea.value` 精确比较（去除首尾空白后再比较，防止不可见字符误判）。
- 单选/下拉回读以页面显示文本或 `title` 为准；AutoComplete 以输入框 `value` 为准；日期以输入框 `value` 为准；多选以全部选中标签集合为准。
- 异常分支必须在 `finally` 中关闭当前弹层；如果点外部仍无法关闭，返回 `page_popup_blocked` 并停止后续依赖弹层的动作，不把残留弹层当成成功。
- 回读失败不得伪报 `filled`；若字段已写入但值不一致，返回 `failed` / `readback_mismatch`，不改写为成功。

## 4. 失败作用域矩阵

| 失败类型 | 影响范围 | 处理策略 | 结果原因 |
| --- | --- | --- | --- |
| 页面路由不匹配/登录跳转/关键结构缺失 | 整页 | 专用路径失败即停止，不降级通用层 | `site_structure_unavailable` / adapter detect=false |
| 路由在填写中变化 | 整页 | 停止后续动作，已成功字段保留真实结果 | `form_route_changed` |
| 单个字段无确认资料或字段值缺失 | 仅该字段 | 保持原状，继续其它字段 | `missing_confirmed_fact` |
| 单个字段值域/选项不匹配、候选歧义 | 仅该字段 | 不猜选项；关闭弹层；继续其它字段 | `page_option_not_found` / `ambiguous_option` |
| 单个字段格式不合法（证件号、反向/同月日期、长度超限） | 仅该字段 | 不写入或回滚，页面保持原状 | `value_format_invalid` / `invalid_date_range` / `value_too_long` |
| 单个字段写入后回读不一致 | 仅该字段 | 尝试恢复原值；仍不一致则失败 | `readback_mismatch` |
| 页面已有值 | 仅该字段（重复记录为整条记录） | 不覆盖；保留已有值 | `existing_value_preserved` / `existing_record_preserved` |
| 增栏按钮缺失或记录块数未增加 | 当前记录组 | 失败并只阻断该 `groupId`；其他独立组继续 | `record_add_unavailable` / `add_record_failed` |
| 某一记录缺少必填资料 | 仅该记录/parent group 的对应字段 | 不保存、不阻断其他记录组；其他可写字段仍可执行 | `missing_confirmed_fact` |
| 禁用手机号、文件上传、附件、调剂偏好、无来源推荐码 | 仅该字段 | 保留原状并列为人工，不伪造值 | `not_editable` / `file_metadata_local_only` / `user_application_answer_required` / `no_profile_source` |
| 弹层无法打开或关闭 | 当前字段或整页（无法确认关闭时） | 先关闭；确认关闭失败才升级阻断 | `page_popup_blocked` |
| 用户取消/关闭侧栏 | 整轮 | 立即停止，不继续下一字段/增栏 | `operation_cancelled` |
| 最终提交/保存/上传 | 禁止动作 | 适配器永不产生这些动作；用户手动完成 | 验收审计要求点击次数为 0 |

## 5. 脱敏 Fixture 场景清单

Fixture 将放在 `fixtures/xiaohongshu/application.html`，全部使用 `TEST_*`、`example.invalid` 和假日期；不得包含真实候选人资料。测试使用真实的 Ant Design Vue 4 DOM 结构、弹层归属、记录块和验证错误节点，至少覆盖：

1. **路由与结构门禁**：目标 host/path 且结构完整才 `detect=true`；登录页、无 `form.ant-form`、缺关键分区、错误 host/path 均 `detect=false`，不走通用层。
2. **只读采集**：识别 8 个分区、27 个初始 `.ant-form-item`、3 个增栏入口；字段 `currentValue` 为空；手机号禁用；推荐码、申报字段、附件等边界明确。
3. **基础信息正向填写**：姓名、证件类型、证件号、性别、出生年月、邮箱、意向工作城市逐字段写入并回读；验证 `YYYY-MM` 日期通过十年面板选择，多选城市逐个点击后外部关闭。
4. **教育经历**：初始 1 条记录填写日期/学历/学校/城市/院系/专业/排名/导师/实验室/研究方向；再点击“添加教育经历”新增第 2 条并重新采集、填写；断言记录块数增长且没有删除点击。
5. **工作/实习经历**：从 0 条点击“添加实习经历”，填写公司/部门/职位/工作性质/描述、起止日期；另测勾选“至今”后结束输入禁用、回读为“至今”；不保存。
6. **竞赛/奖项动态门控**：用 AutoComplete 过滤/选择奖项；选择 ICPC 后读取金/银/铜名次，选择国家奖学金时名次候选为空；验证奖项名称和名次真实值均在 `input.value`；无候选不硬写。
7. **已有值与已有记录保护**：预填文本/下拉/日期不覆盖；禁用手机号不覆盖；已有非空教育记录整组保留；站点 `min=1` 生成的空白记录可写。
8. **失败隔离**：单字段缺资料、选项不存在、歧义、反向/同月日期、非法证件号、超长文本、回读不一致、增栏失败均按矩阵只影响对应字段/记录组；其它独立字段或记录组继续。
9. **弹层清理**：普通下拉、多选 TreeSelect、AutoComplete、日期面板各自打开后成功关闭；模拟关闭失败触发 `page_popup_blocked`；页面结束无残留可见弹层。
10. **安全审计**：Fixture 记录 `uploadClicks`、`submitClicks`、`saveClicks`、`deleteClicks`、`consentClicks` 均为 0；只有合法增栏按钮点击计数增加；不产生 `/apply/apply` 或 `/uploadResumeV2` 请求。
11. **字段映射与格式**：`TEST_` 资料覆盖 Web 确认资料到页面字段，及缺值/有值两种人工原因；验证 Github 链接合并明确作品/项目链接字段的全部 URL 及其他文本中的 GitHub 链接，普通文本里的非 GitHub 链接不误收；工作性质只来自 work/internship 数组规则。

### 5.1 真实页字段级验收门槛

- 级别 A：Fixture 全部测试通过，只证明 DOM/控件/回读/安全边界，不宣称实站可用。
- 级别 B：用固定参数 `--profile .local/auto-verify-profiles/xiaohongshu --port 9341 --report .local/auto-verify-reports/xiaohongshu.json` 在真实登录态页面运行 `scripts/auto-verify.mjs`，报告必须给出 filled/manual/failed、必填未填、页面错误和逐字段 `status/reason`。
- 实站必须保持：未点击提交/保存/上传/删除/条款，未改变已确认 Web 资料，未产生服务端投递记录；刷新页面后能够恢复页面状态（除非用户明确要求保留在内存中）。

## 6. 审批、实现与验收结果

已获得修改共享平台标识和验收脚本的确认；只新增了 `xiaohongshu` 平台标识、扩展侧平台联合类型与目标路由注册，并给 `scripts/auto-verify.mjs` 增加 Ant Design Vue 4 的选择值/日期/错误节点读取，未改 Web、服务端、字段目录或其他平台适配器。

### 6.1 实现范围

- 适配器：`extension/src/sites/xiaohongshu/index.ts`，解析器 `xiaohongshu-apply-v1`，只注册目标路由 `https://job.xiaohongshu.com/campus/position/22065/apply`。
- 扩展版本：小红书分支验收为 `0.2.25`，合并到主分支后统一为 `0.2.27`；`extension/manifest.json`、`extension/src/client.ts`、`extension/package.json`、`package-lock.json` 的 extension 条目保持一致。
- 共享接入：`packages/contracts/src/index.ts` 的 `platformIds` 新增 `xiaohongshu`；`extension/src/sites/site-adapter.ts` 与 `extension/src/sites/index.ts` 接入适配器。
- 脱敏样本：`fixtures/xiaohongshu/application.html` 复现真实 Ant Design Vue 4 DOM、弹层归属、月面板、增栏和奖项名次联动；`fixtures/xiaohongshu/acceptance.backup.json` 为 `TEST_*` 脱敏确认资料。
- 回归测试：`extension/test/xiaohongshu.test.ts` 4 项，覆盖路由/采集/人工边界、全链路逐字段回读、已有记录保护/至今/反向同月日期/无候选名次、歧义候选/弹层/缺增栏按钮。

补充源码结论：证件号写入会触发页面 watch 派生性别与出生年月。适配器已把性别、出生年月排在证件号之前，避免页面派生值先占位而把资料中已确认的字段误记为 `existing_value_preserved`。

### 6.2 验收结果

- 全量校验：分支上 `npm run check` 通过；类型检查通过，全部 323 项测试通过，三端构建通过，JSON 校验通过 40 个文件；分支扩展构建版本为 `0.2.25`。
- 真实页参数：`--profile .local/auto-verify-profiles/xiaohongshu --port 9341 --report .local/auto-verify-reports/xiaohongshu.json`，使用脱敏确认资料执行；报告路径 `.local/auto-verify-reports/xiaohongshu.json`。
- 真实页结果：分支扩展 `0.2.25`，识别 `site_xiaohongshu`；`filled 49 / failed 0 / manual 9`，49 项均 `verified`；页面 DOM 摘要必填未填 `0`、页面报错 `0`。
- 人工字段 9 项：上传简历 `file_metadata_local_only`、推荐码 `no_profile_source`、手机号 `not_editable`、Github 星级 `no_profile_source`、上传附件 `file_metadata_local_only`、是否服从调剂 `user_application_answer_required`、第二条奖项的获奖名次/获奖时间/获奖情况描述 `missing_confirmed_fact`。
- 真实页未点击保存、提交、上传、删除或条款；浏览器验收进程结束后未产生投递记录。固定参数运行期间共享 4318 服务未重启，任务登记返回 `offline_cached_plan`，但填写与逐字段回读均在真实页面完成；共享服务重启后的在线任务登记复验待合并后执行。
- 合并后主分支回归：331/331 测试、类型检查、三端构建、40 个 JSON 文件校验通过，扩展版本为 `0.2.27`。

## 7. 用户复测三项泛化问题的修复与复验（2026-12-16）

用户复测确认大部分字段正常，同时暴露三项会影响通用准确性的缺口：连续排名档位未归并、可自定义 AutoComplete 被提前放弃、多记录 GitHub 链接只按单一来源弱回读。合并携程已占用的 `0.2.29` 后，扩展版本先统一为 `0.2.30`；随后人工复测先升级到 `0.2.31`，再根据插件日志确认脱敏域名被域名过滤拦截，`0.2.32` 改为明确链接字段不按域名过滤。

### 7.1 源码与数据契约复核

1. `竞赛/奖项名称` 与 `获奖名次` 都使用 `.ant-select-auto-complete`，值通过 `onUpdate:value` 写回表单模型，页面没有强制必须命中候选的校验；候选无匹配时不能直接判为无落点。
2. `Github 链接` 是 `textarea#form_item_workLink`，绑定 `resumeVo.workLink`，只限制 1500 字，没有逐条结构；`placeholder` 为「请输入所有 Github 链接」。
3. Web 已确认简历把作品链接保存在 `portfolio[].url`、项目链接在 `projects[].url`，链接文本也可能在 `portfolio[].name`；这些明确链接字段实际可能使用脱敏或企业域名（插件缓存中为 `example.invalid`），不能按 `github.com` 过滤。其他已确认文本字段中的 GitHub 链接需要从文本中提取；同一字段还可能用逗号、分号、空格、换行或裸域名连续写入多条链接。

### 7.2 实现规则

1. **排名保守归并**：`packages/profile` 新增 `matchRankingBucket`；小红书 `前15%` 归并为 `TOP20%`，不得写成 `TOP10%`；超过最高档且页面有「其他」时才落 `fallback_other`；动作与结果记录 `mappingTier`。
2. **AutoComplete 先写后回读**：候选无匹配时写入确认值，触发 `input`/`change` 并失焦，关闭弹层后连续两次回读；页面保留原值才 `filled/verified`，清空或改值则恢复原值并返回 `page_option_not_found`。通用执行器对可编辑 `search_select` 采用同一判定。
3. **单文本框逐行承载**：明确链接字段用 `explicitLinkLines` 提取全部 URL，不按域名过滤；其他文本用 `githubLinkLines` 只提取 `github.com` 链接，两者都支持空格、逗号、分号、换行、中文标点和裸域名分隔。`confirmedGitHubLinks` 按作品、项目和其余确认字段顺序去重，`joinConfirmedLines` 一条一行写入；`sameConfirmedLines` 按规范化换行逐行严格比较。页面把换行折叠成空格时返回 `readback_mismatch`，不记成功。通用执行器的 textarea 也按渲染结果逐行回读。

### 7.3 回归与真实页本地填写复验

- Fixture 回归：`extension/test/xiaohongshu.test.ts` 8 项覆盖多学历排名、候选选择、自定义奖项名/名次、纯候选清空、单字段与全简历多条链接合并、明确链接字段不按域名过滤、去重、非 GitHub 文本路径过滤和折叠换行失败；`packages/profile/test/ranking-and-lines.test.ts` 覆盖共享归并与逐行比较；`extension/test/element-ui-controls.test.ts` 覆盖通用层可自定义下拉与 textarea 严格回读。
- 真实页参数：`--profile .local/auto-verify-profiles/xiaohongshu --port 9341 --report .local/auto-verify-reports/xiaohongshu-followup-cases.json --seed .local/xiaohongshu-followup.backup.json`，使用脱敏复验资料（硕士 `前15%`、自定义奖项名/名次、3 条 TEST GitHub 链接）。
- 真实页本地填写结果：扩展 `0.2.30`，识别 `site_xiaohongshu`；`filled 49 / failed 0 / manual 9`，必填未填 0，页面报错 0；两条成绩排名均 `filled/verified` 且 `mappingTier=normalized`；自定义竞赛/奖项名称与获奖名次均 `filled/verified`；Github 链接 `filled/verified`。第二条奖项缺名次、时间和描述，仍按 `missing_confirmed_fact` 转人工。
- 安全与验收边界：未点击保存、提交、上传、删除或条款；任务登记为 `offline_cached_plan`，按当前门禁只算本地填写验证，页面填写和逐字段回读均在真实页完成，在线 `closed` 会话待共享服务重启后补验。

### 7.4 v0.2.31 GitHub 链接全简历合并复验

- 脱敏复验资料把 7 条 GitHub 链接分散在同一个作品链接字段（逗号分隔）、另一条作品的名称字段、项目描述、工作描述和自我评价中，并加入重复链接与含 `github.com` 路径的非 GitHub 链接。
- 真实页参数：`--profile .local/auto-verify-profiles/xiaohongshu --port 9341 --report .local/auto-verify-reports/xiaohongshu-github-merge.json --seed .local/xiaohongshu-github-merge.backup.json`。
- 结果：扩展 `0.2.31`，`filled 49 / failed 0 / manual 9`，必填未填 0，页面错误 0；Github 链接 `filled/verified`，7 条唯一链接按顺序逐行写入，重复链接去重，非 GitHub 路径未写入。任务登记仍为 `offline_cached_plan`，未点击保存、提交、上传、删除或条款。

### 7.5 v0.2.32 插件日志定位与明确链接字段复验

- 插件本地日志：用户人工复测版本 `0.2.31`，解析器 `xiaohongshu-apply-v1`；`workLink` 结果为 `manual/no_profile_source`，同轮摘要 `filled 88 / failed 5 / manual 9`。检查插件缓存中的当前确认简历：作品集 3 条、项目 3 条均有链接，但 6 条 URL 的域名全部是脱敏域名 `example.invalid`，全文没有 `github.com` 字符。
- 根因：旧实现要求明确作品/项目链接字段也必须包含 `github.com`，脱敏或企业域名被全部过滤，导致文本框为空。日志中另有 5 个与链接无关的失败（获奖时间、两处起止时间、工作性质，原因为 `page_popup_blocked` 或 `option_not_applied`），本轮未改其逻辑，需另行排查。
- 修复后真实页参数：`--profile .local/auto-verify-profiles/xiaohongshu --port 9341 --report .local/auto-verify-reports/xiaohongshu-user-shape.json --seed .local/xiaohongshu-user-shape.backup.json`；脱敏资料使用 3 条 `example.invalid` 作品链接和 3 条 `example.invalid` 项目链接。
- 结果：扩展 `0.2.32`，`filled 49 / failed 0 / manual 9`，必填未填 0，页面错误 0；Github 链接 `filled/verified`，6 条明确链接全部合并写入。任务登记仍为 `offline_cached_plan`，未点击保存、提交、上传、删除或条款。
