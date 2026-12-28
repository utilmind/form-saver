// Exercise the built libraries in both directions, without a shared runtime dependency.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import test from 'node:test'
import { URL } from 'node:url'

import {
    collectDomFormDefaultValues,
    collectDomFormValues,
    restoreDomFormValues
} from '../react/dist/index.js'
import { readFormValuesFromUrlHash, serializeFormValuesToUrlHash } from '../react/dist/urlHash.js'

const require = createRequire(new URL('../jquery/package.json', import.meta.url))
const { JSDOM } = require('jsdom')
const jquery = readFileSync(require.resolve('jquery'), 'utf8')
const plugin = readFileSync(new URL('../jquery/dist/form-saver.js', import.meta.url), 'utf8')

const markup = `<form>
    <input name="q + %">
    <input name="enabled" type="checkbox" checked>
    <input name="visible" type="checkbox">
    <input name="role" type="radio" value="a">
    <input name="role" type="radio" value="b">
    <select name="tags[]" multiple>
        <option value="a,b">comma</option>
        <option value="C++">plus</option>
        <option value="two words">space</option>
        <option value="x;y">semicolon</option>
        <option value='["item"]'>JSON-looking item</option>
    </select>
    <input name="flags" type="checkbox" value="a,b">
    <input name="flags" type="checkbox" value="c+d">
    <textarea name="notes"></textarea>
</form>`

function setup(t) {
    const { window } = new JSDOM(markup, {
        url: 'https://example.org/',
        runScripts: 'outside-only'
    })
    t.after(() => window.close())
    window.eval(jquery)
    window.eval(plugin)
    const form = window.document.querySelector('form')
    return { window, form, defaults: collectDomFormDefaultValues(form) }
}

for (const [prefix, arraySeparator] of [
    [null, undefined],
    ['', undefined],
    ['role=a', ';'],
    ['map+view', false]
]) {
    test(
        'React and jQuery exchange hashes with prefix ' +
            prefix +
            ' and separator ' +
            arraySeparator,
        (t) => {
            const { window, form, defaults } = setup(t)
            const keep = prefix !== null
            const options = { keep1stHash: keep, noUseStorage: 1, arraySeparator }
            const values = {
                'q + %': "Київ, C++ / 50% & #= !'()*~ 🗺️",
                enabled: false,
                visible: true,
                role: 'b',
                'tags[]': ['a,b', 'C++', 'two words', 'x;y', '["item"]'],
                flags: ['a,b', 'c+d'],
                notes: 'first line\nsecond line'
            }
            const body = serializeFormValuesToUrlHash(values, defaults, arraySeparator)
            const reactHash = keep ? '#' + prefix + '&' + body.slice(1) : body

            window.location.hash = reactHash
            const $form = window.jQuery(form)
            window.loadForm($form, options)
            assert.deepEqual(collectDomFormValues(form), values)
            assert.equal(window.saveForm($form, options), reactHash)

            // Change the DOM independently so the reverse test cannot just echo the original link.
            form.querySelector('textarea').value = 'Wi-Fi + 5 GHz'
            form.querySelector('select').options[1].selected = false
            const edited = collectDomFormValues(form)
            const jqueryHash = window.saveForm($form, options)
            const restored = readFormValuesFromUrlHash(
                jqueryHash,
                defaults,
                false,
                keep,
                arraySeparator
            )
            assert.deepEqual(restored, edited)
            form.reset()
            restoreDomFormValues(form, restored)
            assert.deepEqual(collectDomFormValues(form), edited)
        }
    )
}

test('omitted arrays and strings clear nonempty defaults in a shared link', (t) => {
    const { window, form } = setup(t)
    form.querySelector('select').options[0].defaultSelected = true
    form.querySelector('[name=flags]').defaultChecked = true
    form.querySelector('textarea').defaultValue = 'previous'
    const defaults = collectDomFormDefaultValues(form)
    window.location.hash = '#visible=1'
    const options = { noUseStorage: 1 }
    window.loadForm(window.jQuery(form), options)
    assert.deepEqual(
        collectDomFormValues(form),
        readFormValuesFromUrlHash(window.location.hash, defaults)
    )
    assert.equal(window.saveForm(window.jQuery(form), options), '#visible=1')
})
