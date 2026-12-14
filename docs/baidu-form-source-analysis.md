# 百度招聘简历页：源码契约与值域

分析日期：2026-12-09
证据目录：`.local/baidu-evidence/2026-12-08/`（`chunks/`、`modules/`、`lookup-wk-list.json`、`*-evidence.json`）
目标实现：`extension/src/sites/baidu/index.ts`（`baidu-brick-v1`）

## 结论

页面是 React SPA，表单模型完全由 `resume.a17c65ac.chunk.js`（模块 1153）定义，字典来自 `GET /lookup/wk/list?lookupKey=<key>`，保存走 `POST /resume/save`。**同一页面混用两套下拉实现**（brick-select 与 ant-select）和两套日期面板（brick-date-picker 月/日），必须按控件实现分别取证，不能按类名猜。

## 一、路由与入口

| 项 | 值 |
| --- | --- |
| 路由定义 | `/resume/:type`，`type ∈ {create, edit}`；站点 basename 为 `/jobs` |
| 创建页 | `https://talent.baidu.com/jobs/resume/create` |
| 编辑页 | `https://talent.baidu.com/jobs/resume/edit`（服务端按 `resumeId` 回填） |
| 简历类型 | 页面内 tab 切换 `recruitType`：`SOCIAL` 社招 / `GRADUATE` 校招 / `INTERN` 实习；切换只改前端 state，不改路由 |
| 主 bundle | `resume.a17c65ac.chunk.js`（表单）、`2170201793889352`（模块 1307 副本）、`vendor.e58a1081.chunk.js`（数组模块表，含 1282–1286 图标） |
| 自动保存 | 无。源码无 `setInterval`/`localStorage` 写入；未点「保存」前所有填写只在内存 |

## 二、接口契约（模块 1307）

| 用途 | 方法与路径 | 备注 |
| --- | --- | --- |
| 保存整份简历 | `POST /resume/save` | JSON，header `clientType: pc`；页面级唯一写动作 |
| 基础信息 | `GET /resume/base-info` | |
| 教育 | `GET /resume/edu/list` | |
| 学术成果 | `GET /resume/academic/list` | |
| 工作 | `GET /resume/employee/list` | |
| 项目 | `GET /resume/subject/list` | |
| 获奖 | `GET /resume/award/list` | |
| 附件 | `GET /resume/attachment/list` | |
| 字典 | `GET /lookup/wk/list?lookupKey=<key>` | 返回 `{key, value, aliasValue, childList}` |
| 上传 | `POST /file/upload`、`POST /file/uploadPortfolio` | 禁止自动化 |
| 简历解析 | `POST /resume/analyzeById`、`POST /resume/resume/label` | 依赖已上传附件，禁止自动化 |

保存 payload 结构（源码逐字段核对）：

```
{
  id, name, sex, country, mobile, email, targetCity, targetPositionType,
  graduateDate(YYYY-MM), draft, signPrivate, emptyEmployee, emptyAcademic, emptyAward,
  resumeAnalyzeId, acceptAdjustFlag, portfolioDesc, portfolioAddress,
  [cardType, cardNum]            // 仅 GRADUATE
  resumeType,
  resumeApplyInfoQOS: [{ interviewOfflineAddr, studentSource, interviewOnlineType, internshipTime, canJoinDate(YYYY-MM-DD), id, resumeId }],
  resumeAttachmentQOS, resumeEduQOS, resumeEmployeeQOS, resumeSubjectQOS, resumeAcademicQOS, resumeAwardQOS
}
```

注意：`interviewOnlineType` 落在 `resumeApplyInfoQOS`，不在基础信息里；`emptyEmployee/emptyAcademic/emptyAward` 是三个「无…」门控声明。

## 三、字段、控件与校验（按 section）

`#resume-upload-info` 附件简历：仅上传，禁止自动化。

`#resume-base-info`（三类简历共有）

| 字段 | name | 控件 | 必填 | 校验 |
| --- | --- | --- | --- | --- |
| 姓名 | `name` | brick-input | 是 | `^[\w\u4e00-\u9fa5,./?;:'"!@#$%()\-\x20]+$`，maxLength 100 |
| 性别 | 无 | brick-radio（男/女/保密） | 是 | 非空；创建页默认 `sex=0`（男） |
| 国籍/地区 | 无 | brick-select（242 项） | 是 | 非空；创建页默认 `country=1`（中国） |
| 移动电话 | `mobile` | brick-input | 是 | `^1[3-9][0-9]{9}$` |
| 电子邮箱 | `email` | brick-input | 是 | 邮箱正则，maxLength 100 |
| 目标工作城市 | 无 | brick-select（7 项） | 是 | 非空 |
| 目标职位类别 | 无 | brick-select（5 个有值项） | 是 | 非空 |
| 可面试方式 | 无 | brick-select（3 项） | 是 | 非空 |
| 预计毕业时间 | 无 | brick-date-picker 月 | 是（校招/实习） | 非空 |
| 个人照片 | 无 | upload | 否 | 禁止自动化 |

`#resume-apply-info`（校招）

| 字段 | 控件 | 必填 | 说明 |
| --- | --- | --- | --- |
| 证件号码 | 一个 field 内含 cardType brick-select + `cardNum` input | 是 | 校招默认 `cardType=1`（身份证） |
| 招聘信息来源 | brick-select（13 个有值项） | 是 | 无 Web 来源 |
| 可线下面试城市 | brick-select（8 个有值项） | 是 | 无 Web 来源 |
| 是否接受调剂 | brick-select（是/否） | 是 | 无 Web 来源 |

`#resume-apply-info`（实习）

| 字段 | 控件 | 必填 | 说明 |
| --- | --- | --- | --- |
| 可以实习入职时间 | brick-date-picker 日 | 是 | 无 Web 来源 |
| 可以实习的时长 | brick-select（4 项） | 是 | 无 Web 来源 |

`#resume-edu-info`（记录组，最多 5 条）

| 字段 | name | 控件 | 必填 | 校验 |
| --- | --- | --- | --- | --- |
| 学校 | `school{i}` | ant-select（12422 项，showSearch，客户端子序列过滤） | 是 | 值必须在 `schoolList` 内，否则 `useEffect` 会清空 |
| 起止时间 | 无 | 两个 brick-date-picker 月 | 是 | 开始 < 结束 |
| 学历 | 无 | brick-select（9 项） | 是 | 存在博士/硕士/MBA 且无本科/大专时报错 |
| 专业 | 无 | ant-select AutoComplete（454 项建议） | 是 | 自由文本，非空 |
| GPA类型 | 无 | brick-select（3 项） | 是（校招） | 无 Web 来源 |
| GPA成绩 | `gpa{i}` | brick-input number | 是（校招） | 4 分制 ≤4、5 分制 ≤5 |
| 成绩排名 | 无 | brick-select（4 项） | 是（校招） | |

`#resume-academic-info`（校招，记录组）

| 字段 | name | 控件 | 必填 | 说明 |
| --- | --- | --- | --- | --- |
| 会议/期刊名称 | 无 | AutoComplete（654 项） | 是 | 选中后自动回填档位 |
| 会议/期刊档位 | 无 | **纯展示文本** | 是 | 派生字段，禁止写入 |
| 论文名称 | `articleTitle{i}` | brick-input | 是 | ≤500 |
| 作者排序 | 无 | brick-select（4 项） | 是 | |
| 论文链接 | `articleUrl{i}` | brick-input | 是 | |
| 上传论文 | 无 | upload（pdf，50M） | 是 | 禁止自动化 → 整组不可自动完成 |

`#resume-work-info`（记录组，最多 5 条，门控「无工作经历」）

| 字段 | name | 控件 | 必填 |
| --- | --- | --- | --- |
| 企业名称 | `companyName{i}` | brick-input | 是 |
| 行业类别 | 无 | brick-select（59 项） | 是 |
| 起止时间 | 无 | 两个 brick-date-picker 月 | 是 |
| 所在部门 | `department{i}` | brick-input | 是 |
| 职位名称 | `positionName{i}` | brick-input | 是 |
| 职位年薪 | 无 | brick-select（8 项） | 否 |
| 工作地点 | 无 | brick-select（36 项，省级） | 否 |
| 工作描述 | `workDesc{i}` | textarea | 是，≤2000 |

`#resume-project-info`（记录组，最多 5 条，**无门控**）

| 字段 | name | 控件 | 必填 |
| --- | --- | --- | --- |
| 项目名称 | `subjectName{i}` | brick-input | 是 |
| 项目职务 | `position{i}` | brick-input | 是 |
| 起止时间 | 无 | 两个 brick-date-picker 月 | 是 |
| 项目描述 | `subjectDesc{i}` | textarea | 是，≤2000 |
| 项目职责 | `positionDesc{i}` | textarea | 否 |

`#resume-award-info`（校招，记录组，门控「无获奖信息」）

| 字段 | name | 控件 | 说明 |
| --- | --- | --- | --- |
| 获奖类型 | 无 | brick-select（奖学金/竞赛获奖/荣誉称号/其他） | 切换时清空奖项名称 |
| 奖项名称 | 无 | 类型为「其他」时是 brick-input，否则是 brick-select（该类型 childList） | |
| 奖项说明 | `awardInfo{i}` | brick-input | 选填 |

`#resume-portfolio-info`：作品描述 `portfolioDesc`、作品链接 `portfolioAddress`（单值，非记录组）+ 作品集上传（禁止）。

页脚：申请须知 `signPrivate` 复选框（必填）、`保存`、`取消`。三者全部禁止自动化。

## 四、值域（`lookup-wk-list.json` 实取）

| lookupKey | 数量 | 关键值 |
| --- | --- | --- |
| `sex` | 3 | 0=男、1=女、2=保密 |
| `cardType` | 8 | 1=身份证、2=护照、3=港澳居民来往内地通行证、4=台湾居民来往大陆通行证、5=军人证、6=其它、24/25=居住证 |
| `academic` | 9 | 7=博士研究生、2=硕士研究生、6=MBA、1=本科、5=大专、4=中技（中专/技校/职高）、3=高中、8=初中、9=小学 |
| `targetCity` | 7 | 北京、上海、深圳、广州、成都、阳泉、大连 |
| `targetPositionType` | 10 | 有值仅 5：技术、产品、政企、销售、综合 |
| `interviewOnlineType` | 3 | 国内远程、海外远程、线下面试 |
| `internInterviewOfflineAddr` | 12 | 有值 8：上海、北京、深圳、大连、武汉、成都、广州、西安、仅可远程 |
| `internshipTime` | 4 | 少于3个月、3-6个月、6-12个月、多于12个月 |
| `studentSource` | 32 | 有值 13：主动搜索、百度校招官网/微信公众号、校园宣讲会（线上/线下）、学校就业指导中心、校招微信/QQ群、实习僧、Lockin、智联招聘、51job、猎聘、牛客网、其他社交媒体 |
| `acceptAdjust` | 2 | 是、否 |
| `gpaType` | 3 | 4分制、5分制、其他 |
| `scoreRank` | 4 | 前5%、前10%、前20%、其他 |
| `authorOrder` | 4 | 一作、共同一作、二作、其他 |
| `journalLevel` | 6 | CCF-A、CCF-B、CCF-C、A+、A、其他 |
| `postPay` | 8 | <20,000 … >300,000 |
| `workAddr` | 36 | 省级行政区 + 香港/澳门/台湾省/其他/海外 |
| `hangye` | 59 | 行业字典 |
| `school` | 12422 | key 为数字编码，value 为标准校名 |
| `major` | 454 | 建议项，值为专业名 |
| `journalName` | 654 | key=期刊名，value=档位（如 CCF-C） |
| `countrys` | 242 | 1=中国、8100=中国香港、8200=中国澳门、7100=中国台湾 |
| `awardNameMapping` | 4 | 奖学金（4 子项）、竞赛获奖（22 子项）、荣誉称号（3 子项）、其他（无子项） |

**空值项会被前端过滤**：`wkList[key] = data.filter(e => e.value)`，因此 `targetPositionType` 的 SERVICE/MARKET/ADMIN/5/UE 等不可选。

## 五、派生与门控

1. `会议/期刊档位` 由 `会议/期刊名称` 选中项的档位自动回填，页面只渲染文本，禁止写入。
2. `emptyEmployee/emptyAcademic/emptyAward` 三个门控勾选后，对应记录组整体不渲染（记录数归零、增栏按钮消失）。
3. 创建页挂载时写入默认值：`country=1`、`sex=0`、`cardType=1`（校招）。这些不是用户数据，创建模式下可按已确认简历覆盖；编辑模式下任何已有值都必须保留。
4. 记录增栏上限：教育/工作/项目/获奖各 5 条；学术成果无上限。

## 六、硬禁止

`保存`、`取消`、申请须知勾选、附件简历上传、个人照片上传、论文上传、作品集上传、「解析填充并覆盖」。任何一项都不得由适配器触发。
