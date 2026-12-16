# 中国高校 Logo 资产库（Landing 首批）

本目录是 Landing Page 子项目的首批高校标识素材，以原色版本为主，并保留由原色自动生成的反白版本。首批范围是用户参考图去重后的 13 所高校，不代表全国高校全量覆盖；参考图共 15 个位置，上海交通大学和西南大学各出现两次。

## 目录与格式

| 路径 | 内容 | 规则 |
| --- | --- | --- |
| `original/` | 原色横版 Logo | PNG 为 8 位 RGBA 透明底；SVG 保留官方矢量与原色 |
| `white/` | 反白横版 Logo | 由 `original/` 自动派生；PNG 纯白 RGB + 透明通道，SVG 着色统一为 `#FFFFFF` |
| `catalog.json` | 权威目录 | 记录学校、尺寸、原色与反白路径、官方来源、处理步骤、SHA256 和使用说明 |
| `catalog.csv` | 表格视图 | 与 `catalog.json` 逐行一致，便于筛选和人工复核 |

所有文件都在学校官网或官方视觉识别页面检索后整理。原色文件不覆盖反白版本；白色区域不是简单涂白，而是按原图亮度映射成透明留白，避免校徽变成实心白圆。更新日期：2026-12-17。

## 首批来源

| 学校 | 官方入口 | 原色素材来源与处理 |
| --- | --- | --- |
| 武汉大学 | [武大标识](https://www.whu.edu.cn/xxgk/wdbs.htm) | [官方校标组合包](https://www.whu.edu.cn/new2024/wdbsxz/xiaobiaozuhe.zip)，取横版标准版 PNG |
| 西南大学 | [学校标识](https://www.swu.edu.cn/xxgk/xxbs.htm) | [官方 VIS 手册（上）](https://www.swu.edu.cn/bs/Abufen-xinandaxueVISshouceban.pdf) 第 7 页校旗横版组合，渲染后裁出并去白底 |
| 南昌大学 | [校训校徽](https://www.ncu.edu.cn/xxgk/xxxh.htm) | [2022 新版全套校徽](https://www.ncu.edu.cn/images/nanchangdaxue2022banquantaoxiaohui.zip)，取横版 `标准.png` |
| 上海交通大学 | [校徽与标志](https://vi.sjtu.edu.cn/index.php/articles/bulletin/13) | [标志中英文横版 PNG](https://vi.sjtu.edu.cn/index.php/downloads/attachments/137)，裁去透明外边距 |
| 合肥工业大学 | [学校标识](https://www.hfut.edu.cn/xxgk/gdbs.htm) | 同页公开展示的 `logo-b.png`；打包附件要求验证码，未绕过 |
| 暨南大学 | [暨南大学官网](https://www.jnu.edu.cn/) | 官网页头 `logo2.svg` 原始矢量 |
| 河南科技大学 | [河南科技大学官网](https://www.haust.edu.cn/) | 官网页头 `logo.png` 为紫徽 + 白色校名；原色版把校名还原为徽标同款紫色 `#574471`，见下方说明 |
| 复旦大学 | [复旦英文官网](https://www.fudan.edu.cn/en/) | 官网页头蓝色横版 `logo.png`；[中文标识规范页](https://www.fudan.edu.cn/bsxt/list.htm) 用于核对横版组合 |
| 西北工业大学 | [西工大官网](https://www.nwpu.edu.cn/) | 官网页头 `logo2.png` 蓝色横版 |
| 广东工业大学 | [校徽校训校歌](https://www.gdut.edu.cn/xxgk/xhxxxg.htm) | 页面展示的 `logo.png` 红色横版 |
| 苏州大学 | [苏大国际学院官网](https://international.suda.edu.cn/) | 官方 `logo.svg` 内嵌 500×162 白色横版；原色版按官网横幅红色 `#AF251B` 还原，见下方说明 |
| 昆明理工大学 | [昆工英文官网](https://english.kmust.edu.cn/) | 官方 `logo10.svg` 横版矢量 |
| 贵州大学 | [标识校训](https://www.gzu.edu.cn/24/list.htm) | 同模板彩色横版 `logo_s.png`；官网深色页头使用的白色横版未作为原色素材 |

## 需要知道的派生说明

1. 西南大学原色素材来自官方 VIS 手册的校旗页，去除白色纸面背景后得到透明蓝标；不是网上二次描摹。
2. 苏州大学官方国际站 SVG 只有白色横版。原色版本从该 SVG 提取透明字形，使用学校官网红色横幅的主色 `#AF251B` 还原；反白版本再按同一字形生成。若学校提供正式彩色矢量包，应优先替换此派生版本。
3. 河南科技大学官网公开的横版是紫色校徽 + 白色校名，直接放在浅底会看不见校名。原色版本保留官方紫色校徽，并把官方校名笔画还原为从校徽采样的同款紫色 `#574471`；反白版本再从该原色文件生成。取得学校正式彩色横版后应优先替换。
4. 复旦大学、贵州大学、西北工业大学的官方公开横版原图分辨率分别为 220×64、210×58、318×63；当前展示尺寸可用，若后续需要更大尺寸，应优先补查官方 VI 压缩包而非放大插值。
5. 所有素材都做了透明边距裁切或文件格式整理；除已列出的去背景和校名颜色还原外，未改变校徽结构。每项处理步骤记录在 `catalog.json` 的 `processing` 字段。

## 生成反白与验收

```bash
cd /Users/admin/Documents/ChatGPT/recruitment-agent
npm run assets:whiten --workspace landing
npm run assets:verify --workspace landing
```

`assets:whiten` 需要 Python 3 与 Pillow；它会从 `original/` 重建 `white/`，并清理没有原色来源的孤立反白文件。`assets:verify` 会检查 13 所学校、26 个文件、尺寸、SHA256、孤立文件，以及 `catalog.csv` 与 `catalog.json` 是否一致。

新增学校时：把原色文件放入 `original/`，在 `catalog.json` 增加完整来源和 `processing`，运行反白脚本，同步 `catalog.csv`，再运行验收。

## 使用边界

1. 校徽、校名和商标归各高校所有；本库只作素材留档，不构成合作、赞助、授权或背书。
2. 参考图只是视觉目标，不能证明任何高校已与业务方合作。正式上线前需要业务确认名单，并核对各校品牌规范。
3. 除已说明的裁切、去背景和苏州大学颜色还原外，不擅自改形、拉伸或重绘校徽。
