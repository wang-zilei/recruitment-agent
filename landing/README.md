# Landing Page 子项目

本子项目用于承接 FastApply 对外 Landing Page。当前只落地第一块可复用内容：参考图“全国合作高校名单”的高校 Logo 墙、原色素材库和反白派生流程，不冒充完整官网，也不代表合作名单已获业务确认。

## 当前交付

| 模块 | 当前结果 |
| --- | --- |
| 首屏 Logo 墙 | 13 所去重高校，深色底、反白银灰效果，桌面 5 列，平板 3 列，手机 2 列 |
| 原色预览 | 底部预览条可切换“反白效果 / 原色素材”；原色模式改用浅底，便于核对原始颜色 |
| 高校 Logo 资产库 | `assets/universities/` 共 13 所、26 个文件（原色与反白各 13 个），带来源、处理步骤、尺寸和 SHA256 |
| 可复用组件 | `src/components/UniversityLogoWall.tsx`，后续可直接嵌入正式 Landing Page |
| 自动验收 | 素材校验、类型检查、构建、Chromium 桌面与手机检查，截图写入 `landing/.artifacts/` |

当前未确定正式导航、Hero 文案、产品卖点、页脚和上线路径。参考图中的学校只作为视觉演示素材；正式发布前必须核对真实合作名单和各校品牌使用规范。

## 本地预览

```bash
cd /Users/admin/Documents/ChatGPT/recruitment-agent
npm install
npm run dev --workspace landing
```

打开 `http://127.0.0.1:5188/`。默认展示反白效果；底部预览条可切换原色素材。加 `?preview=0` 会隐藏预览控制，只保留 Logo 墙本身。

构建和完整验收：

```bash
npm run build --workspace landing
npm run verify --workspace landing
```

构建产物位于 `landing/dist/`。`verify` 会依次校验素材目录、TypeScript、构建结果，并用真实 Chromium 检查桌面与手机布局、图片加载、模式切换和横向溢出。

## 结构

| 路径 | 职责 |
| --- | --- |
| `src/components/UniversityLogoWall.tsx` | 可复用 Logo 墙组件，按 `variant="white"` 或 `"original"` 取对应素材 |
| `src/data/universities.ts` | 从 `assets/universities/catalog.json` 读取数据并解析构建后的素材地址 |
| `src/styles.css` | 深色展墙、响应式栅格、入场与悬停动效、预览控制条 |
| `assets/universities/` | 原色、反白素材和可追溯目录，详见该目录 `README.md` |
| `scripts/make_white_variants.py` | 从原色素材生成反白素材，不覆盖原件 |
| `scripts/verify_assets.mjs` | 校验目录、文件、尺寸、SHA256 和 CSV 一致性 |
| `scripts/smoke.mjs` | 用 Chromium 验收构建后的页面和截图 |

## 素材更新约定

1. 原色素材只放在 `assets/universities/original/`，不要用反白版本覆盖。
2. 新增或替换素材后更新 `catalog.json`，再执行 `npm run assets:whiten --workspace landing` 生成 `white/`。
3. `catalog.csv` 必须与 `catalog.json` 同步；可参考素材目录 `README.md` 的流程。
4. 最后执行 `npm run verify --workspace landing`，并人工查看 `.artifacts/` 中的桌面与手机截图。

## 使用边界

1. 校徽、校名和商标归各高校所有；收录不等于合作、赞助、授权或背书。
2. 当前 13 所来自用户参考图去重；参考图共 15 个位置，其中上海交通大学、西南大学各重复一次。
3. 正式 Landing Page 只能使用业务确认过的高校名单，并在公开发布前核对品牌规范。
4. 页面不请求外部字体、CDN 或图片；所有可见素材均来自本地资产库。
