# 原站侦察结论

## 证据来源

1. ego-browser 已登录页面：`https://jobright.ai/jobs/recommend?from=homepage`
2. ego-browser 已登录页面：`https://jobright.ai/jobs/resume`
3. 侧栏 `Smart Job Autofill` 按钮打开营销弹窗；确认按钮跳转 Chrome Web Store。
4. 截图保存在 `RECON/screenshots/original-*.png`。

## 布局事实

| 项目 | 原站实测 |
|---|---|
| 左侧栏宽度 | 76px |
| 顶部栏高度 | 70px |
| 推荐页右栏宽度 | 约 300px |
| 主内容背景 | `#f5f6f7` |
| 内容卡片 | 白色、1px 浅灰边框、约 10px 圆角 |
| 侧栏选中态 | 浅灰圆角底，图标与 10px 标签纵向排列 |
| 字体 | 主内容使用 Inter 系列；中文原型改用 PingFang SC 中文栈 |
| 导航图标 | 原站使用 `sprite.665659d8120b.svg` 中的 `nav-jobs`、`nav-resume`、`nav-autofill`、`nav-setting`；原型按其轮廓重绘为轻描边线稿 |

## 计算样式线索

| Token | 原站值 |
|---|---|
| 主强调色 | `#00f0a0` |
| 深色匹配面板 | `#082d27` / `#0c2b27` 附近 |
| 辅助绿色 | `#28c86e` |
| 主文字 | `#000000` |
| 次级文字 | `#86909c` |
| 边框 | `#e5e6eb` |
| 浅背景 | `#f5f6f7` |

## 最小化边界

1. 本轮只复刻应用外壳、导航和页面骨架。
2. 岗位卡片、岗位详情和推荐算法界面暂不展开。
3. 导航图标轮廓用于本地学习原型；公开部署前需替换或取得授权。
4. 所有数据均为原型占位，不代表真实岗位或候选人信息。
