/** Public entry for the isolated Dayee Hotjob platform adapter. */
export {
  DAYEE_SECTION_LABELS,
  captureDayeePage,
  classifyDayeeControl,
  detectDayeePage,
  readDayeeField,
  resolveDayeeAddButton,
  resolveDayeeField,
  type DayeeControlType,
  type DayeeFieldBinding,
  type DayeeFieldCapture,
  type DayeeFieldLocator,
  type DayeePageCapture,
  type DayeeSectionCapture,
  type DayeeSectionKey,
} from './capture'

export { dayeePageSnapshot, dayeeRepeatableGroups, dayeeSectionId } from './snapshot'
export { planDayee } from './planner'
export {
  addDayeeRecord,
  chooseDayeeDictionary,
  chooseDayeeRadio,
  chooseDayeeSelect,
  dayeeValueMatches,
  fillDayeeField,
  fillDayeeText,
  resolveDayeeSelectTrigger,
  setDayeeDate,
  type DayeeActionResult,
} from './controls'
