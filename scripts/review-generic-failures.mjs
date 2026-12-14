#!/usr/bin/env node
/** 文件作用：把脱敏通用层运行日志聚类为可回归的失败复盘报告。 */
import { readFile, writeFile } from 'node:fs/promises'

const input = process.argv[2]
const output = process.argv[3]
if (!input || !output) {
  console.error('用法：node scripts/review-generic-failures.mjs <capture.json> <report.md>')
  process.exit(2)
}

const data = JSON.parse(await readFile(input, 'utf8'))
const details = data.readback?.details || []
const layerFor = reason => {
  const code = String(reason || '').split(':', 1)[0]
  if (['unknown_field', 'manual_field', 'no_catalog_match', 'mapping_conflict', 'no_label'].includes(code)) return 'mapping'
  if (['missing_confirmed_fact', 'date_precision_or_format', 'date_range_incomplete', 'invalid_date_range'].includes(code)) return 'data_gap'
  if (['existing_value_preserved', 'user_only_control', 'user_application_answer_required'].includes(code)) return 'policy'
  if (['record_dependency_unresolved', 'record_count_unchanged', 'record_count_increased', 'record_add_unavailable', 'not_executed'].includes(code)) return 'orchestration'
  if (['option_not_found', 'ambiguous_option', 'below_confidence_threshold', 'runner_up_margin'].includes(code)) return 'value_domain'
  if (['popup_unavailable', 'popup_option_not_found', 'popup_not_closed', 'readback_mismatch', 'write_failed', 'binding_changed'].includes(code)) return 'control'
  return 'control'
}
const groups = new Map()
for (const detail of details) {
  if (detail.status === 'filled') continue
  const rawReason = String(detail.reason || 'unknown')
  const reason = rawReason.split(':', 1)[0]
  const layer = layerFor(reason)
  const key = [detail.section || '未分组', detail.field || '未命名字段', detail.controlType || 'unknown', layer, reason].join(' | ')
  const current = groups.get(key) || { section: detail.section || '未分组', field: detail.field || '未命名字段', control: detail.controlType || 'unknown', layer, reason, count: 0, records: new Set() }
  current.count += 1
  if (Number.isInteger(detail.recordIndex)) current.records.add(detail.recordIndex)
  groups.set(key, current)
}
const rows = [...groups.values()].sort((a, b) => b.count - a.count || a.layer.localeCompare(b.layer))
const layerCounts = new Map()
for (const row of rows) layerCounts.set(row.layer, (layerCounts.get(row.layer) || 0) + row.count)
const total = details.length
const failed = details.filter(detail => detail.status === 'failed').length
const manual = details.filter(detail => detail.status === 'manual').length
const skipped = details.filter(detail => detail.status === 'skipped').length
const lines = [
  '# 通用层失败复盘报告',
  '',
  `- 输入会话：[0m${data.sessionId || 'unknown'}`.replace('\u001b[0m', ''),
  `- 页面：${data.session?.hostname || 'unknown'}`,
  `- 采集时间：${data.capturedAt || 'unknown'}`,
  `- 回读明细：${total} 条，failed ${failed}，manual ${manual}，skipped ${skipped}`,
  '',
  '## 失败层级计数',
  '',
  '| failureLayer | 数量 |',
  '| --- | ---: |',
  ...[...layerCounts.entries()].map(([layer, count]) => `| ${layer} | ${count} |`),
  '',
  '## 聚类结果',
  '',
  '| 区块 | 字段 | 控件 | 层级 | reasonCode | 次数 | recordIndex |',
  '| --- | --- | --- | --- | --- | ---: | --- |',
  ...rows.map(row => `| ${row.section} | ${row.field} | ${row.control} | ${row.layer} | ${row.reason} | ${row.count} | ${[...row.records].sort((a, b) => a - b).join(', ') || '-'} |`),
  '',
  '## 回归判定',
  '',
  '1. 同一 hostname、字段标签、控件类型和 failureLayer 的聚类可直接作为规则库候选。',
  '2. `value_domain` 先补页面值域别名和路径证据，再比较受限模糊命中。',
  '3. `control` 需要保留候选存在、写入动作和回读结果，不能用点击成功替代回读。',
  '4. `orchestration` 需要按记录组隔离，不能把单条依赖失败升级为整页失败。',
  '5. `manual` 中的资料缺口仍需人工确认，不能由模型补造。',
]
await writeFile(output, `${lines.join('\n')}\n`)
console.log(`wrote ${output}`)
