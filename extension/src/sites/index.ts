/** Registers verified company forms after the standard ATS tier, before generic discovery. */
import { alibabaSiteAdapter } from './alibaba'
import { bytedanceSiteAdapter } from './bytedance'
import { meituanSiteAdapter } from './meituan'
import { pinganSiteAdapter } from './pingan'
import type { SiteAdapter } from './site-adapter'

export type CompanyRouteEntry = { url: string; adapter: SiteAdapter }

// An owned URL with a structure mismatch is not an unknown form.
export const companySiteAdapters: readonly CompanyRouteEntry[] = [
  { url: 'https://campus-talent.alibaba.com/personal/resume', adapter: alibabaSiteAdapter },
  { url: 'https://jobs.bytedance.com/campus/resume/edit', adapter: bytedanceSiteAdapter },
  { url: 'https://talent.pingan.com/recruit/personalcenter.html', adapter: pinganSiteAdapter },
  { url: 'https://zhaopin.meituan.com/web/personal-center/resume-detail', adapter: meituanSiteAdapter },
  { url: 'https://zhaopin.meituan.com/web/delivery-confirm', adapter: meituanSiteAdapter },
]
