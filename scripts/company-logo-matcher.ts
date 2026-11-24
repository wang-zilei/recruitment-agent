/** Determine whether a Worldvectorlogo result represents the requested company rather than one of its products. */

export interface CompanyLogoRules {
  decorativeTokens: string[]
  legalSuffixTokens: string[]
  productMarkerTokens: string[]
}

export interface CompanyLogoIdentity {
  name: string
  aliases?: string[]
}

export interface LogoSearchCandidate {
  slug: string
  name: string
  downloads: number
  svg_url: string
  tags?: string[]
  links?: {
    self?: string
    web?: string
  }
}

export interface CandidateEvaluation {
  candidate: LogoSearchCandidate
  score: number
  rejected: boolean
  reason: string
  matchedName: string | null
  normalizedName: string
}

export interface LogoSelection {
  status: 'selected' | 'ambiguous' | 'no_match'
  selected: LogoSearchCandidate | null
  reason: string
  evaluations: CandidateEvaluation[]
}

function possessiveAndPunctuation(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/['’]s\b/gi, '')
    .replace(/['’]/g, '')
    .replace(/&/g, ' and ')
    .toLowerCase()
}

export function companyNameTokens(value: string): string[] {
  return possessiveAndPunctuation(value).match(/[\p{Letter}\p{Number}]+/gu) ?? []
}

function stripDecorativeTokens(tokens: string[], rules: CompanyLogoRules): string[] {
  const decorative = new Set(rules.decorativeTokens)
  return tokens.filter(token => !decorative.has(token) && !/^(?:19|20)\d{2}$/.test(token))
}

function stripLegalSuffixTokens(tokens: string[], rules: CompanyLogoRules): string[] {
  const legalSuffixes = new Set(rules.legalSuffixTokens)
  let end = tokens.length
  let changed = true
  while (changed && end > 1) {
    changed = false
    while (end > 1 && legalSuffixes.has(tokens[end - 1])) {
      end -= 1
      changed = true
    }
    while (end > 1 && ['and', 'of'].includes(tokens[end - 1])) {
      end -= 1
      changed = true
    }
  }
  return tokens.slice(0, end)
}

function companyCore(value: string, rules: CompanyLogoRules): string[] {
  return stripLegalSuffixTokens(stripDecorativeTokens(companyNameTokens(value), rules), rules)
}

export function normalizeCompanyName(value: string): string {
  return companyNameTokens(value).join(' ')
}

export function matchableCompanyName(value: string, rules: CompanyLogoRules): string {
  return companyCore(value, rules).join(' ')
}

function matchingTokenRange(value: string[], expected: string[]): { start: number; end: number } | null {
  for (let start = 0; start <= value.length - expected.length; start += 1) {
    if (expected.every((token, index) => value[start + index] === token)) {
      return { start, end: start + expected.length }
    }
  }
  return null
}

function isProductOnlyAddition(extras: string[], rules: CompanyLogoRules): boolean {
  const productMarkers = new Set(rules.productMarkerTokens)
  return extras.some(token => productMarkers.has(token) || /^\d+$/.test(token))
}

function isBilingualAddition(expected: string[], extras: string[]): boolean {
  if (!extras.length) return false
  const expectedHasHan = expected.some(token => /\p{Script=Han}/u.test(token))
  const expectedHasLatin = expected.some(token => /\p{Script=Latin}/u.test(token))
  if (expectedHasHan && expectedHasLatin) return false
  return extras.every(token => {
    const hasHan = /\p{Script=Han}/u.test(token)
    const hasLatin = /\p{Script=Latin}/u.test(token)
    return expectedHasHan ? hasLatin && !hasHan : hasHan && !hasLatin
  })
}

export function evaluateLogoCandidate(
  company: CompanyLogoIdentity,
  candidate: LogoSearchCandidate,
  rules: CompanyLogoRules,
): CandidateEvaluation {
  const names = [company.name, ...(company.aliases ?? [])].filter((name, index, all) => all.indexOf(name) === index)
  const candidateOriginal = companyNameTokens(candidate.name)
  const candidateCore = companyCore(candidate.name, rules)
  const normalizedCandidate = candidateCore.join(' ')
  if (candidate.name.includes('+') && !names.some(name => name.includes('+'))) {
    return {
      candidate,
      score: 0,
      rejected: true,
      reason: 'rejected_product_symbol:plus',
      matchedName: null,
      normalizedName: normalizedCandidate,
    }
  }
  let best: CandidateEvaluation | null = null

  for (const [index, name] of names.entries()) {
    const expectedOriginal = companyNameTokens(name)
    const expectedCore = companyCore(name, rules)
    const isPrimary = index === 0
    let score = 0
    let reason = ''

    if (candidateOriginal.join(' ') === expectedOriginal.join(' ')) {
      score = isPrimary ? 100 : 99
      reason = isPrimary ? 'exact_company_name' : 'exact_alias'
    } else if (candidateCore.join(' ') === expectedCore.join(' ')) {
      score = isPrimary ? 98 : 97
      reason = isPrimary ? 'normalized_company_name' : 'normalized_alias'
    }

    const matchedRange = matchingTokenRange(candidateCore, expectedCore)
    if (matchedRange) {
      const extras = [
        ...candidateCore.slice(0, matchedRange.start),
        ...candidateCore.slice(matchedRange.end),
      ]
      if (isProductOnlyAddition(extras, rules)) {
        score = 0
        reason = `rejected_product_or_variant:${extras.join('_')}`
      } else if (isBilingualAddition(expectedCore, extras)) {
        score = isPrimary ? 96 : 95
        reason = isPrimary ? 'bilingual_company_name' : 'bilingual_alias'
      }
    }

    const evaluation: CandidateEvaluation = {
      candidate,
      score,
      rejected: score === 0,
      reason: reason || 'no_exact_company_name',
      matchedName: score > 0 ? name : null,
      normalizedName: normalizedCandidate,
    }
    if (!best || evaluation.score > best.score) best = evaluation
  }

  return best ?? {
    candidate,
    score: 0,
    rejected: true,
    reason: 'no_exact_company_name',
    matchedName: null,
    normalizedName: normalizedCandidate,
  }
}

export function selectCompanyLogo(
  company: CompanyLogoIdentity,
  candidates: LogoSearchCandidate[],
  rules: CompanyLogoRules,
): LogoSelection {
  const evaluations = candidates
    .map(candidate => evaluateLogoCandidate(company, candidate, rules))
    .sort((left, right) => right.score - left.score || right.candidate.downloads - left.candidate.downloads)
  const accepted = evaluations.filter(item => !item.rejected && item.score > 0)

  if (!accepted.length) {
    return {
      status: 'no_match',
      selected: null,
      reason: 'No candidate matched the company name or an approved alias.',
      evaluations: evaluations.slice(0, 8),
    }
  }

  const top = accepted[0]
  const competing = accepted.find(item => item.normalizedName !== top.normalizedName && item.score === top.score)
  if (competing) {
    return {
      status: 'ambiguous',
      selected: null,
      reason: `Two different names matched with close scores: ${top.candidate.name} and ${competing.candidate.name}.`,
      evaluations: accepted.slice(0, 8),
    }
  }

  return {
    status: 'selected',
    selected: top.candidate,
    reason: top.reason,
    evaluations: accepted.slice(0, 8),
  }
}

export function isAllowedSvgUrl(value: string): boolean {
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && url.hostname === 'cdn.worldvectorlogo.com'
      && url.pathname.startsWith('/logos/') && url.pathname.endsWith('.svg') && !url.username && !url.password
  } catch {
    return false
  }
}

export function validateSvg(body: Uint8Array): { valid: boolean; reason: string } {
  if (body.byteLength < 64) return { valid: false, reason: 'svg_too_small' }
  if (body.byteLength > 5 * 1024 * 1024) return { valid: false, reason: 'svg_too_large' }
  const text = new TextDecoder().decode(body).trim()
  if (/<html[\s>]/i.test(text)) return { valid: false, reason: 'html_response' }
  const svgStart = text.search(/<svg[\s>]/i)
  if (svgStart < 0) return { valid: false, reason: 'missing_svg_root' }
  const openingTag = text.slice(svgStart).match(/^<svg\b[^>]*>/i)?.[0] ?? ''
  if (!openingTag.endsWith('/>') && !/<\/svg>\s*$/i.test(text)) return { valid: false, reason: 'incomplete_svg' }
  return { valid: true, reason: 'valid_svg' }
}
