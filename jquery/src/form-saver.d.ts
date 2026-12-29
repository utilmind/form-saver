/// <reference types="jquery" />

type FormSaverFlag = boolean | number
type FormSaverDraft = Record<string, unknown> & { _fs_ts?: number }
type FormSaverTarget = JQuery | HTMLElement | string

interface FormSaverOptions {
    storageKey?: string
    noUseStorage?: FormSaverFlag
    noUseHash?: FormSaverFlag
    keep1stHash?: FormSaverFlag
    storePasswords?: FormSaverFlag
    keyField?: string | FormSaverFlag
    /** Reset omitted fields only when a recognized link is accepted. Defaults to false. */
    resetMissing?: boolean
    /** Write empty fields and default checkbox states to the hash. Defaults to false. */
    writeEmpty?: boolean
    arraySeparator?: string | false
    saveEvent?: 'input' | 'change'
    debounceMs?: number | string
    autosaveMs?: number | string | false | null
    onLoadStorage?: (draft: FormSaverDraft) => FormSaverDraft | false | null | undefined
    load?: FormSaverFlag
    reset?: string | FormSaverFlag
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
    keyField?: FormSaverOptions['keyField']
): number | false

declare function clearStorageKeys(prefix: string | string[], session?: FormSaverFlag): void
declare function removeStoredJsonKeys(
    key: string,
    names: string | string[],
    session?: FormSaverFlag
): void
