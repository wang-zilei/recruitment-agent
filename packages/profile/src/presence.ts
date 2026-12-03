/** Resolve explicit "no experience" declarations without inferring absence from an empty list. */
import type { AbsenceKey, Profile, RepeatableKey } from '@recruitment/contracts'

type PresenceSource = {
  type: 'derived'
  path: string
  inputPaths: string[]
  recordIds?: string[]
}

export type PresenceFact = { value: '是' | '否'; source: PresenceSource }

export const absenceLabels: Record<AbsenceKey, string> = {
  education: '教育经历',
  work: '工作经历',
  internships: '实习经历',
  projects: '项目经历',
  campusActivities: '校内活动',
  papers: '论文 / 期刊',
  patents: '专利 / 发明',
  certificates: '证书',
  languages: '语言能力',
  portfolio: '作品集',
  awards: '荣誉奖励',
  scholarships: '奖学金',
  coreJournalPapers: '核心期刊论文',
  provincialCompetitions: '省级以上竞赛',
}

const pathKeys: Record<string, AbsenceKey> = {
  'derived.hasEducation': 'education',
  'derived.hasWorkExperience': 'work',
  'derived.hasInternshipExperience': 'internships',
  'derived.hasProjectExperience': 'projects',
  'derived.hasCampusActivity': 'campusActivities',
  'derived.hasPaper': 'papers',
  'derived.hasCoreJournalPaper': 'coreJournalPapers',
  'derived.hasPatent': 'patents',
  'derived.hasCertificate': 'certificates',
  'derived.hasLanguage': 'languages',
  'derived.hasPortfolio': 'portfolio',
  'derived.hasAward': 'awards',
  'derived.hasScholarship': 'scholarships',
  'derived.hasProvincialCompetition': 'provincialCompetitions',
}

export const presenceFieldKeys = Object.keys(pathKeys)
const parentAbsenceKeys: Partial<Record<AbsenceKey, AbsenceKey>> = {
  scholarships: 'awards',
  provincialCompetitions: 'awards',
  coreJournalPapers: 'papers',
}

/** Map a platform gate label to the canonical experience group it controls. */
export function recordGateKey(group: RepeatableKey, label: string): AbsenceKey | undefined {
  const text = label.replace(/[\s*：:（）()?？]/g, '')
  if (group === 'awards' && /奖学金|校级以上/.test(text)) return 'scholarships'
  if (group === 'awards' && /竞赛|省级以上/.test(text)) return 'provincialCompetitions'
  if (group === 'papers' && /核心期刊/.test(text)) return 'coreJournalPapers'
  return group
}

export function presencePathForKey(key: AbsenceKey): string | undefined {
  return Object.entries(pathKeys).find(([, value]) => value === key)?.[0]
}

function isProvincialOrAbove(level: string): boolean {
  return /^(?:省级|国家级|国际级|全球级|世界级)/.test(level.replace(/\s+/g, ''))
}

/** Return only records that can safely answer the visible record gate. */
export function profileRowsForGroup(profile: Profile, group: RepeatableKey, gateLabel = ''): Profile[RepeatableKey][number][] {
  if (group === 'awards') {
    const key = recordGateKey(group, gateLabel)
    if (key === 'scholarships') return profile.awards.filter(row => row.type === '奖学金' || /奖学金/.test(row.name)) as Profile[RepeatableKey][number][]
    if (key === 'provincialCompetitions') return profile.awards.filter(row => (row.type === '竞赛奖项' || /竞赛/.test(row.name)) && isProvincialOrAbove(row.level)) as Profile[RepeatableKey][number][]
  }
  if (group === 'papers' && recordGateKey(group, gateLabel) === 'coreJournalPapers') {
    return profile.papers.filter(row => row.isCoreJournal === '是') as Profile[RepeatableKey][number][]
  }
  return [...profile[group]] as Profile[RepeatableKey][number][]
}

function qualifyingRows(profile: Profile, key: AbsenceKey): Profile[RepeatableKey][number][] {
  if (key === 'coreJournalPapers') return profile.papers.filter(row => row.isCoreJournal === '是') as Profile[RepeatableKey][number][]
  if (key === 'scholarships') return profile.awards.filter(row => row.type === '奖学金' || /奖学金/.test(row.name)) as Profile[RepeatableKey][number][]
  if (key === 'provincialCompetitions') return profile.awards.filter(row => (row.type === '竞赛奖项' || /竞赛/.test(row.name)) && isProvincialOrAbove(row.level)) as Profile[RepeatableKey][number][]
  return [...profile[key]] as Profile[RepeatableKey][number][]
}

/** A recorded fact wins over an absent declaration; contradictions stay unresolved. */
export function resolvePresenceFact(profile: Profile, path: string): PresenceFact | undefined {
  const key = pathKeys[path]
  if (!key) return undefined
  const rows = qualifyingRows(profile, key)
  const parent = parentAbsenceKeys[key]
  const declaredAbsent = profile.confirmedAbsences.includes(key) || (!!parent && profile.confirmedAbsences.includes(parent))
  if (rows.length && declaredAbsent) return undefined
  if (declaredAbsent) return { value: '否', source: { type: 'derived', path, inputPaths: ['confirmedAbsences'] } }
  if (!rows.length) return undefined
  return {
    value: '是',
    source: {
      type: 'derived',
      path,
      inputPaths: key === 'coreJournalPapers'
        ? ['papers[].isCoreJournal']
        : key === 'scholarships'
          ? ['awards[].type', 'awards[].name']
          : key === 'provincialCompetitions'
            ? ['awards[].type', 'awards[].level']
            : [`${key}[]`],
      recordIds: rows.map(row => row.id),
    },
  }
}

/** True when the user has entered a record that would contradict an absence declaration. */
export function hasPotentialRecords(profile: Profile, key: AbsenceKey): boolean {
  if (key === 'scholarships') return profile.awards.some(row => row.type === '奖学金' || /奖学金/.test(row.name))
  if (key === 'provincialCompetitions') return profile.awards.some(row => (row.type === '竞赛奖项' || /竞赛/.test(row.name)) && isProvincialOrAbove(row.level))
  if (key === 'coreJournalPapers') return profile.papers.some(row => row.isCoreJournal === '是')
  return profile[key].length > 0
}
