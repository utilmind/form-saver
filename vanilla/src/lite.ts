import { readStoredForm, removeStoredForm, writeStoredForm } from '../../core/storage.js'
import type { BrowserStorageName } from '../../core/types.js'
import { type ControllerOptions, createInitializer, type FormSaverLite } from './controller.js'

export type { FormSaverLite } from './controller.js'

export interface FormSaverLiteOptions extends ControllerOptions {
    storageKey: string
    storage?: BrowserStorageName
}

export const initFormSaver: (
    target: HTMLElement | string,
    options: FormSaverLiteOptions
) => FormSaverLite = createInitializer<FormSaverLiteOptions, object>((_root, options, controls) => {
    const { storageKey, storage = 'localStorage' } = options
    if (!storageKey || !['localStorage', 'sessionStorage'].includes(storage)) {
        throw new Error('Lite requires a storage key and browser storage')
    }

    return {
        methods: {},
        save() {
            const values = controls.getValues()
            const draft = writeStoredForm(storageKey, values, options)
            if (!draft) {
                options.onError?.(new Error('Could not save form'))
            }
            return draft
        },
        load() {
            const draft = readStoredForm(storageKey, options)
            if (draft) {
                controls.restore(draft)
            }
            return draft
        },
        clear: () => removeStoredForm(storageKey, storage)
    }
})
