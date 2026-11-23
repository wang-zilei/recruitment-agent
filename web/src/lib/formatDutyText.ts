/**
 * 文件作用：将简历职责文本规范化为可读的分点文本。
 * 输入输出：接收原始职责字符串，输出合并换行和统一项目符号后的文本。
 * 副作用：无。
 */
const BULLET_PREFIX =
  /^(?:[\u00B7\u2022\u2023\u2043\u2219\u25A0\u25A1\u25B6\u25B8\u25CF\u25CB\u25C6\u25C7\u25E6\u2610-\u2612\u2713\u2714\u2715-\u2718\uF000-\uF8FF•·●○■□◆◇➢➤►▪▫‣⁃✓✔✕✖✗✘☒☑☐]\s*|[*\-–—]\s+|\d{1,2}[.)、]\s*|[一二三四五六七八九十][、.．]\s*[、.]?\s*|（\d{1,2}）\s*|\(\d{1,2}\)\s*)/
const INLINE_BULLET = /([^\n])(?=[\u00B7\u2022\u2023\u2043\u2219\u25A0\u25A1\u25B6\u25B8\u25CF\u25CB\u25C6\u25C7\u25E6\u2610-\u2612\u2713\u2714\u2715-\u2718\uF000-\uF8FF•·●○■□◆◇➢➤►▪▫‣⁃✓✔✕✖✗✘☒☑☐])/g

export function formatDutyText(input: string): string {
  const lines = input
    .replace(/\r/g, '')
    .replace(/\u00a0/g, ' ')
    .replace(INLINE_BULLET, '$1\n')
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .filter(Boolean)

  if (!lines.length) return ''

  const items: string[] = []
  for (const line of lines) {
    if (isBulletStart(line) || items.length === 0) {
      const body = stripBullet(line)
      if (body) items.push(body)
      continue
    }
    items[items.length - 1] = joinFragments(items[items.length - 1], line)
  }

  if (items.length <= 1 && !lines.some((line) => isBulletStart(line))) {
    return items[0] ?? ''
  }

  return items.map((item, index) => `${index + 1}. ${item}`).join('\n\n')
}

function isBulletStart(line: string): boolean {
  return BULLET_PREFIX.test(line)
}

function stripBullet(line: string): string {
  return line.replace(BULLET_PREFIX, '').trim()
}

function joinFragments(left: string, right: string): string {
  const a = left.trimEnd()
  const b = right.trimStart()
  if (!a) return b
  if (!b) return a

  const prev = a.slice(-1)
  const next = b[0]
  const cjk = /[\u4e00-\u9fa5]/
  const latin = /[A-Za-z0-9]/
  const open = /[（(\[【]/
  const close = /[）)\]】]/
  const glue = /[，、：:；;]/

  if (cjk.test(prev) && cjk.test(next)) return a + b
  if (glue.test(prev) || glue.test(next) || open.test(prev) || close.test(next)) return a + b
  if (latin.test(prev) && latin.test(next)) return `${a} ${b}`
  if (latin.test(prev) && cjk.test(next)) return `${a} ${b}`
  if (cjk.test(prev) && latin.test(next)) return `${a} ${b}`
  return a + b
}
