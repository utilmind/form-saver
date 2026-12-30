import { DEF_FORM_SAVER_AUTOSAVE_MS, DEF_FORM_SAVER_DEBOUNCE_MS } from '../../core/defaults.js'
import { createEditTimers } from '../../core/domController.js'
import {
    DEF_DOM_CONTROL_SELECTOR,
    isDisabledOption,
    isPersistableInput,
    queryElements,
    requestReset,
    resetControl,
    type SupportedControl as Control
} from '../../core/domControls.js'
import { getField } from '../../core/fields.js'
import { getStorage, parseDraft, safeParseJson } from '../../core/storage.js'
import {
    combineHash,
    createHashWriter,
    decodeHashParamComponent,
    forEachHashParam,
    getFirstHashPart,
    getFormOwnedHashBody,
    parseHashCheckbox,
    subscribeToHashChanges
} from '../../core/urlHash.js'

const $ = jQuery
const init = 'initFormSaver'
const loading = 'isLoadingStorage'
const disabledClass = 'save-disabled-state'
const selection = 'select, [type=checkbox], [type=radio]'
const fields =
    'input[name]:not([type=file]):not([type=image]):not([type=hidden]):not([readonly]),textarea[name]:not([readonly]),select[name]'

type Plugins = JQuery & {
    typeahead?: (command: string, value: unknown) => void
}
type Trigger = 'input' | 'change' | 'autosave' | 'reset' | 'beforeunload'

function delay(value: unknown, fallback: number) {
    const n = parseInt(String(value))
    return n >= 0 ? n : fallback
}

function checkOptions(options?: FormSaverOptions) {
    if (!options || (options.storage !== false && !options.storageKey)) {
        throw new Error('Set storageKey or storage: false')
    }
    return options
}

function read(storage: Storage | null, key: string) {
    try {
        return storage && parseDraft<FormSaverDraft>(storage.getItem(key))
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
    return 'fs-unload-field:' + (mode || 'local') + ':' + key
}

function takeFocus(key: string, mode: FormSaverOptions['storage'], savedAt?: number) {
    try {
        const session = window.sessionStorage
        const id = unloadKey(key, mode)
        const raw = session.getItem(id)
        if (!raw) {
            return
        }
        session.removeItem(id)
        const timing = window.performance as Partial<Performance> | undefined
        const nav =
            timing &&
            timing.getEntriesByType &&
            (timing.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined)
        if (nav && nav.type !== 'reload') {
            return
        }
        const marker = safeParseJson(raw) as { savedAt: number; name: string } | null
        if (marker && marker.savedAt === savedAt) {
            return marker.name
        }
    } catch {
        // Session storage is optional, even for local drafts.
    }
}

function dictionary<T>(): Record<string, T> {
    return Object.create(null) as Record<string, T>
}

function scan(form: JQuery, passwords?: boolean) {
    const controls: Control[] = []
    form.each(function () {
        const nodes = queryElements<Control>(this, DEF_DOM_CONTROL_SELECTOR)
        for (let i = 0; i < nodes.length; ++i) {
            const field = nodes[i]
            if (
                (field.tagName !== 'SELECT' &&
                    !isPersistableInput(
                        field as HTMLInputElement | HTMLTextAreaElement,
                        passwords
                    )) ||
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
    const groups = dictionary<Control[] | undefined>()
    controls.forEach((field) => {
        const name = field.name
        const group = (groups[name] ||= [])
        group.push(field)
    })
    return groups as Record<string, Control[]>
}

function multiple(group?: Control[]) {
    return (
        group &&
        (group[0].type === 'select-multiple' || (group[0].type === 'checkbox' && group.length > 1))
    )
}

// jQuery skips disabled choices. Preserve complete valHooks results and the
// order of enabled values when filling gaps left by the standard select hook.
function multipleValues(select: HTMLSelectElement, values: string[]) {
    const selected = select.selectedOptions
    if (values.length >= selected.length) {
        return values
    }
    const result: string[] = []
    let index = 0
    for (let i = 0; i < selected.length; ++i) {
        const option = selected[i]
        if (isDisabledOption(option)) {
            result.push(option.value)
        } else {
            result.push(values[index])
            ++index
        }
    }
    return index === values.length ? result : values
}

// Static data access avoids jQuery's data-* lookup via a shadowable getAttribute.
function formData(form: JQuery, key: string): unknown {
    return form.length ? $.data(form[0], key) : undefined
}

function timers(form: JQuery) {
    let instance = formData(form, 'fsTimers') as ReturnType<typeof createEditTimers> | undefined
    if (!instance) {
        instance = createEditTimers()
        form.data('fsTimers', instance)
    }
    return instance
}

function save(form: JQuery, config: FormSaverOptions, trigger?: Trigger) {
    const storageKey = config.storageKey || ''
    const { urlHash } = config
    const { keepPrefix, writeEmpty } = typeof urlHash === 'object' ? urlHash : {}
    const storage = getStorage(config.storage)
    const unloading = trigger === 'beforeunload'

    function write() {
        if (storage && formData(form, loading)) {
            return
        }
        const controls = scan(form, config.includePasswords)
        let groups: Record<string, Control[]> | undefined
        const store: FormSaverDraft = dictionary<unknown>()
        let disabled: string[] | undefined
        // Automatic storage-only saves have no caller waiting for a preview.
        const params = (urlHash || !trigger) && createHashWriter(writeEmpty)
        controls.forEach((field) => {
            const { name, type } = field
            let value: string | number | string[] | null | undefined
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
                        return
                    }
                    const selected: string[] = []
                    group.forEach((item) => {
                        if ((item as HTMLInputElement).checked) {
                            selected.push(item.value)
                        }
                    })
                    // An absent draft key leaves HTML defaults alone. A cleared radio must override them.
                    value = type === 'radio' ? (selected.length ? selected[0] : null) : selected
                }
            } else {
                // Preserve valHooks, including old jQuery's null for an empty multi-select.
                const raw = $(field).val() as string | string[] | number | null | undefined
                if (
                    type === 'select-multiple' &&
                    (Array.isArray(raw) || raw == null || raw === '')
                ) {
                    value = multipleValues(field as HTMLSelectElement, raw || [])
                } else if (
                    raw !== undefined &&
                    raw !== null &&
                    (raw !== '' || ('defaultValue' in field && field.defaultValue))
                ) {
                    value = raw
                } else if (type === 'select-one') {
                    // jQuery can report null for an explicitly selected disabled option.
                    value = raw == null ? field.value : ''
                }
            }
            if (storage) {
                store[name] = Array.isArray(value) ? JSON.stringify(value) : value
            }
            // Keep the compact storage format independent of URL output.
            if (params) {
                if (value == null) {
                    value =
                        writeEmpty && type === 'checkbox'
                            ? Number((field as HTMLInputElement).checked)
                            : ''
                }
                params.append(name, Array.isArray(value) ? value.filter(Boolean) : String(value))
            }
            const isDisabled = field.disabled
            if ((isDisabled || writeEmpty) && field.classList.contains(disabledClass)) {
                if (isDisabled) {
                    disabled ||= []
                    disabled.push(name)
                }
                if (params) {
                    params.append('d-' + name, isDisabled ? '1' : '0')
                }
            }
        })
        const body = params && params.finish()
        const hash = combineHash(
            body ? '#' + body : '',
            keepPrefix ? getFirstHashPart(location.hash) : undefined
        )
        let saved = false
        if (storage) {
            const savedAt = Date.now()
            saved = update(
                storage,
                storageKey,
                JSON.stringify({ values: store, meta: { savedAt, disabled } })
            )
            if (unloading && saved) {
                const field = document.activeElement as Control | null
                const marker =
                    field && field.name && controls.indexOf(field) >= 0
                        ? JSON.stringify({ name: field.name, savedAt })
                        : undefined
                update(getStorage('session'), unloadKey(storageKey, config.storage), marker)
            }
        }
        if (urlHash && (!unloading || !saved)) {
            history.replaceState(history.state, '', location.href.split('#', 1)[0] + hash)
        }
        return hash
    }

    const original = (formData(form, init) || {}) as FormSaverOptions
    // A preview must not displace a pending storage save.
    if (!storage && !trigger && original.storage !== false) {
        return write()
    }
    const wait =
        unloading || trigger === 'autosave' || trigger === 'reset' || (!storage && !trigger)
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
        if (urlHash || !original.urlHash) {
            clock.cancelAutosave()
        }
        try {
            write()
        } catch {
            // A deferred save can outlive its page or a third-party widget.
        }
    })
}

function load(form: JQuery, config: FormSaverOptions, navigation?: boolean) {
    const storageKey = config.storageKey || ''
    const { urlHash } = config
    const { keepPrefix, writeEmpty, resetMissing, keyField } =
        typeof urlHash === 'object' ? urlHash : {}
    const storage = getStorage(config.storage)
    const draft = !navigation && read(storage, storageKey)
    const meta: { savedAt?: number; disabled?: string[] } = draft ? draft.meta : {}
    let data = draft ? draft.values : {}
    const controls = scan(form, config.includePasswords)
    const groups = groupByName(controls)
    const hash = urlHash ? getFormOwnedHashBody(location.hash, keepPrefix) : ''

    // A d- parameter can be the only field in a link. Compare it with draft
    // metadata, not the values dictionary, when recovering a focused edit.
    const flags = dictionary<number>()
    controls.forEach((field) => {
        if (field.classList.contains(disabledClass)) {
            flags['d-' + field.name] = Number(
                Array.isArray(meta.disabled) && meta.disabled.indexOf(field.name) >= 0
            )
        }
    })

    const values = dictionary<string | string[] | null | undefined>()
    let recognized = false as boolean
    forEachHashParam(hash, (name, raw) => {
        const group = groups[name] as Control[] | undefined
        recognized ||= !!group || name in flags
        if (multiple(group)) {
            const list = (values[name] ||= []) as string[]
            raw.split(',').forEach((item) => list.push(decodeHashParamComponent(item)))
        } else {
            values[name] =
                !raw && group && group[0].type === 'radio' ? null : decodeHashParamComponent(raw)
        }
    })

    function fromHash(name: string) {
        const value = values[name]
        return Array.isArray(value)
            ? value.length === 1 && !value[0]
                ? '[]'
                : JSON.stringify(value)
            : value
    }

    function resetValue(group: Control[]) {
        const field = group[0] as HTMLInputElement
        if (multiple(group)) {
            return '[]'
        }
        if (field.type === 'radio') {
            return null
        }
        return field.type === 'checkbox' ? Number(field.defaultChecked) : ''
    }

    // The compact draft omits initially empty text and unchanged single checkboxes.
    function reloadValue(name: string) {
        if (name in flags) {
            return flags[name]
        }
        const value = getField(data, name)
        return value === undefined && writeEmpty && name in groups
            ? resetValue(groups[name])
            : value
    }

    let recovering = false
    function resolve(name: string) {
        if (recovering && name in values) {
            return reloadValue(name)
        }
        if (recognized) {
            if (name in values) {
                return fromHash(name)
            }
            if (resetMissing) {
                return resetValue(groups[name])
            }
        }
        return getField(data, name)
    }

    if (!navigation && storage) {
        const focused = takeFocus(storageKey, config.storage, meta.savedAt)
        if (config.onLoadStorage) {
            data = config.onLoadStorage(data) || {}
        }
        // Only a stale focused field may lose to the reload draft.
        if (
            hash &&
            focused &&
            fromHash(focused) !== reloadValue(focused) &&
            Object.keys(values).every((name) => {
                const value = reloadValue(name) as string | number | null | undefined
                return (
                    name === focused || fromHash(name) === (value == null ? value : String(value))
                )
            })
        ) {
            recovering = true
            recognized = false
        }
    }
    if (recognized && keyField) {
        const key = values[keyField]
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
            if (field.classList.contains(disabledClass)) {
                const flag = 'd-' + name
                const explicit = recognized && (flag in values || resetMissing)
                if (explicit || draft) {
                    const disabled = explicit ? Number(values[flag]) > 0 : !!flags[flag]
                    if (field.disabled !== disabled) {
                        field.disabled = disabled
                        ++changed
                    }
                    el.closest('div')
                        .find('button i.fa-eye, button i.fa-eye-slash')
                        .toggleClass('fa-eye', !disabled)
                        .toggleClass('fa-eye-slash', disabled)
                }
            }
            let value = resolve(name)
            if (navigation && value === undefined) {
                return
            }
            const transform = el.data('load') as ((value: unknown) => unknown) | undefined
            if (transform) {
                value = transform(value ?? null)
                if (value === null) {
                    return
                }
            }
            const radio = type === 'radio'
            if (radio || type === 'checkbox') {
                if (radio ? value !== null && typeof value !== 'string' : value == null) {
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
                      : typeof value === 'string'
                        ? parseHashCheckbox(value)
                        : !!value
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
                    // jQuery 1.7 can reselect the first option when no empty option exists.
                    if (type === 'select-one' && value === '') {
                        field.value = ''
                    } else if (el.typeahead && el.hasClass('tt-input')) {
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
    const result = (!recognized && meta.savedAt) || 1
    form.trigger('restore', result)
    return result
}

window.clearStorageKeys = (prefix, area) => {
    const storage = getStorage(area)
    if (!storage) {
        return
    }

    const prefixes = $.makeArray(prefix)
    const keys: string[] = []
    try {
        for (let i = 0; i < storage.length; ++i) {
            const key = storage.key(i)
            if (key !== null && prefixes.some((item) => key.indexOf(item) === 0)) keys.push(key)
        }
    } catch {
        return
    }
    keys.forEach((key) => update(storage, key))
}

window.removeStoredJsonKeys = (key, names, area) => {
    const storage = getStorage(area)
    const data = read(storage, key)
    if (data) {
        $.makeArray(names).forEach((name) => {
            delete data.values[name]
        })
        update(storage, key, JSON.stringify(data))
    }
}

function syncTypeahead(el: Plugins, value: string) {
    if (el.typeahead && el.hasClass('tt-input')) {
        el.typeahead('val', value)
    }
}

// Prefer native CSS lookup on forms. jQuery's selector engine can call shadowed
// attribute methods, but is still needed for extensions such as :input.
function findWithin<T extends HTMLElement = HTMLElement>(root: HTMLElement, selector: string) {
    try {
        return $(queryElements<T>(root, selector))
    } catch {
        return $(root).find<T>(selector)
    }
}

$.fn.initFormSaverUtils = function () {
    return this.each(function (_, root) {
        const isForm = root instanceof HTMLFormElement
        const form = $(root)
        const utils = init + 'Utils'
        if (formData(form, utils)) {
            return
        }
        form.data(utils, 1)
        $(queryElements(root, '.reset-fields')).on('click', function (e) {
            e.preventDefault()
            const selector = $(this).data('reset-block') as string | undefined
            const block = selector
                ? selector[0] === '#'
                    ? $(selector)
                    : findWithin(root, selector)
                : isForm
                  ? undefined
                  : form
            if (!block) {
                resetValues(form, false, true)
                return
            }
            block.each(function () {
                if (!requestReset(this, 'reset', true)) {
                    return
                }
                const inputs = $(queryElements(this, fields)).not('.no-reset')
                inputs.not(selection).each(function () {
                    const el = $(this) as Plugins
                    const field = this as HTMLInputElement
                    field.value = (el.data('def') as string) || field.defaultValue
                    syncTypeahead(el, field.value)
                })
                inputs.filter(':checked').prop('checked', false)
                inputs.filter('select').each(function () {
                    const select = this as HTMLSelectElement
                    // Partial reset historically clears multiple selections.
                    resetControl(select, select.multiple)
                })
                inputs.trigger('change').first().trigger('focus')
            })
        })
        $(queryElements(root, '.check-all')).on('click', function (e) {
            e.preventDefault()
            const link = $(this)
            const check = !!link.data('check')
            findWithin<HTMLInputElement>(
                root,
                String(link.data('within')) + ' input[type=checkbox]'
            ).each(function () {
                if (this.checked !== check) {
                    this.checked = check
                    $(this).trigger('change')
                }
            })
        })
    })
}

$.fn.initFormSaver = function (options: FormSaverOptions) {
    const config = checkOptions(options)
    return this.each(function () {
        const form = $(this)
        if (formData(form, init)) {
            return
        }
        form.data(init, config)
        if (config.restoreOnInit !== false) {
            load(form, config)
        }

        const interval =
            config.autosaveMs === undefined
                ? DEF_FORM_SAVER_AUTOSAVE_MS
                : delay(config.autosaveMs, 0)
        const input = config.saveEvent === 'input'
        const auto = interval && (!input || delay(config.debounceMs, DEF_FORM_SAVER_DEBOUNCE_MS))
        const clock = timers(form)
        const edit = (type: Trigger) => {
            if (!formData(form, loading)) {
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
        scan(form, config.includePasswords).forEach((field) => {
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

function resetValues(forms: JQuery, clear: boolean, button = false) {
    return forms.each(function () {
        const form = $(this)
        const config = formData(form, init) as FormSaverOptions | undefined
        if (
            (!config && !button) ||
            formData(form, loading) ||
            !requestReset(this, clear ? 'clear' : 'reset')
        ) {
            return
        }

        const inputs = $(scan(form, config?.includePasswords)).not(
            '.no-reset,:button,:submit,:reset'
        )
        // Let widgets update dependent controls before saving the final state once.
        form.data(loading, 1)
        try {
            inputs.each(function () {
                resetControl(this, clear)
                syncTypeahead($(this), this.value)
            })
            inputs.trigger('change')
        } finally {
            form.data(loading, 0)
        }
        if (config) {
            save(form, config, 'reset')
        }
        if (button) {
            inputs.first().trigger('focus')
        }
    })
}

$.fn.clearValues = function () {
    return resetValues(this, true)
}

$.fn.resetValues = function () {
    return resetValues(this, false)
}

$.fn.saveForm = function () {
    return this.each(function () {
        const form = $(this)
        const config = formData(form, init) as FormSaverOptions | undefined
        if (config) {
            save(form, config)
        }
    })
}

window.saveForm = (target, options) => save($(target as HTMLElement), checkOptions(options))

window.loadForm = (target, options) => load($(target as HTMLElement), checkOptions(options))
