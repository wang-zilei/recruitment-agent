/** Map only observed public endpoint schemas; never use browser, session or signature fallbacks. */
import { z } from "zod";
import { type Job } from "./contracts.ts";
import { CollectionError, HttpClient } from "./http.ts";
import { normalizeJob, plain, readInitialState, type RawJob } from "./normalize.ts";
import type { Source } from "./sources.ts";

type RecordData = Record<string, unknown>;
const record = z.record(z.string(), z.unknown());
const list = z.array(record);
const text = (value: unknown): string => typeof value === "string" ? value : "";
const identifier = (value: unknown): string => typeof value === "string" || typeof value === "number" && Number.isSafeInteger(value) ? String(value) : "";
const names = (value: unknown): string[] => z.array(z.union([z.string(), z.object({ name: z.string() })])).parse(value ?? []).map(item => typeof item === "string" ? item : item.name);

export interface AdapterOptions { maxJobs: number; maxPages: number; seenAt: string }
export interface AdapterResult { jobs: Job[]; capability: "list_discovery" | "known_details" | "unverified"; issues: string[] }

/** Preserve source category uncertainty rather than treating every official job as campus recruitment. */
export function recruitmentType(value: string): Job["recruiting_type"] {
  if (/实习|intern/i.test(value)) return "internship";
  if (/应届|校招|校园|graduate|campus/i.test(value)) return "campus";
  if (/社招|社会招聘|experienced/i.test(value)) return "social";
  return "unknown";
}

/** Exposed parser functions are independently testable with sanitized endpoint fixtures. */
export function parseTencent(payload: unknown): RawJob {
  const data = z.object({ status: z.literal(0), data: z.object({ postId: z.string(), title: z.string().min(1), desc: z.string().min(1), request: z.string().min(1), workCityList: z.array(z.string()), projectName: z.string().optional(), tidName: z.string().optional() }).passthrough() }).parse(payload).data;
  return { sourceJobId: data.postId, title: data.title, description: data.desc, requirements: data.request, locations: data.workCityList, batch: data.projectName, recruitingType: recruitmentType(data.projectName ?? ""), jobFamily: data.tidName, sourceUrl: `https://join.qq.com/post_detail.html?postid=${data.postId}`, endpointUrl: `https://join.qq.com/api/v1/jobDetails/getJobDetailsByPostId?postId=${data.postId}` };
}

/** Read native release/update fields without substituting the list display date. */
export function parseKuaishou(value: unknown): RawJob {
  const data = z.object({ id: z.number().int(), name: z.string().min(1), description: z.string().min(1), positionDemand: z.string().min(1), workLocationDicts: z.array(z.object({ name: z.string() })), releaseTime: z.string().nullable().optional(), updateTime: z.number().nullable().optional(), recruitProjectCode: z.string().optional(), positionCategoryCode: z.string().nullable().optional() }).parse(value);
  return { sourceJobId: String(data.id), title: data.name, description: data.description, requirements: data.positionDemand, locations: data.workLocationDicts.map(item => item.name), recruitingType: data.recruitProjectCode === "schoolr" ? "campus" : "unknown", jobFamily: data.positionCategoryCode, postedAt: data.releaseTime, updatedAt: data.updateTime, dateEvidence: { posted_at: "releaseTime", updated_at: "updateTime" }, sourceUrl: `https://campus.kuaishou.cn/recruit/campus/e/#/campus/job-info/${data.id}`, endpointUrl: `https://campus.kuaishou.cn/recruit/campus/e/api/v1/open/positions/find?id=${data.id}` };
}

/** Extract public campus detail facts, excluding tracking and QR-code payloads. */
export function parsePdd(payload: unknown): RawJob {
  const data = z.object({ success: z.literal(true), result: z.object({ id: z.string(), name: z.string().min(1), jobDuty: z.string().min(1), serveRequirement: z.string().min(1), workLocationName: z.string(), jobName: z.string().optional(), releaseTime: z.number().optional(), graduationYear: z.string().optional() }) }).parse(payload).result;
  return { sourceJobId: data.id, title: data.name, description: data.jobDuty, requirements: data.serveRequirement, locations: [data.workLocationName], recruitingType: "campus", batch: data.graduationYear, jobFamily: data.jobName, postedAt: data.releaseTime, dateEvidence: { posted_at: "releaseTime" }, sourceUrl: `https://careers.pddglobalhr.com/campus/grad/detail?positionId=${data.id}`, endpointUrl: "https://careers.pddglobalhr.com/api/careers/api/recruit/position/detail" };
}

/** Map anonymous campus results without copying source tracking context. */
export function parseAnt(value: unknown): RawJob {
  const data = z.object({ id: z.number().int().safe(), name: z.string().min(1), description: z.string().min(1), requirement: z.string().min(1), workLocations: z.array(z.string()), publishTime: z.string().nullable().optional(), batchName: z.string().nullable().optional(), batchType: z.string().nullable().optional(), categoryName: z.string().nullable().optional() }).parse(value);
  return { sourceJobId: String(data.id), title: data.name, description: data.description, requirements: data.requirement, locations: data.workLocations, batch: data.batchName, recruitingType: data.batchType === "graduate" ? "campus" : recruitmentType(data.batchName ?? ""), jobFamily: data.categoryName, postedAt: data.publishTime, dateEvidence: { posted_at: "publishTime" }, sourceUrl: `https://talent.antgroup.com/campus-position?positionId=${data.id}`, endpointUrl: "https://hrcareersweb.antgroup.com/api/campus/position/search" };
}

/** Separate first publication from refresh dates and preserve the original JD. */
export function parseMeituan(payload: unknown): RawJob {
  const data = z.object({ status: z.literal(1), data: z.object({ jobUnionId: z.string(), name: z.string().min(1), jobDuty: z.string().min(1), jobRequirement: z.string().min(1), cityList: z.array(z.object({ name: z.string() })), projectName: z.string().nullable().optional(), jobFamily: z.string().nullable().optional(), firstPostTime: z.number().nullable().optional(), refreshTime: z.number().nullable().optional(), department: z.array(z.object({ name: z.string() })).optional() }) }).parse(payload).data;
  return { sourceJobId: data.jobUnionId, title: data.name, description: data.jobDuty, requirements: data.jobRequirement, locations: data.cityList.map(item => item.name), batch: data.projectName, jobFamily: data.jobFamily, department: data.department?.map(item => item.name).join("、") || null, recruitingType: recruitmentType(data.projectName ?? ""), postedAt: data.firstPostTime, updatedAt: data.refreshTime, dateEvidence: { posted_at: "firstPostTime", updated_at: "refreshTime" }, sourceUrl: `https://zhaopin.meituan.com/web/position/detail?jobUnionId=${data.jobUnionId}`, endpointUrl: "https://zhaopin.meituan.com/api/official/job/getJobDetail" };
}

/** Read validated SSR records rather than scraping the rendered display date. */
export function parseBaidu(value: unknown): RawJob {
  const data = z.object({ postId: z.string(), name: z.string().min(1), workContent: z.string().min(1), serviceCondition: z.string().min(1), workPlace: z.string(), postType: z.string().optional(), publishDate: z.string().optional(), updateDate: z.string().optional(), projectType: z.string().optional() }).parse(value);
  return { sourceJobId: data.postId, title: data.name, description: data.workContent, requirements: data.serviceCondition, locations: data.workPlace.split(/[,，、]/).filter(Boolean), jobFamily: data.postType, batch: data.projectType, recruitingType: recruitmentType(data.projectType ?? ""), postedAt: data.publishDate, updatedAt: data.updateDate, dateEvidence: { posted_at: "publishDate", updated_at: "updateDate" }, sourceUrl: `https://talent.baidu.com/jobs/detail/GRADUATE/${data.postId}`, endpointUrl: "https://talent.baidu.com/jobs/list", method: "http_html_state" };
}

/** Keep unresolved location/category dictionary IDs out of normalized facts. */
export function parseShopee(value: unknown): RawJob {
  const data = z.object({ id: z.number().int(), job_id: z.string(), job_name: z.string().min(1), job_description: z.string().min(1), requirements: z.string().min(1) }).parse(value);
  return { sourceJobId: data.job_id, title: data.job_name, description: plain(data.job_description), requirements: plain(data.requirements), recruitingType: recruitmentType(data.job_name), sourceUrl: `https://careers.shopee.sg/job-detail/${data.id}`, endpointUrl: "https://ats.workatsea.com/ats/api/v1/user/job/list/" };
}

/** Run bounded discovery; first-page-only and known-ID refresh are explicitly different capabilities. */
export async function collectAdapter(source: Source, http: HttpClient, options: AdapterOptions): Promise<AdapterResult> {
  const jobs: Job[] = [], issues: string[] = [];
  let capability: AdapterResult["capability"] = "list_discovery";
  const add = (raw: RawJob) => {
    try {
      const job = normalizeJob(source.company.id, raw, options.seenAt);
      if (!jobs.some(item => item.id === job.id)) jobs.push(job);
    } catch { issues.push("invalid_job_record_rejected"); }
  };
  const seenPages = new Set<string>();
  const acceptPage = (items: RecordData[]): boolean => {
    const key = JSON.stringify(items.map(item => identifier(item.id ?? item.jobUnionId ?? item.postId)));
    if (seenPages.has(key)) { issues.push("repeated_page_stop"); return false; }
    seenPages.add(key); return items.length > 0;
  };

  try {
    switch (source.key) {
      case "bytedance": {
        const payload = record.parse(await http.json("https://jobs.bytedance.com/api/v1/search/job/posts?keyword=&limit=2&offset=0&portal_type=3&portal_entrance=1"));
        const data = record.parse(payload.data);
        for (const item of list.parse(data.job_post_list).slice(0, options.maxJobs)) {
          const id = identifier(item.id);
          const detail = record.parse(await http.json(`https://jobs.bytedance.com/api/v1/job/posts/${id}?portal_type=3&with_recommend=false`));
          const job = record.parse(record.parse(detail.data).job_post_detail);
          add({ sourceJobId: id, title: text(job.title), description: text(job.description), requirements: text(job.requirement), locations: names(job.city_list), postedAt: job.publish_time, dateEvidence: { posted_at: "publish_time" }, recruitingType: "campus", sourceUrl: `https://jobs.bytedance.com/campus/position/${id}/detail`, endpointUrl: `https://jobs.bytedance.com/api/v1/job/posts/${id}?portal_type=3&with_recommend=false` });
        }
        issues.push("pagination_not_validated_first_page_only"); break;
      }
      case "alibaba": {
        capability = "known_details";
        await http.json("https://campus-talent.alibaba.com/position/detail", { positionId: source.detail_ids[0] });
        throw new CollectionError("schema_changed", "alibaba_detail_contract_not_validated");
      }
      case "tencent": {
        capability = "known_details";
        for (const id of source.detail_ids.slice(0, options.maxJobs)) add(parseTencent(await http.json(`https://join.qq.com/api/v1/jobDetails/getJobDetailsByPostId?postId=${id}`)));
        issues.push("known_id_refresh_only_no_list_discovery"); break;
      }
      case "baidu": {
        const html = (await http.request(source.company.careers_url)).text;
        const state = readInitialState(html);
        const data = record.parse(state.listData);
        for (const item of list.parse(data.listDetailData).slice(0, options.maxJobs)) add(parseBaidu(item));
        issues.push("pagination_not_validated_first_page_only"); break;
      }
      case "ant": {
        for (let page = 1; page <= options.maxPages && jobs.length < options.maxJobs; page++) {
          const payload = z.object({ success: z.literal(true), content: list, totalCount: z.number(), currentPage: z.number().optional() }).parse(await http.json("https://hrcareersweb.antgroup.com/api/campus/position/search", { pageIndex: page, pageSize: Math.min(options.maxJobs, 20) }));
          if (!acceptPage(payload.content)) break;
          for (const item of payload.content) {
            if (jobs.length >= options.maxJobs) break;
            add(parseAnt(item));
          }
          if (payload.content.length < Math.min(options.maxJobs,20)) break;
        }
        break;
      }
      case "pdd": {
        const payload = z.object({ success: z.literal(true), result: z.object({ list }) }).parse(await http.json("https://careers.pddglobalhr.com/api/careers/api/recruit/position/list", { page: 1, pageSize: Math.min(options.maxJobs,10) }));
        for (const item of payload.result.list.slice(0, options.maxJobs)) {
          add(parsePdd(await http.json("https://careers.pddglobalhr.com/api/careers/api/recruit/position/detail", { id: identifier(item.id) })));
        }
        issues.push("pagination_not_validated_first_page_only"); break;
      }
      case "meituan": {
        for (let page = 1; page <= options.maxPages && jobs.length < options.maxJobs; page++) {
          const payload = z.object({ status: z.literal(1), data: z.object({ list, page: z.object({ pageNo: z.number(), totalPage: z.number() }) }) }).parse(await http.json("https://zhaopin.meituan.com/api/official/job/getJobList", { page: { pageNo: page, pageSize: Math.min(options.maxJobs,20) } }));
          if (!acceptPage(payload.data.list)) break;
          for (const item of payload.data.list) {
            if (jobs.length >= options.maxJobs) break;
            add(parseMeituan(await http.json("https://zhaopin.meituan.com/api/official/job/getJobDetail", { jobUnionId: identifier(item.jobUnionId) })));
          }
          if (payload.data.page.pageNo >= payload.data.page.totalPage) break;
        }
        break;
      }
      case "kuaishou": {
        for (let page = 1; page <= options.maxPages && jobs.length < options.maxJobs; page++) {
          const payload = z.object({ code: z.literal(0), result: z.object({ list, hasNextPage: z.boolean().optional() }) }).parse(await http.json("https://campus.kuaishou.cn/recruit/campus/e/api/v1/open/positions/simple", { pageNum: page, pageSize: Math.min(options.maxJobs,20), recruitSubProjectCodes: ["20271779425607"] }));
          if (!acceptPage(payload.result.list)) break;
          for (const item of payload.result.list) {
            if (jobs.length >= options.maxJobs) break;
            add(parseKuaishou(item));
          }
          if (payload.result.hasNextPage === false) break;
        }
        break;
      }
      case "jd": {
        capability = "unverified";
        await http.request(source.company.careers_url);
        throw new CollectionError("schema_changed", "jd_public_list_contract_not_validated");
      }
      case "shopee": {
        for (let page = 0; page < options.maxPages && jobs.length < options.maxJobs; page++) {
          const limit = Math.min(options.maxJobs,20);
          const endpoint = `https://ats.workatsea.com/ats/api/v1/user/job/list/?limit=${limit}&offset=${page * limit}`;
          const payload = z.object({ code: z.literal(0), data: z.object({ job_list: list, total_count: z.number() }) }).parse(await http.json(endpoint));
          if (!acceptPage(payload.data.job_list)) break;
          for (const item of payload.data.job_list) {
            if (jobs.length >= options.maxJobs) break;
            add({ ...parseShopee(item), endpointUrl: endpoint });
          }
          if (payload.data.job_list.length < limit) break;
        }
        issues.push("location_department_dictionaries_not_validated"); break;
      }
    }
  } catch (error) {
    if (!jobs.length) throw error;
    issues.push(error instanceof CollectionError ? error.message : "schema_changed_during_collection");
  }
  if (!jobs.length) throw new CollectionError("schema_changed", "no_valid_job_records");
  return { jobs, capability, issues };
}
