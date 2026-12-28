// @vitest-environment jsdom

import { cleanup, fireEvent, render, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { FormSaverScope, readStoredForm, useFormSaver, writeStoredForm } from '../src/index'
import { installTestBrowserStorage } from './testStorage'

const storageKey = 'filters'
const draft = { country: 'Germany', city: 'Berlin' }
const initialValues = { country: '', city: '' }
const urlHash = { keyField: 'country', keepFirstHashPart: true, restoreMode: 'replace' } as const
const options = { storageKey, initialValues, urlHash, debounceMs: 0 }

beforeEach(() => {
    installTestBrowserStorage()
    window.history.replaceState(null, '', '/')
})

afterEach(() => {
    cleanup()
    Reflect.deleteProperty(window.performance, 'getEntriesByType')
})

describe('urlHash.restore', () => {
    const cases = [
        { urlHash: false, city: 'Berlin', hash: '#city=Paris' },
        { urlHash: true, city: 'Paris', hash: '#country=Germany&city=Paris' },
        { urlHash: {}, city: 'Paris', hash: '#country=Germany&city=Paris' },
        { urlHash: { restore: true }, city: 'Paris', hash: '#country=Germany&city=Paris' },
        { urlHash: { restore: false }, city: 'Berlin', hash: '#country=Germany&city=Berlin' }
    ]

    beforeEach(() => {
        writeStoredForm(storageKey, draft)
        window.history.replaceState(null, '', '/#city=Paris')
    })

    it.each(cases)('controlled form with $urlHash', ({ urlHash, city, hash }) => {
        const { result } = renderHook(() => useFormSaver({ ...options, urlHash }))
        expect(result.current.values.city).toBe(city)
        expect(window.location.hash).toBe(hash)
        expect(readStoredForm(storageKey)?.values.city).toBe(city)
    })

    it.each(cases)('DOM scope with $urlHash', ({ urlHash, city, hash }) => {
        const view = render(
            <FormSaverScope storageKey={storageKey} urlHash={urlHash}>
                <input name="country" />
                <input name="city" aria-label="city" />
            </FormSaverScope>
        )
        expect(view.getByLabelText('city')).toHaveProperty('value', city)
        expect(window.location.hash).toBe(hash)
        expect(readStoredForm(storageKey)?.values.city).toBe(city)
    })
})

describe('urlHash.keyField', () => {
    it.each([
        '#map&city=Paris',
        '#map&country=&city=Paris',
        '#country=France&city=Paris',
        '#&country=France&country=&city=Paris'
    ])('rejects the whole incomplete link %s and preserves the map slot', (hash) => {
        writeStoredForm(storageKey, draft)
        window.location.hash = hash
        const { result } = renderHook(() => useFormSaver(options))
        expect(result.current.values).toEqual(draft)
        expect(readStoredForm(storageKey)?.values).toEqual(draft)
        expect(window.location.hash).toBe(hash.split('&')[0] + '&country=Germany&city=Berlin')
    })

    it.each(['France', '0'])('accepts %s without borrowing an omitted city', (country) => {
        writeStoredForm(storageKey, draft)
        window.location.hash = '#map&%63ountry=' + country
        const { result } = renderHook(() => useFormSaver(options))
        expect(result.current.values).toEqual({ country, city: '' })
        expect(readStoredForm(storageKey)?.values).toEqual({ country, city: '' })
    })

    it('keeps the defaults if no draft exists and the key is absent', () => {
        window.location.hash = '#map&city=Paris'
        const { result } = renderHook(() => useFormSaver(options))
        expect(result.current.values).toEqual(initialValues)
        expect(window.location.hash).toBe('#map')
        expect(readStoredForm(storageKey)).toBeNull()
    })

    it('accepts a partial link by default', () => {
        writeStoredForm(storageKey, draft)
        window.location.hash = '#city=Paris'
        const { result } = renderHook(() => useFormSaver({ ...options, urlHash: true }))
        expect(result.current.values).toEqual({ country: 'Germany', city: 'Paris' })
    })

    it.each([
        ['#map&city=Paris', 'Germany', 'Berlin'],
        ['#map&country=&city=Paris', 'Germany', 'Berlin'],
        ['#map&country=France', 'France', ''],
        ['#map&country=0', '0', '']
    ])('selects a single source in a DOM scope for %s', (hash, country, city) => {
        writeStoredForm(storageKey, draft, { storage: 'sessionStorage' })
        window.location.hash = hash
        const view = render(
            <FormSaverScope storageKey={storageKey} storage="sessionStorage" urlHash={urlHash}>
                <input name="country" aria-label="country" />
                <input name="city" aria-label="city" />
            </FormSaverScope>
        )
        expect(view.getByLabelText('country')).toHaveProperty('value', country)
        expect(view.getByLabelText('city')).toHaveProperty('value', city)
        expect(window.location.hash).toMatch(/^#map&country=/)
        expect(readStoredForm(storageKey, { storage: 'sessionStorage' })?.values).toEqual({
            country,
            city
        })
    })

    it.each([
        ['reload', 'France', 'Spain'],
        ['navigate', 'Italy', 'Italy'],
        ['navigate', '', 'Spain']
    ])('handles a focused edit on %s with incoming country "%s"', (type, country, expected) => {
        const Filters = () => {
            const form = useFormSaver(options)
            return <input {...form.bind.text('country')} />
        }
        window.location.hash = '#map&country=France'
        const first = render(<Filters />)
        const input = first.getByRole('textbox')
        input.focus()
        fireEvent.change(input, { target: { value: 'Spain' } })
        window.dispatchEvent(new Event('beforeunload'))
        first.unmount()
        window.location.hash = '#map&country=' + country
        Object.assign(window.performance, { getEntriesByType: () => [{ type }] })
        const next = render(<Filters />)
        expect(next.getByRole('textbox')).toHaveProperty('value', expected)
        expect(window.location.hash).toBe('#map&country=' + expected)
    })
})
