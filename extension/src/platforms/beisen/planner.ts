/** 文件作用：在北森通用规则计划上补充“至今”、校招模板派生字段和明确的用户处理边界。 */
import type { FieldSnapshot, FillAction, FillPlan, PageSnapshot, Profile } from '@recruitment/contracts'
import { resolveProfileFact } from '@recruitment/profile'
import { planOffline } from '../../planner'

const manualOptionValues: Record<string, ReadonlySet<string>> = {
  // 北森学习形式没有“其他”这个唯一已知选项，不能推断成留学生或专升本。
  'education[].studyMode': new Set(['其他']),
}

const levelRanks = [/^小学$/, /^初中$/, /^(?:高中|中专)$/, /^(?:大专|专科)$/, /^本科$/, /^硕士(?:研究生)?$/, /^博士(?:研究生)?$/]

function clean(value: unknown): string {
  return String(value ?? '').replace(/\s+/g, ' ').trim()
}

function normalizedLabel(label: string): string {
  return clean(label).replace(/[\s*：:（）()、，,。·\-_/]/g, '')
}

function unique(values: string[]): string[] {
  return [...new Set(values.map(clean).filter(Boolean))]
}

function highestEducation(profile: Profile): Profile['education'][number] | undefined {
  const ranked = profile.education.map(row => {
    const level = clean(row.level || row.degree)
    return { row, level, rank: levelRanks.findIndex(rule => rule.test(level)) }
  })
  if (!ranked.length || ranked.some(item => item.rank < 0)) return undefined
  const marked = ranked.filter(item => /^(是|true|1|yes)$/i.test(clean(item.row.isHighestDegree)))
  if (marked.length > 1) return undefined
  if (marked.length === 1) return ranked.some(item => item.rank > marked[0].rank) ? undefined : marked[0].row
  const max = Math.max(...ranked.map(item => item.rank))
  const best = ranked.filter(item => item.rank === max)
  return best.length === 1 ? best[0].row : undefined
}

function beisenStudyMode(row: Profile['education'][number]): { value?: string; reason?: string } {
  const raw = clean(row.studyMode)
  if (!raw) return { reason: 'missing_confirmed_fact' }
  if (raw === '其他') return { reason: 'study_mode_ambiguous' }
  const prior = /^(是|true|1|yes)$/i.test(clean(row.priorAssociateDegree))
  const bachelor = /^本科/.test(clean(row.level || row.degree))
  if (/^(?:全日制统招|全日制统分统招|统招全日制)$/.test(raw)) {
    if (prior && bachelor) return { value: '统招专升本' }
    return { value: '全日制' }
  }
  if (/^(?:全日制|普通全日制|全国普通高等院校全日制)$/.test(raw)) return { value: '全日制' }
  if (/^(?:非全日制|全国普通高等院校非全日制)$/.test(raw)) return { value: '非全日制' }
  if (['统招专升本', '海外留学生', '非统招专升本', '成人高等教育', '网络教育', '自学考试', '开放教育', '义务教育'].includes(raw)) return { value: raw }
  return { reason: 'study_mode_ambiguous' }
}

function actionTypeFor(field: FieldSnapshot): FillAction['type'] {
  if (field.controlType === 'radio') return 'choose_radio'
  if (field.controlType === 'select' || field.controlType === 'search_select') return 'select_option'
  if (field.controlType === 'date' || field.controlType === 'month') return 'set_date'
  return 'set_text'
}

function derivedAction(field: FieldSnapshot, value: string, source: FillAction['source']): FillAction {
  return {
    actionId: `beisen_derived:${field.fieldId}`,
    fieldId: field.fieldId,
    type: actionTypeFor(field),
    value,
    source,
    confidence: 1,
    recordIndex: field.recordIndex,
  }
}

const manualReasons: Record<string, string> = {
  海外留学经历: 'missing_confirmed_fact',
  通讯地址: 'missing_confirmed_fact',
  是否接受调剂: 'user_application_answer_required',
  意向工作地点精确到省: 'user_application_answer_required',
  是否接受海外调派: 'user_application_answer_required',
  是否挂科并说明: 'missing_confirmed_fact',
  籍贯户口所在地: 'missing_confirmed_fact',
}

export function planBeisen(snapshot: PageSnapshot, profile: Profile): FillPlan {
  const plan = planOffline(snapshot, profile)
  const manual = new Map(plan.manualFields.map(item => [item.fieldId, item.reason]))
  const actions: FillAction[] = []
  for (const action of plan.actions) {
    const path = action.source.path
    const value = Array.isArray(action.value) ? action.value.join(' / ') : action.value
    const ambiguous = path && manualOptionValues[path]?.has(value)
    if (ambiguous) manual.set(action.fieldId, 'ambiguous_option_manual')
    else actions.push(action)
  }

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
    manual.delete(field.fieldId)
  }

  const actionsByField = new Set(actions.map(action => action.fieldId))
  const canDerive = (field: FieldSnapshot) => {
    if (actionsByField.has(field.fieldId) || field.occupied) return false
    const current = manual.get(field.fieldId)
    return current === undefined || current === 'unknown_field' || current === 'missing_confirmed_fact'
  }
  const addDerived = (field: FieldSnapshot, value: string, source: FillAction['source']) => {
    if (!value.trim() || !canDerive(field)) return false
    actions.push(derivedAction(field, value, source))
    actionsByField.add(field.fieldId)
    manual.delete(field.fieldId)
    return true
  }

  // 申请偏好、缺失事实和开放问答不得被通用模糊匹配误填；已有值仍优先保留。
  for (const field of snapshot.fields) {
    const reason = field.sectionId === 'beisen:questions'
      ? 'user_application_answer_required'
      : manualReasons[normalizedLabel(field.label)]
    if (!reason || field.occupied) continue
    const index = actions.findIndex(action => action.fieldId === field.fieldId)
    if (index >= 0) actions.splice(index, 1)
    actionsByField.delete(field.fieldId)
    manual.set(field.fieldId, reason)
  }

  for (const field of snapshot.fields) {
    const label = normalizedLabel(field.label)
    if (label === '学习形式' && field.controlType === 'select' && field.sectionId === 'beisen:basic') {
      const row = highestEducation(profile)
      if (!row) {
        if (canDerive(field)) manual.set(field.fieldId, 'missing_confirmed_fact')
        continue
      }
      const mapped = beisenStudyMode(row)
      if (!mapped.value) {
        if (canDerive(field)) manual.set(field.fieldId, mapped.reason || 'study_mode_ambiguous')
        continue
      }
      addDerived(field, mapped.value, {
        type: 'derived',
        path: 'education[].studyMode',
        inputPaths: ['education[].studyMode', 'education[].level', 'education[].isHighestDegree'],
        ...(row.id ? { recordIds: [row.id] } : {}),
      })
      continue
    }
    if (label === '外语语种' && field.controlType === 'text') {
      const rows = profile.languages.filter(row => clean(row.name))
      addDerived(field, unique(rows.map(row => row.name)).join('、'), {
        type: 'derived',
        path: 'languages[].name',
        inputPaths: ['languages[].name'],
        ...(rows.some(row => row.id) ? { recordIds: rows.map(row => row.id).filter(Boolean) } : {}),
      })
      if (!actionsByField.has(field.fieldId) && canDerive(field)) manual.set(field.fieldId, 'missing_confirmed_fact')
      continue
    }
    if (label === '外语等级水平' && field.controlType === 'text') {
      const rows = profile.languages.filter(row => clean(row.certificate))
      addDerived(field, unique(rows.map(row => row.certificate)).join('、'), {
        type: 'derived',
        path: 'languages[].certificate',
        inputPaths: ['languages[].certificate'],
        ...(rows.some(row => row.id) ? { recordIds: rows.map(row => row.id).filter(Boolean) } : {}),
      })
      if (!actionsByField.has(field.fieldId) && canDerive(field)) manual.set(field.fieldId, 'missing_confirmed_fact')
      continue
    }
    if (label === '英语等级成绩' && field.controlType === 'text') {
      const fact = resolveProfileFact(profile, 'derived.englishScore')
      if (!fact) {
        if (canDerive(field)) manual.set(field.fieldId, 'missing_confirmed_fact')
        continue
      }
      if (!addDerived(field, clean(fact.value), fact.source) && canDerive(field)) manual.set(field.fieldId, 'missing_confirmed_fact')
      continue
    }
  }

  return {
    ...plan,
    actions,
    manualFields: [...manual.entries()].map(([fieldId, reason]) => ({ fieldId, reason })),
    modelMode: 'rules',
  }
}
