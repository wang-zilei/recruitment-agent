/** 文件作用：项目工具脚本，负责启动、构建、校验或运行自动化测试。 */
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
if (existsSync('.env')) process.loadEnvFile('.env')
const children = [spawn('npx', ['tsx', 'watch', 'server/src/index.ts'], { stdio: 'inherit', env: process.env }), spawn('npm', ['run', 'dev', '--workspace', 'web'], { stdio: 'inherit', env: process.env })]
let stopping = false

function stop(code = 0) {
  if (stopping) return
  stopping = true
  children.forEach(child => child.kill('SIGTERM'))
  process.exitCode = code
}
children.forEach(child => child.on('exit', code => stop(code ?? 1)))
process.on('SIGINT', () => stop())
process.on('SIGTERM', () => stop())
