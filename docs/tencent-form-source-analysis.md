# 腾讯校招简历页：源码数据契约与校验分析

分析日期：2026-12-08
授权页面：`https://join.qq.com/resumeedit.html`（腾讯校园招聘 · 简历编辑）
证据目录：`.local/tencent-source-evidence/2026-12-08/`（bundle、i18n 字典、dictionary 响应、脱敏结构快照）

## 结论

1. 页面是 **Vue 2 + Element UI**，另有两个自研控件：学校/专业/公司联想（`NameSearch`）和证件类型/语言等级下拉（`el-dropdown`）。值位置、弹层归属、回读方式与平安（Vue 2 + Element UI）同类但**不通用**，必须按本页取证。
2. **本页没有草稿保存**。唯一的写接口 `/api/v1/resume/saveResumeInfo` 就是最终提交，成功后跳转 `succeed.html`。底部只有「提交简历」和「取消」，没有自动保存定时器。插件绝不能点击底部按钮。
3. 多记录（学历/实习/项目/获奖/游戏/作品链接）是**同一长表单内的数组**，没有「保存当前记录」步骤；`添加` 是纯前端 `array.push`。这与平安的「填写→保存→展示态→新增」状态机完全不同。
4. 值域全部是**代码值**（`{name, code}`），来自 `/api/v1/dictionary/?types=...`，该接口匿名可取；学校/专业/公司/奖项名称走联想接口（需登录）。
5. 存在三类**不可自动写入**的字段：手机号（改动即触发短信验证码弹窗）、邮箱（命中已绑定邮箱会触发邮箱验证码弹窗）、证件类型/证件号/国家地区（已有简历时 `disabled`，且提交后不可自助修改）。

## 一、取证来源

| 资源 | URL | 大小 | SHA256 |
| --- | --- | --- | --- |
| 页面主 bundle | `https://cdn.multilingualres.hr.tencent.com/joinqq/static2/js/p_zh-cn_resumeedit.build.js` | 1,108,701 | `04ac0774…11e5e31` |
| webpack manifest | `…/joinqq/static2/js/manifest.build.js` | 3,889 | `2ffc7013…6be632018` |
| vendor | `…/joinqq/static2/js/vendor.build.js` | 11,769,471 | `38b01893…f0e18e53b` |
| 字段文案字典 | `https://cdn.multilingualres.hr.tencent.com/campusjoin/V2Send_zh-cn.js` | 26,042 | `2f70aabe…0b77e98` |
| 值域接口 | `https://join.qq.com/api/v1/dictionary/?types=…` | 34,684 | 见 `dictionary.json` |

说明：页面 HTML 里引用的 `…/joinqq/static2/newstatic/js/*.build.js` 在 CDN 上返回 `NoSuchKey`，实际可用路径是 `…/joinqq/static2/js/`。`publicPath` 由 manifest 固定为 `https://cdn.multilingualres.hr.tencent.com/joinqq/`。无 sourcemap，已用 `js-beautify` 展开（`resumeedit.beautified.js`，21,190 行）。

## 二、控件体系判定（阶段 0）

| 控件 | 组件 | 真实值位置 | 备注 |
| --- | --- | --- | --- |
| 文本 | `el-input` | `input.el-input__inner.value` | Vue 2 `v-model`，需原生 setter + `input` 事件 |
| 多行 | `el-textarea` | `textarea.el-textarea__inner.value` | `maxlength` 500/1000 |
| 单选下拉 | `el-select` | `input.el-input__inner.value`（显示选中 label） | 打开后弹层挂 `body` |
| 多选下拉 | `el-select`（`jobCity`、`devLanguage`） | `.el-select__tags .el-tag` 文本 | **`input.value` 恒为空**，不能按单选取值 |
| 日期 | `el-date-picker` | `input.el-input__inner.value` | `type=date` + `value-format=yyyy-MM-dd`；获奖时间 `type=year` + `yyyy` |
| 级联 | `el-cascader` | `input.el-input__inner.value`（路径文本） | 3 级：区域/国家或省/市；弹层挂 `body` |
| 单选 | `el-radio`（无 `el-radio-group` 包裹） | `.el-radio.is-checked` 文本 | 性别、是否服从分配 |
| 复选 | `el-checkbox` | `.is-checked` | 至今、无 X 经历、条款 |
| 自研下拉 | `el-dropdown` | `.el-dropdown-link` 文本（有值时无 `.place-select`） | 证件类型、外语/英语等级 |
| 自研联想 | `NameSearch`（`div.select`） | `input.inp.value` | 候选 `ul.content_my > li`，**用 `mousedown` 选中**，且允许自由文本 |
| 上传 | `el-upload` | 文件列表 | 禁止操作 |

## 三、页面结构

`li#page-resume-sections{N}` 共 14 个区块，左侧 `ul.toc-sidebar-list > li.toc-sidebar-link[data-target]` 与之一一对应。

| id | 区块 | 记录型 | 条件 |
| --- | --- | --- | --- |
| s0 | 内推串码 | 否 | 无 |
| s1 | 简历附件 | 否 | 上传，禁止 |
| s2 | 基础信息 | 否 | 证件/国家地区在已有简历时 `disabled` |
| s3 | 意向信息 | 否 | 技术方向/课题意愿/科研意愿仅 `applicantType ∈ {14,20}`；入职时间/实习时长/出勤天数仅 `bigTypeId=='2'`（实习） |
| s4 | 教育经历 | 是 | 学历=高中(`6`) 隐藏院系/专业；硕士/博士(`3`/`4`) 导师必填 |
| s5 | 实习经历 | 是 | 「无实习经历」勾选后整块加 `hide_box` |
| s6 | 项目经历 | 是 | 同上 |
| s7 | 游戏经历 | 是 | `gameExShow.hasShowGameExp` 为真才渲染（本次岗位未渲染） |
| s8 | 获奖信息 | 是 | 获奖类型=竞赛获奖(`2`) 时奖项名称变为可筛选下拉 |
| s9 | AI 应用技能 | 链接数组 | `aiProjectLinksArrary`，用 `+`/`-` 图标增删 |
| s10 | 语言能力 | 否 | 外语等级下拉 + 分数；开发语言多选 |
| s11 | 作品或个人主页 | 链接数组 | 作品链接最多 5 条；另有作品集上传与三张精选图片 |
| s12 | 资料证明人 | 否 | 无 |
| s13 | 其他关键信息 | 否 | 补充信息 + 子公司推送开关 + 条款 + 提交/取消 |

## 四、写接口与 payload 契约

`POST /api/v1/resume/saveResumeInfo`（**等同最终提交**，成功后 `window.location.replace('succeed.html?type=' + status)`）。

顶层：`{ country_code, country, resume_id, resume_main, resume_exp, resume_edu, apply_info, resume_att_list, resume_intern_exp, resume_project, resumePrizes, resumeGameExp, activity?, activityLink?, shareId?, deviceType:'pc', recordId }`

| 块 | 字段 | 前端来源 | 类型/值域 |
| --- | --- | --- | --- |
| `resume_main` | `name` | `personName` | string |
| | `idcard_type` / `idcard_type_txt` | `identitySelectValue` → 字典反查 | code(number) / 名称 |
| | `idcard` | `identityId` | string |
| | `sex` | `sexValue` | `男`/`女`（**中文文本，非代码**） |
| | `mobile_type` / `mobile_prev` / `mobile` | `phoneCodeValue` / 字典 `itemCode` / `phoneId` | code / `+86` / string |
| | `work_country` / `work_city` | `currentCountry` / `currentCity` | 由级联派生 |
| | `regionCode`/`nationCode`/`provinceCode`/`cityCode` + `*Name` | `currentLocation` + `$refs.nationRelationCascader2.getCheckedNodes()[0].pathLabels` | 区域=100 且首级为「中国大陆」时特殊处理 |
| | `email` / `wechat` / `qq` / `lianxi_name` / `lianxi_phone` / `photo` / `interpolationCode` | 同名 data | string |
| `resume_exp` | `project_exp` / `practice_exp` / `scholarship` / `award` / `other_info` | 兼容旧简历的整段文本 | string |
| | `prove_person` / `prove_phone` / `file_path` | `certifierName` / `certifierPhone` / `resumeUrl` | string |
| `resume_edu.education_list[]` | `edu_id` / `edu_txt` | `educationalValue` + 字典 | code / 名称 |
| | `school` / `department` / `speciality` | `selectSchool` / `departmentValue` / `professionValue` | 自由文本 |
| | `regionCode`…`cityName` | `nationRelation` + `$refs.nationRelationCascader[index]` | **仅 index 0 提交** |
| | `school_rank` / `school_rank_txt` | `gradeRanking` + 字典 | code / 名称 |
| | `beginDateStr` / `graduateDateStr` | `studyingTime[0]` / `[1]` | `yyyy-MM-dd` |
| | `master` / `paper` / `direction` / `lab` / `gpa` / `gpaBase` | 同名 | string / number |
| `resume_edu` | `eng_level(+_txt)` / `eng_score` / `other_language(+_txt,_score,_card)` / `foreign_language(+_txt,_score)` / `dev_language[]` | 语言区块 | code + 文本 / 数组 |
| `resume_intern_exp[]` | `work_exp_id` / `employer_name` / `position_title` / `work_start_date_str` / `work_end_date_str` / `work_summary` | `practiceList` | `id` 以 `0000` 开头视为 0（新增） |
| `resume_project[]` | `project_id` / `project_name` / `proj_role` / `proj_start_date_str` / `proj_end_date_str` / `proj_summary` | `projectList` | 同上 |
| `resumePrizes[]` | `project_id` / `prizeType` / `prizeName` / `prizeTimeStr` / `prizeRemark` | `competitionList` | `prizeType=='2'` 时 `prizeName` 由 code 反查名称 |
| `resume_att_list[]` | `url` / `file_name` / `remark` / `attach_type` | 作品集(0) / 作品链接(1) / 精选图(2) | — |
| `apply_info` | `station` / `recruit_project` / `bg(+_txt)` / `tech_direction_code(+_name)` / `topic_willingness{1,2,3}(+_name)` / `research_willingness` | 意向区块 | 条件提交 |

## 五、接口清单（读写分离）

| 用途 | 方法与路径 | 插件可否调用 |
| --- | --- | --- |
| 值域字典 | `GET /api/v1/dictionary/?types=…` | 只读，匿名可取 |
| 站点配置 | `GET /api/v1/dictionary/getJoinConfig` | 只读，匿名可取 |
| 简历回显 | `GET /api/v1/resume/getResumeInfo` | 只读（页面自身已调用） |
| 学校联想 | `GET /api/v1/resume/searchSchoolInfoV2?name=` | 只读，需登录 |
| 专业联想 | `GET /api/v1/resume/searchSubmajor?name=` | 只读，需登录 |
| 公司联想 | `GET /api/v1/resume/searchCompanyName?keyword=` | 只读，需登录 |
| 奖项名称全集 | `POST /api/v1/resume/associateSearchByType`（`PRIZENAME`/`DEVLANGUAGE`） | 只读，需登录 |
| 级联地区 | `GET /api/v1/resume/getCoreNationRelation` | 只读，需登录 |
| 事业群/部门 | `GET /api/v1/resume/getBGAndDepartmentListByPostId?postId=` | 只读，需登录 |
| 重复校验 | `POST /api/v1/resume/checkRepeatResume` | 页面自动触发，插件不主动调用 |
| 验证码 | `sendPhoneCaptcha` / `checkPhoneCaptcha` / `sendVerifyCode` | **禁止** |
| 上传 | `uploadFile` / `uploadPicture` | **禁止** |
| 简历解析 | `resumeParser` / `getTxWdResume` | **禁止**（会改写表单） |
| 提交 | `POST /api/v1/resume/saveResumeInfo` | **禁止** |

## 六、值域表（`dictionary.json` 实取）

| 类型 | 名称 → code |
| --- | --- |
| `Education` | 本科=2、硕士研究生=3、博士研究生=4、高中=6、大专=1 |
| `Idcardtype` | 中国-居民身份证=1、护照=2、其他=3、中国-港澳永久身份证=4、中国-台胞证=5、中国-港澳非永久身份证=6 |
| `SchoolRank` | 前5%=1、前10%=2、前20%=3、其他=4 |
| `PrizeType` | 奖学金=1、竞赛获奖=2、其他=3 |
| `EngLevel` | CET-4=1、CET-6=2、TEM-4=3、TEM-8=4 |
| `EngExam` | TOEFL=1、GRE=2、GMAT=3、IELTS=4 |
| `ForeignLevel` | CET-4=1、CET-6=2、TOEFL=5、GRE=6、GMAT=7、IELTS=8、TEM=9、SAT=10、ACT=11、CERF=12 |
| `PracticeTime` | 2周=1、1个月=2、2个月=3、3个月=4、3-6个月=5、6个月以上=6 |
| `weekAttendanceDay` | 1天=1 … 5天=5 |
| `Country` | 中国=118(`+86`)、中国香港=119、中国澳门=120、中国台湾=121、美国=122 …（共 247 条） |
| `RecruitProject` | 应届生=1、实习生=2、项目实习生=12、青云计划-应届生=14、技术研发提前批=16、青云计划-实习生=20 |
| `GameType` / `GameDuration` / `PlanningDirection` | 游戏品类 13 项 / 时长 8 项 / 策划方向 5 项 |
| `PRIZENAME`（运行时接口，非 dictionary） | 竞赛获奖名称 23 项，code 1–23：1 美国大学生数学建模竞赛、2 全国大学生数学建模竞赛、3 挑战杯中国大学生创业计划竞赛、4 挑战杯全国大学生课外学术科技作品竞赛、5 互联网+大学生创新创业大赛、6 腾讯广告算法大赛、7 KDDCUP、8 KAGGLE、9 中国大学生程序设计竞赛（ACMCCPC）、10 国际大学生程序设计竞赛（ACMICPC）、11 CCF大学生计算机系统与程序设计竞赛（CCSP）、12 蓝桥杯大赛、13 中国软件杯大学生软件设计竞赛、14 中国大学生计算机设计大赛、15 全国大学生信息安全竞赛、16 DEFCONCTF、17 全国大学生电子设计竞赛、18 全国大学生数学竞赛、19 机器人世界杯（RoboCup）、20 全国大学生机器人大赛-RoboCon、21 RoboMaster、22 RoboTac、23 其他 |

## 七、校验契约（`fromVerify` + 提交前钩子）

必填（未填时滚动到对应容器并弹「存在必填信息未填写」）：

| 区块 | 必填字段 | 条件 |
| --- | --- | --- |
| 基础信息 | 姓名、证件类型、证件号码、性别、国家/地区、手机号、邮箱、当前所处地 | — |
| 意向信息 | 期望工作城市、是否服从分配、事业群、面试城市 | 技术方向/课题意愿1 仅 `applicantType ∈ {14,20}`；入职时间/实习时长/出勤天数 仅 `bigTypeId=='2'`；是否看常规校招 仅 `applicantType==14` |
| 教育（每条） | 学历、学校、起止时间、院系、专业 | 学历≠高中才要院系/专业；学历∈{3,4} 追加导师；`index 0` 追加就读地级联 |
| 实习（每条） | 公司、职位、开始时间、结束时间或「至今」 | 「无实习经历」勾选时整组跳过 |
| 项目（每条） | 项目名称、角色、开始时间、结束时间或「至今」 | 同上 |
| 获奖（每条） | 获奖类型、奖项名称、获奖时间 | 同上 |
| 游戏（每条） | 品类、名称、时长、成就、其他经验 + 至少一个品类 | 仅游戏岗 |
| 作品链接（每条） | 作品名称、作品链接 | 有记录时 |
| 底部 | 条款勾选 | 插件不触碰 |

格式与派生校验：

| 校验 | 规则 |
| --- | --- |
| 证件号 | 身份证 `^[1-9]\d{5}(19\|20\|3\d)\d{2}((0[1-9])\|(1[0-2]))(([0-2][1-9])\|10\|20\|30\|31)\d{3}[0-9Xx]$`（15/18 位）；护照 `^([a-zA-z]\|[0-9]){5,17}$`；港澳 `^(([A-Z]\d{6,10}(\(\w{1}\))?))\|([1\|5\|7]\d{6}[(\d)]{3})$`；台胞证 `^\d{8}$\|^\d{18}$\|^\d{10}[a-zA-Z]$`；其他不校验 |
| 邮箱 | `eval(EmailRegex)`（字典下发）或内置正则；非 QQ 邮箱只提示 |
| 教育时间 | `开始 < 结束`，否则 `studyTimeErr[i]=true` 并显示「结束时间需晚于开始时间」 |
| 教育层级 | `prefectEducational()`：存在硕/博但没有本科/大专时阻断提交 |
| 教育排序 | `getEducation()` 按学历层级 + 结束时间排序，若与页面顺序不一致弹「确认无误」3 秒倒计时弹窗 |
| GPA | `gpaBase < gpa` 时报错；论文 `length ≤ 10` 时报错 |
| 重复 | 手机/邮箱/证件号命中 `checkRepeatResume` 时显示「重复」并提供「绑定历史简历」入口 |

## 八、派生态与联动（永不写入）

| 字段 | 派生来源 |
| --- | --- |
| 结束日期禁用态 | 「至今」勾选后结束日期 `input.disabled=true` |
| 院系/专业移除 | 学历=高中（`v-if`，实测从 DOM 移除而非隐藏） |
| `.education_more` 自动展开 + 导师必填 | 学历=硕士/博士（实测自动展开且「更多」toggle 消失） |
| 导师/实验室/研究方向/论文 | `.education_more` 折叠（`更多`/`收起`），首条记录默认展开 |
| 奖项名称控件类型 | 获奖类型=竞赛获奖 → 可筛选下拉（值为 code）；否则普通输入 |
| 技术方向/课题意愿/科研意愿 | `applicantType` |
| 入职时间/实习时长/出勤天数 | `bigTypeId` |
| 游戏经历区块 | `gameExShow.hasShowGameExp` |
| 三张精选图片 | `isHasThreePic` |
| 事业群→部门列表 | 选事业群后才有部门选项 |

## 九、与已适配站点的关键差异

| 维度 | 腾讯 | 平安 | 阿里 |
| --- | --- | --- | --- |
| 保存语义 | **无草稿，提交即投递** | 区块内「保存」+ 最终提交 | 区块保存 + 提交 |
| 多记录 | 单长表单数组，无中间保存 | 填写→保存→展示态→新增 | 增栏后重采集 |
| 下拉真实值 | 单选看 `input.value`；**多选看 `.el-select__tags`** | `input.value` | `.next-select-values em` |
| 学校/专业 | 自研联想，**允许自由文本** | 字典/级联 | tag 下拉 |
| 日期精度 | 教育/实习/项目到日；获奖到年 | 到日 | 到月 |
| 验证码风险 | 改手机号/命中已绑定邮箱即弹窗 | 无 | 无 |
