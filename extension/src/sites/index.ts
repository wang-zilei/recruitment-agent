/** Registers verified company forms after the standard ATS tier, before generic discovery. */
import { alibabaSiteAdapter } from './alibaba'
import { antgroupSiteAdapter } from './antgroup'
import { baiduSiteAdapter } from './baidu'
import { bytedanceSiteAdapter } from './bytedance'
import { ctripSiteAdapter } from './ctrip'
import { kuaishouSiteAdapter } from './kuaishou'
import { meituanSiteAdapter } from './meituan'
import { neteaseSiteAdapter } from './netease'
import { pddSiteAdapter } from './pdd'
import { pddApplySiteAdapter } from './pdd-apply'
import { pinganSiteAdapter } from './pingan'
import { tencentSiteAdapter } from './tencent'
import { xiaohongshuSiteAdapter } from './xiaohongshu'
import type { SiteAdapter } from './site-adapter'

export type CompanyRouteEntry = { url: string; adapter: SiteAdapter }

// An owned URL with a structure mismatch is not an unknown form.
export const companySiteAdapters: readonly CompanyRouteEntry[] = [
  { url: 'https://campus-talent.alibaba.com/personal/resume', adapter: alibabaSiteAdapter },
  { url: 'https://talent.antgroup.com/campus-apply', adapter: antgroupSiteAdapter },
  { url: 'https://talent.baidu.com/jobs/resume/create', adapter: baiduSiteAdapter },
  { url: 'https://talent.baidu.com/jobs/resume/edit', adapter: baiduSiteAdapter },
  { url: 'https://jobs.bytedance.com/campus/resume/edit', adapter: bytedanceSiteAdapter },
  { url: 'https://talent.pingan.com/recruit/personalcenter.html', adapter: pinganSiteAdapter },
  { url: 'https://join.qq.com/resumeedit.html', adapter: tencentSiteAdapter },
  { url: 'https://zhaopin.meituan.com/web/personal-center/resume-detail', adapter: meituanSiteAdapter },
  { url: 'https://zhaopin.meituan.com/web/delivery-confirm', adapter: meituanSiteAdapter },
  { url: 'https://campus.kuaishou.cn/recruit/campus/e', adapter: kuaishouSiteAdapter },
  { url: 'https://campus.game.163.com/app/sendFlow/1', adapter: neteaseSiteAdapter },
  { url: 'https://job.xiaohongshu.com/campus/position/22065/apply', adapter: xiaohongshuSiteAdapter },
  { url: 'https://careers.pddglobalhr.com/campus/personal-center/resume-detail', adapter: pddSiteAdapter },
  { url: 'https://careers.pddglobalhr.com/campus/resume-apply', adapter: pddApplySiteAdapter },
  { url: 'https://job.ctrip.com/', adapter: ctripSiteAdapter },
]
