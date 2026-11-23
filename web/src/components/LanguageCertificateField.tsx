/** 文件作用：随语种联动的语言证书选择控件。 */
import { SelectField } from './SelectField'

const CERTIFICATE_OPTIONS: Record<string, string[]> = {
  英语: ['CET-4', 'CET-6', 'TEM-4', 'TEM-8', 'IELTS', 'TOEFL', '剑桥英语', 'BEC', 'PTE', '其他'],
  日语: ['JLPT N1', 'JLPT N2', 'JLPT N3', 'JLPT N4', 'JLPT N5', 'J.TEST', 'NAT-TEST', 'BJT', '其他'],
  韩语: ['TOPIK 1', 'TOPIK 2', 'TOPIK 3', 'TOPIK 4', 'TOPIK 5', 'TOPIK 6', 'KLAT', '其他'],
  法语: ['DELF A1', 'DELF A2', 'DELF B1', 'DELF B2', 'DALF C1', 'DALF C2', 'TCF', 'TEF', '其他'],
  德语: ['Goethe A1', 'Goethe A2', 'Goethe B1', 'Goethe B2', 'Goethe C1', 'Goethe C2', 'TestDaF', 'DSH', 'telc Deutsch', '其他'],
  西班牙语: ['DELE A1', 'DELE A2', 'DELE B1', 'DELE B2', 'DELE C1', 'DELE C2', 'SIELE', '其他'],
  俄语: ['TORFL A1', 'TORFL A2', 'TORFL B1', 'TORFL B2', 'TORFL C1', 'TORFL C2', '其他'],
  中文: ['HSK 1', 'HSK 2', 'HSK 3', 'HSK 4', 'HSK 5', 'HSK 6', 'HSKK', '其他'],
  其他: ['其他'],
}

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
  const options = CERTIFICATE_OPTIONS[language] || ['其他']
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
