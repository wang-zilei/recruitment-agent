/** Parse and serialize the year, month, and optional day used by Web date controls. */
export type DateParts = { year: string; month: string; day: string; structured: boolean }

const EMPTY_DATE: DateParts = { year: '', month: '', day: '', structured: true }

export function parseDateParts(value: string): DateParts {
  const trimmed = value.trim()
  if (!trimmed) return EMPTY_DATE
  if (trimmed === '至今') return { ...EMPTY_DATE }
  const canonical = trimmed
    .replace(/\s+/g, '')
    .replace(/[年/.]/g, '-')
    .replace(/月/g, '-')
    .replace(/日/g, '')
    .replace(/-+$/g, '')
  const match = canonical.match(/^((?:19|20)\d{2})(?:-(\d{1,2})(?:-(\d{1,2}))?)?$/)
  if (!match) return { ...EMPTY_DATE, structured: false }
  const [, year, month = '', day = ''] = match
  if (month && (Number(month) < 1 || Number(month) > 12)) return { ...EMPTY_DATE, structured: false }
  if (day && !month) return { ...EMPTY_DATE, structured: false }
  if (day && (Number(day) < 1 || Number(day) > daysInMonth(Number(year), Number(month)))) return { ...EMPTY_DATE, structured: false }
  return { year, month: month ? String(Number(month)) : '', day: day ? String(Number(day)) : '', structured: true }
}

export function daysInMonth(year: number, month: number) {
  return new Date(year, month, 0).getDate()
}

export function serializeDateParts(year: string, month: string, day: string, monthOnly: boolean): string {
  if (!/^(?:19|20)\d{2}$/.test(year)) return ''
  if (!month) return year
  const monthNumber = Number(month)
  if (monthNumber < 1 || monthNumber > 12) return year
  const normalizedMonth = String(monthNumber).padStart(2, '0')
  if (monthOnly || !day) return `${year}-${normalizedMonth}`
  const dayNumber = Number(day)
  if (dayNumber < 1 || dayNumber > daysInMonth(Number(year), monthNumber)) return `${year}-${normalizedMonth}`
  return `${year}-${normalizedMonth}-${String(dayNumber).padStart(2, '0')}`
}
