import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { test } from 'node:test'
import { URL } from 'node:url'

const require = createRequire(new URL('../jquery/package.json', import.meta.url))
const { JSDOM } = require('jsdom')
const { parse } = require('acorn')
const base = 'https://form-saver.utilmind.com'

function readAsset(path) {
    const file = path.endsWith('/') ? path + 'index.html' : path
    return readFileSync(join('demo/dist', file), 'utf8')
}

for (const path of ['/', '/jquery/', '/react/', '/react/about/']) {
    test('serves local links and assets for ' + path, (t) => {
        const { window } = new JSDOM(readAsset(path), { url: base + path })
        t.after(() => window.close())
        const document = window.document
        assert.equal(document.querySelectorAll('.mast').length, 1)
        if (path === '/' || path === '/jquery/') {
            const plugin = document.querySelectorAll('script[src^="/assets/form-saver.js"]')
            assert.equal(plugin.length, 1)
            const { version } = require('../jquery/package.json')
            assert.equal(plugin[0].getAttribute('src'), '/assets/form-saver.js?v=' + version)
        }

        const repo = document.querySelector('.mast .repo')
        assert.equal(repo.href, 'https://github.com/utilmind/form-saver')
        assert.equal(repo.textContent.trim(), 'GitHub')
        assert.ok(repo.querySelector('svg[aria-hidden="true"] path'))
        for (const element of document.querySelectorAll('[src], [href]')) {
            const url = new URL(element.src || element.href)
            if (url.origin === base) {
                assert.ok(readAsset(url.pathname).length)
            }
        }
    })
}

for (const mode of ['local', 'session', 'url']) {
    test('saves and resets a jQuery form in ' + mode + ' mode', async (t) => {
        const { window } = new JSDOM(readAsset('/jquery/'), {
            url: base + '/jquery/?mode=' + mode,
            runScripts: 'outside-only'
        })
        t.after(() => window.close())

        for (const script of window.document.scripts) {
            const source = readAsset(new URL(script.src).pathname)
            window.eval(source)
        }

        const $ = window.jQuery
        $('#query').val('C++ & maps').trigger('change')
        await new Promise((resolve) => window.setTimeout(resolve, 200))
        assert.equal(
            new window.URLSearchParams(window.location.hash.slice(1)).get('searchQuery'),
            'C++ & maps'
        )
        assert.equal(window.localStorage.length, mode === 'local' ? 1 : 0)
        assert.equal(window.sessionStorage.length, mode === 'session' ? 1 : 0)
        $('#reset-values').trigger('click')
        assert.equal($('#query').val(), '')
        $('#clear').trigger('click')
        await new Promise((resolve) => window.setTimeout(resolve, 200))
        assert.equal(window.location.hash, '')
        assert.equal(window.localStorage.length + window.sessionStorage.length, 0)
    })
}

test('demo scripts use ES5 syntax and explicit semicolons', () => {
    for (const file of ['draft.js', 'playground.js']) {
        parse(readAsset('/assets/' + file), {
            ecmaVersion: 5,
            locations: true,
            onInsertedSemicolon: (_, location) => {
                assert.fail(file + ' needs a semicolon at line ' + location.line)
            }
        })
    }
})
