// @vitest-environment jsdom

import { act, cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { initFormSaver } from '../../vanilla/src/index'
import {
    createFormUrl,
    FormSaverScope,
    readStoredForm,
    useFormSaver,
    writeStoredForm
} from '../src/index'
import { installTestBrowserStorage } from './testStorage'

const storageKey = 'poster'
const initialValues = { city: '', country: '', font: 'default', one: 'private', two: 'private' }
const urlHash = { keepFirstHashPart: true }
const options = { storageKey, urlHash, debounceMs: 0 }

beforeEach(() => {
    installTestBrowserStorage()
    window.history.replaceState(null, '', '/?tab=admin#map&city=Paris&country=France')
})

afterEach(() => {
    cleanup()
    vi.useRealTimers()
})

const navigate = (hash: string) => {
    window.history.replaceState(null, '', hash)
    act(() => {
        window.dispatchEvent(new HashChangeEvent('hashchange'))
    })
}

const Controlled = () => {
    const form = useFormSaver({ ...options, initialValues })
    return (
        <>
            <input {...form.bind.text('city')} />
            <input {...form.bind.text('country')} />
            <input {...form.bind.text('font')} />
            <input className="no-save" {...form.bind.text('one')} />
            <fieldset className="no-save">
                <input {...form.bind.text('two')} />
            </fieldset>
        </>
    )
}

const Dom = () => (
    <FormSaverScope {...options}>
        <input name="city" />
        <input name="country" />
        <input name="font" defaultValue="default" />
        <input className="no-save" name="one" defaultValue="private" />
        <fieldset className="no-save">
            <input name="two" defaultValue="private" />
        </fieldset>
    </FormSaverScope>
)

for (const Component of [Controlled, Dom]) {
    describe(Component.name, () => {
        it('opens a Vanilla link and sends an edited link back to Vanilla', () => {
            const form = document.createElement('form')
            form.innerHTML = '<input name="city"><input name="country">'
            const saver = initFormSaver(form, { storage: false, urlHash })
            const city = form.querySelector('input')
            if (!city) {
                throw new Error('Missing city')
            }
            city.value = 'C++ & Zürich'
            saver.saveForm()
            saver.destroy()

            const view = render(<Component />)
            const input = view.getByDisplayValue('C++ & Zürich')
            fireEvent.change(input, { target: { value: 'New York' } })
            fireEvent.blur(input)
            expect(window.location.hash).toContain('#map&city=New+York')
            view.unmount()
            form.reset()
            const reopened = initFormSaver(form, { storage: false, urlHash })
            expect(city.value).toBe('New York')
            reopened.destroy()
        })

        it('patches saved settings on mount and live edits on hashchange', () => {
            writeStoredForm(storageKey, { city: 'Berlin', country: 'Germany', font: 'Arial' })
            const view = render(<Component />)
            const [city, country, font] = view.getAllByRole('textbox') as HTMLInputElement[]
            expect([city.value, country.value, font.value]).toEqual(['Paris', 'France', 'Arial'])
            fireEvent.input(font, { target: { value: 'Inter' } })
            navigate('#next&city=Rome&country=Italy')
            expect([city.value, country.value, font.value]).toEqual(['Rome', 'Italy', 'Inter'])
            expect(readStoredForm(storageKey)?.values.font).toBe('Inter')
            navigate('#third&country=')
            expect([city.value, country.value, font.value]).toEqual(['Rome', '', 'Inter'])
            navigate('#mapOnly')
            expect(city.value).toBe('Rome')
        })

        it('excludes marked controls and descendants when restoring and saving', () => {
            window.history.replaceState(null, '', '/#map&city=Paris&one=bad&two=bad')
            const view = render(<Component />)
            const [city, , , one, two] = view.getAllByRole('textbox') as HTMLInputElement[]
            expect([one.value, two.value]).toEqual(['private', 'private'])
            fireEvent.input(two, { target: { value: 'secret' } })
            fireEvent.change(city, { target: { value: 'Vienna' } })
            fireEvent.blur(city)
            const saved = readStoredForm(storageKey)?.values
            expect(saved?.city).toBe('Vienna')
            expect(saved).not.toHaveProperty('one')
            expect(saved).not.toHaveProperty('two')
            expect(window.location.hash).not.toMatch(/one=|two=/)
        })
    })
}

it('does not replace a draft when the only hash field is excluded', () => {
    window.history.replaceState(null, '', '/#map&one=ignored')
    writeStoredForm(storageKey, { city: 'Berlin' })

    function Snapshot() {
        const form = useFormSaver({
            ...options,
            initialValues,
            restoreUnknownKeys: true,
            urlHash: { ...urlHash, restoreMode: 'replace' }
        })
        return (
            <>
                <input {...form.bind.text('city')} />
                <input className="no-save" {...form.bind.text('one')} />
            </>
        )
    }

    const view = render(<Snapshot />)
    expect(view.getByDisplayValue('Berlin')).toBeDefined()
    navigate('#map&one=ignored')
    expect(view.getByDisplayValue('Berlin')).toBeDefined()
})

it('builds links without changing the address, storage or input URL', () => {
    const before = window.location.href
    const base = new URL(before)
    const link = createFormUrl(base, { city: 'C++ tools', tags: ['a,b', 'a b'] }, urlHash)
    expect(link).toBe(base.origin + '/?tab=admin#map&city=C%2B%2B+tools&tags=a%2Cb,a+b')
    expect(base.href).toBe(before)
    expect(window.location.href).toBe(before)
    expect(window.localStorage.length).toBe(0)
    expect(createFormUrl(base.origin, { city: 'Paris' }, urlHash)).toBe(
        base.origin + '/#&city=Paris'
    )
})

it('uses the 99 ms default for scheduled saves', () => {
    vi.useFakeTimers()
    const view = render(
        <FormSaverScope storageKey={storageKey}>
            <input name="name" />
        </FormSaverScope>
    )
    fireEvent.change(view.getByRole('textbox'), { target: { value: 'edited' } })
    act(() => {
        vi.advanceTimersByTime(98)
    })
    expect(readStoredForm(storageKey)).toBeNull()
    act(() => {
        vi.advanceTimersByTime(1)
    })
    expect(readStoredForm(storageKey)?.values.name).toBe('edited')
})
