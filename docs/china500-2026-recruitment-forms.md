# 2026《财富》中国500强招聘形态清单

更新时间：2026-12-16（Asia/Shanghai）

## 结论

已逐家核对榜单全部 500 家公司，并根据公开招聘入口、页面/脚本指纹、项目已有实站证据与第三方招聘平台链接，给出招聘形态标签。第三方 ATS 占 38.8%，自研官网招聘系统占 33.0%，招聘平台专题页占 13.6%；其余为混合入口、需登录确认或未确认。

| 招聘形态 | 公司数 | 占比 |
| --- | ---: | ---: |
| 自研 | 165 | 33.0% |
| 第三方ATS | 194 | 38.8% |
| 第三方招聘平台 | 68 | 13.6% |
| 混合 | 8 | 1.6% |
| 需登录确认 | 4 | 0.8% |
| 未确认 | 61 | 12.2% |

> 统计口径：把北森、Moka、飞书招聘、大易 Hotjob、Tupu360、Workday、SAP SuccessFactors 等专业系统归为“第三方 ATS”；把智联招聘、前程无忧、国聘、猎聘、BOSS直聘、中华英才网等归为“第三方招聘平台”，避免把招聘专题页和 ATS 混为一谈。

### 第三方平台分布

| 平台/系统 | 涉及公司数（多平台重复计数） |
| --- | ---: |
| 北森 | 90 |
| 大易 Hotjob | 50 |
| Moka | 48 |
| 前程无忧 | 32 |
| 智联招聘 | 25 |
| 国聘 | 14 |
| 飞书招聘 | 14 |
| Workday | 3 |
| 中华英才网 | 1 |
| 猎聘 | 1 |
| 问卷星/金数据等表单 | 1 |
| 刺猬实习/实习僧 | 1 |
| Tupu360 | 1 |
| SAP SuccessFactors | 1 |
| BOSS直聘 | 1 |

## 关键发现

1. 头部大厂大多是自研：前十名中，国家电网、中国石油、中国石化、中国建筑、工商银行、农业银行、建设银行、京东、富士康均为自研招聘系统；中国人寿使用北森。
2. 互联网大厂基本自研：京东、阿里巴巴、腾讯、拼多多、美团、快手、网易、百度均确认自研；携程为混合（校招/简历页自研，另有 Moka 入口），平安为混合（简历维护自研，校招使用大易 Hotjob）。
3. 北森、Moka、大易 Hotjob、飞书招聘是出现频率最高的专业 ATS；不少“公司域名”招聘页实际是白标 ATS（例如多家公司将北森/Moka/大易挂在 job./campus./career. 子域）。
4. 银行、保险、汽车、制造、能源等行业存在明显的多平台现象：同一集团不同子公司或不同年度使用不同 ATS/招聘平台，因此清单保留具体平台和入口链接，而不是只写集团名称。
5. 对只看到登录页、专属网关或旧入口失效的公司，标记为“需登录确认”或“未确认”，没有猜测成自研或第三方。

## 口径与限制

1. 榜单来源为财富中文网 [2026《财富》中国500强](https://www.caifuzhongwen.com/fortune500/rankings/china500/2026/)，抓取日期为 2026-12-16。
2. 识别依据：官方招聘子域/招聘页面、页面与脚本中的北森/Moka/飞书/大易/Workday 等指纹、项目已有实站验收记录、公开搜索到的平台租户或专题页。
3. “自研”指招聘入口由公司自有域名/系统承载；部分公司为自建前端 + 自有人力系统，公开页面未发现第三方 ATS 指纹。仅凭官网单页无法 100% 反编译内部实现，置信度列已标明。
4. “需登录确认”表示公开页面只暴露登录/SSO/网关；“未确认”表示公开渠道未找到明确招聘系统，不等同于自研。
5. 每年招聘季、子公司和业务线会更换入口或平台，使用前请以入口链接和备注为准。

## 完整清单

> 可筛选版本：[CSV](china500-2026-recruitment-forms.csv) · [Excel](china500-2026-recruitment-forms.xlsx) · [JSON](china500-2026-recruitment-forms.json)

| 排名 | 公司 | 招聘形态 | 是否自研 | 平台/系统 | 招聘入口 | 是否需登录确认 | 置信度 |
| ---: | --- | --- | --- | --- | --- | --- | --- |
| 1 | 国家电网有限公司 | 自研 | 是 | 官网人力资源招聘平台 | [入口](https://zhaopin.sgcc.com.cn/) | 否 | 高 |
| 2 | 中国石油天然气集团有限公司 | 自研 | 是 | 中国石油高校毕业生招聘平台 | [入口](https://zhaopin.cnpc.com.cn/) | 否 | 高 |
| 3 | 中国石油化工集团有限公司 | 自研 | 是 | 中国石化招聘网站 | [入口](https://job.sinopec.com/) | 否 | 高 |
| 4 | 中国建筑集团有限公司 | 自研 | 是 | 中国建筑校园招聘 | [入口](https://recruit.cscec.com/recruit#/) | 否 | 高 |
| 5 | 鸿海精密工业股份有限公司 | 自研 | 是 | 富士康“我要聘” | [入口](https://www.51pin.foxconn.com/) | 否 | 中 |
| 6 | 中国工商银行股份有限公司 | 自研 | 是 | 中国工商银行人才招聘 | [入口](https://job.icbc.com.cn/pc/index.html#/main/home) | 否 | 高 |
| 7 | 中国农业银行股份有限公司 | 自研 | 是 | 中国农业银行招聘 | [入口](https://career.abchina.com.cn/) | 否 | 高 |
| 8 | 中国建设银行股份有限公司 | 自研 | 是 | 中国建设银行招聘 | [入口](https://job1.ccb.com/cn/job/index.html) | 否 | 高 |
| 9 | 京东集团股份有限公司 | 自研 | 是 | 京东校招 | [入口](https://campus.jd.com/) | 否 | 高 |
| 10 | 中国人寿保险（集团）公司 | 第三方ATS | 否 | 北森 | [入口](https://chinalife.zhiye.com/custom/campus?hideMenu=1) | 否 | 高 |
| 11 | 中国银行股份有限公司 | 第三方招聘平台 | 否 | 中华英才网 | [入口](https://campus.chinahr.com/pages/2027-boc/#/jobs) | 否 | 中 |
| 12 | 中国平安保险（集团）股份有限公司 | 混合 | 部分 | 自研；大易 Hotjob（校招） | [入口](https://talent.pingan.com/recruit/personalcenter.html) | 否 | 高 |
| 13 | 中国铁路工程集团有限公司 | 自研 | 是 | 中国中铁人才招聘 | [入口](https://www.crecg.com/web/rlzy65/rczp11/index.html) | 否 | 中 |
| 14 | 中国移动通信集团有限公司 | 自研 | 是 | 中国移动招聘网站 | [入口](https://job.10086.cn/) | 否 | 高 |
| 15 | 阿里巴巴集团控股有限公司 | 自研 | 是 | 阿里巴巴校园招聘 | [入口](https://campus-talent.alibaba.com/) | 否 | 高 |
| 16 | 中国铁道建筑集团有限公司 | 自研 | 是 | 中国铁建人才招聘 | [入口](https://www.crcc.cn/col/col214/index.html) | 否 | 中 |
| 17 | 中国中信集团有限公司 | 混合 | 部分 | 各子公司独立招聘（北森/自研/猎聘等） | [入口](https://www.citic.com/) | 否 | 中 |
| 18 | 中国交通建设集团有限公司 | 第三方ATS | 否 | 北森 | [入口](https://zhaopin.ccccltd.cn/) | 否 | 高 |
| 19 | 中国华润有限公司 | 自研 | 是 | 华润集团招聘平台 | [入口](https://runjob.crc.com.cn/) | 否 | 中 |
| 20 | 恒力集团有限公司 | 自研 | 是 | 恒力集团人才招聘 | [入口](http://www.henlee.cn/joinus/rczp/) | 否 | 中 |
| 21 | 华为投资控股有限公司 | 自研 | 是 | 华为招聘官网 | [入口](https://career.huawei.com/) | 否 | 高 |
| 22 | 台积公司 | 自研 | 是 | TSMC Careers | [入口](https://careers.tsmc.com/) | 否 | 中 |
| 23 | 中国海洋石油集团有限公司 | 第三方招聘平台 | 否 | 智联招聘 | [入口](https://cnooc.zhaopin.com/) | 否 | 高 |
| 24 | 中国南方电网有限责任公司 | 自研 | 是 | 南方电网招聘平台 | [入口](https://zhaopin.csg.cn/) | 否 | 高 |
| 25 | 山东能源集团有限公司 | 自研 | 是 | 山东能源招聘 | [入口](https://zhaopin.shandong-energy.com/recruit) | 否 | 高 |
| 26 | 比亚迪股份有限公司 | 自研 | 是 | 比亚迪人力资源服务平台 | [入口](https://job.byd.com/) | 否 | 高 |
| 27 | 腾讯控股有限公司 | 自研 | 是 | 腾讯招聘/校招 | [入口](https://join.qq.com/) | 否 | 高 |
| 28 | 中国五矿集团有限公司 | 第三方ATS | 否 | 大易 Hotjob | [入口](https://wecruit.hotjob.cn/SU62f3786ebef57c29ead8adba/mc/position/campus) | 否 | 高 |
| 29 | 中国宝武钢铁集团有限公司 | 第三方招聘平台 | 否 | 前程无忧 | [入口](https://campus.51job.com/baowugroup2026) | 否 | 中 |
| 30 | 中国电力建设集团有限公司 | 自研 | 是 | 中国电建招聘平台 | [入口](https://zhaopin.powerchina.cn/) | 否 | 中 |
| 31 | 国家能源投资集团有限责任公司 | 自研 | 是 | 国家能源集团招聘系统 | [入口](https://zhaopin.chnenergy.com.cn/) | 否 | 高 |
| 32 | 厦门建发集团有限公司 | 第三方ATS | 否 | 北森 | [入口](https://chinacdc.zhiye.com/campus) | 否 | 高 |
| 33 | 浙江荣盛控股集团有限公司 | 自研 | 是 | 荣盛控股应聘登记系统 | [入口](https://talent.rong-sheng.com/) | 否 | 中 |
| 34 | 中国邮政集团有限公司 | 第三方招聘平台 | 否 | 智联招聘 | [入口](https://chinapost2027.zhaopin.com/) | 否 | 中 |
| 35 | 中国人民保险集团股份有限公司 | 第三方ATS | 否 | 北森 | [入口](https://picc.zhiye.com/custom/index) | 否 | 高 |
| 36 | 上海汽车集团股份有限公司 | 自研 | 是 | 上汽集团招聘 | [入口](https://saic-recruit.saicmotor.com/recruit/pc/) | 否 | 中 |
| 37 | 中国医药集团有限公司 | 自研 | 是 | 国药集团官网人才招聘 | [入口](https://www.sinopharm.com/recruitment.html) | 否 | 中 |
| 38 | 中国电信集团有限公司 | 第三方ATS | 否 | 大易 Hotjob（主入口）；北森（部分子公司） | [入口](https://job.chinatelecom.com.cn/wt/TELE/web/index#/) | 否 | 高 |
| 39 | 浙江吉利控股集团有限公司 | 第三方ATS | 否 | Moka | [入口](https://app.mokahr.com/campus-recruitment/geely/78436#/jobs) | 否 | 高 |
| 40 | 联想集团有限公司 | 自研 | 是 | 联想招聘 | [入口](https://talent.lenovo.com.cn/) | 否 | 高 |
| 41 | 物产中大集团股份有限公司 | 第三方ATS | 否 | Moka | [入口](https://campus.wzgroup.cn/campus_apply/wzgroup/41923#/jobs) | 否 | 高 |
| 42 | 山东魏桥创业集团有限公司 | 自研 | 是 | 魏桥创业人力资源 | [入口](http://www.weiqiaocy.com/cn/hr/55.html) | 否 | 中 |
| 43 | 中粮集团有限公司 | 第三方招聘平台 | 否 | 前程无忧 | [入口](http://campus.51job.com/cofco/) | 否 | 中 |
| 44 | 盛虹控股集团有限公司 | 第三方招聘平台 | 否 | 智联招聘 | [入口](https://company.zhaopin.com/CZ381470520.htm?srccode=401901&preactionid=6d51abcb-1b85-4809-8641-1a98ed1269ce) | 否 | 中 |
| 45 | 江西铜业集团有限公司 | 混合 | 部分 | 官网招聘公告；金蝶云 | [入口](https://www.jxcc.com/join/xyJoinList.html) | 否 | 中 |
| 46 | 太平洋建设集团有限公司 | 自研 | 是 | 太平洋建设招聘 | [入口](https://www.cpcg.com.cn/index.php/rlzy/xyzp.html) | 否 | 中 |
| 47 | 中国第一汽车集团有限公司 | 第三方ATS | 否 | 大易 Hotjob | [入口](https://faw-zhaopin.hotjob.cn/) | 否 | 高 |
| 48 | 交通银行股份有限公司 | 自研 | 是 | 交通银行人才招聘 | [入口](https://job.bankcomm.com/) | 否 | 高 |
| 49 | 纬创集团 | 自研 | 是 | Wistron Careers | [入口](https://www.wistron.com/en/careers) | 否 | 中 |
| 50 | 浙江恒逸集团有限公司 | 第三方ATS | 否 | 大易 Hotjob | [入口](https://wecruit.hotjob.cn/SU64a650e3bef57c3af72089fb/mc/position/campus) | 否 | 高 |
| 51 | 中国铝业集团有限公司 | 第三方招聘平台 | 否 | 国聘 | [入口](https://chinalco.iguopin.com/job-campus) | 否 | 高 |
| 52 | 广达电脑股份有限公司 | 自研 | 是 | 广达/达丰招聘 | [入口](https://m.quantawork.com/index.jsp) | 否 | 中 |
| 53 | 中国保利集团有限公司 | 第三方ATS | 否 | 北森 | [入口](https://polycareer.zhiye.com/campus) | 否 | 高 |
| 54 | 金川集团股份有限公司 | 未确认 | 待确认 | 待核实 | [入口](https://www.jnmc.com/) | 否 | 低 |
| 55 | 招商银行股份有限公司 | 自研 | 是 | 招商银行招聘 | [入口](https://career.cmbchina.com/) | 否 | 高 |
| 56 | 厦门象屿集团有限公司 | 第三方ATS | 否 | 北森 | [入口](https://xiangyu.zhiye.com/campus/jobs) | 否 | 高 |
| 57 | 美的集团股份有限公司 | 自研 | 是 | 美的集团校园招聘 | [入口](https://careers.midea.com/) | 否 | 高 |
| 58 | 小米集团 | 第三方ATS | 否 | 飞书招聘 | [入口](https://xiaomi.jobs.f.mioffice.cn/) | 否 | 高 |
| 59 | 中国能源建设集团有限公司 | 第三方招聘平台 | 否 | 国聘 | [入口](https://ceec.iguopin.com/) | 否 | 高 |
| 60 | 中国远洋海运集团有限公司 | 第三方招聘平台 | 否 | 国聘 | [入口](https://coscoshipping.iguopin.com/) | 否 | 高 |
| 61 | 中国太平洋保险（集团）股份有限公司 | 第三方ATS | 否 | 大易 Hotjob | [入口](https://wecruit.hotjob.cn/SU66542f2e1eb8051cd20d9673/mc/detail) | 否 | 高 |
| 62 | 陕西煤业化工集团有限责任公司 | 自研 | 是 | 官网招聘公告/招聘入口 | [入口](https://www.shccig.com/) | 否 | 中 |
| 63 | 厦门国贸控股集团有限公司 | 第三方ATS | 否 | 北森 | [入口](https://itgholding.zhiye.com/homenew) | 否 | 高 |
| 64 | 青山控股集团有限公司 | 混合 | 部分 | 大易 Hotjob（青山实业/永青集团）；智联招聘（辅助） | [入口](https://wecruit.hotjob.cn/SU648a7b08bef57c16d35880e6/mc/position/campus) | 否 | 中 |
| 65 | 拼多多控股公司 | 自研 | 是 | 拼多多校园招聘 | [入口](https://careers.pddglobalhr.com/) | 否 | 高 |
| 66 | 宁德时代新能源科技股份有限公司 | 第三方ATS | 否 | Moka | [入口](https://app.mokahr.com/campus-recruitment/catlhr/142992#/jobs) | 否 | 高 |
| 67 | 河钢集团有限公司 | 自研 | 是 | 河钢招聘系统 | [入口](https://biz.hbisco.com/gf/hrpc/recruit/campus) | 否 | 中 |
| 68 | 国家电力投资集团有限公司 | 第三方招聘平台 | 否 | 国聘 | [入口](https://spic2027.iguopin.com/) | 否 | 高 |
| 69 | 中国联合网络通信股份有限公司 | 第三方招聘平台 | 否 | 国聘；智联招聘 | [入口](https://zglt.iguopin.com/job) | 否 | 中 |
| 70 | 中国华能集团有限公司 | 自研 | 是 | 中国华能招聘官网 | [入口](https://zhaopin.chng.com.cn/home) | 否 | 高 |
| 71 | 兴业银行股份有限公司 | 自研 | 是 | 兴业银行微招聘 | [入口](https://job.cib.com.cn/) | 否 | 高 |
| 72 | 泰康保险集团股份有限公司 | 第三方ATS | 否 | 北森 | [入口](https://jobtaikang.zhiye.com/custom/campuslist) | 否 | 高 |
| 73 | 广州汽车工业集团有限公司 | 混合 | 部分 | 北森；猎聘；自建官网（子公司分散） | [入口](https://www.gacgroup.com/cn/talent) | 否 | 中 |
| 74 | 敬业集团有限公司 | 自研 | 是 | 敬业集团招聘 | [入口](https://www.hbjyjt.com/postings.html) | 否 | 中 |
| 75 | 浙江省交通投资集团有限公司 | 未确认 | 待确认 | 待核实 | — | 否 | 低 |
| 76 | 美团公司 | 自研 | 是 | 美团招聘 | [入口](https://zhaopin.meituan.com/) | 否 | 高 |
| 77 | 东风汽车集团有限公司 | 第三方ATS | 否 | Moka；大易 Hotjob | [入口](https://app.mokahr.com/campus-recruitment/dfmc/164438#/jobs) | 否 | 高 |
| 78 | 紫金矿业集团股份有限公司 | 第三方ATS | 否 | Moka | [入口](https://app.mokahr.com/social-recruitment/zijinmining/72010#/jobs) | 否 | 高 |
| 79 | 立讯精密工业股份有限公司 | 第三方ATS | 否 | 大易 Hotjob | [入口](https://wecruit.hotjob.cn/SU601778b25d83dc072073230a/pb/school.html) | 否 | 高 |
| 80 | 苏商建设集团有限公司 | 未确认 | 待确认 | 待核实 | [入口](http://www.ss-ceo.com/) | 否 | 低 |
| 81 | 上海浦东发展银行股份有限公司 | 自研 | 是 | 浦发招聘 | [入口](https://job.spdb.com.cn/) | 否 | 中 |
| 82 | 中国通用技术（集团）控股有限责任公司 | 第三方ATS | 否 | 北森 | [入口](https://genertec.zhiye.com/custom/7a34f1fa-99fc-d287-e761-c9dc230e5baa) | 否 | 高 |
| 83 | 中国华电集团有限公司 | 自研 | 是 | 中国华电招聘 | [入口](https://rencaishichang.chd.com.cn/) | 否 | 中 |
| 84 | 顺丰控股股份有限公司 | 自研 | 是 | 顺丰校园招聘 | [入口](https://campus.sf-express.com/) | 否 | 高 |
| 85 | 中国机械工业集团有限公司 | 第三方ATS | 否 | 大易 Hotjob | [入口](https://zhaopin.sinomach.com.cn/SU64b4cfe82f9d24760ae8b80c/pb/school.html) | 否 | 高 |
| 86 | 海尔智家股份有限公司 | 自研 | 是 | 海尔校园招聘 | [入口](https://maker.haier.net/) | 否 | 中 |
| 87 | 奇瑞汽车股份有限公司 | 第三方ATS | 否 | 北森 | [入口](https://cheryholding.zhiye.com/campus/jobs) | 否 | 高 |
| 88 | 广州工业投资控股集团有限公司 | 混合 | 部分 | 官网招聘页；国聘 | [入口](https://www.giihg.com/rczp) | 否 | 中 |
| 89 | 晋能控股集团有限公司 | 未确认 | 待确认 | 待核实 | [入口](http://www.jinnenggroup.cn/) | 否 | 低 |
| 90 | 山东高速集团有限公司 | 自研 | 是 | 山东高速招聘平台 | [入口](https://zhaopin.sdhsg.com/) | 否 | 中 |
| 91 | 中国建材集团有限公司 | 第三方招聘平台 | 否 | 国聘 | [入口](https://cnbmjob.iguopin.com/job-campus) | 否 | 中 |
| 92 | 陕西延长石油（集团）有限责任公司 | 自研 | 是 | 陕西延长石油招聘 | [入口](https://talent-xaa.ycpc.com:8088/) | 否 | 中 |
| 93 | 广东省广新控股集团有限公司 | 未确认 | 待确认 | 待核实 | [入口](https://www.gdghg.com/) | 否 | 低 |
| 94 | 友邦保险控股有限公司 | 第三方ATS | 否 | Workday | [入口](https://aia.wd3.myworkdayjobs.com/External) | 否 | 高 |
| 95 | 中国中车集团有限公司 | 第三方ATS | 否 | 大易 Hotjob | [入口](https://crrc.hotjob.cn/) | 否 | 高 |
| 96 | 上海医药集团股份有限公司 | 第三方ATS | 否 | 北森；Moka | [入口](https://sph.zhiye.com/campus/jobs) | 否 | 高 |
| 97 | 北京汽车集团有限公司 | 第三方ATS | 否 | 北森 | [入口](https://baicgroup.zhiye.com/campus/jobs) | 否 | 高 |
| 98 | 新华人寿保险股份有限公司 | 第三方ATS | 否 | 北森 | [入口](http://nci.zhiye.com/) | 否 | 高 |
| 99 | 杭州钢铁集团有限公司 | 自研 | 是 | 杭州钢铁招贤纳士 | [入口](https://www.hzsteel.com/zxnsy/index.htm) | 否 | 中 |
| 100 | 杭州市实业投资集团有限公司 | 自研 | 是 | 杭实集团招聘 | [入口](https://zhzp.hziam.com/) | 否 | 中 |
| 101 | 深圳市投资控股有限公司 | 未确认 | 待确认 | 待核实 | [入口](http://www.sihc.com.cn/) | 否 | 低 |
| 102 | 山东黄金集团有限公司 | 第三方招聘平台 | 否 | 智联招聘 | [入口](https://sdhjjt.zhaopin.com/) | 否 | 中 |
| 103 | 广州市建筑集团有限公司 | 未确认 | 待确认 | 待核实 | [入口](https://www.gzjj.com.cn/) | 否 | 低 |
| 104 | 文晔科技股份有限公司 | 第三方招聘平台 | 否 | 前程无忧 | [入口](http://campus.51job.com/wtmec) | 否 | 中 |
| 105 | 海亮集团有限公司 | 第三方ATS | 否 | 飞书招聘 | [入口](https://hailiang.jobs.feishu.cn/420069/position/list) | 否 | 高 |
| 106 | 铜陵有色金属集团控股有限公司 | 第三方招聘平台 | 否 | 智联招聘 | [入口](https://tlysjt.zhaopin.com/) | 否 | 中 |
| 107 | 蜀道投资集团有限责任公司 | 自研 | 是 | 蜀道集团招聘 | [入口](https://hr.shudaojt.com/) | 否 | 中 |
| 108 | 中国民生银行股份有限公司 | 自研 | 是 | 中国民生银行招聘 | [入口](https://career.cmbc.com.cn/) | 否 | 高 |
| 109 | 江苏沙钢集团有限公司 | 未确认 | 待确认 | 待核实 | [入口](https://www.shaganggf.com) | 否 | 低 |
| 110 | 中国电子信息产业集团有限公司 | 自研 | 是 | 官网招聘系统 | [入口](https://campus.cec.com.cn/position?positionType=0) | 否 | 中 |
| 111 | 中国大唐集团有限公司 | 自研 | 是 | 中国大唐招聘 | [入口](https://zhaopin.china-cdt.com/) | 否 | 高 |
| 112 | 长江和记实业有限公司 | 自研 | 是 | 长江和记招聘 | [入口](https://www.ckh.com.hk/en/about/career.php) | 否 | 中 |
| 113 | 和硕联合科技股份有限公司 | 自研 | 是 | 和硕人才招募 | [入口](https://cht.pegatroncorp.com/) | 否 | 中 |
| 114 | 湖南钢铁集团有限公司 | 自研 | 是 | 湖南钢铁招聘 | [入口](https://xyzp.hnxg.com.cn/) | 否 | 中 |
| 115 | 通威集团有限公司 | 自研 | 是 | 通威招聘系统 | [入口](https://rctapp.tongwei.com:8553/) | 否 | 中 |
| 116 | 广州医药集团有限公司 | 第三方ATS | 否 | 大易 Hotjob | [入口](https://sc.hotjob.cn/wt/GZMPC/mobweb/v8/position/list) | 否 | 高 |
| 117 | 德龙钢铁产业集团有限公司 | 自研 | 是 | 德龙钢铁诚聘英才 | [入口](https://www.delongsteel.com/dlsteel/webpage/hiring.html) | 否 | 中 |
| 118 | 新希望控股集团有限公司 | 第三方ATS | 否 | 北森 | [入口](https://newhope.m.zhiye.com/#/jobs?jc=2) | 否 | 高 |
| 119 | 怡和集团 | 自研 | 是 | Jardine Careers | [入口](https://www.jardines.com/en/careers.html) | 否 | 中 |
| 120 | 北京建龙重工集团有限公司 | 未确认 | 待确认 | 待核实 | [入口](https://www.ejianlong.com/) | 否 | 低 |
| 121 | 鞍钢集团有限公司 | 第三方招聘平台 | 否 | 前程无忧 | [入口](https://campus.51job.com/ansteel2026/job.html) | 否 | 中 |
| 122 | 广西投资集团有限公司 | 第三方招聘平台 | 否 | 前程无忧 | [入口](http://campus.51job.com/guangtouzhaopin/xz3.html) | 否 | 中 |
| 123 | 台湾中油股份有限公司 | 自研 | 是 | 台湾中油招募 | [入口](https://www.cpc.com.tw/) | 否 | 中 |
| 124 | 国泰金融控股股份有限公司 | 自研 | 是 | 官网招聘系统/页面 | [入口](https://www.cathayholdings.com/holdings/career) | 否 | 中 |
| 125 | 万科企业股份有限公司 | 第三方ATS | 否 | Moka | [入口](https://rc.vanke.com/campus-recruitment/vanke/37550/) | 否 | 高 |
| 126 | 潍柴动力股份有限公司 | 第三方ATS | 否 | 北森 | [入口](https://weichai.zhiye.com/custom/xiaoyuan?hideMenu=1) | 否 | 高 |
| 127 | 大联大投资控股股份有限公司 | 未确认 | 待确认 | 待核实 | [入口](https://www.wpgholdings.com/) | 否 | 低 |
| 128 | 中国航空油料集团有限公司 | 第三方ATS | 否 | 北森 | [入口](https://cnaf.zhiye.com/campus/jobs) | 否 | 高 |
| 129 | 富邦金融控股股份有限公司 | 自研 | 是 | 官网招聘系统/页面 | [入口](https://careers.fubon.com/home) | 否 | 中 |
| 130 | 长城汽车股份有限公司 | 第三方ATS | 否 | 大易 Hotjob | [入口](https://zhaopin.gwm.cn/SU64eeb4ff1eb80519a80a074c/pb/school.html) | 否 | 高 |
| 131 | 亨通集团有限公司 | 第三方招聘平台 | 否 | 智联招聘 | [入口](https://m.zhaopin.com/xiaoyuan/company/detail?redirect=mxiaoyuan&comid=KA0120135350P90000003000&productId=-1&channelId=-1) | 否 | 中 |
| 132 | 纬颖科技服务股份有限公司 | 自研 | 是 | 官网招聘系统/页面 | [入口](https://www.wiwynn.com/careers) | 否 | 中 |
| 133 | 万向集团公司 | 第三方招聘平台 | 否 | 前程无忧 | [入口](https://campus.51job.com/wx2026/about1.html) | 否 | 中 |
| 134 | 首钢集团有限公司 | 自研 | 是 | 首钢招聘 | [入口](https://zp.shougang.com.cn/) | 否 | 中 |
| 135 | 洛阳栾川钼业集团股份有限公司 | 第三方ATS | 否 | 大易 Hotjob | [入口](https://wecruit.hotjob.cn/SU67e513c01c240e188726a2e9/pb/index.html) | 否 | 高 |
| 136 | 上海建工集团股份有限公司 | 第三方招聘平台 | 否 | 前程无忧 | [入口](http://ideal.51job.com/scg/index4.html?slideTo=4) | 否 | 中 |
| 137 | 京东方科技集团股份有限公司 | 第三方ATS | 否 | 北森 | [入口](https://boe.m.zhiye.com/2022/campus2022.html) | 否 | 高 |
| 138 | 云南省投资控股集团有限公司 | 未确认 | 待确认 | 待核实 | [入口](https://www.ynicg.com/) | 否 | 低 |
| 139 | 万华化学集团股份有限公司 | 第三方ATS | 否 | 大易 Hotjob | [入口](https://whchem.hotjob.cn/) | 否 | 高 |
| 140 | 万洲国际有限公司 | 自研 | 是 | 万洲国际 Careers | [入口](https://www.wh-group.com/en/careers) | 否 | 中 |
| 141 | 中国长安汽车集团有限公司 | 第三方ATS | 否 | 北森 | [入口](https://changanqiche.zhiye.com/jobs?queryId=056576fa-bad3-46f2-a076-8adf7e6dd0a9) | 否 | 高 |
| 142 | 山东省港口集团有限公司 | 第三方招聘平台 | 否 | 前程无忧 | [入口](https://campus.51job.com/spgcampus2027) | 否 | 中 |
| 143 | 中国化学工程股份有限公司 | 第三方ATS | 否 | 大易 Hotjob | [入口](https://wecruit.hotjob.cn/SU69294dabe3842960d1a72594/pb/school.html) | 否 | 高 |
| 144 | TCL科技集团股份有限公司 | 第三方ATS | 否 | 大易 Hotjob | [入口](https://zhaopin.tcl.com/campus) | 否 | 高 |
| 145 | 中国南方航空股份有限公司 | 自研 | 是 | 中国南方航空招聘 | [入口](https://job.csair.cn/) | 否 | 高 |
| 146 | 绿地控股集团股份有限公司 | 第三方招聘平台 | 否 | 猎聘 | [入口](https://www.liepin.com/company/4811624) | 否 | 中 |
| 147 | 仁宝电脑工业股份有限公司 | 自研 | 是 | 仁宝人才招募 | [入口](https://www.compal.com/zh-hans/join-us/) | 否 | 中 |
| 148 | 复星国际有限公司 | 第三方招聘平台 | 否 | 智联招聘 | [入口](https://fosun.zhaopin.com/) | 否 | 中 |
| 149 | 贵州茅台酒股份有限公司 | 自研 | 是 | 贵州茅台人力资源招聘系统 | [入口](https://zp.moutai.com.cn/) | 否 | 高 |
| 150 | 中国国际航空股份有限公司 | 自研 | 是 | 中国航空集团招聘 | [入口](https://zhaopin.airchina.com.cn/) | 否 | 中 |
| 151 | 华勤技术股份有限公司 | 第三方ATS | 否 | Moka | [入口](https://app.mokahr.com/campus-recruitment/hq/44757#/jobs) | 否 | 高 |
| 152 | 珠海格力电器股份有限公司 | 自研 | 是 | 格力电器招聘 | [入口](https://zhaopin.greeyun.com/) | 否 | 中 |
| 153 | TCL实业控股股份有限公司 | 第三方ATS | 否 | 大易 Hotjob | [入口](https://wecruit.hotjob.cn/SU6491506a2f9d24316e91b81b/mc/position/campus) | 否 | 高 |
| 154 | 华硕电脑股份有限公司 | 第三方ATS | 否 | 北森 | [入口](https://asus.m.zhiye.com/#/jobs?jc=2) | 否 | 高 |
| 155 | 华夏银行股份有限公司 | 第三方ATS | 否 | 大易 Hotjob | [入口](https://wecruit.hotjob.cn/SU645b1c2ebef57c0907ea0622/mc/position/campus) | 否 | 高 |
| 156 | 赛力斯集团股份有限公司 | 第三方ATS | 否 | 北森 | [入口](https://sokon.zhiye.com/campus/jobs) | 否 | 高 |
| 157 | 浪潮电子信息产业股份有限公司 | 自研 | 是 | 浪潮信息招聘 | [入口](https://career.inspur.com/) | 否 | 中 |
| 158 | 中升集团控股有限公司 | 自研 | 是 | 中升集团职位列表 | [入口](https://www.zs-group.com.cn/jobs) | 否 | 中 |
| 159 | 江苏银行股份有限公司 | 自研 | 是 | 江苏银行招聘 | [入口](https://hr.jsbchina.cn/) | 否 | 中 |
| 160 | 中国宏桥集团有限公司 | 自研 | 是 | 中国宏桥人力资源 | [入口](http://www.hongqiaochina.com/careers.html) | 否 | 中 |
| 161 | 九州通医药集团股份有限公司 | 第三方ATS | 否 | Moka；大易 Hotjob | [入口](https://app.mokahr.com/campus-recruitment/jointown/141506#/jobs) | 否 | 高 |
| 162 | 英业达股份有限公司 | 自研 | 是 | 英业达人才招募 | [入口](https://career.inventec.com/tw) | 否 | 中 |
| 163 | 中国国际海运集装箱（集团）股份有限公司 | 第三方ATS | 否 | 大易 Hotjob | [入口](https://cimc.hotjob.cn/) | 否 | 高 |
| 164 | 统一企业股份有限公司 | 未确认 | 待确认 | 待核实 | [入口](https://www.uni-president.com.cn/) | 否 | 低 |
| 165 | 卓尔智联集团有限公司 | 第三方ATS | 否 | Moka | [入口](https://app.mokahr.com/campus-recruitment/kfconcept/144795#/) | 否 | 高 |
| 166 | 绿城中国控股有限公司 | 第三方ATS | 否 | 北森 | [入口](https://gtgroup.m.zhiye.com/#/jobs?jc=3) | 否 | 高 |
| 167 | 碧桂园控股有限公司 | 第三方ATS | 否 | 大易 Hotjob | [入口](https://wecruit.hotjob.cn/SU5fe5a6489b0d78e6f422f425/mc/position/campus) | 否 | 高 |
| 168 | 宁波金田投资控股有限公司 | 第三方ATS | 否 | 大易 Hotjob | [入口](https://wecruit.hotjob.cn/SU663c2abe1eb8053acd9c0e34/mc/position/campus) | 否 | 高 |
| 169 | 日月光投资控股股份有限公司 | 未确认 | 待确认 | 待核实 | [入口](https://www.aseglobal.com/) | 否 | 低 |
| 170 | 中国东方航空股份有限公司 | 自研 | 是 | 官网招聘系统 | [入口](https://job.ceair.com/) | 否 | 中 |
| 171 | 台塑石化股份有限公司 | 自研 | 是 | 台塑石化招募 | [入口](http://www.fpcc.com.tw/tw/about/careers) | 否 | 中 |
| 172 | 牧原食品股份有限公司 | 第三方ATS | 否 | Moka | [入口](https://app.mokahr.com/campus-recruitment/muyuan/74358#/jobs) | 否 | 高 |
| 173 | 神州数码集团股份有限公司 | 第三方ATS | 否 | 北森 | [入口](https://digitalchina.zhiye.com/campus/jobs) | 否 | 高 |
| 174 | 快手科技 | 自研 | 是 | 快手校招 | [入口](https://campus.kuaishou.cn/) | 否 | 高 |
| 175 | 其亚集团有限公司 | 未确认 | 待确认 | 待核实 | — | 否 | 低 |
| 176 | 联发科技股份有限公司 | 第三方ATS | 否 | 北森 | [入口](https://mediatek.zhiye.com/campus/jobs) | 否 | 高 |
| 177 | 江苏省苏豪控股集团有限公司 | 第三方招聘平台 | 否 | 智联招聘 | [入口](https://meetsoho.zhaopin.com/) | 否 | 中 |
| 178 | 北京银行股份有限公司 | 第三方ATS | 否 | 北森 | [入口](https://bankofbeijing.zhiye.com/custom/campus?hideMenu=1) | 否 | 高 |
| 179 | 中兴通讯股份有限公司 | 第三方ATS | 否 | Moka | [入口](https://app.mokahr.com/campus-recruitment/zte/46903#/jobs) | 否 | 高 |
| 180 | 新奥天然气股份有限公司 | 第三方ATS | 否 | 北森 | [入口](https://enn.zhiye.com/campus/jobs) | 否 | 高 |
| 181 | 安徽海螺集团有限责任公司 | 自研 | 是 | 海螺水泥人才招聘 | [入口](https://www.conch.cn/rctd/zpxx/) | 否 | 中 |
| 182 | 百度集团股份有限公司 | 自研 | 是 | 百度招聘 | [入口](https://talent.baidu.com/) | 否 | 高 |
| 183 | 广东海大集团股份有限公司 | 第三方ATS | 否 | 北森；Moka | [入口](https://haid1.zhiye.com/campus/jobs) | 否 | 高 |
| 184 | 台达电子工业股份有限公司 | 自研 | 是 | 台达人才招募 | [入口](https://www.delta-china.com.cn/zh-CN/career/campus-recruitment) | 否 | 中 |
| 185 | 宁波银行股份有限公司 | 自研 | 是 | 宁波银行招聘 | [入口](https://zhaopin.nbcb.com.cn/) | 否 | 中 |
| 186 | 中国再保险（集团）股份有限公司 | 第三方ATS | 否 | 北森 | [入口](https://chinare.zhiye.com/campus/jobs) | 否 | 高 |
| 187 | 浙商银行股份有限公司 | 自研 | 是 | 浙商银行招聘 | [入口](https://zp.czbank.com.cn/) | 否 | 中 |
| 188 | 浙江卫星控股股份有限公司 | 第三方ATS | 否 | 北森 | [入口](https://satlpec.zhiye.com/campus/jobs) | 否 | 高 |
| 189 | 内蒙古伊利实业集团股份有限公司 | 第三方ATS | 否 | 大易 Hotjob | [入口](https://www.hotjob.cn/wt/yili/mobweb/recruit/positionList) | 否 | 高 |
| 190 | 网易公司 | 自研 | 是 | 网易招聘 | [入口](https://campus.game.163.com/) | 否 | 高 |
| 191 | 理想汽车 | 自研 | 是 | 理想汽车校园招聘 | [入口](https://www.lixiang.com/employ/campus.html) | 否 | 中 |
| 192 | 中天科技集团有限公司 | 第三方招聘平台 | 否 | 前程无忧；问卷星/金数据等表单 | [入口](http://campus.51job.com/ztt/p3.html) | 否 | 中 |
| 193 | 中国重汽（香港）有限公司 | 自研 | 是 | 中国重汽招聘平台 | [入口](https://zhaopin.sinotruk.com:8009/) | 否 | 中 |
| 194 | 四川长虹电器股份有限公司 | 第三方ATS | 否 | 大易 Hotjob | [入口](https://zhaopin.changhong.com/SU6886eae30287e94ac767de53/pb/school.html) | 否 | 高 |
| 195 | 南京银行股份有限公司 | 自研 | 是 | 南京银行招聘 | [入口](https://job.njcb.com.cn/) | 否 | 中 |
| 196 | 唯品会控股有限公司 | 第三方ATS | 否 | Moka | [入口](https://app-tc.mokahr.com/campus-recruitment/vipshophr/10039#/jobs) | 否 | 高 |
| 197 | 福建广源再生资源回收有限公司 | 未确认 | 待确认 | 待核实 | — | 否 | 低 |
| 198 | 温氏食品集团股份有限公司 | 第三方ATS | 否 | Moka | [入口](https://app.mokahr.com/campus-recruitment/wens/92366#/jobs) | 否 | 高 |
| 199 | 国泰海通证券股份有限公司 | 自研 | 是 | 国泰海通招聘 | [入口](https://hr.gtht.com/) | 否 | 中 |
| 200 | 上海银行股份有限公司 | 第三方ATS | 否 | 北森 | [入口](https://bosc.zhiye.com/campus/jobs) | 否 | 高 |
| 201 | 山东融汇物产集团有限公司 | 第三方招聘平台 | 否 | 前程无忧 | [入口](https://young.yingjiesheng.com/xyzlogin) | 否 | 中 |
| 202 | 徐工集团工程机械股份有限公司 | 第三方ATS | 否 | Moka | [入口](https://app.mokahr.com/campus-recruitment/xcmg/148091?locale=zh-CN#/jobs) | 否 | 高 |
| 203 | 中国铁塔股份有限公司 | 自研 | 是 | 中国铁塔网申系统 | [入口](https://zhaopin.chinatowercom.cn/) | 否 | 中 |
| 204 | 深圳市立业集团有限公司 | 未确认 | 待确认 | 待核实 | [入口](http://www.liyegroup.com/) | 否 | 低 |
| 205 | 特变电工股份有限公司 | 第三方ATS | 否 | 大易 Hotjob | [入口](https://wecruit.hotjob.cn/SU612f5c9a0dcad44b8580e479/mc/position/campus) | 否 | 高 |
| 206 | 龙湖集团控股有限公司 | 第三方招聘平台 | 否 | 智联招聘 | [入口](http://longfor.zhaopin.com/) | 否 | 中 |
| 207 | 中国外运股份有限公司 | 第三方ATS | 否 | 北森 | [入口](https://sinotrans.zhiye.com/) | 否 | 高 |
| 208 | 歌尔股份有限公司 | 第三方ATS | 否 | 大易 Hotjob | [入口](https://wecruit.hotjob.cn/SU63c50f8b0dcad47488052192/mc/position/campus) | 否 | 高 |
| 209 | 阳光保险集团股份有限公司 | 第三方ATS | 否 | 北森 | [入口](https://sunzhaopin.sinosig.com/custom/intern?hideMenu=1) | 否 | 高 |
| 210 | 贝壳控股有限公司 | 第三方ATS | 否 | 北森 | [入口](https://join.ke.com/) | 否 | 高 |
| 211 | 桐昆集团股份有限公司 | 自研 | 是 | 官网招聘系统/页面 | [入口](https://www.zjtkgf.com/recruit) | 否 | 中 |
| 212 | 北京金隅集团股份有限公司 | 第三方ATS | 否 | 大易 Hotjob | [入口](https://wecruit.hotjob.cn/SU62d139692f9d2470a6e6e052/pb/school.html) | 否 | 高 |
| 213 | 伟仕佳杰控股有限公司 | 未确认 | 待确认 | 待核实 | [入口](https://www.vstecs.com/) | 否 | 低 |
| 214 | 三一重工股份有限公司 | 第三方ATS | 否 | 北森 | [入口](https://sany.zhiye.com/home) | 否 | 高 |
| 215 | 阳光电源股份有限公司 | 第三方ATS | 否 | Moka | [入口](https://app.mokahr.com/campus-recruitment/sungrow/94416?locale=zh-CN#/jobs) | 否 | 高 |
| 216 | 蔚来集团 | 第三方ATS | 否 | 飞书招聘 | [入口](https://nio.jobs.feishu.cn/campus) | 否 | 高 |
| 217 | 极兔速递环球有限公司 | 第三方ATS | 否 | 飞书招聘 | [入口](https://jtexpress.jobs.feishu.cn/478610/position/list) | 否 | 高 |
| 218 | 北京控股有限公司 | 未确认 | 待确认 | 待核实 | [入口](https://www.behl.com.hk/) | 否 | 低 |
| 219 | 周大福珠宝集团有限公司 | 第三方ATS | 否 | 北森 | [入口](https://hr.ctf.com.cn/campus/detail?jobAdId=41de7c6f-d2fb-48b3-884d-f2dadd812087) | 否 | 高 |
| 220 | 越秀地产股份有限公司 | 第三方ATS | 否 | 大易 Hotjob | [入口](https://wecruit.hotjob.cn/SU5f2a75379b0d7882cc5135c2/pb/index.html) | 否 | 高 |
| 221 | 中国长江电力股份有限公司 | 自研 | 是 | 长江电力企业招聘 | [入口](https://www.cypc.com.cn/cypc/qyzp/index.html) | 否 | 中 |
| 222 | 白银有色集团股份有限公司 | 需登录确认 | 待确认 | 钉钉专属网关招聘系统 | [入口](https://192-168-100-1868888-9h69v2mehclc10d.ztna-dingtalk.com/zp.html#/channel/01) | 是 | 高 |
| 223 | 珠海华发实业股份有限公司 | 第三方招聘平台 | 否 | 前程无忧 | [入口](http://campus.51job.com/huafa2024/about.html) | 否 | 中 |
| 224 | 安徽建工集团股份有限公司 | 第三方招聘平台 | 否 | 前程无忧 | [入口](https://campus.51job.com/szcg/job.html) | 否 | 中 |
| 225 | 杭州滨江房产集团股份有限公司 | 未确认 | 待确认 | 待核实 | [入口](https://www.binjiang.com.cn/) | 否 | 低 |
| 226 | 中国蒙牛乳业有限公司 | 第三方ATS | 否 | 北森 | [入口](https://mengniu.zhiye.com/custom/xiaoyuan) | 否 | 高 |
| 227 | 心里程控股集团有限公司 | 自研 | 是 | 官网招聘系统/页面 | [入口](https://nwygroup.com/join) | 否 | 中 |
| 228 | 中电控股有限公司 | 需登录确认 | 待确认 | 中电控股招聘 | [入口](https://www.clpgroup.com/) | 是 | 低 |
| 229 | 浙江省建设投资集团股份有限公司 | 自研 | 是 | 浙江建投招聘系统 | [入口](https://hr.cnzgc.com/) | 否 | 中 |
| 230 | 浙江华友钴业股份有限公司 | 第三方ATS | 否 | 大易 Hotjob | [入口](https://wecruit.hotjob.cn/SU6465f3d9bef57c0907f3bb58/pb/school.html) | 否 | 高 |
| 231 | 安踏体育用品集团有限公司 | 第三方ATS | 否 | Moka | [入口](https://app.mokahr.com/campus-recruitment/antahr/142914#/jobs) | 否 | 高 |
| 232 | 浙江浙能电力股份有限公司 | 第三方招聘平台 | 否 | 智联招聘 | [入口](https://zndl2026.zhaopin.com/) | 否 | 中 |
| 233 | 中金黄金股份有限公司 | 自研 | 是 | 中金黄金人才招聘 | [入口](https://zjgold.chinagoldgroup.com/zjgold/rlzy/rczp/A059008001Gone1.html) | 否 | 中 |
| 234 | 康师傅控股有限公司 | 第三方招聘平台 | 否 | 刺猬实习/实习僧；前程无忧 | [入口](https://act.ciweilive.com/ksf/) | 否 | 中 |
| 235 | 东方电气股份有限公司 | 第三方招聘平台 | 否 | 国聘 | [入口](https://dec2026.iguopin.com/) | 否 | 高 |
| 236 | 大秦铁路股份有限公司 | 未确认 | 待确认 | 待核实 | [入口](https://www.daqintielu.com/) | 否 | 低 |
| 237 | 创新新材料科技股份有限公司 | 未确认 | 待确认 | 待核实 | [入口](https://www.innovationmetal.com/) | 否 | 低 |
| 238 | 小鹏集团 | 第三方ATS | 否 | 飞书招聘 | [入口](https://xiaopeng.jobs.feishu.cn/campus) | 否 | 高 |
| 239 | 中国广核电力股份有限公司 | 第三方ATS | 否 | 大易 Hotjob | [入口](https://cgn.hotjob.cn/) | 否 | 高 |
| 240 | 圆通速递股份有限公司 | 未确认 | 待确认 | 待核实 | [入口](https://www.yto.net.cn/) | 否 | 低 |
| 241 | 杭州银行股份有限公司 | 自研 | 是 | 杭州银行招聘 | [入口](https://myjob.hzbank.com.cn/) | 否 | 中 |
| 242 | 远大产业控股股份有限公司 | 未确认 | 待确认 | 待核实 | [入口](https://www.grand-holding.cn/) | 否 | 低 |
| 243 | 广东省广物控股集团有限公司 | 自研 | 是 | 官网招聘系统/页面 | [入口](https://www.gdwz.com/html/jiaruguangwu/rencailinian/index.html) | 否 | 中 |
| 244 | 徽商银行股份有限公司 | 自研 | 是 | 徽商银行招聘系统 | [入口](https://rczp.hsbank.com.cn/) | 否 | 中 |
| 245 | 蓝思科技股份有限公司 | 第三方ATS | 否 | 北森 | [入口](https://hnlens.zhiye.com/campus/jobs) | 否 | 高 |
| 246 | 新鸿基地产发展有限公司 | 第三方招聘平台 | 否 | 前程无忧 | [入口](https://xym.51job.com/wechat/vuectmjobs/#/index?id=7DD4EE44-A97F-4225-8AE4-6198E0063381&color=31BE88&prd=yddzy) | 否 | 中 |
| 247 | 金风科技股份有限公司 | 第三方ATS | 否 | 北森 | [入口](https://goldwind.zhiye.com/campus/jobs) | 否 | 高 |
| 248 | 中国信达资产管理股份有限公司 | 第三方ATS | 否 | 北森 | [入口](https://cinda.zhiye.com/campus/jobs) | 否 | 高 |
| 249 | 新凤鸣集团股份有限公司 | 自研 | 是 | 新凤鸣招聘 | [入口](https://www.xinfengming.com/cn/recruit) | 否 | 中 |
| 250 | 上海钢联电子商务股份有限公司 | 自研 | 是 | 上海钢联招贤纳士 | [入口](https://about.mysteel.com/career.html) | 否 | 中 |
| 251 | 隆基绿能科技股份有限公司 | 第三方ATS | 否 | 大易 Hotjob | [入口](https://wecruit.hotjob.cn/SU649d30920dcad4644b43e39b/mc/position/campus) | 否 | 高 |
| 252 | 创维集团有限公司 | 第三方ATS | 否 | 大易 Hotjob | [入口](https://skyworth.hotjob.cn/wt/Skyworth/web/index/campus) | 否 | 高 |
| 253 | 中国黄金集团黄金珠宝股份有限公司 | 自研 | 是 | 中国黄金人才引进 | [入口](https://www.chnau99999.com/page/tiIndex) | 否 | 中 |
| 254 | 广州产业投资控股集团有限公司 | 未确认 | 待确认 | 待核实 | — | 否 | 低 |
| 255 | 广东省建筑工程集团股份有限公司 | 自研 | 是 | 广东建工招聘系统 | [入口](https://hr.gdceg.com:8087/rmweb/) | 否 | 中 |
| 256 | 柳州钢铁股份有限公司 | 未确认 | 待确认 | 待核实 | [入口](https://www.liusteel.com/) | 否 | 低 |
| 257 | 永道控股集团股份有限公司 | 未确认 | 待确认 | 待核实 | — | 否 | 低 |
| 258 | 北京蓝色光标数据科技集团股份有限公司 | 第三方ATS | 否 | 飞书招聘 | [入口](https://bluefocus.jobs.feishu.cn/066083) | 否 | 高 |
| 259 | 中国燃气控股有限公司 | 第三方招聘平台 | 否 | 智联招聘 | [入口](https://zr.zhaopin.com/job/index.html) | 否 | 中 |
| 260 | 中储发展股份有限公司 | 自研 | 是 | 中储发展人才招聘 | [入口](http://www.cmstd.com.cn/rlzy/rcln/index.shtml) | 否 | 中 |
| 261 | 中芯国际集成电路制造有限公司 | 第三方ATS | 否 | 北森 | [入口](https://smics.zhiye.com/) | 否 | 高 |
| 262 | 天合光能股份有限公司 | 第三方ATS | 否 | Moka | [入口](https://app.mokahr.com/campus-recruitment/trinasolar/126157#/jobs) | 否 | 高 |
| 263 | 振石控股集团有限公司 | 第三方ATS | 否 | 北森 | [入口](https://zhenshigroup.zhiye.com/campus/jobs) | 否 | 高 |
| 264 | 内蒙古包钢钢联股份有限公司 | 未确认 | 待确认 | 待核实 | [入口](http://www.baoganggf.com/) | 否 | 低 |
| 265 | 湖南鸣鸣很忙商业连锁股份有限公司 | 第三方ATS | 否 | 北森 | [入口](https://hnlshm3.zhiye.com/campus/jobs) | 否 | 高 |
| 266 | 中国大冶有色金属矿业有限公司 | 第三方招聘平台 | 否 | 国聘 | [入口](https://hrcnmc.iguopin.com/jobcampus) | 否 | 高 |
| 267 | 深圳传音控股股份有限公司 | 第三方ATS | 否 | 北森 | [入口](https://transsion.zhiye.com/5/jobs) | 否 | 高 |
| 268 | 晶科能源股份有限公司 | 第三方ATS | 否 | Moka | [入口](https://app.mokahr.com/campus-recruitment/jinkosolar/41896#/) | 否 | 高 |
| 269 | 金发科技股份有限公司 | 第三方ATS | 否 | 北森 | [入口](https://kingfa.zhiye.com/campus/jobs) | 否 | 高 |
| 270 | 北京金融街资本运营集团有限公司 | 第三方招聘平台 | 否 | 前程无忧 | [入口](https://xym.51job.com/wechat/vuectmjobs/) | 否 | 中 |
| 271 | 宏旺控股集团有限公司 | 未确认 | 待确认 | 待核实 | [入口](https://www.cnhwjt.com/) | 否 | 低 |
| 272 | 浙江零跑科技股份有限公司 | 自研 | 是 | 零跑汽车工作机会 | [入口](https://www.leapmotor.com/join/societyRecruitment.html) | 否 | 中 |
| 273 | 高鑫零售有限公司 | 未确认 | 待确认 | 待核实 | [入口](https://www.sunartretail.com/) | 否 | 低 |
| 274 | 欣旺达电子股份有限公司 | 第三方ATS | 否 | 北森 | [入口](https://liwinon.zhiye.com/campus/jobs) | 否 | 高 |
| 275 | 玖龙纸业（控股）有限公司 | 第三方ATS | 否 | 飞书招聘 | [入口](https://ninedragonspaper.jobs.feishu.cn/502309/position) | 否 | 高 |
| 276 | 携程集团有限公司 | 混合 | 部分 | 自研（校招/简历）；Moka（校招入口） | [入口](https://job.ctrip.com/) | 否 | 高 |
| 277 | 西部矿业股份有限公司 | 第三方ATS | 否 | 北森 | [入口](https://westmining.zhiye.com/campus/jobs) | 否 | 高 |
| 278 | 惠州亿纬锂能股份有限公司 | 第三方ATS | 否 | 大易 Hotjob | [入口](https://wecruit.hotjob.cn/SU630487ca0dcad45aa7768a79/pb/social.html) | 否 | 高 |
| 279 | 宁波均胜电子股份有限公司 | 第三方ATS | 否 | Moka | [入口](https://app.mokahr.com/campus-recruitment/joyson/94311#/jobs) | 否 | 高 |
| 280 | 渤海银行股份有限公司 | 第三方招聘平台 | 否 | 前程无忧 | [入口](https://young.yingjiesheng.com/xyzlogin) | 否 | 中 |
| 281 | 安徽楚江科技新材料股份有限公司 | 自研 | 是 | 楚江新材人才发展 | [入口](http://www.ahcjxc.com/job/ren-cai-fa-zhan.htm) | 否 | 中 |
| 282 | 深圳市中金岭南有色金属股份有限公司 | 第三方ATS | 否 | 北森 | [入口](https://nonfemet.zhiye.com/) | 否 | 高 |
| 283 | 华峰集团有限公司 | 第三方ATS | 否 | 北森 | [入口](https://huafeng.zhiye.com/campus/jobs) | 否 | 高 |
| 284 | 浙江正泰电器股份有限公司 | 第三方ATS | 否 | Moka | [入口](https://app.mokahr.com/campus-recruitment/chint/40745#/jobs) | 否 | 高 |
| 285 | 超聚变数字技术股份有限公司 | 自研 | 是 | 超聚变招聘官网 | [入口](https://career.xfusion.com/) | 否 | 高 |
| 286 | 漳州市九龙江集团有限公司 | 未确认 | 待确认 | 待核实 | [入口](https://www.zzjljjt.com/) | 否 | 低 |
| 287 | 上海隧道工程股份有限公司 | 第三方ATS | 否 | 北森 | [入口](https://zhaopin.stec.net/) | 否 | 高 |
| 288 | 物美科技集团有限公司 | 未确认 | 待确认 | 待核实 | [入口](https://www.wumart.com/) | 否 | 低 |
| 289 | 申通快递股份有限公司 | 第三方ATS | 否 | Moka | [入口](https://app.mokahr.com/campus-recruitment/sto/126265#/jobs) | 否 | 高 |
| 290 | 深圳市爱施德股份有限公司 | 第三方招聘平台 | 否 | 前程无忧 | [入口](http://campus.51job.com/aisidi/job.htm) | 否 | 中 |
| 291 | 南京医药集团股份有限公司 | 自研 | 是 | 南京医药招聘系统 | [入口](https://hr.njyy.com:8898/zp.html#/) | 否 | 中 |
| 292 | 中国永达汽车服务控股有限公司 | 第三方ATS | 否 | 北森 | [入口](https://yonda1.zhiye.com/campus/jobs) | 否 | 高 |
| 293 | 超威动力控股有限公司 | 未确认 | 待确认 | 待核实 | [入口](https://www.chilwee.com/) | 否 | 低 |
| 294 | 天能动力国际有限公司 | 自研 | 是 | 天能人才发展 | [入口](https://www.tianneng.com/career/development) | 否 | 中 |
| 295 | 中国旅游集团中免股份有限公司 | 自研 | 是 | 中免官网人才战略 | [入口](https://www.ctgdutyfree.com.cn/p/rencaizhanlue.html) | 否 | 中 |
| 296 | 永辉超市股份有限公司 | 第三方ATS | 否 | 北森；飞书招聘 | [入口](https://yhchaoshi.zhiye.com/campus/jobs) | 否 | 高 |
| 297 | 长江实业集团有限公司 | 自研 | 是 | 长江实业 Careers | [入口](https://www.ckah.com/careers) | 否 | 中 |
| 298 | 新城发展控股有限公司 | 第三方ATS | 否 | Moka；大易 Hotjob | [入口](https://app.mokahr.com/campus-recruitment/seazen/168436?locale=zh-CN#/jobs) | 否 | 高 |
| 299 | 国投电力控股股份有限公司 | 第三方招聘平台 | 否 | 国聘 | [入口](https://sdicpower.iguopin.com/) | 否 | 中 |
| 300 | 渤海租赁股份有限公司 | 自研 | 是 | 渤海租赁招贤纳士 | [入口](https://www.bohaileasing.com/Careers/careers.html) | 否 | 中 |
| 301 | 老凤祥股份有限公司 | 未确认 | 待确认 | 待核实 | [入口](https://www.lfxgf.com/) | 否 | 低 |
| 302 | 农夫山泉股份有限公司 | 第三方ATS | 否 | Moka | [入口](https://app.mokahr.com/campus_apply/yst/68367#/jobs) | 否 | 高 |
| 303 | 汇通达网络股份有限公司 | 第三方ATS | 否 | Moka | [入口](https://app.mokahr.com/apply/huitongda/3951#/) | 否 | 高 |
| 304 | 中联重科股份有限公司 | 第三方ATS | 否 | 大易 Hotjob | [入口](https://wecruit.hotjob.cn/SU60a63b952f9d2430fdc11855/mc/position/campus) | 否 | 高 |
| 305 | 广东电力发展股份有限公司 | 未确认 | 待确认 | 待核实 | [入口](https://www.ged.com.cn/) | 否 | 低 |
| 306 | 韵达控股集团股份有限公司 | 自研 | 是 | 韵达招聘 | [入口](https://ydzph5.yundasys.com:30625/zph5/campusSchool) | 否 | 中 |
| 307 | 福建万辰食品集团股份有限公司 | 第三方ATS | 否 | 北森 | [入口](https://vanchen1.zhiye.com/campus/jobs) | 否 | 高 |
| 308 | 广东领益智造股份有限公司 | 第三方ATS | 否 | Moka；大易 Hotjob | [入口](https://app.mokahr.com/campus-recruitment/lingyiitech/182049?locale=zh-CN#/jobs) | 否 | 高 |
| 309 | 重庆农村商业银行股份有限公司 | 第三方招聘平台 | 否 | 前程无忧；智联招聘 | [入口](https://campus.51job.com/CQRCB2027/job.html) | 否 | 中 |
| 310 | 香港铁路有限公司 | 需登录确认 | 待确认 | 港铁 SmartOrg 招聘系统 | [入口](https://careers.mtr.com.hk/) | 是 | 高 |
| 311 | 北京国联视讯信息技术股份有限公司 | 未确认 | 待确认 | 待核实 | [入口](https://www.ueiibi.com/) | 否 | 低 |
| 312 | 天津友发钢管集团股份有限公司 | 未确认 | 待确认 | 待核实 | [入口](https://www.yfgg.com/) | 否 | 低 |
| 313 | 中原银行股份有限公司 | 第三方ATS | 否 | 北森 | [入口](https://zybank.zhiye.com/jobs) | 否 | 高 |
| 314 | 湖南黄金股份有限公司 | 自研 | 是 | 湖南黄金人才招聘 | [入口](https://www.hngoldcorp.com/job/list-400.html) | 否 | 中 |
| 315 | 香港中华煤气有限公司 | 自研 | 是 | 香港中华煤气 Careers | [入口](https://www.towngas.com/en/Careers) | 否 | 中 |
| 316 | 河南豫光金铅股份有限公司 | 自研 | 是 | 豫光金铅招聘 | [入口](https://www.yggf.com.cn/cn/JobList.aspx?TypeId=10751) | 否 | 中 |
| 317 | 晶澳太阳能科技股份有限公司 | 未确认 | 待确认 | 待核实 | [入口](https://www.jasolar.com/) | 否 | 低 |
| 318 | 中通快递（开曼）有限公司 | 自研 | 是 | 中通快递招聘 | [入口](https://hr.zto.com/) | 否 | 中 |
| 319 | 苏宁易购集团股份有限公司 | 自研 | 是 | 苏宁易购校园招聘 | [入口](https://campus.suning.cn/) | 否 | 中 |
| 320 | 云南云天化股份有限公司 | 第三方ATS | 否 | 北森 | [入口](https://yythzb3.zhiye.com/custom/campus) | 否 | 高 |
| 321 | 碧桂园服务控股有限公司 | 第三方ATS | 否 | Moka | [入口](https://app.mokahr.com/campus-recruitment/bgyfw/47073#/jobs) | 否 | 高 |
| 322 | 中伟新材料股份有限公司 | 第三方ATS | 否 | 大易 Hotjob | [入口](https://wecruit.hotjob.cn/SU61ebbdfdbef57c632beecbc5/pb/index.html#/) | 否 | 高 |
| 323 | 宁夏宝丰能源集团股份有限公司 | 自研 | 是 | 宝丰能源人事招聘 | [入口](https://www.baofengenergy.com/lxpro.asp?classid=362) | 否 | 中 |
| 324 | 广东粤海控股集团有限公司 | 第三方ATS | 否 | 北森 | [入口](https://gdh.zhiye.com/) | 否 | 高 |
| 325 | 上海农村商业银行股份有限公司 | 第三方ATS | 否 | 大易 Hotjob | [入口](https://heros.shrcb.com/recruit/talent/official.html#/shrcb) | 否 | 中 |
| 326 | 先导科技集团有限公司 | 第三方ATS | 否 | 北森 | [入口](https://vital.zhiye.com/campus/jobs) | 否 | 高 |
| 327 | 华泰证券股份有限公司 | 第三方ATS | 否 | 大易 Hotjob | [入口](https://wecruit.hotjob.cn/SU5d4bd89a9b0d7889b8422dbe/mc/position/campus) | 否 | 高 |
| 328 | 成都银行股份有限公司 | 第三方ATS | 否 | 北森 | [入口](https://bocd.zhiye.com/jobs) | 否 | 高 |
| 329 | 浙农集团股份有限公司 | 第三方招聘平台 | 否 | 前程无忧 | [入口](https://jobs.51job.com/all/coB2dQMVEyATwHagBrUjA.html) | 否 | 中 |
| 330 | 洛阳工业控股集团有限公司 | 未确认 | 待确认 | 待核实 | — | 否 | 低 |
| 331 | 安徽江淮汽车集团股份有限公司 | 第三方ATS | 否 | 北森 | [入口](https://jac.zhiye.com/campus/jobs) | 否 | 高 |
| 332 | 上海华谊集团股份有限公司 | 第三方招聘平台 | 否 | 智联招聘 | [入口](https://xiaoyuan.zhaopin.com/company/XY000676916) | 否 | 中 |
| 333 | 中国航发动力股份有限公司 | 第三方招聘平台 | 否 | 国聘 | [入口](https://aecc.iguopin.com/job) | 否 | 中 |
| 334 | 厦门钨业股份有限公司 | 第三方ATS | 否 | 北森 | [入口](https://gesac.zhiye.com/jobs) | 否 | 中 |
| 335 | 福耀玻璃工业集团股份有限公司 | 第三方ATS | 否 | Tupu360 | [入口](https://job.fuyaogroup.com/fuyao/position/index?recruitmentType=CAMPUSRECRUITMENT) | 否 | 高 |
| 336 | 哈尔滨电气股份有限公司 | 自研 | 是 | 官网招聘页；智联招聘（辅助） | [入口](https://www.harbin-electric.com/zxns.htm) | 否 | 中 |
| 337 | 无锡药明康德新药开发股份有限公司 | 第三方ATS | 否 | 北森 | [入口](https://wuxiapptec.zhiye.com/) | 否 | 高 |
| 338 | 银河娱乐集团有限公司 | 自研 | 是 | 官网招聘系统/页面 | [入口](https://www.mygalaxycareer.com/?locale=en_US) | 否 | 中 |
| 339 | 北京国际人力资本集团股份有限公司 | 自研 | 是 | FESCO 招聘公告 | [入口](https://www.fescogroup.com/notice.html?id=105813) | 否 | 中 |
| 340 | 融创中国控股有限公司 | 未确认 | 待确认 | 待核实 | [入口](https://www.sunac.com.cn/) | 否 | 低 |
| 341 | 深圳市汇川技术股份有限公司 | 第三方ATS | 否 | 北森 | [入口](https://inovance.zhiye.com/campus/jobs) | 否 | 高 |
| 342 | 国轩高科股份有限公司 | 第三方ATS | 否 | 北森 | [入口](https://gotion.zhiye.com/intern/jobs) | 否 | 高 |
| 343 | 中策橡胶集团股份有限公司 | 自研 | 是 | 中策橡胶招贤纳士 | [入口](https://www.zcrubber.com/index.php/contact.html?mt=3) | 否 | 中 |
| 344 | 长沙银行股份有限公司 | 第三方ATS | 否 | 北森；大易 Hotjob | [入口](https://cscb.zhiye.com/campus/jobs) | 否 | 高 |
| 345 | 广发证券股份有限公司 | 第三方ATS | 否 | 大易 Hotjob | [入口](https://gf.hotjob.cn/) | 否 | 高 |
| 346 | 中创新航科技集团股份有限公司 | 第三方ATS | 否 | 北森 | [入口](https://calbjs.zhiye.com/campus/jobs) | 否 | 高 |
| 347 | 大明国际控股有限公司 | 自研 | 是 | 大明国际诚聘英才 | [入口](http://www.dmssc.net/) | 否 | 中 |
| 348 | 海底捞国际控股有限公司 | 第三方ATS | 否 | 飞书招聘；大易 Hotjob | [入口](https://haidilao.jobs.feishu.cn/412456) | 否 | 高 |
| 349 | 华东医药股份有限公司 | 第三方ATS | 否 | Moka | [入口](https://app.mokahr.com/campus-recruitment/eastchinapharm/67935?locale=zh-CN#/jobs) | 否 | 高 |
| 350 | 云南锡业股份有限公司 | 自研 | 是 | 云南锡业人才招聘 | [入口](http://www.ytl.com.cn/gywm/rczp.htm) | 否 | 中 |
| 351 | 浙江正凯集团有限公司 | 自研 | 是 | 浙江正凯人力资源 | [入口](https://www.zhink.cc/index/human_resources/other_recruitment.html) | 否 | 中 |
| 352 | 深圳能源集团股份有限公司 | 第三方招聘平台 | 否 | 前程无忧；智联招聘 | [入口](https://campus.51job.com/szny2026/) | 否 | 中 |
| 353 | 舜宇光学科技（集团）有限公司 | 第三方ATS | 否 | Moka | [入口](https://app.mokahr.com/campus-recruitment/sunnyoptical/98169?sourceToken=5191f4676f372a7043aedd98f53e2578) | 否 | 高 |
| 354 | 京沪高速铁路股份有限公司 | 未确认 | 待确认 | 待核实 | [入口](https://www.cr-jh.cn/) | 否 | 低 |
| 355 | 福建三钢闽光股份有限公司 | 未确认 | 待确认 | 待核实 | [入口](https://www.sgmg.com.cn) | 否 | 低 |
| 356 | CWT International Limited | 未确认 | 待确认 | 待核实 | [入口](https://www.cwtinternational.com/) | 否 | 低 |
| 357 | 甬金科技集团股份有限公司 | 自研 | 是 | 甬金科技加入我们 | [入口](https://www.yjgf.com/join-us/) | 否 | 中 |
| 358 | 中国北方稀土(集团)高科技股份有限公司 | 自研 | 是 | 北方稀土人才招聘 | [入口](https://www.cre.net/) | 否 | 中 |
| 359 | 海南天然橡胶产业集团股份有限公司 | 自研 | 是 | 海南橡胶招聘 | [入口](https://www.hirub.cn/jobBoard.html) | 否 | 中 |
| 360 | 上海龙旗科技股份有限公司 | 第三方ATS | 否 | 北森；Moka | [入口](https://longcheerzp1.zhiye.com/campus/jobs) | 否 | 高 |
| 361 | 建滔集团有限公司 | 自研 | 是 | 建滔集团招聘信息 | [入口](https://www.kingboard.com/portal/list/index/id/80.html) | 否 | 中 |
| 362 | 宇通客车股份有限公司 | 第三方ATS | 否 | Moka；大易 Hotjob | [入口](https://app.mokahr.com/campus-recruitment/yutong/172567#/jobs) | 否 | 高 |
| 363 | 中创智领(郑州)工业技术集团股份有限公司 | 第三方ATS | 否 | Moka | [入口](https://app.mokahr.com/campus-recruitment/zczl/172433) | 否 | 高 |
| 364 | 河南神火煤电股份有限公司 | 自研 | 是 | 神火股份人才招聘 | [入口](http://www.shenhuo.com/home/list/list?categoryId=17) | 否 | 中 |
| 365 | 淮北矿业控股股份有限公司 | 自研 | 是 | 淮北矿业招聘信息 | [入口](http://www.hbcoal.com/jrwm/zpxx.htm) | 否 | 中 |
| 366 | 云南白药集团股份有限公司 | 第三方ATS | 否 | 大易 Hotjob | [入口](https://wecruit.hotjob.cn/SU6136b970bef57c3b638162c4/pb/school.html) | 否 | 高 |
| 367 | 中国国际金融股份有限公司 | 第三方ATS | 否 | 北森 | [入口](https://cicc.zhiye.com/custom/index) | 否 | 高 |
| 368 | 中国东方集团控股有限公司 | 自研 | 是 | 官网招聘页 | [入口](http://www.china-orientgroup.com/join/social.html) | 否 | 中 |
| 369 | 宁波力勤资源科技股份有限公司 | 第三方ATS | 否 | Moka | [入口](https://app.mokahr.com/campus-recruitment/lygend/72100#/) | 否 | 高 |
| 370 | 湖南博深实业集团有限公司 | 自研 | 是 | 湖南博深招贤纳士 | [入口](https://www.hn-bosen.com/tc/talent) | 否 | 中 |
| 371 | 苏州东山精密制造股份有限公司 | 自研 | 是 | 东山精密 Join Us | [入口](https://www.dsbj.com/en/index/pageview/catid/49.html) | 否 | 中 |
| 372 | 福建省电子信息（集团）有限责任公司 | 第三方招聘平台 | 否 | 智联招聘 | [入口](https://company.zhaopin.com/CZ000378880.htm) | 否 | 中 |
| 373 | 上海国际港务（集团）股份有限公司 | 第三方招聘平台 | 否 | 前程无忧 | [入口](https://shgzwzp.51job.com/campus-recruitment.html) | 否 | 中 |
| 374 | 江苏国泰国际集团股份有限公司 | 自研 | 是 | 江苏国泰人才发展 | [入口](http://www.gtig.com/?list_15/) | 否 | 中 |
| 375 | 北方华创科技集团股份有限公司 | 第三方ATS | 否 | 北森 | [入口](https://career.naura.com/campus) | 否 | 高 |
| 376 | 中国旭阳集团有限公司 | 第三方ATS | 否 | 北森 | [入口](https://risun.zhiye.com/campus/jobs) | 否 | 高 |
| 377 | 山东太阳纸业股份有限公司 | 自研 | 是 | 太阳纸业招聘表单 | [入口](https://wj.sunpaper.cn/) | 否 | 中 |
| 378 | 江铃汽车股份有限公司 | 第三方ATS | 否 | 北森 | [入口](https://jmc.zhiye.com/campus/jobs) | 否 | 高 |
| 379 | 鹏鼎控股(深圳)股份有限公司 | 第三方ATS | 否 | 北森 | [入口](http://avaryholding.zhiye.com/) | 否 | 高 |
| 380 | 深圳市天行云供应链有限公司 | 第三方ATS | 否 | 飞书招聘 | [入口](https://xingyun.jobs.feishu.cn/index) | 否 | 高 |
| 381 | 江苏长电科技股份有限公司 | 自研 | 是 | 长电科技招聘 | [入口](https://www.jcetglobal.com/site/careers) | 否 | 中 |
| 382 | 淮河能源(集团)股份有限公司 | 自研 | 是 | 官网招聘系统/页面 | [入口](http://218.22.167.228:48080/rczpapp/#/pages/personInfoFillin/scan-home/scan-home) | 否 | 中 |
| 383 | 山西杏花村汾酒厂股份有限公司 | 未确认 | 待确认 | 待核实 | [入口](https://www.fenjiu.com.cn/) | 否 | 低 |
| 384 | 百济神州有限公司 | 第三方ATS | 否 | Moka | [入口](https://app.mokahr.com/campus-recruitment/beigene/98935#/jobs) | 否 | 高 |
| 385 | 中国银河证券股份有限公司 | 第三方ATS | 否 | 北森 | [入口](https://chinastock.zhiye.com/custom/campus) | 否 | 高 |
| 386 | 中际旭创股份有限公司 | 第三方ATS | 否 | 飞书招聘 | [入口](https://zj-innolight.jobs.feishu.cn/300308) | 否 | 高 |
| 387 | 邯郸正大制管集团股份有限公司 | 未确认 | 待确认 | 待核实 | — | 否 | 低 |
| 388 | 明阳智慧能源集团股份公司 | 第三方ATS | 否 | 北森 | [入口](https://mywind.zhiye.com/campus/jobs) | 否 | 高 |
| 389 | 浙江世纪华通集团股份有限公司 | 第三方ATS | 否 | Moka | [入口](https://app.mokahr.com/su/17LgmD) | 否 | 高 |
| 390 | 广州农村商业银行股份有限公司 | 未确认 | 待确认 | 待核实 | [入口](https://www.grcbank.com/) | 否 | 低 |
| 391 | 深圳控股有限公司 | 未确认 | 待确认 | 待核实 | [入口](https://www.shenzheninvestment.com/) | 否 | 低 |
| 392 | 格林美股份有限公司 | 未确认 | 待确认 | 待核实 | [入口](https://www.gem.com.cn/) | 否 | 低 |
| 393 | 泡泡玛特国际集团有限公司 | 第三方ATS | 否 | 北森 | [入口](https://popmart.zhiye.com/campus/jobs) | 否 | 高 |
| 394 | 中骏集团控股有限公司 | 第三方招聘平台 | 否 | 前程无忧 | [入口](https://xyz.51job.com/External/Apply.aspx) | 否 | 中 |
| 395 | 电讯盈科有限公司 | 第三方ATS | 否 | SAP SuccessFactors | [入口](https://job.pccw.com/pccw) | 否 | 高 |
| 396 | 新濠国际发展有限公司 | 自研 | 是 | 新濠国际人才页 | [入口](https://www.melco-group.com/en/GrowingTalent.html) | 否 | 中 |
| 397 | 新兴铸管股份有限公司 | 自研 | 是 | 新兴铸管人才战略 | [入口](https://www.xinxing-pipes.com/xxpipes/rlzy/rczl/A133007001Gone1.html) | 否 | 中 |
| 398 | 雅迪集团控股有限公司 | 第三方ATS | 否 | Moka | [入口](https://app.mokahr.com/social-recruitment/yadea/144891?locale=zh-CN#/jobs) | 否 | 高 |
| 399 | 赛轮集团股份有限公司 | 第三方ATS | 否 | 北森 | [入口](https://sailuntire.zhiye.com/campus/jobs) | 否 | 高 |
| 400 | 众安在线财产保险股份有限公司 | 第三方ATS | 否 | Moka | [入口](https://app.mokahr.com/social-recruitment/zhongan/102015#/) | 否 | 高 |
| 401 | 金地（集团）股份有限公司 | 自研 | 是 | 金地集团加入我们 | [入口](https://www.gemdale.com/join.html) | 否 | 中 |
| 402 | 成都农村商业银行股份有限公司 | 第三方招聘平台 | 否 | 智联招聘 | [入口](https://cdrcb2027.zhaopin.com/jobs/index.html) | 否 | 高 |
| 403 | 远东宏信有限公司 | 第三方ATS | 否 | Moka | [入口](https://app.mokahr.com/social-recruitment/fehorizon01/99011) | 否 | 高 |
| 404 | 禾丰食品股份有限公司 | 第三方ATS | 否 | Moka | [入口](https://app.mokahr.com/campus-recruitment/hfsp/37149?locale=zh-CN#/jobs) | 否 | 高 |
| 405 | 福建晟育投资发展集团有限公司 | 未确认 | 待确认 | 待核实 | [入口](https://www.shengyu-group.com/) | 否 | 低 |
| 406 | 天津银行股份有限公司 | 第三方招聘平台 | 否 | 智联招聘；前程无忧 | [入口](https://bankoftianjin.zhaopin.com/) | 否 | 中 |
| 407 | 江苏国信股份有限公司 | 自研 | 是 | 江苏国信人才建设 | [入口](http://www.jsgxgf.com/channels/10.html) | 否 | 中 |
| 408 | 北京京能电力股份有限公司 | 需登录确认 | 待确认 | SAP 云平台招聘应用 | [入口](https://smirs-prod.smirs.cn40.apps.platform.sapcloud.cn/wechat/newui/jingnengprod?_s=5) | 是 | 中 |
| 409 | 盈峰集团有限公司 | 第三方ATS | 否 | Moka | [入口](https://app.mokahr.com/social-recruitment/inforeenviro/182014?locale=zh-CN#/) | 否 | 高 |
| 410 | 香农芯创科技股份有限公司 | 未确认 | 待确认 | 待核实 | [入口](https://www.shannonxsemi.com/) | 否 | 低 |
| 411 | 河南明泰铝业股份有限公司 | 自研 | 是 | 明泰铝业人才理念 | [入口](http://www.hngymt.com/contact/talent/) | 否 | 中 |
| 412 | 软通动力信息技术（集团）股份有限公司 | 自研 | 是 | 软通动力人才招聘 | [入口](https://career.isoftstone.com/) | 否 | 中 |
| 413 | 中信建投证券股份有限公司 | 第三方ATS | 否 | 北森 | [入口](https://csc108.zhiye.com/campus/jobs) | 否 | 高 |
| 414 | 中国铁路通信信号股份有限公司 | 自研 | 是 | 中国通号招聘信息 | [入口](https://www.crsc.cn/crsc/gywm/rlzy/zpxx/A167002008004Gone1.html) | 否 | 中 |
| 415 | 湖南裕能新能源电池材料股份有限公司 | 自研 | 是 | 湖南裕能校招网申 | [入口](https://www.hunanyuneng.com/rlzy/1.html) | 否 | 中 |
| 416 | 山东南山铝业股份有限公司 | 自研 | 是 | 南山集团人才发展 | [入口](https://www.nanshan.com.cn/talent-development-society.html) | 否 | 中 |
| 417 | 富卫集团有限公司 | 第三方ATS | 否 | Workday | [入口](https://fwd.wd3.myworkdayjobs.com/FWDcareersite/) | 否 | 高 |
| 418 | 中国铁路物资股份有限公司 | 自研 | 是 | 中国铁物招聘 | [入口](https://twgf.crmsc.com.cn/rlzy/xyzp/index.shtml) | 否 | 中 |
| 419 | 申万宏源集团股份有限公司 | 第三方ATS | 否 | Moka；大易 Hotjob | [入口](https://app.mokahr.com/campus-recruitment/swhysc-job/140752#/jobs) | 否 | 高 |
| 420 | 重庆银行股份有限公司 | 第三方招聘平台 | 否 | 智联招聘 | [入口](https://cqcbank2027.zhaopin.com/post/index.html) | 否 | 中 |
| 421 | 浙江英特集团股份有限公司 | 自研 | 是 | 浙江英特招聘 | [入口](https://www.intmedic.com/recruit.html) | 否 | 中 |
| 422 | 佛燃能源集团股份有限公司 | 未确认 | 待确认 | 待核实 | [入口](https://www.fsgas.com/) | 否 | 低 |
| 423 | 蜜雪冰城股份有限公司 | 第三方ATS | 否 | 北森 | [入口](https://careers.mxbc.com/campus/jobs) | 否 | 高 |
| 424 | 哈尔滨银行股份有限公司 | 自研 | 是 | 哈尔滨银行招聘 | [入口](https://wisehr.hrbb.com.cn/pages/jobs/index.html) | 否 | 中 |
| 425 | 深圳迈瑞生物医疗电子股份有限公司 | 第三方ATS | 否 | 北森 | [入口](https://mindray.zhiye.com/social/jobs) | 否 | 高 |
| 426 | 广西柳工机械股份有限公司 | 第三方ATS | 否 | 大易 Hotjob | [入口](https://wecruit.hotjob.cn/SU6132f9c3bef57c3b637ddf32/mc/position/campus) | 否 | 高 |
| 427 | 东方国际创业股份有限公司 | 第三方招聘平台 | 否 | 国聘 | [入口](https://www.iguopin.com/company?id=10685332045598287) | 否 | 中 |
| 428 | 浙江大华技术股份有限公司 | 自研 | 是 | 大华招聘 | [入口](https://job.dahuatech.com/) | 否 | 中 |
| 429 | 惠州市德赛西威汽车电子股份有限公司 | 第三方ATS | 否 | 飞书招聘 | [入口](https://yesv-desaysv.jobs.feishu.cn/campus) | 否 | 高 |
| 430 | 青岛啤酒股份有限公司 | 第三方ATS | 否 | 北森 | [入口](https://tsingtao.zhiye.com/campus/jobs) | 否 | 高 |
| 431 | 立中四通轻合金集团股份有限公司 | 自研 | 是 | 立中集团加入我们 | [入口](http://www.lizhonggroup.com/zhaopin/list-387.html) | 否 | 中 |
| 432 | 中国生物制药有限公司 | 第三方ATS | 否 | 北森 | [入口](https://cttq.zhiye.com/) | 否 | 高 |
| 433 | 瑞声科技控股有限公司 | 第三方ATS | 否 | 飞书招聘 | [入口](https://talent.aactechnologies.com/campus) | 否 | 高 |
| 434 | 玉锋实业集团有限公司 | 未确认 | 待确认 | 待核实 | [入口](https://www.yufengholding.cn/) | 否 | 低 |
| 435 | 江苏恒瑞医药股份有限公司 | 第三方ATS | 否 | Moka | [入口](https://app.mokahr.com/campus-recruitment/hengrui/145997?locale=zh-CN#/jobs) | 否 | 高 |
| 436 | 深圳华侨城股份有限公司 | 第三方招聘平台 | 否 | 智联招聘 | [入口](http://oct.zhaopin.com/) | 否 | 中 |
| 437 | 闻泰科技股份有限公司 | 第三方ATS | 否 | 北森 | [入口](http://jobs.wingtech.com/campus) | 否 | 高 |
| 438 | 宁波舟山港股份有限公司 | 未确认 | 待确认 | 待核实 | [入口](https://www.nbport.com.cn/) | 否 | 低 |
| 439 | 浙江三花智能控制股份有限公司 | 第三方ATS | 否 | Moka | [入口](https://app.mokahr.com/campus-recruitment/zjshc/56209#/) | 否 | 高 |
| 440 | 申洲国际集团控股有限公司 | 第三方ATS | 否 | 北森 | [入口](https://career.shenzhouintl.com/campus/detail?jobAdId=fc07d685-8756-4924-86e3-42f866f96522) | 否 | 高 |
| 441 | 山东华鲁恒升化工股份有限公司 | 第三方ATS | 否 | 大易 Hotjob | [入口](https://wecruit.hotjob.cn/SU69b20f3e10919a570b6a96a0/pb/school.html) | 否 | 高 |
| 442 | 安徽灵通集团控股有限公司 | 自研 | 是 | 官网招聘系统/页面 | [入口](http://www.ahltgroup.com/Mobile/Channel/List/21) | 否 | 中 |
| 443 | 无锡市太极实业股份有限公司 | 自研 | 是 | 太极实业人才招聘 | [入口](https://www.wxtj.com/rczp) | 否 | 中 |
| 444 | 甘肃酒钢集团宏兴钢铁股份有限公司 | 第三方招聘平台 | 否 | 国聘 | [入口](https://zhaogong.iguopin.com/) | 否 | 高 |
| 445 | 安克创新科技股份有限公司 | 第三方ATS | 否 | 飞书招聘 | [入口](https://anker-in.jobs.feishu.cn/campushirecn) | 否 | 高 |
| 446 | 哔哩哔哩股份有限公司 | 自研 | 是 | 哔哩哔哩招聘 | [入口](https://jobs.bilibili.com/) | 否 | 中 |
| 447 | 北京城建投资发展股份有限公司 | 第三方招聘平台 | 否 | 前程无忧 | [入口](https://xym.51job.com/wechat/vuectmjobs/) | 否 | 中 |
| 448 | 北京首都开发股份有限公司 | 第三方招聘平台 | 否 | 前程无忧 | [入口](http://campus.51job.com/bcdh2026/) | 否 | 中 |
| 449 | 奥克斯电气有限公司 | 第三方ATS | 否 | 北森 | [入口](https://auxgroup.zhiye.com/campus/jobs) | 否 | 高 |
| 450 | 盛屯矿业集团股份有限公司 | 第三方招聘平台 | 否 | 智联招聘 | [入口](https://shengtun2027.zhaopin.com/) | 否 | 中 |
| 451 | 安阳钢铁股份有限公司 | 未确认 | 待确认 | 待核实 | [入口](http://www.aysteel.com.cn/) | 否 | 低 |
| 452 | 深圳市燃气集团股份有限公司 | 第三方ATS | 否 | 北森 | [入口](https://szgas.zhiye.com/campus) | 否 | 高 |
| 453 | 李宁有限公司 | 第三方ATS | 否 | 大易 Hotjob | [入口](https://lining.hotjob.cn/) | 否 | 高 |
| 454 | 宁波拓普集团股份有限公司 | 第三方招聘平台 | 否 | 智联招聘 | [入口](https://tuopu.zhaopin.com/social/index.html) | 否 | 中 |
| 455 | 天山铝业集团股份有限公司 | 自研 | 是 | 天山铝业人才招聘 | [入口](http://www.tslyjt.com/node/93) | 否 | 中 |
| 456 | 运达能源科技集团股份有限公司 | 第三方招聘平台 | 否 | 前程无忧 | [入口](https://xym.51job.com/wechat/vuectmjobs/#/index?id=A2F2516D-2FCB-4EF5-86A4-10F2A0CD285A&color=31BE88&prd=yddzy) | 否 | 中 |
| 457 | 湖北兴发化工集团股份有限公司 | 第三方招聘平台 | 否 | 前程无忧 | [入口](https://xym.51job.com/wechat/vuectmjobs/#/index?id=C88056D5-49C8-4A31-ACE0-3C793FF7AC31&color=31BE88&prd=yddzy) | 否 | 中 |
| 458 | 天地科技股份有限公司 | 第三方招聘平台 | 否 | 国聘 | [入口](https://cctegjob.iguopin.com/) | 否 | 中 |
| 459 | 北京大北农科技集团股份有限公司 | 未确认 | 待确认 | 待核实 | [入口](https://www.dbn.com.cn/) | 否 | 低 |
| 460 | 佛山市海天调味食品股份有限公司 | 第三方ATS | 否 | 大易 Hotjob | [入口](https://wecruit.hotjob.cn/SU6322dfb70dcad46a862da4c5/pb/social.html) | 否 | 高 |
| 461 | 豪威集成电路(集团)股份有限公司 | 第三方ATS | 否 | 北森 | [入口](https://ovt-omnivision.zhiye.com/campus/jobs) | 否 | 高 |
| 462 | 山鹰国际控股股份公司 | 第三方ATS | 否 | Moka | [入口](https://app.mokahr.com/social-recruitment/shanyingintl/95049) | 否 | 高 |
| 463 | 广深铁路股份有限公司 | 未确认 | 待确认 | 待核实 | [入口](https://www.gsrc.com/) | 否 | 低 |
| 464 | 广东生益科技股份有限公司 | 自研 | 是 | 生益科技人才招聘 | [入口](https://www.syst.com.cn/cn/zwztc/index_77.aspx) | 否 | 中 |
| 465 | 世茂集团控股有限公司 | 第三方ATS | 否 | Moka | [入口](https://app.mokahr.com/campus-recruitment/shimao/41541) | 否 | 高 |
| 466 | 中国三峡新能源(集团)股份有限公司 | 第三方招聘平台 | 否 | BOSS直聘 | [入口](https://www.zhipin.com/dz/sxjt/school) | 否 | 中 |
| 467 | 国银金融租赁股份有限公司 | 自研 | 是 | 国银金租人才招聘 | [入口](https://www.cdb-leasing.com/lxwm/#110) | 否 | 中 |
| 468 | 招商局能源运输股份有限公司 | 自研 | 是 | 招商轮船加入我们 | [入口](https://www.cmenergyshipping.com/page.php?p=hr) | 否 | 中 |
| 469 | 时捷集团有限公司 | 未确认 | 待确认 | 待核实 | [入口](https://www.sasdragon.com.hk/) | 否 | 低 |
| 470 | 远东智慧能源股份有限公司 | 混合 | 部分 | 大易 Hotjob；智联招聘 | [入口](https://wecruit.hotjob.cn/SU63fda86c2f9d240675de36ef/mc/position/campus) | 否 | 中 |
| 471 | 申能股份有限公司 | 第三方ATS | 否 | 北森 | [入口](https://shenergy.zhiye.com/campus/jobs) | 否 | 高 |
| 472 | 通富微电子股份有限公司 | 自研 | 是 | 通富微电招贤纳士 | [入口](https://www.tfme.com/news/4/) | 否 | 中 |
| 473 | 北方铜业股份有限公司 | 第三方招聘平台 | 否 | 国聘 | [入口](https://bfky.iguopin.com/) | 否 | 中 |
| 474 | 阜丰集团有限公司 | 自研 | 是 | 阜丰集团人才理念 | [入口](http://www.fufeng-group.com/list-33-1.html) | 否 | 中 |
| 475 | 雅居乐集团控股有限公司 | 未确认 | 待确认 | 待核实 | [入口](https://www.agile.com.cn/) | 否 | 低 |
| 476 | 北京东方雨虹防水技术股份有限公司 | 第三方ATS | 否 | 北森 | [入口](https://yuhongzp.zhiye.com/) | 否 | 高 |
| 477 | 东华能源股份有限公司 | 第三方招聘平台 | 否 | 智联招聘；前程无忧 | [入口](http://www.chinadhe.com/rlzy/rczp.html) | 否 | 中 |
| 478 | 大参林医药集团股份有限公司 | 第三方ATS | 否 | Moka | [入口](https://app.mokahr.com/campus-recruitment/dslyy/136052#/page/2026) | 否 | 高 |
| 479 | 三一重能股份有限公司 | 第三方ATS | 否 | 北森 | [入口](https://sany.zhiye.com/campus/jobs) | 否 | 高 |
| 480 | 安徽省皖能股份有限公司 | 自研 | 是 | 皖能电力招聘信息 | [入口](http://www.wenergy.cn/xxgk/zpxx.htm) | 否 | 中 |
| 481 | 老铺黄金股份有限公司 | 未确认 | 待确认 | 待核实 | [入口](https://www.lphj.com/) | 否 | 低 |
| 482 | 青岛银行股份有限公司 | 第三方招聘平台 | 否 | 前程无忧；智联招聘 | [入口](https://campus.51job.com/qdccb2027/job.html) | 否 | 中 |
| 483 | 科大讯飞股份有限公司 | 第三方ATS | 否 | 北森 | [入口](https://iflytek.zhiye.com/jobs) | 否 | 高 |
| 484 | 浙江巨化股份有限公司 | 第三方ATS | 否 | 北森 | [入口](https://juhua.zhiye.com/) | 否 | 高 |
| 485 | 贵阳银行股份有限公司 | 第三方招聘平台 | 否 | 前程无忧 | [入口](http://ideal.51job.com/gyyh2026cz) | 否 | 中 |
| 486 | 香港交易及结算所有限公司 | 第三方ATS | 否 | Workday | [入口](https://hkex.wd3.myworkdayjobs.com/HKEXCareerPage) | 否 | 高 |
| 487 | 深圳市海王生物工程股份有限公司 | 未确认 | 待确认 | 待核实 | [入口](https://www.neptunusbio.com/) | 否 | 低 |
| 488 | 江苏鼎胜新能源材料股份有限公司 | 自研 | 是 | 鼎胜新材招贤纳士 | [入口](https://www.dingshengxincai.com/channels/28.html) | 否 | 中 |
| 489 | 宁波华翔电子股份有限公司 | 第三方招聘平台 | 否 | 前程无忧 | [入口](https://campus.51job.com/NBHX/) | 否 | 中 |
| 490 | 石药集团有限公司 | 自研 | 是 | 石药集团人才理念 | [入口](https://www.e-cspc.com/hr/idea_208.html) | 否 | 中 |
| 491 | 龙佰集团股份有限公司 | 第三方招聘平台 | 否 | 智联招聘 | [入口](https://lbjtxyzp.zhaopin.com/) | 否 | 中 |
| 492 | 澳门博彩控股有限公司 | 未确认 | 待确认 | 待核实 | [入口](https://www.sjmholdings.com/zh/) | 否 | 低 |
| 493 | 郑州银行股份有限公司 | 第三方ATS | 否 | 大易 Hotjob | [入口](https://wecruit.hotjob.cn/SU64f952b41eb8051fabaed066/pb/school.html) | 否 | 高 |
| 494 | 内蒙古鄂尔多斯资源股份有限公司 | 第三方招聘平台 | 否 | 前程无忧 | [入口](https://campus.51job.com/erdos/job.html) | 否 | 中 |
| 495 | 滔搏国际控股有限公司 | 自研 | 是 | 滔搏招聘 | [入口](https://www.topsports.com.cn/careers) | 否 | 中 |
| 496 | 敏实集团有限公司 | 第三方ATS | 否 | 大易 Hotjob | [入口](https://wecruit.hotjob.cn/SU623c199bbef57c080bdd8da0/mc/position/campus) | 否 | 高 |
| 497 | 泸州老窖股份有限公司 | 第三方ATS | 否 | 北森 | [入口](https://job.lzlj.com/campus/jobs) | 否 | 高 |
| 498 | 湖北宜化化工股份有限公司 | 未确认 | 待确认 | 待核实 | [入口](https://www.hbyh.cn/) | 否 | 低 |
| 499 | 新世界发展有限公司 | 自研 | 是 | 新世界发展招聘 | [入口](https://www.nwd.com.hk/people/job-opportunities) | 否 | 中 |
| 500 | 东方证券股份有限公司 | 第三方ATS | 否 | Moka | [入口](https://app.mokahr.com/campus_apply/dfzq/4928) | 否 | 高 |

## 待确认清单

| 排名 | 公司 | 当前状态 | 已知入口 | 置信度 | 说明 |
| ---: | --- | --- | --- | --- | --- |
| 54 | 金川集团股份有限公司 | 未确认 | https://www.jnmc.com/ | 低 | 金川集团官网未见明确招聘入口；快照仅见金数据活动表单，不能据此判定全公司主系统 |
| 75 | 浙江省交通投资集团有限公司 | 未确认 | — | 低 | 公开资料不足，未检出明确招聘系统 |
| 80 | 苏商建设集团有限公司 | 未确认 | http://www.ss-ceo.com/ | 低 | 苏商建设官网可访问但未检出招聘系统或 ATS |
| 89 | 晋能控股集团有限公司 | 未确认 | http://www.jinnenggroup.cn/ | 低 | 晋能控股官网未检出明确招聘入口 |
| 93 | 广东省广新控股集团有限公司 | 未确认 | https://www.gdghg.com/ | 低 | 广新控股官网未检出招聘系统或 ATS 入口 |
| 101 | 深圳市投资控股有限公司 | 未确认 | http://www.sihc.com.cn/ | 低 | 深投控官网未检出公开招聘系统入口 |
| 103 | 广州市建筑集团有限公司 | 未确认 | https://www.gzjj.com.cn/ | 低 | 未取得广州市建筑集团稳定公开招聘系统入口 |
| 109 | 江苏沙钢集团有限公司 | 未确认 | https://www.shaganggf.com | 低 | 公开资料不足，未检出明确招聘系统 |
| 120 | 北京建龙重工集团有限公司 | 未确认 | https://www.ejianlong.com/ | 低 | 建龙集团官网可访问但未检出招聘系统或 ATS |
| 127 | 大联大投资控股股份有限公司 | 未确认 | https://www.wpgholdings.com/ | 低 | 大联大官网仅定位到 ESG/人才发展页面，未找到实际招聘系统入口 |
| 138 | 云南省投资控股集团有限公司 | 未确认 | https://www.ynicg.com/ | 低 | 云投集团官网未检出招聘系统或主流 ATS |
| 164 | 统一企业股份有限公司 | 未确认 | https://www.uni-president.com.cn/ | 低 | 统一企业官网未检出主流 ATS 或明确招聘系统 |
| 169 | 日月光投资控股股份有限公司 | 未确认 | https://www.aseglobal.com/ | 低 | 日月光官网未能提取稳定招聘入口 |
| 175 | 其亚集团有限公司 | 未确认 | — | 低 | 其亚集团公开信息不足，未取得官方招聘入口 |
| 197 | 福建广源再生资源回收有限公司 | 未确认 | — | 低 | 福建广源再生资源公开信息不足，未取得官方招聘入口 |
| 204 | 深圳市立业集团有限公司 | 未确认 | http://www.liyegroup.com/ | 低 | 深圳立业集团官网可见但未检出招聘系统或 ATS |
| 213 | 伟仕佳杰控股有限公司 | 未确认 | https://www.vstecs.com/ | 低 | 伟仕佳杰官网未检出招聘系统或主流 ATS |
| 218 | 北京控股有限公司 | 未确认 | https://www.behl.com.hk/ | 低 | 北京控股官网未检出明确公开招聘系统 |
| 222 | 白银有色集团股份有限公司 | 需登录确认 | https://192-168-100-1868888-9h69v2mehclc10d.ztna-dingtalk.com/zp.html#/channel/01 | 高 | 白银有色招聘入口为钉钉专属网关，需授权登录 |
| 225 | 杭州滨江房产集团股份有限公司 | 未确认 | https://www.binjiang.com.cn/ | 低 | 滨江集团官网未检出招聘入口 |
| 228 | 中电控股有限公司 | 需登录确认 | https://www.clpgroup.com/ | 低 | 中电控股官网返回 Access Denied，未能核验招聘系统 |
| 236 | 大秦铁路股份有限公司 | 未确认 | https://www.daqintielu.com/ | 低 | 大秦铁路官网未检出招聘入口 |
| 237 | 创新新材料科技股份有限公司 | 未确认 | https://www.innovationmetal.com/ | 低 | 创新新材官网未检出招聘入口 |
| 240 | 圆通速递股份有限公司 | 未确认 | https://www.yto.net.cn/ | 低 | 圆通速递官网未检出招聘入口 |
| 242 | 远大产业控股股份有限公司 | 未确认 | https://www.grand-holding.cn/ | 低 | 远大产业官网未检出招聘入口 |
| 254 | 广州产业投资控股集团有限公司 | 未确认 | — | 低 | 广州产业投资控股集团未取得可确认的官方招聘入口 |
| 256 | 柳州钢铁股份有限公司 | 未确认 | https://www.liusteel.com/ | 低 | 柳钢股份官网未检出招聘入口 |
| 257 | 永道控股集团股份有限公司 | 未确认 | — | 低 | 永道控股公开信息不足，未取得官方招聘入口 |
| 264 | 内蒙古包钢钢联股份有限公司 | 未确认 | http://www.baoganggf.com/ | 低 | 包钢股份官网证书异常/未能抓取招聘入口 |
| 271 | 宏旺控股集团有限公司 | 未确认 | https://www.cnhwjt.com/ | 低 | 宏旺控股官网未检出招聘入口 |
| 273 | 高鑫零售有限公司 | 未确认 | https://www.sunartretail.com/ | 低 | 高鑫零售官网未检出招聘入口 |
| 286 | 漳州市九龙江集团有限公司 | 未确认 | https://www.zzjljjt.com/ | 低 | 漳州九龙江集团官网未见明确招聘入口 |
| 288 | 物美科技集团有限公司 | 未确认 | https://www.wumart.com/ | 低 | 物美集团官网未检出明确招聘入口 |
| 293 | 超威动力控股有限公司 | 未确认 | https://www.chilwee.com/ | 低 | 超威动力官网未检出招聘入口 |
| 301 | 老凤祥股份有限公司 | 未确认 | https://www.lfxgf.com/ | 低 | 老凤祥股份官网未能提取招聘入口 |
| 305 | 广东电力发展股份有限公司 | 未确认 | https://www.ged.com.cn/ | 低 | 粤电力官网未检出招聘入口 |
| 310 | 香港铁路有限公司 | 需登录确认 | https://careers.mtr.com.hk/ | 高 | 港铁招聘子域跳转 SmartOrg 并走 SAML 登录，无法在未登录状态确认完整表单 |
| 311 | 北京国联视讯信息技术股份有限公司 | 未确认 | https://www.ueiibi.com/ | 低 | 国联股份官网未检出招聘入口 |
| 312 | 天津友发钢管集团股份有限公司 | 未确认 | https://www.yfgg.com/ | 低 | 友发集团官网未检出招聘入口 |
| 317 | 晶澳太阳能科技股份有限公司 | 未确认 | https://www.jasolar.com/ | 低 | 晶澳科技官网未检出招聘入口 |
| 330 | 洛阳工业控股集团有限公司 | 未确认 | — | 低 | 洛阳工业控股未取得公开招聘系统入口；原匹配的洛阳钼业 Hotjob 入口不属于本公司，已剔除 |
| 340 | 融创中国控股有限公司 | 未确认 | https://www.sunac.com.cn/ | 低 | 融创中国官网未检出招聘入口 |
| 354 | 京沪高速铁路股份有限公司 | 未确认 | https://www.cr-jh.cn/ | 低 | 京沪高铁官网未检出招聘入口 |
| 355 | 福建三钢闽光股份有限公司 | 未确认 | https://www.sgmg.com.cn | 低 | 公开资料不足，未检出明确招聘系统 |
| 356 | CWT International Limited | 未确认 | https://www.cwtinternational.com/ | 低 | CWT 官网证书异常，未取得招聘入口 |
| 383 | 山西杏花村汾酒厂股份有限公司 | 未确认 | https://www.fenjiu.com.cn/ | 低 | 汾酒官网未检出招聘入口 |
| 387 | 邯郸正大制管集团股份有限公司 | 未确认 | — | 低 | 公开资料不足，未检出明确招聘系统 |
| 390 | 广州农村商业银行股份有限公司 | 未确认 | https://www.grcbank.com/ | 低 | 广州农商银行官网未取得稳定招聘系统入口，公开检索见第三方招聘信息 |
| 391 | 深圳控股有限公司 | 未确认 | https://www.shenzheninvestment.com/ | 低 | 深圳控股官网未检出招聘入口 |
| 392 | 格林美股份有限公司 | 未确认 | https://www.gem.com.cn/ | 低 | 格林美公开快照只见问卷星表单，不能确认是全公司主招聘系统 |
| 405 | 福建晟育投资发展集团有限公司 | 未确认 | https://www.shengyu-group.com/ | 低 | 福建晟育官网未检出招聘入口 |
| 408 | 北京京能电力股份有限公司 | 需登录确认 | https://smirs-prod.smirs.cn40.apps.platform.sapcloud.cn/wechat/newui/jingnengprod?_s=5 | 中 | 京能集团招聘入口部署在 SAP Cloud Platform 应用，访问需登录 |
| 410 | 香农芯创科技股份有限公司 | 未确认 | https://www.shannonxsemi.com/ | 低 | 香农芯创官网未检出招聘入口 |
| 422 | 佛燃能源集团股份有限公司 | 未确认 | https://www.fsgas.com/ | 低 | 佛燃能源官网未检出招聘入口 |
| 434 | 玉锋实业集团有限公司 | 未确认 | https://www.yufengholding.cn/ | 低 | 玉锋实业官网未检出招聘入口 |
| 438 | 宁波舟山港股份有限公司 | 未确认 | https://www.nbport.com.cn/ | 低 | 宁波舟山港官网未能提取招聘入口 |
| 451 | 安阳钢铁股份有限公司 | 未确认 | http://www.aysteel.com.cn/ | 低 | 安阳钢铁官网未见明确招聘入口 |
| 459 | 北京大北农科技集团股份有限公司 | 未确认 | https://www.dbn.com.cn/ | 低 | 大北农官网未能提取招聘入口 |
| 463 | 广深铁路股份有限公司 | 未确认 | https://www.gsrc.com/ | 低 | 广深铁路官网未能提取招聘入口 |
| 469 | 时捷集团有限公司 | 未确认 | https://www.sasdragon.com.hk/ | 低 | 时捷集团官网未检出招聘入口 |
| 475 | 雅居乐集团控股有限公司 | 未确认 | https://www.agile.com.cn/ | 低 | 检索到旧北森入口 agilezp.zhiye.com，但公开访问已 404，当前入口无法确认 |
| 481 | 老铺黄金股份有限公司 | 未确认 | https://www.lphj.com/ | 低 | 老铺黄金官网未检出招聘入口 |
| 487 | 深圳市海王生物工程股份有限公司 | 未确认 | https://www.neptunusbio.com/ | 低 | 海王生物官网未检出招聘入口 |
| 492 | 澳门博彩控股有限公司 | 未确认 | https://www.sjmholdings.com/zh/ | 低 | 澳博控股官网未检出招聘入口 |
| 498 | 湖北宜化化工股份有限公司 | 未确认 | https://www.hbyh.cn/ | 低 | 湖北宜化官网未检出招聘入口 |
