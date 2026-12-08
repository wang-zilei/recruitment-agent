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
            pageSize: z.number().int().nonnegative(),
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
  recruitTypes?: string[];
  fetchDetails?: boolean;
  detailIntervalMs?: number;
  maxDetailRequests?: number;
}

export interface HotjobSourceConfig {
  companyName: string;
  entryUrl: string;
  suiteKey: string;
  listEndpoint: string;
  scope: JobSource['scope'];
  recruitTypes?: string[];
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

/** 生成用户可打开的 Hotjob 职位页；内部详情 API 只用于采集，不写入岗位链接。 */
export function hotjobDetailUrl(config: HotjobSourceConfig, sourceJobId: string, recruitType: string): string {
  const entry = new URL(config.entryUrl);
  const suitePath = config.suiteKey.startsWith('SU') ? config.suiteKey : `SU${config.suiteKey}`;
  if (entry.pathname.includes('/pb/')) {
    const postType = recruitType === '2' ? '2' : '1';
    return `${entry.origin}/${suitePath}/pb/posDetail.html?postId=${encodeURIComponent(sourceJobId)}&postType=${postType}`;
  }
  return `${entry.origin}/${suitePath}/mc/detail?postId=${encodeURIComponent(sourceJobId)}&recruitType=${encodeURIComponent(recruitType)}`;
}

export function normalizeHotjobJob(itemValue: unknown, config: HotjobSourceConfig, recruitType = '1'): JobFact | null {
  const parsed = HotjobItemSchema.safeParse(itemValue);
  if (!parsed.success) return null;
  const item = parsed.data;
  const sourceJobId = item.postId.trim();
  const title = text(item.postName);
  if (!sourceJobId || !title) return null;
  const detailUrl = hotjobDetailUrl(config, sourceJobId, recruitType);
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
    attribution_status: config.attributionStatus ?? 'unverified',
    scope: config.scope,
    refresh_policy: {
      auto_refresh_eligible: config.autoRefreshEligible ?? false,
      reason_codes: config.refreshReasonCodes ?? ['official_attribution_pending'],
    },
  };
}

function requestBody(page: number, pageSize: number, recruitType: string): string {
  return new URLSearchParams({ currentPage: String(page), pageSize: String(pageSize), recruitType }).toString();
}

function responseHash(value: unknown): string {
  return createHash('sha256').update(JSON.stringify(value), 'utf8').digest('hex');
}

/** 采集一个 Hotjob SU 租户的公开岗位列表，失败时返回 partial/blocked 快照。 */
async function collectHotjobTypeSnapshot(config: HotjobSourceConfig, options: HotjobCollectorOptions, recruitType: string): Promise<JobSnapshot> {
  const pageSize = Math.min(options.pageSize ?? 10, 50);
  const maxPages = options.maxPages ?? 100;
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
  let page = 1;
  let pageCount = 0;
  let requestCount = 0;
  let fetchedCount = 0;
  let duplicateCount = 0;
  let invalidCount = 0;
  let sourceReportedTotal: number | null = null;
  let totalPages: number | null = null;
  let failureReason: string | null = null;
  let detailFailureCount = 0;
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
    if (sourceReportedTotal !== null && seenIds.size !== sourceReportedTotal) issues.push('source_total_unreconciled');

    if (options.fetchDetails) {
      const detailIntervalMs = options.detailIntervalMs ?? intervalMs;
      const maxDetailRequests = options.maxDetailRequests ?? 10_000;
      const detailEndpoint = new URL(`/wecruit/positionInfo/listPositionDetail/${config.suiteKey}?iSaJAx=isAjax&request_locale=zh_CN`, config.entryUrl).toString();
      let detailRequests = 0;
      for (const [index, job] of jobs.entries()) {
        if (detailRequests >= maxDetailRequests) {
          issues.push('detail_request_budget_exhausted');
          break;
        }
        if (requestCount > 0 && detailIntervalMs > 0) await sleep(Math.max(0, detailIntervalMs - (Date.now() - lastRequestAt)));
        lastRequestAt = Date.now();
        requestCount += 1;
        detailRequests += 1;
        try {
          const response = await fetcher(detailEndpoint, {
            method: 'POST',
            headers: {
              accept: 'application/json, text/plain, */*',
              'content-type': 'application/x-www-form-urlencoded',
              origin: new URL(config.entryUrl).origin,
              referer: config.entryUrl,
              'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
            },
            body: new URLSearchParams({ postId: job.source_job_id, recruitType }).toString(),
            redirect: 'error',
            signal: AbortSignal.timeout(timeoutMs),
          });
          if ([401, 403, 429].includes(response.status)) throw new CollectorHttpError(`detail_restricted_http_${response.status}`, response.status);
          if (!response.ok) throw new CollectorHttpError(`detail_http_${response.status}`, response.status);
          const detailJson = z
            .object({ state: z.union([z.literal(200), z.literal('200')]), data: z.unknown() })
            .passthrough()
            .parse(JSON.parse(await response.text()));
          const enriched = normalizeHotjobJob(detailJson.data, config, recruitType);
          if (!enriched || enriched.source_job_id !== job.source_job_id) throw new CollectorHttpError('detail_schema_or_id_mismatch', response.status);
          jobs[index] = enriched;
        } catch (error) {
          detailFailureCount += 1;
          const reason = error instanceof z.ZodError ? 'detail_schema_changed' : collectorErrorReason(error);
          issues.push(reason);
          if (/restricted|timeout|budget/.test(reason)) break;
        }
        if ((index + 1) % 100 === 0 || index + 1 === jobs.length) {
          console.error(`  details ${index + 1}/${jobs.length}, failures ${detailFailureCount}`);
        }
      }
    }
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

function mergeHotjobSnapshots(snapshots: JobSnapshot[]): JobSnapshot {
  const first = snapshots[0]!;
  const jobs = new Map<string, JobFact>();
  let duplicateCount = 0;
  for (const snapshot of snapshots) {
    duplicateCount += snapshot.scan.duplicate_count;
    for (const job of snapshot.jobs) {
      if (jobs.has(job.source_job_id)) {
        duplicateCount += 1;
        const existing = jobs.get(job.source_job_id)!;
        if (existing.description.length + existing.requirements.length < job.description.length + job.requirements.length) {
          jobs.set(job.source_job_id, job);
        }
      } else {
        jobs.set(job.source_job_id, job);
      }
    }
  }
  const uniqueJobs = [...jobs.values()].sort((left, right) => left.source_job_id.localeCompare(right.source_job_id));
  const totals = snapshots.map((snapshot) => snapshot.scan.source_reported_total);
  const sourceReportedTotal = totals.every((value): value is number => value !== null) ? totals.reduce((sum, value) => sum + value, 0) : null;
  const failureReason = snapshots.find((snapshot) => snapshot.scan.failure_reason)?.scan.failure_reason ?? null;
  const issues = [...new Set(snapshots.flatMap((snapshot) => snapshot.scan.issues))];
  if (sourceReportedTotal !== null && uniqueJobs.length !== sourceReportedTotal) issues.push('source_total_unreconciled');
  const complete = snapshots.every((snapshot) => snapshot.scan.status === 'complete') && failureReason === null && issues.length === 0 && sourceReportedTotal !== null && uniqueJobs.length === sourceReportedTotal;
  return {
    source: first.source,
    started_at: snapshots.map((snapshot) => snapshot.started_at).sort()[0]!,
    collected_at: snapshots.map((snapshot) => snapshot.collected_at).sort().at(-1)!,
    scan: {
      status: complete ? 'complete' : uniqueJobs.length ? 'partial' : 'blocked',
      source_reported_total: sourceReportedTotal,
      fetched_count: snapshots.reduce((sum, snapshot) => sum + snapshot.scan.fetched_count, 0),
      unique_count: uniqueJobs.length,
      duplicate_count: duplicateCount,
      invalid_count: snapshots.reduce((sum, snapshot) => sum + snapshot.scan.invalid_count, 0),
      page_count: snapshots.reduce((sum, snapshot) => sum + snapshot.scan.page_count, 0),
      request_count: snapshots.reduce((sum, snapshot) => sum + snapshot.scan.request_count, 0),
      response_sha256: createHash('sha256').update(snapshots.map((snapshot) => snapshot.scan.response_sha256 ?? '').join('\n'), 'utf8').digest('hex'),
      failure_reason: failureReason,
      issues: [...new Set(issues)].sort(),
    },
    jobs: uniqueJobs,
  };
}

/** 合并校招和社招类型，按源岗位 ID 去重后形成单来源快照。 */
export async function collectHotjobSnapshot(config: HotjobSourceConfig, options: HotjobCollectorOptions = {}): Promise<JobSnapshot> {
  const recruitTypes = options.recruitTypes ?? (options.recruitType ? [options.recruitType] : config.recruitTypes ?? ['1']);
  const snapshots: JobSnapshot[] = [];
  for (const recruitType of recruitTypes) snapshots.push(await collectHotjobTypeSnapshot(config, options, recruitType));
  return mergeHotjobSnapshots(snapshots);
}
