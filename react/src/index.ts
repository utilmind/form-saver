/**
 * Public package entry point.
 *
 * This barrel file defines the import surface that consumers use from
 * "form-saver-react". Keep exports intentional and stable: moving or removing
 * items here is a public API change even when the underlying implementation
 * remains available internally.
 */

export {
    DEF_FORM_SAVER_AUTOSAVE_MS,
    DEF_FORM_SAVER_DEBOUNCE_MS,
    DEF_FORM_SAVER_HASH_ARRAY_SEPARATOR,
    DEF_FORM_SAVER_SAVE_EVENT
} from '../../core/defaults.js'
export type { DomControlOptions } from '../../core/domControls.js'
export type { FormSaverScopeProps } from './FormSaverScope.js'
export { FormSaverScope } from './FormSaverScope.js'
//
export {
    collectDomFormDefaultValues,
    collectDomFormValues,
    getDomFormControls,
    resetDomFormValues,
    restoreDomFormValues
} from '../../core/domControls.js'
//
export {
    clearStorageKeys,
    getStorage,
    readStoredForm,
    removeStoredForm,
    removeStoredValueKeys,
    writeStoredForm
} from '../../core/storage.js'
//
export {
    createFormUrl,
    restoreUrlHashFromStorage,
    serializeFormValuesToUrlHash
} from '../../core/urlHash.js'
//
export type {
    BrowserStorageName,
    FormSaverFieldName,
    FormSaverMeta,
    FormSaverPrimitive,
    FormSaverSaveEvent,
    FormSaverUrlHashHistoryMode,
    FormSaverUrlHashOptions,
    FormSaverValue,
    FormSaverValues,
    FormSaverValuesConstraint,
    ReadStoredFormOptions,
    RestoreUrlHashFromStorageOptions,
    StoredFormSaverData,
    WriteStoredFormOptions
} from '../../core/types.js'
export type {
    UseFormSaverBinders,
    UseFormSaverDomOptions,
    UseFormSaverDomResult,
    UseFormSaverOptions,
    UseFormSaverResult
} from './types.js'
export { useFormSaver } from './useFormSaver.js'
export { useFormSaverDom } from './useFormSaverDom.js'
