/** Serves only the synthetic lab form on a dedicated loopback port. */
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'

const host = '127.0.0.1'
const port = 5187
const route = '/fixtures/generic-fill/application.html'
const html = await readFile(new URL('../extension/generic-fill-lab/application.html', import.meta.url))
createServer((request, response) => {
  if (request.method !== 'GET' || request.url !== route || request.headers.host !== `${host}:${port}`) {
    response.writeHead(404).end()
    return
  }
  response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }).end(html)
}).listen(port, host, () => console.log(`http://${host}:${port}${route}`))
