/** 文件作用：网页端测试，使用测试占位值验证解析、存储、备份和连接。 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { extensionRequest } from '../src/lib/bridge'

test('PING accepts owned cache only; mismatch, absent connection and worker errors stay failures', async () => {
  const listeners = new Set<(event: MessageEvent) => void>()
  let payload: unknown = { installId: 'synthetic-install', version: '0.1.0', connected: true, workspaceId: 'own-workspace' }
  let type = 'STATUS'
  const origin = 'http://127.0.0.1:5186'
  const view = {
    setTimeout, clearTimeout,
    addEventListener: (_name: string, listener: (event: MessageEvent) => void) => listeners.add(listener),
    removeEventListener: (_name: string, listener: (event: MessageEvent) => void) => listeners.delete(listener),
    postMessage: (data: { requestId: string }, target: string) => {
      assert.equal(target, origin)
      queueMicrotask(() => {
        const response = { source: 'recruitment-extension', type, requestId: data.requestId, payload }
        for (const listener of [...listeners]) listener({ source: view, origin, data: response } as unknown as MessageEvent)
      })
    },
  }
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, 'window')
  const previousLocation = Object.getOwnPropertyDescriptor(globalThis, 'location')
  Object.defineProperty(globalThis, 'window', { configurable: true, value: view })
  Object.defineProperty(globalThis, 'location', { configurable: true, value: { origin } })
  const credentials = { workspaceId: 'own-workspace', token: 'synthetic-workspace-token' }
  try {
    assert.equal((await extensionRequest('PING', credentials)).workspaceId, credentials.workspaceId)
    payload = { installId: 'synthetic-install', version: '0.1.0', connected: true, workspaceId: 'other-workspace' }
    await assert.rejects(extensionRequest('PING', credentials), /当前工作区/)
    payload = { installId: 'synthetic-install', version: '0.1.0', workspaceId: 'own-workspace' }
    await assert.rejects(extensionRequest('PING', credentials), /当前工作区/)
    type = 'ERROR'; payload = { connected: false }
    await assert.rejects(extensionRequest('SYNC', credentials), /失败/)
    assert.equal(listeners.size, 0)
  } finally {
    if (previousWindow) Object.defineProperty(globalThis, 'window', previousWindow); else Reflect.deleteProperty(globalThis, 'window')
    if (previousLocation) Object.defineProperty(globalThis, 'location', previousLocation); else Reflect.deleteProperty(globalThis, 'location')
  }
})
