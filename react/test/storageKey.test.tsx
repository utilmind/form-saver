// @vitest-environment jsdom

import { act, cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { readStoredForm, useFormSaver, useFormSaverDom, writeStoredForm } from '../src/index'
import { installTestBrowserStorage } from './testStorage'

type Props = {
    storageKey: string
    urlHash?: { keepPrefix: boolean }
    enabled?: boolean
    restoreOnInit?: boolean
    debounceMs?: number
    saveEvent?: 'input'
}

function Controlled(props: Props) {
    const form = useFormSaver({
        debounceMs: 0,
        ...props,
        initialValues: { city: '', note: 'default-' + props.storageKey }
    })
    return (
        <>
            <input {...form.bind.text('city')} />
            <textarea {...form.bind.textarea('note')} />
        </>
    )
}

function Dom(props: Props) {
    const form = useFormSaverDom<HTMLFormElement>({ debounceMs: 0, ...props })
    return (
        <form ref={form.ref}>
            <input name="city" />
            <textarea name="note" defaultValue={'default-' + props.storageKey} />
        </form>
    )
}

beforeEach(() => {
    installTestBrowserStorage()
    window.history.replaceState(null, '', '/')
    vi.useFakeTimers()
    writeStoredForm('A', { city: 'Paris', note: 'private' })
})

afterEach(() => {
    cleanup()
    vi.useRealTimers()
})

for (const Editor of [Controlled, Dom]) {
    describe(Editor.name, () => {
        it.each([false, true])('isolates a new key with a partial draft: %s', (partial) => {
            if (partial) {
                writeStoredForm('B', { city: 'Berlin' })
            }
            const view = render(<Editor storageKey="A" />)
            const [city, note] = view.getAllByRole('textbox') as HTMLInputElement[]
            expect(note.value).toBe('private')
            view.rerender(<Editor storageKey="B" />)
            expect([city.value, note.value]).toEqual([partial ? 'Berlin' : '', 'default-B'])
            fireEvent.input(city, { target: { value: 'London' } })
            fireEvent.change(city)
            fireEvent.blur(city)
            expect(readStoredForm('B')?.values).toEqual({ city: 'London', note: 'default-B' })
            expect(readStoredForm('A')?.values.note).toBe('private')
            view.rerender(<Editor storageKey="A" />)
            expect(note.value).toBe('private')
        })

        it('cancels pending edits even when switching while disabled with restore off', () => {
            const options = { restoreOnInit: false, saveEvent: 'input' as const, debounceMs: 150 }
            const view = render(<Editor storageKey="A" {...options} />)
            const note = view.getByDisplayValue('default-A') as HTMLTextAreaElement
            note.focus()
            fireEvent.input(note, { target: { value: 'pending' } })
            view.rerender(<Editor storageKey="B" enabled={false} {...options} />)
            view.rerender(<Editor storageKey="B" {...options} />)
            act(() => {
                vi.advanceTimersByTime(31000)
            })
            window.dispatchEvent(new Event('beforeunload'))
            expect(note.value).toBe('default-B')
            expect(readStoredForm('B')).toBeNull()
            expect(readStoredForm('A')?.values.note).toBe('private')
        })

        it('ignores a saved hash even when the map prefix changes', () => {
            const urlHash = { keepPrefix: true }
            const view = render(<Editor storageKey="A" urlHash={urlHash} />)
            const note = view.getByDisplayValue('private')
            fireEvent.input(note, { target: { value: 'updated' } })
            fireEvent.change(note)
            fireEvent.blur(note)
            const hash = window.location.hash
            expect(hash).toContain('note=updated')
            window.history.replaceState(null, '', '#new-map' + hash.slice(1))
            view.rerender(<Editor storageKey="B" urlHash={urlHash} />)
            expect(window.location.hash).toBe('#new-map&note=default-B')
            expect(readStoredForm('B')).toBeNull()
        })

        it.each([false, true])(
            'isolates the previous hash and accepts a new partial link: %s',
            (fresh) => {
                const urlHash = { keepPrefix: true }
                window.history.replaceState(null, '', '#map')
                const view = render(<Editor storageKey="A" urlHash={urlHash} />)
                expect(window.location.hash).toContain('note=private')
                if (fresh) {
                    window.history.replaceState(null, '', '#next&city=Rome')
                }
                view.rerender(<Editor storageKey="B" urlHash={urlHash} />)
                const [city, note] = view.getAllByRole('textbox') as HTMLInputElement[]
                expect([city.value, note.value]).toEqual([fresh ? 'Rome' : '', 'default-B'])
                expect(window.location.hash).toBe(
                    fresh ? '#next&city=Rome&note=default-B' : '#map&note=default-B'
                )
                expect(window.localStorage.getItem('B') ?? '').not.toContain('private')
            }
        )
    })
}

it('recognizes the last hash written by another scope sharing the same draft', () => {
    function Shared({ storageKey }: Props) {
        const options = { storageKey, urlHash: true, debounceMs: 0 }
        const note = useFormSaver({ ...options, initialValues: { note: '' } })
        const city = useFormSaver({ ...options, initialValues: { city: '' } })
        return (
            <>
                <input {...note.bind.text('note')} />
                <input {...city.bind.text('city')} />
            </>
        )
    }
    const view = render(<Shared storageKey="A" />)
    const note = view.getByDisplayValue('private')
    fireEvent.input(note, { target: { value: 'updated' } })
    fireEvent.blur(note)
    expect(window.location.hash).toContain('note=updated')
    expect(window.location.hash).toContain('city=Paris')
    view.rerender(<Shared storageKey="B" />)
    expect(view.getAllByDisplayValue('')).toHaveLength(2)
    expect(readStoredForm('B')).toBeNull()
    expect(window.location.hash).toBe('')
})
