/** Hotjob/大易匿名列表采集器，按 SU 租户读取分页岗位并生成统一快照。 */
import { createHash } from 'node:crypto';
import { z } from 'zod';
import type { JobFact, JobSnapshot, JobSource } from '../model/contracts.ts';
import { createSourceId } from '../sources/url.ts';
import { CollectorHttpError, collectorErrorReason } from './http.ts';

const HotjobPageSchema = z
  .object({
    state: z.union([z.literal(200), z.literal('200')]),
    data: z
      .object({
        pageForm: z
          .object({
            totalPage: z.number().int().nonnegative(),
            pageSize: z.number().int().positive(),
            dataCount: z.number().int().nonnegative().optional(),
            pageData: z.array(z.unknown()),
          })
          .passthrough(),
        dataCount: z.number().int().nonnegative().optional(),
        positonNum: z.number().int().nonnegative().optional(),
      })
      .passthrough(),
  })
  .passthrough();

const HotjobItemSchema = z
  .object({
    postId: z.union([z.string(), z.number()]).transform(String),
    postName: z.string().nullable().optional(),
    workContent: z.string().nullable().optional(),
    serviceCondition: z.string().nullable().optional(),
    workPlaceStr: z.string().nullable().optional(),
    department: z.string().nullable().optional(),
    postTypeName: z.string().nullable().optional(),
    projectName: z.string().nullable().optional(),
    publishDate: z.string().nullable().optional(),
    endDate: z.string().nullable().optional(),
    recruitType: z.union([z.string(), z.number()]).nullable().optional(),
  })
  .passthrough();

export interface HotjobCollectorOptions {
  pageSize?: number;
  maxPages?: number;
  maxRequests?: number;
  intervalMs?: number;
  timeoutMs?: number;
  maxResponseBytes?: number;
  fetcher?: typeof fetch;
  now?: () => Date;
  sleep?: (milliseconds: number) => Promise<void>;
  recruitType?: string;
}

export interface HotjobSourceConfig {
  companyName: string;
  entryUrl: string;
  suiteKey: string;
  listEndpoint: string;
  scope: JobSource['scope'];
}

function text(value: string | null | undefined): string {
  return typeof value === 'string' ? value.replace(/\r/g, '').trim() : '';
}

function nullableText(value: string | null | undefined): string | null {
  const normalized = text(value);
  return normalized || null;
}

function sourceDate(value: string | null | undefined): string | null {
  const normalized = text(value);
  if (!normalized || /^3000-/.test(normalized)) return null;
  const candidate = normalized.length === 10 ? `${normalized}T00:00:00+08:00` : normalized.replace(' ', 'T') + '+08:00';
  const date = new Date(candidate);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function locations(value: string | null | undefined): string[] {
  return [...new Set(text(value).split(/[、,，;/|]+/).map((item) => item.trim()).filter(Boolean))];
}

function recruitmentType(item: z.infer<typeof HotjobItemSchema>): JobFact['recruitment_type'] {
  const combined = `${text(item.projectName)} ${text(item.postName)}`;
  if (/实习/.test(combined)) return 'internship';
  if (/校招|校园|应届|秋招|春招/.test(combined)) return 'campus';
  if (/社招|社会招聘|日常招聘/.test(combined)) return 'social';
  return 'unknown';
}

export function normalizeHotjobJob(itemValue: unknown, config: HotjobSourceConfig, recruitType = '1'): JobFact | null {
  const parsed = HotjobItemSchema.safeParse(itemValue);
  if (!parsed.success) return null;
  const item = parsed.data;
  const sourceJobId = item.postId.trim();
  const title = text(item.postName);
  if (!sourceJobId || !title) return null;
  const detailUrl = `${new URL(config.entryUrl).origin}/wecruit/positionInfo/listPositionDetail/${config.suiteKey}?iSaJAx=isAjax&request_locale=zh_CN&postId=${encodeURIComponent(sourceJobId)}&recruitType=${encodeURIComponent(recruitType)}`;
  return {
    source_job_id: sourceJobId,
    title,
    recruitment_type: recruitmentType(item),
    batch: nullableText(item.projectName),
    locations: locations(item.workPlaceStr),
    department: nullableText(item.department),
    job_family: nullableText(item.postTypeName),
    description: text(item.workContent),
    requirements: text(item.serviceCondition),
    detail_url: detailUrl,
    apply_url: detailUrl,
    posted_at: sourceDate(item.publishDate),
    expires_at: sourceDate(item.endDate),
  };
}

export function hotjobSource(config: HotjobSourceConfig): JobSource {
  return {
    source_id: createSourceId(config.entryUrl),
    company_name: config.companyName,
    platform_family: 'dayee',
    entry_url: config.entryUrl,
    tenant_id: config.suiteKey,
    attribution_status: 'unverified',
    scope: config.scope,
    refresh_policy: { auto_refresh_eligible: false, reason_codes: ['official_attribution_pending'] },
  };
}

function requestBody(page: number, pageSize: number, recruitType: string): string {
  return new URLSearchParams({ currentPage: String(page), pageSize: String(pageSize), recruitType }).toString();
}

function responseHash(value: unknown): string {
  return createHash('sha256').update(JSON.stringify(value), 'utf8').digest('hex');
}

/** 采集一个 Hotjob SU 租户的公开岗位列表，失败时返回 partial/blocked 快照。 */
export async function collectHotjobSnapshot(config: HotjobSourceConfig, options: HotjobCollectorOptions = {}): Promise<JobSnapshot> {
  const pageSize = Math.min(options.pageSize ?? 50, 100);
  const maxPages = options.maxPages ?? 100;
  const maxRequests = options.maxRequests ?? maxPages;
  const intervalMs = options.intervalMs ?? 1100;
  const timeoutMs = options.timeoutMs ?? 20_000;
  const maxResponseBytes = options.maxResponseBytes ?? 12 * 1024 * 1024;
  const recruitType = options.recruitType ?? '1';
  const fetcher = options.fetcher ?? fetch;
  const now = options.now ?? (() => new Date());
  const sleep = options.sleep ?? ((milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds)));
  const startedAt = now().toISOString();
  const jobs: JobFact[] = [];
  const seenIds = new Set<string>();
  const pageHashes: string[] = [];
  const issues: string[] = [];
  let page = 1;
  let pageCount = 0;
  let requestCount = 0;
  let fetchedCount = 0;
  let duplicateCount = 0;
  let invalidCount = 0;
  let sourceReportedTotal: number | null = null;
  let totalPages: number | null = null;
  let failureReason: string | null = null;
  let lastRequestAt = 0;

  try {
    while (pageCount < maxPages && requestCount < maxRequests) {
      if (requestCount > 0 && intervalMs > 0) await sleep(Math.max(0, intervalMs - (Date.now() - lastRequestAt)));
      lastRequestAt = Date.now();
      requestCount += 1;
      const response = await fetcher(config.listEndpoint, {
        method: 'POST',
        headers: {
          accept: 'application/json, text/plain, */*',
          'content-type': 'application/x-www-form-urlencoded',
          origin: new URL(config.entryUrl).origin,
          referer: config.entryUrl,
          'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        },
        body: requestBody(page, pageSize, recruitType),
        redirect: 'error',
        signal: AbortSignal.timeout(timeoutMs),
      });
      if ([401, 403, 429].includes(response.status)) throw new CollectorHttpError(`restricted_http_${response.status}`, response.status);
      if (!response.ok) throw new CollectorHttpError(`http_${response.status}`, response.status);
      const body = await response.text();
      if (Buffer.byteLength(body, 'utf8') > maxResponseBytes) throw new CollectorHttpError('response_too_large', response.status);
      let json: unknown;
      try { json = JSON.parse(body); } catch { throw new CollectorHttpError('invalid_json', response.status); }
      const parsed = HotjobPageSchema.parse(json);
      pageCount += 1;
      pageHashes.push(responseHash(parsed));
      const pageForm = parsed.data.pageForm;
      totalPages = pageForm.totalPage;
      const candidateTotal = pageForm.dataCount ?? parsed.data.positonNum ?? null;
      if (sourceReportedTotal === null) sourceReportedTotal = candidateTotal;
      else if (candidateTotal !== null && sourceReportedTotal !== candidateTotal) issues.push('source_total_changed_during_scan');
      const list = pageForm.pageData;
      fetchedCount += list.length;
      for (const item of list) {
        const fact = normalizeHotjobJob(item, config, recruitType);
        if (!fact) { invalidCount += 1; continue; }
        if (seenIds.has(fact.source_job_id)) { duplicateCount += 1; continue; }
        seenIds.add(fact.source_job_id);
        jobs.push(fact);
      }
      if (list.length === 0 || page >= pageForm.totalPage || (sourceReportedTotal !== null && seenIds.size >= sourceReportedTotal)) break;
      page += 1;
    }
    if (totalPages !== null && pageCount < totalPages) issues.push('max_pages_reached_before_reconciliation');
    if (requestCount >= maxRequests && totalPages !== null && pageCount < totalPages) issues.push('max_requests_reached_before_reconciliation');
  } catch (error) {
    failureReason = error instanceof z.ZodError ? 'response_schema_changed' : collectorErrorReason(error);
    issues.push(failureReason);
  }

  if (sourceReportedTotal === null && totalPages !== null && pageCount === totalPages && invalidCount === 0) sourceReportedTotal = seenIds.size;
  const complete = failureReason === null && issues.length === 0 && sourceReportedTotal !== null && seenIds.size === sourceReportedTotal && invalidCount === 0;
  const status = complete ? 'complete' : jobs.length > 0 ? 'partial' : 'blocked';
  return {
    source: hotjobSource(config),
    started_at: startedAt,
    collected_at: now().toISOString(),
    scan: {
      status,
      source_reported_total: sourceReportedTotal,
      fetched_count: fetchedCount,
      unique_count: jobs.length,
      duplicate_count: duplicateCount,
      invalid_count: invalidCount,
      page_count: pageCount,
      request_count: requestCount,
      response_sha256: pageHashes.length ? createHash('sha256').update(pageHashes.join('\n'), 'utf8').digest('hex') : null,
      failure_reason: failureReason,
      issues: [...new Set(issues)].sort(),
    },
    jobs: jobs.sort((left, right) => left.source_job_id.localeCompare(right.source_job_id)),
  };
}
