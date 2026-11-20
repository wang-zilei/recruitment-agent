/** 文件作用：在浏览器本地提取 PDF、DOCX、TXT 文本，并调用迁移后的小填填 parser。 */
import { parseResumeText as parseLegacyResumeText, normalizeDate } from './legacyResumeParser'

const MAX_BYTES = 5 * 1024 * 1024
const MAX_TEXT = 120000

export { normalizeDate }


export async function extractResumeText(file: File): Promise<string> {
  if (file.size > MAX_BYTES) throw new Error('文件超过 5 MB，请压缩或导出为较小的 PDF、DOCX、TXT。')
  const extension = file.name.toLowerCase().split('.').at(-1)
  let text = ''
  if (extension === 'txt') text = await file.text()
  else if (extension === 'docx') {
    const mammoth = await import('mammoth')
    const result = await mammoth.convertToHtml({ arrayBuffer: await file.arrayBuffer() })
    const document = new DOMParser().parseFromString(result.value, 'text/html')
    text = [...document.body.querySelectorAll('h1,h2,h3,h4,h5,h6,p,li,tr')]
      .filter(node => node.tagName === 'TR' || !node.closest('tr'))
      .map(node => node.tagName === 'TR'
        ? [...node.children].map(cell => cell.textContent?.replace(/\s+/g, ' ').trim() || '').filter(Boolean).join(' | ')
        : node.textContent?.replace(/\s+/g, ' ').trim() || '')
      .filter(Boolean)
      .join('\n')
  } else if (extension === 'pdf') {
    const pdfjs = await import('pdfjs-dist')
    pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString()

    const options = { data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false, enableXfa: false }
    const task = pdfjs.getDocument(options)
    try {
      const pdf = await task.promise
      if (pdf.numPages > 60) throw new Error('PDF 超过 60 页，请仅保留简历正文。')
      const pages: string[] = []
      for (let index = 1; index <= pdf.numPages; index++) {
        const page = await pdf.getPage(index)
        const content = await page.getTextContent()
        const rows = new Map<number, { x: number; text: string }[]>()
        for (const item of content.items) {
          if (!('str' in item) || !item.str.trim()) continue
          const y = Math.round(item.transform[5])
          const row = rows.get(y) || []
          row.push({ x: item.transform[4], text: item.str })
          rows.set(y, row)
        }
        pages.push([...rows].sort(([a], [b]) => b - a)
          .map(([, row]) => row.sort((a, b) => a.x - b.x).map(item => item.text).join(' ').replace(/\s+/g, ' ').trim())
          .filter(Boolean)
          .join('\n'))
        page.cleanup()
        if (pages.join('\n').length > MAX_TEXT) throw new Error('文件文本过长，请仅保留简历正文。')
      }
      text = pages.join('\n')
    } finally { await task.destroy() }
  } else throw new Error('仅支持 PDF、DOCX、TXT，不支持旧版 DOC 文件。')
  if (!text.trim()) throw new Error('没有提取到文本。扫描版 PDF 请先自行 OCR，或直接粘贴简历文本。')
  if (text.length > MAX_TEXT) throw new Error('文件文本超过 12 万字，请仅保留简历正文。')
  return text.replace(/\r/g, '').replace(/\u0000/g, '')
}


export function parseResumeText(text: string) {
  if (text.length > MAX_TEXT) throw new Error('文本超过 12 万字，请减少内容。')
  return parseLegacyResumeText(text)
}
