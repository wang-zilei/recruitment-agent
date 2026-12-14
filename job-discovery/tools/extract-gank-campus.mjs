/** Extract the authenticated Gank campus table without copying cookies or raw HTML. */
import { createHash } from "node:crypto";
import { mkdir, rename, writeFile } from "node:fs/promises";

const taskSpaceId = process.argv[2] ? Number(process.argv[2]) : 10;
const task = await taskSpace(taskSpaceId);
const page = task.page("p1");
const outputDir = "/Users/admin/Documents/ChatGPT/recruitment-agent/job-discovery/data";
const baseUrl = "https://www.gankinterview.cn/campus";
const pageSize = 200;
const tab = "latest";
const sort = "updated";
const order = "desc";
const collectedAt = new Date().toISOString();

await mkdir(outputDir, { recursive: true });

function hash(value) {
  return createHash("sha256").update(value).digest("hex");
}

function csv(value) {
  const text = value == null ? "" : String(value);
  const safeText = /^[=+\-@]/u.test(text) && text.trim() !== "-" ? `'${text}` : text;
  return /[",\n\r]/.test(safeText) ? `"${safeText.replaceAll('"', '""')}"` : safeText;
}

function pageUrl(pageNumber) {
  const url = new URL(baseUrl);
  url.searchParams.set("tab", tab);
  url.searchParams.set("size", String(pageSize));
  url.searchParams.set("sort", sort);
  url.searchParams.set("order", order);
  url.searchParams.set("page", String(pageNumber));
  return url.toString();
}

async function parsePage(html) {
  return page.evaluate((source) => {
    const doc = new DOMParser().parseFromString(source, "text/html");
    const totalText = [...doc.querySelectorAll("body *")]
      .find((el) => el.children.length === 0 && /^共\s?[\d,]+\s*条$/.test(el.textContent.trim()))
      ?.textContent.trim() ?? null;
    const rows = [...doc.querySelectorAll("table tbody tr")];
    return {
      totalText,
      rowCount: rows.length,
      rows: rows.map((row) => ({
        cells: [...row.querySelectorAll("td")].map((cell) => cell.innerText.trim()),
        links: [...row.querySelectorAll("a")].map((anchor) => ({
          text: anchor.innerText.trim(),
          href: anchor.href,
        })),
      })),
    };
  }, html);
}

const firstResponse = await page.fetch(pageUrl(1), { timeout: 60_000 });
if (!firstResponse.ok) throw new Error(`Gank page 1 failed: ${firstResponse.status}`);
const first = await parsePage(firstResponse.body);
const total = Number((first.totalText ?? "").replace(/[^\d]/g, ""));
if (!Number.isInteger(total) || total <= 0) throw new Error(`Could not read total from ${first.totalText}`);
const pageCount = Math.ceil(total / pageSize);
const records = [];
const pageEvidence = [];

function addPage(pageNumber, parsed) {
  const sourcePage = pageUrl(pageNumber);
  for (const [rowIndex, row] of parsed.rows.entries()) {
    const cells = row.cells;
    const notice = row.links.find((link) => link.text.includes("公告链接"))?.href ?? null;
    const apply = row.links.find((link) => link.text.includes("前往投递"))?.href ?? null;
    const record = {
      source_site: "gankinterview.cn",
      source_page: sourcePage,
      source_tab: tab,
      source_page_number: pageNumber,
      source_row_number: rowIndex + 1,
      company_name: cells[0] ?? "",
      company_type: cells[1] || null,
      written_exam: cells[2] || null,
      industry: cells[3] || null,
      job_titles: cells[4] || "",
      locations: cells[5] || null,
      recruitment_type: cells[6] || null,
      target_audience: cells[7] || null,
      updated_at: cells[8] || null,
      deadline: cells[9] || null,
      announcement_url: notice,
      apply_url: apply,
      source_record_id: hash([cells.slice(0, 10).join("\u001f"), notice ?? "", apply ?? ""].join("\u001e")).slice(0, 20),
    };
    record.content_hash = hash(JSON.stringify(record));
    records.push(record);
  }
  pageEvidence.push({ page: pageNumber, row_count: parsed.rowCount, source_page: sourcePage });
}

addPage(1, first);
for (let pageNumber = 2; pageNumber <= pageCount; pageNumber += 1) {
  const response = await page.fetch(pageUrl(pageNumber), { timeout: 60_000 });
  if (!response.ok) throw new Error(`Gank page ${pageNumber} failed: ${response.status}`);
  const parsed = await parsePage(response.body);
  if (parsed.rowCount === 0) throw new Error(`Gank page ${pageNumber} returned no rows`);
  addPage(pageNumber, parsed);
  if (pageNumber % 10 === 0 || pageNumber === pageCount) {
    console.log(JSON.stringify({ page: pageNumber, page_count: pageCount, rows: records.length }));
  }
}

const duplicateKeys = new Map();
for (const record of records) {
  const key = [record.company_name, record.job_titles, record.locations, record.updated_at, record.deadline, record.apply_url].join("\u001f");
  duplicateKeys.set(key, (duplicateKeys.get(key) ?? 0) + 1);
}
const duplicateRows = [...duplicateKeys.values()].filter((count) => count > 1).reduce((sum, count) => sum + count - 1, 0);
const applyHostCounts = {};
let missingApplyUrl = 0;
let invalidApplyUrl = 0;
let invalidAnnouncementUrl = 0;
for (const record of records) {
  if (!record.apply_url) {
    missingApplyUrl += 1;
  } else {
    try {
      const host = new URL(record.apply_url).host;
      applyHostCounts[host] = (applyHostCounts[host] ?? 0) + 1;
    } catch {
      invalidApplyUrl += 1;
    }
  }
  if (record.announcement_url) {
    try { new URL(record.announcement_url); } catch { invalidAnnouncementUrl += 1; }
  }
}

const result = {
  schema_version: "gank-campus.snapshot.v1",
  source: {
    site: "Gank Interview",
    url: baseUrl,
    access: "user-authorized-browser-session",
    collection_method: "authenticated_browser_dom_fetch",
    collected_at: collectedAt,
    tab,
    sort,
    order,
    page_size: pageSize,
    page_count: pageCount,
    site_reported_total: total,
  },
  validation: {
    extracted_rows: records.length,
    row_count_matches_site_total: records.length === total,
    pages_with_expected_rows: pageEvidence.filter((item) => item.row_count > 0).length === pageCount,
    duplicate_rows_by_content_key: duplicateRows,
    missing_apply_url: missingApplyUrl,
    invalid_apply_url: invalidApplyUrl,
    invalid_announcement_url: invalidAnnouncementUrl,
    apply_host_counts: applyHostCounts,
  },
  records,
};

const stamp = collectedAt.slice(0, 10);
const jsonPath = `${outputDir}/gank-campus-latest-${stamp}.json`;
const csvPath = `${outputDir}/gank-campus-latest-${stamp}.csv`;
const checkpointPath = `${outputDir}/gank-campus-latest-${stamp}.checkpoint.json`;
const jsonTmp = `${jsonPath}.tmp`;
const csvTmp = `${csvPath}.tmp`;
const headers = [
  "source_record_id", "company_name", "company_type", "written_exam", "industry", "job_titles", "locations",
  "recruitment_type", "target_audience", "updated_at", "deadline", "announcement_url", "apply_url", "source_page",
  "source_page_number", "source_row_number", "content_hash",
];
const csvBody = [headers.join(","), ...records.map((record) => headers.map((key) => csv(record[key])).join(","))].join("\n") + "\n";
await writeFile(jsonTmp, JSON.stringify(result));
await writeFile(csvTmp, csvBody);
await rename(jsonTmp, jsonPath);
await rename(csvTmp, csvPath);
await writeFile(checkpointPath, JSON.stringify({ ...result, records: undefined, pages: pageEvidence }));

console.log(JSON.stringify({ jsonPath, csvPath, checkpointPath, validation: result.validation }, null, 2));
