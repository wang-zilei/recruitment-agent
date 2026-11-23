/** 文件作用：服务端模块，负责请求校验、任务编排和受限业务结果。 */
import { createHash, randomUUID } from 'node:crypto'
import { profileSchema, type LearningSnapshot, type MemoryCandidate, type Profile, type Resume } from '@recruitment/contracts'
import { formatValue } from '@recruitment/profile'
import { fact, matchField } from './planner.js'
import { allowedPath, ApiError, cleanUrl, prohibited, sanitizeSnapshot } from './security.js'
import type { SavedSession } from './store.js'


export function learningDigest(input: LearningSnapshot): string {
  const values = (snapshot: LearningSnapshot['final']) => {
    const clean = sanitizeSnapshot(snapshot)
    return { page: clean.page, fields: snapshot.fields.map(({ domPath: _domPath, ...field }) => field), sections: clean.sections, repeatableGroups: clean.repeatableGroups }
  }
  return createHash('sha256').update(JSON.stringify({ resumeId: input.resumeId, baseline: values(input.baseline), final: values(input.final) })).digest('hex')
}


export function learn(saved: SavedSession, resume: Resume, input: LearningSnapshot, at: string): MemoryCandidate[] {
  if (input.resumeId !== saved.session.resumeId) throw new ApiError(403, 'resume_scope_mismatch')
  const baselineSafe = sanitizeSnapshot(input.baseline), finalSafe = sanitizeSnapshot(input.final)
  for (const snapshot of [baselineSafe, finalSafe]) {
    if (snapshot.page.hostname !== saved.session.hostname || cleanUrl(snapshot.page.url) !== saved.session.pageUrl) throw new ApiError(400, 'page_scope_mismatch')
  }
  const candidates: MemoryCandidate[] = []
  for (const final of input.final.fields) {
    const baseline = input.baseline.fields.find(field => field.fieldId === final.fieldId)
    if (!baseline || final.semanticRole === 'record_gate' || baseline.currentValue === final.currentValue || !final.currentValue.trim() || prohibited(final) || !final.editable) continue
    if (baseline.label !== final.label || baseline.name !== final.name || baseline.sectionId !== final.sectionId || baseline.recordIndex !== final.recordIndex || baseline.controlType !== final.controlType) throw new ApiError(400, 'learning_binding_mismatch')
    const observed = saved.snapshot?.fields.find(field => field.fieldId === final.fieldId)
    if (observed && (observed.label !== final.label || observed.name !== final.name || observed.sectionId !== final.sectionId || observed.recordIndex !== final.recordIndex || observed.controlType !== final.controlType)) throw new ApiError(400, 'learning_binding_mismatch')

    const mapping = observed ? saved.pageModel?.fields.find(field => field.fieldId === final.fieldId) : undefined
    const path = mapping?.canonicalPath ?? (observed ? matchField(saved.snapshot!, observed) : null)
    const stable = !!(path && allowedPath(path) && !path.startsWith('derived.') && !path.startsWith('portfolio[].file'))
    const value = final.currentValue
    const previous = stable ? fact(resume.profile, path!, final.recordIndex) : undefined
    if (stable && formatValue(previous) === value) continue
    const candidate: MemoryCandidate = { id: randomUUID(), sessionId: saved.session.sessionId, resumeId: resume.id, sourceLabel: final.label, value, scope: stable ? 'profile' : 'application', confidence: 'observed', profilePath: stable ? path! : null, hostname: saved.session.hostname, status: 'pending', createdAt: at, ...(stable ? { previousValue: formatValue(previous) } : {}) }
    const group = path?.match(/^(\w+)\[\]/)?.[1] as keyof Profile | undefined
    const records = group ? resume.profile[group] : undefined
    const recordId = Array.isArray(records) ? (records[final.recordIndex] as { id?: string } | undefined)?.id : undefined
    if (stable) saved.candidateTargets[candidate.id] = { recordId, recordIndex: final.recordIndex }
    candidates.push(candidate)
  }
  return candidates
}


export function applyCandidate(candidate: MemoryCandidate, saved: SavedSession | undefined, resume: Resume, at: string): Resume {
  if (candidate.scope !== 'profile' || !candidate.profilePath || !allowedPath(candidate.profilePath) || candidate.profilePath.startsWith('derived.') || candidate.profilePath.startsWith('portfolio[].file')) throw new ApiError(409, 'candidate_not_profile')
  const path = candidate.profilePath
  const target = saved?.candidateTargets[candidate.id]
  if (!target) throw new ApiError(409, 'candidate_target_expired')
  const profile = structuredClone(resume.profile)
  const repeat = path.match(/^(\w+)\[\]\.(\w+)(?:\.(province|city|district))?$/)
  let holder: Record<string, unknown>
  let key: string
  let index = 0
  if (repeat) {
    const records = profile[repeat[1] as keyof Profile]
    if (!Array.isArray(records) || !target.recordId) throw new ApiError(409, 'record_not_found')
    index = records.findIndex(record => record.id === target.recordId)
    if (index < 0) throw new ApiError(409, 'record_not_found')
    holder = records[index] as unknown as Record<string, unknown>; key = repeat[2]
    if (repeat[3]) { holder = holder[key] as Record<string, unknown>; key = repeat[3] }
  } else if (path.startsWith('basic.')) {
    const parts = path.split('.')
    holder = profile.basic as unknown as Record<string, unknown>; key = parts[1]
    if (parts[2]) { holder = holder[key] as Record<string, unknown>; key = parts[2] }
  } else { holder = profile as unknown as Record<string, unknown>; key = 'selfEvaluation' }
  if (formatValue(fact(profile, path, index)) !== (candidate.previousValue ?? '')) throw new ApiError(409, 'profile_changed_since_learning')
  if (typeof holder[key] === 'object' && holder[key] !== null) {
    const parts = candidate.value.split(/\s*[/＞>]\s*/)
    if (parts.length < 2 || parts.length > 3) throw new ApiError(409, 'region_requires_components')
    holder[key] = { province: parts[0], city: parts[1], district: parts[2] ?? '' }
  } else if (typeof holder[key] === 'number') {
    const number = Number(candidate.value)
    if (!Number.isFinite(number) || number < 0) throw new ApiError(409, 'invalid_candidate_value')
    holder[key] = number
  } else holder[key] = candidate.value
  return { ...resume, profile: profileSchema.parse(profile), updatedAt: at, revision: resume.revision + 1 }
}
