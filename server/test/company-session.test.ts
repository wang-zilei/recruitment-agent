/** Company-local FillPlans use the same audited Session protocol without uploading answers. */
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { calculateFieldCoverage, pageSnapshotSchema, type FieldResult } from '@recruitment/contracts'
import { VERSION } from '../../extension/src/client'
import { field, harness } from './helpers'

for (const [platform, url, parser] of [
  ['alibaba', 'https://campus-talent.alibaba.com/personal/resume', 'alibaba-atlantis-v1'],
  ['bytedance', 'https://jobs.bytedance.com/campus/resume/edit', 'bytedance-formily-ud-v1'],
] as const) {
  test(`${platform} client plan records platform, parser and full unique-field coverage`, async t => {
    const h = await harness(t)
    const page = pageSnapshotSchema.parse({
      snapshotVersion: 1, capturedAt: '2026-12-04', page: { url, hostname: new URL(url).hostname, title: 'TEST_FORM', platform },
      sections: [{ sectionId: 'basic', label: '基本信息', canonicalGroup: 'basic' }], repeatableGroups: [],
      fields: [field('name', '姓名'), field('file', '简历附件', { controlType: 'file', editable: false })],
    })
    const created = await h.request('/v1/sessions', h.auth.token, {
      installId: 'TEST_DEVICE', extensionVersion: VERSION, runtimeVersion: VERSION, platform, parser,
      hostname: page.page.hostname, pageUrl: url, company: 'TEST_COMPANY', position: '', resumeId: h.resume.id,
    })
    const path = `/v1/sessions/${created.sessionId}`
    await h.request(`${path}/analyze-page`, created.sessionToken, page)
    const input = { runtimeVersion: VERSION, platform, parser, actions: [{ actionId: 'fill:name', fieldId: 'name', type: 'set_text' }], manualFieldIds: ['file'] }
    await h.request(`${path}/client-plan`, created.sessionToken, input)
    await h.request(`${path}/client-plan`, created.sessionToken, {
      ...input, actions: [{ ...input.actions[0], value: 'PRIVATE_TEST_ANSWER' }],
    }, 'POST', 400)
    await h.request(`${path}/client-event`, created.sessionToken, { event: 'started' })
    const results: FieldResult[] = [
      { actionId: 'fill:name', fieldId: 'name', status: 'filled', verified: true },
      { actionId: 'manual:file', fieldId: 'file', status: 'manual', verified: false, reason: 'user_only_control' },
    ]
    const summary = { filled: 1, failed: 0, manual: 1, skipped: 0 }
    const coverage = calculateFieldCoverage(page.fields, results)
    await h.request(`${path}/client-event`, created.sessionToken, { event: 'filled', results, summary, coverage })
    const saved = await h.request(path, h.auth.token)
    assert.equal(saved.status, 'closed')
    assert.equal(saved.platform, platform)
    assert.equal(saved.parser, parser)
    assert.equal(saved.runtimeVersion, VERSION)
    assert.deepEqual(saved.summary, summary)
    assert.deepEqual(saved.coverage, coverage)
    assert.equal(saved.coverage.unaccounted, 0)
    assert.doesNotMatch(JSON.stringify(saved), /PRIVATE_TEST_ANSWER/)
    assert.doesNotMatch(await readFile(h.dataFile, 'utf8'), /PRIVATE_TEST_ANSWER/)
  })
}
