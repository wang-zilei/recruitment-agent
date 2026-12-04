/** Check canonical company filenames without reading ignored local data. */
import assert from 'node:assert/strict'
import test from 'node:test'
import { companyFileSlug } from '../scripts/build-company-logo-library'

test('company file names are company-derived and ASCII-safe', () => {
  assert.equal(companyFileSlug('Apple', [], 'apple'), 'apple')
  assert.equal(companyFileSlug('Alibaba Group', ['阿里巴巴集团'], 'alibaba-group-holding'), 'alibaba-group')
  assert.equal(companyFileSlug('希音', ['SHEIN'], 'shein'), 'shein')
  assert.equal(companyFileSlug('América Móvil', [], 'america-movil'), 'america-movil')
  assert.equal(companyFileSlug('Crédit Agricole', [], 'credit-agricole'), 'credit-agricole')
  assert.equal(companyFileSlug("L'Oréal", [], 'loreal'), 'loreal')
  assert.equal(companyFileSlug('S.F. Holding', [], 'sf-holding'), 'sf-holding')
  assert.equal(companyFileSlug('3M', [], '3m'), '3m')
})

test('empty company names require an ASCII alias instead of a hidden fallback file', () => {
  assert.equal(companyFileSlug('某公司', [], 'fallback-company'), 'fallback-company')
})
