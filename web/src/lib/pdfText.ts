export type PdfTextItem = {
  str: string
  dir?: string
  transform: number[]
  width: number
  height: number
  hasEOL?: boolean
}

type Token = {
  text: string
  x: number
  endX: number
  baseline: number
  height: number
  dir: string
}

type Line = {
  baseline: number
  height: number
  tokens: Token[]
}

/** Reconstruct visual lines without relying on a rounded PDF baseline. */
export function layoutPdfText(items: readonly PdfTextItem[], pageWidth?: number): string {
  const tokens = items.flatMap(item => {
    if (!item.str || !item.str.trim()) return []
    const height = Math.abs(item.height) || Math.abs(item.transform[3]) || 10
    const x = Number(item.transform[4]) || 0
    const baseline = Number(item.transform[5]) || 0
    return [{
      text: item.str,
      x,
      endX: x + Math.max(0, item.width),
      baseline,
      height,
      dir: item.dir || 'ltr',
    }]
  })

  const columns = pageWidth ? detectColumns(tokens, pageWidth) : null
  if (columns) {
    const leftTokens = tokens.filter(token => token.endX <= columns.start)
    const rightTokens = tokens.filter(token => token.x >= columns.end)
    const baselines = [...new Set(tokens.map(token => token.baseline))].sort((a, b) => b - a)
    const topTokens = tokens.filter(token => token.baseline === baselines[0])
    const isolatedHeader = topTokens.length <= 1 && baselines.length > 1 && baselines[0] - baselines[1] >= 8
      ? baselines[0]
      : null
    const spanning = tokens.filter(token => token.baseline === isolatedHeader || token.x < columns.end && token.endX > columns.start)
    const left = leftTokens.filter(token => !spanning.includes(token))
    const right = rightTokens.filter(token => !spanning.includes(token))
    return [spanning, left, right]
      .map(group => layoutTokens(group))
      .filter(Boolean)
      .join('\n')
  }
  return layoutTokens(tokens)
}

function layoutTokens(tokens: readonly Token[]): string {
  const sorted = [...tokens].sort((a, b) => b.baseline - a.baseline || a.x - b.x)
  const lines: Line[] = []
  for (const token of sorted) {
    let best: Line | undefined
    let bestDistance = Number.POSITIVE_INFINITY
    for (const line of lines) {
      const distance = Math.abs(line.baseline - token.baseline)
      const tolerance = Math.max(2, Math.min(7, Math.max(line.height, token.height) * 0.65))
      if (distance <= tolerance && distance < bestDistance) {
        best = line
        bestDistance = distance
      }
    }
    if (best) {
      best.tokens.push(token)
      best.baseline = (best.baseline * (best.tokens.length - 1) + token.baseline) / best.tokens.length
      best.height = Math.max(best.height, token.height)
    } else {
      lines.push({ baseline: token.baseline, height: token.height, tokens: [token] })
    }
  }

  return lines
    .sort((a, b) => b.baseline - a.baseline)
    .map(line => joinLine(line.tokens))
    .filter(Boolean)
    .join('\n')
}

function detectColumns(tokens: readonly Token[], pageWidth: number): { start: number; end: number } | null {
  if (tokens.length < 8) return null
  const intervals = tokens
    .filter(token => token.endX > token.x && token.endX - token.x < pageWidth * 0.55)
    .map(token => [token.x, token.endX] as const)
    .sort((a, b) => a[0] - b[0])
  if (intervals.length < 8) return null

  const merged: Array<[number, number]> = []
  for (const interval of intervals) {
    const previous = merged.at(-1)
    if (previous && interval[0] <= previous[1] + 1) previous[1] = Math.max(previous[1], interval[1])
    else merged.push([interval[0], interval[1]])
  }

  const candidates = merged.slice(1).map((interval, index) => ({
    start: merged[index][1],
    end: interval[0],
  })).filter(gap => gap.end - gap.start >= Math.max(20, pageWidth * 0.04))
    .filter(gap => gap.start > pageWidth * 0.16 && gap.end < pageWidth * 0.84)

  for (const gap of candidates.sort((a, b) => (b.end - b.start) - (a.end - a.start))) {
    const left = tokens.filter(token => token.endX <= gap.start)
    const right = tokens.filter(token => token.x >= gap.end)
    if (left.length < 3 || right.length < 4) continue
    if (left.filter(isColumnContent).length < 2 || right.filter(isColumnContent).length < 2) continue
    const leftRows = new Set(left.map(token => Math.round(token.baseline / 4))).size
    const rightRows = new Set(right.map(token => Math.round(token.baseline / 4))).size
    if (leftRows < 3 || rightRows < 4) continue
    return gap
  }
  return null
}

function isColumnContent(token: Token): boolean {
  const text = token.text.trim()
  if (!text || /^(?:\d{4}[./年-])?\d{1,2}(?:[./月-]\d{1,2})?(?:\s*[-—~至到]\s*(?:\d{4}[./年-])?\d{1,2}(?:[./月-]\d{1,2})?)?$/.test(text)) return false
  return !/^(?:基本信息|联系方式|个人信息|求职意向|教育经历|教育背景|实习经历|工作经历|项目经历|技能证书|语言能力|自我评价|个人评价|荣誉奖励)$/.test(text)
}

function joinLine(tokens: Token[]): string {
  const rtl = tokens.filter(token => token.dir === 'rtl').length > tokens.length / 2
  const ordered = [...tokens].sort((a, b) => rtl ? b.x - a.x : a.x - b.x)
  let result = ''
  let previous: Token | undefined
  for (const token of ordered) {
    if (!result) {
      result = token.text
    } else if (previous) {
      const gap = rtl ? previous.x - token.endX : token.x - previous.endX
      result += separator(previous.text, token.text, gap, Math.max(previous.height, token.height)) + token.text
    }
    previous = token
  }
  return result.replace(/[ \t]+/g, ' ').trim()
}

function separator(previous: string, next: string, gap: number, fontSize: number): string {
  if (/\s$/.test(previous) || /^\s/.test(next) || gap <= 0.4) return ''
  const cjkBoundary = /[\u3400-\u9fff]$/.test(previous) || /^[\u3400-\u9fff]/.test(next)
  return gap > (cjkBoundary ? Math.max(1.5, fontSize * 0.14) : Math.max(0.8, fontSize * 0.12)) ? ' ' : ''
}
