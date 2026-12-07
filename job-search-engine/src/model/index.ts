/** 岗位规范化、版本计算和快照入库的公共入口。 */
import { createHash } from 'node:crypto';
import {
  JobIndexSchema,
  JobSnapshotSchema,
  type JobFact,
  type JobIndex,
  type JobPosting,
  type JobSource,
  type JobSnapshot,
  type JobVersion,
  type SearchDocument,
} from './contracts.ts';

/** 生成稳定的 JSON 文本，数组顺序保留，对象键排序。 */
export function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`;
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableJson(record[key])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value);
}

export function sha256(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

export function jobContentHash(fact: JobFact): string {
  return sha256(stableJson(fact));
}

export function createPostingId(sourceId: string, sourceJobId: string): string {
  return `job_${sha256(`${sourceId}\0${sourceJobId}`)}`;
}

export function createVersionId(postingId: string, contentHash: string): string {
  return `ver_${sha256(`${postingId}\0${contentHash}`)}`;
}

export function createObservationId(sourceId: string, startedAt: string, jobIds: readonly string[]): string {
  return `obs_${sha256(`${sourceId}\0${startedAt}\0${[...jobIds].sort().join('\0')}`)}`;
}

export function emptyJobIndex(updatedAt = new Date().toISOString()): JobIndex {
  return JobIndexSchema.parse({
    schema_version: 'job-index.v1',
    updated_at: updatedAt,
    sources: [],
    postings: [],
    versions: [],
    observations: [],
    search_documents: [],
  });
}

function jdStatus(fact: JobFact): 'complete' | 'partial' | 'missing' {
  const hasDescription = Boolean(fact.description.trim());
  const hasRequirements = Boolean(fact.requirements.trim());
  if (hasDescription && hasRequirements) return 'complete';
  if (hasDescription || hasRequirements) return 'partial';
  return 'missing';
}

function buildSearchDocument(source: JobSource, version: JobVersion, lifecycleStatus: JobPosting['lifecycle_status']): SearchDocument {
  const fact = version.fact;
  const searchText = [
    source.company_name,
    fact.title,
    ...fact.locations,
    fact.batch ?? '',
    fact.department ?? '',
    fact.job_family ?? '',
    fact.description,
    fact.requirements,
  ]
    .filter((value) => value.trim())
    .join('\n')
    .normalize('NFKC')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

  return {
    document_id: version.posting_id,
    posting_id: version.posting_id,
    version_id: version.version_id,
    source_id: source.source_id,
    company_name: source.company_name,
    title: fact.title,
    locations: fact.locations,
    recruitment_type: fact.recruitment_type,
    batch: fact.batch,
    department: fact.department,
    job_family: fact.job_family,
    jd_status: jdStatus(fact),
    lifecycle_status: lifecycleStatus,
    updated_at: version.captured_at,
    search_text: searchText || fact.title,
  };
}

function sourceMatches(left: JobSource, right: JobSource): boolean {
  const { refresh_policy: leftPolicy, ...leftDefinition } = left;
  const { refresh_policy: rightPolicy, ...rightDefinition } = right;
  void leftPolicy;
  void rightPolicy;
  return stableJson(leftDefinition) === stableJson(rightDefinition);
}

export interface IngestSummary {
  observation_id: string;
  scan_status: JobSnapshot['scan']['status'];
  source_reported_total: number | null;
  unique_count: number;
  added_count: number;
  changed_count: number;
  unchanged_count: number;
  absent_count: number;
  pending_review_count: number;
  expired_count: number;
  version_count: number;
}

/** 将一个已校验的采集快照幂等写入岗位索引；部分扫描不会推进缺失生命周期。 */
export function ingestJobSnapshot(indexValue: unknown, snapshotValue: unknown): { index: JobIndex; summary: IngestSummary } {
  const index = structuredClone(JobIndexSchema.parse(indexValue));
  const snapshot = JobSnapshotSchema.parse(snapshotValue);
  const { source } = snapshot;

  const sourceIndex = index.sources.findIndex((item) => item.source_id === source.source_id);
  if (sourceIndex < 0) index.sources.push(source);
  else if (!sourceMatches(index.sources[sourceIndex]!, source)) {
    throw new Error(`source_definition_changed:${source.source_id}`);
  } else {
    index.sources[sourceIndex] = source;
  }

  let addedCount = 0;
  let changedCount = 0;
  let unchangedCount = 0;
  const seenIds = new Set<string>();

  for (const fact of snapshot.jobs) {
    seenIds.add(fact.source_job_id);
    const postingId = createPostingId(source.source_id, fact.source_job_id);
    const contentHash = jobContentHash(fact);
    const versionId = createVersionId(postingId, contentHash);
    const expired = fact.expires_at !== null && Date.parse(fact.expires_at) <= Date.parse(snapshot.collected_at);
    let posting = index.postings.find((item) => item.posting_id === postingId);

    if (!posting) {
      posting = {
        posting_id: postingId,
        source_id: source.source_id,
        source_job_id: fact.source_job_id,
        current_version_id: versionId,
        first_seen_at: snapshot.collected_at,
        last_seen_at: snapshot.collected_at,
        lifecycle_status: expired ? 'expired' : 'active',
        consecutive_complete_misses: 0,
        last_complete_scan_id: null,
      };
      index.postings.push(posting);
      index.versions.push({
        version_id: versionId,
        posting_id: postingId,
        version_number: 1,
        captured_at: snapshot.collected_at,
        content_hash: contentHash,
        fact,
      });
      addedCount += 1;
    } else {
      const currentVersion = index.versions.find((item) => item.version_id === posting!.current_version_id);
      if (!currentVersion) throw new Error(`current_version_missing:${posting.posting_id}`);
      if (currentVersion.content_hash !== contentHash) {
        const versionNumber = Math.max(...index.versions.filter((item) => item.posting_id === postingId).map((item) => item.version_number)) + 1;
        index.versions.push({
          version_id: versionId,
          posting_id: postingId,
          version_number: versionNumber,
          captured_at: snapshot.collected_at,
          content_hash: contentHash,
          fact,
        });
        posting.current_version_id = versionId;
        changedCount += 1;
      } else {
        unchangedCount += 1;
      }
      posting.last_seen_at = snapshot.collected_at;
      posting.lifecycle_status = expired ? 'expired' : 'active';
      posting.consecutive_complete_misses = 0;
    }
  }

  let absentCount = 0;
  let pendingReviewCount = 0;
  let expiredCount = 0;
  if (snapshot.scan.status === 'complete') {
    for (const posting of index.postings.filter((item) => item.source_id === source.source_id && !seenIds.has(item.source_job_id))) {
      absentCount += 1;
      const currentVersion = index.versions.find((item) => item.version_id === posting.current_version_id);
      if (!currentVersion) throw new Error(`current_version_missing:${posting.posting_id}`);
      const expired = currentVersion.fact.expires_at !== null && Date.parse(currentVersion.fact.expires_at) <= Date.parse(snapshot.collected_at);
      if (expired) {
        posting.lifecycle_status = 'expired';
        expiredCount += 1;
      } else {
        posting.consecutive_complete_misses += 1;
        if (posting.consecutive_complete_misses >= 2) {
          posting.lifecycle_status = 'pending_review';
          pendingReviewCount += 1;
        }
      }
    }
  }

  const observationId = createObservationId(
    source.source_id,
    snapshot.started_at,
    snapshot.jobs.map((job) => job.source_job_id),
  );
  if (snapshot.scan.status === 'complete') {
    for (const posting of index.postings.filter((item) => item.source_id === source.source_id && seenIds.has(item.source_job_id))) {
      posting.last_complete_scan_id = observationId;
    }
  }

  index.observations = index.observations.filter((item) => item.observation_id !== observationId);
  index.observations.push({
    observation_id: observationId,
    source_id: source.source_id,
    started_at: snapshot.started_at,
    finished_at: snapshot.collected_at,
    scan_status: snapshot.scan.status,
    source_reported_total: snapshot.scan.source_reported_total,
    fetched_count: snapshot.scan.fetched_count,
    unique_count: snapshot.scan.unique_count,
    duplicate_count: snapshot.scan.duplicate_count,
    invalid_count: snapshot.scan.invalid_count,
    page_count: snapshot.scan.page_count,
    request_count: snapshot.scan.request_count,
    response_sha256: snapshot.scan.response_sha256,
    failure_reason: snapshot.scan.failure_reason,
    issues: snapshot.scan.issues,
    added_count: addedCount,
    changed_count: changedCount,
    unchanged_count: unchangedCount,
    absent_count: absentCount,
  });

  index.search_documents = index.search_documents.filter((item) => item.source_id !== source.source_id);
  for (const posting of index.postings.filter((item) => item.source_id === source.source_id)) {
    const version = index.versions.find((item) => item.version_id === posting.current_version_id);
    if (!version) throw new Error(`current_version_missing:${posting.posting_id}`);
    index.search_documents.push(buildSearchDocument(source, version, posting.lifecycle_status));
  }

  index.updated_at = snapshot.collected_at;
  const parsedIndex = JobIndexSchema.parse(index);
  return {
    index: parsedIndex,
    summary: {
      observation_id: observationId,
      scan_status: snapshot.scan.status,
      source_reported_total: snapshot.scan.source_reported_total,
      unique_count: snapshot.scan.unique_count,
      added_count: addedCount,
      changed_count: changedCount,
      unchanged_count: unchangedCount,
      absent_count: absentCount,
      pending_review_count: pendingReviewCount,
      expired_count: expiredCount,
      version_count: parsedIndex.versions.filter((item) =>
        parsedIndex.postings.some((posting) => posting.source_id === source.source_id && posting.posting_id === item.posting_id),
      ).length,
    },
  };
}

export {
  JobIndexSchema,
  JobSnapshotSchema,
  type JobFact,
  type JobIndex,
  type JobPosting,
  type JobSource,
  type JobSnapshot,
  type JobVersion,
  type SearchDocument,
  type SourceObservation,
} from './contracts.ts';
