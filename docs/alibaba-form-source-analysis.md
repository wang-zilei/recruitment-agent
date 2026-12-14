# 阿里巴巴校招简历表单源码分析

## 来源与方法

- 目标：`https://campus-talent.alibaba.com/personal/resume`，页面主 bundle `portal.js`（7,319,973 字节）。
- 该 bundle 没有 published sourcemap，是 webpack 打包产物（`__webpack_modules__`，2,111 个 `id:function(` 模块）。
- 用 `npx js-beautify --type js -s 2 -w 160` 展开成 280,720 行后定位；原始文件与展开结果在 `.local/alibaba-live-evidence/2026-12-07/`（`.analysis/` 为本地分析产物，不进仓库）。
- 以下结论全部来自 `portal.js` 的实际代码，不是 DOM 推断。

关键位置（展开文件 `portal.beauty.js` 行号）：

| 内容 | 行号 |
| --- | --- |
| 值域表 `ef`（学历）、`tf`（国家/地区）、`$d`（是否）、`Jd`（作者身份）、`nf`（语言）、`rf`（语言等级）、`of`（论文等级）、`zHe`（信息来源） | 13,4878–13,5500 / 22,7445 |
| `TableField` 组件（`tfitem_` 前缀来源） | 26,7113 |
| `/resume/save` 等接口定义 | 21,7547 |
| 个人信息表单与校验 | 22,2060–22,2340 |
| 教育情况表单与校验 | 22,4960–22,5260 |
| 实习/项目经历表单 | 22,6100–22,6270 |
| 其它信息表单 | 22,7560–22,7700 |
| 个人信息提交 payload | 22,2013 |
| 教育情况提交 payload | 22,4060–22,4115 |
| 实习/项目经历提交 payload | 22,5900 |
| 其它信息提交 payload | 22,7377 |
| 服务端数据 → 表单状态映射 | 22,9056–22,9700 |
| 最终提交 `/resume/submit` | 24,0098 |

## 一、表单的数据模型

页面把简历拆成 6 个独立区块，各自 state、各自保存：

```js
resumeData = {
  baseInfo: {
    name, nationality, idCard,
    mobile: { phone, code }, countryAreaCode,
    email, familyCity: { code, name }, schoolCity: { code, name }
  },
  eduExperiences: {
    educations: [{ topDegree, timeRange: { start, end }, school, majorCategory, major,
                   academy, tutor, laboratory, scoresStandings, gpaScore,
                   hasNationalScholarship, isExchangeStudent }],
    languages: [{ language, languageRank }],
    researchField,            // 服务端是 "a,b" 字符串
    paperLevelList: [{ paper, level, isMainAuthor, isMainPaper }],
    github
  },
  workExperiences: {
    experiences: [{ name, timeRange: { start, end }, timeRangeToPresent, responsibility, description }],
    competitionsExp, reward,
    projects                  // 服务端字段，页面上传解析后合并进 experiences
  },
  attachmentInfo: { worksAttachments, otherAttachments, resumeAttachment },
  supplement: { otherInformation, informationSource },
  declaration: { realResume, readCarefully },
  questions: [...]
}
```

## 二、保存链路：每个区块单独 POST

| 区块 | 接口 | resume 字段 |
| --- | --- | --- |
| 个人信息 | `POST /resume/save` | `{ id, baseInfo }` |
| 教育情况 | `POST /resume/save` | `{ id, educations, researchField, github, paperLevelList, languages }` |
| 实习/项目经历 | `POST /resume/save` | `{ id, experiences, competitionsExp, reward }` |
| 附件 | `POST /resume/save` | `{ id, attachments... }` |
| 其它信息 | `POST /resume/save` | `{ id, supplement, questions }` |
| 简历提交 | `POST /resume/submit` | 全部 + `declaration` |
| 职位投递 | `POST /application/apply` | 投递相关 |

要点：

1. **没有自动保存**。代码里只有滚动/resize 的 `setInterval`，简历保存全部由各区块「保存」按钮触发。
2. 每个区块按 `resume.id` **合并**，不是整份覆盖。
3. 声明（`realResume` / `readCarefully`）不在 `/resume/save` 里，只在最终 `/resume/submit`。

## 三、四个区块的提交 payload（源码原文逻辑）

### 个人信息（22,2013）

```js
const r = form.getValues()
return { baseInfo: {
  ...r,
  mobile: phoneState.phone,        // 纯号码，不含区号
  countryAreaCode: phoneState.code, // "86"
  nationality: r.nationality || "",
  familyCity: typeof o === 'object' ? o.value : o || "",
  schoolCity: typeof a === 'object' ? a.value : a || ""
}}
```

### 教育情况（22,4060）

```js
educations = educations.map(e => ({
  topDegree: e.topDegree || "",
  startTime: e.timeRange?.start,
  endTime: e.timeRange?.end,
  school: first(e.school),
  academy: e.academy || "",
  majorCategory: e.majorCategory || "",
  major: first(e.major),
  laboratory: first(e.laboratory),
  tutor: e.tutor || "",
  gpaScore: e.gpaScore === "无" || e.gpaScore === "N/A" ? null : e.gpaScore,
  hasNationalScholarship: e.hasNationalScholarship || "",
  isExchangeStudent: e.isExchangeStudent || "N"
}))
researchField = researchField.map(e => e.value || e.key || e).join(",")
paperLevelList = paperLevelList.filter(有任一值).map(e => ({ paper: first(e.paper), level, isMainAuthor, isMainPaper }))
languages = languages.map(e => ({ language: e.language || undefined, languageRank: e.languageRank || "" }))
```

**注意：`school` / `major` / `laboratory` / `paper` 即使 UI 是 tag，提交时都只取 `[0]`，是单值字段。**

### 实习/项目经历（22,5900）

```js
experiences = experiences.map(e => ({
  name: e.name || "",
  responsibility: e.responsibility || "",
  description: e.description || "",
  startTime: e.timeRange?.start,
  endTime: e.timeRange?.end
}))
return { experiences, competitionsExp, reward }
```

**`timeRangeToPresent` 不在 payload 里**。服务端 → 表单时 `timeRangeToPresent = endTime ? [] : ["Y"]`，即「至今」是 `endTime` 为空的派生态。

### 其它信息（22,7377）

```js
POST /resume/save { resume: { id, supplement, questions }, channel }
```

## 四、值域编码（源码表）

| 字段 | 页面 value | 展示 |
| --- | --- | --- |
| `nationality` | `CHN` `HKG` `MAC` `TWN` `OTHERS` | 中国大陆 / 中国香港 / 中国澳门 / 中国台湾 / 外籍 |
| `topDegree` | `bachelor` `master` `doctorate` `postdoctor` `other` `college` `polytechnic_school` `high_school` | 本科 / 硕士 / 博士 / 博士后 / 其他 / 大专 / 中专 / 高中 |
| `hasNationalScholarship` | `Y` `N` | 是 / 否 |
| `isExchangeStudent` | `Y` `N`（服务端缺省 `N`） | 是 / 否 |
| `isMainAuthor` | `first` `second` `corresponding` `other` | 一作共一 / 二作 / 通讯作者 / 其他 |
| `isMainPaper` | `Y` `N` | 是 / 否 |
| `level` | `CCF-A类` `CCF-B类` `CCF-C类` `SCI-一区` … `SCI-四区` `被EI索引` `其他` `empty` | CCF-A / … / 无 |
| `language` | 中文字符串（value===label） | 英语 / 日语 / … |
| `languageRank` | `1` `2` `3` `4` | 入门 / 一般 / 熟练 / 精通 |
| `informationSource` | 中文字符串（value===label） | 招聘官网 / 内部推荐 / … |

`nationality` 不是中文标签；`topDegree`、`languageRank`、`isMainAuthor`、`level` 都是英文/数字代码。

## 五、校验规则（源码）

| 字段 | 规则 |
| --- | --- |
| 姓名 | 必填，≤50，仅汉字或英文字母（可带英文空格），`^[\u4e00-\u9fa5]+(\s+[a-zA-Z]+){0,}$` 或 `^[a-zA-Z]+(\s+[a-zA-Z]+){0,}$` |
| 邮箱 | 必填，email 格式，≤50 |
| 身份证号 | 仅 `nationality === CHN` 可填；CHN 时必填；≤50；身份证号校验 |
| 家庭所在城市 / 学校所在城市 | 必填 |
| 学历 | 必填 |
| 教育时间 | 必填，`YYYY-MM` 月份区间 |
| 学校全称 | 必填，远程搜索 |
| 所在院系 | 必填，≤100 |
| 专业类别 | 必填 |
| 专业 | 必填，≤100 |
| **实验室** | **必填**，远程搜索 |
| **导师** | **必填**，≤100 |
| **GPA** | **必填**（占位提示「实际绩点分数/绩点满分分数」） |
| 语言能力 / 语言等级 | 必填 |
| Github | ≤100，URL 校验 |
| 论文等级 | `paper` 自带 level 时 `DISABLED` |
| 是否为主会论文 | 仅当 `paper.type === 'conferences'` 时显示 |
| 公司或组织名称 | ≤100 |
| 职位或职责 | ≤100 |
| 工作描述 / 大赛经历 / 奖励与荣誉 | ≤3000 |
| 其它信息 | ≤3000 |
| 招聘信息来源 | 必填 |

## 六、这条源码揭示了什么

1. **教育区块有 5 个必填项在 Web 简历里没有直接来源**：实验室、导师（有）、GPA（有）、家庭所在城市、学校所在城市（有）。
   实验室 Web 简历确实没有对应字段，但页面必填，因此教育区块**天然无法通过校验**。
2. **每个区块是独立保存的**，填完不等于保存；插件不点保存，页面上的值只在内存里。
3. **`nationality`、`topDegree`、`languageRank`、`isMainAuthor`、`level` 都是代码值**，不是中文标签。
4. **`school`/`major`/`laboratory`/`paper` 提交只取第一个**，UI 的 tag 外观会误导。
5. **「至今」不是独立字段**，是 `endTime` 为空的派生态。
6. `projects` 是服务端字段，页面不单独渲染，上传解析后才合并进 `experiences`。

## 七、据此要重写的映射（待执行）

| 页面区块 | 服务端字段 | Web 简历来源 | 说明 |
| --- | --- | --- | --- |
| 个人信息 | `baseInfo.name` | `basic.fullName` | 需满足姓名正则 |
| | `baseInfo.nationality` | `basic.nationality` → `CHN/HKG/...` | 需要中文→代码映射 |
| | `baseInfo.idCard` | `basic.idNumber` | 仅国籍 CHN |
| | `baseInfo.mobile` + `countryAreaCode` | `basic.phone` + `derived.phoneCountryCode` | 号码与区号分离 |
| | `baseInfo.email` | `basic.email` | ≤50 |
| | `baseInfo.familyCity` | `basic.nativePlace.city`，空则 `basic.currentLocation.city` | 地区搜索，去后缀后按路径段命中 |
| | `baseInfo.schoolCity` | `education[0].schoolLocation` | |
| 教育情况 | `educations[]` | `education[]` 全部记录 | 需支持增栏 |
| | `researchField` | `education[].researchDirection` | 逗号串；远程无兜底 |
| | `paperLevelList[]` | `papers[]` | paper 单值，level 派生 |
| | `languages[]` | `languages[]` | languageRank 1–4 |
| | `github` | **无**（`portfolio[].url` 非 Github） | 人工 |
| 实习/项目经历 | `experiences[]` | `internships[]` | 需支持增栏 |
| | `competitionsExp` | `awards[]`（type=竞赛奖项） | 需拼装，当前人工 |
| | `reward` | `awards[]`（其余） | 需拼装，当前人工 |
| 其它信息 | `supplement.otherInformation` | `selfEvaluation` | ≤3000 |
| | `supplement.informationSource` | **无** | 必填，长期人工 |

## 八、按源码重写后的实现与实站结果（2026-12-07）

### 实现

1. **值域收敛**：`nationality`（中国→中国大陆）、`topDegree`（硕士研究生→硕士）、`isMainAuthor`（第一作者→一作/共一）、`languageRank` 通过别名表对齐页面选项；仍未命中就跳过，不做模糊猜测。
2. **多记录 + 增栏**：`capture()` 为教育、论文、语言、经历各登记一个 `semanticRole: 'add_record'` 的按钮字段；`plan()` 在简历记录数大于页面卡片数时追加 `add_record`；`execute()` 点击按钮后必须看到 `.table-field-tiled-item` 数量增加才算成功；运行时在增栏成功后重新采集并重新规划，并用 `attempted` 集合阻止已失败动作被反复重排。
3. **体验记录合并**：页面只有一段「实习/项目经历」，按 `internships → projects → work` 合并，`name` 取 `organization || name`，`responsibility` 取 `role`。
4. **派生字段**：`timeRangeToPresent` 由「结束时间为空」推导；`researchField`、`schoolCity` 取最高学历记录；`competitionsExp` / `reward` 由 `awards[]` 按是否竞赛奖项拼装。
5. **无来源字段直接跳过**：实验室、国家奖学金、交换生、Github、招聘信息来源、是否为主会论文、手机区号都不生成动作，也不写人工原因。
6. **弹层与限流**：远程下拉每个查询最多重试两次（地区字段再补一次去后缀查询），写入失败或被取消时由 `try/finally` 强制关闭弹层。

### 实站验收（真实确认简历 + 页面预置「中国香港」）

| 指标 | 结果 |
| --- | --- |
| 计划动作 | 95 |
| 填写并回读通过 | **95 / 95** |
| 整轮中断 | 0 |
| 残留弹层 | 0 |
| 教育卡 | 3（本科·南京大学 / 硕士·复旦大学 / 博士·上海交通大学） |
| 论文卡 | 3（一作·二作·通讯作者） |
| 语言卡 | 3（英语·熟练、日语·等级缺失、法语·一般） |
| 经历卡 | 9（3 实习 + 3 项目 + 3 工作） |
| 大赛经历 / 奖励与荣誉 | 由 `awards[]` 拼装并写入 |
| 页脚声明 | 保持未勾选 |

唯一未填：日语「良好」在页面只有 入门/一般/熟练/精通 四档，无语义对应项，跳过。验收后 `page.reload()` 已还原。
