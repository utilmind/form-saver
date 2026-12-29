// Type-check the actual dist entry as a classic-script consumer.
import '../dist'

const options: FormSaverOptions = {
    storageKey: 'filters',
    saveEvent: 'input',
    debounceMs: '150',
    autosaveMs: false,
    storage: 'session',
    onLoadStorage: (values) => values,
    urlHash: { resetMissing: true, writeEmpty: true }
}

const filters: JQuery<HTMLFormElement> = jQuery<HTMLFormElement>('form')
    .initFormSaver(options)
    .initFormSaverUtils()
    .saveForm()

const preview: string | undefined = window.saveForm(filters, 'filters', true, true, 1)
const timestamp: number | false = loadForm(filters[0], options)
clearStorageKeys(['filters'], true)
window.removeStoredJsonKeys('filters', 'city')

// @ts-expect-error unsupported event names should not silently pass
filters.initFormSaver({ saveEvent: 'click' })
