// Compiled and executed outside the workspace against the installed tarball.
import {
    createFormUrl,
    type FormSaver,
    type FormSaverOptions,
    initFormSaver
} from 'form-saver-vanilla'
import {
    type FormSaverLite,
    type FormSaverLiteOptions,
    initFormSaver as initLite
} from 'form-saver-vanilla/lite'

// @ts-expect-error Lite does not expose URL methods.
type UnsupportedLiteMethod = FormSaverLite['clearUrlHashValues']

export function connect(full: HTMLElement, lite: HTMLElement) {
    const options: FormSaverOptions = {
        storage: false,
        urlHash: { keepPrefix: true, resetMissing: false, writeEmpty: true }
    }
    const local: FormSaverLiteOptions = { storageKey: 'settings', debounceMs: 250 }
    const shareable: FormSaver = initFormSaver(full, options)
    const settings: FormSaverLite = initLite(lite, local)
    shareable.clearValues()
    settings.clearValues()
    shareable.clearUrlHashValues()
    return settings.getValues()
}

if (typeof initFormSaver !== 'function' || typeof initLite !== 'function') {
    throw new Error('Missing FormSaver initializer')
}
const url = createFormUrl('https://example.org/', { city: 'New York' })
if (url !== 'https://example.org/#city=New+York') {
    throw new Error('Unexpected share URL: ' + url)
}
