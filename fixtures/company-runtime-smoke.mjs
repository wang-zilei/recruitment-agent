/** Exercise the real runtime on inert company-shaped fixtures, without any site requests. */
const { readFileSync } = await import('node:fs')
const { execFileSync } = await import('node:child_process')
const repo = '/Users/admin/Documents/ChatGPT/recruitment-agent'
const bundle = execFileSync(`${repo}/node_modules/.bin/esbuild`, [
  'scripts/company-runtime-api.ts', '--bundle', '--format=iife', '--global-name=CompanyRuntimeFixture',
], { cwd: repo, encoding: 'utf8', maxBuffer: 20 * 1024 * 1024 })
const name = 'Company runtime isolated integration'
const existing = (await listTaskSpaces()).find(space => space.name === name)
if (existing && existing.ownership !== 'agent') throw new Error('fixture_space_user_controlled')
const task = await taskSpace(existing?.id ?? name)
const page = task.page('p1')
console.log({ taskSpaceId: task.spaceId, page: page.label })
for (const company of ['alibaba', 'bytedance']) {
  const html = readFileSync(`${repo}/fixtures/${company}/application.html`, 'utf8')
  for (const scenario of ['normal', 'cancel', 'changed', 'mid-capture', 'structure-mismatch']) {
    await page.goto(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`)
    const result = await page.evaluate(async ({ bundle, company, scenario }) => {
      if (location.protocol !== 'data:') throw new Error('local_fixture_required')
      if (!globalThis.crypto?.randomUUID) Object.defineProperty(globalThis.crypto, 'randomUUID', { value: () => 'TEST_UUID', configurable: true })
      const api = new Function(`${bundle}\nreturn CompanyRuntimeFixture;`)()
      const url = company === 'alibaba' ? 'https://campus-talent.alibaba.com/personal/resume' : 'https://jobs.bytedance.com/campus/resume/edit'
      // Only Document.URL is synthetic. Location stays data: and no production origin is visited.
      Object.defineProperty(document, 'URL', { configurable: true, value: url })
      const data = api.emptyProfile()
      Object.assign(data.basic, { fullName: 'TEST_NAME', email: 'test@example.invalid' })
      data.education = [api.educationSchema.parse({ id: 'TEST_EDU', college: 'TEST_COLLEGE', schoolLocation: {} })]
      data.internships = ['A', 'B'].map(id => api.experienceSchema.parse({ id, organization: `TEST_ORG_${id}`, description: `TEST_DESCRIPTION_${id}` }))
      data.selfEvaluation = 'TEST_EVALUATION'
      const calls = []
      let snapshot, clientPlan, outcome, clicks = 0, submits = 0, confirmations = 0
      document.addEventListener('click', () => { clicks++ })
      document.addEventListener('submit', e => { e.preventDefault(); submits++ })
      window.confirm = () => { confirmations++; return scenario !== 'cancel' }
      const selector = company === 'alibaba' ? '#name' : 'input[data-form-field-id="name"]'
      const first = document.querySelector(selector)
      if (scenario === 'changed') {
        document.addEventListener('input', e => {
          if (e.target !== first && first.value) first.value = ''
        })
      }
      if (scenario === 'structure-mismatch') {
        document.querySelector(company === 'alibaba' ? '#personalInfo' : '.ud-formily-layout').remove()
      }
      const transport = {
        loadWorkspace: async () => ({ resumes: [{ id: 'TEST_RESUME', name: 'TEST_CONFIRMED', revision: 1, updatedAt: '', profile: data }], activeResumeId: 'TEST_RESUME', installId: 'TEST_DEVICE', connected: true, offline: false }),
        selectResume: async () => {},
        createSession: async input => { calls.push('create'); return 'TEST_SESSION' },
        analyze: async (_id, input) => {
          calls.push('capture'); snapshot = input
          return api.pageModelSchema.parse({ status: 'page_analyzed', pageType: 'application_form', fields: [], sections: input.sections, repeatableGroups: input.repeatableGroups })
        },
        plan: async () => { throw new Error('company_route_must_not_ask_server_for_answers') },
        clientPlan: async (_id, input) => { calls.push('plan'); clientPlan = input },
        event: async (_id, input) => {
          calls.push(input.event)
          if (input.event === 'filled') outcome = input
          if (scenario === 'mid-capture' && input.event === 'started') {
            const concurrent = runtime.capture()
            if (JSON.stringify(concurrent.fields) !== JSON.stringify(snapshot.fields)) throw new Error('mid_run_capture_changed_bindings')
          }
        },
        saveLog: async () => { calls.push('log') },
        popup: async () => { throw new Error('native_only_fixture') },
      }
      const runtime = new api.RecruitmentRuntime(document, transport)
      const result = await runtime.startFill()
      const assert = (ok, reason) => { if (!ok) throw new Error(`${company}:${scenario}:${reason}`) }
      assert(clicks === 0 && submits === 0, 'dangerous_dom_actions')
      if (scenario === 'structure-mismatch') {
        assert(result.reason === 'site_structure_unavailable', 'no_fallback_after_owned_site_mismatch')
        assert(calls.every(c => c === 'log') && confirmations === 0, 'no_execution_on_mismatch')
      } else if (scenario === 'cancel') {
        assert(result.reason === 'site_not_confirmed' && first.value === '', 'cancel_preserves_page')
        assert(calls.every(c => c === 'log') && confirmations === 1, 'cancel_no_session_or_write')
      } else {
        assert(result.detection.reason === `site_${company}`, 'independent_company_route')
        assert(result.status === 'closed' && outcome?.event === 'filled', 'results_acknowledged')
        assert(result.coverage.unaccounted === 0, 'all_captured_fields_accounted')
        assert(snapshot.page.platform === company && clientPlan.platform === company, 'session_platform')
        assert(snapshot.fields.every(f => f.currentValue === ''), 'snapshot_no_values')
        assert(!JSON.stringify({ snapshot, clientPlan, outcome }).includes('TEST_NAME'), 'transport_no_answers')
        assert(calls.join(',') === 'create,capture,plan,started,filled,log', 'session_sequence')
        assert(clientPlan.actions.every(a => Object.keys(a).sort().join(',') === 'actionId,fieldId,type'), 'metadata_only_plan')
        if (scenario === 'normal' || scenario === 'mid-capture') assert(result.summary.failed === 0 && result.summary.filled >= 3, 'verified_writes')
        else assert(result.results.some(f => f.status === 'failed' && f.reason === 'readback_changed_after_write'), 'stable_final_readback')
      }
      await runtime.destroy()
      return { company, scenario, status: result.status, reason: result.reason, summary: result.summary, coverage: result.coverage, confirmations, clicks, submits }
    }, { bundle, company, scenario })
    console.log(JSON.stringify(result))
  }
}
