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
import { hasNullRadio, ignoredFieldNames, withoutIgnoredFields } from '../../core/domControls.js'
import { fieldNames, getField, hasField, setField } from '../../core/fields.js'
import { subscribeToPageUnload } from '../../core/pageUnload.js'
import { prepareFormValuesForSave } from '../../core/storage.js'
import type {
    FormSaverFieldName,
    FormSaverPrimitive,
    FormSaverValue,
    FormSaverValuesConstraint,
    StoredFormSaverData
} from '../../core/types.js'
import { subscribeToHashChanges } from '../../core/urlHash.js'
import { areFormSaverValueMapsEqual } from '../../core/valueEquality.js'
import { useFocusedControlAutosave } from './focusedControlAutosave.js'
import { persistChanges, restoreDraft, type SaveReason } from './persistChanges.js'
import type { UseFormSaverBinders, UseFormSaverOptions, UseFormSaverResult } from './types.js'
import { useDestination, useDraftActions } from './useDestination.js'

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

    for (const key of fieldNames(patch)) {
        const val = patch[key]
        if (!Object.is(getField(current, key), val)) {
            if (!nextValues) {
                nextValues = { ...current }
            }
            setField(nextValues, key, val as TValues[typeof key])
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
    if (restoreUnknownKeys) {
        return { ...values }
    }

    const result: Partial<TValues> = {}
    // Pick explicit initial-value keys first.
    for (const key of fieldNames(initialValues)) {
        const val = getField(values, key)
        if (val !== undefined) {
            setField(result, key, val)
        }
    }

    // Then pick keys learned from bind helpers when initialValues is omitted.
    for (const key of fieldNames(registeredDefaults)) {
        const val = getField(values, key)
        if (val !== undefined) {
            setField(result, key, val)
        }
    }

    return result
}

const buildResetValues = <TValues extends FormSaverValuesConstraint<TValues>>(
    initialValues: TValues,
    registeredDefaults: Partial<TValues>
): TValues => {
    return { ...registeredDefaults, ...initialValues }
}

// Hook
export const useFormSaver = <TValues extends FormSaverValuesConstraint<TValues>>(
    options: UseFormSaverOptions<TValues>
): UseFormSaverResult<TValues> => {
    const {
        initialValues,
        debounceMs = DEF_FORM_SAVER_DEBOUNCE_MS,
        saveEvent = DEF_FORM_SAVER_SAVE_EVENT,
        autosaveMs = DEF_FORM_SAVER_AUTOSAVE_MS,
        restoreOnInit = true,
        saveOnMount = false,
        restoreUnknownKeys = false
    } = options

    const destination = useDestination(options)
    const {
        enabled,
        storage,
        storageKey,
        urlHashEnabled,
        restoreFromUrlHash,
        resetMissing,
        keyField,
        keepPrefix,
        writeEmpty
    } = destination

    const emptyInitialValuesRef = useRef<TValues>({} as TValues)
    const initialValuesRef = useRef<TValues>(initialValues ?? emptyInitialValuesRef.current)
    const boundControls = useRef(new Set<HTMLElement>())
    const registeredDefaultsRef = useRef<Partial<TValues>>({})
    const initialHashSyncPendingRef = useRef(restoreOnInit && !saveOnMount)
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
    const callbacks = useLatestRef(options)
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

    const hashDefaults = useCallback(
        () =>
            withoutIgnoredFields<TValues>(
                buildResetValues<TValues>(initialValuesRef.current, registeredDefaultsRef.current),
                boundControls.current
            ),
        []
    )

    const cancel = useCallback(() => {
        clearSaveTimer()
        cancelFocusedAutosave()
        isDirtyRef.current = false
        pendingSaveRef.current = false
    }, [clearSaveTimer, cancelFocusedAutosave])
    const actions = useDraftActions<TValues>(destination, hashDefaults, cancel, setLastSavedAt)

    useEffect(() => {
        initialHashSyncPendingRef.current = restoreOnInit && !saveOnMount
        pendingSaveRef.current = saveOnMount
        return cancel
    }, [cancel, restoreOnInit, saveOnMount, storage, storageKey, urlHashEnabled])

    useEffect(() => {
        if (!enabled) {
            setHasRestored(true)
            return
        }

        const restore = (hashChange: boolean) => {
            try {
                const { source, draft } = restoreDraft<TValues>(
                    storageKey,
                    restoreFromUrlHash,
                    buildResetValues<TValues>(
                        initialValuesRef.current,
                        registeredDefaultsRef.current
                    ),
                    {
                        storage: hashChange ? false : storage,
                        resetMissing,
                        keyField,
                        keepPrefix,
                        ignoredNames: ignoredFieldNames(boundControls.current),
                        hasNullRadio: (name) => hasNullRadio(boundControls.current, name),
                        filter: (values) =>
                            withoutIgnoredFields<TValues>(values, boundControls.current),
                        mapAfterLoad: callbacks.current.mapAfterLoad,
                        writeEmpty,
                        restoreUnknownKeys
                    }
                )
                if (!draft) {
                    return
                }

                const { values: loadedValues, meta } = draft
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
                callbacks.current.onRestore?.(knownValues, meta)

                if (source === 'hash') {
                    initialHashSyncPendingRef.current = false
                    pendingSaveRef.current = storage !== false || saveOnMount
                }
            } catch (error) {
                callbacks.current.onError?.(error)
            } finally {
                setHasRestored(true)
            }
        }

        if (restoreOnInit) {
            restore(false)
        } else {
            setHasRestored(true)
        }
        if (restoreFromUrlHash) {
            return subscribeToHashChanges(() => restore(true))
        }
    }, [
        resetMissing,
        writeEmpty,
        enabled,
        callbacks,
        restoreFromUrlHash,
        restoreUnknownKeys,
        restoreOnInit,
        saveOnMount,
        keyField,
        keepPrefix,
        storage,
        storageKey,
        valuesRef
    ])

    const persistValues = useCallback(
        (nextValues: TValues, reason: SaveReason = 'save'): StoredFormSaverData<TValues> | null => {
            if (!enabled || (storage !== false && !storageKey)) {
                return null
            }

            try {
                const valuesToSave = prepareFormValuesForSave<TValues>(
                    withoutIgnoredFields<TValues>(nextValues, boundControls.current),
                    callbacks.current.mapBeforeSave
                )
                const { current: currentStored, saved } = persistChanges<TValues>(
                    destination,
                    valuesToSave,
                    hashDefaults,
                    reason,
                    (hashValues) => {
                        // Bind-only controls can display a default before their first edit.
                        const link =
                            writeEmpty && !callbacks.current.mapBeforeSave
                                ? {
                                      ...registeredDefaultsRef.current,
                                      ...hashValues,
                                      ...valuesToSave
                                  }
                                : hashValues
                        return storage === false
                            ? withoutIgnoredFields<TValues>(link, boundControls.current)
                            : link
                    }
                )

                if (storage === false || (reason !== 'sync' && currentStored)) {
                    isDirtyRef.current = false
                    cancelFocusedAutosave()
                }

                if (saved) {
                    setLastSavedAt(saved.meta.savedAt)
                    callbacks.current.onSave?.(saved.values, saved.meta)
                }

                return saved ?? currentStored
            } catch (error) {
                callbacks.current.onError?.(error)
                return null
            }
        },
        [
            enabled,
            hashDefaults,
            cancelFocusedAutosave,
            callbacks,
            destination,
            storage,
            storageKey,
            writeEmpty
        ]
    )

    const scheduleSave = useCallback((): void => {
        clearSaveTimer()

        if (debounceMs <= 0) {
            persistValues(valuesRef.current)
            return
        }

        saveTimerRef.current = setTimeout(() => {
            saveTimerRef.current = null
            persistValues(valuesRef.current)
        }, debounceMs)
    }, [clearSaveTimer, debounceMs, persistValues, valuesRef])

    useEffect(() => {
        if (!enabled || !hasRestored) {
            return
        }

        if (initialHashSyncPendingRef.current) {
            initialHashSyncPendingRef.current = false
            persistValues(valuesRef.current, 'sync')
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
            setField(patch, name, value)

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

    const saveForm = useCallback((): void => {
        clearSaveTimer()
        cancelFocusedAutosave()
        pendingSaveRef.current = false
        persistValues(valuesRef.current)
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
                return persistValues(valuesRef.current, 'unload')
            },
            ownsField: (fieldName) =>
                hasField(valuesRef.current, fieldName) ||
                hasField(registeredDefaultsRef.current, fieldName)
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
            const value = getField(values, name)

            return value === undefined ? fallbackValue : value
        },
        [values]
    )

    const getString = useCallback(
        <K extends FormSaverFieldName<TValues>>(name: K): string =>
            valueToInputString(getField(values, name)),
        [values]
    )

    const getBoolean = useCallback(
        <K extends FormSaverFieldName<TValues>>(name: K): boolean =>
            Boolean(getField(values, name)),
        [values]
    )

    const getArray = useCallback(
        <K extends FormSaverFieldName<TValues>>(name: K): readonly FormSaverPrimitive[] =>
            valueToArray(getField(values, name)),
        [values]
    )

    const registerDefaultValue = useCallback(
        <K extends FormSaverFieldName<TValues>>(name: K, defaultValue: TValues[K]): void => {
            if (!hasField(registeredDefaultsRef.current, name)) {
                setField(registeredDefaultsRef.current, name, defaultValue)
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
                    value: valueToInputString(getField(values, name)),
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
                    value: valueToInputString(getField(values, name)),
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
                    checked: Boolean(getField(values, name)),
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
                    checked: Object.is(getField(values, name), optionValue),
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
                    value: valueToSelectValue(getField(values, name)),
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
                    value: valueToMultiSelectValue(getField(values, name)),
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
            ...actions,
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
            actions,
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
