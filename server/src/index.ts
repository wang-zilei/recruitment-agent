/** 文件作用：服务端模块，负责请求校验、任务编排和受限业务结果。 */
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { buildApp } from './app.js'
export { buildApp } from './app.js'


export async function startServer(): Promise<void> {
  const app = buildApp({ dataFile: process.env.DATA_FILE ?? resolve(fileURLToPath(new URL('../data/state.json', import.meta.url))) })
  const port = Number(process.env.PORT ?? 4318)
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('invalid_port')
  await app.listen({ host: '127.0.0.1', port })
  console.log(`Recruitment API: http://127.0.0.1:${port}`)
  const stop = async () => { await app.close() }
  process.once('SIGINT', stop); process.once('SIGTERM', stop)
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  startServer().catch(() => { console.error('Recruitment API failed to start'); process.exitCode = 1 })
}
