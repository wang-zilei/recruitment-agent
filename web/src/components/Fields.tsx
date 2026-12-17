/** 文件作用：网页端模块，负责资料工作台、任务记录和插件连接。 */
import { useId } from 'react'
import type { RegionValue } from '@recruitment/contracts'
import type { CatalogField } from '@recruitment/profile'
import { DateField } from './DateField'
import { LanguageCertificateField } from './LanguageCertificateField'
import { RegionField } from './RegionField'
import { SelectField } from './SelectField'
import { SkillsField } from './SkillsField'
import { profileOptionDomains } from '../lib/profileOptions'
import { resolveProfileOption, type ProfileMatchTier } from '../lib/profileOptionMatch'

function matchTierLabel(tier?: ProfileMatchTier): string {
  if (tier === 'exact') return '精确'
  if (tier === 'normalized') return '归一'
  if (tier === 'fuzzy') return '模糊'
  if (tier === 'fallback_other') return '其他兜底'
  return '匹配'
}

export function ProfileField({ field, value, record, onChange }: { field: CatalogField; value: unknown; record?: Record<string, unknown>; onChange: (value: unknown) => void }) {
  const id = useId()
  const key = field.path.split('.').at(-1)!
  const recordType = String(record?.type || '')
  const label = field.path === 'patents[].inventorOrder' && recordType === '软件著作权（软著）'
    ? '著作权人排名'
    : field.path === 'awards[].level'
      ? recordType === '奖学金' ? '奖学金级别' : recordType === '竞赛奖项' ? '竞赛级别' : recordType === '荣誉称号' ? '荣誉级别' : '奖项级别'
      : field.path === 'awards[].name'
        ? recordType === '奖学金' ? '奖学金名称' : recordType === '竞赛奖项' ? '竞赛名称' : recordType === '荣誉称号' ? '荣誉称号名称' : '奖项名称'
        : field.label
  const options: string[] | undefined = field.legacy ? undefined : field.options?.length ? field.options : profileOptionDomains[field.path]
  const string = String(value ?? '')
  const region = key === 'nativePlace' || key === 'currentLocation' || key === 'schoolLocation'
  const numericText = field.path === 'basic.height' || field.path === 'basic.weight'
  const resolution = options?.length && string.trim() && !options.includes(string)
    ? resolveProfileOption(field.path, string, options)
    : undefined
  const showResolution = !!resolution && (resolution.matched || resolution.evidence.candidates.length > 0)
  const candidateHint = resolution && !resolution.matched
    ? resolution.evidence.candidates.slice(0, 3).map(item => `${item.label} ${Math.round(item.score * 100)}%`).join(' / ')
    : ''
  return <div className={`field ${region || field.kind === 'textarea' ? 'full-width' : ''}`} data-field-path={field.path}>
    <label htmlFor={id}>{label}{field.sensitive && <span className="sensitive-label">敏感</span>}</label>
    {region ? <RegionField id={id} label={label} value={value as RegionValue} onChange={onChange} />
      : field.path === 'basic.skills' ? <SkillsField id={id} label={label} value={string} onChange={onChange} />
      : field.kind === 'textarea' ? <textarea id={id} rows={4} maxLength={12000} value={string} onChange={event => onChange(event.target.value)} />
      : field.path === 'languages[].certificate' ? <LanguageCertificateField id={id} language={String(record?.name || '')} value={string} onChange={onChange} />
      : field.kind === 'date' ? <DateField id={id} label={label} value={string} allowPresent={key === 'end'} onChange={onChange} />
      : options?.length ? <>
        <SelectField triggerId={id} ariaLabel={label} value={string} options={options} placeholder="未填写" searchable={key === 'nationality' || key === 'majorCategory'} onChange={onChange} />
        {resolution && showResolution ? <div
          className={`field-match-note ${resolution.matched ? 'is-matched' : 'is-unmatched'}`}
          data-field-match={resolution.matched ? 'matched' : 'unmatched'}
          data-match-tier={resolution.evidence.tier}
          data-match-score={resolution.evidence.score}
          data-match-margin={resolution.evidence.margin}
          data-runner-up={resolution.evidence.runnerUpLabel || ''}
          title={resolution.evidence.candidates.map(item => `${item.label} ${Math.round(item.score * 100)}%`).join('；')}
        >
          {resolution.matched
            ? <><span>标准选项：{resolution.value}（{matchTierLabel(resolution.evidence.tier)}，置信度 {Math.round((resolution.evidence.score || 0) * 100)}%）</span><button type="button" className="text-button" onClick={() => onChange(resolution.value)}>采用</button></>
            : <><span>未找到唯一标准选项，已保留原值。</span>{candidateHint ? <span className="muted">候选：{candidateHint}</span> : null}</>}
        </div> : null}
      </>
      : <input
        id={id}
        aria-label={label}
        type={numericText || field.kind === 'number' ? 'number' : field.kind === 'url' ? 'url' : key === 'email' ? 'email' : key === 'phone' ? 'tel' : key === 'idNumber' ? 'password' : 'text'}
        min={numericText ? 1 : field.kind === 'number' ? 0 : undefined}
        step={numericText ? field.path === 'basic.weight' ? 0.1 : 1 : undefined}
        inputMode={numericText ? 'decimal' : undefined}
        placeholder={numericText ? field.path === 'basic.height' ? '请输入身高（cm）' : '请输入体重（kg）' : undefined}
        autoComplete="off"
        maxLength={12000}
        value={string}
        onChange={event => onChange(numericText ? event.target.value : field.kind === 'number' ? Math.max(0, Number(event.target.value) || 0) : event.target.value)}
      />}
  </div>
}
