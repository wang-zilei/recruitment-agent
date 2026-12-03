/** 文件作用：年月与完整日期字段，使用统一自绘下拉选择各日期部分。 */
import { SelectField } from './SelectField'

const currentYear = new Date().getFullYear()
const YEAR_OPTIONS = Array.from({ length: currentYear + 6 - 1985 + 1 }, (_, index) => String(currentYear + 6 - index))
const MONTH_OPTIONS = Array.from({ length: 12 }, (_, index) => `${index + 1}月`)

type DateParts = { year: string; month: string; day: string; structured: boolean }

function parseDate(value: string): DateParts {
  if (!value) return { year: '', month: '', day: '', structured: true }
  const match = value.match(/^((?:19|20)\d{2})(?:-(\d{2})(?:-(\d{2}))?)?$/)
  if (!match) return { year: '', month: '', day: '', structured: value === '至今' }
  return { year: match[1], month: match[2] ? String(Number(match[2])) : '', day: match[3] ? String(Number(match[3])) : '', structured: true }
}

function daysInMonth(year: number, month: number) {
  return new Date(year, month, 0).getDate()
}

function joinDate(year: string, month: string, day: string, monthOnly: boolean) {
  if (!year) return ''
  if (!month) return year
  if (monthOnly || !day) return `${year}-${month.padStart(2, '0')}`
  return `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`
}

export function DateField({
  id,
  label,
  value,
  onChange,
  monthOnly = false,
  allowPresent = false,
}: {
  id?: string
  label: string
  value: string
  onChange: (value: string) => void
  monthOnly?: boolean
  allowPresent?: boolean
}) {
  const isPresent = value === '至今'
  const parsed = isPresent ? { year: '', month: '', day: '', structured: true } : parseDate(value)
  if (!parsed.structured) {
    return <div className="date-fallback">
      <input aria-label={`${label}原值`} value={value} onChange={event => onChange(event.target.value)} />
      <button type="button" className="button secondary small" onClick={() => onChange('')}>改选日期</button>
    </div>
  }

  const year = parsed.year
  const month = parsed.month
  const yearNumber = Number(year)
  const monthNumber = Number(month)
  const dayLimit = yearNumber && monthNumber ? daysInMonth(yearNumber, monthNumber) : 31
  const dayOptions = Array.from({ length: dayLimit }, (_, index) => `${index + 1}日`)

  const setPart = (part: 'year' | 'month' | 'day', next: string) => {
    if (part === 'year') {
      const nextYear = next
      const nextMonth = nextYear ? month : ''
      const nextDay = nextMonth ? parsed.day : ''
      const max = Number(nextYear) && Number(nextMonth) ? daysInMonth(Number(nextYear), Number(nextMonth)) : 31
      onChange(joinDate(nextYear, nextMonth, Number(nextDay) > max ? String(max) : nextDay, monthOnly))
      return
    }
    if (part === 'month') {
      const nextMonth = next
      const nextDay = nextMonth && !monthOnly && parsed.day ? String(Math.min(Number(parsed.day), daysInMonth(Number(year), Number(nextMonth)))) : ''
      onChange(joinDate(year, nextMonth, nextDay, monthOnly))
      return
    }
    onChange(joinDate(year, month, next, monthOnly))
  }

  const isPartial = Boolean(year && (!month || (!monthOnly && !parsed.day)))
  return <div className={`date-field ${monthOnly ? 'month-field' : ''} ${allowPresent ? 'with-present' : ''} ${isPartial ? 'partial' : ''}`}>
    <SelectField
      triggerId={id}
      ariaLabel={`${label}年份`}
      value={year}
      options={YEAR_OPTIONS}
      placeholder="年"
      searchable
      scrollTo={year || String(currentYear - 22)}
      disabled={isPresent}
      onChange={next => setPart('year', next)}
    />
    <SelectField
      ariaLabel={`${label}月份`}
      value={month ? `${month}月` : ''}
      options={MONTH_OPTIONS}
      placeholder="月"
      searchable
      disabled={isPresent || !year}
      onChange={next => setPart('month', next.replace('月', ''))}
    />
    {!monthOnly ? <SelectField
      ariaLabel={`${label}日期`}
      value={parsed.day ? `${parsed.day}日` : ''}
      options={dayOptions}
      placeholder="日"
      searchable
      disabled={isPresent || !year || !month}
      onChange={next => setPart('day', next.replace('日', ''))}
    /> : null}
    {allowPresent ? <button type="button" className={isPresent ? 'date-present active' : 'date-present'} aria-pressed={isPresent} onClick={() => onChange(isPresent ? '' : '至今')}>至今</button> : null}
    {isPartial ? <span className="date-precision-hint">可继续补充{!month ? '月份' : '日期'}，不猜测缺失信息</span> : null}
  </div>
}
