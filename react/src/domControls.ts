/**
 * Native DOM control helpers for the DOM-based FormSaver API.
 *
 * These functions intentionally work with real browser controls rather than
 * React state. They are used by useFormSaverDom and are best suited for
 * uncontrolled native inputs, textareas, and selects.
 *
 * The DOM hook supports only standard named DOM controls: <input>, <select>, and
 * <textarea>. Hidden inputs, readonly inputs, and readonly textareas are skipped
 * by default, as are non-data input types such as 'file', 'image', 'button', 'reset',
 * and 'submit'. Password inputs are skipped unless includePasswords is enabled.
 * For custom React controls or UI-library widgets, use the typed bind helpers
 * from useFormSaver.ts instead; see the README examples.
 */

import type { FormSaverValue, FormSaverValues, FormSaverValuesConstraint } from './types.js'

const DEF_DOM_CONTROL_SELECTOR = 'input[name], textarea[name], select[name]'
const DEF_DOM_IGNORE_SELECTOR = '[data-form-saver-ignore], .no-save'

export interface DomControlOptions {
    /** Include password fields in saved values. Disabled by default for safety. */
    includePasswords?: boolean

    /** CSS selector used to discover native controls inside the root element. */
    controlSelector?: string

    /** CSS selector for controls or ancestors that must be ignored. */
    ignoreSelector?: string
}

type SupportedControl = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement

const hasOwnValue = (values: FormSaverValues, name: string): boolean =>
    Object.prototype.hasOwnProperty.call(values, name)

export const isIgnoredControl = (target: EventTarget | null, selector?: string): boolean =>
    !!(target as Partial<Element> | null)?.closest?.(selector || DEF_DOM_IGNORE_SELECTOR)

export function* ignoredFieldNames(controls: Iterable<Element>): Generator<string> {
    for (const control of controls) {
        const name = control.getAttribute('name')
        if (name && control.closest('.no-save')) {
            yield name
        }
    }
}

// A shared draft can still contain fields excluded by the current form.
export const withoutIgnoredFields = <T extends FormSaverValuesConstraint<T>>(
    values: Partial<T>,
    controls: Iterable<Element>
): Partial<T> => {
    let filtered = values
    for (const name of ignoredFieldNames(controls)) {
        const key = name as keyof T
        if (key in values) {
            if (filtered === values) {
                filtered = { ...values }
            }
            delete filtered[key]
        }
    }
    return filtered
}

export const getDomFormControls = (
    root: HTMLElement,
    options: DomControlOptions = {}
): SupportedControl[] => {
    const controlSelector = options.controlSelector || DEF_DOM_CONTROL_SELECTOR
    const elements = root.querySelectorAll(controlSelector)
    const result: SupportedControl[] = []
    const len = elements.length

    for (let i = 0; i < len; ++i) {
        const ctrl = elements[i] as SupportedControl
        const name = ctrl.name

        if (
            // Nameless elements are invalid for our purposes.
            name &&
            !isIgnoredControl(ctrl, options.ignoreSelector)
        ) {
            const tag = ctrl.tagName
            if (tag === 'INPUT') {
                const input = ctrl as HTMLInputElement
                const type = input.type // Browser already returns normalized lowercase type.

                if (
                    // Readonly fields are intentionally skipped by default to match the original jQuery plugin behavior.
                    !input.readOnly &&
                    // Don't save values for these input types, which are either non-data, hidden service state, or potentially sensitive. This also helps avoid accidentally saving large data blobs from file inputs.
                    type !== 'button' &&
                    type !== 'file' &&
                    type !== 'hidden' &&
                    type !== 'image' &&
                    type !== 'reset' &&
                    type !== 'submit' &&
                    // We don't want to store entered passwords either, but maybe there can be some exceptions for non-sensitive data, so we allow including them via options.
                    (type !== 'password' || options.includePasswords)
                ) {
                    result.push(input)
                }
            } else if (
                tag === 'SELECT' ||
                (tag === 'TEXTAREA' && !(ctrl as HTMLTextAreaElement).readOnly)
            ) {
                result.push(ctrl)
            }
        }
    }

    return result
}

const collectDomControlValues = (
    root: HTMLElement,
    options: DomControlOptions,
    useDefaultValues: boolean
): FormSaverValues => {
    const controls = getDomFormControls(root, options)
    const values: FormSaverValues = {}
    const checkboxCounts: Record<string, number> = Object.create(null) as Record<string, number>

    // Checkbox values need one cheap pre-pass: a single checkbox is boolean,
    // while multiple checkboxes with the same name are stored as an array of
    // checked option values.
    for (let i = 0; i < controls.length; ++i) {
        const ctrl = controls[i]
        if (ctrl.tagName === 'INPUT' && (ctrl as HTMLInputElement).type === 'checkbox') {
            const name = ctrl.name
            checkboxCounts[name] = (checkboxCounts[name] || 0) + 1
        }
    }

    for (let i = 0; i < controls.length; ++i) {
        const ctrl = controls[i]
        const name = ctrl.name
        const tag = ctrl.tagName

        if (tag === 'INPUT') {
            const input = ctrl as HTMLInputElement
            const type = input.type
            const isChecked = useDefaultValues ? input.defaultChecked : input.checked

            if (type === 'checkbox') {
                if (checkboxCounts[name] > 1) {
                    let selected = hasOwnValue(values, name) ? values[name] : undefined
                    if (!Array.isArray(selected)) {
                        selected = []
                        values[name] = selected
                    }
                    if (isChecked) {
                        selected.push(input.value)
                    }
                } else {
                    values[name] = isChecked
                }
            } else if (type === 'radio') {
                if (isChecked) {
                    values[name] = input.value
                } else if (!hasOwnValue(values, name)) {
                    values[name] = null
                }
            } else {
                values[name] = useDefaultValues ? input.defaultValue : input.value
            }
        } else if (tag === 'TEXTAREA') {
            const textarea = ctrl as HTMLTextAreaElement
            values[name] = useDefaultValues ? textarea.defaultValue : textarea.value
        } else if (tag === 'SELECT') {
            const select = ctrl as HTMLSelectElement
            const selected: string[] = []
            const opts = select.options

            for (let j = 0; j < opts.length; ++j) {
                const opt = opts[j]
                const isSelected = useDefaultValues ? opt.defaultSelected : opt.selected

                if (isSelected) {
                    selected.push(opt.value)
                }
            }

            if (select.multiple) {
                values[name] = selected
            } else if (selected.length) {
                values[name] = selected[selected.length - 1]
            } else {
                values[name] = opts.length ? opts[0].value : ''
            }
        }
    }

    return values
}

export const collectDomFormValues = (
    root: HTMLElement,
    options: DomControlOptions = {}
): FormSaverValues => collectDomControlValues(root, options, false)

export const collectDomFormDefaultValues = (
    root: HTMLElement,
    options: DomControlOptions = {}
): FormSaverValues => collectDomControlValues(root, options, true)

const restoreControlValue = (control: SupportedControl, value: FormSaverValue): void => {
    const tag = control.tagName
    if (tag === 'INPUT') {
        const input = control as HTMLInputElement
        const type = input.type
        if (type === 'checkbox') {
            if (Array.isArray(value)) {
                input.checked = value.indexOf(input.value) !== -1
            } else {
                input.checked = Boolean(value)
            }
        } else if (type === 'radio') {
            input.checked = input.value === String(value)
        } else {
            input.value = value === null ? '' : String(value)
        }
    } else if (tag === 'TEXTAREA') {
        ;(control as HTMLTextAreaElement).value = value === null ? '' : String(value)
    } else if (tag === 'SELECT') {
        const select = control as HTMLSelectElement
        if (select.multiple && Array.isArray(value)) {
            const opts = select.options
            const vLen = value.length
            for (let i = 0; i < opts.length; ++i) {
                const opt = opts[i]
                let isSelected = false
                for (let j = 0; j < vLen; ++j) {
                    if (opt.value === String(value[j])) {
                        isSelected = true
                        break
                    }
                }
                opt.selected = isSelected
            }
        } else {
            select.value = value === null ? '' : String(value)
        }
    }
}

export const restoreDomFormValues = (
    root: HTMLElement,
    values: FormSaverValues,
    options: DomControlOptions = {}
): void => {
    const controls = getDomFormControls(root, options)
    for (let i = 0; i < controls.length; ++i) {
        const ctrl = controls[i]
        const val = values[ctrl.name]
        // Only attempt restoration if a value exists in the data set.
        if (val !== undefined) {
            restoreControlValue(ctrl, val)
        }
    }
}

export const resetDomFormValues = (root: HTMLElement, options: DomControlOptions = {}): void => {
    if (root instanceof HTMLFormElement) {
        root.reset()
        return
    }

    const controls = getDomFormControls(root, options)
    for (let i = 0; i < controls.length; ++i) {
        const ctrl = controls[i]
        const tag = ctrl.tagName

        if (tag === 'INPUT') {
            const input = ctrl as HTMLInputElement
            const type = input.type
            if (type === 'checkbox' || type === 'radio') {
                input.checked = input.defaultChecked
            } else {
                input.value = input.defaultValue
            }
        } else if (tag === 'TEXTAREA') {
            ;(ctrl as HTMLTextAreaElement).value = (ctrl as HTMLTextAreaElement).defaultValue
        } else if (tag === 'SELECT') {
            const select = ctrl as HTMLSelectElement
            const opts = select.options
            let hasDefault = false
            for (let j = 0; j < opts.length; ++j) {
                const opt = opts[j]
                opt.selected = opt.defaultSelected
                if (opt.defaultSelected) hasDefault = true
            }
            if (!select.multiple && !hasDefault && opts.length > 0) {
                opts[0].selected = true
            }
        }
    }
}
