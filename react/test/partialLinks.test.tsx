// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { initFormSaver } from '../../vanilla/src/full'
import {
    createFormUrl,
    FormSaverScope,
    type FormSaverValues,
    readStoredForm,
    useFormSaver,
    useFormSaverDom,
    writeStoredForm
} from '../src/index'
import { installTestBrowserStorage } from './testStorage'

const storageKey = 'poster'
const initialValues = { city: '', country: '', font: 'default', one: 'private', two: 'private' }
const urlHash = { keepPrefix: true }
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
            urlHash: { ...urlHash, resetMissing: true }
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

it('writes explicit clears and checkbox defaults for controlled forms, including bind-only fields', () => {
    const { result } = renderHook(() => {
        const saver = useFormSaver<FormSaverValues>({
            storageKey,
            urlHash: { ...urlHash, writeEmpty: true, resetMissing: true },
            initialValues: {
                city: '',
                country: '',
                tags: [] as string[],
                show: true,
                score: 0,
                hidden: undefined,
                opt: null
            }
        })
        saver.bind.checkbox('other')
        return saver
    })
    act(() => {
        result.current.setValues({ city: '', country: '' })
    })
    act(() => {
        result.current.saveForm()
    })
    const params = new URLSearchParams(window.location.hash.slice(5))
    expect(Object.fromEntries(params)).toEqual({
        city: '',
        country: '',
        tags: '',
        show: '1',
        other: '0',
        score: '0',
        opt: ''
    })
    window.history.replaceState(null, '', '#map')
    result.current.restoreUrlHashFromStorage()
    expect(window.location.hash).toContain('city=')
    expect(window.location.hash).toContain('show=1')
})

it.each([false, true])(
    'restores cleared text over DOM defaults with writeEmpty=%s',
    (writeEmpty) => {
        const { result } = renderHook(() =>
            useFormSaverDom({ ...options, urlHash: { ...urlHash, writeEmpty } })
        )
        const { container } = render(
            <form ref={result.current.ref}>
                <input name="city" defaultValue="Paris" />
            </form>
        )
        const city = container.querySelector('input') as HTMLInputElement
        fireEvent.change(city, { target: { value: '' } })
        act(() => {
            result.current.saveForm()
        })
        expect(window.location.hash).toBe(writeEmpty ? '#map&city=' : '#map')
        window.history.replaceState(null, '', '#map')
        expect(readStoredForm(storageKey)?.values.city).toBe('')
        const form = container.querySelector('form') as HTMLFormElement
        form.reset()
        expect(city.value).toBe('Paris')
        act(() => {
            result.current.loadForm()
        })
        expect(city.value).toBe('')
    }
)

it.each([false, true])('keeps an explicit single-select clear with writeEmpty=%s', (writeEmpty) => {
    window.history.replaceState(null, '', '#map&color=')
    const { result } = renderHook(() =>
        useFormSaverDom({ ...options, urlHash: { ...urlHash, writeEmpty } })
    )
    const { container } = render(
        <form ref={result.current.ref}>
            <select name="color">
                <option>Red</option>
                <option>Green</option>
            </select>
        </form>
    )
    const color = container.querySelector('select') as HTMLSelectElement
    expect(color.selectedIndex).toBe(-1)
    act(() => {
        result.current.saveForm()
    })
    expect(readStoredForm(storageKey)?.values.color).toBe('')
    expect(window.location.hash).toBe(writeEmpty ? '#map&color=' : '#map')
    window.history.replaceState(null, '', '#map')
    color.form?.reset()
    expect(color.value).toBe('Red')
    act(() => {
        result.current.loadForm()
    })
    expect(color.selectedIndex).toBe(-1)
})

it.each(['controlled', 'dom'])(
    'clears radio links even with an empty option in %s forms',
    (mode) => {
        window.history.replaceState(null, '', '#map&status=&city=')
        const values = ['yes', '', 'null']
        function ControlledFields() {
            const saver = useFormSaver<{ status: string | null; city: string }>({
                ...options,
                initialValues: { status: 'yes', city: 'Paris' }
            })
            return (
                <>
                    {values.map((value) => (
                        <input key={value} type="radio" {...saver.bind.radio('status', value)} />
                    ))}
                    <input {...saver.bind.text('city')} />
                </>
            )
        }
        const { container } = render(
            mode === 'controlled' ? (
                <ControlledFields />
            ) : (
                <FormSaverScope {...options}>
                    {values.map((value) => (
                        <input
                            key={value}
                            type="radio"
                            name="status"
                            value={value}
                            defaultChecked={value === 'yes'}
                        />
                    ))}
                    <input name="city" defaultValue="Paris" />
                </FormSaverScope>
            )
        )
        const selected = () => container.querySelector<HTMLInputElement>(':checked')?.value ?? null
        expect(selected()).toBeNull()
        expect(readStoredForm(storageKey)?.values).toEqual({ status: null, city: '' })
        navigate('#map&status=null')
        expect(selected()).toBe('null')
        navigate('#map&city=Rome')
        expect(selected()).toBe('null')
        navigate('#map&status=yes&status=')
        expect(selected()).toBeNull()
    }
)

it('keeps legacy null tokens for nullable fields without a literal radio option', () => {
    window.history.replaceState(null, '', '#map&other=null')
    const { result } = renderHook(() =>
        useFormSaver<FormSaverValues>({ ...options, initialValues: { other: null } })
    )
    expect(result.current.values.other).toBeNull()
})

it.each(['controlled', 'dom'])(
    'keeps empty radio links distinct from literal null in %s forms',
    (mode) => {
        window.history.replaceState(null, '', '#map&enabled=false&status=')
        function ControlledFields() {
            const saver = useFormSaver<{ enabled: boolean; status: string | null }>({
                ...options,
                initialValues: { enabled: true, status: null }
            })
            return (
                <>
                    <input type="checkbox" {...saver.bind.checkbox('enabled')} />
                    <input type="radio" {...saver.bind.radio('status', 'null')} />
                </>
            )
        }
        const { getByRole } = render(
            mode === 'controlled' ? (
                <ControlledFields />
            ) : (
                <FormSaverScope {...options}>
                    <input type="checkbox" name="enabled" defaultChecked />
                    <input type="radio" name="status" value="null" />
                </FormSaverScope>
            )
        )
        const enabled = getByRole('checkbox') as HTMLInputElement
        const status = getByRole('radio') as HTMLInputElement
        expect(enabled.checked).toBe(false)
        expect(status.checked).toBe(false)
        navigate('#map&enabled=1&status=null')
        expect(enabled.checked).toBe(true)
        expect(status.checked).toBe(true)
        navigate('#map&enabled=0&status=')
        expect(enabled.checked).toBe(false)
        expect(status.checked).toBe(false)
    }
)

it('applies writeEmpty during DOM saves and manual hash restoration without sharing excluded fields', () => {
    const { result } = renderHook(() =>
        useFormSaverDom({ ...options, urlHash: { ...urlHash, writeEmpty: true } })
    )
    const { container } = render(
        <form ref={result.current.ref}>
            <input name="city" defaultValue="Paris" />
            <input name="show" type="checkbox" defaultChecked />
            <input className="no-save" name="secret" />
        </form>
    )
    fireEvent.change(container.querySelector('input') as HTMLInputElement, {
        target: { value: '' }
    })
    act(() => {
        result.current.saveForm()
    })
    expect(window.location.hash).toBe('#map&city=&show=1')
    window.history.replaceState(null, '', '#map')
    result.current.restoreUrlHashFromStorage()
    expect(window.location.hash).toBe('#map&city=&show=1')
})

it('recovers a focused edit when the stale address includes untouched bind defaults', () => {
    window.history.replaceState(null, '', '/')
    function BindOnly() {
        const form = useFormSaver<FormSaverValues>({
            storageKey,
            urlHash: { writeEmpty: true },
            debounceMs: 5000
        })
        return (
            <>
                <input {...form.bind.text('city')} />
                <input type="checkbox" {...form.bind.checkbox('show')} />
            </>
        )
    }

    const first = render(<BindOnly />)
    expect(window.location.hash).toBe('#city=&show=0')
    const city = first.getByRole('textbox')
    city.focus()
    fireEvent.change(city, { target: { value: 'Paris' } })
    window.dispatchEvent(new Event('beforeunload'))
    first.unmount()
    expect(window.location.hash).toBe('#city=&show=0')
    const second = render(<BindOnly />)
    expect(second.getByDisplayValue('Paris')).toBeDefined()
})
