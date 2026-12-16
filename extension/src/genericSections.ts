/** 识别先点新增才渲染的简历模块，将按钮限定在有明确归属的单个分组内。 */
import type { RepeatableKey } from '@recruitment/contracts'
import { controlDisabled, ownerWindow, visible, type ScanRoot } from './dom'
import { dangerousButton, forbiddenLabel } from './safety'

const headings: [RepeatableKey, RegExp][] = [
  ['education', /^(?:教育(?:经历|背景|信息|情况|经验)?|学历(?:信息|经历|背景)|学习经历|education(?:albackground|history)?)$/i],
  ['work', /^(?:工作(?:经历|经验|履历|信息)?|任职经历|workexperience|employment(?:history)?)$/i],
  ['internships', /^(?:实习(?:经历|信息|经验)?|internships?|internshipexperience)$/i],
  ['projects', /^(?:项目(?:经历|经验|信息|实践)?|projects?|projectexperience)$/i],
  ['campusActivities', /^(?:校园经历|校园活动|校内经历|校内活动|在校经历|社团经历|校园实践|学生工作|campusactivities)$/i],
  ['awards', /^(?:获奖(?:情况|信息|经历|记录)?|奖项|荣誉(?:奖励|奖项)?|奖励(?:情况)?|awards?|honors?)$/i],
  ['languages', /^(?:语言(?:能力|水平|技能|信息)?|外语(?:水平|能力)|languages?)$/i],
  ['certificates', /^(?:证书(?:信息|情况)?|资格证书|职业资格|certificates?|certifications?)$/i],
  ['papers', /^(?:论文(?:发表|信息)?|学术论文|发表论文|papers?|publications?)$/i],
  ['patents', /^(?:专利(?:信息|情况)?|知识产权|patents?)$/i],
  ['portfolio', /^(?:作品集?|个人作品|portfolio)$/i],
]
const titleSelector = 'h1,h2,h3,h4,h5,h6,legend,[role="heading"],[class*="title" i],[class*="heading" i]'
const buttonSelector = 'button,[role="button"],input[type="button"],[data-add-record],[tabindex],[class*="add" i],[class*="btn" i],[onclick],[aria-label],[title]'
const strip = (text: string) => text.replace(/[\s*＊：:]/g, '').replace(/[（(](?:\d+(?:\/\d+)?|选填|必填)[)）]$/, '')

/** 只接收完整模块名称，避免将工作地点、项目上传等识别为经历。 */
export function sectionKey(title: string): RepeatableKey | undefined {
  const name = strip(title).replace(/^[+＋]?(?:新增|添加|增加|新建|add)(?:一条|一段|another)?/i, '').replace(/[+＋]?(?:新增|增加|添加|add)$|[+＋]$/i, '')
  return headings.find(([, pattern]) => pattern.test(name))?.[0]
}

function addLabels(node: HTMLElement) {
  return [node.getAttribute('aria-label'), node.title, node.tagName === 'INPUT' ? node.getAttribute('value') : node.textContent]
    .map(value => strip(value || '')).filter(label => label && !/^[+＋]$/.test(label))
}

/** 在采集和执行时各检查一次。无表单归属的普通 button 可以没有 type。 */
export function genericAddButton(node: HTMLElement, group: RepeatableKey): boolean {
  if (node.tagName !== 'BUTTON' && !node.matches('input[type="button"],[role="button"],[data-add-record],[tabindex="0"],[class*="add" i],[class*="btn" i],[onclick]') ||
    node.querySelector('input,select,textarea,button,[role="button"]')) return false
  if (!visible(node) || controlDisabled(node) || node.closest('a[href],[inert],[aria-disabled="true"],[role="option"],[role="listbox"],[contenteditable="true"]') ||
    node.matches(':disabled,[type="submit"],[type="reset"],[form],[formaction],[formmethod]') ||
    node.tagName === 'BUTTON' && (node as HTMLButtonElement).type === 'submit' && (node as HTMLButtonElement).form ||
    ownerWindow(node).getComputedStyle(node).pointerEvents === 'none') return false
  const declared = node.getAttribute('data-add-record')
  if (declared && declared !== group) return false
  const labels = addLabels(node)
  if (!labels.length) return declared === group
  return labels.every(label => {
    if (dangerousButton.test(label) || forbiddenLabel.test(label)) return false
    const match = /^[+＋]?(?:添加|新增|增加|新建|add)(?:一条|一段|another|more)?(.*)$/i.exec(label)
    return !!match && (!match[1] || /^(?:经历|记录|record)$/i.test(match[1]) || sectionKey(match[1]) === group)
  })
}

/** 识别标题栏、分组和普通 div 包装，保持新增前后的容器一致。 */
export function genericSections(root: ScanRoot, selector: string, infer: (node: HTMLElement) => RepeatableKey | null) {
  const found = new Map<HTMLElement, RepeatableKey>()
  const titles = new Map<HTMLElement, RepeatableKey>()
  for (const heading of root.querySelectorAll<HTMLElement>(titleSelector)) {
    if (heading.closest('[role="dialog"],dialog,[role="listbox"],[role="option"],label,.form-item,.field') || !visible(heading)) continue
    const key = sectionKey(heading.textContent || '')
    if (key) titles.set(heading, key)
  }
  for (const node of root.querySelectorAll<HTMLElement>(selector)) {
    if (node.closest('[role="dialog"],dialog') || !visible(node)) continue
    const owned = [...titles].filter(([heading]) => node.contains(heading) && heading.closest(selector) === node)
    const groups = new Set(owned.map(([, key]) => key))
    if (groups.size > 1) continue
    const key = infer(node) || owned[0]?.[1]
    if (key) found.set(node, key)
  }
  for (const [heading, key] of titles) {
    if ([...found.keys()].some(node => node.contains(heading))) continue
    let owner = heading.parentElement
    if (owner?.matches('header,[class*="header" i],[class*="head-" i],[class*="title" i]')) owner = owner.parentElement
    if (!owner || owner.matches('html,body') || !root.contains(owner)) continue
    if ([...titles].some(([other, otherKey]) => owner!.contains(other) && key !== otherKey)) continue
    if (owner.querySelector('input,select,textarea,[role="combobox"]') || addButtons(owner, key).length) found.set(owner, key)
  }
  // 一些空模块只显示“+ 添加教育经历”，未提供单独的标题。
  for (const node of root.querySelectorAll<HTMLElement>(buttonSelector)) {
    if (node.closest('[role="dialog"],dialog') || [...found.keys()].some(section => section.contains(node))) continue
    const key = addLabels(node).map(sectionKey).find(Boolean)
    const owner = node.closest<HTMLElement>(selector) || node.parentElement
    if (!owner || !key || !genericAddButton(node, key) || owner.matches('body,html,form') ||
        [...titles].some(([heading, other]) => owner.contains(heading) && other !== key) ||
        owner.querySelector('input:not([type="hidden"]):not([type="button"]),textarea,select,[role="combobox"]')) continue
    found.set(owner, key)
  }
  return found
}

/** 只认最外层点击目标，图标和文字嵌套时不会被计成两个按钮。 */
export function addButtons(section: HTMLElement, key: RepeatableKey) {
  const named = section.getAttribute('data-repeat-group') === key || section.getAttribute('data-section') === key ||
    sectionKey(section.getAttribute('aria-label') || '') === key ||
    Array.from(section.querySelectorAll(titleSelector)).some(title => sectionKey(title.textContent || '') === key && visible(title))
  const buttons: HTMLElement[] = []
  for (const node of section.querySelectorAll<HTMLElement>(buttonSelector)) {
    if (node.closest('dialog,[role="dialog"]') || buttons.some(button => button.contains(node)) ||
      node.parentElement?.closest('button,[role="button"]') || !genericAddButton(node, key)) continue
    if (named || node.getAttribute('data-add-record') === key || addLabels(node).some(label => sectionKey(label) === key)) buttons.push(node)
  }
  return buttons
}

/** 只认本次新增后打开、与按钮或模块标题吻合的编辑框。选择器、登录和确认对话框不会接管记录。 */
export function newRecordDialog(root: Document | ShadowRoot, key: RepeatableKey, controls: string | null) {
  const dialogs = Array.from(root.querySelectorAll<HTMLElement>('dialog[open],[role="dialog"]')).filter(visible)
  if (dialogs.length !== 1) return
  const dialog = dialogs[0]
  const labelled = root.getElementById(dialog.getAttribute('aria-labelledby') || '')
  const title = dialog.getAttribute('aria-label') || labelled?.textContent || dialog.querySelector(titleSelector)?.textContent || ''
  if (controls ? dialog.id !== controls || title && sectionKey(title) !== key : sectionKey(title) !== key) return
  if (!dialog.querySelector('input:not([type="hidden"]),select,textarea,[role="combobox"]') ||
    dialog.querySelector('input[type="password"],[autocomplete="one-time-code"],[role="alertdialog"]')) return
  return dialog
}

/** 已保存记录不含编辑框，留给用户核对，防止重复新增第一条。 */
export function hasSavedEntries(section: HTMLElement): boolean {
  return Array.from(section.querySelectorAll<HTMLElement>('button,[role="button"],[aria-label],[title],a,[data-record-index],.record-card,.record-item,.experience-card'))
    .some(node => visible(node) && (node.matches('[data-record-index],.record-card,.record-item,.experience-card') && !!node.textContent?.trim() ||
      addLabels(node).some(label => /^(?:编辑|修改|删除|移除|edit|delete|remove)/i.test(label))))
}
