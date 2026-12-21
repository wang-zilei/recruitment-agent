/** 验证字节适配器的计划映射、控件写入、增栏与失败边界。 */
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { build } from 'esbuild'
import { chromium } from 'playwright'
import { awardSchema, certificateSchema, educationSchema, experienceSchema, fieldSnapshotSchema, fillPlanSchema, languageSchema, pageSnapshotSchema, projectSchema } from '@recruitment/contracts'
import { emptyProfile } from '@recruitment/profile'
import { bytedanceSiteAdapter } from '../src/sites/bytedance'

const url = 'https://jobs.bytedance.com/campus/resume/edit'

function profile() {
  const result = emptyProfile()
  Object.assign(result.basic, { fullName: 'TEST_NAME', email: 'test@example.invalid', phone: '13800000000', idType: '居民身份证', idNumber: 'TEST_ID_NUMBER', wechat: 'TEST_WECHAT' })
  result.education = [educationSchema.parse({ id: 'TEST_EDU', schoolLocation: {}, school: '清华大学', college: 'TEST_COLLEGE', major: 'TEST_MAJOR', level: '硕士', studyMode: '全日制统招',
    tutorName: 'TEST_TUTOR', laboratory: 'TEST_LAB', researchDirection: 'TEST_DIRECTION', start: '2023-09', end: '2026-06' })]
  result.internships = [experienceSchema.parse({ id: 'TEST_INTERN', organization: 'TEST_COMPANY', role: 'TEST_ROLE', description: 'TEST_DESCRIPTION', start: '2025-06', end: '2025-09' })]
  result.projects = [projectSchema.parse({ id: 'TEST_PROJECT', name: 'TEST_PROJECT_NAME', role: 'TEST_PROJECT_ROLE', description: 'TEST_PROJECT_DESC', url: 'https://example.invalid/p', start: '2024-01', end: '2024-06' })]
  result.certificates = [certificateSchema.parse({ id: 'TEST_CERT', name: '教师资格证', description: 'TEST_CERT_DESC' })]
  result.languages = [languageSchema.parse({ id: 'TEST_LANG', name: '英语', proficiency: '熟练' })]
  result.awards = [awardSchema.parse({ id: 'TEST_AWARD', type: '竞赛奖项', name: 'ACM-ICPC 区域赛金奖', description: 'TEST_AWARD_DESC' })]
  result.selfEvaluation = 'TEST_EVALUATION'
  return result
}

test('字节计划按 spec 映射资料、别名和结构动作', () => {
  const field = (name: string, controlType: string, extra: Record<string, unknown> = {}) => fieldSnapshotSchema.parse({
    fieldId: `bytedance:basic:0:1:${name}`, sectionId: 'basic', name, label: name, controlType, recordIndex: 0, ...extra,
    evidence: { labelSource: 'adapter', controlSignals: [] },
  })
  const snapshot = pageSnapshotSchema.parse({
    snapshotVersion: 1, capturedAt: '2026-12-08', page: { platform: 'bytedance', url, hostname: 'jobs.bytedance.com', title: '' },
    sections: [{ sectionId: 'education', label: '教育经历', canonicalGroup: 'education' }],
    repeatableGroups: [{ groupId: 'bytedance:education', sectionId: 'education', label: '教育经历', canonicalGroup: 'education', recordCount: 0, addButtonId: 'bytedance:education:add' }],
    fields: [
      field('basic:name', 'text'),
      field('basic:email', 'text', { occupied: true }),
      field('basic:mobile', 'text'),
      field('basic:identification:type', 'select'),
      field('education:start_end_time', 'date_range'),
      field('education:degree', 'select'),
      field('education:label:实验室', 'text'),
      field('education:school', 'search_select'),
      field('education:label:学院', 'text', { occupied: true }),
      { ...field('bytedance:education:add', 'text'), fieldId: 'bytedance:education:add', sectionId: 'education', semanticRole: 'add_record', editable: true },
    ],
  })
  const plan = fillPlanSchema.parse(bytedanceSiteAdapter.plan(snapshot, profile()))
  const byField = new Map(plan.actions.map(action => [action.fieldId, action]))
  assert.equal(byField.get('bytedance:basic:0:1:basic:name')?.value, 'TEST_NAME')
  assert.equal(byField.get('bytedance:basic:0:1:basic:mobile')?.value, '13800000000')
  assert.equal(byField.get('bytedance:basic:0:1:basic:identification:type')?.value, '中国 - 居民身份证')
  assert.deepEqual(byField.get('bytedance:basic:0:1:education:start_end_time')?.value, ['2023-09', '2026-06'])
  assert.equal(byField.get('bytedance:basic:0:1:education:degree')?.value, '硕士')
  assert.equal(byField.get('bytedance:basic:0:1:education:school')?.type, 'select_option')
  assert.equal(byField.get('bytedance:basic:0:1:education:label:实验室')?.value, 'TEST_LAB')
  assert.equal(byField.get('bytedance:education:add')?.type, 'add_record')
  assert.equal(byField.get('bytedance:basic:0:1:basic:email')?.value, 'test@example.invalid')
  assert.equal(byField.get('bytedance:basic:0:1:education:label:学院')?.value, 'TEST_COLLEGE')
  assert.deepEqual(plan.manualFields, [])
  assert.deepEqual(plan.recordTasks, [{ groupId: 'bytedance:education', canonicalGroup: 'education', targetCount: 1 }])
  const empty = fillPlanSchema.parse(bytedanceSiteAdapter.plan(snapshot, emptyProfile()))
  assert.equal(empty.actions.filter(action => action.type !== 'add_record').length, 0)
  assert.equal(empty.actions.some(action => action.type === 'add_record'), false)
})

test('字节脱敏 DOM：采集、文本写入、下拉、日期范围、建议框与增栏', {
  skip: existsSync(chromium.executablePath()) ? false : '需要本机 Playwright Chromium 执行 DOM 回归',
}, async () => {
  const html = await readFile(new URL('../../fixtures/bytedance/application.html', import.meta.url), 'utf8')
  const adapter = await build({ entryPoints: [new URL('../src/sites/bytedance/index.ts', import.meta.url).pathname],
    bundle: true, write: false, format: 'iife', globalName: 'byteDanceFixture', platform: 'browser' })
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage({ serviceWorkers: 'block' })
    await page.route('**/*', route => route.request().isNavigationRequest()
      ? route.fulfill({ contentType: 'text/html; charset=utf-8', body: html }) : route.abort())
    await page.goto(url)
    await page.addScriptTag({ content: `${adapter.outputFiles[0].text}\nglobalThis.__name = fn => fn;` })
    const output = await page.evaluate(async facts => {
      const { bytedanceSiteAdapter: site } = (window as unknown as { byteDanceFixture: { bytedanceSiteAdapter: typeof bytedanceSiteAdapter } }).byteDanceFixture
      const options: Record<string, string[]> = {
        degree: ['博士', 'MBA', '硕士', '本科', '大专', '高中', '专职', '初中', '小学', '其他'],
        education_type: ['海外及港澳台', '统招全日制', '统招非全日制', '自考', '其他'],
        language: ['英语', '法语', '日语', '普通话'],
        proficiency: ['入门', '日常会话', '商务会话', '无障碍沟通', '母语'],
        identification: ['中国 - 居民身份证', '护照', '其他'],
        sns_type: ['微信', 'QQ', 'Github'],
        name: ['教师资格证', '其他'],
        school: ['清华大学', '北京大学'],
      }
      const rowOf = (node: Element) => node.closest('.ud-formily-item') as HTMLElement
      const makeRow = (id: string, i18n: string, kind: 'suggest' | 'textarea') => {
        const row = document.createElement('div')
        row.className = 'ud-formily-item ud-formily-item-layout-vertical'
        row.setAttribute('data-form-field-id', id)
        row.setAttribute('data-form-field-name', id)
        row.setAttribute('data-form-field-i18n-name', i18n)
        const label = document.createElement('div')
        label.className = 'ud-formily-item-label'
        label.innerHTML = `<div class="ud-formily-item-label-content"><span><label>${i18n}</label><span class="ud-formily-item-asterisk">*</span></span></div>`
        const control = document.createElement('div')
        control.className = 'ud-formily-item-control'
        const content = document.createElement('div')
        content.className = 'ud-formily-item-control-content'
        const component = document.createElement('div')
        component.className = 'ud-formily-item-control-content-component'
        component.innerHTML = kind === 'suggest'
          ? '<div class="ud__select" style="width:100%"><div class="ud__select__selector ud__select__selector-lg ud__select__selector-border-normal ud__select__selector-hide-arrow"><div class="ud__select__selector__content"><div class="ud__select__selector__search"><input class="ud__select__selector__search__input ud__native-input" role="combobox" type="search" value=""></div></div></div></div>'
          : '<div class="ud__textarea"><textarea></textarea></div>'
        content.append(component)
        control.append(content)
        row.append(label, control)
        return row
      }
      const fillCard = (module: HTMLElement, right: HTMLElement) => {
        const title = (module.querySelector('.applyFormModuleWrapper-title')?.textContent || '').trim()
        const card = document.createElement('div')
        card.className = 'apply-form-array-card__3QF2H'
        if (title.includes('竞赛') || title.includes('证书')) {
          card.append(makeRow('name', title.includes('竞赛') ? '竞赛名称' : '证书名称', 'suggest'), makeRow('desc', '描述', 'textarea'))
        } else {
          const template = document.querySelector('.apply-form-array-card__3QF2H')
          if (template) card.innerHTML = template.innerHTML
          card.querySelectorAll('input,textarea').forEach(node => { (node as HTMLInputElement).value = '' })
          card.querySelectorAll('.ud__select__selector__selectItem').forEach(node => node.remove())
          card.querySelectorAll('.ud__select__selector').forEach(node => node.classList.remove('ud__select__selector-not-empty'))
        }
        right.append(card)
      }
      const fieldIdOf = (node: Element) => rowOf(node)?.getAttribute('data-form-field-id') || ''
      const list = (id: string) => {
        const drop = document.createElement('div')
        drop.className = 'ud__select__dropdown ud__select__dropdown-placement-bottomLeft'
        const menu = document.createElement('div')
        menu.className = 'ud__select__list'
        for (const label of options[id] || []) {
          const item = document.createElement('div')
          item.className = 'ud__select__list__item'
          item.textContent = label
          menu.append(item)
        }
        drop.append(menu)
        return drop
      }
      const closeAll = () => document.querySelectorAll('.ud__select__dropdown, .throne-biz-date-range-picker-panel').forEach(node => node.remove())
      const panelFor = (input: HTMLInputElement, year: string, mode: 'month' | 'year') => {
        const panel = document.createElement('div')
        panel.className = 'throne-biz-date-range-picker-panel'
        panel.setAttribute('data-year', year)
        const rotate = document.createElement('button')
        rotate.className = 'ud__picker-panel-header-icon ud__picker-panel-header-collapse'
        const prev = document.createElement('button')
        prev.className = 'ud__picker-panel-header-icon'
        prev.setAttribute('data-nav', 'prev')
        const next = document.createElement('button')
        next.className = 'ud__picker-panel-header-icon'
        next.setAttribute('data-nav', 'next')
        panel.append(rotate, prev, next)
        if (mode === 'month') {
          const title = document.createElement('span')
          title.textContent = `${year}年`
          panel.append(title)
          for (let month = 1; month <= 12; month++) {
            const cell = document.createElement('div')
            cell.className = 'ud__picker__cell ud__picker-month-panel-cell'
            cell.textContent = `${String(month).padStart(2, '0')}月`
            panel.append(cell)
          }
        } else {
          const base = Number(year) - (Number(year) % 10)
          for (let offset = 0; offset < 20; offset++) {
            const cell = document.createElement('div')
            cell.className = 'ud__picker__cell ud__picker-year-panel-cell'
            cell.textContent = String(base + offset)
            panel.append(cell)
          }
        }
        panel.setAttribute('data-input', String([...document.querySelectorAll('.throne-biz-date-range-picker-input input')].indexOf(input)))
        document.body.append(panel)
      }
      const panelInput = (panel: Element) => [...document.querySelectorAll<HTMLInputElement>('.throne-biz-date-range-picker-input input')][Number(panel.getAttribute('data-input'))]
      document.addEventListener('click', event => {
        const target = event.target as Element
        const inPanel = target.closest('.throne-biz-date-range-picker-panel') as HTMLElement | null
        if (inPanel) {
          const rotate = target.closest('.ud__picker-panel-header-collapse') as HTMLElement | null
          if (rotate) { const year = inPanel.getAttribute('data-year') || '2026'; const input = panelInput(inPanel); inPanel.remove(); panelFor(input, year, 'year'); return }
          const nav = target.closest('.ud__picker-panel-header-icon') as HTMLElement | null
          if (nav && !nav.className.includes('collapse')) {
            const year = Number(inPanel.getAttribute('data-year') || '2026')
            const input = panelInput(inPanel)
            inPanel.remove()
            panelFor(input, String(nav.getAttribute('data-nav') === 'prev' ? year - 10 : year + 10), 'year')
            return
          }
          const yearCell = target.closest('[class*="year-panel-cell"]') as HTMLElement | null
          if (yearCell) { const input = panelInput(inPanel); inPanel.remove(); panelFor(input, (yearCell.textContent || '').trim(), 'month'); return }
          const monthCell = target.closest('.ud__picker-month-panel-cell') as HTMLElement | null
          if (monthCell) {
            const input = panelInput(inPanel)
            input.value = `${inPanel.getAttribute('data-year')}-${(monthCell.textContent || '').replace('月', '')}`
            inPanel.remove()
            return
          }
          return
        }
        const item = target.closest('.ud__select__list__item') as HTMLElement | null
        if (item && !/content|check/.test(item.className)) {
          const drop = item.closest('.ud__select__dropdown') as HTMLElement
          const scope = ((drop as unknown as { __owner?: Element }).__owner || document.querySelector('.ud-formily-item')) as HTMLElement
          const scopeSelector = scope.querySelector('.ud__select__selector') as HTMLElement | null
          const scopeSearch = scope.querySelector('.ud__select__selector__search__input') as HTMLInputElement | null
          const scopeFree = scope.querySelector('.ud__select input:not([type="search"])') as HTMLInputElement | null
          const text = (item.textContent || '').trim()
          if (scopeSelector) {
            const holder = scopeSelector.querySelector('.ud__select__selector__content') || scopeSelector
            const selected = document.createElement('span')
            selected.className = 'ud__select__selector__selectItem'
            selected.textContent = text
            holder.append(selected)
            scopeSelector.classList.add('ud__select__selector-not-empty')
          }
          if (scopeSearch) scopeSearch.value = text
          if (scopeFree) scopeFree.value = text
          drop.remove()
          return
        }
        const selectEl = target.closest('.ud__select') as HTMLElement | null
        const selectorEl = selectEl?.querySelector('.ud__select__selector') as HTMLElement | null
        const freeInput = selectEl?.querySelector('input:not([type="search"])') as HTMLInputElement | null
        if (selectEl && (selectorEl || freeInput)) {
          const open = document.querySelector('.ud__select__dropdown')
          if (open) { open.remove(); return }
          closeAll()
          const row = rowOf(selectEl)
          const id = fieldIdOf(selectEl)
          const render = (keyword: string) => {
            document.querySelectorAll('.ud__select__dropdown').forEach(node => node.remove())
            const drop = list(id)
            for (const entry of [...drop.querySelectorAll('.ud__select__list__item')]) {
              if (keyword && !(entry.textContent || '').includes(keyword)) entry.remove()
            }
            ;(drop as unknown as { __owner: Element }).__owner = row
            document.body.append(drop)
          }
          render('')
          const searchInput = selectEl.querySelector('.ud__select__selector__search__input') as HTMLInputElement | null
          if (searchInput && !searchInput.readOnly) searchInput.addEventListener('input', () => render(searchInput.value))
          return
        }
        const gateLabel = target.closest('.applyFormModuleWrapper-no-experience') as HTMLElement | null
        if (gateLabel) {
          const input = gateLabel.querySelector('input[type="checkbox"]') as HTMLInputElement
          input.checked = !input.checked
          input.setAttribute('aria-checked', String(input.checked))
          const module = gateLabel.closest('[class*="applyFormModuleWrapper__"]') as HTMLElement
          const right = module.querySelector(':scope > .applyFormModuleWrapper-right') as HTMLElement
          if (!input.checked) {
            fillCard(module, right)
            module.classList.remove('applyFormModuleWrapper-placeholder')
          } else {
            right.querySelectorAll('[class*="apply-form-array-card__"]').forEach(node => node.remove())
            module.classList.add('applyFormModuleWrapper-placeholder')
          }
          return
        }
        const add = target.closest('[class*="apply-form-array-card-add"], [class*="apply-form-array-card-operate"] button') as HTMLElement | null
        if (add && !add.className.includes('delete')) {
          const module = add.closest('[class*="applyFormModuleWrapper__"]') as HTMLElement
          const right = module.querySelector(':scope > .applyFormModuleWrapper-right') as HTMLElement
          fillCard(module, right)
          return
        }
        const rangeInput = target.closest('.throne-biz-date-range-picker-input input') as HTMLInputElement | null
        if (rangeInput) { closeAll(); panelFor(rangeInput, '2026', 'month'); return }
      })
      const signal = new AbortController().signal
      const results: { fieldId: string; status: string; reason: string }[] = []
      const executed: typeof plan.actions = []
      const college = document.querySelector<HTMLInputElement>('.ud-formily-item[data-form-field-i18n-name="学院"] input')!
      college.value = 'TEST_OLD_COLLEGE'
      let snapshot = site.capture(document)
      let plan = site.plan(snapshot, facts as Parameters<typeof site.plan>[1])
      const attempted = new Set<string>()
      for (let guard = 0; guard < 60; guard++) {
        const next = plan.actions.filter(action => !attempted.has(action.actionId))
        if (!next.length) break
        const action = next[0]
        attempted.add(action.actionId)
        const outcome = await site.execute(document, action, signal)
        results.push({ fieldId: action.fieldId, status: outcome.status, reason: outcome.reason })
        executed.push(action)
        // 增栏会改变页面结构：成功后重新采集并重新规划，与运行时一致。
        if (outcome.status === 'filled' && action.type === 'add_record') {
          snapshot = site.capture(document)
          plan = site.plan(snapshot, facts as Parameters<typeof site.plan>[1])
        }
      }
      return {
        snapshot, plan, results, college: college.value,
        verify: executed.map(action => site.verify(document, action)),
        verifyPairs: executed.map((action, index) => `${action.type}:${action.fieldId}:${site.verify(document, action)}`),
        gateChecked: !!document.querySelector<HTMLInputElement>('.applyFormModuleWrapper-no-experience input[type="checkbox"]')?.checked,
        competitionName: (() => {
          const row = [...document.querySelectorAll('.ud-formily-item[data-form-field-id="name"]')].find(item => item.getAttribute('data-form-field-i18n-name') === '竞赛名称')
          return (row?.querySelector('input') as HTMLInputElement | null)?.value || ''
        })(),
        competitionDesc: (() => {
          const row = [...document.querySelectorAll('.ud-formily-item[data-form-field-id="desc"]')].find(item => item.closest('[class*="applyFormModuleWrapper__"]')?.textContent?.includes('竞赛'))
          return (row?.querySelector('textarea') as HTMLTextAreaElement | null)?.value || ''
        })(),
      }
    }, profile() as unknown as Record<string, unknown>)
    const fields = output.snapshot.fields
    assert.ok(fields.some(field => field.name === 'basic:name'))
    assert.ok(fields.some(field => field.name === 'education:label:学院' && field.occupied && field.editable))
    assert.equal(output.college, 'TEST_COLLEGE')
    assert.equal(output.results.length, new Set(output.results.map(result => result.fieldId)).size)
    assert.ok(fields.some(field => field.semanticRole === 'add_record'))
    const failed = output.results.filter(item => item.status !== 'filled')
    assert.deepEqual(failed, [])
    assert.equal(output.gateChecked, false)
    // 竞赛名称没有精确候选时退回「其他」，原始名称写进描述。
    assert.equal(output.competitionName, '其他')
    assert.ok(output.competitionDesc.includes('ACM-ICPC 区域赛金奖'))
    assert.deepEqual((output as unknown as { verifyPairs: string[] }).verifyPairs.filter(item => item.endsWith('false')), [])
    assert.ok(output.verify.every(Boolean))
  } finally {
    await browser.close()
  }
})
