/**
 * Browser storage adapter for persisted form state.
 *
 * This module owns the serialized storage envelope shared by FormSaver adapters. All
 * reads, writes, and deletes are best-effort because localStorage/sessionStorage
 * may be unavailable during SSR, blocked by browser privacy settings, full, or
 * contain stale invalid JSON.
 *
 * Developer notes:
 * - Public helpers should not throw for normal browser-storage failures.
 * - Be careful when changing StoredFormSaverData shape; existing saved forms in
 *   user browsers may have been written by older versions of the package.
 */

import { fieldNames, setField } from './fields.js'
import type {
    BrowserStorageName,
    FormSaverFieldName,
    FormSaverMeta,
    FormSaverValuesConstraint,
    ReadStoredFormOptions,
    StoredFormSaverData,
    WriteStoredFormOptions
} from './types.js'

const DEF_STORAGE = 'local' as const

// Disabled storage, SSR and blocked access all leave the caller without a store.
export const getStorage = (
    storageName: BrowserStorageName | false = DEF_STORAGE
): Storage | null => {
    if (typeof window !== 'undefined') {
        try {
            // Access might throw an error if cookies/storage are blocked
            if (storageName === 'session') {
                return window.sessionStorage
            }
            return storageName === 'local' ? window.localStorage : null
        } catch {
            // return null below
        }
    }
    return null
}

// Parses stored JSON without throwing, because storage may contain stale or invalid data.
export const safeParseJson = (value: string | null): unknown => {
    if (value) {
        try {
            return JSON.parse(value)
        } catch {
            // return null below
        }
    }
    return null
}

type Draft<T> = { values: T; meta: FormSaverMeta }

export function parseDraft<T extends object>(raw: string | null): Draft<T> | null {
    const data = safeParseJson(raw) as Partial<Draft<T>> | null
    return data &&
        data.values &&
        typeof data.values === 'object' &&
        data.meta &&
        typeof data.meta.savedAt === 'number'
        ? (data as Draft<T>)
        : null
}

// Merges current form values into existing storage while preserving unknown keys by default.
// Using a manual loop instead of (...) spread to minimize allocations.
export const mergeFormValues = <TValues extends FormSaverValuesConstraint<TValues>>(
    existingValues: Partial<TValues>,
    nextValues: Partial<TValues>,
    mergeUnknownKeys: boolean
): Partial<TValues> => {
    const result: Partial<TValues> = {}

    if (mergeUnknownKeys) {
        for (const key of fieldNames(existingValues)) {
            setField(result, key, existingValues[key])
        }
    }

    for (const key of fieldNames(nextValues)) {
        const val = nextValues[key]
        if (val === undefined) {
            delete result[key]
        } else {
            setField(result, key, val)
        }
    }

    return result
}

// Applies the optional save transform once so multiple persistence targets can share it.
export const prepareFormValuesForSave = <TValues extends FormSaverValuesConstraint<TValues>>(
    values: Partial<TValues>,
    mapBeforeSave?: (values: Partial<TValues>) => Partial<TValues>
): Partial<TValues> => (mapBeforeSave ? mapBeforeSave(values) : values)

// Reads and validates one stored form envelope.
export const readStoredForm = <TValues extends FormSaverValuesConstraint<TValues>>(
    storageKey: string,
    options: ReadStoredFormOptions = {}
): StoredFormSaverData<TValues> | null => {
    const storage = getStorage(options.storage ?? DEF_STORAGE)
    if (storage && storageKey) {
        try {
            const data = parseDraft<Partial<TValues>>(storage.getItem(storageKey))
            // Expose only the public metadata, including for older versioned drafts.
            return data ? { values: data.values, meta: { savedAt: data.meta.savedAt } } : null
        } catch {
            // return null below
        }
    }
    return null
}

// Writes a form envelope and returns the exact data that was persisted.
export const writeStoredForm = <TValues extends FormSaverValuesConstraint<TValues>>(
    storageKey: string,
    values: Partial<TValues>,
    options: WriteStoredFormOptions<TValues> = {}
): StoredFormSaverData<TValues> | null => {
    return writeWithSnapshot<TValues>(storageKey, values, options)
}

// Reuse the draft read for change detection. An explicit null means the key was absent.
export const writeWithSnapshot = <TValues extends FormSaverValuesConstraint<TValues>>(
    storageKey: string,
    values: Partial<TValues>,
    options: WriteStoredFormOptions<TValues>,
    snapshot?: StoredFormSaverData<TValues> | null
): StoredFormSaverData<TValues> | null => {
    const storage = getStorage(options.storage ?? DEF_STORAGE)
    if (storage && storageKey) {
        const now = options.now ?? Date.now
        const mergeUnknownKeys = options.mergeUnknownKeys !== false
        // Replacement saves do not need the old envelope or a synchronous storage read.
        const existing =
            mergeUnknownKeys && snapshot === undefined
                ? readStoredForm<TValues>(storageKey, options)
                : snapshot
        const valuesToSave = prepareFormValuesForSave(values, options.mapBeforeSave)
        const data: StoredFormSaverData<TValues> = {
            values: mergeFormValues<TValues>(
                existing ? existing.values : {},
                valuesToSave,
                mergeUnknownKeys
            ),
            meta: { savedAt: now() }
        }

        try {
            storage.setItem(storageKey, JSON.stringify(data))
            return data
        } catch {
            // return null below
        }
    }
    return null
}

export const removeStoredForm = (storageKey: string, storageName?: BrowserStorageName): void => {
    const storage = getStorage(storageName)
    if (storage && storageKey) {
        try {
            storage.removeItem(storageKey)
        } catch {
            // Ignore storage access errors. Some browser contexts expose Storage but block operations.
        }
    }
}

export const removeStoredValueKeys = <TValues extends FormSaverValuesConstraint<TValues>>(
    storageKey: string,
    keysToRemove: Array<FormSaverFieldName<TValues>>,
    storageName?: BrowserStorageName
): StoredFormSaverData<TValues> | null => {
    const existing = readStoredForm<TValues>(storageKey, { storage: storageName })
    const storage = getStorage(storageName)
    if (!existing || !storage) {
        return existing
    }

    // Manual loop is faster than keysToRemove.forEach() for small/medium arrays.
    for (let i = 0; i < keysToRemove.length; ++i) {
        delete existing.values[keysToRemove[i]]
    }

    try {
        storage.setItem(storageKey, JSON.stringify(existing))
        return existing
    } catch {
        return null
    }
}

// Removes all storage records whose keys start with one of the provided prefixes.
export const clearStorageKeys = (
    keyPrefix: string | string[],
    storageName?: BrowserStorageName
): void => {
    const storage = getStorage(storageName)
    if (storage && keyPrefix.length) {
        try {
            const prefixes = Array.isArray(keyPrefix) ? keyPrefix : [keyPrefix]
            const pLen = prefixes.length
            if (pLen) {
                // Iterate backwards to safely remove items by index without creating an intermediate array of keys. (Speed-optimized.)
                for (let i = storage.length - 1; i >= 0; --i) {
                    const key = storage.key(i)
                    if (key) {
                        // Speed optimized nested loop instead of possible `prefixes.some((p) => p.length > 0 && key.startsWith(p))` to avoid callback creation and overhead.
                        for (let j = 0; j < pLen; ++j) {
                            const p = prefixes[j]
                            // indexOf(p) === 0 is generally faster or equal to startsWith in most engines.
                            if (p.length > 0 && key.indexOf(p) === 0) {
                                storage.removeItem(key)
                                break
                            }
                        }
                    }
                }
            }
        } catch {
            // Ignore storage access errors. Clearing is best-effort.
        }
    }
}
