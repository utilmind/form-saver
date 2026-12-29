/** Shared value model, storage envelope and URL options. */

export type BrowserStorageName = 'localStorage' | 'sessionStorage'
export type FormSaverSaveEvent = 'change' | 'input'
export type FormSaverUrlHashHistoryMode = 'replace' | 'push'

export type FormSaverPrimitive = string | number | boolean | null
export type FormSaverValue = FormSaverPrimitive | FormSaverPrimitive[]
export type FormSaverValuesConstraint<TValues> = {
    [K in keyof TValues]: FormSaverValue | undefined
}
export type FormSaverValues = Record<string, FormSaverValue | undefined>
export type FormSaverFieldName<TValues> = Extract<keyof TValues, string>

export interface FormSaverMeta {
    savedAt: number
}

export interface StoredFormSaverData<
    TValues extends FormSaverValuesConstraint<TValues> = FormSaverValues
> {
    values: Partial<TValues>
    meta: FormSaverMeta
}

export interface ReadStoredFormOptions {
    storage?: BrowserStorageName
}

export interface WriteStoredFormOptions<
    TValues extends FormSaverValuesConstraint<TValues> = FormSaverValues
> {
    storage?: BrowserStorageName
    mergeUnknownKeys?: boolean
    now?: () => number
    mapBeforeSave?: (values: Partial<TValues>) => Partial<TValues>
}

export interface FormSaverUrlHashOptions {
    /**
     * Require a nonempty hash parameter, e.g. 'country'. If missing or empty,
     * ignore the whole form hash and restore the saved draft (localStorage by default).
     */
    keyField?: string
    restore?: boolean
    /** Reset omitted fields only when a recognized link is accepted. Defaults to false. */
    resetMissing?: boolean
    /** Write empty fields and default checkbox states to the hash. Defaults to false. */
    writeEmpty?: boolean
    historyMode?: FormSaverUrlHashHistoryMode
    /** Preserve the opaque first hash segment and synchronize FormSaver values after the first `&`. */
    keepFirstHashPart?: boolean
    /** Join array values with this separator. Defaults to `,`; set to `false` or an empty string to use repeated parameters. */
    arraySeparator?: string | false
}

export interface RestoreUrlHashFromStorageOptions<
    TValues extends FormSaverValuesConstraint<TValues> = FormSaverValues
> extends ReadStoredFormOptions {
    writeEmpty?: boolean
    historyMode?: FormSaverUrlHashHistoryMode
    /** Outside active URL scopes, these keys specify which stored fields may enter the URL. */
    defaultValues?: Partial<TValues>
    /** Preserve the opaque first hash segment and synchronize FormSaver values after the first `&`. */
    keepFirstHashPart?: boolean
    /** Join array values with this separator. Defaults to `,`; set to `false` or an empty string to use repeated parameters. */
    arraySeparator?: string | false
}

// Only storage-backed forms need a key. URL writes still require explicit opt-in.
export type FormSaverDestination =
    | { storageKey: string; storage?: BrowserStorageName | false }
    | { storageKey?: undefined; storage: false }
