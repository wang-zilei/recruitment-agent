/** 中文行政区逐级匹配与选后回读，单独校验每一级，不能用同名区县代替已知省市。 */
import type { PageOption } from '@recruitment/contracts'

const city = /^(北京|天津|上海|重庆)市?$/
const clean = (text: string) => text.replace(/\s+/g, '')
const upper = (part: string) => clean(part).replace(/(?:省|市|壮族自治区|回族自治区|维吾尔自治区|自治区|特别行政区)$/, '')

/** 省市区拆成相邻控件时，组合行标题和控件自己的提示，不按 DOM 顺序猜省、市、区。 */
export function regionComponent(element: HTMLElement, label: string, labels: string[]) {
  if (!element.matches('select,[role="combobox"],.ant-select,.el-select,input[aria-haspopup="listbox"]')) return
  const names = [label, ...labels].map(clean)
  const parent = names.find(name => /^(?:现居地|现居地址|现居住地|居住地|籍贯|祖籍|院校所在地|学校所在地|校区所在地址)$/.test(name))
  if (!parent) return
  const hints = [element.getAttribute('placeholder'), element.querySelector('input')?.placeholder,
    element.getAttribute('aria-label'), element.getAttribute('name'), element.querySelector('option[value=""]')?.textContent]
    .map(text => clean(text || '').replace(/^请选择|^选择/, '').toLowerCase())
  const levels = new Set(hints.flatMap(hint =>
    /^(?:省|省份|省级|province)$/.test(hint) ? ['省份'] :
    /^(?:市|城市|地市|city)$/.test(hint) ? ['城市'] :
    /^(?:区|县|区县|区\/县|县区|district)$/.test(hint) ? ['区县'] : []))
  if (levels.size !== 1) return
  const scope = /学校|院校|校区/.test(parent) ? '学校' : /籍贯|祖籍/.test(parent) ? '籍贯' : '现居'
  return scope + [...levels][0]
}

function sameUpper(a: string, b: string) {
  return a === b || upper(a) === b || a === upper(b)
}

/** 一些列表把直辖市省、市两列折成一列，或用“市辖区”代替第二列。 */
export function municipality(parts: string[]) {
  return city.test(parts[0] || '') && !!parts[1] && (parts[1] === '市辖区' || upper(parts[0]) === upper(parts[1]))
}

/** 路径分隔符只对地域生效，专业名称和校名仍按原始名称比较。 */
export function regionSegments(text: string): string[] {
  return text.trim().split(/\s*(?:[/／>＞、,，|·-]|\s+)\s*/).filter(Boolean)
}

function compact(parts: string[]) {
  const values = parts.map(clean)
  if (values.length > 1 && /^(?:中国|中华人民共和国|中国大陆)$/.test(values[0])) values.shift()
  if (municipality(values)) values.splice(1, 1)
  return values
}

/** 列表选项和最终显示值共用路径校验。无分隔符展示也要能逐项对应。 */
export function sameRegion(text: string, path: string[]): boolean {
  const parts = compact(path)
  const actual = compact(regionSegments(text))
  if (!actual.length || !parts.length) return false
  if (actual.length === 1 && parts.length > 1) {
    return actual[0] === path.join('') || actual[0] === parts.join('')
  }
  if (parts.length !== actual.length) return false
  return parts.every((part, i) => part === actual[i] ||
    (i < parts.length - 1 || /[省市]$/.test(part)) && sameUpper(part, actual[i]))
}

/** 优先匹配完整路径，其次按当前列的级别匹配。若有两个同名区县，交给用户确认。 */
export function addressChoice(options: PageOption[], parts: string[], index: number) {
  const unique = (hits: PageOption[], end: number) => ({ choice: hits.length === 1 ? hits[0] : undefined, ambiguous: hits.length > 1, end })
  if (index === 0 && parts.length > 1) {
    const paths = options.filter(option => sameRegion(option.label, parts))
    if (paths.length) return unique(paths, parts.length - 1)
  }
  const part = parts[index]
  const exact = options.filter(option => clean(option.label) === clean(part))
  if (exact.length) return unique(exact, index)
  const aliases = options.filter(option => {
    const label = clean(option.label)
    if (index === 1 && municipality(parts) && label === '市辖区') return true
    if (index === parts.length - 1 && !/[省市]$/.test(part)) return false
    return sameUpper(part, label)
  })
  if (!aliases.length && index === 1 && municipality(parts) && parts.length === 3) {
    return unique(options.filter(option => clean(option.label) === clean(parts[2])), 2)
  }
  return unique(aliases, index)
}
