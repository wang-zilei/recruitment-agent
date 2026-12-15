# 公司 ATS 与自研招聘平台填写清单

更新时间：2026-12-15

## 结论

这份表用来选“下一个拿真实页面验证插件填写”的公司，不把“用了某个 ATS”直接等同于“这家公司已经支持填写”。当前共维护 90 家：77 家标准 ATS 公司、10 家自研平台、2 家历史残留自研站、1 家通用插件测试对象。完整公司目录见 [company-ats-directory.csv](company-ats-directory.csv)，按平台看入口见 [company-ats-platform-entries.csv](company-ats-platform-entries.csv)。

1. 已在当前适配范围内完成真实页字段级验收的有：阿里巴巴、百度、美团。
2. 已在真实页部分验证、仍有长尾或待复验的有：万兴科技、宁德时代、影石创新、字节跳动、京东、快手、平安。
3. 其余公司只能说明平台适配器已存在或入口已确认；具体租户是否适配，必须以真实 Chrome 的逐字段回读为准。
4. 当前四个通用平台都有真实页证据或历史真实会话，但仍不能宣传“覆盖所有使用该平台的公司”。
5. 比亚迪不是自研专用适配器，只作为通用插件测试对象；蚂蚁和小红书此前测试未成功，只保留残留源码，后续再作为自研站适配对象。

## 平台总览

| 平台 | 类型 | 插件适配器 | 公司数 | 公司实站通过 | 部分通过 | 平台有证据待复验 | 待验收或未接入 |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: |
| 北森 | 标准 ATS | `beisen` | 16 | 0 | 1 | 15 | 0 |
| Moka | 标准 ATS | `moka` | 20 | 0 | 1 | 19 | 0 |
| 飞书 ATSX | 标准 ATS | `feishu` | 20 | 0 | 1 | 19 | 0 |
| 大易 Hotjob | 标准 ATS | `dayee` | 21 | 0 | 0 | 21 | 0 |
| 阿里巴巴自研 | 自研平台 | `alibaba` | 1 | 1 | 0 | 0 | 0 |
| 百度自研 | 自研平台 | `baidu` | 1 | 1 | 0 | 0 | 0 |
| 字节跳动自研 | 自研平台 | `bytedance` | 1 | 0 | 1 | 0 | 0 |
| 腾讯自研 | 自研平台 | `tencent` | 1 | 0 | 0 | 0 | 1 |
| 美团自研 | 自研平台 | `meituan` | 1 | 1 | 0 | 0 | 0 |
| 拼多多自研 | 自研平台 | `pdd` | 1 | 0 | 0 | 0 | 1 |
| 京东自研 | 自研平台 | `jd` | 1 | 0 | 1 | 0 | 0 |
| 快手自研 | 自研平台 | `kuaishou` | 1 | 0 | 1 | 0 | 0 |
| 网易自研 | 自研平台 | `netease` | 1 | 0 | 0 | 0 | 1 |
| 平安自研 | 自研平台 | `pingan` | 1 | 0 | 1 | 0 | 0 |
| 蚂蚁集团自研（历史残留） | 历史残留自研站 | `none` | 1 | 0 | 0 | 0 | 1 |
| 小红书（历史残留） | 历史残留自研站 | `none` | 1 | 0 | 0 | 0 | 1 |
| 通用原生表单 | 通用插件测试对象 | `generic` | 1 | 0 | 0 | 0 | 1 |

## 抽样公司清单

抽样时先看“支持状态”和“复核结果”。入口链接只负责把人带到公司招聘门户；真正验证插件时，需要按“表单进入方式”进入简历填写页。

### 标准 ATS

#### 北森

| 公司 | 入口 | 支持状态 | 证据等级 | 复核结果 | 说明 |
| --- | --- | --- | --- | --- | --- |
| 三一集团 | [打开入口](https://sanycampus.zhiye.com/campus/jobs) | 平台已有实站证据，该公司待复验 | 官网反链 | HTTP 200；官网反链已核验（2026-12-08） | 三一官网 https://www.sanygroup.com/join/ 直链北森门户。 |
| 蒙牛 | [打开入口](https://mengniu.zhiye.com/campus/jobs) | 平台已有实站证据，该公司待复验 | 官网反链 | HTTP 200；官网反链已核验（2026-12-08） | 蒙牛官网 https://www.mengniu.com.cn/join.html 直链北森门户。 |
| 蜂巢能源 | [打开入口](https://svolt.zhiye.com/campus/jobs) | 平台已有实站证据，该公司待复验 | 官网反链 | HTTP 200；官网反链已核验（2026-12-08） | 蜂巢能源官网 https://www.svolt.cn/ 直链北森门户。 |
| 当虹科技 | [打开入口](https://arcvideo.zhiye.com/campus/jobs) | 平台已有实站证据，该公司待复验 | 官网反链 | HTTP 200；官网反链已核验（2026-12-08） | 当虹科技官网 https://www.arcvideo.cn/ 直链北森门户。 |
| 万兴科技 | [打开入口](https://wondersharecampus.zhiye.com/) | 公司实站部分通过 | 真实页验收 | HTTP 200；真实页烟测 28 filled / 0 failed / 23 manual（2026-11-24） | 用户确认已知问题修复，但未提供最终逐字段明细；其他租户待复验。 |
| 北京银行 | [打开入口](https://bankofbeijing.zhiye.com/custom/campus?hideMenu=1) | 平台已有实站证据，该公司待复验 | 公开租户入口 | HTTP 200；北森壳页 | 公司品牌北森租户；具体表单需登录后从岗位投递进入。 |
| 中国人寿 | [打开入口](https://chinalife.zhiye.com/custom/campus?hideMenu=1) | 平台已有实站证据，该公司待复验 | 公开租户入口 | HTTP 200；北森壳页 | 公司品牌北森租户；具体表单需登录后从岗位投递进入。 |
| 保利发展 | [打开入口](https://polycareer.zhiye.com/campus/jobs) | 平台已有实站证据，该公司待复验 | 公开租户入口 | HTTP 200；北森壳页 | 公司品牌北森租户；具体表单需登录后从岗位投递进入。 |
| 科大讯飞 | [打开入口](https://iflytek.zhiye.com/campus/jobs) | 平台已有实站证据，该公司待复验 | 公开租户入口 | HTTP 200；北森壳页 | 公司品牌北森租户；具体表单需登录后从岗位投递进入。 |
| 中芯国际 | [打开入口](https://smics.zhiye.com/campus) | 平台已有实站证据，该公司待复验 | 公开租户入口 | HTTP 200；北森壳页 | 公司品牌北森租户；具体表单需登录后从岗位投递进入。 |
| 长江存储 | [打开入口](https://ymtc.zhiye.com/campus/jobs) | 平台已有实站证据，该公司待复验 | 公开租户入口 | HTTP 200；北森壳页 | 公司品牌北森租户；具体表单需登录后从岗位投递进入。 |
| 长鑫存储 | [打开入口](https://cxmt.zhiye.com/campus/jobs) | 平台已有实站证据，该公司待复验 | 公开租户入口 | HTTP 200；北森壳页 | 公司品牌北森租户；具体表单需登录后从岗位投递进入。 |
| 零跑汽车 | [打开入口](https://leapmotor1.zhiye.com/campus) | 平台已有实站证据，该公司待复验 | 公开租户入口 | HTTP 200；北森壳页 | 公司品牌北森租户；具体表单需登录后从岗位投递进入。 |
| 赛力斯集团 | [打开入口](https://sokon.zhiye.com/campus) | 平台已有实站证据，该公司待复验 | 公开租户入口 | HTTP 200；北森壳页 | 公司品牌北森租户；具体表单需登录后从岗位投递进入。 |
| 传音控股 | [打开入口](https://transsion.zhiye.com/campus/jobs) | 平台已有实站证据，该公司待复验 | 公开租户入口 | HTTP 200；北森壳页 | 公司品牌北森租户；具体表单需登录后从岗位投递进入。 |
| 大华股份 | [打开入口](https://dahua1.zhiye.com/campus/jobs) | 平台已有实站证据，该公司待复验 | 公开租户入口 | HTTP 200；北森壳页 | 公司品牌北森租户；具体表单需登录后从岗位投递进入。 |

#### Moka

| 公司 | 入口 | 支持状态 | 证据等级 | 复核结果 | 说明 |
| --- | --- | --- | --- | --- | --- |
| 宁德时代 | [打开入口](https://app.mokahr.com/campus-recruitment/catlhr/148948#/jobs) | 公司实站部分通过 | 真实页历史会话 | HTTP 200；历史真实 Moka 页面（2026-11-23） | 真实会话跑通主体字段，仍有学校、英语等级等失败；后续版本未完整复验。 |
| 吉利控股集团 | [打开入口](https://app.mokahr.com/campus-recruitment/geely/143341#/jobs) | 平台仅部分实站验证，该公司待复验 | 公开租户入口 | HTTP 200；Moka 页面 | Moka 适配器已有真实页记录，但该租户尚未单独填写验收。 |
| 深信服 | [打开入口](https://app.mokahr.com/campus-recruitment/sangfor/27944#/jobs) | 平台仅部分实站验证，该公司待复验 | 公开租户入口 | HTTP 200；Moka 页面 | Moka 适配器已有真实页记录，但该租户尚未单独填写验收。 |
| 搜狐 | [打开入口](https://app.mokahr.com/campus-recruitment/sohu/5682#/jobs) | 平台仅部分实站验证，该公司待复验 | 公开租户入口 | HTTP 200；Moka 页面 | Moka 适配器已有真实页记录，但该租户尚未单独填写验收。 |
| 安踏FILA | [打开入口](https://app.mokahr.com/apply/antahr/140444#/) | 平台仅部分实站验证，该公司待复验 | 公开租户入口 | HTTP 200；Moka 页面 | Moka 适配器已有真实页记录，但该租户尚未单独填写验收。 |
| 特斯拉 | [打开入口](https://app.mokahr.com/campus-recruitment/tesla/41460#/jobs) | 平台仅部分实站验证，该公司待复验 | 公开租户入口 | HTTP 200；Moka 页面 | Moka 适配器已有真实页记录，但该租户尚未单独填写验收。 |
| NVIDIA英伟达 | [打开入口](https://app.mokahr.com/campus-recruitment/nvidia/47111#/jobs) | 平台仅部分实站验证，该公司待复验 | 公开租户入口 | HTTP 200；Moka 页面 | Moka 适配器已有真实页记录，但该租户尚未单独填写验收。 |
| 阳光电源 | [打开入口](https://app.mokahr.com/campus-recruitment/sungrow/94416#/jobs) | 平台仅部分实站验证，该公司待复验 | 公开租户入口 | HTTP 200；Moka 页面 | Moka 适配器已有真实页记录，但该租户尚未单独填写验收。 |
| 晶科能源 | [打开入口](https://app.mokahr.com/campus-recruitment/jinkosolar/41896#/) | 平台仅部分实站验证，该公司待复验 | 公开租户入口 | HTTP 200；Moka 页面 | Moka 适配器已有真实页记录，但该租户尚未单独填写验收。 |
| 天合光能 | [打开入口](https://app.mokahr.com/campus-recruitment/trinasolar/126157#/jobs) | 平台仅部分实站验证，该公司待复验 | 公开租户入口 | HTTP 200；Moka 页面 | Moka 适配器已有真实页记录，但该租户尚未单独填写验收。 |
| 华虹集团 | [打开入口](https://app.mokahr.com/m/campus-recruitment/huahong/78009) | 平台仅部分实站验证，该公司待复验 | 公开租户入口 | HTTP 200；Moka 页面 | Moka 适配器已有真实页记录，但该租户尚未单独填写验收。 |
| 百济神州 | [打开入口](https://app.mokahr.com/campus-recruitment/beigene/98935#/jobs) | 平台仅部分实站验证，该公司待复验 | 公开租户入口 | HTTP 200；Moka 页面 | Moka 适配器已有真实页记录，但该租户尚未单独填写验收。 |
| 申万宏源证券 | [打开入口](https://app.mokahr.com/campus-recruitment/swhysc-job/140752#/jobs) | 平台仅部分实站验证，该公司待复验 | 公开租户入口 | HTTP 200；Moka 页面 | Moka 适配器已有真实页记录，但该租户尚未单独填写验收。 |
| 东风汽车 | [打开入口](https://app.mokahr.com/campus-recruitment/dfmc/164438#/jobs) | 平台仅部分实站验证，该公司待复验 | 公开租户入口 | HTTP 200；Moka 页面 | Moka 适配器已有真实页记录，但该租户尚未单独填写验收。 |
| 宇通集团 | [打开入口](https://app.mokahr.com/campus-recruitment/yutong/172567#/jobs) | 平台仅部分实站验证，该公司待复验 | 公开租户入口 | HTTP 200；Moka 页面 | Moka 适配器已有真实页记录，但该租户尚未单独填写验收。 |
| 三花智控 | [打开入口](https://app.mokahr.com/campus-recruitment/zjshc/56209#/jobs) | 平台仅部分实站验证，该公司待复验 | 公开租户入口 | HTTP 200；Moka 页面 | Moka 适配器已有真实页记录，但该租户尚未单独填写验收。 |
| 博世中国 | [打开入口](https://app.mokahr.com/campus-recruitment/bosch/73873#/) | 平台仅部分实站验证，该公司待复验 | 公开租户入口 | HTTP 200；Moka 页面 | Moka 适配器已有真实页记录，但该租户尚未单独填写验收。 |
| SHEIN | [打开入口](https://app.mokahr.com/campus-recruitment/shein/2932#/) | 平台仅部分实站验证，该公司待复验 | 公开租户入口 | HTTP 200；Moka 页面 | Moka 适配器已有真实页记录，但该租户尚未单独填写验收。 |
| Shopee | [打开入口](https://app.mokahr.com/campus-recruitment/shopee/144343#/jobs) | 平台仅部分实站验证，该公司待复验 | 公开租户入口 | HTTP 200；Moka 页面 | Moka 适配器已有真实页记录，但该租户尚未单独填写验收。 |
| 中兴通讯 | [打开入口](https://app.mokahr.com/campus-recruitment/zte/46903#/jobs) | 平台仅部分实站验证，该公司待复验 | 公开租户入口 | HTTP 200；Moka 页面 | Moka 适配器已有真实页记录，但该租户尚未单独填写验收。 |

#### 飞书 ATSX

| 公司 | 入口 | 支持状态 | 证据等级 | 复核结果 | 说明 |
| --- | --- | --- | --- | --- | --- |
| 极兔速递 | [打开入口](https://jtexpress.jobs.feishu.cn/478610/position/list) | 平台已有实站证据，该公司待复验 | 官网反链 | HTTP 200；公开岗位 API 443 条（2026-12-15） | 极兔官网人才页直链 Feishu 租户；公开岗位以社招/实习为主。 |
| 影石创新 | [打开入口](https://arashivision.jobs.feishu.cn/campus) | 公司实站部分通过 | 真实页验收 | HTTP 200；公开岗位 API 254 条；真实申请页局部回读通过（2026-11-24） | Feishu ATSX 仅验证当前租户的部分字段与记录增栏；其他租户和长尾待复验。 |
| 蔚来 | [打开入口](https://nio.jobs.feishu.cn/campus/position/list) | 平台已有实站证据，该公司待复验 | 公开租户入口 | HTTP 200；公开岗位 API 1431 条（2026-12-15） | 公司品牌 Feishu ATSX 租户；需从岗位详情进入申请表单。 |
| 小鹏汽车 | [打开入口](https://xiaopeng.jobs.feishu.cn/398875) | 平台已有实站证据，该公司待复验 | 公开租户入口 | HTTP 200；公开岗位 API 1097 条（2026-12-15） | 公司品牌 Feishu ATSX 租户；需从岗位详情进入申请表单。 |
| 荔枝集团 | [打开入口](https://lizhi2021.jobs.feishu.cn/044144) | 平台已有实站证据，该公司待复验 | 公开租户入口 | HTTP 200；公开岗位 API 10 条（2026-12-15） | 公司品牌 Feishu ATSX 租户；需从岗位详情进入申请表单。 |
| 永辉超市 | [打开入口](https://yonghui.jobs.feishu.cn/900113/position/list) | 平台已有实站证据，该公司待复验 | 公开租户入口 | HTTP 200；公开岗位 API 39 条（2026-12-15） | 公司品牌 Feishu ATSX 租户；需从岗位详情进入申请表单。 |
| 蓝色光标 | [打开入口](https://bluefocus.jobs.feishu.cn/066083/position/list) | 平台已有实站证据，该公司待复验 | 公开租户入口 | HTTP 200；公开岗位 API 152 条（2026-12-15） | 公司品牌 Feishu ATSX 租户；需从岗位详情进入申请表单。 |
| 禾赛科技 | [打开入口](https://kwh0jtf778.jobs.feishu.cn/229043/position/list) | 平台已有实站证据，该公司待复验 | 公开租户入口 | HTTP 200；公开岗位 API 118 条（2026-12-15） | 公司品牌 Feishu ATSX 租户；需从岗位详情进入申请表单。 |
| 零一万物 | [打开入口](https://01ai.jobs.feishu.cn/index) | 平台已有实站证据，该公司待复验 | 公开租户入口 | HTTP 200；公开岗位 API 59 条（2026-12-15） | 公司品牌 Feishu ATSX 租户；需从岗位详情进入申请表单。 |
| 多点数智 | [打开入口](https://duodian.jobs.feishu.cn/2027/position/list) | 平台已有实站证据，该公司待复验 | 公开租户入口 | HTTP 200；公开岗位 API 29 条（2026-12-15） | 公司品牌 Feishu ATSX 租户；需从岗位详情进入申请表单。 |
| 波克 | [打开入口](https://boke.jobs.feishu.cn/581609/position/list) | 平台已有实站证据，该公司待复验 | 公开租户入口 | HTTP 200；公开岗位 API 459 条（2026-12-15） | 公司品牌 Feishu ATSX 租户；需从岗位详情进入申请表单。 |
| 广汽高域 | [打开入口](https://govy.jobs.feishu.cn/693065/position/list) | 平台已有实站证据，该公司待复验 | 公开租户入口 | HTTP 200；公开岗位 API 60 条（2026-12-15） | 公司品牌 Feishu ATSX 租户；需从岗位详情进入申请表单。 |
| 德赛西威 | [打开入口](https://yesv-desaysv.jobs.feishu.cn/campus/) | 平台已有实站证据，该公司待复验 | 公开租户入口 | HTTP 200；公开岗位 API 496 条（2026-12-15） | 公司品牌 Feishu ATSX 租户；需从岗位详情进入申请表单。 |
| 柳州五菱新能源 | [打开入口](https://ai62vrthjus.jobs.feishu.cn/544641) | 平台已有实站证据，该公司待复验 | 公开租户入口 | HTTP 200；公开岗位 API 71 条（2026-12-15） | 公司品牌 Feishu ATSX 租户；需从岗位详情进入申请表单。 |
| 水羊国际 | [打开入口](https://syounggroup.jobs.feishu.cn/syoungintl) | 平台已有实站证据，该公司待复验 | 公开租户入口 | HTTP 200；公开岗位 API 134 条（2026-12-15） | 公司品牌 Feishu ATSX 租户；需从岗位详情进入申请表单。 |
| 沐瞳 | [打开入口](https://moonton.jobs.feishu.cn/campus/position/list) | 平台已有实站证据，该公司待复验 | 公开租户入口 | HTTP 200；公开岗位 API 110 条（2026-12-15） | 公司品牌 Feishu ATSX 租户；需从岗位详情进入申请表单。 |
| 酷睿程 | [打开入口](https://carizon.jobs.feishu.cn/421026/position/list) | 平台已有实站证据，该公司待复验 | 公开租户入口 | HTTP 200；公开岗位 API 56 条（2026-12-15） | 公司品牌 Feishu ATSX 租户；需从岗位详情进入申请表单。 |
| 中邮消费金融 | [打开入口](https://is35svcbne.jobs.feishu.cn/youcash/position/list) | 平台已有实站证据，该公司待复验 | 公开租户入口 | HTTP 200；公开岗位 API 11 条（2026-12-15） | 公司品牌 Feishu ATSX 租户；需从岗位详情进入申请表单。 |
| 会通股份 | [打开入口](https://orinko-ht.jobs.feishu.cn/960112/position/list) | 平台已有实站证据，该公司待复验 | 公开租户入口 | HTTP 200；公开岗位 API 17 条（2026-12-15） | 公司品牌 Feishu ATSX 租户；需从岗位详情进入申请表单。 |
| MetaApp | [打开入口](https://meta.jobs.feishu.cn/140297/position/list) | 平台已有实站证据，该公司待复验 | 公开租户入口 | HTTP 200；公开岗位 API 12 条（2026-12-15） | 公司品牌 Feishu ATSX 租户；需从岗位详情进入申请表单。 |

#### 大易 Hotjob

| 公司 | 入口 | 支持状态 | 证据等级 | 复核结果 | 说明 |
| --- | --- | --- | --- | --- | --- |
| 海天味业 | [打开入口](https://wecruit.hotjob.cn/SU6322dfb70dcad46a862da4c5/pb/school.html) | 平台仅部分实站验证，该公司待复验 | 公开租户入口 | HTTP 200；公开岗位 API 25 条（2026-12-15） | 公司品牌 Hotjob/大易租户；页面可能每 60 秒自动保存，验证前需确认。 |
| 华夏银行 | [打开入口](https://wecruit.hotjob.cn/SU645b0d18bef57c0907e9fbc8/pb/school.html) | 平台仅部分实站验证，该公司待复验 | 公开租户入口 | HTTP 200；公开岗位 API 5 条（2026-12-15） | 公司品牌 Hotjob/大易租户；页面可能每 60 秒自动保存，验证前需确认。 |
| 华润电力 | [打开入口](https://wecruit.hotjob.cn/SU6149ff530dcad47003d01511/pb/school.html) | 平台仅部分实站验证，该公司待复验 | 公开租户入口 | HTTP 200；公开岗位 API 364 条（2026-12-15） | 公司品牌 Hotjob/大易租户；页面可能每 60 秒自动保存，验证前需确认。 |
| 隆基绿能 | [打开入口](https://wecruit.hotjob.cn/SU649d30920dcad4644b43e39b/mc/position/campus) | 平台仅部分实站验证，该公司待复验 | 公开租户入口 | HTTP 200；公开岗位 API 142 条（2026-12-15） | 公司品牌 Hotjob/大易租户；页面可能每 60 秒自动保存，验证前需确认。 |
| 立讯精密 | [打开入口](https://wecruit.hotjob.cn/SU601778b25d83dc072073230a/pb/school.html) | 平台仅部分实站验证，该公司待复验 | 公开租户入口 | HTTP 200；公开岗位 API 9 条（2026-12-15） | 公司品牌 Hotjob/大易租户；页面可能每 60 秒自动保存，验证前需确认。 |
| 云南白药 | [打开入口](https://wecruit.hotjob.cn/SU6136b970bef57c3b638162c4/pb/school.html) | 平台仅部分实站验证，该公司待复验 | 公开租户入口 | HTTP 200；公开岗位 API 17 条（2026-12-15） | 公司品牌 Hotjob/大易租户；页面可能每 60 秒自动保存，验证前需确认。 |
| 台积电（南京） | [打开入口](https://wecruit.hotjob.cn/SU61075bbabef57c43d825d671/mc/position/campus?projectCode=102901&showProjectBanner=true) | 平台仅部分实站验证，该公司待复验 | 公开租户入口 | HTTP 200；公开岗位 API 9 条（2026-12-15） | 公司品牌 Hotjob/大易租户；页面可能每 60 秒自动保存，验证前需确认。 |
| TCL华星光电 | [打开入口](https://wecruit.hotjob.cn/SU6491506a2f9d24316e91b81b/mc/position/campus?projectCode=308501&orgCode=0168&showProjectBanner=true) | 平台仅部分实站验证，该公司待复验 | 公开租户入口 | HTTP 200；公开岗位 API 456 条（2026-12-15） | 公司品牌 Hotjob/大易租户；页面可能每 60 秒自动保存，验证前需确认。 |
| 迪卡侬 | [打开入口](https://wecruit.hotjob.cn/SU64631fe6bef57c0907f133c4/pb/school.html) | 平台仅部分实站验证，该公司待复验 | 公开租户入口 | HTTP 200；公开岗位 API 308 条（2026-12-15） | 公司品牌 Hotjob/大易租户；页面可能每 60 秒自动保存，验证前需确认。 |
| 中化蓝天 | [打开入口](https://sinochem.hotjob.cn/SU610b91ee0dcad4106ff11c21/pb/school.html?orgCode=076948) | 平台仅部分实站验证，该公司待复验 | 公开租户入口 | HTTP 200；公开岗位 API 606 条（2026-12-15） | 公司品牌 Hotjob/大易租户；页面可能每 60 秒自动保存，验证前需确认。 |
| 中车大同 | [打开入口](https://wecruit.hotjob.cn/SU64ca17cf6202cc125d482d9b/mc/index) | 平台仅部分实站验证，该公司待复验 | 公开租户入口 | HTTP 200；公开岗位 API 12 条（2026-12-15） | 公司品牌 Hotjob/大易租户；页面可能每 60 秒自动保存，验证前需确认。 |
| 海康集团 | [打开入口](https://wecruit.hotjob.cn/SU630076febef57c3179e31260/pb/school.html) | 平台仅部分实站验证，该公司待复验 | 公开租户入口 | HTTP 200；公开岗位 API 31 条（2026-12-15） | 公司品牌 Hotjob/大易租户；页面可能每 60 秒自动保存，验证前需确认。 |
| 青山实业 | [打开入口](https://wecruit.hotjob.cn/SU648a7b08bef57c16d35880e6/mc/position/campus) | 平台仅部分实站验证，该公司待复验 | 公开租户入口 | HTTP 200；公开岗位 API 16 条（2026-12-15） | 公司品牌 Hotjob/大易租户；页面可能每 60 秒自动保存，验证前需确认。 |
| 东阿阿胶 | [打开入口](https://wecruit.hotjob.cn/SU623314ce2f9d244b1b50a153/pb/school.html) | 平台仅部分实站验证，该公司待复验 | 公开租户入口 | HTTP 200；公开岗位 API 36 条（2026-12-15） | 公司品牌 Hotjob/大易租户；页面可能每 60 秒自动保存，验证前需确认。 |
| 中国电信国际公司 | [打开入口](https://wecruit.hotjob.cn/SU66e002f31eb8056010bbc32d/mc/position/campus) | 平台仅部分实站验证，该公司待复验 | 公开租户入口 | HTTP 200；公开岗位 API 2 条（2026-12-15） | 公司品牌 Hotjob/大易租户；页面可能每 60 秒自动保存，验证前需确认。 |
| 广汽集团 | [打开入口](https://wecruit.hotjob.cn/SU65e980e21c240e0a224fed7d/pb/school.html) | 平台仅部分实站验证，该公司待复验 | 公开租户入口 | HTTP 200；公开岗位 API 6 条（2026-12-15） | 公司品牌 Hotjob/大易租户；页面可能每 60 秒自动保存，验证前需确认。 |
| 德勤 | [打开入口](https://wecruit.hotjob.cn/SU648133e50dcad45af15e3cb1/mc/position/campus) | 平台仅部分实站验证，该公司待复验 | 公开租户入口 | HTTP 200；公开岗位 API 118 条（2026-12-15） | 公司品牌 Hotjob/大易租户；页面可能每 60 秒自动保存，验证前需确认。 |
| 益海嘉里 | [打开入口](https://www.hotjob.cn/wt/YihaiKerry/mobweb/v8/position/list?recruitType=1) | 平台仅部分实站验证，该公司待复验 | 公开租户入口 | HTTP 200；Hotjob 域名页面（2026-12-15） | 公司品牌 Hotjob 域名；本轮未单独核验其列表接口。 |
| 中国中车 | [打开入口](https://crrc.hotjob.cn/) | 平台仅部分实站验证，该公司待复验 | 公开租户入口 | HTTP 200；Hotjob 域名页面（2026-12-15） | 公司品牌 Hotjob 域名；本轮未单独核验其列表接口。 |
| 伊利集团 | [打开入口](https://www.hotjob.cn/wt/yili/mobweb/recruit/positionList?recruitType=1) | 平台仅部分实站验证，该公司待复验 | 公开租户入口 | HTTP 200；Hotjob 域名页面（2026-12-15） | 公司品牌 Hotjob 域名；本轮未单独核验其列表接口。 |
| 富士康 | [打开入口](https://foxconn.hotjob.cn/) | 平台仅部分实站验证，该公司待复验 | 公开租户入口 | HTTP 200；Hotjob 域名页面（2026-12-15） | 公司品牌 Hotjob 域名；本轮未单独核验其列表接口。 |

### 自研平台

#### 阿里巴巴自研

| 公司 | 入口 | 支持状态 | 证据等级 | 复核结果 | 说明 |
| --- | --- | --- | --- | --- | --- |
| 阿里巴巴 | [打开入口](https://campus-talent.alibaba.com/personal/resume) | 公司实站通过 | 真实页验收 | HTTP 200；未登录跳转登录（2026-12-15） | 真实页 24/24 自动填写并回读，15 项人工；不自动增栏、不保存提交。 |

#### 百度自研

| 公司 | 入口 | 支持状态 | 证据等级 | 复核结果 | 说明 |
| --- | --- | --- | --- | --- | --- |
| 百度 | [打开入口](https://talent.baidu.com/jobs/resume/create) | 公司实站通过 | 真实页验收 | HTTP 200；真实创建页与校招页验收（2026-12-15） | 创建页 25/25、校招页 41/41 回读通过；最新验收获奖类型与 GPA。 |

#### 字节跳动自研

| 公司 | 入口 | 支持状态 | 证据等级 | 复核结果 | 说明 |
| --- | --- | --- | --- | --- | --- |
| 字节跳动 | [打开入口](https://jobs.bytedance.com/campus/resume/edit) | 公司实站部分通过 | 真实页验收 | HTTP 200；真实页 32/33 通过（2026-12-08） | 真实页 33 个动作中 32 个写入回读通过；学校/证书/竞赛与无“至今”入口待收口。 |

#### 腾讯自研

| 公司 | 入口 | 支持状态 | 证据等级 | 复核结果 | 说明 |
| --- | --- | --- | --- | --- | --- |
| 腾讯 | [打开入口](https://join.qq.com/resumeedit.html) | 结构已取证，整页填写待验收 | 真实页只读取证 | HTTP 200；真实 DOM 取证（2026-12-08） | Element UI 长表单、14 个区块已取证；整页写入和长尾字段待实站验收。 |

#### 美团自研

| 公司 | 入口 | 支持状态 | 证据等级 | 复核结果 | 说明 |
| --- | --- | --- | --- | --- | --- |
| 美团 | [打开入口](https://zhaopin.meituan.com/web/personal-center/resume-detail?type=campus&mode=edit) | 公司实站通过 | 真实页验收 | HTTP 200；真实页 95/95 与 41/41 通过 | 真实页多轮字段回读通过；2026-12-15 实验室、语言考试和论文渠道已验证。 |

#### 拼多多自研

| 公司 | 入口 | 支持状态 | 证据等级 | 复核结果 | 说明 |
| --- | --- | --- | --- | --- | --- |
| 拼多多 | [打开入口](https://careers.pddglobalhr.com/campus/personal-center/resume-detail) | 专用适配器已接入，真实页待验收 | 源码与脱敏样本 | HTTP 200；真实只读 DOM 与 Fixture（2026-12-09） | 源码、七态 DOM 和 9 项脱敏 Fixture 已通过；真实 Chrome 字段级写入待授权。 |

#### 京东自研

| 公司 | 入口 | 支持状态 | 证据等级 | 复核结果 | 说明 |
| --- | --- | --- | --- | --- | --- |
| 京东 | [打开入口](https://campus.jd.com/#/resume?type=present) | 公司实站部分通过 | 真实页历史会话 | HTTP 200；旧版真实会话部分通过（2026-12-07） | 旧版真实会话 18 filled / 11 failed；后续修复未完成新的实站验收。 |

#### 快手自研

| 公司 | 入口 | 支持状态 | 证据等级 | 复核结果 | 说明 |
| --- | --- | --- | --- | --- | --- |
| 快手 | [打开入口](https://campus.kuaishou.cn/recruit/campus/e/#/campus/edit-resume) | 公司实站部分通过 | 真实页验收 | HTTP 200；日期控件真实页通过（2026-12-15） | 2026-12-15 单日期与日期范围已实站通过；其余字段仍以 Fixture 为主。 |

#### 网易自研

| 公司 | 入口 | 支持状态 | 证据等级 | 复核结果 | 说明 |
| --- | --- | --- | --- | --- | --- |
| 网易 | [打开入口](https://campus.game.163.com/app/sendFlow/1) | 专用适配器已接入，真实页待验收 | 源码与脱敏样本 | HTTP 200；真实只读 DOM 与 Fixture（2026-12-08） | 真实页只读识别 93 个字段；写入尚未实站验收，附件/证件等为人工边界。 |

#### 平安自研

| 公司 | 入口 | 支持状态 | 证据等级 | 复核结果 | 说明 |
| --- | --- | --- | --- | --- | --- |
| 平安 | [打开入口](https://talent.pingan.com/recruit/personalcenter.html#/resume) | 公司实站部分通过 | 真实页历史会话 | HTTP 200；真实只读 DOM 与历史会话（2026-12-08） | 真实页只读和历史会话已跑通部分字段；多记录保存与最新版待实站复验。 |

### 历史残留自研站

#### 蚂蚁集团自研（历史残留）

| 公司 | 入口 | 支持状态 | 证据等级 | 复核结果 | 说明 |
| --- | --- | --- | --- | --- | --- |
| 蚂蚁集团 | [打开入口](https://talent.antgroup.com/campus-full-list?type=campus_graduates) | 历史测试未成功，仅残留源码 | 历史测试残留 | HTTP 200；历史页面仍可访问（2026-12-15） | 此前测试过但未成功，只残留源码；当前不可填写，后续作为自研站适配对象重新取证。 |

#### 小红书（历史残留）

| 公司 | 入口 | 支持状态 | 证据等级 | 复核结果 | 说明 |
| --- | --- | --- | --- | --- | --- |
| 小红书 | [打开入口](https://job.xiaohongshu.com/campus/record) | 历史测试未成功，仅残留源码 | 历史测试残留 | HTTP 200；历史页面仍可访问（2026-12-15） | 此前测试过但未成功，只残留源码；当前不可填写，后续作为自研站适配对象重新取证。 |

### 通用插件测试对象

#### 通用原生表单

| 公司 | 入口 | 支持状态 | 证据等级 | 复核结果 | 说明 |
| --- | --- | --- | --- | --- | --- |
| 比亚迪 | [打开入口](https://job.byd.com/portal/pc/#/school/schoolPositionApplyEdit) | 通用插件测试对象，无专用适配器 | 真实页失败复盘 | HTTP 200；通用层失败复盘（2026-12-08） | 比亚迪不是自研专用适配器，只作为通用插件测试对象；旧会话仍有 36 个未知字段、9 个控件失败、12 个记录编排问题。 |

## 支持状态说明

- **公司实站通过**：已在真实 Chrome 对当前适配范围内的字段完成写入和回读，当前无已知阻断。
- **公司实站部分通过**：已在真实页完成部分验证，仍有明确长尾或最新版未复验。
- **平台已有实站证据，该公司待复验**：平台适配器在其他真实页通过，但该公司租户还没跑过。
- **平台仅部分实站验证，该公司待复验**：平台本身已有真实会话，但仍有失败；该公司租户还没跑过。
- **专用适配器已接入，真实页待验收**：源码、DOM 或脱敏样本已通过，真实页还没做字段级写入。
- **结构已取证，整页填写待验收**：真实页面结构已取证，整页写入还没完成。
- **已分析，适配器待实现**：已有源码、DOM 或失败复盘，专用适配器还没实现。
- **通用插件测试对象，无专用适配器**：只作为通用层的测试对象，没有为公司单独设计适配器。
- **历史测试未成功，仅残留源码**：此前测试过但没有成功，只留下部分源码，后续再作为自研站对象处理。

## 维护方式

1. `docs/company-ats-inventory.csv` 是唯一维护入口；每次只改对应公司行，不批量放宽状态。
2. 修改后运行 `node scripts/build-company-ats-inventory.mjs --write` 校验 CSV 并重写本文档；运行 `--check` 检查两者是否一致。
3. 新增抽样公司前，先确认入口可访问、所属平台、是否需要登录、如何进入表单页，以及是否存在当前在招岗位。
4. 真实 Chrome 验证完成后，只更新该公司的支持状态、证据等级、复核结果、复核日期和说明，不顺带升级同平台其他公司。
5. 表格不保存账号、Cookie、Token、个人答案或带登录参数的完整表单地址。

## 依据与边界

1. 真实填写结论来自 `docs/verification-results.md`、`Guidance/status.md` 和各平台/自研站设计与复盘文档。
2. 完整公司目录见 `company-ats-directory.csv`；按平台查看入口见 `company-ats-platform-entries.csv`；两者的去重前后数量以 `company-ats-directory.md` 为准。
3. 2026-12-15 对标准 ATS 入口和公开岗位接口做了匿名 HTTP 复核；未登录、未处理验证码、未填写或提交表单。
4. 公司目录按名称规则去重，不把不同品牌或独立子公司强行合并；本表收敛为 77 家标准 ATS 抽样公司，用于逐家验证。
5. Tupu360 等已发现但在插件里没有适配器的平台不进入本表覆盖数；比亚迪按通用测试对象单列，蚂蚁和小红书按历史残留对象单列。
