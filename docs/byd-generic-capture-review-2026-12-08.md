# 比亚迪通用填写日志复盘（2026-12-08）

会话：`7da71402-1ac2-44bb-b0d4-5d4887a2f13c`  
页面：`https://job.byd.com/portal/pc/`  
扩展/运行时：`0.2.2 / 0.2.2`  
路由：`generic / ark-server-v1`

完整脱敏采集 JSON 见 `docs/byd-generic-capture-2026-12-08.json`。

## 结论

1. 有抓取，而且抓到了 5 个区块、最终 63 个字段明细。
2. 抓取结构不算正确。首轮只捕捉到 34 个字段，后续随着新增记录动作才增长到 43、51、63，说明它不是一次性建立了完整页面模型。
3. 日期范围被拆成多个 `search_select`，没有合并为 `date_range`；教育起止、实习起止、项目起止均有这个问题。
4. 与比亚迪源码中的表单模型比对，至少缺少意向职位一/二/三、是否服从调剂、是否服从工作地点安排等字段。
5. 本次服务端 `/v1/config` 返回 `modelMode: mock`、`modelConfigured: false`。也就是说本轮没有运行 AI 字段补齐和模型选项裁决，只运行了本地精确规则。

## 抓取计数

| 阶段 | 字段数 | 映射数 | 动作/人工 |
| --- | ---: | ---: | --- |
| 首次 capture | 34 | 11 | 22 actions / 23 manual |
| 增栏后 capture | 43 | 6 | 16 / 37 |
| 继续增栏后 capture | 51 | 9 | 18 / 42 |
| 最终 capture | 63 | 11 | 19 / 52 |
| 最终回读 | - | - | 14 filled / 7 failed / 42 manual / 11 skipped |

## 最终抓取结构

### 基本信息：30 个

姓名[text]、性别[search_select]、国籍[search_select]、籍贯[cascade]、民族[search_select]、政治面貌[search_select]、证件类别[search_select]、证件号码[text]、出生日期[search_select]、年龄[readonly]、电话所在区域[search_select]、移动电话[text]、电子邮箱[text]、微信号[text]、家庭住址[textarea]、宣讲城市[search_select]、意向工作地点一[search_select]、意向工作地点二[search_select]、是否在比亚迪工作过[search_select]、公司内是否有亲属[search_select]、获知渠道[search_select]、内推码[search_select]、最低期望年薪[text]、最高期望年薪[text]、应届生届别[text]、学习成绩[text]、成绩排名[search_select]、最高学历的挂科门数[text]、是否受过处分[search_select]、特长爱好[textarea]。

### 教育经历：13 个

学历[search_select]、是否全日制[search_select]、毕业学校[search_select]、分校区[text]、校区所在地址[cascade]、是否境外教育[search_select]、起止时间[search_select]、起止时间[search_select]、是否统招[search_select]、专业[search_select]、专业类别[text]、标准学制[search_select]、特殊情况说明[text]。

### 实习经历：8 个

公司/单位名称[text]、起止时间[search_select]、起止时间[search_select]、是否有境外工作经验[search_select]、工作地点[search_select]、部门[text]、岗位（职务）名称[text]、工作描述[textarea]。

### 项目经历：8 个

两条项目记录，每条各有：项目名称[text]、起止时间[search_select]、起止时间[search_select]、项目内容[textarea]。

### 语言能力：4 个

语种[readonly]、语言等级[search_select]、成绩[text]、获得时间[search_select]。

## 与比亚迪源码表单模型比对

源码中的主要数据模型包括：

| 模型 | 源码字段 |
| --- | --- |
| `personInfoForm` | name、sex、nationality、nativePlace、national、politicalStatus、region、mobilePhone、email、idCardType、idCard、birthDay、age、yearsOfService、address、wxCode、telephoneType |
| `applyIntentionForm` | preachCity、intentionJobTypeOne、intentionJobTypeTwo、intentionJobTypeThree、isObeyRegulation、intentionWorkPlaceOne、intentionWorkPlaceTwo、isObeyWorkPlace |
| `addInfoForm` | isWorkedForBYD、anyRelaWorkInBYD、accessWay、jobNumberOfRec、lowExpectedAnnualSalary、highExpectedAnnualSalary、hobby、score、rank、failedCoursesNum、failedCourses、isDiscipline、disciplineReason、otherAccessWay、graduateSector |
| `eduInfoForm` | schoolOfGradu、branchCampus、recordOfSchool、fullTimeOrNot、isOverseas、isRecruitment、eduTimeRange、startTime、endTime、majorName、majorCategory、actualMajorName、researchDirection、graduateSector |
| `workExperForm` | companyName、startTime、endTime、workPlace、isOverseasWork、overseasWorkPlace、dep、position、workDesc |
| `projectExperForm` | proName、startTime、endTime、proContent |
| `schoolExperForm` | communityName、startTime、endTime、communityContent |
| 语言/证书 | languageName、certificate、score、certificateTime、languageLevel；certificateType、certificateName |

### 已发现的结构缺口

1. 缺少 `intentionJobTypeOne/Two/Three`、`isObeyRegulation`、`isObeyWorkPlace`。
2. 教育起止、实习起止、项目起止均被拆成两个同名 `search_select`，没有识别为一个日期范围。
3. `出生日期`、毕业学校、获得时间等被标为 `search_select`，执行时实际错误为 `popup_unavailable`。
4. 语言能力只捕捉到 4 个字段，没有看到 `certificate` 对应字段。
5. 源码存在校园经历、证书等记录模型，本轮回读结构中没有对应区块；需要确认它们是否因页面条件隐藏，还是漏采。
6. 最终回读的 7 个 failed 为：国籍、籍贯、出生日期、毕业学校、工作地点、获得时间，以及一次记录增栏失败。

## 判断

“抓取并认清页面结构”并不只是读取 label。比亚迪这里是动态 Element UI 表单，至少要同时解决：

1. 页面区块与动态记录边界。
2. 复合日期范围的成员归属。
3. Element Select/Cascader/DatePicker 的触发器、弹层和回读节点。
4. 条件字段和隐藏区块的展开顺序。
5. 多记录新增后的重新绑定。

当前通用层只解决了其中一部分。即使配置模型，日期范围拆分、弹层触发器错误和缺失字段也无法靠字段映射修复，因此比亚迪应优先建立 `byd-element-v1` 专用适配器，而不是继续只依赖通用层。

