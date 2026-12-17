/** 文件作用：Web 下拉搜索与简历值归一的受控匹配，统一复用共享阈值和候选证据。 */
import type { PageOption } from '@recruitment/contracts'
import { genericChoiceTier, genericOption, isOptionMatch, matchOption, normalizeOptionText, strictGenericChoice, type GenericChoiceTier } from '@recruitment/profile'

export type ProfileMatchTier = GenericChoiceTier
export type CandidateScore = { label: string; score: number }
export type ProfileOptionEvidence = {
  path: string
  recordIndex?: number
  selectedValue?: string
  tier?: ProfileMatchTier
  score?: number
  margin?: number
  runnerUpLabel?: string | null
  reason?: string
  candidates: CandidateScore[]
}
export type ProfileOptionResolution =
  | { matched: true; value: string; evidence: ProfileOptionEvidence }
  | { matched: false; evidence: ProfileOptionEvidence }
export type SelectSearchHit = {
  value: string
  label: string
  autoSelectable: boolean
  tier: ProfileMatchTier | 'candidate'
  score: number
  margin?: number
  runnerUpLabel?: string | null
  reason?: string
  fuzzy: boolean
}

const roundScore = (score: number) => Math.round(score * 10000) / 10000

function asPageOptions(options: readonly string[]): PageOption[] {
  return [...new Set(options)].map(value => ({ id: value, label: value, value }))
}

function candidateList(match: { option: PageOption; score: number; margin: number; runnerUpLabel: string | null }): CandidateScore[] {
  const candidates: CandidateScore[] = [{ label: match.option.label, score: roundScore(match.score) }]
  if (match.runnerUpLabel && match.score > match.margin) candidates.push({ label: match.runnerUpLabel, score: roundScore(match.score - match.margin) })
  return candidates
}

/**
 * Resolves one resume value against a Web dropdown domain. Exact and typed aliases
 * run first; fuzzy candidates only apply where the shared strict-path guard allows it.
 */
export function resolveProfileOption(
  path: string,
  raw: string,
  options: readonly string[],
  config: { allowFuzzy?: boolean } = {},
): ProfileOptionResolution {
  const value = raw.trim()
  const pageOptions = asPageOptions(options)
  if (!value || !pageOptions.length) return { matched: false, evidence: { path, reason: 'option_not_found', candidates: [] } }

  const base = genericOption(pageOptions, value, path, '', { controlType: 'select' })
  if (base.option) {
    const tier = genericChoiceTier(base.strategy) || 'exact'
    const score = tier === 'exact' ? 1 : tier === 'fallback_other' ? 0 : 0.98
    return {
      matched: true,
      value: base.option.value || base.option.label,
      evidence: { path, selectedValue: base.option.value || base.option.label, tier, score, margin: score, runnerUpLabel: null, candidates: [{ label: base.option.label, score }] },
    }
  }
  if (base.strategy === 'ambiguous') {
    const target = normalizeOptionText(value)
    const candidates = pageOptions.filter(option => normalizeOptionText(option.label) === target || normalizeOptionText(option.value) === target)
      .map(option => ({ label: option.label, score: 1 }))
    return { matched: false, evidence: { path, reason: 'ambiguous_option', candidates } }
  }
  if (config.allowFuzzy === false || strictGenericChoice(path)) {
    return { matched: false, evidence: { path, reason: 'option_not_found', candidates: [] } }
  }

  const matched = matchOption(value, pageOptions)
  if (isOptionMatch(matched)) {
    return {
      matched: true,
      value: matched.option.value || matched.option.label,
      evidence: {
        path,
        selectedValue: matched.option.value || matched.option.label,
        tier: matched.tier,
        score: roundScore(matched.score),
        margin: roundScore(matched.margin),
        runnerUpLabel: matched.runnerUpLabel,
        candidates: candidateList(matched),
      },
    }
  }
  return {
    matched: false,
    evidence: {
      path,
      reason: matched.reason,
      candidates: matched.candidates.map(item => ({ label: item.label, score: roundScore(item.score) })),
    },
  }
}

/** Ranks dropdown search hits: direct matches first, then guarded fuzzy candidates with evidence. */
export function searchSelectOptions(options: readonly { value: string; label: string }[], query: string): SelectSearchHit[] {
  const queryText = query.trim().toLocaleLowerCase('zh-CN')
  if (!queryText) return options.map(option => ({ value: option.value, label: option.label, autoSelectable: false, tier: 'exact', score: 0, fuzzy: false }))
  const compactQuery = queryText.replace(/\s+/g, '')
  const normalizedQuery = normalizeOptionText(queryText)
  const direct = options.map((option, index) => {
    const label = option.label.trim().toLocaleLowerCase('zh-CN')
    const value = option.value.trim().toLocaleLowerCase('zh-CN')
    const joined = `${label}${value}`.replace(/\s+/g, '')
    if (label === queryText || value === queryText) return { option, index, rank: 0, tier: 'exact' as const, score: 1 }
    if (normalizeOptionText(label) === normalizedQuery || normalizeOptionText(value) === normalizedQuery) return { option, index, rank: 1, tier: 'normalized' as const, score: 0.98 }
    if (label.startsWith(queryText) || value.startsWith(queryText)) return { option, index, rank: 2, tier: 'normalized' as const, score: 0.95 }
    if (compactQuery && joined.includes(compactQuery)) return { option, index, rank: 3, tier: 'normalized' as const, score: 0.9 }
    return undefined
  }).filter((item): item is { option: { value: string; label: string }; index: number; rank: number; tier: 'exact' | 'normalized'; score: number } => !!item)
  if (direct.length) {
    const fullMatches = direct.filter(item => item.rank <= 1).length
    return direct.sort((left, right) => left.rank - right.rank || right.score - left.score || left.index - right.index).map(item => ({
      ...item.option,
      autoSelectable: item.rank <= 1 ? fullMatches === 1 : direct.length === 1,
      tier: item.tier,
      score: item.score,
      fuzzy: false,
    }))
  }

  const searchableOptions = options.map((option, index) => ({ ...option, id: `${index}:${option.value}` }))
  const matched = matchOption(queryText, searchableOptions)
  if (isOptionMatch(matched)) {
    const option = searchableOptions.find(item => item.id === matched.option.id)
    if (option) return [{
      value: option.value,
      label: option.label,
      autoSelectable: true,
      tier: matched.tier,
      score: roundScore(matched.score),
      margin: roundScore(matched.margin),
      runnerUpLabel: matched.runnerUpLabel,
      fuzzy: matched.tier === 'fuzzy',
    }]
  } else if (matched.candidates.length) {
    const best = matched.candidates[0]?.score || 0
    const floor = Math.max(0.5, best * 0.8)
    const hits = matched.candidates
      .filter(item => item.score >= floor)
      .map((item): SelectSearchHit | undefined => {
        const option = searchableOptions.find(candidate => candidate.label === item.label || candidate.value === item.label)
        return option ? { value: option.value, label: option.label, autoSelectable: false, tier: 'candidate', score: roundScore(item.score), reason: matched.reason, fuzzy: true } : undefined
      })
      .filter((item): item is SelectSearchHit => !!item)
    if (hits.length) return hits
  }
  return []
}
