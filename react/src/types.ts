import type { ChangeEventHandler, FocusEventHandler, RefCallback } from 'react'

import type {
    FormSaverDestination,
    FormSaverFieldName,
    FormSaverMeta,
    FormSaverPrimitive,
    FormSaverSaveEvent,
    FormSaverUrlHashOptions,
    FormSaverValues,
    FormSaverValuesConstraint,
    StoredFormSaverData
} from '../../core/types.js'

export type UseFormSaverOptions<TValues extends FormSaverValuesConstraint<TValues>> =
    FormSaverDestination & {
        initialValues?: TValues
        enabled?: boolean
        debounceMs?: number
        saveEvent?: FormSaverSaveEvent
        /** Milliseconds from the first unsaved text edit. Defaults to 30000. Set to 0 to disable. */
        autosaveMs?: number
        restoreOnInit?: boolean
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
    restoreOnInit?: boolean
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
    clearValues: () => StoredFormSaverData<FormSaverValues> | null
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
