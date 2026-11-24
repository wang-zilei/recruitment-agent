/** Platform registry: all supported ATS adapters expose the same detection boundary. */
import type { ScanRoot } from './dom'
import { detectBeisenPage } from './platforms/beisen'
import { detectDayeePage } from './platforms/dayee'
import { detectFeishuPage } from './platforms/feishu'
import { detectMokaPage } from './platforms/moka'

export type FormPlatform = 'beisen' | 'feishu' | 'moka' | 'dayee' | 'generic'

const detectors: Array<[FormPlatform, (root: ScanRoot) => boolean]> = [
  ['moka', detectMokaPage],
  ['beisen', detectBeisenPage],
  ['feishu', detectFeishuPage],
  ['dayee', detectDayeePage],
]

/** Return one platform only when its adapter-specific structural signals all match. */
export function detectPlatform(root: ScanRoot): FormPlatform {
  return detectors.find(([, detect]) => detect(root))?.[0] || 'generic'
}

/** Known platforms are supported through their isolated adapters; unknown forms use generic. */
export function platformCompatible(_root: ScanRoot, platform: FormPlatform): boolean {
  return platform !== 'generic'
}
