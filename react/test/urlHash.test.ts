/**
 * Pure tests for readable URL hash serialization and runtime type restoration.
 */

// @vitest-environment jsdom

import { beforeEach, describe, expect, it } from 'vitest'

import { writeStoredForm } from '../../core/storage'
import {
    clearFormValuesFromUrlHash,
    readFormValuesFromUrlHash,
    restoreUrlHashFromStorage,
    serializeFormValuesToUrlHash,
    writeFormValuesToUrlHash
} from '../../core/urlHash'
import { installTestBrowserStorage } from './testStorage'

interface HashSettings {
    searchQuery: string
    enabled: boolean
    resultsPerPage: number
    tags: string[]
    notes: string
}

const TEMPLATE: HashSettings = {
    searchQuery: '',
    enabled: false,
    resultsPerPage: 20,
    tags: [],
    notes: ''
}

beforeEach(() => {
    installTestBrowserStorage()
    window.history.replaceState(null, '', '/')
})

describe('URL hash form values', () => {
    for (const mode of ['replace', 'push'] as const) {
        it('preserves current history state on hash writes and clears with ' + mode, () => {
            const { history, location } = window
            const route = { route: 17, scroll: { y: 150 } }
            history.replaceState(route, '', '/settings?tab=map#map&city=Riga')
            const length = history.length

            writeFormValuesToUrlHash({ city: 'Bonn' }, mode, {}, true)
            expect(location.hash).toBe('#map&city=Bonn')
            expect(history.state).toEqual(route)
            expect(history.length).toBe(length + (mode === 'push' ? 1 : 0))

            // A router can update its state between two FormSaver calls.
            history.replaceState(0, '', location.href)
            clearFormValuesFromUrlHash(mode, true)
            expect(location.pathname + location.search + location.hash).toBe(
                '/settings?tab=map#map'
            )
            expect(history.state).toBe(0)
            expect(history.length).toBe(length + (mode === 'push' ? 2 : 0))
        })
    }

    it('serializes non-empty values, compact booleans, and comma-separated arrays by default', () => {
        expect(
            serializeFormValuesToUrlHash<HashSettings>(
                {
                    searchQuery: 'lathe shop',
                    enabled: true,
                    resultsPerPage: 50,
                    tags: ['alpha', 'beta'],
                    notes: ''
                },
                TEMPLATE
            )
        ).toBe('#searchQuery=lathe+shop&enabled=1&resultsPerPage=50&tags=alpha,beta')
    })

    it('distinguishes array boundaries, empty names and literal delimiters', () => {
        const values = {
            tags: ['a,b', '&=', 'C++'],
            '': ['x', 'y'],
            '&=': 'a=b',
            empty: [],
            tail: ' '
        }
        const hash = serializeFormValuesToUrlHash(values, {}, true)
        expect(hash).toBe('#tags=a%2Cb,%26%3D,C%2B%2B&=x,y&%26%3D=a%3Db&empty=&tail=+')
        expect(readFormValuesFromUrlHash(hash, values)).toEqual(values)
        expect(serializeFormValuesToUrlHash({ '': 'first', after: ['a', 'b'] })).toBe(
            '#=first&after=a,b'
        )
    })

    it('indexes equivalent names without changing scalar, unknown or repeated-key semantics', () => {
        const hash = '#map&?q=a%2Cb&q=a=b&x=1,2&%78=3&tags=a,b&%74ags=c%2Cd&flag&ignore=test'
        expect(
            readFormValuesFromUrlHash(hash, { q: '', tags: [], flag: '' }, true, true, 'q', false, [
                'ignore'
            ])
        ).toEqual({
            q: 'a=b',
            x: ['1,2', '3'],
            tags: ['a', 'b', 'c,d'],
            flag: ''
        })
        expect(readFormValuesFromUrlHash(hash + '&%71=', { q: '' }, true, true, 'q')).toBeNull()
    })

    it('uses native form decoding for malformed escapes and unpaired surrogates', () => {
        const input = '%E0%A4%A+%ZZ%2B'
        const decoded = new URLSearchParams('q=' + input).get('q')
        expect(readFormValuesFromUrlHash('#q=' + input, { q: '' })).toEqual({ q: decoded })
        expect(serializeFormValuesToUrlHash({ q: '\uD800' })).toBe('#q=%EF%BF%BD')
    })

    it('normalizes mixed array parameters without splitting encoded commas, spaces or hyphens', () => {
        const hash = '#tags=red-blue,New+York&tags=a%2Cb&tags=C%2B%2B,x%3By'
        const tags = readFormValuesFromUrlHash(hash, TEMPLATE)?.tags
        expect(tags).toEqual(['red-blue', 'New York', 'a,b', 'C++', 'x;y'])
        expect(serializeFormValuesToUrlHash({ tags })).toBe(
            '#tags=red-blue,New+York,a%2Cb,C%2B%2B,x%3By'
        )
    })

    it('reads legacy repeated parameters, encoded commas and literal plus signs', () => {
        const hash = '#map&searchQuery=C%2B%2B+%26+50%25&tags=one%2Ctwo&tags=a%2Fb&tags=%252F'
        const values = readFormValuesFromUrlHash(hash, TEMPLATE, false, true)
        expect(values?.searchQuery).toBe('C++ & 50%')
        expect(values?.tags).toEqual(['one,two', 'a/b', '%2F'])
    })

    it('matches equivalent field encodings before splitting array values', () => {
        const template = { 'tags[]': [], 'filter name': [] }
        const hash = '#tags[]=a%2Cb,c&tags%5b%5d=d&filter%20name=one+two,three'
        expect(readFormValuesFromUrlHash(hash, template)).toEqual({
            'tags[]': ['a,b', 'c', 'd'],
            'filter name': ['one two', 'three']
        })
    })

    it('round-trips Unicode and reserved characters in text and array items', () => {
        const text = 'Київ / C++ & чай=50% #1, $5 🗺️'
        const tags = [text, 'one,two', 'a"b', '%2C', 'a|b']
        const values = { searchQuery: text, tags }
        const hash = serializeFormValuesToUrlHash(values, TEMPLATE)
        expect(readFormValuesFromUrlHash(hash, TEMPLATE)).toMatchObject(values)
    })

    it('omits empty values and checkbox states that match their defaults', () => {
        expect(
            serializeFormValuesToUrlHash<HashSettings>(
                {
                    searchQuery: '',
                    enabled: false,
                    tags: [],
                    notes: ''
                },
                TEMPLATE
            )
        ).toBe('')

        const checkedByDefault = {
            ...TEMPLATE,
            enabled: true
        }

        expect(
            serializeFormValuesToUrlHash<HashSettings>({ enabled: true }, checkedByDefault)
        ).toBe('')
        expect(
            serializeFormValuesToUrlHash<HashSettings>({ enabled: false }, checkedByDefault)
        ).toBe('#enabled=0')
    })

    it('restores runtime types from compact hash values', () => {
        const values = readFormValuesFromUrlHash<HashSettings>(
            '#searchQuery=precision&enabled=1&resultsPerPage=75&tags=alpha,beta',
            TEMPLATE
        )

        expect(values).toEqual({
            searchQuery: 'precision',
            enabled: true,
            resultsPerPage: 75,
            tags: ['alpha', 'beta'],
            notes: ''
        })
        expect(readFormValuesFromUrlHash<HashSettings>('#enabled=0', TEMPLATE)).toEqual({
            searchQuery: '',
            enabled: false,
            resultsPerPage: 20,
            tags: [],
            notes: ''
        })
    })

    it('omits an empty array because absence represents no selection', () => {
        const hash = serializeFormValuesToUrlHash<HashSettings>({ tags: [] }, TEMPLATE)

        expect(hash).toBe('')
        expect(readFormValuesFromUrlHash<HashSettings>(hash, TEMPLATE)).toBeNull()
    })

    it('restores a compact hash directly from browser storage', () => {
        writeStoredForm<HashSettings>('hash-settings', {
            searchQuery: 'stored query',
            enabled: true,
            resultsPerPage: 40,
            tags: ['alpha', 'beta'],
            notes: ''
        })

        const restored = restoreUrlHashFromStorage<HashSettings>('hash-settings', {
            defaultValues: TEMPLATE
        })
        const params = new URLSearchParams(window.location.hash.slice(1))

        expect(restored?.values.searchQuery).toBe('stored query')
        expect(params.get('searchQuery')).toBe('stored query')
        expect(params.get('enabled')).toBe('1')
        expect(params.get('tags')).toBe('alpha,beta')
        expect(params.has('notes')).toBe(false)
    })

    it('updates and clears the browser hash without reloading the page', () => {
        expect(writeFormValuesToUrlHash<HashSettings>({ searchQuery: 'shared link' })).toBe(true)
        expect(window.location.hash).toBe('#searchQuery=shared+link')

        expect(clearFormValuesFromUrlHash()).toBe(true)
        expect(window.location.hash).toBe('')
    })

    it('keeps an opaque first hash part while reading and writing form values', () => {
        window.history.replaceState(null, '', '/#39.41,-84.20x39.32,-84.40&searchQuery=existing')

        expect(
            readFormValuesFromUrlHash<HashSettings>(window.location.hash, TEMPLATE, true, true)
        ).toEqual({
            searchQuery: 'existing',
            enabled: false,
            resultsPerPage: 20,
            tags: [],
            notes: ''
        })

        expect(
            writeFormValuesToUrlHash<HashSettings>(
                { searchQuery: 'shared link', enabled: true },
                'replace',
                TEMPLATE,
                true
            )
        ).toBe(true)
        expect(window.location.hash).toBe(
            '#39.41,-84.20x39.32,-84.40&searchQuery=shared+link&enabled=1'
        )

        expect(clearFormValuesFromUrlHash('replace', true)).toBe(true)
        expect(window.location.hash).toBe('#39.41,-84.20x39.32,-84.40')
    })

    it('combines a preserved first hash part with default comma-separated arrays', () => {
        window.history.replaceState(null, '', '/#39.41,-84.20x39.32,-84.40')

        expect(
            writeFormValuesToUrlHash<HashSettings>(
                { tags: ['alpha', 'beta'] },
                'replace',
                TEMPLATE,
                true
            )
        ).toBe(true)
        const restoredValues = readFormValuesFromUrlHash<HashSettings>(
            window.location.hash,
            TEMPLATE,
            false,
            true
        )

        expect(window.location.hash).toBe('#39.41,-84.20x39.32,-84.40&tags=alpha,beta')
        expect(restoredValues?.tags).toEqual(['alpha', 'beta'])
    })

    it('reserves an empty first hash slot until an external hash owner writes its prefix', () => {
        expect(
            writeFormValuesToUrlHash<HashSettings>(
                { searchQuery: 'filters first' },
                'replace',
                TEMPLATE,
                true
            )
        ).toBe(true)
        expect(window.location.hash).toBe('#&searchQuery=filters+first')

        // This mirrors map-track-pos: replace only the first segment and preserve everything after `&`.
        const filterTail = window.location.hash.slice(window.location.hash.indexOf('&'))
        window.history.replaceState(null, '', `/#39.41,-84.20x39.32,-84.40${filterTail}`)

        expect(window.location.hash).toBe('#39.41,-84.20x39.32,-84.40&searchQuery=filters+first')
    })

    it('restores storage into the hash without replacing a preserved first hash part', () => {
        writeStoredForm<HashSettings>('hash-settings', {
            searchQuery: 'stored query',
            enabled: true,
            resultsPerPage: 20,
            tags: [],
            notes: ''
        })
        window.history.replaceState(null, '', '/#39.41,-84.20x39.32,-84.40')

        const restored = restoreUrlHashFromStorage<HashSettings>('hash-settings', {
            defaultValues: TEMPLATE,
            keepPrefix: true
        })

        expect(restored?.values.searchQuery).toBe('stored query')
        expect(window.location.hash).toBe(
            '#39.41,-84.20x39.32,-84.40&searchQuery=stored+query&enabled=1&resultsPerPage=20'
        )
    })
})
