/** Builds and checks the full company/platform directory from historical records and web supplements. */
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SOURCE_CLUSTERS = resolve(ROOT, 'job-search-engine/.local/m1/source-clusters.csv');
const INVENTORY = resolve(ROOT, 'docs/company-ats-inventory.csv');
const SUPPLEMENTS = resolve(ROOT, 'docs/company-ats-web-supplements.csv');
const OUT_CSV = resolve(ROOT, 'docs/company-ats-directory.csv');
const OUT_MD = resolve(ROOT, 'docs/company-ats-directory.md');

const PLATFORMS = ['北森', 'Moka', '飞书 ATSX', '大易 Hotjob'];
const PLATFORM_BY_PRODUCT = {
  beisen_zhiye: '北森',
  moka: 'Moka',
  feishu: '飞书 ATSX',
  hotjob: '大易 Hotjob',
};
const HOST_MATCHERS = {
  北森: host => host.endsWith('.zhiye.com'),
  Moka: host => host.endsWith('.mokahr.com') || host.endsWith('.mokahr.vip') || host === 'mokahr.com',
  '飞书 ATSX': host => host.endsWith('.jobs.feishu.cn'),
  '大易 Hotjob': host => host.endsWith('.hotjob.cn') || host === 'hotjob.cn',
};
const DIRECTORY_HEADERS = ['公司', '平台', '入口链接', '备选入口', '主机或租户', '页面类型', '置信度', '来源', '入口复核', '抽样清单', '别名', '备注', '内部记录ID'];
const UPDATED_AT = '2026-12-15';
const SNAPSHOT_LABELS = {
  'qiuzhifangzhou-campus-2026-12-05': '求职方舟（2026-12-05）',
  'gank-campus-latest-2026-12-04': 'Gank Interview（2026-12-04）',
};
const PAGE_TYPE_LABELS = {
  list: '岗位列表',
  landing: '入口页',
  detail: '职位详情',
  unknown: '待确认',
  form: '表单页',
};
const PAGE_TYPE_SCORE = { list: 6, landing: 5, unknown: 3, detail: 2, form: 1 };
const TRACKING_PARAM = /^(sessionid|session|sourcetoken|spread|openid|recommendcode|external_referral_code|share_token|sharepostkey|from|qrcode|click_id|operational|utm_.*)$/i;
const INVENTORY_ALIASES = new Map([
  ['影石创新', ['影石insta360', '影石Insta360']],
]);

function parseCsv(text) {
  const source = text.replace(/^\uFEFF/, '');
  const records = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    if (quoted) {
      if (char === '"') {
        if (source[index + 1] === '"') { field += '"'; index += 1; }
        else quoted = false;
      } else field += char;
      continue;
    }
    if (char === '"') quoted = true;
    else if (char === ',') { row.push(field); field = ''; }
    else if (char === '\r' || char === '\n') {
      if (char === '\r' && source[index + 1] === '\n') index += 1;
      row.push(field);
      field = '';
      if (row.some(value => value.length > 0)) records.push(row);
      row = [];
    } else field += char;
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    if (row.some(value => value.length > 0)) records.push(row);
  }
  return records;
}

function csvText(headers, rows) {
  const encode = value => `"${String(value ?? '').replaceAll('"', '""')}"`;
  return `\uFEFF${[headers, ...rows].map(row => row.map(encode).join(',')).join('\r\n')}\r\n`;
}

function recordsToObjects(records, expectedHeaders, label) {
  if (!records.length) throw new Error(`${label}为空`);
  if (JSON.stringify(records[0]) !== JSON.stringify(expectedHeaders)) {
    throw new Error(`${label}表头不一致。期望：${expectedHeaders.join(' | ')}`);
  }
  return records.slice(1).map((values, index) => {
    if (values.length !== expectedHeaders.length) throw new Error(`${label}第 ${index + 2} 行列数为 ${values.length}`);
    return Object.fromEntries(expectedHeaders.map((key, column) => [key, values[column].trim()]));
  });
}

function safeJsonArray(value) {
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

function cleanUrl(raw, platform) {
  let url;
  try { url = new URL(raw); } catch { return null; }
  if (!['http:', 'https:'].includes(url.protocol)) return null;
  url.protocol = 'https:';
  for (const key of [...url.searchParams.keys()]) {
    if (TRACKING_PARAM.test(key)) url.searchParams.delete(key);
  }
  for (const [key, value] of [...url.searchParams.entries()]) {
    if (!value && !['hideMenu', 'hideAll'].includes(key)) url.searchParams.delete(key);
  }
  if (platform === '飞书 ATSX' || platform === '大易 Hotjob') {
    url.search = '';
    url.hash = '';
  } else if (platform === 'Moka') {
    if (url.hash.includes('?')) url.hash = url.hash.split('?')[0];
    if (url.hash === '#') url.hash = '';
  } else if (platform === '北森' && url.hash.includes('?')) {
    const [route, query] = url.hash.split('?');
    const params = new URLSearchParams(query);
    for (const key of [...params.keys()]) if (TRACKING_PARAM.test(key)) params.delete(key);
    url.hash = route + (params.toString() ? `?${params}` : '');
  }
  if (url.pathname.length > 1) url.pathname = url.pathname.replace(/\/+$/, '');
  return url.toString();
}

function routeIdentity(raw, platform) {
  const cleaned = cleanUrl(raw, platform);
  if (!cleaned) return '';
  const url = new URL(cleaned);
  return `${url.hostname.toLowerCase()}${url.pathname.toLowerCase()}`.replace(/\/+$/, '');
}

function hostTenant(url, platform) {
  const parsed = new URL(url);
  if (platform === 'Moka') {
    const match = parsed.pathname.match(/\/(?:campus-recruitment|campus_apply|apply|social-recruitment|social_apply)\/([^/]+)/);
    return match ? `${parsed.hostname}/${match[1]}` : parsed.hostname;
  }
  if (platform === '大易 Hotjob') {
    const su = parsed.pathname.match(/\/(SU[^/]+)/);
    if (su) return `${parsed.hostname}/${su[1]}`;
    const wt = parsed.pathname.match(/\/wt\/([^/]+)/);
    if (wt) return `${parsed.hostname}/wt/${wt[1]}`;
  }
  return parsed.hostname;
}

function snapshotLabel(id) {
  return SNAPSHOT_LABELS[id] || id;
}

function buildFromHistorical(sourceText) {
  const sourceRecords = parseCsv(sourceText);
  const sourceHeaders = sourceRecords.shift();
  const rows = sourceRecords.map(values => Object.fromEntries(sourceHeaders.map((key, index) => [key, values[index] ?? ''])));
  const groups = new Map();
  for (const row of rows) {
    const platform = PLATFORM_BY_PRODUCT[row.platform_product];
    if (!platform) continue;
    const host = (row.host || '').toLowerCase();
    if (!host || !HOST_MATCHERS[platform](host)) continue;
    const rawUrl = row.apply_url || row.normalized_url;
    if (!rawUrl) continue;
    const url = cleanUrl(rawUrl, platform);
    if (!url) continue;
    const cluster = row.company_cluster_id || row.normalized_company_name || row.company_name;
    if (!cluster || !row.company_name) continue;
    const key = `${platform}::${cluster}`;
    if (!groups.has(key)) {
      groups.set(key, {
        key,
        cluster,
        platform,
        companyCounts: new Map(),
        aliases: new Set(),
        urls: new Map(),
        sources: new Set(),
      });
    }
    const group = groups.get(key);
    group.companyCounts.set(row.company_name, (group.companyCounts.get(row.company_name) || 0) + 1);
    for (const alias of safeJsonArray(row.company_name_variants)) if (alias) group.aliases.add(alias);
    for (const snapshot of safeJsonArray(row.source_snapshot_ids)) group.sources.add(snapshotLabel(snapshot));
    const confidence = Number.parseFloat(row.confidence);
    const pageType = row.page_type || 'unknown';
    const existing = group.urls.get(url);
    if (!existing || (PAGE_TYPE_SCORE[pageType] || 0) > (PAGE_TYPE_SCORE[existing.pageType] || 0)
      || ((PAGE_TYPE_SCORE[pageType] || 0) === (PAGE_TYPE_SCORE[existing.pageType] || 0) && confidence > existing.confidence)) {
      group.urls.set(url, { url, pageType, confidence: Number.isFinite(confidence) ? confidence : 0 });
    }
  }
  return [...groups.values()].map(group => {
    const company = [...group.companyCounts.entries()]
      .sort((left, right) => right[1] - left[1] || right[0].length - left[0].length || left[0].localeCompare(right[0], 'zh-CN'))[0][0];
    const sortedUrls = [...group.urls.values()].sort((left, right) =>
      (PAGE_TYPE_SCORE[right.pageType] || 0) - (PAGE_TYPE_SCORE[left.pageType] || 0)
      || right.confidence - left.confidence
      || left.url.length - right.url.length
      || left.url.localeCompare(right.url));
    const best = sortedUrls[0];
    const aliases = [...group.aliases].filter(alias => alias !== company).sort((left, right) => left.localeCompare(right, 'zh-CN'));
    return {
      company,
      platform: group.platform,
      canonicalUrl: best.url,
      alternateUrls: sortedUrls.slice(1, 4).map(item => item.url).join('；'),
      hostTenant: hostTenant(best.url, group.platform),
      pageType: PAGE_TYPE_LABELS[best.pageType] || '待确认',
      confidence: best.confidence ? best.confidence.toFixed(2) : '',
      source: [...group.sources].sort().join('；'),
      entryReview: '历史记录，未逐家复核',
      sampling: '否',
      aliases: aliases.join('；'),
      notes: '',
      internalId: group.cluster,
    };
  });
}

function addSupplements(directoryRows, supplementRows) {
  const byCompanyPlatform = new Map(directoryRows.map(row => [`${row.platform}::${row.company}`, row]));
  for (const supplement of supplementRows) {
    const platform = supplement['平台'];
    if (!PLATFORMS.includes(platform)) throw new Error(`公开搜索补充的平台不在目录范围：${platform}`);
    const url = cleanUrl(supplement['入口链接'], platform);
    if (!url) throw new Error(`公开搜索补充链接无效：${supplement['公司']}`);
    const key = `${platform}::${supplement['公司']}`;
    const existing = byCompanyPlatform.get(key);
    if (existing) {
      if (![existing.canonicalUrl, ...existing.alternateUrls.split('；').filter(Boolean)].includes(url)) {
        existing.alternateUrls = [existing.alternateUrls, url].filter(Boolean).slice(0, 3).join('；');
      }
      existing.source = [existing.source, '公开搜索（2026-12-15）'].filter(Boolean).join('；');
      continue;
    }
    const path = new URL(url).pathname.toLowerCase();
    const pageType = /(campus|position\/list|social|jobs|resume|apply|form)/.test(path) ? '岗位列表' : '入口页';
    const row = {
      company: supplement['公司'],
      platform,
      canonicalUrl: url,
      alternateUrls: '',
      hostTenant: hostTenant(url, platform),
      pageType,
      confidence: '',
      source: '公开搜索（2026-12-15）',
      entryReview: supplement['复核结果'],
      sampling: '否',
      aliases: '',
      notes: supplement['备注'],
      internalId: '',
    };
    directoryRows.push(row);
    byCompanyPlatform.set(key, row);
  }
}

function loadInventoryRows(inventoryText) {
  const records = parseCsv(inventoryText);
  const headers = records.shift();
  return records.map(values => Object.fromEntries(headers.map((key, index) => [key, values[index] ?? ''])));
}

function markSampling(rows, inventoryRows) {
  const standardInventory = inventoryRows.filter(row => row['平台类型'] === '标准 ATS');
  const exactKeys = new Set();
  for (const row of standardInventory) {
    const names = [row['公司'], ...(INVENTORY_ALIASES.get(row['公司']) || [])];
    for (const name of names) exactKeys.add(`${row['平台']}::${name.toLowerCase()}`);
  }
  const matched = new Set();
  for (const row of rows) {
    row.sampling = exactKeys.has(`${row.platform}::${row.company.toLowerCase()}`) ? '是' : '否';
  }
  for (const inv of standardInventory) {
    const names = [inv['公司'], ...(INVENTORY_ALIASES.get(inv['公司']) || [])];
    if (names.some(name => rows.some(row => row.platform === inv['平台'] && row.company === name && row.sampling === '是'))) {
      matched.add(`${inv['平台']}::${inv['公司']}`);
    }
  }
  const missing = standardInventory.filter(row => !matched.has(`${row['平台']}::${row['公司']}`));
  if (missing.length) {
    throw new Error(`抽样清单中的标准 ATS 公司未匹配到完整目录：${missing.map(row => `${row['公司']} / ${row['平台']}`).join('、')}`);
  }
}

function sortRows(rows) {
  const platformOrder = new Map(PLATFORMS.map((platform, index) => [platform, index]));
  return rows.sort((left, right) =>
    (platformOrder.get(left.platform) ?? 99) - (platformOrder.get(right.platform) ?? 99)
    || left.company.localeCompare(right.company, 'zh-CN')
    || left.canonicalUrl.localeCompare(right.canonicalUrl));
}

function toCsvRows(rows) {
  return rows.map(row => [
    row.company,
    row.platform,
    row.canonicalUrl,
    row.alternateUrls,
    row.hostTenant,
    row.pageType,
    row.confidence,
    row.source,
    row.entryReview,
    row.sampling,
    row.aliases,
    row.notes,
    row.internalId,
  ]);
}

function fromCsvRows(records) {
  if (!records.length) throw new Error('完整目录为空');
  if (JSON.stringify(records[0]) !== JSON.stringify(DIRECTORY_HEADERS)) {
    throw new Error(`完整目录表头不一致。期望：${DIRECTORY_HEADERS.join(' | ')}`);
  }
  return records.slice(1).map((values, index) => {
    if (values.length !== DIRECTORY_HEADERS.length) throw new Error(`完整目录第 ${index + 2} 行列数错误`);
    const [company, platform, canonicalUrl, alternateUrls, hostTenantValue, pageType, confidence, source, entryReview, sampling, aliases, notes, internalId] = values;
    return { company, platform, canonicalUrl, alternateUrls, hostTenant: hostTenantValue, pageType, confidence, source, entryReview, sampling, aliases, notes, internalId };
  });
}

function validateRows(rows) {
  const errors = [];
  const seen = new Set();
  for (const [index, row] of rows.entries()) {
    const line = index + 2;
    if (!row.company) errors.push(`完整目录第 ${line} 行缺少公司名`);
    if (!PLATFORMS.includes(row.platform)) errors.push(`完整目录第 ${line} 行平台无效：${row.platform}`);
    if (!row.canonicalUrl.startsWith('https://')) errors.push(`完整目录第 ${line} 行入口链接必须是 https`);
    if (!['是', '否'].includes(row.sampling)) errors.push(`完整目录第 ${line} 行抽样清单只能是是/否`);
    if (!row.entryReview) errors.push(`完整目录第 ${line} 行缺少入口复核`);
    const key = `${row.platform}::${row.company}`;
    if (seen.has(key)) errors.push(`完整目录第 ${line} 行重复：${key}`);
    seen.add(key);
  }
  if (errors.length) throw new Error(`完整目录校验失败：\n${errors.join('\n')}`);
}

function renderMarkdown(rows) {
  const updatedAt = UPDATED_AT;
  const platformCounts = PLATFORMS.map(platform => {
    const items = rows.filter(row => row.platform === platform);
    const historical = items.filter(row => !row.source.includes('公开搜索')).length;
    return { platform, historical, supplements: items.length - historical, total: items.length };
  });
  const historicalTotal = platformCounts.reduce((sum, item) => sum + item.historical, 0);
  const supplementTotal = platformCounts.reduce((sum, item) => sum + item.supplements, 0);
  const companyPlatforms = new Map();
  for (const row of rows) {
    if (!companyPlatforms.has(row.company)) companyPlatforms.set(row.company, new Set());
    companyPlatforms.get(row.company).add(row.platform);
  }
  const multiPlatform = [...companyPlatforms.values()].filter(platforms => platforms.size > 1).length;
  const supplements = rows.filter(row => row.source.includes('公开搜索'));
  const verifiedSupplements = supplements.filter(row => row.entryReview.includes('HTTP 200')).length;
  const sampledStandard = rows.filter(row => row.sampling === '是').length;
  const lines = [
    '# 使用北森、Moka、飞书 ATSX、大易的公司目录',
    '',
    `更新时间：${updatedAt}`,
    '',
    '## 结论',
    '',
    `这是一份“哪些公司出现了这些 ATS 招聘入口”的完整候选目录，共 ${rows.length} 个公司—平台组合，涉及 ${companyPlatforms.size} 个去重公司名。其中 ${historicalTotal} 条来自历史招聘记录，${supplementTotal} 条来自 2026-12-15 的公开搜索补充。`,
    '',
    '它不是北森、Moka、飞书或大易官方给出的全量客户名单；公开渠道没有这样的完整名录。这里的“全部”指现有两份历史招聘快照加上本轮公开搜索能识别到的全部候选。',
    '',
    '如果要随机挑公司验证插件，请用 [抽样验证清单](company-ats-inventory.md)，不要直接把本目录里的公司当成已支持填写。',
    '',
    '## 平台分布',
    '',
    '| 平台 | 历史记录 | 公开搜索补充 | 合计 |',
    '| --- | ---: | ---: | ---: |',
    ...platformCounts.map(item => `| ${item.platform} | ${item.historical} | ${item.supplements} | ${item.total} |`),
    `| **合计** | **${historicalTotal}** | **${supplementTotal}** | **${rows.length}** |`,
    '',
    `同一家公司可能在不同批次或不同子公司使用多个平台。当前有 ${multiPlatform} 家公司同时出现在两个平台；抽样清单中有 ${sampledStandard} 家标准 ATS 公司已在完整目录里标记为“抽样清单=是”。`,
    '',
    '## 公开搜索补充',
    '',
    `本轮公开搜索补录 ${supplements.length} 条，其中 ${verifiedSupplements} 条在 2026-12-15 返回可访问页面，其余为待复核线索。石药集团曾检索到北森地址，但 2026-12-15 访问返回 404，未计入目录。`,
    '',
    '| 公司 | 平台 | 入口 | 复核 |',
    '| --- | --- | --- | --- |',
    ...supplements.map(row => `| ${String(row.company).replaceAll('|', '\\|')} | ${row.platform} | [打开入口](${row.canonicalUrl}) | ${String(row.entryReview).replaceAll('|', '\\|')} |`),
    '',
    '## 数据口径',
    '',
    '1. 历史记录来自 `job-search-engine/.local/m1/source-clusters.csv` 的 41,749 条公司/URL 聚类记录，合并了 2026-12-04 Gank Interview 与 2026-12-05 求职方舟两份校园招聘快照。',
    '2. 只统计四个平台：`*.zhiye.com` 记为北森，`*.mokahr.com` / `*.mokahr.vip` 记为 Moka，`*.jobs.feishu.cn` 记为飞书 ATSX，`*.hotjob.cn` 记为大易 Hotjob。',
    '3. 飞书只算 `*.jobs.feishu.cn` 的 ATSX 租户；`feishu.cn/share/base` 等飞书表单、文档和短链不计入 ATSX。',
    '4. 同一公司在同一平台只保留一行，优先选择岗位列表页；备选入口保留最多 3 条。链接中的登录态、分享码和跟踪参数已清理。',
    '5. 历史记录里的公司名可能包含简称、集团、子公司或项目名，目前保留原始名称簇，没有合并所有关联实体。',
    '6. 公开搜索补充的 10 条记录放在 `docs/company-ats-web-supplements.csv`，其中远东股份的公开岗位接口返回 HTTP 405，仅作待复核线索。',
    '',
    '## 怎么使用',
    '',
    '1. 在 `company-ats-directory.csv` 里按“平台”和“入口复核”筛选。',
    '2. 需要看插件验证状态时，优先筛“抽样清单=是”，再跳到 `company-ats-inventory.csv` 查看支持状态、证据等级和复核结果。',
    '3. “入口链接”是公司招聘门户，不等于简历填写页；验证插件仍需从岗位详情进入投递/申请页，并手动登录。',
    '4. 入口复核为“历史记录，未逐家复核”的公司只是候选线索，不能当作当前仍在招聘，也不能当作公司官网已确认归属。',
    '',
    '## 维护方式',
    '',
    '1. 新增公开搜索发现时，只改 `docs/company-ats-web-supplements.csv`，不要手改 4,000 多行目录。',
    '2. 运行 `node scripts/build-company-ats-directory.mjs --write` 重建 `company-ats-directory.csv` 和本文件。',
    '3. 运行 `node scripts/build-company-ats-directory.mjs --check` 检查目录、抽样标记和 Markdown 是否一致。',
    '4. 修改抽样公司状态时，改 `docs/company-ats-inventory.csv` 后重新运行两个构建脚本。',
    '',
    '## 限制',
    '',
    '1. 平台没有公开的全量客户名录，无法证明市场份额式的“全量”。',
    '2. 历史快照存在重复名称、子公司、项目名、失效入口和跨平台复用。',
    '3. 当前目录只做了入口与平台归属汇总，没有对 4,315 条逐家核验官网反链或当前岗位有效性。',
  ];
  return `${lines.join('\n')}\n`;
}

async function build() {
  const sourceText = await readFile(SOURCE_CLUSTERS, 'utf8').catch(() => {
    throw new Error(`缺少历史来源文件：${SOURCE_CLUSTERS}`);
  });
  const inventoryText = await readFile(INVENTORY, 'utf8');
  const supplementRecords = parseCsv(await readFile(SUPPLEMENTS, 'utf8'));
  const supplementHeaders = supplementRecords.shift();
  const supplements = supplementRecords.map(values => Object.fromEntries(supplementHeaders.map((key, index) => [key, values[index] ?? ''])));
  const rows = buildFromHistorical(sourceText);
  addSupplements(rows, supplements);
  markSampling(rows, loadInventoryRows(inventoryText));
  sortRows(rows);
  validateRows(rows);
  await writeFile(OUT_CSV, csvText(DIRECTORY_HEADERS, toCsvRows(rows)), 'utf8');
  await writeFile(OUT_MD, renderMarkdown(rows), 'utf8');
  console.log(`已生成 ${rows.length} 条公司—平台记录：${OUT_CSV}`);
}

async function check() {
  const existingText = await readFile(OUT_CSV, 'utf8').catch(() => {
    throw new Error(`缺少完整目录：${OUT_CSV}`);
  });
  const rows = fromCsvRows(parseCsv(existingText));
  validateRows(rows);
  const markdown = renderMarkdown(rows);
  const current = await readFile(OUT_MD, 'utf8').catch(() => '');
  if (current !== markdown) {
    console.error('完整目录 Markdown 与 CSV 不一致，请运行 node scripts/build-company-ats-directory.mjs --write');
    process.exit(1);
  }
  console.log(`已校验 ${rows.length} 条公司—平台记录，CSV 与 Markdown 一致`);
}

if (process.argv.includes('--write')) await build();
else if (process.argv.includes('--check')) await check();
else console.log('用法：node scripts/build-company-ats-directory.mjs --write | --check');
