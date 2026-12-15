/** Builds and checks deduplicated company/platform directories from historical records and web supplements. */
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SOURCE_CLUSTERS = resolve(ROOT, 'job-search-engine/.local/m1/source-clusters.csv');
const INVENTORY = resolve(ROOT, 'docs/company-ats-inventory.csv');
const SUPPLEMENTS = resolve(ROOT, 'docs/company-ats-web-supplements.csv');
const OUT_COMPANY_DIRECTORY_CSV = resolve(ROOT, 'docs/company-ats-directory.csv');
const OUT_PLATFORM_ENTRIES_CSV = resolve(ROOT, 'docs/company-ats-platform-entries.csv');
const OUT_MD = resolve(ROOT, 'docs/company-ats-directory.md');

const UPDATED_AT = '2026-12-16';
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
const DIRECTORY_HEADERS = ['公司', '平台', '入口链接', '备选入口', '入口数', '合并前条数', '主机或租户', '页面类型', '置信度', '来源', '入口复核', '抽样清单', '别名', '备注', '内部记录ID'];
const COMPANY_HEADERS = ['公司', '涉及平台', '平台数', '入口数', '合并前条数', '抽样清单', '别名', '北森入口', 'Moka入口', '飞书ATSX入口', '大易Hotjob入口', '备注'];
const PLATFORM_URL_COLUMNS = {
  北森: '北森入口',
  Moka: 'Moka入口',
  '飞书 ATSX': '飞书ATSX入口',
  '大易 Hotjob': '大易Hotjob入口',
};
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

// Campaign/program words are only stripped after a separator or at the end. Do not add generic
// company words such as 国际/科技/管理 here, or legitimate company names will be over-merged.
const CAMPAIGN_WORDS = '20\\d{2}|AI实习生|AI管培生|AI人才|AI研发|AI顶尖人才|IT岗位|IT专场|HR新星|PM管培|CGS|UIC|STAR|Mstar|T-STAR|X-STAR|offer|博士|硕士|本科|专科|留学生|暑期|寒假|春招|秋招|校招|社招|实习|校园大使|管培|培训生|招聘|补录|补招|急招|扩招|返场|热招|岗位|专场|计划|项目|训练营|夏令营|冬令营|加时赛|加更|倒计时|首批次|第一批次|第二批次|第三批次|顶尖人才|优才|英才|新星|未来星|星动力|精英|领军|领袖|先锋|卓越|星辰|星火|早鸟|探索者|登峰|揽月|梧桐|鲸英|雏鹰|飞凡|轩锐|弘途|虹途|灵犀|鸿鹄|深蓝|海外(?:留学生|校招|人才|技术|岗位|招聘|实习)|国际(?:人才|校招|专场|技术|岗位|招聘|实习)|全球(?:顶尖|AI|管理培训生|人才|青年|校招|招聘)|营销(?:岗|专场|暑期实习|校招|人才)|研发(?:岗|专场|实习生|实习|人才|校招)|技术(?:岗|专场|实习生|实习|人才|校招)|产品(?:岗|专场|实习生|实习|人才|校招)|运营(?:岗|专场|实习生|实习|人才|校招)|销售(?:岗|专场|实习生|实习|人才|校招)|财务(?:岗|专场|实习生|实习|管培|管培生)|咨询(?:岗|服务团队)|金融科技(?:专场|岗|校招|招聘)|管理培训生|人才荟|人才专项|人才计划|人才招聘|人才校招';
const CAMPAIGN_START = new RegExp(`^(?:${CAMPAIGN_WORDS})`, 'i');
const CAMPAIGN_TAIL = new RegExp(`(?:[-–—\\s]*(?:${CAMPAIGN_WORDS}))+$`, 'i');
const CAMPAIGN_INLINE = new RegExp(`^(.{2,}?)((?:${CAMPAIGN_WORDS}).*)$`, 'i');
const CORPORATE_SUFFIX = /(股份有限公司|有限责任公司|有限公司|股份公司|公司|集团|股份|控股)$/i;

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
  return `\uFEFF${[headers, ...rows].map(row => row.map(encode).join(',')).join('\n')}\n`;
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

function stripCampaignSuffix(display) {
  let text = display.trim();
  for (let pass = 0; pass < 5; pass += 1) {
    const before = text;
    text = text.replace(CAMPAIGN_TAIL, '').trim();
    const match = text.match(CAMPAIGN_INLINE);
    if (match && !/(公司|集团|银行|证券|保险|基金|研究院|研究所)$/.test(match[1])) text = match[1].trim();
    if (text === before) break;
  }
  return text;
}

function stripCorporateSuffix(display) {
  let text = display.trim();
  for (let pass = 0; pass < 3; pass += 1) {
    const next = text.replace(CORPORATE_SUFFIX, '').trim();
    if (next === text) break;
    text = next;
  }
  return text;
}

/** Produces a readable company name after removing campaign/test/batch suffixes. */
function companyDisplay(raw) {
  let text = raw.normalize('NFKC').trim();
  text = text.split(/[|｜]/)[0].trim();
  text = text.replace(/[（(【\[「『][^）)】\]」』]*[）)】\]」』]/g, ' ').replace(/\s+/g, ' ').trim();
  const hyphenParts = text.split(/\s*[-–—]\s*/);
  if (hyphenParts.length > 1) {
    let cut = -1;
    for (let index = 1; index < hyphenParts.length; index += 1) {
      if (CAMPAIGN_START.test(hyphenParts.slice(index).join(' '))) { cut = index; break; }
    }
    if (cut > 0) text = hyphenParts.slice(0, cut).join('-').trim();
  }
  const words = text.split(/\s+/);
  if (words.length > 1) {
    let cut = -1;
    for (let index = 1; index < words.length; index += 1) {
      const suffix = words.slice(index).join(' ');
      if (CAMPAIGN_START.test(suffix) || /^20\d{2}/.test(suffix)) { cut = index; break; }
    }
    if (cut > 0) text = words.slice(0, cut).join(' ').trim();
  }
  text = stripCampaignSuffix(text);
  return text.replace(/^[-–—\s]+|[-–—\s]+$/g, '') || raw.trim();
}

/** Stable key for matching duplicate names without losing different subsidiary/brand names. */
function companyKey(raw) {
  const text = stripCorporateSuffix(companyDisplay(raw)).toLowerCase();
  return text.replace(/[·•\-–—_/\\.，,。:：!！?？&＆"'“”‘’]/g, '').replace(/\s+/g, '') || raw.toLowerCase();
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

function chooseDisplay(counts) {
  return [...counts.entries()].sort((left, right) =>
    right[1] - left[1]
    || left[0].length - right[0].length
    || (left[0].match(/[&/·]/g) || []).length - (right[0].match(/[&/·]/g) || []).length
    || left[0].localeCompare(right[0], 'zh-CN'))[0][0];
}

function mergeUrl(group, url, pageType, confidence, isSupplement = false) {
  const existing = group.urls.get(url);
  const pageScore = PAGE_TYPE_SCORE[pageType] || 0;
  if (!existing || pageScore > (PAGE_TYPE_SCORE[existing.pageType] || 0)
    || (pageScore === (PAGE_TYPE_SCORE[existing.pageType] || 0) && confidence > existing.confidence)) {
    group.urls.set(url, { url, pageType: pageType || 'unknown', confidence: Number.isFinite(confidence) ? confidence : 0 });
  }
  if (isSupplement) group.hasSupplement = true;
}

function buildGroups(sourceText) {
  const records = parseCsv(sourceText);
  const headers = records.shift();
  const rows = records.map(values => Object.fromEntries(headers.map((key, index) => [key, values[index] ?? ''])));
  const groups = new Map();
  for (const row of rows) {
    const platform = PLATFORM_BY_PRODUCT[row.platform_product];
    if (!platform) continue;
    const host = (row.host || '').toLowerCase();
    if (!host || !HOST_MATCHERS[platform](host)) continue;
    const rawUrl = row.apply_url || row.normalized_url;
    if (!rawUrl || !row.company_name) continue;
    const url = cleanUrl(rawUrl, platform);
    if (!url) continue;
    const key = companyKey(row.company_name);
    if (!key) continue;
    const groupKey = `${platform}::${key}`;
    if (!groups.has(groupKey)) {
      groups.set(groupKey, {
        key: groupKey,
        companyKey: key,
        platform,
        displayCounts: new Map(),
        aliases: new Set(),
        urls: new Map(),
        sources: new Set(),
        clusterIds: new Set(),
        reviews: new Set(),
        notes: new Set(),
        hasHistorical: false,
        hasSupplement: false,
        supplementCount: 0,
      });
    }
    const group = groups.get(groupKey);
    const cluster = row.company_cluster_id || row.normalized_company_name || row.company_name;
    if (!group.clusterIds.has(cluster)) {
      group.clusterIds.add(cluster);
      const display = companyDisplay(row.company_name);
      group.displayCounts.set(display, (group.displayCounts.get(display) || 0) + 1);
    }
    group.aliases.add(row.company_name);
    for (const alias of safeJsonArray(row.company_name_variants)) if (alias) group.aliases.add(alias);
    for (const snapshot of safeJsonArray(row.source_snapshot_ids)) group.sources.add(snapshotLabel(snapshot));
    group.hasHistorical = true;
    mergeUrl(group, url, row.page_type || 'unknown', Number.parseFloat(row.confidence));
  }
  return groups;
}

function addSupplements(groups, supplementRows) {
  for (const supplement of supplementRows) {
    const platform = supplement['平台'];
    if (!PLATFORMS.includes(platform)) throw new Error(`公开搜索补充的平台不在目录范围：${platform}`);
    const url = cleanUrl(supplement['入口链接'], platform);
    if (!url) throw new Error(`公开搜索补充链接无效：${supplement['公司']}`);
    const key = companyKey(supplement['公司']);
    const groupKey = `${platform}::${key}`;
    if (!groups.has(groupKey)) {
      groups.set(groupKey, {
        key: groupKey,
        companyKey: key,
        platform,
        displayCounts: new Map(),
        aliases: new Set(),
        urls: new Map(),
        sources: new Set(),
        clusterIds: new Set(),
        reviews: new Set(),
        notes: new Set(),
        hasHistorical: false,
        hasSupplement: false,
        supplementCount: 0,
      });
    }
    const group = groups.get(groupKey);
    const display = companyDisplay(supplement['公司']);
    group.displayCounts.set(display, (group.displayCounts.get(display) || 0) + 1);
    group.aliases.add(supplement['公司']);
    group.sources.add('公开搜索（2026-12-15）');
    group.hasSupplement = true;
    group.supplementCount += 1;
    mergeUrl(group, url, 'list', 0, true);
    if (supplement['复核结果']) group.reviews.add(supplement['复核结果']);
    if (supplement['备注']) group.notes.add(supplement['备注']);
  }
}

function loadInventoryRows(inventoryText) {
  const directoryRecords = parseCsv(inventoryText);
  const headers = directoryRecords.shift();
  return directoryRecords.map(values => Object.fromEntries(headers.map((key, index) => [key, values[index] ?? ''])));
}

function markSampling(groups, inventoryRows) {
  const inventoryKeys = new Map();
  for (const row of inventoryRows.filter(item => item['平台类型'] === '标准 ATS')) {
    const aliases = [row['公司'], ...(INVENTORY_ALIASES.get(row['公司']) || [])];
    inventoryKeys.set(`${row['平台']}::${row['公司']}`, aliases.map(name => `${row['平台']}::${companyKey(name)}`));
  }
  for (const group of groups.values()) group.sampling = '否';
  for (const keys of inventoryKeys.values()) {
    for (const key of keys) if (groups.has(key)) groups.get(key).sampling = '是';
  }
  const missing = [];
  for (const [inventoryKey, keys] of inventoryKeys) {
    if (!keys.some(key => groups.has(key))) missing.push(inventoryKey);
  }
  if (missing.length) throw new Error(`抽样清单中的标准 ATS 公司未匹配到去重后的完整目录：${missing.join('、')}`);
}

function finalizeDirectoryRows(groups) {
  const rows = [];
  for (const group of groups.values()) {
    const company = chooseDisplay(group.displayCounts);
    const sortedUrls = [...group.urls.values()].sort((left, right) =>
      (PAGE_TYPE_SCORE[right.pageType] || 0) - (PAGE_TYPE_SCORE[left.pageType] || 0)
      || right.confidence - left.confidence
      || left.url.length - right.url.length
      || left.url.localeCompare(right.url));
    const best = sortedUrls[0];
    const aliases = [...group.aliases].filter(alias => alias.toLowerCase() !== company.toLowerCase()).sort((left, right) => left.localeCompare(right, 'zh-CN'));
    const tenants = [...new Set(sortedUrls.map(item => hostTenant(item.url, group.platform)))].sort();
    let entryReview = '历史记录，未逐家复核';
    if (group.hasSupplement && group.reviews.size) {
      entryReview = group.hasHistorical
        ? `公开搜索复核：${[...group.reviews].join('；')}；历史入口未逐家复核`
        : [...group.reviews].join('；');
    }
    rows.push({
      company,
      companyKey: group.companyKey,
      platform: group.platform,
      canonicalUrl: best.url,
      alternateUrls: sortedUrls.slice(1, 15).map(item => item.url).join('；'),
      entryCount: sortedUrls.length,
      rawCount: group.clusterIds.size + group.supplementCount,
      hostTenant: tenants.join('；'),
      pageType: PAGE_TYPE_LABELS[best.pageType] || '待确认',
      confidence: best.confidence ? best.confidence.toFixed(2) : '',
      source: [...group.sources].sort().join('；'),
      entryReview,
      sampling: group.sampling,
      aliases: aliases.join('；'),
      notes: [...group.notes].sort().join('；'),
      internalId: [...group.clusterIds].sort().join('；'),
    });
  }
  return rows.sort((left, right) =>
    (PLATFORMS.indexOf(left.platform) - PLATFORMS.indexOf(right.platform))
    || left.company.localeCompare(right.company, 'zh-CN')
    || left.canonicalUrl.localeCompare(right.canonicalUrl));
}

function buildCompanyRows(directoryRows) {
  const groups = new Map();
  for (const row of directoryRows) {
    if (!groups.has(row.companyKey)) groups.set(row.companyKey, []);
    groups.get(row.companyKey).push(row);
  }
  const companyRows = [];
  for (const rows of groups.values()) {
    const displayCounts = new Map();
    for (const row of rows) displayCounts.set(row.company, (displayCounts.get(row.company) || 0) + 1);
    const company = chooseDisplay(displayCounts);
    const ordered = [...rows].sort((left, right) => PLATFORMS.indexOf(left.platform) - PLATFORMS.indexOf(right.platform));
    const urlByPlatform = new Map(ordered.map(row => [row.platform, row.canonicalUrl]));
    const aliases = new Set();
    for (const row of ordered) {
      if (row.company !== company) aliases.add(row.company);
      for (const alias of row.aliases.split('；').filter(Boolean)) aliases.add(alias);
    }
    const companyRow = {
      company,
      platforms: ordered.map(row => row.platform).join('；'),
      platformCount: ordered.length,
      entryCount: ordered.reduce((sum, row) => sum + row.entryCount, 0),
      rawCount: ordered.reduce((sum, row) => sum + row.rawCount, 0),
      sampling: ordered.some(row => row.sampling === '是') ? '是' : '否',
      aliases: [...aliases].filter(alias => alias !== company).sort((left, right) => left.localeCompare(right, 'zh-CN')).join('；'),
      notes: [...new Set(ordered.flatMap(row => row.notes.split('；').filter(Boolean)))].sort().join('；'),
      urls: Object.fromEntries(PLATFORMS.map(platform => [platform, urlByPlatform.get(platform) || ''])),
    };
    companyRows.push(companyRow);
  }
  return companyRows.sort((left, right) => left.company.localeCompare(right.company, 'zh-CN'));
}

function directoryCsvRows(rows) {
  return rows.map(row => [
    row.company, row.platform, row.canonicalUrl, row.alternateUrls, row.entryCount, row.rawCount,
    row.hostTenant, row.pageType, row.confidence, row.source, row.entryReview, row.sampling,
    row.aliases, row.notes, row.internalId,
  ]);
}

function companyCsvRows(rows) {
  return rows.map(row => [
    row.company, row.platforms, row.platformCount, row.entryCount, row.rawCount, row.sampling, row.aliases,
    row.urls['北森'], row.urls['Moka'], row.urls['飞书 ATSX'], row.urls['大易 Hotjob'], row.notes,
  ]);
}

function rowsFromDirectoryCsv(records) {
  return recordsToObjects(records, DIRECTORY_HEADERS, '完整目录').map(row => ({
    company: row['公司'],
    platform: row['平台'],
    canonicalUrl: row['入口链接'],
    alternateUrls: row['备选入口'],
    entryCount: Number.parseInt(row['入口数'], 10) || 0,
    rawCount: Number.parseInt(row['合并前条数'], 10) || 0,
    hostTenant: row['主机或租户'],
    pageType: row['页面类型'],
    confidence: row['置信度'],
    source: row['来源'],
    entryReview: row['入口复核'],
    sampling: row['抽样清单'],
    aliases: row['别名'],
    notes: row['备注'],
    internalId: row['内部记录ID'],
  }));
}

function rowsFromCompanyCsv(records) {
  return recordsToObjects(records, COMPANY_HEADERS, '公司汇总').map(row => ({
    company: row['公司'],
    platforms: row['涉及平台'],
    platformCount: Number.parseInt(row['平台数'], 10) || 0,
    entryCount: Number.parseInt(row['入口数'], 10) || 0,
    rawCount: Number.parseInt(row['合并前条数'], 10) || 0,
    sampling: row['抽样清单'],
    aliases: row['别名'],
    notes: row['备注'],
    urls: {
      北森: row['北森入口'],
      Moka: row['Moka入口'],
      '飞书 ATSX': row['飞书ATSX入口'],
      '大易 Hotjob': row['大易Hotjob入口'],
    },
  }));
}

function validateDirectoryRows(rows) {
  const errors = [];
  const seen = new Set();
  for (const [index, row] of rows.entries()) {
    const line = index + 2;
    if (!row.company) errors.push(`完整目录第 ${line} 行缺少公司名`);
    if (!PLATFORMS.includes(row.platform)) errors.push(`完整目录第 ${line} 行平台无效：${row.platform}`);
    if (!row.canonicalUrl.startsWith('https://')) errors.push(`完整目录第 ${line} 行入口链接必须使用 https`);
    if (!['是', '否'].includes(row.sampling)) errors.push(`完整目录第 ${line} 行抽样清单只能是是/否`);
    if (!row.entryReview) errors.push(`完整目录第 ${line} 行缺少入口复核`);
    if (!(row.rawCount > 0)) errors.push(`完整目录第 ${line} 行合并前条数无效`);
    const key = `${row.platform}::${companyKey(row.company)}`;
    if (seen.has(key)) errors.push(`完整目录第 ${line} 行重复：${key}`);
    seen.add(key);
  }
  if (errors.length) throw new Error(`完整目录校验失败：\n${errors.join('\n')}`);
}

function validateCompanyRows(rows) {
  const errors = [];
  const seen = new Set();
  for (const [index, row] of rows.entries()) {
    const line = index + 2;
    if (!row.company) errors.push(`公司汇总第 ${line} 行缺少公司名`);
    if (!row.platforms) errors.push(`公司汇总第 ${line} 行缺少涉及平台`);
    if (!(row.platformCount > 0)) errors.push(`公司汇总第 ${line} 行平台数无效`);
    if (!['是', '否'].includes(row.sampling)) errors.push(`公司汇总第 ${line} 行抽样清单只能是是/否`);
    const key = companyKey(row.company);
    if (seen.has(key)) errors.push(`公司汇总第 ${line} 行重复：${row.company}`);
    seen.add(key);
  }
  if (errors.length) throw new Error(`公司汇总校验失败：\n${errors.join('\n')}`);
}

function renderMarkdown(directoryRows, companyRows, supplementSummary) {
  const originalTotal = directoryRows.reduce((sum, row) => sum + row.rawCount, 0);
  const originalSupplement = supplementSummary.count;
  const originalHistorical = originalTotal - originalSupplement;
  const platformStats = PLATFORMS.map(platform => {
    const items = directoryRows.filter(row => row.platform === platform);
    const original = items.reduce((sum, row) => sum + row.rawCount, 0);
    const current = items.length;
    return { platform, original, current, merged: original - current };
  });
  const supplemented = directoryRows.filter(row => row.source.includes('公开搜索'));
  const verifiedSupplements = supplementSummary.verified;
  const sampledRows = directoryRows.filter(row => row.sampling === '是');
  const multiPlatformCompanies = companyRows.filter(row => row.platformCount > 1);
  const lines = [
    '# 使用北森、Moka、飞书 ATSX、大易的公司目录',
    '',
    `更新时间：${UPDATED_AT}`,
    '',
    '## 结论',
    '',
    `按统一规则去重后，目录保留 ${directoryRows.length} 条公司—平台记录，涉及 ${companyRows.length} 家去重公司。原始 ${originalTotal} 条公司—平台线索中合并了 ${originalTotal - directoryRows.length} 条重复条目；这些重复主要来自“补录、仅测评、批次、活动名、集团/股份/有限公司”等写法差异。`,
    '',
    '同一家公司如果同时使用两个 ATS，会在平台级入口明细里各保留一行，因为两行对应不同的投递入口；公司级完整目录已经把每家公司合并为一行，随机抽样不会重复抽到同一家公司。',
    '',
    '这不是平台官方给出的全量客户名单。公开渠道没有这样的完整名录；“全部”指现有两份历史招聘快照、上一版完整目录和本轮公开搜索能识别到的全部候选。',
    '',
    `- 公司级完整目录：[company-ats-directory.csv](company-ats-directory.csv)，${companyRows.length} 行，每家公司一行。`,
    `- 平台级入口明细：[company-ats-platform-entries.csv](company-ats-platform-entries.csv)，${directoryRows.length} 行，每家公司每个平台一行。`,
    '- 抽样验证状态：[company-ats-inventory.md](company-ats-inventory.md)。',
    '',
    '## 去重前后',
    '',
    '| 平台 | 去重前公司条目 | 去重后公司数 | 合并条数 |',
    '| --- | ---: | ---: | ---: |',
    ...platformStats.map(item => `| ${item.platform} | ${item.original} | ${item.current} | ${item.merged} |`),
    `| **合计** | **${originalTotal}** | **${directoryRows.length}** | **${originalTotal - directoryRows.length}** |`,
    '',
    `其中 ${originalHistorical} 条来自历史招聘记录，${originalSupplement} 条来自 2026-12-15 公开搜索补充。当前有 ${multiPlatformCompanies.length} 家公司在两个及以上平台出现，它们在公司级目录中仍只占一行。`,
    '',
    '## 去重规则',
    '',
    '1. 先在同一个平台内，把公司名做 Unicode、大小写、空格和标点归一化。',
    '2. 去掉括号里的测试/批次/区域/项目说明，以及 `|` 后面的项目或子公司说明。',
    '3. 去掉招聘活动后缀，例如补录、扩招、仅测评、校园大使、研后专场、计划、项目、批次和岗位类后缀。',
    '4. 去掉公司组织形式后缀，例如 `股份有限公司`、`有限公司`、`集团`、`股份`、`控股`。',
    '5. 不按模糊相似度吞并不同品牌或子公司。例如 `保利发展`、`保利物业` 保留为不同公司；`北汽集团`、`北汽福田` 保留为不同公司。',
    '6. 原始写法保存在 `别名`，原始公司簇保存在 `内部记录ID`，所有入口链接保存在 `入口链接` 和 `备选入口`，可以反查。',
    '',
    '## 公开搜索补充',
    '',
    `本轮公开搜索补录 ${originalSupplement} 条，其中 ${verifiedSupplements} 条在 2026-12-15 返回可访问页面，其余为待复核线索；与历史公司同名合并后，在目录中落在 ${supplemented.length} 行里。石药集团曾检索到北森地址，但访问返回 404，未计入目录。`,
    '',
    '| 公司 | 平台 | 入口 | 复核 |',
    '| --- | --- | --- | --- |',
    ...supplemented.map(row => `| ${String(row.company).replaceAll('|', '\\|')} | ${row.platform} | [打开入口](${row.canonicalUrl}) | ${String(row.entryReview).replaceAll('|', '\\|')} |`),
    '',
    '## 数据口径',
    '',
    '1. 历史记录来自 `job-search-engine/.local/m1/source-clusters.csv` 的 41,749 条公司/URL 聚类记录，合并了 2026-12-04 Gank Interview 与 2026-12-05 求职方舟两份校园招聘快照。',
    `2. 上一版完整目录有 ${originalTotal} 条公司—平台线索；本轮去重后保留 ${directoryRows.length} 条公司—平台记录，并生成 ${companyRows.length} 行、每家公司一行的主目录。`,
    '3. 只统计四个平台：`*.zhiye.com` 记为北森，`*.mokahr.com` / `*.mokahr.vip` 记为 Moka，`*.jobs.feishu.cn` 记为飞书 ATSX，`*.hotjob.cn` 记为大易 Hotjob。',
    '4. 飞书只算 `*.jobs.feishu.cn` 的 ATSX 租户；`feishu.cn/share/base` 等飞书表单、文档和短链不计入 ATSX。',
    '5. 平台级入口明细中，同一公司在同一平台只保留一行，优先选择岗位列表页；所有不同入口保留在 `备选入口`，最多显示 14 条。登录态、分享码和跟踪参数已清理。',
    '6. 历史记录里的公司名可能包含简称、集团、子公司或项目名；本表按名称规则去重，不替代法务意义上的公司实体归并。',
    '',
    '## 怎么使用',
    '',
    '1. 想随机抽一家公司验证插件：打开 `company-ats-directory.csv`，用“涉及平台”筛，先看“抽样清单=是”的行。',
    '2. 想按平台筛选或查看某家公司全部入口：打开 `company-ats-platform-entries.csv`。',
    '3. 想看之前的真实验收状态：打开 `company-ats-inventory.csv`，其中 77 家标准 ATS 抽样公司与本目录通过“抽样清单=是”关联。',
    '4. “入口链接”是公司招聘门户，不等于简历填写页；验证插件仍需从岗位详情进入投递/申请页，并手动登录。',
    '',
    '## 维护方式',
    '',
    '1. 新增公开搜索发现时，只改 `docs/company-ats-web-supplements.csv`，不要手改几千行目录。',
    '2. 运行 `node scripts/build-company-ats-directory.mjs --write` 重建两张 CSV 和本文件。',
    '3. 运行 `node scripts/build-company-ats-directory.mjs --check` 检查两张 CSV、抽样标记和 Markdown 是否一致。',
    '4. 修改抽样公司状态时，改 `docs/company-ats-inventory.csv` 后重新运行 `node scripts/build-company-ats-inventory.mjs --write` 和本脚本。',
    '',
    '## 限制',
    '',
    '1. 平台没有公开的全量客户名录，无法证明市场份额式的“全量”。',
    '2. 去重按名称规则处理，不把不同品牌或独立子公司强行合并；因此同一集团下的不同子公司仍可能是多行。',
    '3. 目录中的历史入口没有逐家核验官网反链或当前岗位有效性；`入口复核` 会明确标出历史记录或公开搜索复核。',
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
  const supplementSummary = {
    count: supplements.length,
    verified: supplements.filter(row => (row['复核结果'] || '').includes('HTTP 200')).length,
  };
  const groups = buildGroups(sourceText);
  addSupplements(groups, supplements);
  markSampling(groups, loadInventoryRows(inventoryText));
  const directoryRows = finalizeDirectoryRows(groups);
  const companyRows = buildCompanyRows(directoryRows);
  validateDirectoryRows(directoryRows);
  validateCompanyRows(companyRows);
  await writeFile(OUT_PLATFORM_ENTRIES_CSV, csvText(DIRECTORY_HEADERS, directoryCsvRows(directoryRows)), 'utf8');
  await writeFile(OUT_COMPANY_DIRECTORY_CSV, csvText(COMPANY_HEADERS, companyCsvRows(companyRows)), 'utf8');
  await writeFile(OUT_MD, renderMarkdown(directoryRows, companyRows, supplementSummary), 'utf8');
  console.log(`已生成去重目录：${directoryRows.length} 条公司—平台记录，${companyRows.length} 家去重公司`);
}

async function check() {
  const directoryText = await readFile(OUT_PLATFORM_ENTRIES_CSV, 'utf8').catch(() => {
    throw new Error(`缺少平台入口明细：${OUT_PLATFORM_ENTRIES_CSV}`);
  });
  const companyText = await readFile(OUT_COMPANY_DIRECTORY_CSV, 'utf8').catch(() => {
    throw new Error(`缺少公司目录：${OUT_COMPANY_DIRECTORY_CSV}`);
  });
  const directoryRows = rowsFromDirectoryCsv(parseCsv(directoryText));
  const companyRows = rowsFromCompanyCsv(parseCsv(companyText));
  const supplementRecords = parseCsv(await readFile(SUPPLEMENTS, 'utf8').catch(() => ''));
  const supplementHeaders = supplementRecords.length ? supplementRecords[0] : [];
  const supplements = supplementRecords.slice(1).map(values => Object.fromEntries(supplementHeaders.map((key, index) => [key, values[index] ?? ''])));
  const supplementSummary = {
    count: supplements.length,
    verified: supplements.filter(row => (row['复核结果'] || '').includes('HTTP 200')).length,
  };
  validateDirectoryRows(directoryRows);
  validateCompanyRows(companyRows);
  const inventoryRows = loadInventoryRows(await readFile(INVENTORY, 'utf8'));
  const sampledKeys = new Set(directoryRows.filter(row => row.sampling === '是').map(row => `${row.platform}::${companyKey(row.company)}`));
  const missingSampling = [];
  for (const row of inventoryRows.filter(item => item['平台类型'] === '标准 ATS')) {
    const names = [row['公司'], ...(INVENTORY_ALIASES.get(row['公司']) || [])];
    if (!names.some(name => sampledKeys.has(`${row['平台']}::${companyKey(name)}`))) missingSampling.push(`${row['公司']} / ${row['平台']}`);
  }
  if (missingSampling.length) {
    console.error(`抽样清单中的公司没有出现在完整目录：${missingSampling.join('、')}`);
    process.exit(1);
  }
  const expectedCompanyRows = buildCompanyRows(directoryRows.map(row => ({ ...row, companyKey: companyKey(row.company) })));
  if (csvText(COMPANY_HEADERS, companyCsvRows(expectedCompanyRows)) !== csvText(COMPANY_HEADERS, companyCsvRows(companyRows))) {
    console.error('公司汇总与公司—平台目录不一致，请运行 node scripts/build-company-ats-directory.mjs --write');
    process.exit(1);
  }
  const markdown = renderMarkdown(directoryRows, companyRows, supplementSummary);
  const current = await readFile(OUT_MD, 'utf8').catch(() => '');
  if (current !== markdown) {
    console.error('完整目录 Markdown 与 CSV 不一致，请运行 node scripts/build-company-ats-directory.mjs --write');
    process.exit(1);
  }
  console.log(`已校验 ${directoryRows.length} 条公司—平台记录、${companyRows.length} 家公司，CSV 与 Markdown 一致`);
}

if (process.argv.includes('--write')) await build();
else if (process.argv.includes('--check')) await check();
else console.log('用法：node scripts/build-company-ats-directory.mjs --write | --check');
