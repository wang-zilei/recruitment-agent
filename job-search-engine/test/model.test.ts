/** 岗位版本、扫描缺失和搜索文档的确定性测试。 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  JobIndexSchema,
  JobSnapshotSchema,
  emptyJobIndex,
  ingestJobSnapshot,
  type JobFact,
  type JobSource,
} from '../src/model';

const source: JobSource = {
  source_id: `src_${'a'.repeat(64)}`,
  company_name: '示例科技',
  platform_family: 'self_hosted',
  entry_url: 'https://careers.example.test/jobs',
  tenant_id: null,
  attribution_status: 'verified_official',
  scope: {
    recruitment_types: ['campus'],
    batches: ['2027'],
    description: '2027 校招官网列表',
  },
  refresh_policy: {
    auto_refresh_eligible: true,
    reason_codes: [],
  },
};

function fact(overrides: Partial<JobFact> = {}): JobFact {
  return {
    source_job_id: 'job-1',
    title: '后端开发工程师',
    recruitment_type: 'campus',
    batch: '2027',
    locations: ['北京'],
    department: '研发中心',
    job_family: '后端开发',
    description: '负责服务端开发。',
    requirements: '本科及以上，计算机相关专业。',
    detail_url: 'https://careers.example.test/jobs/job-1',
    apply_url: 'https://careers.example.test/apply/job-1',
    posted_at: '2026-08-01T00:00:00+08:00',
    expires_at: null,
    ...overrides,
  };
}

function snapshot(jobs: JobFact[], overrides: { startedAt?: string; collectedAt?: string; status?: 'complete' | 'partial' | 'blocked' } = {}) {
  const startedAt = overrides.startedAt ?? '2026-12-07T10:00:00+08:00';
  const collectedAt = overrides.collectedAt ?? '2026-12-07T10:00:02+08:00';
  const status = overrides.status ?? 'complete';
  return JobSnapshotSchema.parse({
    source,
    started_at: startedAt,
    collected_at: collectedAt,
    scan: {
      status,
      source_reported_total: status === 'complete' ? jobs.length : null,
      fetched_count: jobs.length,
      unique_count: jobs.length,
      duplicate_count: 0,
      invalid_count: 0,
      page_count: 1,
      request_count: 1,
      response_sha256: 'b'.repeat(64),
      failure_reason: status === 'partial' ? 'request_timeout' : null,
      issues: status === 'partial' ? ['request_timeout'] : [],
    },
    jobs,
  });
}

test('首次完整快照创建岗位、版本和搜索文档', () => {
  const { index, summary } = ingestJobSnapshot(emptyJobIndex(), snapshot([fact()]));

  assert.equal(summary.added_count, 1);
  assert.equal(summary.unchanged_count, 0);
  assert.equal(index.postings.length, 1);
  assert.equal(index.versions.length, 1);
  assert.equal(index.search_documents.length, 1);
  assert.equal(index.postings[0]!.lifecycle_status, 'active');
  assert.equal(index.search_documents[0]!.jd_status, 'complete');
  assert.match(index.search_documents[0]!.search_text, /后端开发工程师/);
});

test('相同业务内容不创建新版本，内容变化创建递增版本', () => {
  const first = ingestJobSnapshot(emptyJobIndex(), snapshot([fact()]));
  const same = ingestJobSnapshot(
    first.index,
    snapshot([fact()], { startedAt: '2026-12-08T10:00:00+08:00', collectedAt: '2026-12-08T10:00:02+08:00' }),
  );
  assert.equal(same.summary.unchanged_count, 1);
  assert.equal(same.index.versions.length, 1);

  const changed = ingestJobSnapshot(
    same.index,
    snapshot([fact({ requirements: '硕士及以上，计算机相关专业。' })], {
      startedAt: '2026-12-09T10:00:00+08:00',
      collectedAt: '2026-12-09T10:00:02+08:00',
    }),
  );
  assert.equal(changed.summary.changed_count, 1);
  assert.equal(changed.index.versions.length, 2);
  assert.equal(changed.index.versions[1]!.version_number, 2);
  assert.match(changed.index.search_documents[0]!.search_text, /硕士及以上/);
});

test('partial 扫描不推进未出现岗位的缺失计数', () => {
  const first = ingestJobSnapshot(emptyJobIndex(), snapshot([fact({ source_job_id: 'job-1' }), fact({ source_job_id: 'job-2', title: '算法工程师' })]));
  const partial = ingestJobSnapshot(
    first.index,
    snapshot([fact({ source_job_id: 'job-1' })], {
      startedAt: '2026-12-08T10:00:00+08:00',
      collectedAt: '2026-12-08T10:00:02+08:00',
      status: 'partial',
    }),
  );

  const missing = partial.index.postings.find((posting) => posting.source_job_id === 'job-2');
  assert.equal(partial.summary.absent_count, 0);
  assert.equal(missing?.consecutive_complete_misses, 0);
  assert.equal(missing?.lifecycle_status, 'active');
});

test('连续两轮完整扫描未出现才标为待核验，重新出现恢复 active', () => {
  const initial = ingestJobSnapshot(emptyJobIndex(), snapshot([fact({ source_job_id: 'job-1' }), fact({ source_job_id: 'job-2', title: '算法工程师' })]));
  const missOne = ingestJobSnapshot(
    initial.index,
    snapshot([fact({ source_job_id: 'job-1' })], { startedAt: '2026-12-08T10:00:00+08:00', collectedAt: '2026-12-08T10:00:02+08:00' }),
  );
  assert.equal(missOne.index.postings.find((posting) => posting.source_job_id === 'job-2')?.consecutive_complete_misses, 1);
  assert.equal(missOne.index.postings.find((posting) => posting.source_job_id === 'job-2')?.lifecycle_status, 'active');

  const missTwo = ingestJobSnapshot(
    missOne.index,
    snapshot([fact({ source_job_id: 'job-1' })], { startedAt: '2026-12-09T10:00:00+08:00', collectedAt: '2026-12-09T10:00:02+08:00' }),
  );
  const pending = missTwo.index.postings.find((posting) => posting.source_job_id === 'job-2');
  assert.equal(missTwo.summary.pending_review_count, 1);
  assert.equal(pending?.consecutive_complete_misses, 2);
  assert.equal(pending?.lifecycle_status, 'pending_review');
  assert.equal(missTwo.index.search_documents.find((document) => document.title === '算法工程师')?.lifecycle_status, 'pending_review');

  const reappeared = ingestJobSnapshot(
    missTwo.index,
    snapshot([fact({ source_job_id: 'job-1' }), fact({ source_job_id: 'job-2', title: '算法工程师' })], {
      startedAt: '2026-12-10T10:00:00+08:00',
      collectedAt: '2026-12-10T10:00:02+08:00',
    }),
  );
  const active = reappeared.index.postings.find((posting) => posting.source_job_id === 'job-2');
  assert.equal(active?.lifecycle_status, 'active');
  assert.equal(active?.consecutive_complete_misses, 0);
});

test('明确过期的未出现岗位标为 expired，而不是普通缺失', () => {
  const initial = ingestJobSnapshot(
    emptyJobIndex(),
    snapshot([fact({ source_job_id: 'job-1' }), fact({ source_job_id: 'job-2', expires_at: '2026-12-08T00:00:00+08:00' })]),
  );
  const next = ingestJobSnapshot(
    initial.index,
    snapshot([fact({ source_job_id: 'job-1' })], { startedAt: '2026-12-09T10:00:00+08:00', collectedAt: '2026-12-09T10:00:02+08:00' }),
  );
  const expired = next.index.postings.find((posting) => posting.source_job_id === 'job-2');
  assert.equal(next.summary.expired_count, 1);
  assert.equal(expired?.lifecycle_status, 'expired');
});

test('源站仍返回但已过截止时间的岗位保持 expired', () => {
  const { index } = ingestJobSnapshot(
    emptyJobIndex(),
    snapshot([fact({ expires_at: '2026-12-06T00:00:00+08:00' })], {
      startedAt: '2026-12-07T10:00:00+08:00',
      collectedAt: '2026-12-07T10:00:02+08:00',
    }),
  );
  assert.equal(index.postings[0]!.lifecycle_status, 'expired');
  assert.equal(index.search_documents[0]!.lifecycle_status, 'expired');
});

test('声称 complete 但数量未对账的快照被拒绝', () => {
  assert.throws(() =>
    JobSnapshotSchema.parse({
      source,
      started_at: '2026-12-07T10:00:00+08:00',
      collected_at: '2026-12-07T10:00:02+08:00',
      scan: {
        status: 'complete',
        source_reported_total: 2,
        fetched_count: 1,
        unique_count: 1,
        duplicate_count: 0,
        invalid_count: 0,
        page_count: 1,
        request_count: 1,
        response_sha256: null,
        failure_reason: null,
        issues: [],
      },
      jobs: [fact()],
    }),
  );
});

test('岗位索引拒绝断开的当前版本引用', () => {
  const valid = ingestJobSnapshot(emptyJobIndex(), snapshot([fact()])).index;
  const broken = structuredClone(valid);
  broken.postings[0]!.current_version_id = `ver_${'c'.repeat(64)}`;
  assert.throws(() => JobIndexSchema.parse(broken));
});
