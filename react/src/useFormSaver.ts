/**
 * Main React hook implementation for persisted controlled form state.
 *
 * useFormSaver restores saved values from browser storage after mount, exposes a
 * typed set of native input binders, and writes changes back with optional
 * debouncing. The hook is designed to be safe for server rendering by avoiding
 * browser storage access during render.
 *
 * Developer notes:
 * - Keep storage access inside effects or explicit callbacks, never during SSR.
 * - Ref wrappers are used so callback options stay current without forcing
 *   restore/save effects to rerun on every render.
 * - Changes to binder behavior should be checked against the demo and tests.
 */

import { type ChangeEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react'

import {
    DEF_FORM_SAVER_AUTOSAVE_MS,
    DEF_FORM_SAVER_DEBOUNCE_MS,
    DEF_FORM_SAVER_SAVE_EVENT
} from '../../core/defaults.js'
import { ignoredFieldNames, withoutIgnoredFields } from '../../core/domControls.js'
import { subscribeToPageUnload } from '../../core/pageUnload.js'
import {
    mergeFormValues,
    prepareFormValuesForSave,
    readStoredForm,
    removeStoredForm,
    writeStoredForm
} from '../../core/storage.js'
import type {
    FormSaverFieldName,
    FormSaverMeta,
    FormSaverPrimitive,
    FormSaverValue,
    FormSaverValuesConstraint,
    StoredFormSaverData
} from '../../core/types.js'
import {
    clearFormValuesFromUrlHash,
    getRegisteredUrlHashDefaultValues,
    getUrlSaveResult,
    resolveFormRestoreSource,
    resolveUrlHashOptions,
    restoreUrlHashFromStorage as restoreStoredUrlHash,
    subscribeToHashChanges,
    subscribeToUrlHashDefaultValues,
    writeFormValuesToUrlHash
} from '../../core/urlHash.js'
import { areFormSaverValueMapsEqual, haveFormSaverValuesChanged } from '../../core/valueEquality.js'
import { useFocusedControlAutosave } from './focusedControlAutosave.js'
import { useBrowserLayoutEffect } from './reactEffects.js'
import type { UseFormSaverBinders, UseFormSaverOptions, UseFormSaverResult } from './types.js'

// Converts persisted primitive values to a controlled input string.
const valueToInputString = (value: FormSaverValue | undefined): string =>
    value === null || value === undefined || Array.isArray(value) ? '' : String(value)

const valueToSelectValue = (
    value: FormSaverValue | undefined
): string | number | readonly string[] => {
    if (Array.isArray(value)) {
        return value.map((item) => String(item))
    }

    if (typeof value === 'number') {
        return value
    }

    return value === null || value === undefined ? '' : String(value)
}

const valueToMultiSelectValue = (value: FormSaverValue | undefined): readonly string[] =>
    Array.isArray(value) ? value.map((item) => String(item)) : []

const valueToArray = (value: FormSaverValue | undefined): readonly FormSaverPrimitive[] =>
    Array.isArray(value) ? value : []

// Stores the latest callback/value without making effects depend on its identity.
type LatestRef<TValue> = {
    current: TValue
}

const useLatestRef = <TValue>(value: TValue): LatestRef<TValue> => {
    const ref = useRef(value)

    ref.current = value
    return ref
}

// Merges a patch into state but keeps the same object reference when nothing changed.
const mergeValuesIfChanged = <TValues extends FormSaverValuesConstraint<TValues>>(
    current: TValues,
    patch: Partial<TValues>
): TValues => {
    let nextValues: TValues | null = null

    for (const key in patch) {
        const val = patch[key]
        if (!Object.is(current[key], val)) {
            if (!nextValues) {
                nextValues = {} as TValues
                // Manual copy instead of spread
                for (const k in current) {
                    nextValues[k] = current[k]
                }
            }
            nextValues[key] = val as TValues[typeof key]
        }
    }

    return nextValues ?? current
}

// Reads all selected option values from a native multi-select element.
const getMultiSelectValues = (select: HTMLSelectElement): string[] =>
    Array.from(select.selectedOptions, (option) => option.value)

// Keeps React state limited to known fields unless the caller explicitly opts into unknown keys.
const pickKnownValues = <TValues extends FormSaverValuesConstraint<TValues>>(
    values: Partial<TValues>,
    initialValues: TValues,
    registeredDefaults: Partial<TValues>,
    restoreUnknownKeys: boolean
): Partial<TValues> => {
    const result: Partial<TValues> = {}

    if (restoreUnknownKeys) {
        // Avoid { ...values } to skip extra allocation in some engines
        for (const key in values) {
            result[key] = values[key]
        }
        return result
    }

    // Pick explicit initial-value keys first.
    for (const key in initialValues) {
        const val = values[key]
        if (val !== undefined) {
            result[key] = val
        }
    }

    // Then pick keys learned from bind helpers when initialValues is omitted.
    for (const key in registeredDefaults) {
        const val = values[key]
        if (val !== undefined) {
            result[key] = val
        }
    }

    return result
}

const buildResetValues = <TValues extends FormSaverValuesConstraint<TValues>>(
    initialValues: TValues,
    registeredDefaults: Partial<TValues>
): TValues => {
    const resetValues = {} as TValues

    // Defaults learned from bind helpers cover the optional-initialValues case.
    for (const key in registeredDefaults) {
        resetValues[key] = registeredDefaults[key] as TValues[typeof key]
    }

    // Explicit initialValues always win over inferred binder defaults.
    for (const key in initialValues) {
        resetValues[key] = initialValues[key]
    }

    return resetValues
}

// Hook
export const useFormSaver = <TValues extends FormSaverValuesConstraint<TValues>>(
    options: UseFormSaverOptions<TValues>
): UseFormSaverResult<TValues> => {
    const {
        storageKey = '',
        initialValues,
        storage = 'localStorage',
        enabled: requestedEnabled = true,
        debounceMs = DEF_FORM_SAVER_DEBOUNCE_MS,
        saveEvent = DEF_FORM_SAVER_SAVE_EVENT,
        autosaveMs = DEF_FORM_SAVER_AUTOSAVE_MS,
        saveOnMount = false,
        mergeUnknownKeys = true,
        restoreUnknownKeys = false,
        urlHash = false,
        mapBeforeSave,
        mapAfterLoad,
        onRestore,
        onSave,
        onError
    } = options

    const {
        urlHashEnabled,
        restoreFromUrlHash,
        replaceFromHash,
        urlHashHistoryMode,
        keyField,
        keepFirstHashPart,
        urlHashArraySeparator
    } = resolveUrlHashOptions(urlHash)
    const enabled = requestedEnabled && (storage !== false || urlHashEnabled)

    const emptyInitialValuesRef = useRef<TValues>({} as TValues)
    const initialValuesRef = useRef<TValues>(initialValues ?? emptyInitialValuesRef.current)
    const boundControls = useRef(new Set<HTMLElement>())
    const registeredDefaultsRef = useRef<Partial<TValues>>({})
    const initialHashSyncPendingRef = useRef(!saveOnMount)
    const pendingSaveRef = useRef(saveOnMount)
    const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
    const isDirtyRef = useRef(false)
    const autosaveActionRef = useRef<() => void>(() => undefined)
    const [values, setValuesState] = useState<TValues>(
        initialValues ?? emptyInitialValuesRef.current
    )
    const [hasRestored, setHasRestored] = useState(false)
    const [restoredAt, setRestoredAt] = useState<number | undefined>()
    const [lastSavedAt, setLastSavedAt] = useState<number | undefined>()
    const valuesRef = useLatestRef(values)
    const mapBeforeSaveRef = useLatestRef(mapBeforeSave)
    const mapAfterLoadRef = useLatestRef(mapAfterLoad)
    const onRestoreRef = useLatestRef(onRestore)
    const onSaveRef = useLatestRef(onSave)
    const onErrorRef = useLatestRef(onError)
    const { schedule: scheduleFocusedAutosave, cancel: cancelFocusedAutosave } =
        useFocusedControlAutosave({
            enabled,
            autosaveMs,
            isDirty: () => isDirtyRef.current,
            save: () => autosaveActionRef.current()
        })

    const clearSaveTimer = useCallback((): void => {
        if (saveTimerRef.current !== null) {
            clearTimeout(saveTimerRef.current)
            saveTimerRef.current = null
        }
    }, [])

    useEffect(() => {
        initialValuesRef.current = initialValues ?? emptyInitialValuesRef.current
    }, [initialValues])

    useBrowserLayoutEffect(() => {
        if (storage === false || !storageKey) {
            return
        }

        return subscribeToUrlHashDefaultValues(storageKey, storage, () =>
            buildResetValues<TValues>(initialValuesRef.current, registeredDefaultsRef.current)
        )
    }, [storage, storageKey])

    useEffect(() => {
        initialHashSyncPendingRef.current = !saveOnMount
        pendingSaveRef.current = saveOnMount
        return () => {
            clearSaveTimer()
            cancelFocusedAutosave()
            isDirtyRef.current = false
        }
    }, [cancelFocusedAutosave, clearSaveTimer, saveOnMount, storage, storageKey, urlHashEnabled])

    useEffect(() => {
        if (!enabled) {
            setHasRestored(true)
            return
        }

        const restore = (hashChange: boolean) => {
            try {
                const restoreSource = resolveFormRestoreSource<TValues>(
                    storageKey,
                    restoreFromUrlHash && typeof window !== 'undefined' ? window.location.hash : '',
                    buildResetValues<TValues>(
                        initialValuesRef.current,
                        registeredDefaultsRef.current
                    ),
                    {
                        storage: hashChange ? false : storage,
                        ignoredNames: ignoredFieldNames(boundControls.current),
                        replaceFromHash,
                        restoreUnknownKeys,
                        keyField,
                        keepFirstHashPart,
                        arraySeparator: urlHashArraySeparator
                    }
                )
                const sourceValues =
                    restoreSource.values &&
                    withoutIgnoredFields<TValues>(restoreSource.values, boundControls.current)

                if (!sourceValues) {
                    return
                }

                const meta: FormSaverMeta = restoreSource.stored?.meta ?? { savedAt: Date.now() }
                const loadedValues = mapAfterLoadRef.current
                    ? mapAfterLoadRef.current(sourceValues, meta)
                    : sourceValues

                if (!loadedValues) {
                    return
                }

                const knownValues = pickKnownValues<TValues>(
                    loadedValues,
                    initialValuesRef.current,
                    registeredDefaultsRef.current,
                    restoreUnknownKeys
                )

                setValuesState((current) => {
                    const nextValues = mergeValuesIfChanged<TValues>(current, knownValues)
                    valuesRef.current = nextValues
                    return nextValues
                })
                setRestoredAt(meta.savedAt)
                onRestoreRef.current?.(knownValues, meta)

                if (restoreSource.source === 'hash') {
                    initialHashSyncPendingRef.current = false
                    pendingSaveRef.current = storage !== false || saveOnMount
                }
            } catch (error) {
                onErrorRef.current?.(error)
            } finally {
                setHasRestored(true)
            }
        }

        restore(false)
        if (restoreFromUrlHash) {
            return subscribeToHashChanges(() => restore(true))
        }
    }, [
        replaceFromHash,
        enabled,
        mapAfterLoadRef,
        onErrorRef,
        onRestoreRef,
        restoreFromUrlHash,
        restoreUnknownKeys,
        saveOnMount,
        keyField,
        keepFirstHashPart,
        urlHashArraySeparator,
        storage,
        storageKey,
        valuesRef
    ])

    const persistValues = useCallback(
        (
            nextValues: TValues,
            saveRequested: boolean,
            saveToUrlHash: boolean
        ): StoredFormSaverData<TValues> | null => {
            if (!enabled || (storage !== false && !storageKey)) {
                return null
            }

            try {
                const valuesToSave = prepareFormValuesForSave<TValues>(
                    withoutIgnoredFields<TValues>(nextValues, boundControls.current),
                    mapBeforeSaveRef.current
                )
                const storedBeforeSave =
                    storage === false ? null : readStoredForm<TValues>(storageKey, { storage })
                const shouldWriteStorage =
                    saveRequested &&
                    (!storedBeforeSave ||
                        (mergeUnknownKeys
                            ? haveFormSaverValuesChanged(valuesToSave, storedBeforeSave.values)
                            : !areFormSaverValueMapsEqual(valuesToSave, storedBeforeSave.values)))
                const newlySaved =
                    storage !== false && shouldWriteStorage
                        ? writeStoredForm<TValues>(storageKey, valuesToSave, {
                              storage,
                              mergeUnknownKeys
                          })
                        : null
                // A previous draft cannot confirm a failed write or identify the pending edit on reload.
                const currentStored = shouldWriteStorage ? newlySaved : storedBeforeSave
                const previousHash =
                    storage === false && saveRequested ? window.location.hash : undefined

                if (urlHashEnabled && (saveToUrlHash || !currentStored)) {
                    const storedValues = mergeUnknownKeys ? (storedBeforeSave?.values ?? {}) : {}
                    const hashValues =
                        newlySaved?.values ??
                        mergeFormValues<TValues>(storedValues, valuesToSave, mergeUnknownKeys)

                    writeFormValuesToUrlHash<TValues>(
                        withoutIgnoredFields<TValues>(hashValues, boundControls.current),
                        urlHashHistoryMode,
                        storage === false
                            ? buildResetValues<TValues>(
                                  initialValuesRef.current,
                                  registeredDefaultsRef.current
                              )
                            : getRegisteredUrlHashDefaultValues<TValues>(storageKey, storage),
                        keepFirstHashPart,
                        urlHashArraySeparator
                    )
                }

                if (storage === false || (saveRequested && currentStored)) {
                    isDirtyRef.current = false
                    cancelFocusedAutosave()
                }

                const saved = newlySaved ?? getUrlSaveResult<TValues>(previousHash, valuesToSave)
                if (saved) {
                    setLastSavedAt(saved.meta.savedAt)
                    onSaveRef.current?.(saved.values, saved.meta)
                }

                return saved ?? currentStored
            } catch (error) {
                onErrorRef.current?.(error)
                return null
            }
        },
        [
            enabled,
            cancelFocusedAutosave,
            mapBeforeSaveRef,
            mergeUnknownKeys,
            onErrorRef,
            onSaveRef,
            storage,
            storageKey,
            urlHashEnabled,
            urlHashHistoryMode,
            keepFirstHashPart,
            urlHashArraySeparator
        ]
    )

    const scheduleSave = useCallback((): void => {
        clearSaveTimer()

        if (debounceMs <= 0) {
            persistValues(valuesRef.current, true, true)
            return
        }

        saveTimerRef.current = setTimeout(() => {
            saveTimerRef.current = null
            persistValues(valuesRef.current, true, true)
        }, debounceMs)
    }, [clearSaveTimer, debounceMs, persistValues, valuesRef])

    useEffect(() => {
        if (!enabled || !hasRestored) {
            return
        }

        if (initialHashSyncPendingRef.current) {
            initialHashSyncPendingRef.current = false
            persistValues(valuesRef.current, false, true)
            return
        }

        if (!pendingSaveRef.current) {
            return
        }

        pendingSaveRef.current = false
        scheduleSave()
    }, [enabled, hasRestored, persistValues, scheduleSave, values, valuesRef])

    const commitValues = useCallback(
        (nextValues: TValues, saveAfterChange: boolean): boolean => {
            if (areFormSaverValueMapsEqual(valuesRef.current, nextValues)) {
                return false
            }

            valuesRef.current = nextValues
            isDirtyRef.current = true
            pendingSaveRef.current = pendingSaveRef.current || saveAfterChange
            setValuesState(nextValues)
            return true
        },
        [valuesRef]
    )

    const setValueWithSavePolicy = useCallback(
        <K extends FormSaverFieldName<TValues>>(
            name: K,
            value: TValues[K],
            saveAfterChange: boolean
        ): boolean => {
            const patch: Partial<TValues> = {}
            patch[name] = value

            return commitValues(
                mergeValuesIfChanged<TValues>(valuesRef.current, patch),
                saveAfterChange
            )
        },
        [commitValues, valuesRef]
    )

    const setValue = useCallback(
        <K extends FormSaverFieldName<TValues>>(name: K, value: TValues[K]): void => {
            setValueWithSavePolicy(name, value, true)
        },
        [setValueWithSavePolicy]
    )

    const setValues = useCallback(
        (patch: Partial<TValues> | ((current: TValues) => Partial<TValues>)): void => {
            const current = valuesRef.current
            const resolvedPatch = typeof patch === 'function' ? patch(current) : patch

            commitValues(mergeValuesIfChanged<TValues>(current, resolvedPatch), true)
        },
        [commitValues, valuesRef]
    )

    const replaceValues = useCallback(
        (nextValues: TValues): void => {
            commitValues(nextValues, true)
        },
        [commitValues]
    )

    const resetValues = useCallback(
        (nextValues?: TValues): void => {
            commitValues(
                nextValues ??
                    buildResetValues<TValues>(
                        initialValuesRef.current,
                        registeredDefaultsRef.current
                    ),
                true
            )
        },
        [commitValues]
    )

    const clearStoredValues = useCallback((): void => {
        if (storage === false) {
            return
        }

        try {
            clearSaveTimer()
            cancelFocusedAutosave()
            removeStoredForm(storageKey, storage)
            isDirtyRef.current = false
            pendingSaveRef.current = false
            setLastSavedAt(undefined)
        } catch (error) {
            onErrorRef.current?.(error)
        }
    }, [clearSaveTimer, cancelFocusedAutosave, onErrorRef, storage, storageKey])

    const clearUrlHashValues = useCallback((): void => {
        if (storage === false) {
            if (!urlHashEnabled) {
                return
            }
            clearSaveTimer()
            pendingSaveRef.current = false
            cancelFocusedAutosave()
            isDirtyRef.current = false
        }
        clearFormValuesFromUrlHash(urlHashHistoryMode, keepFirstHashPart)
    }, [
        cancelFocusedAutosave,
        clearSaveTimer,
        keepFirstHashPart,
        storage,
        urlHashEnabled,
        urlHashHistoryMode
    ])

    const restoreUrlHashFromStorage = useCallback(() => {
        if (storage === false) {
            return null
        }
        return restoreStoredUrlHash<TValues>(storageKey, {
            storage,
            historyMode: urlHashHistoryMode,
            keepFirstHashPart,
            arraySeparator: urlHashArraySeparator
        })
    }, [keepFirstHashPart, storage, storageKey, urlHashArraySeparator, urlHashHistoryMode])

    const saveForm = useCallback((): void => {
        clearSaveTimer()
        cancelFocusedAutosave()
        pendingSaveRef.current = false
        persistValues(valuesRef.current, true, true)
    }, [clearSaveTimer, cancelFocusedAutosave, persistValues, valuesRef])

    autosaveActionRef.current = saveForm

    useEffect(() => {
        if (!enabled || !hasRestored) {
            return
        }

        return subscribeToPageUnload({
            storageKey,
            storage,
            trackUrlHash: restoreFromUrlHash,
            save: () => {
                if (!isDirtyRef.current && saveTimerRef.current === null) {
                    return null
                }

                clearSaveTimer()
                cancelFocusedAutosave()
                pendingSaveRef.current = false
                return persistValues(valuesRef.current, true, storage === false)
            },
            ownsField: (fieldName) =>
                Object.prototype.hasOwnProperty.call(valuesRef.current, fieldName) ||
                Object.prototype.hasOwnProperty.call(registeredDefaultsRef.current, fieldName)
        })
    }, [
        clearSaveTimer,
        enabled,
        cancelFocusedAutosave,
        hasRestored,
        persistValues,
        restoreFromUrlHash,
        storage,
        storageKey,
        valuesRef
    ])

    const getValue = useCallback(
        <K extends FormSaverFieldName<TValues>>(
            name: K,
            fallbackValue?: TValues[K]
        ): TValues[K] | undefined => {
            const value = values[name]

            return value === undefined ? fallbackValue : value
        },
        [values]
    )

    const getString = useCallback(
        <K extends FormSaverFieldName<TValues>>(name: K): string =>
            valueToInputString(values[name]),
        [values]
    )

    const getBoolean = useCallback(
        <K extends FormSaverFieldName<TValues>>(name: K): boolean => Boolean(values[name]),
        [values]
    )

    const getArray = useCallback(
        <K extends FormSaverFieldName<TValues>>(name: K): readonly FormSaverPrimitive[] =>
            valueToArray(values[name]),
        [values]
    )

    const registerDefaultValue = useCallback(
        <K extends FormSaverFieldName<TValues>>(name: K, defaultValue: TValues[K]): void => {
            if (registeredDefaultsRef.current[name] === undefined) {
                registeredDefaultsRef.current[name] = defaultValue
            }
        },
        []
    )

    const handleTextBlur = useCallback((): void => {
        cancelFocusedAutosave()

        if (saveEvent === 'change' && isDirtyRef.current) {
            saveForm()
        }
    }, [cancelFocusedAutosave, saveEvent, saveForm])

    // Track the actual elements, since separate forms can share field names.
    const bindControl = useCallback(() => {
        let current: HTMLElement | null = null
        return (element: HTMLElement | null) => {
            if (current) {
                boundControls.current.delete(current)
            }
            current = element
            if (element) {
                boundControls.current.add(element)
            }
        }
    }, [])

    const bind = useMemo<UseFormSaverBinders<TValues>>(
        () => ({
            text: <K extends FormSaverFieldName<TValues>>(name: K) => {
                registerDefaultValue(name, '' as TValues[K])

                return {
                    name,
                    ref: bindControl(),
                    value: valueToInputString(values[name]),
                    onChange: (event: ChangeEvent<HTMLInputElement>) => {
                        const changed = setValueWithSavePolicy(
                            name,
                            event.target.value as TValues[K],
                            saveEvent === 'input'
                        )

                        if (changed) {
                            scheduleFocusedAutosave(event.currentTarget)
                        }
                    },
                    onBlur: handleTextBlur
                }
            },

            textarea: <K extends FormSaverFieldName<TValues>>(name: K) => {
                registerDefaultValue(name, '' as TValues[K])

                return {
                    name,
                    ref: bindControl(),
                    value: valueToInputString(values[name]),
                    onChange: (event: ChangeEvent<HTMLTextAreaElement>) => {
                        const changed = setValueWithSavePolicy(
                            name,
                            event.target.value as TValues[K],
                            saveEvent === 'input'
                        )

                        if (changed) {
                            scheduleFocusedAutosave(event.currentTarget)
                        }
                    },
                    onBlur: handleTextBlur
                }
            },

            checkbox: <K extends FormSaverFieldName<TValues>>(name: K) => {
                registerDefaultValue(name, false as TValues[K])

                return {
                    name,
                    ref: bindControl(),
                    checked: Boolean(values[name]),
                    onChange: (event: ChangeEvent<HTMLInputElement>) => {
                        setValueWithSavePolicy(name, event.target.checked as TValues[K], true)
                    }
                }
            },

            radio: <K extends FormSaverFieldName<TValues>>(
                name: K,
                optionValue: NonNullable<TValues[K]>
            ) => {
                registerDefaultValue(name, '' as TValues[K])

                return {
                    name,
                    ref: bindControl(),
                    value: valueToSelectValue(optionValue),
                    checked: Object.is(values[name], optionValue),
                    onChange: (event: ChangeEvent<HTMLInputElement>) => {
                        if (event.target.checked) {
                            setValueWithSavePolicy(name, optionValue, true)
                        }
                    }
                }
            },

            select: <K extends FormSaverFieldName<TValues>>(name: K) => {
                registerDefaultValue(name, '' as TValues[K])

                return {
                    name,
                    ref: bindControl(),
                    value: valueToSelectValue(values[name]),
                    onChange: (event: ChangeEvent<HTMLSelectElement>) => {
                        setValueWithSavePolicy(name, event.target.value as TValues[K], true)
                    }
                }
            },

            multiSelect: <K extends FormSaverFieldName<TValues>>(name: K) => {
                registerDefaultValue(name, [] as unknown as TValues[K])

                return {
                    name,
                    ref: bindControl(),
                    multiple: true,
                    value: valueToMultiSelectValue(values[name]),
                    onChange: (event: ChangeEvent<HTMLSelectElement>) => {
                        setValueWithSavePolicy(
                            name,
                            getMultiSelectValues(event.target) as TValues[K],
                            true
                        )
                    }
                }
            }
        }),
        [
            bindControl,
            handleTextBlur,
            registerDefaultValue,
            saveEvent,
            scheduleFocusedAutosave,
            setValueWithSavePolicy,
            values
        ]
    )

    return useMemo<UseFormSaverResult<TValues>>(
        () => ({
            values,
            setValue,
            setValues,
            replaceValues,
            resetValues,
            clearStoredValues,
            clearUrlHashValues,
            restoreUrlHashFromStorage,
            saveForm,
            getValue,
            getString,
            getBoolean,
            getArray,
            hasRestored,
            restoredAt,
            lastSavedAt,
            bind
        }),
        [
            values,
            setValue,
            setValues,
            replaceValues,
            resetValues,
            clearStoredValues,
            clearUrlHashValues,
            restoreUrlHashFromStorage,
            saveForm,
            getValue,
            getString,
            getBoolean,
            getArray,
            hasRestored,
            restoredAt,
            lastSavedAt,
            bind
        ]
    )
}
