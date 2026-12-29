import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { URL } from 'node:url'
import test from 'node:test'
import { readStoredForm, writeStoredForm } from 'form-saver-react'
import { initFormSaver } from 'form-saver-vanilla/lite'
import { JSDOM } from 'jsdom'

const require = createRequire(new URL('../jquery/package.json', import.meta.url))
const jquery = readFileSync(require.resolve('jquery'), 'utf8')
const plugin = readFileSync(new URL('../jquery/dist/form-saver.js', import.meta.url), 'utf8')

for (const storage of ['local', 'session']) {
    test('all adapters preserve a cleared text default via ' + storage, (t) => {
        const { window } = new JSDOM('<form><input name="city" value="Paris"></form>', {
            url: 'https://example.org/',
            runScripts: 'outside-only'
        })
        globalThis.window = window
        t.after(() => {
            delete globalThis.window
            window.close()
        })
        window.eval(jquery)
        window.eval(plugin)
        const form = window.document.forms[0]
        const options = { storage, storageKey: 'shared', debounceMs: 0 }
        const draft = writeStoredForm('shared', { city: 'Berlin' }, options)
        const target = window.jQuery(form)
        form.elements.city.value = ''
        assert.equal(window.loadForm(target, options), draft.meta.savedAt)
        assert.equal(form.elements.city.value, 'Berlin')
        form.elements.city.value = ''
        window.saveForm(target, options)
        assert.deepEqual(readStoredForm('shared', options).values, { city: '' })
        form.reset()
        assert.equal(form.elements.city.value, 'Paris')
        const saver = initFormSaver(form, options)
        assert.equal(form.elements.city.value, '')
        saver.destroy()
    })

    test('React and Vanilla Lite exchange drafts via ' + storage, (t) => {
        const { window } = new JSDOM(
            '<form><input name="city"><input type="checkbox" name="flag">' +
                '<select name="tags" multiple><option>A</option><option>B</option></select></form>',
            { url: 'https://example.org/#map' }
        )
        globalThis.window = window
        t.after(() => {
            delete globalThis.window
            window.close()
        })

        const form = window.document.forms[0]
        const options = { storage, storageKey: 'shared' }
        const values = { city: 'Paris', flag: true, tags: ['A', 'B'] }
        writeStoredForm(options.storageKey, values, options)
        const saver = initFormSaver(form, options)
        assert.deepEqual(saver.getValues(), values)

        form.elements.city.value = 'Zürich'
        form.elements.flag.checked = false
        form.elements.tags.selectedIndex = -1
        const saved = saver.saveForm()
        assert.deepEqual(saved.values, { city: 'Zürich', flag: false, tags: [] })
        assert.deepEqual(readStoredForm(options.storageKey, options), saved)
        assert.equal(window.location.hash, '#map')
        saver.destroy()
    })
}
