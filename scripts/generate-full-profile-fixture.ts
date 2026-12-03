/** Regenerate the importable Web backup that populates every resume field. */
import { writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { fullCoverageBackup } from '../tests/support/fullProfile'

const path = fileURLToPath(new URL('../fixtures/full-profile.acceptance.backup.json', import.meta.url))
await writeFile(path, `${JSON.stringify(fullCoverageBackup(), null, 2)}\n`, 'utf8')
console.log(`Full-profile fixture written: ${path}`)
