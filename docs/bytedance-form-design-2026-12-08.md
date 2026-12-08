# 字节校招简历表单适配设计

更新时间：2026-12-08　目标页：`https://jobs.bytedance.com/campus/resume/edit`（`spread` 等 query 不影响结构）

## 结论

1. **设计已落地并完成实站验收**。适配器按本文实现，登录态运行时取证与实站结果见 `docs/bytedance-runtime-evidence-2026-12-08.md`：33 个动作、32 个写入并回读通过、0 失败、0 残留弹层、0 保存/提交/上传。
2. 字节与京东、阿里、平安最大的结构差异是**没有记录级保存**。整页只有一个 `[data-test="saveResumeBtn"]`，点击后整份简历一次提交并跳到 `/resume/view`。因此不使用 `save_record`，多记录靠增栏后重新采集与规划。
3. 字段定位以 DOM 三属性为准：`data-form-field-id`（标准字段是字段名，自定义字段是 19 位 object id）、`data-form-field-name`、`data-form-field-i18n-name`。页面内嵌的 `resume_form_schema` 是契约来源与校验依据，不作为运行时依赖。
4. 日期精度与京东不同。起止时间是**年月**（`YYYY-MM`），获奖时间是**年**；页面**没有"至今"入口**，资料缺结束时间时交人工。
5. 学校、证书名称、竞赛名称**必须命中候选**。程序写入的自由文本在失焦后会被清空或回退，因此未命中即交人工。

## 1. 证据与复现

| 证据 | 获取方式 | 落盘 |
| --- | --- | --- |
| 表单 schema：字段、类型、必填、可见、静态选项、建议项、日期精度 | 匿名 GET 页面 HTML → `#js-websiteInfo` → `website_info.resume_form_schema` | `docs/bytedance-resume-form-schema-2026-12-08.json` |
| 服务端必填配置 | 同上 → `website_info.resume_form_config` | `docs/bytedance-resume-form-config-2026-12-08.json` |
| 动态值域 | 匿名 GET `/api/v1/common/setting` | `docs/bytedance-common-setting-2026-12-08.json` |
| 抓取元信息与 SHA256 | 同上 | `docs/bytedance-contract-meta-2026-12-08.json` |
| 前端源码：接口表、控件解析、payload、校验、按钮 | 页面引用的 37 个同步 chunk 与 161 个 async chunk | 未落盘，按 §1.1 定位 |
| 登录态运行时取证与实站结果 | 用户已登录的 ego 浏览器空间，只读采集与合成资料执行 | `docs/bytedance-runtime-evidence-2026-12-08.md` |
| 脱敏 Fixture | 真实 DOM 剥离值与脚本 | `fixtures/bytedance/application.html` |

复现命令：`node scripts/bytedance-contract-capture.mjs docs`。只用无状态 HTTP，不登录、不带 Cookie、不触碰用户简历数据。

### 1.1 源码定位

| chunk | 内容 |
| --- | --- |
| `9455.*.js` | 接口表（module 60877）、字段名映射（module 22711）、默认必填配置、值域 store |
| `3173.*.js` | schema → Formily 转换、控件解析、校验器、payload 变换（module 21617） |
| `5850.*.js` | 字段名 → 控件覆盖规则、学校搜索、复合控件校验 |
| `5421.*.js` | 简历编辑页容器：按钮、提交、验证码、姓名一致性确认 |
| `9200.*.js` | PC 表单组件与类名：ArrayCards、addMore、UD 控件、日期范围面板 |

## 2. 数据契约

### 2.1 接口

Base：`https://jobs.bytedance.com/api/v1`

| 用途 | 方法 | 路径 | 匿名结果 |
| --- | --- | --- | --- |
| 读简历 | GET | `/user/latest/resume` | 401 |
| 新建简历 | POST | `/user/resumes/` | 401 |
| 更新简历 | PUT | `/user/resumes/{id}` | 401 |
| 草稿 | POST | `/user/resume/draft` | 401 |
| 值域 | GET | `/common/setting` | 200 |
| 城市树 | GET | `/config/location/nodes`（无尾斜杠） | 200 |
| 国籍 | GET | `/config/location/nationalities`（无尾斜杠） | 200 |
| 期望城市配置 | GET | `/user/preferred_city/` | 401 |
| 学校搜索 | POST | `/info_session/suggestion/`，body `{filter:{entity_type:1,lang:0},limit:20,query}` | 匿名不可用（POST 405，GET 落到 SPA），需登录态确认 |
| 自定义字段 schema | GET | `/user/di/{id}` | 401 |

保存请求体：`{resume_id, resume, portal_type}`。新建时 `resume_id` 为空走 POST。

### 2.2 提交 payload 的字段改名

| 模块 | 表单字段 | 提交字段 | 变换 |
| --- | --- | --- | --- |
| basic | `name` / `email` | `name` / `email` | 直传 |
| basic | `mobile`（复合） | `mobile_number` + `country_code` | 拆分 |
| basic | `identification`（复合） | `identification{identification_type, code}` | 拆分；有类型无号码时类型置空 |
| education | `field_of_study` | `major` | 改名 |
| education / internship / career / project | `start_end_time{start_time,end_time}` | `start_time` / `end_time` | 毫秒时间戳；`"-"` → `-1` |
| internship | `title` | `position` | 改名 |
| internship / career / project / works | `desc` | `description` | 改名 |
| award | `name` / `date` | `title` / `award_time` | 年份补 `-01` 后转时间戳 |
| 自定义字段 | object id 键 | `customized_data[module][object_id]` | 按 object id 聚合 |

### 2.3 值域

| 字段 | 来源 | 取值 |
| --- | --- | --- |
| `degree` 学历 | common/setting | 博士 / MBA / 硕士 / 本科 / 大专 / 高中 / 专职 / 初中 / 小学 / 其他 |
| `education_type` 学历类型 | common/setting | 海外及港澳台 / 统招全日制 / 统招非全日制 / 自考 / 其他 |
| `academic_ranking` 成绩排名 | common/setting | 前 5% / 前 10% / 前 20% / 前 30% / 前 50% / 其他 |
| `language` 语言 | common/setting | 29 项，含英语、法语、日语、韩语、德语、俄语 |
| `proficiency` 精通程度 | common/setting | 入门 / 日常会话 / 商务会话 / 无障碍沟通 / 母语 |
| `identification_type` 证件类型 | common/setting | 中国 - 居民身份证等 7 项 |
| `sns_type` 社交平台 | common/setting | 微信 / QQ / 领英 / 脉脉 / 微博 / Github / 知乎 / 脸书 / 推特 / WhatsApp / 个人网站 |
| 区号 | common/setting | 251 项，`CN_1` 为中国大陆 86 |
| 竞赛名称 / 证书名称 | schema `suggestions` | 只能从候选中选择，未命中交人工 |
| 婚姻状况 / 紧急联系人关系 | schema 静态 `options` | 已婚、未婚；父母、配偶、子女、兄弟姐妹等 |
| 学校 | 搜索接口 | 命中取 `name`；未命中交人工 |
| 城市 | 城市树 | `location.code` + `i18n_name` |

### 2.4 schema → 控件解析规则

源码 `5850` 的 `w(moduleKey, field)` 决定最终控件，优先级从高到低：

| 条件 | 控件 |
| --- | --- |
| `attachment_resume_list.attachment_resume` | 简历附件（文件，禁止操作） |
| `basic_info.mobile` | 复合：区号下拉 + 号码输入；适配器拆成号码与类型两个字段 |
| `basic_info.identification` | 复合：证件类型下拉 + 号码输入；适配器拆成号码与类型两个字段 |
| `basic_info.email` | 文本 |
| `basic_info.preferred_city_list` | 城市多选 |
| `basic_info.current_city` / `hometown_city` / `registered_city` | 城市单选 |
| `type = date_range` | 日期范围：两个输入 + 面板 |
| `type = date_select` | 单日期，精度由 `date_precision` 决定 |
| `type = text` 且有 `suggestions` | 搜索框，必须命中候选 |
| `education_list.school` | 学校搜索（覆盖 schema 的 `text`），必须命中候选 |
| `works_list.attachment` | 作品附件（文件，禁止操作） |
| 其余 | 直接使用 schema 的 `type` |

### 2.5 模块总览

| 模块 key | 名称 | repeatable | 模块必填 | 可见 | 自定义 | 字段数 |
| --- | --- | --- | --- | --- | --- | --- |
| attachment_resume_list | 简历 | 否 | 否 | 是 | 否 | 1 |
| basic_info | 基本信息 | 否 | 是 | 是 | 否 | 15 |
| education_list | 教育经历 | 是 | 是 | 是 | 否 | 10 |
| internship_list | 实习经历 | 是 | 否 | 是 | 否 | 4 |
| career_list | 工作经历 | 是 | 否 | 是 | 否 | 4 |
| project_list | 项目经历 | 是 | 否 | 是 | 否 | 5 |
| works_list | 作品 | 是 | 否 | 是 | 否 | 3 |
| award_list | 获奖 | 是 | 否 | 否 | 否 | 3 |
| competition_list | 竞赛 | 是 | 否 | 是 | 否 | 2 |
| certificate_list | 证书 | 是 | 否 | 是 | 否 | 3 |
| language_list | 语言能力 | 是 | 否 | 是 | 否 | 2 |
| self_evaluation | 自我评价 | 否 | 否 | 是 | 是 | 1 |
| sns_list | 社交账号 | 是 | 否 | 是 | 否 | 2 |
| emergency_contact | 紧急联系人信息 | 是 | 是 | 否 | 是 | 3 |
| person_image | 个人形象 | 否 | 是 | 否 | 是 | 1 |

### 2.6 字段明细

| 模块 | 字段 key / id | 标签 | 解析后控件 | 必填 | 可见 | 值域来源 |
| --- | --- | --- | --- | --- | --- | --- |
| attachment_resume_list | attachment_resume | 简历附件 | resume(文件) | 否 | 是 | 自由文本 |
| basic_info | name | 姓名 | text | 是 | 是 | 自由文本 |
| basic_info | mobile | 手机号码 | mobile(区号+号码) | 是 | 是 | 自由文本 |
| basic_info | email | 邮箱 | email(文本) | 是 | 是 | 自由文本 |
| basic_info | identification | 个人证件 | identification(类型+号码) | 是 | 是 | 自由文本 |
| basic_info | experience_years | 工作年限 | number | 否 | 否 | 自由文本 |
| basic_info | age | 年龄 | number | 否 | 否 | 自由文本 |
| basic_info | gender | 性别 | select | 否 | 否 | /api/v1/common/setting |
| basic_info | nationality | 国籍（地区） | nationality_select | 否 | 否 | 运行时下拉(待取证) |
| basic_info | current_city | 所在地点 | city_select | 否 | 否 | 运行时下拉(待取证) |
| basic_info | hometown_city | 家乡 | city_select | 否 | 否 | 运行时下拉(待取证) |
| basic_info | preferred_city_list | 期望工作地点 | city_multi_select | 否 | 是 | 运行时下拉(待取证) |
| basic_info | birthday | 出生日期 | str_date_select | 否 | 否 | date_precision=2 |
| basic_info | marital_status | 婚姻状况 | select | 否 | 否 | schema 静态 options |
| basic_info | current_home_address | 家庭住址 | text | 否 | 否 | 自由文本 |
| basic_info | registered_city | 户口所在地 | city_select | 否 | 否 | 运行时下拉(待取证) |
| education_list | start_end_time | 起止时间 | obj_str_date_range | 是 | 是 | date_precision=2 |
| education_list | education_type | 学历类型 | select | 是 | 是 | /api/v1/common/setting |
| education_list | school | 学校名称 | school_select（搜索，可自由输入） | 是 | 是 | 搜索接口 |
| education_list | degree | 学历 | select | 是 | 是 | /api/v1/common/setting |
| education_list | id:7480588161706838290 | 学院 | text | 是 | 是 | 自由文本 |
| education_list | field_of_study | 专业 | text | 是 | 是 | 自由文本 |
| education_list | id:7480588161707165970 | 实验室 | text | 否 | 是 | 自由文本 |
| education_list | id:7480588161707493650 | 领域方向 | text | 否 | 是 | 自由文本 |
| education_list | id:7480588161707821330 | 导师 | text | 否 | 是 | 自由文本 |
| education_list | academic_ranking | 成绩排名 | select | 是 | 否 | /api/v1/common/setting |
| internship_list | company | 公司名称 | text | 是 | 是 | 自由文本 |
| internship_list | title | 职位名称 | text | 是 | 是 | 自由文本 |
| internship_list | start_end_time | 起止时间 | obj_str_date_range | 是 | 是 | date_precision=2 |
| internship_list | desc | 描述 | long_text | 否 | 是 | 自由文本 |
| career_list | company | 公司名称 | text | 是 | 是 | 自由文本 |
| career_list | title | 职位名称 | text | 是 | 是 | 自由文本 |
| career_list | start_end_time | 起止时间 | obj_str_date_range | 是 | 是 | date_precision=2 |
| career_list | desc | 描述 | long_text | 否 | 是 | 自由文本 |
| project_list | name | 项目名称 | text | 是 | 是 | 自由文本 |
| project_list | role | 项目角色 | text | 否 | 是 | 自由文本 |
| project_list | start_end_time | 起止时间 | obj_str_date_range | 是 | 是 | date_precision=2 |
| project_list | link | 项目链接 | link | 否 | 是 | 自由文本 |
| project_list | desc | 描述 | long_text | 是 | 是 | 自由文本 |
| works_list | link | 作品链接 | link | 否 | 是 | 自由文本 |
| works_list | attachment | 作品附件 | attachment（文件，禁止） | 否 | 是 | 文件上传 |
| works_list | desc | 描述 | long_text | 否 | 是 | 自由文本 |
| award_list | name | 获奖名称 | text | 是 | 是 | 自由文本 |
| award_list | date | 获奖时间 | str_date_select | 否 | 是 | date_precision=1 |
| award_list | desc | 描述 | long_text | 否 | 是 | 自由文本 |
| competition_list | name | 竞赛名称 | text_with_suggestion | 是 | 是 | schema suggestions(可自由输入) |
| competition_list | desc | 描述 | long_text | 否 | 是 | 自由文本 |
| certificate_list | name | 证书名称 | text_with_suggestion | 是 | 是 | schema suggestions(可自由输入) |
| certificate_list | desc | 描述 | long_text | 否 | 是 | 自由文本 |
| certificate_list | start_end_time | 证书有效期 | obj_str_date_range | 否 | 否 | date_precision=2 |
| language_list | language | 语言 | select | 是 | 是 | /api/v1/common/setting |
| language_list | proficiency | 精通程度 | select | 是 | 是 | /api/v1/common/setting |
| self_evaluation | self_evaluation | 自我评价 | long_text | 否 | 是 | 自由文本 |
| sns_list | sns_type | 社交平台 | select | 是 | 是 | /api/v1/common/setting |
| sns_list | link | URL / ID | text | 是 | 是 | 自由文本 |
| emergency_contact | contact_name | 紧急联系人姓名 | text | 否 | 否 | 自由文本 |
| emergency_contact | contact_phone | 紧急联系人电话 | mobile(区号+号码) | 否 | 否 | 自由文本 |
| emergency_contact | contact_relationship | 紧急联系人与自己的关系 | select | 否 | 否 | schema 静态 options |
| person_image | person_picture | 个人照片 | image | 否 | 否 | 自由文本 |

## 3. 页面结构与定位

| 层级 | 选择器 | 说明 |
| --- | --- | --- |
| 表单 | `.resumeEditForm-wrapper .ud-formily-layout > form` | 当前页唯一 |
| 模块 | `:scope > [class*="applyFormModuleWrapper__"]` | 标题在 `.applyFormModuleWrapper-title` |
| 记录卡 | `[class*="apply-form-array-card"]` | CSS Module hash 会变，只做前缀匹配 |
| 字段行 | `.ud-formily-item[data-form-field-id]` | 见下方三属性 |
| 增栏 | `.addMore` | 文案为"添加字段" |
| 删除 | `[class*="apply-form-array-card-delete"]` | 破坏性操作，禁止自动点击 |
| 门控 | `.applyFormModuleWrapper-no-experience input[type="checkbox"]` | "没有实习经历""没有工作经历"，不自动勾选 |
| 保存 | `[data-test="saveResumeBtn"]` | 整页保存并跳转，不自动点击 |

字段行三属性：

1. `data-form-field-id`：标准字段是 `field_type.name`（如 `start_end_time`），自定义字段是 19 位 object id（如学院 `7480588161706838290`）。
2. `data-form-field-name`：表单字段名。
3. `data-form-field-i18n-name`：页面标签，用于二次校验。

控件与值位置（源码级，运行时待验）：

| 控件 | 值节点 | 占用信号 | 弹层 |
| --- | --- | --- | --- |
| 文本 | `.ud__input input.ud__native-input` | `input.value` | 无 |
| 长文本 | `.ud__textarea textarea` | `textarea.value` | 无 |
| UD 下拉 | `.ud__select__selector` | `.ud__select__selector-not-empty` | `.ud__select__list__item`，容器在表单外 |
| 日期范围 | 两个 `.throne-biz-date-range-picker-input` | `-hasValue` | `.throne-biz-date-range-picker-panel` |
| 学校搜索 | `.ud__select` 内搜索输入 | 同下拉 | 候选列表，未命中有"仍然输入"项 |
| 建议输入 | 搜索输入 | `input.value` | 建议列表，可不选 |
| 复合控件 | `.ud__select` + 文本输入 | 分别判断 | 下拉列表 |

## 4. 字段映射

### 4.1 映射表

| 页面字段 | Web 路径 | 变换 | 状态 |
| --- | --- | --- | --- |
| `basic_info.name` | `basic.fullName` | 直传 | 可写 |
| `basic_info.email` | `basic.email` | 直传 | 可写 |
| `basic_info.mobile` | `basic.phone` | 区号默认 `CN_1`（86），仅当资料未声明非中国大陆时 | 待确认区号策略 |
| `basic_info.identification` | `basic.idType` + `basic.idNumber` | 类型走别名表，号码直传 | 可写 |
| `education_list.start_end_time` | `education[].start` / `.end` | 降精度到年月；`end` 为空写"至今" | 可写 |
| `education_list.school` | `education[].school` | 搜索精确命中；未命中用"仍然输入" | 可写 |
| `education_list.degree` | `education[].level` | 别名表；仅学位时用 `academicDegree` 兜底 | 可写 |
| `education_list.education_type` | `education[].studyMode` | 别名表 | 可写 |
| 学院（自定义） | `education[].college` | 直传 | 可写 |
| `education_list.field_of_study` | `education[].major` | 直传 | 可写 |
| 导师（自定义） | `education[].tutorName` | 直传 | 可写 |
| 领域方向（自定义） | `education[].researchDirection` | 标签语义不完全一致 | 建议，待确认 |
| `internship_list.*` | `internships[]` 的 organization / role / start / end / description | 同教育 | 可写 |
| `career_list.*` | `work[]` 同上 | 同教育 | 可写 |
| `project_list.*` | `projects[]` 的 name / role / start / end / url / description | 同教育 | 可写 |
| `works_list.link` | `portfolio[].url` | 直传 | 可写 |
| `competition_list.name` / `.desc` | `awards[]` 中 `type = 竞赛奖项` 的 name / description | 自由输入 | 可写 |
| `certificate_list.name` / `.desc` | `certificates[].name` / `.description` | 自由输入 | 可写 |
| `language_list.language` | `languages[].name` | 别名表 | 可写 |
| `language_list.proficiency` | `languages[].proficiency` | 别名表 | 可写 |
| `sns_list` | `basic.wechat` | 平台固定微信，链接取微信号 | 可写 |
| `self_evaluation` | `selfEvaluation` | 直传 | 可写 |

### 4.2 别名表

| 页面字段 | Web 值 | 页面值 |
| --- | --- | --- |
| 证件类型 | 居民身份证 | 中国 - 居民身份证 |
| 证件类型 | 港澳居民来往内地通行证 | 中国 - 港澳居民来往内地通行证 |
| 证件类型 | 台湾居民来往大陆通行证 | 中国 - 台湾居民来往大陆通行证 |
| 证件类型 | 港澳居民居住证 | 中国 - 港澳居民居住证 |
| 证件类型 | 台湾居民居住证 | 中国 - 台湾居民居住证 |
| 证件类型 | 护照 / 其他 | 护照 / 其他 |
| 学历类型 | 全日制统招 | 统招全日制 |
| 学历类型 | 海外留学生 | 海外及港澳台 |
| 学历类型 | 其他 | 其他 |
| 社交平台 | 微信 | 微信 |

别名表只做同义收敛。未命中的值一律记为人工，不做模糊猜测：

1. 学历类型 `全日制非统招`、`非全日制` 在页面没有等价项（页面要求"统招"属性），保持人工。
2. 证件类型 `香港居民身份证`、`澳门居民身份证`、`外国人永久居留身份证`、`军官证`、`士兵证` 页面无对应，保持人工。
3. 学历与精通程度在 Web 是自由文本，别名表必须覆盖用户实际写法；未覆盖即人工。

### 4.3 跳过项

| 页面字段 | 原因 |
| --- | --- |
| 简历附件、作品附件 | 文件上传，禁止 |
| 实验室（自定义） | Web 无来源 |
| 期望工作地点 | Web 无来源 |
| 成绩排名 | schema `visible=false`，页面不渲染 |
| 作品描述 | Web `portfolio[]` 无描述字段 |
| 非微信社交平台 | Web 无来源 |
| 获奖模块 | schema `visible=false` |
| 紧急联系人、个人形象 | schema `visible=false` |
| 基本信息隐藏字段（性别、国籍、所在地点、家乡、出生日期、婚姻状况、家庭住址、户口所在地、工作年限、年龄） | schema `visible=false` |
| "没有实习经历""没有工作经历" | 声明类复选框，不自动勾选；已勾选时该模块无增栏按钮，整组交人工 |
| 保存、删除、条款、验证码 | 禁止动作 |

## 5. 动作状态机与失败作用域

### 5.1 状态链

`定位表单 → 读 schema → 采集模块与记录卡 → 生成计划 → 逐卡填写并回读 → 增栏 → 重采集重规划 → 结束（不保存）`

与平安的差异：字节没有"保存当前记录 → 展示态 → 新增"这一段，增栏后直接进入下一张空白卡。

### 5.2 动作集

| 动作 | 用途 |
| --- | --- |
| `set_text` | 文本、长文本、建议输入框、链接 |
| `select_option` | UD 下拉、复合控件的区号与证件类型 |
| `set_date_range` | 起止时间，年月精度 |
| `add_record` | 空模块用 `[class*="apply-form-array-card-add"]`；非空模块用最后一张卡 `[class*="apply-form-array-card-operate"]` 内的添加按钮 |
| `read_field` | 回读 |
| `save_record` | **不使用**。整页保存由用户完成 |

### 5.3 失败作用域

| 失败 | 作用域 | 处理 |
| --- | --- | --- |
| 下拉无候选 | 字段 | 返回 `page_option_not_found`，记人工并继续 |
| 文本写入后回读不一致 | 字段 | 尝试回滚；无法确认则停止后续写入 |
| 弹层未关闭 | 字段 → 整页 | `try/finally` 关闭；仍残留则整页停止 |
| 日期精度不足（资料只有年） | 字段 | `date_precision_insufficient`，记人工 |
| 学校搜索无精确候选 | 字段 | 走"仍然输入"；不可用则记人工 |
| 增栏后记录数未增长 | 记录组 | 阻断该组，其它组继续 |
| 整卡字段全部为人工 | 记录组 | 现有 `recordTaskCanAdvance` 会阻断该组，需评估是否放宽 |
| 路由变化或表单消失 | 整页 | 停止 |
| 姓名一致性确认弹窗、短信验证码弹窗 | 整页 | 停止并交人工，不自动确认 |
| 保存、提交、上传、条款 | — | 不执行 |

## 6. 运行时能力核对

| 能力 | 现状 | 结论 |
| --- | --- | --- |
| `add_record` | 运行时支持，成功后重采集重规划，`attempted` 集合防死循环 | 可用 |
| `save_record` | 不需要 | — |
| 记录推进判据 | `recordTaskCanAdvance` 要求非人工动作全部 filled + verified | 可用，注意整卡全人工的阻断 |
| 记录组失败隔离 | `blockedGroups` + `groupLocalSaveFailure` | 可用 |
| 候选缺失继续 | 运行时把 `page_option_not_found` 记为人工 | 适配器必须返回该原因 |
| `addButtonId` | 现有字节适配器写死 `null` | **必须补**，否则 `pendingRecordSaveGroup` 会阻断所有需要增栏的组 |
| 模糊匹配 | 运行时无法记录 `mappingTier` | 字节拒绝模糊命中，只用精确与别名 |

## 7. 适配器改造方案

编码门禁通过后按阶段执行，每阶段单独验收：

1. **P0 采集层**：从 `#js-websiteInfo` 读 `resume_form_schema`，按模块、记录卡、字段行三属性生成 `PageSnapshot`；去掉硬编码 `items`；登记增栏按钮为 `semanticRole: 'add_record'` 并回填 `addButtonId`；已有值只传 `occupied`。
2. **P1 写入器**：UD 下拉、年月日期范围、学校搜索、复合手机号与证件、建议输入框五类；每类都要有"值从哪读"的实测证据和 `try/finally` 关闭弹层。
3. **P2 增栏与多记录**：按记录数增长判定成功；增栏后重新采集与规划；失败只阻断本组。
4. **P3 验收**：先脱敏 Fixture，再真实 Chrome 字段级验收。

## 8. 登录态取证清单

一次取证覆盖全部状态，避免串行返工：

1. 初始态整页 DOM：可见模块、每模块卡数、字段行三属性。
2. 已保存态与编辑态差异：已有值在哪些节点。
3. 增栏前后 DOM：卡数变化、`addMore` 位置、空模块点击是否新增首卡。
4. 每类下拉：打开方式、选项节点、值节点、关闭条件、是否可搜索。
5. 日期范围面板：年月面板结构、两端写入顺序、"至今"入口、关闭条件、回读方式。
6. 学校搜索：候选节点、精确命中、未命中的"仍然输入"项。
7. 复合控件：区号与证件类型下拉、号码输入的 DOM 与回读。
8. 建议输入框：是否必须失焦或回车才提交值。
9. 校验失败态：错误文案节点、是否阻断保存。
10. 姓名一致性确认弹窗与短信验证码弹窗的触发条件与 DOM。
11. 是否存在草稿写入：观察 `/user/resume/draft` 是否被调用。
12. 保存后的跳转与页面还原方式。

## 9. Fixture 场景清单

脱敏 Fixture 只复现已取证的结论，不替代真实页面：

1. 空表单：12 个可见模块，教育、实习、项目各一张空卡。
2. 已有值：教育两张卡其中一张已填，实习一张已填。
3. 多记录：教育三条，需增栏两次。
4. 空模块：作品、证书、社交账号只有标题，需新增首卡。
5. 下拉：学历、学历类型、语言、精通程度、证件类型的精确命中与候选缺失。
6. 日期范围：年月精度、跨年、"至今"。
7. 学校搜索：命中与未命中。
8. 复合控件：区号加号码、证件类型加号码、只有类型没有号码的校验。
9. 建议输入框：竞赛名称与证书名称自由输入。
10. 门控：已勾选"没有实习经历"时实习组跳过。
11. 失败组并存：工作经历增栏失败，教育与项目继续。
12. 禁止动作：保存、删除、上传、条款均为 0 次。

## 10. 验收门禁（已完成）

实站结果见 `docs/bytedance-runtime-evidence-2026-12-08.md`。B 级已通过：真实 Chrome、用户授权页面、含增栏与多记录、逐字段回读、0 保存/提交/上传、验收后已还原页面。

### 原门禁表



| 级别 | 样本 | 通过标准 | 可否宣称实站可用 |
| --- | --- | --- | --- |
| A 脱敏 Fixture | §9 全部场景 | 结构、控件行为、逐字段回读 | 否 |
| B 真实 Chrome | 用户真实确认简历 + 页面已有值 + 多记录 | 逐字段填写并回读，含增栏 | 是 |

B 级必须给出 `filled / manual / failed` 数字，并满足：残留弹层 0、保存 0、提交 0、上传 0、声明复选框未勾选、验收后页面已还原。

## 11. 对旧证据的修正

`docs/bytedance-site-evidence.md` 中的以下结论已被源码推翻，需同步修订：

| 旧结论 | 源码结论 |
| --- | --- |
| 竞赛名称是搜索下拉 | `text_with_suggestion`，可自由输入，建议项只作候选 |
| 证书模块只有标题 | schema 中 `certificate_list` 可见，空模块需新增首卡 |
| 社交账号模块只有标题 | schema 中 `sns_list` 可见，字段为平台下拉加链接 |
| 作品模块只有标题 | schema 中 `works_list` 可见，字段为链接、附件、描述 |
| 未说明日期精度 | 起止时间为年月，获奖时间为年 |
| 未说明保存方式 | 无记录级保存、无定时自动保存，只有整页保存按钮 |
| 未说明字段来源 | 全部字段来自页面内嵌 schema，自定义字段用 object id 定位 |
