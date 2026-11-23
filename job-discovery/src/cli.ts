/** Collect a bounded public HTTP pilot, checkpoint each company and never load a browser. */
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { collectAdapter } from "./adapters.ts";
import { RunSchema, type Run, type SourceResult } from "./contracts.ts";
import { CollectionError, curlTransport, fetchTransport, HttpClient } from "./http.ts";
import { sources } from "./sources.ts";

const options = parseArgs({ options: {
  out: { type: "string" }, companies: { type: "string" }, resume: { type: "boolean", default: false },
  "max-jobs": { type: "string", default: "2" }, "max-pages": { type: "string", default: "1" },
  "max-requests": { type: "string", default: "60" }, "per-source-requests": { type: "string", default: "8" },
  "interval-ms": { type: "string", default: "1000" }, "timeout-ms": { type: "string", default: "15000" },
  "deadline-ms": { type: "string", default: "300000" }, transport: { type: "string", default: "fetch" },
  help: { type: "boolean", default: false },
} }).values;

if (options.help) {
  console.log("npm run collect -- --out data/pilot.json --transport fetch|curl --max-jobs 2 --max-pages 1 --companies pdd,baidu --resume");
  process.exit(0);
}

function positive(value: string | undefined, name: string, max: number, allowZero = false): number {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < (allowZero ? 0 : 1) || parsed > max) throw new Error(`Invalid ${name}`);
  return parsed;
}

const selectedKeys = options.companies?.split(",");
if (selectedKeys?.some(key => !sources.some(source => source.key === key))) throw new Error("Unknown company key");
const selected = sources.filter(source => !selectedKeys || selectedKeys.includes(source.key));
if (!["fetch", "curl"].includes(options.transport!)) throw new Error("Unknown HTTP transport");
const startedAt = new Date().toISOString();
const policy: Run["policy"] = {
  transport: options.transport as "fetch" | "curl",
  max_jobs_per_company: positive(options["max-jobs"], "max-jobs", 100),
  max_pages: positive(options["max-pages"], "max-pages", 10),
  max_requests_per_company: positive(options["per-source-requests"], "per-source-requests", 50),
  max_requests: positive(options["max-requests"], "max-requests", 300),
  interval_ms: positive(options["interval-ms"], "interval-ms", 60000, true),
  timeout_ms: positive(options["timeout-ms"], "timeout-ms", 60000),
  deadline_ms: positive(options["deadline-ms"], "deadline-ms", 1800000),
};
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const outputPath = path.resolve(root, options.out ?? `data/http-pilot-${startedAt.slice(0,10)}.json`);
let run: Run = RunSchema.parse({ schema_version: "0.1", run_id: startedAt.replace(/[:.]/g,"-"), started_at: startedAt, finished_at: null, browser_used: false, policy, companies: selected.map(source => source.company), sources: [], jobs: [] });
if (options.resume) {
  run = RunSchema.parse(JSON.parse(await fs.readFile(outputPath,"utf8")));
  if (run.companies.map(item => item.id).join(",") !== selected.map(item => item.company.id).join(",")) throw new Error("Resume selection must match checkpoint companies");
  if (JSON.stringify(run.policy) !== JSON.stringify(policy)) throw new Error("Resume policy must match checkpoint; use a new output path for a different budget");
  run.finished_at = null;
}

async function checkpoint(): Promise<void> {
  const validated = RunSchema.parse(run);
  await fs.mkdir(path.dirname(outputPath), { recursive: true });
  await fs.writeFile(`${outputPath}.tmp`, `${JSON.stringify(validated,null,2)}\n`, { mode: 0o600 });
  await fs.rename(`${outputPath}.tmp`, outputPath);
}

const budget = { requests: run.sources.reduce((sum, source) => sum + source.requests, 0), max: policy.max_requests, deadline: Date.now() + policy.deadline_ms };
for (const source of selected) {
  if (options.resume && run.sources.some(item => item.company_id === source.company.id)) continue;
  const http = new HttpClient(source.hosts, budget, policy.max_requests_per_company, policy.interval_ms, policy.timeout_ms, policy.transport === "curl" ? curlTransport : fetchTransport);
  let result: SourceResult;
  try {
    const collected = await collectAdapter(source,http,{ maxJobs: policy.max_jobs_per_company, maxPages: policy.max_pages, seenAt: new Date().toISOString() });
    const oldJobs = new Map(run.jobs.filter(job => job.company_id === source.company.id).map(job => [job.id,job]));
    for (const job of collected.jobs) job.first_seen_at = oldJobs.get(job.id)?.first_seen_at ?? job.first_seen_at;
    run.jobs = [...run.jobs.filter(job => job.company_id !== source.company.id), ...collected.jobs];
    result = { company_id: source.company.id, company_name: source.company.name, status: collected.issues.length || collected.jobs.some(job => !job.locations.length) ? "partial" : "success", capability: collected.capability, job_count: collected.jobs.length, requests: http.requests, reason: null, evidence: http.evidence, issues: collected.issues };
  } catch (error) {
    result = { company_id: source.company.id, company_name: source.company.name, status: error instanceof CollectionError ? error.code : "schema_changed", capability: "unverified", job_count: 0, requests: http.requests, reason: error instanceof CollectionError ? error.message : "response_schema_validation_failed", evidence: http.evidence, issues: [] };
  }
  run.sources = [...run.sources.filter(item => item.company_id !== source.company.id), result];
  await checkpoint();
  console.log(JSON.stringify({ company: source.key, status: result.status, capability: result.capability, jobs: result.job_count, requests: result.requests, reason: result.reason, issues: result.issues }));
}
run.finished_at = new Date().toISOString();
await checkpoint();
console.log(JSON.stringify({ output: outputPath, companies: run.sources.length, jobs: run.jobs.length, http_requests: budget.requests, browser_used: false }));
