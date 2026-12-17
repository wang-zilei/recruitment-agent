/** 文件作用：随语种联动的语言证书选择控件。 */
import { SelectField } from './SelectField'
import { certificateOptionsForLanguage } from '../lib/profileOptions'

export function LanguageCertificateField({
  id,
  language,
  value,
  onChange,
}: {
  id?: string
  language: string
  value: string
  onChange: (value: string) => void
}) {
  const options = certificateOptionsForLanguage(language)
  const isCustom = Boolean(value && !options.includes(value))
  const selectValue = isCustom ? '其他' : value

  return <div className="certificate-field">
    <SelectField
      triggerId={id}
      ariaLabel="语言证书"
      value={selectValue}
      options={options}
      placeholder={language ? '请选择证书' : '先选择语种'}
      disabled={!language}
      onChange={next => onChange(next === '其他' ? '其他' : next)}
    />
    {selectValue === '其他' ? <input aria-label="自定义语言证书" value={isCustom ? value : ''} placeholder="填写证书名称" onChange={event => onChange(event.target.value)} /> : null}
  </div>
}
