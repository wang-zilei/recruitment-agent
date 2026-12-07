/** URL 规范化与来源主键生成；不保存原始 URL 清单。 */
import { createHash } from 'node:crypto';

const TRACKING_PARAM_NAMES = new Set([
  'click_id',
  'fbclid',
  'gclid',
  'msclkid',
  '_t',
  'spm',
  'spm_id_from',
  'yclid',
]);

const PAGINATION_PARAM_NAMES = new Set([
  'current',
  'limit',
  'offset',
  'page',
  'pageindex',
  'pageno',
  'pagenum',
  'pagesize',
  'per_page',
  'perpage',
  'start',
]);

const SENSITIVE_PARAM_NAMES = new Set([
  'access_token',
  'api_key',
  'apikey',
  'auth',
  'authorization',
  'code',
  'id_token',
  'key',
  'session',
  'session_id',
  'sessionid',
  'sig',
  'sign',
  'signature',
  'ticket',
  'token',
]);

export class UnsafeSourceUrlError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UnsafeSourceUrlError';
  }
}

function isPrivateIpv4(hostname: string): boolean {
  if (!/^\d{1,3}(?:\.\d{1,3}){3}$/.test(hostname)) return false;
  const octets = hostname.split('.').map(Number);
  if (octets.some((part) => part > 255)) return false;
  const [a = 0, b = 0] = octets;
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 100 && b >= 64 && b <= 127) ||
    a >= 224
  );
}

function isPrivateHostname(hostname: string): boolean {
  const host = hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (host === 'localhost' || host.endsWith('.localhost')) return true;
  if (host.endsWith('.local') || host.endsWith('.internal') || host.endsWith('.lan')) return true;
  if (isPrivateIpv4(host)) return true;
  return (
    host === '::' ||
    host === '::1' ||
    host.startsWith('fc') ||
    host.startsWith('fd') ||
    host.startsWith('fe8') ||
    host.startsWith('fe9') ||
    host.startsWith('fea') ||
    host.startsWith('feb') ||
    host.startsWith('::ffff:127.') ||
    host.startsWith('::ffff:10.') ||
    host.startsWith('::ffff:192.168.')
  );
}

function isTrackingParameter(name: string): boolean {
  const lower = name.toLowerCase();
  return lower.startsWith('utm_') || TRACKING_PARAM_NAMES.has(lower);
}

function isPaginationParameter(name: string): boolean {
  return PAGINATION_PARAM_NAMES.has(name.toLowerCase());
}

function assertSafeQuery(url: URL): void {
  for (const [name] of url.searchParams) {
    if (SENSITIVE_PARAM_NAMES.has(name.toLowerCase())) {
      throw new UnsafeSourceUrlError(`URL contains a sensitive query parameter: ${name.toLowerCase()}`);
    }
  }
}

/** 规范化可作为 OfficialSource 入口的公开 HTTP(S) URL。 */
export function canonicalizeEntryUrl(rawUrl: string): string {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new UnsafeSourceUrlError('entry URL is not a valid absolute URL');
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new UnsafeSourceUrlError('entry URL must use http or https');
  }
  if (url.username || url.password) {
    throw new UnsafeSourceUrlError('entry URL must not contain userinfo');
  }
  if (isPrivateHostname(url.hostname)) {
    throw new UnsafeSourceUrlError('entry URL must not target a private or local host');
  }

  assertSafeQuery(url);
  url.hostname = url.hostname.toLowerCase();
  url.port = url.port === (url.protocol === 'https:' ? '443' : '80') ? '' : url.port;
  url.hash = '';

  const keptParams: Array<[string, string]> = [];
  for (const [name, value] of url.searchParams) {
    if (!isTrackingParameter(name) && !isPaginationParameter(name)) keptParams.push([name, value]);
  }
  keptParams.sort(([aName, aValue], [bName, bValue]) => {
    const keyOrder = aName.localeCompare(bName);
    return keyOrder !== 0 ? keyOrder : aValue.localeCompare(bValue);
  });
  url.search = '';
  for (const [name, value] of keptParams) url.searchParams.append(name, value);
  return url.toString();
}

/** 由规范化入口 URL 生成稳定来源主键。 */
export function createSourceId(rawUrl: string): string {
  const canonicalUrl = canonicalizeEntryUrl(rawUrl);
  const digest = createHash('sha256').update(canonicalUrl, 'utf8').digest('hex');
  return `src_${digest}`;
}

/** 返回规范化入口 URL 的精确主机名。 */
export function entryUrlHostname(rawUrl: string): string {
  return new URL(canonicalizeEntryUrl(rawUrl)).hostname.toLowerCase();
}
