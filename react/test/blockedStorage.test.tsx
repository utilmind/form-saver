// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
    FormSaverScope,
    readStoredForm,
    useFormSaver,
    useFormSaverDom,
    type UseFormSaverDomOptions,
    writeStoredForm
} from '../src/index'

const storageKey = 'filters'
const blockLocalStorage = () => {
    vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
        throw new DOMException('Blocked', 'SecurityError')
    })
}

beforeEach(() => {
    window.history.replaceState(null, '', '/')
    window.localStorage.clear()
    window.sessionStorage.clear()
})

afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
})

describe.each(['controlled', 'DOM'])('%s storage failures', (mode) => {
    const renderSearch = (
        urlHash: boolean,
        callbacks: Pick<UseFormSaverDomOptions, 'mapAfterLoad' | 'mapBeforeSave' | 'onRestore'> = {}
    ) => {
        const onSave = vi.fn()
        const options = { storageKey, urlHash, debounceMs: 0, onSave, ...callbacks }
        const Search = () => {
            const form = useFormSaver({ ...options, initialValues: { q: '' } })
            return <input {...form.bind.text('q')} />
        }
        const view = render(
            mode === 'controlled' ? (
                <Search />
            ) : (
                <FormSaverScope {...options}>
                    <input name="q" />
                </FormSaverScope>
            )
        )
        const input = view.getByRole('textbox') as HTMLInputElement
        input.focus()
        return { input, onSave }
    }

    it('clears the save timestamp even when storage deletion is blocked', () => {
        const onError = vi.fn()
        const options = { storageKey, onError }
        const { result } =
            mode === 'controlled'
                ? renderHook(() => useFormSaver({ ...options, initialValues: { q: 'test' } }))
                : renderHook(() => useFormSaverDom<HTMLFormElement>(options))
        if ('ref' in result.current) {
            render(<form ref={result.current.ref} />)
        }
        act(() => {
            result.current.saveForm()
        })
        expect(result.current.lastSavedAt).toBeDefined()

        const remove = vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
            throw new DOMException('Blocked', 'SecurityError')
        })
        act(() => {
            result.current.clearStoredValues()
        })
        expect(remove).toHaveBeenCalledWith(storageKey)
        expect(result.current.lastSavedAt).toBeUndefined()
        expect(readStoredForm(storageKey)).not.toBeNull()
        expect(onError).not.toHaveBeenCalled()
    })

    it('restores and updates the hash when localStorage access throws', () => {
        blockLocalStorage()
        window.history.replaceState(null, '', '/#q=Paris')
        const { input, onSave } = renderSearch(true)
        expect(input.value).toBe('Paris')
        fireEvent.change(input, { target: { value: 'New York' } })
        fireEvent.blur(input)
        expect(window.location.hash).toBe('#q=New+York')
        expect(onSave).not.toHaveBeenCalled()
        expect(readStoredForm(storageKey, { storage: 'session' })).toBeNull()
    })

    it('transforms a restored link once when the draft cannot be written', () => {
        blockLocalStorage()
        window.history.replaceState(null, '', '/#q=Paris')
        const onRestore = vi.fn()
        const mapAfterLoad = vi.fn(() => ({ q: 'PARIS' }))
        const mapBeforeSave = vi.fn(() => ({ q: 'Paris 1' }))
        const { input, onSave } = renderSearch(true, { mapAfterLoad, mapBeforeSave, onRestore })
        expect(input.value).toBe('PARIS')
        expect(mapAfterLoad).toHaveBeenCalledTimes(1)
        expect(onRestore).toHaveBeenCalledTimes(1)
        expect(mapBeforeSave).toHaveBeenCalledExactlyOnceWith({ q: 'PARIS' })
        expect(window.location.hash).toBe('#q=Paris+1')
        expect(onSave).not.toHaveBeenCalled()
    })

    it('keeps storage-only edits out of the URL when access is blocked', () => {
        blockLocalStorage()
        window.history.replaceState(null, '', '/#q=Paris')
        const { input, onSave } = renderSearch(false)
        expect(input.value).toBe('')
        fireEvent.input(input, { target: { value: 'private' } })
        act(() => {
            window.dispatchEvent(new Event('beforeunload'))
        })
        expect(input.value).toBe('private')
        expect(window.location.hash).toBe('#q=Paris')
        expect(window.sessionStorage.length).toBe(0)
        expect(onSave).not.toHaveBeenCalled()
    })

    it.each(['blocked', 'full'])(
        'flushes pending edits to the enabled hash on unload when storage is %s',
        (failure) => {
            if (failure === 'blocked') {
                blockLocalStorage()
            } else {
                writeStoredForm(storageKey, { q: 'old' })
                const writeSession = window.sessionStorage.setItem.bind(window.sessionStorage)
                vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (
                    this: Storage,
                    key: string,
                    value: string
                ) {
                    if (this === window.localStorage) {
                        throw new DOMException('Full', 'QuotaExceededError')
                    }
                    writeSession(key, value)
                })
            }
            const { input, onSave } = renderSearch(true)
            fireEvent.input(input, { target: { value: 'pending' } })
            expect(window.location.hash).not.toContain('pending')
            act(() => {
                window.dispatchEvent(new Event('beforeunload'))
            })
            expect(window.location.hash).toBe('#q=pending')
            expect(window.sessionStorage.length).toBe(0)
            expect(onSave).not.toHaveBeenCalled()
        }
    )
})

it('reports a failed DOM save as null and retries after space becomes available', () => {
    writeStoredForm(storageKey, { q: 'old' })
    const onSave = vi.fn()
    const { result } = renderHook(() => useFormSaverDom({ storageKey, onSave, urlHash: true }))
    const view = render(
        <form ref={result.current.ref}>
            <input name="q" />
        </form>
    )
    fireEvent.input(view.getByRole('textbox'), { target: { value: 'new' } })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementationOnce(() => {
        throw new DOMException('Full', 'QuotaExceededError')
    })
    act(() => {
        expect(result.current.saveForm()).toBeNull()
    })
    expect(window.location.hash).toBe('#q=new')
    expect(readStoredForm(storageKey)?.values.q).toBe('old')
    expect(onSave).not.toHaveBeenCalled()
    act(() => {
        expect(result.current.saveForm()?.values.q).toBe('new')
    })
    expect(onSave).toHaveBeenCalledTimes(1)
})

it('keeps explicit session storage usable when localStorage is blocked', () => {
    blockLocalStorage()
    const { result } = renderHook(() => useFormSaverDom({ storageKey, storage: 'session' }))
    const view = render(
        <form ref={result.current.ref}>
            <input name="q" />
        </form>
    )
    fireEvent.input(view.getByRole('textbox'), { target: { value: 'Kyiv' } })
    act(() => {
        result.current.saveForm()
    })
    expect(readStoredForm(storageKey, { storage: 'session' })?.values.q).toBe('Kyiv')
})
