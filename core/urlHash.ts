/**
 * URL hash adapter for readable form-state synchronization.
 *
 * Values are serialized as URLSearchParams-style pairs after the # character. Primitive
 * values use one name=value pair. Arrays use a single comma-delimited parameter.
 * Repeated names are also accepted on read. Empty values are omitted by default,
 * and boolean checkbox state is encoded as compact 1/0.
 *
 * Developer notes:
 * - Keep this module free of React dependencies so it stays easy to test.
 * - Runtime type restoration relies on the provided value template because
 *   TypeScript generic types do not exist in the browser at runtime.
 */

import { fieldNames, getField, hasField, setField } from './fields.js'
import { shouldPreferStorageAfterPageUnload } from './pageUnload.js'
import { readStoredForm } from './storage.js'
import type {
    BrowserStorageName,
    FormSaverPrimitive,
    FormSaverUrlHashHistoryMode,
    FormSaverUrlHashOptions,
    FormSaverValue,
    FormSaverValues,
    FormSaverValuesConstraint,
    RestoreUrlHashFromStorageOptions,
    StoredFormSaverData
} from './types.js'

export const resolveUrlHashOptions = (urlHash: boolean | FormSaverUrlHashOptions) => {
    const options = typeof urlHash === 'object' ? urlHash : undefined
    const urlHashEnabled = Boolean(urlHash)

    return {
        urlHashEnabled,
        resetMissing: options?.resetMissing === true,
        writeEmpty: options?.writeEmpty === true,
        restoreFromUrlHash: urlHashEnabled && options?.restore !== false,
        urlHashHistoryMode: options?.historyMode ?? 'replace',
        keyField: options?.keyField,
        keepPrefix: options?.keepPrefix === true
    }
}

type UrlHashDefaultValuesProvider = () => Partial<FormSaverValues>

type UrlHashDefaultValuesSubscription = {
    provider: UrlHashDefaultValuesProvider
    storage: BrowserStorageName
    storageKey: string
}

const urlHashDefaultValuesSubscriptions = new Map<number, UrlHashDefaultValuesSubscription>()
let nextUrlHashDefaultValuesSubscriptionId = 1

export const subscribeToUrlHashDefaultValues = (
    storageKey: string,
    storage: BrowserStorageName,
    provider: UrlHashDefaultValuesProvider
): (() => void) => {
    const id = nextUrlHashDefaultValuesSubscriptionId++

    urlHashDefaultValuesSubscriptions.set(id, {
        provider,
        storage,
        storageKey
    })

    return () => {
        urlHashDefaultValuesSubscriptions.delete(id)
    }
}

export const getRegisteredUrlHashDefaultValues = <
    TValues extends FormSaverValuesConstraint<TValues>
>(
    storageKey: string,
    storage: BrowserStorageName
): Partial<TValues> | undefined => {
    let defaultValues: Partial<TValues> | undefined

    urlHashDefaultValuesSubscriptions.forEach((subscription) => {
        if (subscription.storageKey !== storageKey || subscription.storage !== storage) {
            return
        }

        defaultValues ??= {}
        try {
            const fields = subscription.provider() as Partial<TValues>
            for (const name of fieldNames(fields)) {
                setField(defaultValues, name, fields[name])
            }
        } catch {
            // A detached or custom scope must not prevent another saver from updating the hash.
        }
    })

    return defaultValues
}

// Storage can contain stale or private fields from other forms. Only live URL
// templates authorize names, even when a save reuses an unchanged draft.
export const selectUrlHashValues = <TValues extends FormSaverValuesConstraint<TValues>>(
    values: Partial<TValues>,
    defaults: Partial<TValues>
): Partial<TValues> => {
    let selected = values
    for (const key of fieldNames(values)) {
        if (!hasField(defaults, key)) {
            if (selected === values) {
                selected = { ...values }
            }
            delete selected[key]
        }
    }
    return selected
}

const stripLeadingHashMarker = (hash: string): string =>
    hash.charAt(0) === '#' ? hash.slice(1) : hash

/** Return the hash portion owned by FormSaver, excluding an optional opaque first segment. */
export const getFormOwnedHashBody = (hash: string, keepPrefix?: boolean): string => {
    const hashBody = stripLeadingHashMarker(hash)

    if (!keepPrefix) {
        return hashBody
    }

    const delimiterIndex = hashBody.indexOf('&')
    return delimiterIndex === -1 ? '' : hashBody.slice(delimiterIndex + 1)
}

/** Return the opaque first hash segment that another component owns. */
export const getFirstHashPart = (hash: string): string => {
    return stripLeadingHashMarker(hash).split('&', 1)[0]
}

// History writes by FormSaver do not emit hashchange. Ignore queued events for older URLs.
export const subscribeToHashChanges = (restore: () => void): (() => void) => {
    const handleChange = (event: HashChangeEvent) => {
        if (!event.newURL || event.newURL === window.location.href) {
            restore()
        }
    }

    window.addEventListener('hashchange', handleChange)
    return () => window.removeEventListener('hashchange', handleChange)
}

const getHashSearchParams = (hash: string, keepPrefix = false): URLSearchParams =>
    new URLSearchParams(getFormOwnedHashBody(hash, keepPrefix))

// Native form decoding handles malformed escapes, plus signs and UTF-16 surrogates.
export function decodeHashParamComponent(value: string) {
    return /[+%\uD800-\uDFFF]/.test(value)
        ? (new URLSearchParams('=' + value).get('') as string)
        : value
}

// Index equivalent spellings of a name once. Keep raw values so only literal
// commas split arrays. Custom separators like '-' and '+' collide with URL data.
export function forEachHashParam(body: string, visit: (name: string, raw: string) => void) {
    body.replace(/^\?/, '')
        .split('&')
        .forEach((part) => {
            if (!part) {
                return
            }
            const index = part.indexOf('=')
            const name = decodeHashParamComponent(index < 0 ? part : part.slice(0, index))
            visit(name, index < 0 ? '' : part.slice(index + 1))
        })
}

function indexHash(body: string) {
    const params = new Map<string, string[]>()
    forEachHashParam(body, (name, raw) => {
        const entries = params.get(name)
        if (entries) {
            entries.push(raw)
        } else {
            params.set(name, [raw])
        }
    })
    return params
}

// Only continuation items have an empty name within a batch. URLSearchParams
// escapes literal "&=", so replacing this boundary preserves commas in data.
export function createHashWriter(writeEmpty?: boolean) {
    let params = new URLSearchParams()
    let prefix = ''

    function finish() {
        return prefix + params.toString().replace(/&=/g, ',')
    }

    function append(name: string, value: string | string[]) {
        if (!writeEmpty && !value.length) {
            return
        }
        // An actual empty field name must start a batch.
        if (!name) {
            prefix = finish()
            if (prefix) {
                prefix += '&'
            }
            params = new URLSearchParams()
        }
        if (Array.isArray(value) && value.length) {
            value.forEach((item, index) => params.append(index ? '' : name, item))
        } else {
            params.append(name, String(value))
        }
    }

    return { append, finish }
}

const serializePrimitive = (value: FormSaverPrimitive): string =>
    typeof value === 'boolean' ? String(Number(value)) : String(value ?? '')

const isEmptyHashPrimitive = (value: FormSaverPrimitive): boolean => value === '' || value === null

// Only single checkboxes use boolean URL encoding. Groups keep literal values.
export function parseHashCheckbox(value: string): boolean {
    return value === '1'
}

const parsePrimitiveByTemplate = (
    value: string,
    templateValue: FormSaverPrimitive | undefined
): FormSaverPrimitive | undefined => {
    if (templateValue === null) {
        return value === 'null' || value === '' ? null : value
    }

    if (typeof templateValue === 'number') {
        const normalizedValue = value.trim()
        if (!normalizedValue) {
            return undefined
        }

        const parsed = Number(normalizedValue)
        return Number.isFinite(parsed) ? parsed : undefined
    }

    if (typeof templateValue === 'boolean') {
        return parseHashCheckbox(value)
    }

    return value
}

function parseHashArray(entries: string[], template: FormSaverPrimitive[]) {
    if (entries.length === 1 && !entries[0]) {
        return []
    }
    const values: FormSaverPrimitive[] = []
    for (const raw of entries) {
        for (const item of raw.split(',')) {
            const value = parsePrimitiveByTemplate(decodeHashParamComponent(item), template[0])
            if (value === undefined) {
                return undefined
            }
            values.push(value)
        }
    }
    return values
}

const getOmittedHashValue = (
    templateValue: FormSaverValue | undefined
): FormSaverValue | undefined => {
    if (Array.isArray(templateValue)) {
        return []
    }

    if (typeof templateValue === 'string') {
        return ''
    }

    return templateValue
}

export const readFormValuesFromUrlHash = <TValues extends FormSaverValuesConstraint<TValues>>(
    hash: string,
    templateValues: TValues,
    restoreUnknownKeys = false,
    keepPrefix = false,
    keyField?: string,
    fillOmitted = true,
    ignoredNames?: Iterable<string>,
    getRadioGroups?: () => Map<string, boolean>
): Partial<TValues> | null => {
    if (!hash || hash === '#') {
        return null
    }

    const params = indexHash(getFormOwnedHashBody(hash, keepPrefix))
    // Check the link before inferring defaults. Scalar fields use the last occurrence.
    if (keyField) {
        const entries = params.get(keyField)
        if (!entries || !entries[entries.length - 1]) {
            return null
        }
    }

    // An excluded field alone must never turn a link into a replacement snapshot.
    if (ignoredNames) {
        for (const name of ignoredNames) {
            params.delete(name)
        }
    }

    const values: Partial<TValues> = {}
    let hasOwnedValue = false
    // Only ambiguous tokens need DOM information. Reuse it for the entire link.
    let groups: Map<string, boolean> | undefined
    const radioGroups = () => (groups ??= getRadioGroups?.())

    const names = fieldNames(templateValues)
    for (const key of names) {
        const entries = params.get(key)
        if (!entries) {
            continue
        }
        hasOwnedValue = true
        const template = templateValues[key]
        let parsed: FormSaverValue | undefined
        if (Array.isArray(template)) {
            parsed = parseHashArray(entries, template)
        } else {
            const last = decodeHashParamComponent(entries[entries.length - 1])
            if (last === '' && radioGroups()?.has(key)) {
                parsed = null
            } else if (template === null && last === 'null' && radioGroups()?.get(key)) {
                parsed = 'null'
            } else {
                parsed = parsePrimitiveByTemplate(last, template)
            }
        }
        if (parsed !== undefined) {
            setField(values, key, parsed as TValues[typeof key])
        }
    }

    if (restoreUnknownKeys) {
        params.forEach((entries, key) => {
            if (!hasField(templateValues, key)) {
                hasOwnedValue = true
                const decoded = entries.map(decodeHashParamComponent)
                setField(
                    values,
                    key as keyof TValues,
                    (decoded.length > 1 ? decoded : decoded[0]) as TValues[keyof TValues]
                )
            }
        })
    }

    if (!hasOwnedValue) {
        return null
    }
    if (!fillOmitted) {
        return values
    }

    for (const key of names) {
        if (params.has(key)) {
            continue
        }

        const omittedValue = radioGroups()?.has(key)
            ? null
            : getOmittedHashValue(templateValues[key])
        if (omittedValue !== undefined) {
            setField(values, key, omittedValue as TValues[typeof key])
        }
    }

    return values
}

export type FormRestoreSource<TValues extends FormSaverValuesConstraint<TValues>> = {
    source: 'hash' | 'storage' | null
    values: Partial<TValues> | null
    stored: StoredFormSaverData<TValues> | null
}

interface ResolveFormRestoreSourceOptions {
    getRadioGroups?: () => Map<string, boolean>
    ignoredNames?: Iterable<string>
    resetMissing?: boolean
    writeEmpty?: boolean
    keyField?: string
    storage?: BrowserStorageName | false
    restoreUnknownKeys?: boolean
    keepPrefix?: boolean
}

export const resolveFormRestoreSource = <TValues extends FormSaverValuesConstraint<TValues>>(
    storageKey: string,
    hash: string,
    templateValues: TValues,
    options: ResolveFormRestoreSourceOptions = {}
): FormRestoreSource<TValues> => {
    const storageName = options.storage ?? 'local'
    const hashValues = readFormValuesFromUrlHash<TValues>(
        hash,
        templateValues,
        options.restoreUnknownKeys,
        options.keepPrefix,
        options.keyField,
        options.resetMissing === true,
        options.ignoredNames,
        options.getRadioGroups
    )
    // A link-only form has no fallback, including session markers on reload.
    if (storageName === false) {
        return { source: hashValues ? 'hash' : null, values: hashValues, stored: null }
    }

    const stored = readStoredForm<TValues>(storageKey, { storage: storageName })

    if (hashValues) {
        if (
            stored &&
            shouldPreferStorageAfterPageUnload<TValues>(
                storageKey,
                storageName,
                hashValues,
                stored,
                () => getHashSearchParams(hash, options.keepPrefix),
                options.writeEmpty ? templateValues : undefined
            )
        ) {
            return {
                source: 'storage',
                values: stored.values,
                stored
            }
        }

        return {
            source: 'hash',
            values:
                stored && !options.resetMissing ? { ...stored.values, ...hashValues } : hashValues,
            stored: null
        }
    }

    return stored
        ? {
              source: 'storage',
              values: stored.values,
              stored
          }
        : {
              source: null,
              values: null,
              stored: null
          }
}

export const serializeFormValuesToUrlHash = <TValues extends FormSaverValuesConstraint<TValues>>(
    values: Partial<TValues>,
    defaultValues: Partial<TValues> = {},
    includeEmpty = false
): string => {
    const params = createHashWriter(includeEmpty)

    for (const key of fieldNames(values)) {
        const value = values[key]

        if (value === undefined) {
            continue
        }

        if (Array.isArray(value)) {
            const items = value
                .filter((item) => !isEmptyHashPrimitive(item))
                .map(serializePrimitive)
            params.append(key, items)
        } else if (
            includeEmpty ||
            typeof value !== 'boolean' ||
            value !== getField(defaultValues, key)
        ) {
            params.append(key, serializePrimitive(value))
        }
    }

    const serialized = params.finish()
    return serialized ? `#${serialized}` : ''
}

export const combineHash = (hash: string, prefix?: string): string => {
    if (prefix === undefined) {
        return hash
    }
    if (!hash) {
        return prefix ? '#' + prefix : ''
    }
    return '#' + prefix + '&' + stripLeadingHashMarker(hash)
}

/** Build a link from just the supplied fields, without reading browser storage or changing history. */
export const createFormUrl = <TValues extends FormSaverValuesConstraint<TValues>>(
    baseUrl: string | URL,
    values: TValues,
    options: Pick<FormSaverUrlHashOptions, 'keepPrefix'> = {}
): string => {
    const url = new URL(baseUrl)
    const hash = serializeFormValuesToUrlHash<TValues>(values, {}, true)
    url.hash = combineHash(hash, options.keepPrefix ? getFirstHashPart(url.hash) : undefined)
    return url.href
}

const updateBrowserHash = (
    nextHash: string,
    historyMode: FormSaverUrlHashHistoryMode,
    keepPrefix = false
): boolean => {
    if (typeof window === 'undefined') {
        return false
    }

    const normalizedHash = combineHash(
        nextHash,
        keepPrefix ? getFirstHashPart(window.location.hash) : undefined
    )

    if (window.location.hash === normalizedHash) {
        return true
    }

    const url = new URL(window.location.href)
    url.hash = normalizedHash

    const { history } = window
    if (historyMode === 'push') {
        history.pushState(history.state, '', url)
    } else {
        history.replaceState(history.state, '', url)
    }

    return true
}

// Report a URL-only save only when the address actually changed.
export const getUrlSaveResult = <TValues extends FormSaverValuesConstraint<TValues>>(
    previousHash: string | undefined,
    values: Partial<TValues>
): StoredFormSaverData<TValues> | null => {
    if (previousHash === undefined || previousHash === window.location.hash) {
        return null
    }

    return { values, meta: { savedAt: Date.now() } }
}

export const writeFormValuesToUrlHash = <TValues extends FormSaverValuesConstraint<TValues>>(
    values: Partial<TValues>,
    historyMode: FormSaverUrlHashHistoryMode = 'replace',
    defaultValues: Partial<TValues> = {},
    keepPrefix = false,
    writeEmpty = false
): boolean =>
    updateBrowserHash(
        serializeFormValuesToUrlHash(values, defaultValues, writeEmpty),
        historyMode,
        keepPrefix
    )

export const clearFormValuesFromUrlHash = (
    historyMode: FormSaverUrlHashHistoryMode = 'replace',
    keepPrefix = false
): boolean => updateBrowserHash('', historyMode, keepPrefix)

export const restoreUrlHashFromStorage = <TValues extends FormSaverValuesConstraint<TValues>>(
    storageKey: string,
    options: RestoreUrlHashFromStorageOptions<TValues> = {}
): StoredFormSaverData<TValues> | null => {
    const storage = options.storage ?? 'local'
    const stored = readStoredForm<TValues>(storageKey, { storage })
    if (!stored) {
        return null
    }

    const registeredDefaults = getRegisteredUrlHashDefaultValues<TValues>(storageKey, storage)
    if (!registeredDefaults && !options.defaultValues) {
        return null
    }
    const defaultValues =
        registeredDefaults && options.defaultValues
            ? {
                  ...registeredDefaults,
                  ...selectUrlHashValues<TValues>(options.defaultValues, registeredDefaults)
              }
            : (registeredDefaults ?? options.defaultValues ?? {})

    return writeFormValuesToUrlHash<TValues>(
        selectUrlHashValues<TValues>(stored.values, defaultValues),
        options.historyMode,
        defaultValues,
        options.keepPrefix,
        options.writeEmpty
    )
        ? stored
        : null
}
