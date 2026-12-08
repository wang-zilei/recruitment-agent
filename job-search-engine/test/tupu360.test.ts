/** Tupu360 HTML 列表、offset 分页和详情文本的脱敏契约测试。 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { collectTupu360Snapshot, parseTupu360DetailHtml, parseTupu360ListHtml, type Tupu360SourceConfig } from '../src/collectors';

const config: Tupu360SourceConfig = {
  companyName: '示例公司',
  entryUrl: 'https://careersite.tupu360.com/example/position/index?recruitmentType=CAMPUSRECRUITMENT',
  tenantId: 'example',
  listEndpoint: 'https://careersite.tupu360.com/example/position/nextPageList',
  recruitmentType: 'campus',
  scope: { recruitment_types: ['campus'], batches: [], description: '合成校招列表' },
};

function item(id: string, title: string, date = '2026-12-07') {
  return `
    <div class="position-item event-vertical" data-action="positionItem" pid="${id}" recruitment="CAMPUSRECRUITMENT">
      <div class="position-item-container">
        <div class="position-name"><h4 class="title"><span class="icons i-title"></span><span class="txt">${title}</span></h4></div>
        <div class="position-extend"><ul class="extend"><li class="ele e-city"><span class="txt">工作城市：辽宁省-大连</span></li></ul><div class="time">发布于: ${date}</div></div>
      </div>
    </div>`;
}

function listPage(items: string[], count?: number): string {
  return `<div class="card-position-list" id="position-list"${count === undefined ? '' : ` positionCount="${count}"`}><div class="position-list">${items.join('')}</div></div>`;
}

function htmlResponse(value: string, status = 200): Response {
  return new Response(value, { status, headers: { 'content-type': 'text/html; charset=utf-8' } });
}

test('Tupu360 列表 HTML 保留稳定 positionId、地点和招聘类型', () => {
  const jobs = parseTupu360ListHtml(listPage([item('abc123', '研发工程师')], 1), config);
  assert.equal(jobs.length, 1);
  assert.equal(jobs[0]!.source_job_id, 'abc123');
  assert.equal(jobs[0]!.recruitment_type, 'campus');
  assert.deepEqual(jobs[0]!.locations, ['辽宁省-大连']);
  assert.equal(jobs[0]!.posted_at, '2026-12-06T16:00:00.000Z');
  assert.equal(
    jobs[0]!.detail_url,
    'https://careersite.tupu360.com/example/position/detail?positionId=abc123&recruitmentType=CAMPUSRECRUITMENT&currentLang=zh_CN',
  );
});

test('Tupu360 offset/max 翻页按 positionCount 对账为 complete', async () => {
  let listCalls = 0;
  const fetcher = (async (url: string | URL | Request, init?: RequestInit) => {
    if (String(url).includes('/position/index')) return htmlResponse(listPage([], 3));
    listCalls += 1;
    const params = new URLSearchParams(String(init?.body));
    const offset = Number(params.get('offset'));
    assert.equal(params.get('max'), '2');
    if (offset === 0) return htmlResponse(listPage([item('a1', '岗位一'), item('a2', '岗位二')]));
    return htmlResponse(listPage([item('a3', '岗位三')]));
  }) as typeof fetch;

  const snapshot = await collectTupu360Snapshot(config, { fetcher, pageSize: 2, intervalMs: 0, now: () => new Date('2026-12-08T00:00:00Z') });
  assert.equal(listCalls, 2);
  assert.equal(snapshot.scan.status, 'complete');
  assert.equal(snapshot.scan.source_reported_total, 3);
  assert.equal(snapshot.scan.unique_count, 3);
  assert.deepEqual(snapshot.jobs.map((job) => job.source_job_id), ['a1', 'a2', 'a3']);
});

test('Tupu360 详情页补齐职责与任职要求', () => {
  const html = `
    <input type="hidden" id="positionName" value="研发工程师">
    <input type="hidden" id="positionId" value="a1">
    <input type="hidden" id="positionStatus" value="PUBLISHING">
    <div class="position-description mt-4"><p><b>Job Description:</b></p><p>负责平台开发。</p><p><b>Qualifications:</b></p><ul><li>本科及以上学历。</li></ul></div>
    <script></script>`;
  const detail = parseTupu360DetailHtml(html);
  assert.ok(detail);
  assert.equal(detail.sourceJobId, 'a1');
  assert.equal(detail.status, 'PUBLISHING');
  assert.match(detail.description, /负责平台开发/);
  assert.match(detail.requirements, /本科及以上学历/);
});

test('Tupu360 可选详情抓取与列表岗位 ID 对齐', async () => {
  const fetcher = (async (url: string | URL | Request) => {
    const target = String(url);
    if (target.includes('/position/index')) return htmlResponse(listPage([], 1));
    if (target.includes('/position/detail')) {
      return htmlResponse(`
        <input type="hidden" id="positionName" value="岗位一">
        <input type="hidden" id="positionId" value="a1">
        <input type="hidden" id="positionStatus" value="PUBLISHING">
        <div class="position-description"><p>负责平台开发。</p><p>任职要求</p><p>本科及以上学历。</p></div><script></script>`);
    }
    return htmlResponse(listPage([item('a1', '岗位一')]));
  }) as typeof fetch;

  const snapshot = await collectTupu360Snapshot(config, {
    fetcher,
    pageSize: 10,
    intervalMs: 0,
    fetchDetails: true,
    detailIntervalMs: 0,
    now: () => new Date('2026-12-08T00:00:00Z'),
  });
  assert.equal(snapshot.scan.status, 'complete');
  assert.equal(snapshot.jobs[0]!.description.includes('负责平台开发'), true);
  assert.equal(snapshot.jobs[0]!.requirements.includes('本科及以上学历'), true);
});
