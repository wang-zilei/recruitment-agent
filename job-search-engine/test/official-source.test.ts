/** OfficialSource 候选转换的脱敏测试。 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  canonicalizeEntryUrl,
  convertSourceClusterRecord,
  convertSourceClusterRecords,
  createSourceId,
  filterSourceClusterRecordsBySnapshot,
  parseSourceClusterRecord,
  type SourceClusterRecord,
} from '../src/sources';

function fixture(overrides: Partial<SourceClusterRecord> = {}): SourceClusterRecord {
  return {
    record_id: 'source_fixture_0001',
    company_cluster_id: 'company_fixture_0001',
    company_name: '示例科技',
    normalized_company_name: '示例科技',
    company_name_variants: ['示例科技集团'],
    source_sites: ['合成竞品快照'],
    source_snapshot_ids: ['fixture-snapshot-2026-12-01'],
    source_record_ids: ['fixture-row-001'],
    source_url_types: ['官网'],
    apply_url: 'https://careers.example.test/jobs?utm_source=fixture',
    announcement_url: 'https://careers.example.test/jobs?utm_source=fixture',
    url_roles: ['announcement_url', 'apply_url'],
    observation_count: 2,
    role_observation_counts: { announcement_url: 1, apply_url: 1 },
    normalized_url: 'https://careers.example.test/jobs?utm_source=fixture',
    url_identity: '//careers.example.test/jobs',
    host: 'careers.example.test',
    path_pattern: '/jobs',
    platform_family: 'enterprise_self_hosted',
    platform_product: 'custom',
    page_type: 'list',
    confidence: 0.94,
    classification_reason: 'fixture list route',
    needs_review: true,
    host_cluster_id: 'host_fixture_0001',
    host_path_cluster_id: 'host_path_fixture_0001',
    platform_family_cluster_id: 'platform_fixture_0001',
    page_type_cluster_id: 'page_type_fixture_0001',
    ...overrides,
  };
}

test('生成稳定 source_id，并忽略跟踪参数和片段', () => {
  const first = convertSourceClusterRecord(fixture());
  const second = convertSourceClusterRecord(
    fixture({
      normalized_url: 'https://CAREERS.example.test/jobs?utm_source=other&utm_campaign=test#section',
    }),
  );

  assert.match(first.source_id, /^src_[a-f0-9]{64}$/);
  assert.equal(first.source_id, second.source_id);
  assert.equal(createSourceId(first.entry.entry_url), first.source_id);
  assert.equal(canonicalizeEntryUrl('https://example.test/jobs?b=2&utm_source=x&a=1#top'), 'https://example.test/jobs?a=1&b=2');
});

test('同一输入幂等，批量输入顺序不影响结果', () => {
  const record = fixture();
  const related = fixture({
    record_id: 'source_fixture_0002',
    source_sites: ['另一份合成快照'],
    source_snapshot_ids: ['fixture-snapshot-2026-12-02'],
    source_record_ids: ['fixture-row-002'],
    normalized_url: 'https://careers.example.test/jobs?utm_medium=fixture',
  });

  assert.deepEqual(convertSourceClusterRecord(record), convertSourceClusterRecord(record));
  assert.deepEqual(convertSourceClusterRecords([record, related]), convertSourceClusterRecords([related, record]));
  assert.equal(convertSourceClusterRecords([record, related]).length, 1);
});

test('保留发现来源、平台、页面类型、URL 角色和待复核信号', () => {
  const candidate = convertSourceClusterRecord(fixture());

  assert.equal(candidate.company.canonical_name, '示例科技');
  assert.equal(candidate.platform.family, 'self_hosted');
  assert.equal(candidate.entry.page_type, 'list');
  assert.equal(candidate.entry.classification_status, 'ambiguous');
  assert.deepEqual(candidate.scope.recruitment_types, ['unknown']);
  assert.ok(candidate.discoveries.every((item) => item.source_name === '合成竞品快照'));
  assert.ok(candidate.discoveries.some((item) => item.source_ref?.includes('announcement_url')));
  assert.ok(candidate.discoveries.some((item) => item.source_ref?.includes('apply_url')));
  assert.ok(candidate.errors.some((item) => item.code === 'source_requires_manual_review'));
  assert.ok(candidate.platform.evidence_refs.some((item) => item.includes('enterprise_self_hosted')));
});

test('微信和聚合平台记录被拒绝且不可调度', () => {
  const wechat = convertSourceClusterRecord(
    fixture({
      normalized_url: 'https://mp.weixin.qq.com/s/fixture-token',
      host: 'mp.weixin.qq.com',
      platform_family: 'wechat_mp',
      platform_product: 'wechat_article',
      page_type: 'announcement',
    }),
  );
  const aggregator = convertSourceClusterRecord(
    fixture({
      normalized_url: 'https://jobs.example-aggregator.test/position/123',
      host: 'jobs.example-aggregator.test',
      platform_family: '51job',
      platform_product: '51job',
      page_type: 'detail',
    }),
  );

  assert.equal(wechat.attribution.status, 'rejected');
  assert.equal(wechat.attribution.host_class, 'wechat_domain');
  assert.ok(wechat.errors.some((item) => item.code === 'wechat_entry_disallowed'));
  assert.equal(aggregator.attribution.status, 'rejected');
  assert.equal(aggregator.attribution.host_class, 'social_aggregator_domain');
  assert.ok(aggregator.errors.some((item) => item.code === 'aggregator_entry_disallowed'));
  for (const candidate of [wechat, aggregator]) {
    assert.equal(candidate.http.capability, 'none');
    assert.equal(candidate.scheduling.auto_refresh_eligible, false);
    assert.equal(candidate.scheduling.dispatch_eligibility, 'blocked');
  }
});

test('未核验归属保持 unverified、capability=none 且不自动刷新', () => {
  const candidate = convertSourceClusterRecord(fixture());

  assert.equal(candidate.attribution.status, 'unverified');
  assert.equal(candidate.attribution.host_class, 'unknown');
  assert.deepEqual(candidate.attribution.methods, []);
  assert.ok(candidate.attribution.reason_codes.includes('attribution_missing_official_evidence'));
  assert.equal(candidate.http.capability, 'none');
  assert.equal(candidate.http.capability_scope, 'none');
  assert.equal(candidate.scheduling.auto_refresh_eligible, false);
  assert.equal(candidate.scheduling.dispatch_eligibility, 'blocked');
});

test('Feishu 记录映射为 feishu_atsx，租户未解析且不可调度', () => {
  const candidate = convertSourceClusterRecord(
    fixture({
      normalized_url: 'https://tenant.feishu.cn/share/base/fixture-token',
      host: 'tenant.feishu.cn',
      platform_family: 'feishu',
      platform_product: 'feishu_form_or_base',
      page_type: 'form',
    }),
  );

  assert.equal(candidate.platform.family, 'feishu_atsx');
  assert.equal(candidate.platform.tenant_status, 'unresolved');
  assert.equal(candidate.attribution.status, 'unverified');
  assert.equal(candidate.scheduling.dispatch_eligibility, 'blocked');
  assert.equal(candidate.scheduling.auto_refresh_eligible, false);
});

test('同一 URL 出现不同公司线索时合并为一条 conflict 记录', () => {
  const first = fixture();
  const second = fixture({
    record_id: 'source_fixture_conflict',
    company_cluster_id: 'company_fixture_conflict',
    company_name: '另一家公司',
    normalized_company_name: '另一家公司',
    company_name_variants: ['另一家公司'],
    source_sites: ['第二份合成竞品'],
    source_snapshot_ids: ['fixture-snapshot-2026-12-03'],
    source_record_ids: ['fixture-row-conflict'],
  });

  const candidates = convertSourceClusterRecords([first, second]);
  assert.equal(candidates.length, 1);
  assert.equal(candidates[0]!.company.identity_status, 'conflict');
  assert.equal(candidates[0]!.company.canonical_name, null);
  assert.equal(candidates[0]!.attribution.status, 'conflict');
  assert.ok(candidates[0]!.attribution.reason_codes.includes('attribution_conflict'));
  assert.equal(candidates[0]!.discoveries.length, 4);
  assert.equal(candidates[0]!.scheduling.dispatch_eligibility, 'blocked');
});

test('缺字段失败，未知字段也按严格 Schema 拒绝', () => {
  const missing = fixture() as unknown as Record<string, unknown>;
  delete missing.normalized_url;
  assert.throws(() => parseSourceClusterRecord(missing));

  assert.throws(() => parseSourceClusterRecord({ ...fixture(), unexpected: true }));
});

test('敏感查询参数不会进入候选台账', () => {
  assert.throws(() =>
    convertSourceClusterRecord(
      fixture({
        normalized_url: 'https://careers.example.test/jobs?access_token=secret',
      }),
    ),
  );
});

test('按单一发现快照过滤，并移除其他站点的来源与记录 ID', () => {
  const merged = fixture({
    normalized_url: 'https://careers.example.test/jobs',
    apply_url: 'https://careers.example.test/jobs',
    announcement_url: '',
    source_sites: ['Gank Interview', '求职方舟AI'],
    source_snapshot_ids: ['gank-campus-latest-2026-12-04', 'qiuzhifangzhou-campus-2026-12-05'],
    source_record_ids: ['gank_fixture_hash', '35859'],
    source_url_types: ['官网', '公众号'],
    url_roles: ['apply_url', 'announcement_url'],
    observation_count: 2,
    role_observation_counts: { apply_url: 1, announcement_url: 1 },
  });
  const gankOnly = fixture({
    record_id: 'source_fixture_gank_only',
    source_sites: ['Gank Interview'],
    source_snapshot_ids: ['gank-campus-latest-2026-12-04'],
    source_record_ids: ['gank_fixture_only'],
    source_url_types: ['公众号'],
  });
  const missingSnapshotId = fixture({
    record_id: 'source_fixture_missing_snapshot_id',
    source_sites: ['求职方舟AI'],
    source_snapshot_ids: ['qiuzhifangzhou-campus-2026-12-05'],
    source_record_ids: ['unknown_qzfz_id'],
  });

  const filtered = filterSourceClusterRecordsBySnapshot(
    [merged, gankOnly, missingSnapshotId],
    {
      source: { site: '求职方舟AI' },
      records: [
        {
          source_record_id: '35859',
          source_url_type: '官网',
          apply_url: 'https://careers.example.test/jobs',
          announcement_url: null,
        },
      ],
    },
    'qiuzhifangzhou-campus-2026-12-05',
  );

  assert.equal(filtered.records.length, 1);
  assert.equal(filtered.excluded_by_source_site, 1);
  assert.equal(filtered.excluded_without_snapshot_record_ids, 1);
  assert.deepEqual(filtered.records[0]!.source_sites, ['求职方舟AI']);
  assert.deepEqual(filtered.records[0]!.source_snapshot_ids, ['qiuzhifangzhou-campus-2026-12-05']);
  assert.deepEqual(filtered.records[0]!.source_record_ids, ['35859']);
  assert.deepEqual(filtered.records[0]!.source_url_types, ['官网']);
  assert.deepEqual(filtered.records[0]!.url_roles, ['apply_url']);
  assert.equal(filtered.records[0]!.role_observation_counts.apply_url, 1);
  assert.equal(filtered.records[0]!.role_observation_counts.announcement_url, undefined);
});
