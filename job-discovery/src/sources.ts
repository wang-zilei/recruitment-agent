/** Explicitly allowlist pilot sources; historical company classifications are not fresh verification. */
import type { Company } from "./contracts.ts";

export type SourceKey = "bytedance" | "alibaba" | "tencent" | "baidu" | "ant" | "pdd" | "meituan" | "kuaishou" | "jd" | "shopee";
export interface Source {
  key: SourceKey;
  company: Company;
  hosts: string[];
  detail_ids: string[];
}

const rows: [SourceKey, string, string, string, string, string, string[], string[]][] = [
  ["bytedance", "C001", "字节跳动", "民营企业", "互联网/科技", "https://jobs.bytedance.com/campus/position", ["jobs.bytedance.com"], ["7667104717147752709", "7667144909174507829"]],
  ["alibaba", "C002", "阿里巴巴集团", "民营企业", "电商/云计算与AI", "https://campus-talent.alibaba.com/campus/position", ["campus-talent.alibaba.com"], ["199907740040"]],
  ["tencent", "C003", "腾讯", "民营企业", "互联网/科技文化", "https://join.qq.com/post.html", ["join.qq.com"], ["1282707398326592512"]],
  ["baidu", "C004", "百度", "民营企业", "人工智能/搜索与云", "https://talent.baidu.com/jobs/list", ["talent.baidu.com"], ["02f73086-be71-4d09-8d6e-f1c6981b8b48"]],
  ["ant", "C005", "蚂蚁集团", "民营企业", "金融科技/互联网平台", "https://talent.antgroup.com/campus-full-list?type=campus_graduates", ["talent.antgroup.com", "hrcareersweb.antgroup.com"], ["260721010991745"]],
  ["pdd", "C006", "拼多多集团", "民营企业", "电子商务/跨境电商", "https://careers.pddglobalhr.com/campus/grad", ["careers.pddglobalhr.com"], []],
  ["meituan", "C007", "美团", "民营企业", "本地生活/科技零售", "https://zhaopin.meituan.com/web/campus", ["zhaopin.meituan.com"], []],
  ["kuaishou", "C008", "快手", "民营企业", "内容社区/短视频", "https://campus.kuaishou.cn/recruit/campus/e/", ["campus.kuaishou.cn"], []],
  ["jd", "C009", "京东集团", "民营企业", "电子商务/供应链", "https://zhaopin.jd.com/web/job_info_list/3", ["zhaopin.jd.com"], []],
  ["shopee", "C010", "Shopee", "海外企业/待核实用工主体", "电子商务", "https://careers.shopee.sg/jobs", ["ats.workatsea.com", "careers.shopee.sg"], []],
];
const evidenceUrls: Record<SourceKey, string> = {
  bytedance: "https://www.bytedance.com/zh/",
  alibaba: "https://www.alibabagroup.com/zh-HK/about-alibaba",
  tencent: "https://www.tencent.com/zh-cn/who-we-are/our-story/",
  baidu: "https://home.baidu.com/home/index/company",
  ant: "https://www.antgroup.com/",
  pdd: "https://www.pinduoduo.com/home/about/",
  meituan: "https://www.meituan.com/en-US/about-us",
  kuaishou: "https://ir.kuaishou.com/zh-hans",
  jd: "https://ir.jd.com/zh-hans/about-JD",
  shopee: "https://www.sea.com/investor/home",
};

export const sources: Source[] = rows.map(([key, id, name, nature, industry, careers_url, hosts, detail_ids]) => ({
  key, hosts, detail_ids,
  company: { id, name, nature, industry, careers_url, company_evidence_url: evidenceUrls[key], facts_status: "seed_unverified" },
}));
