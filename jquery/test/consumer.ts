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
    .clearValues()
    .resetValues()
    .saveForm()

const preview: string | undefined = window.saveForm(filters, { storage: false })
const timestamp: number | false = loadForm(filters[0], options)
clearStorageKeys(['filters'], 'session')
window.removeStoredJsonKeys('filters', 'city')

// @ts-expect-error unsupported event names should not silently pass
filters.initFormSaver({ storageKey: 'filters', saveEvent: 'click' })

// @ts-expect-error a stored draft needs an explicit key
filters.initFormSaver({ storage: 'local' })
// @ts-expect-error the string shorthand has been removed
filters.initFormSaver('filters')
// @ts-expect-error positional flags are no longer supported
window.saveForm(filters, options, true)
// @ts-expect-error use storage: false
window.loadForm(filters, { storageKey: 'filters', noUseStorage: 1 })

// @ts-expect-error keyField must name the required parameter
filters.initFormSaver({ storage: false, urlHash: { keyField: true } })
