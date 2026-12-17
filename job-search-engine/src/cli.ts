/** 执行来源清单中的匿名岗位刷新，支持单源和串行全量模式。 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { z } from 'zod';
import {
  collectBeisenSnapshot,
  collectFeishuSnapshot,
  collectHotjobSnapshot,
  collectMokaSnapshot,
  collectTupu360Snapshot,
  type BeisenSourceConfig,
  type FeishuSourceConfig,
  type HotjobSourceConfig,
  type MokaSourceConfig,
  type Tupu360SourceConfig,
} from './collectors/index.ts';
import { emptyJobIndex, ingestJobSnapshot } from './model/index.ts';
import { loadJobIndex, saveJobIndex } from './store/json-store.ts';

const registrySourceSchema = z.object({
  source_id: z.string().regex(/^src_[a-f0-9]{64}$/),
  company_name: z.string().trim().min(1),
  adapter: z.enum(['feishu_atsx', 'hotjob_dayee', 'beisen_zhiye', 'tupu360', 'moka']),
  entry_url: z.string().url(),
  enabled: z.boolean(),
  adapter_config: z.record(z.string(), z.string().or(z.number())),
  scope: z.object({
    recruitment_types: z.array(z.enum(['campus', 'social', 'internship', 'unknown'])),
    batches: z.array(z.string()),
    description: z.string().min(1),
  }),
});

const registrySchema = z.object({
  schema_version: z.literal('sources-candidates.v1'),
  sources: z.array(registrySourceSchema),
});

type RegistrySource = z.infer<typeof registrySourceSchema>;

const options = parseArgs({
  options: {
    all: { type: 'boolean', default: false },
    'include-disabled': { type: 'boolean', default: false },
    details: { type: 'boolean', default: false },
    'detail-interval-ms': { type: 'string' },
    source: { type: 'string' },
    registry: { type: 'string', default: 'sources.json' },
    store: { type: 'string', default: '.local/job-index/job-index.json' },
    summary: { type: 'string', default: '.local/job-index/last-refresh.json' },
    help: { type: 'boolean', default: false },
  },
}).values;

if (options.help || (!options.all && !options.source)) {
  console.log('npm run refresh -- --all [--include-disabled] [--details] [--registry sources.json] [--store .local/job-index/job-index.json]');
  console.log('npm run refresh -- --source <source_id|company_name> [--registry sources.json]');
  process.exit(options.help ? 0 : 1);
}
if (options.all && options.source) {
  console.error('--all and --source cannot be used together');
  process.exit(2);
}

const registryPath = path.resolve(options.registry);
const registry = registrySchema.parse(JSON.parse(await fs.readFile(registryPath, 'utf8')));
const selected = options.all
  ? registry.sources.filter((source) => options['include-disabled'] || source.enabled)
  : (() => {
      const selectors = new Set((options.source ?? '').split(',').map((value) => value.trim()).filter(Boolean));
      return registry.sources.filter((source) => selectors.has(source.source_id) || selectors.has(source.company_name));
    })();

if (!selected.length) {
  console.error(options.all ? 'no enabled sources in registry' : `source not found: ${options.source}`);
  process.exit(2);
}

const storePath = path.resolve(options.store);
const summaryPath = path.resolve(options.summary);
let index;
try {
  index = await loadJobIndex(storePath);
} catch (error) {
  if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  index = emptyJobIndex();
}

function feishuConfig(source: RegistrySource): FeishuSourceConfig {
  const listEndpoint = source.adapter_config.list_endpoint;
  const tenantId = source.entry_url.match(/\.jobs\.feishu\.cn\/(\d+)/)?.[1] ?? source.adapter_config.tenant_id;
  if (typeof listEndpoint !== 'string') throw new Error('feishu_config_incomplete');
  return {
    companyName: source.company_name,
    entryUrl: source.entry_url,
    tenantId: typeof tenantId === 'string' ? tenantId : null,
    listEndpoint,
    scope: source.scope,
    attributionStatus: source.enabled ? 'verified_authorized_ats' : 'unverified',
    autoRefreshEligible: source.enabled,
    refreshReasonCodes: source.enabled ? [] : ['official_attribution_pending'],
  };
}

function hotjobConfig(source: RegistrySource): HotjobSourceConfig {
  const suiteKey = source.adapter_config.suite_key;
  const listEndpoint = source.adapter_config.list_endpoint;
  if (typeof suiteKey !== 'string' || typeof listEndpoint !== 'string') throw new Error('hotjob_config_incomplete');
  return {
    companyName: source.company_name,
    entryUrl: source.entry_url,
    suiteKey,
    listEndpoint,
    scope: source.scope,
    recruitTypes: ['1', '2'],
    attributionStatus: source.enabled ? 'verified_authorized_ats' : 'unverified',
    autoRefreshEligible: source.enabled,
    refreshReasonCodes: source.enabled ? [] : ['official_attribution_pending'],
  };
}

function beisenConfig(source: RegistrySource): BeisenSourceConfig {
  const listEndpoint = source.adapter_config.list_endpoint;
  if (typeof listEndpoint !== 'string') throw new Error('beisen_config_incomplete');
  return {
    companyName: source.company_name,
    entryUrl: source.entry_url,
    tenantId: typeof source.adapter_config.tenant_id === 'string' ? source.adapter_config.tenant_id : null,
    listEndpoint,
    portalId: typeof source.adapter_config.portal_id === 'string' ? source.adapter_config.portal_id : null,
    recruitmentType: source.scope.recruitment_types[0] ?? 'unknown',
    detailPath: typeof source.adapter_config.detail_path === 'string' ? source.adapter_config.detail_path : null,
    scope: source.scope,
    attributionStatus: source.enabled ? 'verified_authorized_ats' : 'unverified',
    autoRefreshEligible: source.enabled,
    refreshReasonCodes: source.enabled ? [] : ['official_attribution_pending'],
  };
}

function tupu360Config(source: RegistrySource): Tupu360SourceConfig {
  const listEndpoint = source.adapter_config.list_endpoint;
  if (typeof listEndpoint !== 'string') throw new Error('tupu360_config_incomplete');
  return {
    companyName: source.company_name,
    entryUrl: source.entry_url,
    tenantId: typeof source.adapter_config.tenant_id === 'string' ? source.adapter_config.tenant_id : null,
    listEndpoint,
    recruitmentType: source.scope.recruitment_types[0] ?? 'unknown',
    scope: source.scope,
    attributionStatus: source.enabled ? 'verified_authorized_ats' : 'unverified',
    autoRefreshEligible: source.enabled,
    refreshReasonCodes: source.enabled ? [] : ['official_attribution_pending'],
  };
}

function mokaConfig(source: RegistrySource): MokaSourceConfig {
  const orgId = source.adapter_config.org_id;
  const siteId = source.adapter_config.site_id;
  const siteType = source.adapter_config.site_type;
  if (typeof orgId !== 'string' || typeof siteId !== 'number' || typeof siteType !== 'string') throw new Error('moka_config_incomplete');
  if (!['campus', 'social', 'recommendation', 'recommend_campus', 'recommend_social'].includes(siteType)) {
    throw new Error('moka_site_type_invalid');
  }
  return {
    companyName: source.company_name,
    entryUrl: source.entry_url,
    orgId,
    siteId,
    siteType: siteType as MokaSourceConfig['siteType'],
    listEndpoint: typeof source.adapter_config.list_endpoint === 'string' ? source.adapter_config.list_endpoint : undefined,
    scope: source.scope,
    attributionStatus: source.enabled ? 'verified_authorized_ats' : 'unverified',
    autoRefreshEligible: source.enabled,
    refreshReasonCodes: source.enabled ? [] : ['official_attribution_pending'],
  };
}

async function collect(source: RegistrySource) {
  if (source.adapter === 'feishu_atsx') return collectFeishuSnapshot(feishuConfig(source));
  if (source.adapter === 'hotjob_dayee') {
    return collectHotjobSnapshot(hotjobConfig(source), {
      fetchDetails: options.details,
      detailIntervalMs: options['detail-interval-ms'] ? Number(options['detail-interval-ms']) : undefined,
    });
  }
  if (source.adapter === 'beisen_zhiye') return collectBeisenSnapshot(beisenConfig(source));
  if (source.adapter === 'tupu360') {
    return collectTupu360Snapshot(tupu360Config(source), {
      fetchDetails: options.details,
      detailIntervalMs: options['detail-interval-ms'] ? Number(options['detail-interval-ms']) : undefined,
    });
  }
  if (source.adapter === 'moka') {
    return collectMokaSnapshot(mokaConfig(source), {
      fetchDetails: options.details,
      detailIntervalMs: options['detail-interval-ms'] ? Number(options['detail-interval-ms']) : undefined,
    });
  }
  throw new Error(`unsupported_adapter:${source.adapter}`);
}

const results: Array<Record<string, unknown>> = [];
for (const source of selected) {
  const startedAt = new Date().toISOString();
  console.error(`[${results.length + 1}/${selected.length}] ${source.company_name} (${source.adapter})`);
  try {
    const snapshot = await collect(source);
    const result = ingestJobSnapshot(index, snapshot);
    index = result.index;
    const status = snapshot.scan.status === 'complete' ? 'succeeded' : snapshot.scan.status === 'partial' ? 'partial' : 'failed';
    results.push({
      source_id: source.source_id,
      company_name: source.company_name,
      adapter: source.adapter,
      started_at: startedAt,
      status,
      failure_reason: snapshot.scan.failure_reason,
      ...result.summary,
    });
  } catch (error) {
    results.push({
      source_id: source.source_id,
      company_name: source.company_name,
      adapter: source.adapter,
      started_at: startedAt,
      status: 'failed',
      reason: error instanceof Error ? error.message : 'unknown_error',
    });
  }
}

await saveJobIndex(storePath, index);
const summary = {
  schema_version: 'refresh-run.v1',
  generated_at: new Date().toISOString(),
  mode: options.all ? 'all' : 'source',
  registry: registryPath,
  store: storePath,
  source_count: selected.length,
  succeeded_count: results.filter((result) => result.status === 'succeeded').length,
  partial_count: results.filter((result) => result.status === 'partial').length,
  failed_count: results.filter((result) => result.status === 'failed').length,
  results,
};
await fs.mkdir(path.dirname(summaryPath), { recursive: true });
await fs.writeFile(`${summaryPath}.tmp`, `${JSON.stringify(summary, null, 2)}\n`, { mode: 0o600 });
await fs.rename(`${summaryPath}.tmp`, summaryPath);
console.log(JSON.stringify(summary, null, 2));
