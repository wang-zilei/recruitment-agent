/** 文件作用：浏览器插件模块，负责招聘页面识别、结构采集、本地填写和学习队列。 */
export type ScanRoot = Document | HTMLElement | ShadowRoot
export type DOMContext = { root: ScanRoot; framePath: number[] }
export const controlSelector = 'input,select,textarea,[role="combobox"],[role="radiogroup"],[role="checkbox"],[role="radio"],[aria-haspopup="dialog"],[data-date-range],.ant-picker-range,.el-date-editor--daterange,.phoenix-select,.ant-select,.el-select,.next-select,[class*="sd-Select-container"],[class*="sd-Dropdown-container"]'


export function ownerWindow(node: Node): Window & typeof globalThis {
  const document = node.nodeType === 9 ? node as Document : node.ownerDocument!
  if (!document.defaultView) throw new Error('document_unavailable')
  return document.defaultView as Window & typeof globalThis
}


export function contexts(root: ScanRoot, limit = 40): { contexts: DOMContext[]; iframes: { framePath: number[]; accessible: boolean; reason?: string }[] } {
  const output: DOMContext[] = []
  const iframes: { framePath: number[]; accessible: boolean; reason?: string }[] = []
  const visit = (scope: ScanRoot, framePath: number[], depth: number) => {
    if (output.length >= limit || depth > 6) return
    output.push({ root: scope, framePath })
    for (const element of scope.querySelectorAll('*')) {
      if (element.closest('[data-recruitment-ui]')) continue
      if (element.shadowRoot) visit(element.shadowRoot, framePath, depth + 1)
    }
    Array.from(scope.querySelectorAll('iframe')).slice(0, 20).forEach((frame, index) => {
      const path = [...framePath, index]
      try {
        const document = frame.contentDocument
        if (!document?.documentElement || !document.defaultView || document.defaultView.location.origin !== ownerWindow(frame).location.origin) throw new Error('cross_origin')
        iframes.push({ framePath: path, accessible: true })
        visit(document, path, depth + 1)
      } catch { iframes.push({ framePath: path, accessible: false, reason: 'cross_origin_or_unavailable' }) }
    })
  }
  visit(root, [], 0)
  return { contexts: output, iframes }
}


export function visible(element: Element): boolean {
  if (!element.isConnected || element.closest('[hidden],[aria-hidden="true"],[data-recruitment-ui]')) return false
  const view = ownerWindow(element)
  for (let parent: Element | null = element; parent; parent = parent.parentElement) {
    const style = view.getComputedStyle(parent)
    if (style.display === 'none' || style.visibility === 'hidden') return false
  }
  return true
}


export function labelOf(element: Element): string {
  const marked = element.getAttribute('data-field-label') || element.closest('[data-field-label]')?.getAttribute('data-field-label')
  if (marked) return marked.slice(0, 300)
  const tree = element.getRootNode() as Document | ShadowRoot
  const labelled = element.getAttribute('aria-labelledby')?.split(/\s+/).map(id => tree.getElementById?.(id)?.textContent || '').join(' ')
  const labels = (element as HTMLInputElement).labels
  const row = element.closest('[class*="apply-field-"]') || element.closest('.form-item,.form-group,.ant-form-item,.el-form-item,.mtd-form-item,[data-field],.field,[class*="fieldItem"],[class*="ctrl-"]')
  const rowLabel = row?.querySelector('label,.label,.ant-form-item-label,.el-form-item__label,.form-item__text,[class*="filed-title-"],[class*="title-"]')
  const label = labelled || element.getAttribute('aria-label') || (labels?.length ? Array.from(labels).map(labelText).join(' ') : '') || (element.closest('label') ? labelText(element.closest('label')!) : '') || (rowLabel ? labelText(rowLabel) : '') || element.getAttribute('placeholder') || element.getAttribute('name') || ''
  return label.replace(/[\s*：:]+/g, ' ').trim().slice(0, 300)
}


export function labelText(label: Element): string {
  const clone = label.cloneNode(true) as Element
  for (const child of clone.querySelectorAll('input,select,textarea,button,[role="combobox"],[role="listbox"],[role="option"],.help,.error')) child.remove()
  return clone.textContent?.trim() || ''
}


export async function waitFor<T>(node: Node, read: () => T | undefined | false, timeout = 1000): Promise<T | undefined> {
  const view = ownerWindow(node)
  const start = Date.now()
  do {
    const result = read()
    if (result !== false && result !== undefined) return result
    await new Promise<void>(resolve => view.setTimeout(resolve, 40))
  } while (Date.now() - start < timeout)
  return undefined
}


export function nativeWrite(element: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement, value: string | boolean, checked = false) {
  const view = ownerWindow(element)
  const prototype = element.tagName === 'TEXTAREA' ? view.HTMLTextAreaElement.prototype : element.tagName === 'SELECT' ? view.HTMLSelectElement.prototype : view.HTMLInputElement.prototype
  const setter = Object.getOwnPropertyDescriptor(prototype, checked ? 'checked' : 'value')?.set
  if (!setter) throw new Error('native_setter_unavailable')
  element.focus()
  setter.call(element, value)
  element.dispatchEvent(new view.Event('input', { bubbles: true, composed: true }))
  element.dispatchEvent(new view.Event('change', { bubbles: true, composed: true }))
  element.blur()
}
