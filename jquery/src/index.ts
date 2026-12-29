import {
    DEF_FORM_SAVER_AUTOSAVE_MS,
    DEF_FORM_SAVER_DEBOUNCE_MS,
    DEF_FORM_SAVER_HASH_ARRAY_SEPARATOR
} from '../../core/defaults.js'
import { createEditTimers } from '../../core/domController.js'
import {
    DEF_DOM_CONTROL_SELECTOR,
    isPersistableInput,
    type SupportedControl as Control
} from '../../core/domControls.js'
import { getWindowStorage, safeParseJson } from '../../core/storage.js'
import {
    combineHash,
    decodeHashParamComponent,
    getFirstHashPart,
    getFormOwnedHashBody,
    serializeHashArray,
    serializeHashParam,
    subscribeToHashChanges
} from '../../core/urlHash.js'

const $ = jQuery
const init = 'initFormSaver'
const loading = 'isLoadingStorage'
const markerKey = 'fs-unload-field'
const disabledClass = 'save-disabled-state'
const selection = 'select, [type="checkbox"], [type="radio"]'
const fields =
    'input[name]:not([type="file"]):not([type="image"]):not([type="hidden"]):not([readonly]),textarea[name]:not([readonly]),select[name]'

type Options = string | FormSaverOptions
type Config = FormSaverOptions & {
    storageKey: string
    previewPrefix?: boolean
}
type Plugins = JQuery & {
    typeahead?: (command: string, value: unknown) => void
    resetForm?: () => void
}
type Trigger = 'input' | 'change' | 'autosave' | 'beforeunload'

function delay(value: unknown, fallback = 0) {
    const n = parseInt(String(value))
    return n >= 0 ? n : fallback
}

function normalize(
    options?: Options,
    keepPrefix?: FormSaverFlag,
    noUseHash?: FormSaverFlag,
    noUseStorage?: FormSaverFlag,
    includePasswords?: FormSaverFlag,
    onLoadStorage?: FormSaverOptions['onLoadStorage'],
    keyField?: string | FormSaverFlag
): Config {
    if (options && typeof options === 'object') {
        // Old URL-only and session drafts must never fall through to localStorage.
        if (options.storage === undefined && 'noUseStorage' in options && options.noUseStorage) {
            options = { ...options, storage: Number(options.noUseStorage) < 0 ? 'session' : false }
        }
        if (options.storageKey) {
            return options as Config
        }
        // Preserve the historic key and never opt keyless forms into password storage.
        return {
            ...options,
            // eslint-disable-next-line @typescript-eslint/no-base-to-string -- matches Web Storage coercion
            storageKey: String(options),
            includePasswords: false,
            onLoadStorage: undefined
        }
    }

    // Positional calls with explicit flags retain the classic script conventions.
    return {
        storageKey: options || 'form',
        previewPrefix: !!keepPrefix,
        storage: Number(noUseStorage) < 0 ? 'session' : !noUseStorage ? 'local' : false,
        urlHash:
            !noUseHash && (keepPrefix !== undefined || noUseHash !== undefined)
                ? {
                      keepPrefix: !!keepPrefix,
                      keyField: typeof keyField === 'string' ? keyField : !!keyField
                  }
                : false,
        includePasswords: !!includePasswords,
        onLoadStorage
    }
}

function formStorage(mode: FormSaverOptions['storage'] = 'local') {
    return mode === false ? null : getWindowStorage(mode)
}

function read(storage: Storage | null, key: string) {
    try {
        const data = storage && safeParseJson(storage.getItem(key))
        if (data && typeof data === 'object') {
            return data as FormSaverDraft
        }
    } catch {
        // Blocked storage must not prevent URL restoration.
    }
}

function update(storage: Storage | null, key: string, value?: string) {
    if (storage) {
        try {
            if (value === undefined) {
                storage.removeItem(key)
            } else {
                storage.setItem(key, value)
            }
            return true
        } catch {
            // Keep using the URL when the storage quota is exhausted.
        }
    }
    return false
}

function unloadKey(key: string, mode?: FormSaverOptions['storage']) {
    return markerKey + (mode === 'session' ? ':session:' : ':local:') + key
}

function takeFocus(key: string, mode: FormSaverOptions['storage'], data: FormSaverDraft) {
    try {
        const session = window.sessionStorage
        const id = unloadKey(key, mode)
        const raw = session.getItem(id)
        const legacy = session.getItem(markerKey)
        if (raw) {
            session.removeItem(id)
        }
        if (legacy) {
            session.removeItem(markerKey)
        }
        const timing = window.performance as Partial<Performance> | undefined
        const nav =
            timing &&
            timing.getEntriesByType &&
            (timing.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined)
        if (nav && nav.type !== 'reload') {
            return
        }
        if (!raw) {
            return legacy
        }
        const marker = safeParseJson(raw) as { savedAt: number; name: string } | null
        if (marker && marker.savedAt === data._fs_ts) {
            return marker.name
        }
    } catch {
        // Session storage is optional, even for local drafts.
    }
}

function dictionary<T>(): Record<string, T> {
    return Object.create(null) as Record<string, T>
}

function scan(form: JQuery, passwords?: FormSaverFlag, restoring?: boolean) {
    const controls: Control[] = []
    form.each(function () {
        // Keep 1.7 selector order for restore events and keyField: true.
        // Serialize in DOM order so shared URLs match the other adapters.
        const nodes =
            restoring && $.fn.jquery.indexOf('1.7') === 0
                ? $(this).find<Control>(fields)
                : this.querySelectorAll<Control>(DEF_DOM_CONTROL_SELECTOR)
        for (let i = 0; i < nodes.length; ++i) {
            const field = nodes[i]
            if (
                (field.tagName === 'INPUT' &&
                    !isPersistableInput(field as HTMLInputElement, !!passwords)) ||
                (field.tagName === 'TEXTAREA' && (field as HTMLTextAreaElement).readOnly) ||
                (typeof field.closest === 'function'
                    ? field.closest('.no-save')
                    : $(field).closest('.no-save').length)
            ) {
                continue
            }
            controls.push(field)
        }
    })
    return controls
}

function groupByName(controls: Control[]) {
    const groups = dictionary<Control[]>()
    controls.forEach((field) => {
        const name = field.name
        if (!(name in groups)) {
            groups[name] = []
        }
        groups[name].push(field)
    })
    return groups
}

function multiple(group?: Control[]) {
    return (
        group &&
        (group[0].type === 'select-multiple' || (group[0].type === 'checkbox' && group.length > 1))
    )
}

function timers(form: JQuery) {
    let instance = form.data('fsTimers') as ReturnType<typeof createEditTimers> | undefined
    if (!instance) {
        instance = createEditTimers()
        form.data('fsTimers', instance)
    }
    return instance
}

function save(form: JQuery, config: Config, trigger?: Trigger) {
    const { storageKey, urlHash } = config
    const hashOptions = typeof urlHash === 'object' ? urlHash : {}
    const {
        arraySeparator = DEF_FORM_SAVER_HASH_ARRAY_SEPARATOR,
        keepPrefix,
        writeEmpty
    } = hashOptions
    const storage = formStorage(config.storage)
    const unloading = trigger === 'beforeunload'

    function write() {
        if (storage && form.data(loading)) {
            return
        }
        const controls = scan(form, config.includePasswords)
        let groups: Record<string, Control[]> | undefined
        const store: FormSaverDraft = dictionary<unknown>()
        const params: string[] = []
        let disabled: string[] | undefined
        // Automatic storage-only saves have no caller waiting for a preview.
        const encode = config.urlHash || !trigger
        for (const field of controls) {
            const { name, type } = field
            let value: string | number | string[] | undefined
            if (type === 'radio' || type === 'checkbox') {
                // Text fields and selects need no name index during a save.
                groups ||= groupByName(controls)
                const group = groups[name]
                if (type === 'checkbox' && group.length === 1) {
                    const input = field as HTMLInputElement
                    value =
                        input.checked === input.defaultChecked ? undefined : Number(input.checked)
                } else {
                    if (group[0] !== field) {
                        continue
                    }
                    const selected: string[] = []
                    group.forEach((item) => {
                        if ((item as HTMLInputElement).checked) {
                            selected.push(item.value)
                        }
                    })
                    value = type === 'radio' ? selected[0] : selected
                }
            } else {
                // Preserve valHooks, including old jQuery's null for an empty multi-select.
                const raw = $(field).val() as string | string[] | number | null | undefined
                value =
                    raw !== undefined && raw !== null && raw !== ''
                        ? raw
                        : type === 'select-multiple'
                          ? []
                          : undefined
            }
            if (storage) {
                store[name] = Array.isArray(value) ? JSON.stringify(value) : value
            }
            // Keep the compact storage format independent of URL output.
            if (encode && writeEmpty && value === undefined) {
                value = type === 'checkbox' ? Number((field as HTMLInputElement).checked) : ''
            }
            if (encode && value !== undefined) {
                if (Array.isArray(value)) {
                    const items = value.filter(Boolean)
                    if (items.length || writeEmpty) {
                        params.push(serializeHashArray(name, items, arraySeparator))
                    }
                } else {
                    params.push(serializeHashParam(name, String(value)))
                }
            }
            if (field.disabled && field.classList.contains(disabledClass)) {
                disabled ||= []
                disabled.push(name)
                if (encode) {
                    params.push(serializeHashParam('d-' + name, '1'))
                }
            }
        }
        const hash = combineHash(
            params.length ? '#' + params.join('&') : '',
            keepPrefix || config.previewPrefix ? getFirstHashPart(location.hash) : undefined
        )
        let saved = false
        if (storage) {
            if (disabled) {
                store._fs_disabled = disabled
            }
            store._fs_ts = Date.now()
            saved = update(storage, storageKey, JSON.stringify(store))
            if (unloading && saved) {
                const field = document.activeElement as Control | null
                const marker =
                    field?.name && field.type !== 'password' && controls.indexOf(field) >= 0
                        ? JSON.stringify({ name: field.name, savedAt: store._fs_ts })
                        : undefined
                update(getWindowStorage('session'), unloadKey(storageKey, config.storage), marker)
            }
        }
        if (config.urlHash && (!unloading || !saved)) {
            history.replaceState(
                history.state,
                '',
                location.origin + location.pathname + location.search + hash
            )
        }
        return hash
    }

    const original = (form.data(init) || {}) as FormSaverOptions
    // A preview must not displace a pending storage save.
    if (!storage && !trigger && original.storage !== false) {
        return write()
    }
    const wait =
        unloading || trigger === 'autosave' || (!storage && !trigger)
            ? 0
            : delay(
                  config.debounceMs,
                  !storage && trigger !== 'input' ? 0 : DEF_FORM_SAVER_DEBOUNCE_MS
              )
    const clock = timers(form)
    if (!wait) {
        clock.cancel()
        return write()
    }
    if (trigger !== 'input') {
        clock.cancelAutosave()
    }
    clock.schedule(wait, () => {
        if (config.urlHash || !original.urlHash) {
            clock.cancelAutosave()
        }
        try {
            write()
        } catch {
            // A deferred save can outlive its page or a third-party widget.
        }
    })
}

function load(form: JQuery, config: Config, navigation?: boolean) {
    const { storageKey, urlHash } = config
    const hashOptions = typeof urlHash === 'object' ? urlHash : {}
    const {
        arraySeparator = DEF_FORM_SAVER_HASH_ARRAY_SEPARATOR,
        keepPrefix,
        writeEmpty
    } = hashOptions
    const resetMissing = hashOptions.resetMissing
    const storage = formStorage(config.storage)
    let data = (!navigation && read(storage, storageKey)) || {}
    const controls = scan(form, config.includePasswords, true)
    const groups = groupByName(controls)
    const hash = !urlHash ? '' : getFormOwnedHashBody(location.hash, !!keepPrefix)
    const values = dictionary<string | string[] | undefined>()
    let recognized = false
    let required = hashOptions.keyField
    for (const part of hash.replace(/^\?/, '').split('&')) {
        if (!part) {
            continue
        }
        const index = part.indexOf('=')
        const name = decodeHashParamComponent(index < 0 ? part : part.slice(0, index))
        const raw = index < 0 ? '' : part.slice(index + 1)
        if (name in groups) {
            recognized = true
        }
        if (multiple(groups[name])) {
            const items = arraySeparator ? raw.split(arraySeparator) : [raw]
            const list = (values[name] || []) as string[]
            for (const item of items) {
                list.push(decodeHashParamComponent(item))
            }
            values[name] = list
        } else {
            values[name] = decodeHashParamComponent(raw)
        }
    }

    function fromHash(name: string) {
        const value = values[name]
        return Array.isArray(value)
            ? value.length === 1 && !value[0]
                ? '[]'
                : JSON.stringify(value)
            : (value ?? null)
    }

    function stored(name: string) {
        return Object.prototype.hasOwnProperty.call(data, name) ? data[name] : null
    }

    function resetValue(group: Control[]) {
        const field = group[0] as HTMLInputElement
        if (multiple(group)) {
            return '[]'
        }
        return field.type === 'checkbox' ? Number(field.defaultChecked) : ''
    }

    // The compact draft omits empty text and unchanged single checkboxes.
    function reloadValue(name: string) {
        const value = stored(name)
        return value === null && writeEmpty && name in groups ? resetValue(groups[name]) : value
    }

    let recovering = false
    function resolve(name: string) {
        if (recovering && name in values) {
            return reloadValue(name)
        }
        const value = recognized ? fromHash(name) : null
        return value === null && !(recognized && resetMissing) ? stored(name) : value
    }

    if (!navigation && storage) {
        const focused = takeFocus(storageKey, config.storage, data)
        if (config.onLoadStorage) {
            data = config.onLoadStorage(data) || {}
        }
        // Only a stale focused field may lose to the reload draft.
        if (
            hash &&
            focused &&
            fromHash(focused) !== reloadValue(focused) &&
            Object.keys(values).every((name) => {
                const value = reloadValue(name)
                return name === focused || (fromHash(name) === String(value) && value !== null)
            })
        ) {
            recovering = true
            recognized = false
            required = false
        }
    }
    if (required && controls.length) {
        const key = values[typeof required === 'string' ? required : controls[0].name]
        if (!(Array.isArray(key) ? key[key.length - 1] : key)) {
            recognized = false
        }
    }
    if (navigation && !recognized) {
        return false
    }

    form.data(loading, 1)
    let changed = 0
    controls.forEach((field) => {
        try {
            const { type, name } = field
            const el = $(field) as Plugins
            if (el.hasClass(disabledClass)) {
                const flag = recognized ? fromHash('d-' + name) : null
                const disabled =
                    flag === null && !(recognized && resetMissing)
                        ? Array.isArray(data._fs_disabled) && data._fs_disabled.indexOf(name) >= 0
                        : Number(flag) > 0
                if (disabled) {
                    el.prop('disabled', true)
                        .closest('div')
                        .find('button i')
                        .removeClass('fa-eye')
                        .addClass('fa-eye-slash')
                }
            }
            let value = resolve(name)
            if (navigation && !resetMissing && value === null) {
                return
            }
            if (value === null && recognized && resetMissing) {
                value = resetValue(groups[name])
            }
            const transform = el.data('load') as ((value: unknown) => unknown) | undefined
            if (transform) {
                value = transform(value)
            }
            const radio = type === 'radio'
            if (radio || type === 'checkbox') {
                if (value === null || (radio && !value && value !== '')) {
                    return
                }
                const input = field as HTMLInputElement
                const list =
                    !radio &&
                    groups[name].length > 1 &&
                    safeParseJson(typeof value === 'string' ? value : null)
                const checked = radio
                    ? input.value === value
                    : Array.isArray(list)
                      ? list.indexOf(input.value) >= 0
                      : !!value && Number(value) !== 0
                if (input.checked !== checked) {
                    input.checked = checked
                    if (!radio || checked) {
                        el.trigger('change')
                    }
                    ++changed
                }
            } else if (value || value === '') {
                if (type === 'select-multiple' && typeof value === 'string' && value[0] === '[') {
                    const selected = safeParseJson(value)
                    if (
                        Array.isArray(selected) &&
                        (selected.length || (field as HTMLSelectElement).selectedIndex >= 0)
                    ) {
                        el.val(selected as string[])
                        ++changed
                    }
                    return
                }
                const previous = el.val()
                if (previous !== value) {
                    if (el.typeahead && el.hasClass('tt-input')) {
                        el.typeahead('val', value)
                    } else {
                        el.val(value as string)
                    }
                    el.trigger('change')
                    if (navigation || previous === '') {
                        ++changed
                    }
                }
            }
        } catch (error) {
            console.error(error)
        }
    })

    // Mirror only towards the other destination. Never copy passwords during restoration.
    save(form, {
        storageKey,
        urlHash: !recognized && urlHash,
        storage: storage && recognized ? config.storage : false
    })
    form.data(loading, 0)
    if (!changed) {
        return false
    }
    const result = (!recognized && data._fs_ts) || 1
    form.trigger('restore', result)
    return result
}

window.clearStorageKeys = (prefix, session) => {
    const storage = getWindowStorage(session ? 'session' : 'local')
    if (!storage) {
        return
    }

    const prefixes = $.makeArray(prefix)
    const keys: string[] = []
    try {
        for (let i = 0; i < storage.length; ++i) {
            const key = storage.key(i)
            for (const item of prefixes) {
                if (key !== null && key.indexOf(item) === 0) {
                    keys.push(key)
                    break
                }
            }
        }
    } catch {
        return
    }
    keys.forEach((key) => update(storage, key))
}

window.removeStoredJsonKeys = (key, names, session) => {
    const storage = getWindowStorage(session ? 'session' : 'local')
    const data = read(storage, key)
    if (data) {
        $.makeArray(names).forEach((name) => {
            delete data[name]
        })
        update(storage, key, JSON.stringify(data))
    }
}

$.fn.initFormSaverUtils = function () {
    return this.each(function () {
        const form = $(this) as Plugins
        const utils = init + 'Utils'
        if (form.data(utils)) {
            return
        }
        form.data(utils, 1)
        form.find('.reset-fields').on('click', function (e) {
            e.preventDefault()
            const selector = $(this).data('reset-block') as string | undefined
            const block = selector
                ? selector[0] === '#'
                    ? $(selector)
                    : form.find(selector)
                : form[0].tagName === 'FORM'
                  ? undefined
                  : form
            let inputs: JQuery
            if (block?.length) {
                inputs = block.find(fields).not('.no-reset')
                inputs.not(selection).each(function () {
                    const el = $(this) as Plugins
                    const field = this as HTMLInputElement
                    field.value = (el.data('def') as string) || field.defaultValue
                    if (el.typeahead && el.hasClass('tt-input')) {
                        el.typeahead('val', field.value)
                    }
                })
                inputs.filter(':checked').prop('checked', false)
                inputs.filter('select').each(function () {
                    const select = this as HTMLSelectElement
                    select.selectedIndex = select.multiple ? -1 : 0
                })
                block.trigger('reset')
            } else {
                if (form.resetForm) {
                    form.resetForm()
                } else {
                    form.trigger('reset')
                }
                inputs = form.find(fields)
            }
            inputs.trigger('change').first().trigger('focus')
        })
        form.find('.check-all').on('click', function (e) {
            e.preventDefault()
            const link = $(this)
            const check = !!link.data('check')
            form.find<HTMLInputElement>(
                String(link.data('within')) + ' input[type="checkbox"]'
            ).each(function () {
                if (this.checked !== check) {
                    this.checked = check
                    $(this).trigger('change')
                }
            })
        })
    })
}

$.fn.initFormSaver = function (options: Options = {}) {
    return this.each(function () {
        const form = $(this)
        if (form.data(init)) {
            return
        }
        const config = normalize(options)
        form.data(init, config)
        if (config.restoreOnInit !== false) {
            load(form, config)
        }

        const interval =
            config.autosaveMs === undefined ? DEF_FORM_SAVER_AUTOSAVE_MS : delay(config.autosaveMs)
        const input = config.saveEvent === 'input'
        const auto = interval && (!input || delay(config.debounceMs, DEF_FORM_SAVER_DEBOUNCE_MS))
        const clock = timers(form)
        const edit = (type: Trigger) => {
            if (!form.data(loading)) {
                save(form, config, type)
            }
        }
        const change = () => edit('change')
        const typing = function (this: Control) {
            if (input) {
                edit('input')
            }
            if (auto && document.activeElement === this) {
                clock.scheduleAutosave(this, interval, () => edit('autosave'))
            }
        }
        // Direct jQuery bindings also receive triggerHandler and non-bubbling edits.
        scan(form).forEach((field) => {
            const el = $(field)
            const text =
                field.tagName !== 'SELECT' && field.type !== 'checkbox' && field.type !== 'radio'
            if (!input || !text) {
                el.on('change', change)
            }
            if (text && (input || auto)) {
                el.on('input', typing)
                if (auto) {
                    el.on('blur', clock.cancelAutosave)
                }
            }
        })
        if (config.urlHash) {
            subscribeToHashChanges(() => {
                if (document.documentElement.contains(form[0])) {
                    load(form, config, true)
                }
            })
        }
        window.addEventListener('beforeunload', () => edit('beforeunload'))
        form.initFormSaverUtils()
    })
}

$.fn.saveForm = function () {
    return this.each(function () {
        const form = $(this)
        save(form, (form.data(init) as Config | undefined) || normalize())
    })
}

window.saveForm = (target, ...args) => save($(target as HTMLElement), normalize(...args))

window.loadForm = (target, ...args) => load($(target as HTMLElement), normalize(...args))
