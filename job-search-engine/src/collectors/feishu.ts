/** Feishu ATS 匿名列表采集器：只保留规范化岗位事实和响应指纹。 */
import { createHash } from 'node:crypto';
import { z } from 'zod';
import type { JobFact, JobSnapshot, JobSource } from '../model/contracts.ts';
import { createSourceId } from '../sources/url.ts';
import { CollectorHttpError, collectorErrorReason } from './http.ts';

const FeishuListPageSchema = z
  .object({
    code: z.literal(0),
    data: z
      .object({
        count: z.number().int().nonnegative(),
        job_post_list: z.array(z.unknown()),
      })
      .passthrough(),
  })
  .passthrough();

const FeishuJobSchema = z
  .object({
    id: z.union([z.string(), z.number()]).transform(String),
    title: z.string().nullable().optional(),
    description: z.string().nullable().optional(),
    requirement: z.string().nullable().optional(),
    recruit_type: z
      .object({
        name: z.string().nullable().optional(),
        parent: z.object({ name: z.string().nullable().optional() }).passthrough().nullable().optional(),
      })
      .passthrough()
      .nullable()
      .optional(),
    publish_time: z.union([z.string(), z.number()]).nullable().optional(),
    job_subject: z.object({ name: z.string().nullable().optional() }).passthrough().nullable().optional(),
    job_category: z.object({ name: z.string().nullable().optional() }).passthrough().nullable().optional(),
    job_function: z.object({ name: z.string().nullable().optional() }).passthrough().nullable().optional(),
    city_list: z
      .array(z.object({ name: z.string().nullable().optional() }).passthrough())
      .nullable()
      .optional(),
    job_post_info: z
      .object({
        expiry_time: z.union([z.string(), z.number()]).nullable().optional(),
        address_list: z
          .array(
            z
              .object({
                city: z.object({ name: z.string().nullable().optional() }).passthrough().nullable().optional(),
              })
              .passthrough(),
          )
          .nullable()
          .optional(),
      })
      .passthrough()
      .nullable()
      .optional(),
  })
  .passthrough();

export interface FeishuCollectorOptions {
  pageSize?: number;
  maxPages?: number;
  maxRequests?: number;
  intervalMs?: number;
  timeoutMs?: number;
  maxResponseBytes?: number;
  fetcher?: typeof fetch;
  now?: () => Date;
  sleep?: (milliseconds: number) => Promise<void>;
}

export interface FeishuSourceConfig {
  companyName: string;
  entryUrl: string;
  tenantId?: string | null;
  listEndpoint: string;
  scope: JobSource['scope'];
  attributionStatus?: JobSource['attribution_status'];
  autoRefreshEligible?: boolean;
  refreshReasonCodes?: string[];
}

function isoDate(value: string | number | null | undefined): string | null {
  if (value === null || value === undefined || value === '') return null;
  const date = typeof value === 'number' ? new Date(value < 1e12 ? value * 1000 : value) : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function text(value: string | null | undefined): string {
  return typeof value === 'string' ? value.replace(/\r/g, '').trim() : '';
}

function nullableText(value: string | null | undefined): string | null {
  const normalized = text(value);
  return normalized || null;
}

function unique(values: Array<string | null | undefined>): string[] {
  return [...new Set(values.map((value) => text(value ?? undefined)).filter(Boolean))];
}

function recruitmentType(job: z.infer<typeof FeishuJobSchema>): JobFact['recruitment_type'] {
  const parent = text(job.recruit_type?.parent?.name);
  const child = text(job.recruit_type?.name);
  if (/实习/.test(parent) || /实习/.test(child)) return 'internship';
  if (/校招|校园|应届/.test(parent)) return 'campus';
  if (/社招/.test(parent)) return 'social';
  return 'unknown';
}

export function normalizeFeishuJob(jobValue: unknown, entryUrl: string): JobFact | null {
  const parsed = FeishuJobSchema.safeParse(jobValue);
  if (!parsed.success) return null;
  const job = parsed.data;
  const sourceJobId = job.id.trim();
  const title = text(job.title);
  if (!sourceJobId || !title) return null;

  const baseUrl = new URL(entryUrl);
  const pathPrefix = baseUrl.pathname.replace(/\/position\/list\/?$/, '');
  const detailUrl = `${baseUrl.origin}${pathPrefix}/position/detail/${encodeURIComponent(sourceJobId)}`;
  const locations = unique([
    ...(job.city_list ?? []).map((item) => item.name),
    ...(job.job_post_info?.address_list ?? []).map((item) => item.city?.name),
  ]);

  return {
    source_job_id: sourceJobId,
    title,
    recruitment_type: recruitmentType(job),
    batch: nullableText(job.job_subject?.name),
    locations,
    department: nullableText(job.job_category?.name),
    job_family: nullableText(job.job_function?.name),
    description: text(job.description),
    requirements: text(job.requirement),
    detail_url: detailUrl,
    apply_url: detailUrl,
    posted_at: isoDate(job.publish_time),
    expires_at: isoDate(job.job_post_info?.expiry_time),
  };
}

export function feishuSource(config: FeishuSourceConfig): JobSource {
  return {
    source_id: createSourceId(config.entryUrl),
    company_name: config.companyName,
    platform_family: 'feishu_atsx',
    entry_url: config.entryUrl,
    tenant_id: config.tenantId ?? null,
    attribution_status: config.attributionStatus ?? 'verified_authorized_ats',
    scope: config.scope,
    refresh_policy: {
      auto_refresh_eligible: config.autoRefreshEligible ?? false,
      reason_codes: config.refreshReasonCodes ?? ['manual_refresh_until_continuous_scan_acceptance'],
    },
  };
}

export const feishuJtConfig: FeishuSourceConfig = {
  companyName: '极兔速递',
  entryUrl: 'https://jtexpress.jobs.feishu.cn/478610/position/list',
  tenantId: '478610',
  listEndpoint: 'https://jtexpress.jobs.feishu.cn/api/v1/search/job/posts',
  scope: {
    recruitment_types: ['social', 'internship'],
    batches: [],
    description: '飞书租户公开社招/全职及少量实习岗位索引；当前未验证校招批次覆盖。',
  },
};

function listBody(limit: number, offset: number): Record<string, unknown> {
  return {
    keyword: '',
    limit,
    offset,
    job_category_id_list: [],
    tag_id_list: [],
    location_code_list: [],
    subject_id_list: [],
    recruitment_id_list: [],
    portal_type: 6,
    job_function_id_list: [],
    storefront_id_list: [],
    job_post_id_list: [],
  };
}

function hashJson(value: unknown): string {
  return createHash('sha256').update(JSON.stringify(value), 'utf8').digest('hex');
}

/** 采集一个 Feishu 租户当前公开岗位快照；扫尾失败时保留已取得的完整记录并降级为 partial。 */
export async function collectFeishuSnapshot(config: FeishuSourceConfig, options: FeishuCollectorOptions = {}): Promise<JobSnapshot> {
  const pageSize = Math.min(options.pageSize ?? 500, 500);
  const maxPages = options.maxPages ?? 10;
  const maxRequests = options.maxRequests ?? maxPages;
  const intervalMs = options.intervalMs ?? 1100;
  const timeoutMs = options.timeoutMs ?? 20_000;
  const maxResponseBytes = options.maxResponseBytes ?? 12 * 1024 * 1024;
  const fetcher = options.fetcher ?? fetch;
  const now = options.now ?? (() => new Date());
  const sleep = options.sleep ?? ((milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds)));

  const startedAt = now().toISOString();
  const jobs: JobFact[] = [];
  const seenIds = new Set<string>();
  const pageHashes: string[] = [];
  const issues: string[] = [];
  let offset = 0;
  let pageCount = 0;
  let requestCount = 0;
  let fetchedCount = 0;
  let duplicateCount = 0;
  let invalidCount = 0;
  let sourceReportedTotal: number | null = null;
  let failureReason: string | null = null;
  let lastRequestAt = 0;

  try {
    while (pageCount < maxPages && requestCount < maxRequests) {
      if (requestCount > 0 && intervalMs > 0) {
        await sleep(Math.max(0, intervalMs - (Date.now() - lastRequestAt)));
      }
      lastRequestAt = Date.now();
      requestCount += 1;
      const response = await fetcher(config.listEndpoint, {
        method: 'POST',
        headers: {
          accept: 'application/json, text/plain, */*',
          'content-type': 'application/json',
          origin: new URL(config.entryUrl).origin,
          referer: config.entryUrl,
          'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36',
        },
        body: JSON.stringify(listBody(pageSize, offset)),
        redirect: 'error',
        signal: AbortSignal.timeout(timeoutMs),
      });
      if ([401, 403, 429].includes(response.status)) throw new CollectorHttpError(`restricted_http_${response.status}`, response.status);
      if (!response.ok) throw new CollectorHttpError(`http_${response.status}`, response.status);
      const contentType = response.headers.get('content-type') ?? '';
      if (!contentType.toLowerCase().includes('json')) throw new CollectorHttpError('unexpected_content_type', response.status);
      const body = await response.text();
      if (Buffer.byteLength(body, 'utf8') > maxResponseBytes) throw new CollectorHttpError('response_too_large', response.status);
      let json: unknown;
      try {
        json = JSON.parse(body);
      } catch {
        throw new CollectorHttpError('invalid_json', response.status);
      }
      const page = FeishuListPageSchema.parse(json);
      pageCount += 1;
      pageHashes.push(hashJson(page));
      if (sourceReportedTotal === null) sourceReportedTotal = page.data.count;
      else if (sourceReportedTotal !== page.data.count) issues.push('source_total_changed_during_scan');

      const list = page.data.job_post_list;
      fetchedCount += list.length;
      let added = 0;
      for (const item of list) {
        const fact = normalizeFeishuJob(item, config.entryUrl);
        if (!fact) {
          invalidCount += 1;
          continue;
        }
        if (seenIds.has(fact.source_job_id)) {
          duplicateCount += 1;
          continue;
        }
        seenIds.add(fact.source_job_id);
        jobs.push(fact);
        added += 1;
      }

      if (list.length === 0) break;
      if (sourceReportedTotal !== null && seenIds.size >= sourceReportedTotal) break;
      if (added === 0) {
        issues.push('repeated_page_without_new_jobs');
        break;
      }
      if (page.data.count === 0) {
        issues.push('empty_source_total_before_scan_complete');
        break;
      }
      offset += pageSize;
    }
    if (pageCount >= maxPages && (sourceReportedTotal === null || seenIds.size < sourceReportedTotal)) {
      issues.push('max_pages_reached_before_reconciliation');
    }
    if (requestCount >= maxRequests && (sourceReportedTotal === null || seenIds.size < sourceReportedTotal)) {
      issues.push('max_requests_reached_before_reconciliation');
    }
  } catch (error) {
    failureReason = collectorErrorReason(error);
    if (error instanceof z.ZodError) failureReason = 'response_schema_changed';
    issues.push(failureReason);
  }

  const complete =
    failureReason === null &&
    sourceReportedTotal !== null &&
    seenIds.size === sourceReportedTotal &&
    invalidCount === 0 &&
    issues.length === 0;
  const status = complete ? 'complete' : jobs.length > 0 ? 'partial' : 'blocked';
  const sortedJobs = jobs.sort((left, right) => left.source_job_id.localeCompare(right.source_job_id));
  const combinedResponseHash = pageHashes.length
    ? createHash('sha256').update(pageHashes.join('\n'), 'utf8').digest('hex')
    : null;

  return {
    source: feishuSource(config),
    started_at: startedAt,
    collected_at: now().toISOString(),
    scan: {
      status,
      source_reported_total: sourceReportedTotal,
      fetched_count: fetchedCount,
      unique_count: sortedJobs.length,
      duplicate_count: duplicateCount,
      invalid_count: invalidCount,
      page_count: pageCount,
      request_count: requestCount,
      response_sha256: combinedResponseHash,
      failure_reason: failureReason,
      issues: [...new Set(issues)].sort(),
    },
    jobs: sortedJobs,
  };
}
