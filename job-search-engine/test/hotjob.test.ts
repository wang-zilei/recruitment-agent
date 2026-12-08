/** Hotjob/大易分页响应的脱敏契约测试。 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { collectHotjobSnapshot, hotjobDetailUrl, normalizeHotjobJob, type HotjobSourceConfig } from '../src/collectors';

const config: HotjobSourceConfig = {
  companyName: '示例公司',
  entryUrl: 'https://wecruit.hotjob.cn/SU62302d64bef57c4972f79a87/pb/school.html',
  suiteKey: 'SU62302d64bef57c4972f79a87',
  listEndpoint: 'https://wecruit.hotjob.cn/wecruit/positionInfo/listPosition/SU62302d64bef57c4972f79a87?iSaJAx=isAjax&request_locale=zh_CN',
  scope: { recruitment_types: ['campus'], batches: ['2027'], description: '合成校招列表' },
};

function item(id: string, title: string) {
  return {
    postId: id,
    postName: title,
    workContent: '负责岗位相关工作。',
    serviceCondition: '本科及以上学历。',
    workPlaceStr: '上海市、北京市',
    department: '研发中心',
    postTypeName: '研发类',
    projectName: '校园招聘',
    publishDate: '2026-09-01 10:00:00',
    endDate: '3000-01-01 00:00:00',
    recruitType: 1,
  };
}

function response(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json' } });
}

test('Hotjob 岗位字段规范化并保留租户详情路由', () => {
  const normalized = normalizeHotjobJob(item('post-1', '研发工程师'), config);
  assert.ok(normalized);
  assert.equal(normalized.source_job_id, 'post-1');
  assert.equal(normalized.recruitment_type, 'campus');
  assert.deepEqual(normalized.locations, ['上海市', '北京市']);
  assert.equal(normalized.expires_at, null);
  assert.equal(normalized.detail_url, 'https://wecruit.hotjob.cn/SU62302d64bef57c4972f79a87/pb/posDetail.html?postId=post-1&postType=1');
});

test('Hotjob mc 入口生成用户可打开的详情页', () => {
  const mcConfig: HotjobSourceConfig = {
    ...config,
    entryUrl: 'https://wecruit.hotjob.cn/SU62302d64bef57c4972f79a87/mc/index',
  };
  assert.equal(
    hotjobDetailUrl(mcConfig, 'post-2', '2'),
    'https://wecruit.hotjob.cn/SU62302d64bef57c4972f79a87/mc/detail?postId=post-2&recruitType=2',
  );
});

test('Hotjob 多页列表按 dataCount 对账为 complete', async () => {
  let calls = 0;
  const fetcher = (async (_url: string | URL | Request, init?: RequestInit) => {
    calls += 1;
    const params = new URLSearchParams(String(init?.body));
    const page = Number(params.get('currentPage'));
    if (page === 1) {
      return response({ state: '200', type: 'success', data: { pageForm: { totalPage: 2, pageSize: 2, currentPage: 1, dataCount: 3, pageData: [item('post-1', '岗位一'), item('post-2', '岗位二')] } } });
    }
    return response({ state: '200', type: 'success', data: { pageForm: { totalPage: 2, pageSize: 2, currentPage: 2, dataCount: 3, pageData: [item('post-3', '岗位三')] } } });
  }) as typeof fetch;
  const snapshot = await collectHotjobSnapshot(config, { fetcher, pageSize: 2, intervalMs: 0, recruitTypes: ['1'], now: () => new Date('2026-12-07T10:00:00Z') });

  assert.equal(calls, 2);
  assert.equal(snapshot.scan.status, 'complete');
  assert.equal(snapshot.scan.source_reported_total, 3);
  assert.equal(snapshot.scan.unique_count, 3);
  assert.equal(snapshot.jobs[0]!.title, '岗位一');
});

test('Hotjob 429 后保留已取得页面并标记 partial', async () => {
  let calls = 0;
  const fetcher = (async () => {
    calls += 1;
    if (calls === 1) return response({ state: '200', data: { pageForm: { totalPage: 2, pageSize: 1, dataCount: 2, pageData: [item('post-1', '岗位一')] } } });
    return response('', 429);
  }) as typeof fetch;
  const snapshot = await collectHotjobSnapshot(config, { fetcher, pageSize: 1, intervalMs: 0, recruitTypes: ['1'], now: () => new Date('2026-12-07T10:00:00Z') });
  assert.equal(snapshot.scan.status, 'partial');
  assert.equal(snapshot.scan.unique_count, 1);
  assert.equal(snapshot.scan.failure_reason, 'restricted_http_429');
});

test('Hotjob 合并校招与社招并按岗位补抓详情', async () => {
  let listCalls = 0;
  let detailCalls = 0;
  const fetcher = (async (url: string | URL | Request, init?: RequestInit) => {
    const target = String(url);
    const params = new URLSearchParams(String(init?.body));
    if (target.includes('listPositionDetail')) {
      detailCalls += 1;
      const postId = params.get('postId')!;
      const recruitType = params.get('recruitType');
      return response({
        state: '200',
        data: {
          ...item(postId, postId === 'post-1' ? '校招岗位' : '社招岗位'),
          workContent: `${recruitType}类职责原文`,
          serviceCondition: `${recruitType}类要求原文`,
        },
      });
    }
    listCalls += 1;
    const recruitType = params.get('recruitType');
    const post = recruitType === '1' ? item('post-1', '校招岗位') : item('post-2', '社招岗位');
    return response({ state: '200', data: { pageForm: { totalPage: 1, pageSize: 10, dataCount: 1, pageData: [post] } } });
  }) as typeof fetch;

  const snapshot = await collectHotjobSnapshot(config, {
    fetcher,
    intervalMs: 0,
    recruitTypes: ['1', '2'],
    fetchDetails: true,
    detailIntervalMs: 0,
    now: () => new Date('2026-12-07T10:00:00Z'),
  });

  assert.equal(listCalls, 2);
  assert.equal(detailCalls, 2);
  assert.equal(snapshot.scan.status, 'complete');
  assert.equal(snapshot.scan.unique_count, 2);
  assert.ok(snapshot.jobs.every((job) => job.description && job.requirements));
});
