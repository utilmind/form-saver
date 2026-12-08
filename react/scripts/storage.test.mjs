/** Exercise the built storage adapter directly without React or a browser DOM. */
import assert from 'node:assert/strict'
import test from 'node:test'

import { writeStoredForm } from '../dist/storage.js'

function withStorage(run) {
    const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window')
    let raw = JSON.stringify({ values: { query: 'old', count: 10 }, meta: { savedAt: 100 } })
    let reads = 0
    let writes = 0
    const storage = {
        getItem() {
            reads += 1
            return raw
        },
        setItem(_key, value) {
            writes += 1
            raw = value
        }
    }
    Object.defineProperty(globalThis, 'window', {
        configurable: true,
        value: { localStorage: storage, sessionStorage: storage }
    })
    try {
        run(
            storage,
            () => ({ reads, writes }),
            () => JSON.parse(raw)
        )
    } finally {
        if (originalWindow) {
            Object.defineProperty(globalThis, 'window', originalWindow)
        } else {
            delete globalThis.window
        }
    }
}

test('replacement saves skip old reads and still transform and serialize values', () => {
    withStorage((_storage, counts, savedData) => {
        let transforms = 0
        const saved = writeStoredForm(
            'settings',
            { query: ' new ', notes: undefined },
            {
                mergeUnknownKeys: false,
                now: () => 200,
                version: 'v2',
                mapBeforeSave(values) {
                    transforms += 1
                    return { ...values, query: values.query.trim() }
                }
            }
        )
        assert.deepEqual(counts(), { reads: 0, writes: 1 })
        assert.equal(transforms, 1)
        assert.deepEqual(saved, { values: { query: 'new' }, meta: { savedAt: 200, version: 'v2' } })
        assert.deepEqual(savedData(), saved)
    })
})

test('default and explicit merge saves keep their one read and preserve unknown keys', () => {
    withStorage((_storage, counts, savedData) => {
        const first = writeStoredForm('settings', { query: 'new' }, { now: () => 200 })
        assert.deepEqual(counts(), { reads: 1, writes: 1 })
        assert.deepEqual(first, { values: { query: 'new', count: 10 }, meta: { savedAt: 200 } })
        const second = writeStoredForm(
            'settings',
            { query: undefined, enabled: true },
            { storage: 'sessionStorage', mergeUnknownKeys: true, now: () => 300 }
        )
        assert.deepEqual(counts(), { reads: 2, writes: 2 })
        assert.deepEqual(second, { values: { count: 10, enabled: true }, meta: { savedAt: 300 } })
        assert.deepEqual(savedData(), second)
    })
})

test('replacement skips unreadable data and failed writes still return null', () => {
    withStorage((storage, counts) => {
        let attemptedReads = 0
        storage.getItem = () => {
            attemptedReads += 1
            throw new Error('read unavailable')
        }
        const options = { mergeUnknownKeys: false, now: () => 200 }
        assert.deepEqual(writeStoredForm('settings', { enabled: true }, options), {
            values: { enabled: true },
            meta: { savedAt: 200 }
        })
        assert.equal(attemptedReads, 0)
        assert.deepEqual(counts(), { reads: 0, writes: 1 })
        storage.setItem = () => {
            throw new Error('write unavailable')
        }
        assert.equal(writeStoredForm('settings', { enabled: false }, options), null)
        assert.equal(attemptedReads, 0)
    })
})
