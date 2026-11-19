/** 文件作用：项目工具脚本，负责启动、构建、校验或运行自动化测试。 */
import { readdir } from 'node:fs/promises'
import { spawn } from 'node:child_process'
import { join } from 'node:path'
const suites = ['packages/contracts/test', 'packages/profile/test', 'server/test', 'extension/test', 'web/test', 'tests']
const files = []
for (const suite of suites) {
  const tests = (await readdir(suite)).filter(file => file.endsWith('.test.ts'))
  if (!tests.length) throw new Error(`Missing required test suite: ${suite}`)
  files.push(...tests.map(file => join(suite, file)))
}
const child = spawn(process.execPath, ['--import', 'tsx', '--test', ...files], { stdio: 'inherit' })
child.on('exit', code => { process.exitCode = code ?? 1 })
