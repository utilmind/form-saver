/**
 * Hook-level tests for the DOM auto-binding API.
 *
 * These tests render small uncontrolled forms in jsdom to verify the behavior
 * that cannot be covered by pure domControls unit tests: mount restore,
 * event-driven saving, reset/clear helpers, and beforeunload flushing.
 */

// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { readStoredForm, writeStoredForm } from '../../core/storage'
import type { FormSaverUrlHashOptions } from '../../core/types'
import { FormSaverScope } from '../src/FormSaverScope'
import { useFormSaverDom } from '../src/useFormSaverDom'
import { installTestBrowserStorage } from './testStorage'

const STORAGE_KEY = 'use-form-saver-dom-test'

const getInput = (container: HTMLElement, name: string): HTMLInputElement => {
    const input = container.querySelector<HTMLInputElement>(`input[name="${name}"]`)

    if (!input) {
        throw new Error(`Missing input: ${name}`)
    }

    return input
}

const getTextarea = (container: HTMLElement, name: string): HTMLTextAreaElement => {
    const textarea = container.querySelector<HTMLTextAreaElement>(`textarea[name="${name}"]`)

    if (!textarea) {
        throw new Error(`Missing textarea: ${name}`)
    }

    return textarea
}

const DomDemo = ({
    storageKey = STORAGE_KEY,
    saveEvent = 'change',
    debounceMs = 0,
    urlHash = false,
    onSave,
    autosaveMs,
    defaultEnabled = false
}: {
    storageKey?: string
    saveEvent?: 'change' | 'input'
    debounceMs?: number
    urlHash?: boolean | FormSaverUrlHashOptions
    onSave?: () => void
    autosaveMs?: number
    defaultEnabled?: boolean
}) => {
    const formSaver = useFormSaverDom<HTMLFormElement>({
        storageKey,
        saveEvent,
        debounceMs,
        urlHash,
        onSave,
        autosaveMs
    })

    return (
        <div>
            <form ref={formSaver.ref}>
                <input name="title" defaultValue="Default title" />
                <textarea name="notes" defaultValue="Default notes" />
                <input name="enabled" type="checkbox" defaultChecked={defaultEnabled} />
                <select name="tags" multiple defaultValue={[]}>
                    <option value="a">A</option>
                    <option value="b">B</option>
                </select>
            </form>

            <button type="button" onClick={() => formSaver.saveForm()}>
                save
            </button>
            <button type="button" onClick={() => formSaver.resetValues()}>
                reset
            </button>
            <button type="button" onClick={() => formSaver.clearStoredValues()}>
                clear
            </button>
            <button type="button" onClick={() => formSaver.clearUrlHashValues()}>
                clear hash
            </button>
            <button type="button" onClick={() => formSaver.restoreUrlHashFromStorage()}>
                restore hash
            </button>
            <output data-testid="restored">{formSaver.hasRestored ? 'yes' : 'no'}</output>
        </div>
    )
}

beforeEach(() => {
    installTestBrowserStorage()
    window.history.replaceState(null, '', '/')
})

afterEach(() => {
    cleanup()
    vi.useRealTimers()
})
describe('useFormSaverDom', () => {
    it('restores stored values after mount', async () => {
        writeStoredForm(
            STORAGE_KEY,
            {
                title: 'Restored title',
                notes: 'Restored notes',
                enabled: true
            },
            {
                now: () => 111
            }
        )

        const { container, getByTestId } = render(<DomDemo />)

        await waitFor(() => {
            expect(getInput(container, 'title').value).toBe('Restored title')
        })

        expect(getTextarea(container, 'notes').value).toBe('Restored notes')
        expect(getInput(container, 'enabled').checked).toBe(true)
        expect(getByTestId('restored').textContent).toBe('yes')
    })

    it('automatically restores storage into the hash when URL synchronization is enabled', async () => {
        writeStoredForm(STORAGE_KEY, {
            title: 'Stored DOM title',
            notes: 'Stored DOM notes',
            enabled: true
        })

        const { container } = render(<DomDemo urlHash />)

        await waitFor(() => {
            expect(new URLSearchParams(window.location.hash.slice(1)).get('title')).toBe(
                'Stored DOM title'
            )
        })

        expect(getInput(container, 'title').value).toBe('Stored DOM title')
        expect(getInput(container, 'enabled').checked).toBe(true)
    })

    it('uses native defaultChecked to omit default checkbox state and encode deviations', async () => {
        writeStoredForm(STORAGE_KEY, {
            title: '',
            notes: '',
            enabled: true
        })

        const { container } = render(<DomDemo defaultEnabled urlHash />)
        const enabled = getInput(container, 'enabled')

        await waitFor(() => {
            expect(enabled.checked).toBe(true)
            expect(new URLSearchParams(window.location.hash.slice(1)).has('enabled')).toBe(false)
        })

        fireEvent.click(enabled)
        await waitFor(() => {
            expect(new URLSearchParams(window.location.hash.slice(1)).get('enabled')).toBe('0')
        })

        fireEvent.click(enabled)
        await waitFor(() => {
            expect(new URLSearchParams(window.location.hash.slice(1)).has('enabled')).toBe(false)
        })
    })

    it('restores DOM values from the hash before browser storage', async () => {
        writeStoredForm(STORAGE_KEY, {
            title: 'Storage title',
            notes: 'Storage notes',
            enabled: false
        })
        window.history.replaceState(null, '', '/#title=Hash+title&notes=Hash+notes&enabled=1')

        const { container } = render(<DomDemo urlHash />)

        await waitFor(() => {
            expect(getInput(container, 'title').value).toBe('Hash title')
        })

        expect(getTextarea(container, 'notes').value).toBe('Hash notes')
        expect(getInput(container, 'enabled').checked).toBe(true)
        expect(readStoredForm(STORAGE_KEY)?.values.title).toBe('Hash title')
    })

    it('reads repeated tags and writes a compact list on change', async () => {
        window.history.replaceState(null, '', '/#tags=a&tags=b')
        const { container } = render(<DomDemo urlHash />)
        const tags = container.querySelector('select[name="tags"]') as HTMLSelectElement
        expect(Array.from(tags.selectedOptions, (option) => option.value)).toEqual(['a', 'b'])
        fireEvent.change(tags)
        await waitFor(() => {
            expect(window.location.hash).toMatch(/(?:#|&)tags=a,b(?:&|$)/)
        })
    })

    it('keeps an external first hash part while DOM values restore and change', async () => {
        window.history.replaceState(
            null,
            '',
            '/#39.41,-84.20x39.32,-84.40&title=Hash+DOM+title&enabled=1'
        )

        const { container } = render(<DomDemo urlHash={{ keepPrefix: true }} />)

        await waitFor(() => {
            expect(getInput(container, 'title').value).toBe('Hash DOM title')
        })
        expect(window.location.hash.startsWith('#39.41,-84.20x39.32,-84.40&')).toBe(true)

        fireEvent.change(getInput(container, 'title'), { target: { value: 'Changed DOM title' } })

        await waitFor(() => {
            expect(
                new URLSearchParams(window.location.hash.split('&').slice(1).join('&')).get('title')
            ).toBe('Changed DOM title')
        })
        expect(window.location.hash.startsWith('#39.41,-84.20x39.32,-84.40&')).toBe(true)
    })

    it('saves native control values after a change event', async () => {
        const onSave = vi.fn()
        const { container } = render(<DomDemo onSave={onSave} />)
        const title = getInput(container, 'title')

        fireEvent.change(title, { target: { value: 'Changed title' } })

        await waitFor(() => {
            expect(readStoredForm(STORAGE_KEY)?.values.title).toBe('Changed title')
        })
        expect(onSave).toHaveBeenCalled()
    })

    it('autosaves a dirty focused DOM text control after the configured 500 ms', () => {
        vi.useFakeTimers()
        const onSave = vi.fn()
        const { container } = render(<DomDemo autosaveMs={500} onSave={onSave} />)
        const title = getInput(container, 'title')

        title.focus()
        fireEvent.input(title, { target: { value: 'Long DOM edit' } })

        act(() => {
            vi.advanceTimersByTime(499)
        })
        expect(readStoredForm(STORAGE_KEY)).toBeNull()

        act(() => {
            vi.advanceTimersByTime(1)
        })
        expect(readStoredForm(STORAGE_KEY)?.values.title).toBe('Long DOM edit')
        expect(onSave).toHaveBeenCalledTimes(1)

        act(() => {
            vi.advanceTimersByTime(30_000)
        })
        expect(onSave).toHaveBeenCalledTimes(1)
    })

    it.each(['change', 'input'] as const)('autosaves range and color in %s mode', (saveEvent) => {
        vi.useFakeTimers()
        const onSave = vi.fn()
        const { container } = render(
            <FormSaverScope
                storageKey={STORAGE_KEY}
                saveEvent={saveEvent}
                debounceMs={300}
                autosaveMs={200}
                onSave={onSave}
            >
                <input type="range" name="level" />
                <input type="color" name="tint" />
            </FormSaverScope>
        )
        for (const [name, value] of [
            ['level', '75'],
            ['tint', '#abcdef']
        ] as const) {
            const field = getInput(container, name)
            field.focus()
            fireEvent.input(field, { target: { value } })
            act(() => {
                vi.advanceTimersByTime(199)
            })
            expect(readStoredForm(STORAGE_KEY)?.values[name]).not.toBe(value)
            act(() => {
                vi.advanceTimersByTime(1)
            })
            expect(readStoredForm(STORAGE_KEY)?.values[name]).toBe(value)
        }
        act(() => {
            vi.advanceTimersByTime(300)
        })
        expect(onSave).toHaveBeenCalledTimes(2)
    })

    it('keeps selection controls on change without starting a focused input timer', () => {
        vi.useFakeTimers()
        const { container, getByRole } = render(
            <FormSaverScope
                storageKey={STORAGE_KEY}
                saveEvent="input"
                debounceMs={0}
                autosaveMs={200}
            >
                <input type="checkbox" name="flag" />
                <input type="radio" name="mode" value="a" />
                <select name="item">
                    <option value="a">A</option>
                </select>
            </FormSaverScope>
        )
        for (const field of container.querySelectorAll<HTMLElement>('input, select')) {
            field.focus()
            fireEvent.input(field)
            act(() => {
                vi.advanceTimersByTime(300)
            })
            expect(readStoredForm(STORAGE_KEY)).toBeNull()
        }
        fireEvent.change(getByRole('combobox'))
        expect(readStoredForm(STORAGE_KEY)?.values.item).toBe('a')
    })

    it('flushes unsaved input changes on beforeunload', async () => {
        const { container } = render(<DomDemo debounceMs={5000} saveEvent="input" />)
        const title = getInput(container, 'title')

        fireEvent.input(title, { target: { value: 'Typed but not blurred' } })
        expect(readStoredForm(STORAGE_KEY)).toBeNull()

        window.dispatchEvent(new Event('beforeunload'))

        await waitFor(() => {
            expect(readStoredForm(STORAGE_KEY)?.values.title).toBe('Typed but not blurred')
        })
    })

    it('restores the focused DOM value from storage when reload keeps a stale hash', async () => {
        writeStoredForm(STORAGE_KEY, {
            title: 'Old DOM title',
            notes: 'Old DOM notes',
            enabled: false
        })
        const oldHash = '#title=Old+DOM+title&notes=Old+DOM+notes'
        window.history.replaceState(null, '', `/${oldHash}`)

        const firstRender = render(<DomDemo debounceMs={5000} urlHash />)
        const title = getInput(firstRender.container, 'title')

        await waitFor(() => {
            expect(title.value).toBe('Old DOM title')
        })

        title.focus()
        fireEvent.input(title, { target: { value: 'Typed DOM value before F5' } })
        expect(readStoredForm(STORAGE_KEY)?.values.title).toBe('Old DOM title')

        window.dispatchEvent(new Event('beforeunload'))
        expect(readStoredForm(STORAGE_KEY)?.values.title).toBe('Typed DOM value before F5')
        expect(window.location.hash).toBe(oldHash)

        firstRender.unmount()
        window.history.replaceState(null, '', `/${oldHash}`)

        const secondRender = render(<DomDemo debounceMs={5000} urlHash />)

        await waitFor(() => {
            expect(getInput(secondRender.container, 'title').value).toBe(
                'Typed DOM value before F5'
            )
        })
        await waitFor(() => {
            expect(new URLSearchParams(window.location.hash.slice(1)).get('title')).toBe(
                'Typed DOM value before F5'
            )
        })
    })

    it('resets native controls to defaults and saves the reset values', async () => {
        const { container, getByText } = render(<DomDemo />)
        const title = getInput(container, 'title')
        const enabled = getInput(container, 'enabled')

        fireEvent.change(title, { target: { value: 'Changed title' } })
        fireEvent.click(enabled)
        fireEvent.click(getByText('reset'))

        await waitFor(() => {
            expect(readStoredForm(STORAGE_KEY)?.values.title).toBe('Default title')
        })
        expect(title.value).toBe('Default title')
        expect(enabled.checked).toBe(false)
        expect(readStoredForm(STORAGE_KEY)?.values.enabled).toBe(false)
    })

    it.each([false, true])(
        'honors a cancelable reset with name="reset" and preventDefault=%s',
        (cancel) => {
            const onSave = vi.fn()
            window.history.replaceState(null, '', '#reset=Rome')
            const { result } = renderHook(() =>
                useFormSaverDom<HTMLFormElement>({ storageKey: STORAGE_KEY, urlHash: true, onSave })
            )
            const onReset = vi.fn((event: React.FormEvent<HTMLFormElement>) => {
                if (cancel) {
                    event.preventDefault()
                }
            })
            const { container } = render(
                <form ref={result.current.ref} onReset={onReset}>
                    <input name="reset" defaultValue="Paris" />
                    <div className="no-save">
                        <input name="ignored" defaultValue="private" />
                    </div>
                    <input name="external" data-form-saver-ignore defaultValue="initial" />
                </form>
            )
            const input = getInput(container, 'reset')
            expect(input.value).toBe('Rome')
            // jsdom does not expose named controls as form properties like browsers do.
            Object.defineProperty(input.form, 'reset', { value: input })

            const ignored = getInput(container, 'ignored')
            const external = getInput(container, 'external')
            ignored.value = external.value = 'edited'
            input.value = 'Berlin'
            onSave.mockClear()
            const before = window.localStorage.getItem(STORAGE_KEY)
            act(() => {
                const saved = result.current.resetValues()
                if (cancel) {
                    expect(saved).toBeNull()
                }
            })
            expect(ignored.value).toBe('edited')
            expect(external.value).toBe('edited')
            expect(onSave).toHaveBeenCalledTimes(cancel ? 0 : 1)
            if (cancel) {
                expect(window.localStorage.getItem(STORAGE_KEY)).toBe(before)
            }
            const expected = cancel ? 'Rome' : 'Paris'
            expect(onReset).toHaveBeenCalledOnce()
            expect(input.value).toBe(cancel ? 'Berlin' : 'Paris')
            expect(readStoredForm(STORAGE_KEY)?.values.reset).toBe(expected)
            expect(window.location.hash).toBe('#reset=' + expected)
        }
    )

    it('clears stored DOM values without changing current controls', async () => {
        const { container, getByText } = render(<DomDemo />)
        const title = getInput(container, 'title')

        fireEvent.change(title, { target: { value: 'Saved title' } })

        await waitFor(() => {
            expect(readStoredForm(STORAGE_KEY)).not.toBeNull()
        })

        fireEvent.click(getByText('clear'))

        expect(readStoredForm(STORAGE_KEY)).toBeNull()
        expect(title.value).toBe('Saved title')
    })
})
