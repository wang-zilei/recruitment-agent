/** 文件作用：验证旧版简历小填填插件资产已进入新 MV3 构建入口。 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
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
