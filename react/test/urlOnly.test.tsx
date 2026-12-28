// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { FormSaverScope, useFormSaver, useFormSaverDom } from '../src/index'

const blocked = vi.fn((): never => {
    throw new Error('Unexpected Web Storage access')
})

const unload = (): void => {
    act(() => {
        window.dispatchEvent(new Event('beforeunload'))
    })
}

beforeEach(() => {
    window.history.replaceState(null, '', '/')
    blocked.mockClear()
    vi.spyOn(window, 'localStorage', 'get').mockImplementation(blocked)
    vi.spyOn(window, 'sessionStorage', 'get').mockImplementation(blocked)
})

afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
    vi.useRealTimers()
    expect(blocked).not.toHaveBeenCalled()
})

describe('URL-only persistence', () => {
    it('restores a shared link, reports changed saves and clears only the form tail', () => {
        window.location.hash = '#map&q=C%2B%2B&tags=x,y&active=0'
        const onSave = vi.fn()
        const { result } = renderHook(() =>
            useFormSaver({
                storage: false,
                urlHash: { keepFirstHashPart: true },
                initialValues: { q: '', tags: [] as string[], active: true },
                debounceMs: 0,
                onSave
            })
        )
        expect(result.current.values).toEqual({ q: 'C++', tags: ['x', 'y'], active: false })
        expect(onSave).not.toHaveBeenCalled()
        act(() => result.current.setValues({ q: 'a&b', active: true }))
        expect(window.location.hash).toBe('#map&q=a%26b&tags=x,y')
        act(() => result.current.saveForm())
        expect(onSave).toHaveBeenCalledTimes(1)
        expect(result.current.lastSavedAt).toEqual(expect.any(Number))
        expect(onSave).toHaveBeenCalledWith(
            result.current.values,
            expect.objectContaining({ savedAt: result.current.lastSavedAt })
        )
        result.current.clearStoredValues()
        expect(result.current.restoreUrlHashFromStorage()).toBeNull()
        expect(window.location.hash).toContain('q=a%26b')
        act(() => result.current.clearUrlHashValues())
        unload()
        expect(window.location.hash).toBe('#map')
    })

    it('keeps the empty map slot and cancels a queued edit when clearing', () => {
        vi.useFakeTimers()
        const { result } = renderHook(() =>
            useFormSaver({
                storage: false,
                storageKey: 'ignored',
                urlHash: { keepFirstHashPart: true },
                initialValues: { q: '' },
                debounceMs: 100
            })
        )
        act(() => result.current.setValue('q', 'one'))
        act(() => {
            vi.advanceTimersByTime(100)
        })
        expect(window.location.hash).toBe('#&q=one')
        act(() => result.current.setValue('q', 'two'))
        act(() => result.current.clearUrlHashValues())
        act(() => {
            vi.advanceTimersByTime(100)
        })
        unload()
        expect(window.location.hash).toBe('')
    })

    it('keeps controlled text local until blur or a pending unload', () => {
        const Search = () => {
            const form = useFormSaver({ storage: false, urlHash: true, initialValues: { q: '' } })
            return <input {...form.bind.text('q')} />
        }
        const view = render(<Search />)
        const input = view.getByRole('textbox')
        fireEvent.change(input, { target: { value: 'first' } })
        expect(window.location.hash).toBe('')
        fireEvent.blur(input)
        expect(window.location.hash).toBe('#q=first')
        fireEvent.change(input, { target: { value: 'second' } })
        unload()
        expect(window.location.hash).toBe('#q=second')
    })

    it('uses DOM defaults, handles explicit saves and never falls back to a draft', () => {
        window.location.hash = '#map&q=Paris'
        const { result } = renderHook(() =>
            useFormSaverDom({
                storage: false,
                urlHash: { keepFirstHashPart: true }
            })
        )
        const view = render(
            <form ref={result.current.ref}>
                <input name="q" />
                <input type="checkbox" name="active" defaultChecked />
            </form>
        )
        expect(result.current.getValues()).toEqual({ q: 'Paris', active: true })
        fireEvent.input(view.getByRole('textbox'), { target: { value: 'Berlin' } })
        act(() => {
            result.current.saveForm()
        })
        expect(window.location.hash).toBe('#map&q=Berlin')
        result.current.clearStoredValues()
        expect(result.current.restoreUrlHashFromStorage()).toBeNull()
        expect(window.location.hash).toBe('#map&q=Berlin')
        window.history.replaceState(null, '', '/#map&q=Rome')
        act(() => {
            result.current.loadForm()
        })
        expect(result.current.getValues().q).toBe('Rome')
        fireEvent.input(view.getByRole('textbox'), { target: { value: 'pending' } })
        act(() => result.current.clearUrlHashValues())
        unload()
        expect(window.location.hash).toBe('#map')
    })

    it('passes autosaveMs through FormSaverScope to URL-only forms', () => {
        vi.useFakeTimers()
        const view = render(
            <FormSaverScope storage={false} urlHash autosaveMs={500}>
                <input name="q" />
            </FormSaverScope>
        )
        const input = view.getByRole('textbox')
        input.focus()
        fireEvent.input(input, { target: { value: 'draft' } })
        act(() => {
            vi.advanceTimersByTime(499)
        })
        expect(window.location.hash).toBe('')
        act(() => {
            vi.advanceTimersByTime(1)
        })
        expect(window.location.hash).toBe('#q=draft')
    })

    it('flushes a focused scope on unload and restores the resulting link', () => {
        const scope = (
            <FormSaverScope asChild storage={false} urlHash>
                <form>
                    <input name="q" />
                </form>
            </FormSaverScope>
        )
        const view = render(scope)
        const input = view.getByRole('textbox')
        input.focus()
        fireEvent.input(input, { target: { value: 'draft' } })
        expect(window.location.hash).toBe('')
        unload()
        expect(window.location.hash).toBe('#q=draft')
        view.unmount()
        expect(render(scope).getByRole('textbox')).toHaveProperty('value', 'draft')
    })

    it.each([
        ['#map&city=Paris', ''],
        ['#map&country=0&city=Paris', 'Paris']
    ])('checks the required parameter without accessing storage for %s', (hash, city) => {
        window.location.hash = hash
        const { result } = renderHook(() =>
            useFormSaver({
                storage: false,
                urlHash: { keyField: 'country', keepFirstHashPart: true },
                initialValues: { country: '', city: '' }
            })
        )
        expect(result.current.values.city).toBe(city)
        expect(window.location.hash).toBe(city ? hash : '#map')
    })

    it('requires opt-in before exposing any values in a link', () => {
        window.location.hash = '#q=public'
        const { result } = renderHook(() =>
            useFormSaver({ storage: false, initialValues: { q: '' } })
        )
        expect(result.current.values.q).toBe('')
        act(() => result.current.setValue('q', 'private'))
        act(() => result.current.saveForm())
        act(() => result.current.clearUrlHashValues())
        unload()
        expect(result.current.values.q).toBe('private')
        expect(window.location.hash).toBe('#q=public')
    })
})
