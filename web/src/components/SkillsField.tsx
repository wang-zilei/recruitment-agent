/** 文件作用：其他技能的多选标签输入，兼顾标准选项与自定义技能。 */
import { useState } from 'react'
import { Plus, X } from 'lucide-react'
import { skillOptions } from '../lib/profileOptions'
import { SelectField } from './SelectField'

function splitSkills(value: string): string[] {
  return [...new Set(value.split(/\s*[、,，;；\n]\s*/).map(item => item.trim()).filter(Boolean))]
}

export function SkillsField({ id, label, value, onChange }: { id: string; label: string; value: string; onChange: (value: string) => void }) {
  const [custom, setCustom] = useState('')
  const skills = splitSkills(value)
  const available = skillOptions.filter(option => !skills.includes(option))
  const add = (skill: string) => {
    const next = skill.trim()
    if (!next || skills.includes(next)) return
    onChange([...skills, next].join('、'))
  }
  return <div className="skills-field">
    <div className="skill-tags" aria-label={`${label}已选`}>
      {skills.map(skill => <span className="skill-tag" key={skill}>{skill}<button type="button" aria-label={`移除${skill}`} onClick={() => onChange(skills.filter(item => item !== skill).join('、'))}><X size={13} /></button></span>)}
    </div>
    <div className="skill-controls">
      <SelectField
        triggerId={id}
        ariaLabel={label}
        value=""
        options={available}
        placeholder="选择常用技能"
        allowEmpty={false}
        includeCurrent={false}
        searchable
        onChange={add}
      />
      <div className="skill-custom">
        <input aria-label="自定义技能" value={custom} maxLength={60} placeholder="自定义技能" onChange={event => setCustom(event.target.value)} onKeyDown={event => {
          if (event.key !== 'Enter') return
          event.preventDefault()
          add(custom)
          setCustom('')
        }} />
        <button type="button" className="button secondary small" aria-label="添加自定义技能" onClick={() => {
          add(custom)
          setCustom('')
        }}><Plus size={15} /></button>
      </div>
    </div>
  </div>
}
