/** 文件作用：服务端模块，负责请求校验、任务编排和受限业务结果。 */
import { createHash } from 'node:crypto'
import type { FieldSnapshot, PageOption } from '@recruitment/contracts'
import { fieldCatalog, platformFieldMappings, FIELD_CATALOG_VERSION } from '@recruitment/profile'
import { normalize } from './planner.js'

export const CATALOG_VERSION = FIELD_CATALOG_VERSION
export const siteKnowledge = { version: CATALOG_VERSION, aliases: fieldCatalog.filter(field => !field.legacy).map(({ path, aliases }) => ({ path, aliases })), mappings: platformFieldMappings }
export type OptionCacheEntry = { hostname: string; signature: string; catalogVersion: string; options: { label: string; value: string; path?: string[] }[]; expiresAt: number }
const ttl = 24 * 60 * 60 * 1000


export function cacheOptions(entries: OptionCacheEntry[], hostname: string, field: Pick<FieldSnapshot, 'label' | 'controlType'>, options: PageOption[], now: number): void {
  if (!options.length || options.length > 500 || !['select', 'search_select', 'cascade', 'popup', 'radio', 'checkbox'].includes(field.controlType)) return
  const signature = createHash('sha256').update(JSON.stringify({ field: normalize(field.label), controlType: field.controlType, vocabulary: options.map(({ label, value, path }) => ({ label, value, path })) })).digest('hex')
  const index = entries.findIndex(entry => entry.hostname === hostname && entry.signature === signature)
  const entry: OptionCacheEntry = { hostname, signature, catalogVersion: CATALOG_VERSION, options: options.map(({ label, value, path }) => ({ label, value, ...(path ? { path } : {}) })), expiresAt: now + ttl }
  if (index < 0) entries.push(entry); else entries[index] = entry
  while (entries.length > 500) entries.shift()
}


export function pruneOptions(entries: OptionCacheEntry[], now: number): OptionCacheEntry[] {
  return entries.filter(entry => entry.expiresAt > now && entry.catalogVersion === CATALOG_VERSION).slice(-500)
}
