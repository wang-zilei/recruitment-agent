/** Build bounded record dependencies from page structure and confirmed resume counts. */
import type { FillPlan, PageSnapshot, Profile } from '@recruitment/contracts'

/** Structural actions still pass through FillPlan; runtime enforces record readback prerequisites. */
export function planRecordStructure(snapshot: PageSnapshot, profile: Profile): Pick<FillPlan, 'actions' | 'recordTasks'> {
  const actions: FillPlan['actions'] = []
  const recordTasks = snapshot.repeatableGroups.map(group => ({ groupId: group.groupId, canonicalGroup: group.canonicalGroup, targetCount: profile[group.canonicalGroup].length }))
  for (const group of snapshot.repeatableGroups) {
    const rows = profile[group.canonicalGroup]
    for (const record of group.records || []) {
      const enabled = record.recordIndex < rows.length
      if (!record.gateFieldId || (!enabled && (rows.length > 0 || record.recordIndex > 0 || record.detailFieldIds.length > 0))) continue
      if (record.gateState === (enabled ? 'yes' : 'no')) continue
      const gate = snapshot.fields.find(field => field.fieldId === record.gateFieldId && field.semanticRole === 'record_gate')
      if (!gate?.editable || !['radio', 'checkbox', 'select', 'search_select'].includes(gate.controlType)) continue
      actions.push({ actionId: `gate:${gate.fieldId}:${enabled ? 'yes' : 'no'}`, fieldId: gate.fieldId, type: gate.controlType === 'radio' ? 'choose_radio' : gate.controlType === 'checkbox' ? 'choose_checkbox' : 'select_option', value: enabled ? '是' : '否', source: { type: 'derived', inputPaths: [`${group.canonicalGroup}[]`], recordIds: rows.map(row => row.id) }, confidence: 1, groupId: group.groupId, recordIndex: record.recordIndex, purpose: 'record_gate', ...(enabled ? { waitFor: 'record_details' as const } : {}) })
    }
    if (group.addButtonId) for (let index = group.recordCount; index < rows.length; index++) {
      actions.push({ actionId: `add:${group.groupId}:${index}`, fieldId: group.addButtonId, type: 'add_record', value: '', source: { type: 'rule' }, confidence: 1, groupId: group.groupId, recordIndex: index, afterRecordIndex: index - 1, waitFor: 'record_count' })
    }
  }
  return { actions, recordTasks }
}
