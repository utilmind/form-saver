// Exercise the built libraries in both directions, without a shared runtime dependency.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import process from 'node:process'
import test from 'node:test'
import { URL } from 'node:url'

import {
    collectDomFormDefaultValues,
    collectDomFormValues,
    createFormUrl,
    restoreDomFormValues,
    serializeFormValuesToUrlHash
} from '../react/dist/index.js'
import { readFormValuesFromUrlHash } from '../react/dist/core/urlHash.js'

const require = createRequire(new URL('../jquery/package.json', import.meta.url))
const { JSDOM } = require('jsdom')
const jquery = readFileSync(process.env.JQUERY_FILE || require.resolve('jquery'), 'utf8')
const plugin = readFileSync(new URL('../jquery/dist/form-saver.js', import.meta.url), 'utf8')

const vanilla = readFileSync(new URL('../vanilla/dist/form-saver.min.js', import.meta.url), 'utf8')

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
    window.eval(vanilla)
    const form = window.document.querySelector('form')
    return { window, form, defaults: collectDomFormDefaultValues(form) }
}

for (const adapter of ['jquery', 'vanilla']) {
    test(adapter + ' resets an omitted radio group without selecting its empty option', (t) => {
        const { window, form } = setup(t)
        form.innerHTML = `<input name="status" type="radio" value="yes" checked>
            <input name="status" type="radio" value="">
            <input name="city">`
        window.history.replaceState(null, '', '#city=Rome')
        const options = { storage: false, urlHash: { resetMissing: true } }
        if (adapter === 'vanilla') {
            window.FormSaver.init(form, options)
        } else {
            window.jQuery(form).initFormSaver(options)
        }
        assert.equal(form.querySelector(':checked'), null)
    })

    test(adapter + ' clears radio links even with an empty option and a checked default', (t) => {
        const { window, form } = setup(t)
        form.innerHTML = `<input name="status" type="radio" value="yes" checked>
            <input name="status" type="radio" value="">
            <input name="status" type="radio" value="null">
            <input name="city" value="Paris">`
        window.history.replaceState(null, '', '#status=&city=')
        const options = { storage: false, urlHash: true }
        if (adapter === 'vanilla') {
            window.FormSaver.init(form, options)
        } else {
            window.jQuery(form).initFormSaver(options)
        }
        const selected = () => form.querySelector(':checked')?.value ?? null
        assert.equal(selected(), null)
        assert.equal(form.elements.city.value, '')
        for (const [hash, expected] of [
            ['#status=null', 'null'],
            ['#city=Rome', 'null'],
            ['#status=yes&status=', null]
        ]) {
            window.history.replaceState(null, '', hash)
            window.dispatchEvent(new window.HashChangeEvent('hashchange'))
            assert.equal(selected(), expected, hash)
        }
    })

    test(
        adapter + ' distinguishes boolean URL tokens from radio and checkbox option values',
        (t) => {
            const { window, form } = setup(t)
            form.innerHTML = `<input name="enabled" type="checkbox" checked>
            <input name="status" type="radio" value="null">
            <input name="status" type="radio" value="false">
            <input name="flags" type="checkbox" value="false">
            <input name="flags" type="checkbox" value="off">`
            const options = { storage: false, urlHash: { writeEmpty: true } }
            const target = window.jQuery(form)
            const saver = adapter === 'vanilla' ? window.FormSaver.init(form, options) : null
            const check = (token, enabled, status) => {
                window.history.replaceState(
                    null,
                    '',
                    '#enabled=' + token + '&status=' + status + '&flags=false,off'
                )
                if (saver) {
                    saver.loadForm()
                } else {
                    window.loadForm(target, options)
                }
                assert.equal(form.elements.enabled.checked, enabled, token)
                assert.equal(form.querySelector('input[type=radio]:checked')?.value ?? '', status)
                assert.deepEqual(collectDomFormValues(form).flags, ['false', 'off'])
                const expected =
                    '#enabled=' + Number(enabled) + '&status=' + status + '&flags=false,off'
                if (saver) {
                    saver.saveForm()
                    assert.equal(window.location.hash, expected)
                } else {
                    assert.equal(window.saveForm(target, options), expected)
                }
            }
            check('0', false, '')
            check('1', true, 'null')
            check('', false, '')
            for (const token of [
                'false',
                'OFF',
                'no',
                'disabled',
                'yes',
                'true',
                'on',
                '2',
                '01',
                '+1+'
            ]) {
                check(token, false, 'false')
            }
            saver?.destroy()
        }
    )
}

for (const writeEmpty of [false, true]) {
    for (const adapter of ['jquery', 'vanilla']) {
        test(adapter + ' keeps a cleared single select with writeEmpty=' + writeEmpty, (t) => {
            const { window, form } = setup(t)
            form.innerHTML =
                '<select name="color"><option>Red</option><option>Green</option></select>'
            const color = form.elements.color
            assert.equal(collectDomFormDefaultValues(form).color, 'Red')
            window.history.replaceState(null, '', '#color=')
            const options = { storageKey: 'draft', debounceMs: 0, urlHash: { writeEmpty } }
            const saver =
                adapter === 'jquery'
                    ? window.jQuery(form).initFormSaver(options)
                    : window.FormSaver.init(form, options)
            assert.equal(color.selectedIndex, -1)
            saver.saveForm()
            assert.equal(JSON.parse(window.localStorage.getItem('draft')).values.color, '')
            assert.equal(window.location.hash, writeEmpty ? '#color=' : '')
            assert.equal(collectDomFormValues(form).color, '')
            assert.equal(collectDomFormDefaultValues(form).color, 'Red')
            window.history.replaceState(null, '', '/')
            form.reset()
            assert.equal(color.value, 'Red')
            if (adapter === 'jquery') {
                window.loadForm(form, options)
            } else {
                saver.loadForm()
            }
            assert.equal(color.selectedIndex, -1)
        })
    }
}

test('special text and checkbox names round-trip between jQuery, Vanilla Full and React', (t) => {
    const { window, form } = setup(t)
    form.innerHTML = `<input name="constructor"><input name="toString">
        <input type="checkbox" name="__proto__" value="a">
        <input type="checkbox" name="__proto__" value="b">`
    const expected = { constructor: 'Paris', toString: 'France', ['__proto__']: ['a', 'b'] }
    const hash = '#constructor=Paris&toString=France&__proto__=a,b'
    window.history.replaceState(null, '', hash)
    const saver = window.FormSaver.init(form, { storageKey: 'draft', urlHash: true })
    assert.deepEqual(collectDomFormValues(form), expected)
    saver.saveForm()
    assert.deepEqual(JSON.parse(window.localStorage.getItem('draft')).values, expected)
    window.history.replaceState(null, '', '/')
    saver.restoreUrlHashFromStorage()
    assert.equal(window.location.hash, hash)
    form.reset()
    const options = { storageKey: 'jquery', debounceMs: 0, urlHash: true }
    const $form = window.jQuery(form)
    window.loadForm($form, options)
    assert.deepEqual(collectDomFormValues(form), expected)
    assert.equal(window.saveForm($form, options), hash)
    const stored = JSON.parse(window.localStorage.getItem(options.storageKey)).values
    assert.deepEqual(JSON.parse(stored.__proto__), ['a', 'b'])
    assert.deepEqual(readFormValuesFromUrlHash(hash, collectDomFormDefaultValues(form)), expected)
})

for (const adapter of ['Vanilla Full', 'jQuery']) {
    test(adapter + ' preserves router state when updating a form hash', (t) => {
        const { window, form } = setup(t)
        const { history, location } = window
        const route = { route: 17, scroll: { y: 150 } }
        history.replaceState(route, '', '/settings?tab=map#map&notes=Riga')
        const length = history.length
        const saver =
            adapter === 'Vanilla Full'
                ? window.FormSaver.init(form, {
                      storage: false,
                      urlHash: { keepPrefix: true }
                  })
                : null
        const save = () => {
            if (saver) {
                saver.saveForm()
            } else {
                window.saveForm(window.jQuery(form), {
                    storage: false,
                    urlHash: { keepPrefix: true }
                })
            }
        }
        const notes = form.querySelector('textarea')
        notes.value = 'Bonn'
        save()
        assert.equal(location.hash, '#map&notes=Bonn')
        assert.deepEqual(history.state, route)

        history.replaceState(false, '', location.href)
        notes.value = ''
        save()
        assert.equal(location.pathname + location.search + location.hash, '/settings?tab=map#map')
        assert.equal(history.state, false)
        assert.equal(history.length, length)
    })
}

test('both adapters normalize interleaved arrays and literal &= without changing scalar commas', (t) => {
    const { window, form } = setup(t)
    form.innerHTML = `<input name="city"><select name="a" multiple>
        <option value="&amp;=">first</option><option value="x,y">second</option></select>
        <input name="b" type="checkbox" value="red"><input name="b" type="checkbox" value="blue">
        <input name="tail">`
    const options = { storage: false, urlHash: { keepPrefix: true, writeEmpty: true } }
    const mixed = '#&?city=old&a=%26%3D&b=red,blue&%61=x%2Cy&city=a,b=c'
    const expected = '#&city=a%2Cb%3Dc&a=%26%3D,x%2Cy&b=red,blue&tail='
    window.history.replaceState(null, '', mixed)
    const saver = window.FormSaver.init(form, options)
    saver.saveForm()
    assert.equal(window.location.hash, expected)
    saver.destroy()
    form.reset()
    window.history.replaceState(null, '', mixed)
    window.loadForm(form, options)
    assert.equal(window.saveForm(form, options), expected)
    const values = readFormValuesFromUrlHash(
        mixed,
        { city: '', a: [], b: [], tail: '' },
        false,
        true
    )
    assert.equal(serializeFormValuesToUrlHash(values, {}, true), '#' + expected.slice(2))
})

for (const prefix of [null, '', 'role=a', 'map+view']) {
    test('React, jQuery and Vanilla exchange hashes with prefix ' + prefix, (t) => {
        const { window, form, defaults } = setup(t)
        const keep = prefix !== null
        const options = { storage: false, urlHash: { keepPrefix: keep } }
        const values = {
            'q + %': "Київ, C++ / 50% & #= !'()*~ 🗺️",
            enabled: false,
            visible: true,
            role: 'b',
            'tags[]': ['a,b', 'C++', 'two words', 'x;y', '["item"]'],
            flags: ['a,b', 'c+d'],
            notes: 'first line\nsecond line'
        }
        const body = serializeFormValuesToUrlHash(values, defaults)
        const reactHash = keep ? '#' + prefix + '&' + body.slice(1) : body

        // Repeated names and comma lists may coexist. Each writer must normalize them.
        const mixed = reactHash.replace('a%2Cb,C%2B%2B', 'a%2Cb&tags%5B%5D=C%2B%2B')
        assert.notEqual(mixed, reactHash)
        window.history.replaceState(null, '', mixed)
        const saver = window.FormSaver.init(form, options)
        assert.deepEqual(collectDomFormValues(form), values)
        window.history.replaceState(null, '', keep && prefix ? '#' + prefix : '/')
        saver.saveForm()
        assert.equal(window.location.hash, reactHash)
        window.history.replaceState(null, '', mixed)
        form.reset()
        const $form = window.jQuery(form)
        window.loadForm($form, options)
        assert.deepEqual(collectDomFormValues(form), values)
        assert.equal(window.saveForm($form, options), reactHash)

        // Change the DOM independently so the reverse test cannot just echo the original link.
        form.querySelector('textarea').value = 'Wi-Fi + 5 GHz'
        form.querySelector('select').options[1].selected = false
        const edited = collectDomFormValues(form)
        const jqueryHash = window.saveForm($form, options)
        form.reset()
        window.history.replaceState(null, '', jqueryHash)
        saver.loadForm()
        assert.deepEqual(collectDomFormValues(form), edited)
        form.querySelector('textarea').value = 'Vanilla + React'
        saver.saveForm()
        const fromVanilla = collectDomFormValues(form)
        const vanillaHash = window.location.hash
        saver.destroy()
        form.reset()
        window.loadForm($form, options)
        assert.deepEqual(collectDomFormValues(form), fromVanilla)
        assert.deepEqual(readFormValuesFromUrlHash(vanillaHash, defaults, false, keep), fromVanilla)
        const restored = readFormValuesFromUrlHash(jqueryHash, defaults, false, keep)
        assert.deepEqual(restored, edited)
        form.reset()
        restoreDomFormValues(form, restored)
        assert.deepEqual(collectDomFormValues(form), edited)
    })
}

for (const resetMissing of [false, true]) {
    for (const writeEmpty of [false, true]) {
        test(`partial map links with resetMissing=${resetMissing}, writeEmpty=${writeEmpty}`, (t) => {
            const { window, form } = setup(t)
            form.innerHTML = `<input name="city"><input name="font" value="Arial">
                <input type="checkbox" name="show" checked><input type="checkbox" name="hide">
                <input type="checkbox" name="flags" value="a"><input type="checkbox" name="flags" value="b">
                <select name="tags" multiple><option>a</option></select>
                <input type="radio" name="role" value="a"><textarea name="notes"></textarea>
                <input class="no-save" name="secret"><input type="password" name="password">`
            const hash = '#map&city=Paris'
            const expected =
                hash +
                (resetMissing ? (writeEmpty ? '&font=' : '') : '&font=Arial') +
                (writeEmpty ? '&show=1&hide=0&flags=&tags=&role=&notes=' : '')
            window.history.replaceState(null, '', hash)
            const saver = window.FormSaver.init(form, {
                storage: false,
                urlHash: { keepPrefix: true, resetMissing, writeEmpty }
            })
            saver.saveForm()
            assert.equal(window.location.hash, expected)
            const values = collectDomFormValues(form)
            assert.equal(
                serializeFormValuesToUrlHash(values, collectDomFormDefaultValues(form), writeEmpty),
                expected.replace('#map&', '#')
            )
            saver.destroy()
            form.reset()
            window.history.replaceState(null, '', hash)
            const options = {
                storage: false,
                urlHash: { keepPrefix: true, resetMissing, writeEmpty }
            }
            const $form = window.jQuery(form)
            window.loadForm($form, options)
            assert.deepEqual(collectDomFormValues(form), values)
            assert.equal(window.saveForm($form, options), expected)
            if (writeEmpty) {
                form.elements.show.checked = false
                form.elements.hide.checked = true
                form.elements.flags[0].checked = true
                form.elements.tags.options[0].selected = true
                form.elements.role.checked = true
                form.elements.notes.value = 'old'
                window.loadForm($form, options)
                assert.deepEqual(collectDomFormValues(form), values)
            }
        })
    }
}

for (const area of ['localStorage', 'sessionStorage', 'URL-only']) {
    test('partial links restore the same snapshot with ' + area, (t) => {
        const { window, form } = setup(t)
        form.querySelector('select').options[0].defaultSelected = true
        form.querySelector('[name=flags]').defaultChecked = true
        form.querySelector('textarea').defaultValue = 'previous'
        const defaults = collectDomFormDefaultValues(form)
        const hash = '#visible=1'
        window.location.hash = hash
        const options = {
            storageKey: 'draft',
            storage: area === 'URL-only' ? false : area === 'sessionStorage' ? 'session' : 'local',
            urlHash: { resetMissing: true }
        }
        if (area !== 'URL-only') {
            window[area].setItem(
                'draft',
                JSON.stringify({
                    values: {
                        notes: 'old',
                        enabled: 0,
                        role: 'a',
                        flags: '["a,b"]',
                        'tags[]': '["C++"]'
                    },
                    meta: { savedAt: 1 }
                })
            )
        }
        window.loadForm(window.jQuery(form), options)
        assert.deepEqual(collectDomFormValues(form), readFormValuesFromUrlHash(hash, defaults))
        assert.equal(window.saveForm(window.jQuery(form), { storage: false, urlHash: false }), hash)
        const jqueryValues = collectDomFormValues(form)
        form.reset()
        window.history.replaceState(null, '', hash)
        const saver = window.FormSaver.init(form, {
            storageKey: 'vanilla',
            storage: area === 'URL-only' ? false : area === 'sessionStorage' ? 'session' : 'local',
            urlHash: { resetMissing: true }
        })
        assert.deepEqual(collectDomFormValues(form), jqueryValues)
        saver.destroy()
    })
}

test('a React location link patches a jQuery draft without sharing the other settings', (t) => {
    const { window, form } = setup(t)
    const base = 'https://example.org/?tab=admin#map&stale=1'
    const url = createFormUrl(
        base,
        { city: 'New York', country: 'USA', notes: '', 'tags[]': [], visible: false },
        { keepPrefix: true }
    )
    assert.equal(
        url,
        'https://example.org/?tab=admin#map&city=New+York&country=USA&notes=&tags%5B%5D=&visible=0'
    )
    assert.equal(
        window.FormSaver.createFormUrl(
            base,
            { city: 'New York', country: 'USA', notes: '', 'tags[]': [], visible: false },
            { keepPrefix: true }
        ),
        url
    )
    window.history.replaceState(null, '', url)
    const $form = window
        .jQuery(form)
        .append('<input name="city"><input name="country"><input name="font">')
    window.localStorage.setItem(
        'poster',
        JSON.stringify({
            values: {
                city: 'Berlin',
                font: 'Arial',
                visible: 1,
                notes: 'draft',
                'tags[]': '["C++"]'
            },
            meta: { savedAt: 1 }
        })
    )
    $form.initFormSaver({ storageKey: 'poster', urlHash: { keepPrefix: true } })
    const values = collectDomFormValues(form)
    assert.equal(values.city, 'New York')
    assert.equal(values.font, 'Arial')
    assert.equal(values.notes, '')
    assert.equal(values.visible, false)
    assert.deepEqual(values['tags[]'], [])
})
