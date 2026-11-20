import { cp, mkdir, rm } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const webRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const repoRoot = resolve(webRoot, '..')
const sourceRoot = join(repoRoot, 'node_modules', 'pdfjs-dist')
const targetRoot = join(webRoot, 'public', 'pdfjs')
const assets = ['cmaps', 'standard_fonts', 'wasm']

await rm(targetRoot, { recursive: true, force: true })
await mkdir(targetRoot, { recursive: true })
for (const asset of assets) {
  await cp(join(sourceRoot, asset), join(targetRoot, asset), { recursive: true })
}

console.log(`PDF.js assets synced: ${assets.join(', ')}`)
