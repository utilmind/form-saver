/// <reference types="jquery" />

type FormSaverFlag = boolean | number
type FormSaverDraft = Record<string, unknown> & { _fs_ts?: number }
type FormSaverTarget = JQuery | HTMLElement | string

interface FormSaverHashOptions {
    keepPrefix?: boolean
    keyField?: string | boolean
    resetMissing?: boolean
    writeEmpty?: boolean
    arraySeparator?: string | false
}

interface FormSaverOptions {
    storageKey?: string
    storage?: 'local' | 'session' | false
    urlHash?: boolean | FormSaverHashOptions
    includePasswords?: boolean
    restoreOnInit?: boolean
    saveEvent?: 'input' | 'change'
    debounceMs?: number | string
    autosaveMs?: number | string | false | null
    onLoadStorage?: (draft: FormSaverDraft) => FormSaverDraft | false | null | undefined
}

interface JQuery {
    initFormSaver(options?: FormSaverOptions | string): this
    initFormSaverUtils(): this
    saveForm(): this
}

declare function saveForm(
    form: FormSaverTarget,
    options?: FormSaverOptions | string,
    keep1stHash?: FormSaverFlag,
    noUseHash?: FormSaverFlag,
    noUseStorage?: FormSaverFlag,
    storePasswords?: FormSaverFlag
): string | undefined

declare function loadForm(
    form: FormSaverTarget,
    options?: FormSaverOptions | string,
    keep1stHash?: FormSaverFlag,
    noUseHash?: FormSaverFlag,
    noUseStorage?: FormSaverFlag,
    storePasswords?: FormSaverFlag,
    onLoadStorage?: FormSaverOptions['onLoadStorage'],
    keyField?: string | FormSaverFlag
): number | false

declare function clearStorageKeys(prefix: string | string[], session?: FormSaverFlag): void
declare function removeStoredJsonKeys(
    key: string,
    names: string | string[],
    session?: FormSaverFlag
): void
