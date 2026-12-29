import { readStoredForm, writeWithSnapshot } from '../../core/storage.js'
import type { BrowserStorageName, FormSaverValuesConstraint } from '../../core/types.js'
import { areFormSaverValueMapsEqual, haveFormSaverValuesChanged } from '../../core/valueEquality.js'

// Both React modes distinguish an unchanged draft from a failed write. Only
// successful writes notify onSave, and a failed write cannot supply an F5 marker.
export function persistChanges<T extends FormSaverValuesConstraint<T>>(
    storageKey: string,
    storage: BrowserStorageName | false,
    values: Partial<T>,
    mergeUnknownKeys: boolean,
    saveRequested: boolean
) {
    const options = storage === false ? null : { storage, mergeUnknownKeys }
    const previous = options && readStoredForm<T>(storageKey, options)
    const changed =
        saveRequested &&
        (!previous ||
            (mergeUnknownKeys
                ? haveFormSaverValuesChanged(values, previous.values)
                : !areFormSaverValueMapsEqual(values, previous.values)))
    const written =
        options && changed ? writeWithSnapshot<T>(storageKey, values, options, previous) : null
    return { previous, written, current: changed ? written : previous }
}
