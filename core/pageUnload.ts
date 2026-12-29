/**
 * Synchronous page-unload persistence helpers.
 *
 * Browsers can write storage during beforeunload, but a last-second history
 * replacement may not become the URL used for the following reload. To avoid
 * restoring a stale hash over the freshly saved focused field, FormSaver keeps
 * a small per-form marker in sessionStorage and checks it during restoration.
 */

import { getField } from './fields.js'
import { getStorage } from './storage.js'
import type { BrowserStorageName, FormSaverValuesConstraint, StoredFormSaverData } from './types.js'
import { areFormSaverValuesEqual } from './valueEquality.js'

// Preserve the key used by form-saver-react 0.3.0 across reloads and upgrades.
const PAGE_UNLOAD_MARKERS_KEY = 'form-saver-react:page-unload-markers'

type PageUnloadMarker = {
    fieldName: string
    savedAt: number
}

type PageUnloadMarkers = Partial<Record<string, PageUnloadMarker>>

type PageUnloadSaveResult = {
    meta: {
        savedAt: number
    }
} | null

interface SubscribeToPageUnloadOptions {
    storageKey: string
    storage: BrowserStorageName | false
    trackUrlHash: boolean
    save: () => PageUnloadSaveResult
    ownsField: (fieldName: string, activeElement: Element) => boolean
}

const getMarkerId = (storageKey: string, storage: BrowserStorageName): string =>
    JSON.stringify([storage, storageKey])

const readMarkers = (): PageUnloadMarkers => {
    const storage = getStorage('sessionStorage')
    if (!storage) {
        return {}
    }

    try {
        const raw = storage.getItem(PAGE_UNLOAD_MARKERS_KEY)
        if (!raw) {
            return {}
        }

        const parsed = JSON.parse(raw) as unknown
        return parsed && typeof parsed === 'object' ? parsed : {}
    } catch {
        return {}
    }
}

export const writePageUnloadMarker = (
    storageKey: string,
    storageName: BrowserStorageName,
    marker: PageUnloadMarker | null
): void => {
    const storage = getStorage('sessionStorage')
    if (!storage) {
        return
    }

    try {
        const markers = readMarkers()
        const markerId = getMarkerId(storageKey, storageName)

        if (marker) {
            markers[markerId] = marker
        } else {
            delete markers[markerId]
        }

        if (Object.keys(markers).length) {
            storage.setItem(PAGE_UNLOAD_MARKERS_KEY, JSON.stringify(markers))
        } else {
            storage.removeItem(PAGE_UNLOAD_MARKERS_KEY)
        }
    } catch {
        // sessionStorage is best-effort and may be unavailable in private contexts.
    }
}

const readMarker = (
    storageKey: string,
    storageName: BrowserStorageName
): PageUnloadMarker | null => {
    const marker = readMarkers()[getMarkerId(storageKey, storageName)]

    return marker && typeof marker.fieldName === 'string' && typeof marker.savedAt === 'number'
        ? marker
        : null
}

const scheduleMarkerRemoval = (
    storageKey: string,
    storageName: BrowserStorageName,
    marker: PageUnloadMarker
): void => {
    setTimeout(() => {
        const currentMarker = readMarker(storageKey, storageName)

        if (
            currentMarker &&
            currentMarker.fieldName === marker.fieldName &&
            currentMarker.savedAt === marker.savedAt
        ) {
            writePageUnloadMarker(storageKey, storageName, null)
        }
    }, 0)
}

const getNamedActiveControl = (): { element: Element; fieldName: string } | null => {
    if (typeof document === 'undefined') {
        return null
    }

    const element = document.activeElement
    if (
        !(
            element instanceof HTMLInputElement ||
            element instanceof HTMLTextAreaElement ||
            element instanceof HTMLSelectElement
        ) ||
        !element.name
    ) {
        return null
    }

    return {
        element,
        fieldName: element.name
    }
}

type PageUnloadSubscription = SubscribeToPageUnloadOptions & {
    storage: BrowserStorageName
    id: number
}

type PageUnloadSubscriptionGroup = {
    storageKey: string
    storage: BrowserStorageName
    trackUrlHash: boolean
    focusedFieldName: string | null
    subscriptions: PageUnloadSubscription[]
}

const pageUnloadSubscriptions = new Map<number, PageUnloadSubscription>()
let nextPageUnloadSubscriptionId = 1
let pageUnloadWindow: Window | null = null

const handleBeforeUnload = (): void => {
    const activeControl = getNamedActiveControl()
    const groups = new Map<string, PageUnloadSubscriptionGroup>()

    pageUnloadSubscriptions.forEach((subscription) => {
        const groupId = getMarkerId(subscription.storageKey, subscription.storage)
        let group = groups.get(groupId)

        if (!group) {
            group = {
                storageKey: subscription.storageKey,
                storage: subscription.storage,
                trackUrlHash: false,
                focusedFieldName: null,
                subscriptions: []
            }
            groups.set(groupId, group)
        }

        group.trackUrlHash = group.trackUrlHash || subscription.trackUrlHash
        group.subscriptions.push(subscription)

        if (
            activeControl &&
            subscription.ownsField(activeControl.fieldName, activeControl.element)
        ) {
            group.focusedFieldName = activeControl.fieldName
        }
    })

    groups.forEach((group) => {
        let latestSaved: PageUnloadSaveResult = null

        for (let index = 0; index < group.subscriptions.length; ++index) {
            try {
                const saved = group.subscriptions[index].save()

                if (saved) {
                    latestSaved = saved
                }
            } catch {
                // One saver must not prevent another saver sharing the same storage key from flushing.
            }
        }

        if (!group.trackUrlHash) {
            return
        }

        writePageUnloadMarker(
            group.storageKey,
            group.storage,
            latestSaved && group.focusedFieldName
                ? {
                      fieldName: group.focusedFieldName,
                      savedAt: latestSaved.meta.savedAt
                  }
                : null
        )
    })
}

const startPageUnloadListener = (targetWindow: Window): void => {
    if (pageUnloadWindow === targetWindow) {
        return
    }

    pageUnloadWindow?.removeEventListener('beforeunload', handleBeforeUnload)
    targetWindow.addEventListener('beforeunload', handleBeforeUnload)
    pageUnloadWindow = targetWindow
}

const stopPageUnloadListenerIfUnused = (): void => {
    if (pageUnloadSubscriptions.size || !pageUnloadWindow) {
        return
    }

    pageUnloadWindow.removeEventListener('beforeunload', handleBeforeUnload)
    pageUnloadWindow = null
}

export const subscribeToPageUnload = (options: SubscribeToPageUnloadOptions): (() => void) => {
    if (typeof window === 'undefined') {
        return () => undefined
    }

    // Link-only savers flush independently and never join storage marker groups.
    if (options.storage === false) {
        window.addEventListener('beforeunload', options.save)
        return () => window.removeEventListener('beforeunload', options.save)
    }

    const id = nextPageUnloadSubscriptionId++
    pageUnloadSubscriptions.set(id, {
        ...options,
        storage: options.storage,
        id
    })
    startPageUnloadListener(window)

    return () => {
        pageUnloadSubscriptions.delete(id)
        stopPageUnloadListenerIfUnused()
    }
}

export const shouldPreferStorageAfterPageUnload = <
    TValues extends FormSaverValuesConstraint<TValues>
>(
    storageKey: string,
    storageName: BrowserStorageName,
    hashValues: Partial<TValues>,
    stored: StoredFormSaverData<TValues>,
    getHashParams: () => URLSearchParams,
    reloadDefaults?: Partial<TValues>
): boolean => {
    const marker = readMarker(storageKey, storageName)
    if (!marker) {
        return false
    }

    scheduleMarkerRemoval(storageKey, storageName, marker)

    if (marker.savedAt !== stored.meta.savedAt) {
        return false
    }

    // A shared link can differ in just the focused field.
    const timing: Partial<Performance> = window.performance
    const navigation = timing.getEntriesByType?.('navigation')[0] as
        PerformanceNavigationTiming | undefined
    if (navigation && navigation.type !== 'reload') {
        return false
    }

    const fieldName = marker.fieldName as keyof TValues
    if (
        areFormSaverValuesEqual(getField(hashValues, fieldName), getField(stored.values, fieldName))
    ) {
        return false
    }

    // DOM defaults omitted from the URL (such as an unselected radio group)
    // can differ from the saved snapshot even when only one input was edited.
    const explicitParams = navigation?.type === 'reload' ? getHashParams() : null
    for (const key in hashValues) {
        if (key === marker.fieldName || (explicitParams && !explicitParams.has(key))) {
            continue
        }

        // Bind-only controls can write their defaults to the link before the first edit.
        const saved = getField(stored.values, key)
        const value = saved === undefined && reloadDefaults ? getField(reloadDefaults, key) : saved
        if (!areFormSaverValuesEqual(hashValues[key], value)) {
            return false
        }
    }

    return true
}
