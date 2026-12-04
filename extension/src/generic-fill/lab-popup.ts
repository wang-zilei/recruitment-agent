/** Renders the experimental toolbar popup and sends explicit preview/execute requests. */
import type { FieldResult } from '@recruitment/contracts'
import type { GenericPreviewRow } from './session'

const preview = document.querySelector<HTMLButtonElement>('#preview')!
const apply = document.querySelector<HTMLButtonElement>('#apply')!
const summary = document.querySelector<HTMLElement>('#summary')!
const fields = document.querySelector<HTMLUListElement>('#fields')!
let authorization: { id: string; tabId: number } | undefined

const reasons: Record<string, string> = {
  existing_value_preserved: '保留已有或手填值', unknown_field: '未找到对应资料字段', label_conflict: '标签冲突',
  no_strong_label: '缺少明确标签', duplicate_mapping: '多个控件对应同一资料', section_unresolved: '区块需人工确认',
  missing_confirmed_fact: '缺已确认资料', unsupported_control: '控件暂不支持', user_only_control: '需本人处理',
  user_application_answer_required: '需本人回答', option_not_found: '无对应选项', ambiguous_option: '选项不唯一',
  date_precision_or_format: '日期精度或格式不符', control_type_mismatch: '资料与控件类型不符',
  binding_changed: '页面已重绘', scope_changed: '页面已变化', plan_changed: '字段已变化，需重新预览',
  'readback_mismatch:restored': '回读不符，已恢复', 'readback_mismatch:rollback_unverified': '未确认恢复，已停止',
  readback_changed_after_write: '写入后值或字段发生变化', rollback_unverified: '上一字段未确认恢复', scan_limit: '超过扫描上限',
}

function render(rows: (GenericPreviewRow | FieldResult)[]) {
  fields.replaceChildren(...rows.map(row => {
    const li = document.createElement('li')
    const label = document.createElement('span')
    label.textContent = row.label || '未识别字段'
    const status = document.createElement('small')
    status.textContent = row.reason && reasons[row.reason] || ({ ready: '待填写', manual: '人工', filled: '已回读', failed: '失败', skipped: '已跳过' })[row.status]
    li.append(label, status)
    return li
  }))
}

preview.addEventListener('click', async () => {
  authorization = undefined
  apply.disabled = true
  preview.disabled = true
  fields.replaceChildren()
  summary.textContent = '正在扫描…'
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
    if (tab?.id === undefined) throw new Error('missing_tab')
    const response = await chrome.tabs.sendMessage(tab.id, { type: 'GENERIC_LAB_PREVIEW' }) as { id?: string; rows?: GenericPreviewRow[]; error?: string }
    if (!response.rows || !response.id) { summary.textContent = '当前表单无法预览'; return }
    const ready = response.rows.filter(row => row.status === 'ready').length
    summary.textContent = `${ready} 个待填写 · ${response.rows.length - ready} 个人工`
    render(response.rows)
    if (ready) { authorization = { id: response.id, tabId: tab.id }; apply.disabled = false }
  } catch { summary.textContent = '当前页不在实验范围' }
  finally { preview.disabled = false }
})

apply.addEventListener('click', async () => {
  if (!authorization) return
  const { id, tabId } = authorization
  authorization = undefined
  apply.disabled = true
  preview.disabled = true
  summary.textContent = '正在填写并回读…'
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
    if (tab?.id !== tabId) { summary.textContent = '当前标签页已变化，请重新预览'; fields.replaceChildren(); return }
    const response = await chrome.tabs.sendMessage(tabId, { type: 'GENERIC_LAB_EXECUTE', id }) as { rows?: FieldResult[] }
    if (!response.rows) { summary.textContent = '预览已失效或执行中断，请重新预览'; fields.replaceChildren(); return }
    const count = (status: FieldResult['status']) => response.rows!.filter(row => row.status === status).length
    summary.textContent = `${count('filled')} 个已回读 · ${count('manual')} 个人工 · ${count('failed')} 个失败 · ${count('skipped')} 个跳过`
    render(response.rows)
  } catch { summary.textContent = '连接已中断，请重新预览'; fields.replaceChildren() }
  finally { preview.disabled = false }
})
