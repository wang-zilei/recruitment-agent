/** Builds an independent MV3 lab package without touching the production extension. */
import { build } from 'esbuild'
import { copyFile, mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const root = new URL('../', import.meta.url)
const directory = new URL('.local/generic-fill-lab/', root)
await mkdir(directory, { recursive: true })
await build({
  entryPoints: { content: fileURLToPath(new URL('extension/src/generic-fill/lab-content.ts', root)), popup: fileURLToPath(new URL('extension/src/generic-fill/lab-popup.ts', root)) },
  outdir: fileURLToPath(directory), bundle: true, format: 'iife', target: 'chrome120', logLevel: 'info',
})
await Promise.all(['manifest.json', 'popup.html'].map(name => copyFile(new URL(`extension/generic-fill-lab/${name}`, root), new URL(name, directory))))
console.log(`Chrome unpacked lab: ${fileURLToPath(directory)}`)
