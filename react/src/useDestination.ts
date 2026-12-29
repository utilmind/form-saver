import { useMemo, useRef } from 'react'

import { removeStoredForm } from '../../core/storage.js'
import type {
    FormSaverDestination,
    FormSaverUrlHashOptions,
    FormSaverValuesConstraint
} from '../../core/types.js'
import {
    clearFormValuesFromUrlHash,
    getFormOwnedHashBody,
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

type RecordHash = { storageKey: string; hash: string }

// History API writes do not fire hashchange. Notify the other mounted scopes
// sharing this draft so they also recognize its URL after a record switch.
const hashObservers = new Set<
    (record: RecordHash, storage: FormSaverDestination['storage']) => void
>()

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

    // An unchanged form fragment belongs to the last record that read or wrote it.
    // A new partial link still patches the incoming record, even on a key switch.
    const lastHash = useRef<RecordHash | null>(null)
    const link = useMemo(
        () => ({
            remember() {
                const record = { storageKey, hash: window.location.hash }
                lastHash.current = record
                if (storage !== false) {
                    for (const observe of hashObservers) {
                        observe(record, storage)
                    }
                }
            },
            observe: (record: RecordHash, area: FormSaverDestination['storage']) => {
                if (area === storage && record.storageKey === storageKey) {
                    lastHash.current = record
                }
            },
            read() {
                if (!restoreFromUrlHash) {
                    return ''
                }
                const previous = lastHash.current
                const hash = window.location.hash
                if (
                    previous &&
                    previous.storageKey !== storageKey &&
                    getFormOwnedHashBody(previous.hash, keepPrefix) ===
                        getFormOwnedHashBody(hash, keepPrefix)
                ) {
                    return ''
                }
                lastHash.current = { storageKey, hash }
                return hash
            }
        }),
        [storageKey, storage, keepPrefix, restoreFromUrlHash]
    )

    return useMemo(
        () => ({
            link,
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
            link,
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
        link,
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
            const unsubscribe = subscribeToUrlHashDefaultValues(storageKey, storage, hashDefaults)
            hashObservers.add(link.observe)
            return () => {
                hashObservers.delete(link.observe)
                unsubscribe()
            }
        }
    }, [enabled, urlHashEnabled, hashDefaults, storage, storageKey, link])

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
                const restored = restoreStoredUrlHash<T>(storageKey, {
                    storage,
                    defaultValues: enabled && urlHashEnabled ? undefined : hashDefaults(),
                    historyMode: urlHashHistoryMode,
                    writeEmpty,
                    keepPrefix
                })
                if (restored) {
                    link.remember()
                }
                return restored
            }
        }),
        [
            cancel,
            link,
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
