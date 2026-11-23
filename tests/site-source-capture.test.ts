/** Test development source collector helpers without opening a browser or touching a site. */
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  classifyAsset,
  safeAssetName,
  safeDisplayUrl,
  slugifySiteName,
  sourceMapReferences,
  timestampDirectory,
} from '../scripts/site-source-capture-lib'

test('source collector creates stable, filesystem-safe site and asset names', () => {
  assert.equal(slugifySiteName('app.mokahr.com'), 'app-mokahr-com')
  assert.equal(slugifySiteName(' Moka 招聘 '), 'moka-招聘')
  assert.equal(safeAssetName('https://static.example.com/a/app.2026.js?v=1#x'), 'app.2026.js')
  assert.equal(safeAssetName('https://static.example.com/'), 'asset')
  assert.equal(timestampDirectory(new Date('2026-11-23T10:20:30.456Z')), '2026-11-23T10-20-30-456Z')
})

test('source collector strips credentials, query and fragment from recorded URLs', () => {
  assert.equal(
    safeDisplayUrl('https://user:secret@app.mokahr.com/path?token=hidden#/apply'),
    'https://app.mokahr.com/path',
  )
  assert.equal(safeDisplayUrl('not-a-url'), 'about:blank')
})

test('source collector classifies only loaded code and document assets', () => {
  assert.equal(classifyAsset('document', 'https://example.com/apply', 'text/html'), 'html')
  assert.equal(classifyAsset('script', 'https://static.example.com/app.js', 'application/javascript'), 'js')
  assert.equal(classifyAsset('stylesheet', 'https://static.example.com/app.css', 'text/css'), 'css')
  assert.equal(classifyAsset('source-map', 'https://static.example.com/app.js.map', 'application/json'), 'map')
  assert.equal(classifyAsset('xhr', 'https://example.com/private.json', 'application/json'), null)
  assert.equal(classifyAsset('image', 'https://example.com/logo.png', 'image/png'), 'image')
})

test('source collector finds relative and absolute source map references', () => {
  assert.deepEqual(
    sourceMapReferences('x\n//# sourceMappingURL=app.js.map\ny\n//# sourceMappingURL=https://cdn.example.com/vendor.map'),
    ['app.js.map', 'https://cdn.example.com/vendor.map'],
  )
  assert.deepEqual(sourceMapReferences('//# sourceMappingURL=data:application/json;base64,abc'), [])
})
