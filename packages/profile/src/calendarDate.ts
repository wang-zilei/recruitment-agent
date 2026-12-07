/** Normalize calendar facts and project them to a verified destination precision. */
export function parseCalendarDate(value: string): { year: string; month: string; day: string } | null {
  const text = value.trim()
  const match = /^(\d{4})(?:[-/.](\d{1,2})(?:[-/.](\d{1,2}))?)?$/.exec(text)
    ?? /^(\d{4})年\s*(?:(\d{1,2})月\s*(?:(\d{1,2})日?)?)?$/.exec(text)
  if (!match) return null
  const [, year, month = '', day = ''] = match
  if (+year < 1000 || (month && (+month < 1 || +month > 12))) return null
  if (day && (+day < 1 || +day > new Date(Date.UTC(+year, +month, 0)).getUTCDate())) return null
  return { year, month: month && month.padStart(2, '0'), day: day && day.padStart(2, '0') }
}

/** Reject invalid facts and insufficient precision; never infer a component. */
export function projectCalendarDate(value: string, target: 'year' | 'month' | 'date'): string | null {
  const parts = parseCalendarDate(value)
  if (!parts) return null
  if (target === 'year') return parts.year
  if (!parts.month || (target === 'date' && !parts.day)) return null
  return target === 'month' ? `${parts.year}-${parts.month}` : `${parts.year}-${parts.month}-${parts.day}`
}
