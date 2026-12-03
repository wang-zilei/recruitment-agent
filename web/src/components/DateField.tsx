/** 文件作用：年月与完整日期字段，使用统一自绘下拉选择各日期部分。 */
import { SelectField } from './SelectField'
import { daysInMonth, parseDateParts, serializeDateParts } from '../lib/dateField'

const currentYear = new Date().getFullYear()
const YEAR_OPTIONS = Array.from({ length: currentYear + 6 - 1985 + 1 }, (_, index) => String(currentYear + 6 - index))
const MONTH_OPTIONS = Array.from({ length: 12 }, (_, index) => `${index + 1}月`)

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
  const parsed = isPresent ? { year: '', month: '', day: '', structured: true } : parseDateParts(value)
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
      onChange(serializeDateParts(nextYear, nextMonth, Number(nextDay) > max ? String(max) : nextDay, monthOnly))
      return
    }
    if (part === 'month') {
      const nextMonth = next
      const nextDay = nextMonth && !monthOnly && parsed.day ? String(Math.min(Number(parsed.day), daysInMonth(Number(year), Number(nextMonth)))) : ''
      onChange(serializeDateParts(year, nextMonth, nextDay, monthOnly))
      return
    }
    onChange(serializeDateParts(year, month, next, monthOnly))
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
