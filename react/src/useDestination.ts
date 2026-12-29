import { useMemo } from 'react'

import { removeStoredForm } from '../../core/storage.js'
import type {
    FormSaverDestination,
    FormSaverUrlHashOptions,
    FormSaverValuesConstraint
} from '../../core/types.js'
import {
    clearFormValuesFromUrlHash,
    resolveUrlHashOptions,
    restoreUrlHashFromStorage as restoreStoredUrlHash,
    subscribeToUrlHashDefaultValues
} from '../../core/urlHash.js'
import { useBrowserLayoutEffect } from './reactEffects.js'

type Options = FormSaverDestination & {
    enabled?: boolean
    mergeUnknownKeys?: boolean
    urlHash?: boolean | FormSaverUrlHashOptions
}

// Inline hash options must not remount the DOM controller or restart a pending save.
export function useDestination(options: Options) {
    const {
        storageKey = '',
        storage = 'local',
        mergeUnknownKeys = true,
        enabled = true,
        urlHash = false
    } = options
    const {
        urlHashEnabled,
        restoreFromUrlHash,
        resetMissing,
        writeEmpty,
        keyField,
        keepPrefix,
        urlHashHistoryMode
    } = resolveUrlHashOptions(urlHash)
    return useMemo(
        () => ({
            enabled: enabled && (storage !== false || urlHashEnabled),
            storageKey,
            storage,
            mergeUnknownKeys,
            urlHashEnabled,
            restoreFromUrlHash,
            resetMissing,
            writeEmpty,
            keyField,
            keepPrefix,
            urlHashHistoryMode
        }),
        [
            enabled,
            storageKey,
            storage,
            mergeUnknownKeys,
            urlHashEnabled,
            restoreFromUrlHash,
            resetMissing,
            writeEmpty,
            keyField,
            keepPrefix,
            urlHashHistoryMode
        ]
    )
}

export type Destination = ReturnType<typeof useDestination>

export function useDraftActions<T extends FormSaverValuesConstraint<T>>(
    destination: Destination,
    hashDefaults: () => Partial<T>,
    cancel: () => void,
    setLastSavedAt: (time: undefined) => void
) {
    const {
        storageKey,
        storage,
        enabled,
        urlHashEnabled,
        urlHashHistoryMode,
        keepPrefix,
        writeEmpty
    } = destination
    useBrowserLayoutEffect(() => {
        if (enabled && urlHashEnabled && storage !== false && storageKey) {
            return subscribeToUrlHashDefaultValues(storageKey, storage, hashDefaults)
        }
    }, [enabled, urlHashEnabled, hashDefaults, storage, storageKey])

    return useMemo(
        () => ({
            clearStoredValues() {
                if (storage !== false) {
                    cancel()
                    removeStoredForm(storageKey, storage)
                    setLastSavedAt(undefined)
                }
            },

            clearUrlHashValues() {
                if (storage === false) {
                    if (!urlHashEnabled) {
                        return
                    }
                    cancel()
                }
                clearFormValuesFromUrlHash(urlHashHistoryMode, keepPrefix)
            },

            restoreUrlHashFromStorage() {
                if (storage === false) {
                    return null
                }
                return restoreStoredUrlHash<T>(storageKey, {
                    storage,
                    defaultValues: enabled && urlHashEnabled ? undefined : hashDefaults(),
                    historyMode: urlHashHistoryMode,
                    writeEmpty,
                    keepPrefix
                })
            }
        }),
        [
            cancel,
            setLastSavedAt,
            enabled,
            hashDefaults,
            keepPrefix,
            storage,
            storageKey,
            urlHashEnabled,
            urlHashHistoryMode,
            writeEmpty
        ]
    )
}
