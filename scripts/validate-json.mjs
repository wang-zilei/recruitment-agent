/** 文件作用：项目工具脚本，负责启动、构建、校验或运行自动化测试。 */
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
let count = 0

async function validate(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (['node_modules', '.git', '.local', '.tmp', 'data', 'test-results', 'playwright-report'].includes(entry.name)) continue
    const path = join(directory, entry.name)
    if (entry.isDirectory()) await validate(path)
    else if (entry.name.endsWith('.json')) { JSON.parse(await readFile(path, 'utf8')); count++ }
  }
}
await validate(process.cwd())
console.log(`JSON validation passed: ${count} files`)
