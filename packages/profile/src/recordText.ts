/** 文件作用：把已确认的多条记录按原始顺序整理成单文本框可用的逐行内容。 */

/** 规范化换行、去掉首尾空白和空行，保留每条记录的原始顺序。 */
export function confirmedLines(value: unknown): string[] {
  if (Array.isArray(value)) return value.flatMap(confirmedLines)
  return String(value ?? '')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map(line => line.trim())
    .filter(Boolean)
}

/** 多条确认内容一条一行写入，不添加标签、序号或自造格式。 */
export function joinConfirmedLines(values: readonly unknown[]): string {
  return values.flatMap(value => confirmedLines(value)).join('\n')
}

/** 回读时比较规范化换行后的完整条目，不能把换行折叠成空格后误判成功。 */
export function sameConfirmedLines(left: unknown, right: unknown): boolean {
  const actual = confirmedLines(left)
  const expected = confirmedLines(right)
  return actual.length === expected.length && actual.every((line, index) => line === expected[index])
}
