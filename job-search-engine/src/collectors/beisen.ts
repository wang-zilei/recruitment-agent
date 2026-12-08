/** 北森招聘门户匿名采集器：按门户分页读取公开岗位并生成统一快照。 */
import { createHash } from 'node:crypto';
import { z } from 'zod';
import type { JobFact, JobSnapshot, JobSource } from '../model/contracts.ts';
import { createSourceId } from '../sources/url.ts';
import { CollectorHttpError, collectorErrorReason } from './http.ts';

const BeisenPageSchema = z
  .object({
    Code: z.literal(200),
    Count: z.number().int().nonnegative(),
    Data: z.array(z.unknown()),
  })
  .passthrough();

const BeisenJobSchema = z
  .object({
    Id: z.union([z.string(), z.number()]).transform(String),
    JobAdId: z.union([z.string(), z.number()]).nullable().optional(),
    JobAdName: z.string().nullable().optional(),
    Duty: z.string().nullable().optional(),
    Require: z.string().nullable().optional(),
    LocNames: z.array(z.string().nullable()).nullable().optional(),
    Station: z.union([z.array(z.string().nullable()), z.string()]).nullable().optional(),
    Org: z.string().nullable().optional(),
    Category: z.string().nullable().optional(),
    ClassificationOne: z.string().nullable().optional(),
    ClassificationTwo: z.string().nullable().optional(),
    PostDate: z.string().nullable().optional(),
    EndTime: z.string().nullable().optional(),
  })
  .passthrough();

export interface BeisenCollectorOptions {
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

export interface BeisenSourceConfig {
  companyName: string;
  entryUrl: string;
  tenantId?: string | null;
  listEndpoint: string;
  portalId?: string | null;
  recruitmentType?: JobFact['recruitment_type'];
  detailPath?: string | null;
  scope: JobSource['scope'];
  attributionStatus?: JobSource['attribution_status'];
  autoRefreshEligible?: boolean;
  refreshReasonCodes?: string[];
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

function sourceDate(value: string | null | undefined): string | null {
  const normalized = text(value);
  if (!normalized || normalized.startsWith('0001-')) return null;
  const candidate = normalized.includes('T') ? `${normalized}+08:00` : `${normalized.replace(' ', 'T')}+08:00`;
  const date = new Date(candidate);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function recruitmentType(value: JobFact['recruitment_type'] | undefined, entryUrl: string): JobFact['recruitment_type'] {
  if (value) return value;
  if (/\/intern(?:\/|$)/i.test(new URL(entryUrl).pathname)) return 'internship';
  if (/\/campus(?:\/|$)/i.test(new URL(entryUrl).pathname)) return 'campus';
  if (/\/social(?:\/|$)/i.test(new URL(entryUrl).pathname)) return 'social';
  return 'unknown';
}

function detailUrl(config: BeisenSourceConfig, sourceJobId: string): string {
  const entry = new URL(config.entryUrl);
  const configuredPath = text(config.detailPath ?? undefined);
  const routeType = entry.pathname.match(/\/(campus|social|intern)\//)?.[1];
  const pathname = configuredPath || (routeType ? `/${routeType}/detail` : '/detail');
  const url = new URL(pathname, entry.origin);
  url.searchParams.set('jobAdId', sourceJobId);
  return url.toString();
}

/** 将北森公开列表记录规范化为岗位事实；不把空字段推断成“不限”。 */
export function normalizeBeisenJob(itemValue: unknown, config: BeisenSourceConfig): JobFact | null {
  const parsed = BeisenJobSchema.safeParse(itemValue);
  if (!parsed.success) return null;
  const item = parsed.data;
  const sourceJobId = item.Id.trim();
  const title = text(item.JobAdName);
  if (!sourceJobId || !title) return null;

  const stations = Array.isArray(item.Station) ? item.Station : item.Station ? [item.Station] : [];
  const locations = unique([...(item.LocNames ?? []), ...stations]);
  const detail = detailUrl(config, sourceJobId);
  return {
    source_job_id: sourceJobId,
    title,
    recruitment_type: recruitmentType(config.recruitmentType, config.entryUrl),
    batch: null,
    locations,
    department: nullableText(item.Org ?? item.ClassificationOne),
    job_family: nullableText(item.Category ?? item.ClassificationTwo),
    description: text(item.Duty),
    requirements: text(item.Require),
    detail_url: detail,
    apply_url: detail,
    posted_at: sourceDate(item.PostDate),
    expires_at: sourceDate(item.EndTime),
  };
}

/** 生成北森来源定义；租户和门户身份仍由来源台账负责核验。 */
export function beisenSource(config: BeisenSourceConfig): JobSource {
  return {
    source_id: createSourceId(config.entryUrl),
    company_name: config.companyName,
    platform_family: 'beisen',
    entry_url: config.entryUrl,
    tenant_id: config.tenantId ?? new URL(config.entryUrl).hostname.split('.')[0] ?? null,
    attribution_status: config.attributionStatus ?? 'unverified',
    scope: config.scope,
    refresh_policy: {
      auto_refresh_eligible: config.autoRefreshEligible ?? false,
      reason_codes: config.refreshReasonCodes ?? ['official_attribution_pending'],
    },
  };
}

function hashJson(value: unknown): string {
  return createHash('sha256').update(JSON.stringify(value), 'utf8').digest('hex');
}

/** 按 PageIndex 翻页读取北森公开岗位列表，并用 Count 对账唯一岗位数。 */
export async function collectBeisenSnapshot(config: BeisenSourceConfig, options: BeisenCollectorOptions = {}): Promise<JobSnapshot> {
  const pageSize = Math.max(1, options.pageSize ?? 100);
  const maxPages = Math.max(1, options.maxPages ?? 100);
  const maxRequests = Math.max(1, options.maxRequests ?? 100);
  const intervalMs = options.intervalMs ?? 500;
  const timeoutMs = options.timeoutMs ?? 20_000;
  const maxResponseBytes = options.maxResponseBytes ?? 12_000_000;
  const fetcher = options.fetcher ?? fetch;
  const now = options.now ?? (() => new Date());
  const sleep = options.sleep ?? ((milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds)));

  const startedAt = now().toISOString();
  const jobs: JobFact[] = [];
  const seenIds = new Set<string>();
  const pageHashes: string[] = [];
  const issues: string[] = [];
  let pageIndex = 0;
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
      const body: Record<string, unknown> = {
        PageIndex: pageIndex,
        PageSize: pageSize,
        KeyWords: '',
        SpecialType: 0,
        DisplayFields: [],
      };
      if (config.portalId) body.PortalId = config.portalId;
      const response = await fetcher(config.listEndpoint, {
        method: 'POST',
        headers: {
          accept: 'application/json',
          'content-type': 'application/json',
          'x-requested-with': 'xmlhttprequest',
          langtype: 'zh_CN',
          origin: new URL(config.entryUrl).origin,
          referer: config.entryUrl,
          'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36',
        },
        body: JSON.stringify(body),
        redirect: 'error',
        signal: AbortSignal.timeout(timeoutMs),
      });
      if ([401, 403, 429].includes(response.status)) throw new CollectorHttpError(`restricted_http_${response.status}`, response.status);
      if (!response.ok) throw new CollectorHttpError(`http_${response.status}`, response.status);
      if (!(response.headers.get('content-type') ?? '').toLowerCase().includes('json')) {
        throw new CollectorHttpError('unexpected_content_type', response.status);
      }
      const responseBody = await response.text();
      if (Buffer.byteLength(responseBody, 'utf8') > maxResponseBytes) throw new CollectorHttpError('response_too_large', response.status);
      let json: unknown;
      try {
        json = JSON.parse(responseBody);
      } catch {
        throw new CollectorHttpError('invalid_json', response.status);
      }
      const page = BeisenPageSchema.parse(json);
      pageCount += 1;
      pageHashes.push(hashJson(page));
      if (sourceReportedTotal === null) sourceReportedTotal = page.Count;
      else if (sourceReportedTotal !== page.Count) issues.push('source_total_changed_during_scan');

      fetchedCount += page.Data.length;
      let added = 0;
      for (const item of page.Data) {
        const fact = normalizeBeisenJob(item, config);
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

      if (sourceReportedTotal !== null && seenIds.size >= sourceReportedTotal) break;
      if (page.Data.length === 0) {
        issues.push('empty_page_before_source_total_reconciled');
        break;
      }
      if (added === 0) {
        issues.push('repeated_page_without_new_jobs');
        break;
      }
      pageIndex += 1;
    }
    if ((pageCount >= maxPages || requestCount >= maxRequests) && (sourceReportedTotal === null || seenIds.size < sourceReportedTotal)) {
      issues.push('request_budget_reached_before_reconciliation');
    }
  } catch (error) {
    failureReason = error instanceof z.ZodError ? 'response_schema_changed' : collectorErrorReason(error);
    issues.push(failureReason);
  }

  const complete = failureReason === null && sourceReportedTotal !== null && seenIds.size === sourceReportedTotal && invalidCount === 0 && issues.length === 0;
  const sortedJobs = jobs.sort((left, right) => left.source_job_id.localeCompare(right.source_job_id));
  return {
    source: beisenSource(config),
    started_at: startedAt,
    collected_at: now().toISOString(),
    scan: {
      status: complete ? 'complete' : sortedJobs.length ? 'partial' : 'blocked',
      source_reported_total: sourceReportedTotal,
      fetched_count: fetchedCount,
      unique_count: sortedJobs.length,
      duplicate_count: duplicateCount,
      invalid_count: invalidCount,
      page_count: pageCount,
      request_count: requestCount,
      response_sha256: pageHashes.length ? createHash('sha256').update(pageHashes.join('\n'), 'utf8').digest('hex') : null,
      failure_reason: failureReason,
      issues: [...new Set(issues)].sort(),
    },
    jobs: sortedJobs,
  };
}
