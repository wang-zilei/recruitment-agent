/** Build bounded record dependencies from page structure and confirmed resume counts. */
import type { FillPlan, PageSnapshot, Profile } from '@recruitment/contracts'
import { hasPotentialRecords, presencePathForKey, profileRowsForGroup, recordGateKey, resolvePresenceFact } from './presence'

/** Structural actions still pass through FillPlan; runtime enforces record readback prerequisites. */
export function planRecordStructure(snapshot: PageSnapshot, profile: Profile): Pick<FillPlan, 'actions' | 'manualFields' | 'recordTasks'> {
  const actions: FillPlan['actions'] = []
  const manualFields: FillPlan['manualFields'] = []
  const recordTasks = snapshot.repeatableGroups.map(group => {
    const gate = group.records?.map(record => record.gateFieldId ? snapshot.fields.find(field => field.fieldId === record.gateFieldId) : undefined).find(Boolean)
    return { groupId: group.groupId, canonicalGroup: group.canonicalGroup, targetCount: profileRowsForGroup(profile, group.canonicalGroup, gate?.label || group.label).length }
  })
  for (const group of snapshot.repeatableGroups) {
    const groupGates = (group.records || []).map(record => record.gateFieldId ? snapshot.fields.find(field => field.fieldId === record.gateFieldId) : undefined).filter((field): field is NonNullable<typeof field> => !!field)
    const gateLabel = groupGates[0]?.label || group.label
    const rows = profileRowsForGroup(profile, group.canonicalGroup, gateLabel)
    const key = recordGateKey(group.canonicalGroup, gateLabel)
    const presencePath = key ? presencePathForKey(key) : undefined
    const answer = presencePath ? resolvePresenceFact(profile, presencePath) : undefined
    for (const record of group.records || []) {
      const enabled = record.recordIndex < rows.length
      const gate = snapshot.fields.find(field => field.fieldId === record.gateFieldId && field.semanticRole === 'record_gate')
      if (!gate) continue
      if (!gate.editable || !['radio', 'checkbox', 'select', 'search_select'].includes(gate.controlType)) {
        manualFields.push({ fieldId: gate.fieldId, reason: 'user_only_control' })
        continue
      }
      if (enabled) {
        if (record.gateState === 'yes') continue
        const contradictory = answer?.value === '否' || (!!key && profile.confirmedAbsences.includes(key) && hasPotentialRecords(profile, key))
        if (contradictory) {
          manualFields.push({ fieldId: gate.fieldId, reason: 'experience_declaration_conflict' })
          continue
        }
        actions.push({ actionId: `gate:${gate.fieldId}:yes`, fieldId: gate.fieldId, type: gate.controlType === 'radio' ? 'choose_radio' : gate.controlType === 'checkbox' ? 'choose_checkbox' : 'select_option', value: '是', source: answer?.source || { type: 'derived', inputPaths: [`${group.canonicalGroup}[]`], recordIds: rows.map(row => row.id) }, confidence: 1, groupId: group.groupId, recordIndex: record.recordIndex, purpose: 'record_gate', waitFor: 'record_details' })
        continue
      }
      if (record.detailFieldIds.length || record.recordIndex > 0 || (rows.length > 0 && group.recordCount > rows.length)) {
        manualFields.push({ fieldId: gate.fieldId, reason: 'extra_records_manual' })
        continue
      }
      if (record.gateState === 'no') continue
      if (answer?.value === '否') {
        actions.push({ actionId: `gate:${gate.fieldId}:no`, fieldId: gate.fieldId, type: gate.controlType === 'radio' ? 'choose_radio' : gate.controlType === 'checkbox' ? 'choose_checkbox' : 'select_option', value: '否', source: answer.source, confidence: 1, groupId: group.groupId, recordIndex: record.recordIndex, purpose: 'record_gate' })
      } else if (key && profile.confirmedAbsences.includes(key)) {
        manualFields.push({ fieldId: gate.fieldId, reason: 'experience_declaration_conflict' })
      } else {
        manualFields.push({ fieldId: gate.fieldId, reason: 'missing_experience_declaration' })
      }
    }
    if (snapshot.page.platform === 'generic' && key && profile.confirmedAbsences.includes(key)) continue
    if (group.addButtonId) for (let index = group.recordCount; index < rows.length; index++) {
      // 空白简历条目不能触发页面副作用，也不能跳过它后错用下一条资料。
      if (snapshot.page.platform === 'generic' && !Object.entries(rows[index]).some(([name, value]) =>
        name !== 'id' && typeof value === 'string' && !!value.trim())) break
      actions.push({ actionId: `add:${group.groupId}:${index}`, fieldId: group.addButtonId, type: 'add_record', value: '', source: { type: 'rule' }, confidence: 1, groupId: group.groupId, recordIndex: index, afterRecordIndex: index - 1, waitFor: 'record_count' })
    }
  }
  return { actions, manualFields, recordTasks }
}
