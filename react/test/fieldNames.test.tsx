// @vitest-environment jsdom

import { act, cleanup, render, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, expect, it } from 'vitest'

import { readFormValuesFromUrlHash } from '../../core/urlHash'
import {
    type FormSaverValues,
    readStoredForm,
    serializeFormValuesToUrlHash,
    useFormSaver,
    useFormSaverDom,
    writeStoredForm
} from '../src/index'
import { installTestBrowserStorage } from './testStorage'

const storageKey = 'special'

beforeEach(() => {
    installTestBrowserStorage()
    window.history.replaceState(null, '', '/')
})

afterEach(cleanup)

it('merges and removes own fields without changing public prototypes', () => {
    const values = { ['__proto__']: ['first'], constructor: 'city', hasOwnProperty: false }
    const first = writeStoredForm<FormSaverValues>(storageKey, values)
    expect(Object.getPrototypeOf(first?.values ?? {})).toBe(Object.prototype)
    expect(first?.values).toStrictEqual(values)
    writeStoredForm<FormSaverValues>(storageKey, { city: 'Paris' })
    expect(readStoredForm(storageKey)?.values).toStrictEqual({ ...values, city: 'Paris' })
    writeStoredForm<FormSaverValues>(storageKey, { ['__proto__']: undefined })
    expect(readStoredForm(storageKey)?.values).toStrictEqual({
        constructor: 'city',
        hasOwnProperty: false,
        city: 'Paris'
    })
})

it('ignores inherited fields when merging and serializing a draft', () => {
    const values = Object.create({ inherited: 'skip' }) as FormSaverValues
    values.city = 'Paris'
    expect(writeStoredForm(storageKey, values)?.values).toStrictEqual({ city: 'Paris' })
    expect(serializeFormValuesToUrlHash(values)).toBe('#city=Paris')
})

it('reads special names from a hash with no template when unknown keys are enabled', () => {
    const values = readFormValuesFromUrlHash<FormSaverValues>(
        '#__proto__=a&__proto__=b&toString=t&constructor=c',
        {},
        true
    )
    expect(values).toStrictEqual({ ['__proto__']: ['a', 'b'], toString: 't', constructor: 'c' })
})

it('preserves controlled bindings, changes, resets and shared URL defaults', () => {
    writeStoredForm(storageKey, { city: 'Paris' })
    const { result } = renderHook(() => {
        const saver = useFormSaver<FormSaverValues>({ storageKey, urlHash: true })
        const text = saver.bind.text('__proto__')
        const check = saver.bind.checkbox('constructor')
        return { saver, text, check }
    })
    expect(result.current.text.value).toBe('')
    expect(result.current.check.checked).toBe(false)
    expect(result.current.saver.getValue('toString', 'fallback')).toBe('fallback')
    act(() => {
        result.current.saver.setValue('__proto__', 'Berlin')
    })
    act(() => {
        result.current.saver.setValue('constructor', true)
    })
    act(() => {
        result.current.saver.saveForm()
    })
    expect(result.current.text.value).toBe('Berlin')
    expect(result.current.check.checked).toBe(true)
    expect(readStoredForm(storageKey)?.values).toStrictEqual({
        city: 'Paris',
        ['__proto__']: 'Berlin',
        constructor: true
    })
    expect(window.location.hash).toBe('#__proto__=Berlin&constructor=1')
    act(() => {
        result.current.saver.resetValues()
    })
    expect(result.current.text.value).toBe('')
    expect(result.current.check.checked).toBe(false)
})

it('restores checkbox groups from storage alongside a partial React DOM hash', () => {
    writeStoredForm<FormSaverValues>(storageKey, { ['__proto__']: ['a'], toString: 'old' })
    window.history.replaceState(null, '', '/#toString=new')
    const { result } = renderHook(() => useFormSaverDom({ storageKey, urlHash: true }))
    render(
        <form ref={result.current.ref}>
            <input name="__proto__" type="checkbox" value="a" />
            <input name="__proto__" type="checkbox" value="b" />
            <input name="toString" />
        </form>
    )
    expect(result.current.getValues()).toStrictEqual({ ['__proto__']: ['a'], toString: 'new' })
    window.history.replaceState(null, '', '/')
    result.current.restoreUrlHashFromStorage()
    expect(window.location.hash).toBe('#__proto__=a&toString=new')
})
