/** Browser-only API bundle for read-only probing of an authorized recruitment page. */
export { PageCapture, readBinding } from '../extension/src/capture'
export { FormExecutor, localOption, optionClickTarget } from '../extension/src/executor'
export { nativeWrite, visible } from '../extension/src/dom'
export { dictionaryCandidate, ownedPopup, optionSelector, popupOpen, popupSelector } from '../extension/src/popups'
export { detectPlatform, selectShellSelector } from '../extension/src/platforms'
