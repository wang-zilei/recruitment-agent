/** Moka 公开岗位分页、加密响应解码和 JD 拆分的脱敏契约测试。 */
import assert from 'node:assert/strict';
import { createCipheriv } from 'node:crypto';
import test from 'node:test';
import {
  collectMokaSnapshot,
  MOKA_PUBLIC_RESPONSE_IV,
  normalizeMokaJob,
  splitMokaJobDescription,
  type MokaSourceConfig,
} from '../src/collectors';

const config: MokaSourceConfig = {
  companyName: '示例公司',
  entryUrl: 'https://app.mokahr.com/campus-recruitment/example/12345#/jobs',
  orgId: 'example',
  siteId: 12345,
  siteType: 'campus',
  scope: { recruitment_types: ['campus'], batches: [], description: '合成 Moka 校招列表' },
};

function job(id: string, title: string) {
  return {
    id,
    title,
    hireMode: 2,
    commitment: '全职',
    jobDescription: '<p>负责平台开发。</p><p>岗位职责：</p><p>1. 编写服务；2. 编写测试。</p><p>任职资格：</p><p>本科及以上。</p>',
    locations: [{ cityName: '上海' }],
    department: { name: '研发中心' },
    zhineng: { name: '研发' },
    publishedAt: '2026-12-01T10:00:00',
    status: 'open',
  };
}

function encryptedResponse(value: unknown, key = '0123456789abcdef'): Response {
  const cipher = createCipheriv('aes-128-cbc', Buffer.from(key, 'utf8'), Buffer.from(MOKA_PUBLIC_RESPONSE_IV, 'utf8'));
  const data = Buffer.concat([cipher.update(JSON.stringify(value), 'utf8'), cipher.final()]).toString('base64');
  return new Response(JSON.stringify({ data, necromancer: key }), {
    status: 200,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  });
}

function plainResponse(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  });
}

test('Moka JD 在有明确标题时拆分职责与要求', () => {
  const split = splitMokaJobDescription('<p>岗位职责：</p><p>负责平台开发。</p><p>任职资格：</p><p>本科及以上。</p>');
  assert.equal(split.description, '岗位职责：\n负责平台开发。');
  assert.equal(split.requirements, '本科及以上。');
  assert.deepEqual(splitMokaJobDescription('<p>仅有一段岗位说明。</p>'), {
    description: '仅有一段岗位说明。',
    requirements: '',
  });
});

test('Moka 岗位字段规范化并生成详情与投递地址', () => {
  const normalized = normalizeMokaJob(job('job-1', '后端开发工程师'), config);
  assert.ok(normalized);
  assert.equal(normalized.source_job_id, 'job-1');
  assert.equal(normalized.recruitment_type, 'campus');
  assert.deepEqual(normalized.locations, ['上海']);
  assert.equal(normalized.department, '研发中心');
  assert.equal(normalized.job_family, '研发');
  assert.equal(normalized.description, '负责平台开发。\n岗位职责：\n1. 编写服务；2. 编写测试。');
  assert.equal(normalized.requirements, '本科及以上。');
  assert.equal(normalized.detail_url, 'https://app.mokahr.com/campus-recruitment/example/12345#/job/job-1');
  assert.equal(normalized.apply_url, 'https://app.mokahr.com/campus-recruitment/example/12345#/job/job-1/apply');
  assert.equal(normalized.posted_at, '2026-12-01T02:00:00.000Z');
});

test('Moka 加密响应分页按 jobStats.total 对账为 complete', async () => {
  let calls = 0;
  const fetcher = (async (_url: string | URL | Request, init?: RequestInit) => {
    calls += 1;
    const body = JSON.parse(String(init?.body)) as { offset: number; limit: number };
    assert.equal(body.limit, 2);
    if (body.offset === 0) {
      return encryptedResponse({ code: 0, data: { jobStats: { total: 3 }, jobs: [job('job-1', '岗位一'), job('job-2', '岗位二')] } });
    }
    return encryptedResponse({ code: 0, data: { jobStats: { total: 3 }, jobs: [job('job-3', '岗位三')] } });
  }) as typeof fetch;

  const snapshot = await collectMokaSnapshot(config, {
    pageSize: 2,
    fetcher,
    intervalMs: 0,
    now: () => new Date('2026-12-17T00:00:00Z'),
  });
  assert.equal(calls, 2);
  assert.equal(snapshot.scan.status, 'complete');
  assert.equal(snapshot.scan.source_reported_total, 3);
  assert.equal(snapshot.scan.unique_count, 3);
  assert.equal(snapshot.scan.page_count, 2);
  assert.ok(snapshot.scan.response_sha256);
});

test('Moka 列表缺少 JD 时可按需读取详情并补齐职责要求', async () => {
  const listJob = { ...job('job-1', '岗位一') };
  delete (listJob as { jobDescription?: string }).jobDescription;
  let calls = 0;
  const fetcher = (async (url: string | URL | Request) => {
    calls += 1;
    const endpoint = String(url);
    if (endpoint.endsWith('/website/job')) {
      return encryptedResponse({ code: 0, data: job('job-1', '岗位一') });
    }
    return encryptedResponse({ code: 0, data: { jobStats: { total: 1 }, jobs: [listJob] } });
  }) as typeof fetch;

  const snapshot = await collectMokaSnapshot(config, {
    pageSize: 1,
    fetchDetails: true,
    fetcher,
    intervalMs: 0,
    detailIntervalMs: 0,
    now: () => new Date('2026-12-17T00:00:00Z'),
  });
  assert.equal(calls, 2);
  assert.equal(snapshot.scan.status, 'complete');
  assert.equal(snapshot.scan.request_count, 2);
  assert.equal(snapshot.jobs[0]!.requirements, '本科及以上。');
  assert.match(snapshot.jobs[0]!.description, /岗位职责/);
});

test('Moka 翻页遇到 429 时保留首批岗位并标记 partial', async () => {
  let calls = 0;
  const fetcher = (async (_url: string | URL | Request, init?: RequestInit) => {
    calls += 1;
    const body = JSON.parse(String(init?.body)) as { offset: number };
    if (body.offset === 0) {
      return encryptedResponse({ code: 0, data: { jobStats: { total: 2 }, jobs: [job('job-1', '岗位一')] } });
    }
    return plainResponse({ code: 429, msg: 'rate limited' }, 429);
  }) as typeof fetch;

  const snapshot = await collectMokaSnapshot(config, {
    pageSize: 1,
    fetcher,
    intervalMs: 0,
    now: () => new Date('2026-12-17T00:00:00Z'),
  });
  assert.equal(calls, 2);
  assert.equal(snapshot.scan.status, 'partial');
  assert.equal(snapshot.scan.unique_count, 1);
  assert.equal(snapshot.scan.failure_reason, 'restricted_http_429');
});
