/** Development-only helpers for naming and classifying captured site assets. */

export type SourceAssetKind = 'html' | 'js' | 'css' | 'map' | 'font' | 'image'

export function slugifySiteName(value: string): string {
  const slug = value.trim().toLowerCase().replace(/[^a-z0-9\u4e00-\u9fff]+/g, '-').replace(/^-+|-+$/g, '')
  return slug.slice(0, 80) || 'site'
}

export function safeAssetName(value: string): string {
  let pathname = value
  try {
    pathname = new URL(value).pathname
  } catch {
    pathname = value.split(/[?#]/, 1)[0] || ''
  }
  const name = pathname.split('/').filter(Boolean).at(-1) || 'asset'
  return name.replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 140) || 'asset'
}

export function safeDisplayUrl(value: string): string {
  try {
    const url = new URL(value)
    url.username = ''
    url.password = ''
    return `${url.origin}${url.pathname}`
  } catch {
    return 'about:blank'
  }
}

export function classifyAsset(resourceType: string, url: string, contentType = ''): SourceAssetKind | null {
  const lowerUrl = url.toLowerCase()
  const lowerType = contentType.toLowerCase()
  if (lowerUrl.includes('.map') || lowerType.includes('sourcemap') || lowerType.includes('json')) {
    if (lowerUrl.includes('.map')) return 'map'
  }
  if (resourceType === 'document' || lowerType.includes('text/html')) return 'html'
  if (resourceType === 'script' || lowerType.includes('javascript') || lowerType.includes('ecmascript')) {
    return lowerUrl.endsWith('.map') ? 'map' : 'js'
  }
  if (resourceType === 'stylesheet' || lowerType.includes('text/css')) return 'css'
  if (resourceType === 'font' || lowerType.includes('font')) return 'font'
  if (resourceType === 'image' && lowerType.includes('image')) return 'image'
  return null
}

export function sourceMapReferences(script: string): string[] {
  return [...script.matchAll(/\/\/[#@]\s*sourceMappingURL=([^\s'"]+)/g)]
    .map(match => match[1])
    .filter(reference => reference && !reference.startsWith('data:'))
}

export function timestampDirectory(date = new Date()): string {
  return date.toISOString().replace(/[:.]/g, '-')
}

export function shortError(error: unknown): string {
  return error instanceof Error ? error.message.replace(/\s+/g, ' ').slice(0, 500) : String(error).slice(0, 500)
}
