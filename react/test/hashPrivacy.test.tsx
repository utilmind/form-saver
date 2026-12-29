// @vitest-environment jsdom

import { act, cleanup, render, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, expect, it } from 'vitest'

import {
    readStoredForm,
    restoreUrlHashFromStorage,
    useFormSaver,
    useFormSaverDom,
    writeStoredForm
} from '../src/index'
import { installTestBrowserStorage } from './testStorage'

const storageKey = 'shared'
const draft = {
    city: 'Berlin',
    country: 'Germany',
    secret: 'password',
    masked: 'ignored',
    skip: 'private',
    previous: 'stale'
}
const params = () => Object.fromEntries(new URLSearchParams(window.location.hash.slice(1)))

beforeEach(() => {
    installTestBrowserStorage()
    window.history.replaceState(null, '', '/')
    writeStoredForm(storageKey, draft)
})

afterEach(cleanup)

it('filters merged drafts on DOM mount, unchanged and changed saves and manual restore', () => {
    const { result } = renderHook(() => useFormSaverDom({ storageKey, urlHash: true }))
    const { container } = render(
        <form ref={result.current.ref}>
            <input name="city" />
            <input name="secret" type="password" />
            <input name="masked" data-form-saver-ignore />
            <section className="no-save">
                <input name="skip" />
            </section>
        </form>
    )
    expect(params()).toEqual({ city: 'Berlin' })
    act(() => {
        result.current.saveForm()
    })
    expect(params()).toEqual({ city: 'Berlin' })
    const city = container.querySelector('input')
    if (!city) {
        throw new Error('Missing city field')
    }
    city.value = 'Paris'
    act(() => {
        result.current.saveForm()
    })
    expect(params()).toEqual({ city: 'Paris' })
    expect(readStoredForm(storageKey)?.values).toEqual({ ...draft, city: 'Paris' })
    city.className = 'no-save'
    result.current.restoreUrlHashFromStorage()
    expect(params()).toEqual({})
})

it('shares only URL-enabled fields between mounted controlled and DOM forms', () => {
    const peer = renderHook(() => useFormSaverDom({ storageKey, urlHash: true }))
    render(
        <form ref={peer.result.current.ref}>
            <input name="country" />
        </form>
    )
    renderHook(() => useFormSaver({ storageKey, initialValues: { secret: '' } }))
    renderHook(() =>
        useFormSaver({ storageKey, urlHash: true, enabled: false, initialValues: { masked: '' } })
    )
    const { result } = renderHook(() =>
        useFormSaver({
            storageKey,
            urlHash: true,
            restoreUnknownKeys: true,
            initialValues: { city: '', skip: '' }
        })
    )
    render(<input className="no-save" {...result.current.bind.text('skip')} />)
    act(() => {
        result.current.setValue('city', 'Paris')
    })
    act(() => {
        result.current.saveForm()
    })
    expect(params()).toEqual({ city: 'Paris', country: 'Germany' })
    act(() => {
        peer.result.current.saveForm()
    })
    expect(params()).toEqual({ city: 'Paris', country: 'Germany' })
    window.history.replaceState(null, '', '/')
    result.current.restoreUrlHashFromStorage()
    expect(params()).toEqual({ city: 'Paris', country: 'Germany' })
    peer.unmount()
    restoreUrlHashFromStorage(storageKey, { defaultValues: { city: '', skip: '', country: '' } })
    expect(params()).toEqual({ city: 'Paris' })
    expect(readStoredForm(storageKey)?.values.country).toBe('Germany')
})

it('excludes bound controlled fields on initial sync and partial navigation', () => {
    function Settings() {
        const { bind } = useFormSaver({
            storageKey,
            urlHash: true,
            initialValues: { city: '', skip: '' }
        })
        return (
            <form>
                <input {...bind.text('city')} />
                <div className="no-save">
                    <input {...bind.text('skip')} />
                </div>
            </form>
        )
    }
    render(<Settings />)
    expect(params()).toEqual({ city: 'Berlin' })
    act(() => {
        window.history.replaceState(null, '', '/#city=Paris')
        window.dispatchEvent(new Event('hashchange'))
    })
    expect(params()).toEqual({ city: 'Paris' })
    expect(readStoredForm(storageKey)?.values.skip).toBe('private')
})

it('requires a field template outside mounted URL scopes and preserves the map prefix', () => {
    window.history.replaceState(null, '', '/#map')
    expect(restoreUrlHashFromStorage(storageKey)).toBeNull()
    expect(window.location.hash).toBe('#map')
    restoreUrlHashFromStorage(storageKey, { defaultValues: { city: '' }, keepFirstHashPart: true })
    expect(window.location.hash).toBe('#map&city=Berlin')
})
