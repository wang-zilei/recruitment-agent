# 拼多多校园招聘简历页源码契约（2026-12-09）

## 一句话结论

拼多多简历页是 Next.js + antd v4 + 自研 rocket 组件的混合表单，**每条记录必须先点自己的「保存」才能新增下一条**，且教育/语言记录存在 Web 简历没有建模的必填字段，因此「填写」可自动化，「保存」只在必填全部可解时执行。

## 1. 页面与路由

| 项 | 值 |
| --- | --- |
| 入口 | `https://careers.pddglobalhr.com/campus/personal-center/resume-detail` |
| 页面 chunk | `pages/personal-center/resume-detail-44ba7df9404fab05.js`（105843 B，SHA256 `df338390c3b802d7142a96e81ac902913c1bab80130d2acfc4bbe2ce53a0c9d0`） |
| 页面模块 | `95207`（页面编排）、`69482`（教育）、`53858`（语言）、`75864`（证书）、`5072`（自我评价）、`9829`（社交账号）、`56968`（基本信息） |
| 登录态 | 未登录时渲染 `no-login` 组件；`userInfoFetched` 后才渲染表单 |
| 整页提交 | **无**。页面只有各区块自己的「保存」和文件上传，没有任何投递/提交按钮 |
| 自动保存 | **无**。只有显式点击保存才写库 |

区块 id 稳定，可直接作为锚点：`#basic`、`#certificate`、`#education`、`#language`、`#selfAssessment`、`#account`、`#resume`、`#workFile`。

## 2. 接口契约

| 用途 | 接口 | 备注 |
| --- | --- | --- |
| 简历读取 | `api/recruit/resume/query` | 响应 `result` 为加密串，前端解密后渲染 |
| 基本信息保存 | `api/recruit/resume/person/info/edit` | body `{personBasicInfoDto:{guid,...}}` |
| 教育增/改/删 | `api/recruit/resume/education/{add,edit,delete}` | 有 `guid` 走 edit，无 guid 走 add |
| 语言增/改/删 | `api/recruit/resume/language/skill/{add,edit,delete}` | |
| 语言门控 | `api/recruit/resume/other/language/skill/update` | body `{hasOtherLanguageSkill:boolean}` |
| 证书增/改/删 | `api/recruit/resume/certificate/{add,edit,delete}` | 必填附件 |
| 社交账号增/改/删 | `api/recruit/resume/social/account/{add,edit,delete}` | |
| 自我评价 | `api/campus/resume/self/assessment/edit` | body `{selfAssessment}` |
| 学校搜索 | `api/recruit/college/query` | body `{collegeName}` → `[{school}]` |
| 学校学历值域 | `api/campus/education/major/query` | body `{schoolNameList:[...]}` → `majorList[].dictList[{label,value}]` |
| 值域字典 | `api/campus/register/dict` | codes：`NATION`、`CARD_TYPE`、`LANGUAGE_TYPE`、`SELF_ASSESSED_LEVEL`、`RELATED_CERTIFICATES`、`TRANSLATION_EXPERIENCE`、`INTERPRETATION_EXPERIENCE`、`STUDY_OVERSEA_LIVING_EXPERIENCE` |
| 枚举 | `api/campus/careers/enum` | `campusScholarshipTypeEnumAll` 等 |
| 地区级联 | `api/campus/register/location` | 省 → 区/县，`value` 为区划码 |

`person/info/edit`、`education/*`、`certificate/*`、`social/account/add` 的请求体带 `config.encrypted`，日志里只能看到密文。

## 3. 字段与校验契约

### 3.1 基本信息（单记录，区块级「保存」）

| 字段 | 控件 | 必填 | 长度/校验 | 备注 |
| --- | --- | --- | --- | --- |
| `name` 姓名 | text | 是 | 200 | |
| `gender` 性别 | radio | 是 | 男/女 | 默认值「男」 |
| `nation` 民族 | select | 是 | 57 项字典 | |
| `birth` 出生年月 | month picker | 是 | `YYYY-MM` | 禁选当前月之后 |
| `areaCode` / `phone` 手机号 | select + text | 是 | — | **`canEditPhone=false` 时整体 disabled** |
| `cardType` 证件类型 | select | 是 | 8 项字典 | |
| `cardNo` 证件号码 | text | 是 | 50，按 `cardType` 校验 | `trigger: onBlur` |
| `graduateSchool` 毕业学校 | rocket-select 远程搜索 | 是 | 100 | 只能从候选点选 |
| `graduateCollege` 毕业学院 | text | 是 | 200 | |
| `speciality` 毕业学校专业 | text | 是 | 100 | |
| `educationBackground` 最高学历 | select | 是 | 博士/硕士/本科/大专/中专/高中/初中/小学 | |
| `scholarshipType` 奖学金类型 | select | 否 | 17 项，末项「无」 | |
| `email` 邮箱 | text | 是 | 50，邮箱格式 | `canEditEmail=false` 时 disabled；教育邮箱只出提示 |
| `webChat` 微信号 | text | 否 | 30，禁止中文 | |
| `currentAddress` 现家庭住址 | cascader | 是 | 省 + 区/县 | 取叶子码 |
| `awards` 评奖评优/竞赛获奖 | textarea | 条件必填 | 500 | 仅职位类型为 TECHNOLOGY 时必填 |
| `theoryPublish` 发表论文情况 | textarea | 条件必填 | 500 | 同上 |
| `photoFile` 照片 | upload | 否 | png/jpg/jpeg ≤2M | 自动化禁止 |

### 3.2 教育经历（记录级「保存」，最多 10 条）

| 字段 | 控件 | 必填 | 值域 |
| --- | --- | --- | --- |
| `startDate` 开始年月 | month picker | 是 | `YYYY-MM` |
| `endDate` 毕业年月 | month picker | 是 | 必须 ≥ 开始年月 |
| `school` 学校名称 | rocket-select 远程搜索 | 是 | `college/query` 候选 |
| `education` 学历 | select | 是 | **动态**：选中学校后由 `education/major/query` 的 `dictList` 决定 |
| `speciality` 专业名称 | text | 是 | 100 |
| `rank` 成绩排名 | select | 是 | `top10%` / `top30%` / `top50%` / `其他` |
| `college` 学院 | text | 是 | 100 |
| `laboratory` 实验室 | text | 否 | 100 |
| `degreeType` 学历类型 | select | 是 | 统招全日制 / 统招非全日制 / 海外及港澳台 / 自考 / 其他 |
| `hasPostgraduateRecommendation` 是否保研 | select | 条件 | `education=硕士` 且 `degreeType=统招全日制` |
| `hasPreAssociateDegree` 是否专转本等 | select | 条件 | `education=本科` |
| `hasDeparture` 是否有出境记录 | select | 条件 | `degreeType=海外及港澳台` |
| `hasOffline` 是否线下授课 | select | 条件 | `hasDeparture` 为真 |
| `offlineDuration` 线下累计时长 | select | 条件 | 1-6个月 / 7-12个月 / 一年以上 |

条件字段一律 `validate: isBoolean(value) || '请选择'`，即「否」是合法值，但**必须显式选择**。

### 3.3 语言能力（门控 + 记录级「保存」，最多 10 条）

- 门控 `hasOtherLanguageSkill`（rocket-radio 是/否）。切到「否」会弹确认框并清空已填语言。
- 列表为空时点「添加语言能力」会自动插入一条 `type=英语` 的记录。
- `type` 语种候选项会**排除其他记录已用语种**。

| 字段 | 控件 | 必填 | 值域 |
| --- | --- | --- | --- |
| `type` 语种 | rocket-select（可搜索） | 是 | `LANGUAGE_TYPE` 字典 |
| `selfAssessmentLevel` 等级自评 | rocket-select | 是 | 母语者 / 完全专业水平 / 专业工作水平 / 工作水平 / 有限工作水平 / 初级水平 |
| `relatedCertificates` 相关证书 | rocket-select **多选** | 是 | `RELATED_CERTIFICATES`，按语种 `relatedDictList` 过滤 |
| `translationExperience` 笔译经验 | rocket-select | 是 | 1年以下 / 1-3年 / 3年以上 / 无 |
| `interpretationExperience` 口译经验 | rocket-select | 是 | 同上 |
| `studyOverseaLivingExperience` 留学/生活经验 | rocket-select | 是 | 10年及以上 / 3-10年 / 1-3年 / 1年以下 / 无 |
| `certificateFiles` 证书附件 | upload | 否 | 最多 3 个，≤10M |

### 3.4 个人证书（记录级「保存」，最多 20 条）

`certificateName`（text，必填，200）+ `certificateFiles`（upload，**必填**，1 个，≤10M）。附件必填意味着自动化无法完成保存。

### 3.5 社交账号（记录级「保存」，最多 20 条）

`platform`（text，必填，100）+ `account`（text，必填，500）。

### 3.6 自我评价（单记录，记录级「保存」）

`selfAssessment`（textarea，必填，maxLength 10000）。无值时显示「添加自我评价」按钮；保存走 `self/assessment/edit`。

### 3.7 上传区

`#resume` 简历（doc/docx/pdf ≤10M）、`#workFile` 作品（rar/zip ≤100M）、基本信息照片。全部为文件上传，自动化禁止。

## 4. 记录状态机（源码级）

```
展示态(删除/编辑) --点「编辑」--> 编辑态(取消/保存)
编辑态 --点「保存」--> 校验全部字段 --> 通过则 add/edit 接口 --> 展示态
编辑态 --点「取消」--> resetFields(服务端列表) --> 展示态；未保存的新记录直接消失
展示态 --点「删除」--> Popconfirm「确定删除这段经历？」--> 确定 --> delete 接口 --> 移除
任意记录处于编辑态时：点「添加」或点其他记录「编辑」--> message.warning 拒绝
```

关键约束：**只要有一条记录停在编辑态，该区块就无法新增下一条**。因此多记录必须严格按 `填写 -> 保存当前记录 -> 展示态 -> 新增 -> 下一条` 推进。

## 5. 与其他大厂的差异

| 维度 | 拼多多 | 影响 |
| --- | --- | --- |
| 保存粒度 | 每条记录独立「保存」，无整页保存 | 必须实现 `save_record` |
| 新增前置 | 有编辑态记录时禁止新增 | 保存失败会连带阻断后续记录 |
| 值域 | 学历随学校动态变化；语种随其他记录排除 | 必须在写入时读实时选项 |
| 学校 | 只能点选远程候选，自由输入不会落值 | 候选缺失即人工 |
| 条件必填 | 保研/专转本/出境/线下授课/笔译/口译/留学 | Web 简历无对应事实，阻断保存 |
