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
import { createEditTimers } from '../../core/domController.js'
import {
    ignoredFieldNames,
    indexRadioGroups,
    withoutIgnoredFields
} from '../../core/domControls.js'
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
import { areFormSaverValueMapsEqual, areFormSaverValuesEqual } from '../../core/valueEquality.js'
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
        link,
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

    const initialValuesRef = useRef<TValues>(initialValues ?? ({} as TValues))
    const boundControls = useRef(new Set<HTMLElement>())
    const [record, setRecord] = useState(() => ({ storageKey, defaults: {} as Partial<TValues> }))
    const registeredDefaults = record.defaults
    const [timers] = useState(createEditTimers)

    // A restore can schedule a write without user edits. Keep it flushable until the debounce expires.
    const pending = useRef({ sync: false, save: false, debouncing: false, dirty: false })
    const [values, setValuesState] = useState<TValues>(initialValuesRef.current)
    const [hasRestored, setHasRestored] = useState(false)
    const [restoredAt, setRestoredAt] = useState<number | undefined>()
    const [lastSavedAt, setLastSavedAt] = useState<number | undefined>()

    // Reset before rendering children so a new record never sees the previous values.
    if (record.storageKey !== storageKey) {
        setRecord({ storageKey, defaults: {} })
        setValuesState(initialValues ?? ({} as TValues))
        setHasRestored(false)
        setRestoredAt(undefined)
        setLastSavedAt(undefined)
    }

    const valuesRef = useLatestRef(values)
    const callbacks = useLatestRef(options)

    useEffect(() => {
        initialValuesRef.current = initialValues ?? ({} as TValues)
    }, [initialValues])

    const hashDefaults = useCallback(
        () =>
            withoutIgnoredFields<TValues>(
                buildResetValues<TValues>(initialValuesRef.current, registeredDefaults),
                boundControls.current
            ),
        [registeredDefaults]
    )

    const cancel = useCallback(() => {
        timers.cancel()
        pending.current.debouncing = false
        pending.current.save = false
        pending.current.dirty = false
    }, [timers])

    const actions = useDraftActions<TValues>(destination, hashDefaults, cancel, setLastSavedAt)

    useEffect(() => {
        pending.current.sync = restoreOnInit && !saveOnMount
        pending.current.save = saveOnMount
        return cancel
    }, [cancel, enabled, restoreOnInit, saveOnMount, storage, storageKey, urlHashEnabled])

    useEffect(() => {
        if (!enabled) {
            setHasRestored(true)
            return
        }

        const restore = (hashChange: boolean) => {
            try {
                const { source, draft } = restoreDraft<TValues>(
                    storageKey,
                    link.read(),
                    buildResetValues<TValues>(initialValuesRef.current, registeredDefaults),
                    {
                        storage: hashChange ? false : storage,
                        resetMissing,
                        keyField,
                        keepPrefix,
                        ignoredNames: ignoredFieldNames(boundControls.current),
                        getRadioGroups: () => indexRadioGroups(boundControls.current),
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
                    registeredDefaults,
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
                    pending.current.sync = false
                    pending.current.save = storage !== false || saveOnMount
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
        link,
        registeredDefaults,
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
                        const linkValues =
                            writeEmpty && !callbacks.current.mapBeforeSave
                                ? {
                                      ...registeredDefaults,
                                      ...hashValues,
                                      ...valuesToSave
                                  }
                                : hashValues
                        return storage === false
                            ? withoutIgnoredFields<TValues>(linkValues, boundControls.current)
                            : linkValues
                    }
                )

                if (storage === false || (reason !== 'sync' && currentStored)) {
                    pending.current.dirty = false
                    timers.cancelAutosave()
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
            registeredDefaults,
            enabled,
            hashDefaults,
            timers,
            callbacks,
            destination,
            storage,
            storageKey,
            writeEmpty
        ]
    )

    // Keep deadlines fixed while callbacks and URL options can change between edits.
    const latestPersist = useLatestRef(persistValues)

    useEffect(() => {
        if (!enabled || !hasRestored) {
            return
        }

        if (pending.current.sync) {
            pending.current.sync = false
            persistValues(valuesRef.current, 'sync')
            return
        }

        if (!pending.current.save) {
            return
        }

        pending.current.save = false
        pending.current.debouncing = true
        timers.schedule(debounceMs, () => {
            pending.current.debouncing = false
            latestPersist.current(valuesRef.current)
        })
    }, [enabled, hasRestored, persistValues, debounceMs, latestPersist, timers, values, valuesRef])

    const { setValueWithSavePolicy, setters } = useMemo(() => {
        const commit = (next: TValues, save: boolean) => {
            valuesRef.current = next
            pending.current.dirty = true
            pending.current.save = pending.current.save || save
            setValuesState(next)
        }

        // An edit to one field needs only one comparison, even on a large form.
        const setValueWithSavePolicy = <K extends FormSaverFieldName<TValues>>(
            name: K,
            value: TValues[K],
            save: boolean
        ) => {
            const current = valuesRef.current
            if (areFormSaverValuesEqual(getField(current, name), value)) {
                return false
            }
            commit({ ...current, [name]: value }, save)
            return true
        }

        const replaceValues = (next: TValues) => {
            if (!areFormSaverValueMapsEqual(valuesRef.current, next)) {
                commit(next, true)
            }
        }

        const setters: Pick<
            UseFormSaverResult<TValues>,
            'setValue' | 'setValues' | 'replaceValues' | 'resetValues'
        > = {
            setValue(name, value) {
                setValueWithSavePolicy(name, value, true)
            },

            setValues(patch) {
                const current = valuesRef.current
                const resolved = typeof patch === 'function' ? patch(current) : patch
                replaceValues(mergeValuesIfChanged<TValues>(current, resolved))
            },

            replaceValues,

            resetValues(next) {
                replaceValues(
                    next ?? buildResetValues<TValues>(initialValuesRef.current, registeredDefaults)
                )
            }
        }
        return { setValueWithSavePolicy, setters }
    }, [registeredDefaults, valuesRef])

    const flush = useCallback(
        (reason: 'save' | 'unload') => {
            timers.cancel()
            pending.current.save = false
            pending.current.debouncing = false
            return latestPersist.current(valuesRef.current, reason)
        },
        [latestPersist, timers, valuesRef]
    )

    const saveForm = useCallback(() => {
        flush('save')
    }, [flush])

    useEffect(() => {
        if (!enabled || !hasRestored) {
            return
        }

        return subscribeToPageUnload({
            storageKey,
            storage,
            trackUrlHash: restoreFromUrlHash,
            save: () => {
                return pending.current.dirty || pending.current.debouncing ? flush('unload') : null
            },
            ownsField: (fieldName) =>
                hasField(valuesRef.current, fieldName) || hasField(registeredDefaults, fieldName)
        })
    }, [
        registeredDefaults,
        enabled,
        flush,
        hasRestored,
        restoreFromUrlHash,
        storage,
        storageKey,
        valuesRef
    ])

    const getters = useMemo<
        Pick<UseFormSaverResult<TValues>, 'getValue' | 'getString' | 'getBoolean' | 'getArray'>
    >(
        () => ({
            getValue(name, fallback) {
                const value = getField(values, name)
                return value === undefined ? fallback : value
            },

            getString: (name) => valueToInputString(getField(values, name)),
            getBoolean: (name) => Boolean(getField(values, name)),
            getArray: (name) => valueToArray(getField(values, name))
        }),
        [values]
    )

    const handleTextBlur = useCallback((): void => {
        timers.cancelAutosave()

        if (saveEvent === 'change' && pending.current.dirty) {
            saveForm()
        }
    }, [timers, saveEvent, saveForm])

    // Track the actual elements, since separate forms can share field names.
    const bindControl = useCallback(
        <K extends FormSaverFieldName<TValues>>(name: K, defaultValue: TValues[K]) => {
            if (!hasField(registeredDefaults, name)) {
                setField(registeredDefaults, name, defaultValue)
            }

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
        },
        [registeredDefaults]
    )

    const bind = useMemo<UseFormSaverBinders<TValues>>(() => {
        const text = <K extends FormSaverFieldName<TValues>>(name: K) => {
            return {
                name,
                ref: bindControl(name, '' as TValues[K]),
                value: valueToInputString(getField(values, name)),
                onChange: (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
                    const changed = setValueWithSavePolicy(
                        name,
                        event.target.value as TValues[K],
                        saveEvent === 'input'
                    )
                    if (changed && enabled) {
                        timers.scheduleAutosave(event.currentTarget, autosaveMs, () => {
                            if (pending.current.dirty) {
                                saveForm()
                            }
                        })
                    }
                },
                onBlur: handleTextBlur
            }
        }

        return {
            text,
            textarea: text,

            checkbox: <K extends FormSaverFieldName<TValues>>(name: K) => {
                return {
                    name,
                    ref: bindControl(name, false as TValues[K]),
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
                return {
                    name,
                    ref: bindControl(name, '' as TValues[K]),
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
                return {
                    name,
                    ref: bindControl(name, '' as TValues[K]),
                    value: valueToSelectValue(getField(values, name)),
                    onChange: (event: ChangeEvent<HTMLSelectElement>) => {
                        setValueWithSavePolicy(name, event.target.value as TValues[K], true)
                    }
                }
            },

            multiSelect: <K extends FormSaverFieldName<TValues>>(name: K) => {
                return {
                    name,
                    ref: bindControl(name, [] as unknown as TValues[K]),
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
        }
    }, [
        bindControl,
        handleTextBlur,
        saveEvent,
        autosaveMs,
        enabled,
        timers,
        saveForm,
        setValueWithSavePolicy,
        values
    ])

    return useMemo<UseFormSaverResult<TValues>>(
        () => ({
            values,
            ...setters,
            ...actions,
            saveForm,
            ...getters,
            hasRestored,
            restoredAt,
            lastSavedAt,
            bind
        }),
        [values, setters, actions, saveForm, getters, hasRestored, restoredAt, lastSavedAt, bind]
    )
}
