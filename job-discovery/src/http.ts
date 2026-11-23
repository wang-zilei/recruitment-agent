/** Bounded credential-free HTTP transport; redirects cannot escape the source allowlist. */
import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { Evidence } from "./contracts.ts";

const execFileAsync = promisify(execFile);
const MAX_BYTES = 4 * 1024 * 1024;
const sensitiveQuery = /token|cookie|signature|csrf|session|password|authorization|secret|ticket/i;
export class CollectionError extends Error {
  constructor(public readonly code: "restricted" | "unavailable" | "schema_changed", message: string) { super(message); }
}
export interface RequestSpec { url: string; method: "GET" | "POST"; body?: unknown }
export interface ResponseData { status: number; headers: Record<string, string>; text: string }
export type Transport = (request: RequestSpec, timeoutMs: number) => Promise<ResponseData>;
export interface Budget { requests: number; max: number; deadline: number }

/** Strip unneeded query context before recording an evidence URL. */
export function cleanUrl(value: string): string {
  const url = new URL(value);
  if (url.username || url.password) throw new CollectionError("restricted", "credential_url_rejected");
  for (const key of [...url.searchParams.keys()]) if (sensitiveQuery.test(key)) url.searchParams.delete(key);
  url.hash = "";
  return url.toString();
}

/** Fetch with no cookie jar or inherited authentication. */
export const fetchTransport: Transport = async (request, timeoutMs) => {
  const response = await fetch(request.url, {
    method: request.method, redirect: "manual", credentials: "omit",
    signal: AbortSignal.timeout(timeoutMs),
    headers: { accept: "application/json,text/html", ...(request.body === undefined ? {} : { "content-type": "application/json" }) },
    body: request.body === undefined ? undefined : JSON.stringify(request.body),
  });
  const reader = response.body?.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  if (reader) {
    try {
      while (true) {
        const item = await reader.read();
        if (item.done) break;
        size += item.value.length;
        if (size > MAX_BYTES) throw new CollectionError("unavailable", "response_size_limit");
        chunks.push(item.value);
      }
    } finally { await reader.cancel().catch(() => {}); }
  }
  const charset = /charset=([^;\s]+)/i.exec(response.headers.get("content-type") ?? "")?.[1] ?? "utf-8";
  return { status: response.status, headers: Object.fromEntries(response.headers), text: new TextDecoder(charset).decode(Buffer.concat(chunks)) };
};

/** Optional curl transport handles local network differences without using any browser state. */
export const curlTransport: Transport = async (request, timeoutMs) => {
  const args = ["--disable", "--silent", "--show-error", "--max-time", String(Math.ceil(timeoutMs / 1000)), "--max-filesize", String(MAX_BYTES), "--dump-header", "-", "--request", request.method, "--header", "accept: application/json,text/html"];
  if (request.body !== undefined) args.push("--header", "content-type: application/json", "--data-raw", JSON.stringify(request.body));
  args.push("--url", request.url);
  const { stdout } = await execFileAsync("curl", args, { encoding: "buffer", maxBuffer: MAX_BYTES + 64 * 1024, timeout: timeoutMs + 1500, env: { PATH: process.env.PATH, HOME: "/nonexistent", LANG: "C.UTF-8" } });
  const headerEnd = stdout.indexOf("\r\n\r\n");
  if (headerEnd < 0) throw new CollectionError("unavailable", "invalid_http_response");
  const lines = stdout.subarray(0, headerEnd).toString("utf8").split("\r\n");
  const status = Number(/^HTTP\/\S+\s+(\d+)/.exec(lines.shift() ?? "")?.[1]);
  const headers: Record<string, string> = {};
  for (const line of lines) {
    const at = line.indexOf(":");
    if (at > 0) headers[line.slice(0, at).toLowerCase()] = line.slice(at + 1).trim();
  }
  const charset = /charset=([^;\s]+)/i.exec(headers["content-type"] ?? "")?.[1] ?? "utf-8";
  return { status, headers, text: new TextDecoder(charset).decode(stdout.subarray(headerEnd + 4)) };
};

export class HttpClient {
  readonly evidence: Evidence[] = [];
  requests = 0;
  private lastRequestAt = 0;
  constructor(private hosts: string[], private budget: Budget, private maxRequests: number, private intervalMs: number, private timeoutMs: number, private transport: Transport = fetchTransport) {}

  /** Execute only a registry-owned public request; stop on access controls or request budgets. */
  async request(url: string, body?: unknown): Promise<ResponseData> {
    return this.send({ url, method: body === undefined ? "GET" : "POST", body }, 0);
  }

  private async send(request: RequestSpec, redirects: number): Promise<ResponseData> {
    const url = new URL(request.url);
    if (url.protocol !== "https:" || !this.hosts.includes(url.hostname) || url.username || url.password || [...url.searchParams.keys()].some(key => sensitiveQuery.test(key))) {
      throw new CollectionError("restricted", "url_outside_public_allowlist");
    }
    if (Date.now() > this.budget.deadline || this.requests >= this.maxRequests || this.budget.requests >= this.budget.max) {
      throw new CollectionError("unavailable", "request_or_time_budget_exhausted");
    }
    const wait = Math.max(0, this.intervalMs - (Date.now() - this.lastRequestAt));
    if (wait) await new Promise(resolve => setTimeout(resolve, wait));
    if (Date.now() >= this.budget.deadline) throw new CollectionError("unavailable", "time_budget_exhausted");
    this.requests++; this.budget.requests++; this.lastRequestAt = Date.now();
    let result: ResponseData;
    try { result = await this.transport(request, Math.min(this.timeoutMs, this.budget.deadline - Date.now())); }
    catch (error) {
      if (error instanceof CollectionError) throw error;
      throw new CollectionError("unavailable", "network_error_or_timeout");
    }
    this.evidence.push({ url: cleanUrl(url.toString()), method: request.method, http_status: result.status, content_type: result.headers["content-type"] ?? "", bytes: Buffer.byteLength(result.text), sha256: createHash("sha256").update(result.text).digest("hex"), fetched_at: new Date().toISOString() });
    if ([401, 403, 429].includes(result.status)) throw new CollectionError("restricted", `http_${result.status}_stop`);
    if (result.status >= 300 && result.status < 400) {
      if (redirects >= 3 || !result.headers.location) throw new CollectionError("restricted", "redirect_limit_or_missing_location");
      const target = new URL(result.headers.location, url);
      if (/login|passport|captcha|hunter\./i.test(target.toString())) throw new CollectionError("restricted", "login_or_unrelated_portal_redirect");
      const method = result.status === 303 || ([301, 302].includes(result.status) && request.method === "POST") ? "GET" : request.method;
      return this.send({ url: target.toString(), method, body: method === "GET" ? undefined : request.body }, redirects + 1);
    }
    if (result.status < 200 || result.status >= 300) throw new CollectionError("unavailable", `http_${result.status}`);
    if (result.text.trim().startsWith("{")) {
      let authError: unknown;
      try { authError = JSON.parse(result.text).error; } catch { /* Non-JSON bodies are validated by the owning parser. */ }
      if (typeof authError === "string" && /^(NotLogin|Unauthorized|LoginRequired)$/i.test(authError)) {
        throw new CollectionError("restricted", "login_required_response");
      }
    }
    if (/京东.{0,10}登录|京东.{0,10}登[录錄]|字节跳动猎头平台|verify you are human|captcha challenge/i.test(result.text.slice(0,6000))) throw new CollectionError("restricted", "login_or_unrelated_portal_html");
    return result;
  }

  /** A 200 HTML shell or malformed JSON is not a successful API response. */
  async json(url: string, body?: unknown): Promise<unknown> {
    const response = await this.request(url, body);
    if (!response.headers["content-type"]?.includes("json")) throw new CollectionError("restricted", "expected_json_received_html_shell");
    try { return JSON.parse(response.text); }
    catch { throw new CollectionError("schema_changed", "invalid_json_response"); }
  }
}
