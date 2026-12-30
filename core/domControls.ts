/**
 * Native DOM control helpers for the DOM-based FormSaver API.
 *
 * Read and restore native inputs, textareas and selects inside a DOM container.
 *
 * This module supports only standard named DOM controls: <input>, <select>, and
 * <textarea>. Hidden inputs, readonly inputs, and readonly textareas are skipped
 * by default, as are non-data input types such as 'file', 'image', 'button', 'reset',
 * and 'submit'. Password inputs are skipped unless includePasswords is enabled.
 */

import { getField, hasField, setField } from './fields.js'
import type { FormSaverValue, FormSaverValues, FormSaverValuesConstraint } from './types.js'

export const DEF_DOM_CONTROL_SELECTOR = 'input[name], textarea[name], select[name]'
const DEF_DOM_IGNORE_SELECTOR = '[data-form-saver-ignore], .no-save'

export interface DomControlOptions {
    /** Include password fields in saved values. Disabled by default for safety. */
    includePasswords?: boolean

    /** CSS selector used to discover native controls inside the root element. */
    controlSelector?: string

    /** CSS selector for controls or ancestors that must be ignored. */
    ignoreSelector?: string
}

export type SupportedControl = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement

export const isIgnoredControl = (target: EventTarget | null, selector?: string): boolean =>
    !!(target as Partial<Element> | null)?.closest?.(selector || DEF_DOM_IGNORE_SELECTOR)

// Index each radio group once. The flag distinguishes a literal "null" option
// from the legacy URL spelling for an unselected nullable field.
export function indexRadioGroups(controls: Iterable<HTMLElement>) {
    const groups = new Map<string, boolean>()
    for (const control of controls) {
        const input = control as HTMLInputElement
        if (input.type === 'radio') {
            groups.set(input.name, input.value === 'null' || !!groups.get(input.name))
        }
    }
    return groups
}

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
        if (hasField(values, key)) {
            if (filtered === values) {
                filtered = { ...values }
            }
            delete filtered[key]
        }
    }
    return filtered
}

// Legacy adapters may include named buttons, but never files or hidden input data.
export function isPersistableInput(
    input: HTMLInputElement | HTMLTextAreaElement,
    includePasswords?: boolean
) {
    const type = input.type
    return (
        !input.readOnly &&
        type !== 'file' &&
        type !== 'hidden' &&
        type !== 'image' &&
        (type !== 'password' || !!includePasswords)
    )
}

// Use the same eligibility rules for delegated events and complete form scans.
export const isDomControl = (
    ctrl: Element,
    options: DomControlOptions
): ctrl is SupportedControl => {
    const field = ctrl as SupportedControl
    if (!field.name || isIgnoredControl(field, options.ignoreSelector)) {
        return false
    }

    if (field.tagName === 'INPUT') {
        const input = field as HTMLInputElement
        const type = input.type
        return (
            isPersistableInput(input, options.includePasswords) &&
            type !== 'button' &&
            type !== 'reset' &&
            type !== 'submit'
        )
    }

    return (
        field.tagName === 'SELECT' ||
        (field.tagName === 'TEXTAREA' && !(field as HTMLTextAreaElement).readOnly)
    )
}

// Named form controls can shadow inherited DOM methods, even after initialization.
export function queryElements<T extends Element = HTMLElement>(root: Element, selector: string) {
    const prototype = Object.getPrototypeOf(root) as Element
    return prototype.querySelectorAll.call(root, selector) as NodeListOf<T>
}

export function containsField(root: HTMLElement, field: Element) {
    return window.Node.prototype.contains.call(root, field)
}

export const getDomFormControls = (
    root: HTMLElement,
    options: DomControlOptions = {}
): SupportedControl[] => {
    const elements = queryElements(root, options.controlSelector || DEF_DOM_CONTROL_SELECTOR)
    const result: SupportedControl[] = []

    for (let i = 0, len = elements.length; i < len; ++i) {
        const ctrl = elements[i]
        if (isDomControl(ctrl, options)) {
            result.push(ctrl)
        }
    }
    return result
}

export function isDisabledOption(option: HTMLOptionElement) {
    const parent = option.parentElement
    return (
        option.disabled ||
        (parent?.tagName === 'OPTGROUP' && (parent as HTMLOptGroupElement).disabled)
    )
}

// The last explicit selection wins, even when disabled. Only a dropdown
// implicitly selects the first enabled option when no default was specified.
function defaultSelectedIndex(select: HTMLSelectElement) {
    const options = select.options
    let first = -1
    for (let i = options.length - 1; i >= 0; --i) {
        const option = options[i]
        if (option.defaultSelected) {
            return i
        }
        if (!isDisabledOption(option)) {
            first = i
        }
    }
    return select.size > 1 ? -1 : first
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
                    let selected = getField(values, name)
                    if (!Array.isArray(selected)) {
                        selected = []
                        setField(values, name, selected)
                    }
                    if (isChecked) {
                        selected.push(input.value)
                    }
                } else {
                    setField(values, name, isChecked)
                }
            } else if (type === 'radio') {
                if (isChecked) {
                    setField(values, name, input.value)
                } else if (!hasField(values, name)) {
                    setField(values, name, null)
                }
            } else {
                setField(values, name, useDefaultValues ? input.defaultValue : input.value)
            }
        } else if (tag === 'TEXTAREA') {
            const textarea = ctrl as HTMLTextAreaElement
            setField(values, name, useDefaultValues ? textarea.defaultValue : textarea.value)
        } else if (tag === 'SELECT') {
            const select = ctrl as HTMLSelectElement
            if (!select.multiple) {
                if (useDefaultValues) {
                    const index = defaultSelectedIndex(select)
                    setField(values, name, index < 0 ? '' : select.options[index].value)
                } else {
                    setField(values, name, select.value)
                }
                continue
            }
            const selected: string[] = []
            const opts = select.options

            for (let j = 0; j < opts.length; ++j) {
                const opt = opts[j]
                const isSelected = useDefaultValues ? opt.defaultSelected : opt.selected

                if (isSelected) {
                    selected.push(opt.value)
                }
            }

            setField(values, name, selected)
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
            input.checked = value !== null && input.value === String(value)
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
        const val = getField(values, ctrl.name)
        // Only attempt restoration if a value exists in the data set.
        if (val !== undefined) {
            restoreControlValue(ctrl, val)
        }
    }
}

// Match the browser's reentrancy guard if an onReset handler calls either method.
const resetting = new WeakSet<HTMLElement>()

export function requestReset(root: HTMLElement, action: 'reset' | 'clear', partial = false) {
    if (!partial && !(root instanceof window.HTMLFormElement)) {
        return true
    }
    if (resetting.has(root)) {
        return false
    }
    resetting.add(root)
    try {
        // Named fields can shadow form methods. Dispatch without resetting excluded fields.
        const event = new window.CustomEvent('reset', {
            bubbles: true,
            cancelable: true,
            detail: { action }
        })
        return window.EventTarget.prototype.dispatchEvent.call(root, event)
    } finally {
        resetting.delete(root)
    }
}

export function resetManagedValues(root: HTMLElement, options: DomControlOptions, clear = false) {
    if (!requestReset(root, clear ? 'clear' : 'reset')) {
        return false
    }
    resetDomControls(root, options, clear)
    return true
}

export const resetDomFormValues = (root: HTMLElement, options: DomControlOptions = {}): void => {
    resetManagedValues(root, options)
}

// Only touch managed controls. Native form.reset() would also reset excluded fields.
export function resetControl(control: SupportedControl, clear: boolean) {
    if ('options' in control) {
        if (clear) {
            if (control.multiple) {
                control.selectedIndex = -1
            } else {
                // Choose an empty placeholder if present, otherwise leave no selection.
                control.value = ''
            }
            return
        }
        if (!control.multiple) {
            control.selectedIndex = defaultSelectedIndex(control)
            return
        }
        const options = control.options
        for (let i = 0; i < options.length; ++i) {
            const option = options[i]
            option.selected = option.defaultSelected
        }
    } else if (control.type === 'checkbox' || control.type === 'radio') {
        const input = control as HTMLInputElement
        input.checked = !clear && input.defaultChecked
    } else {
        control.value = clear ? '' : control.defaultValue
    }
}

export function resetDomControls(root: HTMLElement, options: DomControlOptions, clear = false) {
    const controls = getDomFormControls(root, options)
    for (let i = 0; i < controls.length; ++i) {
        resetControl(controls[i], clear)
    }
}
