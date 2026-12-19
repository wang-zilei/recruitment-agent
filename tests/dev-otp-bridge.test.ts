/** 文件作用：验证开发验证码桥的提取规则、内存过期与 HTTP 接口。 */
import test from 'node:test'
import assert from 'node:assert/strict'
import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { createLanServer, createLocalServer, OtpStore, parseOtpCode } from '../scripts/dev-otp-bridge'

function listen(server: Server): Promise<number> {
  return new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => {
      server.off('error', reject)
      resolve((server.address() as AddressInfo).port)
    })
  })
}

function close(server: Server): Promise<void> {
  return new Promise(resolve => server.close(() => resolve()))
}

test('parseOtpCode 只提取关键词附近唯一的验证码', () => {
  assert.equal(parseOtpCode('【腾讯】验证码 123456，5分钟内有效。'), '123456')
  assert.equal(parseOtpCode('您的动态码为：０１２３４５，请妥善保管。'), '012345')
  assert.equal(parseOtpCode('Your verification code is 482910.'), '482910')
  assert.equal(parseOtpCode('482910 是您的登录验证码，请勿泄露。'), '482910')
  assert.equal(parseOtpCode('订单号 1234567890123，验证码 234567。'), '234567')
  assert.equal(parseOtpCode('验证码发送过于频繁，请稍后再试。'), null)
  assert.equal(parseOtpCode('验证码 111111，请勿泄露；验证码 222222。'), null)
  assert.equal(parseOtpCode('尾号 8899 的订单已发货。'), null)
})

test('OtpStore 在有效期内返回最新验证码并支持使用后删除', async () => {
  let current = 1_000_000
  const store = new OtpStore({ ttlMs: 5_000, now: () => current })
  assert.equal(store.add({ text: '验证码 123456' }).accepted, true)
  current += 3_000
  assert.deepEqual(store.add({ text: '验证码 123456' }).reason, 'duplicate')
  assert.equal(store.latestAfter(0)?.code, '123456')
  current += 6_000
  assert.equal(store.latestAfter(0), null)

  const waiting = store.waitFor(1, 1_000)
  assert.equal(store.add({ text: '【测试】验证码 654321' }).accepted, true)
  assert.equal((await waiting)?.code, '654321')
  assert.equal(store.latestAfter(1)?.id, 2)
  assert.equal(store.consume(2), true)
  assert.equal(store.latestAfter(1), null)
  assert.deepEqual(store.stats(), { pending: 0, lastId: 2 })
})

test('局域网入口校验令牌并接收短信，本机入口读取最新验证码', async () => {
  const store = new OtpStore()
  const token = 'dev-token-1234567890'
  const lan = createLanServer(store, token)
  const local = createLocalServer(store)
  const lanPort = await listen(lan)
  const localPort = await listen(local)
  try {
    const bad = await fetch(`http://127.0.0.1:${lanPort}/sms/wrong-token`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: '验证码 123456' }) })
    assert.equal(bad.status, 403)

    const ping = await fetch(`http://127.0.0.1:${lanPort}/sms/${token}`)
    assert.equal(ping.status, 200)
    assert.match(await ping.text(), /已连通/)

    const received = await fetch(`http://127.0.0.1:${lanPort}/sms/${token}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: '【测试】验证码 482910，5分钟内有效。' }) })
    assert.equal(received.status, 200)
    assert.deepEqual(await received.json(), { ok: true, accepted: true })

    const health = await (await fetch(`http://127.0.0.1:${localPort}/health`)).json() as { pending: number; lastId: number }
    assert.equal(health.pending, 1)
    assert.equal(health.lastId, 1)

    const latest = await (await fetch(`http://127.0.0.1:${localPort}/latest?afterId=0`)).json() as { message: { id: number; code: string } }
    assert.equal(latest.message.id, 1)
    assert.equal(latest.message.code, '482910')

    const consumed = await fetch(`http://127.0.0.1:${localPort}/consume`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: latest.message.id }) })
    assert.equal(consumed.status, 200)
    assert.deepEqual(await consumed.json(), { ok: true })

    const empty = await (await fetch(`http://127.0.0.1:${localPort}/latest?afterId=0`)).json() as { message: unknown }
    assert.equal(empty.message, null)
  } finally {
    await close(lan)
    await close(local)
  }
})

test('本机入口长轮询会等待新短信，丢弃没有验证码的消息', async () => {
  const store = new OtpStore()
  const lan = createLanServer(store, 'dev-token-1234567890')
  const local = createLocalServer(store)
  const lanPort = await listen(lan)
  const localPort = await listen(local)
  try {
    const invalid = await fetch(`http://127.0.0.1:${lanPort}/sms/dev-token-1234567890`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: '验证码发送过于频繁' }) })
    assert.deepEqual(await invalid.json(), { ok: true, accepted: false, reason: 'no_code' })

    const waiting = fetch(`http://127.0.0.1:${localPort}/latest?afterId=0&wait=2`)
    await new Promise(resolve => setTimeout(resolve, 30))
    await fetch(`http://127.0.0.1:${lanPort}/sms/dev-token-1234567890`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: '验证码：135790' }) })
    const result = await (await waiting).json() as { message: { code: string } }
    assert.equal(result.message.code, '135790')
  } finally {
    await close(lan)
    await close(local)
  }
})

test('局域网入口把失败原因上报为诊断事件，不包含短信内容', async () => {
  const reasons: string[] = []
  const token = 'dev-token-1234567890'
  const lan = createLanServer(new OtpStore(), token, { onRejected: reason => reasons.push(reason) })
  const port = await listen(lan)
  try {
    await fetch(`http://127.0.0.1:${port}/sms/wrong-token`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: '验证码 123456' }) })
    await fetch(`http://127.0.0.1:${port}/sms/${token}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({}) })
    await fetch(`http://127.0.0.1:${port}/sms/${token}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: '验证码发送过于频繁' }) })
    await fetch(`http://127.0.0.1:${port}/sms/${token}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{bad json' })
    assert.deepEqual(reasons, ['forbidden', 'missing_text', 'no_code', 'invalid_json'])
  } finally {
    await close(lan)
  }
})
