/** Parse and serialize the year, month, and optional day used by Web date controls. */
import { parseCalendarDate } from '@recruitment/profile'

export type DateParts = { year: string; month: string; day: string; structured: boolean }

const EMPTY_DATE: DateParts = { year: '', month: '', day: '', structured: true }

export function parseDateParts(value: string): DateParts {
  const trimmed = value.trim()
  if (!trimmed) return EMPTY_DATE
  const parts = parseCalendarDate(trimmed)
  if (!parts) return { ...EMPTY_DATE, structured: false }
  const { year, month, day } = parts
  return { year, month: month ? String(Number(month)) : '', day: day ? String(Number(day)) : '', structured: true }
}

export function daysInMonth(year: number, month: number) {
  return new Date(year, month, 0).getDate()
}

/** Editing a year or month can invalidate the day; keep only known valid components. */
export function serializeDateParts(year: string, month: string, day: string): string {
  if (!/^\d{4}$/.test(year) || !parseCalendarDate(year)) return ''
  const monthParts = month && parseCalendarDate(`${year}-${month}`)
  if (!monthParts || !monthParts.month) return year
  const yearMonth = `${year}-${monthParts.month}`
  const full = day ? parseCalendarDate(`${yearMonth}-${day}`) : null
  return full?.day ? `${yearMonth}-${full.day}` : yearMonth
}
