/** Validate public job facts and HTTP evidence without storing raw responses or credentials. */
import { z } from "zod";

export const CompanySchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  nature: z.string().nullable(),
  industry: z.string().nullable(),
  facts_status: z.enum(["seed_unverified", "verified"]),
  careers_url: z.url(),
  company_evidence_url: z.url(),
});

export const JobSchema = z.object({
  id: z.string().min(1),
  company_id: z.string().min(1),
  source_job_id: z.string().min(1),
  title: z.string().min(1),
  recruiting_type: z.enum(["campus", "social", "internship", "unknown"]),
  batch: z.string().nullable(),
  locations: z.array(z.string()),
  department: z.string().nullable(),
  job_family: z.string().nullable(),
  description: z.string().min(1),
  requirements: z.string().min(1),
  education_evidence: z.string().nullable(),
  major_evidence: z.string().nullable(),
  posted_at: z.iso.datetime().nullable(),
  updated_at: z.iso.datetime().nullable(),
  date_evidence: z.record(z.string(), z.string()),
  source_url: z.url(),
  endpoint_url: z.url(),
  source_type: z.literal("official"),
  collection_method: z.enum(["http_json", "http_html_state"]),
  status: z.literal("observed"),
  first_seen_at: z.iso.datetime(),
  last_seen_at: z.iso.datetime(),
  content_hash: z.string().length(64),
});

export const EvidenceSchema = z.object({
  url: z.url(),
  method: z.enum(["GET", "POST"]),
  http_status: z.number().int(),
  content_type: z.string(),
  bytes: z.number().int().nonnegative(),
  sha256: z.string().length(64),
  fetched_at: z.iso.datetime(),
});

export const SourceResultSchema = z.object({
  company_id: z.string(),
  company_name: z.string(),
  status: z.enum(["success", "partial", "restricted", "unavailable", "schema_changed"]),
  capability: z.enum(["list_discovery", "known_details", "unverified"]),
  job_count: z.number().int().nonnegative(),
  requests: z.number().int().nonnegative(),
  reason: z.string().nullable(),
  evidence: z.array(EvidenceSchema),
  issues: z.array(z.string()),
});

export const RunSchema = z.object({
  schema_version: z.literal("0.1"),
  run_id: z.string(),
  started_at: z.iso.datetime(),
  finished_at: z.iso.datetime().nullable(),
  browser_used: z.literal(false),
  policy: z.object({
    transport: z.enum(["fetch", "curl"]),
    max_jobs_per_company: z.number().int().positive(),
    max_pages: z.number().int().positive(),
    max_requests_per_company: z.number().int().positive(),
    max_requests: z.number().int().positive(),
    interval_ms: z.number().int().nonnegative(),
    timeout_ms: z.number().int().positive(),
    deadline_ms: z.number().int().positive(),
  }),
  companies: z.array(CompanySchema),
  sources: z.array(SourceResultSchema),
  jobs: z.array(JobSchema),
});

export type Company = z.infer<typeof CompanySchema>;
export type Job = z.infer<typeof JobSchema>;
export type Evidence = z.infer<typeof EvidenceSchema>;
export type SourceResult = z.infer<typeof SourceResultSchema>;
export type Run = z.infer<typeof RunSchema>;
