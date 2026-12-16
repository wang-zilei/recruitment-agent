/** 通用表单的异步就绪判断与单控件弹层边界，不执行记录保存或整页操作。 */
import { controlDisabled, ownerWindow, visible, type ScanRoot } from './dom'
import { popupOpen } from './popups'
import { forbiddenLabel } from './safety'

const timing = { inspect: [450, 2200], initial: [500, 3000], discovery: [1000, 3000], final: [650, 2600], text: [120, 900], choice: [420, 2200] } as const

/** 等待仅与表单相关的变化，避免轮播、计时器和光标动画拖住分析。 */
export async function settleForm(root: ScanRoot, phase: keyof typeof timing, signal?: AbortSignal): Promise<void> {
  const view = ownerWindow(root)
  if (signal?.aborted || !view.MutationObserver) return
  const [quietMs, maxMs] = timing[phase]
  const relevant = 'input,select,textarea,option,label,fieldset,button,[role="button"],[data-add-record],[role="combobox"],[role="radio"],[role="checkbox"],[aria-busy]'
  const busy = () => {
    if (root instanceof view.Element && root.matches('[aria-busy="true"]')) return true
    if (Array.from(root.querySelectorAll('[aria-busy="true"],.ant-spin-spinning,.el-loading-mask'))
      .some(node => visible(node) && !!node.closest('form,fieldset,[role="form"],[data-repeat-group]'))) return true
    // 仅初次分析时为还只有占位项的原生下拉多等一轮，不拖慢后续每个动作。
    return (phase === 'inspect' || phase === 'initial') && Array.from(root.querySelectorAll<HTMLSelectElement>('select:not(:disabled)'))
      .some(select => visible(select) && !Array.from(select.options).some(option => !option.disabled && option.value.trim() && !/^请选择|^please select/i.test(option.label)))
  }
  await new Promise<void>(resolve => {
    let timer: number
    const finish = () => {
      observer.disconnect()
      view.clearTimeout(timer)
      view.clearTimeout(deadline)
      signal?.removeEventListener('abort', finish)
      resolve()
    }
    const check = () => { if (busy()) timer = view.setTimeout(check, 100); else finish() }
    const changed = () => { view.clearTimeout(timer); timer = view.setTimeout(check, quietMs) }
    const observer = new view.MutationObserver(records => {
      if (records.some(record => {
        const target = record.target as Element
        if (target.closest?.('[data-recruitment-ui]')) return false
        if (target.matches?.(relevant)) return true
        const related = (node: Node) => node instanceof view.Element && (node.matches(relevant) || node.querySelector(relevant))
        return record.type === 'attributes' ? !!target.querySelector?.(relevant) :
          Array.from(record.addedNodes).some(related) || Array.from(record.removedNodes).some(related)
      })) changed()
    })
    const deadline = view.setTimeout(finish, maxMs)
    observer.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden', 'disabled', 'readonly', 'aria-disabled', 'aria-hidden', 'aria-busy', 'required', 'aria-required'] })
    signal?.addEventListener('abort', finish, { once: true })
    changed()
  })
}

/** 仅沿已认领列表向上找本次新开的选择器，兼容列表与底部操作区为兄弟节点。 */
export function pickerLayer(popup: Element, trigger: HTMLElement, previous: Set<Element>, selector: string): Element {
  const outer = popup.parentElement?.closest(selector)
  if (!outer || previous.has(outer) || outer.contains(trigger) || !popupOpen(outer)) return popup
  return outer
}

const confirmation = /^(?:确[认定]|确认选择|完成|保存|应用|ok|confirm|done|save)$/i
const buttonSelector = 'button,input[type="button"],input[type="submit"],[role="button"]'

/** 精确按钮文案、唯一归属、非提交语义必须同时满足。禁用态允许等待，不允许换点另一颗按钮。 */
export function pickerConfirmation(layer: Element): HTMLElement | 'disabled' | 'ambiguous' | 'unsafe' | undefined {
  const buttons = Array.from(layer.querySelectorAll<HTMLElement>(buttonSelector)).filter(button =>
    visible(button) && !button.closest('[role="option"]') &&
    confirmation.test((button.textContent?.trim() || button.getAttribute('value') || button.getAttribute('aria-label') || '').replace(/\s+/g, '')))
  if (!buttons.length) return undefined
  if (buttons.length > 1) return 'ambiguous'
  const button = buttons[0]
  const labels = [button.textContent, button.getAttribute('aria-label'), button.getAttribute('title'), button.getAttribute('value')].filter(Boolean)
  if (labels.some(label => !confirmation.test(label!.replace(/\s+/g, ''))) ||
    button.closest('[role="dialog"],dialog') !== layer.closest('[role="dialog"],dialog') ||
    button.matches('a,[form],[formaction],[formmethod],[type="submit"],[type="reset"],[type="image"]') ||
    button.tagName === 'BUTTON' && (button as HTMLButtonElement).type !== 'button' && !!(button as HTMLButtonElement).form ||
    button.closest('a,[contenteditable="true"]') || layer.matches('form,body,html,[role="form"]') ||
    layer.querySelector('form,[role="form"],textarea,select,input[type="file"],input[type="password"],[contenteditable="true"],[role="combobox"]:not(input)') ||
    Array.from(layer.querySelectorAll('input:not([type="hidden"]):not([type="button"]):not([type="submit"])')).some(input =>
      !input.closest('[role="option"]') && (!input.matches('[type="search"],[role="searchbox"],[role="combobox"]') || forbiddenLabel.test(input.getAttribute('aria-label') || ''))) ||
    /提交申请|保存简历|确认投递|同意.*协议|submit application/i.test(layer.textContent || '')) return 'unsafe'
  if (controlDisabled(button) || button.matches(':disabled') || button.closest('[inert],[aria-disabled="true"]') || ownerWindow(button).getComputedStyle(button).pointerEvents === 'none') return 'disabled'
  return button
}

/** 只对有明确下拉语义的只读输入框允许点击，始终不直接向它写字。 */
export function readonlyPicker(element: Element): boolean {
  return element.matches('input[readonly]:not([aria-readonly="true"]):is([role="combobox"],[aria-haspopup="listbox"],[aria-haspopup="dialog"])') &&
    !element.matches('[type="password"],[type="file"],[type="hidden"]')
}

/** 优先相信原生日期类型和组件模式，再看格式、占位符和题目。四位数字本身不能证明是年份。 */
export function calendarPrecision(element: Element, label = ''): 'year' | 'month' | 'date' | undefined {
  const input = element.matches('input') ? element : element.querySelector('input')
  if (input?.matches('[type="date"]') || element.matches('.el-date-editor--date')) return 'date'
  if (input?.matches('[type="month"]') || element.matches('.el-date-editor--month,[data-picker="month"]')) return 'month'
  if (element.matches('.el-date-editor--year,[data-picker="year"],[data-precision="year"]')) return 'year'
  const hint = (element.getAttribute('data-format') || input?.getAttribute('placeholder') || element.getAttribute('placeholder') || '').trim()
  if (/^yyyy[-/.年]mm[-/.月]dd日?$/i.test(hint)) return 'date'
  if (/^yyyy[-/.年]mm月?$|^(?:请选择|选择|请输入)年月$/i.test(hint)) return 'month'
  if (/^(?:yyyy年?|(?:请选择|选择|请输入)?(?:年份|年度)|(?:choose |select )?year)$/i.test(hint) ||
    /(?:年份|年度|(?:入学|毕业|出生|开始|结束|获奖|取得|发表|颁发|获证)年|(?:enrollment|graduation|birth|\s|^)year)$/i.test(label.trim())) return 'year'
  if (element.tagName === 'SELECT') {
    const options = Array.from((element as HTMLSelectElement).options).filter(option => option.value && !/请选择/.test(option.label))
    if (options.length >= 2 && options.every(option => /^(?:19|20)\d{2}年?$/.test(option.label.trim()))) return 'year'
  }
}
