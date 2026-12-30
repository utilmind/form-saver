import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { test } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import { URL, URLSearchParams } from 'node:url'

const require = createRequire(new URL('../jquery/package.json', import.meta.url))
const { JSDOM, VirtualConsole } = require('jsdom')
const { parse } = require('acorn')
const base = 'https://form-saver.utilmind.com'

function readAsset(path) {
    const file = path.endsWith('/') ? path + 'index.html' : path
    return readFileSync(join('demo/dist', file), 'utf8')
}

for (const path of ['/', '/vanilla/', '/vanilla/lite/', '/jquery/', '/react/', '/react/about/']) {
    test('serves local links and assets for ' + path, (t) => {
        const { window } = new JSDOM(readAsset(path), { url: base + path })
        t.after(() => window.close())
        const document = window.document
        assert.equal(document.querySelectorAll('.mast').length, 1)
        assert.ok(document.querySelector('.mast a[href="/vanilla/"]'))
        if (path === '/' || path.startsWith('/vanilla/')) {
            const { version } = require('../vanilla/package.json')
            const file = path === '/vanilla/' ? 'form-saver.min.js' : 'form-saver.lite.min.js'
            const scripts = [...document.querySelectorAll('script[src]')]
            assert.equal(scripts.length, 2)
            assert.equal(new URL(scripts[0].src).pathname, '/assets/' + file)
            assert.equal(new URL(scripts[0].src).searchParams.get('v'), version)
        }
        if (path === '/jquery/') {
            const plugin = document.querySelectorAll('script[src^="/assets/form-saver.js"]')
            assert.equal(plugin.length, 1)
            const { version } = require('../jquery/package.json')
            assert.equal(new URL(plugin[0].src).searchParams.get('v'), version)
        }

        const repo = document.querySelector('.mast .repo')
        assert.equal(repo.href, 'https://github.com/utilmind/form-saver')
        assert.equal(repo.textContent.trim(), 'GitHub')
        assert.ok(repo.querySelector('svg[aria-hidden="true"] path'))
        for (const element of document.querySelectorAll('[src], [href]')) {
            const url = new URL(element.src || element.href)
            if (url.origin === base) {
                assert.ok(readAsset(url.pathname).length)
                if (url.pathname.startsWith('/assets/')) {
                    assert.match(url.searchParams.get('h'), /^[a-f0-9]{12}$/)
                }
            }
        }
    })
}

for (const mode of ['local', 'session', 'url']) {
    test('saves and resets a jQuery form in ' + mode + ' mode', async (t) => {
        const { window } = new JSDOM(readAsset('/jquery/'), {
            url: base + '/jquery/?mode=' + mode + '#city=Berlin',
            runScripts: 'outside-only'
        })
        t.after(() => window.close())

        for (const script of window.document.scripts) {
            const source = readAsset(new URL(script.src).pathname)
            window.eval(source)
        }

        const $ = window.jQuery
        const city = $('#city')
        assert.equal(city.typeahead('val'), 'Berlin')
        city.trigger('focus').val('Lo').trigger('input')
        $('.tt-suggestion').first().trigger('click')
        assert.equal(city.typeahead('val'), 'London')
        await delay(200)
        assert.equal(
            new window.URLSearchParams(window.location.hash.slice(1)).get('city'),
            'London'
        )
        $('#query').val('C++ & maps').trigger('change')
        await delay(200)
        assert.equal(
            new window.URLSearchParams(window.location.hash.slice(1)).get('searchQuery'),
            'C++ & maps'
        )
        assert.equal(window.localStorage.length, mode === 'local' ? 1 : 0)
        assert.equal(window.sessionStorage.length, mode === 'session' ? 1 : 0)
        $('#clear-values').trigger('click')
        assert.equal(city.typeahead('val'), '')
        assert.equal($('#query').val(), '')
        assert.equal($('#settings :checked').length, 0)
        assert.equal($('#density')[0].selectedIndex, -1)
        assert.equal(
            new window.URLSearchParams(window.location.hash.slice(1)).get('searchQuery'),
            ''
        )
        $('#reset-values').trigger('click')
        assert.equal(city.typeahead('val'), 'Paris')
        assert.equal($('#query').val(), 'City guide')
        assert.equal($('[name=mode]:checked').val(), 'basic')
        assert.ok($('[name=emailNotifications]').prop('checked'))
        assert.equal($('#density').val(), 'comfortable')
        $('#clear').trigger('click')
        await new Promise((resolve) => window.setTimeout(resolve, 200))
        assert.equal($('#query').val(), 'City guide')
        assert.equal(window.location.hash, '')
        assert.equal(window.localStorage.length + window.sessionStorage.length, 0)
    })
}

test('demo scripts use ES5 syntax and explicit semicolons', () => {
    for (const file of ['draft.js', 'playground.js', 'vanilla.js']) {
        parse(readAsset('/assets/' + file), {
            ecmaVersion: 5,
            locations: true,
            onInsertedSemicolon: (_, location) => {
                assert.fail(file + ' needs a semicolon at line ' + location.line)
            }
        })
    }
})

function openDemo(t, path, initial = {}) {
    // jsdom reports reload as an unimplemented navigation. Check the state at that point.
    const virtualConsole = new VirtualConsole()
    virtualConsole.on('jsdomError', (error) => {
        if (!error.message.includes('navigation')) {
            throw error
        }
    })
    const { window } = new JSDOM(readAsset(path.split('#')[0]), {
        virtualConsole,
        url: base + path,
        runScripts: 'outside-only'
    })
    t.after(() => window.close())
    for (const [key, data] of Object.entries(initial)) {
        window.localStorage.setItem(key, JSON.stringify(data))
    }
    for (const script of window.document.querySelectorAll('script[src]')) {
        window.eval(readAsset(new URL(script.src).pathname))
    }
    assert.equal(window.jQuery, undefined)
    return window
}

test('Lite restores the old home draft, saves input and clears the note', async (t) => {
    const key = 'form-saver-demo-note'
    const { document, localStorage, Event } = openDemo(t, '/', {
        [key]: { values: { note: 'Existing draft' }, meta: { savedAt: 1 } }
    })
    const note = document.querySelector('#note')
    assert.equal(note.value, 'Existing draft')
    assert.equal(document.querySelector('#saved').textContent, 'Restored')
    note.value = 'New draft'
    note.dispatchEvent(new Event('input', { bubbles: true }))
    await delay(200)
    assert.equal(JSON.parse(localStorage.getItem(key)).values.note, 'New draft')
    document.querySelector('#erase').click()
    assert.equal(note.value, '')
    assert.equal(JSON.parse(localStorage.getItem(key)).values.note, '')
})

for (const build of ['full', 'lite']) {
    test('Vanilla ' + build + ' saves, restores, resets and clears filters', async (t) => {
        const full = build === 'full'
        const path = full ? '/vanilla/' : '/vanilla/lite/#untouched'
        const { document, location, localStorage, Event } = openDemo(t, path)
        const key = 'form-saver-demo-' + build
        assert.equal(document.querySelector('#sharing').hidden, !full)
        const city = document.querySelector('#city')
        city.value = 'C++ & São Paulo'
        city.dispatchEvent(new Event('input', { bubbles: true }))
        document.querySelector('[value="Parks"]').click()
        document.querySelector('[value="Cafés"]').click()
        await delay(200)
        const draft = JSON.parse(localStorage.getItem(key))
        assert.equal(draft.values.city, city.value)
        assert.deepEqual(draft.values.places, ['Parks', 'Cafés'])
        assert.equal(document.querySelector('#hash').textContent, location.hash)
        if (!full) {
            assert.equal(location.hash, '#untouched')
        }
        const restored = full
            ? openDemo(t, path + location.hash)
            : openDemo(t, path, { [key]: draft })
        assert.equal(restored.document.querySelector('#city').value, city.value)
        assert.ok(restored.document.querySelector('[value="Cafés"]').checked)
        document.querySelector('#clear-values').click()
        assert.equal(city.value, '')
        assert.equal(document.querySelector('[value="Parks"]').checked, false)
        assert.equal(document.querySelector('#sort').selectedIndex, -1)
        assert.equal(document.querySelector('[name=open]').checked, false)
        assert.equal(JSON.parse(localStorage.getItem(key)).values.city, '')
        if (full) {
            assert.equal(new URLSearchParams(location.hash.slice(1)).get('city'), '')
        }
        document.querySelector('#reset-values').click()
        assert.equal(city.value, 'Paris')
        assert.equal(document.querySelector('#sort').value, 'distance')
        assert.ok(document.querySelector('[name=open]').checked)
        city.value = 'Berlin'
        city.dispatchEvent(new Event('input', { bubbles: true }))
        const reload = document.querySelector('button[type="submit"]')
        reload.click()
        assert.equal(JSON.parse(localStorage.getItem(key)).values.city, 'Berlin')
        if (full) {
            assert.match(location.hash, /city=Berlin/)
        }
        document.querySelector('#clear').click()
        reload.click()
        assert.equal(localStorage.getItem(key), null)
        assert.equal(location.hash, full ? '' : '#untouched')
    })
}
