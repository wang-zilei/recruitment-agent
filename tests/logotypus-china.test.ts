/** Check China logo download labels and XML validation without network access. */
import assert from 'node:assert/strict'
import test from 'node:test'
import { normalizeName, parseHtml, parseXml, validateSvg } from '../scripts/fetch-logotypus-china'

const source = {
  id: 'test-country-snapshot',
  timestamp: '20261008193941',
  url: 'https://logotyp.us/country/china/',
  kind: 'html' as const,
}

test('logo labels remove page descriptions without altering brand words', () => {
  assert.equal(normalizeName('Anker logo vector - free SVG download'), 'Anker')
  assert.equal(normalizeName('Shanghai Airlines Logo Preview'), 'Shanghai Airlines')
  assert.equal(normalizeName('Bank of ChinaLogo'), 'Bank of ChinaLogo')
  assert.equal(normalizeName('Gnoce Logo'), 'Gnoce')
})

test('SVG validation accepts XML declarations and rejects invalid or non-SVG roots', () => {
  const encode = (value: string) => new TextEncoder().encode(value)
  const valid = '<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0h10v10H0z"/></svg>'
  assert.doesNotThrow(() => validateSvg(encode(valid)))
  assert.doesNotThrow(() => validateSvg(encode(`<?xml version="1.0"?>\n${valid}`)))
  assert.throws(() => validateSvg(encode(`<html><body>${valid}</body></html>`)), /html_response/)
  assert.throws(() => validateSvg(encode(`<root>${valid}</root>`)), /svg_root_invalid/)
  assert.throws(() => validateSvg(encode(valid.replace('</svg>', '<g></svg>'))), /svg_xml_invalid/)
  assert.throws(() => validateSvg(encode(`<!DOCTYPE svg [<!ENTITY x "test">]>${valid}`)), /svg_entity_declaration/)
})

test('HTML logo parsing accepts both file paths and excludes other origins or traversal', () => {
  const records = parseHtml(`<html><body>
    <img src=/file/anker.svg alt="Anker logo vector - free SVG download">
    <img alt="Shanghai Airlines Logo Preview" src='/files/shanghai-airlines.svg'>
    <img src="https://example.com/file/untrusted.svg" alt="Untrusted">
    <img src="/file/../escape.svg" alt="Escape">
    <img src="/file/test.svg?token=x" alt="Signed">
  </body></html>`, source)
  assert.deepEqual(records.map(({ slug, name }) => ({ slug, name })), [
    { slug: 'anker', name: 'Anker' },
    { slug: 'shanghai-airlines', name: 'Shanghai Airlines' },
  ])
})

test('RSS logo parsing uses the item title rather than the image title', () => {
  const xml = `<?xml version="1.0"?><rss><channel><item>
    <image><url>https://logotyp.us/files/bank-of-china.svg</url><title>Bank of ChinaLogo</title></image>
    <title>Bank of China</title>
  </item></channel></rss>`
  const records = parseXml(xml, { ...source, kind: 'xml' })
  assert.equal(records.length, 1)
  assert.equal(records[0].name, 'Bank of China')
  assert.equal(records[0].archiveTimestamp, source.timestamp)
})
