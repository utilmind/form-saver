/**
 * URL hash adapter for readable form-state synchronization.
 *
 * Values are serialized as URLSearchParams-style pairs after the # character. Primitive
 * values use one name=value pair. Arrays use one comma-delimited parameter by default or
 * repeated parameters when the separator is explicitly disabled. Empty values are omitted by default,
 * and boolean checkbox state is encoded as compact 1/0.
 *
 * Developer notes:
 * - Keep this module free of React dependencies so it stays easy to test.
 * - Runtime type restoration relies on the provided value template because
 *   TypeScript generic types do not exist in the browser at runtime.
 */

import { DEF_FORM_SAVER_HASH_ARRAY_SEPARATOR } from './defaults.js'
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
        keepFirstHashPart: options?.keepFirstHashPart === true,
        urlHashArraySeparator: options?.arraySeparator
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
export const getFormOwnedHashBody = (hash: string, keepFirstHashPart: boolean): string => {
    const hashBody = stripLeadingHashMarker(hash)

    if (!keepFirstHashPart) {
        return hashBody
    }

    const delimiterIndex = hashBody.indexOf('&')
    return delimiterIndex === -1 ? '' : hashBody.slice(delimiterIndex + 1)
}

/** Return the opaque first hash segment that another component owns. */
export const getFirstHashPart = (hash: string): string => {
    const hashBody = stripLeadingHashMarker(hash)
    const delimiterIndex = hashBody.indexOf('&')

    return delimiterIndex === -1 ? hashBody : hashBody.slice(0, delimiterIndex)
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

const getHashSearchParams = (hash: string, keepFirstHashPart = false): URLSearchParams =>
    new URLSearchParams(getFormOwnedHashBody(hash, keepFirstHashPart))

/** Encode one URLSearchParams component without adding a parameter name. */
const encodeHashParamComponent = (value: string): string => serializeHashParam('v', value).slice(2)

/** Decode one raw URLSearchParams component without losing encoded array separators. */
export const decodeHashParamComponent = (value: string): string =>
    new URLSearchParams('v=' + value).get('v') || ''

/** Read raw encoded values for one hash parameter. */
const getRawHashParamValues = (hash: string, name: string, keepFirstHashPart = false): string[] => {
    const body = getFormOwnedHashBody(hash, keepFirstHashPart)

    // Match URLSearchParams name decoding, but keep item separators encoded until splitting.
    return body
        .replace(/^\?/, '')
        .split('&')
        .flatMap((part) => {
            const separator = part.indexOf('=')
            const rawName = separator === -1 ? part : part.slice(0, separator)
            const decodedName = /[+%]/.test(rawName) ? decodeHashParamComponent(rawName) : rawName
            if (decodedName !== name) {
                return []
            }

            return [separator === -1 ? '' : part.slice(separator + 1)]
        })
}

/** Read one array parameter while preserving separators encoded inside individual values. */
const getSeparatedArrayParamValues = (
    hash: string,
    name: string,
    keepFirstHashPart: boolean,
    arraySeparator: string
): string[] =>
    getRawHashParamValues(hash, name, keepFirstHashPart).flatMap((rawValue) =>
        rawValue.split(arraySeparator).map(decodeHashParamComponent)
    )

export function serializeHashArray(name: string, items: string[], separator: string | false) {
    const prefix = encodeHashParamComponent(name) + '='
    return prefix + items.map(encodeHashParamComponent).join(separator || '&' + prefix)
}

export const serializeHashParam = (name: string, value: string): string => {
    const params = new URLSearchParams()
    params.set(name, value)
    return params.toString()
}

const serializePrimitive = (value: FormSaverPrimitive): string => {
    if (typeof value === 'boolean') {
        return value ? '1' : '0'
    }

    return value === null ? 'null' : String(value)
}

const isEmptyHashPrimitive = (value: FormSaverPrimitive): boolean => value === '' || value === null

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
        const normalizedValue = value.trim().toLowerCase()
        if (!normalizedValue || normalizedValue === '0' || normalizedValue === 'off') {
            return false
        }

        const firstCharacter = normalizedValue[0]
        return firstCharacter !== 'f' && firstCharacter !== 'n'
    }

    return value
}

const parseValueByTemplate = (
    values: string[],
    templateValue: FormSaverValue | undefined
): FormSaverValue | undefined => {
    if (Array.isArray(templateValue)) {
        if (values.length === 1 && values[0] === '') {
            return []
        }

        const itemTemplate = templateValue[0]
        const parsedValues: FormSaverPrimitive[] = []

        for (let index = 0; index < values.length; ++index) {
            const parsedValue = parsePrimitiveByTemplate(values[index], itemTemplate)

            if (parsedValue === undefined) {
                return undefined
            }

            parsedValues.push(parsedValue)
        }

        return parsedValues
    }

    return parsePrimitiveByTemplate(values[values.length - 1] ?? '', templateValue)
}

const parseUnknownValue = (values: string[]): FormSaverValue =>
    values.length > 1 ? values : (values[0] ?? '')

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
    keepFirstHashPart = false,
    arraySeparator: string | false = DEF_FORM_SAVER_HASH_ARRAY_SEPARATOR,
    keyField?: string,
    fillOmitted = true,
    ignoredNames?: Iterable<string>
): Partial<TValues> | null => {
    if (!hash || hash === '#') {
        return null
    }

    const params = getHashSearchParams(hash, keepFirstHashPart)
    // Check the link before inferring defaults. Scalar fields use the last occurrence.
    if (keyField) {
        const entries = params.getAll(keyField)
        if (!entries[entries.length - 1]) {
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

    const names = fieldNames(templateValues)
    for (const key of names) {
        if (!params.has(key)) {
            continue
        }

        hasOwnedValue = true
        const templateValue = templateValues[key]
        const hashValues =
            arraySeparator && Array.isArray(templateValue)
                ? getSeparatedArrayParamValues(hash, key, keepFirstHashPart, arraySeparator)
                : params.getAll(key)
        const parsedValue = parseValueByTemplate(hashValues, templateValue)

        if (parsedValue !== undefined) {
            setField(values, key, parsedValue as TValues[typeof key])
        }
    }

    if (restoreUnknownKeys) {
        const processedKeys = new Set<string>()

        params.forEach((_value, key) => {
            if (processedKeys.has(key) || hasField(templateValues, key)) {
                return
            }

            processedKeys.add(key)
            hasOwnedValue = true
            setField(
                values,
                key as keyof TValues,
                parseUnknownValue(params.getAll(key)) as TValues[keyof TValues]
            )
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

        const omittedValue = getOmittedHashValue(templateValues[key])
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
    ignoredNames?: Iterable<string>
    resetMissing?: boolean
    writeEmpty?: boolean
    keyField?: string
    storage?: BrowserStorageName | false
    restoreUnknownKeys?: boolean
    keepFirstHashPart?: boolean
    arraySeparator?: string | false
}

export const resolveFormRestoreSource = <TValues extends FormSaverValuesConstraint<TValues>>(
    storageKey: string,
    hash: string,
    templateValues: TValues,
    options: ResolveFormRestoreSourceOptions = {}
): FormRestoreSource<TValues> => {
    const storageName = options.storage ?? 'localStorage'
    const hashValues = readFormValuesFromUrlHash<TValues>(
        hash,
        templateValues,
        options.restoreUnknownKeys,
        options.keepFirstHashPart,
        options.arraySeparator,
        options.keyField,
        options.resetMissing === true,
        options.ignoredNames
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
                () => getHashSearchParams(hash, options.keepFirstHashPart),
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
    arraySeparator: string | false = DEF_FORM_SAVER_HASH_ARRAY_SEPARATOR,
    includeEmpty = false
): string => {
    const serializedParams: string[] = []

    for (const key of fieldNames(values)) {
        const value = values[key]

        if (value === undefined) {
            continue
        }

        if (Array.isArray(value)) {
            const serializedItems = value
                .filter((item) => !isEmptyHashPrimitive(item))
                .map((item) => serializePrimitive(item))

            if (serializedItems.length === 0) {
                if (includeEmpty) {
                    serializedParams.push(serializeHashParam(key, ''))
                }
                continue
            }

            serializedParams.push(serializeHashArray(key, serializedItems, arraySeparator))
            continue
        }

        if (isEmptyHashPrimitive(value)) {
            if (includeEmpty) {
                serializedParams.push(serializeHashParam(key, ''))
            }
            continue
        }

        const defaultValue = getField(defaultValues, key)
        if (
            !includeEmpty &&
            typeof value === 'boolean' &&
            typeof defaultValue === 'boolean' &&
            value === defaultValue
        ) {
            continue
        }

        serializedParams.push(serializeHashParam(key, serializePrimitive(value)))
    }

    const serialized = serializedParams.join('&')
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
    options: Pick<FormSaverUrlHashOptions, 'keepFirstHashPart' | 'arraySeparator'> = {}
): string => {
    const url = new URL(baseUrl)
    const hash = serializeFormValuesToUrlHash<TValues>(values, {}, options.arraySeparator, true)
    url.hash = combineHash(hash, options.keepFirstHashPart ? getFirstHashPart(url.hash) : undefined)
    return url.href
}

const updateBrowserHash = (
    nextHash: string,
    historyMode: FormSaverUrlHashHistoryMode,
    keepFirstHashPart = false
): boolean => {
    if (typeof window === 'undefined') {
        return false
    }

    const normalizedHash = combineHash(
        nextHash,
        keepFirstHashPart ? getFirstHashPart(window.location.hash) : undefined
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
    keepFirstHashPart = false,
    arraySeparator: string | false = DEF_FORM_SAVER_HASH_ARRAY_SEPARATOR,
    writeEmpty = false
): boolean =>
    updateBrowserHash(
        serializeFormValuesToUrlHash(values, defaultValues, arraySeparator, writeEmpty),
        historyMode,
        keepFirstHashPart
    )

export const clearFormValuesFromUrlHash = (
    historyMode: FormSaverUrlHashHistoryMode = 'replace',
    keepFirstHashPart = false
): boolean => updateBrowserHash('', historyMode, keepFirstHashPart)

export const restoreUrlHashFromStorage = <TValues extends FormSaverValuesConstraint<TValues>>(
    storageKey: string,
    options: RestoreUrlHashFromStorageOptions<TValues> = {}
): StoredFormSaverData<TValues> | null => {
    const storage = options.storage ?? 'localStorage'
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
        options.keepFirstHashPart,
        options.arraySeparator,
        options.writeEmpty
    )
        ? stored
        : null
}
