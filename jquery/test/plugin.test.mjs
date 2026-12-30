import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import process from 'node:process'
import { describe, test } from 'node:test'
import { URL } from 'node:url'
import { parse } from 'acorn'
import { JSDOM } from 'jsdom'

const require = createRequire(import.meta.url)
const jquery = readFileSync(process.env.JQUERY_FILE || require.resolve('jquery'), 'utf8')
const pkg = require('../dist/package.json')

function blockStorage(window, name) {
    Object.defineProperty(window, name, {
        get() {
            throw new window.DOMException('Blocked', 'SecurityError')
        }
    })
}

function draft(values, savedAt = 1) {
    return JSON.stringify({ values, meta: { savedAt } })
}

function loadPlugin(t, source, beforeLoad) {
    const dom = new JSDOM('<form id="filters"><input name="category"></form>', {
        url: 'https://example.com/#50.4501,30.5234,12z&category=cafes',
        runScripts: 'outside-only'
    })
    const { window } = dom
    t.after(() => window.close())

    window.eval(jquery)
    if (process.env.JQUERY_VERSION) {
        assert.equal(window.jQuery.fn.jquery, process.env.JQUERY_VERSION)
    }
    beforeLoad?.(window)
    window.eval(source)

    return window
}

function useClock(t, window) {
    t.mock.timers.enable({ apis: ['setTimeout'] })
    t.mock.method(window, 'setTimeout', globalThis.setTimeout)
    t.mock.method(window, 'clearTimeout', globalThis.clearTimeout)
    return t.mock.timers
}

test('the distribution exposes both browser files and keeps jQuery external', () => {
    const workspace = require('../package.json')
    const readable = readFileSync(require.resolve('../dist'), 'utf8')
    parse(readable, {
        ecmaVersion: 5,
        locations: true,
        onInsertedSemicolon: (_, location) => {
            assert.fail('Missing ES5 semicolon on line ' + location.line)
        }
    })
    assert.equal(pkg.types, './form-saver.d.ts')
    assert.equal(pkg.name, workspace.name)
    assert.equal(pkg.version, workspace.version)
    assert.deepEqual(pkg.peerDependencies, workspace.peerDependencies)
    assert.equal(pkg.main, './form-saver.src.js')
    assert.equal(pkg.unpkg, './form-saver.js')
    assert.equal(pkg.jsdelivr, pkg.unpkg)
    assert.equal(pkg.private, undefined)
    assert.equal(pkg.devDependencies, undefined)
    assert.equal(pkg.scripts, undefined)
    assert.equal(readable, readFileSync(require.resolve('..'), 'utf8'))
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

        test('scans and resets forms with fields named after DOM methods', (t) => {
            const window = loadPlugin(t, source)
            const names = [
                'querySelectorAll',
                'getElementsByClassName',
                'getAttribute',
                'dispatchEvent'
            ]
            const form = window
                .jQuery('#filters')
                .html(
                    names.map((name) => `<input name="${name}" value="A">`).join('') +
                        '<button type="button" class="reset-fields"></button>'
                )
            const root = form[0]
            for (const name of names) {
                Object.defineProperty(root, name, { value: root.elements.namedItem(name) })
            }
            form.initFormSaver({ storageKey: 'draft', debounceMs: 0 })
            window.jQuery(root.elements[0]).val('B').trigger('change')
            assert.equal(JSON.parse(window.localStorage.draft).values.querySelectorAll, 'B')
            form.clearValues()
            assert.equal(root.elements[0].value, '')
            window.jQuery(root.lastElementChild).trigger('click')
            for (const name of names) {
                assert.equal(JSON.parse(window.localStorage.draft).values[name], 'A')
            }
        })

        test('keeps partial reset and check-all usable with shadowed lookup methods', (t) => {
            const window = loadPlugin(t, source)
            const $ = window.jQuery
            const form = $('#filters').html(`
                <div class="group">
                    <input name="getElementsByClassName" value="A">
                    <input type="checkbox" name="getAttribute">
                </div>
                <button type="button" class="check-all" data-within=".group" data-check="1"></button>
                <button type="button" class="reset-fields" data-reset-block=".group"></button>
            `)
            const root = form[0]
            const [text, checkbox, check, reset] = root.elements
            Object.defineProperty(root, text.name, { value: text })
            Object.defineProperty(root, checkbox.name, { value: checkbox })
            form.initFormSaverUtils()
            text.value = 'B'
            $(check).trigger('click')
            assert.equal(checkbox.checked, true)
            $(reset).trigger('click')
            assert.equal(text.value, 'A')
            assert.equal(checkbox.checked, false)
        })

        test('resets single selects and persists their native defaults', (t) => {
            const window = loadPlugin(t, source)
            const form = window.jQuery('#filters').html(`
                <select name="city"><option disabled>Choose</option><option>Paris</option></select>
                <select name="zone"><optgroup disabled><option>West</option></optgroup><option>East</option></select>
                <select name="list" size="3"><option>A</option><option>B</option></select>
                <select name="locked"><option disabled>X</option></select>
                <select name="explicit" size="3"><option>A</option><option selected disabled>B</option></select>
            `)
            form.initFormSaver({
                storageKey: 'draft',
                restoreOnInit: false,
                urlHash: { writeEmpty: true }
            })
            form.clearValues().resetValues()
            assert.deepEqual(
                Array.from(form[0].elements, (field) => field.selectedIndex),
                [1, 1, -1, -1, 1]
            )
            assert.deepEqual(JSON.parse(window.localStorage.draft).values, {
                city: 'Paris',
                zone: 'East',
                list: '',
                locked: '',
                explicit: 'B'
            })
            assert.equal(window.location.hash, '#city=Paris&zone=East&list=&locked=&explicit=B')
        })

        test('round-trips disabled multiple selections through reset, storage and links', (t) => {
            const window = loadPlugin(t, source)
            const html = `<select name="tags" multiple>
                <option disabled selected>A</option>
                <option selected>B</option>
                <optgroup disabled><option selected value="C,D">C</option></optgroup>
                <option disabled>E</option>
            </select>`
            const form = window.jQuery('#filters').html(html)
            form.initFormSaver({ storageKey: 'draft', urlHash: { writeEmpty: true } })
            form.clearValues().resetValues()
            const values = ['A', 'B', 'C,D']
            assert.equal(JSON.parse(window.localStorage.draft).values.tags, JSON.stringify(values))
            assert.equal(window.location.hash, '#tags=A,B,C%2CD')

            for (const urlHash of [false, true]) {
                const copy = window.jQuery('<form>').html(html)
                const select = copy.find('select')[0]
                select.selectedIndex = -1
                copy.initFormSaver({
                    storageKey: 'draft',
                    storage: urlHash ? false : 'local',
                    urlHash
                })
                assert.deepEqual(
                    Array.from(select.selectedOptions, (option) => option.value),
                    values
                )
            }

            form.clearValues()
            assert.equal(JSON.parse(window.localStorage.draft).values.tags, '[]')
            assert.equal(window.location.hash, '#tags=')
        })

        test('saves a disabled-only selection and respects a complete custom select hook', (t) => {
            const window = loadPlugin(t, source)
            const $ = window.jQuery
            const form = $('#filters').html(
                '<select name="tags" multiple><option disabled selected>Tea</option></select>'
            )
            const options = { storage: false }
            assert.equal(window.saveForm(form, options), '#tags=Tea')
            $.valHooks.select.get = () => ['TEA']
            assert.equal(window.saveForm(form, options), '#tags=TEA')

            form.find('select').prepend('<option selected>Milk</option>')
            $.valHooks.select.get = () => ['MILK']
            assert.equal(window.saveForm(form, options), '#tags=MILK,Tea')
        })

        test('partial reset restores single choices and still clears multiple selections', (t) => {
            const window = loadPlugin(t, source)
            const form = window.jQuery('#filters').html(`
                <div class="group">
                    <select name="city"><option disabled>Choose</option><option>Paris</option></select>
                    <select name="tags" multiple><option selected>A</option></select>
                </div>
                <button class="reset-fields" data-reset-block=".group"></button>
            `)
            form.initFormSaverUtils()
            form[0].elements.city.selectedIndex = -1
            form.find('.reset-fields').trigger('click')
            assert.equal(form[0].elements.city.selectedIndex, 1)
            assert.equal(form[0].elements.tags.selectedIndex, -1)
        })

        test('clears and resets managed fields with Typeahead and one save per operation', (t) => {
            const window = loadPlugin(t, source)
            const $ = window.jQuery
            const clock = useClock(t, window)
            const form = $('#filters').html(`
                <input name="city" class="tt-input" value="Paris" data-def="Kyiv">
                <textarea name="note">Hello</textarea>
                <input name="flag" type="checkbox" checked>
                <input name="mode" type="radio" value="null" checked>
                <select name="sort"><option>A<option selected>B</select>
                <select name="tags" multiple><option selected>X<option selected>Y</select>
                <input class="no-reset" name="keep" value="initial">
                <div class="no-save"><input name="secret" value="private"></div>
                <input name="locked" readonly value="original">
                <input name="pass" type="password" value="protected">
                <input type="submit" name="submit" value="Go">`)
            const calls = []
            $.fn.typeahead = function (cmd, value) {
                calls.push([cmd, value])
                return this.val(value).trigger('change')
            }
            const writes = t.mock.method(window.Storage.prototype, 'setItem')
            form.initFormSaver({
                storageKey: 'draft',
                urlHash: { keepPrefix: true, writeEmpty: true },
                restoreOnInit: false
            })
            const fields = form[0].elements
            fields.keep.value = 'edited'
            form.find('.tt-input').val('Berlin').trigger('change')
            const changes = []
            form.find('textarea').on('change', () => changes.push(fields.sort.value))
            const read = () => JSON.parse(window.localStorage.getItem('draft')).values
            assert.equal(form.clearValues(), form)
            assert.equal(fields.city.value, '')
            assert.equal(fields.sort.selectedIndex, -1)
            assert.equal(fields.tags.selectedIndex, -1)
            assert.equal(fields.mode.checked, false)
            assert.equal(fields.flag.checked, false)
            assert.equal(read().city, '')
            assert.equal(read().mode, null)
            assert.equal(read().flag, 0)
            assert.equal(read().sort, '')
            assert.deepEqual(JSON.parse(read().tags), [])
            assert.ok(window.location.hash.startsWith('#50.4501,30.5234,12z&city=&'))
            assert.equal(writes.mock.callCount(), 1)
            assert.equal(form.resetValues(), form)
            clock.tick(31000)
            assert.equal(writes.mock.callCount(), 2)
            assert.deepEqual(changes, ['', 'B'])
            assert.deepEqual(calls, [
                ['val', ''],
                ['val', 'Paris']
            ])
            assert.equal(fields.mode.checked, true)
            assert.equal(fields.flag.checked, true)
            assert.equal(read().mode, 'null')
            assert.equal(read().note, 'Hello')
            assert.deepEqual(JSON.parse(read().tags), ['X', 'Y'])
            assert.equal(fields.keep.value, 'edited')
            assert.equal(fields.secret.value, 'private')
            assert.equal(fields.locked.value, 'original')
            assert.equal(fields.pass.value, 'protected')
            assert.equal(fields.submit.value, 'Go')
        })

        test('clears URL-only forms including empty options and opted-in passwords', (t) => {
            const window = loadPlugin(t, source)
            const form = window
                .jQuery('#filters')
                .html(
                    '<input name="reset" value="Paris"><input name="pass" type="password" value="secret">' +
                        '<select name="size"><option>M<option value="">Choose</select>'
                )
            form.initFormSaver({
                storage: false,
                urlHash: { writeEmpty: true },
                includePasswords: true,
                restoreOnInit: false
            })
            form.clearValues()
            assert.equal(form[0].elements.size.selectedIndex, 1)
            assert.equal(form[0].elements.pass.value, '')
            assert.equal(window.location.hash, '#reset=&pass=&size=')
            form.resetValues()
            assert.equal(form[0].elements.size.selectedIndex, 0)
            assert.equal(form[0].elements.reset.value, 'Paris')
            assert.equal(window.localStorage.length, 0)
        })

        test('keeps ignored subtrees and focused autosave without modern DOM helpers', (t) => {
            const window = loadPlugin(t, source, (page) => {
                page.Element.prototype.closest = undefined
                page.Number.isFinite = undefined
            })
            const clock = useClock(t, window)
            const form = window.jQuery('#filters')
            form.append('<div class="no-save"><input name="secret" value="omit"></div>')
            form.initFormSaver({
                storageKey: 'old',
                restoreOnInit: false,
                autosaveMs: 50,
                urlHash: false
            })
            const input = form.find('[name=category]')
            input[0].focus()
            input.val('Riga').trigger('input')
            clock.tick(50)
            const data = JSON.parse(window.localStorage.getItem('old')).values
            assert.equal(data.category, 'Riga')
            assert.equal(data.secret, undefined)
        })

        test('checks a named key independently of DOM order and restores in DOM order', (t) => {
            const window = loadPlugin(t, source)
            const form = window
                .jQuery('#filters')
                .html(
                    '<select name="city"><option>Paris</option><option>Berlin</option></select>' +
                        '<input name="country" value="France"><textarea name="label">Place</textarea>'
                )
            const changes = []
            form.on('change', (event) => changes.push(event.target.name))
            const hash = window.saveForm(form, { storage: false })
            assert.deepEqual(
                hash
                    .slice(1)
                    .split('&')
                    .map((item) => item.split('=')[0]),
                ['city', 'country', 'label']
            )
            window.history.replaceState(null, '', '#city=Berlin')
            form.initFormSaver({ storage: false, urlHash: { keyField: 'country' } })
            assert.deepEqual(changes, [])
            window.history.replaceState(null, '', '#country=Germany&city=Berlin&label=Map')
            window.dispatchEvent(new window.Event('hashchange'))
            assert.deepEqual(changes, ['city', 'country', 'label'])
            assert.equal(form.find('select').val(), 'Berlin')
        })

        test('requires an explicit key for local and session drafts before binding or writing', (t) => {
            const window = loadPlugin(t, source)
            const form = window.jQuery('#filters')
            for (const options of [
                undefined,
                {},
                { storage: 'session' },
                { storageKey: '' },
                'filters'
            ]) {
                assert.throws(() => form.initFormSaver(options), /storageKey/)
                assert.throws(() => window.loadForm(form, options), /storageKey/)
                assert.throws(() => window.saveForm(form, options), /storageKey/)
            }
            form.saveForm()
            assert.equal(window.localStorage.length, 0)
            assert.equal(window.sessionStorage.length, 0)
            form.initFormSaver({ storageKey: 'filters', debounceMs: 0 })
            form.find('input').val('Tea').trigger('change')
            assert.equal(JSON.parse(window.localStorage.getItem('filters')).values.category, 'Tea')
        })

        test('appends repeated compact parameters and preserves literal separators', (t) => {
            const window = loadPlugin(t, source)
            const form = window
                .jQuery('#filters')
                .html(
                    '<select multiple name="constructor"><option>a,b</option><option>C++</option><option>ice tea</option></select>' +
                        '<input type="checkbox" name="__proto__" value="x">' +
                        '<input type="checkbox" name="__proto__" value="y">'
                )
            const hash = '#constructor=a%2Cb,C%2B%2B&__proto__=x&constructor=ice+tea&__proto__=y'
            window.history.replaceState(null, '', hash)
            form.initFormSaver({ storage: false, urlHash: true })
            assert.deepEqual(Array.from(form.find('select').val()), ['a,b', 'C++', 'ice tea'])
            assert.equal(form.find(':checked').filter('input').length, 2)
            assert.equal(
                window.saveForm(form, { storage: false }),
                '#constructor=a%2Cb,C%2B%2B,ice+tea&__proto__=x,y'
            )
        })

        test('manual saves rebuild checkbox groups when the current controls change', (t) => {
            const window = loadPlugin(t, source)
            const form = window
                .jQuery('#filters')
                .initFormSaver({ restoreOnInit: false, storage: false, urlHash: true })
            const preview = () => window.saveForm(form, { storage: false })
            assert.equal(preview(), '')
            form.append('<input type="checkbox" name="tag" value="a">')
            form.find(':checkbox').prop('checked', true)
            assert.equal(preview(), '#tag=1')
            form.append('<input type="checkbox" name="tag" value="b" checked>')
            assert.equal(preview(), '#tag=a,b')
            form.find(':checkbox').last().remove()
            assert.equal(preview(), '#tag=1')
        })

        test('cleanup treats a single key as one string and supports lists', (t) => {
            const window = loadPlugin(t, source)
            const storage = window.sessionStorage
            storage.setItem('draft', draft({ city: 'Bonn', c: 1, tags: [], page: 2 }))
            window.removeStoredJsonKeys('draft', 'city', 'session')
            assert.deepEqual(JSON.parse(storage.getItem('draft')).values, {
                c: 1,
                tags: [],
                page: 2
            })
            window.removeStoredJsonKeys('draft', ['page', 'tags'], 'session')
            assert.deepEqual(JSON.parse(storage.getItem('draft')).values, { c: 1 })
            storage.setItem('d', 'keep')
            window.clearStorageKeys('draft', 'session')
            assert.equal(storage.getItem('draft'), null)
            assert.equal(storage.getItem('d'), 'keep')
        })

        test('keeps noConflict, Typeahead, load transforms and restore timestamps', (t) => {
            const window = loadPlugin(t, source, (page) => page.jQuery.noConflict())
            const $ = window.jQuery
            const form = $('#filters')
            const input = form.find('input').addClass('tt-input')
            const calls = []
            $.fn.typeahead = function (command, value) {
                calls.push([command, value])
                return this.val(value)
            }
            input.data('load', (value) => value.toUpperCase())
            window.localStorage.setItem('draft', draft({ category: 'tea' }, 123))
            const options = { storageKey: 'draft', debounceMs: 0, urlHash: false }
            const restores = []
            form.on('restore', (event, timestamp) => restores.push(timestamp))
            assert.equal(form.initFormSaver(options).initFormSaver(options), form)
            assert.deepEqual(calls, [['val', 'TEA']])
            assert.deepEqual(restores, [123])
            assert.equal(form.data('isLoadingStorage'), 0)
            assert.equal(form.data('initFormSaver'), options)
            assert.equal(form.saveForm(), form)
            assert.equal(JSON.parse(window.localStorage.getItem('draft')).values.category, 'TEA')
        })

        test('supports valHooks and direct synthetic edits with a stored draft', (t) => {
            const window = loadPlugin(t, source)
            const $ = window.jQuery
            const form = $('#filters')
            const field = form.find('input')
            const hooks = []
            $.valHooks.text = {
                get: (el) => (el.value ? el.value.toUpperCase() : ''),
                set(el, value) {
                    hooks.push(value)
                    el.value = value.toLowerCase()
                    return value
                }
            }
            window.localStorage.setItem('legacy', draft({ category: 'Tea' }, 42))
            form.initFormSaver({ storageKey: 'legacy', debounceMs: 0, urlHash: false })
            assert.deepEqual(hooks, ['Tea'])
            assert.equal(field[0].value, 'tea')
            field[0].value = 'coffee'
            field.triggerHandler('change')
            const data = JSON.parse(window.localStorage.getItem('legacy'))
            assert.equal(data.values.category, 'COFFEE')
            assert.equal(typeof data.meta.savedAt, 'number')
            assert.equal(window.saveForm(form, { storage: false }), '#category=COFFEE')
            window.removeStoredJsonKeys('legacy', 'category')
            assert.deepEqual(JSON.parse(window.localStorage.getItem('legacy')), {
                values: {},
                meta: data.meta
            })
        })

        test('preserves disabled-state keys and CSS classes without invoking external resetForm', (t) => {
            const window = loadPlugin(t, source)
            const $ = window.jQuery
            const form = $('#filters').html(
                '<div><input class="save-disabled-state" name="city">' +
                    '<button type="button"><i class="fa-eye"></i></button></div>' +
                    '<button type="button" class="reset-fields"></button>'
            )
            window.history.replaceState(null, '', '#city=Berlin&d-city=1')
            let resets = 0
            $.fn.resetForm = function () {
                ++resets
                return this
            }
            form.initFormSaver({ storageKey: 'settings', debounceMs: 0, urlHash: true })
            assert.equal(form.find('input').prop('disabled'), true)
            assert.equal(form.find('i').hasClass('fa-eye-slash'), true)
            form.saveForm()
            assert.equal(window.localStorage.getItem('settingsd-city'), null)
            assert.deepEqual(JSON.parse(window.localStorage.getItem('settings')).meta.disabled, [
                'city'
            ])
            assert.equal(window.location.hash, '#city=Berlin&d-city=1')
            form.find('input').prop('disabled', false)
            window.loadForm(form, { storageKey: 'settings' })
            assert.equal(form.find('input').prop('disabled'), true)
            form.find('.reset-fields').trigger('click')
            assert.equal(resets, 0)
            assert.equal(form.find('input').val(), '')
        })

        const disabledMarkup =
            '<div><input class="save-disabled-state" name="city">' +
            '<button><i class="fa fa-eye"></i></button><button><i class="fa fa-search"></i></button></div>' +
            '<input name="country" disabled>'

        for (const writeEmpty of [false, true]) {
            test(
                'writes disabled flags independently of draft metadata with writeEmpty=' +
                    writeEmpty,
                (t) => {
                    const window = loadPlugin(t, source)
                    const form = window.jQuery('#filters').html(disabledMarkup)
                    const city = form.find('[name=city]').val('Paris')
                    form.initFormSaver({
                        storageKey: 'draft',
                        urlHash: { writeEmpty },
                        restoreOnInit: false,
                        debounceMs: 0
                    })
                    const suffix = writeEmpty ? '&country=' : ''
                    city.prop('disabled', true)
                    form.saveForm()
                    assert.equal(window.location.hash, '#city=Paris&d-city=1' + suffix)
                    assert.deepEqual(JSON.parse(window.localStorage.draft).meta.disabled, ['city'])

                    city.prop('disabled', false).trigger('change')
                    assert.equal(
                        window.location.hash,
                        writeEmpty ? '#city=Paris&d-city=0&country=' : '#city=Paris'
                    )
                    const saved = JSON.parse(window.localStorage.draft)
                    assert.equal(saved.meta.disabled, undefined)
                    assert.deepEqual(saved.values, { city: 'Paris' })
                }
            )
        }

        test('an enabled field overrides disabled markup in a shared URL-only link', (t) => {
            const window = loadPlugin(t, source)
            const markup = '<input name="city" class="save-disabled-state" disabled>'
            const options = { storage: false, urlHash: { keepPrefix: true, writeEmpty: true } }
            window.history.replaceState(null, '', '#map')
            const form = window.jQuery('#filters').html(markup)
            form.find('input').prop('disabled', false)
            const hash = window.saveForm(form, options)
            assert.equal(hash, '#map&city=&d-city=0')

            const other = loadPlugin(t, source)
            other.history.replaceState(null, '', hash)
            const restored = other.jQuery('#filters').html(markup).initFormSaver(options)
            assert.equal(restored[0].elements.city.disabled, false)
            assert.equal(other.localStorage.length, 0)
            assert.equal(other.sessionStorage.length, 0)
        })

        test('restores both disabled states and leaves omitted flags alone on navigation', (t) => {
            const window = loadPlugin(t, source)
            const clock = useClock(t, window)
            const form = window.jQuery('#filters').html(disabledMarkup)
            const city = form[0].elements.city
            const icon = form.find('i').first()
            const navigate = (hash) => {
                window.history.replaceState(null, '', hash)
                window.dispatchEvent(new window.Event('hashchange'))
                clock.tick(100)
            }
            window.history.replaceState(null, '', '#city=Paris&d-city=1')
            form.initFormSaver({ storageKey: 'draft', urlHash: true, debounceMs: 0 })
            clock.tick(100)
            assert.equal(city.disabled, true)
            assert.equal(icon.hasClass('fa-eye-slash'), true)
            navigate('#city=Berlin')
            assert.equal(city.disabled, true)
            navigate('#city=Rome&d-city=0&d-country=0')
            assert.equal(city.value, 'Rome')
            assert.equal(city.disabled, false)
            assert.equal(icon.hasClass('fa-eye-slash'), false)
            assert.equal(icon.hasClass('fa-eye'), true)
            assert.equal(form.find('i').last().attr('class'), 'fa fa-search')
            assert.equal(form[0].elements.country.disabled, true)
            assert.equal(JSON.parse(window.localStorage.getItem('draft')).meta.disabled, undefined)
            form.saveForm()
            assert.equal(window.location.hash, '#city=Rome')
            let restored = 0
            form.on('restore', () => {
                ++restored
            })
            navigate('#d-city=1')
            assert.equal(city.disabled, true)
            navigate('#d-city=0')
            assert.equal(restored, 2)
            assert.equal(city.disabled, false)
            assert.equal(city.value, 'Rome')
        })

        test('restores enabled drafts, respects explicit flags and leaves fresh markup alone', (t) => {
            const window = loadPlugin(t, source)
            const form = window.jQuery('#filters').html(disabledMarkup)
            const city = form[0].elements.city
            const options = { storageKey: 'draft', debounceMs: 0 }
            city.disabled = true
            form.initFormSaver(options)
            assert.equal(city.disabled, true)
            form.saveForm()
            window.history.replaceState(null, '', '#city=Rome&d-city=0')
            window.loadForm(form, { ...options, urlHash: true })
            assert.equal(city.disabled, false)
            form.saveForm()
            city.disabled = true
            window.loadForm(form, options)
            assert.equal(city.disabled, false)
        })

        test('URL-only disabled flags honor keyField, keepPrefix and resetMissing', (t) => {
            const window = loadPlugin(t, source)
            const form = window.jQuery('#filters').html(disabledMarkup)
            const city = form[0].elements.city
            const urlHash = { keepPrefix: true, keyField: 'city' }
            const options = { storage: false, urlHash }
            const load = (hash) => {
                window.history.replaceState(null, '', '#map&' + hash)
                window.loadForm(form, options)
            }
            load('city=Paris&d-city=1')
            assert.equal(city.disabled, true)
            load('d-city=0')
            assert.equal(city.disabled, true)
            load('city=Rome')
            assert.equal(city.disabled, true)
            urlHash.resetMissing = true
            load('city=Berlin')
            assert.equal(city.disabled, false)
            assert.equal(city.value, 'Berlin')
        })

        for (const flag of ['0', '1']) {
            test('a d-city=' + flag + ' link preserves a focused edit on reload', (t) => {
                const window = loadPlugin(t, source)
                const options = { storageKey: 'draft', urlHash: true }
                const hash = '#city=Paris&d-city=' + flag + '&note=old'
                const markup = disabledMarkup + '<input name="note">'
                window.history.replaceState(null, '', hash)
                const form = window.jQuery('#filters').html(markup).initFormSaver(options)
                const note = form[0].elements.note
                note.focus()
                note.value = 'latest'
                window.dispatchEvent(new window.Event('beforeunload'))

                const reload = loadPlugin(t, source)
                reload.history.replaceState(null, '', hash)
                Object.assign(reload.performance, { getEntriesByType: () => [{ type: 'reload' }] })
                Object.assign(reload.localStorage, window.localStorage)
                Object.assign(reload.sessionStorage, window.sessionStorage)
                const restored = reload.jQuery('#filters').html(markup).initFormSaver(options)
                assert.equal(restored[0].elements.note.value, 'latest')
                assert.equal(restored[0].elements.city.disabled, flag === '1')
            })
        }

        for (const button of [false, true]) {
            test('canceling reset prevents changes and persistence with button=' + button, (t) => {
                const window = loadPlugin(t, source)
                const clock = useClock(t, window)
                const form = window.jQuery('#filters').html(`
                    <input name="city" class="tt-input" value="Paris">
                    <input name="skip" class="no-save" value="initial">
                    <input name="keep" class="no-reset" value="initial">
                    <button type="button" class="reset-fields">Reset</button>
                `)
                const widget = t.mock.fn()
                window.jQuery.fn.typeahead = widget
                const writes = t.mock.method(window.Storage.prototype, 'setItem')
                const changes = t.mock.fn()
                form.initFormSaver({ storageKey: 'draft', urlHash: true, restoreOnInit: false })
                form.find('input').val('edited').on('change', changes)
                const hash = window.location.hash
                const actions = []
                form.parent().on('reset', (event) => {
                    actions.push(event.originalEvent.detail.action)
                    if (actions.length === 1 || actions.length === 3) {
                        event.preventDefault()
                    }
                })
                const reset = () => {
                    if (button) {
                        form.find('button').trigger('click')
                    } else {
                        assert.equal(form.resetValues(), form)
                    }
                }
                reset()
                clock.tick(31000)
                assert.deepEqual(actions, ['reset'])
                assert.equal(form[0].elements.city.value, 'edited')
                assert.equal(changes.mock.callCount(), 0)
                assert.equal(widget.mock.callCount(), 0)
                assert.equal(writes.mock.callCount(), 0)
                assert.equal(window.location.hash, hash)
                reset()
                clock.tick(31000)
                assert.deepEqual(actions, ['reset', 'reset'])
                assert.equal(form[0].elements.city.value, 'Paris')
                assert.equal(form[0].elements.skip.value, 'edited')
                assert.equal(form[0].elements.keep.value, 'edited')
                assert.equal(changes.mock.callCount(), 1)
                assert.equal(widget.mock.callCount(), 1)
                assert.equal(writes.mock.callCount(), 1)
                const savedHash = window.location.hash
                assert.equal(form.clearValues(), form)
                clock.tick(31000)
                assert.equal(form[0].elements.city.value, 'Paris')
                assert.equal(changes.mock.callCount(), 1)
                assert.equal(widget.mock.callCount(), 1)
                assert.equal(writes.mock.callCount(), 1)
                assert.equal(window.location.hash, savedHash)
                form.clearValues()
                assert.equal(form[0].elements.city.value, '')
                assert.equal(writes.mock.callCount(), 2)
                assert.deepEqual(actions, ['reset', 'reset', 'clear', 'clear'])
            })
        }

        test('standalone reset utilities honor cancellation on a form or a partial block', (t) => {
            const window = loadPlugin(t, source)
            const form = window
                .jQuery('#filters')
                .html(
                    `
                <div id="group"><input name="city" value="Paris" data-def="Rome"></div>
                <button type="button" class="reset-fields">Reset</button>
                <button type="button" class="reset-fields" data-reset-block="#group">Partial</button>
            `
                )
                .initFormSaverUtils()
            const city = form.find('input')
            form.find('button').each(function (index) {
                city.val('Berlin')
                form.one('reset', (event) => event.preventDefault())
                this.click()
                assert.equal(city.val(), 'Berlin')
                this.click()
                assert.equal(city.val(), index ? 'Rome' : 'Paris')
            })
            assert.equal(window.localStorage.length, 0)
        })

        for (const plugin of [false, true]) {
            test('resets a field named reset with resetForm plugin = ' + plugin, (t) => {
                const window = loadPlugin(t, source)
                const $ = window.jQuery
                const form = $('#filters').html(
                    '<input name="reset" value="Paris"><input type="checkbox" name="flag" checked>' +
                        '<button type="button" class="reset-fields">Reset</button>'
                )
                const root = form[0]
                const city = form.find('[name=reset]')
                // jsdom does not expose named form controls consistently across versions.
                Object.defineProperty(root, 'reset', { value: city[0] })
                if (plugin) {
                    $.fn.resetForm = function () {
                        return this.trigger('reset')
                    }
                }
                form.initFormSaver({ storageKey: 'draft', debounceMs: 0 })
                city.val('Berlin').trigger('change')
                form.find(':checkbox').prop('checked', false)
                let resets = 0
                form.on('reset', (event) => {
                    if (++resets === 1) {
                        event.preventDefault()
                    }
                })
                const button = form.find('.reset-fields')
                button.trigger('click')
                assert.equal(resets, 1)
                assert.equal(city.val(), 'Berlin')
                assert.equal(form.find(':checkbox').prop('checked'), false)
                button.trigger('click')
                assert.equal(resets, 2)
                assert.equal(city.val(), 'Paris')
                assert.equal(form.find(':checkbox').prop('checked'), true)
                assert.equal(JSON.parse(window.localStorage.draft).values.reset, 'Paris')
                assert.equal(root.reset, city[0])
            })
        }

        test('initializes standalone check-all and partial reset utilities only once', (t) => {
            const window = loadPlugin(t, source)
            const form = window
                .jQuery('#filters')
                .html(
                    '<div class="group"><input type="checkbox" name="tag" value="a">' +
                        '<input type="checkbox" name="tag" value="b" checked>' +
                        '<input name="city" data-def="Paris"><input name="keep" class="no-reset" value="Riga"></div>' +
                        '<button class="check-all" data-within=".group" data-check="1"></button>' +
                        '<button class="reset-fields" data-reset-block=".group"></button>'
                )
            const changes = []
            form.find(':checkbox').on('change', function () {
                changes.push(this.value)
            })
            form.initFormSaverUtils().initFormSaverUtils()
            form.find('.check-all').trigger('click')
            assert.deepEqual(changes, ['a'])
            form.find('.reset-fields').trigger('click')
            assert.equal(form.find(':checked').length, 0)
            assert.equal(form.find('[name=city]').val(), 'Paris')
            assert.equal(form.find('[name=keep]').val(), 'Riga')
        })

        test('the package entry loads after jQuery and preserves the map position', (t) => {
            const window = loadPlugin(t, source)
            window.localStorage.setItem('map-filters', 'invalid JSON')

            const form = window.jQuery('#filters')
            form.initFormSaver({
                storageKey: 'map-filters',
                storage: false,
                urlHash: { keepPrefix: true }
            })

            const category = form.find('[name="category"]')
            assert.equal(category.val(), 'cafes')

            category.val('parks').trigger('change')
            assert.equal(window.location.hash, '#50.4501,30.5234,12z&category=parks')
        })

        test('reserves an empty map slot until the map supplies its prefix', (t) => {
            const window = loadPlugin(t, source)
            window.history.replaceState(null, '', '/search?lang=en')
            const form = window.jQuery('#filters')
            form.initFormSaver({
                storageKey: 'filters',
                storage: false,
                urlHash: { keepPrefix: true }
            })
            const input = form.find('input')
            assert.equal(window.location.href, 'https://example.com/search?lang=en')

            input.val('cafes').trigger('change')
            assert.equal(window.location.hash, '#&category=cafes')
            input.val('parks').trigger('change')
            assert.equal(window.location.hash, '#&category=parks')

            const tail = window.location.hash.slice(1)
            window.history.replaceState(null, '', '#50,30,12z' + tail)
            assert.equal(window.location.hash, '#50,30,12z&category=parks')
            input.val('').trigger('change')
            assert.equal(window.location.href, 'https://example.com/search?lang=en#50,30,12z')
        })

        test('restores the empty-prefix link and clears it without leaving a bare hash', (t) => {
            const window = loadPlugin(t, source)
            window.history.replaceState(null, '', '/#&category=tea%20%26%20coffee')
            const form = window.jQuery('#filters')
            form.initFormSaver({
                storageKey: 'filters',
                storage: false,
                urlHash: { keepPrefix: true }
            })
            const input = form.find('input')
            assert.equal(input.val(), 'tea & coffee')
            input.val('').trigger('change')
            assert.equal(window.location.href, 'https://example.com/')
        })

        test('reserves the prefix when restoring storage before the map loads', (t) => {
            const window = loadPlugin(t, source)
            window.history.replaceState(null, '', '/')
            window.localStorage.setItem('filters', draft({ category: 'shops' }))
            const form = window.jQuery('#filters')
            form.initFormSaver({ storageKey: 'filters', urlHash: { keepPrefix: true } })
            assert.equal(form.find('input').val(), 'shops')
            assert.equal(window.location.hash, '#&category=shops')
        })

        test('ignores an unscoped reload marker and honors a fresh link', (t) => {
            const window = loadPlugin(t, source)
            window.sessionStorage.setItem('fs-unload-field', 'category')
            window.localStorage.setItem('draft', draft({ category: 'stale' }))
            window.history.replaceState(null, '', '#category=fresh')
            const form = window
                .jQuery('#filters')
                .initFormSaver({ storageKey: 'draft', urlHash: true })
            assert.equal(form.find('input').val(), 'fresh')
            assert.equal(window.sessionStorage.getItem('fs-unload-field'), 'category')
        })

        test('defaults to local storage and leaves the address alone even with obsolete reset flags', (t) => {
            const window = loadPlugin(t, source)
            const initial = window.location.hash
            window.localStorage.setItem('draft', draft({ category: 'local' }))
            window.localStorage.setItem('form-*', 'untouched')
            const form = window.jQuery('#filters').initFormSaver({
                storageKey: 'draft',
                storage: undefined,
                debounceMs: 0,
                reset: 'form-*'
            })
            const input = form.find('input')
            assert.equal(input.val(), 'local')
            assert.equal(window.localStorage.getItem('form-*'), 'untouched')
            input.val('changed').trigger('change')
            assert.equal(
                JSON.parse(window.localStorage.getItem('draft')).values.category,
                'changed'
            )
            assert.equal(window.location.hash, initial)
            window.history.replaceState(null, '', '#category=another')
            window.dispatchEvent(new window.Event('hashchange'))
            assert.equal(input.val(), 'changed')
        })

        test('skips initial hash and draft but still handles later navigation and field hooks', (t) => {
            const window = loadPlugin(t, source)
            const form = window.jQuery('#filters')
            const input = form
                .find('input')
                .val('initial')
                .data('load', (value) => value.toUpperCase())
            window.localStorage.setItem('draft', draft({ category: 'local' }))
            window.history.replaceState(null, '', '#category=old')
            form.initFormSaver({ storageKey: 'draft', urlHash: true, restoreOnInit: false })
            assert.equal(input.val(), 'initial')
            assert.equal(window.location.hash, '#category=old')
            window.history.replaceState(null, '', '#category=another')
            window.dispatchEvent(new window.Event('hashchange'))
            assert.equal(input.val(), 'ANOTHER')
        })

        test('previews a fragment without writing the address', (t) => {
            const window = loadPlugin(t, source)
            window.history.replaceState(null, '', '/#category=cafes')
            const form = window.jQuery('#filters')
            form.initFormSaver({ storageKey: 'filters', storage: false, urlHash: true })
            assert.equal(form.find('input').val(), 'cafes')
            window.history.replaceState(null, '', '/')
            const hash = window.saveForm(form, { storage: false })
            assert.equal(hash, '#category=cafes')
            assert.equal(window.location.hash, '')
            form.find('input').val('shops').trigger('change')
            assert.equal(window.location.hash, '#category=shops')
        })

        test('preserves an opaque application prefix even if it looks like a field', (t) => {
            const window = loadPlugin(t, source)
            window.history.replaceState(null, '', '/#mode=map')
            const form = window.jQuery('#filters')
            form.initFormSaver({
                storageKey: 'filters',
                storage: false,
                urlHash: { keepPrefix: true }
            })
            form.find('input').val('parks').trigger('change')
            assert.equal(window.location.hash, '#mode=map&category=parks')
        })

        test('restores a named draft with keepPrefix', (t) => {
            const window = loadPlugin(t, source)
            window.history.replaceState(null, '', '/')
            const form = window.jQuery('#filters')
            const key = 'filters'
            const options = { storageKey: key, urlHash: { keepPrefix: true } }
            window.localStorage.setItem(key, draft({ category: 'shops' }))
            form.initFormSaver(options)
            assert.equal(window.location.hash, '#&category=shops')
            form.find('input').val('parks')
            window.dispatchEvent(new window.Event('beforeunload'))
            assert.equal(JSON.parse(window.localStorage.getItem(key)).values.category, 'parks')
            assert.equal(window.location.hash, '#&category=shops')
        })

        test('supports hash-only forms without an explicit storage key', (t) => {
            const window = loadPlugin(t, source)
            window.history.replaceState(null, '', '/')
            const form = window.jQuery('#filters')
            form.initFormSaver({ storage: false, urlHash: { keepPrefix: true } })
            form.find('input').val('parks').trigger('change')
            assert.equal(window.location.hash, '#&category=parks')
            assert.equal(window.localStorage.length, 0)
        })

        test('ignores the URL and uses the configured storage key without a map', async (t) => {
            const window = loadPlugin(t, source)
            const form = window.jQuery('#filters')
            const key = 'filters'
            const url = window.location.href
            window.localStorage.setItem(key, draft({ category: 'saved' }))
            form.initFormSaver({ storageKey: key, urlHash: false })
            assert.equal(form.find('input').val(), 'saved')
            form.find('input').val('edited').trigger('change')
            await new Promise((resolve) => window.setTimeout(resolve, 150))
            assert.equal(window.location.href, url)
            assert.equal(JSON.parse(window.localStorage.getItem(key)).values.category, 'edited')
        })

        test('keeps keyless hash-only edits out of storage without a map', (t) => {
            const window = loadPlugin(t, source)
            window.history.replaceState(null, '', '/')
            const form = window.jQuery('#filters')
            window.localStorage.setItem('filters', draft({ category: 'old' }))
            const reads = t.mock.method(window.Storage.prototype, 'getItem')
            form.initFormSaver({ storage: false, urlHash: true })
            assert.equal(form.find('input').val(), '')
            form.find('input').val('parks').trigger('change')
            assert.equal(window.location.hash, '#category=parks')
            window.dispatchEvent(new window.Event('beforeunload'))
            assert.equal(reads.mock.callCount(), 0)
            assert.equal(window.localStorage.getItem('filters'), draft({ category: 'old' }))
            assert.equal(window.sessionStorage.length, 0)
        })

        test('uses only session storage for named drafts without a map', (t) => {
            const window = loadPlugin(t, source)
            window.history.replaceState(null, '', '/')
            const key = 'filters'
            window.sessionStorage.setItem(key, draft({ category: 'saved' }))
            const form = window.jQuery('#filters')
            form.initFormSaver({ storageKey: key, storage: 'session', urlHash: true })
            assert.equal(form.find('input').val(), 'saved')
            assert.equal(window.location.hash, '#category=saved')
            form.find('input').val('edited')
            window.dispatchEvent(new window.Event('beforeunload'))
            assert.equal(JSON.parse(window.sessionStorage.getItem(key)).values.category, 'edited')
            assert.equal(window.localStorage.length, 0)
            assert.equal(window.location.hash, '#category=saved')
        })

        test('input coalesces storage and history writes without a second save on blur', (t) => {
            const window = loadPlugin(t, source)
            const clock = useClock(t, window)
            const form = window.jQuery('#filters').initFormSaver({
                restoreOnInit: false,
                storageKey: 'draft',
                saveEvent: 'input',
                debounceMs: 300,
                urlHash: { keepPrefix: true }
            })
            const input = form.find('input')
            const writes = t.mock.method(window.Storage.prototype, 'setItem')
            const history = t.mock.method(window.history, 'replaceState')
            input[0].focus()
            input.val('first').trigger('input')
            clock.tick(250)
            input.val('latest').trigger('input')
            clock.tick(299)
            assert.equal(writes.mock.callCount(), 0)
            assert.equal(history.mock.callCount(), 0)
            clock.tick(1)
            assert.equal(JSON.parse(window.localStorage.getItem('draft')).values.category, 'latest')
            assert.equal(window.location.hash, '#50.4501,30.5234,12z&category=latest')
            input.trigger('change')
            input[0].blur()
            clock.tick(500)
            assert.equal(writes.mock.callCount(), 1)
            assert.equal(history.mock.callCount(), 1)
        })

        test('default change and input timers use 99 ms and custom form delays stay independent', (t) => {
            const window = loadPlugin(t, source)
            const clock = useClock(t, window)
            const $ = window.jQuery
            const input = $('#filters')
                .initFormSaver({
                    restoreOnInit: false,
                    storageKey: 'first',
                    saveEvent: 'input',
                    urlHash: false
                })
                .find('input')
            const add = (key, options) =>
                $('<form><textarea name="q"></textarea></form>')
                    .appendTo('body')
                    .initFormSaver({
                        restoreOnInit: false,
                        storageKey: key,
                        ...options,
                        urlHash: false
                    })
                    .find('textarea')
            const normal = add('normal', {})
            const custom = add('custom', { debounceMs: 225, storage: 'session' })
            const invalid = add('invalid', { saveEvent: 'unexpected', debounceMs: -1 })
            for (const field of [normal, custom, invalid]) {
                field.val('draft').trigger('input')
            }
            clock.tick(500)
            assert.equal(window.localStorage.length + window.sessionStorage.length, 0)
            input.val('draft').trigger('input')
            for (const field of [normal, custom, invalid]) {
                field.trigger('change')
            }
            clock.tick(98)
            assert.equal(window.localStorage.length, 0)
            clock.tick(1)
            assert.equal(window.localStorage.length, 3)
            clock.tick(125)
            assert.equal(window.sessionStorage.length, 0)
            clock.tick(1)
            assert.equal(JSON.parse(window.sessionStorage.getItem('custom')).values.q, 'draft')
        })

        test('zero delay saves text immediately and keeps selection controls on change only', (t) => {
            const window = loadPlugin(t, source)
            const clock = useClock(t, window)
            const form = window.jQuery('#filters')
            form.append(
                '<textarea name="notes"></textarea><input class="no-save" name="skip"><input type="checkbox" name="flag"><input type="radio" name="mode" value="a"><select name="tag"><option>a</option></select>'
            )
            form.initFormSaver({
                storageKey: 'draft',
                saveEvent: 'input',
                debounceMs: 0,
                autosaveMs: 1000,
                restoreOnInit: false,
                urlHash: true
            })
            const writes = t.mock.method(window.Storage.prototype, 'setItem')
            const area = form.find('textarea')
            area[0].focus()
            area.val('abc').trigger('input')
            assert.equal(JSON.parse(window.localStorage.getItem('draft')).values.notes, 'abc')
            area.trigger('change')
            form.find('.no-save').trigger('input').trigger('change')
            clock.tick(2000)
            assert.equal(writes.mock.callCount(), 1)
            for (const name of ['flag', 'mode', 'tag']) {
                const field = form.find('[name="' + name + '"]')
                const count = writes.mock.callCount()
                field.trigger('input')
                assert.equal(writes.mock.callCount(), count)
                field.trigger('change')
                assert.equal(writes.mock.callCount(), count + 1)
            }
        })

        for (const [debounceMs, autosaveMs] of [
            [300, 500],
            ['300', '500']
        ]) {
            test(
                'continuous input respects both timers with ' + typeof debounceMs + ' delays',
                (t) => {
                    const window = loadPlugin(t, source)
                    const clock = useClock(t, window)
                    const field = window
                        .jQuery('#filters')
                        .initFormSaver({
                            restoreOnInit: false,
                            storageKey: 'draft',
                            saveEvent: 'input',
                            debounceMs,
                            autosaveMs,
                            urlHash: true
                        })
                        .find('input')
                    const writes = t.mock.method(window.Storage.prototype, 'setItem')
                    field[0].focus()
                    field.val('one').trigger('input')
                    clock.tick(250)
                    field.val('two').trigger('input')
                    clock.tick(249)
                    assert.equal(writes.mock.callCount(), 0)
                    clock.tick(1)
                    assert.equal(
                        JSON.parse(window.localStorage.getItem('draft')).values.category,
                        'two'
                    )
                    clock.tick(1000)
                    assert.equal(writes.mock.callCount(), 1)
                    field.val('three').trigger('input')
                    clock.tick(299)
                    assert.equal(writes.mock.callCount(), 1)
                    clock.tick(1)
                    assert.equal(writes.mock.callCount(), 2)
                    clock.tick(500)
                    assert.equal(writes.mock.callCount(), 2)
                }
            )
        }

        test('string zero saves immediately without arming a second timer', (t) => {
            const window = loadPlugin(t, source)
            const field = window
                .jQuery('#filters')
                .initFormSaver({
                    storageKey: 'draft',
                    restoreOnInit: false,
                    saveEvent: 'input',
                    debounceMs: '0',
                    autosaveMs: '1',
                    urlHash: true
                })
                .find('input')
            field[0].focus()
            const timer = t.mock.method(window, 'setTimeout')
            field.val('draft').trigger('input')
            assert.equal(JSON.parse(window.localStorage.getItem('draft')).values.category, 'draft')
            assert.equal(timer.mock.callCount(), 0)
        })

        test('invalid debounce values keep the default delay and focused autosave', (t) => {
            const window = loadPlugin(t, source)
            const timer = t.mock.method(window, 'setTimeout', () => 1)
            for (const debounceMs of [false, '', ' ']) {
                const form = window.jQuery('<form><input name="q"></form>').appendTo('body')
                form.initFormSaver({
                    storageKey: 'draft',
                    restoreOnInit: false,
                    saveEvent: 'input',
                    debounceMs,
                    autosaveMs: '1',
                    urlHash: true
                })
                const field = form.find('input')
                field[0].focus()
                timer.mock.resetCalls()
                field.val('draft').trigger('input')
                assert.deepEqual(
                    timer.mock.calls.map((call) => call.arguments[1]),
                    [99, 1]
                )
            }
        })

        test('keyless URL-only input debounces edits but manual saves and unload remain synchronous', (t) => {
            const window = loadPlugin(t, source)
            const clock = useClock(t, window)
            const options = {
                storage: false,
                saveEvent: 'input',
                debounceMs: 300,
                restoreOnInit: false,
                urlHash: true
            }
            const form = window.jQuery('#filters').initFormSaver(options)
            const field = form.find('input')
            const history = t.mock.method(window.history, 'replaceState')
            field.val('a').trigger('input')
            clock.tick(150)
            field.val('ab').trigger('input')
            clock.tick(299)
            assert.equal(history.mock.callCount(), 0)
            clock.tick(1)
            assert.equal(window.location.hash, '#category=ab')
            field.val('abc').trigger('input')
            assert.equal(window.saveForm(form, options), '#category=abc')
            clock.tick(500)
            assert.equal(history.mock.callCount(), 2)
            field.val('abcd').trigger('input')
            window.dispatchEvent(new window.Event('beforeunload'))
            assert.equal(window.location.hash, '#category=abcd')
            clock.tick(500)
            assert.equal(history.mock.callCount(), 3)
            assert.equal(window.localStorage.length + window.sessionStorage.length, 0)
        })

        test('a custom URL-only change delay is optional and zero storage delay is synchronous', (t) => {
            const window = loadPlugin(t, source)
            const clock = useClock(t, window)
            const $ = window.jQuery
            const form = $('#filters').initFormSaver({
                storage: false,
                debounceMs: 200,
                restoreOnInit: false,
                urlHash: true
            })
            form.find('input').val('draft').trigger('change')
            clock.tick(199)
            assert.notEqual(window.location.hash, '#category=draft')
            clock.tick(1)
            assert.equal(window.location.hash, '#category=draft')
            const second = $('<form><input name="q"></form>').appendTo('body')
            second.initFormSaver({
                storageKey: 'other',
                debounceMs: 0,
                restoreOnInit: false,
                urlHash: false
            })
            second.find('input').val('now').trigger('change')
            assert.equal(JSON.parse(window.localStorage.getItem('other')).values.q, 'now')
        })

        test('a hash preview does not cancel pending session input, and unload flushes it once', (t) => {
            const window = loadPlugin(t, source)
            const clock = useClock(t, window)
            const form = window.jQuery('#filters').initFormSaver({
                storageKey: 'draft',
                storage: 'session',
                restoreOnInit: false,
                saveEvent: 'input',
                debounceMs: 300,
                urlHash: true
            })
            const field = form.find('input')
            field.val('first').trigger('input')
            assert.equal(window.saveForm(form, { storage: false }), '#category=first')
            clock.tick(300)
            assert.equal(
                JSON.parse(window.sessionStorage.getItem('draft')).values.category,
                'first'
            )
            const writes = t.mock.method(window.Storage.prototype, 'setItem')
            field.val('latest').trigger('input')
            window.dispatchEvent(new window.Event('beforeunload'))
            assert.equal(
                JSON.parse(window.sessionStorage.getItem('draft')).values.category,
                'latest'
            )
            clock.tick(500)
            assert.equal(writes.mock.callCount(), 1)
            assert.equal(window.location.hash, '#category=first')
        })

        test('autosave ignores disabled or invalid intervals', (t) => {
            const window = loadPlugin(t, source)
            const $ = window.jQuery
            const timer = t.mock.method(window, 'setTimeout')
            for (const autosaveMs of [
                null,
                false,
                0,
                '0',
                -1,
                '-1',
                true,
                '',
                'invalid',
                Infinity,
                NaN
            ]) {
                const form = $('<form><input name="q"></form>').appendTo('body')
                form.initFormSaver({
                    storageKey: 'draft',
                    restoreOnInit: false,
                    autosaveMs,
                    urlHash: true
                })
                form.find('input')[0].focus()
                form.find('input').val('draft').trigger('input')
            }
            assert.equal(timer.mock.callCount(), 0)
        })

        test('default autosave waits for input, saves once after 30 seconds and resets on change', (t) => {
            const window = loadPlugin(t, source)
            const clock = useClock(t, window)
            const form = window
                .jQuery('#filters')
                .initFormSaver({ storageKey: 'draft', restoreOnInit: false, urlHash: true })
            const input = form.find('input')
            const writes = t.mock.method(window.Storage.prototype, 'setItem')
            input[0].focus()
            clock.tick(60000)
            assert.equal(writes.mock.callCount(), 0)
            input.val('first').trigger('input')
            clock.tick(29999)
            assert.equal(writes.mock.callCount(), 0)
            clock.tick(1)
            assert.equal(writes.mock.callCount(), 1)
            clock.tick(90000)
            assert.equal(writes.mock.callCount(), 1)
            input.val('second').trigger('input')
            clock.tick(29000)
            input.trigger('change')
            clock.tick(99)
            assert.equal(writes.mock.callCount(), 2)
            input.val('third').trigger('input')
            clock.tick(29999)
            assert.equal(writes.mock.callCount(), 2)
            clock.tick(1)
            assert.equal(writes.mock.callCount(), 3)
            assert.equal(JSON.parse(window.localStorage.getItem('draft')).values.category, 'third')
        })

        test('continuous typing saves the latest edit at the original deadline and then stops', (t) => {
            const window = loadPlugin(t, source)
            const clock = useClock(t, window)
            const form = window.jQuery('#filters').initFormSaver({
                storageKey: 'draft',
                restoreOnInit: false,
                autosaveMs: 2000,
                urlHash: { keepPrefix: true }
            })
            const input = form.find('input')
            input[0].focus()
            const writes = t.mock.method(window.Storage.prototype, 'setItem')
            input.val('ca').trigger('input')
            clock.tick(1900)
            input.val('cafes').trigger('input')
            clock.tick(99)
            assert.equal(writes.mock.callCount(), 0)
            clock.tick(1)
            assert.equal(JSON.parse(window.localStorage.getItem('draft')).values.category, 'cafes')
            assert.equal(window.location.hash, '#50.4501,30.5234,12z&category=cafes')
            assert.equal(window.sessionStorage.length, 0)
            clock.tick(10000)
            assert.equal(writes.mock.callCount(), 1)
            input.val('parks').trigger('input')
            clock.tick(2000)
            assert.equal(writes.mock.callCount(), 2)
            assert.equal(JSON.parse(window.localStorage.getItem('draft')).values.category, 'parks')
        })

        test('typing during initial link restoration still updates the URL at the deadline', (t) => {
            const window = loadPlugin(t, source)
            const clock = useClock(t, window)
            const form = window.jQuery('#filters').initFormSaver({
                storageKey: 'draft',
                autosaveMs: 1000,
                urlHash: { keepPrefix: true }
            })
            const input = form.find('input')
            input[0].focus()
            input.val('parks').trigger('input')
            clock.tick(1000)
            assert.equal(window.location.hash, '#50.4501,30.5234,12z&category=parks')
        })

        test('an ordinary change or manual save cancels autosave and keeps the 99 ms delay', (t) => {
            const window = loadPlugin(t, source)
            const clock = useClock(t, window)
            const form = window.jQuery('#filters').initFormSaver({
                storageKey: 'draft',
                restoreOnInit: false,
                autosaveMs: 1000,
                urlHash: false
            })
            const input = form.find('input')
            const writes = t.mock.method(window.Storage.prototype, 'setItem')
            input[0].focus()
            input.val('first').trigger('input')
            clock.tick(950)
            input.trigger('change')
            input[0].blur()
            clock.tick(98)
            assert.equal(writes.mock.callCount(), 0)
            clock.tick(1)
            assert.equal(writes.mock.callCount(), 1)
            input[0].focus()
            input.val('second').trigger('input')
            form.saveForm()
            input.val('third').trigger('input')
            clock.tick(2000)
            assert.equal(writes.mock.callCount(), 2)
            assert.equal(JSON.parse(window.localStorage.getItem('draft')).values.category, 'third')
        })

        test('a save in another form leaves the focused session draft timer alone', (t) => {
            const window = loadPlugin(t, source)
            const clock = useClock(t, window)
            const $ = window.jQuery
            const first = $('#filters').initFormSaver({
                storageKey: 'first',
                restoreOnInit: false,
                autosaveMs: 1000,
                urlHash: false
            })
            const second = $('<form><textarea name="body"></textarea></form>').appendTo('body')
            second.initFormSaver({
                storageKey: 'second',
                restoreOnInit: false,
                storage: 'session',
                autosaveMs: 1000,
                urlHash: false
            })
            const area = second.find('textarea')
            area[0].focus()
            area.val('notes').trigger('input')
            first.find('input').val('parks').trigger('change')
            clock.tick(1000)
            assert.equal(JSON.parse(window.localStorage.getItem('first')).values.category, 'parks')
            assert.equal(JSON.parse(window.sessionStorage.getItem('second')).values.body, 'notes')
            assert.equal(window.localStorage.getItem('second'), null)
            assert.equal(window.location.hash, '#50.4501,30.5234,12z&category=cafes')
        })

        test('URL-only autosave preserves the empty map slot and cancels on unload', (t) => {
            const window = loadPlugin(t, source)
            window.history.replaceState(null, '', '/')
            const clock = useClock(t, window)
            const form = window
                .jQuery('#filters')
                .initFormSaver({ storage: false, autosaveMs: 500, urlHash: { keepPrefix: true } })
            const input = form.find('input')
            input[0].focus()
            const writes = t.mock.method(window.history, 'replaceState')
            input.val('parks').trigger('input')
            clock.tick(500)
            assert.equal(window.location.hash, '#&category=parks')
            input.val('cafes').trigger('input')
            window.dispatchEvent(new window.Event('beforeunload'))
            assert.equal(window.location.hash, '#&category=cafes')
            clock.tick(2000)
            assert.equal(writes.mock.callCount(), 2)
            assert.equal(window.localStorage.length + window.sessionStorage.length, 0)
        })

        test('unload flushes a focused draft without a later hash rewrite', (t) => {
            const window = loadPlugin(t, source)
            const clock = useClock(t, window)
            const input = window
                .jQuery('#filters')
                .initFormSaver({
                    storageKey: 'draft',
                    restoreOnInit: false,
                    autosaveMs: 1000,
                    urlHash: true
                })
                .find('input')
            const hash = window.location.hash
            input[0].focus()
            input.val('pending').trigger('input')
            window.dispatchEvent(new window.Event('beforeunload'))
            input.val('unsaved')
            clock.tick(2000)
            assert.equal(
                JSON.parse(window.localStorage.getItem('draft')).values.category,
                'pending'
            )
            assert.equal(window.location.hash, hash)
        })

        for (const saveEvent of ['change', 'input']) {
            test('autosaves focused range and color fields in ' + saveEvent + ' mode', (t) => {
                const window = loadPlugin(t, source)
                const clock = useClock(t, window)
                const form = window.jQuery('#filters')
                form.append('<input type="range" name="level"><input type="color" name="tint">')
                form.initFormSaver({
                    storageKey: 'draft',
                    restoreOnInit: false,
                    saveEvent,
                    debounceMs: 300,
                    autosaveMs: 200,
                    urlHash: true
                })
                const writes = t.mock.method(window.Storage.prototype, 'setItem')
                for (const [name, value] of [
                    ['level', '75'],
                    ['tint', '#abcdef']
                ]) {
                    const field = form.find('[name="' + name + '"]')
                    const count = writes.mock.callCount()
                    field[0].focus()
                    field.val(value).trigger('input')
                    clock.tick(199)
                    assert.equal(writes.mock.callCount(), count)
                    clock.tick(1)
                    assert.equal(
                        JSON.parse(window.localStorage.getItem('draft')).values[name],
                        value
                    )
                    clock.tick(300)
                    assert.equal(writes.mock.callCount(), count + 1)
                }
            })
        }

        test('unfocused edits and excluded controls do not trigger autosave', (t) => {
            const window = loadPlugin(t, source)
            const clock = useClock(t, window)
            const form = window.jQuery('#filters')
            form.append(
                '<input type="checkbox" name="flag"><input type="radio" name="mode"><select name="tag"><option>a</option></select><input name="skip" class="no-save"><input type="password" name="secret"><input readonly name="read">'
            )
            form.initFormSaver({
                storageKey: 'draft',
                restoreOnInit: false,
                autosaveMs: 1000,
                urlHash: true
            })
            form.find('input, select').each(function () {
                this.focus()
                window.jQuery(this).val('ignored').trigger('input')
                if (this.name === 'category') {
                    this.blur()
                }
                clock.tick(1200)
            })
            assert.equal(window.localStorage.length, 0)
        })

        for (const saveEvent of ['change', 'input']) {
            test('includePasswords saves a password-only ' + saveEvent + ' after debounce', (t) => {
                const window = loadPlugin(t, source)
                const clock = useClock(t, window)
                const form = window
                    .jQuery('#filters')
                    .html(
                        '<input type="password" name="pass"><input type="password" name="skip" class="no-save">'
                    )
                form.initFormSaver({
                    storageKey: 'draft',
                    includePasswords: true,
                    restoreOnInit: false,
                    saveEvent,
                    debounceMs: 50
                })
                form.find('[name=skip]').val('ignored').trigger(saveEvent)
                clock.tick(50)
                assert.equal(window.localStorage.draft, undefined)
                form.find('[name=pass]').val('edit').trigger(saveEvent)
                clock.tick(49)
                assert.equal(window.localStorage.draft, undefined)
                clock.tick(1)
                assert.deepEqual(JSON.parse(window.localStorage.draft).values, { pass: 'edit' })
                assert.equal(window.location.hash, '#50.4501,30.5234,12z&category=cafes')
            })
        }

        test('includePasswords enables focused autosave and session restore', (t) => {
            const window = loadPlugin(t, source)
            const clock = useClock(t, window)
            const form = window.jQuery('#filters').html('<input type="password" name="pass">')
            const options = {
                storageKey: 'draft',
                storage: 'session',
                includePasswords: true,
                autosaveMs: 200
            }
            form.initFormSaver(options)
            const field = form.find('input')
            field[0].focus()
            field.val('edit').trigger('input')
            clock.tick(199)
            assert.equal(window.sessionStorage.draft, undefined)
            clock.tick(1)
            assert.equal(JSON.parse(window.sessionStorage.draft).values.pass, 'edit')
            assert.equal(window.localStorage.draft, undefined)
            field.val('')
            window.loadForm(form, options)
            assert.equal(field.val(), 'edit')
        })

        test('passwords stay out of drafts and links by default', (t) => {
            const window = loadPlugin(t, source)
            const form = window.jQuery('#filters').append('<input type="password" name="pass">')
            window.history.replaceState(null, '', '#category=parks&pass=ignored')
            form.initFormSaver({ storageKey: 'draft', urlHash: true, debounceMs: 0 })
            const field = form.find('[name=pass]')
            assert.equal(field.val(), '')
            field.val('private').trigger('input').trigger('change')
            assert.equal(window.location.hash, '#category=parks&pass=ignored')
            form.find('[name=category]').val('shops').trigger('change')
            window.dispatchEvent(new window.Event('beforeunload'))
            assert.equal(window.location.hash, '#category=shops')
            assert.deepEqual(JSON.parse(window.localStorage.draft).values, { category: 'shops' })
        })

        test('includePasswords recovers a focused edit over a stale hash on reload', (t) => {
            const window = loadPlugin(t, source)
            const options = {
                storageKey: 'draft',
                urlHash: true,
                includePasswords: true,
                debounceMs: 0
            }
            const html = '<input type="password" name="pass">'
            const form = window.jQuery('#filters').html(html).initFormSaver(options)
            const field = form.find('input')
            field.val('old')
            form.saveForm()
            assert.equal(window.location.hash, '#pass=old')
            field[0].focus()
            field.val('new').trigger('input')
            window.dispatchEvent(new window.Event('beforeunload'))
            const marker = JSON.parse(window.sessionStorage.getItem('fs-unload-field:local:draft'))
            assert.deepEqual(marker, {
                name: 'pass',
                savedAt: JSON.parse(window.localStorage.draft).meta.savedAt
            })

            const reload = loadPlugin(t, source)
            Object.assign(reload.performance, { getEntriesByType: () => [{ type: 'reload' }] })
            Object.assign(reload.localStorage, window.localStorage)
            Object.assign(reload.sessionStorage, window.sessionStorage)
            reload.history.replaceState(null, '', window.location.hash)
            reload.jQuery('#filters').html(html).initFormSaver(options)
            assert.equal(reload.jQuery('input').val(), 'new')
            assert.equal(reload.location.hash, '')
        })

        test('preserves password opt-in and partial reset exclusions', (t) => {
            const window = loadPlugin(t, source)
            const form = window
                .jQuery('#filters')
                .append(
                    '<div class="section"><input type="password" name="pass" value="original">' +
                        '<input name="keep" class="no-reset"></div>' +
                        '<button type="button" class="reset-fields" data-reset-block=".section">Reset</button>'
                )
            const options = { storageKey: 'draft', debounceMs: 0, urlHash: false }
            form.initFormSaver({ ...options, restoreOnInit: false })
            const password = form.find('[name="pass"]').val('edit')
            const keep = form.find('[name="keep"]').val('kept')
            form.saveForm()
            assert.equal(JSON.parse(window.localStorage.getItem('draft')).values.pass, undefined)
            window.saveForm(form, { ...options, includePasswords: true })
            assert.equal(JSON.parse(window.localStorage.getItem('draft')).values.pass, 'edit')
            form.find('.reset-fields').trigger('click')
            assert.equal(password.val(), 'original')
            assert.equal(keep.val(), 'kept')
        })

        test('emits change only for newly selected radios and changed checkboxes', (t) => {
            const window = loadPlugin(t, source)
            const hash = '#mode=b&flags=a,c&enabled=0'
            window.history.replaceState(null, '', hash)
            const form = window
                .jQuery('#filters')
                .append(
                    '<input type="radio" name="mode" value="a" checked><input type="radio" name="mode" value="b">' +
                        '<input type="checkbox" name="flags" value="a"><input type="checkbox" name="flags" value="c">' +
                        '<input type="checkbox" name="enabled" value="off" checked>'
                )
            const changes = []
            form.find('input').on('change', function () {
                changes.push(this.value)
            })
            const options = { storage: false, debounceMs: 0, urlHash: true }
            window.loadForm(form, options)
            window.loadForm(form, options)
            assert.deepEqual(changes, ['b', 'a', 'c', 'off'])
            assert.equal(window.saveForm(form, options), hash)
        })

        test('debounces rapid edits independently for each form', async (t) => {
            const window = loadPlugin(t, source)
            const $ = window.jQuery
            const first = $('#filters').initFormSaver({ storageKey: 'first', urlHash: false })
            const second = $('<form><input name="category"></form>').appendTo('body')
            second.initFormSaver({ storageKey: 'second', urlHash: false })
            const writes = t.mock.method(window.Storage.prototype, 'setItem')
            first.find('input').val('cafes').trigger('change')
            second.find('input').val('shops').trigger('change')
            first.find('input').val('parks').trigger('change')
            await new Promise((resolve) => window.setTimeout(resolve, 150))
            assert.equal(writes.mock.callCount(), 2)
            assert.equal(JSON.parse(window.localStorage.getItem('first')).values.category, 'parks')
            assert.equal(JSON.parse(window.localStorage.getItem('second')).values.category, 'shops')
        })

        test('flushes both pending drafts once on unload without a delayed URL write', async (t) => {
            const window = loadPlugin(t, source)
            const $ = window.jQuery
            const url = window.location.href
            const first = $('#filters').initFormSaver({ storageKey: 'first', urlHash: true })
            const second = $('<form><input name="category"></form>').appendTo('body')
            second.initFormSaver({ storageKey: 'second', storage: 'session', urlHash: true })
            const writes = t.mock.method(window.Storage.prototype, 'setItem')
            first.find('input').val('shops').trigger('change')
            second.find('input').val('parks').trigger('change')
            window.dispatchEvent(new window.Event('beforeunload'))
            assert.equal(JSON.parse(window.localStorage.getItem('first')).values.category, 'shops')
            assert.equal(
                JSON.parse(window.sessionStorage.getItem('second')).values.category,
                'parks'
            )
            await new Promise((resolve) => window.setTimeout(resolve, 150))
            assert.equal(writes.mock.callCount(), 2)
            assert.equal(window.location.href, url)
        })

        test('decodes plus as space and %2B as a literal plus', (t) => {
            const window = loadPlugin(t, source)
            window.history.replaceState(null, '', '/#category=C%2B%2B+$5%20%26+%252F')
            const form = window.jQuery('#filters')
            form.initFormSaver({ storageKey: 'filters', storage: false, urlHash: true })
            assert.equal(form.find('input').val(), 'C++ $5 & %2F')
        })

        test('keeps a map prefix opaque even if it looks like a field', (t) => {
            const window = loadPlugin(t, source)
            window.history.replaceState(null, '', '/#category=map&parts%26size%3Dmm=10%2F20')
            const form = window.jQuery('#filters')
            const input = window.jQuery('<input>').attr('name', 'parts&size=mm').appendTo(form)
            form.initFormSaver({
                storageKey: 'filters',
                storage: false,
                urlHash: { keepPrefix: true }
            })
            assert.equal(input.val(), '10/20')
            assert.equal(form.find('[name=category]').val(), '')
        })

        test('round-trips reserved characters in field names and values', (t) => {
            const window = loadPlugin(t, source)
            const form = window.jQuery('#filters')
            const name = 'вид & type=50%'
            const value = 'Київ / C++ & чай=50% #1, $5 🗺️'
            const input = form.find('input').attr('name', name).val(value)
            const options = { storageKey: 'filters', storage: false, urlHash: { keepPrefix: true } }
            window.saveForm(form, options)
            assert.equal(
                window.location.hash,
                '#50.4501,30.5234,12z&' + new window.URLSearchParams([[name, value]]).toString()
            )
            input.val('')
            form.initFormSaver(options)
            assert.equal(input.val(), value)
        })

        test('splits arrays before decoding and accepts raw or encoded brackets', (t) => {
            const window = loadPlugin(t, source)
            const form = window.jQuery('#filters')
            const select = window.document.createElement('select')
            select.multiple = true
            select.name = 'tags[]'
            form.append(select)
            const tags = ['one,two', 'a"b', 'c\\d', 'C++ & Київ', '100%']
            for (const tag of tags) {
                select.add(new window.Option(tag, tag))
            }

            const encoded = tags
                .map((tag) => encodeURIComponent(tag).replaceAll('%20', '+'))
                .join(',')
            const options = { storageKey: 'filters', storage: false, urlHash: true }
            for (const key of ['tags[]', 'tags%5B%5D']) {
                window.history.replaceState(null, '', '/#' + key + '=' + encoded)
                select.selectedIndex = -1
                window.loadForm(form, options)
                assert.deepEqual(
                    Array.from(select.selectedOptions, (option) => option.value),
                    tags
                )
            }

            assert.equal(window.saveForm(form, options), '#tags%5B%5D=' + encoded)
            window.history.replaceState(null, '', '/#tags[]=')
            window.loadForm(form, options)
            assert.equal(select.selectedOptions.length, 0)
        })

        test('keeps multi-select JSON in storage and rebuilds a compact URL', (t) => {
            const window = loadPlugin(t, source)
            const form = window.jQuery('#filters')
            form.append(
                '<select name="tags" multiple><option>a,b</option><option>C++</option><option>two words</option></select>'
            )
            const tags = ['a,b', 'C++', 'two words']
            const options = { storageKey: 'draft', debounceMs: 0, urlHash: true }
            window.history.replaceState(null, '', '/#tags=a%2Cb,C%2B%2B&tags=two+words')
            form.initFormSaver(options)
            form.saveForm()
            assert.equal(window.location.hash, '#tags=a%2Cb,C%2B%2B,two+words')
            assert.equal(
                JSON.parse(window.localStorage.getItem('draft')).values.tags,
                JSON.stringify(tags)
            )
            window.history.replaceState(null, '', '/')
            form.find('select').val([])
            window.loadForm(form, options)
            assert.equal(window.location.hash, '#tags=a%2Cb,C%2B%2B,two+words')
        })

        test('keeps array-looking data literal and skips empty array items', (t) => {
            const window = loadPlugin(t, source)
            const form = window.jQuery('#filters')
            form.append(
                '<select name="tags" multiple><option value=""></option><option>["abc"]</option><option>abc</option></select>'
            )
            window.history.replaceState(null, '', '/#tags=%5B%22abc%22%5D')
            const options = { storage: false, urlHash: true }
            form.initFormSaver(options)
            assert.deepEqual(Array.from(form.find('select').val()), ['["abc"]'])
            form.find('select').val(['', 'abc'])
            assert.equal(window.saveForm(form, options), '#tags=abc')
            form.find('select').val([])
            assert.equal(window.saveForm(form, options), '')
        })

        test('round-trips same-name checkboxes, scalar commas and a literal plus in a field name', (t) => {
            const window = loadPlugin(t, source)
            const form = window.jQuery('#filters')
            form.append(
                '<input type="checkbox" name="a+b" value="x,y"><input type="checkbox" name="a+b" value="z z"><input name="a b">'
            )
            window.history.replaceState(
                null,
                '',
                '/#a%2Bb=x%2Cy,z+z&a+b=C%2B%2B&category=old&category=a,b'
            )
            const options = { storage: false, urlHash: true }
            form.initFormSaver(options)
            assert.equal(form.find(':checked').length, 2)
            assert.equal(form.find('[name=category]').val(), 'a,b')
            assert.equal(form.find('[name="a b"]').val(), 'C++')
            assert.equal(
                window.saveForm(form, options),
                '#category=a%2Cb&a%2Bb=x%2Cy,z+z&a+b=C%2B%2B'
            )
        })

        test('URL-only initialization and unload never access storage or global aliases', (t) => {
            const reads = []
            const window = loadPlugin(t, source, (browser) => {
                for (const name of ['localStorage', 'sessionStorage', 'lStorage', 'sStorage']) {
                    Object.defineProperty(browser, name, {
                        get() {
                            reads.push(name)
                            throw new browser.DOMException('Blocked', 'SecurityError')
                        }
                    })
                }
            })
            const form = window.jQuery('#filters').initFormSaver({ storage: false, urlHash: true })
            form.find('input').val('new draft')
            window.dispatchEvent(new window.Event('beforeunload'))
            assert.equal(window.location.hash, '#category=new+draft')
            assert.deepEqual(reads, [])
        })

        for (const area of ['localStorage', 'sessionStorage']) {
            const session = area === 'sessionStorage'
            const mode = session ? 'session' : 'local'
            const other = session ? 'localStorage' : 'sessionStorage'

            test('blocked ' + area + ' keeps the hash usable without switching stores', (t) => {
                const window = loadPlugin(t, source, (browser) => blockStorage(browser, area))
                const form = window.jQuery('#filters').initFormSaver({
                    storageKey: 'draft',
                    storage: mode,
                    debounceMs: 0,
                    urlHash: { keepPrefix: true }
                })
                assert.equal(form.find('input').val(), 'cafes')
                form.find('input').val('parks').trigger('change')
                assert.equal(window.location.hash, '#50.4501,30.5234,12z&category=parks')
                window.clearStorageKeys('draft', mode)
                window.removeStoredJsonKeys('draft', 'category', mode)
                assert.equal(window[other].length, 0)
            })

            test(
                'blocked ' + area + ' leaves ' + other + ' usable and respects urlHash: false',
                (t) => {
                    const window = loadPlugin(t, source, (browser) => blockStorage(browser, area))
                    const url = window.location.href
                    window[other].setItem('draft', draft({ category: 'old' }))
                    const form = window.jQuery('#filters').initFormSaver({
                        storageKey: 'draft',
                        storage: session ? 'local' : 'session',
                        debounceMs: 0,
                        urlHash: false
                    })
                    const input = form.find('input')
                    assert.equal(input.val(), 'old')
                    input[0].focus()
                    input.val('edited')
                    window.dispatchEvent(new window.Event('beforeunload'))
                    assert.equal(
                        JSON.parse(window[other].getItem('draft')).values.category,
                        'edited'
                    )
                    assert.equal(window.location.href, url)
                }
            )
        }

        test('blocked stores do not expose storage-only edits or use legacy aliases', (t) => {
            const window = loadPlugin(t, source, (browser) => {
                browser.lStorage = browser.localStorage
                browser.sStorage = browser.sessionStorage
                blockStorage(browser, 'localStorage')
                blockStorage(browser, 'sessionStorage')
            })
            const url = window.location.href
            const form = window
                .jQuery('#filters')
                .initFormSaver({ storageKey: 'draft', debounceMs: 0, urlHash: false })
            form.find('input').val('private').trigger('change')
            window.dispatchEvent(new window.Event('beforeunload'))
            assert.equal(window.location.href, url)
            assert.equal(window.lStorage.length + window.sStorage.length, 0)
        })

        test('quota failures keep URL updates and skip reload markers for unsaved drafts', (t) => {
            const window = loadPlugin(t, source)
            const form = window.jQuery('#filters')
            const input = form.find('input').addClass('save-disabled-state')
            form.initFormSaver({
                storageKey: 'draft',
                debounceMs: 0,
                restoreOnInit: false,
                urlHash: true
            })
            const write = window.Storage.prototype.setItem
            t.mock.method(window.Storage.prototype, 'setItem', function (key, value) {
                if (this === window.localStorage) {
                    throw new window.DOMException('Full', 'QuotaExceededError')
                }
                write.call(this, key, value)
            })
            input.val('parks').trigger('change')
            assert.equal(window.location.hash, '#category=parks')
            input[0].focus()
            input.val('last edit')
            window.dispatchEvent(new window.Event('beforeunload'))
            assert.equal(window.location.hash, '#category=last+edit')
            assert.equal(window.sessionStorage.length, 0)
        })

        test('blocked storage methods do not interrupt restoration or cleanup', (t) => {
            const window = loadPlugin(t, source)
            window.localStorage.setItem('draft', draft({ category: 'old' }))
            const deny = () => {
                throw new window.DOMException('Blocked', 'SecurityError')
            }
            for (const method of ['getItem', 'removeItem', 'key']) {
                t.mock.method(window.Storage.prototype, method, deny)
            }
            const form = window.jQuery('#filters')
            window.loadForm(form, { storageKey: 'draft', urlHash: { keepPrefix: true } })
            assert.equal(form.find('input').val(), 'cafes')
            window.removeStoredJsonKeys('draft', 'category')
            window.clearStorageKeys('draft')
            form.initFormSaver({ storageKey: 'draft', urlHash: true })
        })

        test('prefix cleanup removes all matches only from the selected store', (t) => {
            const window = loadPlugin(t, source)
            window.localStorage.setItem('a1', 'keep')
            for (const key of ['a1', 'a2', 'b3', 'other']) {
                window.sessionStorage.setItem(key, 'value')
            }
            window.clearStorageKeys(['a', 'b'], 'session')
            assert.equal(window.sessionStorage.length, 1)
            assert.equal(window.sessionStorage.getItem('other'), 'value')
            assert.equal(window.localStorage.getItem('a1'), 'keep')
        })

        test('matches native form encoding for spaces, plus signs and punctuation', (t) => {
            const window = loadPlugin(t, source)
            const form = window.jQuery('#filters')
            const input = form.find('input').attr('name', 'x + y')
            const options = { storage: false, urlHash: true }
            input.val("C++ ~!'()*")
            assert.equal(window.saveForm(form, options), '#x+%2B+y=C%2B%2B+%7E%21%27%28%29*')
            input.val('')
            window.loadForm(form, options)
            assert.equal(input.val(), "C++ ~!'()*")
        })

        test('recognizes an unchanged compact array when recovering a pending edit on reload', (t) => {
            const window = loadPlugin(t, source)
            const options = { storageKey: 'draft', urlHash: { keepPrefix: true } }
            const markup =
                '<select multiple name="tags"><option>x,y</option><option>C++</option></select>'
            window.history.replaceState(null, '', '/#map&category=old&tags=x%2Cy,C%2B%2B')
            const form = window.jQuery('#filters').append(markup).initFormSaver(options)
            const input = form.find('input')[0]
            input.focus()
            input.value = 'new draft'
            window.dispatchEvent(new window.Event('beforeunload'))
            const reload = loadPlugin(t, source)
            Object.assign(reload.performance, { getEntriesByType: () => [{ type: 'reload' }] })
            Object.assign(reload.localStorage, window.localStorage)
            Object.assign(reload.sessionStorage, window.sessionStorage)
            reload.history.replaceState(null, '', '/' + window.location.hash)
            reload.jQuery('#filters').append(markup).initFormSaver(options)
            assert.equal(reload.location.hash, '#map&category=new+draft&tags=x%2Cy,C%2B%2B')
        })

        test('malformed percent escapes do not interrupt reload recovery', (t) => {
            const window = loadPlugin(t, source)
            window.sessionStorage.setItem(
                'fs-unload-field:local:filters',
                JSON.stringify({ name: 'category', savedAt: 42 })
            )
            window.localStorage.setItem('filters', draft({ category: '100%' }, 42))
            window.history.replaceState(null, '', '/#category=100%&other=%E0%A4')
            const form = window.jQuery('#filters')
            form.initFormSaver({ storageKey: 'filters', urlHash: true })
            assert.equal(form.find('input').val(), '100%')
        })

        for (const [keyField, hash, category, country] of [
            ['country', '#category=cafes', 'shops', 'Ukraine'],
            ['country', '#country=&category=cafes', 'shops', 'Ukraine'],
            ['country', '#country=France', 'shops', 'France'],
            ['country', '#&country=0', 'shops', '0'],
            ['category', '#category=cafes', 'cafes', 'Ukraine'],
            ['category', '#country=France', 'shops', 'Ukraine']
        ]) {
            for (const storageKey of [undefined, 'filters']) {
                test(
                    'URL-only keyField=' +
                        keyField +
                        ' with ' +
                        hash +
                        ' and storageKey=' +
                        storageKey,
                    (t) => {
                        const window = loadPlugin(t, source)
                        window.history.replaceState(null, '', hash)
                        const form = window
                            .jQuery('#filters')
                            .append('<input name="country" value="Ukraine">')
                        form.find('[name=category]').val('shops')
                        form.initFormSaver({
                            storageKey,
                            storage: false,
                            urlHash: { keyField, keepPrefix: hash.startsWith('#&') }
                        })
                        assert.equal(form.find('[name=category]').val(), category)
                        assert.equal(form.find('[name=country]').val(), country)
                    }
                )
            }
        }

        for (const area of ['localStorage', 'sessionStorage']) {
            test(
                'a partial link replaces the draft in ' + area + ' without borrowing fields',
                (t) => {
                    const window = loadPlugin(t, source)
                    const clock = useClock(t, window)
                    const form = window
                        .jQuery('#filters')
                        .append(
                            '<input name="notes" value="default"><input type="checkbox" name="active" checked>' +
                                '<select multiple name="tags"><option selected>a</option></select>'
                        )
                    window[area].setItem(
                        'draft',
                        draft({ notes: 'stale', tags: '["a"]', active: 0 })
                    )
                    form.initFormSaver({
                        storageKey: 'draft',
                        storage: area === 'sessionStorage' ? 'session' : 'local',
                        urlHash: { keepPrefix: true, resetMissing: true }
                    })
                    assert.equal(form.find('[name=notes]').val(), '')
                    assert.equal(form.find('[name=active]')[0].checked, true)
                    assert.equal(form.find('option:selected').length, 0)
                    clock.tick(99)
                    const saved = JSON.parse(window[area].getItem('draft')).values
                    assert.equal(saved.category, 'cafes')
                    assert.equal(saved.notes, '')
                    assert.equal(saved.tags, '[]')
                    assert.equal(saved.active, undefined)
                }
            )
        }

        for (const storage of ['local', 'session']) {
            const area = storage + 'Storage'
            const markup =
                '<input name="city" value="Paris"><textarea name="notes">Default</textarea>'

            test('restores cleared defaults from ' + area + ' until native reset', (t) => {
                const window = loadPlugin(t, source)
                const options = { storageKey: 'draft', storage, debounceMs: 0 }
                const form = window.jQuery('#filters').html(markup).initFormSaver(options)
                form.find('input,textarea').val('').trigger('change')
                const saved = JSON.parse(window[area].getItem('draft')).values
                assert.equal(saved.city, '')
                assert.equal(saved.notes, '')

                const reload = loadPlugin(t, source)
                Object.assign(reload[area], window[area])
                const restored = reload.jQuery('#filters').html(markup).initFormSaver(options)
                assert.equal(restored.find('input').val(), '')
                assert.equal(restored.find('textarea').val(), '')
                restored[0].reset()
                assert.equal(restored.find('input').val(), 'Paris')
                assert.equal(restored.find('textarea').val(), 'Default')
            })

            for (const writeEmpty of [false, true]) {
                test(
                    'recovers a focused clear with ' + area + ' and writeEmpty=' + writeEmpty,
                    (t) => {
                        const window = loadPlugin(t, source)
                        const options = {
                            storageKey: 'draft',
                            storage,
                            urlHash: { keepPrefix: true, writeEmpty }
                        }
                        const hash = '#map&city=Berlin&notes=Draft'
                        window.history.replaceState(null, '', hash)
                        const form = window.jQuery('#filters').html(markup).initFormSaver(options)
                        const city = form.find('input')[0]
                        assert.equal(city.value, 'Berlin')
                        city.focus()
                        city.value = ''
                        window.dispatchEvent(new window.Event('beforeunload'))
                        assert.equal(window.location.hash, hash)
                        assert.equal(JSON.parse(window[area].getItem('draft')).values.city, '')

                        const reload = loadPlugin(t, source)
                        reload.history.replaceState(null, '', hash)
                        Object.assign(reload.performance, {
                            getEntriesByType: () => [{ type: 'reload' }]
                        })
                        Object.assign(reload.localStorage, window.localStorage)
                        Object.assign(reload.sessionStorage, window.sessionStorage)
                        const restored = reload
                            .jQuery('#filters')
                            .html(markup)
                            .initFormSaver(options)
                        assert.equal(restored.find('input').val(), '')
                        assert.equal(restored.find('textarea').val(), 'Draft')
                        assert.equal(
                            reload.location.hash,
                            writeEmpty ? '#map&city=&notes=Draft' : '#map&notes=Draft'
                        )
                        restored[0].reset()
                        assert.equal(restored.find('input').val(), 'Paris')
                    }
                )
            }
        }

        test('writeEmpty changes URL output without expanding the compact storage draft', (t) => {
            const window = loadPlugin(t, source)
            const form = window
                .jQuery('#filters')
                .append('<input name="city"><input name="show" type="checkbox" checked>')
            const options = {
                storageKey: 'draft',
                debounceMs: 0,
                urlHash: { keepPrefix: true, writeEmpty: true }
            }
            form.initFormSaver(options).saveForm()
            assert.equal(window.location.hash, '#50.4501,30.5234,12z&category=cafes&city=&show=1')
            const saved = JSON.parse(window.localStorage.getItem('draft')).values
            assert.equal(saved.city, undefined)
            assert.equal(saved.show, undefined)
            window.history.replaceState(null, '', '#map')
            window.loadForm(form, options)
            assert.equal(window.location.hash, '#map&category=cafes&city=&show=1')
        })

        test('a location link changes only supplied values and keeps unsaved edits on navigation', (t) => {
            const window = loadPlugin(t, source)
            const clock = useClock(t, window)
            const form = window
                .jQuery('#filters')
                .append(
                    '<input name="city"><input name="country"><input name="font"><input name="size">'
                )
            window.localStorage.setItem(
                'poster',
                draft({ city: 'Berlin', country: 'Germany', font: 'Arial', size: '500' })
            )
            window.history.replaceState(null, '', '/#map&city=Paris&country=France')
            form.initFormSaver({ storageKey: 'poster', urlHash: { keepPrefix: true } })
            assert.equal(form.find('[name=city]').val(), 'Paris')
            assert.equal(form.find('[name=font]').val(), 'Arial')
            clock.tick(99)
            form.find('[name=font]')
                .val('Inter')
                .data('load', (value) => value ?? 'fallback')
            let restored = 0
            form.on('restore', () => {
                ++restored
            })
            window.history.replaceState(null, '', '/#next&city=Rome&country=Italy&size=')
            window.dispatchEvent(new window.Event('hashchange'))
            assert.equal(form.find('[name=city]').val(), 'Rome')
            assert.equal(form.find('[name=country]').val(), 'Italy')
            assert.equal(form.find('[name=font]').val(), 'Inter')
            assert.equal(form.find('[name=size]').val(), '')
            assert.equal(restored, 1)
            clock.tick(99)
            assert.equal(JSON.parse(window.localStorage.getItem('poster')).values.font, 'Inter')
            window.history.replaceState(null, '', '/#mapOnly')
            window.dispatchEvent(new window.Event('hashchange'))
            assert.equal(form.find('[name=city]').val(), 'Rome')
        })

        test('no-save excludes individual fields and whole blocks from events, restore and save', (t) => {
            const window = loadPlugin(t, source)
            const clock = useClock(t, window)
            const form = window
                .jQuery('#filters')
                .append(
                    '<input class="no-save" name="one" value="default"><fieldset class="no-save"><div><input name="two" value="default"></div></fieldset>'
                )
            window.history.replaceState(null, '', '/#category=active&one=bad&two=bad')
            form.initFormSaver({
                storageKey: 'draft',
                saveEvent: 'input',
                debounceMs: 0,
                urlHash: true
            })
            clock.tick(99)
            const writes = t.mock.method(window.Storage.prototype, 'setItem')
            for (const name of ['one', 'two']) {
                const input = form.find('[name=' + name + ']')
                assert.equal(input.val(), 'default')
                input[0].focus()
                input.val('private').trigger('input').trigger('change')
                clock.tick(30000)
            }
            assert.equal(writes.mock.callCount(), 0)
            form.saveForm()
            assert.equal(window.location.hash, '#category=active')
            const saved = JSON.parse(window.localStorage.getItem('draft')).values
            assert.equal(saved.one, undefined)
            assert.equal(saved.two, undefined)
        })

        test('a map prefix or unrelated parameters alone do not displace a draft', (t) => {
            for (const hash of ['#category=map', '#map&other=1', '#&other=1']) {
                const window = loadPlugin(t, source)
                window.history.replaceState(null, '', hash)
                window.localStorage.setItem('draft', draft({ category: 'shops' }))
                const form = window
                    .jQuery('#filters')
                    .initFormSaver({ storageKey: 'draft', urlHash: { keepPrefix: true } })
                assert.equal(form.find('input').val(), 'shops')
                assert.equal(window.location.hash.split('&')[0], hash.split('&')[0])
            }
        })

        test('merges recognized parameters into the draft unless keyField rejects the link', (t) => {
            for (const [keyField, category, notes] of [
                [undefined, 'cafes', 'stored notes'],
                ['category', 'cafes', 'stored notes'],
                ['notes', 'shops', 'stored notes']
            ]) {
                const window = loadPlugin(t, source)
                const form = window.jQuery('#filters').append('<input name="notes">')
                window.localStorage.setItem(
                    'filters',
                    draft({ category: 'shops', notes: 'stored notes' })
                )
                form.initFormSaver({
                    storageKey: 'filters',
                    urlHash: { keepPrefix: true, keyField }
                })
                assert.equal(form.find('[name=category]').val(), category)
                assert.equal(form.find('[name=notes]').val(), notes)
            }
        })

        for (const storage of ['localStorage', 'sessionStorage']) {
            test('recovers a focused edit on reload with ' + storage + ' and keyField', (t) => {
                const window = loadPlugin(t, source)
                const options = {
                    storageKey: 'filters',
                    storage: storage === 'sessionStorage' ? 'session' : 'local',
                    urlHash: { keepPrefix: true, keyField: 'category' }
                }
                const form = window.jQuery('#filters')
                form.initFormSaver(options)
                const field = form.find('input')[0]
                field.focus()
                field.value = 'parks'
                window.dispatchEvent(new window.Event('beforeunload'))
                assert.equal(window.location.hash, '#50.4501,30.5234,12z&category=cafes')
                assert.equal(
                    JSON.parse(window[storage].getItem('filters')).values.category,
                    'parks'
                )

                const reload = loadPlugin(t, source)
                Object.assign(reload.performance, { getEntriesByType: () => [{ type: 'reload' }] })
                Object.assign(reload.localStorage, window.localStorage)
                Object.assign(reload.sessionStorage, window.sessionStorage)
                reload.jQuery('#filters').initFormSaver(options)
                assert.equal(reload.jQuery('input').val(), 'parks')
                assert.equal(reload.location.hash, '#50.4501,30.5234,12z&category=parks')
            })
        }

        test('writeEmpty defaults in a stale hash do not mask a focused edit on reload', (t) => {
            const window = loadPlugin(t, source)
            const options = {
                storageKey: 'filters',
                debounceMs: 0,
                urlHash: { keepPrefix: true, writeEmpty: true }
            }
            const extra = '<input name="city"><input type="checkbox" name="show" checked>'
            const form = window.jQuery('#filters').append(extra).initFormSaver(options)
            form.saveForm()
            const hash = window.location.hash
            assert.match(hash, /&city=&show=1$/)
            const field = form.find('input')[0]
            field.focus()
            field.value = 'parks'
            window.dispatchEvent(new window.Event('beforeunload'))

            const reload = loadPlugin(t, source)
            reload.history.replaceState(null, '', hash)
            Object.assign(reload.performance, { getEntriesByType: () => [{ type: 'reload' }] })
            Object.assign(reload.localStorage, window.localStorage)
            Object.assign(reload.sessionStorage, window.sessionStorage)
            reload.jQuery('#filters').append(extra).initFormSaver(options)
            assert.equal(reload.jQuery('input').val(), 'parks')
            assert.equal(reload.location.hash, '#50.4501,30.5234,12z&category=parks&city=&show=1')
        })

        test('restoring a shared hash in session mode never writes localStorage', async (t) => {
            const window = loadPlugin(t, source)
            window.jQuery('#filters').initFormSaver({
                storageKey: 'filters',
                storage: 'session',
                urlHash: { keepPrefix: true }
            })
            await new Promise((resolve) => window.setTimeout(resolve, 130))
            assert.equal(window.localStorage.getItem('filters'), null)
            assert.equal(
                JSON.parse(window.sessionStorage.getItem('filters')).values.category,
                'cafes'
            )
        })

        test('does not apply a marker to another form or a newer storage record', (t) => {
            const window = loadPlugin(t, source)
            window
                .jQuery('#filters')
                .initFormSaver({ storageKey: 'first', urlHash: { keepPrefix: true } })
            const field = window.jQuery('input')[0]
            field.focus()
            field.value = 'pending'
            window.dispatchEvent(new window.Event('beforeunload'))

            const reload = loadPlugin(t, source)
            Object.assign(reload.sessionStorage, window.sessionStorage)
            for (const key of ['second', 'first']) {
                reload.localStorage.setItem(key, draft({ category: 'other' }, 1))
                const form = reload.jQuery('<form><input name="category"></form>').appendTo('body')
                form.initFormSaver({ storageKey: key, urlHash: { keepPrefix: true } })
                assert.equal(form.find('input').val(), 'cafes')
            }
        })

        test('a shared link changing only the focused field wins on navigation', (t) => {
            const window = loadPlugin(t, source)
            const form = window.jQuery('#filters')
            const options = { storageKey: 'filters', urlHash: { keepPrefix: true } }
            form.initFormSaver(options)
            form.find('input')[0].focus()
            form.find('input').val('unsaved')
            window.dispatchEvent(new window.Event('beforeunload'))

            const next = loadPlugin(t, source)
            Object.assign(next.performance, { getEntriesByType: () => [{ type: 'navigate' }] })
            Object.assign(next.localStorage, window.localStorage)
            Object.assign(next.sessionStorage, window.sessionStorage)
            next.history.replaceState(null, '', '/#50.4501,30.5234,12z&category=shared')
            next.jQuery('#filters').initFormSaver(options)
            assert.equal(next.jQuery('input').val(), 'shared')
        })

        test('the plugin restores saved fields without utilmind commons', (t) => {
            const window = loadPlugin(t, source)
            window.history.replaceState(null, '', '/')
            window.localStorage.setItem('filters', draft({ category: 'shops' }))

            const form = window.jQuery('#filters')
            form.initFormSaver({ storageKey: 'filters', urlHash: false })
            assert.equal(form.find('[name="category"]').val(), 'shops')
        })

        test('restores and edits drafts independently of window.parseJSON', (t) => {
            const window = loadPlugin(t, source)
            window.parseJSON = () => assert.fail('Unexpected window.parseJSON call')
            window.localStorage.setItem('filters', draft({ category: 'parks', notes: 'keep' }))

            const form = window.jQuery('#filters')
            form.initFormSaver({ storageKey: 'filters', urlHash: false })
            assert.equal(form.find('input').val(), 'parks')
            window.removeStoredJsonKeys('filters', 'category')
            assert.deepEqual(JSON.parse(window.localStorage.getItem('filters')).values, {
                notes: 'keep'
            })
        })

        const radioMarkup =
            '<input type="radio" name="status" value="a" checked>' +
            '<input type="radio" name="status" value="null">' +
            '<input name="city">'

        test('distinguishes an absent radio, a cleared group and literal option values', (t) => {
            const window = loadPlugin(t, source)
            const form = window
                .jQuery('#filters')
                .html(radioMarkup + '<input type="radio" name="status" value="">')
            const radios = form.find(':radio')
            const options = { storageKey: 'draft', debounceMs: 0 }
            window.localStorage.setItem('draft', draft({ city: 'Paris' }))
            form.initFormSaver(options)
            assert.equal(radios[0].checked, true)

            for (const index of [-1, 1, 2]) {
                radios[0].checked = false
                if (index >= 0) {
                    radios[index].checked = true
                }
                form.saveForm()
                const saved = JSON.parse(window.localStorage.getItem('draft')).values
                assert.equal(saved.status, index < 0 ? null : radios[index].value)
                form[0].reset()
                assert.equal(radios[0].checked, true)
                window.loadForm(form, options)
                const checked = radios.filter(':checked')
                assert.equal(checked.length, index < 0 ? 0 : 1)
                if (index >= 0) {
                    assert.equal(checked[0], radios[index])
                }
            }

            // An empty link parameter clears even a group with a literal empty option.
            window.history.replaceState(null, '', '#status=')
            window.loadForm(form, { storage: false, urlHash: true })
            assert.equal(radios.filter(':checked').length, 0)
        })

        for (const storage of ['local', 'session']) {
            for (const writeEmpty of [false, true]) {
                test(
                    'keeps a radio cleared by a link across reload with ' +
                        storage +
                        ' and writeEmpty=' +
                        writeEmpty,
                    (t) => {
                        const window = loadPlugin(t, source)
                        const options = {
                            storageKey: 'draft',
                            storage,
                            debounceMs: 0,
                            urlHash: { writeEmpty }
                        }
                        window.history.replaceState(null, '', '#status=&city=Paris')
                        const form = window
                            .jQuery('#filters')
                            .html(radioMarkup)
                            .initFormSaver(options)
                        assert.equal(form.find(':checked').length, 0)
                        const city = form.find('[name=city]')
                        city.val('Rome').trigger('change')
                        const hash = writeEmpty ? '#status=&city=Rome' : '#city=Rome'
                        assert.equal(window.location.hash, hash)
                        city[0].focus()
                        city.val('Berlin')
                        window.dispatchEvent(new window.Event('beforeunload'))
                        const reload = loadPlugin(t, source)
                        reload.history.replaceState(null, '', hash)
                        Object.assign(reload.performance, {
                            getEntriesByType: () => [{ type: 'reload' }]
                        })
                        Object.assign(reload.localStorage, window.localStorage)
                        Object.assign(reload.sessionStorage, window.sessionStorage)
                        const restored = reload
                            .jQuery('#filters')
                            .html(radioMarkup)
                            .initFormSaver(options)
                        assert.equal(restored.find('[name=city]').val(), 'Berlin')
                        assert.equal(restored.find(':checked').length, 0)
                        restored[0].reset()
                        assert.equal(restored.find(':checked').val(), 'a')
                    }
                )
            }
        }

        test('persists a cleared single select and honors an explicit empty option', (t) => {
            const window = loadPlugin(t, source)
            const form = window
                .jQuery('#filters')
                .html(
                    '<select name="color"><option>Red</option><option selected>Green</option></select>'
                )
            const color = form[0].elements.color
            const options = { storageKey: 'draft', debounceMs: 0 }
            form.initFormSaver(options)
            color.selectedIndex = -1
            form.find('select').trigger('change')
            assert.equal(JSON.parse(window.localStorage.getItem('draft')).values.color, '')
            form[0].reset()
            assert.equal(color.value, 'Green')
            window.loadForm(form, options)
            assert.equal(color.selectedIndex, -1)
            color.add(new window.Option('None', ''))
            form[0].reset()
            window.loadForm(form, options)
            assert.equal(color.selectedIndex, 2)
        })

        test('keeps metadata separate from control names and onLoadStorage values', (t) => {
            const window = loadPlugin(t, source)
            const form = window.jQuery('#filters')
            const values = { meta: 'a', values: 'b', _fs_ts: 'c', _fs_disabled: 'd' }
            form.html(
                Object.entries(values)
                    .map(([name, value]) => '<input name="' + name + '" value="' + value + '">')
                    .join('')
            )
            const options = { storageKey: 'draft', debounceMs: 0 }
            window.saveForm(form, options)
            const saved = JSON.parse(window.localStorage.getItem('draft'))
            assert.deepEqual(saved.values, values)
            assert.equal(typeof saved.meta.savedAt, 'number')
            form.find('input').val('')
            const result = window.loadForm(form, {
                ...options,
                onLoadStorage(data) {
                    assert.deepEqual({ ...data }, values)
                    return { ...data, meta: 'changed' }
                }
            })
            assert.equal(result, saved.meta.savedAt)
            assert.deepEqual(
                Array.from(form.find('input'), (field) => field.value),
                ['changed', 'b', 'c', 'd']
            )
        })

        test('ignores malformed JSON and primitive drafts without overwriting them', (t) => {
            for (const raw of [
                '{}',
                '{"values":{},"meta":{}}',
                '{"category":',
                '[1,',
                'null',
                'true',
                '42',
                '"text"'
            ]) {
                const window = loadPlugin(t, source)
                window.sessionStorage.setItem('filters', raw)
                const form = window.jQuery('#filters')
                form.find('input').val('default')
                form.initFormSaver({ storageKey: 'filters', storage: 'session', urlHash: false })
                assert.equal(form.find('input').val(), 'default')
                window.removeStoredJsonKeys('filters', 'category', 'session')
                assert.equal(window.sessionStorage.getItem('filters'), raw)
            }
        })

        test('flushes to session storage on unload without changing the URL', (t) => {
            const window = loadPlugin(t, source)
            const form = window.jQuery('#filters')
            const originalURL = window.location.href
            form.initFormSaver({ storageKey: 'filters', storage: 'session', urlHash: false })
            form.find('input').val('tea & coffee')
            window.dispatchEvent(new window.Event('beforeunload'))

            const saved = JSON.parse(window.sessionStorage.getItem('filters')).values
            assert.equal(saved.category, 'tea & coffee')
            assert.equal(window.localStorage.getItem('filters'), null)
            assert.equal(window.location.href, originalURL)
        })
    })
}
