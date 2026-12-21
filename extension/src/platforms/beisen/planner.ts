/** 文件作用：在北森通用规则计划上补充“至今”语义，并保留已取证支持的增栏动作。 */
import type { FillPlan, PageSnapshot, Profile } from '@recruitment/contracts'
import { planOffline } from '../../planner'

const manualOptionValues: Record<string, ReadonlySet<string>> = {
  // 北森学习形式没有“其他”这个唯一已知选项，不能推断成留学生或专升本。
  'education[].studyMode': new Set(['其他']),
}

export function planBeisen(snapshot: PageSnapshot, profile: Profile): FillPlan {
  // 用户确认后，按资料序号改写可编辑字段；文件、只读和无来源仍由共享规划器拦截。
  const plan = planOffline(snapshot, profile)
  const untilFieldIds = new Set<string>()
  const manualFields = [...plan.manualFields]
  const actions = plan.actions.filter(action => {
    const path = action.source.path
    const value = Array.isArray(action.value) ? action.value.join(' / ') : action.value
    const ambiguous = path && manualOptionValues[path]?.has(value)
    if (!ambiguous) return true
    manualFields.push({ fieldId: action.fieldId, reason: 'ambiguous_option_manual' })
    return false
  })

  for (const field of snapshot.fields.filter(item => item.label === '至今' && item.editable && item.controlType === 'checkbox')) {
    const group = snapshot.repeatableGroups.find(item => item.sectionId === field.sectionId)
    if (!group) continue
    const record = (profile[group.canonicalGroup] as unknown as Record<string, unknown>[])[field.recordIndex]
    const start = String(record?.start || '').trim()
    const end = String(record?.end || '').trim()
    if (!start && !end) continue
    untilFieldIds.add(field.fieldId)
    actions.push({
      actionId: `beisen_until_now:${field.fieldId}`,
      fieldId: field.fieldId,
      type: 'choose_checkbox',
      value: start && (!end || /^(?:至今|present)$/i.test(end)) ? 'true' : 'false',
      source: {
        type: 'derived',
        path: `${group.canonicalGroup}[].end`,
        inputPaths: [`${group.canonicalGroup}[].start`, `${group.canonicalGroup}[].end`],
      },
      confidence: 1,
      groupId: group.groupId,
      recordIndex: field.recordIndex,
    })
  }

  return {
    ...plan,
    actions,
    manualFields: manualFields.filter(item => !untilFieldIds.has(item.fieldId)),
    modelMode: 'rules',
  }
}
