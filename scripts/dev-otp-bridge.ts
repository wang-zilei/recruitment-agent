/** 文件作用：仅开发阶段使用的本机验证码桥，接收 iPhone 快捷指令转发的短信，并向本机提供最新验证码。 */
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { randomBytes, timingSafeEqual } from 'node:crypto'
import { chmod, mkdir, readFile, writeFile } from 'node:fs/promises'
import { hostname, networkInterfaces } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const CONFIG_RELATIVE_PATH = '.local/dev-otp-bridge.json'
const MAX_BODY_BYTES = 16 * 1024
const MAX_WAIT_SECONDS = 120

export const DEFAULT_TTL_MS = 5 * 60_000
export const DEFAULT_LOCAL_PORT = 8787
export const DEFAULT_LAN_PORT = 8788

export type BridgeConfig = { token: string; localPort: number; lanPort: number; createdAt: string }
export type OtpMessage = { id: number; code: string; text: string; sender?: string; receivedAt: number; expiresAt: number }
export type AddOtpResult = { accepted: boolean; reason?: 'empty' | 'no_code' | 'duplicate'; message?: OtpMessage }
export type LanServerOptions = { onAccepted?: (message: OtpMessage) => void; onPing?: () => void; onRejected?: (reason: string) => void }

/** 从短信文本中提取唯一验证码；有多个候选时返回 null，避免误填。 */
export function parseOtpCode(raw: string): string | null {
  if (typeof raw !== 'string') return null
  const text = raw.normalize('NFKC').replace(/[\u200b-\u200d\ufeff]/g, '')
  const keyword = '(?:验证码|校验码|动态码|动态密码|一次性密码|验证口令|登录口令|验证代码|确认码|安全码|登录码|短信码|verification\\s*code|verify\\s*code|security\\s*code|login\\s*code|one[-\\s]*time\\s*(?:password|code)|passcode|\\bcode\\b|\\botp\\b)'
  const after = new RegExp(`${keyword}[^\\d]{0,20}(\\d{4,8})(?!\\d)`, 'gi')
  const before = new RegExp(`(?<!\\d)(\\d{4,8})(?!\\d)[^\\d]{0,16}${keyword}`, 'gi')
  const primary = [...new Set([...collectCodes(text, after), ...collectCodes(text, before)])]
  return primary.length === 1 ? primary[0] : null
}

/** 只保留最近 5 分钟内的验证码；内存存储，不写磁盘、不打印验证码。 */
export class OtpStore {
  readonly ttlMs: number
  private readonly maxMessages: number
  private readonly clock: () => number
  private readonly dedupeWindowMs = 10_000
  private messages: OtpMessage[] = []
  private nextId = 1
  private waiters = new Set<() => void>()

  constructor(options: { ttlMs?: number; maxMessages?: number; now?: () => number } = {}) {
    this.ttlMs = options.ttlMs ?? DEFAULT_TTL_MS
    this.maxMessages = options.maxMessages ?? 50
    this.clock = options.now ?? Date.now
  }

  /** 接收一条短信，提取验证码后入队并唤醒等待中的本机请求。 */
  add(input: { text: string; sender?: string; now?: number }): AddOtpResult {
    const text = input.text.trim()
    if (!text) return { accepted: false, reason: 'empty' }
    const code = parseOtpCode(text)
    if (!code) return { accepted: false, reason: 'no_code' }
    const now = input.now ?? this.clock()
    this.prune(now)
    const duplicate = this.messages.find(message => message.code === code && message.text === text && now - message.receivedAt < this.dedupeWindowMs)
    if (duplicate) return { accepted: false, reason: 'duplicate', message: duplicate }
    const message: OtpMessage = { id: this.nextId++, code, text, sender: input.sender, receivedAt: now, expiresAt: now + this.ttlMs }
    this.messages.push(message)
    if (this.messages.length > this.maxMessages) this.messages.splice(0, this.messages.length - this.maxMessages)
    for (const wake of this.waiters) wake()
    return { accepted: true, message }
  }

  /** 返回 id 大于 afterId 的最新未过期验证码。 */
  latestAfter(afterId = 0, now = this.clock()): OtpMessage | null {
    this.prune(now)
    for (let index = this.messages.length - 1; index >= 0; index--) {
      if (this.messages[index].id > afterId) return this.messages[index]
    }
    return null
  }

  /** 等待新短信或超时；用于本机服务的长轮询。 */
  waitFor(afterId = 0, timeoutMs = 60_000): Promise<OtpMessage | null> {
    const immediate = this.latestAfter(afterId)
    if (immediate) return Promise.resolve(immediate)
    if (timeoutMs <= 0) return Promise.resolve(null)
    return new Promise(resolve => {
      let settled = false
      let timer: ReturnType<typeof setTimeout> | undefined
      let wake = () => {}
      const finish = (value: OtpMessage | null) => {
        if (settled) return
        settled = true
        if (timer) clearTimeout(timer)
        this.waiters.delete(wake)
        resolve(value)
      }
      wake = () => {
        const found = this.latestAfter(afterId)
        if (found) finish(found)
      }
      timer = setTimeout(() => finish(null), timeoutMs)
      this.waiters.add(wake)
    })
  }

  /** 使用后删除指定验证码，避免同一验证码被重复取用。 */
  consume(id: number): boolean {
    const before = this.messages.length
    this.messages = this.messages.filter(message => message.id !== id)
    return this.messages.length !== before
  }

  /** 返回当前排队数量和已发出的最大编号。 */
  stats(now = this.clock()): { pending: number; lastId: number } {
    this.prune(now)
    return { pending: this.messages.length, lastId: this.nextId - 1 }
  }

  private prune(now: number) {
    this.messages = this.messages.filter(message => message.expiresAt > now)
  }
}

function collectCodes(text: string, pattern: RegExp): string[] {
  const codes: string[] = []
  for (const match of text.matchAll(pattern)) if (match[1]) codes.push(match[1])
  return codes
}

function json(res: ServerResponse, status: number, payload: unknown) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
  res.end(JSON.stringify(payload))
}

class HttpError extends Error {
  constructor(readonly status: number, readonly code: string) { super(code) }
}

async function readBody(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = []
  let total = 0
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    total += buffer.length
    if (total > MAX_BODY_BYTES) throw new HttpError(413, 'payload_too_large')
    chunks.push(buffer)
  }
  return Buffer.concat(chunks).toString('utf8')
}

function tokenMatches(expected: string, actual: string): boolean {
  const left = Buffer.from(expected)
  const right = Buffer.from(actual)
  return left.length === right.length && timingSafeEqual(left, right)
}

function messageText(value: unknown): string {
  if (typeof value === 'string') return value.trim()
  if (Array.isArray(value)) return value.map(messageText).filter(Boolean).join('\n').trim()
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>
    for (const key of ['text', 'content', 'message', 'body']) if (typeof record[key] === 'string') return record[key].trim()
  }
  return ''
}

/** 创建只接受带令牌 POST 的局域网收码服务；GET 同一路径仅用于手机连通性测试。 */
export function createLanServer(store: OtpStore, token: string, options: LanServerOptions = {}): Server {
  return createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? '/', 'http://127.0.0.1')
      const match = url.pathname.match(/^\/sms\/([^/]+)$/)
      if (!match) return json(res, 404, { ok: false, error: 'not_found' })
      if (!tokenMatches(token, decodeURIComponent(match[1]))) {
        options.onRejected?.('forbidden')
        return json(res, 403, { ok: false, error: 'forbidden' })
      }
      if (req.method === 'GET') {
        options.onPing?.()
        res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' })
        return res.end('OK：iPhone 已连通 Mac 的开发验证码桥。请在快捷指令里用 POST 调用同一地址。\n')
      }
      if (req.method !== 'POST') return json(res, 405, { ok: false, error: 'method_not_allowed' })
      const raw = await readBody(req)
      let data: unknown
      if (String(req.headers['content-type'] ?? '').toLowerCase().includes('application/json')) data = JSON.parse(raw)
      else {
        try { data = JSON.parse(raw) } catch { data = { text: raw } }
      }
      const record = data && typeof data === 'object' && !Array.isArray(data) ? data as Record<string, unknown> : { text: data }
      const text = messageText(record.text ?? record.message ?? record.body)
      if (!text) {
        options.onRejected?.('missing_text')
        return json(res, 400, { ok: false, error: 'missing_text' })
      }
      const sender = typeof record.sender === 'string' ? record.sender.trim().slice(0, 120) || undefined : undefined
      const result = store.add({ text, sender })
      if (result.accepted && result.message) options.onAccepted?.(result.message)
      else options.onRejected?.(result.reason ?? 'rejected')
      return json(res, 200, { ok: true, accepted: result.accepted, ...(result.reason ? { reason: result.reason } : {}) })
    } catch (error) {
      if (error instanceof HttpError) {
        options.onRejected?.(error.code)
        return json(res, error.status, { ok: false, error: error.code })
      }
      if (error instanceof SyntaxError) {
        options.onRejected?.('invalid_json')
        return json(res, 400, { ok: false, error: 'invalid_json' })
      }
      return json(res, 500, { ok: false, error: 'internal_error' })
    }
  })
}

/** 创建仅监听 127.0.0.1 的读取服务，供本机 agent、脚本或扩展取码。 */
export function createLocalServer(store: OtpStore): Server {
  return createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? '/', 'http://127.0.0.1')
      if (req.method === 'GET' && url.pathname === '/health') {
        return json(res, 200, { ok: true, now: Date.now(), ttlMs: store.ttlMs, ...store.stats() })
      }
      if (req.method === 'GET' && url.pathname === '/latest') {
        const rawAfterId = Number(url.searchParams.get('afterId') ?? '0')
        const afterId = Number.isInteger(rawAfterId) && rawAfterId >= 0 ? rawAfterId : 0
        const rawWait = Number(url.searchParams.get('wait') ?? '0')
        const waitSeconds = Math.min(Math.max(Number.isFinite(rawWait) ? rawWait : 0, 0), MAX_WAIT_SECONDS)
        let message = store.latestAfter(afterId)
        if (!message && waitSeconds > 0) message = await store.waitFor(afterId, waitSeconds * 1000)
        if (!message) return json(res, 200, { ok: true, message: null })
        if (url.searchParams.get('consume') === '1') store.consume(message.id)
        return json(res, 200, { ok: true, message })
      }
      if (req.method === 'POST' && url.pathname === '/consume') {
        const raw = await readBody(req)
        const data = JSON.parse(raw) as { id?: unknown }
        const id = Number(data?.id)
        if (!Number.isInteger(id) || id <= 0) return json(res, 400, { ok: false, error: 'invalid_id' })
        const consumed = store.consume(id)
        return json(res, consumed ? 200 : 404, { ok: consumed })
      }
      return json(res, 404, { ok: false, error: 'not_found' })
    } catch (error) {
      if (error instanceof HttpError) return json(res, error.status, { ok: false, error: error.code })
      if (error instanceof SyntaxError) return json(res, 400, { ok: false, error: 'invalid_json' })
      return json(res, 500, { ok: false, error: 'internal_error' })
    }
  })
}

/** 列出手机可访问的本机 IPv4 地址，优先 Wi‑Fi 网卡。 */
export function detectLanAddresses(): string[] {
  const found: { name: string; address: string }[] = []
  for (const [name, items] of Object.entries(networkInterfaces())) {
    for (const item of items ?? []) if (item.family === 'IPv4' && !item.internal) found.push({ name, address: item.address })
  }
  found.sort((left, right) => (left.name === 'en0' ? -1 : right.name === 'en0' ? 1 : 0))
  return [...new Set(found.map(item => item.address))]
}

function isBridgeConfig(value: unknown): value is BridgeConfig {
  if (!value || typeof value !== 'object') return false
  const record = value as Record<string, unknown>
  return typeof record.token === 'string' && record.token.length >= 16 && Number.isInteger(record.localPort) && Number.isInteger(record.lanPort) && typeof record.createdAt === 'string'
}

/** 读取或首次生成本机桥配置；令牌只保存在 .local/，不进入仓库。 */
export async function loadOrCreateConfig(root = ROOT): Promise<BridgeConfig> {
  const dir = path.join(root, '.local')
  const file = path.join(root, CONFIG_RELATIVE_PATH)
  await mkdir(dir, { recursive: true })
  try {
    const parsed = JSON.parse(await readFile(file, 'utf8')) as unknown
    if (isBridgeConfig(parsed)) return parsed
  } catch { /* 首次运行或旧配置损坏时重新生成 */ }
  const config: BridgeConfig = { token: randomBytes(18).toString('base64url'), localPort: DEFAULT_LOCAL_PORT, lanPort: DEFAULT_LAN_PORT, createdAt: new Date().toISOString() }
  await writeFile(file, `${JSON.stringify(config, null, 2)}\n`, { mode: 0o600 })
  await chmod(file, 0o600).catch(() => {})
  return config
}

async function listen(server: Server, port: number, host: string): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const onError = (error: Error) => reject(error)
    server.once('error', onError)
    server.listen(port, host, () => { server.off('error', onError); resolve() })
  })
}

async function localRequest(config: BridgeConfig, pathname: string, init?: RequestInit): Promise<any> {
  let response: Response
  try {
    response = await fetch(`http://127.0.0.1:${config.localPort}${pathname}`, init)
  } catch {
    throw new Error(`本机验证码桥未启动或端口不可用（http://127.0.0.1:${config.localPort}），请先运行 npm run otp:bridge`)
  }
  const data = await response.json().catch(() => null) as any
  if (!response.ok) throw new Error(`本机验证码桥返回 ${response.status}${data?.error ? `：${data.error}` : ''}`)
  return data
}

function option(name: string, fallback?: string): string | undefined {
  const index = process.argv.indexOf(name)
  return index >= 0 && process.argv[index + 1] && !process.argv[index + 1].startsWith('--') ? process.argv[index + 1] : fallback
}

function printUsage() {
  console.log(`用法：
  npm run otp:bridge                         启动本机收码桥（监听 127.0.0.1:8787 和局域网:8788）
  npm run otp:status                         查看桥状态、当前最大编号和等待中的验证码数量
  npm run otp:wait -- --timeout 60           等待一条新短信并输出验证码 JSON
  npm run otp:wait -- --after-id 3 --consume 取编号大于 3 的最新验证码，并标记为已使用
  npm run otp:latest                         查看当前未过期的最新验证码
  npx tsx scripts/dev-otp-bridge.ts consume <id>  删除指定验证码

建议流程：先运行 status 记下 lastId，再触发网站发送验证码，最后运行 wait --after-id <lastId>。`)
}

async function waitForNewCode(afterId: number, timeoutSeconds: number, consume: boolean): Promise<OtpMessage | null> {
  const config = await loadOrCreateConfig()
  const deadline = Date.now() + timeoutSeconds * 1000
  while (Date.now() < deadline) {
    const remainingSeconds = Math.max(1, Math.ceil((deadline - Date.now()) / 1000))
    const query = new URLSearchParams({ afterId: String(afterId), wait: String(Math.min(remainingSeconds, MAX_WAIT_SECONDS)) })
    const data = await localRequest(config, `/latest?${query}`)
    if (data?.message) {
      if (consume) await localRequest(config, '/consume', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: data.message.id }) })
      return data.message as OtpMessage
    }
  }
  return null
}

async function main() {
  const command = process.argv[2] ?? 'help'
  if (command === 'help' || command === '--help' || command === '-h') return printUsage()
  const config = await loadOrCreateConfig()
  if (command === 'serve') {
    const store = new OtpStore()
    const lan = createLanServer(store, config.token, {
      onAccepted: () => console.log('[短信] 收到验证码短信并已入队；用 wait 获取（不打印内容）'),
      onPing: () => console.log('[连通性] 手机已访问本机地址'),
      onRejected: reason => console.log(`[短信] 收到 POST 但未入队：${reason}（不打印内容）`),
    })
    const local = createLocalServer(store)
    try {
      await listen(local, config.localPort, '127.0.0.1')
      await listen(lan, config.lanPort, '0.0.0.0')
    } catch (error) {
      if (local.listening) local.close()
      if (lan.listening) lan.close()
      console.error(`启动失败：${error instanceof Error ? error.message : String(error)}。请确认端口 ${config.localPort}/${config.lanPort} 未被占用。`)
      process.exitCode = 1
      return
    }
    const addresses = detectLanAddresses()
    const primary = addresses[0] ?? '127.0.0.1'
    console.log('开发验证码桥已启动（仅开发环境使用）')
    console.log(`- 本机读取：http://127.0.0.1:${config.localPort}`)
    console.log(`- iPhone 快捷指令 POST：http://${primary}:${config.lanPort}/sms/${config.token}`)
    console.log(`- iPhone Safari 连通性测试（同一地址直接打开）：http://${primary}:${config.lanPort}/sms/${config.token}`)
    console.log(`- 备用地址（同一 Wi‑Fi）：http://${osHostNameSafe()}.local:${config.lanPort}/sms/${config.token}`)
    console.log('验证码只保存在内存中，默认 5 分钟过期；日志不打印验证码。按 Ctrl+C 停止。')
    const stop = () => { local.close(); lan.close(); process.exit(0) }
    process.on('SIGINT', stop)
    process.on('SIGTERM', stop)
    await new Promise<void>(() => {})
    return
  }
  if (command === 'status') {
    console.log(JSON.stringify(await localRequest(config, '/health')))
    return
  }
  if (command === 'latest') {
    const afterId = Math.max(0, Number(option('--after-id', '0')) || 0)
    const consume = process.argv.includes('--consume')
    const query = new URLSearchParams({ afterId: String(afterId), ...(consume ? { consume: '1' } : {}) })
    console.log(JSON.stringify(await localRequest(config, `/latest?${query}`)))
    return
  }
  if (command === 'wait') {
    const timeoutSeconds = Math.max(1, Number(option('--timeout', '60')) || 60)
    const explicitAfterId = option('--after-id')
    let afterId = explicitAfterId !== undefined ? Math.max(0, Number(explicitAfterId) || 0) : 0
    if (explicitAfterId === undefined) {
      const health = await localRequest(config, '/health')
      afterId = Number(health.lastId) || 0
    }
    const message = await waitForNewCode(afterId, timeoutSeconds, process.argv.includes('--consume'))
    if (!message) {
      console.log(JSON.stringify({ ok: false, error: 'timeout', afterId }))
      process.exitCode = 2
      return
    }
    console.log(JSON.stringify({ ok: true, message }))
    return
  }
  if (command === 'consume') {
    const id = Number(process.argv[3])
    if (!Number.isInteger(id) || id <= 0) throw new Error('用法：npx tsx scripts/dev-otp-bridge.ts consume <id>')
    console.log(JSON.stringify(await localRequest(config, '/consume', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id }) })))
    return
  }
  printUsage()
  process.exitCode = 1
}

function osHostNameSafe(): string {
  // .local mDNS 名称兜底，避免 DHCP 更换 IP 后快捷指令立即失效。
  return hostname().replace(/\.local$/i, '')
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => {
    console.error(error instanceof Error ? error.message : String(error))
    process.exitCode = 1
  })
}
