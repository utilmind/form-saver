import type { DomControls, Draft } from '../../core/domController.js'
import {
    collectDomFormDefaultValues,
    type DomControlOptions,
    getDomFormControls,
    hasNullRadio
} from '../../core/domControls.js'
import { subscribeToPageUnload } from '../../core/pageUnload.js'
import { mergeFormValues, readStoredForm, writeStoredForm } from '../../core/storage.js'
import type { BrowserStorageName, FormSaverValues } from '../../core/types.js'
import {
    getRegisteredUrlHashDefaultValues,
    getUrlSaveResult,
    resolveFormRestoreSource,
    type resolveUrlHashOptions,
    selectUrlHashValues,
    subscribeToHashChanges,
    writeFormValuesToUrlHash
} from '../../core/urlHash.js'
import { persistChanges } from './persistChanges.js'
import type { UseFormSaverDomOptions } from './types.js'

interface DomPersistenceOptions extends ReturnType<typeof resolveUrlHashOptions> {
    storageKey: string
    storage: BrowserStorageName | false
    mergeUnknownKeys: boolean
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
    const {
        storageKey,
        storage,
        mergeUnknownKeys,
        controlOptions,
        callbacks,
        setRestoredAt,
        setLastSavedAt,
        urlHashEnabled,
        restoreFromUrlHash,
        resetMissing,
        writeEmpty,
        keyField,
        keepPrefix,
        urlHashHistoryMode: historyMode
    } = config
    const storageOptions = storage === false ? null : { storage, mergeUnknownKeys }
    const missingStorageKey = storage !== false && !storageKey
    const defaults = () => collectDomFormDefaultValues(root, controlOptions)
    const prepare = (values: FormSaverValues) => {
        const { mapBeforeSave } = callbacks.current
        return mapBeforeSave ? mapBeforeSave(values) : values
    }

    const writeHash = (values: FormSaverValues, stored?: Draft | null) => {
        if (!urlHashEnabled) {
            return
        }
        const combined =
            stored && mergeUnknownKeys
                ? mergeFormValues<FormSaverValues>(stored.values, values, true)
                : values
        const template =
            storage === false
                ? defaults()
                : (getRegisteredUrlHashDefaultValues<FormSaverValues>(storageKey, storage) ?? {})
        writeFormValuesToUrlHash<FormSaverValues>(
            selectUrlHashValues<FormSaverValues>(combined, template),
            historyMode,
            template,
            keepPrefix,
            writeEmpty
        )
    }

    const syncHash = (values: FormSaverValues) => {
        if (urlHashEnabled) {
            const stored =
                storageOptions && mergeUnknownKeys
                    ? readStoredForm<FormSaverValues>(storageKey, storageOptions)
                    : null
            writeHash(prepare(values), stored)
        }
    }

    const saved = (draft: Draft) => {
        setLastSavedAt(draft.meta.savedAt)
        callbacks.current.onSave?.(draft.values, draft.meta)
    }

    const save = (unloading: boolean) => {
        if (missingStorageKey) {
            return null
        }
        try {
            const next = prepare(controls.getValues())
            const { previous, written, current } = persistChanges<FormSaverValues>(
                storageKey,
                storage,
                next,
                mergeUnknownKeys,
                true
            )
            const oldHash = storage === false ? window.location.hash : undefined
            if (!unloading || !current) {
                if (written) {
                    writeHash(written.values)
                } else {
                    writeHash(next, previous)
                }
            }
            const result = written ?? getUrlSaveResult<FormSaverValues>(oldHash, next)
            if (result) {
                saved(result)
            }
            return result ?? current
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
            const source = resolveFormRestoreSource<FormSaverValues>(
                storageKey,
                restoreFromUrlHash ? window.location.hash : '',
                initial,
                {
                    storage: hashChange ? false : storage,
                    hasNullRadio: (name) =>
                        hasNullRadio(getDomFormControls(root, controlOptions), name),
                    resetMissing,
                    keyField,
                    keepPrefix
                }
            )
            if (!source.values) {
                if (!hashChange) {
                    syncHash(initial)
                }
                return null
            }

            const meta = source.stored?.meta ?? { savedAt: Date.now() }
            const { mapAfterLoad } = callbacks.current
            const values = mapAfterLoad ? mapAfterLoad(source.values, meta) : source.values
            if (!values) {
                return null
            }
            const draft = { values, meta }
            controls.restore(draft)
            const complete = controls.getValues()
            setRestoredAt(meta.savedAt)
            callbacks.current.onRestore?.(values, meta)

            if (storageOptions) {
                if (source.source === 'hash') {
                    const written = writeStoredForm<FormSaverValues>(
                        storageKey,
                        prepare(complete),
                        storageOptions
                    )
                    if (written) {
                        writeHash(written.values)
                        saved(written)
                        return written
                    }
                }
                syncHash(complete)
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
                ownsField: (_name, element) => root.contains(element)
            }),
        dispose: restoreFromUrlHash ? subscribeToHashChanges(controls.loadHash) : undefined
    }
}
