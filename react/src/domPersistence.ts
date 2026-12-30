import type { DomControls, Draft } from '../../core/domController.js'
import {
    collectDomFormDefaultValues,
    containsField,
    type DomControlOptions,
    getDomFormControls,
    indexRadioGroups
} from '../../core/domControls.js'
import { subscribeToPageUnload } from '../../core/pageUnload.js'
import { prepareFormValuesForSave } from '../../core/storage.js'
import type { FormSaverValues } from '../../core/types.js'
import { subscribeToHashChanges } from '../../core/urlHash.js'
import { persistChanges, restoreDraft, type SaveReason } from './persistChanges.js'
import type { UseFormSaverDomOptions } from './types.js'
import type { Destination } from './useDestination.js'

interface DomPersistenceOptions {
    destination: Destination
    controlOptions: DomControlOptions
    callbacks: { current: UseFormSaverDomOptions }
    setRestoredAt: (timestamp: number) => void
    setLastSavedAt: (timestamp: number) => void
}

// React scopes can share one key and contribute different controls to the same URL.
export function connectDomPersistence(
    root: HTMLElement,
    config: DomPersistenceOptions,
    controls: DomControls
) {
    const { destination, controlOptions, callbacks, setRestoredAt, setLastSavedAt } = config
    const {
        storageKey,
        storage,
        urlHashEnabled,
        restoreFromUrlHash,
        resetMissing,
        keyField,
        keepPrefix
    } = destination
    const missingStorageKey = storage !== false && !storageKey
    const defaults = () => collectDomFormDefaultValues(root, controlOptions)
    const persist = (values: FormSaverValues, reason: SaveReason) => {
        const { saved, current } = persistChanges<FormSaverValues>(
            destination,
            prepareFormValuesForSave<FormSaverValues>(values, callbacks.current.mapBeforeSave),
            defaults,
            reason
        )
        if (saved) {
            setLastSavedAt(saved.meta.savedAt)
            callbacks.current.onSave?.(saved.values, saved.meta)
        }
        return saved ?? current
    }

    const save = (unloading: boolean) => {
        if (missingStorageKey) {
            return null
        }
        try {
            return persist(controls.getValues(), unloading ? 'unload' : 'save')
        } catch (error) {
            callbacks.current.onError?.(error)
            return null
        }
    }

    const load = (hashChange: boolean) => {
        if (missingStorageKey) {
            return null
        }
        try {
            const initial = defaults()
            const { source, draft } = restoreDraft<FormSaverValues>(
                storageKey,
                destination.link.read(),
                initial,
                {
                    resetMissing,
                    keyField,
                    keepPrefix,
                    storage: hashChange ? false : storage,
                    getRadioGroups: () =>
                        indexRadioGroups(getDomFormControls(root, controlOptions)),
                    mapAfterLoad: callbacks.current.mapAfterLoad
                }
            )
            if (!draft) {
                if (!source && !hashChange && urlHashEnabled) {
                    persist(initial, 'sync')
                }
                return null
            }

            const { values, meta } = draft
            controls.restore(draft)
            const complete = controls.getValues()
            setRestoredAt(meta.savedAt)
            callbacks.current.onRestore?.(values, meta)

            if (storage !== false) {
                if (source === 'hash') {
                    return persist(complete, 'restore') ?? draft
                }
                if (urlHashEnabled) {
                    persist(complete, 'sync')
                }
            }
            return draft
        } catch (error) {
            callbacks.current.onError?.(error)
            return null
        }
    }

    return {
        save,
        load,
        methods: { cancel: controls.cancel },
        retryOnUnload: storage !== false,
        subscribeUnload: (flush: () => Draft | null) =>
            subscribeToPageUnload({
                storageKey,
                storage,
                trackUrlHash: restoreFromUrlHash,
                save: flush,
                ownsField: (_name, element) => containsField(root, element)
            }),
        dispose: restoreFromUrlHash ? subscribeToHashChanges(controls.loadHash) : undefined
    }
}
