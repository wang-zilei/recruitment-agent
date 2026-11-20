import test from 'node:test'
import assert from 'node:assert/strict'
import { layoutPdfText, type PdfTextItem } from '../src/lib/pdfText'
import { parseResumeText, pdfAssetUrls } from '../src/lib/parser'

function item(str: string, x: number, y: number, width: number, height = 11): PdfTextItem {
  return { str, transform: [height, 0, 0, height, x, y], width, height, dir: 'ltr' }
}

test('PDF.js parser resources resolve from the same-origin static directory', () => {
  assert.deepEqual(pdfAssetUrls('http://127.0.0.1:5186/#profiles'), {
    cMapUrl: 'http://127.0.0.1:5186/pdfjs/cmaps/',
    standardFontDataUrl: 'http://127.0.0.1:5186/pdfjs/standard_fonts/',
    wasmUrl: 'http://127.0.0.1:5186/pdfjs/wasm/',
  })
})

test('visual lines tolerate baseline jitter and preserve fragment spacing', () => {
  const text = layoutPdfText([
    item('教育经历', 60, 760, 48, 14),
    item('2020.09-2024.06', 68, 700, 78),
    item('北京大学', 150, 701.2, 44),
    item('经济学院', 196, 699.8, 44),
    item('经济学', 242, 700.7, 33),
    item('本科', 277, 700.3, 22),
  ])
  assert.equal(text, '教育经历\n2020.09-2024.06 北京大学 经济学院 经济学 本科')
})

test('reconstructed fragmented lines produce complete education and work records', () => {
  const text = layoutPdfText([
    item('姓名：李测试', 60, 780, 80),
    item('教育经历', 60, 750, 48, 14),
    item('2020.09-2024.06', 68, 720, 78),
    item('北京大学', 150, 721.1, 44),
    item('经济学院', 196, 719.9, 44),
    item('经济学', 242, 720.7, 33),
    item('本科', 277, 720.2, 22),
    item('实习经历', 60, 690, 48, 14),
    item('2023.06-2023.12', 68, 660, 78),
    item('测试互联网有限公司', 150, 660.9, 110),
    item('用户研究部', 264, 659.8, 55),
    item('产品实习生', 323, 660.6, 55),
    item('负责用户访谈、需求分析和原型测试。', 68, 642, 240),
  ])
  const profile = parseResumeText(text)
  assert.equal(profile.basic.fullName, '李测试')
  assert.equal(profile.education.length, 1)
  assert.equal(profile.education[0].school, '北京大学')
  assert.equal(profile.education[0].college, '经济学院')
  assert.equal(profile.education[0].major, '经济学')
  assert.equal(profile.education[0].level, '本科')
  assert.equal(profile.internships.length, 1)
  assert.equal(profile.internships[0].organization, '测试互联网有限公司')
  assert.equal(profile.internships[0].department, '用户研究部')
  assert.equal(profile.internships[0].role, '产品实习生')
  assert.equal(profile.internships[0].description, '负责用户访谈、需求分析和原型测试。')
})

test('adjacent CJK glyph fragments stay joined', () => {
  const text = layoutPdfText([
    item('北京', 100, 500, 22),
    item('大学', 122.2, 500, 22),
    item('计算机', 144.4, 500, 33),
    item('科学与技术', 177.5, 500, 66),
  ])
  assert.equal(text, '北京大学计算机科学与技术')
})

test('two-column pages are emitted one column at a time', () => {
  const text = layoutPdfText([
    item('标题简历', 180, 800, 60),
    item('联系方式', 45, 760, 52),
    item('手机：13700000000', 45, 742, 105),
    item('技能证书', 45, 710, 52),
    item('英语 CET-6：598', 45, 692, 105),
    item('教育经历', 250, 760, 52),
    item('2020.09-2024.06 复旦大学 管理学院 工商管理 本科', 250, 742, 285),
    item('实习经历', 250, 710, 52),
    item('2023.06-2023.12 测试咨询有限公司 研究部 咨询实习生', 250, 692, 285),
    item('负责访谈、数据分析和报告撰写。', 250, 674, 220),
  ], 595)
  assert.equal(text, [
    '标题简历',
    '联系方式',
    '手机：13700000000',
    '技能证书',
    '英语 CET-6：598',
    '教育经历',
    '2020.09-2024.06 复旦大学 管理学院 工商管理 本科',
    '实习经历',
    '2023.06-2023.12 测试咨询有限公司 研究部 咨询实习生',
    '负责访谈、数据分析和报告撰写。',
  ].join('\n'))
})

test('left-aligned dates and headings in a one-column page are not treated as a sidebar', () => {
  const text = layoutPdfText([
    item('李测试', 45, 800, 44),
    item('教育经历', 45, 760, 52),
    item('2020.09-2024.06', 68, 742, 78),
    item('北京大学 经济学院 经济学 本科', 180, 742, 220),
    item('工作经历', 45, 710, 52),
    item('2024.07-2025.10', 68, 692, 78),
    item('测试有限公司 产品经理', 180, 692, 170),
    item('负责需求分析和产品设计。', 180, 674, 180),
  ], 595)
  assert.equal(text, [
    '李测试',
    '教育经历',
    '2020.09-2024.06 北京大学 经济学院 经济学 本科',
    '工作经历',
    '2024.07-2025.10 测试有限公司 产品经理',
    '负责需求分析和产品设计。',
  ].join('\n'))
})
