/** 文件作用：浏览器插件模块，负责招聘页面识别、结构采集、本地填写和回读。 */
import type { FieldEvidence } from '@recruitment/contracts'

export type ScanRoot = Document | HTMLElement | ShadowRoot
export type DOMContext = { root: ScanRoot; framePath: number[] }
export const controlSelector = 'input,select,textarea,[role="combobox"],[role="radiogroup"],[role="checkbox"],[role="radio"],[aria-haspopup="dialog"],[data-date-range],.ant-picker,.ant-picker-range,.ant-select,.ant-cascader,.el-date-editor,.el-select,.el-cascader,.next-select,.ivu-select,.layui-select,.mat-select,.p-dropdown,.nz-select,.v-select'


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


type LabelCandidate = FieldEvidence['labelCandidates'][number]

function cleanLabel(value: string | null | undefined): string {
  return (value || '').replace(/[\s*：:]+/g, ' ').trim().slice(0, 300)
}

/** Preserve where a label came from so generic mapping can reject weak evidence later. */
export function labelEvidenceOf(element: Element): { label: string; source: FieldEvidence['labelSource']; candidates: LabelCandidate[] } {
  const candidates: LabelCandidate[] = []
  const add = (source: LabelCandidate['source'], value: string | null | undefined) => {
    const text = cleanLabel(value)
    if (text && !candidates.some(candidate => candidate.source === source && candidate.text === text)) candidates.push({ source, text })
  }
  add('explicit', element.getAttribute('data-field-label') || element.closest('[data-field-label]')?.getAttribute('data-field-label'))
  const tree = typeof element.getRootNode === 'function' ? element.getRootNode() as Document | ShadowRoot : element.ownerDocument
  const labelled = element.getAttribute('aria-labelledby')?.split(/\s+/).map(id => tree.getElementById?.(id)?.textContent || '').join(' ')
  const labels = (element as HTMLInputElement).labels
  const row = element.closest('.form-item,.form-group,.ant-form-item,.el-form-item,.mtd-form-item,[data-field],.field,[class*="fieldItem"]')
  const rowLabel = row?.querySelector('label,.label,.ant-form-item-label,.el-form-item__label,.form-item__text,[class*="filed-title-"],[class*="title-"]')
  add('aria_labelledby', labelled)
  add('aria_label', element.getAttribute('aria-label'))
  add('native_label', labels?.length ? Array.from(labels).map(labelText).join(' ') : '')
  add('native_label', element.closest('label') ? labelText(element.closest('label')!) : '')
  add('row_label', rowLabel ? labelText(rowLabel) : '')
  add('placeholder', element.getAttribute('placeholder'))
  add('name', element.getAttribute('name'))
  return { label: candidates[0]?.text || '', source: candidates[0]?.source || 'none', candidates: candidates.slice(0, 8) }
}


export function labelOf(element: Element): string {
  return labelEvidenceOf(element).label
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


/** Shell controls keep their disabled state on the wrapper, so the inner inputs decide. */
export function controlDisabled(element: Element): boolean {
  if (element.hasAttribute('disabled') || element.getAttribute('aria-disabled') === 'true') return true
  if (element.matches('.is-disabled,.ant-select-disabled,.ant-picker-disabled,.ant-cascader-disabled,.el-input.is-disabled,.ant-input-affix-wrapper-disabled')) return true
  const inputs = Array.from(element.querySelectorAll('input:not([type="hidden"]):not([type="file"]):not([type="password"]),textarea,select'))
  return inputs.length > 0 && inputs.every(input => input.hasAttribute('disabled') || input.getAttribute('aria-disabled') === 'true')
}


/** Date editors and other shells expose a writable inner input; selects and readonly shells do not. */
export function innerTextInput(element: Element): HTMLInputElement | HTMLTextAreaElement | null {
  if (element.tagName === 'INPUT' || element.tagName === 'TEXTAREA') return element as HTMLInputElement | HTMLTextAreaElement
  return element.querySelector<HTMLInputElement>('input:not([type="hidden"]):not([type="file"]):not([type="password"]):not([disabled]):not([readonly])')
}


/** Blur stays optional so filter inputs can keep their popup open while the query is typed. */
export function nativeWrite(element: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement, value: string | boolean, checked = false, blur = true) {
  const view = ownerWindow(element)
  const prototype = element.tagName === 'TEXTAREA' ? view.HTMLTextAreaElement.prototype : element.tagName === 'SELECT' ? view.HTMLSelectElement.prototype : view.HTMLInputElement.prototype
  const setter = Object.getOwnPropertyDescriptor(prototype, checked ? 'checked' : 'value')?.set
  if (!setter) throw new Error('native_setter_unavailable')
  element.focus()
  setter.call(element, value)
  element.dispatchEvent(new view.Event('input', { bubbles: true, composed: true }))
  element.dispatchEvent(new view.Event('change', { bubbles: true, composed: true }))
  if (blur) element.blur()
}
