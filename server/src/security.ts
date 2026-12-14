/** 文件作用：服务端模块，负责请求校验、任务编排和受限业务结果。 */
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { z } from 'zod'
import { isProfilePath } from '@recruitment/profile'
import type { FieldSnapshot, PageSnapshot } from '@recruitment/contracts'

export class ApiError extends Error {

  constructor(public statusCode: number, public code: string) { super(code) }
}


export function newToken(kind: 'workspace' | 'session'): string {
  return `${kind === 'workspace' ? 'ws' : 'ss'}_${randomBytes(32).toString('base64url')}`
}


export function tokenHash(token: string): string { return createHash('sha256').update(token).digest('hex') }


export function tokenMatches(token: string, hash: string): boolean {
  return timingSafeEqual(Buffer.from(tokenHash(token), 'hex'), Buffer.from(hash, 'hex'))
}

const forbiddenKeys = new Set(['__proto__', 'prototype', 'constructor', 'selector', 'cssSelector', 'xpath', 'js', 'javascript', 'script', 'html', 'rawHtml', 'rawResumeText', 'resumeText', 'apiKey', 'profilePath'])


export function validate<T>(schema: z.ZodType<T>, value: unknown): T {
  function walk(input: unknown): void {
    if (Array.isArray(input)) { input.forEach(walk); return }
    if (!input || typeof input !== 'object') return
    for (const [key, item] of Object.entries(input)) {
      if (forbiddenKeys.has(key)) throw new ApiError(400, 'unsafe_payload')
      walk(item)
    }
  }
  walk(value)
  function keys(current: z.ZodType, input: unknown): void {
    if (current instanceof z.ZodOptional || current instanceof z.ZodDefault || current instanceof z.ZodNullable) { keys(current.unwrap() as z.ZodType, input); return }
    if (current instanceof z.ZodObject && input && typeof input === 'object' && !Array.isArray(input)) {
      for (const [key, item] of Object.entries(input)) {
        if (!Object.hasOwn(current.shape, key)) throw new ApiError(400, 'unknown_property')
        keys(current.shape[key], item)
      }
    } else if (current instanceof z.ZodArray && Array.isArray(input)) input.forEach(item => keys(current.element as z.ZodType, item))
    else if (current instanceof z.ZodUnion) {
      const branch = current.options.find(option => (option as z.ZodType).safeParse(input).success)
      if (branch) keys(branch as z.ZodType, input)
    }
  }
  keys(schema, value)
  return schema.parse(value)
}


export function cleanUrl(raw: string, hostname?: string): string {
  let url: URL
  try { url = new URL(raw) } catch { throw new ApiError(400, 'invalid_page_url') }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || (hostname && url.hostname !== hostname)) {
    throw new ApiError(400, 'invalid_page_url')
  }
  url.search = ''; url.hash = ''
  return url.toString()
}


export function prohibited(field: Pick<FieldSnapshot, 'controlType' | 'label' | 'name' | 'ariaLabel'>): boolean {
  return ['file', 'captcha', 'consent', 'readonly'].includes(field.controlType) ||
    /password|passwd|captcha|verification.?code|otp|consent|privacy.?policy|同意|隐私条款|验证码|密码|短信验证|上传附件|上传文件/i.test(`${field.label} ${field.name} ${field.ariaLabel}`)
}


export function sanitizeSnapshot(snapshot: PageSnapshot): PageSnapshot {
  const ids = new Set<string>()
  const groupIds = new Set<string>()
  for (const field of snapshot.fields) {
    if (!field.fieldId || ids.has(field.fieldId)) throw new ApiError(400, 'duplicate_field_id')
    ids.add(field.fieldId)
    if (prohibited(field) && field.currentValue) throw new ApiError(400, 'prohibited_value')
    if (new Set(field.options.map(option => option.id)).size !== field.options.length) throw new ApiError(400, 'duplicate_option_id')
  }
  for (const group of snapshot.repeatableGroups) {
    if (groupIds.has(group.groupId) || !group.groupId) throw new ApiError(400, 'duplicate_group_id')
    groupIds.add(group.groupId)
    const indexes = new Set<number>()
    for (const record of group.records || []) {
      if (indexes.has(record.recordIndex) || record.recordIndex >= group.recordCount) throw new ApiError(400, 'invalid_record_structure')
      indexes.add(record.recordIndex)
      const owns = (fieldId: string) => snapshot.fields.find(field => field.fieldId === fieldId && field.sectionId === group.sectionId && field.recordIndex === record.recordIndex)
      if (record.gateFieldId && owns(record.gateFieldId)?.semanticRole !== 'record_gate') throw new ApiError(400, 'invalid_record_gate')
      if (new Set(record.detailFieldIds).size !== record.detailFieldIds.length || record.detailFieldIds.some(id => !owns(id) || owns(id)?.semanticRole)) throw new ApiError(400, 'invalid_record_details')
    }
  }
  return {
    ...snapshot,
    page: { ...snapshot.page, url: cleanUrl(snapshot.page.url, snapshot.page.hostname) },
    fields: snapshot.fields.map(({ domPath: _reference, ...field }) => ({ ...field, occupied: field.occupied || !!field.currentValue, currentValue: '' })),
    iframes: snapshot.iframes.map(({ framePath, accessible }) => ({ framePath, accessible })),
  }
}


export function allowedPath(path: string): boolean {
  return isProfilePath(path)
}


export function auditLabel(label: string): string {
  if (/https?:|@|\d{6,}|[<>]|bearer|api[_ -]?key/i.test(label)) return '[redacted label]'
  return label.slice(0, 100)
}


export class Limiter {
  private buckets = new Map<string, { start: number; count: number }>()

  take(key: string, max: number, now: number, windowMs = 60_000): void {
    for (const [id, bucket] of this.buckets) if (now - bucket.start >= windowMs) this.buckets.delete(id)
    let bucket = this.buckets.get(key)
    if (!bucket) {
      if (this.buckets.size >= 10_000) throw new ApiError(429, 'rate_limited')
      bucket = { start: now, count: 0 }; this.buckets.set(key, bucket)
    }
    if (++bucket.count > max) throw new ApiError(429, 'rate_limited')
  }
}
