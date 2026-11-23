/** Preserve original job text, source dates and explicit requirement evidence. */
import { createHash } from "node:crypto";
import { load } from "cheerio";
import { parseExpressionAt } from "acorn";
import { JobSchema, type Job } from "./contracts.ts";
import { CollectionError } from "./http.ts";

/** Convert public HTML fragments to plain text with an HTML parser, never execute scripts. */
export function plain(value: unknown): string {
  if (typeof value !== "string") return "";
  if (!/<[a-z!/][^>]*>/i.test(value)) return value.replace(/\r/g, "").trim();
  const $ = load(value);
  $("script,style,noscript").remove();
  $("br").replaceWith("\n");
  $("p,li,div,h1,h2,h3,blockquote").append("\n");
  return $.root().text().replace(/\u00a0/g, " ").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
}

/** Keep unknown dates empty; timezone-less official Chinese dates use Asia/Shanghai. */
export function sourceDate(value: unknown): string | null {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value === "number") {
    if (!Number.isFinite(value) || value <= 0) return null;
    const date = new Date(value < 1e12 ? value * 1000 : value);
    return Number.isNaN(date.getTime()) ? null : date.toISOString();
  }
  if (typeof value !== "string") return null;
  let candidate = value.trim();
  const parts = /^(\d{4})-(\d{2})-(\d{2})/.exec(candidate);
  if (!parts) return null;
  const [year, month, day] = parts.slice(1).map(Number);
  if (month < 1 || month > 12 || day < 1 || day > new Date(Date.UTC(year, month, 0)).getUTCDate()) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(candidate)) candidate += "T00:00:00+08:00";
  else if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(candidate)) candidate = candidate.replace(" ", "T") + "+08:00";
  else if (!/^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/.test(candidate)) return null;
  const date = new Date(candidate);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/** Use a whitelist AST interpreter for embedded SSR data, including literal undefined, not eval. */
export function readInitialState(html: string): Record<string, unknown> {
  const $ = load(html);
  const script = $("script").toArray().map(node => $(node).html() ?? "").find(text => text.includes("window.__INITIAL_DATA__"));
  if (!script) throw new CollectionError("schema_changed", "missing_baidu_initial_state");
  const marker = /window\.__INITIAL_DATA__\s*=\s*/.exec(script);
  if (!marker) throw new CollectionError("schema_changed", "invalid_baidu_initial_state");
  try {
    const ast = parseExpressionAt(script, marker.index + marker[0].length, { ecmaVersion: "latest" });
    return decodeAst(ast) as Record<string, unknown>;
  } catch { throw new CollectionError("schema_changed", "unsafe_or_invalid_embedded_state"); }
}

function decodeAst(node: any): unknown {
  if (node.type === "Literal" && (node.value === null || ["string", "number", "boolean"].includes(typeof node.value))) return node.value;
  if (node.type === "Identifier" && node.name === "undefined") return null;
  if (node.type === "UnaryExpression" && node.operator === "-" && node.argument.type === "Literal" && typeof node.argument.value === "number") return -node.argument.value;
  if (node.type === "ArrayExpression") return node.elements.map((item: any) => item ? decodeAst(item) : null);
  if (node.type === "ObjectExpression") {
    const object = Object.create(null) as Record<string, unknown>;
    for (const prop of node.properties) {
      if (prop.type !== "Property" || prop.computed || prop.method || prop.kind !== "init") throw new Error("unsupported property");
      const key = prop.key.type === "Identifier" ? prop.key.name : prop.key.value;
      if (typeof key !== "string" || ["__proto__", "constructor", "prototype"].includes(key)) throw new Error("unsafe key");
      object[key] = decodeAst(prop.value);
    }
    return object;
  }
  throw new Error("unsupported expression");
}

export interface RawJob {
  sourceJobId: string; title: string; description: string; requirements: string;
  locations?: string[]; department?: string | null; jobFamily?: string | null;
  batch?: string | null; recruitingType?: Job["recruiting_type"];
  postedAt?: unknown; updatedAt?: unknown; dateEvidence?: Record<string,string>;
  sourceUrl: string; endpointUrl: string; method?: Job["collection_method"];
}

/** Generate stable IDs and evidence snippets without inferring absent facts from technical skills. */
export function normalizeJob(companyId: string, raw: RawJob, seenAt: string): Job {
  const description = plain(raw.description), requirements = plain(raw.requirements);
  const sentences = requirements.split(/[\n。；;]/).map(line => line.trim()).filter(Boolean);
  const major = sentences.find(line => /专业(?!期刊|能力|知识|技能|精神|素养|领域|技术)|major(?:ing)?\b|degree[^.]{0,100}\bin\b/i.test(line)) ?? null;
  const education = sentences.find(line => /本科|硕士|博士|大专|学历|bachelor|master|ph\.?d|degree/i.test(line)) ?? null;
  const id = createHash("sha256").update(`${companyId}:${raw.sourceJobId}`).digest("hex").slice(0,20);
  const locations = [...new Set((raw.locations ?? []).filter(Boolean))];
  return JobSchema.parse({
    id, company_id: companyId, source_job_id: raw.sourceJobId, title: raw.title.trim(),
    recruiting_type: raw.recruitingType ?? "unknown", batch: raw.batch ?? null,
    locations, department: raw.department ?? null, job_family: raw.jobFamily ?? null,
    description, requirements, education_evidence: education, major_evidence: major,
    posted_at: sourceDate(raw.postedAt), updated_at: sourceDate(raw.updatedAt), date_evidence: raw.dateEvidence ?? {},
    source_url: raw.sourceUrl, endpoint_url: raw.endpointUrl, source_type: "official", collection_method: raw.method ?? "http_json",
    status: "observed", first_seen_at: seenAt, last_seen_at: seenAt,
    content_hash: createHash("sha256").update(JSON.stringify([raw.title,description,requirements,locations])).digest("hex"),
  });
}
