/** 文件作用：浏览器插件模块，负责招聘页面识别、结构采集、本地填写和回读。 */
import type { FieldSnapshot, FillAction, PageSnapshot } from '@recruitment/contracts'

export const forbiddenLabel = /密码|验证码|验证代码|校验码|短信码|同意.*(条款|协议|隐私)|隐私.*同意|登录|登陆|password|captcha|verification\s*code|one.?time|terms|consent|agree|sign.?in|log.?in/i
export const dangerousButton = /提交|保存|删除|移除|申请|投递|上传|登录|登陆|验证码|同意|submit|save|delete|remove|apply|upload|sign.?in|log.?in|consent|terms/i


export function forbiddenControl(element: Element, label = ''): boolean {
  const type = element.getAttribute('type')?.toLowerCase()
  const businessControl = ['combobox', 'radio', 'checkbox'].includes(element.getAttribute('role') || '') || element.getAttribute('aria-haspopup') === 'dialog'
  const implicitSubmit = element.tagName === 'BUTTON' && (element as HTMLButtonElement).type === 'submit'
  return implicitSubmit || type === 'password' || type === 'file' || /^(submit|reset|hidden|image)$/.test(type || '') || ((type === 'button' || element.tagName === 'BUTTON') && !businessControl) || (businessControl && dangerousButton.test(label)) || forbiddenLabel.test([label, element.getAttribute('name'), element.id, element.getAttribute('aria-label')].join(' '))
}


export function safeField(field: FieldSnapshot): boolean {
  return field.editable && !['file', 'captcha', 'consent', 'readonly'].includes(field.controlType) && !forbiddenLabel.test(`${field.label} ${field.name} ${field.ariaLabel}`)
}


export function actionAllowed(action: FillAction, field: FieldSnapshot): boolean {
  if (action.fieldId !== field.fieldId) return false
  // 增栏是结构操作：只允许按钮自身声明的语义角色，不进入字段写入白名单。
  if (action.type === 'add_record') return field.semanticRole === 'add_record' && field.editable && !forbiddenLabel.test(field.label)
  // 记录保存是独立结构动作，只允许适配器声明的当前记录保存按钮。
  if (action.type === 'save_record') return field.semanticRole === 'save_record' && field.editable && !forbiddenLabel.test(field.label)
  if (!safeField(field)) return false
  const allowed: Record<FieldSnapshot['controlType'], string[]> = {
    text: ['set_text', 'read_field'], textarea: ['set_text', 'read_field'], select: ['select_option', 'read_field'],
    search_select: ['select_option', 'select_popup_option', 'open_popup', 'read_field'], radio: ['choose_radio', 'read_field'], checkbox: ['choose_checkbox', 'read_field'],
    date: ['set_date', 'set_text', 'read_field'], month: ['set_date', 'set_text', 'read_field'], date_range: ['set_date_range', 'read_field'],
    cascade: ['select_option', 'open_popup', 'select_popup_option', 'read_field'], popup: ['select_option', 'open_popup', 'select_popup_option', 'read_field'],
    file: [], captcha: [], consent: [], readonly: [],
  }
  return allowed[field.controlType].includes(action.type)
}


export function scrubSnapshot(snapshot: PageSnapshot): PageSnapshot {
  return { ...snapshot, page: { ...snapshot.page, url: safePageUrl(snapshot.page.url) }, fields: snapshot.fields.map(field => {
    const { domPath: _reference, ...metadata } = field
    return { ...metadata, currentValue: '' }
  }) }
}


export function safePageUrl(value: string): string {
  try { const url = new URL(value); return `${url.origin}${url.pathname}`.slice(0, 2000) } catch { return 'about:blank' }
}


export function safeAddButton(element: Element, group: string): boolean {
  const label = `${element.getAttribute('aria-label') || ''} ${element.textContent || ''}`.trim()
  if (dangerousButton.test(label) || element.getAttribute('type') === 'submit' || element.tagName === 'BUTTON' && (element as HTMLButtonElement).type === 'submit' || element.hasAttribute('disabled') || element.getAttribute('aria-disabled') === 'true') return false
  return element.getAttribute('data-add-record') === group || /^(?:\+\s*)?(?:添加|新增|增加|add)(?:\s|教育|工作|实习|项目|论文|语言|作品|荣誉|经历|记录|another|more|record|education|experience)/i.test(label) || /^(\+\s*)?(添加|新增|add)$/i.test(label)
}
