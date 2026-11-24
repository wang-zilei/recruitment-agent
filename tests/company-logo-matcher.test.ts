/** Verify company-logo selection rejects product marks and never guesses through weak fuzzy matches. */
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  evaluateLogoCandidate,
  isAllowedSvgUrl,
  selectCompanyLogo,
  validateSvg,
  type CompanyLogoRules,
  type LogoSearchCandidate,
} from '../scripts/company-logo-matcher'

const rules: CompanyLogoRules = {
  decorativeTokens: ['logo', 'svg', 'simple', 'dark', 'colored', 'com'],
  legalSuffixTokens: ['company', 'inc', 'corp', 'corporation', 'group', 'holdings', 'ltd', 'n', 'v'],
  productMarkerTokens: ['aws', 'azure', 'pay', 'play', 'teams', 'watch', 'cloud', 'web', 'services', '365'],
}

const candidate = (name: string, downloads = 1, slug = name.toLowerCase().replace(/\W+/g, '-')): LogoSearchCandidate => ({
  slug,
  name,
  downloads,
  svg_url: `https://cdn.worldvectorlogo.com/logos/${slug}.svg`,
})

test('company logo matcher prefers the company over higher-download product marks', () => {
  const selection = selectCompanyLogo({ name: 'Microsoft' }, [
    candidate('Microsoft Teams', 50_000),
    candidate('Microsoft Azure', 30_000),
    candidate('Microsoft', 8_000),
  ], rules)
  assert.equal(selection.status, 'selected')
  assert.equal(selection.selected?.name, 'Microsoft')
  assert.equal(selection.reason, 'exact_company_name')
})

test('decorative logo suffixes and legal suffixes do not block a company match', () => {
  const selection = selectCompanyLogo({ name: 'Alphabet' }, [
    candidate('Alphabet Inc Logo 2015', 500),
    candidate('Alphabet Warriors', 900),
  ], rules)
  assert.equal(selection.status, 'selected')
  assert.equal(selection.selected?.name, 'Alphabet Inc Logo 2015')
})

test('approved aliases match company names without opening broad fuzzy matching', () => {
  const selection = selectCompanyLogo({
    name: 'International Business Machines',
    aliases: ['IBM'],
  }, [
    candidate('IBM Consulting'),
    candidate('IBM', 200),
    candidate('IB Machines'),
  ], rules)
  assert.equal(selection.status, 'selected')
  assert.equal(selection.selected?.name, 'IBM')
})

test('product-only additions and unrelated names are rejected', () => {
  const selection = selectCompanyLogo({ name: 'Apple' }, [
    candidate('Apple Watch'),
    candidate('Apple Pay'),
    candidate('Pineapple Design'),
  ], rules)
  assert.equal(selection.status, 'no_match')
  assert.ok(selection.evaluations.every(item => item.rejected))
})

test('product symbols such as Disney+ are rejected', () => {
  const company = { name: 'Walt Disney', aliases: ['Disney'] }
  const rejected = evaluateLogoCandidate(company, candidate('Disney+'), rules)
  const selection = selectCompanyLogo(company, [
    candidate('Disney+'),
    candidate('Disney'),
  ], rules)
  assert.equal(selection.status, 'selected')
  assert.equal(selection.selected?.name, 'Disney')
  assert.equal(rejected.reason, 'rejected_product_symbol:plus')
})

test('bilingual company names match while product components still reject the candidate', () => {
  const company = { name: 'State Grid', aliases: ['国家电网'] }
  const selected = selectCompanyLogo(company, [candidate('国家电网 State Grid')], rules)
  assert.equal(selected.status, 'selected')

  const baidu = { name: 'Baidu', aliases: ['百度'] }
  const rejected = selectCompanyLogo(baidu, [candidate('百度网盘 Baidu Netdisk')], {
    ...rules,
    productMarkerTokens: [...rules.productMarkerTokens, 'netdisk'],
  })
  assert.equal(rejected.status, 'no_match')
})

test('legal phrases and abbreviated legal forms normalize without fuzzy matching', () => {
  const lilly = selectCompanyLogo({ name: 'Eli Lilly' }, [candidate('Eli Lilly And Company')], rules)
  const asml = selectCompanyLogo({ name: 'ASML Holding' }, [candidate('ASML Holding N.V. Logo')], rules)
  assert.equal(lilly.status, 'selected')
  assert.equal(asml.status, 'selected')
})

test('logo downloads are restricted to HTTPS Worldvectorlogo SVG assets', () => {
  assert.equal(isAllowedSvgUrl('https://cdn.worldvectorlogo.com/logos/apple.svg'), true)
  assert.equal(isAllowedSvgUrl('http://cdn.worldvectorlogo.com/logos/apple.svg'), false)
  assert.equal(isAllowedSvgUrl('https://example.com/apple.svg'), false)
  assert.equal(isAllowedSvgUrl('https://cdn.worldvectorlogo.com/not-logos/apple.svg'), false)
})

test('SVG validation rejects HTML and truncated responses', () => {
  const valid = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0h10v10z"/></svg>')
  const html = new TextEncoder().encode('<html><body>forbidden</body></html>'.padEnd(80, ' '))
  const truncated = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0h10v10z"/>'.padEnd(80, ' '))
  assert.equal(validateSvg(valid).valid, true)
  assert.equal(validateSvg(html).reason, 'html_response')
  assert.equal(validateSvg(truncated).reason, 'incomplete_svg')
})
