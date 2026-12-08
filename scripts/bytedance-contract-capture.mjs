/**
 * 文件作用：匿名抓取字节校招简历表单的数据契约（schema、必填配置、值域），写入 docs/ 作为可复现证据。
 * 边界：只用无状态 HTTP，不登录、不带 Cookie、不触碰用户简历数据；页面 HTML 与 common/setting 均为公开响应。
 * 用法：node scripts/bytedance-contract-capture.mjs [输出目录，默认 docs]
 */
import { createHash } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'

const pageUrl = 'https://jobs.bytedance.com/campus/resume/edit'
const settingUrl = 'https://jobs.bytedance.com/api/v1/common/setting'
const stamp = '2026-12-08'
const outDir = path.resolve(process.argv[2] || 'docs')
const headers = { 'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/131.0 Safari/537.36', accept: 'text/html,application/json' }

async function get(url) {
  const response = await fetch(url, { headers })
  if (!response.ok) throw new Error(`${url} -> ${response.status}`)
  return response.text()
}

function websiteInfo(html) {
  const match = html.match(/<script id="js-websiteInfo" type="text\/json">([\s\S]*?)<\/script>/)
  if (!match) throw new Error('js-websiteInfo not found')
  return JSON.parse(match[1])
}

const html = await get(pageUrl)
const info = websiteInfo(html)
const website = info.website_info || {}
const schema = website.resume_form_schema
const config = website.resume_form_config
const setting = JSON.parse(await get(settingUrl))
if (!schema?.object_list?.length) throw new Error('resume_form_schema.object_list missing')
if (!Array.isArray(config)) throw new Error('resume_form_config missing')
if (!setting?.data) throw new Error('common/setting data missing')

const artifacts = {
  [`bytedance-resume-form-schema-${stamp}.json`]: schema,
  [`bytedance-resume-form-config-${stamp}.json`]: config,
  [`bytedance-common-setting-${stamp}.json`]: setting.data,
}
await mkdir(outDir, { recursive: true })
const digests = {}
for (const [name, value] of Object.entries(artifacts)) {
  const body = `${JSON.stringify(value)}\n`
  await writeFile(path.join(outDir, name), body, 'utf8')
  digests[name] = createHash('sha256').update(body).digest('hex')
}

const meta = {
  capturedAt: new Date().toISOString(),
  pageUrl,
  settingUrl,
  anonymous: true,
  website: { id: website.id, path: website.path, name: website.name?.i18n || website.name?.zh_cn },
  schema: { id: schema.id, version: schema.version, name: schema.name, objectCount: schema.object_list.length },
  config: { moduleCount: config.length },
  setting: { keys: Object.keys(setting.data).sort() },
  sha256: digests,
}
await writeFile(path.join(outDir, `bytedance-contract-meta-${stamp}.json`), `${JSON.stringify(meta, null, 2)}\n`, 'utf8')
console.log(JSON.stringify(meta, null, 2))
