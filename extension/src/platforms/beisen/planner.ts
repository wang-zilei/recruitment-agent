/** 文件作用：在北森通用规则计划上补充“至今”语义，暂不启用增栏动作。 */
import type { FillPlan, PageSnapshot, Profile } from '@recruitment/contracts'
import { planOffline } from '../../planner'

/** 当前北森阶段只填已有记录；增栏待统一 add_record 状态机接入。 */
export function planBeisen(snapshot: PageSnapshot, profile: Profile): FillPlan {
  const plan = planOffline(snapshot, profile)
  const untilFieldIds = new Set(snapshot.fields.filter(field => field.label === '至今').map(field => field.fieldId))
  const actions = plan.actions.filter(action => action.type !== 'add_record')

  for (const field of snapshot.fields.filter(item => item.label === '至今')) {
    const group = snapshot.repeatableGroups.find(item => item.sectionId === field.sectionId)
    if (!group) continue
    const record = (profile[group.canonicalGroup] as unknown as Record<string, unknown>[])[field.recordIndex]
    const start = String(record?.start || '')
    const end = String(record?.end || '')
    actions.push({
      actionId: `beisen_until_now:${field.fieldId}`,
      fieldId: field.fieldId,
      type: 'choose_checkbox',
      value: start && !end ? 'true' : 'false',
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
    manualFields: plan.manualFields.filter(item => !untilFieldIds.has(item.fieldId)),
    modelMode: 'rules',
  }
}
