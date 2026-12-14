/** Extract Qiuzhifangzhou's public campus API without saving cookies or raw responses. */
import { createHash } from "node:crypto";
import { mkdir, rename, writeFile } from "node:fs/promises";

const taskSpaceId = process.argv[2] ? Number(process.argv[2]) : 20;
const cutoffDate = process.argv[3] || "2026-12-05";
const task = await taskSpace(taskSpaceId);
const page = task.page("p1");
const outputDir = "/Users/admin/Documents/ChatGPT/recruitment-agent/job-discovery/data";
const endpoint = "https://api.qiuzhifangzhou.com/api/campus/getCampusList";
const siteUrl = "https://www.qiuzhifangzhou.com/campus";
const collectedAt = new Date().toISOString();
const dayCount = 90;

await mkdir(outputDir, { recursive: true });

function hash(value) {
  return createHash("sha256").update(value).digest("hex");
}

function csv(value) {
  let text = value == null ? "" : String(value);
  if (/^[=+\-@]/u.test(text) && text.trim() !== "-") text = `'${text}`;
  return /[",\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

function isoDate(offset) {
  const date = new Date(`${cutoffDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - offset);
  return date.toISOString().slice(0, 10);
}

const dateList = Array.from({ length: dayCount }, (_, offset) => ({ date: isoDate(offset), md5: "" }));
const response = await page.fetch(endpoint, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ dateList }),
  timeout: 60_000,
});
if (!response.ok) throw new Error(`Qiuzhifangzhou API failed: ${response.status}`);

const payload = JSON.parse(response.body);
const groups = Array.isArray(payload.campusList) ? payload.campusList : [];
const records = groups.flatMap((group) => (Array.isArray(group.datas) ? group.datas : []).map((item) => ({
  source_site: "qiuzhifangzhou.com",
  source_page: siteUrl,
  source_api: endpoint,
  source_date: group.date,
  source_group_md5: group.md5 || null,
  source_record_id: String(item.id),
  created_at: item.createTime || null,
  company_name: item.company || "",
  source_url_type: item.urlType || null,
  announcement_url: item.noticeUrl || item.sourceUrl || null,
  apply_url: item.applyUrl || null,
  job_titles: item.positions || "",
  locations: item.locations || null,
  deadline: item.deadline || null,
  popular: item.popular ?? null,
  company_type: Array.isArray(item.typeTag) ? item.typeTag.join("、") : item.typeTag || null,
  industry: item.industry || null,
  recruitment_batch: item.batch || null,
  referral_code_present: Boolean(item.referralCode),
})));

const byId = new Map();
for (const record of records) {
  const existing = byId.get(record.source_record_id);
  if (!existing) byId.set(record.source_record_id, record);
  else if (JSON.stringify(existing) !== JSON.stringify(record)) throw new Error(`Conflicting duplicate id ${record.source_record_id}`);
}
const uniqueRecords = [...byId.values()];
for (const record of uniqueRecords) record.content_hash = hash(JSON.stringify(record));

const validUrl = (value) => {
  if (!value) return false;
  try { return ["http:", "https:"].includes(new URL(value).protocol); } catch { return false; }
};
const applyHostCounts = {};
const sourceTypeCounts = {};
const batchCounts = {};
let missingApplyUrl = 0;
let invalidApplyUrl = 0;
let missingAnnouncementUrl = 0;
let invalidAnnouncementUrl = 0;
for (const record of uniqueRecords) {
  sourceTypeCounts[record.source_url_type || "(missing)"] = (sourceTypeCounts[record.source_url_type || "(missing)"] || 0) + 1;
  batchCounts[record.recruitment_batch || "(missing)"] = (batchCounts[record.recruitment_batch || "(missing)"] || 0) + 1;
  if (!record.apply_url) missingApplyUrl++;
  else if (!validUrl(record.apply_url)) invalidApplyUrl++;
  else {
    const host = new URL(record.apply_url).host;
    applyHostCounts[host] = (applyHostCounts[host] || 0) + 1;
  }
  if (!record.announcement_url) missingAnnouncementUrl++;
  else if (!validUrl(record.announcement_url)) invalidAnnouncementUrl++;
}

const result = {
  schema_version: "qiuzhifangzhou-campus.snapshot.v1",
  source: {
    site: "求职方舟AI",
    page_url: siteUrl,
    api_url: endpoint,
    access: "public_api_from_user_viewed_page",
    collection_method: "browser_page_fetch",
    collected_at: collectedAt,
    date_start: dateList.at(-1).date,
    date_end: dateList[0].date,
    requested_days: dayCount,
  },
  validation: {
    returned_groups: groups.length,
    requested_groups: dateList.length,
    returned_records: records.length,
    unique_records: uniqueRecords.length,
    duplicate_record_rows: records.length - uniqueRecords.length,
    missing_apply_url: missingApplyUrl,
    invalid_apply_url: invalidApplyUrl,
    missing_announcement_url: missingAnnouncementUrl,
    invalid_announcement_url: invalidAnnouncementUrl,
    source_type_counts: sourceTypeCounts,
    batch_counts: batchCounts,
    apply_host_counts: applyHostCounts,
  },
  records: uniqueRecords,
};

const stamp = cutoffDate;
const jsonPath = `${outputDir}/qiuzhifangzhou-campus-${stamp}.json`;
const csvPath = `${outputDir}/qiuzhifangzhou-campus-${stamp}.csv`;
const checkpointPath = `${outputDir}/qiuzhifangzhou-campus-${stamp}.checkpoint.json`;
const headers = [
  "source_record_id", "source_date", "created_at", "company_name", "source_url_type", "announcement_url", "apply_url",
  "job_titles", "locations", "deadline", "popular", "company_type", "industry", "recruitment_batch", "source_page",
  "content_hash",
];
const csvBody = [headers.join(","), ...uniqueRecords.map((record) => headers.map((key) => csv(record[key])).join(","))].join("\n") + "\n";
const jsonTmp = `${jsonPath}.tmp`;
const csvTmp = `${csvPath}.tmp`;
await writeFile(jsonTmp, JSON.stringify(result));
await writeFile(csvTmp, csvBody);
await rename(jsonTmp, jsonPath);
await rename(csvTmp, csvPath);
await writeFile(checkpointPath, JSON.stringify({ ...result, records: undefined, groups: groups.map((group) => ({ date: group.date, md5: group.md5, count: Array.isArray(group.datas) ? group.datas.length : 0 })) }));

console.log(JSON.stringify({ jsonPath, csvPath, checkpointPath, validation: result.validation }, null, 2));
