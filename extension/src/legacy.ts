/** 文件作用：连接迁移自旧插件的页面解析引擎，并把旧版报告转换为新运行时结果。 */
import type { FieldResult, FillSummary, Profile } from '@recruitment/contracts'

export type LegacyPage = { adapter?: string; name?: string; supported?: boolean; fillable?: boolean; reason?: string; controls?: number; recognizedFields?: string[]; modules?: Array<{ key: string; label: string; found: boolean; recordCount: number; controlCount: number; matchedFieldCount: number }>; url?: string; title?: string }
export type LegacyCapture = { ok?: boolean; reason?: string; page?: LegacyPage; capture?: { id: string; sourceSite: string; sourceUrl: string; capturedAt: string; extractionMethod: string; pageTitle: string; records: Array<{ id: string; sourceLabel: string; normalizedValue?: string; candidateProfilePath?: string | null; recordIndex?: number; status: string; confidence: number; scope: string; evidence?: { controlKind?: string } }>; summary?: { fields: number; mapped: number; ignored: number; unmapped: number } }; summary?: { fields: number; mapped: number; ignored: number; unmapped: number } }
export type LegacyResult = { ok?: boolean; reason?: string; page?: LegacyPage; summary?: { filled: number; skipped: number; needsReview: number; failed: number }; report?: Array<{ field?: string; status?: string; reason?: string; recordIndex?: number }> }
type LegacyEngine = { detect(): LegacyPage; capture(options?: { page?: LegacyPage; allowResumePage?: boolean }): LegacyCapture; fill(profile: Profile): Promise<LegacyResult> }

export function legacyEngine(root: Node): LegacyEngine | null {
  const document = root.nodeType === 9 ? root as Document : root.ownerDocument
  const engine = document?.defaultView && (document.defaultView as Window & { JobfillFormEngine?: LegacyEngine }).JobfillFormEngine
  return engine || null
}

export function legacyResults(result: LegacyResult): { results: FieldResult[]; summary: FillSummary } {
  const results = (result.report || []).map((item, index) => {
    const status = item.status === 'filled' ? 'filled' : item.status === 'failed' ? 'failed' : item.status === 'skipped' ? 'skipped' : 'manual'
    return { actionId: `legacy_${index}`, fieldId: item.field || `legacy_field_${index}`, status, verified: status === 'filled', reason: item.reason || (status === 'manual' ? item.status : undefined), label: item.field }
  }) as FieldResult[]
  const summary = results.reduce<FillSummary>((value, item) => { value[item.status] += 1; return value }, { filled: 0, failed: 0, manual: 0, skipped: 0 })
  return { results, summary }
}
