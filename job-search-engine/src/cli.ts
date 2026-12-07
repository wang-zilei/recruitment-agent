/** 执行单个已验证来源的匿名岗位刷新并写入本地岗位索引。 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { collectFeishuSnapshot, feishuJtConfig } from './collectors/index.ts';
import { emptyJobIndex, ingestJobSnapshot } from './model/index.ts';
import { loadJobIndex, saveJobIndex } from './store/json-store.ts';

const options = parseArgs({
  options: {
    source: { type: 'string', default: 'feishu-jt' },
    store: { type: 'string', default: '.local/job-index/job-index.json' },
    summary: { type: 'string', default: '.local/job-index/last-refresh.json' },
    help: { type: 'boolean', default: false },
  },
}).values;

if (options.help) {
  console.log('npm run refresh -- --source feishu-jt [--store .local/job-index/job-index.json] [--summary .local/job-index/last-refresh.json]');
  process.exit(0);
}
if (options.source !== 'feishu-jt') {
  console.error(`unsupported source: ${options.source}`);
  process.exit(2);
}

const storePath = path.resolve(options.store);
const summaryPath = path.resolve(options.summary);

let index;
try {
  index = await loadJobIndex(storePath);
} catch (error) {
  if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  index = emptyJobIndex();
}

const snapshot = await collectFeishuSnapshot(feishuJtConfig);
const result = ingestJobSnapshot(index, snapshot);
await saveJobIndex(storePath, result.index);
await fs.mkdir(path.dirname(summaryPath), { recursive: true });
await fs.writeFile(
  `${summaryPath}.tmp`,
  `${JSON.stringify({ generated_at: new Date().toISOString(), source: feishuJtConfig.entryUrl, ...result.summary }, null, 2)}\n`,
  { mode: 0o600 },
);
await fs.rename(`${summaryPath}.tmp`, summaryPath);
console.log(JSON.stringify({ store: storePath, summary: summaryPath, ...result.summary }, null, 2));
