/** m1.official-source.v1 候选台账的严格运行时 Schema。 */
import { z } from 'zod';
import { canonicalizeEntryUrl, createSourceId } from './url';

const sourcePlatformFamilyValues = [
  'wechat_mp',
  'enterprise_self_hosted',
  'beisen_zhiye',
  'aggregator',
  'moka',
  'other',
  'government_public_site',
  '51job',
  'hotjob_dayee',
  'questionnaire_form',
  'feishu',
  'other_ats',
  'social_content_platform',
  'workday_weta_workatsea',
  'invalid_url',
] as const;

const sourcePageTypeValues = ['landing', 'list', 'detail', 'form', 'announcement', 'unknown'] as const;

export const platformFamilyValues = [
  'self_hosted',
  'moka',
  'beisen',
  'dayee',
  'feishu_atsx',
  'workday',
  'greenhouse',
  'lever',
  'other_ats',
  'aggregator',
  'wechat',
  'unknown',
] as const;

export const pageTypeValues = ['landing', 'list', 'detail', 'form', 'announcement', 'api_list', 'api_detail', 'challenge', 'unknown'] as const;
export const attributionStatusValues = ['verified_official', 'verified_authorized_ats', 'unverified', 'conflict', 'rejected'] as const;

const text = z.string().trim().min(1);
const nullableText = z.string().nullable();
const timestamp = z.string().refine((value) => {
  const pattern = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2})$/;
  return pattern.test(value) && Number.isFinite(Date.parse(value));
}, 'must be an RFC3339 timestamp with timezone');
const nullableTimestamp = timestamp.nullable();
const httpUrl = z.string().min(1).max(8192).refine((value) => {
  try {
    canonicalizeEntryUrl(value);
    return true;
  } catch {
    return false;
  }
}, 'must be a safe absolute http(s) URL');
const nullableHttpUrl = httpUrl.nullable();
const evidenceRef = z.string().trim().min(1).max(1000);
const reasonCode = z.string().regex(/^[a-z0-9_]+$/);
const counts = z.number().int().nonnegative();
const uniqueStrings = z.array(text).superRefine((values, context) => {
  if (new Set(values).size !== values.length) {
    context.addIssue({ code: 'custom', message: 'array values must be unique' });
  }
});
const uniqueRefs = z.array(evidenceRef).superRefine((values, context) => {
  if (new Set(values).size !== values.length) {
    context.addIssue({ code: 'custom', message: 'evidence refs must be unique' });
  }
});
const uniqueReasons = z.array(reasonCode).superRefine((values, context) => {
  if (new Set(values).size !== values.length) {
    context.addIssue({ code: 'custom', message: 'reason codes must be unique' });
  }
});

/** 校验 source-clusters.json 的 records[] 单项结构。 */
export const sourceClusterRecordSchema = z
  .object({
    record_id: text,
    company_cluster_id: text,
    company_name: text,
    normalized_company_name: text,
    company_name_variants: z.array(text),
    source_sites: z.array(text).min(1),
    source_snapshot_ids: z.array(text).min(1),
    source_record_ids: z.array(text).min(1),
    source_url_types: z.array(z.string()),
    apply_url: z.string(),
    announcement_url: z.string(),
    url_roles: z.array(z.enum(['announcement_url', 'apply_url'])).min(1),
    observation_count: z.number().int().positive(),
    role_observation_counts: z.record(z.string(), z.number().int().nonnegative()),
    normalized_url: text.max(8192),
    url_identity: z.string(),
    host: text,
    path_pattern: z.string(),
    platform_family: z.enum(sourcePlatformFamilyValues),
    platform_product: z.string(),
    page_type: z.enum(sourcePageTypeValues),
    confidence: z.number().min(0).max(1),
    classification_reason: z.string(),
    needs_review: z.boolean(),
    host_cluster_id: text,
    host_path_cluster_id: text,
    platform_family_cluster_id: text,
    page_type_cluster_id: text,
  })
  .strict()
  .superRefine((record, context) => {
    if (record.source_sites.length !== record.source_snapshot_ids.length) {
      context.addIssue({
        code: 'custom',
        path: ['source_snapshot_ids'],
        message: 'source_sites and source_snapshot_ids must have the same length',
      });
    }
  });

export type SourceClusterRecord = z.infer<typeof sourceClusterRecordSchema>;

const discoverySchema = z
  .object({
    discovery_id: z.string().regex(/^disc_[a-f0-9]{64}$/),
    kind: z.enum(['competitor_snapshot', 'company_official_site', 'official_announcement', 'social_aggregator', 'wechat_article', 'manual_input', 'search_result']),
    source_name: text,
    source_ref: z.string().nullable(),
    source_url: nullableHttpUrl,
    claimed_company_name: z.string().nullable(),
    claimed_entry_url: nullableHttpUrl,
    observed_at: timestamp,
  })
  .strict();

const companySchema = z
  .object({
    company_id: z.string().nullable(),
    canonical_name: nullableText,
    legal_entity: nullableText,
    aliases: uniqueStrings,
    identity_status: z.enum(['resolved', 'provisional', 'conflict', 'unknown']),
    evidence_refs: uniqueRefs,
  })
  .strict();

const platformSchema = z
  .object({
    family: z.enum(platformFamilyValues),
    tenant_id: z.string().nullable(),
    tenant_name: z.string().nullable(),
    tenant_status: z.enum(['identified', 'unresolved', 'not_applicable']),
    evidence_refs: uniqueRefs,
  })
  .strict();

const entrySchema = z
  .object({
    submitted_url: httpUrl,
    entry_url: httpUrl,
    final_url: nullableHttpUrl,
    allowed_hosts: z.array(z.string().regex(/^[a-z0-9.-]+$/)).min(1),
    allowed_path_prefixes: z.array(z.string()),
    page_type: z.enum(pageTypeValues),
    page_type_confidence: z.number().min(0).max(1),
    classification_status: z.enum(['classified', 'ambiguous', 'unclassified']),
    classification_evidence_refs: uniqueRefs.min(1),
  })
  .strict();

const scopeSchema = z
  .object({
    recruitment_types: z.array(z.enum(['campus', 'social', 'internship', 'summer_internship', 'daily_internship', 'mixed', 'unknown'])).min(1),
    batches: z.array(z.unknown()).max(0),
    evidence_refs: uniqueRefs,
  })
  .strict();

const attributionSchema = z
  .object({
    status: z.enum(attributionStatusValues),
    host_class: z.enum(['official_company_domain', 'authorized_ats_domain', 'social_aggregator_domain', 'wechat_domain', 'unknown']),
    methods: z.array(z.enum(['official_backlink', 'official_announcement', 'company_domain_record', 'ats_tenant_match'])),
    evidence_refs: uniqueRefs,
    verified_company_id: z.string().nullable(),
    verified_tenant_id: z.string().nullable(),
    verified_at: nullableTimestamp,
    expires_at: nullableTimestamp,
    reason_codes: uniqueReasons,
  })
  .strict();

const httpSchema = z
  .object({
    access_mode: z.enum(['anonymous_http', 'login_required', 'captcha_or_challenge', 'dynamic_signature_required', 'browser_runtime_required', 'forbidden', 'unknown']),
    transport: z.enum(['html', 'json', 'html_embedded_state', 'mixed', 'none', 'unknown']),
    capability: z.enum(['none', 'reachable_only', 'known_detail_only', 'list_discovery', 'list_and_detail']),
    capability_scope: z.enum(['none', 'sample', 'validated']),
    last_probe_at: nullableTimestamp,
    report_ids: uniqueStrings,
    reason_codes: uniqueReasons,
  })
  .strict();

const jdSchema = z
  .object({
    status: z.enum(['not_assessed', 'complete', 'partial', 'summary_only', 'unavailable', 'blocked']),
    assessment_scope: z.enum(['none', 'sample', 'validated']),
    sample_job_count: counts,
    complete_job_count: counts,
    partial_job_count: counts,
    summary_only_job_count: counts,
    unavailable_job_count: counts,
    blocked_job_count: counts,
    not_assessed_job_count: counts,
    last_observed_at: nullableTimestamp,
    report_ids: uniqueStrings,
  })
  .strict();

const lifecycleSchema = z
  .object({
    assessment_scope: z.enum(['none', 'sample', 'complete_scan']),
    active_count: counts,
    pending_review_count: counts,
    expired_count: counts,
    removed_count: counts,
    unknown_count: counts,
    not_assessed_count: counts,
    last_observed_at: nullableTimestamp,
    report_ids: uniqueStrings,
  })
  .strict();

export const sourceLedgerErrorSchema = z
  .object({
    code: reasonCode,
    severity: z.enum(['info', 'warning', 'blocking']),
    field_path: text,
    message: text.max(500),
    report_id: z.string().nullable(),
    occurred_at: timestamp,
  })
  .strict();

export type SourceLedgerError = z.infer<typeof sourceLedgerErrorSchema>;

const schedulingSchema = z
  .object({
    dispatch_eligibility: z.enum(['blocked', 'probe_only', 'm2_candidate', 'auto_eligible', 'paused', 'retired']),
    auto_refresh_eligible: z.literal(false),
    reason_codes: uniqueReasons,
    evaluated_at: timestamp,
    next_probe_after: nullableTimestamp,
  })
  .strict();

/** 严格候选台账记录；additionalProperties 固定为 false。 */
export const officialSourceCandidateSchema = z
  .object({
    schema_version: z.literal('m1.official-source.v1'),
    source_id: z.string().regex(/^src_[a-f0-9]{64}$/),
    revision: z.literal(1),
    created_at: timestamp,
    updated_at: timestamp,
    company: companySchema,
    platform: platformSchema,
    entry: entrySchema,
    scope: scopeSchema,
    discoveries: z.array(discoverySchema).min(1),
    attribution: attributionSchema,
    http: httpSchema,
    jd: jdSchema,
    lifecycle: lifecycleSchema,
    verification_status: z.literal('candidate'),
    last_verified_at: nullableTimestamp,
    latest_report_id: z.string().nullable(),
    errors: z.array(sourceLedgerErrorSchema),
    scheduling: schedulingSchema,
  })
  .strict()
  .superRefine((record, context) => {
    const issue = (path: Array<string | number>, message: string): void => {
      context.addIssue({ code: 'custom', path, message });
    };

    try {
      const expectedSourceId = createSourceId(record.entry.entry_url);
      if (record.source_id !== expectedSourceId) issue(['source_id'], 'source_id must hash the canonical entry_url');
      const hostname = new URL(record.entry.entry_url).hostname.toLowerCase();
      if (!record.entry.allowed_hosts.includes(hostname)) issue(['entry', 'allowed_hosts'], 'allowed_hosts must contain entry_url hostname');
    } catch {
      issue(['entry', 'entry_url'], 'entry_url must be canonicalizable');
    }

    if (Date.parse(record.updated_at) < Date.parse(record.created_at)) issue(['updated_at'], 'updated_at must not be earlier than created_at');
    if (record.http.capability !== 'none') issue(['http', 'capability'], 'candidate records must start with capability=none');
    if (record.http.capability_scope !== 'none') issue(['http', 'capability_scope'], 'candidate records must start with capability_scope=none');
    if (record.http.access_mode !== 'unknown') issue(['http', 'access_mode'], 'candidate records must not claim HTTP access before probing');
    if (record.http.transport !== 'none') issue(['http', 'transport'], 'candidate records must start with transport=none');
    if (record.http.last_probe_at !== null || record.http.report_ids.length > 0) issue(['http'], 'candidate records must not contain HTTP probe evidence');
    if (record.attribution.status === 'verified_official' || record.attribution.status === 'verified_authorized_ats') {
      issue(['attribution', 'status'], 'candidate conversion must not infer verified attribution');
    }
    if (record.attribution.methods.length > 0) issue(['attribution', 'methods'], 'unverified candidates must not have attribution methods');
    if (record.attribution.verified_company_id !== null || record.attribution.verified_tenant_id !== null || record.attribution.verified_at !== null) {
      issue(['attribution'], 'unverified candidates must not contain verified attribution fields');
    }
    if (record.company.identity_status === 'resolved' || record.company.company_id !== null) {
      issue(['company'], 'candidate records must not claim a resolved company');
    }
    if (record.entry.final_url !== null) issue(['entry', 'final_url'], 'candidate records must not claim a final response URL');
    if (record.verification_status !== 'candidate') issue(['verification_status'], 'candidate records must remain in candidate state');
    if (record.last_verified_at !== null || record.latest_report_id !== null) issue(['last_verified_at'], 'candidate records must not claim completed verification');
    if (record.scheduling.dispatch_eligibility !== 'blocked' && record.scheduling.dispatch_eligibility !== 'probe_only') {
      issue(['scheduling', 'dispatch_eligibility'], 'candidate records may only be blocked or probe_only');
    }
    if (record.attribution.status !== 'verified_official' && record.attribution.status !== 'verified_authorized_ats' && record.scheduling.dispatch_eligibility !== 'blocked') {
      issue(['scheduling', 'dispatch_eligibility'], 'unverified, conflicting or rejected attribution must block dispatch');
    }
    if (record.company.identity_status === 'conflict' && record.attribution.status !== 'conflict') {
      issue(['attribution', 'status'], 'company conflict must be reflected in attribution.status');
    }

    const jdCountSum =
      record.jd.complete_job_count +
      record.jd.partial_job_count +
      record.jd.summary_only_job_count +
      record.jd.unavailable_job_count +
      record.jd.blocked_job_count +
      record.jd.not_assessed_job_count;
    if (jdCountSum !== record.jd.sample_job_count) issue(['jd', 'sample_job_count'], 'JD status counts must sum to sample_job_count');
    if (record.jd.sample_job_count === 0 && record.jd.status !== 'not_assessed') issue(['jd', 'status'], 'empty JD sample must be not_assessed');
    if (record.jd.assessment_scope === 'none' && record.jd.status !== 'not_assessed') issue(['jd', 'status'], 'assessment_scope=none requires status=not_assessed');
  });

export type OfficialSourceCandidate = z.infer<typeof officialSourceCandidateSchema>;

/** 解析并校验 source-cluster record；失败时抛出 ZodError。 */
export function parseSourceClusterRecord(value: unknown): SourceClusterRecord {
  return sourceClusterRecordSchema.parse(value);
}

/** 解析并校验候选 OfficialSource；失败时抛出 ZodError。 */
export function validateOfficialSourceCandidate(value: unknown): OfficialSourceCandidate {
  return officialSourceCandidateSchema.parse(value);
}
