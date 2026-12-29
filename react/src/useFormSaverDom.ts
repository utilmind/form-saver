/**
 * DOM-based React hook for persisted uncontrolled native form controls.
 *
 * This API is intentionally closer to the legacy jQuery plugin: attach a ref to
 * a form or container, and FormSaver will collect/restore named native controls
 * inside that scope. It is best for uncontrolled inputs. For controlled React
 * state, keep using useFormSaver.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import {
    DEF_FORM_SAVER_AUTOSAVE_MS,
    DEF_FORM_SAVER_DEBOUNCE_MS,
    DEF_FORM_SAVER_SAVE_EVENT
} from '../../core/defaults.js'
import { createDomController, type DomController } from '../../core/domController.js'
import {
    collectDomFormDefaultValues,
    collectDomFormValues,
    type DomControlOptions,
    resetDomFormValues
} from '../../core/domControls.js'
import { removeStoredForm } from '../../core/storage.js'
import type { FormSaverValues } from '../../core/types.js'
import {
    clearFormValuesFromUrlHash,
    resolveUrlHashOptions,
    restoreUrlHashFromStorage as restoreStoredUrlHash,
    subscribeToUrlHashDefaultValues
} from '../../core/urlHash.js'
import { connectDomPersistence } from './domPersistence.js'
import { useBrowserLayoutEffect } from './reactEffects.js'
import type { UseFormSaverDomOptions, UseFormSaverDomResult } from './types.js'

type ReactDomController = DomController & ReturnType<typeof connectDomPersistence>['methods']

export const useFormSaverDom = <TRoot extends HTMLElement = HTMLElement>(
    options: UseFormSaverDomOptions
): UseFormSaverDomResult<TRoot> => {
    const {
        storageKey = '',
        storage = 'localStorage',
        enabled: requestedEnabled = true,
        debounceMs = DEF_FORM_SAVER_DEBOUNCE_MS,
        saveEvent = DEF_FORM_SAVER_SAVE_EVENT,
        autosaveMs = DEF_FORM_SAVER_AUTOSAVE_MS,
        restoreOnMount = true,
        urlHash = false,
        mergeUnknownKeys = true,
        includePasswords = false,
        controlSelector,
        ignoreSelector
    } = options

    const {
        urlHashEnabled,
        restoreFromUrlHash,
        resetMissing,
        writeEmpty,
        urlHashHistoryMode,
        keyField,
        keepFirstHashPart,
        urlHashArraySeparator
    } = resolveUrlHashOptions(urlHash)
    const enabled = requestedEnabled && (storage !== false || urlHashEnabled)

    const [root, setRoot] = useState<TRoot | null>(null)
    const rootRef = useRef<TRoot | null>(null)
    const [hasRestored, setHasRestored] = useState(false)
    const [restoredAt, setRestoredAt] = useState<number | undefined>()
    const [lastSavedAt, setLastSavedAt] = useState<number | undefined>()
    const controller = useRef<ReactDomController | null>(null)
    const callbacks = useRef(options)
    callbacks.current = options

    const controlOptions = useMemo<DomControlOptions>(
        () => ({
            includePasswords,
            controlSelector,
            ignoreSelector
        }),
        [controlSelector, ignoreSelector, includePasswords]
    )

    const ref = useCallback((node: TRoot | null): void => {
        rootRef.current = node
        setRoot(node)
    }, [])

    const hashDefaults = useCallback(() => {
        const currentRoot = rootRef.current
        return currentRoot ? collectDomFormDefaultValues(currentRoot, controlOptions) : {}
    }, [controlOptions])

    useBrowserLayoutEffect(() => {
        if (enabled && urlHashEnabled && storage !== false && storageKey) {
            return subscribeToUrlHashDefaultValues(storageKey, storage, hashDefaults)
        }
    }, [enabled, urlHashEnabled, hashDefaults, storage, storageKey])

    // Compare resolved options by value. Inline callbacks and hash objects must
    // not remount the controller or overwrite a field being edited.
    const persistence = useMemo(
        () => ({
            storageKey,
            storage,
            controlOptions,
            mergeUnknownKeys,
            callbacks,
            setRestoredAt,
            setLastSavedAt,
            urlHashEnabled,
            restoreFromUrlHash,
            resetMissing,
            writeEmpty,
            keyField,
            keepFirstHashPart,
            urlHashArraySeparator,
            urlHashHistoryMode
        }),
        [
            storageKey,
            storage,
            controlOptions,
            mergeUnknownKeys,
            urlHashEnabled,
            restoreFromUrlHash,
            resetMissing,
            writeEmpty,
            keyField,
            keepFirstHashPart,
            urlHashArraySeparator,
            urlHashHistoryMode
        ]
    )

    useEffect(() => {
        if (!root || !enabled) {
            return
        }
        const instance = createDomController(
            root,
            { ...persistence.controlOptions, debounceMs, autosaveMs, saveEvent },
            (controls) => connectDomPersistence(root, persistence, controls)
        )
        controller.current = instance
        return () => {
            controller.current = null
            instance.destroy()
        }
    }, [root, enabled, persistence, debounceMs, autosaveMs, saveEvent])

    // Changing only timer settings should never restore over unsaved input.
    useEffect(() => {
        if (!root) {
            return
        }
        const instance = controller.current
        if (instance) {
            if (restoreOnMount) {
                instance.loadForm()
            } else {
                instance.syncHash(instance.getValues())
            }
        }
        setHasRestored(true)
    }, [root, enabled, persistence, restoreOnMount])

    const saveForm = useCallback(() => controller.current?.saveForm() ?? null, [])
    const loadForm = useCallback(() => controller.current?.loadForm() ?? null, [])

    const resetValues = useCallback(() => {
        if (!root) {
            return null
        }
        // React's public reset uses the native form reset, including its reset event.
        resetDomFormValues(root, controlOptions)
        return saveForm()
    }, [root, controlOptions, saveForm])

    const clearStoredValues = useCallback((): void => {
        if (storage === false) {
            return
        }

        try {
            controller.current?.cancel()
            removeStoredForm(storageKey, storage)
            setLastSavedAt(undefined)
        } catch (error) {
            callbacks.current.onError?.(error)
        }
    }, [storage, storageKey])

    const clearUrlHashValues = useCallback((): void => {
        if (storage === false) {
            if (!urlHashEnabled) {
                return
            }
            controller.current?.cancel()
        }
        clearFormValuesFromUrlHash(urlHashHistoryMode, keepFirstHashPart)
    }, [keepFirstHashPart, storage, urlHashEnabled, urlHashHistoryMode])

    const restoreUrlHashFromStorage = useCallback(() => {
        if (storage === false) {
            return null
        }
        return restoreStoredUrlHash<FormSaverValues>(storageKey, {
            storage,
            defaultValues: enabled && urlHashEnabled ? undefined : hashDefaults(),
            historyMode: urlHashHistoryMode,
            writeEmpty,
            keepFirstHashPart,
            arraySeparator: urlHashArraySeparator
        })
    }, [
        enabled,
        hashDefaults,
        keepFirstHashPart,
        storage,
        storageKey,
        urlHashArraySeparator,
        urlHashEnabled,
        urlHashHistoryMode,
        writeEmpty
    ])

    const getValues = useCallback((): FormSaverValues => {
        return root ? collectDomFormValues(root, controlOptions) : {}
    }, [controlOptions, root])

    return useMemo<UseFormSaverDomResult<TRoot>>(
        () => ({
            ref,
            getValues,
            saveForm,
            loadForm,
            resetValues,
            clearStoredValues,
            clearUrlHashValues,
            restoreUrlHashFromStorage,
            hasRestored,
            restoredAt,
            lastSavedAt
        }),
        [
            ref,
            getValues,
            saveForm,
            loadForm,
            resetValues,
            clearStoredValues,
            clearUrlHashValues,
            restoreUrlHashFromStorage,
            hasRestored,
            restoredAt,
            lastSavedAt
        ]
    )
}
