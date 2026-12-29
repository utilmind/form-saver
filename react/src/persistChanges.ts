import { mergeFormValues, readStoredForm, writeWithSnapshot } from '../../core/storage.js'
import type { FormSaverValuesConstraint } from '../../core/types.js'
import {
    getRegisteredUrlHashDefaultValues,
    getUrlSaveResult,
    resolveFormRestoreSource,
    selectUrlHashValues,
    writeFormValuesToUrlHash
} from '../../core/urlHash.js'
import { areFormSaverValueMapsEqual, haveFormSaverValuesChanged } from '../../core/valueEquality.js'
import type { UseFormSaverOptions } from './types.js'
import type { Destination } from './useDestination.js'

// A hash change patches the live form. Only initial or manual loads consult storage.
export function restoreDraft<T extends FormSaverValuesConstraint<T>>(
    storageKey: string,
    restoreFromUrlHash: boolean,
    initial: T,
    options: Pick<Destination, 'storage' | 'resetMissing' | 'keyField' | 'keepPrefix'> & {
        hasNullRadio: (name: string) => boolean
        ignoredNames?: Iterable<string>
        restoreUnknownKeys?: boolean
        writeEmpty?: boolean
        filter?: (values: Partial<T>) => Partial<T>
        mapAfterLoad?: UseFormSaverOptions<T>['mapAfterLoad']
    }
) {
    const source = resolveFormRestoreSource<T>(
        storageKey,
        restoreFromUrlHash && typeof window !== 'undefined' ? window.location.hash : '',
        initial,
        options
    )
    // Only a missing source permits DOM defaults to populate the URL. A veto must leave it alone.
    if (!source.values) {
        return { source: null, draft: null }
    }
    const { filter, mapAfterLoad } = options
    const input = filter ? filter(source.values) : source.values
    const meta = source.stored?.meta ?? { savedAt: Date.now() }
    const values = mapAfterLoad ? mapAfterLoad(input, meta) : input
    return { source: source.source, draft: values ? { values, meta } : null }
}

export type SaveReason = 'save' | 'sync' | 'unload' | 'restore'

// Sync updates only the link. DOM restoration commits the complete form immediately,
// while controlled inputs wait for React to apply the patch before a regular save.
export function persistChanges<T extends FormSaverValuesConstraint<T>>(
    config: Destination,
    values: Partial<T>,
    defaults: () => Partial<T>,
    reason: SaveReason,
    prepareLink?: (values: Partial<T>) => Partial<T>
) {
    const { storageKey, storage, mergeUnknownKeys, urlHashEnabled } = config
    const saveRequested = reason !== 'sync'
    const options = storage === false ? null : { storage, mergeUnknownKeys }
    const previous =
        options && (mergeUnknownKeys || (saveRequested && reason !== 'restore'))
            ? readStoredForm<T>(storageKey, options)
            : null
    const changed =
        saveRequested &&
        (reason === 'restore' ||
            !previous ||
            (mergeUnknownKeys
                ? haveFormSaverValuesChanged(values, previous.values)
                : !areFormSaverValueMapsEqual(values, previous.values)))
    const written =
        options && changed ? writeWithSnapshot<T>(storageKey, values, options, previous) : null
    const current = changed ? written : previous
    const previousHash = storage === false && saveRequested ? window.location.hash : undefined

    // A successful storage flush on unload leaves the current history entry intact.
    if (urlHashEnabled && (reason !== 'unload' || !current)) {
        const combined =
            written?.values ??
            (previous && mergeUnknownKeys
                ? mergeFormValues<T>(previous.values, values, true)
                : values)
        const template =
            storage === false
                ? defaults()
                : (getRegisteredUrlHashDefaultValues<T>(storageKey, storage) ?? {})
        const link = prepareLink ? prepareLink(combined) : combined
        // Controlled URL-only forms can own unbound state. Shared drafts must
        // always be restricted to fields registered by live forms.
        writeFormValuesToUrlHash<T>(
            storage === false && prepareLink ? link : selectUrlHashValues<T>(link, template),
            config.urlHashHistoryMode,
            template,
            config.keepPrefix,
            config.writeEmpty
        )
    }
    return { current, saved: written ?? getUrlSaveResult<T>(previousHash, values) }
}
