/** Validates the maintained company/ATS inventory and renders its Markdown view. */
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CSV_PATH = resolve(ROOT, 'docs/company-ats-inventory.csv');
const MD_PATH = resolve(ROOT, 'docs/company-ats-inventory.md');

const HEADERS = ['公司', '平台', '平台类型', '插件适配器', '入口链接', '表单进入方式', '支持状态', '证据等级', '复核结果', '复核日期', '说明'];
const STANDARD_PLATFORMS = ['北森', 'Moka', '飞书 ATSX', '大易 Hotjob'];
const SELF_DEVELOPED_PLATFORMS = [
  '阿里巴巴自研', '百度自研', '字节跳动自研', '腾讯自研', '美团自研', '拼多多自研',
  '京东自研', '快手自研', '网易自研', '平安自研',
];
const HISTORICAL_RESIDUAL_PLATFORMS = ['蚂蚁集团自研（历史残留）', '小红书（历史残留）'];
const GENERIC_TEST_PLATFORMS = ['通用原生表单'];
const PLATFORM_ORDER = [...STANDARD_PLATFORMS, ...SELF_DEVELOPED_PLATFORMS, ...HISTORICAL_RESIDUAL_PLATFORMS, ...GENERIC_TEST_PLATFORMS];
const PLATFORM_TYPE = new Map([
  ...STANDARD_PLATFORMS.map(platform => [platform, '标准 ATS']),
  ...SELF_DEVELOPED_PLATFORMS.map(platform => [platform, '自研平台']),
  ...HISTORICAL_RESIDUAL_PLATFORMS.map(platform => [platform, '历史残留自研站']),
  ...GENERIC_TEST_PLATFORMS.map(platform => [platform, '通用插件测试对象']),
]);
const EXPECTED_ADAPTER = new Map([
  ['北森', 'beisen'], ['Moka', 'moka'], ['飞书 ATSX', 'feishu'], ['大易 Hotjob', 'dayee'],
  ['阿里巴巴自研', 'alibaba'], ['百度自研', 'baidu'], ['字节跳动自研', 'bytedance'],
  ['腾讯自研', 'tencent'], ['美团自研', 'meituan'], ['拼多多自研', 'pdd'], ['京东自研', 'jd'],
  ['快手自研', 'kuaishou'], ['网易自研', 'netease'], ['平安自研', 'pingan'],
  ['蚂蚁集团自研（历史残留）', 'none'], ['小红书（历史残留）', 'none'], ['通用原生表单', 'generic'],
]);
const ALLOWED_STATUSES = new Set([
  '公司实站通过',
  '公司实站部分通过',
  '平台已有实站证据，该公司待复验',
  '平台仅部分实站验证，该公司待复验',
  '专用适配器已接入，真实页待验收',
  '结构已取证，整页填写待验收',
  '已分析，适配器待实现',
  '通用插件测试对象，无专用适配器',
  '历史测试未成功，仅残留源码',
]);
const STATUS_LEGEND = [
  ['公司实站通过', '已在真实 Chrome 对当前适配范围内的字段完成写入和回读，当前无已知阻断。'],
  ['公司实站部分通过', '已在真实页完成部分验证，仍有明确长尾或最新版未复验。'],
  ['平台已有实站证据，该公司待复验', '平台适配器在其他真实页通过，但该公司租户还没跑过。'],
  ['平台仅部分实站验证，该公司待复验', '平台本身已有真实会话，但仍有失败；该公司租户还没跑过。'],
  ['专用适配器已接入，真实页待验收', '源码、DOM 或脱敏样本已通过，真实页还没做字段级写入。'],
  ['结构已取证，整页填写待验收', '真实页面结构已取证，整页写入还没完成。'],
  ['已分析，适配器待实现', '已有源码、DOM 或失败复盘，专用适配器还没实现。'],
  ['通用插件测试对象，无专用适配器', '只作为通用层的测试对象，没有为公司单独设计适配器。'],
  ['历史测试未成功，仅残留源码', '此前测试过但没有成功，只留下部分源码，后续再作为自研站对象处理。'],
];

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

function loadInventory(csvText) {
  const records = parseCsv(csvText);
  if (!records.length) throw new Error('清单为空');
  const header = records[0];
  if (JSON.stringify(header) !== JSON.stringify(HEADERS)) {
    throw new Error(`表头不一致。期望：${HEADERS.join(' | ')}`);
  }
  const rows = records.slice(1).map((values, index) => {
    if (values.length !== HEADERS.length) throw new Error(`第 ${index + 2} 行列数为 ${values.length}，应为 ${HEADERS.length}`);
    return Object.fromEntries(HEADERS.map((key, column) => [key, values[column].trim()]));
  });
  const errors = [];
  const seen = new Set();
  for (const [index, row] of rows.entries()) {
    const line = index + 2;
    for (const key of HEADERS) if (!row[key]) errors.push(`第 ${line} 行缺少「${key}」`);
    if (!PLATFORM_ORDER.includes(row['平台'])) errors.push(`第 ${line} 行平台不在允许清单：${row['平台']}`);
    if (row['平台类型'] !== PLATFORM_TYPE.get(row['平台'])) errors.push(`第 ${line} 行平台类型与平台不匹配`);
    if (row['插件适配器'] !== EXPECTED_ADAPTER.get(row['平台'])) errors.push(`第 ${line} 行适配器与平台不匹配`);
    if (!ALLOWED_STATUSES.has(row['支持状态'])) errors.push(`第 ${line} 行支持状态未登记：${row['支持状态']}`);
    if (!/^https:\/\//.test(row['入口链接'])) errors.push(`第 ${line} 行入口链接必须使用 https`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(row['复核日期'])) errors.push(`第 ${line} 行复核日期格式错误`);
    const key = `${row['公司']}::${row['平台']}`;
    if (seen.has(key)) errors.push(`第 ${line} 行重复：${key}`);
    seen.add(key);
  }
  if (errors.length) throw new Error(`清单校验失败：\n${errors.join('\n')}`);
  return rows;
}

function cell(value) {
  return String(value).replaceAll('|', '\\|').replace(/\r?\n/g, ' ');
}

function countBy(rows, predicate) {
  return rows.filter(predicate).length;
}

function renderMarkdown(rows) {
  const updatedAt = rows.map(row => row['复核日期']).sort().at(-1);
  const standardRows = rows.filter(row => row['平台类型'] === '标准 ATS');
  const selfDevelopedRows = rows.filter(row => row['平台类型'] === '自研平台');
  const historicalRows = rows.filter(row => row['平台类型'] === '历史残留自研站');
  const genericRows = rows.filter(row => row['平台类型'] === '通用插件测试对象');
  const companyVerified = rows.filter(row => row['支持状态'] === '公司实站通过').map(row => row['公司']);
  const companyPartial = rows.filter(row => row['支持状态'] === '公司实站部分通过').map(row => row['公司']);
  const typeCount = type => rows.filter(row => row['平台类型'] === type).length;
  const lines = [
    '# 公司 ATS 与自研招聘平台填写清单',
    '',
    `更新时间：${updatedAt}`,
    '',
    '## 结论',
    '',
    `这份表用来选“下一个拿真实页面验证插件填写”的公司，不把“用了某个 ATS”直接等同于“这家公司已经支持填写”。当前共维护 ${rows.length} 家：${typeCount('标准 ATS')} 家标准 ATS 公司、${typeCount('自研平台')} 家自研平台、${typeCount('历史残留自研站')} 家历史残留自研站、${typeCount('通用插件测试对象')} 家通用插件测试对象。完整公司目录见 [company-ats-directory.csv](company-ats-directory.csv)，按平台看入口见 [company-ats-platform-entries.csv](company-ats-platform-entries.csv)。`,
    '',
    `1. 已在当前适配范围内完成真实页字段级验收的有：${companyVerified.join('、') || '暂无'}。`,
    `2. 已在真实页部分验证、仍有长尾或待复验的有：${companyPartial.join('、') || '暂无'}。`,
    '3. 其余公司只能说明平台适配器已存在或入口已确认；具体租户是否适配，必须以真实 Chrome 的逐字段回读为准。',
    '4. 当前四个通用平台都有真实页证据或历史真实会话，但仍不能宣传“覆盖所有使用该平台的公司”。',
    '5. 比亚迪不是自研专用适配器，只作为通用插件测试对象；蚂蚁和小红书此前测试未成功，只保留残留源码，后续再作为自研站适配对象。',
    '',
    '## 平台总览',
    '',
    '| 平台 | 类型 | 插件适配器 | 公司数 | 公司实站通过 | 部分通过 | 平台有证据待复验 | 待验收或未接入 |',
    '| --- | --- | --- | ---: | ---: | ---: | ---: | ---: |',
  ];
  for (const platform of PLATFORM_ORDER) {
    const items = rows.filter(row => row['平台'] === platform);
    if (!items.length) continue;
    const adapter = items[0]['插件适配器'];
    const verified = countBy(items, row => row['支持状态'] === '公司实站通过');
    const partial = countBy(items, row => row['支持状态'] === '公司实站部分通过');
    const platformPending = countBy(items, row => row['支持状态'].startsWith('平台') && row['支持状态'].endsWith('待复验'));
    const pending = items.length - verified - partial - platformPending;
    lines.push(`| ${platform} | ${items[0]['平台类型']} | \`${adapter}\` | ${items.length} | ${verified} | ${partial} | ${platformPending} | ${pending} |`);
  }
  lines.push(
    '',
    '## 抽样公司清单',
    '',
    '抽样时先看“支持状态”和“复核结果”。入口链接只负责把人带到公司招聘门户；真正验证插件时，需要按“表单进入方式”进入简历填写页。',
  );
  for (const [groupTitle, groupRows] of [
    ['标准 ATS', standardRows],
    ['自研平台', selfDevelopedRows],
    ['历史残留自研站', historicalRows],
    ['通用插件测试对象', genericRows],
  ]) {
    lines.push('', `### ${groupTitle}`);
    for (const platform of PLATFORM_ORDER) {
      const items = groupRows.filter(row => row['平台'] === platform);
      if (!items.length) continue;
      lines.push('', `#### ${platform}`, '', '| 公司 | 入口 | 支持状态 | 证据等级 | 复核结果 | 说明 |', '| --- | --- | --- | --- | --- | --- |');
      for (const row of items) {
        lines.push(`| ${cell(row['公司'])} | [打开入口](${row['入口链接']}) | ${cell(row['支持状态'])} | ${cell(row['证据等级'])} | ${cell(row['复核结果'])} | ${cell(row['说明'])} |`);
      }
    }
  }
  lines.push('', '## 支持状态说明', '');
  for (const [status, meaning] of STATUS_LEGEND) lines.push(`- **${status}**：${meaning}`);
  lines.push(
    '',
    '## 维护方式',
    '',
    '1. `docs/company-ats-inventory.csv` 是唯一维护入口；每次只改对应公司行，不批量放宽状态。',
    '2. 修改后运行 `node scripts/build-company-ats-inventory.mjs --write` 校验 CSV 并重写本文档；运行 `--check` 检查两者是否一致。',
    '3. 新增抽样公司前，先确认入口可访问、所属平台、是否需要登录、如何进入表单页，以及是否存在当前在招岗位。',
    '4. 真实 Chrome 验证完成后，只更新该公司的支持状态、证据等级、复核结果、复核日期和说明，不顺带升级同平台其他公司。',
    '5. 表格不保存账号、Cookie、Token、个人答案或带登录参数的完整表单地址。',
    '',
    '## 依据与边界',
    '',
    '1. 真实填写结论来自 `docs/verification-results.md`、`Guidance/status.md` 和各平台/自研站设计与复盘文档。',
    '2. 完整公司目录见 `company-ats-directory.csv`；按平台查看入口见 `company-ats-platform-entries.csv`；两者的去重前后数量以 `company-ats-directory.md` 为准。',
    '3. 2026-12-15 对标准 ATS 入口和公开岗位接口做了匿名 HTTP 复核；未登录、未处理验证码、未填写或提交表单。',
    '4. 公司目录按名称规则去重，不把不同品牌或独立子公司强行合并；本表收敛为 77 家标准 ATS 抽样公司，用于逐家验证。',
    '5. Tupu360 等已发现但在插件里没有适配器的平台不进入本表覆盖数；比亚迪按通用测试对象单列，蚂蚁和小红书按历史残留对象单列。',
  );
  return `${lines.join('\n')}\n`;
}

const csvText = await readFile(CSV_PATH, 'utf8');
const rows = loadInventory(csvText);
const markdown = renderMarkdown(rows);
const mode = process.argv.includes('--write') ? 'write' : process.argv.includes('--check') ? 'check' : 'stdout';

if (mode === 'write') {
  await writeFile(MD_PATH, markdown, 'utf8');
  console.log(`已校验 ${rows.length} 家公司并更新 ${MD_PATH}`);
} else if (mode === 'check') {
  const current = await readFile(MD_PATH, 'utf8').catch(() => '');
  if (current !== markdown) {
    console.error('Markdown 与 CSV 不一致，请运行 node scripts/build-company-ats-inventory.mjs --write');
    process.exit(1);
  }
  console.log(`已校验 ${rows.length} 家公司，CSV 与 Markdown 一致`);
} else {
  process.stdout.write(markdown);
}
