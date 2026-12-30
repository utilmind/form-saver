/**
 * @vitest-environment jsdom
 */

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { readStoredForm, writeStoredForm } from '../../core/storage'
import { serializeFormValuesToUrlHash } from '../../core/urlHash'
import { App } from '../../demo/react/src/App'
import {
    initialCustomAddon,
    initialNativeSettings,
    STORAGE_KEYS
} from '../../demo/react/src/demo-shared'

const getHashParams = (): URLSearchParams => new URLSearchParams(window.location.hash.slice(1))

describe('demo URL synchronization', () => {
    afterEach(() => {
        cleanup()
    })

    beforeEach(() => {
        window.localStorage.clear()
        window.sessionStorage.clear()
        window.history.replaceState(null, '', '/?demo=controlled-bind')
    })

    it.each(['controlled-bind', 'dom-hook', 'scope-component'] as const)(
        'clears, resets and deletes saved data independently in %s',
        (tab) => {
            window.history.replaceState(null, '', '/?demo=' + tab)
            render(<App />)
            const controlled = tab === 'controlled-bind'
            const field = screen.getByLabelText(controlled ? 'Search query' : 'Project name')
            const key = controlled ? 'searchQuery' : 'projectName'
            const storageKey = STORAGE_KEYS[tab]

            fireEvent.click(screen.getByRole('button', { name: /Clear values/i }))
            expect(field.value).toBe('')
            expect(getHashParams().get(key)).toBe('')
            expect(getHashParams().get('emailNotifications')).toBe('0')
            expect(readStoredForm(storageKey)?.values[key]).toBe('')
            if (!controlled) {
                expect(getHashParams().get('customReviewLevel')).toBe('')
            }

            fireEvent.click(screen.getByRole('button', { name: /Reset values/i }))
            expect(field.value).toBe('City guide')
            expect(getHashParams().get(key)).toBe('City guide')
            expect(getHashParams().get('emailNotifications')).toBe('1')
            expect(readStoredForm(storageKey)?.values[key]).toBe('City guide')
            if (!controlled) {
                expect(getHashParams().get('customReviewLevel')).toBe('quick')
            }

            fireEvent.click(screen.getByRole('button', { name: /Delete saved data/i }))
            expect(field.value).toBe('City guide')
            expect(window.location.hash).toBe('')
            expect(window.localStorage.getItem(storageKey)).toBeNull()
        }
    )

    it.each(['dom-hook', 'scope-component'] as const)(
        'leaves the shared draft and add-on intact when %s reset is canceled',
        (tab) => {
            window.history.replaceState(null, '', '/?demo=' + tab)
            const { container } = render(<App />)
            container.addEventListener('reset', (event) => event.preventDefault(), { once: true })
            const initial = window.localStorage.getItem(STORAGE_KEYS[tab])
            fireEvent.click(screen.getByRole('button', { name: /Clear values/i }))
            expect(screen.getByLabelText('Project name').value).toBe('City guide')
            expect(window.localStorage.getItem(STORAGE_KEYS[tab])).toBe(initial)
            fireEvent.click(screen.getByRole('button', { name: /Clear values/i }))
            const before = window.localStorage.getItem(STORAGE_KEYS[tab])
            const hash = window.location.hash
            container.addEventListener('reset', (event) => event.preventDefault(), { once: true })
            fireEvent.click(screen.getByRole('button', { name: /Reset values/i }))
            expect(screen.getByLabelText('Project name').value).toBe('')
            expect(window.localStorage.getItem(STORAGE_KEYS[tab])).toBe(before)
            expect(window.location.hash).toBe(hash)
        }
    )

    it('cancels pending add-on writes when deleting a freshly restored DOM draft', () => {
        vi.useFakeTimers()
        try {
            window.history.replaceState(
                null,
                '',
                '/?demo=dom-hook#projectName=Guide&customReviewed=1'
            )
            render(<App />)
            fireEvent.click(screen.getByRole('button', { name: /Delete saved data/i }))
            vi.advanceTimersByTime(200)
            expect(window.location.hash).toBe('')
            expect(window.localStorage.getItem(STORAGE_KEYS['dom-hook'])).toBeNull()
        } finally {
            vi.useRealTimers()
        }
    })

    it('switches the hash to the target tab saved values', () => {
        writeStoredForm(STORAGE_KEYS['dom-hook'], {
            projectName: 'DOM project',
            emailNotifications: true,
            mode: 'expert',
            density: 'dense',
            features: ['ocr', 'geo'],
            tags: ['beta'],
            notes: 'Stored DOM values',
            customReviewed: true,
            customReviewLevel: 'full'
        })

        render(<App />)
        fireEvent.click(screen.getByRole('button', { name: /2\. DOM hook/i }))

        const params = getHashParams()

        expect(window.location.pathname).toBe('/')
        expect(window.location.search).toBe('?demo=dom-hook')
        expect(params.get('projectName')).toBe('DOM project')
        expect(params.get('emailNotifications')).toBe('1')
        expect(params.get('features')).toBe('ocr,geo')
        expect(params.get('customReviewed')).toBe('1')
        expect(params.get('customReviewLevel')).toBe('full')
    })

    it('flushes pending DOM changes before leaving a tab', () => {
        window.history.replaceState(null, '', '/?demo=dom-hook')

        render(<App />)
        fireEvent.input(screen.getByLabelText('Project name'), {
            target: { value: 'Unsaved project' }
        })

        fireEvent.click(screen.getByRole('button', { name: /3\. Scope component/i }))
        fireEvent.click(screen.getByRole('button', { name: /2\. DOM hook/i }))

        expect(getHashParams().get('projectName')).toBe('Unsaved project')
        expect(screen.getByLabelText('Project name').value).toBe('Unsaved project')
    })

    it('restores a DOM tab hash through FormSaver after returning from About', async () => {
        writeStoredForm(STORAGE_KEYS['dom-hook'], {
            projectName: 'Restored DOM route',
            emailNotifications: true,
            mode: 'advanced',
            density: 'compact',
            features: ['ocr'],
            tags: ['gamma'],
            notes: 'DOM route notes',
            customReviewed: false,
            customReviewLevel: 'quick'
        })
        window.history.replaceState(null, '', '/?demo=dom-hook')

        render(<App />)

        await waitFor(() => {
            expect(getHashParams().get('projectName')).toBe('Restored DOM route')
        })

        fireEvent.click(screen.getByRole('link', { name: 'About' }))

        expect(window.location.pathname).toBe('/about/')
        expect(window.location.search).toBe('')
        expect(window.location.hash).toBe('')

        fireEvent.click(screen.getByRole('link', { name: 'View demo' }))

        expect(window.location.pathname).toBe('/')
        expect(window.location.search).toBe('?demo=dom-hook')

        await waitFor(() => {
            expect(getHashParams().get('projectName')).toBe('Restored DOM route')
        })
        expect(screen.getByLabelText('Project name').value).toBe('Restored DOM route')
    })

    it('restores an unblurred scope field after F5 with multiple savers sharing storage', async () => {
        const storageKey = STORAGE_KEYS['scope-component']
        const oldValues = {
            projectName: 'Old scope project',
            emailNotifications: false,
            mode: 'advanced',
            density: 'compact',
            features: ['ocr'],
            tags: ['beta'],
            notes: 'Old scope notes',
            customReviewed: false,
            customReviewLevel: 'quick'
        }
        const staleHash = serializeFormValuesToUrlHash(
            oldValues,
            {
                ...initialNativeSettings,
                ...initialCustomAddon
            },
            true
        )

        writeStoredForm(storageKey, oldValues)
        window.history.replaceState(null, '', `/?demo=scope-component${staleHash}`)

        const firstRender = render(<App />)
        const projectName = await screen.findByLabelText('Project name')

        expect(projectName.value).toBe('Old scope project')
        projectName.focus()
        fireEvent.input(projectName, { target: { value: 'Typed before F5' } })

        expect(readStoredForm(storageKey)?.values.projectName).toBe('Old scope project')
        expect(getHashParams().get('projectName')).toBe('Old scope project')

        window.dispatchEvent(new Event('beforeunload'))

        expect(readStoredForm(storageKey)?.values.projectName).toBe('Typed before F5')
        expect(window.location.hash).toBe(staleHash)

        firstRender.unmount()
        window.history.replaceState(null, '', `/?demo=scope-component${staleHash}`)
        render(<App />)

        await waitFor(() => {
            expect(screen.getByLabelText('Project name').value).toBe('Typed before F5')
        })
        await waitFor(() => {
            expect(getHashParams().get('projectName')).toBe('Typed before F5')
        })
    })

    it.each(['dom-hook', 'scope-component'])(
        'recovers a focused edit after reloading a partial %s link',
        async (tab) => {
            window.history.replaceState(null, '', '/?demo=' + tab + '#projectName=Old')
            const first = render(<App />)
            const field = await screen.findByLabelText('Project name')
            await waitFor(() => expect(field.value).toBe('Old'))
            field.focus()
            fireEvent.input(field, { target: { value: 'Fresh' } })
            window.dispatchEvent(new Event('beforeunload'))
            first.unmount()

            Object.assign(window.performance, { getEntriesByType: () => [{ type: 'reload' }] })
            try {
                render(<App />)
                await waitFor(() =>
                    expect(screen.getByLabelText('Project name').value).toBe('Fresh')
                )
                expect(getHashParams().get('projectName')).toBe('Fresh')
            } finally {
                Reflect.deleteProperty(window.performance, 'getEntriesByType')
            }
        }
    )

    it('hides the demo hash on About and restores it when returning to Demo', async () => {
        render(<App />)
        fireEvent.change(screen.getByLabelText('Search query'), {
            target: { value: 'Restored from storage' }
        })

        fireEvent.click(screen.getByRole('link', { name: 'About' }))

        expect(window.location.pathname).toBe('/about/')
        expect(window.location.search).toBe('')
        expect(window.location.hash).toBe('')
        expect(document.title).toContain('About FormSaver React')
        expect(screen.getByText(/React hook package/)).toBeTruthy()

        fireEvent.click(screen.getByRole('link', { name: 'View demo' }))

        expect(window.location.pathname).toBe('/')
        expect(document.title).toContain('Autosave')
        expect(window.location.search).toBe('?demo=controlled-bind')

        await waitFor(() => {
            expect(getHashParams().get('searchQuery')).toBe('Restored from storage')
        })
        expect(screen.getByLabelText('Search query').value).toBe('Restored from storage')
    })
})
