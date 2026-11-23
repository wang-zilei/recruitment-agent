/** 文件作用：项目代码文件，实现招聘 Agent Demo 的局部功能。 */
import { build } from 'esbuild'
import { mkdir, copyFile, cp, rm } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const root = path.dirname(fileURLToPath(import.meta.url))
const outdir = path.join(root, 'dist')
await rm(outdir, { recursive: true, force: true })
await mkdir(outdir, { recursive: true })
const common = { bundle: true, minify: true, sourcemap: false, target: 'chrome120', logLevel: 'info', define: { 'process.env.NODE_ENV': '"production"' } }
await build({ ...common, entryPoints: [path.join(root, 'src/background.ts')], outfile: path.join(outdir, 'background.js'), format: 'esm' })
await build({ ...common, entryPoints: [path.join(root, 'src/content.ts')], outfile: path.join(outdir, 'content.js'), format: 'iife' })
await build({ ...common, entryPoints: [path.join(root, 'src/panel.tsx')], outfile: path.join(outdir, 'panel.js'), format: 'iife' })
for (const name of ['manifest.json', 'sidepanel.html']) await copyFile(path.join(root, name), path.join(outdir, name))
await cp(path.join(root, 'icons'), path.join(outdir, 'icons'), { recursive: true })
await cp(path.join(root, 'legacy'), path.join(outdir, 'legacy'), { recursive: true })
await copyFile(path.join(root, '../THIRD_PARTY_NOTICES.md'), path.join(outdir, 'THIRD_PARTY_NOTICES.md'))
