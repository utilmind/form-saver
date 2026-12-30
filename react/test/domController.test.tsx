// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, renderHook } from '@testing-library/react'
import { createRef, StrictMode } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import {
    collectDomFormDefaultValues,
    FormSaverScope,
    type FormSaverValues,
    readStoredForm,
    useFormSaver,
    useFormSaverDom,
    type UseFormSaverDomResult,
    writeStoredForm
} from '../src/index'
import { installTestBrowserStorage } from './testStorage'

const storageKey = 'controller'

beforeEach(() => {
    installTestBrowserStorage()
    window.history.replaceState(null, '', '/')
    vi.useFakeTimers()
})

afterEach(() => {
    cleanup()
    vi.useRealTimers()
})

it('saves focused edits and detaches when fields shadow form methods', () => {
    const { result } = renderHook(() => useFormSaverDom({ storageKey, urlHash: true }))
    const form = document.createElement('form')
    document.body.appendChild(form)
    try {
        for (const name of [
            'querySelectorAll',
            'addEventListener',
            'removeEventListener',
            'contains'
        ]) {
            const input = document.createElement('input')
            input.name = name
            form.appendChild(input)
            Object.defineProperty(form, name, { value: input })
        }
        act(() => {
            result.current.ref(form)
        })
        const field = form.elements[0] as HTMLInputElement
        field.focus()
        fireEvent.input(field, { target: { value: 'Rome' } })
        window.dispatchEvent(new Event('beforeunload'))
        expect(readStoredForm(storageKey)?.values.querySelectorAll).toBe('Rome')
        act(() => {
            result.current.ref(null)
        })
    } finally {
        form.remove()
    }
})

it('keeps the edit deadline across renders and invokes the latest callbacks exactly once', () => {
    const oldSave = vi.fn()
    const newSave = vi.fn()
    const { result, rerender } = renderHook(
        ({ onSave, suffix }) =>
            useFormSaverDom({
                storageKey,
                urlHash: { keepPrefix: true },
                saveEvent: 'input',
                debounceMs: 100,
                onSave,
                mapBeforeSave: (values) => ({ ...values, city: String(values.city) + suffix })
            }),
        { initialProps: { onSave: oldSave, suffix: 'a' }, wrapper: StrictMode }
    )
    const view = render(
        <form ref={result.current.ref}>
            <input name="city" />
        </form>
    )
    const city = view.getByRole('textbox')
    fireEvent.input(city, { target: { value: 'Bonn' } })
    act(() => {
        vi.advanceTimersByTime(60)
    })
    rerender({ onSave: newSave, suffix: 'b' })
    act(() => {
        vi.advanceTimersByTime(40)
    })
    expect(oldSave).not.toHaveBeenCalled()
    expect(newSave).toHaveBeenCalledTimes(1)
    expect(window.location.hash).toBe('#&city=Bonnb')
    expect(result.current.lastSavedAt).toBe(readStoredForm(storageKey)?.meta.savedAt)
})

it('unsubscribes timers, navigation and unload on root replacement, disable and unmount', () => {
    const onSave = vi.fn()
    const { result, rerender, unmount } = renderHook(
        (enabled: boolean) => useFormSaverDom({ storageKey, enabled, urlHash: true, onSave }),
        { initialProps: true }
    )
    const first = document.createElement('form')
    const second = document.createElement('form')
    first.innerHTML = '<input name="city">'
    second.innerHTML = first.innerHTML
    const old = first.elements[0]
    const current = second.elements[0]
    act(() => result.current.ref(first))
    fireEvent.change(old, { target: { value: 'old' } })
    act(() => result.current.ref(second))
    fireEvent.change(old)
    fireEvent.change(current, { target: { value: 'disabled' } })
    rerender(false)
    fireEvent.change(current)
    act(() => {
        vi.advanceTimersByTime(500)
    })
    expect(onSave).not.toHaveBeenCalled()
    rerender(true)
    fireEvent.change(current, { target: { value: 'pending' } })
    unmount()
    window.history.replaceState(null, '', '/#city=Berlin')
    window.dispatchEvent(new HashChangeEvent('hashchange'))
    window.dispatchEvent(new Event('beforeunload'))
    vi.runAllTimers()
    expect(onSave).not.toHaveBeenCalled()
    expect(readStoredForm(storageKey)).toBeNull()
    expect(first.elements[0]).toHaveProperty('value', 'old')
    expect(current).toHaveProperty('value', 'pending')
})

it('preserves manual restore, transformation vetoes, native reset and error handling', () => {
    writeStoredForm(storageKey, { city: 'Berlin' })
    const onRestore = vi.fn()
    const onError = vi.fn()
    const { result, rerender } = renderHook(
        (allow: boolean) =>
            useFormSaverDom({
                storageKey,
                restoreOnInit: false,
                onRestore,
                onError,
                mapAfterLoad: (values) =>
                    allow ? { city: String(values.city).toUpperCase() } : null,
                mapBeforeSave: () => {
                    throw new Error('rejected')
                }
            }),
        { initialProps: false }
    )
    const view = render(
        <form ref={result.current.ref}>
            <input name="city" defaultValue="Paris" />
        </form>
    )
    expect(result.current.hasRestored).toBe(true)
    expect(result.current.loadForm()).toBeNull()
    expect(onRestore).not.toHaveBeenCalled()
    rerender(true)
    expect(result.current.getValues().city).toBe('Paris')
    act(() => {
        result.current.loadForm()
    })
    expect(result.current.getValues().city).toBe('BERLIN')
    expect(onRestore).toHaveBeenCalledTimes(1)
    expect(result.current.restoredAt).toBe(readStoredForm(storageKey)?.meta.savedAt)
    const onReset = vi.fn()
    view.container.addEventListener('reset', onReset)
    act(() => {
        expect(result.current.resetValues()).toBeNull()
    })
    expect(onReset).toHaveBeenCalledTimes(1)
    expect(result.current.getValues().city).toBe('Paris')
    expect(onError).toHaveBeenCalledWith(expect.objectContaining({ message: 'rejected' }))
    expect(readStoredForm<FormSaverValues>(storageKey)?.values.city).toBe('Berlin')
})

it('uses a single draft read per DOM save and skips unchanged writes', () => {
    writeStoredForm(storageKey, { other: true })
    const onSave = vi.fn()
    const { result } = renderHook(() => useFormSaverDom({ storageKey, onSave, debounceMs: 0 }))
    const view = render(
        <form ref={result.current.ref}>
            <input name="city" />
        </form>
    )
    const reads = vi.spyOn(window.localStorage, 'getItem')
    const writes = vi.spyOn(window.localStorage, 'setItem')
    fireEvent.change(view.getByRole('textbox'), { target: { value: 'Riga' } })
    expect(reads).toHaveBeenCalledTimes(1)
    act(() => {
        expect(result.current.saveForm()?.values).toEqual({ city: 'Riga', other: true })
    })
    expect(reads).toHaveBeenCalledTimes(2)
    expect(writes).toHaveBeenCalledTimes(1)
    expect(onSave).toHaveBeenCalledTimes(1)
})

it('shares the single-read merge with controlled forms', () => {
    writeStoredForm(storageKey, { other: true })
    const { result } = renderHook(() =>
        useFormSaver({ storageKey, initialValues: { city: '' }, debounceMs: 0 })
    )
    const reads = vi.spyOn(window.localStorage, 'getItem')
    act(() => result.current.setValue('city', 'Riga'))
    expect(reads).toHaveBeenCalledTimes(1)
    expect(readStoredForm(storageKey)?.values).toEqual({ other: true, city: 'Riga' })
})

it('does not retry an unchanged URL-only save on unload', () => {
    const mapBeforeSave = vi.fn((values: FormSaverValues) => values)
    const { result } = renderHook(() =>
        useFormSaverDom({ storage: false, urlHash: true, debounceMs: 0, mapBeforeSave })
    )
    const view = render(
        <form ref={result.current.ref}>
            <input name="city" />
        </form>
    )
    const city = view.getByRole('textbox')
    fireEvent.change(city, { target: { value: 'Riga' } })
    expect(window.location.hash).toBe('#city=Riga')
    mapBeforeSave.mockClear()
    fireEvent.change(city)
    window.dispatchEvent(new Event('beforeunload'))
    expect(mapBeforeSave).toHaveBeenCalledTimes(1)
})

it('leaves drafts and links untouched when initial restoration is disabled in both hooks', () => {
    writeStoredForm(storageKey, { city: 'Berlin' })
    window.history.replaceState(null, '', '#city=Paris')
    const options = { storageKey, restoreOnInit: false, urlHash: true }
    const controlled = renderHook(() =>
        useFormSaver({ ...options, initialValues: { city: 'Rome' } })
    )
    const dom = renderHook(() => useFormSaverDom(options))
    render(
        <form ref={dom.result.current.ref}>
            <input name="city" defaultValue="Rome" />
        </form>
    )
    act(() => {
        vi.advanceTimersByTime(500)
    })
    expect(controlled.result.current.values.city).toBe('Rome')
    expect(dom.result.current.getValues().city).toBe('Rome')
    expect(window.location.hash).toBe('#city=Paris')
    expect(readStoredForm(storageKey)?.values.city).toBe('Berlin')
    act(() => {
        window.history.replaceState(null, '', '#city=Kyiv')
        window.dispatchEvent(new Event('hashchange'))
    })
    expect(controlled.result.current.values.city).toBe('Kyiv')
    expect(dom.result.current.getValues().city).toBe('Kyiv')
})

it('lets React cancel a clear without suppressing the next clear or reset', () => {
    const onSave = vi.fn()
    const actions: string[] = []
    const onReset = (event: React.FormEvent<HTMLFormElement>) => {
        actions.push((event.nativeEvent as CustomEvent<{ action: string }>).detail.action)
        if (actions.length === 1) {
            event.preventDefault()
        }
    }
    const { result } = renderHook(() =>
        useFormSaverDom<HTMLFormElement>({
            storageKey,
            onSave,
            saveEvent: 'input',
            urlHash: { writeEmpty: true }
        })
    )
    expect(result.current.clearValues()).toBeNull()
    const view = render(
        <form ref={result.current.ref} onReset={onReset}>
            <input name="reset" defaultValue="Paris" />
            <input name="flag" type="checkbox" defaultChecked />
            <input name="mode" type="radio" value="x" defaultChecked />
            <select name="color" defaultValue="Blue">
                <option>Red</option>
                <option>Blue</option>
            </select>
            <div className="no-save">
                <input name="private" defaultValue="keep" />
            </div>
        </form>
    )
    act(() => {
        expect(result.current.clearValues()).toBeNull()
    })
    expect(result.current.getValues().reset).toBe('Paris')
    expect(onSave).not.toHaveBeenCalled()
    expect(readStoredForm(storageKey)).toBeNull()
    fireEvent.input(view.getByDisplayValue('Paris'), { target: { value: 'Berlin' } })
    const empty = { reset: '', flag: false, mode: null, color: '' }
    act(() => {
        expect(result.current.clearValues()?.values).toEqual(empty)
        vi.advanceTimersByTime(31000)
    })
    expect(actions).toEqual(['clear', 'clear'])
    expect(onSave).toHaveBeenCalledTimes(1)
    expect(readStoredForm(storageKey)?.values).toEqual(empty)
    expect(window.location.hash).toContain('reset=')
    expect(window.location.hash).toContain('flag=0')
    expect(view.getByDisplayValue('keep')).toBeTruthy()
    act(() => {
        result.current.resetValues()
    })
    expect(actions).toEqual(['clear', 'clear', 'reset'])
    expect(result.current.getValues()).toEqual({
        reset: 'Paris',
        flag: true,
        mode: 'x',
        color: 'Blue'
    })
})

it('exposes scoped actions without taking over the child ref', () => {
    const actions = createRef<Pick<UseFormSaverDomResult, 'resetValues' | 'clearValues'>>()
    const element = createRef<HTMLDivElement>()
    const view = render(
        <FormSaverScope storageKey={storageKey} actionsRef={actions} asChild>
            <div ref={element}>
                <input name="city" defaultValue="Paris" />
            </div>
        </FormSaverScope>
    )
    const city = view.getByRole('textbox') as HTMLInputElement
    const onReset = vi.fn()
    view.container.addEventListener('reset', onReset)
    expect(element.current?.contains(city)).toBe(true)
    act(() => {
        actions.current?.clearValues()
    })
    expect(city.value).toBe('')
    expect(readStoredForm(storageKey)?.values.city).toBe('')
    act(() => {
        actions.current?.resetValues()
    })
    expect(city.value).toBe('Paris')
    expect(onReset).not.toHaveBeenCalled()
    view.unmount()
    expect(actions.current).toBeNull()
})

it('uses the same single-select defaults for a DOM container and its saved draft', () => {
    const root = document.createElement('div')
    root.innerHTML = `
        <select name="city"><option disabled>Choose</option><option>Paris</option></select>
        <select name="zone"><optgroup disabled><option>West</option></optgroup><option>East</option></select>
        <select name="list" size="3"><option>A</option><option>B</option></select>
        <select name="locked"><option disabled>X</option></select>
        <select name="explicit" size="3"><option>A</option><option selected disabled>B</option></select>
    `
    const { result } = renderHook(() =>
        useFormSaverDom<HTMLDivElement>({ storageKey, restoreOnInit: false })
    )
    act(() => result.current.ref(root))
    act(() => {
        result.current.clearValues()
    })
    const expected = { city: 'Paris', zone: 'East', list: '', locked: '', explicit: 'B' }
    expect(collectDomFormDefaultValues(root)).toEqual(expected)
    expect(result.current.getValues().city).toBe('')
    act(() => {
        result.current.resetValues()
    })
    expect(result.current.getValues()).toEqual(expected)
    expect(readStoredForm(storageKey)?.values).toEqual(expected)
})
