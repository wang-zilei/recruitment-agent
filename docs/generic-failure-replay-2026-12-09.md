# 通用层失败复盘报告

- 输入会话：7da71402-1ac2-44bb-b0d4-5d4887a2f13c
- 页面：job.byd.com
- 采集时间：2026-12-08T05:09:47.658Z
- 回读明细：74 条，failed 7，manual 42，skipped 11

## 失败层级计数

| failureLayer | 数量 |
| --- | ---: |
| orchestration | 12 |
| mapping | 36 |
| control | 6 |
| policy | 6 |

## 聚类结果

| 区块 | 字段 | 控件 | 层级 | reasonCode | 次数 | recordIndex |
| --- | --- | --- | --- | --- | ---: | --- |
| 未分组 | 新增经历 | unknown | orchestration | record_dependency_unresolved | 7 | - |
| 项目经历 | 起止时间 | search_select | mapping | unknown_field | 4 | 0 |
| 教育经历 | 起止时间 | search_select | mapping | unknown_field | 2 | 0 |
| 实习经历 | 起止时间 | search_select | mapping | unknown_field | 2 | 0 |
| 基本信息 | 国籍 | search_select | control | popup_unavailable | 1 | 0 |
| 基本信息 | 籍贯 | cascade | control | popup_unavailable | 1 | 0 |
| 基本信息 | 出生日期 | search_select | control | popup_unavailable | 1 | 0 |
| 教育经历 | 毕业学校 | search_select | control | popup_unavailable | 1 | 0 |
| 实习经历 | 工作地点 | search_select | control | popup_unavailable | 1 | 0 |
| 语言能力 | 获得时间 | search_select | control | popup_unavailable | 1 | 0 |
| 基本信息 | 证件类别 | search_select | mapping | unknown_field | 1 | 0 |
| 基本信息 | 电话所在区域 | search_select | mapping | unknown_field | 1 | 0 |
| 基本信息 | 移动电话 | text | mapping | unknown_field | 1 | 0 |
| 基本信息 | 家庭住址 | textarea | mapping | unknown_field | 1 | 0 |
| 教育经历 | 是否全日制 | search_select | mapping | unknown_field | 1 | 0 |
| 教育经历 | 分校区 | text | mapping | unknown_field | 1 | 0 |
| 教育经历 | 校区所在地址 | cascade | mapping | unknown_field | 1 | 0 |
| 教育经历 | 是否境外教育 | search_select | mapping | unknown_field | 1 | 0 |
| 教育经历 | 是否统招 | search_select | mapping | unknown_field | 1 | 0 |
| 教育经历 | 标准学制 | search_select | mapping | unknown_field | 1 | 0 |
| 教育经历 | 特殊情况说明 | text | mapping | unknown_field | 1 | 0 |
| 实习经历 | 公司/单位名称 | text | mapping | unknown_field | 1 | 0 |
| 实习经历 | 岗位（职务）名称 | text | mapping | unknown_field | 1 | 0 |
| 实习经历 | 工作描述 | textarea | mapping | unknown_field | 1 | 0 |
| 语言能力 | 语言等级 | search_select | mapping | unknown_field | 1 | 0 |
| 语言能力 | 成绩 | text | mapping | unknown_field | 1 | 0 |
| 基本信息 | 宣讲城市 | search_select | mapping | unknown_field | 1 | 0 |
| 基本信息 | 是否在比亚迪工作过 | search_select | mapping | unknown_field | 1 | 0 |
| 基本信息 | 公司内是否有亲属 | search_select | mapping | unknown_field | 1 | 0 |
| 基本信息 | 获知渠道 | search_select | mapping | unknown_field | 1 | 0 |
| 基本信息 | 内推码 | search_select | mapping | unknown_field | 1 | 0 |
| 基本信息 | 最低期望年薪（元） | text | mapping | unknown_field | 1 | 0 |
| 基本信息 | 最高期望年薪（元） | text | mapping | unknown_field | 1 | 0 |
| 基本信息 | 应届生届别 | text | mapping | unknown_field | 1 | 0 |
| 基本信息 | 学习成绩（绩点） | text | mapping | unknown_field | 1 | 0 |
| 基本信息 | 成绩排名 | search_select | mapping | unknown_field | 1 | 0 |
| 基本信息 | 是否受过处分 | search_select | mapping | unknown_field | 1 | 0 |
| 基本信息 | 特长爱好 | textarea | mapping | unknown_field | 1 | 0 |
| 未分组 | 重复记录 | unknown | orchestration | record_count_unchanged | 1 | - |
| 教育经历 | 专业 | search_select | orchestration | record_dependency_unresolved | 1 | 0 |
| 教育经历 | 专业类别 | text | orchestration | record_dependency_unresolved | 1 | 0 |
| 项目经历 | 项目名称 | text | orchestration | record_dependency_unresolved | 1 | 0 |
| 项目经历 | 项目内容 | textarea | orchestration | record_dependency_unresolved | 1 | 0 |
| 基本信息 | 年龄 | readonly | policy | user_only_control | 1 | 0 |
| 实习经历 | 是否有境外工作经验 | search_select | policy | existing_value_preserved | 1 | 0 |
| 语言能力 | 语种 | readonly | policy | user_only_control | 1 | 0 |
| 基本信息 | 意向工作地点一 | search_select | policy | user_application_answer_required | 1 | 0 |
| 基本信息 | 意向工作地点二 | search_select | policy | user_application_answer_required | 1 | 0 |
| 基本信息 | 最高学历的挂科门数 | text | policy | existing_value_preserved | 1 | 0 |

## 回归判定

1. 同一 hostname、字段标签、控件类型和 failureLayer 的聚类可直接作为规则库候选。
2. `value_domain` 先补页面值域别名和路径证据，再比较受限模糊命中。
3. `control` 需要保留候选存在、写入动作和回读结果，不能用点击成功替代回读。
4. `orchestration` 需要按记录组隔离，不能把单条依赖失败升级为整页失败。
5. `manual` 中的资料缺口仍需人工确认，不能由模型补造。
