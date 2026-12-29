import { collectDomFormDefaultValues } from '../../core/domControls.js'
import { getField, setField } from '../../core/fields.js'
import { writePageUnloadMarker } from '../../core/pageUnload.js'
import { readStoredForm, removeStoredForm, writeStoredForm } from '../../core/storage.js'
import type {
    BrowserStorageName,
    FormSaverUrlHashOptions,
    FormSaverValues
} from '../../core/types.js'
import {
    clearFormValuesFromUrlHash,
    getUrlSaveResult,
    resolveFormRestoreSource,
    resolveUrlHashOptions,
    subscribeToHashChanges,
    writeFormValuesToUrlHash
} from '../../core/urlHash.js'
import {
    type ControllerOptions,
    createInitializer,
    type Draft,
    type FormSaverLite
} from './controller.js'

export type { FormSaverUrlHashOptions, FormSaverValues } from '../../core/types.js'
export { createFormUrl } from '../../core/urlHash.js'

export type FormSaverOptions = ControllerOptions &
    (
        | {
              storageKey: string
              storage?: BrowserStorageName
              urlHash?: boolean | FormSaverUrlHashOptions
          }
        | { storageKey?: string; storage: false; urlHash: true | FormSaverUrlHashOptions }
    )

interface UrlMethods {
    clearUrlHashValues: () => void
    restoreUrlHashFromStorage: () => Draft | null
}

export type FormSaver = FormSaverLite & UrlMethods

export const initFormSaver: (target: HTMLElement | string, options: FormSaverOptions) => FormSaver =
    createInitializer<FormSaverOptions, UrlMethods>((root, options, controls) => {
        const {
            storageKey = '',
            storage = 'localStorage',
            urlHash = false,
            mergeUnknownKeys
        } = options
        const {
            urlHashEnabled,
            restoreFromUrlHash,
            resetMissing,
            writeEmpty,
            keyField,
            keepFirstHashPart,
            urlHashArraySeparator: arraySeparator,
            urlHashHistoryMode: historyMode
        } = resolveUrlHashOptions(urlHash)
        if (
            storage === false
                ? !urlHashEnabled
                : !storageKey || !['localStorage', 'sessionStorage'].includes(storage)
        ) {
            throw new Error('Choose a storage key or enable URL-only mode')
        }

        const defaults = () => collectDomFormDefaultValues(root, options)
        let disposed = false

        // Never expose unrelated keys from a shared draft in the address bar.
        const writeHash = (values: FormSaverValues, template = defaults()) => {
            try {
                writeFormValuesToUrlHash(
                    values,
                    historyMode,
                    template,
                    keepFirstHashPart,
                    arraySeparator,
                    writeEmpty
                )
            } catch (error) {
                options.onError?.(error as Error)
            }
        }

        const methods = {
            clearUrlHashValues() {
                if (!disposed && urlHashEnabled) {
                    if (storage === false) {
                        controls.cancel()
                    }
                    try {
                        clearFormValuesFromUrlHash(historyMode, keepFirstHashPart)
                    } catch (error) {
                        options.onError?.(error as Error)
                    }
                }
            },
            restoreUrlHashFromStorage() {
                if (disposed || !urlHashEnabled || storage === false) {
                    return null
                }
                const draft = readStoredForm<FormSaverValues>(storageKey, { storage })
                if (draft) {
                    const template = defaults()
                    const known: FormSaverValues = {}
                    for (const key in template) {
                        setField(known, key, getField(draft.values, key))
                    }
                    writeHash(known, template)
                }
                return draft
            }
        }

        const unsubscribe = restoreFromUrlHash
            ? subscribeToHashChanges(controls.loadHash)
            : undefined

        return {
            methods,
            save(unloading) {
                const values = controls.getValues()
                const draft =
                    storage === false
                        ? null
                        : writeStoredForm(storageKey, values, { storage, mergeUnknownKeys })
                if (storage !== false && !draft) {
                    options.onError?.(new Error('Could not save form'))
                }
                if (!urlHashEnabled) {
                    return draft
                }

                // A last-moment history write can be lost during F5. Mark the focused draft instead.
                if (unloading && storage !== false && draft && restoreFromUrlHash) {
                    const active = document.activeElement
                    const fieldName = active && root.contains(active) && active.getAttribute('name')
                    if (fieldName) {
                        writePageUnloadMarker(storageKey, storage, {
                            fieldName,
                            savedAt: draft.meta.savedAt
                        })
                        return draft
                    }
                }
                const previous = draft ? undefined : window.location.hash
                writeHash(values)
                return draft ?? getUrlSaveResult(previous, values)
            },
            load(hashChange) {
                if (!urlHashEnabled && storage !== false) {
                    const draft = readStoredForm<FormSaverValues>(storageKey, { storage })
                    if (draft) {
                        controls.restore(draft)
                    }
                    return draft
                }
                const template = defaults()
                // A navigation patches live edits. Only the initial load falls back to storage.
                const source = resolveFormRestoreSource(
                    storageKey,
                    restoreFromUrlHash ? window.location.hash : '',
                    template,
                    {
                        storage: hashChange ? false : storage,
                        keyField,
                        resetMissing,
                        keepFirstHashPart,
                        arraySeparator
                    }
                )
                if (!source.values) {
                    if (!hashChange) {
                        writeHash(controls.getValues(), template)
                    }
                    return null
                }
                const draft = source.stored ?? {
                    values: source.values,
                    meta: { savedAt: Date.now() }
                }
                controls.restore(draft)
                if (storage !== false) {
                    if (source.source === 'hash') {
                        return controls.saveForm() ?? draft
                    }
                    writeHash(controls.getValues(), template)
                }
                return draft
            },
            clear: storage === false ? undefined : () => removeStoredForm(storageKey, storage),
            dispose() {
                disposed = true
                unsubscribe?.()
            }
        }
    })
