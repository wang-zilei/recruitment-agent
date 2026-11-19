/** 文件作用：浏览器插件模块，负责招聘页面识别、结构采集、本地填写和学习队列。 */
import { fieldCatalog } from '@recruitment/profile'
import { contexts, controlSelector, labelOf, ownerWindow, visible, type ScanRoot } from './dom'
import { forbiddenControl } from './safety'
import { legacyEngine } from './legacy'


export function excludedPage(url: string): boolean {
  try {
    const parsed = new URL(url)
    return /(^|\.)zhipin\.com$/i.test(parsed.hostname) && /\/web\/geek\/(job|chat|recommend)|\/job_detail|\/job_detail\/|\/c\d|\/web\/boss\/chat|\/chat|\/job\//i.test(parsed.pathname)
  } catch { return true }
}

export type Detection = { eligible: boolean; reason: string; recognized: number; controls: number }


export function detectNativePage(root: ScanRoot): Detection {
  const document = root.nodeType === 9 ? root as Document : root.ownerDocument!
  if (excludedPage(document.URL)) return { eligible: false, reason: 'excluded_route', recognized: 0, controls: 0 }
  let text = `${document.title} ${document.URL}`
  let controls = 0
  const recognized = new Set<string>()
  for (const context of contexts(root).contexts) {
    text += ` ${(context.root as HTMLElement).textContent?.slice(0, 20000) || ''}`
    for (const element of context.root.querySelectorAll(controlSelector)) {
      if (!visible(element) || forbiddenControl(element, labelOf(element))) continue
      controls++
      const label = labelOf(element).toLowerCase()
      const match = fieldCatalog.find(field => field.aliases.some(alias => label === alias.toLowerCase() || label.includes(alias.toLowerCase())))
      if (match) recognized.add(match.path)
    }
  }
  const recruitment = /招聘|简历|应聘|求职|教育经历|工作经历|recruit|career|resume|application|education|employment/i.test(text)
  return { eligible: recruitment && controls >= 3 && recognized.size >= 3, reason: recruitment ? 'field_signals' : 'not_recruitment_form', recognized: recognized.size, controls }
}

export function detectPage(root: ScanRoot): Detection {
  const native = detectNativePage(root)
  if (native.eligible) return native
  const legacy = legacyEngine(root)
  if (!legacy) return native
  const page = legacy.detect()
  return { eligible: !!page.fillable, reason: page.reason || (page.fillable ? 'legacy_form' : native.reason), recognized: page.recognizedFields?.length || native.recognized, controls: page.controls || native.controls }
}


export function watchDetection(root: ScanRoot, onChange: (detection: Detection) => void): () => void {
  const view = ownerWindow(root)
  let attempts = 0
  let url = view.location.href
  const check = () => {
    if (url !== view.location.href) { url = view.location.href; attempts = 0 }
    if (attempts++ < 15) onChange(detectPage(root))
  }
  check()
  const interval = view.setInterval(check, 2000)
  return () => view.clearInterval(interval)
}
