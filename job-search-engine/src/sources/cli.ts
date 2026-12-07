/** 将本地来源聚类文件转换为纯 HTTP 候选台账，不输出原始响应或凭据。 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { ZodError, z } from 'zod';
import { convertSourceClusterRecords, filterSourceClusterRecordsBySnapshot, type DiscoverySnapshot } from './official-source';
import { parseSourceClusterRecord, type SourceClusterRecord } from './official-source-schema';
import { UnsafeSourceUrlError, canonicalizeEntryUrl } from './url';

const clusterFileSchema = z
  .object({
    schema_version: z.string().min(1),
    records: z.array(z.unknown()),
  })
  .passthrough();

const discoverySnapshotSchema = z
  .object({
    source: z.object({ site: z.string().min(1) }).passthrough(),
    records: z.array(
      z
        .object({
          source_record_id: z.string().min(1),
          source_url_type: z.string().nullable().optional(),
          apply_url: z.string().nullable().optional(),
          announcement_url: z.string().nullable().optional(),
        })
        .passthrough(),
    ),
  })
  .passthrough();

const options = parseArgs({
  options: {
    in: { type: 'string' },
    out: { type: 'string' },
    snapshot: { type: 'string' },
    help: { type: 'boolean', default: false },
  },
}).values;

if (options.help || !options.in || !options.out) {
  console.log('npm run ledger -- --in <source-clusters.json> --out <local/official-sources.json> [--snapshot <discovery-snapshot.json>]');
  process.exit(options.help ? 0 : 1);
}

/** 将失败原因映射为稳定标签，避免在摘要中保存完整入口 URL。 */
function classifyRejection(error: unknown): { reason: string; field_path: string | null } {
  if (error instanceof ZodError) {
    const issue = error.issues[0];
    return {
      reason: 'source_cluster_schema_invalid',
      field_path: issue?.path.length ? issue.path.join('.') : null,
    };
  }
  if (error instanceof UnsafeSourceUrlError) {
    const message = error.message;
    if (message.includes('sensitive query parameter')) return { reason: 'sensitive_query_parameter', field_path: 'normalized_url' };
    if (message.includes('private or local host')) return { reason: 'private_or_local_host', field_path: 'normalized_url' };
    if (message.includes('userinfo')) return { reason: 'userinfo_disallowed', field_path: 'normalized_url' };
    if (message.includes('http or https')) return { reason: 'unsupported_protocol', field_path: 'normalized_url' };
    return { reason: 'invalid_url', field_path: 'normalized_url' };
  }
  return { reason: 'conversion_failed', field_path: null };
}

function compactLabel(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim().slice(0, 200) : null;
}

function sortedCounts(values: Iterable<string>): Record<string, number> {
  const counts = new Map<string, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return Object.fromEntries([...counts.entries()].sort(([a], [b]) => a.localeCompare(b)));
}

const inputPath = path.resolve(options.in);
const outputPath = path.resolve(options.out);
const clusterFile = clusterFileSchema.parse(JSON.parse(await fs.readFile(inputPath, 'utf8')));
const validRecords: SourceClusterRecord[] = [];
const rejections: Array<{ record_id: string | null; company_name: string | null; reason: string; field_path: string | null }> = [];

for (const record of clusterFile.records) {
  try {
    const parsed = parseSourceClusterRecord(record);
    canonicalizeEntryUrl(parsed.normalized_url);
    validRecords.push(parsed);
  } catch (error) {
    const raw = record && typeof record === 'object' ? (record as Record<string, unknown>) : {};
    rejections.push({
      record_id: compactLabel(raw.record_id),
      company_name: compactLabel(raw.company_name),
      ...classifyRejection(error),
    });
  }
}

let eligibleRecords = validRecords;
let sourceFilter: Record<string, unknown> | null = null;
if (options.snapshot) {
  const snapshotPath = path.resolve(options.snapshot);
  const snapshot = discoverySnapshotSchema.parse(JSON.parse(await fs.readFile(snapshotPath, 'utf8'))) as DiscoverySnapshot;
  const snapshotId = path.basename(snapshotPath, '.json');
  const filtered = filterSourceClusterRecordsBySnapshot(validRecords, snapshot, snapshotId);
  eligibleRecords = filtered.records;
  sourceFilter = {
    source_site: snapshot.source.site,
    snapshot_id: snapshotId,
    retained_records: filtered.records.length,
    excluded_by_source_site: filtered.excluded_by_source_site,
    excluded_without_snapshot_record_ids: filtered.excluded_without_snapshot_record_ids,
  };
}

const candidates = convertSourceClusterRecords(eligibleRecords);
const generatedAt = new Date().toISOString();
const output = {
  schema_version: 'm1.official-source-ledger.v1',
  generated_at: generatedAt,
  input_schema_version: clusterFile.schema_version,
  summary: {
    input_records: clusterFile.records.length,
    accepted_input_records: validRecords.length,
    eligible_after_source_filter: eligibleRecords.length,
    rejected_input_records: rejections.length,
    merged_duplicate_records: eligibleRecords.length - candidates.length,
    output_source_records: candidates.length,
    attribution_status_counts: sortedCounts(candidates.map((candidate) => candidate.attribution.status)),
    platform_family_counts: sortedCounts(candidates.map((candidate) => candidate.platform.family)),
    dispatch_eligibility_counts: sortedCounts(candidates.map((candidate) => candidate.scheduling.dispatch_eligibility)),
    rejection_reason_counts: sortedCounts(rejections.map((rejection) => rejection.reason)),
  },
  source_filter: sourceFilter,
  rejections,
  sources: candidates,
};

await fs.mkdir(path.dirname(outputPath), { recursive: true });
await fs.writeFile(`${outputPath}.tmp`, `${JSON.stringify(output)}\n`, { mode: 0o600 });
await fs.rename(`${outputPath}.tmp`, outputPath);
console.log(JSON.stringify({ output: outputPath, ...output.summary }, null, 2));
