/** 本地 JSON 岗位索引的原子读写；路径由调用方决定，默认不进入 Git。 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { JobIndexSchema, type JobIndex } from '../model/contracts.ts';

export async function loadJobIndex(filePath: string): Promise<JobIndex> {
  try {
    return JobIndexSchema.parse(JSON.parse(await fs.readFile(filePath, 'utf8')));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') throw error;
    throw new Error(`job_index_invalid:${filePath}`);
  }
}

export async function saveJobIndex(filePath: string, index: JobIndex): Promise<void> {
  const parsed = JobIndexSchema.parse(index);
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  const temporaryPath = `${filePath}.tmp`;
  await fs.writeFile(temporaryPath, `${JSON.stringify(parsed, null, 2)}\n`, { mode: 0o600 });
  await fs.rename(temporaryPath, filePath);
}
