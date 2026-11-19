/** 文件作用：项目代码文件，实现招聘 Agent Demo 的局部功能。 */
import { build } from 'esbuild'
import { mkdir, rm, copyFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = dirname(fileURLToPath(import.meta.url))
const outfile = resolve(root, 'dist/index.js')
await mkdir(dirname(outfile), { recursive: true })
await rm(resolve(root, 'dist'), { recursive: true, force: true })
await mkdir(dirname(outfile), { recursive: true })
await build({
  entryPoints: [resolve(root, 'src/index.ts')],
  outfile,
  bundle: true,
  platform: 'node',
  format: 'esm',
  external: ['fastify'],
  target: 'node20',
  sourcemap: true,
  legalComments: 'eof',
  logLevel: 'info',
})
await copyFile(resolve(root, '../THIRD_PARTY_NOTICES.md'), resolve(root, 'dist/THIRD_PARTY_NOTICES.md'))
