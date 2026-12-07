/** Feishu 列表采集的脱敏响应测试，不访问真实站点。 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { collectFeishuSnapshot, normalizeFeishuJob, type FeishuSourceConfig } from '../src/collectors';

const config: FeishuSourceConfig = {
  companyName: '示例公司',
  entryUrl: 'https://tenant.jobs.feishu.cn/123456/position/list',
  tenantId: '123456',
  listEndpoint: 'https://tenant.jobs.feishu.cn/api/v1/search/job/posts',
  scope: {
    recruitment_types: ['social'],
    batches: [],
    description: '合成公开岗位索引',
  },
};

function job(id: string, title: string) {
  return {
    id,
    title,
    description: '负责平台开发。',
    requirement: '本科及以上。',
    recruit_type: { name: '全职', parent: { name: '社招' } },
    publish_time: 1786931465275,
    city_list: [{ name: '上海' }],
    job_category: { name: '研发中心' },
    job_function: { name: '后端开发' },
    job_post_info: { expiry_time: null, address_list: [{ city: { name: '上海' } }] },
  };
}

function jsonResponse(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  });
}

test('Feishu 岗位字段规范化为可入库事实', () => {
  const normalized = normalizeFeishuJob(job('9001', '后端开发工程师'), config.entryUrl);
  assert.ok(normalized);
  assert.equal(normalized.source_job_id, '9001');
  assert.equal(normalized.recruitment_type, 'social');
  assert.deepEqual(normalized.locations, ['上海']);
  assert.equal(normalized.department, '研发中心');
  assert.equal(normalized.job_family, '后端开发');
  assert.equal(normalized.detail_url, 'https://tenant.jobs.feishu.cn/123456/position/detail/9001');
});

test('Feishu 单页总数对账后生成 complete 快照', async () => {
  const snapshot = await collectFeishuSnapshot(config, {
    fetcher: (async () => jsonResponse({ code: 0, data: { count: 2, job_post_list: [job('9001', '岗位一'), job('9002', '岗位二')] } })) as typeof fetch,
    intervalMs: 0,
    now: () => new Date('2026-12-07T10:00:00Z'),
  });

  assert.equal(snapshot.scan.status, 'complete');
  assert.equal(snapshot.scan.source_reported_total, 2);
  assert.equal(snapshot.jobs.length, 2);
  assert.equal(snapshot.scan.request_count, 1);
  assert.ok(snapshot.scan.response_sha256);
});

test('翻页遇到 429 时保留首批岗位并标记 partial', async () => {
  let calls = 0;
  const fetcher = (async (_url: string | URL | Request, init?: RequestInit) => {
    calls += 1;
    const body = JSON.parse(String(init?.body));
    if (body.offset === 0) return jsonResponse({ code: 0, data: { count: 3, job_post_list: [job('9001', '岗位一'), job('9002', '岗位二')] } });
    return jsonResponse({ code: 0, data: { count: 3, job_post_list: [] } }, 429);
  }) as typeof fetch;

  const snapshot = await collectFeishuSnapshot(config, {
    pageSize: 2,
    fetcher,
    intervalMs: 0,
    now: () => new Date('2026-12-07T10:00:00Z'),
  });
  assert.equal(calls, 2);
  assert.equal(snapshot.scan.status, 'partial');
  assert.equal(snapshot.jobs.length, 2);
  assert.equal(snapshot.scan.failure_reason, 'restricted_http_429');
  assert.ok(snapshot.scan.issues.includes('restricted_http_429'));
});
