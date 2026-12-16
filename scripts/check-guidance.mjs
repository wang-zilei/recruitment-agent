/** 文件作用：全盘校验 Guidance 实时状态源、体积、版本、站点路由与提交新鲜度。 */
import { access, readFile, readdir } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const failures = []

/** 读取仓库内 UTF-8 文本文件。 */
const read = relativePath => readFile(path.join(root, relativePath), 'utf8')

/** 判断仓库内文件是否存在。 */
const exists = async relativePath => {
  try {
    await access(path.join(root, relativePath))
    return true
  } catch {
    return false
  }
}

/** 执行只读 Git 命令并返回去除首尾空白的输出。 */
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim()

/** 统计文本行数；文件以换行结尾时不额外计算空行。 */
const countLines = text => (text.endsWith('\n') ? text.slice(0, -1).split('\n').length : text.split('\n').length)

/** 递归列出目录下的 Markdown 文件。 */
async function listMarkdown(relativeDir) {
  const output = []
  const entries = await readdir(path.join(root, relativeDir), { withFileTypes: true })
  for (const entry of entries) {
    const relativePath = path.join(relativeDir, entry.name)
    if (entry.isDirectory()) output.push(...await listMarkdown(relativePath))
    else if (entry.name.endsWith('.md')) output.push(relativePath)
  }
  return output
}

const requiredFiles = [
  'AGENTS.md',
  'Guidance/status.md',
  'Guidance/summary.md',
  'Guidance/architecture/overview.md',
  'Guidance/architecture/changelog.md',
  'PROJECT_STATUS.md',
  'PROJECT_MEMORY.md',
]

for (const file of requiredFiles) {
  if (!await exists(file)) failures.push(`缺少必需文件：${file}`)
}

const status = await read('Guidance/status.md')
const summary = await read('Guidance/summary.md')
const overview = await read('Guidance/architecture/overview.md')
const agents = await read('AGENTS.md')

const statusLines = countLines(status)
const overviewLines = countLines(overview)
if (statusLines > 50) failures.push(`Guidance/status.md 有 ${statusLines} 行，超过 50 行上限`)
if (overviewLines > 80) failures.push(`Guidance/architecture/overview.md 有 ${overviewLines} 行，超过 80 行上限`)

const requiredSections = [
  '## 1. 当前阶段',
  '## 2. 进行中',
  '## 3. 待解决',
  '## 4. 当前约束',
  '## 5. 最近完成',
  '## 6. 本次重要记录',
  '## 7. 下次建议调用的 Skill',
]
let previousIndex = -1
for (const heading of requiredSections) {
  const index = status.indexOf(heading)
  if (index < 0) failures.push(`Guidance/status.md 缺少章节：${heading}`)
  else if (index <= previousIndex) failures.push(`Guidance/status.md 章节顺序错误：${heading}`)
  else previousIndex = index
}

const recordStart = status.indexOf('## 6. 本次重要记录')
const skillStart = status.indexOf('## 7. 下次建议调用的 Skill')
if (recordStart >= 0 && skillStart > recordStart) {
  const pending = status.slice(recordStart + '## 6. 本次重要记录'.length, skillStart).trim()
  if (pending) failures.push('Guidance/status.md 的“本次重要记录”未清空，应并入正式段落')
}

const [manifest, extensionPackage, lock] = await Promise.all([
  read('extension/manifest.json').then(JSON.parse),
  read('extension/package.json').then(JSON.parse),
  read('package-lock.json').then(JSON.parse),
])
const clientVersion = (await read('extension/src/client.ts')).match(/export const VERSION\s*=\s*['"]([^'"]+)['"]/)?.[1]
const lockVersion = lock.packages?.extension?.version
const versionEntries = {
  'extension/manifest.json': manifest.version,
  'extension/package.json': extensionPackage.version,
  'package-lock.json#packages.extension': lockVersion,
  'extension/src/client.ts': clientVersion,
}
const versionSet = new Set(Object.values(versionEntries))
if (versionSet.size !== 1 || [...versionSet].some(version => !version)) {
  failures.push(`扩展版本不一致：${JSON.stringify(versionEntries)}`)
} else {
  const currentVersion = [...versionSet][0]
  if (!status.includes(currentVersion)) failures.push(`Guidance/status.md 未记录当前扩展版本 ${currentVersion}`)
  for (const [name, text] of Object.entries({ 'Guidance/status.md': status, 'Guidance/summary.md': summary, 'Guidance/architecture/overview.md': overview })) {
    for (const match of text.matchAll(/当前(?:扩展|版本)(?:为|是|：|:)?\s*v?(\d+\.\d+\.\d+)/g)) {
      if (match[1] !== currentVersion) failures.push(`${name} 写了过期当前版本 ${match[1]}，实际为 ${currentVersion}`)
    }
  }
}

for (const file of ['PROJECT_STATUS.md', 'PROJECT_MEMORY.md']) {
  const text = await read(file)
  if (!text.includes('Guidance/status.md')) failures.push(`${file} 未指向唯一实时状态源 Guidance/status.md`)
  if (!/历史快照|历史基线|证据索引/.test(text)) failures.push(`${file} 未标明历史快照或证据索引`)
}

if (!agents.includes('唯一实时状态源')) failures.push('AGENTS.md 未声明 Guidance/status.md 是唯一实时状态源')
if (!agents.includes('每次更新 Guidance 必须全盘检查')) failures.push('AGENTS.md 缺少 Guidance 全盘检查要求')
if (!agents.includes('npm run guidance:check')) failures.push('AGENTS.md 未要求运行 guidance:check')

const sitesSource = await read('extension/src/sites/index.ts')
const routeCount = [...sitesSource.matchAll(/\{\s*url:\s*['"]/g)].length
const adapterCount = new Set([...sitesSource.matchAll(/\{\s*url:\s*['"][^'"]+['"],\s*adapter:\s*([A-Za-z0-9_]+)/g)].map(match => match[1])).size
if (routeCount && !overview.includes(`${adapterCount} 个适配器`)) failures.push(`Guidance/architecture/overview.md 未记录 ${adapterCount} 个公司适配器`)
if (routeCount && !overview.includes(`${routeCount} 条路由`)) failures.push(`Guidance/architecture/overview.md 未记录 ${routeCount} 条公司路由`)

let trackedChanges = ''
try {
  trackedChanges = git('status', '--porcelain', '--untracked-files=no')
} catch {
  failures.push('无法读取 git status')
}

try {
  const workingCodeChanges = git('status', '--porcelain', '--', 'extension', 'server', 'web', 'packages')
  const workingStatusChange = git('status', '--porcelain', '--', 'Guidance/status.md')
  const workingGuidanceChanges = git('status', '--porcelain', '--', 'Guidance')
    .split('\n')
    .filter(Boolean)
    .filter(line => !line.includes('Guidance/status.md'))
  if ((workingCodeChanges || workingGuidanceChanges.length) && !workingStatusChange) {
    failures.push('代码或 Guidance 其他文件有改动，但 Guidance/status.md 未同步更新')
  }
} catch {
  failures.push('无法核对工作树的代码与状态同步关系')
}

if (!trackedChanges) {
  for (const file of await listMarkdown('Guidance')) {
    const text = await read(file)
    // 只拦截明确的当前状态声明；历史复盘中的“其他未提交改动”不能误判。
    if (/代码在工作树|改动未提交|变更未提交|尚未提交|尚未推送|待提交/.test(text)) {
      failures.push(`${file} 在无已跟踪改动时仍写着“未提交/待提交”`)
    }
  }
}

try {
  const lastStatusCommit = git('log', '-1', '--format=%H', '--', 'Guidance/status.md')
  if (lastStatusCommit) {
    const changedAfter = git('diff', '--name-only', `${lastStatusCommit}..HEAD`, '--', 'extension', 'server', 'web', 'packages', 'scripts')
      .split('\n')
      .filter(Boolean)
    if (changedAfter.length) failures.push(`最近一次 Guidance/status.md 更新后仍有代码提交：${changedAfter.slice(0, 6).join(', ')}`)
  }
} catch {
  failures.push('无法核对 Guidance/status.md 的提交新鲜度')
}

if (failures.length) {
  console.error(`Guidance 全盘检查失败（${failures.length} 项）：`)
  for (const failure of failures) console.error(`- ${failure}`)
  process.exitCode = 1
} else {
  const version = [...versionSet][0]
  console.log(`Guidance 全盘检查通过：status ${statusLines}/50 行，overview ${overviewLines}/80 行，扩展 ${version}，公司站点 ${adapterCount} 个适配器/${routeCount} 条路由`)
}
