# Recruitment Agent

- 开始工作前先读取 `PROJECT_MEMORY.md`，再查看 `PROJECT_STATUS.md` 和最新验收记录；项目记忆只记录长期事实，实时状态以状态页和代码为准。
- 本目录是当前主项目和唯一开发基线；旧 `/Users/admin/Documents/ChatGPT/插件` 是历史插件与研究资产归档库，只读参考，不作为日常开发目录。
- 网页端是正式资料入口；插件是页面执行端与离线缓存。
- 所有测试数据脱敏。禁止自动登录、验证码、文件上传、同意条款、保存或申请提交。
- 资料确认与编辑草稿分离；学习候选未经确认不得覆盖 Profile。
- 首轮填写不得因未知字段阻断；失败动作保持原状，逐字段回读。
- 填写后基线与每 5 秒被动观察；仅结束/离开时提交学习快照，不在线循环推理。
- 模型只返回 Schema 限定的字段/答案/候选 ID，不得输出任意 JS/selector/浏览器动作。
- API Key 仅服务端环境变量，禁止日志/备份/客户端泄漏。
- 新代码文件与公开函数加简短职责注释。使用 apply_patch 编辑。
- 修改后运行类型检查、相关测试、JSON 校验与浏览器字段级验收。

## GitHub 基线

1. 当前主项目 GitHub 仓库为 `https://github.com/wang-zilei/recruitment-agent`，默认分支为 `main`。
2. 旧仓库 `https://github.com/wang-zilei/jobfill-extension` 保留为历史归档，不删除、不覆盖、不继续在其 `main` 上开发。
3. 开始工作前先核对 `git status`、远端和 `PROJECT_STATUS.md`；所有有效进展当天提交并 push 到主项目 `main`。
4. 不把旧仓库中的个人简历样本、真实账号信息、Cookie、Token 或 API Key 迁入本项目。
5. 竞品研究只迁移结论、脱敏 Schema、测试样本和可维护的自研实现，不直接复制竞品发布文件。
