/// <reference types="jquery" />

type FormSaverStorage = 'local' | 'session'
type FormSaverDraft = Record<string, unknown> & { _fs_ts?: number }
type FormSaverTarget = JQuery | HTMLElement | string

interface FormSaverHashOptions {
    keepPrefix?: boolean
    keyField?: string
    resetMissing?: boolean
    writeEmpty?: boolean
    arraySeparator?: string | false
}

type FormSaverOptions = (
    | { storageKey: string; storage?: FormSaverStorage | false }
    | { storageKey?: string; storage: false }
) & {
    urlHash?: boolean | FormSaverHashOptions
    includePasswords?: boolean
    restoreOnInit?: boolean
    saveEvent?: 'input' | 'change'
    debounceMs?: number | string
    autosaveMs?: number | string | false | null
    onLoadStorage?: (draft: FormSaverDraft) => FormSaverDraft | false | null | undefined
}

interface JQuery {
    initFormSaver(options: FormSaverOptions): this
    initFormSaverUtils(): this
    saveForm(): this
}

declare function saveForm(form: FormSaverTarget, options: FormSaverOptions): string | undefined
declare function loadForm(form: FormSaverTarget, options: FormSaverOptions): number | false

declare function clearStorageKeys(prefix: string | string[], storage?: FormSaverStorage): void
declare function removeStoredJsonKeys(
    key: string,
    names: string | string[],
    storage?: FormSaverStorage
): void
