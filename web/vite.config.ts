/** 文件作用：项目代码文件，实现招聘 Agent Demo 的局部功能。 */
import { defineConfig, searchForWorkspaceRoot } from 'vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'
import { createReadStream } from 'node:fs'
import { stat, cp, copyFile } from 'node:fs/promises'
import { resolve, sep } from 'node:path'

const root = fileURLToPath(new URL('..', import.meta.url))
const fixtures = resolve(root, 'fixtures')

export default defineConfig({
  plugins: [react(), {
    name: 'root-owned-demo-fixture',
    async closeBundle() {

      await cp(fixtures, fileURLToPath(new URL('./dist/fixtures', import.meta.url)), { recursive: true })
      await copyFile(resolve(root, 'THIRD_PARTY_NOTICES.md'), fileURLToPath(new URL('./dist/THIRD_PARTY_NOTICES.md', import.meta.url)))
    },
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const pathname = new URL(req.url || '/', 'http://localhost').pathname
        if (!pathname.startsWith('/fixtures/')) return next()
        let path: string
        try { path = resolve(fixtures, decodeURIComponent(pathname.slice('/fixtures/'.length))) }
        catch { res.statusCode = 400; res.end('Invalid fixture path'); return }
        if (!path.startsWith(`${fixtures}${sep}`)) { res.statusCode = 403; res.end(); return }
        try {
          if (!(await stat(path)).isFile()) return next()
          const types: Record<string, string> = { html: 'text/html; charset=utf-8', js: 'text/javascript', css: 'text/css', json: 'application/json' }
          res.setHeader('Content-Type', types[path.split('.').at(-1)!] || 'application/octet-stream')
          createReadStream(path).on('error', () => res.destroy()).pipe(res)
        } catch { next() }
      })
    },
  }],
  server: { host: '127.0.0.1', port: 5186, strictPort: true, fs: { allow: [searchForWorkspaceRoot(root), root] } },
  build: { target: 'es2022' },
})
