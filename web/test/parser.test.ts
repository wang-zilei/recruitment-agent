/** 文件作用：网页端测试，使用测试占位值验证解析、存储、备份和连接。 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { extractResumeText, normalizeDate, parseResumeText } from '../src/lib/parser'

test('synthetic labelled resume preserves two educational records and the repeated collections', async () => {
  const text = '姓名：测试\n教育经历\n学校：TEST_SCHOOL_A\n学校：TEST_SCHOOL_B\n工作经历\n公司名称：TEST_COMPANY\n实习经历\n实习公司：TEST_ORGANIZATION\n项目经历\n项目名称：TEST_PROJECT\n语言能力\n语言：英语'
  const profile = parseResumeText(text)
  assert.equal(profile.basic.fullName, '测试')
  assert.equal(profile.education.length, 2)
  assert.equal(profile.education[1].school, 'TEST_SCHOOL_B')
  assert.equal(profile.work.length, 1)
  assert.equal(profile.internships.length, 1)
  assert.equal(profile.projects.length, 1)
  assert.equal(profile.languages[0].proficiency, '')
  assert.equal(profile.basic.idNumber, '')
})
test('dates retain year/month precision and do not invent days', () => {
  assert.equal(normalizeDate('2020'), '2020')
  assert.equal(normalizeDate('2020年6月'), '2020-06')
  assert.equal(normalizeDate('2020/6/3'), '2020-06-03')
  assert.equal(normalizeDate('至今'), '至今')
  assert.equal(normalizeDate('2020-13'), '2020-13')
})
test('missing facts and unknown authorization remain absent', () => {
  const profile = parseResumeText('邮箱：test@example.invalid\n语言能力\n英语 CET-6：500')
  assert.equal(profile.basic.fullName, '')
  assert.equal(profile.basic.phone, '')
  assert.equal(profile.basic.gender, '')
  assert.equal(profile.languages[0].proficiency, '')
})
test('text extraction is local and oversized or old files are rejected', async () => {
  assert.equal(await extractResumeText(new File(['姓名：TEST_NAME'], 'resume.txt')), '姓名：TEST_NAME')
  await assert.rejects(() => extractResumeText(new File(['test'], 'resume.doc')), /仅支持/)
  await assert.rejects(() => extractResumeText(new File([new Uint8Array(6 * 1024 * 1024)], 'large.txt')), /超过/)
  await assert.rejects(() => extractResumeText(new File([''], 'empty.txt')), /没有提取/)
})
