/** Public entry for the isolated Feishu ATSX platform adapter. */
export {
  FEISHU_SECTION_LABELS,
  captureFeishuPage,
  classifyFeishuControl,
  detectFeishuPage,
  resolveFeishuAddButton,
  resolveFeishuField,
  type FeishuControlType,
  type FeishuFieldBinding,
  type FeishuFieldCapture,
  type FeishuFieldLocator,
  type FeishuPageCapture,
  type FeishuSectionCapture,
  type FeishuSectionKey,
} from './capture'

export { feishuPageSnapshot, feishuRepeatableGroups, feishuSectionId } from './snapshot'
export { planFeishu } from './planner'
export {
  addFeishuRecord,
  chooseFeishuCheckbox,
  chooseFeishuRadio,
  chooseFeishuSelect,
  feishuValueMatches,
  fillFeishuField,
  fillFeishuMonth,
  fillFeishuText,
  fillFeishuYear,
  readFeishuDisplay,
  readFeishuField,
  setFeishuMonthRange,
  type FeishuActionResult,
} from './controls'
export { feishuOptionCandidates, isFeishuCityField, normalizeFeishuCityName, sameFeishuOptionDisplay } from './options'
export { classifyFormilyFeishuControl, detectFormilyFeishuPage } from './formilyCapture'
