/** 文件作用：跨端集成测试，在内存中运行真实模块和模拟浏览器接口。 */
import assert from 'node:assert/strict'
import { AssertionError } from 'node:assert'
import { readFile } from 'node:fs/promises'
import { webcrypto } from 'node:crypto'
import path from 'node:path'
import vm from 'node:vm'
import { build } from 'esbuild'

export const projectRoot = path.resolve(import.meta.dirname, '../..')
export const webOrigin = 'http://127.0.0.1:5186'
export const serverOrigin = 'http://127.0.0.1:4318'
export const extensionId = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'
export type Message = Record<string, any>
type Listener = (...args: any[]) => any
const copy = <T>(value: T): T => structuredClone(value)


export async function settle(turns = 8): Promise<void> {
  for (let index = 0; index < turns; index++) await new Promise<void>(resolve => setImmediate(resolve))
}


export class ChromeEvent {
  readonly listeners = new Set<Listener>()
  addListener = (listener: Listener) => { this.listeners.add(listener) }
  removeListener = (listener: Listener) => { this.listeners.delete(listener) }
  hasListener = (listener: Listener) => this.listeners.has(listener)
  hasListeners = () => this.listeners.size > 0
  emit = (...args: any[]) => [...this.listeners].map(listener => listener(...args))
}


export class Clock {
  now = Date.parse('2026-10-11T00:00:00.000Z')
  private sequence = 0
  private readonly tasks = new Map<number, { at: number; interval: number; callback: Listener; args: any[] }>()
  readonly Date: DateConstructor
  constructor() {
    const clock = this
    this.Date = class extends Date {
      constructor(value?: string | number) { super(value === undefined ? clock.now : value) }
      static now() { return clock.now }
    } as DateConstructor
  }
  setTimeout = (callback: Listener, delay = 0, ...args: any[]) => this.add(callback, delay, 0, args)
  setInterval = (callback: Listener, delay = 0, ...args: any[]) => this.add(callback, delay, Math.max(1, delay), args)
  clearTimeout = (id: number) => { this.tasks.delete(id) }
  clearInterval = (id: number) => { this.tasks.delete(id) }
  private add(callback: Listener, delay: number, interval: number, args: any[]) {
    const id = ++this.sequence
    this.tasks.set(id, { at: this.now + Math.max(0, delay), interval, callback, args })
    return id
  }

  async advance(milliseconds: number) {
    const end = this.now + milliseconds
    let ticks = 0
    while (true) {
      const next = [...this.tasks].filter(([, task]) => task.at <= end).sort((a, b) => a[1].at - b[1].at)[0]
      if (!next) break
      assert.ok(++ticks <= 1000, 'virtual timer runaway')
      const [id, task] = next
      this.now = task.at
      if (task.interval) task.at += task.interval
      else this.tasks.delete(id)
      task.callback(...task.args)
      await settle()
    }
    this.now = end
    await settle()
  }
  globals() {
    return { Date: this.Date, setTimeout: this.setTimeout, clearTimeout: this.clearTimeout, setInterval: this.setInterval, clearInterval: this.clearInterval }
  }
}


export class MemoryStorage {
  private data: Message
  readonly writes: Message[] = []
  readonly changed = new ChromeEvent()
  readonly accessLevels: string[] = []
  constructor(seed: Message = {}) { this.data = copy(seed) }
  snapshot(): Message { return copy(this.data) }
  get = async (keys?: string | string[] | Message | null, callback?: Listener) => {
    const result: Message = {}
    if (keys == null) Object.assign(result, copy(this.data))
    else for (const key of typeof keys === 'string' ? [keys] : Array.isArray(keys) ? keys : Object.keys(keys)) {
      if (key in this.data) result[key] = copy(this.data[key])
      else if (typeof keys === 'object' && !Array.isArray(keys) && keys !== null) result[key] = copy(keys[key])
    }
    callback?.(result)
    return result
  }
  set = async (items: Message, callback?: Listener) => {
    const changes: Message = {}
    for (const [key, value] of Object.entries(items)) {
      changes[key] = { oldValue: copy(this.data[key]), newValue: copy(value) }
      this.data[key] = copy(value)
    }
    this.writes.push(copy(items))
    this.changed.emit(changes, 'local')
    callback?.()
  }
  remove = async (keys: string | string[], callback?: Listener) => {
    for (const key of typeof keys === 'string' ? [keys] : keys) delete this.data[key]
    callback?.()
  }
  clear = async (callback?: Listener) => { this.data = {}; callback?.() }
  setAccessLevel = async (options: Message) => { this.accessLevels.push(options.accessLevel) }
}

export type FetchCall = { url: string; method: string; headers: Record<string, string>; body: any }

export class Network {
  readonly calls: FetchCall[] = []
  private readonly assertionFailures: Error[] = []
  handler: (call: FetchCall) => unknown | Promise<unknown> = call => { throw new Error(`unexpected_mock_request:${call.method}:${call.url}`) }
  fetch = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    const headers = Object.fromEntries(new Headers(init?.headers || (input instanceof Request ? input.headers : undefined)))
    const call: FetchCall = { url, method: init?.method || 'GET', headers, body: init?.body ? JSON.parse(String(init.body)) : undefined }
    this.calls.push(copy(call))
    try {
      const value = await this.handler(call)
      return value instanceof Response ? value : Response.json(value)
    } catch (error) {
      if (error instanceof AssertionError) this.assertionFailures.push(error)
      throw error
    }
  }

  assertClean() { if (this.assertionFailures.length) throw this.assertionFailures[0] }
}


export async function runBundle(entry: string, globals: Message = {}): Promise<{ exports: Message; context: vm.Context }> {
  const result = await build({ absWorkingDir: projectRoot, entryPoints: [entry], bundle: true, write: false, format: 'cjs', platform: 'browser', target: 'chrome120', logLevel: 'silent', define: { 'process.env.NODE_ENV': '"production"' } })
  assert.equal(result.outputFiles.length, 1)
  const module = { exports: {} }
  const context = vm.createContext({ module, exports: module.exports, URL, URLSearchParams, Request, Response, Headers, TextEncoder, TextDecoder, AbortController, structuredClone, crypto: webcrypto, console, ...globals })
  new vm.Script(result.outputFiles[0].text, { filename: entry }).runInContext(context, { timeout: 3000 })
  await settle()
  return { exports: module.exports, context }
}


export async function readManifest(): Promise<Message> {
  return JSON.parse(await readFile(path.join(projectRoot, 'extension/manifest.json'), 'utf8'))
}


export class ChromeHarness {
  readonly clock = new Clock()
  readonly storage: MemoryStorage
  readonly network = new Network()
  readonly onMessage = new ChromeEvent()
  readonly onRemoved = new ChromeEvent()
  readonly onUpdated = new ChromeEvent()
  readonly onAlarm = new ChromeEvent()
  readonly onInstalled = new ChromeEvent()
  readonly tabMessages: { tabId: number; message: Message }[] = []
  activeTab: Message | null = null
  scriptResult: unknown = null
  tabMessageHandler?: (tabId: number, message: Message) => unknown | Promise<unknown>
  readonly alarms = new Map<string, Message>()
  readonly registeredScripts: Message[] = []
  readonly createdTabs: Message[] = []
  sidePanelBehavior: Message | null = null
  readonly api: Message
  constructor(readonly manifest: Message, storage = new MemoryStorage()) {
    this.storage = storage
    this.api = {
      runtime: { id: extensionId, onMessage: this.onMessage, onInstalled: this.onInstalled, onStartup: new ChromeEvent(), getManifest: () => copy(manifest), getURL: (file: string) => `chrome-extension://${extensionId}/${file}` },
      storage: { local: storage, onChanged: storage.changed },
      alarms: { onAlarm: this.onAlarm, create: async (name: string, info: Message) => { this.alarms.set(name, copy(info)) }, clear: async (name: string) => this.alarms.delete(name), getAll: async () => [...this.alarms].map(([name, info]) => ({ name, ...info })) },
      tabs: {
        onRemoved: this.onRemoved, onUpdated: this.onUpdated,
        query: async () => this.activeTab ? [copy(this.activeTab)] : [], get: async (id: number) => ({ id, url: `${webOrigin}/fixture` }),
        sendMessage: async (tabId: number, message: Message) => { this.tabMessages.push({ tabId, message: copy(message) }); return this.tabMessageHandler?.(tabId, message) },
        create: async (properties: Message) => { this.createdTabs.push(copy(properties)); return { id: 999, ...properties } },
      },
      sidePanel: {
        setPanelBehavior: async (behavior: Message) => { this.sidePanelBehavior = copy(behavior) },
        open: async () => {},
      },
      action: { onClicked: new ChromeEvent() },
      scripting: {
        executeScript: async (details: Message) => details.func ? [{ result: this.scriptResult }] : [],
        registerContentScripts: async (scripts: Message[]) => { this.registeredScripts.push(...copy(scripts)) },
        unregisterContentScripts: async ({ ids }: Message = {}) => { for (let index = this.registeredScripts.length - 1; index >= 0; index--) if (!ids?.length || ids.includes(this.registeredScripts[index].id)) this.registeredScripts.splice(index, 1) },
        getRegisteredContentScripts: async ({ ids }: Message = {}) => this.registeredScripts.filter(script => !ids?.length || ids.includes(script.id)),
      },
    }
    this.api.runtime.sendMessage = (message: Message, callback?: Listener) => this.send(message).then(result => { callback?.(result); return result })
  }

  async start() {
    await runBundle('extension/src/background.ts', { chrome: this.api, fetch: this.network.fetch, ...this.clock.globals() })
    this.network.assertClean()
  }

  async transport(tabId = 41, url = `${webOrigin}/fixture`) {
    const sender = { id: extensionId, url, origin: new URL(url).origin, frameId: 0, tab: { id: tabId, url } }
    const chrome = { ...this.api, runtime: { ...this.api.runtime, sendMessage: (message: Message) => this.send(message, sender) } }
    const { exports } = await runBundle('extension/src/client.ts', { chrome, ...this.clock.globals() })
    assert.equal(typeof exports.ExtensionTransport, 'function')
    return new exports.ExtensionTransport()
  }

  async send(message: Message, sender: Message = { id: extensionId, url: `chrome-extension://${extensionId}/sidepanel.html` }): Promise<any> {
    assert.ok(this.onMessage.hasListeners(), 'background must register runtime.onMessage')
    const response = await new Promise((resolve, reject) => {
      let replied = false
      let asynchronous = false
      const timeout = setTimeout(() => reject(new Error(`no_runtime_response:${message.op || message.type}`)), 1500)
      const respond = (value: any) => {
        if (replied) return
        replied = true
        clearTimeout(timeout)
        resolve(copy(value))
      }
      try {
        for (const listener of this.onMessage.listeners) {
          const result = listener(copy(message), copy(sender), respond)
          if (result === true) asynchronous = true
          else if (result?.then) { asynchronous = true; Promise.resolve(result).then(value => { if (value !== undefined) respond(value) }, error => { clearTimeout(timeout); reject(error) }) }
        }
        if (!asynchronous && !replied) { clearTimeout(timeout); resolve(undefined) }
      } catch (error) { clearTimeout(timeout); reject(error) }
    })
    this.network.assertClean()
    return response
  }

  async retryAlarms() {
    assert.ok(this.alarms.size > 0, 'worker must schedule a durable retry alarm')
    for (const [name] of this.alarms) this.onAlarm.emit({ name, scheduledTime: this.clock.now })
    await settle(16)
    this.network.assertClean()
  }
}


export function bridgeWindow(clock: Clock, url = `${webOrigin}/`) {
  const listeners = new Map<string, Set<Listener>>()
  const posts: { data: Message; targetOrigin: string }[] = []
  const location = new URL(url)
  const makeElement = (tagName = 'div'): Message => {
    const attributes = new Map<string, string>()
    const element: Message = {
      nodeType: 1, tagName: tagName.toUpperCase(), nodeName: tagName.toUpperCase(), ownerDocument: undefined,
      isConnected: false, parentElement: null, parentNode: null, childNodes: [], children: [], style: {}, dataset: {},
      textContent: '', querySelectorAll: () => [], querySelector: () => null, closest: () => null, matches: () => false,
      setAttribute: (name: string, value: string) => { attributes.set(name, String(value)) }, getAttribute: (name: string) => attributes.get(name) || null,
      hasAttribute: (name: string) => attributes.has(name), removeAttribute: (name: string) => { attributes.delete(name) },
      addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => true,
      getRootNode: () => element,
    }
    return element
  }
  const document: Message = { nodeType: 9, URL: url, title: 'Workspace', querySelectorAll: () => [], querySelector: () => null, getElementById: () => null, addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => true }
  document.createElement = (tagName: string) => { const element = makeElement(tagName); element.ownerDocument = document; return element }
  document.createElementNS = (_namespace: string, tagName: string) => document.createElement(tagName)
  document.documentElement = document.createElement('html')
  document.head = document.createElement('head')

  document.body = null
  const window: Message = {
    ...clock.globals(), location, document, top: null, self: null,
    addEventListener: (name: string, listener: Listener) => { if (!listeners.has(name)) listeners.set(name, new Set()); listeners.get(name)!.add(listener) },
    removeEventListener: (name: string, listener: Listener) => { listeners.get(name)?.delete(listener) },
    postMessage: (data: Message, targetOrigin: string) => { assert.equal(targetOrigin, location.origin, 'bridge response must use exact targetOrigin'); posts.push({ data: copy(data), targetOrigin }) },
  }
  window.self = window
  window.top = window
  document.defaultView = window
  const emit = async (name: string, event: Message = {}) => { for (const listener of [...listeners.get(name) || []]) listener(event); await settle() }
  return { window, document, location, posts, emit, listeners }
}


export async function contentHarness(worker: ChromeHarness, url = `${webOrigin}/`) {
  const dom = bridgeWindow(worker.clock, url)
  const runtimeCalls: Message[] = []
  const sender = { id: extensionId, url, origin: new URL(url).origin, frameId: 0, tab: { id: 41, url } }
  const chrome = {
    ...worker.api,
    runtime: {
      ...worker.api.runtime, onMessage: new ChromeEvent(),
      sendMessage: (message: Message, callback?: Listener) => {
        runtimeCalls.push(copy(message))
        return worker.send(message, sender).then(result => { callback?.(result); return result })
      },
    },
  }
  await runBundle('extension/src/content.ts', { chrome, window: dom.window, document: dom.document, location: dom.location, fetch: worker.network.fetch, ...worker.clock.globals() })

  const request = async (type: string, payload: Message = {}, requestId = `synthetic-${type}`) => {
    const index = dom.posts.length
    await dom.emit('message', { source: dom.window, origin: dom.location.origin, data: { source: 'recruitment-web', type, requestId, payload } })
    const deadline = Date.now() + 3000
    while (!dom.posts.slice(index).some(post => post.data.requestId === requestId) && Date.now() < deadline) {
      await new Promise<void>(resolve => setTimeout(resolve, 10))
    }
    worker.network.assertClean()
    const response = dom.posts.slice(index).find(post => post.data.requestId === requestId)?.data
    assert.ok(response, `content bridge must respond to ${type}`)
    assert.equal(response.source, 'recruitment-extension')
    return response
  }
  return { ...dom, request, runtimeCalls }
}
