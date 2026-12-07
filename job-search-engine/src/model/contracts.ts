/** 岗位索引的持久化契约：来源、岗位、版本、扫描观测和搜索文档。 */
import { z } from 'zod';

const timestamp = z.string().refine((value) => {
  const pattern = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2})$/;
  return pattern.test(value) && Number.isFinite(Date.parse(value));
}, 'must be an RFC3339 timestamp with timezone');

const httpUrl = z.string().min(1).max(8192).refine((value) => {
  try {
    const url = new URL(value);
    return (url.protocol === 'http:' || url.protocol === 'https:') && !url.username && !url.password;
  } catch {
    return false;
  }
}, 'must be a safe absolute http(s) URL');

const nullableText = z.string().nullable();
const uniqueStrings = z.array(z.string().trim().min(1)).superRefine((values, context) => {
  if (new Set(values).size !== values.length) {
    context.addIssue({ code: 'custom', message: 'array values must be unique' });
  }
});

export const recruitmentTypeValues = ['campus', 'social', 'internship', 'unknown'] as const;
export const lifecycleStatusValues = ['active', 'pending_review', 'expired', 'removed', 'unknown'] as const;
export const jdStatusValues = ['complete', 'partial', 'missing'] as const;
export const scanStatusValues = ['complete', 'partial', 'blocked'] as const;

export const JobSourceSchema = z
  .object({
    source_id: z.string().regex(/^src_[a-f0-9]{64}$/),
    company_name: z.string().trim().min(1),
    platform_family: z.enum(['self_hosted', 'moka', 'beisen', 'dayee', 'feishu_atsx', 'workday', 'other_ats']),
    entry_url: httpUrl,
    tenant_id: nullableText,
    attribution_status: z.enum(['verified_official', 'verified_authorized_ats', 'unverified', 'conflict']),
    scope: z
      .object({
        recruitment_types: z.array(z.enum(recruitmentTypeValues)),
        batches: uniqueStrings,
        description: z.string().trim().min(1),
      })
      .strict(),
    refresh_policy: z
      .object({
        auto_refresh_eligible: z.boolean(),
        reason_codes: uniqueStrings,
      })
      .strict(),
  })
  .strict();

export const JobFactSchema = z
  .object({
    source_job_id: z.string().trim().min(1),
    title: z.string().trim().min(1),
    recruitment_type: z.enum(recruitmentTypeValues),
    batch: nullableText,
    locations: uniqueStrings,
    department: nullableText,
    job_family: nullableText,
    description: z.string(),
    requirements: z.string(),
    detail_url: httpUrl.nullable(),
    apply_url: httpUrl.nullable(),
    posted_at: timestamp.nullable(),
    expires_at: timestamp.nullable(),
  })
  .strict();

export const JobPostingSchema = z
  .object({
    posting_id: z.string().regex(/^job_[a-f0-9]{64}$/),
    source_id: z.string().regex(/^src_[a-f0-9]{64}$/),
    source_job_id: z.string().trim().min(1),
    current_version_id: z.string().regex(/^ver_[a-f0-9]{64}$/),
    first_seen_at: timestamp,
    last_seen_at: timestamp,
    lifecycle_status: z.enum(lifecycleStatusValues),
    consecutive_complete_misses: z.number().int().nonnegative(),
    last_complete_scan_id: z.string().nullable(),
  })
  .strict();

export const JobVersionSchema = z
  .object({
    version_id: z.string().regex(/^ver_[a-f0-9]{64}$/),
    posting_id: z.string().regex(/^job_[a-f0-9]{64}$/),
    version_number: z.number().int().positive(),
    captured_at: timestamp,
    content_hash: z.string().length(64),
    fact: JobFactSchema,
  })
  .strict();

export const SourceObservationSchema = z
  .object({
    observation_id: z.string().regex(/^obs_[a-f0-9]{64}$/),
    source_id: z.string().regex(/^src_[a-f0-9]{64}$/),
    started_at: timestamp,
    finished_at: timestamp,
    scan_status: z.enum(scanStatusValues),
    source_reported_total: z.number().int().nonnegative().nullable(),
    fetched_count: z.number().int().nonnegative(),
    unique_count: z.number().int().nonnegative(),
    duplicate_count: z.number().int().nonnegative(),
    invalid_count: z.number().int().nonnegative(),
    page_count: z.number().int().nonnegative(),
    request_count: z.number().int().nonnegative(),
    response_sha256: z.string().length(64).nullable(),
    failure_reason: z.string().nullable(),
    issues: uniqueStrings,
    added_count: z.number().int().nonnegative(),
    changed_count: z.number().int().nonnegative(),
    unchanged_count: z.number().int().nonnegative(),
    absent_count: z.number().int().nonnegative(),
  })
  .strict()
  .superRefine((observation, context) => {
    if (observation.fetched_count !== observation.unique_count + observation.duplicate_count + observation.invalid_count) {
      context.addIssue({ code: 'custom', path: ['fetched_count'], message: 'fetched_count must equal unique + duplicate + invalid counts' });
    }
    if (observation.unique_count !== observation.added_count + observation.changed_count + observation.unchanged_count) {
      context.addIssue({ code: 'custom', path: ['unique_count'], message: 'unique_count must equal added + changed + unchanged counts' });
    }
  });

export const SearchDocumentSchema = z
  .object({
    document_id: z.string().regex(/^job_[a-f0-9]{64}$/),
    posting_id: z.string().regex(/^job_[a-f0-9]{64}$/),
    version_id: z.string().regex(/^ver_[a-f0-9]{64}$/),
    source_id: z.string().regex(/^src_[a-f0-9]{64}$/),
    company_name: z.string().trim().min(1),
    title: z.string().trim().min(1),
    locations: uniqueStrings,
    recruitment_type: z.enum(recruitmentTypeValues),
    batch: nullableText,
    department: nullableText,
    job_family: nullableText,
    jd_status: z.enum(jdStatusValues),
    lifecycle_status: z.enum(lifecycleStatusValues),
    updated_at: timestamp,
    search_text: z.string().trim().min(1),
  })
  .strict();

export const JobSnapshotSchema = z
  .object({
    source: JobSourceSchema,
    started_at: timestamp,
    collected_at: timestamp,
    scan: z
      .object({
        status: z.enum(scanStatusValues),
        source_reported_total: z.number().int().nonnegative().nullable(),
        fetched_count: z.number().int().nonnegative(),
        unique_count: z.number().int().nonnegative(),
        duplicate_count: z.number().int().nonnegative(),
        invalid_count: z.number().int().nonnegative(),
        page_count: z.number().int().nonnegative(),
        request_count: z.number().int().nonnegative(),
        response_sha256: z.string().length(64).nullable(),
        failure_reason: z.string().nullable(),
        issues: uniqueStrings,
      })
      .strict(),
    jobs: z.array(JobFactSchema),
  })
  .strict()
  .superRefine((snapshot, context) => {
    const ids = snapshot.jobs.map((job) => job.source_job_id);
    if (new Set(ids).size !== ids.length) {
      context.addIssue({ code: 'custom', path: ['jobs'], message: 'source_job_id must be unique' });
    }
    if (snapshot.scan.unique_count !== snapshot.jobs.length) {
      context.addIssue({ code: 'custom', path: ['scan', 'unique_count'], message: 'unique_count must equal jobs.length' });
    }
    if (snapshot.scan.fetched_count !== snapshot.scan.unique_count + snapshot.scan.duplicate_count + snapshot.scan.invalid_count) {
      context.addIssue({ code: 'custom', path: ['scan', 'fetched_count'], message: 'fetched_count must equal unique + duplicate + invalid counts' });
    }
    if (
      snapshot.scan.status === 'complete' &&
      (snapshot.scan.source_reported_total === null ||
        snapshot.scan.unique_count !== snapshot.scan.source_reported_total ||
        snapshot.scan.invalid_count !== 0 ||
        snapshot.scan.failure_reason !== null ||
        snapshot.scan.issues.length !== 0)
    ) {
      context.addIssue({ code: 'custom', path: ['scan', 'status'], message: 'complete scan must reconcile with source total without failures' });
    }
    if (snapshot.scan.status === 'blocked' && snapshot.jobs.length > 0) {
      context.addIssue({ code: 'custom', path: ['jobs'], message: 'blocked scan cannot contain accepted jobs' });
    }
  });

export const JobIndexSchema = z
  .object({
    schema_version: z.literal('job-index.v1'),
    updated_at: timestamp,
    sources: z.array(JobSourceSchema),
    postings: z.array(JobPostingSchema),
    versions: z.array(JobVersionSchema),
    observations: z.array(SourceObservationSchema),
    search_documents: z.array(SearchDocumentSchema),
  })
  .strict()
  .superRefine((index, context) => {
    const sourceIds = new Set<string>();
    const postingIds = new Set<string>();
    const postingKeys = new Set<string>();
    const versionIds = new Set<string>();
    const observationIds = new Set<string>();
    const versionById = new Map(index.versions.map((version) => [version.version_id, version]));
    const postingById = new Map(index.postings.map((posting) => [posting.posting_id, posting]));

    for (const [position, source] of index.sources.entries()) {
      if (sourceIds.has(source.source_id)) context.addIssue({ code: 'custom', path: ['sources', position, 'source_id'], message: 'duplicate source_id' });
      sourceIds.add(source.source_id);
    }
    for (const [position, posting] of index.postings.entries()) {
      if (postingIds.has(posting.posting_id)) context.addIssue({ code: 'custom', path: ['postings', position, 'posting_id'], message: 'duplicate posting_id' });
      postingIds.add(posting.posting_id);
      const postingKey = `${posting.source_id}\0${posting.source_job_id}`;
      if (postingKeys.has(postingKey)) context.addIssue({ code: 'custom', path: ['postings', position, 'source_job_id'], message: 'duplicate source_job_id for source' });
      postingKeys.add(postingKey);
      if (!sourceIds.has(posting.source_id)) context.addIssue({ code: 'custom', path: ['postings', position, 'source_id'], message: 'posting source does not exist' });
      const currentVersion = versionById.get(posting.current_version_id);
      if (!currentVersion || currentVersion.posting_id !== posting.posting_id) {
        context.addIssue({ code: 'custom', path: ['postings', position, 'current_version_id'], message: 'current version does not belong to posting' });
      } else if (currentVersion.fact.source_job_id !== posting.source_job_id) {
        context.addIssue({ code: 'custom', path: ['postings', position, 'source_job_id'], message: 'current version source_job_id mismatch' });
      }
    }
    for (const [position, version] of index.versions.entries()) {
      if (versionIds.has(version.version_id)) context.addIssue({ code: 'custom', path: ['versions', position, 'version_id'], message: 'duplicate version_id' });
      versionIds.add(version.version_id);
      if (!postingById.has(version.posting_id)) context.addIssue({ code: 'custom', path: ['versions', position, 'posting_id'], message: 'version posting does not exist' });
    }
    for (const [position, observation] of index.observations.entries()) {
      if (observationIds.has(observation.observation_id)) context.addIssue({ code: 'custom', path: ['observations', position, 'observation_id'], message: 'duplicate observation_id' });
      observationIds.add(observation.observation_id);
      if (!sourceIds.has(observation.source_id)) context.addIssue({ code: 'custom', path: ['observations', position, 'source_id'], message: 'observation source does not exist' });
    }

    const documentIds = new Set<string>();
    for (const [position, document] of index.search_documents.entries()) {
      if (documentIds.has(document.document_id)) context.addIssue({ code: 'custom', path: ['search_documents', position, 'document_id'], message: 'duplicate document_id' });
      documentIds.add(document.document_id);
      const posting = postingById.get(document.posting_id);
      if (!posting) context.addIssue({ code: 'custom', path: ['search_documents', position, 'posting_id'], message: 'document posting does not exist' });
      else if (posting.current_version_id !== document.version_id) context.addIssue({ code: 'custom', path: ['search_documents', position, 'version_id'], message: 'document version is not current' });
      if (!versionById.has(document.version_id)) context.addIssue({ code: 'custom', path: ['search_documents', position, 'version_id'], message: 'document version does not exist' });
      if (!sourceIds.has(document.source_id)) context.addIssue({ code: 'custom', path: ['search_documents', position, 'source_id'], message: 'document source does not exist' });
    }
    for (const [position, posting] of index.postings.entries()) {
      if (!documentIds.has(posting.posting_id)) context.addIssue({ code: 'custom', path: ['postings', position, 'posting_id'], message: 'posting has no search document' });
    }
  });

export type JobSource = z.infer<typeof JobSourceSchema>;
export type JobFact = z.infer<typeof JobFactSchema>;
export type JobPosting = z.infer<typeof JobPostingSchema>;
export type JobVersion = z.infer<typeof JobVersionSchema>;
export type SourceObservation = z.infer<typeof SourceObservationSchema>;
export type SearchDocument = z.infer<typeof SearchDocumentSchema>;
export type JobSnapshot = z.infer<typeof JobSnapshotSchema>;
export type JobIndex = z.infer<typeof JobIndexSchema>;
