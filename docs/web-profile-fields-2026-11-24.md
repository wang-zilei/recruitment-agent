# Web 简历字段补全验收（2026-11-24）

## 结论

Web 简历表单已补齐婚姻状况、身高、体重、其他技能、教育学习形式、专利/软件著作权、证书和结构化荣誉奖励。生成的文件与保存后的服务端 Profile 均通过字段级回读；未连接真实招聘页面，因此本轮不能证明任何 ATS 站点已支持这些新字段。

## 字段调整

1. 新增 `basic.maritalStatus`，使用正式婚姻状况下拉；新增 `basic.height` 和 `basic.weight`，使用带单位标签和占位提示的数字输入。
2. 其他技能改为常用技能多选，支持搜索、删除标签和自定义技能，存储仍为 `basic.skills` 字符串。
3. 学习形式扩展为全日制、非全日制、全日制（统招）、全日制（非统招）、海外留学生和其他。
4. 班级排名改为与专业排名相同的标准下拉。
5. 实习经历移除工作成果；正式工作仍保留工作成果字段。
6. 新增 `patents[]`，紧跟论文模块，包含成果类型、成果名称、登记号、登记日期、发明人排名和核心简介。
7. 新增 `certificates[]`，包含证书类型、证书名称、证书编号、发证机构、获得日期、有效期至和证书说明。
8. `awards[]` 新增奖项类型和获奖情况；竞赛、奖学金、荣誉称号共用模块，级别和名称随奖项类型切换文案。
9. 简历解析、字段目录、服务端映射和 Beisen 证书区块已同步新结构；旧 Profile 缺少新字段或新集合时自动补默认值。

## 验证结果

1. `npm run typecheck` 通过。
2. `npm test` 通过 185/185。
3. `npm run build` 通过 Web、服务端和插件三端构建。
4. JSON 校验通过 26 份文件。
5. 隔离 Chromium 验收确认婚姻状况、身高、体重、其他技能、班级排名、学习形式、专利、证书和竞赛奖项均保存成功，刷新与服务端回读一致。
6. 1440px 桌面和 390px 移动端均无横向溢出；页面控制台错误为 0。

## 证据

- [基础字段桌面端](screenshots/web-basic-fields-desktop.png)
- [基础字段移动端](screenshots/web-basic-fields-mobile.png)
- [技能字段](screenshots/web-fields-skills.png)
- [教育字段](screenshots/web-fields-education.png)
- [专利字段](screenshots/web-fields-patents.png)
- [证书字段](screenshots/web-fields-certificates.png)
- [荣誉奖励字段](screenshots/web-fields-awards.png)
- [移动端专利字段](screenshots/web-fields-mobile-patents.png)
