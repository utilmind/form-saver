/** Check the built package using native Node.js, not Vite's source alias. */

import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import process from 'node:process'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

import * as formSaver from 'form-saver-react'

test('the React entry preserves the public runtime exports after core extraction', () => {
    assert.deepEqual(Object.keys(formSaver), [
        'DEF_FORM_SAVER_AUTOSAVE_MS',
        'DEF_FORM_SAVER_DEBOUNCE_MS',
        'DEF_FORM_SAVER_HASH_ARRAY_SEPARATOR',
        'DEF_FORM_SAVER_SAVE_EVENT',
        'FormSaverScope',
        'clearStorageKeys',
        'collectDomFormDefaultValues',
        'collectDomFormValues',
        'createFormUrl',
        'getDomFormControls',
        'getStorage',
        'readStoredForm',
        'removeStoredForm',
        'removeStoredValueKeys',
        'resetDomFormValues',
        'restoreDomFormValues',
        'restoreUrlHashFromStorage',
        'serializeFormValuesToUrlHash',
        'useFormSaver',
        'useFormSaverDom',
        'writeStoredForm'
    ])
})

test('the built public ESM entry loads its complete module graph', () => {
    assert.equal(typeof formSaver.FormSaverScope, 'function')
    assert.equal(typeof formSaver.useFormSaver, 'function')
    assert.equal(typeof formSaver.useFormSaverDom, 'function')
    assert.equal(typeof formSaver.restoreUrlHashFromStorage, 'function')
    assert.equal(typeof formSaver.collectDomFormValues, 'function')
    assert.equal(formSaver.DEF_FORM_SAVER_DEBOUNCE_MS, 99)
    assert.equal(formSaver.serializeFormValuesToUrlHash({ city: 'New York' }), '#city=New+York')
    assert.equal(
        formSaver.createFormUrl(
            'https://example.org/?tab=admin#map&old=x',
            { city: 'Paris', country: 'France' },
            { keepFirstHashPart: true }
        ),
        'https://example.org/?tab=admin#map&city=Paris&country=France'
    )
    assert.equal(formSaver.DEF_FORM_SAVER_AUTOSAVE_MS, 30_000)
    assert.equal(formSaver.DEF_FORM_SAVER_HASH_ARRAY_SEPARATOR, ',')

    // A server-side import must not require window or browser storage.
    assert.equal(formSaver.getStorage(), null)
    assert.equal(formSaver.readStoredForm('native-package-test'), null)
})

test(
    'a CommonJS consumer can load the ESM entry on Node versions with require(esm)',
    { skip: !process.features.require_module },
    () => {
        // DataTable exposes an ESM bridge to CommonJS callers. Test the same
        // native loader without claiming that FormSaver has a CJS export.
        const entryPath = fileURLToPath(import.meta.resolve('form-saver-react'))
        const script = `
            const assert = require('node:assert/strict')
            const formSaver = require(process.argv[1])
            assert.equal(typeof formSaver.useFormSaver, 'function')
            assert.equal(typeof formSaver.FormSaverScope, 'function')
            assert.equal(formSaver.getStorage(), null)
        `

        execFileSync(process.execPath, ['--input-type=commonjs', '-e', script, entryPath], {
            stdio: 'pipe'
        })
    }
)
