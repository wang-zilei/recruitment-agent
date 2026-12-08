/** 北森公开列表分页、字段规范化和详情路由的脱敏契约测试。 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { collectBeisenSnapshot, normalizeBeisenJob, type BeisenSourceConfig } from '../src/collectors';

const config: BeisenSourceConfig = {
  companyName: '示例公司',
  entryUrl: 'https://example.zhiye.com/campus/jobs',
  tenantId: 'example',
  listEndpoint: 'https://example.zhiye.com/api/Jobad/GetJobAdPageList',
  portalId: 'portal-fixture',
  recruitmentType: 'campus',
  detailPath: '/campus/detail',
  scope: { recruitment_types: ['campus'], batches: [], description: '合成校招列表' },
};

function job(id: string, title: string) {
  return {
    Id: id,
    JobAdId: Number(id.replace(/\D/g, '')) || 1,
    JobAdName: title,
    Duty: '负责岗位相关工作。',
    Require: '本科及以上学历。',
    LocNames: ['上海'],
    Station: ['浦东'],
    Org: '研发中心',
    Category: '技术',
    ClassificationOne: '研发类',
    ClassificationTwo: '后端开发',
    PostDate: '2026-12-01T10:00:00',
    EndTime: '2027-01-01T00:00:00',
  };
}

function response(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json; charset=utf-8' } });
}

test('北森岗位字段规范化并使用 GUID 生成详情地址', () => {
  const normalized = normalizeBeisenJob(job('guide-1', '后端开发工程师'), config);
  assert.ok(normalized);
  assert.equal(normalized.source_job_id, 'guide-1');
  assert.equal(normalized.recruitment_type, 'campus');
  assert.deepEqual(normalized.locations, ['上海', '浦东']);
  assert.equal(normalized.department, '研发中心');
  assert.equal(normalized.job_family, '技术');
  assert.equal(normalized.detail_url, 'https://example.zhiye.com/campus/detail?jobAdId=guide-1');
  assert.equal(normalized.posted_at, '2026-12-01T02:00:00.000Z');
});

test('北森 PageIndex 分页按 Count 对账后生成 complete 快照', async () => {
  let calls = 0;
  const fetcher = (async (_url: string | URL | Request, init?: RequestInit) => {
    calls += 1;
    const body = JSON.parse(String(init?.body)) as { PageIndex: number; PageSize: number };
    assert.equal(body.PageSize, 2);
    if (body.PageIndex === 0) return response({ Code: 200, Count: 3, Data: [job('guide-1', '岗位一'), job('guide-2', '岗位二')] });
    return response({ Code: 200, Count: 3, Data: [job('guide-3', '岗位三')] });
  }) as typeof fetch;

  const snapshot = await collectBeisenSnapshot(config, { fetcher, pageSize: 2, intervalMs: 0, now: () => new Date('2026-12-08T00:00:00Z') });
  assert.equal(calls, 2);
  assert.equal(snapshot.scan.status, 'complete');
  assert.equal(snapshot.scan.source_reported_total, 3);
  assert.equal(snapshot.scan.unique_count, 3);
  assert.equal(snapshot.jobs[0]!.title, '岗位一');
});

test('北森翻页 429 时保留首批岗位并标记 partial', async () => {
  let calls = 0;
  const fetcher = (async () => {
    calls += 1;
    if (calls === 1) return response({ Code: 200, Count: 2, Data: [job('guide-1', '岗位一')] });
    return response({}, 429);
  }) as typeof fetch;

  const snapshot = await collectBeisenSnapshot(config, { fetcher, pageSize: 1, intervalMs: 0, now: () => new Date('2026-12-08T00:00:00Z') });
  assert.equal(snapshot.scan.status, 'partial');
  assert.equal(snapshot.scan.unique_count, 1);
  assert.equal(snapshot.scan.failure_reason, 'restricted_http_429');
});
