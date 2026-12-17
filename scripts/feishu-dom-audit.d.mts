export type FeishuDomAuditRow = {
  label: string
  required: boolean
  value: string
  error: string | null
  disabled: boolean
  control: string
  kind?: string
  section?: string
  recordIndex: number
}

export type FeishuDomAudit = {
  mode: 'feishu-formily' | 'feishu-legacy' | null
  rows: FeishuDomAuditRow[]
}

/** Read-only Feishu ATSX DOM audit. */
export function auditFeishuDom(): FeishuDomAudit
