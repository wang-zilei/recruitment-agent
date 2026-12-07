/** URL 聚类记录到 m1.official-source.v1 候选台账的纯函数映射。 */
import { createHash } from 'node:crypto';
import {
  parseSourceClusterRecord,
  validateOfficialSourceCandidate,
  type OfficialSourceCandidate,
  type SourceClusterRecord,
  type SourceLedgerError,
} from './official-source-schema';
import { canonicalizeEntryUrl, createSourceId } from './url';

const PLATFORM_RULES: Record<SourceClusterRecord['platform_family'], string> = {
  wechat_mp: 'wechat',
  enterprise_self_hosted: 'self_hosted',
  beisen_zhiye: 'beisen',
  aggregator: 'aggregator',
  moka: 'moka',
  other: 'unknown',
  government_public_site: 'self_hosted',
  '51job': 'aggregator',
  hotjob_dayee: 'dayee',
  questionnaire_form: 'unknown',
  feishu: 'feishu_atsx',
  other_ats: 'other_ats',
  social_content_platform: 'aggregator',
  workday_weta_workatsea: 'unknown',
  invalid_url: 'unknown',
};

type PlatformFamily = OfficialSourceCandidate['platform']['family'];

interface ParsedSourceRecord {
  record: SourceClusterRecord;
  entryUrl: string;
  sourceId: string;
}

/** 单一发现快照中可用于重建来源证据的最少字段。 */
export interface DiscoverySnapshotRecord {
  source_record_id: string;
  source_url_type?: string | null;
  apply_url?: string | null;
  announcement_url?: string | null;
}

/** 单一发现快照的公开元数据和记录。 */
export interface DiscoverySnapshot {
  source: { site: string };
  records: readonly DiscoverySnapshotRecord[];
}

export interface FilteredSourceClusterRecords {
  records: SourceClusterRecord[];
  excluded_by_source_site: number;
  excluded_without_snapshot_record_ids: number;
}

function uniqueSorted(values: Iterable<string>): string[] {
  return [...new Set(values)].sort((a, b) => a.localeCompare(b));
}

function sourceUrlMatches(rawUrl: string | null | undefined, record: SourceClusterRecord): boolean {
  if (!rawUrl) return false;
  if (rawUrl === record.apply_url || rawUrl === record.announcement_url) return true;
  try {
    return canonicalizeEntryUrl(rawUrl) === record.normalized_url;
  } catch {
    return false;
  }
}

/**
 * 仅保留指定发现快照真实存在的记录 ID，并重建来源、角色和 URL 类型的证据。
 * 合并聚类中来自其他站点的记录 ID、站点名和快照 ID 会全部移除。
 */
export function filterSourceClusterRecordsBySnapshot(
  values: readonly unknown[],
  snapshot: DiscoverySnapshot,
  snapshotId: string,
): FilteredSourceClusterRecords {
  const sourceSite = snapshot.source.site.trim();
  if (!sourceSite) throw new Error('snapshot source.site must not be empty');
  const snapshotRecords = new Map(snapshot.records.map((record) => [record.source_record_id, record]));
  const records: SourceClusterRecord[] = [];
  let excludedBySource = 0;
  let excludedWithoutRecordIds = 0;

  for (const value of values) {
    const record = parseSourceClusterRecord(value);
    if (!record.source_sites.includes(sourceSite)) {
      excludedBySource += 1;
      continue;
    }
    const recordIds = uniqueSorted(record.source_record_ids.filter((id) => snapshotRecords.has(id)));
    if (recordIds.length === 0) {
      excludedWithoutRecordIds += 1;
      continue;
    }

    const roleCounts = { apply_url: 0, announcement_url: 0 };
    let applyUrl = '';
    let announcementUrl = '';
    const sourceTypes: string[] = [];
    for (const id of recordIds) {
      const item = snapshotRecords.get(id) as DiscoverySnapshotRecord;
      if (item.source_url_type) sourceTypes.push(item.source_url_type);
      if (sourceUrlMatches(item.apply_url, record)) {
        roleCounts.apply_url += 1;
        applyUrl ||= item.apply_url ?? '';
      }
      if (sourceUrlMatches(item.announcement_url, record)) {
        roleCounts.announcement_url += 1;
        announcementUrl ||= item.announcement_url ?? '';
      }
    }

    let roles = (['apply_url', 'announcement_url'] as const).filter((role) => roleCounts[role] > 0);
    if (roles.length === 0) roles = [...record.url_roles];
    const roleObservationCounts = Object.fromEntries(
      roles.map((role) => [role, Math.max(1, roleCounts[role])]),
    );
    const observationCount = Object.values(roleObservationCounts).reduce((sum, count) => sum + count, 0);
    records.push(
      parseSourceClusterRecord({
        ...record,
        source_sites: [sourceSite],
        source_snapshot_ids: [snapshotId],
        source_record_ids: recordIds,
        source_url_types: uniqueSorted(sourceTypes).length > 0 ? uniqueSorted(sourceTypes) : record.source_url_types,
        apply_url: applyUrl || (roles.includes('apply_url') ? record.apply_url : ''),
        announcement_url: announcementUrl || (roles.includes('announcement_url') ? record.announcement_url : ''),
        url_roles: roles,
        observation_count: Math.max(recordIds.length, observationCount),
        role_observation_counts: roleObservationCounts,
      }),
    );
  }

  return {
    records,
    excluded_by_source_site: excludedBySource,
    excluded_without_snapshot_record_ids: excludedWithoutRecordIds,
  };
}

function stableDiscoveryId(kind: string, sourceRef: string, claimedEntryUrl: string): string {
  const digest = createHash('sha256').update(`${kind}\u0000${sourceRef}\u0000${claimedEntryUrl}`, 'utf8').digest('hex');
  return `disc_${digest}`;
}

function observedAtFromSnapshot(snapshotId: string): string {
  const date = snapshotId.match(/(\d{4}-\d{2}-\d{2})$/)?.[1];
  if (!date || !Number.isFinite(Date.parse(`${date}T00:00:00+08:00`))) {
    throw new Error(`source snapshot "${snapshotId}" does not end with a valid YYYY-MM-DD date`);
  }
  return `${date}T00:00:00+08:00`;
}

function mapPlatformFamily(record: SourceClusterRecord): PlatformFamily {
  if (record.platform_family === 'other_ats') {
    const product = record.platform_product.toLowerCase();
    if (product.includes('greenhouse')) return 'greenhouse';
    if (product.includes('lever')) return 'lever';
  }
  if (record.platform_family === 'workday_weta_workatsea' && record.platform_product.toLowerCase() === 'workday') {
    return 'workday';
  }
  return PLATFORM_RULES[record.platform_family] as PlatformFamily;
}

function sourceLinks(record: SourceClusterRecord): Array<{ sourceNames: string[]; snapshotIds: string[]; sourceRecordId: string }> {
  if (record.source_sites.length === record.source_record_ids.length) {
    return record.source_sites.map((sourceName, index) => ({
      sourceNames: [sourceName],
      snapshotIds: [record.source_snapshot_ids[index] as string],
      sourceRecordId: record.source_record_ids[index] as string,
    }));
  }
  if (record.source_sites.length === 1) {
    return record.source_record_ids.map((sourceRecordId) => ({
      sourceNames: [record.source_sites[0] as string],
      snapshotIds: [record.source_snapshot_ids[0] as string],
      sourceRecordId,
    }));
  }
  // 聚类记录未保存 row 到 site 的边界时，按聚合来源记录，避免把同一 row 错配给多个站点。
  return record.source_record_ids.map((sourceRecordId) => ({
    sourceNames: uniqueSorted(record.source_sites),
    snapshotIds: uniqueSorted(record.source_snapshot_ids),
    sourceRecordId,
  }));
}

function buildDiscoveries(records: SourceClusterRecord[], entryUrl: string): OfficialSourceCandidate['discoveries'] {
  const sourceTypeLabel = (record: SourceClusterRecord): string =>
    record.source_url_types.length > 0
      ? record.source_url_types.map((value) => value.trim()).filter(Boolean).sort((a, b) => a.localeCompare(b)).join('+') || 'untyped'
      : 'untyped';

  const discoveries = records.flatMap((record) =>
    sourceLinks(record).flatMap((link) =>
      record.url_roles.map((role) => {
        const sourceRef = `${link.snapshotIds.join('+')}|${link.sourceRecordId}|${role}|${sourceTypeLabel(record)}`;
        const observedAt = chooseLatest(link.snapshotIds.map(observedAtFromSnapshot));
        return {
          discovery_id: stableDiscoveryId('competitor_snapshot', sourceRef, entryUrl),
          kind: 'competitor_snapshot' as const,
          source_name: link.sourceNames.join(' + '),
          source_ref: sourceRef,
          source_url: null,
          claimed_company_name: record.company_name,
          claimed_entry_url: entryUrl,
          observed_at: observedAt,
        };
      }),
    ),
  );

  return [...new Map(discoveries.map((discovery) => [discovery.discovery_id, discovery])).values()].sort((a, b) =>
    a.discovery_id.localeCompare(b.discovery_id),
  );
}

function makeError(
  code: string,
  severity: SourceLedgerError['severity'],
  fieldPath: string,
  message: string,
  occurredAt: string,
): SourceLedgerError {
  return { code, severity, field_path: fieldPath, message, report_id: null, occurred_at: occurredAt };
}

function chooseEarliest(values: string[]): string {
  return [...values].sort((a, b) => Date.parse(a) - Date.parse(b) || a.localeCompare(b))[0] as string;
}

function chooseLatest(values: string[]): string {
  return [...values].sort((a, b) => Date.parse(b) - Date.parse(a) || b.localeCompare(a))[0] as string;
}

function buildCandidate(records: SourceClusterRecord[], entryUrl: string): OfficialSourceCandidate {
  const discoveries = buildDiscoveries(records, entryUrl);
  const createdAt = chooseEarliest(discoveries.map((item) => item.observed_at));
  const updatedAt = chooseLatest(discoveries.map((item) => item.observed_at));
  const normalizedNames = uniqueSorted(records.map((record) => record.normalized_company_name));
  const companyConflict = normalizedNames.length > 1;
  const canonicalName = companyConflict ? null : uniqueSorted(records.map((record) => record.company_name))[0] ?? null;
  const aliases = uniqueSorted(
    records.flatMap((record) => [record.company_name, record.normalized_company_name, ...record.company_name_variants]),
  ).filter((name) => name !== canonicalName);

  const mappedFamilies = uniqueSorted(records.map(mapPlatformFamily));
  const platformConflict = mappedFamilies.length > 1;
  const family = platformConflict ? 'unknown' : (mappedFamilies[0] as PlatformFamily);
  const disallowedKinds = new Set(mappedFamilies.filter((item) => item === 'aggregator' || item === 'wechat'));
  const tenantRequired = new Set<PlatformFamily>(['moka', 'beisen', 'dayee', 'feishu_atsx', 'workday', 'greenhouse', 'lever', 'other_ats']);

  const pageTypes = uniqueSorted(records.map((record) => record.page_type));
  const pageTypeConflict = pageTypes.length > 1;
  const pageType = pageTypeConflict ? ('unknown' as const) : records[0]!.page_type;
  const pageTypeConfidence = Math.min(...records.map((record) => record.confidence));
  const needsReview = records.some((record) => record.needs_review);
  const platformEvidenceRefs = uniqueSorted(
    records.map(
      (record) =>
        `source_cluster:${record.record_id}:source_platform:${record.platform_family}:mapped_family:${mapPlatformFamily(record)}:${record.platform_product || 'untagged'}`,
    ),
  );
  const classificationEvidenceRefs = uniqueSorted(
    records.map((record) => `source_cluster:${record.record_id}:page_type:${record.page_type}:confidence:${record.confidence}`),
  );

  const reasonCodes = new Set<string>();
  if (companyConflict) reasonCodes.add('attribution_conflict');
  if (companyConflict) reasonCodes.add('company_identity_conflict');
  if (platformConflict) reasonCodes.add('attribution_conflict');
  if (platformConflict) reasonCodes.add('platform_family_conflict');
  if (disallowedKinds.has('wechat')) reasonCodes.add('wechat_entry_disallowed');
  if (disallowedKinds.has('aggregator')) reasonCodes.add('aggregator_entry_disallowed');
  if (!companyConflict && !platformConflict && disallowedKinds.size === 0) reasonCodes.add('attribution_missing_official_evidence');

  const errors: SourceLedgerError[] = [];
  if (companyConflict) {
    errors.push(makeError('attribution_conflict', 'blocking', 'company.identity_status', '同一入口 URL 对应的公司线索不一致，必须人工复核。', updatedAt));
  }
  if (platformConflict) {
    errors.push(makeError('platform_family_conflict', 'blocking', 'platform.family', '同一入口 URL 的平台族线索不一致，必须人工复核。', updatedAt));
  }
  if (disallowedKinds.has('wechat')) {
    errors.push(makeError('wechat_entry_disallowed', 'blocking', 'attribution.status', '微信公众号只作发现线索，不得登记为官方采集入口。', updatedAt));
  }
  if (disallowedKinds.has('aggregator')) {
    errors.push(makeError('aggregator_entry_disallowed', 'blocking', 'attribution.status', '聚合平台只作发现线索，不得登记为官方采集入口。', updatedAt));
  }
  if (!companyConflict && !platformConflict && disallowedKinds.size === 0) {
    errors.push(
      makeError(
        'attribution_missing_official_evidence',
        'blocking',
        'attribution.status',
        '竞品快照只提供发现线索，尚无公司官网反链、官方公告或 ATS 租户归属证据。',
        updatedAt,
      ),
    );
  }
  if (needsReview) {
    errors.push(makeError('source_requires_manual_review', 'warning', 'verification_status', '来源聚类已标记 needs_review，需人工复核。', updatedAt));
  }
  if (pageTypeConflict) {
    errors.push(makeError('page_type_conflict', 'warning', 'entry.page_type', '同一入口 URL 的页面类型线索不一致，已降为 unknown。', updatedAt));
  } else if (pageType === 'unknown') {
    errors.push(makeError('page_type_requires_verification', 'warning', 'entry.page_type', 'URL 层没有足够页面类型证据，需真实 HTTP 响应确认。', updatedAt));
  }
  errors.sort((a, b) => a.code.localeCompare(b.code) || a.field_path.localeCompare(b.field_path) || a.message.localeCompare(b.message));

  const attributionStatus = companyConflict || platformConflict ? 'conflict' : disallowedKinds.size > 0 ? 'rejected' : 'unverified';
  const hostClass = platformConflict
    ? 'unknown'
    : family === 'wechat'
      ? 'wechat_domain'
      : family === 'aggregator'
        ? 'social_aggregator_domain'
        : 'unknown';
  const schedulingReasons = uniqueSorted([...reasonCodes, 'm1_candidate_requires_manual_verification']);
  const entryHostname = new URL(entryUrl).hostname.toLowerCase();

  return validateOfficialSourceCandidate({
    schema_version: 'm1.official-source.v1',
    source_id: createSourceId(entryUrl),
    revision: 1,
    created_at: createdAt,
    updated_at: updatedAt,
    company: {
      company_id: null,
      canonical_name: canonicalName,
      legal_entity: null,
      aliases,
      identity_status: companyConflict ? 'conflict' : 'unknown',
      evidence_refs: [],
    },
    platform: {
      family,
      tenant_id: null,
      tenant_name: null,
      tenant_status: tenantRequired.has(family) ? 'unresolved' : 'not_applicable',
      evidence_refs: platformEvidenceRefs,
    },
    entry: {
      submitted_url: entryUrl,
      entry_url: entryUrl,
      final_url: null,
      allowed_hosts: [entryHostname],
      allowed_path_prefixes: [],
      page_type: pageType,
      page_type_confidence: pageTypeConfidence,
      classification_status: pageType === 'unknown' ? 'unclassified' : 'ambiguous',
      classification_evidence_refs: classificationEvidenceRefs,
    },
    scope: {
      recruitment_types: ['unknown'],
      batches: [],
      evidence_refs: [],
    },
    discoveries,
    attribution: {
      status: attributionStatus,
      host_class: hostClass,
      methods: [],
      evidence_refs: [],
      verified_company_id: null,
      verified_tenant_id: null,
      verified_at: null,
      expires_at: null,
      reason_codes: uniqueSorted(reasonCodes),
    },
    http: {
      access_mode: 'unknown',
      transport: 'none',
      capability: 'none',
      capability_scope: 'none',
      last_probe_at: null,
      report_ids: [],
      reason_codes: ['probe_not_run'],
    },
    jd: {
      status: 'not_assessed',
      assessment_scope: 'none',
      sample_job_count: 0,
      complete_job_count: 0,
      partial_job_count: 0,
      summary_only_job_count: 0,
      unavailable_job_count: 0,
      blocked_job_count: 0,
      not_assessed_job_count: 0,
      last_observed_at: null,
      report_ids: [],
    },
    lifecycle: {
      assessment_scope: 'none',
      active_count: 0,
      pending_review_count: 0,
      expired_count: 0,
      removed_count: 0,
      unknown_count: 0,
      not_assessed_count: 0,
      last_observed_at: null,
      report_ids: [],
    },
    verification_status: 'candidate',
    last_verified_at: null,
    latest_report_id: null,
    errors,
    scheduling: {
      dispatch_eligibility: 'blocked',
      auto_refresh_eligible: false,
      reason_codes: schedulingReasons,
      evaluated_at: updatedAt,
      next_probe_after: null,
    },
  });
}

/** 将一条来源聚类记录转换为候选 OfficialSource，同一 URL 输出稳定 source_id。 */
export function convertSourceClusterRecord(value: unknown): OfficialSourceCandidate {
  const record = parseSourceClusterRecord(value);
  const entryUrl = canonicalizeEntryUrl(record.normalized_url);
  return buildCandidate([record], entryUrl);
}

/** 批量转换并按规范化入口 URL 合并；公司或平台线索冲突时生成 conflict 记录。 */
export function convertSourceClusterRecords(values: readonly unknown[]): OfficialSourceCandidate[] {
  const groups = new Map<string, { entryUrl: string; records: SourceClusterRecord[] }>();
  for (const value of values) {
    const record = parseSourceClusterRecord(value);
    const entryUrl = canonicalizeEntryUrl(record.normalized_url);
    const sourceId = createSourceId(entryUrl);
    const group = groups.get(sourceId);
    if (group) group.records.push(record);
    else groups.set(sourceId, { entryUrl, records: [record] });
  }

  return [...groups.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([, group]) => buildCandidate(group.records, group.entryUrl));
}
