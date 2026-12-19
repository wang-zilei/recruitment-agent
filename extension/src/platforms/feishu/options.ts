/** Feishu select normalization: only map confirmed profile values to observed page options. */
import type { FeishuFieldCapture } from './capture'

const fieldLabel = (field: Pick<FeishuFieldCapture, 'label'>) => field.label.replace(/\s+/g, '')

/** Web proficiency levels and the five Feishu ATSX option buckets are not one-to-one textually. */
const proficiencyAliases: Record<string, string> = {
  精通: '无障碍沟通',
  熟练: '商务会话',
  良好: '日常会话',
  一般: '入门',
  母语: '母语',
}

/** Candidate display labels to try only after an exact Feishu option match fails. */
export function feishuOptionCandidates(field: Pick<FeishuFieldCapture, 'sectionKey' | 'label' | 'controlType' | 'dataCy'>, value: string): string[] {
  const raw = value.trim()
  const candidates = [raw]
  if (field.sectionKey === 'languages' && /精通程度|熟练程度|掌握程度|语言水平/.test(fieldLabel(field))) {
    const mapped = proficiencyAliases[raw]
    if (mapped && mapped !== raw) candidates.push(mapped)
  }
  if (isFeishuCityField(field)) {
    const city = normalizeFeishuCityName(raw)
    if (city && !candidates.includes(city)) candidates.push(city)
  }
  return candidates
}

/** The ATSX current-city TreeSelect uses city labels without the trailing administrative suffix. */
export function isFeishuCityField(field: Pick<FeishuFieldCapture, 'label' | 'controlType' | 'dataCy'>): boolean {
  return (field.controlType === 'select' || field.controlType === 'autocomplete')
    && (['current_city', 'hometown_city', 'preferred_city_list'].includes(field.dataCy)
      || /^(?:所在地点|现居地|当前城市|所在城市|家乡|期望工作地点)$/.test(fieldLabel(field)))
}

export function normalizeFeishuCityName(value: string): string {
  return value.trim().replace(/(?:特别行政区|自治区|自治州|地区|省|市)+$/, '')
}

/** Compare a verified display value against the confirmed target plus constrained Feishu aliases. */
export function sameFeishuOptionDisplay(
  field: Pick<FeishuFieldCapture, 'sectionKey' | 'label' | 'controlType' | 'dataCy'>,
  expected: string,
  actual: string,
  sameRankingBucket: (left: string, right: string) => boolean,
): boolean {
  const viewed = actual.trim()
  if (!viewed) return false
  if (sameRankingBucket(expected, viewed)) return true
  if (feishuOptionCandidates(field, expected).some(candidate => sameRankingBucket(candidate, viewed) || candidate.trim().toLowerCase() === viewed.toLowerCase())) return true
  if (isFeishuCityField(field)) {
    const left = normalizeFeishuCityName(expected)
    const right = normalizeFeishuCityName(viewed)
    return !!left && left === right
  }
  return false
}
