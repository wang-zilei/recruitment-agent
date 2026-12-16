/** Scores one resume value against page options: exact first, then guarded fuzzy, never inventing a value. */
import type { PageOption } from '@recruitment/contracts'

export type OptionMatch = { option: PageOption; tier: 'exact' | 'normalized' | 'fuzzy'; score: number; margin: number; runnerUpLabel: string | null }
export type OptionMatchFailure = { reason: 'option_not_found' | 'ambiguous_option' | 'below_confidence_threshold' | 'runner_up_margin' | 'fuzzy_target_too_short' | 'opaque_target'; candidates: { label: string; score: number }[] }
export type RankingBucketMatch = { value: string; tier: 'exact' | 'normalized' | 'fallback_other' }

/** Candidates closer than this margin to the winner are treated as indistinguishable. */
export const RUNNER_UP_MARGIN = 0.08
/** A winner below this score never fills, however unique it looks. */
export const CONFIDENCE_THRESHOLD = 0.76
/** Short targets such as "女" or "No" drift across options, so they never enter fuzzy scoring. */
export const MIN_FUZZY_TARGET_LENGTH = 4

const OPAQUE_TARGET = /(?:^|[^0-9a-f])(?:[0-9a-f]{24}|[0-9a-f]{32})(?=$|[^0-9a-f])|^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$|(?:^|\D)\d{12,}(?:$|\D)|^(?:question|applicant|application|answer|option|select|choice|field)[_:-]/i
const PLACEHOLDER_OPTION = /^(?:请选择|请选择一项|选择|select|pleaseselect|choose|chooseone|--+|—+)$/i
const OTHER_BUCKET_LABELS = new Set(['其他', '其它', 'other', 'others'])
const VALUE_ALIASES: Record<string, string[]> = {
  居民身份证: ['身份证', '身份证件'],
  身份证: ['居民身份证', '身份证件'],
  中国大陆: ['中国', '中国内地', '中华人民共和国'],
  中国: ['中国大陆', '中国内地', '中华人民共和国'],
  本科: ['大学本科', '本科生'],
  大学本科: ['本科', '本科生'],
  硕士研究生: ['硕士', '研究生'],
  硕士: ['硕士研究生', '研究生'],
}

/** Removes decoration that never distinguishes one business fact from another. */
export function normalizeOptionText(value: string): string {
  return value
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s　*＊·・]/g, '')
    .replace(/[（(]/g, '(')
    .replace(/[）)]/g, ')')
    .replace(/^[-–—]+|[-–—]+$/g, '')
    .trim()
}

/** Compact equivalence additionally tolerates separators that only join the same words. */
function compactText(value: string): string {
  return normalizeOptionText(value).replace(/[\s()_\-/.]/g, '')
}

/** Detects machine identifiers that must never be matched by similarity. */
export function isOpaqueTarget(value: string): boolean {
  return OPAQUE_TARGET.test(value.trim())
}

/** A placeholder option carries no answer, so selecting it would silently discard the fact. */
export function isPlaceholderOption(option: PageOption): boolean {
  return !option.value.trim() || PLACEHOLDER_OPTION.test(normalizeOptionText(option.label))
}

function aliasedTargets(value: string): string[] {
  return [value, ...(VALUE_ALIASES[value.trim()] || [])]
}

function isOtherBucket(value: string): boolean {
  return OTHER_BUCKET_LABELS.has(normalizeOptionText(value))
}

/** Parses only explicit percentage rankings, never names such as「前10名」. */
function parsePercentRank(value: string): number | undefined {
  const compact = value.normalize('NFKC').replace(/\s+/g, '').toLowerCase()
  const match = compact.match(/^(?:top|前|排名前|百分之)(\d+(?:\.\d+)?)(?:%|％)?(?:以内)?$/)
    || compact.match(/^(\d+(?:\.\d+)?)(?:%|％)(?:以内)?$/)
    || compact.match(/^(\d+(?:\.\d+)?)$/)
  if (!match) return undefined
  const percent = Number(match[1])
  return Number.isFinite(percent) && percent > 0 && percent <= 100 ? percent : undefined
}

function bigramDice(left: string, right: string): number {
  if (left === right) return 1
  if (left.length < 2 || right.length < 2) return 0
  const counts = new Map<string, number>()
  for (let index = 0; index < left.length - 1; index++) {
    const bigram = left.slice(index, index + 2)
    counts.set(bigram, (counts.get(bigram) ?? 0) + 1)
  }
  let shared = 0
  for (let index = 0; index < right.length - 1; index++) {
    const bigram = right.slice(index, index + 2)
    const remaining = counts.get(bigram) ?? 0
    if (remaining > 0) { shared++; counts.set(bigram, remaining - 1) }
  }
  return (2 * shared) / (left.length - 1 + (right.length - 1))
}

/**
 * Scores two option texts. Every shortcut below is a deliberate refusal:
 * punctuation-bearing values, unequal word counts and short differing words all score zero.
 */
export function scoreOptionText(target: string, candidate: string): number {
  const left = normalizeOptionText(target)
  const right = normalizeOptionText(candidate)
  if (!left || !right) return 0
  if (left === right) return 1
  if (compactText(target) === compactText(candidate)) return 0.98
  // A target that merely contains the candidate is usually a label decorated with a qualifier.
  if (right.length >= MIN_FUZZY_TARGET_LENGTH && left.includes(right)) return 0.9 * Math.min(1, right.length / left.length + 0.25)
  if (left.length >= MIN_FUZZY_TARGET_LENGTH && right.includes(left)) return 0.86 * Math.min(1, left.length / right.length + 0.25)
  const leftWords = left.split(/[\s()_\-/.]+/).filter(Boolean)
  const rightWords = right.split(/[\s()_\-/.]+/).filter(Boolean)
  // Unequal word counts mean a different structure, not a typo.
  if (leftWords.length !== rightWords.length) return 0
  const differing = leftWords.map((word, index) => [word, rightWords[index]]).filter(([a, b]) => a !== b)
  if (differing.length !== 1) return 0
  const [from, to] = differing[0]
  if (Math.min(from.length, to.length) < MIN_FUZZY_TARGET_LENGTH) return 0
  if (bigramDice(from, to) < 0.72) return 0
  const leftSet = new Set(leftWords)
  const rightSet = new Set(rightWords)
  const shared = leftWords.filter(word => rightSet.has(word)).length
  const recall = shared / leftWords.length
  const precision = shared / rightWords.length
  const jaccard = shared / new Set([...leftSet, ...rightSet]).size
  const characters = bigramDice(left.replace(/\s/g, ''), right.replace(/\s/g, ''))
  return Math.min(0.99, 0.42 * recall + 0.18 * precision + 0.15 * jaccard + 0.25 * characters)
}

/** Resolves one option for a resume value; ambiguous or weak candidates are refused, not guessed. */
export function matchOption(target: string, options: readonly PageOption[], options_: { threshold?: number; margin?: number } = {}): OptionMatch | OptionMatchFailure {
  const threshold = options_.threshold ?? CONFIDENCE_THRESHOLD
  const margin = options_.margin ?? RUNNER_UP_MARGIN
  const usable = options.filter(option => !isPlaceholderOption(option))
  const candidates = usable.length ? usable : [...options]
  const trimmed = target.trim()
  if (!trimmed || !candidates.length) return { reason: 'option_not_found', candidates: [] }
  if (isOpaqueTarget(trimmed)) return { reason: 'opaque_target', candidates: [] }

  const targets = aliasedTargets(trimmed)
  const exact = candidates.filter(option => targets.some(target => option.label.trim() === target || option.value.trim() === target))
  if (exact.length === 1) return { option: exact[0], tier: 'exact', score: 1, margin: 1, runnerUpLabel: null }
  if (exact.length > 1) return { reason: 'ambiguous_option', candidates: exact.map(option => ({ label: option.label, score: 1 })) }

  const normalized = candidates.filter(option => targets.some(target => normalizeOptionText(option.label) === normalizeOptionText(target) || normalizeOptionText(option.value) === normalizeOptionText(target)))
  if (normalized.length === 1) return { option: normalized[0], tier: 'normalized', score: 0.98, margin: 0.98, runnerUpLabel: null }
  if (normalized.length > 1) return { reason: 'ambiguous_option', candidates: normalized.map(option => ({ label: option.label, score: 0.98 })) }

  if (compactText(trimmed).length < MIN_FUZZY_TARGET_LENGTH) return { reason: 'fuzzy_target_too_short', candidates: [] }
  const scored = candidates
    .map(option => ({ option, score: Math.max(scoreOptionText(trimmed, option.label), option.value ? scoreOptionText(trimmed, option.value) : 0) }))
    .filter(entry => entry.score > 0)
    .sort((left, right) => right.score - left.score || left.option.id.localeCompare(right.option.id))
  if (!scored.length) return { reason: 'option_not_found', candidates: [] }
  const [winner, runnerUp] = scored
  const topCandidates = scored.slice(0, 5).map(entry => ({ label: entry.option.label, score: entry.score }))
  if (winner.score < threshold) return { reason: 'below_confidence_threshold', candidates: topCandidates }
  const winnerMargin = runnerUp ? winner.score - runnerUp.score : winner.score
  if (runnerUp && winnerMargin < margin) return { reason: 'runner_up_margin', candidates: topCandidates }
  return { option: winner.option, tier: 'fuzzy', score: winner.score, margin: winnerMargin, runnerUpLabel: runnerUp?.option.label ?? null }
}

/**
 * Matches a discrete ranking bucket without overstating the confirmed result.
 * A continuous value maps to the smallest page bucket that covers it; if none exists,
 * only an explicit「其他」bucket may be used.
 */
export function matchRankingBucket(target: string, options: readonly string[]): RankingBucketMatch | undefined {
  const trimmed = target.trim()
  if (!trimmed || !options.length) return undefined
  const rawExact = options.find(option => option.trim() === trimmed)
  if (rawExact) return { value: rawExact, tier: 'exact' }
  const normalizedTarget = normalizeOptionText(trimmed)
  const normalized = options.filter(option => normalizeOptionText(option) === normalizedTarget)
  if (normalized.length === 1) return { value: normalized[0], tier: 'normalized' }
  if (normalized.length > 1) return undefined
  if (isOtherBucket(trimmed)) {
    const other = options.filter(isOtherBucket)
    return other.length === 1 ? { value: other[0], tier: 'normalized' } : undefined
  }
  const percent = parsePercentRank(trimmed)
  if (percent === undefined) return undefined
  const parsed = options
    .map((value, index) => ({ value, percent: parsePercentRank(value), index }))
    .filter((entry): entry is { value: string; percent: number; index: number } => entry.percent !== undefined)
  const exactPercent = parsed.filter(entry => entry.percent === percent)
  if (exactPercent.length === 1) return { value: exactPercent[0].value, tier: 'normalized' }
  if (exactPercent.length > 1) return undefined
  const covering = parsed.filter(entry => entry.percent > percent).sort((left, right) => left.percent - right.percent || left.index - right.index)
  if (covering.length) {
    const best = covering[0]
    if (covering.filter(entry => entry.percent === best.percent).length > 1) return undefined
    return { value: best.value, tier: 'normalized' }
  }
  const other = options.filter(isOtherBucket)
  return other.length === 1 ? { value: other[0], tier: 'fallback_other' } : undefined
}

/** 回读时确认页面实际档位等于目标值按同一规则归并后的档位。 */
export function sameRankingBucket(target: string, actual: string): boolean {
  if (!target.trim() || !actual.trim()) return false
  if (normalizeOptionText(target) === normalizeOptionText(actual)) return true
  const bucket = matchRankingBucket(target, [actual])
  return !!bucket && normalizeOptionText(bucket.value) === normalizeOptionText(actual)
}

export function isOptionMatch(value: OptionMatch | OptionMatchFailure): value is OptionMatch {
  return 'option' in value
}
