import {
    DEF_FORM_SAVER_AUTOSAVE_MS,
    DEF_FORM_SAVER_DEBOUNCE_MS,
    DEF_FORM_SAVER_SAVE_EVENT
} from '../../core/defaults.js'
import {
    collectDomFormValues,
    type DomControlOptions,
    isDomControl,
    resetDomControls,
    restoreDomFormValues
} from '../../core/domControls.js'
import { readStoredForm, removeStoredForm, writeStoredForm } from '../../core/storage.js'
import type {
    BrowserStorageName,
    FormSaverMeta,
    FormSaverSaveEvent,
    FormSaverValues,
    StoredFormSaverData
} from '../../core/types.js'

type Draft = StoredFormSaverData
type Notify = (values: FormSaverValues, meta: FormSaverMeta) => void

export interface FormSaverLiteOptions extends DomControlOptions {
    storageKey: string
    storage?: BrowserStorageName
    mergeUnknownKeys?: boolean
    restoreOnInit?: boolean
    saveEvent?: FormSaverSaveEvent
    debounceMs?: number
    autosaveMs?: number
    onRestore?: Notify
    onSave?: Notify
    onError?: (error: Error) => void
}

export interface FormSaverLite {
    getValues: () => FormSaverValues
    saveForm: () => Draft | null
    loadForm: () => Draft | null
    resetValues: () => Draft | null
    clearStoredValues: () => void
    destroy: () => void
}

const instances = new WeakMap<HTMLElement, FormSaverLite>()

export function initFormSaver(
    target: HTMLElement | string,
    options: FormSaverLiteOptions
): FormSaverLite {
    const root = typeof target === 'string' ? document.querySelector<HTMLElement>(target) : target
    if (!root) {
        throw new Error('FormSaver root not found')
    }
    const existing = instances.get(root)
    if (existing) {
        return existing
    }

    const {
        storageKey,
        storage = 'localStorage',
        saveEvent = DEF_FORM_SAVER_SAVE_EVENT,
        debounceMs = DEF_FORM_SAVER_DEBOUNCE_MS,
        autosaveMs = DEF_FORM_SAVER_AUTOSAVE_MS
    } = options
    if (!storageKey || !['localStorage', 'sessionStorage'].includes(storage)) {
        throw new Error('Lite requires a storage key and browser storage')
    }

    let debounce: ReturnType<typeof setTimeout> | undefined
    let deadline: ReturnType<typeof setTimeout> | undefined
    let editing: Element | undefined
    let lastInput: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | undefined
    let savedValue: string | undefined
    let destroyed = false

    const cancel = () => {
        clearTimeout(debounce)
        clearTimeout(deadline)
        editing = undefined
        window.removeEventListener('beforeunload', saveForm)
    }

    const getValues = () => collectDomFormValues(root, options)

    const saveForm = () => {
        if (destroyed) {
            return null
        }
        cancel()
        const draft = writeStoredForm(storageKey, getValues(), options)
        if (draft) {
            savedValue = lastInput?.value
            options.onSave?.(draft.values, draft.meta)
        } else {
            options.onError?.(new Error('Could not save form'))
        }
        return draft
    }

    const loadForm = () => {
        if (destroyed) {
            return null
        }
        const draft = readStoredForm(storageKey, options)
        if (draft) {
            cancel()
            lastInput = undefined
            restoreDomFormValues(root, draft.values, options)
            options.onRestore?.(draft.values, draft.meta)
        }
        return draft
    }

    const onEdit = (event: Event) => {
        const field = event.target
        if (
            !(field instanceof Element) ||
            !isDomControl(field, options) ||
            (options.controlSelector && !field.matches(options.controlSelector))
        ) {
            return
        }

        if (event.type === 'input') {
            // Selection controls also emit change for the same interaction.
            if (field.tagName === 'SELECT' || field.type === 'checkbox' || field.type === 'radio') {
                return
            }
            lastInput = field
            savedValue = undefined
            // The deadline belongs to the first unsaved edit, independent of the debounce.
            if (autosaveMs > 0 && editing !== field && (saveEvent !== 'input' || debounceMs > 0)) {
                clearTimeout(deadline)
                editing = field
                deadline = setTimeout(() => {
                    editing = undefined
                    if (document.activeElement === field) {
                        saveForm()
                    }
                }, autosaveMs)
            }
            if (saveEvent !== 'input') {
                window.addEventListener('beforeunload', saveForm)
                return
            }
        } else if (field === lastInput && field.value === savedValue) {
            // A later change can report the value already persisted by input or autosave.
            lastInput = undefined
            return
        }
        clearTimeout(debounce)
        if (debounceMs > 0) {
            window.addEventListener('beforeunload', saveForm)
            debounce = setTimeout(saveForm, debounceMs)
        } else {
            saveForm()
        }
    }

    const saver: FormSaverLite = {
        getValues,
        saveForm,
        loadForm,
        resetValues() {
            if (destroyed) {
                return null
            }
            resetDomControls(root, options)
            return saveForm()
        },
        clearStoredValues() {
            if (!destroyed) {
                cancel()
                lastInput = undefined
                removeStoredForm(storageKey, storage)
            }
        },
        destroy() {
            if (destroyed) {
                return
            }
            destroyed = true
            cancel()
            root.removeEventListener('input', onEdit)
            root.removeEventListener('change', onEdit)
            instances.delete(root)
        }
    }

    instances.set(root, saver)
    root.addEventListener('input', onEdit)
    root.addEventListener('change', onEdit)
    try {
        if (options.restoreOnInit !== false) {
            loadForm()
        }
    } catch (error) {
        saver.destroy()
        throw error
    }
    return saver
}
