/** 文件作用：省市区级联控件，按行政区划树维护结构化地区值。 */
import type { RegionValue } from '@recruitment/contracts'
import { citiesOf, districtsOf, provinces, shouldSkipCity } from '../lib/regions'
import { SelectField } from './SelectField'

export function RegionField({
  id,
  label,
  value,
  onChange,
}: {
  id?: string
  label: string
  value: RegionValue
  onChange: (value: RegionValue) => void
}) {
  const skipCity = shouldSkipCity(value.province)
  const cityOptions = citiesOf(value.province)
  const canonicalCity = skipCity ? cityOptions[0] || '' : value.city
  const districtOptions = districtsOf(value.province, canonicalCity)

  return <div className="region-field">
    <SelectField
      triggerId={id}
      ariaLabel={`${label}省份`}
      value={value.province}
      options={provinces}
      placeholder="省 / 直辖市"
      searchable
      scrollTo={value.province}
      onChange={province => {
        const skip = shouldSkipCity(province)
        onChange({ province, city: skip ? citiesOf(province)[0] || '' : '', district: '' })
      }}
    />
    {!skipCity ? <SelectField
      ariaLabel={`${label}城市`}
      value={value.city}
      options={cityOptions}
      placeholder="市"
      searchable
      disabled={!value.province}
      scrollTo={value.city}
      onChange={city => onChange({ province: value.province, city, district: '' })}
    /> : null}
    <SelectField
      ariaLabel={`${label}区县`}
      value={value.district}
      options={districtOptions}
      placeholder="区 / 县"
      searchable
      disabled={!value.province || (!skipCity && !value.city)}
      scrollTo={value.district}
      onChange={district => onChange({ province: value.province, city: canonicalCity, district })}
    />
  </div>
}
