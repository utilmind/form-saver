// Type-check the actual dist entry as a classic-script consumer.
import '../dist'

const options: FormSaverOptions = {
    storageKey: 'filters',
    saveEvent: 'input',
    debounceMs: '150',
    autosaveMs: false,
    noUseStorage: -1,
    resetMissing: true,
    writeEmpty: true,
    onLoadStorage: (values) => values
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
