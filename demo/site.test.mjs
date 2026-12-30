import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import process from 'node:process'
import { test } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import { URL, URLSearchParams } from 'node:url'

const require = createRequire(new URL('../jquery/package.json', import.meta.url))
const { JSDOM, VirtualConsole, requestInterceptor } = require('jsdom')
const { parse } = require('acorn')
const cdn = process.argv.includes('--cdn')
const base = 'https://form-saver.utilmind.com'

function readAsset(path) {
    const file = path.endsWith('/') ? path + 'index.html' : path
    return readFileSync(join('demo/dist', file), 'utf8')
}

const playgrounds = ['/', '/vanilla/', '/vanilla/lite/', '/jquery/', '/react/']

test('publishes the demo preview, sitemap and a map link with filters enabled', (t) => {
    const png = readFileSync('demo/dist/preview.png')
    assert.deepEqual(png, readFileSync('demo/site/preview.png'))
    assert.equal(png.readUInt32BE(16), 1200)
    assert.equal(png.readUInt32BE(20), 630)
    assert.ok(readAsset('/robots.txt').includes('Sitemap: ' + base + '/sitemap.xml'))
    const xml = new JSDOM(readAsset('/sitemap.xml'), { contentType: 'application/xml' })
    const home = new JSDOM(readAsset('/'))
    t.after(() => {
        xml.window.close()
        home.window.close()
    })
    assert.deepEqual(
        Array.from(xml.window.document.querySelectorAll('loc'), (loc) => loc.textContent).sort(),
        playgrounds.map((path) => base + path).sort()
    )
    const doc = home.window.document
    const software = JSON.parse(doc.querySelector('script[type="application/ld+json"]').textContent)
    assert.equal(software.url, base + '/')
    assert.equal(software.image, base + '/preview.png')
    assert.equal(
        doc.querySelector('a[href^="https://map-track-pos.utilmind.com/"]').href,
        'https://map-track-pos.utilmind.com/#50.4501,30.5234,12z&engine=leaflet2&rotate=0&show-hash=1&format=center'
    )
})

const paths = [...playgrounds, '/react/about/']

test('each page has its own title and description', (t) => {
    const documents = paths.map((path) => {
        const { window } = new JSDOM(readAsset(path))
        t.after(() => window.close())
        return window.document
    })
    assert.equal(new Set(documents.map((doc) => doc.title)).size, paths.length)
    assert.equal(
        new Set(documents.map((doc) => doc.querySelector('meta[name="description"]').content)).size,
        paths.length
    )
})

for (const path of paths) {
    test('serves the expected links and assets for ' + path, (t) => {
        const { window } = new JSDOM(readAsset(path), { url: base + path })
        t.after(() => window.close())
        const document = window.document
        assert.ok(document.title.includes('FormSaver'))
        assert.ok(document.querySelector('h1').textContent.trim())
        assert.equal(document.querySelectorAll('link[rel="canonical"]').length, 1)
        assert.equal(document.querySelector('link[rel="canonical"]').href, base + path)
        const meta = (selector) => document.querySelector(selector).content
        const og = (field) => meta(`meta[property="og:${field}"]`)
        assert.equal(og('url'), base + path)
        assert.equal(og('title'), document.title)
        assert.equal(og('description'), meta('meta[name="description"]'))
        assert.equal(og('image'), base + '/preview.png')
        assert.equal(meta('meta[name="twitter:card"]'), 'summary_large_image')
        assert.equal(document.querySelectorAll('.mast').length, 1)
        assert.ok(document.querySelector('.mast a[href="/vanilla/"]'))
        const cdnScripts = document.querySelectorAll('script[src^="https://cdn.jsdelivr.net/"]')
        const loader = document.querySelector('script[data-fallback]')
        const useCdn = cdn && !path.startsWith('/react/')
        assert.equal(cdnScripts.length, useCdn ? 1 : 0)
        assert.equal(!!loader, useCdn)
        if (!path.startsWith('/react/')) {
            const jquery = path === '/jquery/'
            const { name, version } = require(
                jquery ? '../jquery/package.json' : '../vanilla/package.json'
            )
            const file = jquery
                ? 'form-saver.js'
                : path === '/vanilla/'
                  ? 'form-saver.min.js'
                  : 'form-saver.lite.min.js'
            if (useCdn) {
                const dist = jquery ? '' : 'dist/'
                assert.equal(
                    cdnScripts[0].src,
                    `https://cdn.jsdelivr.net/npm/${name}@${version}/${dist}${file}`
                )
                assert.ok(cdnScripts[0].defer && loader.defer)
                const entry = new URL(loader.dataset.demo, base)
                assert.match(entry.searchParams.get('h'), /^[a-f0-9]{12}$/)
                assert.equal(
                    document.querySelectorAll('script[src^="/assets/form-saver"]').length,
                    0
                )
            }
            const local = new URL(
                loader?.dataset.fallback ||
                    document.querySelector('script[src^="/assets/form-saver"]').src,
                base
            )
            assert.equal(local.pathname, '/assets/' + file)
            assert.equal(local.searchParams.get('v'), version)
            assert.match(local.searchParams.get('h'), /^[a-f0-9]{12}$/)
            assert.ok(readAsset(local.pathname).length)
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
        const window = await openDemo(t, '/jquery/?mode=' + mode + '#city=Berlin')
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
    for (const file of ['start.js', 'draft.js', 'playground.js', 'vanilla.js']) {
        parse(readAsset('/assets/' + file), {
            ecmaVersion: 5,
            locations: true,
            onInsertedSemicolon: (_, location) => {
                assert.fail(file + ' needs a semicolon at line ' + location.line)
            }
        })
    }
})

async function openDemo(t, path, initial = {}, failure = null) {
    const url = new URL(path, base)
    const requests = []
    const errors = []
    const virtualConsole = new VirtualConsole()
    virtualConsole.on('jsdomError', (error) => {
        if (
            error.message.includes('navigation') ||
            (failure === 503 && error.message.includes('cdn.jsdelivr.net'))
        ) {
            return
        }
        errors.push(error.message)
    })
    // Execute the generated script tags in order without contacting the CDN or analytics.
    const intercept = requestInterceptor((request) => {
        const asset = new URL(request.url)
        if (asset.hostname === 'www.googletagmanager.com') {
            return new globalThis.Response('')
        }
        requests.push(asset.pathname)
        if (asset.hostname === 'cdn.jsdelivr.net') {
            if (failure) {
                return new globalThis.Response('', { status: failure })
            }
            return new globalThis.Response(readAsset('/assets/' + asset.pathname.split('/').pop()))
        }
        assert.equal(asset.origin, base)
        return new globalThis.Response(readAsset(asset.pathname))
    })
    const { window } = new JSDOM(readAsset(url.pathname), {
        virtualConsole,
        url: url.href,
        runScripts: 'dangerously',
        resources: { interceptors: [intercept] },
        beforeParse(window) {
            for (const [key, data] of Object.entries(initial)) {
                window.localStorage.setItem(key, JSON.stringify(data))
            }
        }
    })
    t.after(() => window.close())
    await new Promise((resolve) => window.addEventListener('load', resolve, { once: true }))
    t.after(() => assert.deepEqual(errors, []))
    assert.equal(requests.filter((p) => p.startsWith('/npm/')).length, cdn ? 1 : 0)
    assert.equal(
        requests.filter((p) => p.startsWith('/assets/form-saver')).length,
        !cdn || failure ? 1 : 0
    )
    if (url.pathname !== '/jquery/') {
        assert.equal(window.jQuery, undefined)
    }
    return window
}

if (cdn) {
    for (const path of ['/', '/vanilla/', '/vanilla/lite/', '/jquery/']) {
        for (const status of [503, 200]) {
            test(
                'falls back on ' + path + ' after an empty HTTP ' + status + ' response',
                async (t) => {
                    const { document, localStorage, Event } = await openDemo(t, path, {}, status)
                    const field = document.querySelector('#note, #query, #city')
                    field.value = 'Offline'
                    field.dispatchEvent(
                        new Event(path === '/jquery/' ? 'change' : 'input', { bubbles: true })
                    )
                    await delay(200)
                    assert.ok(Object.values(localStorage).some((data) => data.includes('Offline')))
                }
            )
        }
    }
}

test('Lite restores the old home draft, saves input and clears the note', async (t) => {
    const key = 'form-saver-demo-note'
    const { document, localStorage, Event } = await openDemo(t, '/', {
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
        const { document, location, localStorage, Event } = await openDemo(t, path)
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
            ? await openDemo(t, path + location.hash)
            : await openDemo(t, path, { [key]: draft })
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
