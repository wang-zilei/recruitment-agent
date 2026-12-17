/** Moka 招聘门户匿名采集器：分页读取公开岗位并规范化 JD 与用户职位链接。 */
import { createHash, createDecipheriv } from 'node:crypto';
import { z } from 'zod';
import type { JobFact, JobSnapshot, JobSource } from '../model/contracts.ts';
import { createSourceId } from '../sources/url.ts';
import { CollectorHttpError, collectorErrorReason } from './http.ts';

const MokaPageSchema = z
  .object({
    code: z.union([z.literal(0), z.literal(200)]),
    codeType: z.number().optional(),
    data: z
      .object({
        jobStats: z
          .object({
            total: z.number().int().nonnegative().nullable().optional(),
          })
          .passthrough()
          .nullable()
          .optional(),
        jobs: z.array(z.unknown()),
      })
      .passthrough(),
  })
  .passthrough();

const MokaDetailSchema = z
  .object({
    code: z.union([z.literal(0), z.literal(200)]),
    data: z.unknown(),
  })
  .passthrough();

const MokaJobSchema = z
  .object({
    id: z.union([z.string(), z.number()]).transform(String),
    title: z.string().nullable().optional(),
    jobDescription: z.string().nullable().optional(),
    locations: z
      .array(
        z
          .object({
            cityName: z.string().nullable().optional(),
            name: z.string().nullable().optional(),
          })
          .passthrough(),
      )
      .nullable()
      .optional(),
    commitment: z.string().nullable().optional(),
    hireMode: z.number().int().nullable().optional(),
    department: z.union([z.string(), z.object({ name: z.string().nullable().optional() }).passthrough()]).nullable().optional(),
    zhineng: z.object({ name: z.string().nullable().optional() }).passthrough().nullable().optional(),
    createdAt: z.string().nullable().optional(),
    openedAt: z.string().nullable().optional(),
    publishedAt: z.string().nullable().optional(),
    updatedAt: z.string().nullable().optional(),
    expireAt: z.string().nullable().optional(),
    endDate: z.string().nullable().optional(),
  })
  .passthrough();

export interface MokaCollectorOptions {
  pageSize?: number;
  maxPages?: number;
  maxRequests?: number;
  intervalMs?: number;
  fetchDetails?: boolean;
  detailIntervalMs?: number;
  maxDetailRequests?: number;
  detailEndpoint?: string;
  timeoutMs?: number;
  maxResponseBytes?: number;
  decryptionIv?: string;
  fetcher?: typeof fetch;
  now?: () => Date;
  sleep?: (milliseconds: number) => Promise<void>;
}

export interface MokaSourceConfig {
  companyName: string;
  entryUrl: string;
  orgId: string;
  siteId: number;
  siteType: 'campus' | 'social' | 'recommendation' | 'recommend_campus' | 'recommend_social';
  listEndpoint?: string;
  scope: JobSource['scope'];
  attributionStatus?: JobSource['attribution_status'];
  autoRefreshEligible?: boolean;
  refreshReasonCodes?: string[];
}

export const MOKA_PUBLIC_LIST_ENDPOINT = 'https://app.mokahr.com/api/outer/ats-apply/website/jobs/v2';
export const MOKA_PUBLIC_DETAIL_ENDPOINT = 'https://app.mokahr.com/api/outer/ats-apply/website/job';
export const MOKA_PUBLIC_RESPONSE_IV = 'de7c21ed8d6f50fe';

function text(value: string | null | undefined): string {
  return typeof value === 'string' ? value.replace(/\r/g, '').trim() : '';
}

function nullableText(value: string | null | undefined): string | null {
  const normalized = text(value);
  return normalized || null;
}

function decodeEntities(value: string): string {
  return value
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code: string) => String.fromCodePoint(Number.parseInt(code, 16)));
}

function htmlToText(value: string | null | undefined): string {
  const html = text(value);
  if (!html) return '';
  return decodeEntities(
    html
      .replace(/<\s*br\s*\/?>/gi, '\n')
      .replace(/<\s*li[^>]*>/gi, '• ')
      .replace(/<\s*\/\s*(?:p|div|li|tr|h[1-6])\s*>/gi, '\n')
      .replace(/<[^>]+>/g, ''),
  )
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n[ \t]+/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** 从 Moka 的 HTML JD 中保守拆分职责与要求；无明确要求标题时只保留原文。 */
export function splitMokaJobDescription(html: string | null | undefined): { description: string; requirements: string } {
  const plain = htmlToText(html);
  if (!plain) return { description: '', requirements: '' };
  const requirement = /(?:任职资格|任职要求|岗位要求|职位要求|我们期待|qualifications|requirements)\s*[:：]?/i.exec(plain);
  if (!requirement) return { description: plain, requirements: '' };
  const requirementStart = requirement.index;
  const requirementBody = plain.slice(requirementStart + requirement[0].length).trim();
  if (!requirementBody) return { description: plain, requirements: '' };
  const beforeRequirement = plain.slice(0, requirementStart).trim();
  const dutyHeading = /(?:岗位职责|工作职责|职位职责|职责描述|工作内容|responsibilities)\s*[:：]?/i.exec(beforeRequirement);
  if (!beforeRequirement || (!dutyHeading && beforeRequirement.length < 20)) return { description: plain, requirements: '' };
  return { description: beforeRequirement, requirements: requirementBody };
}

function isoDate(value: string | null | undefined): string | null {
  const normalized = text(value);
  if (!normalized) return null;
  const candidate = /(?:Z|[+-]\d{2}:\d{2})$/i.test(normalized) ? normalized : `${normalized}+08:00`;
  const date = new Date(candidate);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function recruitmentType(job: z.infer<typeof MokaJobSchema>, config: MokaSourceConfig): JobFact['recruitment_type'] {
  const title = text(job.title);
  const commitment = text(job.commitment);
  if (/实习/.test(title) || /实习/.test(commitment)) return 'internship';
  if (job.hireMode === 2 || config.siteType === 'campus' || config.siteType === 'recommend_campus') return 'campus';
  if (job.hireMode === 1 || config.siteType === 'social' || config.siteType === 'recommend_social') return 'social';
  return 'unknown';
}

function baseEntryUrl(entryUrl: string): string {
  const url = new URL(entryUrl);
  url.hash = '';
  url.search = '';
  return url.toString().replace(/\/$/, '');
}

/** 生成用户可打开的 Moka 职位详情或投递页地址。 */
export function mokaJobUrl(config: Pick<MokaSourceConfig, 'entryUrl'>, sourceJobId: string, apply = false): string {
  const suffix = apply ? '/apply' : '';
  return `${baseEntryUrl(config.entryUrl)}#/job/${encodeURIComponent(sourceJobId)}${suffix}`;
}

/** 将 Moka 公开岗位记录规范化为统一岗位事实。 */
export function normalizeMokaJob(jobValue: unknown, config: MokaSourceConfig): JobFact | null {
  const parsed = MokaJobSchema.safeParse(jobValue);
  if (!parsed.success) return null;
  const job = parsed.data;
  const sourceJobId = job.id.trim();
  const title = text(job.title);
  if (!sourceJobId || !title) return null;
  const locations = [...new Set((job.locations ?? []).map((item) => text(item.cityName ?? item.name)).filter(Boolean))];
  const jd = splitMokaJobDescription(job.jobDescription);
  const department = typeof job.department === 'string'
    ? nullableText(job.department)
    : nullableText(job.department?.name);
  const detailUrl = mokaJobUrl(config, sourceJobId);
  const applyUrl = mokaJobUrl(config, sourceJobId, true);
  return {
    source_job_id: sourceJobId,
    title,
    recruitment_type: recruitmentType(job, config),
    batch: null,
    locations,
    department,
    job_family: nullableText(job.zhineng?.name),
    description: jd.description,
    requirements: jd.requirements,
    detail_url: detailUrl,
    apply_url: applyUrl,
    posted_at: isoDate(job.publishedAt ?? job.openedAt ?? job.createdAt),
    expires_at: isoDate(job.expireAt ?? job.endDate),
  };
}

/** 生成 Moka 来源定义；官网归属仍由来源台账核验。 */
export function mokaSource(config: MokaSourceConfig): JobSource {
  return {
    source_id: createSourceId(config.entryUrl),
    company_name: config.companyName,
    platform_family: 'moka',
    entry_url: config.entryUrl,
    tenant_id: `${config.orgId}:${config.siteId}`,
    attribution_status: config.attributionStatus ?? 'unverified',
    scope: config.scope,
    refresh_policy: {
      auto_refresh_eligible: config.autoRefreshEligible ?? false,
      reason_codes: config.refreshReasonCodes ?? ['official_attribution_pending'],
    },
  };
}

function decryptMokaBody(body: unknown, iv: string): unknown {
  if (!body || typeof body !== 'object' || !('data' in body) || !('necromancer' in body)) return body;
  const envelope = body as { data?: unknown; necromancer?: unknown };
  if (typeof envelope.data !== 'string' || typeof envelope.necromancer !== 'string') throw new CollectorHttpError('unexpected_encrypted_response');
  if (Buffer.byteLength(envelope.necromancer, 'utf8') !== 16) throw new CollectorHttpError('unexpected_encryption_key_length');
  if (Buffer.byteLength(iv, 'utf8') !== 16) throw new CollectorHttpError('unexpected_encryption_iv_length');
  try {
    const decipher = createDecipheriv(
      'aes-128-cbc',
      Buffer.from(envelope.necromancer, 'utf8'),
      Buffer.from(iv, 'utf8'),
    );
    const plain = Buffer.concat([
      decipher.update(Buffer.from(envelope.data, 'base64')),
      decipher.final(),
    ]).toString('utf8');
    return JSON.parse(plain);
  } catch {
    throw new CollectorHttpError('response_decryption_failed');
  }
}

function hashJson(value: unknown): string {
  return createHash('sha256').update(JSON.stringify(value), 'utf8').digest('hex');
}

/** 分页读取 Moka 公开岗位，按源站总数对账并生成统一快照。 */
export async function collectMokaSnapshot(config: MokaSourceConfig, options: MokaCollectorOptions = {}): Promise<JobSnapshot> {
  const pageSize = Math.min(Math.max(1, options.pageSize ?? 50), 50);
  const maxPages = Math.max(1, options.maxPages ?? 200);
  const maxRequests = Math.max(1, options.maxRequests ?? 200);
  const intervalMs = options.intervalMs ?? 500;
  const timeoutMs = options.timeoutMs ?? 20_000;
  const maxResponseBytes = options.maxResponseBytes ?? 12_000_000;
  const decryptionIv = options.decryptionIv ?? MOKA_PUBLIC_RESPONSE_IV;
  const listEndpoint = config.listEndpoint ?? MOKA_PUBLIC_LIST_ENDPOINT;
  const detailEndpoint = options.detailEndpoint ?? MOKA_PUBLIC_DETAIL_ENDPOINT;
  const fetcher = options.fetcher ?? fetch;
  const now = options.now ?? (() => new Date());
  const sleep = options.sleep ?? ((milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds)));

  const startedAt = now().toISOString();
  const jobs: JobFact[] = [];
  const seenIds = new Set<string>();
  const pageHashes: string[] = [];
  const issues: string[] = [];
  let pageCount = 0;
  let requestCount = 0;
  let offset = 0;
  let fetchedCount = 0;
  let duplicateCount = 0;
  let invalidCount = 0;
  let sourceReportedTotal: number | null = null;
  let failureReason: string | null = null;
  let detailFailureCount = 0;
  let lastRequestAt = 0;

  try {
    while (pageCount < maxPages && requestCount < maxRequests) {
      if (requestCount > 0 && intervalMs > 0) {
        await sleep(Math.max(0, intervalMs - (Date.now() - lastRequestAt)));
      }
      lastRequestAt = Date.now();
      requestCount += 1;
      const response = await fetcher(listEndpoint, {
        method: 'POST',
        headers: {
          accept: 'application/json',
          'content-type': 'application/json',
          origin: 'https://app.mokahr.com',
          referer: config.entryUrl,
          'use-http-status': '0',
          'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        },
        body: JSON.stringify({
          orgId: config.orgId,
          siteId: config.siteId,
          limit: pageSize,
          offset,
          needStat: true,
          site: config.siteType,
          locale: 'zh-CN',
        }),
        redirect: 'error',
        signal: AbortSignal.timeout(timeoutMs),
      });
      if ([401, 403, 429].includes(response.status)) throw new CollectorHttpError(`restricted_http_${response.status}`, response.status);
      if (!response.ok) throw new CollectorHttpError(`http_${response.status}`, response.status);
      const responseText = await response.text();
      if (Buffer.byteLength(responseText, 'utf8') > maxResponseBytes) throw new CollectorHttpError('response_too_large', response.status);
      let envelope: unknown;
      try {
        envelope = JSON.parse(responseText);
      } catch {
        throw new CollectorHttpError('invalid_json', response.status);
      }
      const decoded = decryptMokaBody(envelope, decryptionIv);
      const rawCode = decoded && typeof decoded === 'object' && 'code' in decoded ? (decoded as { code?: unknown }).code : undefined;
      if (rawCode !== 0 && rawCode !== 200) throw new CollectorHttpError(`moka_api_code_${String(rawCode ?? 'missing')}`, response.status);
      const page = MokaPageSchema.parse(decoded);
      pageCount += 1;
      pageHashes.push(hashJson(page));
      const pageTotal = page.data.jobStats?.total;
      if (pageTotal !== null && pageTotal !== undefined) {
        if (sourceReportedTotal === null) sourceReportedTotal = pageTotal;
        else if (sourceReportedTotal !== pageTotal) issues.push('source_total_changed_during_scan');
      }
      const rows = page.data.jobs;
      fetchedCount += rows.length;
      for (const row of rows) {
        const fact = normalizeMokaJob(row, config);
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
      }
      offset += pageSize;
      if (rows.length === 0 || rows.length < pageSize) break;
      if (sourceReportedTotal !== null && offset >= sourceReportedTotal) break;
      if (sourceReportedTotal !== null && seenIds.size + invalidCount + duplicateCount >= sourceReportedTotal) break;
    }
    if (options.fetchDetails) {
      const detailIntervalMs = options.detailIntervalMs ?? intervalMs;
      const maxDetailRequests = options.maxDetailRequests ?? 1_000;
      let detailRequests = 0;
      for (const [index, job] of jobs.entries()) {
        if (job.description && job.requirements) continue;
        if (detailRequests >= maxDetailRequests) {
          issues.push('detail_request_budget_exhausted');
          break;
        }
        if (requestCount > 0 && detailIntervalMs > 0) {
          await sleep(Math.max(0, detailIntervalMs - (Date.now() - lastRequestAt)));
        }
        lastRequestAt = Date.now();
        requestCount += 1;
        detailRequests += 1;
        try {
          const response = await fetcher(detailEndpoint, {
            method: 'POST',
            headers: {
              accept: 'application/json',
              'content-type': 'application/json',
              origin: 'https://app.mokahr.com',
              referer: config.entryUrl,
              'use-http-status': '0',
              'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
            },
            body: JSON.stringify({ orgId: config.orgId, jobId: job.source_job_id, siteId: config.siteId, locale: 'zh-CN' }),
            redirect: 'error',
            signal: AbortSignal.timeout(timeoutMs),
          });
          if ([401, 403, 429].includes(response.status)) throw new CollectorHttpError(`detail_restricted_http_${response.status}`, response.status);
          if (!response.ok) throw new CollectorHttpError(`detail_http_${response.status}`, response.status);
          const detailText = await response.text();
          if (Buffer.byteLength(detailText, 'utf8') > maxResponseBytes) throw new CollectorHttpError('detail_response_too_large', response.status);
          const detailEnvelope = JSON.parse(detailText);
          const decodedDetail = decryptMokaBody(detailEnvelope, decryptionIv);
          if (!decodedDetail || typeof decodedDetail !== 'object' || ('code' in decodedDetail && (decodedDetail as { code?: unknown }).code !== 0 && (decodedDetail as { code?: unknown }).code !== 200)) {
            throw new CollectorHttpError('detail_response_code_invalid', response.status);
          }
          const detailPage = MokaDetailSchema.parse(decodedDetail);
          const enriched = normalizeMokaJob(detailPage.data, config);
          if (!enriched || enriched.source_job_id !== job.source_job_id) throw new CollectorHttpError('detail_schema_or_id_mismatch', response.status);
          jobs[index] = enriched;
        } catch (error) {
          detailFailureCount += 1;
          const reason = error instanceof z.ZodError ? 'detail_schema_changed' : error instanceof CollectorHttpError && error.reason === 'response_decryption_failed'
            ? 'detail_response_decryption_failed'
            : collectorErrorReason(error);
          issues.push(reason);
          if (/restricted|timeout|budget/.test(reason)) break;
        }
      }
      if (detailFailureCount > 0) pageHashes.push(`detail_failures:${detailFailureCount}`);
    }
    if (sourceReportedTotal !== null && pageCount < maxPages && requestCount < maxRequests) {
      const fetchedReconciled = seenIds.size + invalidCount + duplicateCount;
      if (fetchedReconciled < sourceReportedTotal && offset < sourceReportedTotal) issues.push('source_total_unreconciled');
    }
    if (pageCount >= maxPages && sourceReportedTotal !== null && offset < sourceReportedTotal) issues.push('max_pages_reached_before_reconciliation');
    if (requestCount >= maxRequests && sourceReportedTotal !== null && offset < sourceReportedTotal) issues.push('max_requests_reached_before_reconciliation');
  } catch (error) {
    failureReason = error instanceof z.ZodError ? 'response_schema_changed' : collectorErrorReason(error);
    issues.push(failureReason);
  }

  if (sourceReportedTotal === null && failureReason === null && invalidCount === 0) sourceReportedTotal = seenIds.size;
  const complete = failureReason === null
    && issues.length === 0
    && sourceReportedTotal !== null
    && seenIds.size === sourceReportedTotal
    && invalidCount === 0;
  const status = complete ? 'complete' : jobs.length > 0 ? 'partial' : 'blocked';
  return {
    source: mokaSource(config),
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
      response_sha256: pageHashes.length
        ? createHash('sha256').update(pageHashes.join('\n'), 'utf8').digest('hex')
        : null,
      failure_reason: failureReason,
      issues: [...new Set(issues)].sort(),
    },
    jobs: jobs.sort((left, right) => left.source_job_id.localeCompare(right.source_job_id)),
  };
}
