/**
 * Public TypeScript types for form-saver-react.
 *
 * These declarations describe the persisted storage envelope, hook options,
 * returned helpers, and the primitive form-value model supported by the package.
 * Because they are exported from the package entry point, most changes here are
 * consumer-facing and should be treated as API changes.
 *
 * Developer notes:
 * - Keep this module type-only; do not introduce runtime dependencies here.
 * - Preserve compatibility between these types and the runtime validation in
 *   storage.ts.
 */

import type { ChangeEventHandler, FocusEventHandler, RefCallback } from 'react'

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
    /** Merge explicit parameters into the draft or live form, or replace the complete form. */
    restoreMode?: 'merge' | 'replace'
    historyMode?: FormSaverUrlHashHistoryMode
    /** Preserve the opaque first hash segment and synchronize FormSaver values after the first `&`. */
    keepFirstHashPart?: boolean
    /** Join array values with this separator. Defaults to `,`; set to `false` or an empty string to use repeated parameters. */
    arraySeparator?: string | false
}

export interface RestoreUrlHashFromStorageOptions<
    TValues extends FormSaverValuesConstraint<TValues> = FormSaverValues
> extends ReadStoredFormOptions {
    historyMode?: FormSaverUrlHashHistoryMode
    defaultValues?: Partial<TValues>
    /** Preserve the opaque first hash segment and synchronize FormSaver values after the first `&`. */
    keepFirstHashPart?: boolean
    /** Join array values with this separator. Defaults to `,`; set to `false` or an empty string to use repeated parameters. */
    arraySeparator?: string | false
}

// Only storage-backed forms need a key. URL writes still require explicit opt-in.
type FormSaverDestination =
    | { storageKey: string; storage?: BrowserStorageName | false }
    | { storageKey?: undefined; storage: false }

export type UseFormSaverOptions<TValues extends FormSaverValuesConstraint<TValues>> =
    FormSaverDestination & {
        initialValues?: TValues
        enabled?: boolean
        debounceMs?: number
        saveEvent?: FormSaverSaveEvent
        /** Milliseconds from the first unsaved text edit. Defaults to 30000. Set to 0 to disable. */
        autosaveMs?: number
        saveOnMount?: boolean
        mergeUnknownKeys?: boolean
        restoreUnknownKeys?: boolean
        urlHash?: boolean | FormSaverUrlHashOptions
        mapBeforeSave?: (values: Partial<TValues>) => Partial<TValues>
        mapAfterLoad?: (
            values: Partial<TValues>,
            meta: FormSaverMeta
        ) => Partial<TValues> | null | undefined
        onRestore?: (values: Partial<TValues>, meta: FormSaverMeta) => void
        onSave?: (values: Partial<TValues>, meta: FormSaverMeta) => void
        onError?: (error: unknown) => void
    }

export type UseFormSaverDomOptions = FormSaverDestination & {
    enabled?: boolean
    debounceMs?: number
    saveEvent?: FormSaverSaveEvent
    /** Milliseconds from the first unsaved text edit. Defaults to 30000. Set to 0 to disable. */
    autosaveMs?: number
    restoreOnMount?: boolean
    urlHash?: boolean | FormSaverUrlHashOptions
    mergeUnknownKeys?: boolean
    includePasswords?: boolean
    controlSelector?: string
    ignoreSelector?: string
    mapBeforeSave?: (values: Partial<FormSaverValues>) => Partial<FormSaverValues>
    mapAfterLoad?: (
        values: Partial<FormSaverValues>,
        meta: FormSaverMeta
    ) => Partial<FormSaverValues> | null | undefined
    onRestore?: (values: Partial<FormSaverValues>, meta: FormSaverMeta) => void
    onSave?: (values: Partial<FormSaverValues>, meta: FormSaverMeta) => void
    onError?: (error: unknown) => void
}

export interface UseFormSaverDomResult<TRoot extends HTMLElement = HTMLElement> {
    ref: RefCallback<TRoot>
    getValues: () => FormSaverValues
    saveForm: () => StoredFormSaverData<FormSaverValues> | null
    loadForm: () => StoredFormSaverData<FormSaverValues> | null
    resetValues: () => StoredFormSaverData<FormSaverValues> | null
    clearStoredValues: () => void
    clearUrlHashValues: () => void
    restoreUrlHashFromStorage: () => StoredFormSaverData<FormSaverValues> | null
    hasRestored: boolean
    restoredAt?: number
    lastSavedAt?: number
}

export interface UseFormSaverBinders<TValues extends FormSaverValuesConstraint<TValues>> {
    text: <K extends FormSaverFieldName<TValues>>(
        name: K
    ) => {
        name: K
        ref: RefCallback<HTMLElement>
        value: string
        onChange: ChangeEventHandler<HTMLInputElement>
        onBlur: FocusEventHandler<HTMLInputElement>
    }

    textarea: <K extends FormSaverFieldName<TValues>>(
        name: K
    ) => {
        name: K
        ref: RefCallback<HTMLElement>
        value: string
        onChange: ChangeEventHandler<HTMLTextAreaElement>
        onBlur: FocusEventHandler<HTMLTextAreaElement>
    }

    checkbox: <K extends FormSaverFieldName<TValues>>(
        name: K
    ) => {
        name: K
        ref: RefCallback<HTMLElement>
        checked: boolean
        onChange: ChangeEventHandler<HTMLInputElement>
    }

    radio: <K extends FormSaverFieldName<TValues>>(
        name: K,
        optionValue: NonNullable<TValues[K]>
    ) => {
        name: K
        ref: RefCallback<HTMLElement>
        value: string | number | readonly string[]
        checked: boolean
        onChange: ChangeEventHandler<HTMLInputElement>
    }

    select: <K extends FormSaverFieldName<TValues>>(
        name: K
    ) => {
        name: K
        ref: RefCallback<HTMLElement>
        value: string | number | readonly string[]
        onChange: ChangeEventHandler<HTMLSelectElement>
    }

    multiSelect: <K extends FormSaverFieldName<TValues>>(
        name: K
    ) => {
        name: K
        ref: RefCallback<HTMLElement>
        multiple: true
        value: readonly string[]
        onChange: ChangeEventHandler<HTMLSelectElement>
    }
}

export interface UseFormSaverResult<TValues extends FormSaverValuesConstraint<TValues>> {
    values: TValues
    setValue: <K extends FormSaverFieldName<TValues>>(name: K, value: TValues[K]) => void
    setValues: (patch: Partial<TValues> | ((current: TValues) => Partial<TValues>)) => void
    replaceValues: (nextValues: TValues) => void
    resetValues: (nextValues?: TValues) => void
    clearStoredValues: () => void
    clearUrlHashValues: () => void
    restoreUrlHashFromStorage: () => StoredFormSaverData<TValues> | null
    saveForm: () => void
    getValue: <K extends FormSaverFieldName<TValues>>(
        name: K,
        fallbackValue?: TValues[K]
    ) => TValues[K] | undefined
    getString: <K extends FormSaverFieldName<TValues>>(name: K) => string
    getBoolean: <K extends FormSaverFieldName<TValues>>(name: K) => boolean
    getArray: <K extends FormSaverFieldName<TValues>>(name: K) => readonly FormSaverPrimitive[]
    hasRestored: boolean
    restoredAt?: number
    lastSavedAt?: number
    bind: UseFormSaverBinders<TValues>
}
