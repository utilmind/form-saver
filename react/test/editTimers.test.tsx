// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, renderHook } from '@testing-library/react'
import { StrictMode } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { readStoredForm, useFormSaver, useFormSaverDom } from '../src/index'
import { installTestBrowserStorage } from './testStorage'

const storageKey = 'timers'

beforeEach(() => {
    installTestBrowserStorage()
    vi.useFakeTimers()
})

afterEach(() => {
    cleanup()
    vi.useRealTimers()
})

function advance(ms: number) {
    act(() => {
        vi.advanceTimersByTime(ms)
    })
}

function Editor({ enabled = true, onSave }: { enabled?: boolean; onSave: () => void }) {
    const form = useFormSaver({
        storageKey,
        initialValues: { city: '', note: '' },
        restoreOnInit: false,
        enabled,
        saveEvent: 'input',
        debounceMs: 150,
        autosaveMs: 100,
        onSave
    })
    return (
        <>
            <input aria-label="City" {...form.bind.text('city')} />
            <textarea aria-label="Note" {...form.bind.textarea('note')} />
            <button onClick={form.saveForm}>Save</button>
        </>
    )
}

it('keeps the first deadline, saves the latest text and cancels the trailing debounce', () => {
    const first = vi.fn()
    const latest = vi.fn()
    const view = render(<Editor onSave={first} />, { wrapper: StrictMode })
    const note = view.getByLabelText('Note')
    note.focus()
    fireEvent.input(note, { target: { value: 'a' } })
    advance(60)
    view.rerender(<Editor onSave={latest} />)
    fireEvent.input(note, { target: { value: 'ab' } })
    advance(39)
    expect(readStoredForm(storageKey)).toBeNull()
    advance(1)
    expect(first).not.toHaveBeenCalled()
    expect(latest).toHaveBeenCalledTimes(1)
    expect(readStoredForm(storageKey)?.values).toEqual({ city: '', note: 'ab' })
    expect(vi.getTimerCount()).toBe(0)
})

it('moves the deadline to the newly focused control and cancels both timers on manual save', () => {
    const onSave = vi.fn()
    const view = render(<Editor onSave={onSave} />)
    const city = view.getByLabelText('City')
    const note = view.getByLabelText('Note')
    city.focus()
    fireEvent.input(city, { target: { value: 'Paris' } })
    advance(60)
    note.focus()
    fireEvent.input(note, { target: { value: 'new' } })
    advance(99)
    expect(onSave).not.toHaveBeenCalled()
    advance(1)
    expect(onSave).toHaveBeenCalledTimes(1)
    fireEvent.input(note, { target: { value: 'updated' } })
    fireEvent.click(view.getByText('Save'))
    expect(onSave).toHaveBeenCalledTimes(2)
    expect(vi.getTimerCount()).toBe(0)
})

it('cancels pending edits on disable and unmount, including an unload after cleanup', () => {
    const onSave = vi.fn()
    const view = render(<Editor onSave={onSave} />)
    const city = view.getByLabelText('City')
    city.focus()
    fireEvent.input(city, { target: { value: 'pending' } })
    // Drain immediate work from focusing the input before counting the two deadlines.
    advance(0)
    expect(vi.getTimerCount()).toBe(2)
    view.rerender(<Editor enabled={false} onSave={onSave} />)
    expect(vi.getTimerCount()).toBe(0)
    view.rerender(<Editor onSave={onSave} />)
    fireEvent.input(city, { target: { value: 'other' } })
    view.unmount()
    window.dispatchEvent(new Event('beforeunload'))
    advance(200)
    expect(onSave).not.toHaveBeenCalled()
    expect(readStoredForm(storageKey)).toBeNull()
})

it('keeps the debounce deadline when callbacks change and cancels the longer autosave', () => {
    const first = vi.fn()
    const latest = vi.fn()
    const { result, rerender } = renderHook(
        (onSave) =>
            useFormSaver({
                storageKey,
                initialValues: { city: '' },
                saveEvent: 'input',
                debounceMs: 100,
                autosaveMs: 500,
                onSave
            }),
        { initialProps: first }
    )
    const view = render(<input {...result.current.bind.text('city')} />)
    const input = view.getByRole('textbox')
    input.focus()
    fireEvent.input(input, { target: { value: 'Berlin' } })
    advance(60)
    rerender(latest)
    advance(39)
    expect(readStoredForm(storageKey)).toBeNull()
    advance(1)
    expect(latest).toHaveBeenCalledTimes(1)
    expect(first).not.toHaveBeenCalled()
    expect(readStoredForm(storageKey)?.values).toEqual({ city: 'Berlin' })
    expect(vi.getTimerCount()).toBe(0)
})

it('flushes a debounced mount save on unload even without an edit', () => {
    const onSave = vi.fn()
    renderHook(() =>
        useFormSaver({
            storageKey,
            initialValues: { city: 'Paris' },
            saveOnMount: true,
            debounceMs: 500,
            onSave
        })
    )
    expect(onSave).not.toHaveBeenCalled()
    act(() => {
        window.dispatchEvent(new Event('beforeunload'))
    })
    expect(readStoredForm(storageKey)?.values).toEqual({ city: 'Paris' })
    advance(500)
    expect(onSave).toHaveBeenCalledTimes(1)
})

it('preserves method identities and skips equal array edits', () => {
    const { result, rerender } = renderHook(() =>
        useFormSaver({
            storageKey,
            initialValues: { tags: ['one'] },
            restoreOnInit: false
        })
    )
    const initial = result.current
    rerender()
    expect(result.current).toBe(initial)
    act(() => initial.setValue('tags', ['one']))
    expect(result.current).toBe(initial)
    act(() => initial.setValue('tags', ['two']))
    expect(result.current.setValue).toBe(initial.setValue)
    expect(result.current.saveForm).toBe(initial.saveForm)
    expect(result.current.getArray('tags')).toEqual(['two'])
    expect(initial.getArray('tags')).toEqual(['one'])

    const dom = renderHook(() => useFormSaverDom({ storageKey, restoreOnInit: false }))
    const before = dom.result.current
    act(() => before.ref(document.createElement('form')))
    expect(dom.result.current.ref).toBe(before.ref)
    expect(dom.result.current.saveForm).toBe(before.saveForm)
    expect(dom.result.current.loadForm).toBe(before.loadForm)
})
