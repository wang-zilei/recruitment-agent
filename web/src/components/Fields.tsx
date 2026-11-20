/** 文件作用：网页端模块，负责资料工作台、任务记录、候选审核和插件连接。 */
import { useEffect, useId, useState } from 'react'
import type { RegionValue } from '@recruitment/contracts'
import type { CatalogField } from '@recruitment/profile'

const enums: Record<string, string[]> = {
  gender: ['男', '女', '其他', '不愿透露'], ethnicity: ['汉族', '蒙古族', '回族', '藏族', '维吾尔族', '苗族', '彝族', '壮族', '满族', '其他'],
  politicalStatus: ['中共党员', '中共预备党员', '共青团员', '民主党派', '群众', '不愿透露'],
  degree: ['高中', '中专', '专科', '本科', '硕士', '博士', '其他'], studyMode: ['全日制', '非全日制', '其他'], isHighestDegree: ['是', '否'],
  majorCategory: ['哲学', '经济学', '法学', '教育学', '文学', '历史学', '理学', '工学', '农学', '医学', '管理学', '艺术学', '交叉学科', '其他'],
  authorOrder: ['第一作者', '共同第一作者', '通讯作者', '第二作者', '其他'],
  name: [], proficiency: ['母语', '精通', '熟练', '良好', '一般'], level: ['国家级', '省级', '市级', '校级', '其他'],
}
const provinces = ['北京市', '天津市', '河北省', '山西省', '内蒙古自治区', '辽宁省', '吉林省', '黑龙江省', '上海市', '江苏省', '浙江省', '安徽省', '福建省', '江西省', '山东省', '河南省', '湖北省', '湖南省', '广东省', '广西壮族自治区', '海南省', '重庆市', '四川省', '贵州省', '云南省', '西藏自治区', '陕西省', '甘肃省', '青海省', '宁夏回族自治区', '新疆维吾尔自治区', '香港特别行政区', '澳门特别行政区', '台湾省']

function EnumInput({ id, value, values, onChange }: { id: string; value: string; values: string[]; onChange: (value: string) => void }) {
  return <select id={id} value={value} onChange={event => onChange(event.target.value)}><option value="">未填写</option>{[...new Set([...values, ...(value && !values.includes(value) ? [value] : [])])].map(option => <option key={option} value={option}>{option}</option>)}</select>
}


export function DateInput({ id, label, value, monthOnly, allowPresent, onChange }: { id: string; label: string; value: string; monthOnly?: boolean; allowPresent?: boolean; onChange: (value: string) => void }) {
  const infer = () => /^\d{4}$/.test(value) ? 'year' : /^\d{4}-\d{2}$/.test(value) ? 'month' : value === '至今' ? 'present' : value && !/^\d{4}-\d{2}-\d{2}$/.test(value) ? 'text' : monthOnly ? 'month' : 'day'
  const [precision, setPrecision] = useState(infer)
  useEffect(() => {

    if (/^\d{4}(?:-\d{2}(?:-\d{2})?)?$/.test(value) || value === '至今') setPrecision(infer())
  }, [value])
  return <div className="date-input"><select aria-label={`${label}精度`} value={precision} onChange={event => {
    const next = event.target.value
    setPrecision(next)
    if (next === 'present') return onChange('至今')
    if (next === 'year') onChange(value.slice(0, 4).match(/^\d{4}$/) ? value.slice(0, 4) : '')
    else if (next === 'month') onChange(/^\d{4}-\d{2}/.test(value) ? value.slice(0, 7) : '')
    else if (next === 'day') onChange(/^\d{4}-\d{2}-\d{2}$/.test(value) ? value : '')
  }}><option value="year">年</option><option value="month">年月</option>{!monthOnly && <option value="day">日期</option>}{allowPresent && <option value="present">至今</option>}{precision === 'text' && <option value="text">原值</option>}</select>
    {precision === 'present' ? <input id={id} value="至今" readOnly /> : <input id={id} type={precision === 'day' ? 'date' : precision === 'month' ? 'month' : 'text'} value={value} inputMode={precision === 'year' ? 'numeric' : undefined} maxLength={precision === 'year' ? 4 : 40} placeholder={precision === 'year' ? 'YYYY' : undefined} onChange={event => onChange(event.target.value)} />}
  </div>
}

function RegionInput({ id, label, value, onChange }: { id: string; label: string; value: RegionValue; onChange: (value: RegionValue) => void }) {
  return <div className="region-input">
    <input id={id} list={`${id}-provinces`} aria-label={`${label}省份`} placeholder="省 / 自治区" value={value.province} onChange={event => onChange({ ...value, province: event.target.value })} />
    <datalist id={`${id}-provinces`}>{provinces.map(province => <option key={province} value={province} />)}</datalist>
    <input aria-label={`${label}城市`} placeholder="城市" value={value.city} onChange={event => onChange({ ...value, city: event.target.value })} />
    <input aria-label={`${label}区县`} placeholder="区 / 县" value={value.district} onChange={event => onChange({ ...value, district: event.target.value })} />
  </div>
}

export function ProfileField({ field, value, onChange }: { field: CatalogField; value: unknown; onChange: (value: unknown) => void }) {
  const id = useId()
  const key = field.path.split('.').at(-1)!
  let options: string[] | undefined = field.options || enums[key]
  if (field.path === 'education[].level') options = ['小学', '初中', '高中', '中专', '专科', '本科', '硕士', '博士', '其他']
  if (field.path === 'education[].academicDegree') options = ['学士学位', '硕士学位', '博士学位', '无学位', '其他']
  if (field.legacy) options = undefined
  if (field.path === 'languages[].name') options = ['英语', '日语', '韩语', '法语', '德语', '西班牙语', '俄语', '中文', '其他']
  const string = String(value ?? '')
  const region = key === 'nativePlace' || key === 'currentLocation' || key === 'schoolLocation'
  return <div className={`field ${region || field.kind === 'textarea' ? 'full-width' : ''}`} data-field-path={field.path}>
    <label htmlFor={id}>{field.label}{field.sensitive && <span className="sensitive-label">敏感</span>}</label>
    {region ? <RegionInput id={id} label={field.label} value={value as RegionValue} onChange={onChange} />
      : field.kind === 'textarea' ? <textarea id={id} rows={4} maxLength={12000} value={string} onChange={event => onChange(event.target.value)} />
      : field.kind === 'date' || field.kind === 'month' ? <DateInput id={id} label={field.label} value={string} monthOnly={field.kind === 'month'} allowPresent={key === 'end'} onChange={onChange} />
      : options?.length ? <EnumInput id={id} value={string} values={options} onChange={onChange} />
      : <input id={id} type={field.kind === 'number' ? 'number' : field.kind === 'url' ? 'url' : key === 'email' ? 'email' : key === 'phone' ? 'tel' : key === 'idNumber' ? 'password' : 'text'} min={field.kind === 'number' ? 0 : undefined} autoComplete="off" maxLength={12000} value={string} onChange={event => onChange(field.kind === 'number' ? Math.max(0, Number(event.target.value) || 0) : event.target.value)} />}
  </div>
}
