# 开发期招聘站点源码采集

这份工具用于在开发阶段采集招聘页面已加载的 HTML、运行态 DOM、JS、CSS、Source Map 和用户手动操作控件的交互轨迹，供 Agent 分析并编写平台适配器。

它不是插件运行时能力，也不进入正式填写链路。

## 使用

```bash
npm run capture:site-source -- --url "https://app.mokahr.com/campus-recruitment/catlhr/148948" --name moka
```

首次运行会打开一个持久 Chrome 资料目录。用户自行登录、同意页面条款并进入目标表单，然后手动操作性别、民族、籍贯、学校、专业和日期控件。完成操作后回到终端按回车。

脚本不会自动登录、处理验证码、勾选条款、上传文件、保存或提交。

## 输出

```text
.local/site-sources/<site>/<timestamp>/
├── meta.json
├── assets.json
├── page.png
├── dom/
│   ├── rendered-dom.html
│   ├── frame-00.html
│   ├── frames.json
│   └── shadow-roots.json
├── interactions/
│   └── manual-trace.json
├── resources/
│   ├── js/
│   ├── css/
│   └── maps/
└── analysis/
    └── inspect.md
```

所有内容只写入 `.local/`，该目录已被 Git 忽略。不要把招聘站点 bundle、Source Map、页面截图或真实表单值提交到仓库。

## Agent 分析顺序

1. 读取 `meta.json`，确认版本、最终 URL、资源和抓取失败项。
2. 读取 `dom/rendered-dom.html`、`frames.json` 和 `shadow-roots.json`，建立字段与容器关系。
3. 在 `resources/js` 中按组件类名、字段标签和 ARIA 属性定位实现。
4. 用 `resources/maps` 恢复可读源码；没有 Source Map 时只把压缩代码作为辅助证据。
5. 读取 `manual-trace.json`，确认点击目标、弹层新增节点、关闭状态和重渲染路径。
6. 将结论转为脱敏 Fixture、共享适配器和真实 Chrome 字段级回归。

## 当前源码实时探测

需要把本项目当前的 `capture/executor/popups` 模块直接注入已授权页面做只读或目标字段探测时，可构建浏览器 API：

```bash
npx esbuild scripts/live-adapter-api.ts \
  --bundle --format=iife --global-name=RecruitmentLive \
  --platform=browser \
  --outfile=.local/moka-live-evidence/adapter-api.js
```

产物同样只放在 `.local/`。注入前必须确认页面属于用户授权范围；探测结果不包含答案值，也不执行保存或提交。

## Moka 首轮分析重点

同一批交互轨迹至少覆盖以下控件：

1. 性别：打开、选择、关闭、显示值回读。
2. 民族：搜索型或普通选择器的实际差异。
3. 籍贯：级联弹层根节点、层级选项和确认方式。
4. 学校：搜索输入、异步选项、唯一匹配和弹层关闭。
5. 专业：与学校相同的异步字典模式。
6. 教育日期：四个 Sugar Design 下拉的真实挂载与关闭行为。

源码结论必须能解释现有 `readback_mismatch`、`popup_unavailable` 和 `popup_not_closed`，不能只是增加更多猜测选择器。
