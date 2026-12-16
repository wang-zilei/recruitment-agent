/** 文件作用：网页端模块，负责资料工作台、任务记录和插件连接。 */
import { useId } from 'react'
import type { RegionValue } from '@recruitment/contracts'
import type { CatalogField } from '@recruitment/profile'
import { DateField } from './DateField'
import { LanguageCertificateField } from './LanguageCertificateField'
import { RegionField } from './RegionField'
import { SelectField } from './SelectField'
import { SkillsField } from './SkillsField'
import {
  awardTypeOptions,
  certificateTypeOptions,
  emergencyRelationshipOptions,
  idTypeOptions,
  inventorOrderOptions,
  labLevelOptions,
  majorCategoryOptions,
  maritalStatusOptions,
  nationalityOptions,
  patentTypeOptions,
  rankingOptions,
  studyModeOptions,
  studyLengthOptions,
} from '../lib/profileOptions'

const enums: Record<string, string[]> = {
  gender: ['男', '女', '其他', '不愿透露'], ethnicity: ['汉族', '蒙古族', '回族', '藏族', '维吾尔族', '苗族', '彝族', '壮族', '满族', '其他'],
  politicalStatus: ['中共党员', '中共预备党员', '共青团员', '民主党派', '群众', '不愿透露'],
  degree: ['高中', '中专', '专科', '本科', '硕士', '博士', '其他'], isHighestDegree: ['是', '否'], isCoreJournal: ['是', '否'],
  postgraduateRecommendation: ['是', '否'], priorAssociateDegree: ['是', '否'], overseasDeparture: ['是', '否'], offlineStudy: ['是', '否'],
  offlineStudyDuration: ['1-6个月', '7-12个月', '一年以上'],
  translationExperience: ['1年以下该语言相关的笔译经验', '1-3年该语言相关的笔译经验', '3年以上该语言相关的笔译经验', '无该语言相关的笔译经验'],
  interpretationExperience: ['1年以下该语言相关的口译经验', '1-3年该语言相关的口译经验', '3年以上该语言相关的口译经验', '无该语言相关的口译经验'],
  overseasExperience: ['10年及以上该语言相关国家或地区的留学/生活经历', '1年以下该语言相关国家或地区的留学/生活经历', '无该语言相关国家或地区的留学/生活经历'],
  healthStatus: ['无病史', '有病史', '其他'],
  idType: idTypeOptions, nationality: nationalityOptions, maritalStatus: maritalStatusOptions, emergencyRelationship: emergencyRelationshipOptions,
  studyLength: studyLengthOptions, classRanking: rankingOptions, majorRanking: rankingOptions, majorCategory: majorCategoryOptions,
  schoolType: ['985', '211', '双一流', '普通本科', '海外院校', '其他'],
  authorOrder: ['第一作者', '共同第一作者', '通讯作者', '第二作者', '其他'],
  name: [], proficiency: ['母语', '精通', '熟练', '良好', '一般'], level: ['国际级', '国家级', '省级', '市级', '校级', '其他'],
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
  let options: string[] | undefined = field.options?.length ? field.options : enums[key]
  if (field.path === 'education[].level') options = ['小学', '初中', '高中', '中专', '专科', '本科', '硕士', '博士', '其他']
  if (field.path === 'education[].academicDegree') options = ['学士学位', '硕士学位', '博士学位', '无学位', '其他']
  if (field.path === 'education[].studyMode') options = studyModeOptions
  if (field.path === 'education[].labLevel') options = labLevelOptions
  if (field.path === 'patents[].type') options = patentTypeOptions
  if (field.path === 'patents[].inventorOrder') options = inventorOrderOptions
  if (field.path === 'certificates[].type') options = certificateTypeOptions
  if (field.path === 'awards[].type') options = awardTypeOptions
  if (field.legacy) options = undefined
  if (field.path === 'languages[].name') options = ['英语', '日语', '韩语', '法语', '德语', '西班牙语', '俄语', '中文', '其他']
  const string = String(value ?? '')
  const region = key === 'nativePlace' || key === 'currentLocation' || key === 'schoolLocation'
  const numericText = field.path === 'basic.height' || field.path === 'basic.weight'
  return <div className={`field ${region || field.kind === 'textarea' ? 'full-width' : ''}`} data-field-path={field.path}>
    <label htmlFor={id}>{label}{field.sensitive && <span className="sensitive-label">敏感</span>}</label>
    {region ? <RegionField id={id} label={label} value={value as RegionValue} onChange={onChange} />
      : field.path === 'basic.skills' ? <SkillsField id={id} label={label} value={string} onChange={onChange} />
      : field.kind === 'textarea' ? <textarea id={id} rows={4} maxLength={12000} value={string} onChange={event => onChange(event.target.value)} />
      : field.path === 'languages[].certificate' ? <LanguageCertificateField id={id} language={String(record?.name || '')} value={string} onChange={onChange} />
      : field.kind === 'date' ? <DateField id={id} label={label} value={string} allowPresent={key === 'end'} onChange={onChange} />
      : options?.length ? <SelectField triggerId={id} ariaLabel={label} value={string} options={options} placeholder="未填写" searchable={key === 'nationality' || key === 'majorCategory'} onChange={onChange} />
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
