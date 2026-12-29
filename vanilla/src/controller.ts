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
import type {
    FormSaverMeta,
    FormSaverSaveEvent,
    FormSaverValues,
    StoredFormSaverData
} from '../../core/types.js'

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

export interface FormSaverLite {
    getValues: () => FormSaverValues
    saveForm: () => Draft | null
    loadForm: () => Draft | null
    resetValues: () => Draft | null
    clearStoredValues: () => void
    destroy: () => void
}

interface Destination {
    save: (values: FormSaverValues, unloading: boolean) => Draft | null
    load: (hashChange: boolean) => Draft | null
    clear?: () => void
    dispose?: () => void
}

interface Controls {
    getValues: () => FormSaverValues
    restore: (draft: Draft) => void
    loadHash: () => void
    saveForm: () => Draft | null
    cancel: () => void
}

export function createInitializer<Options extends ControllerOptions, Extra extends object>(
    connect: (
        root: HTMLElement,
        options: Options,
        controls: Controls
    ) => Destination & { methods: Extra }
) {
    type Saver = FormSaverLite & Extra
    const instances = new WeakMap<HTMLElement, Saver>()

    return function initFormSaver(target: HTMLElement | string, options: Options): Saver {
        const root =
            typeof target === 'string' ? document.querySelector<HTMLElement>(target) : target
        if (!root) {
            throw new Error('FormSaver root not found')
        }
        const existing = instances.get(root)
        if (existing) {
            return existing
        }

        const {
            saveEvent = DEF_FORM_SAVER_SAVE_EVENT,
            debounceMs = DEF_FORM_SAVER_DEBOUNCE_MS,
            autosaveMs = DEF_FORM_SAVER_AUTOSAVE_MS
        } = options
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
            window.removeEventListener('beforeunload', flush)
        }

        const getValues = () => collectDomFormValues(root, options)

        const save = (unloading: boolean) => {
            if (destroyed) {
                return null
            }
            cancel()
            const draft = destination.save(getValues(), unloading)
            if (draft) {
                savedValue = lastInput?.value
                options.onSave?.(draft.values, draft.meta)
            }
            return draft
        }

        const flush = () => save(true)
        const saveForm = () => save(false)

        const restore = (draft: Draft) => {
            cancel()
            lastInput = undefined
            restoreDomFormValues(root, draft.values, options)
            options.onRestore?.(draft.values, draft.meta)
        }

        const destination = connect(root, options, {
            getValues,
            restore,
            saveForm,
            cancel,
            loadHash: () => destination.load(true)
        })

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
                if (
                    field.tagName === 'SELECT' ||
                    field.type === 'checkbox' ||
                    field.type === 'radio'
                ) {
                    return
                }
                lastInput = field
                savedValue = undefined
                // The deadline belongs to the first unsaved edit, independent of the debounce.
                if (
                    autosaveMs > 0 &&
                    editing !== field &&
                    (saveEvent !== 'input' || debounceMs > 0)
                ) {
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
                    window.addEventListener('beforeunload', flush)
                    return
                }
            } else if (field === lastInput && field.value === savedValue) {
                // A later change can report the value already persisted by input or autosave.
                lastInput = undefined
                return
            }
            clearTimeout(debounce)
            if (debounceMs > 0) {
                window.addEventListener('beforeunload', flush)
                debounce = setTimeout(saveForm, debounceMs)
            } else {
                saveForm()
            }
        }

        const saver: Saver = {
            ...destination.methods,
            getValues,
            saveForm,
            loadForm: () => (destroyed ? null : destination.load(false)),
            resetValues() {
                if (destroyed) {
                    return null
                }
                resetDomControls(root, options)
                return saveForm()
            },
            clearStoredValues() {
                if (!destroyed && destination.clear) {
                    cancel()
                    lastInput = undefined
                    destination.clear()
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
                destination.dispose?.()
                instances.delete(root)
            }
        }

        instances.set(root, saver)
        root.addEventListener('input', onEdit)
        root.addEventListener('change', onEdit)
        try {
            if (options.restoreOnInit !== false) {
                saver.loadForm()
            }
        } catch (error) {
            saver.destroy()
            throw error
        }
        return saver
    }
}
