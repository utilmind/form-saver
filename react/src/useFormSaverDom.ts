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
    resetDomControls,
    resetDomFormValues
} from '../../core/domControls.js'
import type { FormSaverValues } from '../../core/types.js'
import { connectDomPersistence } from './domPersistence.js'
import { useBrowserLayoutEffect } from './reactEffects.js'
import type { UseFormSaverDomOptions, UseFormSaverDomResult } from './types.js'
import { useDestination, useDraftActions } from './useDestination.js'

type ReactDomController = DomController & ReturnType<typeof connectDomPersistence>['methods']

export const useFormSaverDom = <TRoot extends HTMLElement = HTMLElement>(
    options: UseFormSaverDomOptions
): UseFormSaverDomResult<TRoot> => {
    const {
        debounceMs = DEF_FORM_SAVER_DEBOUNCE_MS,
        saveEvent = DEF_FORM_SAVER_SAVE_EVENT,
        autosaveMs = DEF_FORM_SAVER_AUTOSAVE_MS,
        restoreOnInit = true,
        includePasswords = false,
        controlSelector,
        ignoreSelector
    } = options

    const destination = useDestination(options)
    const { enabled, storageKey } = destination
    const previousKey = useRef(storageKey)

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

    // Reset only managed controls, without dispatching a form-wide reset event.
    useBrowserLayoutEffect(() => {
        if (previousKey.current !== storageKey) {
            previousKey.current = storageKey
            if (rootRef.current) {
                resetDomControls(rootRef.current, controlOptions)
            }
            setRestoredAt(undefined)
            setLastSavedAt(undefined)
        }
    }, [storageKey, controlOptions])

    const methods = useMemo(
        () => ({
            ref(node: TRoot | null) {
                rootRef.current = node
                setRoot(node)
            },

            saveForm: () => controller.current?.saveForm() ?? null,
            loadForm: () => controller.current?.loadForm() ?? null
        }),
        []
    )

    const hashDefaults = useCallback(() => {
        const currentRoot = rootRef.current
        return currentRoot ? collectDomFormDefaultValues(currentRoot, controlOptions) : {}
    }, [controlOptions])

    const cancel = useCallback(() => {
        controller.current?.cancel()
    }, [])
    const actions = useDraftActions<FormSaverValues>(
        destination,
        hashDefaults,
        cancel,
        setLastSavedAt
    )

    useEffect(() => {
        if (!root || !enabled) {
            return
        }
        const instance = createDomController(
            root,
            { ...controlOptions, debounceMs, autosaveMs, saveEvent },
            (controls) =>
                connectDomPersistence(
                    root,
                    { destination, controlOptions, callbacks, setRestoredAt, setLastSavedAt },
                    controls
                )
        )
        controller.current = instance
        return () => {
            controller.current = null
            instance.destroy()
        }
    }, [root, enabled, destination, controlOptions, debounceMs, autosaveMs, saveEvent])

    // Changing only timer settings should never restore over unsaved input.
    useEffect(() => {
        if (!root) {
            return
        }
        const instance = controller.current
        if (instance && restoreOnInit) {
            instance.loadForm()
        }
        setHasRestored(true)
    }, [root, enabled, destination, controlOptions, restoreOnInit])

    const fields = useMemo(
        () => ({
            getValues: () => (root ? collectDomFormValues(root, controlOptions) : {}),

            clearValues() {
                if (!root) {
                    return null
                }
                resetDomControls(root, controlOptions, true)
                return methods.saveForm()
            },

            resetValues() {
                if (!root) {
                    return null
                }
                // Preserve the native reset event.
                resetDomFormValues(root, controlOptions)
                return methods.saveForm()
            }
        }),
        [root, controlOptions, methods]
    )

    return useMemo<UseFormSaverDomResult<TRoot>>(
        () => ({
            ...methods,
            ...fields,
            ...actions,
            hasRestored,
            restoredAt,
            lastSavedAt
        }),
        [methods, fields, actions, hasRestored, restoredAt, lastSavedAt]
    )
}
