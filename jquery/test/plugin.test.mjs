import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { describe, test } from 'node:test'
import { URL } from 'node:url'
import { parse } from 'acorn'
import { JSDOM } from 'jsdom'

const require = createRequire(import.meta.url)
const jquery = readFileSync(require.resolve('jquery'), 'utf8')
const pkg = require('../dist/package.json')

function loadPlugin(t, source) {
    const dom = new JSDOM('<form id="filters"><input name="category"></form>', {
        url: 'https://example.com/#50.4501,30.5234,12z&category=cafes',
        runScripts: 'outside-only'
    })
    const { window } = dom
    t.after(() => window.close())

    window.eval(jquery)
    window.eval(source)

    return window
}

test('the distribution exposes both browser files and keeps jQuery external', () => {
    const workspace = require('../package.json')
    assert.equal(pkg.name, workspace.name)
    assert.equal(pkg.version, workspace.version)
    assert.deepEqual(pkg.peerDependencies, workspace.peerDependencies)
    assert.equal(pkg.main, './form-saver.src.js')
    assert.equal(pkg.unpkg, './form-saver.js')
    assert.equal(pkg.jsdelivr, pkg.unpkg)
    assert.equal(pkg.private, undefined)
    assert.equal(pkg.devDependencies, undefined)
    assert.equal(pkg.scripts, undefined)
    assert.equal(
        readFileSync(require.resolve('../dist'), 'utf8'),
        readFileSync(require.resolve('..'), 'utf8')
    )
})

for (const file of [pkg.main, pkg.unpkg]) {
    const source = readFileSync(new URL('../dist/' + file, import.meta.url), 'utf8')

    describe(file, () => {
        test('loads as a classic ES5 script', (t) => {
            parse(source, { ecmaVersion: 5 })
            const window = loadPlugin(t, source)
            assert.equal(typeof window.jQuery.fn.initFormSaver, 'function')
            assert.equal(typeof window.jQuery.fn.saveForm, 'function')
            assert.equal(typeof window.loadForm, 'function')
            assert.equal(typeof window.saveForm, 'function')
        })

        test('the package entry loads after jQuery and preserves the map position', (t) => {
            const window = loadPlugin(t, source)
            window.localStorage.setItem('map-filters', 'invalid JSON')

            const form = window.jQuery('#filters')
            form.initFormSaver({ storageKey: 'map-filters', keep1stHash: true, noUseStorage: 1 })

            const category = form.find('[name="category"]')
            assert.equal(category.val(), 'cafes')

            category.val('parks').trigger('change')
            assert.equal(window.location.hash, '#50.4501,30.5234,12z&category=parks')
        })

        test('the plugin restores saved fields without utilmind commons', (t) => {
            const window = loadPlugin(t, source)
            window.history.replaceState(null, '', '/')
            window.localStorage.setItem('filters', JSON.stringify({ category: 'shops' }))

            const form = window.jQuery('#filters')
            form.initFormSaver({ storageKey: 'filters', noUseHash: 1 })
            assert.equal(form.find('[name="category"]').val(), 'shops')
        })

        test('the plugin honors an existing parseJSON helper', (t) => {
            const window = loadPlugin(t, source)
            window.localStorage.setItem('filters', 'custom')
            window.parseJSON = (value) => {
                assert.equal(value, 'custom')
                return { category: 'parks' }
            }

            const form = window.jQuery('#filters')
            form.initFormSaver({ storageKey: 'filters', noUseHash: 1 })
            assert.equal(form.find('[name="category"]').val(), 'parks')
        })

        test('flushes to session storage on unload without changing the URL', (t) => {
            const window = loadPlugin(t, source)
            const form = window.jQuery('#filters')
            const originalURL = window.location.href
            form.initFormSaver({ storageKey: 'filters', noUseHash: 1, noUseStorage: -1 })
            form.find('input').val('tea & coffee')
            window.dispatchEvent(new window.Event('beforeunload'))

            const saved = JSON.parse(window.sessionStorage.getItem('filters'))
            assert.equal(saved.category, 'tea & coffee')
            assert.equal(window.localStorage.getItem('filters'), null)
            assert.equal(window.location.href, originalURL)
        })
    })
}
