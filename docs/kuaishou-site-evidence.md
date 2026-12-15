# 快手校招在线简历：源码与接口证据

## 结论

2026-12-08 只读取证。快手校招表单是 hash 路由 SPA，UI 为 Ant Design 4.17.21，表单用 `Form` / `Form.Item` / `Form.List`，字段名路径稳定，值域全部来自公开字典接口。

源码已能确定数据契约、值域、校验、联动和按钮语义。**运行时 DOM 仍未取证**（页面需登录），按 `docs/company-form-adaptation-playbook.md` 门禁，当前不得开始写适配器。

本轮不涉及登录、验证码、上传、保存、投递。

## 一、站点与版本

| 项 | 值 |
| --- | --- |
| 投递入口 | `https://campus.kuaishou.cn/recruit/campus/e/#/campus/job-info/12686/apply` |
| 路由 | `/campus/job-info/:id/apply`、`/campus/edit-resume`、`/campus/resume` |
| 主 bundle | `https://s2-11760.kwimgs.com/kos/nlav11760/dev/careers-campus/20261103-210102/assets/js/main.af6f376f.js`（1,055,018 B） |
| UI 库 | antd 4.17.21（`antd.ac592e76.chunk.js`）；表单 `Form`/`Form.Item`/`Form.List`；下拉为 rc-select 虚拟列表 |
| 服务版本 | `GET /api/v1/open/health/check` → `buildTimestamp=Mon Nov 30 19:38:59 CST 2026` |
| 懒加载 chunk | 仅 `kuai.c227cc9e.chunk.js`，与简历表单无关 |

主 bundle 带 webpack 模块路径映射。简历表单源码位于 `src/features/campus/components/edit-resume-base/**` 与 `src/features/campus/pages/apply-job/**`；TSX 组件被合并进 `./src/index.tsx` 单模块，`.less` 与 `src/services/model/*.ts` 保留路径键。

## 二、三个页面与按钮语义

| 路由 | 组件 | 底部按钮 | 实际行为 |
| --- | --- | --- | --- |
| `/campus/job-info/:id/apply` | 简历表单 + 投递信息 | 取消 / 投递简历 | 校验 → 保存简历 → 流程校验 → 投递 |
| `/campus/edit-resume` | 同一简历表单 | 取消 / 保存 | 校验 → 保存简历，不投递 |
| `/campus/resume` | 展示态预览 | 编辑 | 只读 |

投递页固定按钮容器 id 为 `apply-job-fixed-button-container`，编辑简历页为 `fixed-button-container`；按钮滚出视口时才渲染 `Affix` 固定条。

投递页 `onSubmit` 顺序：表单 `validateFields` → 跨字段校验 → 毕业时间范围校验 → `POST /api/v1/ext/candidate/add` → `GET /api/v1/apply/checkInProcess` → `POST /api/v1/apply/add/record`。

## 三、接口契约

| 方法 | 路径 | 用途 | 匿名可读 |
| --- | --- | --- | --- |
| GET | `/api/v1/ext/candidate` | 读取简历，作为表单 `initialValues` | 否（401 `user.not.login`） |
| POST | `/api/v1/ext/candidate/add` | 保存简历（`addResumeUsingPOST`） | 否 |
| POST | `/api/v1/apply/add/record` | 投递（body `applyPositionVo`） | 否 |
| GET | `/api/v1/apply/record/list` | 投递记录，决定国家地区与证件类型是否禁用 | 否 |
| GET | `/api/v1/apply/checkInProcess` | 投递前流程校验 | 否 |
| GET | `/api/v1/open/positions/find?id=` | 职位详情 | 是 |
| GET | `/api/v1/open/sub-project/findByCode` | 毕业时间范围 | 是 |
| GET | `/api/v1/dictionary/{type}`、`/api/v1/dictionary/batch?types=` | 值域字典 | 是 |
| GET | `/api/v1/dictionary/getCountry`、`/getCountryPhone` | 国家、区号 | 是 |
| GET | `/api/v1/schools`、`/api/v1/professions` | 学校、专业全量字典 | 是 |
| POST | `/api/v1/resume/upload` | 简历解析回填 | 否 |
| POST | `/api/v1/files/upload` | 附件上传 | 否 |
| GET/POST | `/api/v1/ai/session/*` | 站内 AI 解析会话 | 否 |

保存前的 payload 变换（源码函数 `T`）：

1. `candidateBase.birthdate`、`candidateBase.graduateDate` 转 ISO 字符串。
2. `candidateBase.school {code,name}` 拆成 `educationSchoolCode` / `educationSchoolName`。
3. `educations[i].date [start,end]` 拆成 `startDate` / `endDate`；`school` 拆成 `schoolCode` / `schoolName`。
4. `interShips[i].date`、`projects[i].date` 同样拆分；`competitions[i].competitionDate` 转 ISO。
5. 删除 `originalResume` 与 `workLocationCodes`：意向地点不进简历 payload，只进投递 payload。
6. 递归清洗：空字符串、`null`、`undefined`、空对象、空数组全部删除。

## 四、编辑态字段清单

### 基本信息（`candidateBase`，16 个 Form.Item + 2 个 noStyle 复合控件）

| label | name 路径 | 控件 | 必填 | 校验 | 值域来源 |
| --- | --- | --- | --- | --- | --- |
| 姓名 | `candidateBase.name` | Input | 是 | 最长 25；中文或英文姓名格式 | — |
| 手机 | `candidateBase.phone` | Input | 是 | 最长 20；区号 `+86` 时 `^1[3456789]\d{9}$`，否则 `^\d+$` | — |
| 区号 | `candidateBase.phoneInternationalCode` | Select（noStyle，addonBefore） | 否 | 默认 `+86` | `getCountryPhone`（250） |
| 邮箱 | `candidateBase.email` | Input | 是 | 最长 50；`type: email` | — |
| 国家地区 | `candidateBase.stateCode` | Select（showSearch） | 是 | — | `getCountry`（246） |
| 证件类型 | `candidateBase.identityTypeCode` | Select（noStyle，addonBefore） | 否 | — | 字典 `identityType`（6） |
| 证件号码 | `candidateBase.identityNumber` | Input | 是 | 证件类型为身份证时 18 位身份证正则；否则最长 50 | — |
| 性别 | `candidateBase.genderCode` | Radio.Group | 是 | — | 字典 `gender`（2） |
| 出生日期 | `candidateBase.birthdate` | DatePicker | 是 | — | — |
| 现居地 | `candidateBase.presentAddress` | Input | 是 | 最长 25 | — |
| 招聘信息来源 | `candidateBase.recruitSourceCode` | Select | 是 | — | 字典 `recruitSource`（26） |
| 具体招聘信息来源 | `candidateBase.recruitSourceDetail` | Input | 条件必填 | 仅 `recruitSourceCode=otherSource` 时渲染；最长 50 | — |
| 最高学历 | `candidateBase.educationBackgroundCode` | Select | 是 | — | 字典 `educationBackground`（6） |
| 最高学历学校 | `candidateBase.school` | 自定义双模控件 | 是 | 选择模式必须有 `code`；自由模式 `name` 必填且最长 255 | `schools`（3127） |
| 最高学历专业 | `candidateBase.educationProfessionCode` | Select（showSearch） | 是 | — | `professions`（967） |
| 最高学历毕业日期 | `candidateBase.graduateDate` | DatePicker | 是 | 跨字段：必须等于教育经历最大结束日期（同日） | — |
| 紧急联系人 | `candidateBase.emergencyContactName` | Input | 是 | 最长 25 | — |
| 紧急联系人电话 | `candidateBase.emergencyContactPhone` | Input | 是 | 最长 25 | — |

### 多记录分组（`Form.List`，34 个记录字段）

| 分组 | name | 字段 |
| --- | --- | --- |
| 教育经历 | `educations` | 学历 `educationBackgroundCode` Select 必填；起止时间 `date` RangePicker 必填；学校 `school` 双模必填；学院 `faculty` Input 必填最长 25；专业 `professionCode` Select 必填；成绩排名 `scoreCode` Select 必填；实验室 `laboratory` Input 选填最长 25；导师姓名 `tutorName` Input 选填姓名格式最长 25 |
| 实习经历 | `interShips` | 起止时间 `date` 必填；公司名称 `companyName` 必填最长 25；职位名称 `positionName` 必填最长 25；职责描述 `responsibilityDescription` TextArea 选填最长 3000；工作业绩 `workAchievement` TextArea 选填最长 3000 |
| 项目经历 | `projects` | 起止时间 `date` 必填；项目名称 `projectName` 必填最长 25；职务 `projectDuty` 必填最长 25；项目职责 `projectResponsibility` TextArea 选填 3000；项目描述 `projectDescription` TextArea 选填 3000 |
| 论文 | `papers` | 论文名称 `paperName` 必填最长 255；发布渠道 `publishChannel` 必填最长 255；作者顺序 `authorCode` Select 必填；论文链接 `paperLink` 选填 URL 最长 255 |
| 语言能力 | `languages` | 语种 `languageCode` Select 必填；听说能力 `listenSpeakAbilityCode` Select 必填；读写能力 `readWriteAbilityCode` Select 必填 |
| IT 技能 | `itSkills` | 技能类别 `itSkillCode` Select 必填；掌握程度 `familiarDegreeCode` Select 必填 |
| 技能证书 | `certs` | 技能证书 `certificate` Input 必填最长 25 |
| 竞赛获奖 | `competitions` | 竞赛名称 `competitionName` 必填最长 25；竞赛获奖等级 `competitionLevel` 必填最长 25；竞赛获奖时间 `competitionDate` DatePicker 必填 |
| 其他荣誉 | `awards` | 荣誉名称 `awardsName` Input 必填最长 25 |
| 作品信息 | `works` | 作品名称 `worksName` 必填最长 25；作品链接 `worksLink` 必填 URL 最长 255 |

### 其他区块

| 区块 | 容器 | 说明 |
| --- | --- | --- |
| 推荐码 | `.recommend-code`，`h3#deliveryInfo` | 普通 Input，不在 Form 内，无 name；非必填 |
| 意向选择 | `.intended-location`，`h3#deliveryInfo` | `Form.Item name="workLocationCodes"` 多选 Select，必填（留用实习时禁用）；选项来自职位 `workLocationDicts` |
| 附件简历 | `h3#upload-resume` | 上传 + “解析覆盖”，会覆盖表单内容 |
| 其他附件 | `h3#resume-attachment` | 多文件上传，100M 限制 |
| 留用自评 | `h3#InternSelfEvaluation` | 仅留用实习出现；`internSelfEvaluation.output/growth/futurePlan` 三个 TextArea 必填最长 3000 |

### DOM 定位隐患（源码可确认）

1. `h3#deliveryInfo` 重复：推荐码与意向选择各渲染一个。
2. 通用列表分组的外层 `div` 与 `h3` 使用同一个 id（如 `interShips`），页面存在重复 id。
3. 学校控件 `Jl` 不透传 antd 注入的 `id`，**`candidateBase.school` 与 `educations[i].school` 在 DOM 中没有 id**，只能按 label + 容器定位。
4. 其余 `Form.Item` 直接子控件按 antd v4 规则获得 `id = name 路径以 "_" 连接`（如 `candidateBase_name`、`educations_0_faculty`），需实站核验。

## 五、值域证据（2026-12-08 匿名抓取）

| 字典 | 条数 | 值域 |
| --- | --- | --- |
| `gender` | 2 | `M=男`、`F=女` |
| `identityType` | 6 | `certificate=身份证`、`passport=护照`、`HKCertificate=香港身份证`、`TWCertificate=台湾身份证`、`PermitforTW=台湾居民来往大陆通行证`、`PermitforHK=港澳居民来往内地通行证` |
| `educationBackground` | 6 | `senior=高中`、`dazhuan=大专`、`bachelor=本科`、`master=硕士研究生`、`MBA=MBA/EMBA`、`doctor=博士研究生` |
| `score` | 7 | `5=前5%`、`10=前10%`、`20=前20%`、`30=前30%`、`40=前40%`、`50=前50%`、`other=其他` |
| `author` | 3 | `fisrt=一作`、`sencond=二作`、`third=三作`（站点原始拼写） |
| `language` | 11 | 英语、法语、西班牙语、俄语、德语、葡萄牙语、日语、印尼语、土耳其语、阿拉伯语、泰语 |
| `listenSpeakAbility` / `readWriteAbility` | 各 4 | `ok=一般`、`fine=良好`、`familiar=熟悉`、`profession=精通` |
| `familiarDegree` | 4 | `ok=一般`、`good=良好`、`familiar=熟悉`、`proficient=精通` |
| `itSkill` | 54 | Access、SPSS、Python、Java、C/C++、SQL Server、MySQL、Hive、Hadoop、Linux、Matlab、R 语言等 |
| `recruitSource` | 26 | 官网、公众号、内推、牛客、实习僧、BOSS、猎聘等；`otherSource=其他渠道` 触发补充输入 |
| `workType` | 2 | `intern=实习`、`fulltime=正式工作` |
| 国家 `getCountry` | 246 | `CHN=中国` 等 |
| 区号 `getCountryPhone` | 250 | `code` 与 `name` 同为 `+86` 等 |
| 学校 `schools` | 3127 | 全部带 `code`，`name` 为中文校名 |
| 专业 `professions` | 967 | `code` 为专业代码，`name` 为中文专业名 |

## 六、联动、派生与跨字段约束

1. **身份证派生**：证件号码通过 18 位正则时，站点写入 `birthdate`（第 7–14 位）与 `genderCode`（第 17 位奇偶），并把号码转大写。
2. **国家联动**：国家地区选 `CHN` 时自动把证件类型设为 `certificate`，并触发一次身份证派生。
3. **禁用条件**（挂载时快照）：
   - 证件号码已有值 → 输入框 `disabled`。
   - 证件类型：国家为 `CHN` 或已有投递记录 → `disabled`。
   - 国家地区：已有投递记录且已有值 → `disabled`。
4. **教育联动**：最高学历、最高学历学校、最高学历专业任一变更时，若教育经历只有一条空记录，站点把三者写入该记录（专业写入 `professionCode`）。
5. **毕业日期一致性**：`graduateDate` 必须与教育经历中最大结束日期同日，否则写入错误“最高学历毕业日期与教育经历毕业不同需更改”并滚动到该字段。
6. **本科记录门禁**：最高学历为本科、硕士、MBA 或博士时，教育经历必须存在大专或本科记录，否则拒绝保存并滚动到教育经历。
7. **毕业时间范围**：投递页用子项目 `graduateStartTime` / `graduateEndTime` 判断，超出范围弹确认框“继续投递”，不阻断。
8. **作品门禁**：职位 id 为 `3680` 时作品信息必填并弹提示；本职位 `12686` 不适用。

## 七、多记录与按钮语义

1. 每组是 `Form.List`，只有 `add` / `remove`，**没有记录级保存**，全部记录一次性提交。
2. “添加”只渲染在最后一条记录上；教育经历在记录数大于 1 时才渲染“删除”，其余分组每条都渲染“删除”。
3. 空分组只渲染一个“添加”按钮，容器额外带 `no-content` class。
4. 增栏成功判据是记录数增长，不是点击成功。
5. 页面无自动保存；`onValuesChange` 只有第 4 条教育联动一处。

## 八、职位事实（`id=12686`）

| 项 | 值 |
| --- | --- |
| 名称 | 【快Star】大模型推理/训练优化工程师 |
| `positionNatureCode` | `fulltime`（应届） |
| `recruitSubProjectCode` | `20271779425607`（2027 应届生） |
| `workLocationDicts` | 仅 `北京 / beijing` |
| 毕业时间范围 | 2025-01-01 ~ 2027-10-31 |
| `positionStatusCode` | `Release` |

## 九、禁止动作

登录、验证码、条款勾选、附件简历上传、解析覆盖、其他附件上传、保存简历、投递简历、取消、删除记录。

## 十、DOM 取证缺口（阻塞编码）

已取证（2026-12-15，ego 浏览器接管已登录页面，只读检查）：

1. 三个日期输入框全部 `readonly`，键入加回车不可能提交。
2. 面板流程是「日期视图 → 点年份按钮 → 十年面板 → 点年份 → 直接回日期视图」，没有月份面板。
3. 十年面板头部只有 `super-prev-btn`、`decade-btn`、`super-next-btn`；日期视图头部有 `prev-btn`、`year-btn`、`month-btn`、`next-btn`。
4. 范围选择器渲染两个面板，面板没有 `ant-picker-panel-focused`；结束输入框没有 id。
5. 关闭动画期间面板节点仍在 DOM，此时点击会把新面板整个关掉。

仍需在用户授权的真实登录页面上取证：

1. antd 生成的字段 id 是否与 `name` 路径一致；`noStyle` 控件与 RangePicker 的 id 归属。
2. Select 下拉的挂载位置、虚拟列表渲染、搜索过滤与关闭信号。
3. 学校控件双模切换（“这里添加”/“返回选择”）的 DOM 与事件。
4. 结束留空是否代表“至今”并通过必填校验。
5. 单选、文本、文本域的写入与回读方式；错误态 class 与滚动行为。
6. “添加”“删除”按钮的真实节点，以及增栏后的 DOM 变化。
7. 派生字段在写入后的实际表现（出生日期、性别是否被站点覆盖）。
8. 已有值、禁用控件、已有投递记录时的真实页面状态。

取证方式：`npm run capture:site-source -- --url "https://campus.kuaishou.cn/recruit/campus/e/#/campus/job-info/12686/apply" --name kuaishou`，由用户自行登录并手动操作控件；脚本不登录、不上传、不保存、不提交。
