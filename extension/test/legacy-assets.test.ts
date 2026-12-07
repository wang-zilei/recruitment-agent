/** 文件作用：验证旧版简历小填填插件资产已进入新 MV3 构建入口。 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import vm from 'node:vm'
import { LEGACY_CONTENT_FILES } from '../src/background.js'

test('migrated legacy plugin assets are included in the content script order', async () => {
  const manifest = JSON.parse(await readFile(resolve(import.meta.dirname, '../manifest.json'), 'utf8')) as { content_scripts: { js: string[] }[] }
  assert.deepEqual(manifest.content_scripts[0].js, LEGACY_CONTENT_FILES)
  for (const file of LEGACY_CONTENT_FILES) {
    if (file === 'content.js') await readFile(resolve(import.meta.dirname, '../src/content.ts'))
    else await readFile(resolve(import.meta.dirname, '..', file))
  }
})

test('toolbar action uses the side panel without a page overlay', async () => {
  const manifest = JSON.parse(await readFile(resolve(import.meta.dirname, '../manifest.json'), 'utf8')) as {
    action: Record<string, unknown>
    icons: Record<string, string>
    side_panel: { default_path: string }
  }
  const sidepanel = await readFile(resolve(import.meta.dirname, '../sidepanel.html'), 'utf8')
  const content = await readFile(resolve(import.meta.dirname, '../src/content.ts'), 'utf8')
  assert.equal(manifest.action.default_popup, undefined)
  assert.deepEqual(manifest.action.default_icon, manifest.icons)
  assert.equal(manifest.side_panel.default_path, 'sidepanel.html')
  assert.doesNotMatch(sidepanel, /data-auto-start="true"/)
  assert.doesNotMatch(content, /mountFloating|data-recruitment-ui/)
})

test('JD legacy helpers use field-level rows and current profile semantics', async () => {
  const mappingSource = await readFile(resolve(import.meta.dirname, '../legacy/mapping.js'), 'utf8')
  const profileSource = await readFile(resolve(import.meta.dirname, '../legacy/profile.js'), 'utf8')
  const adapterSource = await readFile(resolve(import.meta.dirname, '../legacy/jd-adapter.js'), 'utf8')
  const antdSource = await readFile(resolve(import.meta.dirname, '../legacy/antd.js'), 'utf8')
  const root: Record<string, any> = {}
  vm.runInNewContext(mappingSource, { globalThis: root })
  vm.runInNewContext(profileSource, { globalThis: root })

  assert.equal(root.JdPocMapping.cityToken('河南省 / 驻马店市 / 上蔡县'), '驻马店')
  assert.equal(root.JdPocMapping.mapOption(root.JdPocMapping.STUDY_MODE_MAP, '全日制统招').value, '全日制')
  assert.equal(JSON.stringify(root.JdPocMapping.majorCategoryPath('计算机类')), JSON.stringify(['工学', '计算机类']))
  assert.equal(root.JdPocMapping.awardType('荣誉称号', '', ''), '评优表彰')
  assert.equal(root.JdPocMapping.awardType('竞赛奖项', '', ''), '竞赛奖项')
  assert.equal(root.JdPocMapping.normalizeDate('2024年2月29日').value, '2024-02-29')
  assert.equal(root.JdPocMapping.normalizeDate('2023-02-29').reason, 'date_precision_or_format')
  assert.equal(root.JdPocMapping.normalizeDate('2024-02').reason, 'date_precision_insufficient')
  assert.equal(root.JdPocMapping.normalizeDate('至今').reason, 'ongoing_not_supported')
  const profile = root.JdPocProfile.flattenProfile({
    basic: {},
    education: [{ level: '本科', academicDegree: '学士学位', degree: '', majorRanking: '前10%', tutorName: '导师', researchDirection: '研究方向' }],
    campusActivities: [{ name: '活动', organization: '社团', role: '负责人', description: '描述', start: '2025-09-01', end: '2026-06-30' }],
    awards: [{ type: '竞赛奖项', name: '比赛', level: '国家级', description: '说明' }],
  })
  assert.equal(profile.education[0].degree, '本科')
  assert.equal(profile.education[0].ranking, '前10%')
  assert.equal(profile.education[0].researchDirection, '研究方向')
  assert.equal(profile.campusActivities[0].name, '活动')
  assert.equal(profile.awards[0].type, '竞赛奖项')
  assert.match(adapterSource, /\[class\*='fieldItem'\]/)
  assert.match(adapterSource, /parts\.slice\(0, 2\)/)
  assert.match(adapterSource, /fillCampusActivities/)
  assert.match(adapterSource, /dateRangeEndPicker___fhag9/)
  assert.doesNotMatch(antdSource, /\.\.\.document\.querySelectorAll\("\.ant-select-search__field"\)/)
  assert.match(antdSource, /exact\.length === 1/)
  assert.match(antdSource, /replace\(\/相关\/g/)
})
