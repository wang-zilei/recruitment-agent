/** 文件作用：北森 Phoenix 平台适配器的唯一公开入口。 */
export {
  BEISEN_SECTION_LABELS,
  captureBeisenPage,
  classifyBeisenField,
  collapseRepeatedText,
  detectBeisenPage,
  isBeisenDateShell,
  readBeisenField,
  resolveBeisenAddButton,
  resolveBeisenField,
  sectionKeyForLabel,
  type BeisenControlType,
  type BeisenFieldBinding,
  type BeisenFieldCapture,
  type BeisenFieldLocator,
  type BeisenPageCapture,
  type BeisenSectionCapture,
  type BeisenSectionKey,
} from './capture'

export { beisenPageSnapshot, beisenRepeatableGroups, beisenSectionId } from './snapshot'
export { planBeisen } from './planner'

export {
  addBeisenRecord,
  beisenActionResultFromError,
  beisenValueMatches,
  chooseBeisenArea,
  chooseBeisenAutocomplete,
  chooseBeisenDictionary,
  chooseBeisenMultiSelect,
  chooseBeisenRadio,
  chooseBeisenSelect,
  fillBeisenField,
  fillBeisenText,
  readBeisenDisplay,
  setBeisenDate,
  setBeisenDay,
  setBeisenMonth,
  setBeisenUntilNow,
  type BeisenActionResult,
} from './controls'
