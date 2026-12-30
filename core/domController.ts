import {
    DEF_FORM_SAVER_AUTOSAVE_MS,
    DEF_FORM_SAVER_DEBOUNCE_MS,
    DEF_FORM_SAVER_SAVE_EVENT
} from './defaults.js'
import {
    collectDomFormValues,
    type DomControlOptions,
    isDomControl,
    restoreDomFormValues
} from './domControls.js'
import type {
    FormSaverMeta,
    FormSaverSaveEvent,
    FormSaverValues,
    StoredFormSaverData
} from './types.js'

export type Draft = StoredFormSaverData
type Notify = (values: FormSaverValues, meta: FormSaverMeta) => void

export interface ControllerOptions extends DomControlOptions {
    mergeUnknownKeys?: boolean
    restoreOnInit?: boolean
    saveEvent?: FormSaverSaveEvent
    debounceMs?: number
    autosaveMs?: number
    onRestore?: Notify
    onSave?: Notify
    onError?: (error: Error) => void
}

export interface Destination {
    retryOnUnload?: boolean
    subscribeUnload?: (flush: () => Draft | null) => () => void
    save: (unloading: boolean) => Draft | null
    load: (hashChange: boolean) => Draft | null
    dispose?: () => void
}

export interface DomController {
    getValues: () => FormSaverValues
    saveForm: () => Draft | null
    loadForm: () => Draft | null
    destroy: () => void
}

export interface DomControls {
    getValues: () => FormSaverValues
    restore: (draft: Draft) => void
    loadHash: () => void
    saveForm: () => Draft | null
    cancel: () => void
}

// Native and synthetic event adapters share one deadline and debounce per form.
export function createEditTimers() {
    let debounce: ReturnType<typeof setTimeout> | undefined
    let deadline: ReturnType<typeof setTimeout> | undefined
    let editing: Element | undefined

    function cancelAutosave() {
        clearTimeout(deadline)
        editing = undefined
    }

    return {
        cancelAutosave,
        scheduleAutosave(field: Element, delay: number, save: () => void) {
            if (editing !== field && typeof delay === 'number' && delay > 0 && delay < Infinity) {
                cancelAutosave()
                editing = field
                deadline = setTimeout(() => {
                    editing = undefined
                    if (document.activeElement === field) {
                        save()
                    }
                }, delay)
            }
        },
        schedule(delay: number, save: () => void) {
            clearTimeout(debounce)
            if (delay > 0) {
                debounce = setTimeout(save, delay)
            } else {
                save()
            }
        },
        cancel() {
            clearTimeout(debounce)
            cancelAutosave()
        }
    }
}

// The owner decides when to hydrate and how to persist a snapshot.
export function createDomController<Extra extends object>(
    root: HTMLElement,
    options: ControllerOptions,
    connect: (controls: DomControls) => Destination & { methods: Extra }
): DomController & Extra {
    const {
        saveEvent = DEF_FORM_SAVER_SAVE_EVENT,
        debounceMs = DEF_FORM_SAVER_DEBOUNCE_MS,
        autosaveMs = DEF_FORM_SAVER_AUTOSAVE_MS
    } = options
    const timers = createEditTimers()
    let lastInput: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | undefined
    let savedValue: string | undefined
    let destroyed = false
    let pending = false

    const cancel = () => {
        timers.cancel()
        lastInput = undefined
        pending = false
        window.removeEventListener('beforeunload', flush)
    }

    const getValues = () => collectDomFormValues(root, options)

    const save = (unloading: boolean) => {
        if (destroyed) {
            return null
        }
        const input = lastInput
        const wasPending = pending
        cancel()
        const draft = destination.save(unloading)
        if (!draft && wasPending && destination.retryOnUnload) {
            // A failed storage write may still be retried on page unload.
            pending = true
        }
        if (draft) {
            lastInput = input
            savedValue = input?.value
            options.onSave?.(draft.values, draft.meta)
        }
        return draft
    }

    const flush = () => (pending ? save(true) : null)

    const markPending = () => {
        if (!pending && !destination.subscribeUnload) {
            window.addEventListener('beforeunload', flush)
        }
        pending = true
    }

    const saveForm = () => save(false)

    const restore = (draft: Draft) => {
        cancel()
        restoreDomFormValues(root, draft.values, options)
        options.onRestore?.(draft.values, draft.meta)
    }

    const destination = connect({
        getValues,
        restore,
        saveForm,
        cancel,
        loadHash: () => destination.load(true)
    })

    const unsubscribe = destination.subscribeUnload?.(flush)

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
            if (saveEvent !== 'input' || debounceMs > 0) {
                timers.scheduleAutosave(field, autosaveMs, saveForm)
            }
            if (saveEvent !== 'input') {
                markPending()
                return
            }
        } else if (field === lastInput && field.value === savedValue) {
            // A later change can report the value already persisted by input or autosave.
            lastInput = undefined
            return
        }
        if (debounceMs > 0) {
            markPending()
        } else {
            pending = true
        }
        timers.schedule(debounceMs, saveForm)
    }

    const saver: DomController & Extra = {
        ...destination.methods,
        getValues,
        saveForm,
        loadForm: () => (destroyed ? null : destination.load(false)),
        destroy() {
            if (destroyed) {
                return
            }
            destroyed = true
            cancel()
            window.EventTarget.prototype.removeEventListener.call(root, 'input', onEdit)
            window.EventTarget.prototype.removeEventListener.call(root, 'change', onEdit)
            destination.dispose?.()
            unsubscribe?.()
        }
    }

    window.EventTarget.prototype.addEventListener.call(root, 'input', onEdit)
    window.EventTarget.prototype.addEventListener.call(root, 'change', onEdit)
    return saver
}
