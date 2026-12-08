/** Tupu360 招聘门户匿名采集器：读取 HTML 列表、按 offset 翻页并可选补抓详情。 */
import { createHash } from 'node:crypto';
import type { JobFact, JobSnapshot, JobSource } from '../model/contracts.ts';
import { createSourceId } from '../sources/url.ts';
import { CollectorHttpError, collectorErrorReason } from './http.ts';

export interface Tupu360CollectorOptions {
  pageSize?: number;
  maxPages?: number;
  maxRequests?: number;
  intervalMs?: number;
  timeoutMs?: number;
  maxResponseBytes?: number;
  fetcher?: typeof fetch;
  now?: () => Date;
  sleep?: (milliseconds: number) => Promise<void>;
  fetchDetails?: boolean;
  detailIntervalMs?: number;
  maxDetailRequests?: number;
}

export interface Tupu360SourceConfig {
  companyName: string;
  entryUrl: string;
  tenantId?: string | null;
  listEndpoint: string;
  recruitmentType?: JobFact['recruitment_type'];
  scope: JobSource['scope'];
  attributionStatus?: JobSource['attribution_status'];
  autoRefreshEligible?: boolean;
  refreshReasonCodes?: string[];
}

interface Tupu360Detail {
  sourceJobId: string;
  title: string;
  status: string | null;
  description: string;
  requirements: string;
}

function decodeHtml(value: string): string {
  return value
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_match, code: string) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_match, code: string) => String.fromCodePoint(Number.parseInt(code, 16)));
}

function htmlToText(value: string): string {
  return decodeHtml(
    value
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<li[^>]*>/gi, '- ')
      .replace(/<\/(?:p|li|div|h[1-6]|ul|ol)>/gi, '\n')
      .replace(/<[^>]+>/g, ''),
  )
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function text(value: string | null | undefined): string {
  return typeof value === 'string' ? value.replace(/\r/g, '').trim() : '';
}

function sourceDate(value: string | null | undefined): string | null {
  const normalized = text(value);
  if (!normalized) return null;
  const date = new Date(`${normalized}T00:00:00+08:00`);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function recruitmentType(value: string, fallback: JobFact['recruitment_type'] | undefined): JobFact['recruitment_type'] {
  if (/CAMPUS/i.test(value)) return 'campus';
  if (/INTERN/i.test(value)) return 'internship';
  if (/SOCIAL/i.test(value)) return 'social';
  return fallback ?? 'unknown';
}

function tenantPath(entryUrl: string): string {
  const match = new URL(entryUrl).pathname.match(/^\/([^/]+)\//);
  return match?.[1] ?? '';
}

function detailUrl(config: Tupu360SourceConfig, sourceJobId: string, itemRecruitment: string): string {
  const entry = new URL(config.entryUrl);
  const tenant = tenantPath(config.entryUrl);
  const url = new URL(`/${tenant}/position/detail`, entry.origin);
  url.searchParams.set('positionId', sourceJobId);
  url.searchParams.set('recruitmentType', itemRecruitment || toRecruitmentToken(config.recruitmentType));
  url.searchParams.set('currentLang', 'zh_CN');
  return url.toString();
}

function toRecruitmentToken(value: JobFact['recruitment_type'] | undefined): string {
  if (value === 'campus') return 'CAMPUSRECRUITMENT';
  if (value === 'social') return 'SOCIALRECRUITMENT';
  if (value === 'internship') return 'INTERNSHIPRECRUITMENT';
  return '';
}

function parseTotal(html: string): number | null {
  const positionCount = html.match(/positionCount="(\d+)"/i)?.[1];
  if (positionCount) return Number(positionCount);
  const chineseCount = html.match(/共\s*(\d+)\s*个职位/)?.[1];
  if (chineseCount) return Number(chineseCount);
  return null;
}

/** 解析 Tupu360 列表 HTML；只提取列表公开展示字段，不拼造 JD。 */
export function parseTupu360ListHtml(html: string, config: Tupu360SourceConfig): JobFact[] {
  const starts = [...html.matchAll(/<div\s+class="position-item(?:\s[^"]*)?"[^>]*>/gi)];
  const jobs: JobFact[] = [];
  const seen = new Set<string>();
  for (const [index, match] of starts.entries()) {
    const start = match.index ?? 0;
    const end = starts[index + 1]?.index ?? html.length;
    const openingTag = match[0];
    const block = html.slice(start, end);
    const sourceJobId = openingTag.match(/\bpid="([^"]+)"/i)?.[1] ?? '';
    const itemRecruitment = decodeHtml(openingTag.match(/\brecruitment="([^"]+)"/i)?.[1] ?? '');
    const title = htmlToText(block.match(/<h4[^>]*class="title"[^>]*>[\s\S]*?<span[^>]*class="txt"[^>]*>([\s\S]*?)<\/span>/i)?.[1] ?? '');
    if (!sourceJobId || !title || seen.has(sourceJobId)) continue;
    seen.add(sourceJobId);

    const location = htmlToText(block.match(/工作城市[：:]\s*([^<]+)/i)?.[1] ?? '');
    const postedDate = block.match(/发布于\s*:\s*([0-9]{4}-[0-9]{2}-[0-9]{2})/i)?.[1];
    const detail = detailUrl(config, sourceJobId, itemRecruitment);
    jobs.push({
      source_job_id: sourceJobId,
      title,
      recruitment_type: recruitmentType(itemRecruitment, config.recruitmentType),
      batch: null,
      locations: location ? [location] : [],
      department: null,
      job_family: null,
      description: '',
      requirements: '',
      detail_url: detail,
      apply_url: detail,
      posted_at: sourceDate(postedDate),
      expires_at: null,
    });
  }
  return jobs;
}

function hiddenInput(html: string, id: string): string | null {
  const value = html.match(new RegExp(`<input[^>]*id="${id}"[^>]*value="([^"]*)"`, 'i'))?.[1];
  return value === undefined ? null : decodeHtml(value).trim();
}

function splitDescription(value: string): { description: string; requirements: string } {
  const requirementHeading = /(?:^|\n)\s*(?:任职要求|岗位要求|职位要求|我如何才能胜任[？?]?|基本需求|你的背景|我们希望|我们期待|Who are we looking for[？?]?|Who you are[？?]?|What you bring[？?]?|Your Qualifications?|Your Requirements?|Your Profile|Your Background|Qualifications?|Other Requirements?|Requirements?|What do I need to qualify(?: for this job)?[？?]?|What You(?:'|’)ll Need|What We(?:'|’)re Looking For)\s*:?\s*/i;
  const match = requirementHeading.exec(value);
  if (!match || match.index === 0) return { description: value, requirements: match ? value.slice(match.index + match[0].length).trim() : '' };
  const requirements = value.slice(match.index + match[0].length);
  const benefitsHeading = /(?:^|\n)\s*(?:更多福利解锁|福利待遇|薪酬福利|What else to know[？?]?|Why Choose Us[？?]?|What We Offer|Benefits)\s*:?\s*/i.exec(requirements);
  return {
    description: value.slice(0, match.index).trim(),
    requirements: (benefitsHeading ? requirements.slice(0, benefitsHeading.index) : requirements).trim(),
  };
}

/** 解析 Tupu360 详情页，返回与列表岗位 ID 对齐的 JD 文本。 */
export function parseTupu360DetailHtml(html: string): Tupu360Detail | null {
  const sourceJobId = hiddenInput(html, 'positionId');
  const title = hiddenInput(html, 'positionName');
  if (!sourceJobId || !title) return null;
  const descriptionStart = html.search(/<div[^>]*class="position-description[^"]*"[^>]*>/i);
  const descriptionBody = descriptionStart >= 0 ? html.slice(descriptionStart).replace(/^<div[^>]*>/i, '') : '';
  const scriptIndex = descriptionBody.search(/<script\b/i);
  const fullText = htmlToText(scriptIndex >= 0 ? descriptionBody.slice(0, scriptIndex) : descriptionBody);
  const split = splitDescription(fullText);
  return {
    sourceJobId,
    title,
    status: hiddenInput(html, 'positionStatus'),
    description: split.description,
    requirements: split.requirements,
  };
}

/** 生成 Tupu360 来源定义；公司归属仍需官网反链或官方公告验证。 */
export function tupu360Source(config: Tupu360SourceConfig): JobSource {
  return {
    source_id: createSourceId(config.entryUrl),
    company_name: config.companyName,
    platform_family: 'other_ats',
    entry_url: config.entryUrl,
    tenant_id: config.tenantId ?? tenantPath(config.entryUrl) ?? null,
    attribution_status: config.attributionStatus ?? 'unverified',
    scope: config.scope,
    refresh_policy: {
      auto_refresh_eligible: config.autoRefreshEligible ?? false,
      reason_codes: config.refreshReasonCodes ?? ['official_attribution_pending'],
    },
  };
}

function hash(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

/** 读取 Tupu360 公开列表并用 offset/max 翻页，按岗位 ID 去重后对账总数。 */
export async function collectTupu360Snapshot(config: Tupu360SourceConfig, options: Tupu360CollectorOptions = {}): Promise<JobSnapshot> {
  const pageSize = Math.max(1, options.pageSize ?? 10);
  const maxPages = Math.max(1, options.maxPages ?? 100);
  const maxRequests = Math.max(1, options.maxRequests ?? 120);
  const intervalMs = options.intervalMs ?? 500;
  const timeoutMs = options.timeoutMs ?? 20_000;
  const maxResponseBytes = options.maxResponseBytes ?? 12_000_000;
  const fetcher = options.fetcher ?? fetch;
  const now = options.now ?? (() => new Date());
  const sleep = options.sleep ?? ((milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds)));

  const startedAt = now().toISOString();
  const jobs: JobFact[] = [];
  const seenIds = new Set<string>();
  const responseHashes: string[] = [];
  const issues: string[] = [];
  let sourceReportedTotal: number | null = null;
  let pageCount = 0;
  let requestCount = 0;
  let fetchedCount = 0;
  let duplicateCount = 0;
  let invalidCount = 0;
  let detailFailureCount = 0;
  let failureReason: string | null = null;
  let lastRequestAt = 0;
  const headers = {
    accept: 'text/html, application/xhtml+xml',
    'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36',
  };

  async function requestHtml(url: string, method: 'GET' | 'POST', body?: URLSearchParams): Promise<string> {
    if (requestCount > 0 && intervalMs > 0) await sleep(Math.max(0, intervalMs - (Date.now() - lastRequestAt)));
    lastRequestAt = Date.now();
    requestCount += 1;
    const response = await fetcher(url, {
      method,
      headers:
        method === 'POST'
          ? { ...headers, accept: 'text/html, */*; q=0.01', 'content-type': 'application/x-www-form-urlencoded; charset=UTF-8', 'x-requested-with': 'XMLHttpRequest' }
          : headers,
      body: body?.toString(),
      redirect: 'error',
      signal: AbortSignal.timeout(timeoutMs),
    });
    if ([401, 403, 429].includes(response.status)) throw new CollectorHttpError(`restricted_http_${response.status}`, response.status);
    if (!response.ok) throw new CollectorHttpError(`http_${response.status}`, response.status);
    const responseBody = await response.text();
    if (Buffer.byteLength(responseBody, 'utf8') > maxResponseBytes) throw new CollectorHttpError('response_too_large', response.status);
    responseHashes.push(hash(responseBody));
    return responseBody;
  }

  try {
    const entryHtml = await requestHtml(config.entryUrl, 'GET');
    sourceReportedTotal = parseTotal(entryHtml);
    if (sourceReportedTotal === null) throw new CollectorHttpError('list_total_not_found', 200);

    let offset = 0;
    while (pageCount < maxPages && requestCount < maxRequests && seenIds.size < sourceReportedTotal) {
      const params = new URLSearchParams({ offset: String(offset), max: String(pageSize) });
      if (config.recruitmentType) params.set('recruitmentType', toRecruitmentToken(config.recruitmentType));
      const html = await requestHtml(config.listEndpoint, 'POST', params);
      pageCount += 1;
      const pageJobs = parseTupu360ListHtml(html, config);
      fetchedCount += pageJobs.length;
      let added = 0;
      for (const job of pageJobs) {
        if (seenIds.has(job.source_job_id)) {
          duplicateCount += 1;
          continue;
        }
        seenIds.add(job.source_job_id);
        jobs.push(job);
        added += 1;
      }
      if (pageJobs.length === 0) {
        issues.push('empty_page_before_source_total_reconciled');
        break;
      }
      if (added === 0) {
        issues.push('repeated_page_without_new_jobs');
        break;
      }
      offset += pageSize;
    }
    if ((pageCount >= maxPages || requestCount >= maxRequests) && seenIds.size < sourceReportedTotal) {
      issues.push('request_budget_reached_before_reconciliation');
    }

    if (options.fetchDetails) {
      const detailIntervalMs = options.detailIntervalMs ?? intervalMs;
      const maxDetailRequests = options.maxDetailRequests ?? 10_000;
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
          const response = await fetcher(job.detail_url!, { headers, redirect: 'error', signal: AbortSignal.timeout(timeoutMs) });
          if ([401, 403, 429].includes(response.status)) throw new CollectorHttpError(`detail_restricted_http_${response.status}`, response.status);
          if (!response.ok) throw new CollectorHttpError(`detail_http_${response.status}`, response.status);
          const html = await response.text();
          if (Buffer.byteLength(html, 'utf8') > maxResponseBytes) throw new CollectorHttpError('detail_response_too_large', response.status);
          responseHashes.push(hash(html));
          const detail = parseTupu360DetailHtml(html);
          if (!detail || detail.sourceJobId !== job.source_job_id) throw new CollectorHttpError('detail_schema_or_id_mismatch', response.status);
          jobs[index] = {
            ...job,
            title: detail.title || job.title,
            description: detail.description,
            requirements: detail.requirements,
          };
        } catch (error) {
          detailFailureCount += 1;
          const reason = collectorErrorReason(error);
          issues.push(reason);
          if (/restricted|timeout|budget/.test(reason)) break;
        }
      }
    }
  } catch (error) {
    failureReason = collectorErrorReason(error);
    issues.push(failureReason);
  }

  const complete =
    failureReason === null &&
    sourceReportedTotal !== null &&
    seenIds.size === sourceReportedTotal &&
    invalidCount === 0 &&
    detailFailureCount === 0 &&
    issues.length === 0;
  const sortedJobs = jobs.sort((left, right) => left.source_job_id.localeCompare(right.source_job_id));
  return {
    source: tupu360Source(config),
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
      response_sha256: responseHashes.length ? hash(responseHashes.join('\n')) : null,
      failure_reason: failureReason,
      issues: [...new Set(issues)].sort(),
    },
    jobs: sortedJobs,
  };
}
