/** 文件作用：项目工具脚本，负责启动、构建、校验或运行自动化测试。 */
import { mkdir, writeFile } from 'node:fs/promises'
import { jsonSchemas } from '@recruitment/contracts'
const directory = new URL('../packages/contracts/schemas/', import.meta.url)
await mkdir(directory, { recursive: true })
for (const [name, schema] of Object.entries(jsonSchemas())) await writeFile(new URL(`${name}.schema.json`, directory), `${JSON.stringify(schema, null, 2)}\n`)
console.log('Exported seven shared JSON Schemas')
