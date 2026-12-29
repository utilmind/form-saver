import assert from 'node:assert/strict'
import test from 'node:test'
import { readStoredForm, writeStoredForm } from 'form-saver-react'
import { initFormSaver } from 'form-saver-vanilla/lite'
import { JSDOM } from 'jsdom'

for (const storage of ['localStorage', 'sessionStorage']) {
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
